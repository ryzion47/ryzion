# Ryzion — Deployment & Production Readiness

Companion to `ENVIRONMENTS.md` (already in repo). This file adds the
production checklist, the technical-debt register, and the readiness
score with justification.

## 1. Environment layout

Three isolated projects, one Supabase per project, one storage
bucket per project. Zero shared credentials, DB rows, or user accounts.

| Env         | Project          | `VITE_APP_ENV` | Banner |
| ----------- | ---------------- | -------------- | ------ |
| development | `ryzion-dev`     | `development`  | red    |
| staging     | `ryzion-staging` | `staging`      | orange |
| production  | `ryzion-prod`    | `production`   | hidden |

Promotion = Remix project → set `VITE_APP_ENV` → replay migrations in
filename order → point domain.

## 2. Secret matrix

Required in every environment:

| Secret                                                       | Server-only? | Set via      |
| ------------------------------------------------------------ | ------------ | ------------ |
| `SUPABASE_URL` / `VITE_SUPABASE_URL`                         | mixed        | Cloud auto   |
| `SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_PUBLISHABLE_KEY` | mixed        | Cloud auto   |
| `SUPABASE_SERVICE_ROLE_KEY`                                  | yes          | Cloud auto   |
| `SUPABASE_DB_URL`                                            | yes          | Cloud auto   |
| `OPENROUTER_API_KEY`                                         | yes          | Cloud auto   |
| `RAZORPAY_KEY_ID`                                            | yes          | `add_secret` |
| `RAZORPAY_KEY_SECRET`                                        | yes          | `add_secret` |
| `RAZORPAY_WEBHOOK_SECRET`                                    | yes          | `add_secret` |
| Storage adapter creds (per provider, later slice)            | yes          | `add_secret` |

## 3. Pre-launch checklist

Auth

- [ ] Password HIBP enabled.
- [ ] Email verification required on protected routes.
- [ ] `/forgot-password` + `/reset-password` routes live.
- [ ] `supabase.auth.signOut({ scope: 'global' })` wired to "sign out of
      all devices" button.
- [ ] Rate limit table + guard on reset-password, invite-send, AI
      generate.

Tenancy

- [ ] Every tenant table has `organization_id NOT NULL`.
- [ ] Every RLS policy filters by `organization_id = current_org()`.
- [ ] Org switcher visible in app shell.
- [ ] Signup flow creates a personal org automatically.
- [ ] Invite-user flow adds user to org via `organization_members` with a
      chosen role.

Terminology

- [ ] Marketing homepage says "event industry (weddings included)".
- [ ] `__root.tsx` head meta uses generic copy.
- [ ] Onboarding wizard shows event types beyond wedding.
- [ ] Every business table has `event_type` + `event_date` populated.
- [ ] UI copy sweep for the 22 terms in `TERMINOLOGY.md` §1.

Storage

- [ ] Object keys prefixed with `org/{organization_id}/`.
- [ ] Provider abstraction in place, adapter selected via
      `organizations.storage_provider`.
- [ ] Signed URLs default TTL ≤ 15 minutes.

Data

- [ ] Every tenant table has an index on `(organization_id, created_at)`.
- [ ] Every FK is `on delete` explicit (cascade or restrict).
- [ ] `updated_at` trigger on every table with mutable rows.

Ops

- [ ] Env banner hidden in production.
- [ ] Razorpay live key guard active.
- [ ] Preview banner (`src/components/ryzion-app/preview-banner.tsx`)
      removed from any surface that ships to production.
- [ ] Analytics + error reporting wired.
- [ ] Sentry-equivalent logging on server fns.

## 4. Post-launch monitoring

- AI Gateway usage limits set per env.
- Supabase slow-query alerts on:
  - `crm_leads` list by org.
  - `storage_assets` list by org + folder.
  - `analytics` daily rollups.
- Weekly review of `security--get_scan_results`.

## 5. Technical debt register

| Item                                                                 | Impact                                 | Slice              |
| -------------------------------------------------------------------- | -------------------------------------- | ------------------ |
| `wedding_date` / `bride_name` / `groom_name` columns kept as aliases | low, generated columns cost negligible | Phase B rename     |
| No global audit table                                                | medium                                 | dedicated slice    |
| Storage adapter still Supabase-only                                  | high (cost)                            | storage slice      |
| Some server fns rethrow raw Postgres errors                          | low                                    | error-shape pass   |
| No Redis / job queue — derivative jobs polled                        | medium                                 | infra slice        |
| Onboarding writes profile fields the RLS doesn't yet re-check        | low                                    | with org migration |
| CRM Kanban empty state (no columns when zero leads)                  | low, UX                                | small fix          |

## 6. Scalability audit

- Reads: Supabase Postgres, RLS-scoped queries → org-partitioned indexes
  will keep p95 < 100ms up to ~10M rows per tenant.
- Writes: single-writer per tenant is fine; storage pipeline jobs are
  the only high-throughput path — currently polled, should move to a
  queue at ~1k jobs/min.
- AI: AI Gateway with per-org monthly cap (feature flag on
  subscription tier).
- Storage: per-org bucket prefix + provider choice keeps egress cost
  bounded per tenant.

## 7. Performance audit

- ✅ Route-level code splitting via TanStack Router.
- ✅ Suspense + `useSuspenseQuery` for loader-fed routes.
- ⚠ Some list screens still fetch all rows client-side (Gallery,
  Storage). Add pagination in a dedicated pass.
- ⚠ Images not yet served from WebP/AVIF derivatives even though the
  pipeline exists — wire the `<picture>` fallbacks in Gallery.

## 8. Production readiness score

**Current: 6.5 / 10.**

Justification:

- +2.0 Auth flow works end-to-end with Supabase-managed session,
  bearer middleware, and role-gated policies.
- +1.5 Environment isolation infra is in place (banner, guard, docs).
- +1.5 RLS is enabled on every business table and reviewed.
- +1.0 Server functions follow the modern pattern (validators,
  middleware, no admin-in-client leaks).
- +0.5 CI-blocking typechecker + error reporting.

- −1.0 Tenancy is per-user, not per-org — blocks team accounts.
- −1.0 Terminology + event types still wedding-only in UI + schema.
- −0.5 Auth surface missing forgot/reset/verify flows.
- −0.5 Storage locked to Supabase Storage; no provider abstraction.
- −0.5 No audit trail table.

**Target after this refactor completes: 9.0 / 10.** Remaining 1.0 is
audit trail depth, queue-based storage pipeline, and observability
polish — planned but out of this scope.
