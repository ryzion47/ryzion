# Environments

> Consolidates the earlier `/ENVIRONMENTS.md` promotion runbook. Kept here as the canonical copy.

## Overview

| Env               | Purpose                                 | `VITE_APP_ENV` | Razorpay     | Data          |
| ----------------- | --------------------------------------- | -------------- | ------------ | ------------- |
| Development       | Daily building, breaking changes, seeds | `development`  | `rzp_test_*` | Throwaway     |
| Testing / Staging | Beta testers, QA, dry-runs              | `staging`      | `rzp_test_*` | Test personas |
| Production        | Real customers                          | `production`   | `rzp_live_*` | Real          |

Each environment project owns its **own** database, auth users, storage buckets, secrets. Nothing is shared.

## Env Banner

Fixed banner at top of app:

- **Red** = DEVELOPMENT
- **Orange** = STAGING
- **Hidden** = PRODUCTION

Body top-padding auto-set by `src/components/env-banner.tsx`.

## Differences

| Concern       | Dev          | Staging | Prod        |
| ------------- | ------------ | ------- | ----------- |
| Backups       | none         | none    | daily       |
| Email confirm | off          | on      | on          |
| Seed endpoint | on           | on      | **refuses** |
| Razorpay      | test         | test    | live        |
| AI limits     | unrestricted | soft    | per-plan    |

## Secrets per env

Set separately per project via `add_secret`. See `DEPLOYMENT.md` matrix.

## Storage

- Dev: `ryzion-media` in dev Supabase.
- Staging: `ryzion-media` in staging Supabase.
- Prod: `ryzion-media` in prod Supabase.

Zero cross-env sharing.

## Database

Each env has its own Postgres. Migrations replayed in filename order when promoting.

## Authentication

Each env has its own `auth.users`. Users never carry across.

## Deployment

Publish per-project. Custom domain per env:

- Dev: `dev.ryzion.app` (optional)
- Staging: `staging.ryzion.app`
- Prod: `app.ryzion.app`

## Promotion workflow

```
build in DEV  →  remix code to STAGING  →  replay migrations  →  QA  →  remix to PROD  →  replay migrations
```

Only code + schema promote. Never data.

## DNS & TLS — the subdomain depth rule

**Cloudflare's free Universal SSL certificate covers `ryzion.site` and `*.ryzion.site`, and a
wildcard matches exactly one label.** So `login.ryzion.site` is covered and
`login.dev.ryzion.site` is not.

Any hostname two levels under the apex — every `*.dev.ryzion.site`, and any future
`*.test.ryzion.site` — has **no certificate at Cloudflare's edge**. If the record is proxied
(orange cloud), Cloudflare terminates TLS, finds no cert, and aborts the handshake. The browser
reports:

```
ERR_SSL_VERSION_OR_CIPHER_MISMATCH
"<host> uses an unsupported protocol"
```

That message is misleading. Nothing is wrong with the protocol, the cipher, the app, or Vercel.
There is simply no certificate for that name.

### Diagnosing it

```bash
# A working single-level host: cert covers ryzion.site + *.ryzion.site
echo | openssl s_client -servername login.ryzion.site \
      -connect login.ryzion.site:443 2>/dev/null \
  | openssl x509 -noout -subject -ext subjectAltName

# A broken two-level host: handshake failure, "no peer certificate available"
echo | openssl s_client -servername login.dev.ryzion.site \
      -connect login.dev.ryzion.site:443
```

Check who is answering — Cloudflare edge IPs are `104.21.*` / `172.67.*`, Vercel's are
`76.76.21.*` / `66.33.60.*`:

```bash
dig @1.1.1.1 +short login.dev.ryzion.site A
```

### Fixing it

For every hostname two or more levels under the apex, **both** of these are required. Either one
alone leaves it broken:

| Field            | Set to                                     |
| ---------------- | ------------------------------------------ |
| **Content**      | `cname.vercel-dns.com` (not `ryzion.site`) |
| **Proxy status** | **DNS only** (grey cloud), not Proxied     |

Why both: a grey-clouded record that still CNAMEs to `ryzion.site` resolves through the _proxied_
apex, so the lookup returns Cloudflare IPs anyway. And an orange-clouded record still terminates
at Cloudflare regardless of its target. Only the pair sends the connection to Vercel, which then
issues a per-hostname Let's Encrypt certificate with no depth limit.

Vercel's **"Proxy Detected"** badge is not an error — it reports that Cloudflare sits in front.
Pressing **Refresh** there while the cloud is orange does nothing: Vercel cannot complete the ACME
challenge because the connection never reaches it.

The trade-off: grey-clouding removes Cloudflare's WAF, caching and DDoS shielding for those
hostnames, and exposes the origin. Acceptable for dev. If you need the proxy in front of a
multi-level host, the only alternative is Cloudflare **Advanced Certificate Manager** (~$10/mo),
which issues certs for `*.dev.ryzion.site`.

### Verifying the fix

DNS caches for the old record's TTL (~5 min), so `curl` may keep hitting Cloudflare after the
change. Resolve directly to Vercel to see the truth immediately:

```bash
echo | openssl s_client -servername login.dev.ryzion.site \
      -connect 76.76.21.123:443 2>/dev/null \
  | openssl x509 -noout -subject -issuer
# expect: subject=CN=login.dev.ryzion.site, issuer=Let's Encrypt
```

In the browser, clear Chrome's cache at `chrome://net-internals/#dns` → _Clear host cache_.

### Applies to

Fixed on all `*.dev.ryzion.site` hosts on 2026-08-07. **Production is unaffected** — `app.` and
`login.ryzion.site` are one level deep and covered by the wildcard. The same trap fires the moment
anyone adds a two-level hostname under `ryzion.site`, or sets up `*.test.ryzion.site`.

Leave single-level records proxied, and leave the `dkim` CNAMEs and MX records on **DNS only** —
email breaks if those are proxied.

## Sanity check before flipping to prod

See checklist in `DEPLOYMENT.md`.
