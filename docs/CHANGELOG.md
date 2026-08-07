# Changelog

Chronological — most recent first. Versions correspond to internal milestones, not npm releases.

## 0.10.0 — 2026-08-07 (FREE trial + signup & onboarding contracts)

- **Start a 14-day free trial with no card.** A bare `/signup` now opens the FREE trial —
  1 org, 1 team member, 1 client, 1 event, 5 GB — instead of a ₹13,482 Studio checkout. When the
  trial ends the workspace locks until you pick a plan. Enforced server-side; see
  [PRICING.md](PRICING.md) for the caps and how the lock works.
- **Onboarding is three steps, not six.** Company → Services → Review. Role, team size and module
  toggles are gone: the first user is always the owner, seats come with the plan, and modules live
  in Settings. The last step now shows the plan you are actually on instead of asking you to pick
  one again.
- **Only the verticals that work are selectable.** Photography Studio is ready; Wedding Planner and
  Videography Studio are marked Beta; the rest show "Coming soon" and are disabled — in both the
  welcome form and the onboarding wizard, and refused by the server independently.
- Fixed: choosing "Business / Studio" after a free-trial signup demanded ₹13,482 before it would
  create a workspace. There was no free path through studio creation at all.
- Fixed: every `/signup?plan=…` link from the pricing page server-rendered "Studio Plan ·
  ₹13,482/year" before flipping to the real plan, and threw a hydration error doing it.
- Fixed: `/invitations/publish` quoted ₹499 and ₹899 while the server charged the promotional ₹399
  and ₹699. Both now read the same source.
- Fixed: "Start Free" and "Book a Demo" in the homepage hero did nothing when clicked.
- Fixed: creating a project past your plan's cap failed silently — the dialog just sat there.
- Fixed: onboarding finished "successfully" while leaving the workspace owner with **no role at
  all** (`user_roles` has no INSERT policy, and the failed write was never checked).

### For contributors

- New `src/lib/subscription.server.ts` — plan caps and trial expiry. Server-side only, by design.
- `requireSupabaseAuth` now enforces the trial lock, so gating is **default-deny**. Use
  `requireSupabaseAuthAllowExpired` only for routes a locked-out user needs in order to pay;
  `src/tests/subscription.wiring.test.ts` fails if that allowlist grows.
- Migration `20260807010000_free_trial_plan.sql` adds `organizations.trial_ends_at` (nullable —
  **NULL means no trial, never expires**, so existing orgs are grandfathered) and seeds the `FREE`
  row in `subscription_limits`, which until now was read by nothing.
- **Deploy ordering matters:** apply the migration before the code. Without the column,
  `permissions.ts` resolves every paid studio to FREE.
- Two conflicting trial notions removed — `shell.tsx` and `permissions.ts` each inferred a 15-day
  window from `org_created_at`.
- Tests 59 → 81. Lint budget ratcheted 543 → 541.

## 0.9.0 — 2026-07-18 (Documentation phase)

- Added `/docs` full documentation set (19 files).
- Fixed sidebar active-nav visibility in light mode.
- Fixed KPI sparkline gradients (invalid SVG IDs).
- DEV/STAGING banner no longer overlaps top bar.

## 0.8.0 — 2026-07-18

- Light/dark theme parity across Operator design system.
- Theme preference persisted in `localStorage`.
- Blanket CSS remap for hardcoded dark hexes → light tokens.

## 0.7.0 — 2026-07-18

- Removed demo login accounts from login page.
- Platform super-admin user management (list, create, invite, suspend, restore, soft-delete, reset password, force logout, set role).
- Env-aware seed endpoint `/api/public/seed-dev-admin`.
- `profiles.status` + `deleted_at` for soft-delete.

## 0.6.0 — 2026-07-17

- Environment isolation: `VITE_APP_ENV`, env banner, `assertPaymentEnv()`, `ENVIRONMENTS.md`.
- Website Builder v2 (section-based, 21 catalog entries, cream/gold aesthetic, device preview, fullscreen preview).
- Builder AI generation + version history.

## 0.5.0 — 2026-07-17

- Multi-tenancy: `organizations`, `organization_members`, `event_type_enum`.
- Backfill of `organization_id` across 22 tenant tables.
- Trigger `tg_set_organization_id` auto-fills on insert.
- Org switcher in sidebar.

## 0.4.0 — 2026-07-17

- Onboarding wizard (6 steps): business type, team size, event volume, needed modules, plan recommendation.
- Module gating in sidebar based on enabled modules.

## 0.3.0 — 2026-07-16

- Analytics module (live KPIs, revenue series, lead funnel).
- Financials + Marketplace modules.
- Client + Vendor + Guest portals.

## 0.2.0 — 2026-07-16

- CRM (leads, pipelines, stages, Kanban) with AI lead scoring.
- Storage pipeline: tiers, derivative jobs (thumb/webp/avif), daily usage rollup.
- Signed upload/download URLs via server fn.

## 0.1.0 — 2026-07-16

- Initial multi-module skeleton (Dashboard, Projects, Tasks, Calendar, Team, Gallery, Settings).
- Operator design system baseline.
- Sidebar + shell + module registry.
- Marketing homepage.
