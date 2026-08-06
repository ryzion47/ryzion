# Ryzion — Database Architecture & Security Audit

**Role:** Chief Database Architect  
**Status:** Pre-Migration Phase Audit  
**Workspace:** Ryzion SaaS Platform

This document outlines the findings of a comprehensive database audit of the Ryzion Supabase PostgreSQL database. It evaluates tables, indexes, foreign keys, triggers, RLS policies, custom functions, RPCs, and migration risks.

---

## 1. Structural Overview & Schema Analysis

### Duplicate & Legacy Tables

- **Legacy Studios & Subscriptions:**
  - _Tables:_ `public.studios` and `public.subscriptions`
  - _Issue:_ Retained from the early platform design. The multi-tenant refactor introduced `public.organizations` and `public.organization_members`.
  - _Duplicate Logic:_ Legacy studios and new organizations duplicate the workspace definition. System code in `module-access.server.ts` still queries `studios` as a fallback, and admin functions aggregate MRR from `studios` instead of `organizations`.
  - _Recommendation:_ Deprecate `studios` and `subscriptions`. Migrate remaining MRR and workspace properties into the `organizations` table.

---

## 2. Row Level Security (RLS) & Security Audits

### Policy Coverage

All tenant tables have RLS active. Policies verify that the `organization_id` on the target row matches the user's active tenant scope:
`USING (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))`

### Exemption Hazards (Security definer checks)

- **Platform Admins:** Security definer functions (`is_org_member`, `org_has_role`, `current_org`) run with `SECURITY DEFINER` and have their search path set to `public`. This is correct and prevents search path hijack attacks.
- **Dynamic RBAC Tables:** Newly introduced tables `roles`, `permissions`, and `role_permissions` contain policies for `SELECT` operations only. This means workspace administrators cannot edit roles or permissions via the client-side Supabase client; modifications require using a `service_role` client from server functions.

---

## 3. Query Performance & Indexing

### Missing Indexes

We identified several missing indexes on foreign keys and fields queried by RLS policies:

| Table                          | Column(s)            | Impact     | Recommended Action                                                  |
| :----------------------------- | :------------------- | :--------- | :------------------------------------------------------------------ |
| `public.role_permissions`      | `permission_id`      | **Medium** | Add single-column index to support queries filtering by permission. |
| `public.impersonation_logs`    | `impersonator_id`    | **Low**    | Add index to support admin audit queries.                           |
| `public.impersonation_logs`    | `target_user_id`     | **Low**    | Add index to support user session auditing.                         |
| `public.vendor_quotes`         | `requester_id`       | **Medium** | Add index to support RLS policy queries for couples/clients.        |
| `public.storage_pipeline_jobs` | `(owner_id, status)` | **Medium** | Add index to optimize job queue filtering.                          |
| `public.calendar_events`       | `project_id`         | **Medium** | Add index to optimize project detail queries.                       |

### Query Bottlenecks (Group-By Aggregations)

- **The View:** `public.storage_usage_by_org`
- **Query Shape:**
  ```sql
  SELECT organization_id, COUNT(*), SUM(bytes)
  FROM public.storage_assets
  GROUP BY organization_id;
  ```
- **Performance Issue:** This query scans and aggregates the entire `storage_assets` table. As file counts grow, this becomes a slow O(N) operation.
- **Recommendation:** Replace this view with a materialized cache table (`organization_storage_usage`) updated incrementally by database triggers on the `storage_assets` table.

---

## 4. Migration Risks & Verification

### The Generated Column Write Hazard (HIGH RISK)

- **Issue:** During column renames (e.g. `wedding_date` to `event_date`), the legacy column was converted to a generated column:
  `GENERATED ALWAYS AS (event_date) STORED`
- **Risk:** Generated columns are read-only in PostgreSQL. If legacy client code tries to execute a write statement specifying the old column (e.g., `INSERT INTO crm_leads (wedding_date, ...) VALUES (...)`), PostgreSQL will reject the write.
- **Recommendation:** Use a database View with `INSTEAD OF` triggers or a table update trigger to maintain write compatibility, rather than using generated columns.

### Migration Deployment Flow

- **Issue:** Migrations are applied manually via the Supabase cloud console SQL editor.
- **Risk:** High probability of schema drift between dev, staging, and production environments, along with execution errors.
- **Recommendation:** Use the Supabase CLI (`supabase db push`) or a migration tool (e.g., Prisma, Liquibase) integrated into your CI/CD pipeline to automate deployments.

---

## 5. Summary of Recommended Improvements

1.  **Remove Legacy Tables:** Deprecate the `studios` and `subscriptions` tables.
2.  **Add Missing Indexes:** Index join tables and foreign keys used by RLS policies.
3.  **Optimize Storage Rollups:** Replace the `storage_usage_by_org` aggregation view with a trigger-updated cache table.
4.  **Fix Generated Column Writes:** Use database triggers to support write operations on legacy column names.
5.  **Automate Migrations:** Set up automated migrations using the Supabase CLI in your deployment workflow.
