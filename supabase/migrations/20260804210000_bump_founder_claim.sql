-- Migration: Atomic bump function for promotion claims (enforces founder_limit cap under concurrency).
CREATE OR REPLACE FUNCTION public.bump_founder_claim(promo_slug text)
RETURNS TABLE(current_claims int, founder_limit int, cap_reached boolean)
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
  updated_row RECORD;
BEGIN
  UPDATE public.promotions
     SET current_claims = COALESCE(current_claims, 0) + 1,
         updated_at = now()
   WHERE slug = promo_slug
     AND status = 'active'
     AND COALESCE(current_claims, 0) < COALESCE(founder_limit, 999999999)
  RETURNING promotions.current_claims, promotions.founder_limit
    INTO updated_row;

  IF FOUND THEN
    current_claims := updated_row.current_claims;
    founder_limit := updated_row.founder_limit;
    cap_reached := false;
    RETURN NEXT;
  ELSE
    -- Cap already reached OR promo not active — return current state, cap_reached=true.
    SELECT promotions.current_claims, promotions.founder_limit
      INTO current_claims, founder_limit
      FROM public.promotions
     WHERE slug = promo_slug;
    cap_reached := true;
    RETURN NEXT;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.bump_founder_claim(text) TO service_role;
