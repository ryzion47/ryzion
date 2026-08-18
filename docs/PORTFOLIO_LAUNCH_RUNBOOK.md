# Portfolio Site — Launch Runbook

**Date:** 2026-08-18
**Audience:** you (the operator). This is the checklist to take the portfolio feature from
"works at `ryzionos.com/p/<slug>`" to "works at `<slug>.ryzionos.com` and studios' own domains".

The **code is already shipped** on `develop`/`testing`. Nothing here is a code change — it's DNS,
TLS, environment config, and prod DB migrations. Do these in order.

---

## 0. Ship the code to production

The portfolio work is on `develop` + `testing`. Merge to `main` however you normally do (you sync
`main` manually), and deploy. The feature is inert until the DB migrations (step 1) are applied,
so deploying first is safe.

---

## 1. Apply the pending migrations to the PROD database

All are idempotent. Apply in this order (they're only on dev right now):

| Migration | What it does |
|---|---|
| `20260817000000_dpdp_consent_and_rights.sql` | consent + data-rights tables (if not already on prod) |
| `20260819000000_referral_schema.sql` | referral tables |
| `20260820000000_referral_reward_cron.sql` | referral payout worker + pg_cron |
| `20260821000000_influencer_coupons.sql` | influencer coupons |
| `20260817…`→`20260818000000_security_rls_hardening.sql` | **the wedding_guests PII fix — do NOT skip** |
| `20260822000000_drop_dead_client_pin_column.sql` | drops the dead client_pin column |
| `20260823000000_portfolio_sites.sql` | **the portfolio table** |

Run each against prod (Supabase dashboard SQL editor for the environment, or the CLI linked to
prod). After `20260823000000`, confirm: `select count(*) from portfolio_sites;` returns `0` without
error.

> Before running anything on prod, re-confirm you're pointed at prod (`xypwpep…`), not dev. See
> your `supabase-project-refs` note.

---

## 2. Wildcard DNS — so `<slug>.ryzionos.com` resolves

In **Cloudflare → ryzionos.com → DNS**:

- Add a record: **CNAME** `*` → your app's deploy target (the same target `app.ryzionos.com`
  points at today — e.g. the Vercel/`cname.vercel-dns.com` or the app's hostname). **Proxied
  (orange cloud)** if your other app records are proxied; match what `app` uses.
- (Dev parity, optional) add `*` under `dev.ryzionos.com` the same way if you want
  `<slug>.dev.ryzionos.com` to work.

**Vercel side:** add `*.ryzionos.com` as a domain on the project (Vercel → Project → Domains →
add `*.ryzionos.com`). Vercel issues a wildcard cert automatically. Without this, subdomains hit
the app but get a cert error.

**Test:** once propagated (minutes), a published portfolio at slug `anjali` should load at
`https://anjali.ryzionos.com`. (You can prove the app-side works today with
`http://anjali.localhost:3001` in dev.)

---

## 3. Custom domains — Cloudflare for SaaS (studios' own domains)

This is what lets a studio point `theirstudio.com` at their portfolio with a valid cert.

1. **Cloudflare → SSL/TLS → Custom Hostnames** (Cloudflare for SaaS). Enable it. Set the
   **Fallback origin** to your app host (the thing `*.ryzionos.com` points at).
2. Cloudflare gives you a **CNAME target** for customers to point their domain at (looks like
   `<something>.cfargotunnel.com` or a SaaS fallback hostname / `customers.ryzionos.com`).
3. **Replace the placeholder** in the code: in `src/lib/portfolio.functions.ts`, `setCustomDomain`
   returns `cnameTarget: "cname.ryzionos.com"` — change that string to the real target from step 2
   (this is the only code edit in this whole runbook; ping me and I'll do it once you have the
   value). The editor shows this value to studios as the CNAME to add.
4. When a studio adds a custom domain in the editor, they:
   - add the **TXT** `_ryzion-verify.<domain>` = the token (proves ownership → our
     `verifyCustomDomain` checks it), and
   - add the **CNAME** `<domain>` → your Cloudflare SaaS target (routes traffic + gets a cert via
     Cloudflare custom hostnames).
5. Our `getPublicPortfolio` only serves a domain once `custom_domain_verified` is true, so an
   unverified domain never resolves to someone's portfolio.

> Custom hostnames on Cloudflare for SaaS may have a plan cost per hostname — check your plan
> before opening it to all studios.

---

## 4. Founder pricing go-live (unrelated to portfolio, but it's launch week)

The signup now honours the **real** offer state (the price mismatch fix). To show founder pricing
at launch: **Admin → Commerce → Promo Offer Banner** → set the offer **active** and a **future**
countdown end date, and Save. Both the pricing page and checkout will then quote founder prices
together. (Right now the offer is expired, so signup correctly shows standard pricing.)

---

## 5. Post-deploy smoke checks

- [ ] `ryzionos.com/p/<a-published-slug>` renders the portfolio, images load, download works.
- [ ] `<slug>.ryzionos.com` renders the same (after step 2).
- [ ] Bare `ryzionos.com` still shows the marketing site (not a portfolio).
- [ ] A studio can open `/app/portfolio`, set an address (availability check works), add a
      gallery, publish, and preview.
- [ ] `wedding_guests` is locked: an anonymous read of that table returns 401 (the security fix).
- [ ] Signup quote == the amount actually charged (founder fix).

---

## 6. Nice-to-haves after launch (not blockers)

- Serve **webp** derivatives on the portfolio for speed (currently serves originals for
  reliability — gate on a trustworthy `webp_status`).
- Per-site **"downloads off"** / watermark toggle, if any studio wants it.
- Portfolio **analytics** (views), and a contact-form → CRM lead.
- A short security/`/code-review` pass over the new public-facing routes before opening custom
  domains widely.
