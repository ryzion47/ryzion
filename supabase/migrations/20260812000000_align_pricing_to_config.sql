-- ============================================================================
-- Align the pricing tables with src/lib/pricing.config.ts
-- ============================================================================
-- The public pricing page now reads plans, storage_pricing_packs, pricing_offers
-- and pricing_cms from Postgres (see getPublicPricingData). Before this, it
-- returned hardcoded empty arrays and fell back to pricing.config.ts, so these
-- rows had never been rendered to a customer — and they had drifted a long way
-- from the config:
--
--                       seeded          config / live page
--   Creator             ₹599            ₹1,098
--   Studio              ₹1,299          ₹1,798
--   Creator storage     10 GB           500 GB
--   Creator seats       3               1
--   Storage tiers       50 / 200 GB     100 / 250 GB
--
-- pricing.config.ts is authoritative, and not merely because it is what the page
-- shows today: resolvePromotion() prices every checkout from it (auth.functions,
-- settings.functions, invitation.functions). Had the read path gone live against
-- the old rows, the page would have quoted ₹599 while Razorpay charged ₹1,098.
--
-- Idempotent. Safe to re-run, and safe to run before or after the app deploy —
-- an empty table simply means the page keeps using the static fallback.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Subscription plans
-- ---------------------------------------------------------------------------
-- headline stays NULL and features stays '[]' deliberately. PricingPage treats
-- both as "not set" and falls through to the config's copy, so marketing text
-- keeps exactly one home instead of being duplicated into SQL where it would
-- silently diverge. Only the numbers the Control Center edits live here.
--
-- offer_price_* is NULL rather than a discounted figure: the founder discount is
-- applied by resolvePromotion via ACTIVE_PROMOTIONS / the promotions table, not
-- by this column. Leaving a stale value here would give the same plan two
-- different discounted prices depending on which code path asked.
-- Only pricing and display columns are touched. max_events, max_clients and
-- max_storage_mb are entitlements — what a customer may actually do — and the
-- config says nothing about them, so they keep whatever the earlier seed set.
-- Rewriting them here would change product limits under the guise of a pricing fix.
INSERT INTO public.plans (
  code, name, headline, price_monthly, price_yearly,
  offer_price_monthly, offer_price_yearly,
  storage_included_gb, max_team_members,
  features, active
) VALUES
  ('CREATOR',    'Creator',    NULL, 1098, 13176, NULL, NULL,   500,     1, '[]'::jsonb, true),
  ('STUDIO',     'Studio',     NULL, 1798, 21576, NULL, NULL,   500,    10, '[]'::jsonb, true),
  ('GROWTH',     'Growth',     NULL, 2499, 29988, NULL, NULL,   500,    30, '[]'::jsonb, true),
  -- -1 is the app's "contact us" sentinel; resolvePromotion short-circuits on it.
  ('ENTERPRISE', 'Enterprise', NULL,   -1,    -1, NULL, NULL, 99999, 99999, '[]'::jsonb, true)
ON CONFLICT (code) DO UPDATE SET
  name                = EXCLUDED.name,
  headline            = NULL,
  price_monthly       = EXCLUDED.price_monthly,
  price_yearly        = EXCLUDED.price_yearly,
  offer_price_monthly = NULL,
  offer_price_yearly  = NULL,
  storage_included_gb = EXCLUDED.storage_included_gb,
  max_team_members    = EXCLUDED.max_team_members,
  features            = '[]'::jsonb,
  active              = true;

-- Any plan not in the config must not appear on the public page. Deactivated
-- rather than deleted: subscriptions rows may still reference the code.
UPDATE public.plans
SET active = false
WHERE code NOT IN ('CREATOR', 'STUDIO', 'GROWTH', 'ENTERPRISE');

-- ---------------------------------------------------------------------------
-- 2. Storage add-on packs
-- ---------------------------------------------------------------------------
-- The codes matter as much as the prices. PricingPage derives each tier's id as
-- `code.toLowerCase()`, and the signup and onboarding paths then look that id up
-- with STORAGE_TIERS.find(s => s.id === ...) (auth.functions.ts:1101 and three
-- more). The seeded codes were STORAGE_50 / STORAGE_200, which lowercase to
-- "storage_50" and match no config id — so a customer selecting storage on the
-- pricing page would have had it silently dropped at checkout. These codes
-- lowercase to 100gb / 250gb / 500gb / 1tb / 2tb / 5tb, matching STORAGE_TIERS.
--
-- size_gb is decimal (1000/2000/5000), matching the config, because the ids and
-- the "1 TB" labels are derived from these numbers.
INSERT INTO public.storage_pricing_packs (code, name, size_gb, price_monthly, price_yearly, active)
VALUES
  ('100GB', '100 GB',  100,  199,  1791, true),
  ('250GB', '250 GB',  250,  399,  3591, true),
  ('500GB', '500 GB',  500,  799,  7191, true),
  ('1TB',   '1 TB',   1000, 1500, 13500, true),
  ('2TB',   '2 TB',   2000, 2800, 25200, true),
  -- Quote-only tier, same -1 sentinel as Enterprise.
  ('5TB',   '5 TB',   5000,   -1,    -1, true)
ON CONFLICT (code) DO UPDATE SET
  name          = EXCLUDED.name,
  size_gb       = EXCLUDED.size_gb,
  price_monthly = EXCLUDED.price_monthly,
  price_yearly  = EXCLUDED.price_yearly,
  active        = true;

-- Retire the old tier codes. Deactivated, not deleted, for the same reason.
UPDATE public.storage_pricing_packs
SET active = false
WHERE code NOT IN ('100GB', '250GB', '500GB', '1TB', '2TB', '5TB');

-- ---------------------------------------------------------------------------
-- 3. The offer banner
-- ---------------------------------------------------------------------------
-- Wording corrected. The banner claimed a flat "25% Off" while the founder
-- discount is 9% on Creator (₹1,098 → ₹998), 17% on Studio and 20% on Growth;
-- 25% is annual_discount, which only applies to yearly billing. discount_percent
-- is display metadata only — resolvePromotion never reads it — so it is set to
-- the largest honest monthly figure rather than left overstating the offer.
--
-- countdown_end_at is cleared. The seeded value expires within a day of this
-- migration, and an expired countdown now genuinely withdraws the discount at
-- checkout, not just on the page. Set a real date from the Control Center.
UPDATE public.pricing_offers
SET banner_text      = 'Founder pricing — save up to 20% on subscriptions, 25% on yearly billing',
    badge_label      = 'FOUNDER LAUNCH',
    discount_percent = 20,
    countdown_end_at = NULL,
    active           = true
WHERE code = 'FOUNDER_OFFER';

-- Create it if this environment was never seeded, so the Control Center has a
-- row to edit. adminUpdatePricingOffer targets the oldest row by created_at.
INSERT INTO public.pricing_offers (code, banner_text, badge_label, discount_percent, countdown_end_at, active)
SELECT 'FOUNDER_OFFER',
       'Founder pricing — save up to 20% on subscriptions, 25% on yearly billing',
       'FOUNDER LAUNCH', 20, NULL, true
WHERE NOT EXISTS (SELECT 1 FROM public.pricing_offers);

-- ---------------------------------------------------------------------------
-- 4. The founder campaign's prices
-- ---------------------------------------------------------------------------
-- resolvePromotion now takes its campaigns from this table instead of only the
-- hardcoded ACTIVE_PROMOTIONS list, which means custom_price here decides what
-- founder customers are charged. The seeded row disagreed sharply with the list
-- that has actually been billing:
--
--                 promotions row    ACTIVE_PROMOTIONS (live)
--   creator       ₹499              ₹998
--   studio        ₹999              ₹1,498
--
-- Left alone, switching to the table would have halved Creator's founder price
-- to ₹499 against a ₹1,098 list — a 55% discount nobody agreed to. These are set
-- to the figures customers are being charged today.
UPDATE public.promotions
SET custom_price = '{"starter": 399, "premium": 699, "creator": 998, "studio": 1498, "growth": 1999}'::jsonb
WHERE slug = 'founding-member';

-- ---------------------------------------------------------------------------
-- 5. Stale pricing CMS rows
-- ---------------------------------------------------------------------------
-- These four rows (hero, personal_plans, addons, faqs) have never been rendered:
-- getPublicPricingData returned a filesystem stub, so the page has always used the
-- fallbacks in pricing.config.ts and PricingPage. Now that the read path is real,
-- they would go live as-is — and two of them contradict the page they would appear
-- on. The faqs row states "Creator includes 10 GB, Studio 50 GB, Growth 100 GB"
-- while the plan cards above it say 500 GB, and promises "a permanent 25% discount
-- lock on all plans" when the monthly founder saving is 9-20%.
--
-- Deleted rather than rewritten: whatever is here becomes public copy, and the
-- honest default is the text already being served. The Control Center writes these
-- rows, so anything set there from now on is deliberate.
DELETE FROM public.pricing_cms WHERE key IN ('hero', 'personal_plans', 'addons', 'faqs');

COMMIT;

-- ============================================================================
-- AFTER RUNNING
-- ============================================================================
-- Load /pricing and confirm Creator reads ₹998 (founder) struck through from
-- ₹1,098, Studio ₹1,498, Growth ₹1,999, and that storage shows 100 GB ₹199
-- through 2 TB ₹2,800 with 5 TB as a quote. Those are the same numbers the page
-- served from the static config beforehand: if anything moved, the DB and the
-- config have diverged again and the config is what customers get billed.
--
-- ORDER: run this BEFORE deploying the app. The currently deployed build ignores
-- these tables entirely, so applying it early changes nothing; deploying first
-- would put the unaligned rows straight on the public page.
--
-- STILL UNRESOLVED, needs a decision rather than a migration:
--
--   * Included storage. The plan cards promise "500 GB Included" but
--     plans.max_storage_mb is 10240 — 10 GB — and that is the figure the app
--     enforces. Customers are being shown 50x the storage they can actually use.
--     Left untouched here because raising the entitlement to 500 GB is a real
--     Backblaze cost, and lowering the promise is a pricing change.
--
--   * Creator team seats. The plan card says "1 Team Member (Admin)", the FAQ on
--     the same page says "up to 3 team members", and plans.max_team_members was 3.
--     This migration writes 1, matching the card. If 3 is correct, change both the
--     card in pricing.config.ts and this migration together.
--
--   * founder_limit is 100 with current_claims at 0, and the cap is now actually
--     enforced — the campaign closes itself after the 100th founder signup.
-- ============================================================================
