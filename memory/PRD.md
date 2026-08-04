# Ryzion Event OS — PRD & Progress

## Problem Statement
Ryzion is a multi-tenant TanStack Start + Supabase + Razorpay platform for event/wedding studios and clients. Studios manage their business workspace; INVITATION user_type builds wedding websites & RSVPs.

## Architecture
- **Framework**: TanStack Start (React 19 + Vite + SSR + Nitro), monolithic server on port 3000
- **DB**: Supabase Postgres project `bdjulmenjmdsngmqnwnn` (RLS via `public.current_org()`)
- **Payments**: Razorpay test `rzp_test_TLktRDYKFuXU4X`; HMAC-SHA256 verified server-side (**no bypass anywhere**)
- **Storage**: Backblaze B2 (`ryzion-media-dev`)
- **Runtime**: Node 22, `/app/.env` gitignored, supervisor wraps `yarn dev` on `/app`
- **Promotions**: DB-backed `promotions` table (23 columns); "Founding Member Launch" seeded

## Sessions Summary

### Session 1 — Health & Section 7 verification
Bootstrapped env, upgraded Node 22, seeded 4 test users, fixed 3 blocking bugs (Lock icon import, subdomain redirect on preview, Creator sidebar Team leak). 7/8 E2E + 50/50 vitest.

### Session 2 — Four next-action items
Invitations route, Razorpay payment-cycle Node integration test, Playwright Section 7 suite (13 tests), inputValidator→validator migration (128 sites). Discovered + patched subscriptions schema-lag bug.

### Session 3 — Migration + Security hardening
Applied `20260722120000_promotions_and_billing.sql` to live DB (Management API, syntax fixed). **Signature bypass removed from all 3 payment surfaces** (auth/settings/invitation) — zod schemas made required, client throws instead of sending mock strings. Playwright retries=1. Real Razorpay UPI/Card automation attempted then SKIPPED per user (documented `test.describe.skip`).

### Session 4 — Polish, promo launch
1. **Retry Backoff** — `createRazorpayOrder` in test-razorpay-payment-cycle.js wraps its fetch with `maxAttempts=2`, 3s backoff. Retries only on 401/429/5xx.
2. **Legacy Specs** — `auth.spec.ts` (2 tests) updated to relative URLs + current signup UI. `staff-workflow.spec.ts` and `studio-owner-flow.spec.ts` marked `test.describe.skip` with inline doc comments (they cover the removed `/welcome` two-step flow).
3. **Health Endpoint Fix** — `/api/public/health` now uses `SUPABASE_SERVICE_ROLE_KEY` for the DB round-trip (previous anon key was blocked by RLS on `organizations` and `rate_limits`). Now returns `status: healthy` with all 5 checks `ok:true`.
4. **Founder Rate Promo Live** — `founding-member` row seeded in `promotions` table: `custom_price {starter:399, premium:699, creator:499, studio:999, growth:1999}`, `founder_limit=100`, `annual_discount=25%`, `price_lock_months=12`, 90-day window. Added follow-up migration `20260804200000_promotions_grants.sql` to grant service_role write + anon/authenticated SELECT (missed by original migration).

## Testing Subagent Verification (iteration_5.json — final)
- Retry backoff: **PASS**
- Playwright: **15 passed + 3 documented skips + 0 failed**
- /api/public/health: **status=healthy, all 5 checks ok** ✅
- Founder promo row: **PASS** (all 5 plans populated correctly)
- Vitest: **50/50 PASS** ✅
- Node payment cycle: **3/3 PASS** ✅
- Section 7 suite: **13/13 PASS** ✅
- signature_mock/pay_mock in src/: **0 matches** ✅

## Prioritized Backlog

### P1
- Rewrite `staff-workflow.spec.ts` + `studio-owner-flow.spec.ts` for the current payment-first signup UX (currently skipped)
- Real Razorpay UI automation Playwright test (skipped due to iframe flakiness — Node integration test covers same code path)
- Track founder-promo `current_claims` counter increment on every studio signup so the 100-seat cap is enforced

### P2
- Consolidate subscription upsert into a shared helper (used in 2 places with defensive fallback duplicated)
- Migrate hardcoded `ACTIVE_PROMOTIONS` array in `src/lib/promotion.ts` to load from DB
- Remove the `if (!data.razorpaySignature)` server-side guards (redundant with zod required schema)

## Test Users (all password `Ryzion@Test123!`)
| Email                          | Plan     | Purpose                            |
| ------------------------------ | -------- | ---------------------------------- |
| superadmin-test@ryzion.dev     | (none)   | Superadmin bypass                  |
| free-test@ryzion.dev           | FREE     | Trial banner testing               |
| creator-test@ryzion.dev        | CREATOR  | Feature-Locked overlay testing     |
| studio-test@ryzion.dev         | STUDIO   | Full-access testing                |
| invitation-test@ryzion.dev     | INVITATION | Wedding Portal testing         |

Re-seed users: `node /app/src/scripts/seed-test-users.js`
Re-seed founder promo: `node /app/src/scripts/seed-founder-promotion.js`
Payment cycle: `node /app/src/scripts/test-razorpay-payment-cycle.js`
Playwright: `PLAYWRIGHT_BROWSERS_PATH=0 npx playwright test --reporter=list`
Vitest: `yarn test`

## Files Touched (Session 4)
- `/app/src/scripts/test-razorpay-payment-cycle.js` (retry with backoff)
- `/app/src/routes/api/public/health.ts` (service_role key for DB probe)
- `/app/playwright/auth.spec.ts` (baseURL relative + current UI)
- `/app/playwright/staff-workflow.spec.ts` (test.describe.skip + doc)
- `/app/playwright/studio-owner-flow.spec.ts` (test.describe.skip + doc)
- `/app/src/scripts/seed-founder-promotion.js` (new — idempotent seed)
- `/app/supabase/migrations/20260804200000_promotions_grants.sql` (new — GRANT fixes)
