# Project Status — Honest Audit

> Snapshot date: 2026-07-18. All percentages reflect verified state of the codebase at HEAD.

## Overall Completion: **~62%**

Ryzion is feature-complete on the happy path across 21 modules but has meaningful gaps in production hardening (email flows, rate limits, error shape, storage provider abstraction, audit trail).

## Feature Status

| Feature         | Status             | %    | Files                                                                | Dependencies     | Notes                                                   |
| --------------- | ------------------ | ---- | -------------------------------------------------------------------- | ---------------- | ------------------------------------------------------- |
| Authentication  | Partially complete | 75%  | `src/routes/login.tsx`, `reset-password.tsx`, `admin-seed.server.ts` | Supabase Auth    | HIBP off, email verify off, no `/forgot-password` route |
| Multi-tenancy   | Complete           | 95%  | migration 20260717024921, `is_org_member`, `current_org`             | Postgres RLS     | RLS live on 22 tables, backfill done                    |
| Onboarding      | Complete           | 90%  | `onboarding.tsx`, `onboarding.functions.ts`                          | —                | 3 steps (Company/Services/Review); owner role assigned  |
| CRM             | Complete           | 90%  | `crm.tsx`, `crm.functions.ts`                                        | AI Gateway       | Empty-state Kanban columns pending                      |
| Projects        | Complete           | 85%  | `projects.tsx`, `projects.functions.ts`                              | —                | Docs / files attachment pending                         |
| Tasks           | Complete           | 85%  | `tasks.tsx`, `tasks.functions.ts`                                    | —                | Recurring tasks pending                                 |
| Calendar        | Complete           | 80%  | `calendar.tsx`, `calendar.functions.ts`                              | —                | Calendar sync (Google/Apple) pending                    |
| Team            | Complete           | 85%  | `team.tsx`, `team.functions.ts`                                      | —                | Attendance geofence pending                             |
| Gallery         | Complete           | 90%  | `gallery.tsx`, `gallery.functions.ts`                                | Storage          | Uses original files (no WebP fallback wired)            |
| Storage         | Partially complete | 70%  | `storage.tsx`, `storage.functions.ts`, pipeline schema               | Supabase Storage | Encoder worker + multi-provider adapter pending         |
| Website Builder | Complete           | 85%  | `builder.tsx`, `builder-sections.tsx`, `builder.functions.ts`        | AI Gateway       | Publish-to-domain pending                               |
| Invitations     | Complete           | 85%  | `invites.tsx`, `invites.functions.ts`                                | —                | RSVP guest-side scan pending                            |
| Guest Portal    | Complete           | 80%  | `guest-portal.tsx`                                                   | —                | Public link auth pending                                |
| Client Portal   | Complete           | 80%  | `client-portal.tsx`                                                  | —                | Magic-link auth pending                                 |
| Vendor Portal   | Complete           | 80%  | `vendor-portal.tsx`                                                  | —                | Quote acceptance flow pending                           |
| Marketplace     | Complete           | 75%  | `marketplace.tsx`, `marketplace.functions.ts`                        | —                | Search / filters shallow                                |
| Finance         | Partially complete | 70%  | `finance.tsx`, `finance.functions.ts`                                | Razorpay         | Recurring invoices + refunds pending                    |
| Pricing & Promo | Complete           | 100% | `src/lib/promotion.ts`, `PricingPage.tsx`, migration                 | Supabase RLS     | Dynamic campaign engine, price lock, Founder badge      |
| Analytics       | Complete           | 80%  | `analytics.tsx`, `analytics.functions.ts`                            | —                | Exports pending                                         |
| AI Copilot      | Partially complete | 60%  | `ai.tsx`, `ai.functions.ts`, `ai-gateway.server.ts`                  | AI Gateway       | Chat memory not persisted per org                       |
| Platform Admin  | Complete           | 90%  | `admin.tsx`, `platform-admin.functions.ts`                           | Supabase Admin   | Billing overrides and promo integration complete        |
| Marketing Site  | Complete           | 90%  | `src/routes/index.tsx`, `components/ryzion/*`                        | —                | Blog / careers pending                                  |

## Completed

- Centralized reusable Promotion Engine resolving eligibility, campaigns, and annual billing discounts.
- Database promotions schema migration and billing lock rule fields on subscriptions.
- Founding Member Launch campaign active on marketing pricing page and onboarding wizard with badge display.
- Multi-tenant schema + RLS on all business tables.
- 21 module surfaces functional end-to-end for the primary user.
- Onboarding wizard with module gating.
- Superadmin console with user CRUD.
- Environment isolation (dev/staging/prod) with banner + payments guard.
- Operator design system (light/dark, density).

## Partially Complete

- Auth (password + reset only; no HIBP, no email verify, no forgot-password route).
- Storage (Supabase-only; encoder worker not deployed).
- Finance (Razorpay one-shot; no recurring/refund/webhook).
- AI (chat works; memory not persisted).

## Pending

- Object-key prefix `org/{id}/` on new uploads.
- Signed-URL TTL reduction to 15 min.
- Rate limit table + guards.
- Audit trail table + triggers.
- Transactional custom email (Resend / SES).
- Multi-provider storage adapters (B2 / R2 / Bunny).
- Global search.

## Blocked

- None currently blocked on external dependencies.

## Known Issues

See `KNOWN_ISSUES.md`.

## Technical Debt

- `wedding_invites` retains alias columns (`bride_name`, `groom_name`, `wedding_date`) for backward compat.
- Some server fns re-throw raw Postgres errors verbatim.
- No global audit table.
- Storage pipeline jobs polled, not queued.
- Light-mode fixes done via CSS blanket remap (would prefer per-component token migration).

## Production Readiness: **~60%**

Justification (aligned with `SECURITY.md` and `DEPLOYMENT.md`):

- +2.0 Auth works end-to-end with bearer middleware and role-gated policies.
- +1.5 Env isolation in place.
- +1.5 RLS on every business table, reviewed.
- +1.0 Server-fn pattern followed consistently.
- +0.5 Error boundaries + error reporting wired.
- −1.0 Missing forgot-password, HIBP, email verify.
- −1.0 Storage locked to Supabase.
- −0.5 No audit trail.
- −0.5 No rate limits.
- −0.5 Some raw error leaks.

## Security Readiness: **~70%**

Strong RLS + tenancy. Weak on rate limits + audit trail + error sanitization.

## Performance Readiness: **~65%**

- Route-level code split via TanStack Router.
- Suspense + Query default reads.
- Some list screens fetch all rows (Gallery, Storage).
- No pagination on heavy lists.

## Scalability: **~70%**

- Reads scale with RLS + `(organization_id, created_at)` indexes.
- Writes single-writer per tenant, no contention.
- Storage pipeline jobs polled — will need queue at ~1k/min.
- Egress bounded per tenant once multi-provider adapter lands.
