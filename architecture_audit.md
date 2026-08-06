# Ryzion — Architecture Audit & Recommendations

**Role:** Chief Software Architect  
**Status:** Pre-Migration Phase Audit  
**Workspace:** Ryzion SaaS Platform

This document presents a comprehensive architectural audit of the Ryzion codebase. It reviews scalability, security, performance, multi-tenancy, authentication, authorization, billing, storage, AI, routing, and state management.

---

## Executive Summary & Severity Breakdown

| Severity     | Count | Primary Impacted Areas                   | Description                                                                                           |
| :----------- | :---- | :--------------------------------------- | :---------------------------------------------------------------------------------------------------- |
| **Critical** | 1     | Authorization / Tenancy                  | Impersonation engine is completely broken under RLS.                                                  |
| **High**     | 3     | Billing / Permissions, Security, Storage | Plan limits are duplicated and hardcoded; Postgres error leakage; Polling-based background pipelines. |
| **Medium**   | 4     | React / Routing, AI, Database            | Oversized components; Transactional DB rate limiting; Inconsistent dynamic CMS rendering.             |
| **Low**      | 2     | Code Quality                             | Hardcoded storage adapters; Lack of global audit trails.                                              |

---

## 1. Core Architectural Analysis

### Multi-Tenancy & Authorization

- **Analysis:** The platform uses a 3-tier tenancy hierarchy (Platform $\rightarrow$ Organization $\rightarrow$ User) backed by PostgreSQL Row Level Security (RLS). The security definer functions `current_org()`, `is_org_member()`, and `org_has_role()` successfully prevent infinite policy recursion.
- **The Impersonation Leak (CRITICAL):**
  - _Issue:_ Superadmin impersonation (`adminStartImpersonation`) is handled client-side by setting a value (`ryzion.impersonating_user`) in `localStorage` which overrides `useSessionUser()` in the UI shell. However, the client's Authorization header (JWT) remains that of the superadmin.
  - _Impact:_ Any database reads/writes or Server Functions invoked during impersonation evaluate using the superadmin's true `userId` and their profile's `current_organization_id`. Since the superadmin is not a member of the target organization, RLS blocks access, leaving lists empty or throwing 403 errors. The impersonation feature is structurally non-functional for data operations.

### Authentication & Sessions

- **Analysis:** Handled securely via Supabase Auth and the `requireSupabaseAuth` middleware, which parses JWT claims and registers active device metadata in `user_sessions`.
- **Auth Hardening Gaps (HIGH):**
  - _Issue:_ Missing rate limits on email triggers, absent HIBP (Have I Been Pwned) checks, and no router-level implementation for recovery pages.
  - _Impact:_ Elevated vulnerability to automated credential stuffing, brute-forcing password resets, and user-profile takeover.

### Storage Architecture

- **Analysis:** Decoupled via a generic `StorageProvider` interface in `src/storage/provider.ts`. Uploads go directly from client to Backblaze B2 using signed PUT URLs with a strict 15-minute TTL limit.
- **Pipeline & Provider Lock-in (HIGH):**
  - _Issue:_ The storage factory in `storage.service.ts` is hardcoded to fail unless the provider is `"b2"`. Additionally, file thumbnailing/WebP/AVIF compression runs via database-polled jobs (`storage_pipeline_jobs`) instead of a robust messaging queue.
  - _Impact:_ Hard limits on multi-cloud migrations and potential database transaction lockouts during high-volume media ingestion.

### Billing & Pricing Engine

- **Analysis:** Billing structures are split into static pricing configurations in `pricing.config.ts`, campaigns in `promotion.ts`, and database tables (`plans`, `pricing_cms`) added in recent migrations.
- **Pricing State Duplication (HIGH):**
  - _Issue:_ Plan boundaries (limits on seats, storage, and clients) are hardcoded in `permissions.ts` and `pricing.config.ts`, while also seeded dynamically in the database `plans` and `pricing_cms` tables.
  - _Impact:_ Discrepancies between the prices shown to users and the operational limits enforced on their workspaces. If an administrator alters plan attributes in the database, the backend checks do not sync automatically.

### AI Gateway Integration

- **Analysis:** Wraps OpenRouter API with Zod validation. Employs Postgres-backed token buckets for rate limiting.
- **Transactional DB Rate Limiting (MEDIUM):**
  - _Issue:_ Each copilot interaction writes rate-limit consumption states directly to PostgreSQL transaction logs (`rate_limits`).
  - _Impact:_ Write amplification and performance degradation under concurrent user interactions.

### React & State Management

- **Analysis:** Employs TanStack Start for file-based routing and Server Functions. Client state is cached using global static scopes (`cachedUser`) in `shell.tsx` to minimize server roundtrips.
- **Oversized Component Bloat (MEDIUM):**
  - _Issue:_ Component files like `admin.tsx` (119KB, 2412 lines) and `shell.tsx` (73KB, 1947 lines) contain nested modals, tabs, and layout code in a single file.
  - _Impact:_ High cognitive load, merge conflicts, and slow compile times during developer sweeps.

---

## 2. Identified Architectural Violations & Issues

### [CRITICAL] broken-impersonation-rls

- **Type:** Architecture Violation
- **Location:** [shell.tsx:L108-172](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/shell.tsx#L108-172), [platform-admin.functions.ts:L620-659](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/platform-admin.functions.ts#L620-659)
- **Description:** The impersonation engine resides entirely in client-side state (`localStorage`). Database queries and server-side RPC calls execute with the superadmin's true JWT. RLS policies block the superadmin from viewing the impersonated tenant's data.
- **Recommendation:** Rework impersonation to pass the target user ID to the server context. When the superadmin has an active impersonation log, have the server function middleware and security helper functions (e.g., `current_org`) resolve to the target user's context instead of the superadmin's.

### [HIGH] duplicate-pricing-state

- **Type:** Duplicate Logic / Technical Debt
- **Location:** [pricing.config.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/pricing.config.ts), [permissions.ts:L31-80](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/permissions.ts#L31-80), [plans table migration](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/supabase/migrations/20260725030000_dynamic_pricing_and_offers.sql)
- **Description:** Pricing features, seat thresholds, and storage quotas are duplicated across the codebase. Changing a limit in the DB will not update the hardcoded checks in the code, leading to configuration drift.
- **Recommendation:** Deprecate static plan configs. Modify the permissions and pricing components to read limits directly from the database `plans` table, using the local file only as a fallback.

### [HIGH] raw-postgres-error-leakage

- **Type:** Security Issue
- **Location:** [onboarding.functions.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/onboarding.functions.ts), [invites.functions.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/invites.functions.ts)
- **Description:** Server functions throw database errors directly to the client without sanitization, leaking database structures, table names, and foreign keys.
- **Recommendation:** Wrap server function executions in try/catch blocks. Log the raw error internally and return sanitized client-safe responses: `{ ok: false, error: "Configuration failed" }`.

### [HIGH] database-polled-media-jobs

- **Type:** Performance Bottleneck
- **Location:** [storage.functions.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/storage.functions.ts), [storage_pipeline_jobs table](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/supabase/migrations/20260716200501_5f0d7f37-4523-463f-a722-e707c2620a70.sql)
- **Description:** File compression and thumbnail generation are tracked via a polled database table. This leads to query overhead and processing delays.
- **Recommendation:** Migrate background operations from database polling to a dedicated job queue (e.g. PG-BOSS or Redis/bullmq) to handle resource-heavy operations asynchronously.

### [MEDIUM] static-cms-rendering-pricing

- **Type:** Architecture Violation
- **Location:** [PricingPage.tsx:L118-150](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion/PricingPage.tsx#L118-150)
- **Description:** While `PricingPage.tsx` fetches pricing data from `getPublicPricingData`, it ignores the returned CMS map (such as FAQs and Add-ons), relying instead on static local arrays.
- **Recommendation:** Update the component to dynamically render `dbPricing.cms.faqs` and `dbPricing.cms.addons` when available, falling back to static arrays only during initial loading or network failures.

### [MEDIUM] database-rate-limits

- **Type:** Performance Bottleneck
- **Location:** [rate-limit.server.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS\ryzion/src/lib/rate-limit.server.ts)
- **Description:** Rate limiting registers transient requests in PostgreSQL. This increases write operations and disk I/O under concurrent traffic.
- **Recommendation:** Keep rate limits in Redis or memory caches. Retain the SQL table solely for persistent security events and blocking IPs.

### [MEDIUM] dynamic-rbac-unification

- **Type:** Missing Abstraction
- **Location:** [permissions.ts](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/lib/permissions.ts), [roles/permissions table migration](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/supabase/migrations/20260725000000_phase3_medium_priority.sql)
- **Description:** The roles, permissions, and role_permissions tables added in Phase 3 are not integrated into `permissions.ts` or `module-access.server.ts`, which still rely on static role checks.
- **Recommendation:** Refactor `permissions.ts` to check membership permissions dynamically from the database `role_permissions` join table instead of querying static strings.

### [MEDIUM] oversized-components

- **Type:** Code Smell
- **Location:** [admin.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/admin.tsx), [shell.tsx](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/components/ryzion-app/shell.tsx)
- **Description:** Single components exceed 1500 lines of code, managing layouts, states, filters, and rendering in one place.
- **Recommendation:** Split these into separate sub-components (e.g., `CustomerList.tsx`, `ImpersonationBanner.tsx`) in a subdirectory to improve maintainability.

### [LOW] hardcoded-storage-providers

- **Type:** Dead Code / Missing Abstraction
- **Location:** [storage.service.ts:L14-27](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/src/storage/storage.service.ts#L14-27)
- **Description:** The storage provider factory is hardcoded to fail unless the provider is `"b2"`, bypassing other configurations.
- **Recommendation:** Expand `getStorageProvider` to resolve and initialize additional providers (like S3, Cloudflare R2, or local storage) based on environment configurations.

### [LOW] database-foreign-key-indexes

- **Type:** Missing Indexes
- **Location:** [role_permissions table](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/supabase/migrations/20260725000000_phase3_medium_priority.sql#L24-30), [impersonation_logs table](file:///c:/Mac/Home/Documents/TT/Riyaz_Projects/EventOS/ryzion/supabase/migrations/20260720210000_platform_administration.sql)
- **Description:** Foreign keys on join tables lack indexes, potentially slowing down queries under heavy traffic.
- **Recommendation:** Add indexes on join tables:
  ```sql
  CREATE INDEX idx_role_permissions_role ON public.role_permissions(role_id);
  CREATE INDEX idx_role_permissions_permission ON public.role_permissions(permission_id);
  CREATE INDEX idx_impersonation_logs_impersonator ON public.impersonation_logs(impersonator_id);
  ```

---

## 3. Next Steps & Action Plan

1.  **Fix the Impersonation Engine:** Resolve the token session and RLS issues for impersonated users.
2.  **Unify the Permissions Engine:** Transition verification rules from static files to the database-driven RBAC structure.
3.  **Refactor Large UI Components:** Extract sub-components from `admin.tsx` and `shell.tsx` into smaller, reusable structures.
4.  **Isolate Rate Limiting:** Move transient session rate limits from PostgreSQL to a fast, in-memory store.
