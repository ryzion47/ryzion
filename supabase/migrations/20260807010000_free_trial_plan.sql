-- ============================================================================
-- FREE trial plan: the expiry concept, and the limits row that defines it.
--
-- Two gaps this closes.
--
-- 1. There was no expiry concept anywhere in the schema. `organizations.plan`
--    said which plan an org was on, but nothing said when a trial ran out, so
--    a FREE org stayed FREE forever and "14 day trial" could not be expressed.
--
-- 2. `subscription_limits` has had the right columns since 20260722130000 but
--    was read by nothing and seeded with nothing. It is now the single source
--    of truth for plan caps, read server-side by src/lib/subscription.server.ts.
--
-- trial_ends_at is NULLABLE and NULL means "no trial, never expires".
-- That is deliberate: every organization that already exists predates the trial
-- and must not be locked out by this migration. Only orgs created from here on
-- by a FREE signup get a timestamp. Backfilling a date onto existing rows would
-- lock live studios out of their own data the moment this deploys.
--
-- A plan with no subscription_limits row is treated as unlimited by the reader,
-- so seeding only FREE leaves CREATOR/STUDIO/PREMIUM behaving exactly as they
-- do today. Add rows here when those plans need caps.
-- ============================================================================

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ;

COMMENT ON COLUMN public.organizations.trial_ends_at IS
  'When a FREE trial expires. NULL means no trial and never expires. Read by assertSubscriptionActive() in src/lib/subscription.server.ts.';

-- Partial index: the only query is "is this org past its trial", and the vast
-- majority of rows are NULL.
CREATE INDEX IF NOT EXISTS organizations_trial_ends_at_idx
  ON public.organizations (trial_ends_at)
  WHERE trial_ends_at IS NOT NULL;

-- FREE plan caps: 1 org / 1 team member / 1 client / 1 event / 5 GB.
-- max_invitations stays 1 as well; invitations remain pay-to-publish and are
-- gated separately by publishInvitation(), not by this row.
INSERT INTO public.subscription_limits (
  plan_code,
  max_organizations,
  max_team_members,
  max_clients,
  max_events,
  max_storage_mb,
  max_invitations,
  max_automation_runs,
  max_api_requests
) VALUES (
  'FREE',
  1,
  1,
  1,
  1,
  5120,
  1,
  0,
  0
)
ON CONFLICT (plan_code) DO UPDATE SET
  max_organizations = EXCLUDED.max_organizations,
  max_team_members  = EXCLUDED.max_team_members,
  max_clients       = EXCLUDED.max_clients,
  max_events        = EXCLUDED.max_events,
  max_storage_mb    = EXCLUDED.max_storage_mb,
  max_invitations   = EXCLUDED.max_invitations,
  updated_at        = now();

-- Verify:
--   select column_name, is_nullable from information_schema.columns
--    where table_name='organizations' and column_name='trial_ends_at';
--   -- expect: trial_ends_at | YES
--
--   select plan_code, max_organizations, max_team_members, max_clients,
--          max_events, max_storage_mb
--     from public.subscription_limits where plan_code='FREE';
--   -- expect: FREE | 1 | 1 | 1 | 1 | 5120
--
--   select count(*) from public.organizations where trial_ends_at is not null;
--   -- expect: 0 immediately after this migration
