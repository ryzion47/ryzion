# Schema Reconciliation Runbook

Repo migrations and the live Supabase schema had drifted. This is the procedure to
bring an environment back in line. Self-contained — you do not need the chat history.

Verified against **Ryzion-dev** on 2026-08-06 by direct `psql` against `pg_catalog`.

---

## Environment status

| Environment | Supabase project                                            | 00-CHECK | 01  | 02  | 03  | 04  | repair | Notes                                       |
| ----------- | ----------------------------------------------------------- | -------- | --- | --- | --- | --- | ------ | ------------------------------------------- |
| dev         | `bdjulmenjmdsngmqnwnn` (Ryzion-dev, rjkriyaz's Org)         | ✅       | ✅  | ✅  | ✅  | ✅  | ✅     | verified 2026-08-06; on 57 migrations       |
| test        | `mdfpxvhwhrqbqnndyozw` (ryzion-test, rjkriyaz's Org)        | ✅       | ✅  | ✅  | ✅  | ✅  | ✅     | rebuilt via Path C 2026-08-07; 57 tracked   |
| prod        | `xypwpeplpbzhsniowszk` (ryzion47's Project, ryzion47's Org) | ✅       | ✅  | ✅  | ✅  | ✅  | ✅     | rebuilt via Path C 2026-08-06 at `fd4e85b1` |

Tick each box as you complete it.

**The three projects live in two different Supabase orgs.** dev and test are under
`rjkriyaz's Org`; production is under `ryzion47's Org`. Check the project ref in the dashboard URL
(`/dashboard/project/<ref>/`) before running anything — the breadcrumb's `main PRODUCTION` badge is
Supabase's _branch_ label and appears on every project, including test. It does not mean you are
on production.

### Path C is execution-proven at 57 migrations

`05-REBUILD-from-scratch.sql` was regenerated at 57 migrations and **run end to end on ryzion-test
on 2026-08-07**. It completed in one transaction and produced exactly the expected state:

```
tracked = 57   free_row = 1   orgs = 0   trial_ends_at present
```

`tracked = 57` is the one that matters most: CLI history is populated, so `supabase db push` works
against that project from here on. This is also the only environment where the current script has
actually been executed — dev was reconciled via Path B, and production was rebuilt on 2026-08-06
from the older 55-migration generation.

Regenerate the script after adding any migration, or a rebuild will produce an environment missing
it — never hand-edit:

```bash
node src/scripts/build_rebuild_sql.mjs
```

### Outstanding

**Production's migration history is unreconciled.** As of 2026-08-07 it reports **55** rows in
`supabase_migrations.schema_migrations` while the repo has 57 files. That is not missing schema:
55 is the count from the 2026-08-06 Path C rebuild, and the two migrations since
(`20260807000000_grant_has_role_execute`, `20260807010000_free_trial_plan`) were applied by hand in
the SQL editor, which does not write history rows.

> **Do not run `supabase db push` against production until this is repaired** — it would try to
> replay migrations that are already applied. Use Step 4 below to mark them applied first.

### Deploy ordering (learned the hard way)

**A migration that adds a column read by `src/lib/permissions.ts` must be applied before the code
that reads it ships.** The organization lookup there selects the new column; if it does not exist
the query errors, `org` comes back null, and `userPlan` falls through to `FREE` — **every paid
studio silently loses its plan entitlements**. The FREE-trial lock itself fails open, so that part
degrades safely. Plan resolution does not.

Verified sequence used for 0.10.0 on 2026-08-07:

1. Apply the migration in the production SQL editor.
2. Confirm before merging:
   ```sql
   select
     (select count(*) from public.organizations)                                 as total_orgs,
     (select count(*) from public.organizations where trial_ends_at is not null)  as orgs_with_trial,
     (select count(*) from public.subscription_limits where plan_code = 'FREE')   as free_row;
   ```
   Expect `orgs_with_trial = 0` (every pre-existing org stays grandfathered — NULL never expires)
   and `free_row = 1`. A non-zero `orgs_with_trial` means live orgs just acquired a trial clock
   they should not have; stop and investigate.
3. Only then merge to `main`, which deploys Vercel Production.

---

## Step 0 — Decide which path this environment is on

Run `00-CHECK-schema-state.sql` (read-only, safe anywhere). Look at result set 5,
`cli_tracked_migrations`, and at whether **base** tables exist.

Quick base-table probe:

```sql
select to_regclass('public.profiles')      as profiles,
       to_regclass('public.organizations') as organizations,
       to_regclass('public.crm_leads')     as crm_leads;
```

### Path A — empty/fresh project (base tables are NULL)

The database has no schema at all. Use the CLI, which is the correct tool here:

```bash
supabase link --project-ref <ref>
supabase db push
```

On a genuinely empty database with empty history this replays all 57 migrations
cleanly. **Then still run `02-FIX-module-table-grants.sql`** — the module-override
grants are missing from the repo entirely, so `db push` will not create them.
Then apply `01-FIX-anon-column-scope.sql`.

Skip steps 1–3 below.

### Path C — rebuild from scratch (fastest, if the data is expendable)

If the environment holds nothing worth keeping, do not untangle it. Run
`05-REBUILD-from-scratch.sql` in the SQL editor: it drops `public`, replays all 57
migrations, applies both grant fixes, re-seeds the superadmin and fills in CLI
history — one transaction, all or nothing.

Use this when a project is on Path B but empty, which is faster and leaves a
schema provably identical to the repo rather than merely reconciled with it.

It needs no CLI link and no database password, so it is the only option for an
environment in a Supabase account this machine cannot reach.

**`auth.users` survives** — it is a different schema. Logins keep working. The
_authority_ does not: `has_role()` reads `public.user_roles`, so without section 4
you can sign in and still get `Forbidden — Platform Administration access
required` everywhere. Section 4 grants superadmin to every surviving auth user,
which is right for a single-account project and wrong for any other; read it
before running.

The file is generated. Do not hand-edit:

```bash
node src/scripts/build_rebuild_sql.mjs
```

The generator refuses to write unless every chunk parses and the output holds
exactly one `BEGIN`/`COMMIT` — an embedded `COMMIT` from one of the fix scripts
would close the outer transaction and silently forfeit rollback.

### Path B — partially migrated (base tables exist, some items PENDING)

This is dev's situation. Follow steps 1–3 in order. **Do not run `supabase db push`** —
history is empty, so it would replay all 57 migrations against an existing schema and
fail on the ~44 bare `CREATE POLICY` statements.

---

## Step 1 — `01-FIX-anon-column-scope.sql`

Column-scopes anonymous read on `invitation_accounts`.

**Must run before step 3.** Step 3 includes `client_password_tracking`, which adds
`initial_password TEXT` to that table. `anon` holds `SELECT` on every column for any
row where `status='published'`, so applying step 3 first would publish plaintext
initial passwords to logged-out visitors.

Public wedding pages are unaffected — they are served by `getPublicInvitation()`,
which uses the service-role client, not `anon`.

Verify:

```sql
select column_name from information_schema.column_privileges
where table_name='invitation_accounts' and grantee='anon' order by 1;
```

Expect only the whitelisted display columns. `user_id`, `payment_status`,
`selected_plan` must **not** appear.

---

## Step 2 — `02-FIX-module-table-grants.sql`

Grants the 6 module-override tables to `authenticated` and `service_role`.

**No migration in the repo covers these.** `platform_grants.sql` grants only the six
`platform_administration` tables. These six have correct RLS policies but zero table
privileges, so every read returns `42501`. `resolveUserModuleAccess()` discards the
error and falls back to empty maps, so **every module resolves to `"Visible"`** and
plan gating, studio/role overrides and superadmin manual overrides all silently no-op.

Verify — expect **0 rows**:

```sql
select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r'
  and not exists (select 1 from information_schema.role_table_grants g
                  where g.table_schema='public' and g.table_name=c.relname
                    and g.grantee in ('anon','authenticated','service_role'));
```

---

## Step 3 — `03-APPLY-pending-migrations.sql`

The 13 pending migrations, dependency-ordered, wrapped in one transaction.

Verified with comments stripped: zero `DROP TABLE` / `DROP COLUMN` / `DELETE` /
`TRUNCATE`. Four `UPDATE`s, all non-destructive backfills. 44 `CREATE POLICY` against
46 `DROP POLICY IF EXISTS`, so policy creation is idempotent. No `CONCURRENTLY` or
`ALTER TYPE ADD VALUE`, so a single transaction is valid — any failure rolls the whole
set back and it is safe to re-run.

If the environment holds data you care about, export first. The **FREE** tier has no
point-in-time restore.

Verify: re-run `00-CHECK`. All 12 rows should read `APPLIED`.

---

## Step 3b — `04-FIX-superadmin-table-grants.sql`

Run immediately after step 3, which creates these tables.

`20260722130000_superadmin_tables.sql` creates 6 tables, enables RLS and defines
policies, but contains **zero GRANT statements** — the same defect as the module
tables in step 2. Two separate migrations in this repo have this blind spot, so
check `ungranted_table` in `00-CHECK` after any future migration that adds tables.

Covers: `pricing_rules`, `feature_flags`, `subscription_limits`, `storage_plans`,
`coupon_codes`, `usage_tracking`.

---

## Step 4 — Reconcile CLI migration history

Until this is done, `supabase db push` will try to replay everything from scratch.

```bash
supabase link --project-ref <ref>
supabase migration list          # shows local vs remote
```

Mark every migration as applied without re-running it:

```bash
for v in $(ls supabase/migrations/*.sql | xargs -n1 basename | cut -d_ -f1); do
  supabase migration repair --status applied "$v"
done
```

Confirm:

```sql
select count(*) from supabase_migrations.schema_migrations;  -- expect 57
```

Then confirm the CLI agrees — this is the check that actually matters, and it
catches problems the row count does not:

```bash
supabase db push --dry-run     # expect "Remote database is up to date."
```

After this, `db push` behaves normally for all future changes.

**Done on dev 2026-08-06.** All migrations tracked, dry run reports up to date.

**Not done on production.** As of 2026-08-07 it reports 55 tracked rows against 57 files — see
"Outstanding" above. The two untracked migrations are already applied to the schema, so this is a
history repair, not a schema change: run the repair loop, then the `--dry-run` check. Linking the
CLI to production needs that project's database password; this machine only has dev's.

---

## Gotchas

**`superadmin_tables.sql` was syntactically invalid until 2026-08-06.** Six statements
read `CREATE POLICY ... ON <table> ALL USING (...)`; Postgres requires `FOR ALL`. The
file could never be applied in any environment, which is the most likely reason this
whole set of migrations was abandoned mid-way. Fixed at source in
`supabase/migrations/20260722130000_superadmin_tables.sql`.

All 13 pending files and all three maintenance scripts are now validated against the
real PostgreSQL grammar (`libpg_query` via `pg-query-emscripten`), not just eyeballed.
If you edit any of them, re-validate before running.

**Two migrations shared the version `20260719000000` until 2026-08-06.**
`schema_migrations.version` is the primary key, so the pair could only ever produce
one history row — `db push` stayed blocked after a full repair, reporting
`LegacyDbPushMissingRemoteError` on `20260719000000_invitation_customers.sql`.

Worse, the tie broke by filename, which put them in the wrong order:
`fix_invitation_onboarding` (`f`) sorted ahead of `invitation_customers` (`i`), but
it inserts into `invitation_accounts` and filters on `profiles.user_type`, both of
which `invitation_customers` creates. A fresh `db push` on an empty test or prod
would have failed on `relation "public.invitation_accounts" does not exist`.

The backfill is now `20260719000001_fix_invitation_onboarding.sql`, so it sorts
after the table it depends on. Dev already had both applied, so it was repaired as
`applied` rather than re-run.

Check for this after adding any migration:

```bash
ls supabase/migrations/*.sql | xargs -n1 basename | cut -d_ -f1 | sort | uniq -d
```

**`projects.client_pin` is created as `NOT NULL DEFAULT '0000'`.** Applying step 3
gives every existing project the same PIN. Application code currently reads the PIN
from `projects.notes` and **fails closed** when none is set, so this changes nothing
today — but do not point the code at `client_pin` until studios are forced to set a
real value.

**`phase1_critical_security` is a product change, not a security patch.** Live RLS is
`auth.uid() = owner_id` — owner-only, which is _stricter_ than the org-scoped model
the application assumes. Applying it **loosens** RLS so studio teammates can share
leads, projects and galleries. Right call for a team product, but a deliberate one.
Of 106 policies in dev, exactly one referenced `current_org()` before this.

**Never put these files in `supabase/migrations/`.** They live in
`supabase/maintenance/` specifically so `db push` cannot pick them up.

---

## Post-apply application checks

Verified on dev 2026-08-06 after steps 1–3b. Repeat in each environment:

- **Website builder saves.** ✅ dev: wrote a marker via `updateBuilderDocument`, read it
  back via `getBuilderDocument`, persisted. Previously impossible —
  `invitation_accounts.builder_document` did not exist, the write silently failed and
  the function still returned `{ok: true}`.
- **Cross-tenant read is refused.** ✅ dev: `getBuilderDocument` against another user's
  account now throws `Forbidden — this invitation account belongs to another user`.
  This check could not even execute before, because the query errored on the missing
  column and returned a default document instead.
- **Module gating bites.** ✅ dev: a FREE-plan user now resolves `crm` and `ai` to
  `Upgrade Required [Subscription Plan]`, not `Visible`. Before step 2 every read
  returned 42501, the resolver fell back to empty maps and **everything** resolved
  to `Visible`.
- **Client portal PIN.** Set a PIN in `projects.notes` as `{"client_pin":"1234"}`, then
  confirm the wrong PIN is rejected and a project with no PIN returns `PIN_NOT_SET`.
- **Anonymous column scoping.** ✅ dev: `anon` reads `bride_name`/`slug` fine but is
  blocked (42501) on `user_id`, `payment_status` and `initial_password`. Confirms step 1
  held after step 3 added `initial_password` to that table.
- **Admin impersonation.** `impersonation_logs` granted and `acting_uid()` present on
  dev; end-to-end impersonation not exercised.

## Known gaps after migration (dev)

- `roles` table created by phase3 but **seeded with 0 rows** (`permissions` has 8).
  Any RBAC that reads `roles` will find nothing. Not caused by the migration process —
  the migration simply does not seed it.
