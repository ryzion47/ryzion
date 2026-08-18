-- Invoice & quotation PDF engine
--
-- Adds the tracking columns the PDF renderer writes back after it stores a generated
-- document in Backblaze (module "invoices"). The bytes themselves live in `storage_assets`
-- so they roll into `storage_usage_by_org.document_count`; these columns just point a
-- proposal / invoice at its object key and record when it was produced.
--
-- `quote_number` gives a quotation the same human-facing, per-org sequential identifier an
-- invoice already has (INV-YYYY-NNNN → QUO-YYYY-NNNN). It stays null until the quotation is
-- first rendered, so existing proposals are untouched.

BEGIN;

ALTER TABLE public.crm_proposals
  ADD COLUMN IF NOT EXISTS quote_number     TEXT,
  ADD COLUMN IF NOT EXISTS pdf_object_key   TEXT,
  ADD COLUMN IF NOT EXISTS pdf_generated_at TIMESTAMPTZ;

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS pdf_object_key   TEXT,
  ADD COLUMN IF NOT EXISTS pdf_generated_at TIMESTAMPTZ;

-- A signed booking becomes a project, and Finance derives its invoice from that project rather
-- than an invoices row (getInvoiceWithPayments resolves a project id as an invoice). So the
-- booking invoice's stored PDF is keyed to the project.
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS pdf_object_key   TEXT,
  ADD COLUMN IF NOT EXISTS pdf_generated_at TIMESTAMPTZ;

-- One quote_number per organization. Partial so the many null rows never collide.
CREATE UNIQUE INDEX IF NOT EXISTS uq_crm_proposals_quote_number
  ON public.crm_proposals (organization_id, quote_number)
  WHERE quote_number IS NOT NULL;

COMMIT;
