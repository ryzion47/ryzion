-- ============================================================================
-- Referral system schema — captured from the live dev database
-- ============================================================================
-- These three tables (referral_codes, referrals, referral_rewards_log) already exist in
-- the dev project but were created ad-hoc — there was no migration for them, so production
-- had nothing and the schema was not version-controlled. This migration captures the exact
-- shape that is live in dev so every environment converges on it.
--
-- Idempotent: CREATE ... IF NOT EXISTS makes it a no-op where the tables already exist
-- (dev), and the full create everywhere else (prod). Policies are dropped-then-created so a
-- re-run re-asserts them identically.
--
-- Model (free-months, two-sided): a referral_codes row per user tracks the funnel
-- (clicks/signups/conversions) and total_months_earned; a referrals row records each
-- attributed signup with the referee's plan/billing and the months owed to each side
-- (reward_months_referrer / reward_months_referee); referral_rewards_log is the audit trail
-- of every subscription extension (months_added, old/new renews_at).
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- referral_codes — one shareable code per user
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_codes (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  org_id              uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code                text NOT NULL,
  is_active           boolean NOT NULL DEFAULT true,
  clicks_count        integer NOT NULL DEFAULT 0,
  signups_count       integer NOT NULL DEFAULT 0,
  conversions_count   integer NOT NULL DEFAULT 0,
  total_months_earned integer NOT NULL DEFAULT 0,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referral_codes_code_key UNIQUE (code),
  CONSTRAINT uq_referral_user UNIQUE (user_id)
);
CREATE INDEX IF NOT EXISTS idx_referral_codes_code ON public.referral_codes (code);
CREATE INDEX IF NOT EXISTS idx_referral_codes_user ON public.referral_codes (user_id);
CREATE INDEX IF NOT EXISTS idx_referral_codes_org  ON public.referral_codes (org_id);

-- ---------------------------------------------------------------------------
-- referrals — one attributed signup; UNIQUE(referee) = attributed once, ever
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referrals (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_code_id       uuid NOT NULL REFERENCES public.referral_codes(id) ON DELETE CASCADE,
  referrer_user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referrer_org_id        uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  referee_user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referee_org_id         uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  status                 text NOT NULL DEFAULT 'pending_trial',
  referee_plan           text,
  referee_billing        text,
  referee_paid_amount    numeric DEFAULT 0,
  reward_months_referrer integer DEFAULT 0,
  reward_months_referee  integer DEFAULT 0,
  reward_notes           text,
  converted_at           timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_referee UNIQUE (referee_user_id)
);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON public.referrals (referrer_user_id);
CREATE INDEX IF NOT EXISTS idx_referrals_referee  ON public.referrals (referee_user_id);
CREATE INDEX IF NOT EXISTS idx_referrals_code      ON public.referrals (referral_code_id);

-- ---------------------------------------------------------------------------
-- referral_rewards_log — audit trail of every subscription-extension reward
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_rewards_log (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_id       uuid REFERENCES public.referrals(id) ON DELETE SET NULL,
  recipient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_org_id  uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  recipient_role    text NOT NULL,
  plan_at_reward    text NOT NULL,
  months_added      integer NOT NULL,
  old_renews_at     timestamptz NOT NULL,
  new_renews_at     timestamptz NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rewards_log_recipient ON public.referral_rewards_log (recipient_user_id);
CREATE INDEX IF NOT EXISTS idx_rewards_log_org       ON public.referral_rewards_log (recipient_org_id);

-- ---------------------------------------------------------------------------
-- RLS — owners read their own; a superadmin reads all; all writes service-role
-- ---------------------------------------------------------------------------
ALTER TABLE public.referral_codes       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_rewards_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can insert own referral code" ON public.referral_codes;
CREATE POLICY "Users can insert own referral code" ON public.referral_codes
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can read own referral code" ON public.referral_codes;
CREATE POLICY "Users can read own referral code" ON public.referral_codes
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.user_roles
               WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin'::public.app_role));

DROP POLICY IF EXISTS "Users can view referrals they are involved in" ON public.referrals;
CREATE POLICY "Users can view referrals they are involved in" ON public.referrals
  FOR SELECT TO authenticated
  USING (auth.uid() = referrer_user_id OR auth.uid() = referee_user_id
    OR EXISTS (SELECT 1 FROM public.user_roles
               WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin'::public.app_role));

DROP POLICY IF EXISTS "Users can view own rewards log" ON public.referral_rewards_log;
CREATE POLICY "Users can view own rewards log" ON public.referral_rewards_log
  FOR SELECT TO authenticated
  USING (auth.uid() = recipient_user_id
    OR EXISTS (SELECT 1 FROM public.user_roles
               WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin'::public.app_role));

-- Grants. referral_codes is client-writable for the owner (the INSERT policy gates it);
-- referrals and the rewards log are read-only to owners — every write is service-role, so
-- months and rewards cannot be forged from the client.
GRANT SELECT, INSERT, UPDATE ON public.referral_codes TO authenticated;
GRANT SELECT ON public.referrals TO authenticated;
GRANT SELECT ON public.referral_rewards_log TO authenticated;
GRANT ALL ON public.referral_codes, public.referrals, public.referral_rewards_log TO service_role;

COMMIT;
