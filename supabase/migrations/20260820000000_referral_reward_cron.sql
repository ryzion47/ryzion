-- ============================================================================
-- Referral reward worker — atomic Postgres function + pg_cron schedule
-- ============================================================================
-- The reward payout runs in the database, not the app: pg_cron can only call SQL, and
-- doing it here makes each reward atomic (the status flip, the subscription extension, the
-- log row and the counter bump all commit together — the app version could half-apply).
--
-- public.process_referral_rewards() is the single source of truth; the TS server function
-- of the same name is now a thin superadmin wrapper that calls it by RPC, so there is one
-- implementation. It grants money, so EXECUTE is revoked from everyone except service_role
-- (the manual trigger) and postgres (which the cron job runs as).
--
-- Logic mirrors src/lib/referral.ts: converted referrals past the 7-day hold, per-referrer
-- cap of 10, referrer must be an active paying customer, months = reward_months_referrer
-- (Creator 2 / Studio 4 / Growth 6), extend from the END of the current term.
--
-- Verified live on dev before commit: a GROWTH-annual referral granted +6 months, the
-- second run granted 0 (no double-grant), and `authenticated` cannot execute the function.
--
-- Idempotent: CREATE OR REPLACE, and the job is unscheduled-then-scheduled by name.
-- ============================================================================

BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.process_referral_rewards()
RETURNS TABLE(rewarded integer, skipped_cap integer, skipped_not_paying integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  r         record;
  v_months  integer;
  v_already integer;
  v_sub     record;
  v_old     timestamptz;
  v_new     timestamptz;
  c_hold    constant integer := 7;   -- clawback hold (days)
  c_cap     constant integer := 10;  -- per-referrer reward cap
BEGIN
  rewarded := 0; skipped_cap := 0; skipped_not_paying := 0;

  FOR r IN
    SELECT id, referrer_user_id, referrer_org_id, reward_months_referrer, converted_at
    FROM public.referrals
    WHERE status = 'converted'
      AND converted_at IS NOT NULL
      AND converted_at <= now() - (c_hold || ' days')::interval
    ORDER BY converted_at
  LOOP
    v_months := COALESCE(r.reward_months_referrer, 0);
    IF v_months <= 0 THEN CONTINUE; END IF;

    -- Per-referrer cap. Counted fresh each iteration, so grants made earlier in THIS run
    -- (already flipped to 'rewarded' inside this transaction) count toward it.
    SELECT count(*) INTO v_already
    FROM public.referrals
    WHERE referrer_user_id = r.referrer_user_id AND status = 'rewarded';
    IF v_already >= c_cap THEN skipped_cap := skipped_cap + 1; CONTINUE; END IF;

    -- Must be an active paying customer — there has to be a subscription to extend.
    SELECT id, plan, status, renews_at INTO v_sub
    FROM public.subscriptions
    WHERE studio_id = r.referrer_org_id
    LIMIT 1;
    IF v_sub.id IS NULL
       OR lower(COALESCE(v_sub.status,'')) <> 'active'
       OR upper(COALESCE(v_sub.plan,'')) IN ('FREE','') THEN
      skipped_not_paying := skipped_not_paying + 1; CONTINUE;
    END IF;

    -- Idempotency guard: only the run that flips converted -> rewarded grants the months.
    UPDATE public.referrals SET status = 'rewarded', updated_at = now()
    WHERE id = r.id AND status = 'converted';
    IF NOT FOUND THEN CONTINUE; END IF;

    -- Extend from the END of the current term (or now if it has lapsed).
    v_old := GREATEST(COALESCE(v_sub.renews_at, now()), now());
    v_new := v_old + (v_months || ' months')::interval;
    UPDATE public.subscriptions SET renews_at = v_new, updated_at = now() WHERE id = v_sub.id;

    INSERT INTO public.referral_rewards_log
      (referral_id, recipient_user_id, recipient_org_id, recipient_role, plan_at_reward,
       months_added, old_renews_at, new_renews_at)
    VALUES
      (r.id, r.referrer_user_id, r.referrer_org_id, 'referrer', v_sub.plan,
       v_months, v_old, v_new);

    UPDATE public.referral_codes
    SET total_months_earned = COALESCE(total_months_earned,0) + v_months, updated_at = now()
    WHERE user_id = r.referrer_user_id;

    rewarded := rewarded + 1;
  END LOOP;

  RETURN NEXT;
END
$fn$;

-- Grants money — never runnable by end users. Only service_role (the manual TS trigger) and
-- postgres (which the cron job runs as) may execute it.
REVOKE ALL ON FUNCTION public.process_referral_rewards() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_referral_rewards() TO service_role, postgres;

-- Schedule daily at 02:30 UTC. Idempotent: drop an existing job of the same name first.
DO $cron$
BEGIN
  PERFORM cron.unschedule('process-referral-rewards')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'process-referral-rewards');
  PERFORM cron.schedule('process-referral-rewards', '30 2 * * *',
                        'SELECT public.process_referral_rewards();');
END
$cron$;

COMMIT;
