-- ============================================================================
-- 07 — PURGE TENANT DATA  (DESTRUCTIVE, IRREVERSIBLE)
-- ============================================================================
-- Empties every tenant and user table, deletes every login except superadmins,
-- and leaves the seeded catalogue intact.
--
-- BEFORE RUNNING:
--   1. Run 06-PURGE-preview.sql and read all four result sets.
--   2. Confirm the "who survives" list contains an account you can log in as.
--   3. Confirm you are connected to the environment you think you are. This
--      script cannot tell dev from production — nothing in the database says
--      which it is. Check the project name in the Supabase dashboard.
--
-- It will NOT delete media. Objects in Backblaze survive, orphaned. See the
-- note at the bottom.
--
-- Wrapped in a single transaction: any error rolls the whole thing back.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Establish who survives, and refuse to proceed if that is nobody
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE _keep_users ON COMMIT DROP AS
SELECT DISTINCT user_id FROM public.user_roles WHERE role = 'superadmin';

DO $$
BEGIN
  IF (SELECT count(*) FROM _keep_users) = 0 THEN
    RAISE EXCEPTION
      'Aborted: no superadmin found in public.user_roles. Purging now would delete every login, including yours, with no way back into the app. Grant superadmin to an account first.';
  END IF;
  RAISE NOTICE 'Keeping % superadmin account(s).', (SELECT count(*) FROM _keep_users);
END $$;

-- ---------------------------------------------------------------------------
-- 2. Empty the tenant tables
-- ---------------------------------------------------------------------------
-- DELETE rather than TRUNCATE, with FK triggers disabled for the transaction.
--
-- TRUNCATE was the obvious choice and is the wrong one here: it requires
-- CASCADE when another table references the target, and CASCADE truncates the
-- referencing table too — which would reach into the catalogue tables this
-- script exists to protect, silently. DELETE only ever removes what it is
-- pointed at. session_replication_role=replica makes ordering irrelevant, so
-- no dependency graph has to be maintained as the schema grows.
--
-- SET LOCAL: reverts on COMMIT, so a forgotten reset cannot leak into later
-- work in the same session.
SET LOCAL session_replication_role = replica;

DO $$
DECLARE
  keep_catalogue text[] := ARRAY[
    -- Seeded catalogue. Emptying these does not reset the app, it breaks it.
    -- Keep in sync with the identical list in 06-PURGE-preview.sql.
    'plans', 'plan_module_defaults', 'subscription_limits',
    'permissions', 'roles', 'role_permissions',
    'business_types', 'feature_flags',
    'pricing_cms', 'pricing_offers', 'pricing_rules',
    'storage_plans', 'storage_pricing_packs', 'storage_tier_rules',
    'storage_buckets',
    'templates', 'builder_templates',
    'coupons', 'promotions',
    -- Pruned selectively in step 3, not wholesale.
    'profiles', 'user_roles'
  ];
  tbl      text;
  removed  bigint;
  total    bigint := 0;
BEGIN
  FOR tbl IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND NOT (c.relname = ANY (keep_catalogue))
    ORDER BY c.relname
  LOOP
    EXECUTE format('DELETE FROM public.%I', tbl);
    GET DIAGNOSTICS removed = ROW_COUNT;
    total := total + removed;
    IF removed > 0 THEN
      RAISE NOTICE 'emptied %-34s %s row(s)', tbl, removed;
    END IF;
  END LOOP;
  RAISE NOTICE 'Tenant tables emptied: % row(s) total.', total;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Prune the two tables that hold both kinds of row
-- ---------------------------------------------------------------------------
DELETE FROM public.user_roles
WHERE user_id NOT IN (SELECT user_id FROM _keep_users);

DELETE FROM public.profiles
WHERE id NOT IN (SELECT user_id FROM _keep_users);

-- ---------------------------------------------------------------------------
-- 4. Delete the logins
-- ---------------------------------------------------------------------------
-- Last, and deliberately so. auth.users is the root of the graph: identities,
-- sessions, refresh tokens and MFA factors all cascade from it, as does
-- public.profiles (id REFERENCES auth.users ON DELETE CASCADE). Doing this
-- first would have cascaded through the tables above while triggers were
-- disabled, which is exactly how you get orphans.
DELETE FROM auth.users
WHERE id NOT IN (SELECT user_id FROM _keep_users);

-- ---------------------------------------------------------------------------
-- 5. What is left
-- ---------------------------------------------------------------------------
SELECT
  (SELECT count(*) FROM auth.users)          AS accounts_remaining,
  (SELECT count(*) FROM public.profiles)     AS profiles_remaining,
  (SELECT count(*) FROM public.user_roles)   AS role_grants_remaining,
  (SELECT count(*) FROM public.organizations) AS organizations_remaining,
  (SELECT count(*) FROM public.plans)         AS plans_kept;

COMMIT;

-- ============================================================================
-- AFTER COMMIT
-- ============================================================================
-- Media is untouched. Every object in the Backblaze bucket for this environment
-- is now orphaned: no storage_assets row references it, so nothing in the app
-- can reach it and it accrues storage cost forever. Empty the bucket separately
-- from the Backblaze console (Browse Files → select all → Delete), or with the
-- B2 CLI. Never point that at the production bucket while testing.
--
-- Supabase Auth may also hold rate-limit and audit rows outside public. Those
-- are harmless and expire on their own.
--
-- Log in as a surviving superadmin before considering this done. If sign-in
-- fails, the account was removed and the environment needs a fresh superadmin
-- created through the Supabase dashboard.
-- ============================================================================
