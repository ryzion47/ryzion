-- Repair grant for waitlist_signups.
--
-- The dev database applied 20260826000000 before the GRANT was added to that file, so service_role
-- was left without table privileges (PostgREST returned 42501). This grant is idempotent and is
-- also present in 20260826000000 now, so on a fresh apply (prod) this file is a harmless no-op; it
-- exists only to bring the already-migrated dev database into line. anon/authenticated stay ungranted.

BEGIN;

GRANT ALL ON public.waitlist_signups TO service_role;

COMMIT;
