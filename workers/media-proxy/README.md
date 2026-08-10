# Ryzion media proxy

Serves **private** Backblaze B2 objects through Cloudflare at `cdn.ryzionos.com`.

```
guest → cdn.ryzionos.com/<objectKey>?exp=…&token=…  →  Worker  →  B2 (private bucket)
```

## Why it exists

Ryzion used to hand the browser a signed B2 URL. That works, but the bytes travel
browser → Backblaze directly, so:

- **egress is billed** — the Bandwidth Alliance only waives it when traffic goes _through_
  Cloudflare;
- **nothing caches** — an AWS SigV4 signature changes on every request, so every URL is a
  fresh cache key.

Putting a plain CNAME in front does not fix it: Cloudflare must rewrite the `Host` header for
B2 to route the request, and that invalidates the SigV4 signature. The Host Header override
is Enterprise-only. Measured against the live bucket:

| request                                        | result             |
| ---------------------------------------------- | ------------------ |
| signed over the B2 host, fetched at B2         | 200                |
| signed over `cdn.ryzionos.com`, replayed at B2 | 403                |
| `Host: cdn.ryzionos.com` sent to B2            | 400 `Bad hostname` |

The Worker sidesteps all of it. It signs the request to B2 itself, using B2's own hostname,
so the signature is correct by construction — and the B2 key never leaves Cloudflare.

## Access control

The browser gets a short-lived HMAC token instead of an AWS signature:

```
https://cdn.ryzionos.com/tenant/<org>/gallery/album/<id>/photo.jpg?exp=<unix>&token=<hex>
```

Signed over `objectKey + "\n" + exp` with `MEDIA_TOKEN_SECRET`, so a token minted for one
photo cannot be replayed against another and the expiry cannot be extended by editing the
query string. Implementation and tests: `src/lib/media-token.ts`, `src/tests/media-token.test.ts`.

The token is verified and then **stripped from the cache key**, so one object is fetched from
B2 once and every later guest is served from the edge. That is the whole reason this caches
where signed B2 URLs could not.

## What you must do in Cloudflare

1. **DNS** — `cdn.ryzionos.com` must exist and be **Proxied** (orange cloud). It already does.
   The record's target no longer matters, because the Worker builds the B2 URL itself and
   never forwards the incoming request; Cloudflare just needs a record to bind a route to.

2. **Create a read-only B2 application key.** Backblaze → B2 → Application Keys → Add a New
   Application Key. Scope it to the single bucket and grant **readFiles** only. This Worker
   never writes. Do not reuse the app's read-write key. The secret is shown once.

3. **Install and authenticate** — everything below runs from `workers/media-proxy/`:

   ```bash
   npm install
   npx wrangler login
   ```

   `wrangler login` opens a browser and asks you to authorise the CLI against your
   Cloudflare account. You do **not** create the Worker in the dashboard — `wrangler deploy`
   creates it. Clicking "Create Worker" there first just leaves an empty one to delete.

4. **Set the three secrets** (encrypted at rest, never in git):

   ```bash
   npx wrangler secret put B2_APPLICATION_KEY_ID
   npx wrangler secret put B2_APPLICATION_KEY
   npx wrangler secret put MEDIA_TOKEN_SECRET
   ```

   `MEDIA_TOKEN_SECRET` is one you invent — `openssl rand -hex 32` — and it must be **the
   same value** set on Vercel, or every media URL Ryzion mints will 403.

5. **Deploy:**

   ```bash
   npx wrangler deploy
   ```

   The route in `wrangler.toml` (`cdn.ryzionos.com/*`) binds on deploy. No Origin Rule, no
   Transform Rule, no Page Rule — delete the ones from earlier attempts if any were saved.

6. **Vercel** — set `MEDIA_TOKEN_SECRET` (same value) and `CLOUDFLARE_CDN_URL=https://cdn.ryzionos.com`.
   Leave `CLOUDFLARE_CDN_URL` unset until the check below passes.

## Verifying

```bash
# 403 — no token
curl -s -o /dev/null -w "%{http_code}\n" https://cdn.ryzionos.com/tenant/x/y.jpg

# 200 + x-ryzion-cache: MISS, then HIT on a repeat, with a real token
curl -sI "https://cdn.ryzionos.com/<key>?exp=<unix>&token=<hex>" | grep -i "x-ryzion-cache\|HTTP"
```

`wrangler tail` streams live logs while you test.

Validate config without deploying anything:

```bash
npx wrangler deploy --dry-run --outdir=/tmp/wdry
```

## Troubleshooting

**"Found both a user configuration file at wrangler.toml and a deploy configuration file
at ../../.wrangler/deploy/config.json"**

Building the main app locally without `VERCEL` set makes nitro fall back to its
`cloudflare-module` preset (see `vite.config.ts`), which writes `.wrangler/deploy/config.json`
and `.output/server/wrangler.json` at the repo root. Wrangler walks up the tree, finds that
file, and refuses to guess which config applies. Both are gitignored build artefacts and
deleting them is safe:

```bash
rm -rf ../../.wrangler ../../.output
```

It comes back every time someone runs `vite build` locally, so expect to do this again
rather than assuming the deploy is broken.

## Cost

| item                        | cost                                         |
| --------------------------- | -------------------------------------------- |
| B2 storage                  | ~₹662/TB/month                               |
| B2 egress via Cloudflare    | ₹0                                           |
| B2 class A/B/C transactions | ₹0                                           |
| Cloudflare bandwidth        | ₹0                                           |
| Workers                     | free ≤100K req/day, then ~₹476/month for 10M |

Note the ceiling is **requests, not gigabytes** — the Worker runs on cache hits too, so a
1,000-photo gallery viewed by 80 guests is ~80,000 invocations.

## Environments

`wrangler.toml` points at `ryzion-media-dev`. Production needs its own Worker (a separate
`name` and `B2_BUCKET`, e.g. via `wrangler.toml` environments) so a dev deploy can never
serve — or be pointed at — real customer galleries.
