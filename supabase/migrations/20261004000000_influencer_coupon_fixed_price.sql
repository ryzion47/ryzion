-- Influencer coupons: a third reward type, `fixed_price`.
--
-- Sets the yearly PLAN price to an exact amount the superadmin chooses (a negotiated price
-- for a specific buyer), e.g. ₹111. Yearly-only, like percent_off_yearly. Storage/add-ons are
-- still charged on top at full price — the fixed amount covers the plan only, exactly as the
-- percent and months rewards leave storage untouched.
--
-- Mirrors src/lib/influencer-coupon.ts (applyFixedPrice + the reward-shape rules) and the
-- quote/preview paths. The authoritative charge still flows through redeem_influencer_coupon()
-- below, which records plan_amount_charged = the fixed price (never more than the plan).

begin;

-- 1. New column — null for the two existing reward types.
ALTER TABLE public.influencer_coupons
  ADD COLUMN IF NOT EXISTS fixed_price_inr numeric;

-- 2. Allow the new reward_type value.
ALTER TABLE public.influencer_coupons
  DROP CONSTRAINT IF EXISTS influencer_coupons_reward_type_chk;
ALTER TABLE public.influencer_coupons
  ADD CONSTRAINT influencer_coupons_reward_type_chk
    CHECK (reward_type IN ('months_free', 'percent_off_yearly', 'fixed_price'));

-- 3. Shape: exactly one reward is configured. Existing months/percent rows have
--    fixed_price_inr NULL (the column default), so they satisfy the tightened branches.
ALTER TABLE public.influencer_coupons
  DROP CONSTRAINT IF EXISTS influencer_coupons_reward_shape_chk;
ALTER TABLE public.influencer_coupons
  ADD CONSTRAINT influencer_coupons_reward_shape_chk CHECK (
    (reward_type = 'months_free'
       AND reward_months BETWEEN 1 AND 12 AND discount_percent = 0 AND fixed_price_inr IS NULL)
    OR
    (reward_type = 'percent_off_yearly'
       AND discount_percent BETWEEN 1 AND 100 AND reward_months = 0 AND fixed_price_inr IS NULL)
    OR
    (reward_type = 'fixed_price'
       AND fixed_price_inr IS NOT NULL AND fixed_price_inr >= 0
       AND reward_months = 0 AND discount_percent = 0)
  );

-- 4. Teach the redemption function the new reward. Two changes from the original
--    (20260821000000): the yearly-only gate now also covers fixed_price, and the discount
--    for a fixed_price coupon is whatever brings p_amount down to fixed_price_inr (never
--    negative, so a fixed price set above the plan simply applies no discount).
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
  -- percent_off_yearly and fixed_price are annual-only offers.
  IF v_coupon.reward_type IN ('percent_off_yearly', 'fixed_price')
     AND lower(COALESCE(p_billing, '')) NOT IN ('yearly', 'annual', 'annually') THEN
    reason := 'yearly_only'; RETURN NEXT; RETURN;
  END IF;

  UPDATE public.influencer_coupons
     SET current_redemptions = current_redemptions + 1,
         updated_at = now()
   WHERE id = v_coupon.id
     AND is_active
     AND current_redemptions < COALESCE(max_redemptions, 2147483647)
  RETURNING * INTO v_claimed;

  IF NOT FOUND THEN reason := 'cap_reached'; RETURN NEXT; RETURN; END IF;

  -- p_amount is the plan price BEFORE this coupon's discount. Storage is never part of it —
  -- the caller adds it after the discount.
  v_discount := CASE
                  WHEN v_claimed.reward_type = 'percent_off_yearly'
                    THEN round(COALESCE(p_amount, 0) * v_claimed.discount_percent / 100.0)
                  WHEN v_claimed.reward_type = 'fixed_price'
                    THEN GREATEST(COALESCE(p_amount, 0) - COALESCE(v_claimed.fixed_price_inr, 0), 0)
                  ELSE 0
                END;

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

commit;
