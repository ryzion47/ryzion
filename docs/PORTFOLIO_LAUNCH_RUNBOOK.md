# Ryzion OS — Launch Runbook

**Date:** 2026-08-18 (updated 2026-08-24)
**Audience:** you (the operator). The full go-live checklist — portfolio sites, the pre-launch
coming-soon **waitlist**, transactional **email** (Resend), and **analytics**.

The **code is already shipped** on `develop`/`testing`. Almost nothing here is a code change — it's
DNS, TLS, environment config, prod DB migrations, and third-party dashboards. Do these in order.

> **Sections:** 0–6 are the portfolio + general launch. **A–E** (added 2026-08-24) cover the
> coming-soon waitlist, email, analytics, and where to find your signups.

---

## Branches & how to promote

The pipeline is **`develop → testing → main`**:

- `develop` → `dev.ryzionos.com` (auto-deploys on push)
- `testing` → `test.ryzionos.com` (project `ryzion-test`, `mdfpxvhwhrqbqnndyozw`)
- `main` → `ryzionos.com` **production** (project `xypwpeplpbzhsniowszk`)

Promote with `--no-ff` merge commits (`merge: develop into testing`, then `merge: testing into
main`). **Never merge `develop` straight into `main`.** Merging to `main` is a production deploy —
and env vars / DB migrations do **not** ride along, so do the config steps below on the prod
project **before** the merge.

---

## 0. Ship the code to production

The portfolio work is on `develop` + `testing`. Merge to `main` however you normally do (you sync
`main` manually), and deploy. The feature is inert until the DB migrations (step 1) are applied,
so deploying first is safe.

---

## 1. Apply the pending migrations to the PROD database

All are idempotent. Apply in this order (they're only on dev right now):

| Migration                                                                    | What it does                                                             |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `20260817000000_dpdp_consent_and_rights.sql`                                 | consent + data-rights tables (if not already on prod)                    |
| `20260819000000_referral_schema.sql`                                         | referral tables                                                          |
| `20260820000000_referral_reward_cron.sql`                                    | referral payout worker + pg_cron                                         |
| `20260821000000_influencer_coupons.sql`                                      | influencer coupons                                                       |
| `20260817…`→`20260818000000_security_rls_hardening.sql`                      | **the wedding_guests PII fix — do NOT skip**                             |
| `20260822000000_drop_dead_client_pin_column.sql`                             | drops the dead client_pin column                                         |
| `20260823000000_portfolio_sites.sql`                                         | **the portfolio table**                                                  |
| `20260824000000_document_pdfs.sql`                                           | invoice/quotation PDF storage                                            |
| `20260824000001_team_member_login.sql`                                       | staff logins                                                             |
| `20260825000000_staff_attendance_punch.sql`                                  | staff punch in/out                                                       |
| `20260825000001_staff_access_role.sql`                                       | per-staff access roles                                                   |
| `20260826000000_waitlist_signups.sql` + `20260826000001_waitlist_grants.sql` | **the waitlist table (needed for the coming-soon page — see section B)** |

Rule of thumb: apply **every migration `dev` has that prod doesn't, in filename order.** Run each
against prod (Supabase dashboard SQL editor, or the CLI relinked to prod). After
`20260823000000`, confirm `select count(*) from portfolio_sites;` returns `0`; after
`20260826*`, confirm `select count(*) from waitlist_signups;` returns `0` — both without error.

> The CLI is linked to **dev**; `supabase db push` applies to dev only. For prod, run the SQL in
> the prod project's dashboard, or `supabase link --project-ref xypwpep…` first (then relink back
> to dev afterward).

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

---

# Coming-soon waitlist, email & analytics (added 2026-08-24)

The plan: production shows the **Ryzion Waitlist** page and collects signups until launch day, then
you flip one flag to reveal the full app. Verified working end-to-end on `test.ryzionos.com`.

## A. Coming-soon waitlist — go-live

The page is gated by the env var **`VITE_COMING_SOON`**. When `"true"`, the bare marketing host at
`/` renders the waitlist instead of the full landing (published portfolios and the app/login
subdomains are unaffected).

1. Ensure the **waitlist migrations are applied to prod** (section 1 — `20260826000000` +
   `20260826000001`). Without the table, the form 500s.
2. On the **prod Vercel project**, set env var **`VITE_COMING_SOON` = `true`** (all environments the
   prod deploy uses).
3. Deploy (merge `testing → main`). `ryzionos.com` now shows the waitlist.
4. **Launch day:** set `VITE_COMING_SOON` to `false` (or delete it) and redeploy → the full site
   appears instantly, same domain.

> ⚠️ Order matters: set the flag (and apply the migration) **before** merging to `main`, or
> `ryzionos.com` would briefly expose the full app to the public.

## B. Transactional email — ZeptoMail (Zoho CPaaS)

Two independent email paths, both through **ZeptoMail** (paid from Zoho Wallet credits; 1 credit =
10,000 emails, credits expire after 6 months). Transactional mail only — waitlist-wide marketing
blasts belong in a marketing tool (Zoho Campaigns), not ZeptoMail.

**Address convention:** send from **`noreply@ryzionos.com`** (send-only) on every environment, and
keep **`hello@ryzionos.com`** as the human inbox. The code sets **`reply_to = hello@ryzionos.com`**
automatically, so replies land in your one real mailbox.

**One-time Zoho setup** (done): `ryzionos.com` verified in Zoho CPaaS → Email (DKIM TXT + bounce
CNAME in Cloudflare, **DNS only**). One Mail Agent per env — `ryzion-prod`, `ryzion-test`,
`ryzion-dev` — each associated with the domain and allowed to send as `noreply@ryzionos.com`
(Sender Address Restriction is on). Open/click tracking off. Never create an agent in sandbox mode
for an env that needs real mail — sandbox can't be turned off.

**B1. App email** (`src/lib/email.server.ts`, gated on `ZEPTOMAIL_API_KEY`):

1. Agent → **SMTP/API** → copy the **API key** (`Zoho-enczapikey …`).
2. On each Vercel env, set `ZEPTOMAIL_API_KEY` to that env's agent key. `EMAIL_FROM` is optional
   (defaults to `Ryzion OS <noreply@ryzionos.com>`).
3. Redeploy. Missing key = signup still works, just no email. While `ZEPTOMAIL_API_KEY` is unset,
   an existing `RESEND_API_KEY` is used as a fallback.

**B2. Auth emails** (OTP, password reset — Supabase sends these, _not_ the app). In **each**
Supabase project → **Authentication → SMTP Settings** → custom SMTP:

- Host `smtp.zeptomail.com`, Port `587`, Username `emailapikey`, Password = that agent's
  **SMTP password** (not the API key)
- Sender `noreply@ryzionos.com`, Sender name `Ryzion OS`
- Then do a real signup OTP + password reset on that env. Signup breaks if the OTP never arrives.

## C. Analytics — Vercel Web Analytics

Already wired in code (`<Analytics/>`, cookieless, first-party — no env var, no CSP change). Just
enable it per project: **Vercel → prod project → Analytics → Enable Web Analytics**. Pageviews flow
automatically; the `Signup` and `CTA Click` custom events appear under **Events**. (Hobby has a
monthly event cap; Pro raises it.)

## D. Where to get your waitlist signups

The `waitlist_signups` table is RLS-locked (server-writes only). View/export from the **Supabase
dashboard** of the relevant project — **test** signups in `ryzion-test`, **prod** signups in the
prod project. In **Table Editor → `waitlist_signups`**, or **SQL Editor → Export CSV**:

```sql
select email, source, created_at
from public.waitlist_signups
order by created_at desc;
```

Test and prod are separate databases, so the real launch list lives in the **prod** project.

## E. Waitlist smoke checks (prod)

- [ ] `ryzionos.com` shows the waitlist page (flag on), mark + fonts render correctly.
- [ ] Submitting an email shows the success state; the row appears in `waitlist_signups`.
- [ ] The confirmation email arrives (check spam first time) from `noreply@ryzionos.com`, and a
      reply to it reaches `hello@ryzionos.com`.
- [ ] Vercel Analytics registers a pageview and the `Signup` event.
- [ ] (Launch day) flag off → full marketing site + app load; a test signup/login works and a
      password-reset email arrives (B2).
