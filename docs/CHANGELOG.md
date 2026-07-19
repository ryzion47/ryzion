# Changelog

Chronological — most recent first. Versions correspond to internal milestones, not npm releases.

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
