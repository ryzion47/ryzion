-- Price cut: Creator plan to ₹599 list / ₹499 founder, and the storage add-on tiers rescaled
-- around 1 TB = ₹1,199/mo (down from ₹1,500) with a smoothly decreasing ₹/GB curve. Mirrors
-- pricing.config.ts (list price + STORAGE_TIERS) and promotion.ts (founder custom_price).
--
-- The charge is priced from pricing.config BUSINESS_PLANS (list) and the founder custom_price;
-- these DB rows drive the pricing-page display and the server's DB-backed promotions, so they
-- must move together or the page quotes one number and the checkout charges another.
BEGIN;

-- 1. Creator list price (plans table feeds the pricing-page merge). price_yearly = 12× list.
UPDATE public.plans SET price_monthly = 599, price_yearly = 7188 WHERE code = 'CREATOR';

-- 2. Creator founder price (the DB promotions row the server prices from). Only the creator key
--    changes; starter/premium/studio/growth keep their founder prices.
UPDATE public.promotions
SET custom_price = jsonb_set(coalesce(custom_price, '{}'::jsonb), '{creator}', '499'::jsonb)
WHERE type = 'founder_member';

-- 3. Storage tiers rescaled (monthly). Quote-only tiers (price_monthly <= 0) untouched.
UPDATE public.storage_pricing_packs SET price_monthly = CASE code
    WHEN '100GB' THEN 179
    WHEN '250GB' THEN 349
    WHEN '500GB' THEN 649
    WHEN '1TB'   THEN 1199
    WHEN '2TB'   THEN 2199
    ELSE price_monthly
  END
WHERE code IN ('100GB', '250GB', '500GB', '1TB', '2TB');

-- 4. Recompute yearly at the 25% annual discount (shown /mo × 12 — see STORAGE_ANNUAL_MULTIPLIER
--    in pricing.config.ts), so the /mo shown and the yearly total billed cannot disagree.
UPDATE public.storage_pricing_packs
SET price_yearly = round(price_monthly * 0.75) * 12
WHERE price_monthly > 0;

COMMIT;
