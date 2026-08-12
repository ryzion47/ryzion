-- ============================================================================
-- 06 — PURGE PREVIEW  (read-only, safe to run any time, on any environment)
-- ============================================================================
-- Shows exactly what 07-PURGE-tenant-data.sql would delete and keep. Run this
-- first, every time, including on environments you have purged before — the
-- table list grows with migrations, and a new table defaults to being WIPED.
--
-- Nothing here modifies data. There is no transaction to roll back.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Who survives the purge
-- ---------------------------------------------------------------------------
-- These are the only logins that will remain. If this returns zero rows, STOP:
-- the purge would delete every account, including yours, and you would have no
-- way back into the app. 07 refuses to run in that state.
SELECT
  u.id,
  u.email,
  u.created_at,
  u.last_sign_in_at,
  (u.email_confirmed_at IS NOT NULL) AS email_confirmed
FROM auth.users u
WHERE u.id IN (SELECT user_id FROM public.user_roles WHERE role = 'superadmin')
ORDER BY u.created_at;

-- ---------------------------------------------------------------------------
-- 2. Row counts, split by what happens to each table
-- ---------------------------------------------------------------------------
-- KEEP  = seeded catalogue. Plans, permissions, pricing, templates. Deleting
--         these does not "reset" the app, it breaks it: no plan to subscribe
--         to, no permission to resolve, no template to render.
-- PURGE = tenant and user data.
--
-- The KEEP list is duplicated in 07. Change both together, or 07 will delete
-- something this preview told you was safe.
WITH keep_catalogue(t) AS (
  VALUES
    ('plans'), ('plan_module_defaults'), ('subscription_limits'),
    ('permissions'), ('roles'), ('role_permissions'),
    ('business_types'), ('feature_flags'),
    ('pricing_cms'), ('pricing_offers'), ('pricing_rules'),
    ('storage_plans'), ('storage_pricing_packs'), ('storage_tier_rules'),
    ('storage_buckets'),
    ('templates'), ('builder_templates'),
    ('coupons'), ('promotions')
),
tables AS (
  SELECT c.relname AS t, c.oid
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r'
)
SELECT
  CASE
    WHEN t IN (SELECT t FROM keep_catalogue) THEN 'KEEP  (catalogue)'
    WHEN t IN ('profiles', 'user_roles')     THEN 'PRUNE (superadmins kept)'
    ELSE 'PURGE (all rows)'
  END AS action,
  t AS table_name,
  (xpath(
    '/row/c/text()',
    query_to_xml(format('SELECT count(*) AS c FROM public.%I', t), false, true, '')
  ))[1]::text::bigint AS rows
FROM tables
ORDER BY action, rows DESC, table_name;

-- ---------------------------------------------------------------------------
-- 3. Accounts, and how many go
-- ---------------------------------------------------------------------------
SELECT
  count(*) AS total_accounts,
  count(*) FILTER (
    WHERE id IN (SELECT user_id FROM public.user_roles WHERE role = 'superadmin')
  ) AS kept_superadmins,
  count(*) FILTER (
    WHERE id NOT IN (SELECT user_id FROM public.user_roles WHERE role = 'superadmin')
  ) AS deleted_accounts
FROM auth.users;

-- ---------------------------------------------------------------------------
-- 4. Tables added since this script was written
-- ---------------------------------------------------------------------------
-- Anything listed here is NOT in the KEEP list and will therefore be emptied.
-- Read it. A migration that adds a catalogue table also needs adding to the
-- KEEP list in both scripts, or the next purge silently wipes its seed data.
WITH keep_catalogue(t) AS (
  VALUES
    ('plans'), ('plan_module_defaults'), ('subscription_limits'),
    ('permissions'), ('roles'), ('role_permissions'),
    ('business_types'), ('feature_flags'),
    ('pricing_cms'), ('pricing_offers'), ('pricing_rules'),
    ('storage_plans'), ('storage_pricing_packs'), ('storage_tier_rules'),
    ('storage_buckets'),
    ('templates'), ('builder_templates'),
    ('coupons'), ('promotions'),
    ('profiles'), ('user_roles')
)
SELECT c.relname AS will_be_emptied
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relname NOT IN (SELECT t FROM keep_catalogue)
ORDER BY 1;
