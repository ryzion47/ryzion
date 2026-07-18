# Backblaze B2 Setup

Backblaze B2 is Ryzion's production object store. It's S3-compatible, ~1/4
the price of S3, and free egress via Cloudflare (Bandwidth Alliance).

## 1. Create the bucket

1. Log into https://secure.backblaze.com/
2. **B2 Cloud Storage → Buckets → Create a Bucket**
   - Name: `ryzion-prod` (dev: `ryzion-dev`, staging: `ryzion-staging`)
   - Files in Bucket are: **Private**   ← required
   - Default Encryption: **SSE-B2**    ← recommended
   - Object Lock: off (unless compliance requires it)
3. Note the **Endpoint** shown in bucket details, e.g.
   `s3.us-west-004.backblazeb2.com`. The region is the middle segment:
   `us-west-004`.

## 2. Create an application key SCOPED to the bucket

**Never use the master account key.**

1. **App Keys → Add a New Application Key**
   - Name: `ryzion-prod-app`
   - Allow access to Bucket(s): **the one bucket you just made**
   - Type of Access: **Read and Write**
   - File name prefix: leave blank (the app enforces the tenant prefix)
   - Duration: no expiry (rotate manually every 90 days)
2. Copy the `keyID` and `applicationKey`. **This is the only time B2 shows
   the applicationKey.** Store it in your secret manager immediately.

## 3. Configure CORS (required for browser PUTs)

Backblaze CLI:

```bash
b2 update-bucket --corsRules '[
  {
    "corsRuleName": "ryzion-uploads",
    "allowedOrigins": ["https://app.ryzion.app", "https://ryzion.app"],
    "allowedOperations": ["s3_put", "s3_get", "s3_head"],
    "allowedHeaders": ["*"],
    "exposeHeaders": ["etag"],
    "maxAgeSeconds": 3600
  }
]' ryzion-prod allPrivate
```

Add your Vercel preview domain to `allowedOrigins` if you use previews to
test uploads (`https://*-<team>.vercel.app` isn't valid — list the exact
preview domain or use the production domain).

## 4. Set the env vars

Set these in Vercel (or your platform):

```
STORAGE_PROVIDER=b2
BACKBLAZE_BUCKET=ryzion-prod
BACKBLAZE_ENDPOINT=https://s3.us-west-004.backblazeb2.com
BACKBLAZE_REGION=us-west-004
BACKBLAZE_KEY_ID=<the keyID>
BACKBLAZE_APPLICATION_KEY=<the applicationKey>
```

Optional (Cloudflare in front):

```
BACKBLAZE_PUBLIC_URL=https://cdn.ryzion.app
```

## 5. Verify with a smoke test

```bash
curl -X POST https://app.ryzion.app/_serverFn/... \
  -H "Authorization: Bearer $LOVABLE_TEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"module":"gallery","filename":"smoke.txt","contentType":"text/plain"}'
```

Look for `provider: "b2"` in the response and a `uploadUrl` pointing at
`s3.<region>.backblazeb2.com`. Do the PUT, then call `finalizeUpload`.
Check the row in `storage_assets` and the entry in `storage_audit_events`.

## 6. Lifecycle rules (cost)

Recommended default in the B2 UI (Buckets → Lifecycle Settings):

- Keep only the last version of the file.
- Hide old versions after **1 day**.
- Delete hidden versions after **7 days**.

That prevents old versions accumulating storage cost. If you need
compliance-grade retention, use Object Lock instead.

## 7. Cost tracking

Read `storage_usage_by_org` for per-tenant bytes. Multiply by
$0.006/GB/month to estimate monthly storage cost. Egress via Cloudflare
Bandwidth Alliance is free.

## Rotate keys (every 90 days)

1. Create a new key with the same scope + permissions.
2. Update `BACKBLAZE_KEY_ID` and `BACKBLAZE_APPLICATION_KEY` in the
   platform. Redeploy.
3. Verify signed URLs work (smoke test above).
4. Delete the old key from **App Keys**.
