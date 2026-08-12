-- ============================================================================
-- Make the "500 GB Included" promise real
-- ============================================================================
-- 20260812000000_align_pricing_to_config.sql set plans.storage_included_gb to
-- 500 — the figure the plan cards show — but deliberately left plans.max_storage_mb
-- alone, because that column is what the app actually enforces and raising it is a
-- real Backblaze cost rather than a pricing-copy fix. It left the gap on record:
--
--   Creator     card: 500 GB    enforced: 10 GB   (10240 MB)
--   Studio      card: 500 GB    enforced: 50 GB   (51200 MB)
--   Growth      card: 500 GB    enforced: 100 GB  (102400 MB)
--
-- That decision has now been made: every subscription plan gets the 500 GB it is
-- sold with. 512000 MB = 500 × 1024, matching how the rest of the app converts.
--
-- Enterprise is untouched — its storage is "Unlimited (Custom)" and its row already
-- carries a 10 TB ceiling, which is a negotiated figure, not a card promise.
--
-- Idempotent. Safe to re-run.
-- ============================================================================

BEGIN;

UPDATE public.plans
SET max_storage_mb = 512000
WHERE code IN ('CREATOR', 'STUDIO', 'GROWTH');

COMMIT;

-- ============================================================================
-- AFTER RUNNING
-- ============================================================================
-- Already applied to Ryzion-dev (bdjulmenjmdsngmqnwnn) on 2026-08-12, together
-- with the DML of 20260812000000, which had never reached that project. Verify
-- with:
--
--   SELECT code, storage_included_gb, max_storage_mb FROM public.plans;
--
-- Both columns must agree: 500 / 512000 on Creator, Studio and Growth. If they
-- diverge again, the card is over-promising and the app is the one telling the
-- truth to the customer.
-- ============================================================================
