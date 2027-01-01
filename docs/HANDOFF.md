# Ryzion OS — Handoff

A running log of what's been done, what's decided, and what's next. **Update it at the end of
every working session** (add to *Done*, tick or move items in *Next*). Newest entries go at the
top of each section.

_Last updated: 2027-01-02_

---

## 1. Ground rules

| Topic | Rule |
|---|---|
| Branches | Develop **only on `develop`**. `testing` and `main` are merge-only (local git hooks enforce it). Promote develop → testing → main. |
| Deploys | Push to `develop` → Vercel deploys **dev.ryzionos.com** (~3 min). Verify there — local `npm run dev` has a hydration crash (`csp.server.ts` pulls `node:async_hooks` into the client), so interactive behaviour can't be trusted locally. |
| Supabase projects | **dev** `bdjulmenjmdsngmqnwnn` (what `.env` and the CLI link point at) · **testing** `mdfpxvhwhrqbqnndyozw` · **prod** `xypwpeplpbzhsniowszk`. Say which one before running SQL. |
| Migrations | Applied **by hand in each environment's SQL editor** (no tracked `db push`), so environments drift. Before promoting DB-dependent code, run its migration on that environment first. |
| npm lockfile | Must be generated with npm 10.9.x (`npx npm@10.9.2 install`). CI rejects npm-11 locks. |
| Checks before pushing | `npx tsc --noEmit -p tsconfig.json` · `npx vitest run` · `npx prettier --check <changed files>` · `npx eslint <changed files>` (0 errors; `any` warnings are pre-existing). |
| Commits | Conventional style (`feat(scope): …`, `fix(scope): …`) with a body explaining *why*. |

**Dev test accounts**
- `invi.test@ryzion.site` — Invitation **Pro**, paid, published. Website 1 `dev.ryzionos.com/testing-test` (Royal Gold), Website 2 `dev.ryzionos.com/testing-test-2` (Sangeet Night). (Password: ask the owner.)
- `testing3@ryzion.site` — fresh Invitation Pro signup, mid-onboarding; use it to test pay-at-publish.

---

## 2. How invitations work now

**Plans** (one-time, no subscription): **Invitation ₹499** — 1 website, Standard designs ·
**Invitation Pro ₹899** — 2 fully independent websites (own address + own design each), Premium designs.
Prices come from the live offer + DB promotions; the founder discount is **not** applied to
invitation plans, so ₹499/₹899 is the live price everywhere.

**Customer journey**
1. **Signup** (`/signup?plan=STANDARD|PREMIUM&type=invitation`) — verify email, set password. Nothing is charged.
2. **Event details** (`/app/welcome?plan=…`) — name (+ optional partner), event date. The chosen plan is saved on the account as *intent* (`selected_plan`, `payment_status: pending`).
3. **Choose a design & build** (`/invitations/templates`, `/invitations/builder`).
4. **Publish** (`/invitations/publish`) — **"Pay ₹X & publish"**. One payment publishes the site. Order + verify go through `createInvitationOrder` / `verifyInvitationPayment` (order created server-side, signature binds the payment to that exact order).
5. **Pro only:** "Set up your second website" on the Publish page (pick address + design), edit with the builder's **Website 1 / Website 2** switcher, then "Publish your second website" (no second payment).

**Premium designs**: open while building to anyone who chose Pro (`canUsePremiumDesigns`).
Checkout refuses the ₹499 plan while the site uses a Premium design (`usesPremiumDesign`). Gated in
the marketplace, builder Templates + Themes tabs, preview banner (look-only, never saved), and
server-side in `selectInvitationTemplate`. New sites start on a Standard design. Existing Standard
sites already on a Premium design keep it (grandfathered).

**Public sites**: `invitation.<domain>/<slug>` in prod (bare marketing-domain links redirect there;
old `event.<domain>` links still work). On dev, `dev.ryzionos.com/<slug>`. Published pages hide all
editor placeholders (`src/lib/publish-document.ts`).

---

## 3. Done

### 2027-01-02 — Folders and photos work under impersonation; big folders delete fully — shipped: main 8f2b843c (PR #3), develop f215cfe7
A superadmin impersonating a studio couldn't create a folder ("new row violates row-level security
policy for table gallery_albums"). The request's RLS client carries the superadmin's JWT while
`context.userId` is the studio, and `gallery_albums` / `storage_assets` RLS is
`owner_id = auth.uid()`: inserts were refused, and updates/deletes matched nothing while reporting
success. Same pattern `getProjectDetails` / `listGalleryAssets` already used for reads: service role,
every read and write scoped to the active identity. Commits bc9cef1c, 4dde5300, a76aecbc
(`fix/impersonation-create-folder`) and c4355ae7 (`fix/delete-album-large-folders`), merged as PR #3.
- **Folders:** `createAlbum` owner is always the active identity; a project must be its own or in its
  current org where it's a member (the `projects` policy; staff keep adding folders) —
  `resolveNewAlbumScope` in `src/lib/gallery-albums.server.ts`, which also sets `organization_id`
  (the trigger has no `auth.uid()` under the service role). `deleteAlbum` refuses folders it doesn't
  own, staff guard first.
- **Photos:** `requestUploadUrl`, `finalizeUpload` (+ thumbnail queue), `toggleStar`,
  `signAssetUrl(s)`, gallery `deleteAsset` and the Storage page's `issueSignedUrl` — owner-scoped
  service role. Star/delete on a photo you don't own is now an error, not "ok". The RLS `admin` role
  can no longer sign any asset by id. Upload quota now counts the whole org's usage (what
  `getStorageSummary` shows). Storage audit rows record `detail.impersonated_by`.
- **Big folders:** `deleteAlbum` reads the folder's photos in pages (the 1000-row select cap left the
  rest as "Unsorted", still using storage) and deletes 200 at a time, rows before their files.
- **Errors visible:** the toast was never under the modal (sonner z-index 999999999, checked in a
  browser) — it was a dim corner toast for 4 s. Both folder modals now show the error inline too;
  Gallery create/delete/star/photo-delete had no catch (star now reverts). Gallery delete confirm no
  longer says photos "remain unfiled" (they're deleted).
- On develop the merge conflicted in `storage.functions.ts` (develop moved quota + queueing into
  `src/lib/storage/upload-core.server.ts`); resolved onto those helpers with the service-role client,
  as the camera ingest already passes. main's "log a failed derivative queue instead of ignoring it"
  moved into `queueUploadPipelines`, so camera uploads log it too. develop validate passed on f215cfe7.
- Tests: `src/tests/gallery-albums.impersonation.test.ts`, `src/tests/gallery-photos.impersonation.test.ts`.
  main validate ok + Vercel dev/test/prod deployed; develop 942/942, lint 630/637. No migration. Not
  yet tried live while impersonating.

### 2027-01-02 — Photo folders sort in sequence — shipped: develop 7356e3ea, main 848653e0
Folders came back in whatever order the database returned them ("4-Haldi" before "3- Bride",
"8- Reception" in the middle); neither the Photos tab nor the client portal asked for an order.
Branch `feature/folder-sort` (93fc8bf1):
- `sortFolders()` in `src/lib/storage/file-order.ts`: name with numbers compared as numbers
  (1, 2 … 10; default), name reversed, newest, oldest. `inFolderFileOrder` now uses it too.
- Project → Photos has a sort menu next to New Folder (shown with 2+ folders), remembered per device
  in localStorage `ryzion.folderSort`.
- `getProjectDetails` and `getClientProjectDetails` return folders in name order, so the client
  portal always lists them 1 → 9, A → Z. No migration.
- 10 tests in `src/tests/folder-order.test.ts`. Browser-checked on dev (all four orders, reload,
  client portal, mobile). main 624/624, lint 592/607; develop 918/918, lint 631/637, build ok.
- Found while testing: creating a folder while impersonating fails with an RLS error
  (`createAlbum` inserts with the superadmin's RLS client) and no toast shows; fixed the same day
  (entry above).

### 2027-01-01 — Bride & groom picks in the client gallery — shipped: develop aa36f588, main 86f379c0
The couple share one portal PIN, so a single star couldn't say who chose a photo. Branch
`feature/bride-groom-picks` (ff7b9752 … 45b3361c):
- **Per-project switch, off by default.** Project → Share with Client → "Bride & groom picks"
  (`setProjectPickMode`, stored as `bride_groom_picks: true` in `projects.notes`, every other notes
  key kept). Off = the classic gallery: one star per photo (`toggleClientPhotoStar`), plain
  "Download Selected (ZIP)" for the studio.
- **On:** each photo has a Bride and a Groom button (`setClientPhotoPick`, refused when the switch
  is off), filter chips All / Bride's / Groom's / Both, "Both" tag when both chose. The studio gets
  Bride/Groom/Both tags and a download menu (All / Bride's / Groom's / Both).
- `storage_assets.bride_pick` / `groom_pick`; a trigger keeps `starred = bride_pick OR groom_pick`,
  so folder counts and the "all selected" ZIP work unchanged. Old stars count as both (migration
  backfill, and again when the switch is turned on). Unstarring with the switch off clears both picks.
- The switch refuses to turn on until the migration has run. Helpers in `src/lib/photo-picks.ts`;
  19 tests in `src/tests/photo-picks.test.ts`. Browser-checked on dev (on/off round trip, studio +
  client portal). main 614/614, lint 592/607; develop after merge 908/908, lint 631/637, build ok.

### 2026-12-25 — Gallery front page: one card per client, with a cover (branch `feat/gallery-client-cards`)
The studio Gallery listed folders by day name ("Wedding", "Reception") with a gradient, so it didn't
say whose photos they were, and "Recent uploads" filled the page. Now: one card per client
(project) with a cover, name, event date, photos · size and folder count; opening it shows that
client's folders (each with its own cover); a folder opens its photos. Folders with no project sit
under "Other albums"; photos uploaded with no folder get an "Unsorted photos" card (they used to
appear only in Recent uploads, which is gone). Covers: studio-chosen portal cover, else starred,
else first landscape of the first folder (same rule as the link preview), thumbnail-ready first.
New `listGalleryOverview` (gallery.functions.ts) + pure `storage/gallery-overview.ts`; `listAlbums`
kept as is for the portfolio editor. Checked in the browser on dev (QA studio account): cards,
covers, client → folder → photos and back, phone width. Unsorted view not seen (no such photos on dev).

### 2026-12-24 — QA run 2: 20 more fixes — live on main (b21cb9dc) and develop (de689866)
- Second full QA pass (health 74/100, ISSUE-031–050). Report with fix-status table:
  `.gstack/qa-reports/qa-report-ryzion-2026-12-24-run2.md` (gitignored). Fixes on
  `hotfix/qa-run2` 2ae50145 + 246086b7.
- Proposals: signing now creates the project + calendar event with the studio's org (they were
  invisible before), one project per lead, lead moves forward through the pipeline. Signed versions
  are locked (Revise → vN+1); drafts can't be signed (Share Link marks a draft sent). Public link
  has title/description/og meta, no token, "contact the studio" after signing.
- Stage lookups go through `src/lib/crm-stage-roles.ts` (`findStageForRole` quote/signed/booked,
  `isForwardMove`). It covers prod's stage names AND develop's October rename; develop's
  `resolvePreBookingStage` was replaced in the merge (its fallback picked "Deposit Paid").
  "Booked" never matches early stages like "Trial Booked" / "Site Tour Booked".
- CRM: board scrolls at laptop/phone width, Edit lead details, instant stage highlight, real lead
  score + next step (`src/lib/lead-score.ts`), "Signed" chip. ⌘K search finds leads, invoices,
  folders (`?lead=` opens a lead).
- Tax invoices: client GSTIN, place of supply, SAC; CGST+SGST vs IGST split on page + PDF
  (`src/lib/gst.ts`, stored in `invoices.metadata`).
- Settings: dead switches removed (2FA, marketplace, Copilot); Account tab is personal only; honest
  Integrations/Appearance/Localization copy. Team workload counts real assignments; dashboard
  greeting + KPI lines use real data; "Booked value by source" counts only booked work.

### 2026-12-24 — Full studio QA + 25 fixes (hotfix/qa-dec24 0ee5c7bf; develop 0887ccd2, not pushed)
- QA of production code on a local prod build with a fresh Studio account: 30 issues, health 65/100.
  Report: `.gstack/qa-reports/qa-report-ryzion-2026-12-24.md` (gitignored) — has a fix-status table.
- Fixed: raw Zod JSON in errors (global `friendlyValidationMiddleware` in `src/start.ts`), ₹5L default
  budget, invoice share links (now portal `?tab=payments`), face scan locked on Studio, phone nav drawer,
  photo-only folders (client + `requestUploadUrl` + portal + guest cover), split total cap, Mark Received
  modal (method + date), invoice numbers A–Z0–9, GSTIN checksum, portal PIN remembered 30 days, readable
  dates (`src/lib/format-date.ts`), task tick box, dashboard pipeline mapped to CRM stages.
- Studio name: retype it once in Settings on prod after the 23 Dec studio-name hotfix.
- Link cover (hotfix/portal-cover 49224b0e, on top of qa-dec24; develop feb441d0): studio picks the
  WhatsApp card photo for a portal link (Share with Client → Link cover: upload, pick a photo, or
  automatic). Stored in `projects.notes.portal_cover`; uploads are module `portal-cover`.

### 2026-12-23 — Client portal folders + client photo selection — hotfixed to prod (main 85983f48)
Released together: `hotfix/client-portal-folders` (32eb04d3: every folder shows its photos past the
1000-row cap; shared portal links preview the couple, date, studio and a cover) merged as 84acf9e2,
then the selection fix below, re-applied on main as `hotfix/selection-all-photos-main` (aaffcc77,
cherry-pick of e0af9de7) and merged as 85983f48. aaffcc77 was merged into develop first (7c42bca7,
no file changes) so main's pre-push hook accepts it. Checked on the main-based branch: tsc, 463
tests, lint 588/607, Vercel build. Not yet checked on the live site.

### 2026-12-23 — Client photo selection shows every photo (on develop 1c0450ea, pushed)
The logged-in client's selection page (`getAlbumPhotos` in `storage.functions.ts`) read its photos
in one select, so a wedding over 1000 photos silently lost the rest, and it signed 2–3 URLs per
photo up front. It now returns metadata for every photo (paged with `selectAllPages`, folder by
folder then camera file order via `inFolderFileOrder`) and the page signs a screenful at a time as
the client scrolls (`getSelectionPhotoUrls`, max 60 ids, only ids in the client's own albums are
signed). Lightbox/compare re-sign after 10 min. Ticks are optimistic (no full refetch per tap).
`togglePhotoSelection` now takes `{ assetId, isSelected }` and looks the photo up inside the
client's own albums (it used to accept any `photoPath`). Selections stay keyed by
`client_album_selections.photo_url`, which has always held the storage path, never a signed URL,
so existing selections keep working with no migration. `signClientPhotos` moved to
`src/lib/storage/sign-client-photos.ts` and is shared with the PIN portal, so the selection page
also gets the no-12 MB-cap thumbnails. `develop` was fast-forwarded to 114afc7d (the
client-portal-folders merge) first, so pushing develop ships both. Tests: `src/tests/client-selection.test.ts`.
Not checked in a browser: dev has one client lead and it has no photos.

### 2026-12-14 — AI Face Scan: album must belong to the caller (on `develop`, not yet committed)
`triggerAlbumFaceIndex` checked only the caller's org and Growth/Enterprise plan, then queued
indexing for any `albumId` with the admin client, so a Growth studio could queue GPU indexing
(and face data) for another studio's album. It now reads the album with the caller's RLS client
first and throws "Album not found." if it isn't theirs; same check main got in hotfix 9e627cac
(merged into develop record-only, so develop never had the code). `processFaceIndexNow` takes no
ids (it drains the shared queue) and the guest/public fns are public by design, so no other
change. Test: `src/tests/face-index.album-scope.test.ts` (fails on the old code).

### 2026-11-12 — Full retest of the 22 Oct invitation fixes (local prod build, dev DB)
Re-verified on screen: H3, H7, H8, M2, M3, M5, M9, L1, L5, L6, L7, L11, L13, plus the handoff checks
(builder clear-and-reload, Events editor, ₹499 Premium lock / "Needs a Standard design").
Earlier sessions covered C1–C4, H1, H2, H4–H6, M1, M4, M8, M10, L4, L8–L10. Code/unit only: M6,
M7, M11, M12, L2, L3, L12, L14 (onboarding screens need a brand-new account; payment can't
complete locally). Dev already has migration 20261022120000 (RSVP side saved as null).
New fixes (uncommitted):
- **Sign-in sent every invitation customer to the studio Client Portal** (prod since 1 Oct,
  0048abad): their own workspace defaults to business_type photography + role client, matching
  the "photography studio's client" rule. `isPhotographyStudioClient` now requires
  company_type ≠ invitation (src/lib/domain.ts).
- Dashboard heading and "Save the Date" card no longer invent "& Groom".
- Publish always puts the footer last (sites rearranged by the old C3 bug had it mid-page).


### 2026-11-05 — Photos tab paging + prod DB backup fixed — hotfixed to prod
- Studio Photos tab capped folders at 100 photos (no paging); now 100 per page with auto-load on
  scroll + "load more". ZIP download gathers every starred photo via `listGalleryAssets({ starredOnly })`.
- `DB Backup (Supabase prod)` had failed daily since ~31 Oct (gpg prompt with no TTY on the new
  runner image); `gpg --batch --yes` in `.github/workflows/db-backup.yml`.
- Manual run after the fix: install step passes, but the repo has NO Actions secrets, so the
  backup has never succeeded (0 of the last 60 runs). See Next: add the backup secrets.

### 2026-11-05 — Project photos "Download Selected (ZIP)" fixed — hotfixed to prod
Looked stuck on prod: originals were fetched one at a time into memory with no progress, and a
missing original (a "ghost" row from a failed upload — 404) went into the ZIP as a broken file.
New `src/lib/zip-download.ts` streams the archive to disk (Save-as on Chrome/Edge, Blob parts
elsewhere), fetches 3 at a time, shows progress, skips + names missing files, re-signs expired
links. Tests: `src/tests/zip-download.test.ts`; e2e on dev CDN 12 photos / 71 MB in 46 s.
Open: ghost rows (etag null, no object) still show as blank tiles — needs a safe cleanup job.
Released as a hotfix (`hotfix/zip-download`, commit 4aacf766 on top of main): merged into develop
(f54a1832), testing (8cc973fa) and main (d75ba83c). Main did NOT take testing's 27 unreleased
commits (face indexing, camera ingest, CI/pricing tweaks) — those still go out with the next normal
testing → main merge, along with the 22 Oct invitation fixes still only on develop.

### 2026-10-22 — Low/UX invitation fixes L1–L14 (on `develop`, not yet committed)
- Copy: signup header says "Create your account" when nothing is charged (L1); ₹499 signup lands on
  `?plan=STANDARD` (L2); welcome subtitle follows the step (L3); "Unlimited editing" removed from
  the Pro card (L6); "Both your websites are live" (L11); event-neutral payment error (L12);
  marketplace says "Up to N sections" (L13).
- Invitation portal (L4): "Invitation portal" label, "Jump to…" search, role shows INVITATION, and
  ⌘K offers the invitation pages instead of studio actions (no studio project lookup).
- Consent checkboxes carry an explicit accessible name (L5).
- Builder: locked Premium preview says "Preview only · not saved" (L7); forms keep the defaults'
  field order — jsonb stores keys shortest-first, which put Answer above Question (L8); plain field
  labels and a Grid/Masonry select for gallery layout (L9); picking a section in the Page outline
  scrolls the canvas to it (L10); "Add section" uses the account's event type (L14).

### 2026-10-22 — Medium invitation fixes M1–M12 (on `develop`, not yet committed)
- **M1/M8** account venue fills the Venue section's `name` and the Map query (stray `venueName`
  key removed); the map never searches for "Enter Venue".
- **M2** a cleared hero date/venue stays cleared after switching design.
- **M3** sample "Parking available" / "Room block available" / "Near venue" aren't published.
- **M4** payment errors are plain language and sit under the Pay buttons (no raw Razorpay JSON).
- **M5** unknown `template_id`s ('classic', 'premium-gold') no longer pick the design: badges and
  labels use `activeTemplateIdOf`, an unsaved site renders like the builder (default Standard
  design, not Royal Gold). Admin grants now set `selected_plan` (they wrote the plan into
  `template_id`, so a granted Pro couldn't use Premium designs and lost their chosen design).
- **M6** one date format everywhere: `formatEventDate` → "Sunday, 6 December 2026".
- **M7** onboarding copy says the address is reserved now and can be changed before publishing.
- **M9** public RSVPs store no side (needs the migration; falls back to 'Both' until then).
- **M10** Assets tab list lives in the document (`settings.assets`), so it follows the account.
- **M11** section background URLs are quoted/escaped.
- **M12** saves validate the document's shape (≤ 60 sections); `selectInvitationTemplate` rejects
  unknown ids and unpublished drafts (unless already the site's design).
- Migration **`20261022120000_invitation_qa_fixes.sql`** (side nullable; template_id default +
  legacy ids) — apply per env in the dashboard SQL editor. Code works before it runs.
- Tests: `src/tests/invitation-medium.test.ts` (15) + 1 in invitation.test.ts.

### 2026-10-22 — High invitation fixes H1–H8 (on `develop`, not yet committed)
- **H1** no invented partner: name prompts from every event type (`isNamePrompt`) never reach
  guests; hero hides "&" without a second name; hashtags from real names (`hashtagFor`), old
  `#AshaAndGroom` cleaned on publish; no "Groom" fallback when switching design.
- **H2** hero photo renders (arched portrait; round in ornate designs).
- **H3** publish strips only exact prompts (incl. each event type's "Select <date>"/"Enter <venue>");
  text starting "Enter"/"Select" or ending "…" is kept.
- **H4** countdown has a date + optional time picker (`DateTimeControl`), stores ISO.
- **H5** hero names scale with the container and wrap — no clipping on phones.
- **H6** documents record `settings.templateId`; the builder syncs it to `template_id` through
  `selectInvitationTemplate` when it changes (also after undo).
- **H7** paying publishes website 1 (`verifyInvitationPayment`, same as the webhook); dashboard and
  Publish page use `isInvitationLive` (same rule guests get). Nothing live was taken offline.
- **H8** public response drops hidden sections; `scripts/backfill-invitation-media.mjs` moves
  base64 media already in documents to storage (preview by default, `--apply`, `--only=<id>`).
  Dev: 2 sites / 7.8 MB embedded; applied to the QA site `asha` only (7.6 MB → 5.5 KB doc).
- Tests: `src/tests/invitation-high.test.ts` (40). Verified on the local prod build against dev.

### 2026-10-22 — Critical invitation fixes C1–C4 (on `develop`, not yet committed)
- **C1** builder uploads go straight to Backblaze (`requestInvitationMediaUpload` → signed PUT); the
  document stores a permanent `/api/public/invitation-media/<key>` link that 302s to a fresh signed
  CDN URL (`src/routes/api/public/invitation-media.$.ts`, keys in `src/lib/invitation-media.ts`).
  Photos over 1.5 MB are shrunk to 2560 px in the browser; HEIC converted. CSP gained `media-src`
  so uploaded videos/music play.
- **C2** `updateBuilderDocument` throws on DB error / 0 rows; the builder shows a toast and keeps
  retrying. `event_date` mirrored only via `toIsoDate` (`src/lib/date-parse.ts`); ambiguous
  `06/12/2026` is skipped, not guessed. Countdown renders typed dates (no NaN).
- **C3** built-in designs now produce exactly their own sections in order; same-type sections keep
  the customer's content; sections they wrote in that the new design lacks go before the footer.
- **C4** `getPublicInvitation` returns an empty stub when a site isn't live.
- Tests: `src/tests/invitation-critical.test.ts` (53). Verified on the local prod build against dev.

### 2026-10-22 — Invitations QA (report only, no code changes)
Full QA of Invitation ₹499 and Invitation Pro ₹899 (signup → design → builder → images → publish →
live page → RSVP → Website 2): **38 issues** — 4 critical, 8 high, 12 medium, 14 low. Report:
**`docs/QA_INVITATIONS_2026-10-22.md`**. QA accounts `qa.std.oct22@` / `qa.pro.oct22@ryzion.site`
(dev; creds in gitignored `qa-accounts.local`; payment simulated because local Razorpay test keys
fail auth). Local prod build recipe: `.claude/launch.json` → `ryzion-prodlocal`.

### 2026-10-19 — Invitation & Invitation Pro overhaul (all on `develop`)

| Commit | What |
|---|---|
| `72ab5b51` | **Templates without code — create, export, import.** Control Center → **Templates** tab: "New from a website" turns a site designed in the builder into a draft template (design + sample content); Preview, Publish/Unpublish, Edit details, Export (`.ryzion-template.json`), Import file, Delete (refused while websites use it). Imports pass the catalogue's checks (hero first / RSVP / footer last, WCAG contrast, builder fonts, Ryzion-hosted images) — `src/lib/template-format.ts`. Table `invitation_templates` (migration `20261019150000`); builder, marketplace, Website 2 picker and Premium checks (select, checkout) read built-in + DB templates (`useTemplateCatalog`, `fetchTemplateCatalog`). Applying one keeps the customer's own sections/content and fills their names/date/venue. Process: `docs/invitation-templates.md` → "The no-code path". Tests: `template-format.test.ts` (579 passing). |
| `2da84a1b` | **Ornate illustrated designs** (built by a subagent, reviewed + merged). Optional `theme.ornament` (`none` / `floral-arch` / `marigold-toran`) + `colors.metallic` gold; all artwork is inline SVG in `builder/ornaments.tsx` coloured from `--site-*` tokens (floral corners, arched hero frame, dividers, lanterns / toran garland + bells, scalloped date badges, 11 event icons). **EVENTS extended**: per-event `icon` (or `auto` from the name) and `slots: [{label, time}]` with free-text times ("Baad Maghrib", "–"); old single `time` still works (`readEventSlots`). Dedicated Events editor in the right sidebar (icon picker, add/remove timings, reorder); Site settings → Ornaments toggle. Two new **Premium** templates: **Nikah Rose Timings** (`tpl-nikah-blush`) and **Haldi Marigold** (`tpl-haldi-marigold`); font "Pinyon Script" added. Published-page cleanup handles slots. Verified on dev in preview: hero arch/roses/lanterns and the framed event row with date badge, icon and Timings panel. |
| `790db5bf` | **Builder: removed content came back after reopening.** (1) Load-time healing refilled *cleared* fields from the account or with literal "Bride/Groom/Enter Venue", and saving never cleared the account's name/venue columns — server heal removed, client `syncDocumentWithAccount` now only replaces prompt text, saving mirrors cleared values. (2) Autosave race: an edit made while a save was in flight was marked saved but never sent — `save-done` now compares the saved doc. Unsaved edits flush on leaving the builder / hiding the tab / closing. Tests: `builder-persistence.test.ts`. |
| `7554a124` | **Pay once at publish** (product decision). Onboarding no longer charges; Publish page = "Pay ₹X & publish"; plan chosen at signup marked "Your plan"; ₹499 blocked while a Premium design is in use; signup copy says you pay at publish. |
| `780440d7` | **Signup → details flow fixed** (email signup lost the chosen plan; Pro branch required hidden bride/groom fields so payment never opened). **Premium designs Pro-only** everywhere + server. 🔴 **Security:** `onboardInvitation` granted Pro as *paid* on any valid Razorpay signature without checking order/amount (₹499 or a reused payment could become Pro) and recorded no order — now records intent only; unbound `createGoogleInvitationOnboardingOrder` removed. Re-onboarding no longer resets a paid account or wipes the site. Onboarding priced from live data; event-neutral form; plan copy fixed (no bride/groom, no "billed automatically" on one-time). |
| `e4b61e86` | (separate session) **Perf**: server functions run next to Supabase, auth checks parallelized — each call was 1–2.6 s TTFB, pages 5–8 s. |
| `ef23c51b` | RSVP consent text readable on dark themes (new `site` tone from theme CSS vars). Roles show "Bride"/"Groom" not "BRIDE NAME" (`roleFromLabel`). Untouched sample event hidden. |
| `fbb49430` | **CSP**: allowed Google Maps + YouTube/Vimeo iframes — maps/videos were blocked on every published invitation. |
| `5980361d` | Seeded sample schedule/FAQ/event times hidden even in template-built sections. Footer "Crafted with Eternal Invite" → "Made with Ryzion OS". |
| `8a556b89` | **Two independent Pro websites** (migration `20261019120000`). **Clean published pages** (`toPublishedDocument`). Public URLs → `invitation.<domain>/<slug>`. 🔴 **Security:** public lookup returned `select("*")` incl. `initial_password`, `user_id`, `organization_id` to anonymous visitors — now an explicit public column list. **RSVP** matched legacy `slug` only (broke on changed URLs) — fixed. Razorpay prefill used `couple@example.com`. Pastel theme contrast. **8 new templates** (16 total), marketplace event filters, template preview data moved into template defs, WCAG contrast + integrity tests, `docs/invitation-templates.md`. |
| `fa491c33` | Checkout **showed ₹699 but charged ₹899** — UI priced from hardcoded founder defaults; now `useLivePersonalPricing()` (same source as the charge). |

**Verified on dev:** Website 2 create (own-URL collision blocked), "Coming soon" before publish,
independent editing, publish, live page, RSVP via website 2 lands in the guest list; pricing page
and signup copy; Pro account sees all 16 designs unlocked.

### 2026-10-18 — (other sessions, for context)
Camera-to-cloud gallery ingest + FTP mode (`63ba4b59`, `185ed828`), AI Face Scan improvements,
guest selfie fixes, pricing page restyle (`9e1ecaae`), CI migration fixes (`bd5de7c6`).
`63ba4b59` also carried the **Gallery upload unification** below.

### 2026-10-16 — Studio app fixes
| Commit | What |
|---|---|
| `22181ee8` | CRM: every business vertical's pipeline matches its onboarding preview (single won stage + Lost). Booking automation matches the won stage by `is_won` flag, not the name "Booked" (would have thrown for venue); generic pre-booking stage resolver. |
| `d406830b` | CRM: photography pipeline consistent across onboarding, runtime fallback and demo seed (`getBusinessPipeline`). |
| `800e2f86` | Settings: hid dead preference toggles (2FA, marketplace listing), corrected plan badges (Copilot/Auto-invoicing → Growth), Security description now "Password & breach checks". |
| (in `63ba4b59`) | Gallery uploads use the app-wide `UploadProvider` (same progress popup as project Photos; no-album uploads supported; thumbnail drain kept). |

---

## 4. Database migrations

| Migration | dev | testing | prod |
|---|---|---|---|
| `20261231140000_photo_bride_groom_picks.sql` (bride/groom pick columns, starred-sync trigger, old stars → both) | ✅ applied 2027-01-01 | ⬜ before promoting | ✅ applied 2027-01-01, after the main 86f379c0 deploy (09:47 UTC) |
| `20261231120000_couple_name_stray_separator.sql` (groom/bride names saved with a stray ×/&) | ✅ applied 2027-01-01 | ⬜ before promoting | ✅ applied 2027-01-01 |
| `20261019120000_invitation_secondary_site.sql` (Website 2 columns + cross-URL uniqueness trigger) | ✅ applied 2026-10-19 | ⬜ **needed before promoting** | ⬜ **needed before promoting** |
| `20261019150000_invitation_templates.sql` (Control Center templates table, RLS on, service-role only) | ⬜ **run to use the Templates tab** | ⬜ before promoting | ⬜ before promoting |

Code reads the new columns defensively — without the migration, Website 2 just reports it isn't
available yet; everything else works. Same for templates: without the table the marketplace shows
built-ins only and the Templates tab shows a "run the migration" notice.

---

## 5. Decisions (and why)

- **Invitation pricing = ₹499 / ₹899 base.** The founder offer is not applied to one-time plans. Display always equals charge.
- **Pro = two independent websites**, numbered (Website 1/2), never labelled bride/groom — Pro is sold for birthdays, anniversaries, etc.
- **Pay once, at publish** — customers build first. Premium designs are open while building for those who chose Pro; checkout enforces the price.
- **Premium designs are Pro-only**; existing Standard sites on a Premium design are grandfathered.
- **Published pages never show editor prompts**; unedited sections are hidden.

---

## 6. Next (prioritised)

**From the 2027-01-02 impersonation fixes**
- [x] Folders + photos under impersonation and full big-folder delete shipped: main 8f2b843c (PR #3),
  develop f215cfe7.
- [ ] Try it live while impersonating a studio (prod or dev): New Folder, upload, star, Storage page
  copy link, delete a photo and a folder.
- [ ] Decide: Storage page copy link is owner-only (as RLS was), but the page lists the whole org's
  files, so an owner can't link a staff member's upload. Org-wide would match the list but widens
  who can download what.
- [ ] Same RLS-client pattern still in paths nothing calls today: `registerUploadedAsset`,
  `storage.functions` `deleteAsset`, and `listAlbums` (portfolio editor, on hold). Fix before reuse.
- [ ] Very big folder deletes may outrun the function. Every file delete on B2 is a list-versions call
  plus one delete per version, for each of up to 4 files per photo (original, thumb, webp, avif), so a
  5000-photo folder is ~15–20k B2 requests in one serverless call, with no `maxDuration` set. A
  timeout leaves no broken tiles (rows go before files, per 200-photo chunk): the folder stays with
  the photos not yet deleted and deleting again finishes. At worst the chunk in flight leaves
  unreferenced files in the bucket. Fix: S3 `DeleteObjects` in batches (up to 1000 keys), or a
  background job.

**From the 2026-12-24 QA**
- [x] Pushed develop d483ea6a and main 6ab0b2d1 (qa-dec24 + portal-cover) on 2026-12-24.
- [x] Deferred bugs fixed on `hotfix/qa-deferred` 08b37cbf (develop merge 0e644e1d): real 404s,
  onboarding no longer asks twice, live folder refresh + "Uploading…" state, task edit form,
  "Received" (dashboard) vs "Booked value" (Analytics) from one ledger, CRM-only win rate/funnel.
- [x] Pushed develop d90f563c and main c28cbe1f (qa-deferred) on 2026-12-24.
- [x] QA run 2 (20 bugs) fixed and pushed: develop de689866, main b21cb9dc.
- [x] QA run 3 (2026-12-25, on main b21cb9dc): 67/100, 25 issues ISSUE-051–075. All fixed in
  hotfix/qa-run3 234e6081; pushed develop eeb1a67a and main 0546b56e on 2026-12-25. Report in
  `.gstack/qa-reports/qa-report-ryzion-2026-12-24-run3.md` (gitignored). No migration. Optional env
  `PORTAL_PASS_SECRET` (falls back to the service-role key). After deploy: portal devices must re-enter
  the PIN once (the stored raw PIN is dropped for a signed pass); if prod's pricing CMS has a saved
  hero, edit its subtitle in Admin (the new default copy only shows when none is saved).
- [x] Client photo downloads (2026-12-26): hotfix/client-downloads f54f2896; pushed develop b49295f0 and
  main a8a2a798. Portal download per photo + folder/selected ZIP; Settings → Preferences → "Client photo
  downloads" (owner prefs, missing = on). Originals only via the media Worker (zero B2 egress); without
  CLOUDFLARE_CDN_URL + MEDIA_TOKEN_SECRET the buttons stay hidden. Watch Cloudflare Workers requests
  (free plan 100k/day: thumbnails + downloads share it).
- [x] Paid studio locked as "free trial has ended" (prod, 2026-12-30): superadmin upgrade left the old
  `trial_ends_at`; the server lock ignored `settings.is_paid`. Fixed on hotfix/paid-trial-lock 47f7769e;
  pushed develop 57f0a6e8 and main 142ee0a6 on 2026-12-30. No migration. Paid orgs never trial-locked; superadmin actions set is_paid and
  trial_ends_at together; Extend keeps the current plan. Immediate prod unblock = SQL nulling
  trial_ends_at where settings->>'is_paid'='true' (user runs it in the dashboard).
- [x] QA run 4 (2026-12-26, on main a8a2a798): 91/100, 14 issues ISSUE-076–089. Report in
  `.gstack/qa-reports/qa-report-ryzion-2026-12-26-run4.md` (gitignored). All fixed on hotfix/qa-run4
  a16a65ba; pushed develop bf198eea (873/873 tests, lint 631/637) and main b69a20ad (tree identical to the
  hotfix: 579 tests, lint 592/607) on 2026-12-30. No migration, no env change.
  - Storage totals from the `storage_usage_by_org` view everywhere (new `getStorageSummary`,
    `listStorageAssetsPage`, `storage-summary.ts`); Copilot bar = used ÷ allocated.
  - Proposal share links now use `organizations.slug` (the Proposals page built them from the studio
    name: the real cause of the "old address"); `ensureProjectPlan` also rewrites a saved quote_url to the
    current slug. Shoot-day milestones get the event date; other blank dates can be set inline.
  - Album counts are photos only (`files` = other files); viewer loads the next page past the loaded
    photos; plan-gated Preferences switches lock once the plan has loaded; ⌘K finds project invoices and
    proposals; Clients row updates optimistically after saving payments.
  - Not clicked through: Copy Link success toast (built-in browser blocks the clipboard), signing a fresh
    proposal, the optimistic Clients row. Lakshmi × Arvind's two later payments stay undated (plan
    written before the fix); set them inline.
- [ ] QA run 5, superadmin console (2026-12-31, local build of main b69a20ad on dev): 80 → 99,
  17 issues ISSUE-090–106 all fixed on `hotfix/qa-run5-superadmin` 1e1faaf4. **Shipped:** develop
  e0540a30, main 499c18fd (both pushed). Open item: confirm on prod after deploy.
  Report `.gstack/qa-reports/qa-report-ryzion-2026-12-31-superadmin.md` (gitignored). No migration, no env.
  main: 589/589 tests, lint 594/607. develop after merge: 883/883, lint 633/637 (`admin.tsx` import
  conflict with the Templates tab resolved by keeping both).
  - Impersonating a studio now opens its Dashboard with its own figures: `useOrganizations` follows
    impersonation (it read the superadmin's empty memberships) and doesn't write a saved workspace.
  - Operations/Settings/header show measured status (DB round trip, real queue, env, Razorpay test/live
    from the key prefix, B2 configured); backups point at the GitHub Actions workflow.
  - Storage: customer details and the superadmin Storage page use the plan allowance
    (`orgStorageAllowanceMb`), one row per organization (29, not 42); console total no longer stops at
    1,000 files.
  - Dialogs use `A11yDialog`; audit/activity text via `audit-display.ts`; Reports shows MRR/ARR and counts;
    portal clients list under their studio; Pro invitations labelled Pro (ported from develop).
  - Deferred ISSUE-107/108 fixed on `hotfix/qa-run5-deferred` a2af1ec9, **shipped**: develop d26fe30e, main d0dbd5a9 (31 Dec):
    one couple-name splitter (`src/lib/couple-name.ts`, knows ×/x/weds) for lead conversion, proposal
    signing and the invitation self-heal; superadmin Invitations/customer details label a studio's
    portal clients "Studio client · <studio>" / "Unlocked by studio" instead of "STARTER (₹499) PAID".
    **Migration to apply (dev + prod):** `20261231120000_couple_name_stray_separator.sql` cleans
    groom names saved as "× Arvind" / "& Rahul" (3 rows on dev). 595/595 tests, lint 594/607.
    Applied on dev and prod 2027-01-01 (dev: 0 names left with a stray separator). Still to do: retype
    the studio name once in prod Settings.
  - Dev-only QA superadmin `qa.superadmin.dec31@ryzion.site` (creds in qa-accounts.local): delete when done.
- [ ] Bride & groom picks (shipped 2027-01-01, develop aa36f588, main 86f379c0). Migration
  `20261231140000_photo_bride_groom_picks.sql` applied on prod 2027-01-01 after the deploy. Left: on a
  prod project turn the switch on and check the portal shows Bride/Groom buttons. Applied on dev
  2027-01-01 (9 starred → both, 0 picked-but-unstarred). End-to-end on dev passed 2027-01-01 (local
  build of main 86f379c0): switch on, bride/groom/both picks from tiles and the full-size view, filter
  chips, removing one pick keeps the star, removing the last unstars, picks survive a reload, studio
  tags + download menu, switch off → stars only, unstarring then clears picks. Dev data restored.
- [ ] Prod check after deploy: sign a test proposal → project appears in Projects, lead moves to the
  signed stage; a draft link says "Not ready to sign yet" until Send Quote / Share Link.
- [ ] Dev DB: proposals signed before the fix left project/event rows with a null org (invisible,
  not in Analytics). Clean up or backfill `organization_id` from the lead if they matter.
- [ ] Try onboarding with a fresh signup on dev (ISSUE-002 fix was type-checked, not clicked through).
- [ ] Clean up QA data on dev: org 55752e1d…, user cfec18ed…, project 28cda54d….

**Auth email outage 2026-11-24 — resolved:** Zoho CPaaS payment was unpaid, so ZeptoMail refused
Supabase's mail (password reset + signup codes failed on dev and prod). Prod reset works after payment.
If it recurs, check CPaaS billing first.
- [ ] DNS: ryzionos.com has two SPF records — merge into one:
  `v=spf1 include:secureserver.net include:zoho.in include:zohomail.com include:zcsend.net ~all`.
- [ ] The `ryzion-test` Supabase project is paused (INACTIVE) — restore it before using testing.

**From the 2026-11-12 retest**
- [ ] Ship the sign-in routing fix to prod (hotfix) — every invitation customer lands in the wrong place.
- [ ] Builder phone/tablet preview is wrong for plain designs: 18 `sm:/md:/lg:` rules in
  section-renderer follow the window, not the preview (ornate designs use container queries).
  Real phones are fine. Fix: make the site shell a container and switch to `@…:` breakpoints.
- [ ] Renaming the seeded "Wedding Ceremony" keeps its sample "Dress code: Traditional" on the live page.

**Prod database backup — never worked (found 2026-11-05)**
- [ ] Add GitHub Actions repo secrets on `ryzion47/ryzion`: `SUPABASE_DB_URL` (prod, Session pooler
  or Direct URI on port 5432 — not 6543), `BACKBLAZE_KEY_ID`, `BACKBLAZE_APPLICATION_KEY`,
  `BACKBLAZE_ENDPOINT`, `BACKUP_BUCKET` (a separate private bucket is recommended). Then run
  "DB Backup (Supabase prod)" from the Actions tab and confirm a dump lands in the bucket.

**From the 2026-10-22 QA** (details + repro in `docs/QA_INVITATIONS_2026-10-22.md`)
- [x] C2 · `updateBuilderDocument` swallows DB errors and returns `{ok:true}` → builder says "Saved", edits lost.
- [x] C1 · Builder "uploads" embed base64 in the document → one phone photo pushes saves past Vercel's 4.5 MB (413 on dev). Upload to storage instead.
- [x] C3 · `applyTemplateToDocument` (built-in path) only appends sections → 17/18 designs give the wrong count/order, footer mid-page; "replace" never shrinks.
- [x] C4 · `getPublicInvitation` returns full drafts/names/photos while not live.
- [x] H1 "& Groom" on no-partner sites · H2 hero image never rendered · H3 publish strips text starting "Enter/Select" or ending "…" · H4 countdown TARGET free text → wrong `event_date` / failed saves (save + `event_date` part fixed with C2) · H5 hero names clipped on phones · H6 builder design switch doesn't update `template_id` (₹499 blocked) · H7 paid = live while "Not published" · H8 heavy pages.
- [ ] Apply `20261022120000_invitation_qa_fixes.sql` on **dev**, **testing**, then **prod** (dashboard SQL editor).
- [ ] Run `scripts/backfill-invitation-media.mjs` on **testing** then **prod** (preview first, then `--apply`).
- [ ] Delete the QA accounts and their dev data after review.

**Before promoting to testing / main**
- [ ] Run `20261019120000_invitation_secondary_site.sql` on **testing**, then **prod**.
- [ ] On testing/prod, check the Control Center's pricing copy (`pricing_cms` key `personal_plans`). If a saved row exists it overrides `pricing.config` and still shows the old bride/groom text — update or delete it. (Dev has no row.)
- [ ] End-to-end test with `testing3@ryzion.site` on dev: refresh onboarding → "Continue to designs" → build → Publish → **Pay ₹899 & publish** (Razorpay test mode) → site live, no second charge. Then close the Razorpay window once to check the retry. With an **Invitation** (₹499) account, confirm Premium designs show the Pro lock and ₹499 checkout is blocked on a Premium design.
- [ ] Promote develop → testing → main.

**In progress**
- [ ] Run `20261019150000_invitation_templates.sql` on dev, then try the Templates tab end to end: design a site on a test account → New from a website → Preview → Publish → see it in the marketplace → pick it on another account (content kept, names filled) → Export → Import on testing.
- [ ] Templates tab follow-ups: no way to replace a template's design after creation (re-create + delete, or add "Update from website"); photos stay on the storage they were uploaded to, so upload template photos on prod.
- [ ] Test the new **Events editor** interactively on dev (it typechecks but wasn't click-tested): add Haldi (1 slot), Nikaah (3 slots: blank / "Julwa" / "Ruqsati"), Valima ("Baad Maghrib"); change an icon; check the phone preview stacks cleanly; publish and confirm empty slots don't show.
- [ ] Ornate templates don't come with sample events (Haldi / Nikah / Valima). Seeding per-template content needs `applyTemplateToDocument` to accept template-specific defaults.
- [ ] No couple illustration in the corner yet (the reference has one).
- [ ] Verify the builder save fix on dev: clear a field (e.g. hero venue), wait for "Saved", reopen → stays cleared; edit then immediately remove something → reopen → removal kept.

**Product gaps**
- [ ] **Event type isn't stored.** Onboarding is event-neutral in wording, but `invitation_accounts` has no `event_type` column, so the builder seeds wedding sections/labels for every customer. Add the column + an event picker in onboarding, and pass it to `createDocumentForAccount`.
- [ ] **Website 2 needs Pro to be *paid*.** With pay-at-publish, a customer who chose Pro can't set up Website 2 until after paying. Consider allowing setup on Pro intent (publishing still requires payment).
- [ ] **Coupon codes** entered at signup aren't carried to the publish checkout for invitation plans (`createInvitationOrder` accepts `promoCode`; nothing passes it).
- [ ] Guests list still has a "Side: Bride/Groom" column — make it event-aware.
- [ ] Re-onboarding could change the website address after publish (onboarding sets `slug`) — guard once published.
- [ ] Cosmetic: published hero fades in from faint on first paint; countdown shows `--` until hydration.

**Older open items (from earlier sessions — see memory files)**
- [ ] Light-mode contrast on `/pricing` coming-soon cards: fix shipped on develop, needs live verification.
- [ ] Production config still owned by the user: Razorpay live keys + webhook, `VITE_APP_ENV=production`, `VITE_COMING_SOON`, ZeptoMail key per env, EMI toggle in Razorpay dashboard.

---

## 7. Where things live

| Area | Files |
|---|---|
| Invitation server functions (orders, publish, slugs, Website 2, public lookup, RSVP) | `src/lib/invitation.functions.ts` |
| Onboarding (account creation) | `src/lib/auth.functions.ts` → `onboardInvitation`; UI `src/components/ryzion-app/welcome.tsx` |
| Signup page | `src/components/ryzion-app/signup.tsx` |
| Publish / Templates / Builder entry views | `src/components/ryzion-app/invitation-views.tsx` |
| Builder | `src/components/ryzion-app/builder/` (`use-builder.tsx`, `topbar.tsx`, `left-sidebar.tsx`, `section-renderer.tsx`, `site-shell.tsx`) |
| Templates, themes, Premium rules, defaults | `src/lib/builder-types.ts` — how to add one: `docs/invitation-templates.md` |
| Control Center templates (no-code) | UI `src/components/ryzion-app/admin-templates.tsx`; fns `src/lib/invitation-templates.functions.ts`; catalogue `invitation-templates.server.ts` + `src/hooks/use-template-catalog.ts`; file format/checks `src/lib/template-format.ts` |
| Published-page cleanup | `src/lib/publish-document.ts` |
| Public site route | `src/routes/$public_slug.tsx` |
| Plan copy & prices | `src/lib/pricing.config.ts` (`PERSONAL_PLANS`), live promos `src/lib/promotion*.ts` |
| Domains / URLs | `src/lib/domain.ts` (`invitationSiteUrl`, `getDomainUrl`) |
| CSP | `src/lib/csp.server.ts` |
| Tests | `src/tests/invitation*.test.ts`, `publish-document.test.ts`, `auth.test.ts` |

---

## 8. Gotchas

- `resolvePromotion()` called **without** live offer/promotions silently uses hardcoded founder prices — always pass `getPublicPricingData()` output (or use `useLivePersonalPricing`).
- Builder sections are seeded with placeholder *values* ("Enter Venue"…); anything new rendered publicly must go through `toPublishedDocument`.
- Unauthenticated server functions must return explicit columns — never `select("*")` on `invitation_accounts`.
- Slugs are interpolated into PostgREST `.or()` filters — always `cleanSlug()` / regex-validate first.
- Payments: only mark something paid after verifying the signature **against a server-created order** that records plan + amount.
- Another Claude session may be working in this repo at the same time — check `git status` for files you didn't touch before committing, and `git fetch` before pushing.
