# Security Audit — Production Hardening 3.0

_Date_: 2026-07-18 · _Auditor_: Lead Architect (self-review)

## Scope

Application layer only. Infrastructure providers (Supabase, Vercel, Backblaze
B2, Cloudflare) are audited via their SOC 2 reports.

## Method

- Static review of every `.functions.ts` and `src/routes/api/**` handler.
- RLS coverage grid vs `docs/DATABASE.md`.
- Rate-limit coverage grid vs `RL_POLICIES` in `src/lib/rate-limit.server.ts`.
- Threat modeling for auth, tenancy, storage, and admin actions.

## Findings & status

| #   | Area                 | Finding                                                                                                                                                                                 | Severity | Status                                    |
| --- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------- |
| 1   | Auth                 | Login / signup / password reset endpoints rate-limited by IP+email.                                                                                                                     | —        | ✅ Shipped Slice 2                        |
| 2   | Auth                 | Reset-password flow re-authenticates and rotates session.                                                                                                                               | —        | ✅ Shipped                                |
| 3   | Tenancy              | All 22 business tables carry `organization_id` + RLS filter via `current_org()` and `is_org_member(auth.uid(), organization_id)`.                                                       | —        | ✅ Shipped                                |
| 4   | Tenancy              | `owner_id` retained as attribution only; not used for the auth boundary.                                                                                                                | —        | ✅ Enforced by convention                 |
| 5   | Privilege escalation | Roles live in dedicated `user_roles` table; `has_role()` is `SECURITY DEFINER`. Admin server functions verify role via `context.supabase` (RLS-aware) before importing `supabaseAdmin`. | —        | ✅ Shipped                                |
| 6   | Storage              | 15-minute signed URL TTL, per-org key prefixes, upload MIME + size validation, B2 lifecycle rules.                                                                                      | —        | ✅ Shipped Slice B2                       |
| 7   | Rate limiting        | Postgres-backed atomic `rl_hit()`; policies for login, signup, forgot, reset, AI, signed URLs, admin user actions.                                                                      | —        | ✅ Shipped Slice 2                        |
| 8   | Public routes        | `/api/public/*` bypasses auth by design; every handler verifies signatures or serves non-sensitive data.                                                                                | —        | ✅ Reviewed                               |
| 9   | Secrets              | No `SUPABASE_SERVICE_ROLE_KEY` reachable from the client bundle; `.server.ts` files blocked by import protection.                                                                       | —        | ✅ Verified                               |
| 10  | Observability        | Structured logs with correlation IDs; optional Sentry/Better Stack/PostHog sinks; superadmin System Health dashboard.                                                                   | —        | ✅ Shipped Hardening 3.0                  |
| 11  | Backups              | Managed daily Postgres backups + B2 versioning; DR playbook documented.                                                                                                                 | —        | ✅ Documented in `docs/BACKUPS_AND_DR.md` |
| 12  | Jobs                 | Generic `JobQueue` abstraction with atomic `claim_jobs` leasing; ready to swap to Redis without code changes.                                                                           | —        | ✅ Shipped Hardening 3.0                  |
| 13  | Payments             | Live Razorpay keys guarded by env — `src/lib/payments-guard.server.ts` blocks live keys outside `production`.                                                                           | —        | ✅ Shipped env isolation                  |
| 14  | Auth email           | Google OAuth enabled; email sign-ups gated by confirm email.                                                                                                                            | —        | ✅ Configured                             |

### Known accepted risks

- Superadmin dashboard is protected by RLS + `has_role('superadmin')`. There is
  no IP allow-list on it; the login rate limit is the only pre-auth throttle.
  Acceptable at current scale.
- Postgres queue is not multi-region. Acceptable while the DB itself is
  single-region.

## Follow-ups (not blocking beta)

1. Alert-manager rules on `security_events` volume anomalies.
2. Optional 2FA (TOTP) for superadmins.
3. Automated quarterly DR restore drill (currently manual — see `docs/BACKUPS_AND_DR.md`).

## Verdict

**Fit for beta / limited production.** All Priority-1 gaps from
`AUDIT-PHASE-2.md` are closed. Follow-ups above are Priority-3 improvements.
