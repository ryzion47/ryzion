# Ryzion Event OS — PRD & Progress

## Problem Statement
Ryzion is a multi-tenant TanStack Start + Supabase + Razorpay platform for event/wedding studios and clients.

## Architecture
- **Framework**: TanStack Start (React 19 + Vite + SSR + Nitro), monolithic server on port 3000
- **DB**: Supabase Postgres project `bdjulmenjmdsngmqnwnn` with RLS via `public.current_org()`
- **Payments**: Razorpay test key `rzp_test_TLktRDYKFuXU4X`; HMAC-SHA256 signature verified server-side (**no dev bypass anywhere**)
- **Storage**: Backblaze B2 (`ryzion-media-dev`)
- **Runtime**: Node 22, `/app/.env` gitignored, supervisor wraps `yarn dev` from `/app`

## Sessions

### Session 1 — Health check
- Booted env, upgraded Node → 22, seeded 4 test users
- Fixed missing `Lock` icon import in shell.tsx (blocking)
- Fixed subdomain redirect on `.emergentagent.com` (blocking)
- Fixed Creator sidebar exposing Team link
- 7/8 E2E + 50/50 vitest

### Session 2 — Four next-action items
1. **Invitations Route Fix** — seeded `invitation-test@ryzion.dev`, `/invitations` loads directly with Wedding Portal sidebar
2. **Razorpay Payment Cycle Test** — `/app/src/scripts/test-razorpay-payment-cycle.js` exercises real Razorpay orders + HMAC signature + DB writes, 3/3 pass
3. **Playwright Smoke Suite** — `/app/playwright/section7.spec.ts` 13/13 pass covering all Section 7 items + bonus
4. **Server FN Migration** — `.inputValidator(` → `.validator(` across 23 source files (128 occurrences) + 8 test-file mocks, 50/50 vitest still pass
5. **Discovered + patched** subscriptions schema-lag bug (defensive fallback added)

### Session 3 — Four more items
1. **Migration Applied** — `20260722120000_promotions_and_billing.sql` pushed to live Supabase via Management API. Fixed SQL syntax (`ALL USING` → `FOR ALL USING`), added `DROP POLICY IF EXISTS` for idempotency. `subscriptions` table now has all 7 new columns; `promotions` table (23 columns) created.
2. **Signature Bypass Removed** — the `isProd || (razorpaySignature !== "signature_mock")` conditional stripped from **all 3 payment surfaces**:
   - `src/lib/auth.functions.ts` (studio signup)
   - `src/lib/settings.functions.ts` (subscription upgrade)
   - `src/lib/invitation.functions.ts` (wedding-website checkout)
   - Client fail-fast added in signup.tsx, settings.tsx, invitation-views.tsx (throws instead of sending `pay_mock_123`/`signature_mock`).
   - Zod schemas updated: `razorpaySignature: z.string()` (required, not optional) in all 3 payment inputs.
   - `grep -rn "signature_mock\|pay_mock" src/` = 0 matches.
3. **Playwright Retries** — `retries: 1` in `/app/playwright.config.ts`
4. **Real Razorpay UPI/Card Automation** — attempted but SKIPPED per user request. `playwright/razorpay-real-checkout.spec.ts` marked `test.describe.skip` with documentation of why. Node integration test remains the definitive proof of the payment cycle.

### Testing Subagent Verification (iteration_4.json — final)
- `grep signature_mock|pay_mock`: **0 matches** ✅
- Node payment-cycle: **3/3 PASS** ✅ (upgrade + tamper detection + fresh signup)
- Playwright section7: **13/13 PASS** ✅
- Vitest: **50/50 PASS** ✅
- Migration in DB: **promotions (23 cols) + subscriptions.promotion_id FK verified** ✅

## Prioritized Backlog

### P1
- Add retry-with-backoff inside `test-razorpay-payment-cycle.js` to absorb the transient Razorpay 401 on cold-start
- Fix the 4 legacy Playwright specs (auth/staff-workflow/studio-owner-flow) — they still hardcode `localhost:8080`
- Investigate `/api/public/health` — `database.ok=false, rate_limits.ok=false` (informational health check reporting)

### P2
- Consolidate subscription upsert helper (used in 2 places with defensive fallback duplicated)
- Update the legacy specs' baseURL from 8080 → 3000 and mark them out-of-scope until owned
- Remove the `if (!data.razorpaySignature)` guard in verify handlers (redundant with zod requirement) — cosmetic

## Test Users (all password `Ryzion@Test123!`)
| Email                          | Plan     | Purpose                            |
| ------------------------------ | -------- | ---------------------------------- |
| superadmin-test@ryzion.dev     | (none)   | Superadmin bypass                  |
| free-test@ryzion.dev           | FREE     | Trial banner testing               |
| creator-test@ryzion.dev        | CREATOR  | Feature-Locked overlay testing     |
| studio-test@ryzion.dev         | STUDIO   | Full-access testing                |
| invitation-test@ryzion.dev     | (INVITATION user_type) | Wedding Portal testing |

Re-seed: `node /app/src/scripts/seed-test-users.js`
Payment cycle: `node /app/src/scripts/test-razorpay-payment-cycle.js`
Playwright section7: `PLAYWRIGHT_BROWSERS_PATH=0 npx playwright test playwright/section7.spec.ts`
Vitest: `yarn test`

## Notable Files (this session)
- `/app/supabase/migrations/20260722120000_promotions_and_billing.sql` (syntax fixed, applied to live DB)
- `/app/src/lib/{auth,settings,invitation}.functions.ts` (signature bypass removed)
- `/app/src/components/ryzion-app/{signup,settings,invitation-views}.tsx` (fail-fast on missing payment response)
- `/app/playwright.config.ts` (retries: 1)
- `/app/playwright/razorpay-real-checkout.spec.ts` (test.describe.skip + doc note)
