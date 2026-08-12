-- The GST rate was never stored. `crm_proposals` carried `gst_enabled` plus the three money
-- columns, and the rate itself lived as a literal `0.18` in the proposal builder and as the
-- string "18%" in three separate views. A studio on a different slab -- 5% and 12% are both
-- ordinary for event services -- had no way to say so, and a proposal rendered months later
-- would relabel itself if the literal ever changed.
--
-- 18 is the correct backfill, not merely a convenient default: every existing row had its
-- gst_amount computed at 18% by the old literal, so stamping 18 on them keeps the stored
-- amount and the stored rate consistent with each other.
ALTER TABLE public.crm_proposals
  ADD COLUMN IF NOT EXISTS gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18;

-- A percentage, not a multiplier. The builder divides by 100; storing 0.18 here would be a
-- silent 100x error on every total, so the upper bound is deliberately 100 and not 1.
ALTER TABLE public.crm_proposals
  DROP CONSTRAINT IF EXISTS crm_proposals_gst_rate_range;
ALTER TABLE public.crm_proposals
  ADD CONSTRAINT crm_proposals_gst_rate_range CHECK (gst_rate >= 0 AND gst_rate <= 100);

COMMENT ON COLUMN public.crm_proposals.gst_rate IS
  'GST percentage applied when gst_enabled is true, e.g. 18 for 18%. Amounts stay exclusive: subtotal excludes GST, gst_amount is the tax, total_amount is their sum.';
