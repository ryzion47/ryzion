# Portfolio Website Builder + Static-Data Cleanup — Implementation Report

**Date:** 2026-08-18
**Author:** implementation planning for Ryzion OS
**Status:** proposal — needs the decisions in §1.7 and §2.4 before build starts

This report covers two things you asked for:

1. A **business/portfolio website builder** for the Studio plan — a public site at
   `businessname.ryzionos.com` showing a photography (or any business) portfolio of photos and
   videos, free to view and download.
2. An **inventory of static/hardcoded data** to make dynamic, with a priority order.

Nothing here is built yet — this is the plan to approve first (your choice: "write a detailed
spec/report first").

---

## 1. Portfolio Website Builder

### 1.1 What it is (and what it is NOT)

**Is:** a per-studio public **portfolio site** — the studio's own marketing/showreel page. A
photographer sends a couple, or a lead, to `anjaliphoto.ryzionos.com` and they see curated
galleries (photos + videos), an about section, contact, and can download images for free.

**Is NOT:** the existing **"Website Builder"** module ([builder.tsx](src/components/ryzion-app/builder.tsx)),
which builds **wedding invitation** sites ("New wedding site") for a specific event. That stays
as-is. The portfolio builder is a **new, separate** Studio-plan module.

> Recommendation: rename the current menu item to **"Invitation Builder"** and add **"Portfolio
> Site"** as the new one, so the two aren't confused. (This is one of the static/label cleanups
> in §2.)

### 1.2 URL / routing — `businessname.ryzionos.com`

The infra already supports this. [domain.ts](src/lib/domain.ts) resolves environment subdomains
(`dev.ryzionos.com`, `app.ryzionos.com`) and `detectDomainContext()` / `shouldUseSubdomains()`
already branch on host. Adding a **studio portfolio subdomain** means:

- **DNS:** a wildcard `*.ryzionos.com` (and `*.dev.ryzionos.com`) A/CNAME already needed for
  per-studio subdomains. Confirm the wildcard exists on Cloudflare (the CDN records are already
  CNAME → Backblaze per the deploy notes; a wildcard app record is the addition).
- **Slug:** each studio needs a unique, reserved **portfolio slug** (`anjaliphoto`). Source of
  truth = a new `organizations.portfolio_slug` (unique, validated, reserved-words blocklist so
  nobody takes `app`/`api`/`www`/`admin`/`dev`). **Decision needed (§1.7-a).**
- **Route:** a public route that reads the subdomain, looks up the studio by slug (service-role,
  like the client portal), and renders the portfolio. `detectDomainContext` gets a new
  `"portfolio"` context; a mismatched/unknown slug 404s to a branded "site not found".
- **Reserved:** the portfolio is **public, no PIN** (unlike the client portal, which is
  PIN-gated). That's the core difference — this is marketing, meant to be shared.

### 1.3 Data model

Reuse the existing media stack — do **not** invent a second one.

- **Media:** `storage_assets` already stores photos AND videos (it has `duration_seconds`,
  `width`, `height`, `mime`, derivative statuses `thumb/webp/avif`, `bucket_id`, `path`). Videos
  are already a first-class type. The portfolio reads from here.
- **Curation:** a new lightweight config, `portfolio_sites`:
  ```
  portfolio_sites(
    id, organization_id (unique), slug (unique), is_published,
    display_name, tagline, about_md, contact_email, contact_phone, socials jsonb,
    theme jsonb (accent, layout, font),
    sections jsonb  -- ordered [{ title, kind: 'gallery'|'about'|'contact',
                    --            asset_ids[] | album_id }]
    updated_at
  )
  ```
  Curation = the studio picks which existing albums/assets appear, and in what order. No media is
  copied; the portfolio just references `storage_assets` / `gallery_albums` ids.
- **RLS:** `portfolio_sites` — owner/org read+write (authenticated), and a **public read only of
  `is_published = true` rows** for the render path (or, safer, render entirely server-side via
  service role and expose no table to anon, exactly like the client portal does today).

### 1.4 Media handling — Backblaze-recommended sizes

The derivative pipeline already produces `thumb` / `webp` / `avif` variants and serves them via
the CDN worker (`cdn-dev.ryzionos.com` → Backblaze). The portfolio should:

- **Display:** serve `webp`/`avif` derivatives in the grid and a larger `webp` in the lightbox —
  never the full original for browsing (bandwidth + speed). This reuses `signAssetUrl` /
  `resolveVariantPath`.
- **Video:** serve the stored original for playback (or a transcoded MP4 if the pipeline gains
  one — see §1.7-c), with a poster from the thumb. Confirm the **max upload size / recommended
  encode** you want to enforce (Backblaze has no hard per-object limit that matters here, but we
  should cap client-side, e.g. images ≤ 25 MB, video ≤ 500 MB / 1080p). **Decision needed
  (§1.7-c).**
- **Downloads = free.** The portfolio "Download" serves the **original** (or a full-res `webp`)
  with **no charge and no gate** — the point of a portfolio is shareability. Concretely: a public
  `GET /portfolio/:slug/download/:assetId` that (a) verifies the asset belongs to a _published_
  section of that slug, (b) streams the original from Backblaze via a signed, short-lived URL.
  No payment, no PIN. (Contrast: the client gallery ZIP download is studio-side and auth'd.)

> "Downloading price should be zero" is satisfied structurally: there is simply no billing path
> in the portfolio download route. If you later want optional watermarking or a "downloads off"
> toggle per site, that's a small addition — flag it if you want it in v1.

### 1.5 Studio editor (inside the app)

A new Studio-plan page (`/app/portfolio`) where the owner:

- sets the slug (with live availability check, like the invitation slug flow already does),
- toggles Published,
- edits display name / tagline / about / contact / socials / theme,
- builds sections by picking albums or individual assets from their existing galleries,
- previews at `slug.ryzionos.com` (opens the live site).

Reuses patterns you already have: slug availability (`checkSlugAvailability`), the gallery
picker (the album/asset grid), and branding (studio logo/name from `getStudioBranding`).

### 1.6 Phasing

- **v1 (MVP):** slug + published toggle + one gallery section pulling an existing album, public
  render at the subdomain, free image downloads, studio logo/name header. Ship this first.
- **v2:** multiple sections, about/contact, theme, video sections, lightbox (reuse the client
  lightbox just built), SEO/meta + share preview.
- **v3:** custom domains (studio's own domain → portfolio), analytics, contact-form → CRM lead.

### 1.7 Decisions needed before build

- **(a) Slug source & rules:** new `organizations.portfolio_slug`? Allowed charset, length,
  reserved words, and can it differ from any existing studio slug?
- **(b) Gate model:** confirm portfolio is fully public (no PIN) and downloads are free for
  everyone. Any per-site "make private" / "downloads off" toggle wanted in v1?
- **(c) Upload limits & video:** max image/video size, and whether we need server-side video
  transcoding (right now the pipeline does image derivatives only — video is served as
  uploaded). MP4/H.264 1080p recommended if we cap.
- **(d) Custom domains in scope now or v3?** (v3 recommended — it needs domain verification + TLS
  which is its own project.)

---

## 2. Static / hardcoded data to make dynamic

Ranked by impact. These are places where a value is baked into code and should come from config
or the DB so it can change without a deploy.

### 2.1 🔴 Founder pricing — client/server mismatch (real bug, found while testing referrals)

- **Where:** `ACTIVE_PROMOTIONS` in [promotion.ts](src/lib/promotion.ts) hard-codes the founder
  prices (`starter 399 / premium 699 / creator 998 / studio 1498 / growth 1999`) as a fallback,
  and `resolvePromotion` defaults `offerActive = true`.
- **Symptom:** on `/signup`, the **client** renders the founder price (e.g. Creator yearly
  ₹8,982) but the **server** (where the founder offer is apparently not "live") computes the
  standard price (₹10,541) — so applying any code makes the quoted total jump. A visitor is
  quoted one number and charged another.
- **Fix:** make the founder-offer "live" state and prices a single server-authoritative source
  (`pricing_offers` / `promotions` tables already exist — `fetchFounderOfferFromDb`), and have
  the signup page read the **server's** resolved price instead of computing its own optimistic
  one. This is the highest-value cleanup because it's a money-correctness issue.

### 2.2 🟡 Plan feature lists duplicated

- **Where:** `BUSINESS_PLANS[].features` in [pricing.config.ts](src/lib/pricing.config.ts) is the
  source, but the signup page and pricing page each had their own copies (the signup one is now
  fixed to read the config — good). Audit remaining copies (marketing site, emails).
- **Fix:** one config (or the DB `plan_module_defaults`), everything renders from it.

### 2.3 🟡 Founder banner copy / discount %

- Hard-coded strings like "save up to 20% on subscriptions, 25% on yearly" appear in the admin
  default and pricing banner. These already have a DB home (`pricing_offers.banner_text` /
  `pricing_cms`); make sure nothing renders the literal fallback in production.

### 2.4 Label/module cleanups (small, safe — can do now if you want)

- "Website Builder" → "Invitation Builder" (see §1.1) to make room for the portfolio.
- Any remaining `tax_pct ?? 18` defaults now that payments share `computePaymentBreakdown` — the
  studio Payments tab still has a couple of literal `18` fallbacks worth routing through the
  shared helper for consistency (the client portal already does).

### 2.5 Decision

- **(§2.4)** Want me to action the safe label/default cleanups now, or keep everything in this
  report until you review? (Your earlier pick was "put it in the report" — so nothing is changed
  yet; say the word and I'll do the low-risk ones.)

---

## 3. Recommended next steps (in order)

1. **Fix §2.1 (founder price mismatch)** — money correctness, small, high value. Independent of
   the portfolio.
2. **Approve §1.7 decisions**, then build **portfolio v1** (§1.6 MVP): subdomain render + one
   gallery + free downloads.
3. Iterate portfolio v2/v3.
4. Sweep the remaining static data (§2.2–2.4) alongside.

Tell me which to start with and answer the §1.7 / §2.5 decisions, and I'll begin.
