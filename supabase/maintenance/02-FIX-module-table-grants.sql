-- ============================================================================
-- FIX 2 · Missing GRANTs on the module-access tables
-- These 6 tables exist with correct RLS policies (superadmin-manage +
-- user-read-own) but have NO table-level grant to any role, so every read
-- fails with 42501. resolveUserModuleAccess() discards the error and falls
-- back to empty maps, so EVERY module resolves to "Visible" and all plan,
-- studio, role and superadmin gating silently no-ops.
-- No migration in the repository covers these — platform_grants.sql grants
-- only the six platform_administration tables.
-- RLS still enforces access; this only restores table privileges.
-- ============================================================================
BEGIN;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.plan_module_defaults     TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.studio_module_overrides  TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.role_module_overrides    TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_module_overrides    TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manual_module_overrides  TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.module_audit_events      TO authenticated, service_role;

COMMIT;

-- Verify: should return 0 rows.
-- select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
--  where n.nspname='public' and c.relkind='r'
--    and not exists (select 1 from information_schema.role_table_grants g
--                    where g.table_schema='public' and g.table_name=c.relname
--                      and g.grantee in ('anon','authenticated','service_role'));
