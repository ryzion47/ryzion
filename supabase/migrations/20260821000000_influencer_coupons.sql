-- ============================================================================
-- Influencer coupons — superadmin-issued, link-shareable, capped codes
-- ============================================================================
-- A separate mechanism from both `promotions` and `referral_codes`, deliberately:
--
--   * `promotions` resolves ONE campaign by priority, so a coupon routed through it either
--     loses to the Founding Member promo or replaces its pricing instead of stacking. Its
--     cap logic (`bump_founder_claim`, the current_claims filters) is also gated on
--     type = 'founder_member', and it has no notion of granting free months.
--   * `referral_codes` is one-code-per-user (uq_referral_user) with NOT NULL user_id/org_id,
--     so a superadmin could hold exactly one influencer code, ever.
--
-- So influencer coupons get their own tables and are applied the way the referee discount
-- already is: ON TOP of the price resolvePromotion returns, to the PLAN ONLY. Extra storage
-- is added after the discount in both signup paths and is never discounted, and the
-- months-free reward extends subscriptions.renews_at and never touches storage_gb.
--
-- Two reward types, exactly one per coupon:
--   'months_free'         — extend the buyer's subscription by reward_months (default 2),
--                           granted immediately at signup (the recipient is the paying
--                           buyer, and the payment signature is verified before we get here).
--   'percent_off_yearly'  — discount_percent off the yearly PLAN price at checkout. Yearly
--                           only, mirroring the referral rule that only annual qualifies.
--
-- Redemption is capped by max_redemptions and enforced in the database by
-- public.redeem_influencer_coupon(), which claims a slot with a conditional UPDATE so
-- "first 100 customers only" holds under concurrency. The app never decides eligibility.
--
-- Verified live on dev before commit: the cap refused the buyer past it, a retried
-- redemption returned already_redeemed without consuming a second slot, a percent coupon on
-- monthly billing was refused, ₹13482 → ₹2696 off / ₹10786 charged, and `authenticated`
-- cannot execute the redeem function at all.
--
-- Idempotent: CREATE ... IF NOT EXISTS, policies dropped-then-created, functions REPLACEd.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- influencer_coupons — one row per code the superadmin hands an influencer
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.influencer_coupons (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                text NOT NULL,
  label               text NOT NULL,
  influencer_handle   text,
  notes               text,
  reward_type         text NOT NULL,
  -- months_free only. Kept NOT NULL with a default so the reward is never ambiguous;
  -- the CHECK below pins it to 0 for percent coupons.
  reward_months       integer NOT NULL DEFAULT 0,
  -- percent_off_yearly only. Same reasoning.
  discount_percent    integer NOT NULL DEFAULT 0,
  is_active           boolean NOT NULL DEFAULT true,
  starts_at           timestamptz,
  ends_at             timestamptz,
  -- NULL = uncapped. The redeem function treats NULL as unlimited.
  max_redemptions     integer,
  current_redemptions integer NOT NULL DEFAULT 0,
  clicks_count        integer NOT NULL DEFAULT 0,
  created_by          uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT influencer_coupons_code_key UNIQUE (code),
  CONSTRAINT influencer_coupons_reward_type_chk
    CHECK (reward_type IN ('months_free', 'percent_off_yearly')),
  -- Exactly one reward is configured, and it is a sane size. A months coupon carries no
  -- percent and vice versa, so a mis-typed admin form cannot create a coupon that does both.
  CONSTRAINT influencer_coupons_reward_shape_chk CHECK (
    (reward_type = 'months_free'
       AND reward_months BETWEEN 1 AND 12 AND discount_percent = 0)
    OR
    (reward_type = 'percent_off_yearly'
       AND discount_percent BETWEEN 1 AND 100 AND reward_months = 0)
  ),
  CONSTRAINT influencer_coupons_max_redemptions_chk
    CHECK (max_redemptions IS NULL OR max_redemptions > 0)
);
CREATE INDEX IF NOT EXISTS idx_influencer_coupons_code   ON public.influencer_coupons (code);
CREATE INDEX IF NOT EXISTS idx_influencer_coupons_active ON public.influencer_coupons (is_active);

-- ---------------------------------------------------------------------------
-- influencer_coupon_redemptions — the ledger a claimed slot is reconciled against
-- ---------------------------------------------------------------------------
-- UNIQUE(coupon_id, redeemer_user_id) makes redemption idempotent per buyer: a retried
-- completion cannot consume a second slot or grant a second set of free months.
CREATE TABLE IF NOT EXISTS public.influencer_coupon_redemptions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id           uuid NOT NULL REFERENCES public.influencer_coupons(id) ON DELETE CASCADE,
  redeemer_user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  redeemer_org_id     uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  plan                text,
  billing             text,
  plan_amount_charged numeric NOT NULL DEFAULT 0,
  discount_amount     numeric NOT NULL DEFAULT 0,
  months_granted      integer NOT NULL DEFAULT 0,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_influencer_redemption UNIQUE (coupon_id, redeemer_user_id)
);
CREATE INDEX IF NOT EXISTS idx_influencer_redemptions_coupon
  ON public.influencer_coupon_redemptions (coupon_id);
CREATE INDEX IF NOT EXISTS idx_influencer_redemptions_user
  ON public.influencer_coupon_redemptions (redeemer_user_id);

-- ---------------------------------------------------------------------------
-- RLS — superadmin reads; every write is service-role
-- ---------------------------------------------------------------------------
-- Note there is NO public read policy. Unlike `promotions` (which the pricing page reads to
-- render banners), an influencer coupon must not be enumerable: the codes are the campaign.
-- Resolution happens server-side through supabaseAdmin, and the click counter is bumped by a
-- SECURITY DEFINER function so the public /r/:code route needs no table access at all.
ALTER TABLE public.influencer_coupons             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.influencer_coupon_redemptions  ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Superadmins read influencer coupons" ON public.influencer_coupons;
CREATE POLICY "Superadmins read influencer coupons" ON public.influencer_coupons
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles
                 WHERE user_roles.user_id = auth.uid()
                   AND user_roles.role = 'superadmin'::public.app_role));

DROP POLICY IF EXISTS "Superadmins read influencer redemptions" ON public.influencer_coupon_redemptions;
CREATE POLICY "Superadmins read influencer redemptions" ON public.influencer_coupon_redemptions
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles
                 WHERE user_roles.user_id = auth.uid()
                   AND user_roles.role = 'superadmin'::public.app_role));

GRANT SELECT ON public.influencer_coupons            TO authenticated;
GRANT SELECT ON public.influencer_coupon_redemptions TO authenticated;
GRANT ALL    ON public.influencer_coupons, public.influencer_coupon_redemptions TO service_role;

-- ---------------------------------------------------------------------------
-- redeem_influencer_coupon — claim a slot, atomically
-- ---------------------------------------------------------------------------
-- Modelled on bump_founder_claim: the cap is enforced by the WHERE clause of a single
-- UPDATE, so concurrent buyers cannot both take slot 100. Returns the reward the caller must
-- apply, which is read off the row the database just claimed — the client's idea of the
-- discount never enters into it.
--
-- Idempotent per buyer: if this user already redeemed this coupon, the existing redemption
-- is returned with redeemed = true and no second slot is consumed.
--
-- `out_coupon_id`, not `coupon_id`: a RETURNS TABLE name becomes a PL/pgSQL variable, and a
-- variable called coupon_id makes the column list of the INSERT into
-- influencer_coupon_redemptions ambiguous ("could refer to either a PL/pgSQL variable or a
-- table column"), which fails at runtime, not at CREATE time. The other three names collide
-- with no column of any table this function writes.
CREATE OR REPLACE FUNCTION public.redeem_influencer_coupon(
  p_code     text,
  p_user_id  uuid,
  p_org_id   uuid,
  p_plan     text,
  p_billing  text,
  p_amount   numeric
)
RETURNS TABLE(
  redeemed         boolean,
  reason           text,
  out_coupon_id    uuid,
  reward_type      text,
  reward_months    integer,
  discount_percent integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_coupon   record;
  v_claimed  record;
  v_prior    record;
  v_discount numeric;
BEGIN
  redeemed := false; reason := 'not_found';
  out_coupon_id := NULL; reward_type := NULL; reward_months := 0; discount_percent := 0;

  SELECT * INTO v_coupon
  FROM public.influencer_coupons
  WHERE code = upper(btrim(p_code));

  IF NOT FOUND THEN RETURN NEXT; RETURN; END IF;

  out_coupon_id := v_coupon.id;
  reward_type := v_coupon.reward_type;

  -- Already redeemed by this buyer: report the reward again so a retried completion is a
  -- no-op rather than a double grant.
  SELECT * INTO v_prior
  FROM public.influencer_coupon_redemptions
  WHERE influencer_coupon_redemptions.coupon_id = v_coupon.id
    AND redeemer_user_id = p_user_id;
  IF FOUND THEN
    redeemed := true; reason := 'already_redeemed';
    reward_months := v_prior.months_granted;
    discount_percent := v_coupon.discount_percent;
    RETURN NEXT; RETURN;
  END IF;

  IF NOT v_coupon.is_active THEN reason := 'inactive'; RETURN NEXT; RETURN; END IF;
  IF v_coupon.starts_at IS NOT NULL AND v_coupon.starts_at > now() THEN
    reason := 'not_started'; RETURN NEXT; RETURN;
  END IF;
  IF v_coupon.ends_at IS NOT NULL AND v_coupon.ends_at < now() THEN
    reason := 'expired'; RETURN NEXT; RETURN;
  END IF;
  -- percent_off_yearly is an annual-only offer, same rule as a qualifying referral.
  IF v_coupon.reward_type = 'percent_off_yearly'
     AND lower(COALESCE(p_billing, '')) NOT IN ('yearly', 'annual', 'annually') THEN
    reason := 'yearly_only'; RETURN NEXT; RETURN;
  END IF;

  -- Claim the slot. The cap lives in the WHERE clause, so this is the only place a
  -- redemption can be authorised and two concurrent callers cannot both win the last one.
  UPDATE public.influencer_coupons
     SET current_redemptions = current_redemptions + 1,
         updated_at = now()
   WHERE id = v_coupon.id
     AND is_active
     AND current_redemptions < COALESCE(max_redemptions, 2147483647)
  RETURNING * INTO v_claimed;

  IF NOT FOUND THEN reason := 'cap_reached'; RETURN NEXT; RETURN; END IF;

  -- p_amount is the plan price BEFORE this coupon's discount, so both columns are derived
  -- from one input and cannot disagree: what was saved, and what was actually charged for
  -- the plan. Storage is never part of p_amount — the caller adds it after the discount.
  v_discount := CASE WHEN v_claimed.reward_type = 'percent_off_yearly'
                     THEN round(COALESCE(p_amount, 0) * v_claimed.discount_percent / 100.0)
                     ELSE 0 END;

  INSERT INTO public.influencer_coupon_redemptions (
    coupon_id, redeemer_user_id, redeemer_org_id, plan, billing,
    plan_amount_charged, discount_amount, months_granted
  ) VALUES (
    v_claimed.id, p_user_id, p_org_id, p_plan, p_billing,
    GREATEST(COALESCE(p_amount, 0) - v_discount, 0),
    v_discount,
    CASE WHEN v_claimed.reward_type = 'months_free' THEN v_claimed.reward_months ELSE 0 END
  )
  ON CONFLICT (coupon_id, redeemer_user_id) DO NOTHING;

  redeemed := true; reason := 'ok';
  reward_months := CASE WHEN v_claimed.reward_type = 'months_free'
                        THEN v_claimed.reward_months ELSE 0 END;
  discount_percent := CASE WHEN v_claimed.reward_type = 'percent_off_yearly'
                           THEN v_claimed.discount_percent ELSE 0 END;
  RETURN NEXT;
END;
$fn$;

REVOKE ALL ON FUNCTION public.redeem_influencer_coupon(text, uuid, uuid, text, text, numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.redeem_influencer_coupon(text, uuid, uuid, text, text, numeric) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_influencer_coupon(text, uuid, uuid, text, text, numeric) TO service_role;

-- ---------------------------------------------------------------------------
-- bump_share_code_click — the counter behind the shareable /r/:code link
-- ---------------------------------------------------------------------------
-- One function for both code kinds so /r/:code has a single call site: an influencer coupon
-- first, else a user's referral code (whose clicks_count had no writer at all until now).
--
-- SECURITY DEFINER and callable by anon: the route is public by definition, and this is the
-- only thing an anonymous caller may do to either table. It deliberately returns just the
-- kind, never the coupon's terms — otherwise it would be an oracle for probing which codes
-- exist and what they are worth. An unknown code returns 'none', exactly like a real one
-- that has been exhausted.
CREATE OR REPLACE FUNCTION public.bump_share_code_click(p_code text)
RETURNS TABLE(kind text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_code text := upper(btrim(COALESCE(p_code, '')));
  v_id   uuid;
BEGIN
  kind := 'none';
  IF v_code = '' THEN RETURN NEXT; RETURN; END IF;

  UPDATE public.influencer_coupons
     SET clicks_count = clicks_count + 1, updated_at = now()
   WHERE code = v_code
  RETURNING id INTO v_id;
  IF FOUND THEN kind := 'coupon'; RETURN NEXT; RETURN; END IF;

  UPDATE public.referral_codes
     SET clicks_count = clicks_count + 1, updated_at = now()
   WHERE code = v_code AND is_active
  RETURNING id INTO v_id;
  IF FOUND THEN kind := 'referral'; RETURN NEXT; RETURN; END IF;

  RETURN NEXT;
END;
$fn$;

REVOKE ALL ON FUNCTION public.bump_share_code_click(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.bump_share_code_click(text) TO anon, authenticated, service_role;

COMMIT;
