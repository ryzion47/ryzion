# Landing rework & integrations — worklog + pending builds

_Last updated: 2026-10-17 · Branch: `develop` · Base before this work: `22181ee8`_

A record of the marketing-site rework, the dev fix, and the integrations-honesty
pass done in this Claude Code session, plus everything still pending to build.

---

## 1. What shipped this session

Seven commits on `develop`. **Six are pushed** (deployed to `dev.ryzionos.com`); the
last one (integrations) is **committed locally only, not pushed**.

| Commit | Scope | Pushed? |
|---|---|---|
| `16dd7943` | De-slop + truth fixes (landing) | ✅ pushed |
| `ce1368e4` | Remove dead fabricated testimonials; tighten CTA | ✅ pushed |
| `4c953d69` | **Dev white-screen fix** (`csp.server` hydration crash) | ✅ pushed |
| `2ac6122e` | Restore serif headline accents + dark-section gradient glow | ✅ pushed |
| `ff880d24` | Replace hand-drawn mock UI with real product screenshots | ✅ pushed |
| `d0ea76ea` | Recapture hero + CRM shots at desktop composition | ✅ pushed |
| `1ff39210` | Integrations: honest two-tier (Available now / Coming soon) | ⛔ **local only** |

### 1a. Landing de-slop (`16dd7943`)
- Hero headline → concrete: **"Everything your event business runs on — in one place."** (was "Infinite Possibilities").
- Removed the repeated **serif-italic gradient headline tic** (later restored, see 1d), mouse-parallax, glow blobs, "magnetic" buttons, gradient-hover; scroll-progress bar made solid.
- Restructured the **7 scroll-jacked sticky feature panels** (`h-[110vh]`) into calm, normal-flow rows with alternating columns + a gentle fade-in. (`FeatureStack` → `FeatureRow` in `src/components/ryzion/sections.tsx`.)
- Analytics block labelled **"sample workspace — figures illustrative"**.
- Yearly-discount teaser now reads live from `resolvePromotion` (20% base / 25% founder) instead of a hardcoded "Save 20%".
- Truth fixes: "Uptime SLA" → "Priority Support"; pricing table "Dedicated 24/7 SLA" → "Dedicated 24/7 Support"; Enterprise "Dedicated Infrastructure & SLAs" → "Custom infrastructure & support terms"; **Developer API** marked "Coming soon" (`pricing.config.ts` + `PricingPage.tsx`); migration FAQ no longer promises a concierge import team (none exists); white-label FAQ drops the unbuilt API claim.
- Fixed dead footer **Subscribe** button (now a mailto) and removed a duplicate `ScrollProgress`.
- Fixed a pre-existing bug: the hero "Ryzion AI" card rendered **white** (FloatCard `bg-white/80` beat the passed `bg-black`).

### 1b. Copy polish (`ce1368e4`)
- Deleted the unused **`Testimonials`** component and its fabricated quotes (incl. "billion-dollar brand"); dropped the dangling comments + unused `Star` import.
- Final-CTA line de-buzzworded.

### 1c. Dev white-screen fix (`4c953d69`)
- **Symptom:** `dev.ryzionos.com` / `localhost:3000` rendered a blank page; console threw `node:async_hooks` externalized at `csp.server.ts`.
- **Cause:** `getRouter()` (`src/router.tsx`) statically imports `csp.server`, which built `AsyncLocalStorage` at module load. Prod tree-shakes it out of the client via the `import.meta.env.SSR` guard; **Vite dev does not tree-shake**, so the client loaded it and the externalized stub threw before React hydrated.
- **Fix:** construct the `AsyncLocalStorage` **lazily** inside the server-only accessors (`src/lib/csp.server.ts`), so the module is inert when the dev client loads it. SSR nonce semantics unchanged; prod client bundle still has no `async_hooks` (verified); prod build passes.

### 1d. Styling restore (`2ac6122e`)
- Per feedback, the de-slop went too far on the premium sections. Restored the **serif-italic (Instrument Serif) accent** on the section headlines and the **subtle radial gradient glow** behind the dark Analytics + Final-CTA sections — keeping the concrete copy. (Pulsing CTA animation stays removed; static glow instead.)

### 1e. Real product screenshots (`ff880d24`, `d0ea76ea`)
- Added `src/components/ryzion/app-shot.tsx` — a browser-window frame so dark app shots sit on the light sections.
- Replaced hand-drawn mock UI with **real screenshots** from the app's demo workspace (ShutterBugs demo data — no real PII):
  - **Hero** → studio dashboard · **CRM row** → pipeline board · **Digital Invitations row** → template marketplace · **Client Portal row** → couple event portal (countdown).
  - `public/shots/{dashboard,crm,invitations,portal}.jpg`.
  - AI / Staff / Marketplace / **Gallery** rows keep stylized visuals (gallery by request — photo uploads can't be driven headlessly).
- Removed ~330 lines of hand-drawn mock code.
- Dashboard + CRM later recaptured at a 1512px viewport for a fuller desktop composition.

### 1f. Integrations honesty (`1ff39210`, local only)
- Audit finding: of the 8 advertised integrations, **only Razorpay (payments) and Email (ZeptoMail) are real.** WhatsApp = `wa.me` share links only; **Zoom not built** (the only `"zoom"` in code is a map zoom level); Stripe/Cloudinary/Google Calendar/Google Drive = zero integration code.
- Landing Integrations section → **two tiers**: "Available now" (Razorpay, Email) and "Coming soon" (WhatsApp, Google Calendar, Zoom). **Stripe** (we use Razorpay) and **Cloudinary** (we use Backblaze) dropped entirely.
- Settings → Integrations card reworded: payments + email are managed by Ryzion OS (nothing to configure); per-studio integrations named as roadmap. The card is still a static `SectionCard` — there is no real Integrations connect UI yet.

---

## 2. Deploy status

- **Pushed → dev:** `16dd7943 .. d0ea76ea` are on `origin/develop` → deployed to **dev.ryzionos.com**.
- **Local only:** `1ff39210` (integrations) — **not pushed** (held per request).
- **Prod/main:** nothing from this session has been merged to `testing`/`main`.

---

## 3. Pending to build

### 3a. Integrations (the big one)
Plan agreed this session. **Remove** Stripe (redundant with Razorpay) and Cloudinary (redundant with Backblaze + Cloudflare). **Build** the rest in priority order.

**Shared foundation (build first):**
- [ ] `org_integrations` Supabase table — `org_id`, `provider`, encrypted credentials/OAuth tokens, status; with RLS. (Does not exist yet.)
- [ ] Standard **OAuth connect/callback flow** — reuse the Zoho token-exchange pattern in `src/lib/zoho-campaigns.server.ts`.
- [ ] A **real Settings → Integrations page** — connect/disconnect per provider (replacing today's placeholder card).
- [ ] **CSP additions** per provider in `src/lib/csp.server.ts` (`connect-src`/`frame-src`). Already allowed: Supabase, Razorpay, Backblaze, OpenRouter, Google GSI.

**Per integration:**
- [ ] **WhatsApp Business API — Priority 1.** Pick route: Meta WhatsApp Cloud API direct, or an India BSP (Interakt / AiSensy / Gupshup). Needs Meta Business verification + message-template (HSM) approval. Use cases: booking confirmations, payment reminders + invoice link, "gallery ready", RSVP nudges. ~2–4 weeks incl. approvals. _(User to choose BSP + do Meta verification first.)_
- [ ] **Google Calendar — Priority 2.** Add the Calendar scope to the existing Google Cloud OAuth client (already used for Google Sign-In); per-user tokens; 2-way sync of shoots/deadlines. ~1–2 weeks.
- [ ] **Zoom — Priority 3.** Zoom OAuth + Meetings API for client-consult links. ~1 week.
- [ ] **Razorpay Route (optional enhancement).** Let studios collect client payments into their own Razorpay account (currently platform-level env keys only).
- [ ] **Google Drive — deferred/drop.** Overlaps own gallery + Backblaze; build only if customers ask.

### 3b. Marketing screenshots — gaps
- [ ] **AI assistant** row → real shot (the `/app/ai` Copilot is **plan-locked** on the demo account — needs an account on the Growth plan).
- [ ] **Team** row → real shot (demo Team is **empty** — needs members seeded).
- [ ] **Gallery** row → real shot (needs sample **photos uploaded**; the built-in browser can't drive a file-picker — upload via real Chrome, then wire).
- [ ] **Higher-res hero/feature images** — the built-in browser caps screenshots at ~800px wide; for retina-sharp images, export from a real browser or a design pass.
- [ ] **Client Portal** shot is currently the couple's invitation portal (countdown). A true studio→client portal shot needs a client **linked to a project** with a wedding date/invoices so it populates.

### 3c. Loose ends / to decide
- [ ] **Push `1ff39210`** (integrations fix) to dev when ready.
- [ ] Decide whether any of this session's work should be merged **develop → testing → main** (prod).

---

## 4. Reference notes (for future screenshot / QA work)

- **Demo accounts** (from `src/routes/api/public/seed-demo.ts`, localhost dev only): `studio@demo.com` (studio owner), `couple@demo.com` (invitation/couple), `client@demo.com` (client portal — created this session), plus staff accounts. Source-visible demo passwords.
- The **ShutterBugs** demo workspace has rich data (invoices, CRM pipeline) but an **empty gallery, empty team, and AI locked** on its plan.
- The **built-in browser** screenshots are capped at ~800px wide regardless of emulated viewport.
- **Real integrations today:** Razorpay (payments, env secrets), ZeptoMail email, Zoho Campaigns (marketing sync), Zoho Desk (support). Storage = Backblaze B2 + Cloudflare.
