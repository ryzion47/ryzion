-- ============================================================================
-- Portfolio sites — a public business/portfolio website per studio
-- ============================================================================
-- The Studio-plan "Portfolio Site" feature (distinct from the wedding-invitation builder):
-- a public page at `<slug>.ryzionos.com` (or the studio's own custom domain) that shows a
-- curated portfolio of photos and videos, free to view and download.
--
-- One site per organisation. Media is NOT copied here — `sections` references existing
-- gallery_albums / storage_assets ids, so the portfolio is pure curation over the media the
-- studio already uploaded. The public render path reads through the service role (like the
-- client portal), so there is no public table grant; RLS below only lets org members edit.
--
-- `slug` is the subdomain label. Its SHAPE is enforced by a CHECK; the reserved-word list and
-- availability are enforced in the server function (validatePortfolioSlug in portfolio-slug.ts),
-- since a word list does not belong in a CHECK.
--
-- Custom domains are modelled now (launch scope): `custom_domain` + a verification token and
-- flag. The verification flow (TXT record) and TLS wiring live in the server layer.
--
-- Idempotent: CREATE ... IF NOT EXISTS, policies dropped-then-created.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.portfolio_sites (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id          uuid NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  -- The subdomain label. NULL until the studio picks one. UNIQUE so two studios can't collide.
  slug                     text UNIQUE,
  is_published             boolean NOT NULL DEFAULT false,
  display_name             text,
  tagline                  text,
  about_md                 text,
  contact_email            text,
  contact_phone            text,
  socials                  jsonb NOT NULL DEFAULT '{}'::jsonb,
  theme                    jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Ordered sections: [{ id, title, kind: 'gallery'|'about'|'contact', album_id?, asset_ids? }]
  sections                 jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Custom domain (the studio's own): pointed here once the TXT token is verified.
  custom_domain            text UNIQUE,
  custom_domain_verified   boolean NOT NULL DEFAULT false,
  custom_domain_verify_token text,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now(),
  -- Shape only (3–30 chars, lowercase alnum + hyphen, no edge hyphen). Reserved words + real
  -- availability are the server's job. NULL is allowed (site created before a slug is chosen).
  CONSTRAINT portfolio_slug_shape CHECK (
    slug IS NULL OR slug ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$'
  )
);

CREATE INDEX IF NOT EXISTS idx_portfolio_sites_slug   ON public.portfolio_sites (slug);
CREATE INDEX IF NOT EXISTS idx_portfolio_sites_domain ON public.portfolio_sites (custom_domain);
CREATE INDEX IF NOT EXISTS idx_portfolio_sites_org    ON public.portfolio_sites (organization_id);

-- ---------------------------------------------------------------------------
-- RLS — org members edit; the public site is rendered server-side (service role),
-- so there is NO anon/authenticated read grant on the table.
-- ---------------------------------------------------------------------------
ALTER TABLE public.portfolio_sites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members manage their portfolio" ON public.portfolio_sites;
CREATE POLICY "Org members manage their portfolio" ON public.portfolio_sites
  FOR ALL TO authenticated
  USING (
    public.is_org_member(auth.uid(), organization_id)
    OR public.has_role(auth.uid(), 'superadmin'::public.app_role)
  )
  WITH CHECK (
    public.is_org_member(auth.uid(), organization_id)
    OR public.has_role(auth.uid(), 'superadmin'::public.app_role)
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.portfolio_sites TO authenticated;
GRANT ALL ON public.portfolio_sites TO service_role;

COMMIT;
