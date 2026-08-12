-- Studio branding had nowhere to live. `profiles` carries the studio's business identity
-- (studio, legal_name, gstin, website) but a profile is one person, and the client portal has
-- to resolve branding from the *organization* a client belongs to — it has no way to know
-- which human to ask. So the logo goes on `organizations`, next to name and slug.
--
-- This also gives `profiles.preferences.portal_branding` ("Show studio logo") something to
-- switch. That toggle has shipped since the settings page was written and has never had a
-- logo to show or hide.
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS logo_url TEXT;

COMMENT ON COLUMN public.organizations.logo_url IS
  'Public URL of the studio logo in the ryzion-media bucket. Written only by an owner, via updateOrganizationLogo. NULL means fall back to the workspace name.';

-- Deliberately NOT granted to `authenticated`.
--
-- 20260808000000 revoked table-wide UPDATE on organizations and re-granted an enumerated
-- column list, precisely so that "a column added later is not writable by `authenticated`
-- until it is added here". logo_url is such a column and it stays off that list: the only
-- write path is updateOrganizationLogo, which runs as service_role and checks that the
-- caller is the workspace owner.
--
-- An owner-only RLS policy was drafted here and removed. It would have been worse than
-- nothing: `org admins update organizations` (20260718081955) already permits UPDATE for
-- owner AND admin, and RLS policies are permissive — they OR together. A second policy can
-- only widen access, never narrow it. So an "owners update organization branding" policy
-- would enforce nothing while advertising owner-only enforcement, and the moment anyone
-- added logo_url to the column grant, admins would be able to write it through the older
-- policy. Owner-only lives in one place, in application code, where it is actually checked.
