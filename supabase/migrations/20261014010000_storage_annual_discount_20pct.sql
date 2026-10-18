-- Storage add-ons were charged with a hardcoded 25% annual discount (price_yearly =
-- price_monthly * 12 * 0.75), the founder-only rate, while the pricing page displays the
-- standard 20% (₹1,200/mo = ₹14,400/yr for 1 TB). Display and charge never matched.
--
-- Align the authoritative packs to the standard 20% annual discount, matching
-- STORAGE_ANNUAL_MULTIPLIER (0.8) in pricing.config.ts and the pricing page. resolveStoragePack
-- reads price_yearly from this table, so this is the number customers are actually billed.
--
-- Charged as the shown per-month rate × 12 (round(price_monthly * 0.8) * 12), so the /mo price
-- the pricing page and signup show and the yearly total billed can never disagree by rounding.
-- Quote-only tiers (price_monthly <= 0, e.g. the 5 TB tier at -1) are left untouched.
BEGIN;

UPDATE public.storage_pricing_packs
SET price_yearly = round(price_monthly * 0.8) * 12
WHERE price_monthly > 0;

COMMIT;
