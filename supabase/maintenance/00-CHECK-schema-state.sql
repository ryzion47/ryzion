-- ============================================================================
-- RYZION · SCHEMA STATE CHECK  ·  READ-ONLY, SAFE TO RUN ANYWHERE
-- Run in each environment (dev / test / prod) Supabase SQL editor.
-- Tells you exactly which of the pending items that environment needs.
-- Changes nothing.
-- ============================================================================
with expected(item, kind, detail) as (values
  ('20260720120000_builder_document',        'column', 'invitation_accounts.builder_document'),
  ('20260722130000_superadmin_tables',       'table',  'feature_flags'),
  ('20260724230000_phase1_critical_security','column', 'invitation_accounts.organization_id'),
  ('20260724233000_phase2_high_priority',    'table',  'clients'),
  ('20260725000000_phase3_medium_priority',  'table',  'plans'),
  ('20260725010000_business_type_engine',    'table',  'business_types'),
  ('20260725030000_dynamic_pricing',         'table',  'pricing_offers'),
  ('20260725040000_full_pricing_cms',        'table',  'pricing_cms'),
  ('20260725050000_fix_impersonation',       'func',   'acting_uid'),
  ('20260725070000_client_password_tracking','column', 'invitation_accounts.initial_password'),
  ('20260803141000_add_client_pin',          'column', 'projects.client_pin'),
  ('20260803151000_wedding_guests',          'table',  'wedding_guests')
)
select e.item as migration, e.kind, e.detail,
  case
    when e.kind='table'  then case when to_regclass('public.'||e.detail) is not null then 'APPLIED' else 'PENDING' end
    when e.kind='func'   then case when exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                                                where n.nspname='public' and p.proname=e.detail) then 'APPLIED' else 'PENDING' end
    when e.kind='column' then case when exists (select 1 from information_schema.columns
                                                where table_schema='public'
                                                  and table_name=split_part(e.detail,'.',1)
                                                  and column_name=split_part(e.detail,'.',2)) then 'APPLIED' else 'PENDING' end
  end as status
from expected e order by e.item;

-- Tables with NO grant to anon/authenticated/service_role (app cannot read them).
select c.relname as ungranted_table
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r'
  and not exists (select 1 from information_schema.role_table_grants g
                  where g.table_schema='public' and g.table_name=c.relname
                    and g.grantee in ('anon','authenticated','service_role'))
order by 1;

-- Tables with RLS OFF (should be zero rows).
select c.relname as rls_disabled
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r' and not c.relrowsecurity order by 1;

-- Anything anon can read (should be invitation_accounts + promotions only).
select table_name, string_agg(privilege_type,',' order by privilege_type) as anon_privs
from information_schema.role_table_grants
where table_schema='public' and grantee='anon' group by table_name order by 1;

-- Migration history the CLI believes. Empty means `supabase db push` will
-- try to replay EVERY migration from scratch — do not push if this is empty.
select count(*) as cli_tracked_migrations from supabase_migrations.schema_migrations;
