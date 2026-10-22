# Invitations QA report — 2026-10-22

Report-only QA of **Invitation (₹499)** and **Invitation Pro (₹899)**: signup → event details →
choose design → builder → images → publish → live page → RSVP → (Pro) Website 2. Focus areas you
asked for: *does the same content reach the invitation*, *does the same number of sections come
through*, *image placement*, *new users*, *both plans*. Nothing was fixed.

**How it was tested**

- **Real UI** on a local production build (`localhost:3100`, same code as `develop` @ `40648933`,
  backed by the **dev** Supabase). Local `npm run dev` can't hydrate, so I served a production build.
- **Dev site** `dev.ryzionos.com` — public pages and one unauthenticated request-size probe only
  (no logins there).
- **Harness** — a script that runs the app's own `createDocumentForAccount`,
  `applyTemplateToDocument`, `syncDocumentWithAccount` and `toPublishedDocument` across all 18
  designs (both plans). Results in Appendix A.
- **Evidence tags:** `UI` seen in the real app · `Data` checked in the DB/API · `Dev` verified on
  dev.ryzionos.com · `Harness` reproduced with the app's functions · `Code` found by reading only.

**Test accounts** (dev Supabase; credentials in `qa-accounts.local`, gitignored)

| Account | Plan | Sites | Notes |
|---|---|---|---|
| `qa.std.oct22@ryzion.site` | Invitation ₹499 | `/asha` | partner left blank (it's optional) |
| `qa.pro.oct22@ryzion.site` | Invitation Pro ₹899 | `/ananya-vikramaditya`, `/ananya-sangeet` (Website 2) | long names on purpose |

> **Payment was simulated.** Razorpay rejects the test keys in the local `.env`
> ("Authentication failed"), so to test publishing and live pages I set `payment_status = 'paid'`
> on these two QA accounts only, then used the real **Publish** buttons.

---

## At a glance

| Severity | Count |
|---|---|
| 🔴 Critical | 4 |
| 🟠 High | 8 |
| 🟡 Medium | 12 |
| ⚪ Low / UX / copy | 14 |

> **Status (22 Oct, later):** every item in this report (C1–C4, H1–H8, M1–M12, L1–L14) is fixed on
> `develop` — see `docs/HANDOFF.md` → Done.

**Fix first**

1. **C2** — saves fail but the builder says "Saved" (silent data loss).
2. **C1** — one phone photo makes every later save fail on dev/prod (Vercel 413).
3. **C3** — sections don't match the chosen design; footer lands mid-page with content below it.
4. **C4** — unpublished drafts (names, dates, photos) are readable by anyone.
5. **H1 / H3 / H4** — "& Groom" shown to guests, real text deleted on publish, wrong event dates.

---

## 🔴 Critical

### C1 · One normal photo makes every later save fail on dev/prod — `UI` `Data` `Dev`
**Plans:** both. **Where:** `builder/controls.tsx:8`, `builder/left-sidebar.tsx:52` (`uploadAsset`).

"Upload" never uploads anywhere: it turns the file into a **base64 `data:` URL** and stores it
**inside the website document**. Base64 adds ~33%, and every autosave re-sends the whole document.

- One 4.75 MB photo → autosave request **6.35 MB**; with two gallery photos → **7.65 MB**.
- On `dev.ryzionos.com`, a probe to the save endpoint returned **`413 FUNCTION_PAYLOAD_TOO_LARGE`**
  for 5 MB and 7 MB bodies (1 MB and 4 MB reached the function). So on dev/prod, any photo over
  ~3.3 MB makes **every subsequent save of that website fail**, text edits included.
- The stored document for `/asha` is **7.64 MB** (6.34 MB of it is a hero photo nobody sees — H2).

**Repro:** builder → Hero → Image → upload a phone photo → watch autosave (locally it "works"
because a local server has no 4.5 MB cap; on Vercel it's a 413).

### C2 · The builder says "Saved" when the save failed — `UI` `Data`
**Plans:** both. **Where:** `invitation.functions.ts:1063` `updateBuilderDocument` — on a DB
error it only `console.error`s (`:1149`) and **always returns `{ ok: true }`**.

**Repro:** Countdown → **TARGET** → type `20th December 2026`. The builder shows **"Saved 00:26:29"**;
the DB still holds the old value (`updated_at` unchanged); server log:
`updateBuilderDocument failed for user_id: invalid input syntax for type date: "20th December 2026"`.
Because the bad value stays in the document, **every later autosave fails the same way — silently**.
On next open, everything since that point is gone. Any DB error (not just dates) behaves like this.

### C3 · The site's sections don't match the design picked — footer lands mid-page — `UI` `Data` `Harness`
**Plans:** both, incl. Website 2. **Where:** `builder-types.ts:1685` (append-only loop in
`applyTemplateToDocument`), called from `invitation-views.tsx:538` (marketplace),
`use-builder.tsx:357` (builder Templates tab), `invitation.functions.ts:512` (Website 2).

Every new site starts on **Minimal Wedding's 8 sections**. Picking a design **only appends** the
section types that are missing — it never removes sections the design doesn't have and never
reorders. Result: **17 of 18 designs** don't produce the layout their card advertises (Appendix A).

- **Kalyanam Classic** (₹499) — card **14**, builder **16**; adds *Bride & Groom* + *Story*;
  **Footer is section 8 of 16**. Live page: *Countdown* and *Blessing wall* render **below
  "#… · Made with Ryzion OS"**.
- **Haldi Marigold** (Pro) — card **11**, got **12**; its signature "event timeline right after
  the hero" layout is lost (Events pushed to 4th).
- **Website 2 / Sangeet Night** (Pro, created server-side) — card **11**, got **13**; *Countdown,
  Schedule, Map, Videos, Gifts* after the footer.
- **Birthday / Corporate / Baby shower** designs get *Bride & Groom*, *Story* and *Wedding Events*.
- **Switching never shrinks.** The builder says *"Applying a template replaces your current
  layout"* — UI test: Royal Gold (18) → **19** sections; then Minimal Editorial (8) → **still 19**.
  Harness: Birthday → Corporate → Royal → Birthday ends at 19.

### C4 · Unpublished drafts are publicly readable — `UI` `Data` `Dev`
**Plans:** both. **Where:** `invitation.functions.ts:843` `getPublicInvitation` returns
`builder_document`, names, event date, venue and story **regardless of `live`**.

The page shows "Coming soon", but the response doesn't care. Unauthenticated `curl` of the
`/asha` lookup while unpaid/unpublished → **HTTP 200, 7.65 MB**, containing `"Asha"`, `2026-12-06`,
the full draft and the embedded photos. URLs are first names (`asha`), so drafts are guessable.
Same on dev: `dev.ryzionos.com/asha` served 8.0 MB (6.0 MB gzipped).

---

## 🟠 High

| # | Bug | Plans | Evidence & repro | Where |
|---|---|---|---|---|
| H1 | **"& Groom" shown to guests** when the *optional* partner name is left blank: hero "Asha **& Groom**", a "Meet the couple" card for a person named **Groom**, footer `#AshaAndGroom`. Any no-partner event (birthday…) gets "& Groom" after picking a design. | both | `UI` live `/asha`. `Harness`: birthday → "Aarav & Groom". | `builder-types.ts:1335` (fills placeholder "Groom"), `:1599` (fallback "Groom"); publish never cleans hero names |
| H2 | **Hero photo is never displayed.** The Hero has an Image field, but neither `HeroSection` nor `OrnateHero` renders `data.image`. Customers upload a cover photo that never appears (and it adds MBs — C1). | both | `UI` builder, preview and live page show no hero photo; `Data` 6.34 MB stored. | `section-renderer.tsx:453`, `:387` |
| H3 | **Publishing deletes real customer text.** Any value starting "Enter "/"Select " or ending "…"/"..." is treated as a prompt. | both | `UI`: FAQ "Which gate do we use? / **Enter from Gate 2** on Banjara Road." → **whole FAQ missing on the live page** (stored fine). `Harness`: venue "**Select Citywalk**, Saket" blanked; Story chapters ending "…" → Story hidden; bio ending "…" removed; travel tip "Select Air India…" → Travel hidden. | `publish-document.ts:58` |
| H4 | **Wrong event dates.** Countdown **TARGET** is a free-text box (shows "Sunday, 20 December 2026", no date picker); after a design switch it copies the hero's free-text date. Save copies TARGET into the `event_date` column. | both | `Data` (Postgres): `06/12/2026` → **2026-06-12** (June); `Dec 20-21, 2026` → **2021-12-20**; `20th December 2026` → rejected → C2. `Harness`: countdown for "06/12/2026" shows **00 00 00 00**; "6th December 2026" shows **-- -- -- --**. | `builder-types.ts:1666`, `invitation.functions.ts:1118`, `section-renderer.tsx:291` |
| H5 | **Names clipped on phones.** Hero `h1` is a fixed 4.5 rem (72 px) with no wrapping/scaling. | both | `UI` 375 px: guests see "**sha & Groon**" (h1 446 px wide, −36→411 px). Builder: "**nya & Vikramad**". | `section-renderer.tsx:465` |
| H6 | **₹499 wrongly blocked / wrong "Design" label after switching in the builder.** The builder Templates tab never updates `template_id`, which drives the Publish page label and the Premium checkout lock. | Pro→₹499 | `UI`+`Data`: site on Minimal (Standard), Publish page says "Design: **Haldi Marigold**" and "uses a Premium design… switch to a Standard design first" — ₹499 disabled, customer forced to ₹899. | `use-builder.tsx:357` (no `selectInvitationTemplate`), `usesPremiumDesign` |
| H7 | **Site goes public the moment it's paid** while the dashboard says **"NOT PUBLISHED"**. (If the post-payment publish step fails, the "Click Publish to put it live" message is wrong — it's already live, and there's no way to hold it back.) | both | `UI`: paid, badge "NOT PUBLISHED", `/asha` already rendering for guests. | `invitation.functions.ts:878` (`live = published \|\| paid`) |
| H8 | **Heavy pages and slow builder.** Guests download the whole document incl. base64 photos (dev: 6.0 MB gzipped, 4.4–6.4 s) even for "Coming soon". Builder took **~12 s** to open; every autosave re-sends everything (local: 4.8 s → **12.3 s**). | both | `UI` `Dev` | consequence of C1 |

---

## 🟡 Medium

| # | Bug | Evidence | Where |
|---|---|---|---|
| M1 | **Account venue never reaches the Venue section** — sync writes `venueName` (renderer reads `name`) and won't replace "Enter Address", so the Venue section stays on prompts and is hidden on the live page. | `Harness` | `builder-types.ts:1798` |
| M2 | **Cleared hero date/venue come back after switching design**; the date returns as raw `2026-12-06`. | `Harness` | `builder-types.ts:1454`, `:1598–1611` |
| M3 | **Never-written defaults reach guests:** Venue note "**Parking available**", hotel "**Room block available**" / "**Near venue**". | `Harness` `Data` | `publish-document.ts` (VENUE/ACCOMMODATION) |
| M4 | **Payment errors are out of sight and raw.** The error box renders at the top while the Pay buttons are at the bottom, and shows raw Razorpay JSON (`{"error":{"description":"Authentication failed",…}}`). | `UI` | `invitation-views.tsx:2294` |
| M5 | **Every new account gets `template_id = 'classic'`** (doesn't exist): no card shows "Active"; with no saved document the public page falls back to **Royal Gold (Premium)** for a ₹499 site, and to a different layout than the builder (`instantiateTemplate`). | `Data` `Harness` | onboarding; `$public_slug.tsx:122` |
| M6 | **Two websites, two date formats** — Website 2 (made on the server) shows US "**December 20, 2026**"; website 1 shows "**6 December 2026**". | `UI` | `builder-types.ts:1337` (`toLocaleDateString(undefined, …)`) |
| M7 | **Web address is claimed at onboarding** (`asha`) although the page says "You'll pick your web address when you publish". | `Data` | onboarding |
| M8 | **Map shows a random real place** in the builder for the unedited "Enter Venue" query (a Hyderabad function hall). | `UI` | MAP default `embedQuery` |
| M9 | **RSVP records `side: 'Bride'`** though the guest never chose a side (and it's meaningless for non-weddings). | `Data` | RSVP submit |
| M10 | **Assets tab is per-browser `localStorage`** (not synced across devices) and swallows quota errors (`catch {}`). Copy says "Uploads land in Cloudinary when connected" — there is no Cloudinary integration. *Quota failure not reproduced here: this browser's quota was unusually large (3 photos, ~13 MB, accepted).* | `UI` `Code` | `left-sidebar.tsx:325–392` |
| M11 | **Section background images use unquoted `url(...)`** — a URL with spaces or parentheses won't render. | `Code` | `section-renderer.tsx:97` |
| M12 | **Save accepts any JSON** — validator is `doc: z.any()`, so the document schema (60-section cap, URL length limits) is never enforced. Also `selectInvitationTemplate` accepts **draft** templates and unknown IDs. | `Code` | `invitation.functions.ts:1057`, `:911` |

---

## ⚪ Low / UX / copy

| # | Issue | Evidence |
|---|---|---|
| L1 | Signup header "**SECURE CHECKOUT** & ACCOUNT CREATION" though nothing is charged at signup. | `UI` |
| L2 | ₹499 signup lands on `/app/welcome?plan=**STARTER**` (stored plan is correctly STANDARD). | `UI` `Data` |
| L3 | Welcome subtitle "How would you like to use Ryzion OS?" doesn't match the event-details step. | `UI` |
| L4 | Invitation portal shows studio chrome: "WEDDING PORTAL", role "**CLIENT**", search "clients, projects, invoices", palette offers *New lead / New invoice / Go to CRM / Upload gallery / Ask AI Copilot* → CRM "Feature locked — upgrade to Studio". (No data leaked; the locked page made no data requests.) Sidebar highlights *Publish* while on CRM. | `UI` |
| L5 | **Consent checkboxes have accessible name "on"** (signup and the guest RSVP form) — screen readers can't tell what's being agreed to. | `UI` |
| L6 | Pro card lists "**Unlimited editing**" as a Pro perk, implying ₹499 editing is limited. | `UI` |
| L7 | Preview-only mode ("Nothing here is saved") still shows "**Autosave on**". | `UI` |
| L8 | FAQ editor shows **Answer above Question**. | `UI` |
| L9 | Raw developer field names / free text: "**TARGET**", "**CTA HREF**"; Gallery "Layout" is a free-text box (only grid/masonry are valid). | `UI` |
| L10 | Selecting a section in the Page outline doesn't scroll the canvas to it. | `UI` |
| L11 | "Published! Your website **is** live." after publishing two websites. | `UI` |
| L12 | Error copy "Payment required to publish **wedding** invitation website" (`invitation.functions.ts:545`). | `Code` |
| L13 | Marketplace "N sections" never matches what guests see (see C3; and untouched sections are hidden by design). | `UI` |
| L14 | "Add section" palette reads the event type from `settings.seoTitle` (`left-sidebar.tsx:101`). | `Code` |

---

## Appendix A — section fidelity, all 18 designs (fresh account → "Use this design")

From the harness (same code path as the marketplace, the builder Templates tab and Website 2).
"After footer" = sections rendered below the footer.

| Design | Plan | Card | Got | Extra sections | After footer |
|---|---|---|---|---|---|
| Royal Gold Wedding | Pro | 18 | 18 | — | Countdown, Parents, Schedule, Map, Accommodation, Travel, UPI QR, Blessings, FAQ, Contact |
| Minimal Editorial | ₹499 | 8 | 8 | — | — ✅ (the default) |
| Kalyanam Classic | ₹499 | 14 | 16 | Couple, Story | Countdown, Parents, Family, Schedule, Map, Accommodation, Blessings, Contact |
| Nikah Emerald | ₹499 | 12 | 15 | Couple, Story, Gallery | Countdown, Parents, Schedule, Map, Accommodation, Blessings, Contact |
| Cathedral Ivory | ₹499 | 11 | 12 | Events | Schedule, Map, Gifts, FAQ |
| Modern Engagement | ₹499 | 9 | 10 | Events | Countdown, Map |
| Pastel Birthday | ₹499 | 9 | 12 | Couple, Story, Events | Countdown, Schedule, Map, Gifts |
| Summit Slate (corporate) | ₹499 | 10 | 14 | Couple, Story, Events, Gallery | Countdown, Schedule, Map, Travel, FAQ, Contact |
| Griha Pravesh | ₹499 | 9 | 12 | Couple, Story, Gallery | Countdown, Schedule, Map, Contact |
| Little Blessings | ₹499 | 9 | 12 | Couple, Story, Events | Countdown, Schedule, Map, Gifts |
| Namkaran | ₹499 | 9 | 11 | Couple, Story | Parents, Map, Blessings |
| Cap & Gown | ₹499 | 9 | 11 | Couple, Events | Countdown, Schedule, Map |
| Festive Lights | ₹499 | 11 | 13 | Couple, Story | Countdown, Schedule, Map, FAQ, Contact |
| Forever & Always | ₹499 | 10 | 11 | Couple | Countdown, Map, Blessings |
| Mehendi Garden | Pro | 11 | 12 | Story | Countdown, Schedule, Map, Blessings |
| Sangeet Night | Pro | 11 | 13 | Story, Gallery | Countdown, Schedule, Map, Videos, Gifts |
| Nikah Rose Timings | Pro | 10 | 12 | Couple, Story | Countdown, Parents, Map, Blessings |
| Haldi Marigold | Pro | 11 | 12 | Story | Countdown, Family, Map, Blessings |

Verified in the real UI for Kalyanam (16, footer 8th), Haldi Marigold (12), Website 2 Sangeet (13),
and the switch test Royal → Minimal (19 → 19).

## Appendix B — checked and working

- ₹499 sees 13 usable designs; the 5 Premium ones are locked ("Get Invitation Pro to use").
- ₹499 previewing a Premium design is look-only: banner shown, edits **not** saved, theme unchanged.
- Pro sees and can use all 18 designs.
- Plans stored correctly (`STANDARD` / `PREMIUM`).
- Web address protection: another account's URL → "already taken" + suggestions; Website 1's URL
  for Website 2 → "Your other website already uses this URL".
- Website 2: own address + own design, "Publish both websites" → both live.
- RSVP from the live page records the guest; **meal choice is not saved without the meal consent**.
- Empty gallery slots render nothing on live pages (no placeholder leak).
- `javascript:` links are blocked (React 19); the "RSVP now" button scrolls to the form.
- The locked CRM page shown to invitation customers made no data requests.

## Appendix C — environment notes & limits

- **`.env.production` breaks local production builds.** It still holds 28 `[SENSITIVE]`
  placeholders (from the Vercel pull for the HEIC backfill), and Vite loads it for `vite build`, so
  local builds bake `"[SENSITIVE]"` in as the Supabase URL. Vercel builds are unaffected. It also
  means the **prod HEIC backfill hasn't been run yet**. I set it aside only during my build and
  restored it byte-identical.
- **Local Razorpay test keys fail** ("Authentication failed"), so real test payments can't run
  locally. Dev's own keys weren't checked (no login on dev).
- **Not tested:** real Razorpay checkout end-to-end, "Change address" after publish, the Control
  Center Templates tab, video/audio uploads, Safari/iOS specifically.
- To re-run locally: `.claude/launch.json` now has a `ryzion-prodlocal` config (port 3100), after
  `NITRO_PRESET=node-server npm run build` with `.env.production` moved aside.

## Appendix D — test data left in dev

- Two QA accounts above (both **live** on the shared dev DB: `dev.ryzionos.com/asha`,
  `/ananya-vikramaditya`, `/ananya-sangeet`), one test RSVP ("QA Guest One").
- `/asha`'s document is 7.64 MB (base64 photos). Delete these users when you're done reviewing.
