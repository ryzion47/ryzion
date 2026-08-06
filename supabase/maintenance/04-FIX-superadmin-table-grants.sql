-- ============================================================================
-- FIX 4 · Missing GRANTs on the superadmin_tables set
--
-- 20260722130000_superadmin_tables.sql creates 6 tables, enables RLS and defines
-- policies on them, but contains ZERO GRANT statements. Same defect as the
-- module-override tables in fix 02. Without table privileges every read returns
-- 42501 regardless of what the RLS policies allow.
--
-- Run this AFTER 03-APPLY-pending-migrations.sql, which creates the tables.
-- RLS still governs row access; this only restores table privileges.
-- ============================================================================
BEGIN;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pricing_rules       TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.feature_flags       TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscription_limits TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.storage_plans       TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coupon_codes        TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.usage_tracking      TO authenticated, service_role;

COMMIT;

-- Verify — expect 0 rows:
-- select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
-- where n.nspname='public' and c.relkind='r'
--   and not exists (select 1 from information_schema.role_table_grants g
--                   where g.table_schema='public' and g.table_name=c.relname
--                     and g.grantee in ('anon','authenticated','service_role'));
