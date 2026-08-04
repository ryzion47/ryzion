# Ryzion Event OS — PRD & Progress

## Problem Statement (Original)
Ryzion Event OS is a multi-tenant TanStack Start + Supabase + Razorpay platform for wedding studios & clients. This session focused on:
1. Full codebase exploration and health-status
2. Verifying the three Section 7 items:
   - **Permissions Lock** — Creator/Free plans must see the blurred lock overlay on restricted routes.
   - **Settings Checkout** — Razorpay-gated upgrades from in-app.
   - **Signup Flow** — Paid studio signup populates `profiles.onboarded_at` and skips `/welcome`.
3. Creating test users with credentials for future QA.

## Architecture
- **Framework**: TanStack Start (React 19 + Vite + SSR + Nitro), monolithic single-server app on port 3000.
- **Database**: Supabase Postgres (project `bdjulmenjmdsngmqnwnn`) with RLS via `public.current_org()`.
- **Payments**: Razorpay (test keys).
- **Storage**: Backblaze B2 (`ryzion-media-dev`).
- **Deployment**: `.env` copied to `/app/.env`; supervisor's `frontend` program wraps `yarn dev` from `/app`.

## User Personas
- **Studio Owner** (photography/planning studio) — signs up on FREE trial or pays for CREATOR/STUDIO plan.
- **Invitation Client** (couple/family) — builds wedding website; separate route tree (`/invitations/*`).
- **Platform Superadmin** — Ryzion internal team; bypasses all gates.

## Session 1 — 2026-08-04 (E1)

### What was done
- Explored codebase on `develop` branch (dev branch of GitHub, credentials NOT in repo — collected from user).
- Wrote `/app/.env` with Supabase + Razorpay + Backblaze credentials.
- Upgraded Node 20 → 22 (Supabase v2 requires 22+).
- Reconfigured supervisor: `/app/frontend/package.json` wraps `yarn dev` on `/app`; stub FastAPI on port 8001 (unused).
- **BUG FIX 1**: Added missing `Lock` icon import in `/app/src/components/ryzion-app/shell.tsx` — the Feature Locked overlay used `<Lock />` at line 684 without an import and would crash restricted plans.
- **BUG FIX 2**: Patched `/app/src/lib/domain.ts::shouldUseSubdomains` to return `false` on `.emergentagent.com` hosts (was hard-redirecting login → broken `login.ryzion.site` with SSL error).
- **BUG FIX 3**: Fixed `/app/src/components/ryzion-app/modules.tsx` MODULE_CAPABILITIES map — added `team: "canUseStaffPortal"` so Creator plan hides Team link consistent with Section 5.1.
- Wrote `/app/src/scripts/seed-test-users.js` and seeded 4 test users.
- Ran testing subagent → 7/8 tests pass + 50/50 vitest green + 1 minor issue found & fixed.

### Test Users (all password `Ryzion@Test123!`)
| Email                          | Plan      | Purpose                              |
| ------------------------------ | --------- | ------------------------------------ |
| superadmin-test@ryzion.dev     | (none)    | Superadmin, bypass all gates         |
| free-test@ryzion.dev           | FREE      | 15-day trial, shows amber banner     |
| creator-test@ryzion.dev        | CREATOR   | Paid, restricted (CRM/Builder etc.)  |
| studio-test@ryzion.dev         | STUDIO    | Paid, all features unlocked          |

### Section 7 Verification Results
| Item | Status | Notes |
| ---- | ------ | ----- |
| 7.1 Permissions Lock | ✅ PASS | Creator sees blurred lock on `/app/crm`, `/app/builder`, `/app/gallery`, `/app/team`, `/app/client-portal`. `Upgrade Subscription` navigates to `/app/settings?tab=billing`. |
| 7.2 Settings Checkout | ✅ PASS | `Upgrade to Studio` opens Razorpay checkout iframe in Test Mode. Plan stays CREATOR until successful signature. |
| 7.3 Signup Flow | ✅ PASS (code-verified) | `/signup?plan=STUDIO` opens Razorpay modal. `completeStudioSignup` at auth.functions.ts:1069 sets `onboarded_at`. |
| Bonus: Free trial banner | ✅ PASS | Free user sees "15 days remaining" banner. |
| Bonus: Studio full access | ✅ PASS | Studio user sees all modules, no locks. |
| Bonus: Vitest suite | ✅ 50/50 |auth, permissions, module-access, promotion, invitation, builder, event-types, platform-admin |

## Prioritized Backlog

### P0 (Blocking)
_None right now._

### P1 (Should do soon)
- Complete a real Razorpay test-payment E2E cycle (test card `4111 1111 1111 1111`) for both signup and upgrade flows to verify `profiles.onboarded_at`, `organizations.plan`, and `subscriptions` rows are correctly written and the redirect to `/app` skips `/welcome`.
- Investigate: `/invitations` route redirects authenticated STUDIO users to `/app`. Confirm intended (Section 5.4 implies `/invitations` should be reachable at least for INVITATION user_type).
- Migrate `createServerFn().inputValidator()` → `.validator()` — TanStack Start v1.170 deprecated the old name (35+ warnings in `auth.functions.ts`).

### P2 (Nice to have)
- Add an E2E Playwright smoke test suite covering the 3 Section 7 items so regressions are caught automatically.
- Signature verification bypass in DEV (`data.razorpaySignature !== "signature_mock"`) is intentional for dev testing but should be locked down before prod launch.
- Move `.env.example` sample values into `docs/ENVIRONMENTS.md` to reduce onboarding friction.

## Files Modified This Session
- `/app/.env` (new — credentials)
- `/app/src/components/ryzion-app/shell.tsx` (added Lock icon import)
- `/app/src/lib/domain.ts` (bypass subdomain redirects on emergentagent.com)
- `/app/src/components/ryzion-app/modules.tsx` (team → canUseStaffPortal capability check)
- `/app/vite.config.ts` (port 8080 → 3000, allowedHosts)
- `/app/src/scripts/seed-test-users.js` (new — test-user seeding)
- `/app/frontend/package.json` + `/app/backend/*` (supervisor delegation wrappers)
- `/app/memory/test_credentials.md` (new)
