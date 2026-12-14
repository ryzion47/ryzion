-- Invitation Pro: a second, fully independent website per invitation account.
--
-- Invitation Pro was sold as "two separate websites with separate URLs", but there was only ever
-- one document per account. The second site now gets its own URL, template and content, stored
-- alongside the first on the same row — so the existing owner RLS policy on invitation_accounts
-- (auth.uid() = user_id) already covers it and no new policy is needed.
--
-- Additive and idempotent: every column is nullable and IF NOT EXISTS, so applying this changes
-- nothing for current accounts. The app reads these columns defensively and treats their absence
-- as "no second site", so code can ship ahead of the migration without breaking anything.

BEGIN;

ALTER TABLE public.invitation_accounts
  ADD COLUMN IF NOT EXISTS secondary_slug TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS secondary_website_name TEXT,
  ADD COLUMN IF NOT EXISTS secondary_template_id TEXT,
  ADD COLUMN IF NOT EXISTS secondary_builder_document JSONB,
  ADD COLUMN IF NOT EXISTS secondary_published_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_invitation_accounts_secondary_slug
  ON public.invitation_accounts (secondary_slug);

-- A URL must identify exactly one site. UNIQUE covers secondary-vs-secondary; this trigger covers
-- the cross-column case (one account's second site claiming another account's first-site URL, or
-- the reverse), which a plain constraint cannot express.
CREATE OR REPLACE FUNCTION public.invitation_slug_cross_check()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.secondary_slug IS NOT NULL THEN
    IF NEW.secondary_slug = NEW.public_slug OR NEW.secondary_slug = NEW.slug THEN
      RAISE EXCEPTION 'secondary_slug must differ from this account''s own URL'
        USING ERRCODE = 'unique_violation';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.invitation_accounts o
      WHERE o.id <> NEW.id AND (o.public_slug = NEW.secondary_slug OR o.slug = NEW.secondary_slug)
    ) THEN
      RAISE EXCEPTION 'URL "%" is already taken', NEW.secondary_slug
        USING ERRCODE = 'unique_violation';
    END IF;
  END IF;

  IF NEW.public_slug IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.invitation_accounts o
    WHERE o.id <> NEW.id AND o.secondary_slug = NEW.public_slug
  ) THEN
    RAISE EXCEPTION 'URL "%" is already taken', NEW.public_slug
      USING ERRCODE = 'unique_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_invitation_slug_cross_check ON public.invitation_accounts;
CREATE TRIGGER trg_invitation_slug_cross_check
  BEFORE INSERT OR UPDATE OF public_slug, slug, secondary_slug
  ON public.invitation_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.invitation_slug_cross_check();

COMMIT;
