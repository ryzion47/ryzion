# Ryzion media proxy — end-to-end runbook

Serves **private** Backblaze B2 objects through Cloudflare at `cdn.ryzionos.com`.

```
guest → cdn.ryzionos.com/<objectKey>?exp=…&token=…  →  Worker  →  B2 (private bucket)
```

---

## 1. Why bother

Without this, Ryzion hands the browser a signed B2 URL and the guest downloads **straight from
Backblaze**. Backblaze bills egress at **$0.01/GB (~₹0.95/GB)** once you exceed 3× your stored
volume — so a studio whose clients download galleries repeatedly starts paying for downloads.

Routed through Cloudflare, that egress is **free, permanently**, under the Backblaze–Cloudflare
Bandwidth Alliance. Storage becomes your only Backblaze cost.

**A plain CNAME cannot do this.** Cloudflare must rewrite the `Host` header for B2 to route the
request, and that invalidates the AWS SigV4 signature — and the Host Header override is
Enterprise-only. Measured against the live bucket:

| request                                        | result             |
| ---------------------------------------------- | ------------------ |
| signed over the B2 host, fetched at B2         | 200                |
| signed over `cdn.ryzionos.com`, replayed at B2 | 403                |
| `Host: cdn.ryzionos.com` sent to B2            | 400 `Bad hostname` |

The Worker sidesteps it: it signs the request to B2 itself, using B2's own hostname, so the
signature is correct by construction and the B2 key never leaves Cloudflare.

**When it is NOT worth doing:** below a few hundred GB stored, the free 3× allowance covers
everything and this buys nothing. It is future-proofing.

---

## 2. What you need first

Two Backblaze keys per environment. They do different jobs and must not be shared:

| Key name                 | Bucket             | Access             | Used by                         |
| ------------------------ | ------------------ | ------------------ | ------------------------------- |
| `Ryzion-Dev`             | `ryzion-media-dev` | **Read and Write** | the app — uploads, deletes      |
| `Ryzion-Media-Proxy-Dev` | `ryzion-media-dev` | **Read Only**      | the Worker — serving bytes only |

Create both at Backblaze → B2 → Application Keys → **Add a New Application Key**.
Leave _Duration_ blank (a duration silently expires the key) and _Allow List All Bucket Names_
unchecked. **Each `applicationKey` is shown once.**

Deleting the app key breaks uploads and galleries immediately — it is what `.env` and Vercel use.

---

## 3. Where every secret lives, and why

This is the part that causes confusion. Your password manager holds the master copy of
everything. The other columns are **runtime** copies — each process can only read from its own.

| Secret                   | Password manager | `.env` (local)     | Vercel  | Cloudflare Worker |
| ------------------------ | ---------------- | ------------------ | ------- | ----------------- |
| `BACKBLAZE_KEY_ID` + key | master copy      | only for local dev | **yes** | no                |
| Proxy key ID + key       | master copy      | no                 | no      | **yes**           |
| `MEDIA_TOKEN_SECRET`     | master copy      | only for local dev | **yes** | **yes**           |

- **`.env` is optional.** It is read only when you run the app on your own machine
  (`npm run dev`). If you test on `dev.ryzionos.com`, Vercel's variables are what matter.
- **Vercel** is how the deployed app reads config. Without it the app cannot reach B2 or mint
  media tokens.
- **Cloudflare** is how the Worker reads config. It never reads `.env` or Vercel.
- `MEDIA_TOKEN_SECRET` must be **identical** in Vercel and Cloudflare — the app signs with it,
  the Worker verifies with it. A mismatch is a 403 on every image.

---

## 4. Deploy, step by step

Everything runs from `workers/media-proxy/`.

```bash
cd workers/media-proxy
npm install
```

**1. Authenticate.** `--browser=false` prints the URL so you can open it in a private window
(useful when your default browser is signed into a different Cloudflare account):

```bash
npx wrangler login --browser=false
```

**2. Confirm the account** owns `ryzionos.com`:

```bash
npx wrangler whoami
```

**3. Set the three secrets.** The word after `secret put` is the **name** — type it literally.
The value is entered at the prompt, never on the command line:

```bash
npx wrangler secret put B2_APPLICATION_KEY_ID     # proxy key's keyID
npx wrangler secret put B2_APPLICATION_KEY        # proxy key's applicationKey
npx wrangler secret put MEDIA_TOKEN_SECRET        # openssl rand -hex 32
```

To avoid paste errors entirely, pipe from a file instead — this is also the CI pattern:

```bash
umask 077 && printf '%s' 'THE_VALUE' > /tmp/s
npx wrangler secret put MEDIA_TOKEN_SECRET < /tmp/s
rm -f /tmp/s
```

**4. Verify the names** — exactly these three, nothing else:

```bash
npx wrangler secret list
```

**5. Deploy.** This creates the Worker and binds the route; there is nothing to click in the
Cloudflare dashboard:

```bash
npx wrangler deploy
```

**6. Wait ~30 seconds.** Secret and route changes take that long to reach every edge machine.
Requests during that window return a mix of old and new behaviour — retry before debugging.

**7. Set the same `MEDIA_TOKEN_SECRET` in Vercel** (`ryzion-dev` → Environment Variables,
marked Sensitive), then `CLOUDFLARE_CDN_URL=https://cdn.ryzionos.com`.

---

## 5. Verify

One command, from `workers/media-proxy/`. Needs no Backblaze credentials — it exercises the
same path a guest's browser takes, so a pass means real traffic works:

```bash
npm run verify
```

To also test a real object end to end, pass its key (from `storage_assets.path`):

```bash
npm run verify -- 'tenant/<org>/gallery/album/<album>/photo.jpg'
```

A healthy run:

```
  PASS  Worker is serving the route  — HTTP 403
  PASS  rejects requests with no token
  PASS  CORS present on errors
  PASS  answers CORS preflight  — HTTP 204
  PASS  rejects a forged token  — HTTP 403
  PASS  serves the object  — HTTP 200, 163548 bytes
  PASS  byte count is stable across requests
  PASS  edge cache serves repeats  — HIT → HIT → HIT
```

`HIT` on repeats is the one worth watching: it proves the token is stripped from the cache key,
so one object is fetched from B2 once no matter how many guests view it.

Live request logs while you click around the app:

```bash
npx wrangler tail
```

### In the browser

Open a gallery, DevTools → Network, filter `cdn.ryzionos.com`. Every image should be **200**
with `exp` and `token` in the query. If they are on `s3.…backblazeb2.com` instead, the app is
not routing through the Worker — check `CLOUDFLARE_CDN_URL` is set on Vercel and redeployed.

---

## 6. Troubleshooting

| Symptom                                  | Cause                                                             |
| ---------------------------------------- | ----------------------------------------------------------------- |
| `Required Worker name missing`           | Wrong directory — run from `workers/media-proxy/`                 |
| `403 Forbidden` on a valid-looking URL   | `MEDIA_TOKEN_SECRET` differs between Vercel/`.env` and Cloudflare |
| `403 Link expired`                       | No token, or `exp` in the past                                    |
| `503 Media proxy is not configured`      | A secret is missing or misnamed                                   |
| Alternating 200/403 right after a change | Propagation — wait 30s                                            |
| `Found both a user configuration file…`  | `rm -rf ../../.wrangler ../../.output` — nitro build artefacts    |

Building the app locally without `VERCEL` set makes nitro write `.wrangler/deploy/config.json`
at the repo root; wrangler finds it and refuses to guess which config applies. It comes back
after every local `vite build`.

---

## 7. Cost

| item                        | cost                                          |
| --------------------------- | --------------------------------------------- |
| B2 storage                  | ~₹662/TB/month — **the only guaranteed cost** |
| B2 egress via Cloudflare    | ₹0                                            |
| B2 class A/B/C transactions | ₹0                                            |
| Cloudflare bandwidth        | ₹0                                            |
| Workers                     | free ≤100K req/day, then ~₹476/month for 10M  |

The ceiling is **requests, not gigabytes** — the Worker runs on every request, cache hit or not.

---

## 8. Production later

Production is a **separate Backblaze account**, so it needs its own Worker with its own
secrets — same Cloudflare account is fine. Add a `[env.production]` block to `wrangler.toml`
with its own `name`, `B2_BUCKET` and route, then `wrangler deploy --env production`. A dev key
must never be able to reach the production bucket.
