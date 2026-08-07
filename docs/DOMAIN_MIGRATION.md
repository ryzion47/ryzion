# Domain migration — `ryzion.site` → `ryzionos.com` (brand: **Ryzion OS**)

> **Status: NOT STARTED.** Written 2026-08-07 as a handoff. Nothing below has been executed.
> `ryzionos.com` was bought on GoDaddy (registered 2026-08-07, expires 2027-08-07, auto-renew OFF).

---

## 0. Read this before starting

**Do not interleave this with payment testing.** Payments have never run in any environment, and
the FREE trial makes checkout the only way out of a locked workspace. If a payment fails during a
domain migration you will not know whether the cause is Razorpay, the webhook URL, the OAuth
redirect, or the code. Pick an order:

- **Recommended:** finish payment testing on ryzion-test first, on the current domain. Then migrate.
- **Alternative:** migrate fully, then test payments once on the new domain.

Either is fine. Doing both at once is not.

**Auto-renew is OFF on the new domain.** Turn it on before you build anything on it.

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

Two options for the new domain:

- **(a) Flatten the environment ladder.** Use `ryzionos.com` for prod, and separate one-level hosts
  for dev/test (e.g. `dev-login.ryzionos.com`, or a different domain entirely for dev). Everything
  stays proxied and covered by the free wildcard. **Recommended** — it removes the class of bug.
- **(b) Keep `*.dev.ryzionos.com`** and set every two-level record to **DNS only** with content
  `cname.vercel-dns.com`, exactly as documented. Free, but you lose Cloudflare's proxy on dev.

Whichever you pick, decide it _before_ creating records.

---

## 4. Order of operations

Run both domains in parallel; do not cut over in one step.

1. **Turn on auto-renew** for `ryzionos.com`.
2. Decide the subdomain shape (§3) and the env-var approach (§2).
3. Add `ryzionos.com` to Cloudflare; point GoDaddy's nameservers at Cloudflare.
4. Add the domains in Vercel (prod project first). Verify TLS with the `openssl s_client` check
   from `ENVIRONMENTS.md` **before** touching anything else.
5. Make the base domain configurable in code; set `VITE_BASE_DOMAIN` per Vercel environment.
6. Update the external surfaces in §1 — Supabase Auth redirect allowlist, Google OAuth origins,
   Razorpay webhook URL, Resend DKIM/SPF for the new domain.
7. Deploy to dev on the new domain. Walk signup → email confirm → login → onboarding end to end.
   Email confirmation is ON, so a broken redirect blocks the whole flow.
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

---

## 6. Where the project stood when this was written

Shipped to production on 2026-08-07 (`main` @ `6a00a7c5`), all three branches identical:

- FREE trial plan (14 days, 1 org / 1 member / 1 client / 1 event / 5 GB), enforced server-side
- Signup defaults to FREE; onboarding cut from 6 steps to 3
- Only photography (ready) / planner + videography (beta) are selectable
- Admin console no longer reports fabricated MRR, studios, uptime or worker counts

**Open items, highest first:**

1. **Payments have never run anywhere.** A trial started 2026-08-07 locks on **2026-08-21**.
2. `api.dev.ryzion.site` still proxied — the last of nine records not set to DNS only.
3. Production migration history unreconciled: 55 tracked rows vs 57 files. `supabase db push`
   against prod will misbehave until Step 4 of the RUNBOOK is run there. Needs the DB password.
4. `audit_events` cannot be cleared — `service_role` has no DELETE grant.
5. No component tests (no jsdom / testing-library), so multi-step UI needs a real browser.

Dev is reset to **3 superadmin accounts and zero tenant data**, all un-onboarded.
