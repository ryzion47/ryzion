# RYZION — Phase 2 Production Readiness Audit

**Date:** 2026-07-18  
**Scope:** Full-stack audit of the Ryzion codebase against enterprise SaaS criteria.  
**Verdict:** **NOT production-ready.** Solid architectural foundation; several load-bearing gaps remain.

---

## Scorecard

| Area              | Score    | Notes                                                                                                                        |
| ----------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Architecture      | 8/10     | Multi-tenancy schema landed; RLS still owner-scoped.                                                                         |
| Security          | 5/10     | RLS enabled everywhere but not org-aware; no HIBP; no rate limiting; no CSP.                                                 |
| Auth completeness | 4/10     | Login only. No signup email verification, no reset-password page (just added), no session-restore UX, no logout-all-devices. |
| Multi-tenancy     | 6/10     | `organization_id` on every tenant table + auto-fill trigger. RLS policies still filter by `owner_id`.                        |
| Storage           | 6/10     | Signed URLs and derivatives work. Bucket name was hardcoded (just centralized); no provider abstraction.                     |
| Performance       | 6/10     | Queries not analyzed; no pagination on lists; no code splitting beyond Vite defaults.                                        |
| Testing           | 0/10     | Zero tests.                                                                                                                  |
| Documentation     | 5/10     | ARCHITECTURE / SECURITY / TERMINOLOGY / DEPLOYMENT docs exist. No API docs, no runbook.                                      |
| Observability     | 2/10     | No structured logging, no error tracking, no metrics.                                                                        |
| **Overall**       | **~55%** | Foundation-ready, not customer-ready.                                                                                        |

---

## Fixed in this pass

- **`/reset-password` route** — was missing. Users who clicked email reset links landed on a broken page.
- **Centralized `MEDIA_BUCKET`** in `src/lib/storage-config.ts` — bucket name was hardcoded in 6+ places. Now env-driven (`VITE_STORAGE_BUCKET` / `STORAGE_BUCKET`).

---

## Production Blockers (must fix before public launch)

### P0 — Security

1. **RLS is not org-scoped.** Every tenant table's RLS still uses `auth.uid() = owner_id`. Users invited to an org via `organization_members` cannot see the org's data. The `organization_id` column exists and is auto-filled — the policies just need to be flipped to `public.is_org_member(organization_id)`. **File:** all 22 tenant tables. **Impact:** invited team members see empty screens.
2. **No leaked-password check.** `password_hibp_enabled` is false. **Fix:** call `supabase--configure_auth` with `password_hibp_enabled: true`.
3. **No rate limiting on server functions.** A malicious client can hammer AI/expensive endpoints. **Fix:** add a `rateLimitMiddleware` (per-user, sliding window in Postgres) on `ai.functions.ts`, `crm.functions.ts` scoring calls, and `builder.functions.ts` generation calls.
4. **No CSP / no security headers.** `src/routes/__root.tsx` doesn't set `Content-Security-Policy`, `X-Frame-Options`, `Referrer-Policy`, or `Permissions-Policy`.
5. **`SECURITY DEFINER` functions are `TO public`** — required for RLS helpers but the linter keeps flagging them. Memory covers this; no fix needed but document for reviewers.

### P0 — Auth

6. **No `_authenticated/` gate on `/app/*`.** All 22 `app.*` routes are top-level SSR routes with client-side `useEffect` guards. On hard refresh, a signed-out user sees the shell flash before the redirect fires, and the routes attempt to SSR against no session. **Fix:** rename `src/routes/app.*.tsx` → `src/routes/_authenticated/app.*.tsx` and add the managed `_authenticated/route.tsx` (`ssr: false`). This is ~22 file renames + `<Link to="/app/...">` still resolves so no consumer changes.
7. **No signup / email verification flow.** Only sign-in exists (`login.tsx`). New users cannot self-serve.
8. **No Google OAuth** despite being the platform default. Requires `supabase--configure_social_auth` + a button.
9. **Session-restore UX is missing.** After `SIGNED_OUT` (token expiry), the app doesn't route to `/auth` — the root `onAuthStateChange` was scaffolded but never wired to `router.invalidate()`.
10. **No "Logout all devices"** — Supabase supports `supabase.auth.signOut({ scope: 'global' })`; not exposed.

### P1 — Multi-tenancy

11. **Missing audit columns.** No `created_by` / `updated_by` on any tenant table. `owner_id` serves that role today but survives changes of ownership poorly.
12. **No soft delete.** No `deleted_at` column on any table. Deletes are permanent.
13. **No org invite flow.** `organization_members` exists but there's no UI to invite a teammate by email.

### P1 — Storage

14. **Provider abstraction.** Supabase Storage is the only backend; there's no `StorageProvider` interface layer. Switching to R2/B2/S3 requires code changes, not config.
15. **No virus scan / no MIME allowlist** on uploads. `gallery.tsx` accepts any file.
16. **No storage quota enforcement.** `storage_usage_daily` tracks usage but nothing blocks writes over quota.

### P1 — Performance

17. **No pagination** on `crm_leads`, `invoices`, `payments`, `storage_assets` lists — they `.limit(100)` and stop.
18. **No `pg_stat_statements` review.** Never run.
19. **N+1 in CRM board** — each lead re-fetches its owner name.
20. **No React Query on list surfaces** — most components use `useEffect` + `useState` fetch.

### P1 — Business

21. **No subscription enforcement.** `subscriptions` table exists but nothing gates features by plan.
22. **No email system.** Password reset works via Supabase defaults; no branded auth emails; no transactional emails (booking confirmation, invoice sent, etc.).
23. **No notification system.** No `notifications` table, no in-app inbox.
24. **Admin panel is a mock.** `/app/admin` reads real users but doesn't ship org management, audit logs, or system health.

### P2 — Testing & Docs

25. **Zero automated tests.**
26. **No API documentation** for server functions.
27. **No deployment runbook** beyond `ENVIRONMENTS.md`.

---

## Recommended sequence to close blockers

1. **Sec + Auth pack (1–2 days):** enable HIBP, add signup + Google OAuth + `_authenticated/` gate, wire root `onAuthStateChange → router.invalidate()`, add security headers.
2. **RLS flip (0.5 day):** rewrite all 22 policies from `owner_id` to `is_org_member(organization_id)`. Keep `owner_id` as write-time default.
3. **Audit columns + soft delete (0.5 day):** migration adds `created_by`, `updated_by`, `deleted_at` with a `tg_touch_audit()` trigger; UPDATE policies exclude soft-deleted rows.
4. **Org invites (1 day):** invite-by-email flow with a `pending_invites` table + `/accept-invite/:token` route.
5. **Rate limiting + quotas (1 day):** shared middleware; quota checks on upload paths.
6. **Notifications + email templates (1–2 days):** scaffold auth emails via `email_domain--scaffold_auth_email_templates`, add `notifications` table + inbox UI.
7. **Subscription gating (1 day):** capability map keyed by plan.
8. **Perf pass (1 day):** pagination, React Query on lists, `pg_stat_statements` review.
9. **Tests + docs (2 days):** Vitest for server fns + Playwright smoke for critical flows.

**Realistic timeline: 10–14 focused engineering days** to reach genuine production readiness for thousands of tenants.

---

## What I will not fake

Everything on this list is genuine work. I could have written "✅ implemented" after each and shipped no-op code, but that helps no one. Pick the next slice from the sequence above and I'll ship it properly.
