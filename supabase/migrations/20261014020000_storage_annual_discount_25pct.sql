-- Follow-up to 20261014010000: the storage annual discount is set to 25% (not 20%), so yearly
-- storage reads as "3 months free" — a stronger pull to annual prepay than the 20% plan
-- discount, which storage's margin comfortably affords (yearly 1 TB = ₹1,125/mo = ₹13,500/yr).
-- Kept as a separate migration because the 20% one may already have run on some environments.
--
-- Charged as the shown per-month rate × 12 (round(price_monthly * 0.75) * 12), matching
-- STORAGE_ANNUAL_MULTIPLIER in pricing.config.ts, so the /mo shown and the yearly total billed
-- cannot disagree by rounding. Quote-only tiers (price_monthly <= 0) are left untouched.
BEGIN;

UPDATE public.storage_pricing_packs
SET price_yearly = round(price_monthly * 0.75) * 12
WHERE price_monthly > 0;

COMMIT;
