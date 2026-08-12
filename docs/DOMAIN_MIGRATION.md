# Domain migration — `ryzion.site` → `ryzionos.com` (brand: **Ryzion OS**)

> **Status: IN PROGRESS.** Written 2026-08-07 as a handoff; revised 2026-08-08.
>
> | §4 step                             | State                                                   |
> | ----------------------------------- | ------------------------------------------------------- |
> | 1. Auto-renew on GoDaddy            | **not done** — still OFF                                |
> | 2. Decide the shape                 | done — option (c), see §3                               |
> | 3. Cloudflare zone + nameservers    | done — 20 records, DNSSEC cleared first                 |
> | 4. Vercel domains                   | done — 14/14 serving, three projects                    |
> | 5. Base domain configurable in code | done — `c7cc59d4`                                       |
> | 6. External surfaces                | **partial** — Supabase + Razorpay done; Resend not done |
> | 7. Cut dev over                     | done, verified 2026-08-08                               |
> | 8. Cut test, then prod              | test done; **prod not started**                         |
> | 9-10. 301s, docs                    | **not started**                                         |
>
> **All three environments are live on `ryzionos.com`.** dev and test each serve a single
> path-routed host; production keeps the subdomain shape (`app.`, `login.`, …). Each verified
> against its own Supabase project, with no `ryzion.site` links leaking into any page.
>
> **`ryzion.site` still serves everything** — apex, `login.`, `app.`, `invitation.`, `client.` all
> return 200. Both domains run in parallel, which is the intended state and the reason nothing
> broke. Step 9 (301s) is what ends that, and there is no pressure to do it.
>
> `ryzionos.com` registered 2026-08-07, expires 2027-08-07, **auto-renew ON**.

---

## 0. Read this before starting

**The payment prerequisite is done.** This section used to say payments had never run and must
be settled before migrating. Both halves of that turned out to be wrong, and the work is
finished — see `git log` at `322d46ad` on `develop`.

Payments _had_ run: 13 test-mode payments on the Razorpay account, 11 captured, going back to
2026-08-04. What had never worked was everything after the capture. Three defects, all fixed and
verified by execution against dev on 2026-08-08:

- Any trial owner could `PATCH` their own `organizations` row to `plan: "STUDIO"` with
  `trial_ends_at: null` and get a 200 — a free top-tier upgrade with no payment, live in
  production since 2026-07-18.
- `updateSubscriptionPlan` upgraded the org and then threw, because
  `subscriptions`/`subscription_history`/`billing_ledgers` key `studio_id -> studios(id)` and
  ordinary signup never created a `studios` row. Money captured, plan granted, error shown, no
  record written.
- The Razorpay signature binds `order_id|payment_id` and nothing else, so paying for
  CREATOR/monthly and claiming STUDIO/yearly validated cleanly.

**Migration `20260808000000_subscription_write_path.sql` is applied to all three environments**
as of 2026-08-08. Each verified the same way — 0 organizations missing a studios row, 0 residual
plan/trial_ends_at grants to `authenticated`, 0 columns stranded by the explicit GRANT, trigger
and subscriptions policy present. The plan-forgery hole above is closed everywhere.

Migration history afterwards: dev 58/58, **test 58/58 (fully reconciled)**, prod 56/58 — the prod
gap is the two 2026-08-07 migrations applied by hand before today, which is RUNBOOK Step 4 and is
smaller than the 55/57 the original handoff described.

**Still true, and it now cuts the other way:** do not interleave the remaining domain work with
payment work. But the reason has changed — the payment path is newly fixed and only proven on
dev, so a failure on test or prod after a domain move is ambiguous between the two.

**Auto-renew is ON** as of 2026-08-08. It was off for the first day of this work.

---

## 1. Why this is more than DNS

The domain is pinned in six places outside the repo. Missing any one produces a failure that looks
like an app bug:

| Surface                 | What breaks if missed                                       |
| ----------------------- | ----------------------------------------------------------- |
| Cloudflare DNS + TLS    | Dead hostnames. See the depth rule in `ENVIRONMENTS.md`.    |
| Vercel domains          | 404 / wrong project                                         |
| Supabase Auth redirects | OAuth and email-confirmation links bounce to the old domain |
| Razorpay webhook URL    | Payments succeed but the app never records them             |
| Email (Resend) DKIM/SPF | Confirmation and invite mail lands in spam or is rejected   |
| OAuth (Google) origins  | "redirect_uri_mismatch" on Google sign-in                   |

---

## 2. In-repo work

**46 occurrences** across 12 files hardcode `ryzion.site` / `ryzion.app` / `ryzion.dev`:

```
src/lib/domain.ts                              ← the important one
src/integrations/supabase/client.ts
src/routes/app.tsx
src/components/ryzion-app/{admin,builder,client-portal,invitation-views,
                           invites,settings,shell,welcome}.tsx
src/components/ryzion/hero.tsx
```

`src/lib/domain.ts` is the real work. `getBaseDomain()` currently hardcodes the environment ladder
and **falls back to `"ryzion.site"` for any unrecognised host**:

```ts
if (h.endsWith("ryzion.site")) {
  if (h.endsWith("dev.ryzion.site")) return "dev.ryzion.site";
  if (h.endsWith("test.ryzion.site")) return "test.ryzion.site";
  ...
}
return "ryzion.site";   // ← silent fallback
```

That fallback is why a half-migrated app will _appear_ to work while generating links back to the
old domain. **Make the base domain configurable** (env var, e.g. `VITE_BASE_DOMAIN`) rather than
swapping one hardcoded string for another — otherwise the next rename repeats all of this.

Do **not** just find-and-replace. `detectDomainContext()` matches on subdomain prefixes
(`login.`, `app.`, `studio.`, …); those stay the same and must not be touched.

`shouldUseSubdomains()` returns false for `.vercel.app` and localhost — keep that.

### Five surfaces the "46 occurrences in 12 files" count misses

Audited 2026-08-08. None of these are in the file list above, and the first cannot be solved
with an env var at all:

1. **`vercel.json`** hardcodes six hostnames: five host-matched redirect rules (`www.`, and the
   `/app`, `/invitations`, `/client` and auth-path fan-outs) plus `https://cdn.ryzion.site` in
   the CSP `img-src`. One file, shared by all three environments, and `VITE_*` does not reach
   it. Vercel's `has.host.value` accepts a regex with named capture groups, so each rule can
   match both domains and interpolate the captured domain into the destination — which is also
   what carries you through the parallel-run period.
2. **`getCookieDomain()`** in `src/integrations/supabase/client.ts` returns a hardcoded
   `.ryzion.site`. Its generic fallback below would produce the right answer for the new domain,
   but only by accident.
3. **`isValidRedirect()`** inside `performRoleBasedRedirect` (`src/lib/domain.ts`) gates on
   `hostname.endsWith("ryzion.site")`. That is the open-redirect allowlist. Miss it and every
   `redirectTo` pointing at the new domain is silently rejected, dropping users on the default
   route after login with no error.
4. **`VITE_ENABLE_SUBDOMAINS` does not currently work on the client.** `window.__ENV__` is read
   at `domain.ts:94` and **never written anywhere in the repo**, and `process.env.VITE_*` is not
   substituted into a Vite client bundle — so the flag only takes effect during SSR. If the
   dev/test plan in §3 relies on this flag, it has to read `import.meta.env` first.
5. **`sales@ryzion.site`** appears in two `mailto:` links in `src/components/ryzion-app/shell.tsx`,
   both on the trial-expired paywall. That mailbox is the _only_ exit from a suspended workspace
   (see §5), so it is revenue infrastructure, not a footer link.

The remaining display strings — `.ryzion.site` in `builder.tsx`, `ryzion.site/i/` in
`invites.tsx`, `ryzion.app/` in `invitation-views.tsx` and `admin.tsx`, `ryzion.app/dashboard` in
`hero.tsx` — are cosmetic and carry no routing. Route them through one helper so the next rename
is a single line. Note they say `ryzion.app`, a third domain that is not in this document's title.

### Brand rename ("Ryzion" → "Ryzion OS")

Separate concern from the domain, and safe to do independently. Check page `<title>`s, the sidebar
wordmark, `og:site_name`, email templates, and `docs/`. The product is already described as an
"Event Business Operating System", so "Ryzion OS" is consistent with existing copy.

---

## 3. DNS on the new domain — do not repeat the old mistake

`ryzion.site` lost half a day to this. **Cloudflare's free Universal SSL covers the apex and
exactly one subdomain level.** `login.ryzionos.com` is covered; `login.dev.ryzionos.com` is not,
and will fail with `ERR_SSL_VERSION_OR_CIPHER_MISMATCH`.

Full explanation, diagnosis commands and the fix: **`docs/ENVIRONMENTS.md` → "DNS & TLS — the
subdomain depth rule"**.

Three options for the new domain:

- **(a) `dev-login.ryzionos.com` — do not use as written.** This was the original recommendation
  and it breaks the app. `detectDomainContext()` routes on `h.startsWith("login.")`; `dev-login.`
  matches no prefix, so every dev hostname would resolve to the `marketing` context. Viable only
  if you also rewrite context detection to strip an environment prefix — which §2 explicitly
  tells you not to touch.
- **(b) Keep `*.dev.ryzionos.com`** and set every two-level record to **DNS only** with content
  `cname.vercel-dns.com`, exactly as documented. Free, proven (it is what dev runs on today), but
  you lose Cloudflare's proxy on dev.
- **(c) One host per non-prod environment, path-routed. Recommended.** `dev.ryzionos.com` and
  `test.ryzionos.com`, each a single hostname with subdomains switched off; prod keeps the
  subdomain shape on `ryzionos.com`. Everything is one level under the apex, so the free wildcard
  covers all of it, everything stays proxied, and `detectDomainContext` is untouched.

Option (c) needs no _routing_ work, because the app already behaves this way: routes are flat paths
(`app.settings.tsx` → `/app/settings`, `login.tsx`), `getDomainUrl()` collapses every context onto
the base host when `shouldUseSubdomains()` is false, and `performRoleBasedRedirect` falls through
to an internal `navigate()` in that case. **This is already how `testing.ryzion.site` behaves** —
`shouldUseSubdomains()` splits the host and returns `parts.length > 3`, which is false on the
three-label apex.

What it _does_ need is for `VITE_ENABLE_SUBDOMAINS` to actually work on the client, which today it
does not — see §2, item 4. Today the behaviour falls out of the hardcoded label-counting; once
that ladder is replaced by the env var, the flag becomes load-bearing.

The cost of (c), stated plainly: dev and test stop exercising subdomain routing, so a
subdomain-specific bug would first appear in prod. `app.localhost` still exercises it locally.

### Decided 2026-08-08: option (c)

Prod keeps subdomains; dev and test each become a single path-routed host. The code side of
this is done and behaviour-neutral (`c7cc59d4`) — it activates when the variables below are set.

**The prod hostname set is 12, not 9.** Swept on 2026-08-08: apex plus `www`, `login`, `app`,
`studio`, `client`, `invitation`, `event`, `api`, `docs`, `status`, `cdn` all resolve today and
all are Cloudflare-proxied. `cdn` is load-bearing — it is in the CSP `img-src`. Miss any of these
on the new domain and you get a dead link rather than an error.

**Cloudflare records on `ryzionos.com`** — 15 records, every one exactly one label under the
apex, so the free Universal SSL wildcard covers all of them and nothing needs grey-clouding:

| Name                                                                             | Type  | Content                | Proxy    |
| -------------------------------------------------------------------------------- | ----- | ---------------------- | -------- |
| `@`                                                                              | CNAME | `cname.vercel-dns.com` | Proxied  |
| `www`                                                                            | CNAME | `cname.vercel-dns.com` | Proxied  |
| `login` `app` `studio` `client` `invitation` `event` `api` `docs` `status` `cdn` | CNAME | `cname.vercel-dns.com` | Proxied  |
| `dev`                                                                            | CNAME | `cname.vercel-dns.com` | Proxied  |
| `test`                                                                           | CNAME | `cname.vercel-dns.com` | Proxied  |
| Resend DKIM / SPF / DMARC                                                        | —     | per Resend             | DNS only |

Mail records must stay **DNS only**; proxying them breaks email.

**There are three separate Vercel projects, not one project with branch environments.**
`docs/VERCEL_SETUP.md` says "`main` → Production, PR branches → Preview", which describes a
single-project setup and is wrong. Confirmed 2026-08-08: the `ryzion` project holds only the
production domains, and dev and test are their own projects.

That makes the variables simpler than previously written here. Each project has its own
Production environment, so these are plain variables — **no branch-scoped Preview values**:

| Project      | Prod branch | Domain(s)               | `VITE_BASE_DOMAIN`  | `VITE_ENABLE_SUBDOMAINS` | `VITE_APP_ENV` |
| ------------ | ----------- | ----------------------- | ------------------- | ------------------------ | -------------- |
| `ryzion`     | `main`      | the 12 production hosts | `ryzionos.com`      | `true`                   | `production`   |
| dev project  | `develop`   | `dev.ryzionos.com`      | `dev.ryzionos.com`  | `false`                  | `development`  |
| test project | `testing`   | `test.ryzionos.com`     | `test.ryzionos.com` | `false`                  | `staging`      |

**Adding the apex adds `www` automatically.** Listing both in Vercel's Add Domains dialog fails
with "Domain overlaps another row after adding apex and www variants" — enter the apex only.

**Vercel points the apex at www by default. That is backwards here**, and combined with the
`www → apex` rule in `vercel.json` it produces an infinite redirect loop (both hosts 308 at each
other, browsers show ERR_TOO_MANY_REDIRECTS). The correct shape, matching `ryzion.site`: the
**apex serves Production** and **`www` redirects to the apex**. Fix it in Vercel's domain
settings, not in `vercel.json`, because the domain-level redirect fires first.

**What changes for dev.** It currently runs nine `*.dev.ryzion.site` hosts with subdomains on.
Under (c) it collapses to one host with contexts on paths — that is the point of the option, but
it is a real behaviour change for anyone used to `app.dev.…`. Test already behaves this way.

Whichever you pick, decide it _before_ creating records.

---

## 4. Order of operations

Run both domains in parallel; do not cut over in one step.

1. **Turn on auto-renew** for `ryzionos.com`.
2. Decide the subdomain shape (§3) and the env-var approach (§2).
3. Add `ryzionos.com` to Cloudflare; point GoDaddy's nameservers at Cloudflare.
4. Add the domains in Vercel (prod project first). Verify TLS with the `openssl s_client` check
   from `ENVIRONMENTS.md` **before** touching anything else.
5. Make the base domain configurable in code — including the five surfaces in §2 that the
   occurrence count misses — and **merge it with `VITE_BASE_DOMAIN` still set to `ryzion.site`
   everywhere.** That proves the refactor is behaviour-neutral before a single hostname moves. Then
   set the variable in each project's own environment (see the table in §3).
6. Update the external surfaces in §1 — Supabase Auth redirect allowlist, Google OAuth origins
   (probably a no-op, see §5), Razorpay webhook URL, Resend DKIM/SPF for the new domain.
7. Deploy to dev on the new domain. Walk signup → email confirm → login → onboarding end to end.
   Email confirmation is ON, so a broken redirect blocks the whole flow — and Supabase's own hourly
   email cap will stop you re-running signup more than a couple of times (see §6).
8. Repeat on test, then prod.
9. Keep `ryzion.site` alive with 301s to the new domain for at least a few months. Do **not**
   delete its DNS — published invitation sites and any shared links use it.
10. Only then update `docs/`, `README.md` and this file.

---

## 5. Watch out for

- **Published invitation sites** are served from slugs on the old domain. Migrating breaks live
  wedding links unless you redirect. Check `invitation_accounts.slug` usage before cutting over.
- **`subscription_limits`, `trial_ends_at` and plan gating are domain-independent** — no DB change
  is needed for this migration.
- **Supabase project refs do not change.** dev `bdjulmenjmdsngmqnwnn`, test `mdfpxvhwhrqbqnndyozw`,
  prod `xypwpeplpbzhsniowszk` (see `supabase/maintenance/RUNBOOK.md`).
- **Razorpay is live-keyed on production.** Changing the webhook URL there affects real payments.
- **Razorpay was migrated additively on 2026-08-08.** `https://ryzionos.com` was submitted as an
  _additional_ website (verified immediately, not the advertised 24-48h — the account was already
  verified against `ryzion.site`) and a _second_ webhook added at
  `https://ryzionos.com/api/public/webhooks/razorpay`. Both websites and both webhooks stay
  enabled for the parallel run; editing the approved entry instead would have reopened review.
  API keys are account-wide, so no key change was needed. The one silent failure mode is the
  webhook secret: if it does not match `RAZORPAY_WEBHOOK_SECRET` exactly, every delivery 400s and
  it shows up only in Razorpay's per-webhook delivery log.
- **A suspended workspace has no checkout.** Verified in the browser on 2026-08-08: when the trial
  expires the entire UI collapses to two controls — _Sign Out_ and _Request Plan Activation_, and
  the second is `mailto:sales@ryzion.site`. There is no way to pay your way out; you email sales.
  So that mailbox has to exist on the new domain **before** anything cuts over, and the earlier
  framing that "checkout is the only way out of a locked workspace" is the exact reverse of the
  truth.
- **The webhook is not on the studio-upgrade path.** `settings.tsx` opens the Razorpay modal (a JS
  overlay, no redirect URI) and calls `updateSubscriptionPlan` directly. The webhook at
  `/api/public/webhooks/razorpay` only writes `invitation_orders` / `invitation_accounts`. So the
  webhook URL change is a **B2C invitation** concern, not a studio-subscription one.
- **Google OAuth may need no change at all.** The OAuth callback is Supabase's
  `https://<ref>.supabase.co/auth/v1/callback`, which does not move. Confirm that is what is
  registered before spending time in the Google console.
- **Three separate Vercel projects**, one per environment — so each gets a plain Production
  variable and none of the branch-scoped Preview juggling this document originally described.
  `docs/VERCEL_SETUP.md` still describes the old single-project shape and needs correcting.

---

## 6. Where the project stands — 2026-08-08

Shipped to production 2026-08-07 (`main` @ `6a00a7c5`): FREE trial plan enforced server-side,
signup defaults to FREE, onboarding cut 6 steps to 3, only photography (ready) / planner +
videography (beta) selectable, admin console no longer reporting fabricated numbers.

`develop` is **two commits ahead of `main`**: `d8c6c3ac` (this document) and `322d46ad` (the
subscription write-path fix). **Neither is on `testing` or `main`.** 58 migration files.

Baselines: tsc 0, vitest 96/96, lint 0 errors / 541 warnings (`--max-warnings 541` — ratchet down,
never up).

**Open items, highest first:**

0. **The environment banner does not render.** `ENVIRONMENTS.md` specifies red for DEVELOPMENT,
   orange for STAGING, hidden for production, and `src/components/env-banner.tsx` exists — but the
   DOM on `test.ryzionos.com` contains no banner text, and dev and test are visually identical to
   production, green "Production Services Active" badge included. Likely `VITE_APP_ENV` is unset
   on the dev and test Vercel projects, so `getAppEnv()` defaults to `development`. This got worse
   with option (c): the three environments are now `dev.ryzionos.com`, `test.ryzionos.com` and
   `ryzionos.com` — near-identical strings with no visual differentiator, one of them holding real
   customer data. `VITE_APP_ENV` also gates the Razorpay live/test key check in
   `payments-guard.server.ts`, so this is not purely cosmetic.

1. **`20260808000000_subscription_write_path.sql` is applied to dev only.** It must reach an
   environment before `322d46ad` does — the code moves the post-payment writes to `service_role`
   and stops relying on user-scoped writes that the migration revokes. Migration first is also the
   safe order if you only do one: the old code then keeps failing exactly as it already does.
2. **A locked workspace still cannot self-serve a payment** — see §5. This is a product gap, not a
   bug, and it collides directly with this migration because the only exit is a `mailto:` on the
   old domain.
3. **Production migration history: 56 tracked vs 58 files** — the two 2026-08-07 migrations, which
   need RUNBOOK Step 4. dev and test are both 58/58, so prod is the only unreconciled environment. `supabase db push` against prod will misbehave until RUNBOOK
   Step 4 runs there; applying via the SQL editor does not write a history row. Needs the DB
   password.
4. **Two `testing` hostnames have no TLS certificate.** Swept 2026-08-08 —
   `login.testing.ryzion.site` and `status.testing.ryzion.site` resolve correctly to Vercel
   (DNS-only, `cname.vercel-dns.com`) but Vercel serves no cert, so they were never added as
   domains in the project. `cdn.testing.ryzion.site` has no DNS at all. The other seven contexts
   hold valid Let's Encrypt certs. This does not block work on the apex `testing.ryzion.site`,
   which is path-routed (see §3), but `login.` is the one that will bite whoever enters via
   `app.testing.`. Also: **`test.ryzion.site` does not exist** — the staging host is
   `testing.ryzion.site`. `domain.ts` carries dead ladder branches for both.
5. **Same-user order replay** produces duplicate `subscription_history` and `billing_ledgers`
   rows. Cross-user replay is blocked; this one is data quality. Needs the Razorpay order id
   stored on those tables with a uniqueness constraint.
6. `api.dev.ryzion.site` still proxied — last of nine records not set to DNS only. If you take
   §3 option (c) this record stops mattering; do not spend time on it before deciding.
7. No component tests (no jsdom / testing-library), so multi-step UI needs a real browser.

**Environment notes for whoever picks this up:**

- **Dev is not reset.** It holds 8 profiles, 4 organizations, 4 `studios` rows (backfilled by the
  migration), 3 superadmins, 3 admins, 1 client. The trial that locks **2026-08-21** is org
  `1 Studio` **in dev**, not production.
- **Supabase's own email rate limit blocks UI signup on dev** (`over_email_send_rate_limit`),
  because email confirmation is on. `DISABLE_RATE_LIMIT=true` in `.env` is the app's limiter and
  does not touch it. Resets hourly; the admin API (`email_confirm: true`) bypasses it entirely.
- `src/scripts/` and `TODOS.md` are gitignored — `git add -f` if you need to commit them.
- `05-REBUILD-from-scratch.sql` is generated: `node src/scripts/build_rebuild_sql.mjs`.
