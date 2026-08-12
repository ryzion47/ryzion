-- ============================================================================
-- FIX 1 · Column-scope anonymous read on invitation_accounts
-- MUST run before 20260725070000_client_password_tracking, which adds
-- initial_password to this table. anon currently holds SELECT on ALL columns
-- for any row where status='published', so that migration would publish
-- plaintext passwords to logged-out visitors.
-- Public wedding pages are served via getPublicInvitation(), which uses the
-- service-role client, so this does not affect them.
-- ============================================================================
BEGIN;

REVOKE SELECT ON public.invitation_accounts FROM anon;

GRANT SELECT (
  id, bride_name, groom_name, event_date,
  slug, public_slug, website_name, slug_status,
  story, venue_address, template_id, status, published_at
) ON public.invitation_accounts TO anon;

COMMIT;

-- Verify: should list only the columns above.
-- select column_name from information_schema.column_privileges
--  where table_name='invitation_accounts' and grantee='anon' order by 1;
