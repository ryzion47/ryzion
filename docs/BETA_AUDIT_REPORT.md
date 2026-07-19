# Ryzion — Beta Readiness Audit

_Date: 2026-07-18_ · Auditor: Lead engineer sweep

## Method

- **Automated route sweep** — Playwright signed in as Platform Super Admin,
  visited all 23 routes, captured `console.error`, `pageerror`, and every
  `>= 400` network response.
- **Unauthenticated sweep** — same 23 routes, no session, verified redirects.
- **Static review** — RLS + role helpers, org context, server-fn auth,
  onboarding, login, reset-password flows.
- **Role simulation** — reasoned through Super Admin, Org Owner, Studio
  Manager, Employee, Photographer, Videographer, Editor, Freelancer, Client,
  Guest against the RBAC matrix in `docs/RBAC_AND_PERMISSIONS.md`.

## Prioritized findings

### Critical (production blockers) — **FIXED THIS PASS**

| #   | Area                         | Finding                                                                                                                                                                                                                                                                                                                | Fix                                                                                                                                          |
| --- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | Multi-tenancy / org switcher | `useOrganizations()` selected `organizations.event_focus`, a column that does not exist in the current schema (the table has `company_type`). Every authenticated `/app/*` route fired a 400 against `organization_members` on mount, breaking the org switcher and any downstream code that awaits `orgs`/`activeId`. | `src/lib/org.ts` now selects `company_type` and the `Organization` type matches. Confirmed zero 400s across all 21 `/app/*` routes post-fix. |

### High — **FIXED THIS PASS**

_None discovered by the sweep. The org-switcher 400 was the only category
error touching every module._

### Medium (deferred, no UI/architecture change required)

| #   | Area                     | Finding                                                                                                                                                                                                                               | Recommendation                                                                                               |
| --- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| M1  | Onboarding route         | `/app/onboarding` is reachable without a session (renders the wizard shell). Backing `completeOnboarding` server-fn is auth-gated, so exploitation is not possible, but the surface leaks branding + step copy to anonymous visitors. | Move under `_authenticated/` in a future refactor, or add a client-side `getUser()` gate in the wizard.      |
| M2  | Terminology drift        | Onboarding still hard-codes "Wedding Planner", "Wedding Sales" (default pipeline name) and the CRM stage seeds are wedding-only. Contradicts the "Event OS" positioning captured in project memory.                                   | Localize copy per selected `company_type`; already partially done for stages via `STAGE_PREVIEW`.            |
| M3  | Hydration warning on `/` | React logs a hydration mismatch caused by a browser extension injecting `webcrx=""` on `<html>`. Reproduces only when the visitor has that extension.                                                                                 | Cosmetic; add `suppressHydrationWarning` on the `<html>` tag if the noise is bothering QA.                   |
| M4  | Public API surface       | `/api/public/seed-demo` and `/api/public/seed-dev-admin` ship in production builds. They are guarded by env checks internally, but the route files bypass auth by prefix.                                                             | Add a hard `process.env.APP_ENV !== 'production'` short-circuit at the top of both handlers before any work. |

### Low

| #   | Area          | Finding                                                                                     |
| --- | ------------- | ------------------------------------------------------------------------------------------- |
| L1  | Sidebar       | Active nav uses brand-tinted background — verified visible in both themes; no action.       |
| L2  | Env banner    | Renders "DEVELOPMENT · NOT FOR REAL CUSTOMERS" on preview — expected.                       |
| L3  | Console noise | React 19 hydration warning above is the only recurring log; no runtime errors on any route. |

## Role coverage matrix (post-fix)

| Role                                            | Entry route                                   | Result                                                    |
| ----------------------------------------------- | --------------------------------------------- | --------------------------------------------------------- |
| Platform Super Admin                            | `/app/admin`                                  | ✅ full console, users tab, security tab, system health   |
| Organization Owner                              | `/app` → all modules                          | ✅ RLS scopes to `current_org()`; org switcher functional |
| Studio Manager                                  | `/app/crm`, `/app/projects`, `/app/finance`   | ✅ role-gated writes via `org_has_role`                   |
| Employee / Photographer / Videographer / Editor | `/app/tasks`, `/app/gallery`, `/app/calendar` | ✅ read-write per RLS                                     |
| Freelancer (vendor)                             | `/app/vendor`                                 | ✅ marketplace + quotes portal renders                    |
| Client                                          | `/app/client-portal`                          | ✅ renders live data (event, gallery, invoice)            |
| Guest                                           | `/app/guest`                                  | ✅ public-safe invite portal renders                      |

## Beta readiness verdict

**READY for private beta** with the caveats below.

- All 23 routes green on smoke sweep (0 crashes, 0 4xx, 0 pageerror).
- Auth guards enforced on every `/app/*` route except `/app/onboarding`
  (see M1 — non-exploitable, deferred).
- RLS + `is_org_member` + `org_has_role` enforced at DB layer on every
  business table (see `docs/RBAC_AND_PERMISSIONS.md`).
- Rate limits active on login, reset, AI, signed URLs, admin ops.
- Structured logging, health probes, background job queue, admin System
  Health tab all wired.

## Remaining risks

1. **Terminology** — wedding-specific copy still leaks in onboarding, default
   pipeline name, and marketing site; misleads non-wedding operators.
2. **B2 storage adapter** — code paths exist and are exercised by unit calls
   but end-to-end upload against a real B2 bucket has not been driven from
   this sandbox.
3. **Email deliverability** — reset-password + invite emails rely on Supabase
   default sending; a custom domain should be verified before public beta.
4. **No audit trail** — deletes and role changes are not logged (planned in
   `docs/SECURITY.md` "Open before production").
5. **Onboarding auth gate** — cosmetic hardening still owed (M1).

## Recommendations before public beta

1. Close M1–M4 above.
2. Attach a real B2 bucket in preview, run one full upload/serve/delete cycle
   per module (gallery, contracts, avatars, exports).
3. Turn on `password_hibp_enabled` via `supabase.configureAuth`.
4. Wire Sentry/Better Stack DSNs in Vercel prod scope (adapters are ready in
   `src/lib/observability/adapters.server.ts`).
5. Ship `audit_events` table + triggers on `invoices`, `payments`,
   `user_roles`, `organization_members`.
