# DPDP Act (India) Compliance — Audit and Progress Log

Branch: `compliance/dpdp` · Started: 2026-08-17 · Not pushed.

Scope: the Digital Personal Data Protection Act, 2023 as it applies to Ryzion OS — the
marketing site, the workspace app, client and guest portals, and published event sites.

> **Nothing in this file is legal advice.** It is an engineering record of what was built and
> what remains. Every user-facing legal document produced in this pass renders a visible
> "Draft — pending legal review" banner, and every unresolved fact renders as an inline
> `[FILL: …]` marker, so nothing can quietly ship as though a lawyer had cleared it.

---

## 1. Audit — where personal data enters

| #   | Entry point                                                  | Code                                                                              | Data                                     | Was there consent?                     |
| --- | ------------------------------------------------------------ | --------------------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------- |
| 1   | Studio signup                                                | `src/components/ryzion-app/signup.tsx`                                            | Name, email, password, studio name       | **No** — no checkbox of any kind       |
| 2   | Auth flows (login, forgot/reset password, email & phone OTP) | `src/routes/{login,forgot-password,reset-password,verify-email,verify-phone}.tsx` | Email, phone                             | N/A (service delivery)                 |
| 3   | Public RSVP on published event sites                         | `src/components/ryzion-app/builder/section-renderer.tsx` → `RsvpSection`          | Name, attendance, **meal preference**    | **No**                                 |
| 4   | Guest list management                                        | `invitation.functions.ts` → `addInvitationGuest`                                  | Guest name, email, side                  | Studio-entered; no notice to the guest |
| 5   | **Guest selfie / AI photo finder**                           | `public-guest-gallery.tsx` → `face-search.functions.ts`                           | **Selfie image, 512-d facial embedding** | **Pre-ticked box** — see F-1           |
| 6   | CRM lead capture                                             | `src/lib/crm.functions.ts` → `createLead`                                         | Lead name, contact, budget, source       | Studio-entered                         |
| 7   | Client portal (PIN-gated)                                    | `src/routes/client.$projectId.tsx`, `client-pin.ts`                               | Project details, galleries, invoices     | N/A                                    |
| 8   | Media uploads                                                | `storage.functions.ts`, `storage/backblaze.provider.ts`                           | Photographs of guests and clients        | Studio-uploaded                        |
| 9   | Security event logging                                       | `rate-limit.server.ts` → `logSecurityEvent`                                       | **Raw IP**, email, user id               | N/A (security)                         |
| 10  | Footer newsletter form                                       | `src/components/ryzion/rest.tsx`                                                  | Email field — **inert**, submits nothing | See F-9                                |

**Meal preference (#3) is the quiet one.** "Jain" or "vegan" can disclose religious belief. It
was collected in the same submit as the RSVP with no separate ask.

### Third parties / processors identified

| Provider               | Purpose                   | Personal data reaching it               | Consent-gated?                             |
| ---------------------- | ------------------------- | --------------------------------------- | ------------------------------------------ |
| Supabase               | Database, auth, storage   | Everything                              | Essential                                  |
| Backblaze B2           | Media object storage      | Photographs                             | Essential                                  |
| Cloudflare             | CDN + media proxy Worker  | Media requests, IP                      | Essential                                  |
| Vercel                 | Hosting                   | Request metadata, IP                    | Essential                                  |
| Razorpay               | Payments                  | Billing identity, contact               | Essential                                  |
| OpenRouter             | AI assistant inference    | Workspace content sent to the assistant | Feature opt-in                             |
| Modal                  | GPU face-embedding worker | **Selfie images, face embeddings**      | Now gated (F-1)                            |
| PostHog                | Product analytics         | user_id, route, org_id, error text      | **No** — see OI-4                          |
| Sentry                 | Error tracking            | user_id, org_id, error text, stack      | **No** — see OI-4                          |
| Better Stack (Logtail) | Log shipping              | Full log entries incl. identifiers      | **No** — see OI-4                          |
| Google Fonts           | Webfont delivery          | **Visitor IP on every page load**       | **No** — see F-7                           |
| Google OAuth           | Sign-in                   | Name, email, avatar                     | Off by default (`VITE_ENABLE_GOOGLE_AUTH`) |

**No client-side tracking scripts exist today.** PostHog, Sentry and Better Stack are all
server-side HTTP sinks in `src/lib/observability/adapters.server.ts`. There is no GA, GTM, Meta
Pixel, Hotjar or Clarity anywhere in the source. This is better than expected, and it changes
what the consent banner had to do — see decision D-4.

---

## 2. What was built

| Deliverable                                                                  | Where                                                                                 |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Consent + rights schema (`consent_records`, `data_rights_requests`) with RLS | `supabase/migrations/20260817000000_dpdp_consent_and_rights.sql`                      |
| Purpose catalogue, notice version, cookie-consent parsing                    | `src/lib/consent.ts`                                                                  |
| `recordConsent`, `submitDataRightsRequest` server functions                  | `src/lib/consent.functions.ts`                                                        |
| Reusable unticked per-purpose checkbox group                                 | `src/components/ryzion/consent-checkboxes.tsx`                                        |
| Consent banner gating non-essential trackers                                 | `src/components/ryzion/cookie-consent-banner.tsx`, mounted in `src/routes/__root.tsx` |
| DPDP privacy notice (rewritten)                                              | `src/routes/privacy.tsx`                                                              |
| Data rights request form (6 request types)                                   | `src/routes/data-request.tsx`                                                         |
| Data-protection clause (new §5)                                              | `src/routes/terms.tsx`                                                                |
| Grievance contact in footer, on every page                                   | `src/components/ryzion/rest.tsx`                                                      |
| "Draft — pending legal review" banner component                              | `src/components/ryzion/legal-layout.tsx`                                              |
| Breach runbook with Board + user templates                                   | `BREACH_RUNBOOK.md`                                                                   |

### Consent points now wired

| Surface         | Purposes                                | Required?                                                                                |
| --------------- | --------------------------------------- | ---------------------------------------------------------------------------------------- |
| Signup          | `account_service`, `marketing_email`    | Account required; marketing optional and separate                                        |
| Public RSVP     | `rsvp_processing`, `dietary_preference` | RSVP required; meal preference optional, and **the value is not transmitted if refused** |
| Guest face scan | `face_recognition`                      | Required — and the capture buttons are disabled until it is ticked                       |
| Cookie banner   | `analytics_cookies`                     | Optional; reject and accept carry equal weight                                           |

All boxes start unticked (`initialConsentState` seeds every purpose to `false`). Refusals are
recorded as rows, not silence — "they refused" and "we never asked" must not look identical.

Verified in the browser against the running dev server: banner renders and dismisses, writing
`ryzion_consent={"analytics":false,…}`; face-scan checkbox reports `checked:false` on load with
both capture buttons `disabled:true`, flipping to enabled only after a click; privacy notice,
data-rights form and footer grievance block all render. No console errors.

---

## 3. Decisions

- **D-1 — Extended `/privacy` rather than adding a second page.** The brief asked for a Privacy
  Notice page; one already existed at `/privacy`, GDPR-shaped. Two privacy pages is a worse
  outcome than one correct one, so it was rewritten for DPDP (Fiduciary/Processor/Principal
  terminology, s.7 legitimate uses instead of "legitimate interests", s.11–14 rights, grievance
  route, s.9 children-under-18) and retitled "Privacy Notice". Old text remains in git.
- **D-2 — Rights form is unauthenticated.** The people with the most at stake — guests whose
  faces were indexed — have no account. Gating the form behind login would serve only the users
  who need it least. Rate limited on the `public_form` bucket instead.
- **D-3 — Consent ledger is append-only and anon-insertable but never anon-readable.** A consent
  table the public anon key could read back is a directory of every guest's email and every
  purpose they refused. `GRANT INSERT` only; no `SELECT`, `UPDATE` or `DELETE` for `anon`.
- **D-4 — Banner ships now even though there is no client-side tag to block.** Analytics is
  currently server-side, so the banner's immediate job is to establish the consent signal and
  the record. The server-side half is **not wired** — OI-4. This is stated in a comment at the
  top of the banner component so nobody mistakes it for finished.
- **D-5 — Ledger writes never block the user's task.** A guest who cannot RSVP because an audit
  table is down is a worse outcome than a missing receipt. All `recordConsent` calls are
  fire-and-forget with server-side error logging.
- **D-6 — IP is hashed with a salt in consent records**, not stored raw, so the ledger does not
  become a log of who attended which wedding. (Note: `security_events` still stores raw IP —
  F-8.)
- **D-7 — Security gaps were flagged, not fixed.** The brief said flag. Two of them (F-2, F-3)
  need a schema change that would alter the behaviour of the live public RSVP flow, and that is
  a deliberate product decision with a rollout, not a drive-by edit inside a compliance branch.

---

## 4. Security gaps

Severity is about exposure of personal data, not exploitability in the abstract.

### F-1 — Biometric consent was pre-ticked · **HIGH · FIXED**

`public-guest-gallery.tsx` initialised the facial-analysis consent as `useState(true)`. The most
sensitive processing in the product, on people who never signed up for anything, defaulted to
consented. DPDP s.6(1) requires "a clear affirmative action"; a pre-ticked box is the absence of
one. **Fixed:** starts false, capture buttons disabled until ticked, decision recorded before
the image leaves the browser. The reusable component makes the pre-ticked state structurally
unreachable rather than a review item.

### F-2 — `wedding_guests` is world-readable and world-writable via the anon key · **HIGH · FLAGGED**

`supabase/migrations/20260803151000_wedding_guests.sql`:

```sql
CREATE POLICY "Allow public select of guests" ON public.wedding_guests FOR SELECT USING (true);
CREATE POLICY "Allow public update of guests" ON public.wedding_guests FOR UPDATE USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wedding_guests TO authenticated, anon, service_role;
```

The anon key ships in the browser bundle. Anyone holding it can read **every guest row across
every wedding** — name, email, meal preference, free-text notes — and modify or delete them. No
later migration narrows this.

_Recommended fix (not applied):_ drop the blanket `anon` policies and the `anon` DELETE/UPDATE
grants; serve the pre-fill and the RSVP write exclusively through the existing service-role
server functions (`getWeddingGuestForRsvp`, `submitWeddingRsvp`), scoping reads to the single
row identified by the `?g=` token. Needs a rollout check against live event sites, hence flagged
rather than changed here (D-7).

### F-3 — `getWeddingGuestForRsvp` returns guest PII to anyone, unauthenticated and unthrottled · **HIGH · FLAGGED**

`src/lib/invitation.functions.ts:1042`. No auth middleware, no rate limit, runs as service role,
returns `name, rsvp_status, food_preference, notes` for any `guestId`. The UUID is the only
secret. Combined with F-2 the point is moot, but it must be fixed alongside it, and it needs the
`public_form` rate-limit bucket applied.

### F-4 — Public face-scan endpoint has no rate limit and writes no audit trail · **HIGH · FLAGGED**

`unlockGuestPhotosBySelfie` (`face-search.functions.ts:173`) is unauthenticated, accepts an
arbitrary base64 image, and forwards it to a billed Modal GPU endpoint. Consequences:

1. Anyone holding an album UUID can test **arbitrary faces** against that album — "was this
   person at this wedding?" is a question the endpoint will answer for free.
2. Uncapped spend on the GPU worker.
3. `gallery_face_scans_log` — created in `20260815000000_ai_face_scan_engine.sql` with an
   `ip_hash` column and described in that migration as an "audit & rate-limiting log" — **is
   never written to by any code path.** There is no record of whose face was processed, which
   is exactly the evidence s.8(3) accountability would require.

_Recommended fix:_ apply the `public_form` (or a dedicated `face_scan`) bucket keyed on
`albumId:ip`, and write a `gallery_face_scans_log` row on every attempt, match or not.

### F-5 — CAPTCHA: there is none, anywhere · **MEDIUM · FLAGGED**

The brief anticipated an "unverified captcha". The finding is stronger: `grep` for
`captcha|turnstile|hcaptcha` across `src`, `workers` and `supabase` returns **no application
code at all** — the sole hit is a string inside a vendored `wrangler` type declaration. Signup,
RSVP, client-portal PIN entry, the face scanner and the new data-rights form are defended by
rate limiting alone. Rate limiting is real defence and is correctly implemented (see F-10), but
it does not stop a distributed low-and-slow abuser. Recommend Cloudflare Turnstile on the
unauthenticated write paths; the CSP would need `challenges.cloudflare.com` added.

### F-6 — `Permissions-Policy: camera=()` blocks the selfie capture it ships · **MEDIUM · FLAGGED**

`vercel.json` sets `camera=()`, which permits no origin — including our own. Meanwhile
`public-guest-gallery.tsx:117` calls `navigator.mediaDevices.getUserMedia`. In production the
webcam path throws on every attempt and silently degrades to the file-upload fallback. Not a
privacy hole — arguably privacy-protective — but the product does not do what its UI says.
Decide which behaviour is intended: `camera=(self)`, or remove the webcam path.

### F-7 — Google Fonts leak visitor IP to a third party before any consent · **MEDIUM · FLAGGED**

`src/routes/__root.tsx` links `https://fonts.googleapis.com/css2?…` and preconnects to
`fonts.gstatic.com` on **every page, including public event sites**. Every visitor's IP address
and user agent are disclosed to Google before the consent banner has been answered, and this is
not mentioned in the privacy notice. _Recommended fix:_ self-host Inter and Instrument Serif —
removes the disclosure, removes two preconnects, and is faster.

### F-8 — `security_events` stores raw IP addresses · **LOW–MEDIUM · FLAGGED**

`rate-limit.server.ts:218` writes the raw client IP. Defensible as a security legitimate use,
but it needs a stated retention period (the notice currently says 12 months for security logs —
confirm the table is actually pruned) and it should appear in the notice's itemised list. The
new consent ledger salts and truncates its IP hash; consider the same here.

### F-9 — Footer newsletter form collects nothing · **LOW · FLAGGED**

`src/components/ryzion/rest.tsx` renders an email input and a "Subscribe" button that is
`type="button"` with no handler. It asks for an email address and does nothing with it. Either
wire it up — with its own unticked consent, `marketing_email` already exists as a purpose — or
remove it. A form that appears to collect data and does not is a small honesty problem.

### F-10 — Things the brief expected to be wrong, that are not

Reported for accuracy, since two of the three concerns in the brief do not hold:

- **"Fail-open encryption" — not found.** The opposite, consistently. The rate limiter fails
  _closed_ on store errors (`rate-limit.server.ts:70`, documented). The media Worker refuses to
  serve if any of its five secrets is missing (`workers/media-proxy/src/index.ts:92`).
  `normalizeAppEnv` fails closed to production (`src/lib/env.ts`). Media tokens use HMAC-SHA256
  with a constant-time hex comparison, and client PINs use rejection-sampled CSPRNG digits with
  a constant-time compare. The one fallback that exists — `signGet` dropping from CDN+token to
  an AWS SigV4 signed URL when `MEDIA_TOKEN_SECRET` is unset — still yields an authenticated,
  expiring URL, not an open one.
- **"No HTTPS" — not the case.** `vercel.json` sets
  `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` and the CSP carries
  `upgrade-insecure-requests`. Every cross-host redirect targets `https://`.
- **CSP is real but loose.** `script-src` includes `'unsafe-inline' 'unsafe-eval'`, which
  substantially weakens its XSS value. It also allowlists `www.googletagmanager.com` and
  `www.google-analytics.com` although no GA/GTM code exists — remove them, or a future injected
  tag inherits permission. `static.cloudflareinsights.com` is allowlisted and Cloudflare may
  auto-inject Web Analytics: **verify whether it is active in production**, because if it is, it
  is a non-essential tracker firing before the consent banner is answered.

---

## 5. For the lawyer

Every item below renders as a visible `[FILL: …]` marker in the shipped page, so none of them
can ship silently.

| #    | Question                                                                                                                                                                                | Where                                                   |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| L-1  | Grievance Officer's name and full registered postal address — required by s.13                                                                                                          | `/privacy` §11, `/data-request`, `BREACH_RUNBOOK.md` §6 |
| L-2  | Statutory response period for rights requests under the notified DPDP Rules. We currently publish 30 days and default `due_at` to it — confirm or correct                               | `/privacy` §11, migration default                       |
| L-3  | Which s.7 "certain legitimate uses" limbs a sole proprietorship running paid SaaS may actually rely on, and whether contract-performance framing must be reframed as consent throughout | `/privacy` §4                                           |
| L-4  | Selfie and query-vector retention at the Modal GPU worker — the notice must not claim "not stored" until verified end to end                                                            | `/privacy` §6                                           |
| L-5  | Cross-border transfer position: current restricted-territory notification, checked against every provider's actual processing location                                                  | `/privacy` §8                                           |
| L-6  | Retention period for consent evidence after account closure                                                                                                                             | `/privacy` §9                                           |
| L-7  | Whether the AI photo finder must be blocked for under-18 guests, and how age would be established (s.9 bars tracking and behavioural monitoring of children)                            | `/privacy` §14                                          |
| L-8  | The Board's prescribed breach-notification form and current filing channel; confirm the 72-hour figure                                                                                  | `BREACH_RUNBOOK.md` §0, Template A                      |
| L-9  | Whether Ryzion OS is or may become a **Significant Data Fiduciary** (s.10) — that triggers a DPO, independent audit and DPIA obligations. Not addressed anywhere yet                    | —                                                       |
| L-10 | Whether the Processor terms in Terms §5 are sufficient, or a standalone DPDP addendum is needed alongside the existing GDPR `/dpa`                                                      | `/terms` §5                                             |
| L-11 | Consent Manager registration (s.6(7)) — assess applicability                                                                                                                            | —                                                       |

---

## 6. Open items

| #         | Item                                                                                                                                                                                                                                                                                                                                                                                                          | Why it matters                                                   |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **OI-1**  | **Apply the migration.** `20260817000000_dpdp_consent_and_rights.sql` has not been run against any database. Until it is, every `recordConsent` call fails and logs an error — the UI gates work, but **no receipts are being stored.** Then regenerate `src/integrations/supabase/types.ts` and drop the `any` cast in `consent.functions.ts`. Not applied here because it changes a shared remote database. | Blocks the entire evidentiary half of s.6(3)                     |
| **OI-2**  | Confirm the Board's prescribed breach form and deadline; fill the contacts table in `BREACH_RUNBOOK.md` §6                                                                                                                                                                                                                                                                                                    | The runbook is unusable with `[FILL]` in the contact list        |
| **OI-3**  | Notify the Grievance Officer inbox when a rights request is filed. Currently the queue is visible only in the database — a `TODO(dpdp)` marks the spot in `consent.functions.ts`                                                                                                                                                                                                                              | A statutory clock nobody can see will be missed                  |
| **OI-4**  | Gate the server-side sinks on the consent cookie. `initObservability()` ships to PostHog, Sentry and Better Stack unconditionally, including `user_id` and `org_id`. The banner records a preference that nothing currently reads                                                                                                                                                                             | The banner is not yet load-bearing for analytics                 |
| **OI-5**  | Withdrawal does not yet propagate. `withdrawn_at` exists; nothing writes it, and no job acts on a withdrawal (stop marketing email, delete embeddings). Requests arrive via the form and are handled by hand                                                                                                                                                                                                  | s.6(4) requires withdrawal to be as easy as consent              |
| **OI-6**  | Backfill consent for existing users and guests, or re-ask at next login. Everyone onboarded before today has no receipt                                                                                                                                                                                                                                                                                       | Existing base is undocumented                                    |
| **OI-7**  | Studio-facing consent view — a studio is the Data Fiduciary for its guests and must be able to demonstrate consent. The RLS policy allows the read; there is no UI                                                                                                                                                                                                                                            | Customers cannot meet their own obligations                      |
| **OI-8**  | Export ("access") and erasure are manual. No tooling assembles a Data Principal's data across `profiles`, `crm_leads`, `wedding_guests`, `storage_assets`, `gallery_face_embeddings`, `consent_records`                                                                                                                                                                                                       | s.11/s.12 at volume                                              |
| **OI-9**  | Decide F-2/F-3 (open `wedding_guests` RLS) and schedule the fix. **This is the most serious finding in the audit**                                                                                                                                                                                                                                                                                            | Live exposure of guest PII                                       |
| **OI-10** | Retention enforcement: the notice states periods; no job deletes anything on schedule                                                                                                                                                                                                                                                                                                                         | A published retention period we do not honour is worse than none |

---

## 7. State of the branch

Nothing has been committed or pushed. The work sits in the working tree on `compliance/dpdp`:

- **New:** `DPDP_PROGRESS.md`, `BREACH_RUNBOOK.md`, `src/lib/consent.ts`,
  `src/lib/consent.functions.ts`, `src/components/ryzion/consent-checkboxes.tsx`,
  `src/components/ryzion/cookie-consent-banner.tsx`, `src/routes/data-request.tsx`,
  `src/tests/consent.test.ts`,
  `supabase/migrations/20260817000000_dpdp_consent_and_rights.sql`
- **Modified:** `src/routes/{__root,privacy,terms}.tsx`,
  `src/components/ryzion/{legal-layout,rest}.tsx`,
  `src/components/ryzion-app/{signup,public-guest-gallery}.tsx`,
  `src/components/ryzion-app/builder/section-renderer.tsx`, `src/routeTree.gen.ts` (regenerated
  for the new `/data-request` route)
- **Not ours:** `docs/INSTAGRAM_WHATSAPP_INTEGRATION.md` was already untracked before this work
  began. Leave it out of any commit.

Verification at time of writing: `tsc --noEmit` clean apart from one pre-existing error in
`src/lib/permissions.ts:228` that predates this branch; `vitest run` 272 passed across 31 files
(17 of them new in `consent.test.ts`); `eslint` reports 0 errors on every file touched here.
