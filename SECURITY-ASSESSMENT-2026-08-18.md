# Ryzion OS — Security Assessment Report

**Target:** `dev.ryzionos.com` (development environment) + `develop` branch code
**Date:** 2026-08-18
**Authorization:** Owner-authorized, own dev environment only. Non-destructive testing.
**Method:** Static + logic review of the codebase, read-only RLS/policy audit of the dev
database, and non-destructive live reconnaissance (GET/HEAD, plus anon-key read probes that
change no state). No autonomous offensive tooling, no fuzzing/DoS, no writes to live data.

> One state-changing probe (`POST /api/public/seed-dev-admin`) was intentionally **not**
> executed — see H1. It is flagged for you to verify server-side rather than triggered.

---

## Executive summary

The application's baseline is **good**: RLS is enabled on all 89 public tables, security
headers are strong (HSTS w/ preload, `nosniff`, `X-Frame-Options`, Permissions-Policy),
signup is rate-limited on IP + email, OTP send is throttled, Razorpay webhook and payment
completion both verify HMAC signatures, and the new `influencer_coupons` table is correctly
locked to superadmins.

However, there is **one Critical, unauthenticated data-exposure vulnerability** that was
confirmed exploitable with the public anon key, plus one High item to verify and several
Medium/Low hardening gaps.

| #   | Severity    | Finding                                                                                                    | Status                                                                                                      |
| --- | ----------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| C1  | 🔴 Critical | `wedding_guests` — anonymous public READ/INSERT/UPDATE of guest PII                                        | ✅ **FIXED** (verified anon→401)                                                                            |
| H1  | 🟠 High     | `POST /api/public/seed-dev-admin` reachable on public dev — potential internet-facing superadmin bootstrap | ⏳ **Ops — you must verify env**                                                                            |
| M1  | 🟡 Medium   | `promotions` table world-readable — all coupon slugs & prices harvestable by anon                          | ✅ **FIXED** (anon→401; banner still server-served)                                                         |
| M2  | 🟡 Medium   | CSP allows `'unsafe-inline'` and `'unsafe-eval'` in `script-src`                                           | ✅ **eval removed** + object-src/base-uri/frame-ancestors added; `unsafe-inline` remains (needs SSR nonces) |
| L1  | 🔵 Low      | Non-constant-time signature comparison (webhook + payment completion)                                      | ✅ **FIXED** (timingSafeEqual, 4 sites)                                                                     |
| L2  | 🔵 Low      | `/api/public/health` discloses env, version, subsystem timings                                             | ✅ **FIXED** (minimal public body)                                                                          |
| L3  | 🔵 Low      | Account-existence enumeration via `checkSignupEmailAvailable`                                              | ➖ **Accepted** (UX tradeoff, rate-limited)                                                                 |
| L4  | 🔵 Low      | `previewSignupCode` public with no dedicated rate limit                                                    | ✅ **FIXED** (per-IP `enforce`)                                                                             |
| L5  | 🔵 Low      | `consent_records` / `data_rights_requests` anon INSERT (`check=true`) — no RLS-level throttle              | ✅ **FIXED** (`recordConsent` throttled; rights already was)                                                |
| I1  | ⚪ Info     | `feature_flags` world-readable                                                                             | ✅ **FIXED** (anon→401)                                                                                     |

> **Remediation applied 2026-08-18** (branch `develop`): 7 of 10 fixed and verified. See
> migration `20260818000000_security_rls_hardening.sql` and the code changes in
> `auth.functions.ts`, `consent.functions.ts`, `health.ts`, `webhooks.razorpay.ts`.
> **Remaining and why:** **H1** is a deployment env var (`ENABLE_DEV_SEEDING`) + host access
> control that only you can set — not reachable from the codebase. **M2** — mostly closed. Added
> `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'self'`, and **removed
> `'unsafe-eval'`**: the one unguarded `Function()` in the bundle came from
> `jszip → setimmediate`, now swapped for the eval-free `fflate` in the gallery ZIP download.
> The only remaining `Function()` is zod v4's own try/catch-guarded JIT detect, which falls
> back to jitless when eval is blocked — verified live on dev (signup, coupon-preview and
> pricing all work, zero CSP violations). Still open: `'unsafe-inline'`, which needs
> per-request SSR nonces matched to the hydration scripts — a dedicated migration, not a
> header edit. **L3** is the standard
> "email already registered" signup UX, already rate-limited; changing it degrades the flow.

---

## C1 — 🔴 Critical: `wedding_guests` exposes all guest PII to anonymous users

**What.** The `wedding_guests` table has three fully-permissive RLS policies for the `public`
role:

```
wedding_guests."Allow public select of guests"  [SELECT] roles={public} USING (true)
wedding_guests."Allow public insert of guests"  [INSERT] roles={public} WITH CHECK (true)
wedding_guests."Allow public update of guests"  [UPDATE] roles={public} USING (true) WITH CHECK (true)
```

Combined with a table `GRANT` to `anon`, this means **any unauthenticated person on the
internet**, using the anon key that ships in the client bundle, can:

- **Read** every guest row across **every event and every organization** — no scoping to the
  owning `invitation_account_id`.
- **Insert** arbitrary guest rows.
- **Update / overwrite** any existing guest row (tamper with RSVPs, replace names/emails).

**PII exposed:** `name`, `email`, `side`, `rsvp_status`, `food_preference` (dietary data), `notes`.

**Proof (non-destructive, read-only) — anon key vs. a protected control:**

```
GET /rest/v1/wedding_guests?select=id,name,email,notes   (anon key)  → HTTP 200  []
GET /rest/v1/profiles?select=id,email                     (anon key)  → HTTP 401  permission denied
```

The `200` on `wedding_guests` (vs. the correct `401` on `profiles`) proves anon has table
access. The body is `[]` only because the dev table currently holds **0 rows** — the
vulnerability is live regardless; the moment any event collects a guest list, it is
world-readable and world-writable.

**Impact.** Mass PII disclosure (DPDP-reportable personal-data breach), RSVP/guest-list
tampering, and data integrity loss. This is the same issue tracked as **OI-9** in
`DPDP_PROGRESS.md` ("the most serious finding — live exposure of guest PII"), now confirmed
live on dev.

**Remediation.** Replace the three `public`/`true` policies with organization-scoped ones,
and remove the blanket `anon` grant. Guests should be readable/writable only by members of
the owning org, plus whatever narrowly-scoped path the public RSVP flow genuinely needs
(e.g. a single row addressed by an unguessable invite token, not blanket `SELECT`).

```sql
-- Drop the permissive policies
DROP POLICY "Allow public select of guests" ON public.wedding_guests;
DROP POLICY "Allow public insert of guests" ON public.wedding_guests;
DROP POLICY "Allow public update of guests" ON public.wedding_guests;

-- Org-scoped read/write for authenticated members of the owning invitation account's org
CREATE POLICY "Org members read guests" ON public.wedding_guests
  FOR SELECT TO authenticated
  USING (invitation_account_id IN (
    SELECT ia.id FROM public.invitation_accounts ia
    WHERE ia.organization_id = current_org()   -- or your existing org-membership check
  ));
-- (Mirror for INSERT/UPDATE with WITH CHECK on the same predicate.)

-- If the public RSVP page must write, do it through a SECURITY DEFINER RPC that takes an
-- unguessable per-invite token and touches exactly one row — never a blanket anon grant.
REVOKE ALL ON public.wedding_guests FROM anon;
```

---

## H1 — 🟠 High (verify): `seed-dev-admin` reachable on the public dev host

**What.** `POST /api/public/seed-dev-admin` exists on the internet-facing dev host. It
bootstraps the first super-admin from server env vars (`DEV_SUPER_ADMIN_EMAIL` /
`_PASSWORD`) and is gated by `isDevSeedingEnabled()` = _(app env is `development`)_ **AND**
_(`ENABLE_DEV_SEEDING="true"`)_. The handler is POST-only; a GET returns the SPA shell.

**Why it matters.** `dev.ryzionos.com` reports `env: "development"`, so the first gate is
already satisfied. If `ENABLE_DEV_SEEDING` is also `true` on this deployment, then an
anonymous internet request can (idempotently) create/ensure a super-admin whose credentials
are whatever the server env holds. If `DEV_SUPER_ADMIN_PASSWORD` is weak or reused, that is a
public path to a platform-admin login.

**Not confirmed.** I deliberately did not send the POST (it changes auth state), so I cannot
say whether seeding is currently enabled. A sibling endpoint, `POST /api/public/seed-demo`,
returned `403 "demo seeding is disabled…"`, which is a good sign but uses its own gate.

**Remediation.**

- Confirm `ENABLE_DEV_SEEDING` is **unset/false** on every internet-reachable deployment
  (including this dev host); rely on it only for truly local/private environments.
- Put `dev.ryzionos.com` behind access control (Cloudflare Access / IP allowlist / basic
  auth) so bootstrap and other dev-only surfaces are not world-reachable.
- Ensure `DEV_SUPER_ADMIN_PASSWORD` is long and unique regardless.
- This ties to prior finding **F1** — re-verify F1's remediation is in effect on dev, not
  just prod.

---

## M1 — 🟡 Medium: `promotions` table is world-readable (coupon/price harvesting)

**What.** `promotions."Allow public read of promotions" [SELECT] roles={public} USING (true)`.
Confirmed with the anon key:

```
GET /rest/v1/promotions?select=slug,type,discount_type,discount_value,custom_price  → HTTP 200
[{"slug":"founding-member","type":"founder_member","discount_type":"custom_price",
  "custom_price":{"growth":1999,"studio":1498,"creator":998,"premium":699,"starter":399}, ...}]
```

Any `type: "coupon"` promotion stored here exposes its **slug (= the redeemable code)**,
discount type/value, and custom prices to anyone. An attacker can enumerate and use every
promotions-table coupon, and read internal price structures.

> Note: the newer **`influencer_coupons`** table is **not** affected — it correctly returned
> `HTTP 401` to the anon key. This finding is specific to the older `promotions`-table coupons.

**Remediation.** Split public-safe display data (banner text, founder pricing shown on the
pricing page) from redeemable coupon rows. Restrict `SELECT` on coupon-type promotions to
`service_role` and resolve them server-side (as `influencer_coupons` already does), rather
than exposing the whole table to `public`.

---

## M2 — 🟡 Medium: Content-Security-Policy weakened by `unsafe-inline` / `unsafe-eval`

**What.** The response CSP includes:

```
script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https://*.supabase.co https://*.razorpay.com ...
style-src  'self' 'unsafe-inline' ...
```

`'unsafe-inline'` + `'unsafe-eval'` on `script-src` substantially reduce the CSP's value as
an XSS mitigation — an injected inline script would execute. Everything else about the header
set is strong.

**Remediation.** Move toward a nonce/hash-based script policy and drop `'unsafe-inline'` /
`'unsafe-eval'` from `script-src` (Razorpay's checkout can be integrated without global
`unsafe-eval`; verify against their current SDK). Treat as defense-in-depth hardening.

---

## L1 — 🔵 Low: Non-constant-time signature comparison

**What.** Both the webhook and payment-completion verifications compare HMACs with a plain
string `!==`:

- `src/routes/api/public/webhooks.razorpay.ts`: `if (expectedSignature !== signature)`
- `src/lib/auth.functions.ts` (`completeStudioSignup`): `if (expectedSignature !== data.razorpaySignature)`

This is a theoretical timing side-channel. Over a network the signal is buried in jitter, so
practical risk is low, but constant-time comparison is the correct pattern for signature
checks.

**Remediation.** Use `crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(actual))`
(guarding for equal length) in both places.

---

## L2 — 🔵 Low: Health endpoint information disclosure

`GET /api/public/health` returns environment name, version, and per-subsystem status with
timings:

```json
{"status":"healthy","version":"dev","env":"development",
 "checks":{"env":{"ok":true},"database":{"ok":true,"ms":1147},
           "rate_limits":{"ok":true,"ms":703},"storage":{...},"auth":{"ok":true}}}
```

This reveals infrastructure topology and timing to anyone. **Remediation:** return a bare
`{"status":"ok"}` publicly and keep the detailed payload behind auth or an internal-only path.

---

## L3 — 🔵 Low: Account-existence enumeration at signup

`checkSignupEmailAvailable` returns `available: false` for an already-registered email,
letting an attacker confirm whether an address has an account. It **is** rate-limited per IP
and per email (good), and some enumeration is inherent to a "this email is taken" UX, so this
is a low-severity, partially-accepted tradeoff. **Remediation (optional):** keep the rate
limits; consider a uniform response + email-based confirmation flow if enumeration is a
concern for your user base.

---

## L4 — 🔵 Low: `previewSignupCode` is public with no dedicated rate limit

The coupon-preview endpoint was intentionally made public (a visitor must see a shared code's
value before signing up). It performs a DB lookup + pricing on each call and has no dedicated
throttle, so it is a mild enumeration/DoS surface. **Mitigations already in place:** responses
never distinguish an unknown code from a typo, and influencer codes are public marketing
assets by design. **Remediation:** add a light IP rate limit (reuse `enforce(...)`) to the
handler.

---

## L5 — 🔵 Low: Anonymous INSERT into consent / data-rights tables

`consent_records` and `data_rights_requests` allow `anon` INSERT with `WITH CHECK (true)`.
This is by design (a visitor must be able to record cookie consent / file a rights request
before authenticating), but there is no RLS-level throttle, so the tables can be flooded.
**Remediation:** rate-limit the `recordConsent` / rights-request server functions per IP
(the pattern already exists in `rate-limit.server.ts`).

---

## I1 — ⚪ Info: `feature_flags` world-readable

`feature_flags."Allow public read of feature_flags" [SELECT] roles={public} USING (true)`
exposes flag names/states to anon. Usually harmless, but it can reveal unreleased features.
Restrict to `authenticated` (or `service_role`) if any flag name is sensitive.

---

## Controls verified working (no action needed)

- **RLS enabled on all 89 public tables** (0 with RLS disabled).
- **`profiles`, `influencer_coupons`, `influencer_coupon_redemptions`** all reject the anon
  key (`401`). The referral/coupon redemption functions are `service_role`-only.
- **Security headers:** HSTS `max-age=63072000; includeSubDomains; preload`, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`,
  `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`.
- **Rate limiting** on signup (IP + email) and OTP send (IP).
- **Signature verification** present on both the Razorpay webhook and payment completion
  (HMAC-SHA256; see L1 for the constant-time nit).
- **`seed-demo`** correctly returns `403`.
- **`.env` / `.git/config`** are not served (SPA catch-all / 404, not the real files).

---

## Priority order

1. **C1 — `wedding_guests` RLS.** Fix now; it is unauthenticated PII read/write and
   DPDP-reportable. This is the single most important item.
2. **H1 — verify `ENABLE_DEV_SEEDING` on dev** and put the dev host behind access control.
3. **M1 — lock down `promotions`** coupon rows; **M2 — tighten CSP.**
4. **L1–L5 / I1 — hardening**, batchable in one pass.

---

## Scope & method notes

- Testing was non-destructive and read-only against live systems; the only writes performed
  were to disposable test rows in earlier feature work, all cleaned up.
- I did not run `usestrix/strix` or any autonomous offensive agent. Unleashing an automated
  "attack every way" tool at a live deployment risks outages, dev-data corruption, and
  collateral traffic to Razorpay/Supabase with no added signal over the targeted review
  above. If you want that specifically, it should be scoped to an isolated, disposable
  environment with its own throwaway credentials — happy to set that up separately.
- `wedding_guests` currently holds 0 rows on dev, so no data was accessed; the finding is
  based on the policy + a granted-access probe, not on reading real records.
