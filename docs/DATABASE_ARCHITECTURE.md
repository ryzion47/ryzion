# Database Architecture

Postgres 15 (managed by Supabase). All application data lives in the `public` schema. RLS enabled on every business table.

> Table and column counts drift. The tables below are the ones worth knowing, not an exhaustive
> list — `supabase/migrations/` is authoritative. To get the real current list:
>
> ```sql
> select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
> where n.nspname = 'public' and c.relkind = 'r' order by 1;
> ```

## Enums

| Enum              | Values                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `app_role`        | `superadmin`, `owner`, `admin`, `manager`, `member`, `viewer` (see `user_roles`)                                         |
| `org_role_enum`   | `owner`, `admin`, `manager`, `member`, `viewer`                                                                          |
| `event_type_enum` | 25 values including `wedding`, `birthday`, `corporate`, `festival`, `fashion_show`, `product_launch`, `conference`, etc. |

## Tables (by domain)

### Identity + Tenancy

| Table                  | Columns | Purpose                                                                                  |
| ---------------------- | ------- | ---------------------------------------------------------------------------------------- |
| `profiles`             | 22      | 1:1 with `auth.users`. Onboarding fields, active org, status (active/suspended/deleted). |
| `user_roles`           | 3       | Platform roles. `(user_id, role)` unique.                                                |
| `organizations`        | 13      | Tenant. `event_type`, `storage_provider`, `plan`, `owner_id`, `trial_ends_at`.           |
| `organization_members` | 8       | (`organization_id`, `user_id`, `role`) — membership + org-role.                          |

### CRM

| Table           | Columns |
| --------------- | ------- |
| `crm_pipelines` | 7       |
| `crm_stages`    | 11      |
| `crm_leads`     | 21      |
| `crm_tasks`     | 14      |

### Delivery

| Table             | Columns |
| ----------------- | ------- |
| `projects`        | 15      |
| `calendar_events` | 14      |
| `team_members`    | 17      |
| `team_attendance` | 8       |
| `gallery_albums`  | 8       |

### Billing / Plan Limits

| Table                 | Columns | Notes                                                                                            |
| --------------------- | ------- | ------------------------------------------------------------------------------------------------ |
| `subscription_limits` | 12      | Per-plan caps, keyed by `plan_code`. **A plan with no row is unlimited.** Only `FREE` is seeded. |
| `pricing_rules`       | —       | Superadmin-managed pricing overrides.                                                            |
| `storage_plans`       | 5       | Storage tier catalog.                                                                            |
| `coupon_codes`        | —       | Promotion codes.                                                                                 |
| `usage_tracking`      | —       | Per-org usage counters.                                                                          |

`organizations.trial_ends_at` carries FREE-trial expiry. **NULL means "no trial, never expires"** —
every organization that predates the trial has NULL and is grandfathered. Read server-side by
`assertSubscriptionActive()`; see [PRICING.md](PRICING.md).

These six tables were created by `20260722130000_superadmin_tables.sql` with RLS policies but
**zero GRANT statements**, so every read returned `42501` until `04-FIX-superadmin-table-grants.sql`.
Check `ungranted_table` in `00-CHECK-schema-state.sql` after any migration that adds tables — two
separate migrations in this repo have had that blind spot.

### Storage

| Table                   | Columns |
| ----------------------- | ------- |
| `storage_buckets`       | 10      |
| `storage_assets`        | 22      |
| `storage_pipeline_jobs` | 11      |
| `storage_tier_rules`    | 9       |
| `storage_usage_daily`   | 9       |

### Website / Invitations

| Table                    | Columns                                                                                   |
| ------------------------ | ----------------------------------------------------------------------------------------- |
| `builder_sites`          | 18                                                                                        |
| `builder_versions`       | 7                                                                                         |
| `builder_templates`      | 8                                                                                         |
| `builder_ai_generations` | 8                                                                                         |
| `wedding_invites`        | 18 (retains alias columns `bride_name`, `groom_name`, `wedding_date` for backward compat) |
| `domains`                | 7                                                                                         |
| `templates`              | 8                                                                                         |

### Finance + Marketplace

| Table                 | Columns |
| --------------------- | ------- |
| `invoices`            | 17      |
| `payments`            | 12      |
| `coupons`             | 8       |
| `subscriptions`       | 8       |
| `marketplace_vendors` | 20      |
| `vendor_quotes`       | 8       |
| `studios`             | 11      |
| `support_tickets`     | 9       |

## Multi-tenancy columns

Every business table carries `organization_id UUID NOT NULL` (backfilled from `owner_id` in migration `20260717024921_*`). Auto-populated by trigger `tg_set_organization_id` on insert.

## RLS policy pattern

```sql
CREATE POLICY "org members read" ON public.<table>
FOR SELECT TO authenticated
USING (public.is_org_member(auth.uid(), organization_id));

CREATE POLICY "org writers write" ON public.<table>
FOR INSERT TO authenticated
WITH CHECK (public.is_org_member(auth.uid(), organization_id));
```

`user_roles` is the one exception — read via `has_role()` only.

## Functions (all SECURITY DEFINER, pinned search_path)

| Function                           | Purpose                                                          |
| ---------------------------------- | ---------------------------------------------------------------- |
| `has_role(user, role)`             | Platform-role check.                                             |
| `is_org_member(user, org)`         | Membership check.                                                |
| `org_has_role(user, org, roles[])` | Org-role check with array.                                       |
| `current_org()`                    | Reads `profiles.current_organization_id`.                        |
| `handle_new_user()`                | Trigger — creates `profiles` row on `auth.users` insert.         |
| `tg_set_organization_id()`         | Trigger — sets `organization_id` from `current_org()` on insert. |
| `tg_touch_updated_at()`            | Trigger — bumps `updated_at`.                                    |
| `ensure_default_pipeline(user)`    | Creates default CRM pipeline + 6 stages on first CRM use.        |
| `enqueue_derivative_jobs(asset)`   | Enqueues thumb/webp/avif jobs for a storage asset.               |

## Triggers

Two logical categories, applied per-table:

- `tg_set_organization_id BEFORE INSERT` on 22 tenant tables.
- `tg_touch_updated_at BEFORE UPDATE` on tables with `updated_at`.

## Views

None currently.

## Indexes

Migrations add composite indexes on `(organization_id, created_at)` for the hot list-fetches. Full audit pending — see `TODO.md`.

## Audit fields

`created_at TIMESTAMPTZ DEFAULT now()` and `updated_at TIMESTAMPTZ` on every mutable table. A dedicated `audit_events` table is **planned** (see `ROADMAP.md`).

## Soft deletes

`profiles` has `status` + `deleted_at`. Other business tables use hard delete + RLS. Global soft-delete pattern is planned but not implemented.

## ER diagram (core tenancy)

```mermaid
erDiagram
  auth_users ||--|| profiles : "1:1"
  profiles ||--o{ user_roles : "has"
  profiles }o--|| organizations : "current_organization_id"
  organizations ||--o{ organization_members : "has"
  organizations ||--o{ crm_pipelines : "owns"
  crm_pipelines ||--o{ crm_stages : "has"
  crm_pipelines ||--o{ crm_leads : "contains"
  organizations ||--o{ projects : "owns"
  organizations ||--o{ invoices : "issues"
  invoices ||--o{ payments : "settled by"
  organizations ||--o{ storage_assets : "owns"
  storage_assets ||--o{ storage_pipeline_jobs : "jobs"
  organizations ||--o{ builder_sites : "owns"
  builder_sites ||--o{ builder_versions : "history"
```
