# BACKBLAZE_SETUP

## Buckets

| Env         | Bucket        | Type    |
| ----------- | ------------- | ------- |
| Development | `ryzion-dev`  | Private |
| Testing     | `ryzion-test` | Private |
| Production  | `ryzion-prod` | Private |

Create at Backblaze → **B2 Cloud Storage → Buckets → Create Bucket** (Private, default encryption, S3-compatible endpoint enabled).

## Application key

1. Backblaze → **App Keys → Add a New Application Key**.
2. Name: `ryzion-<env>-server`.
3. Access: **only the bucket** for that environment.
4. Capabilities: `listBuckets`, `listFiles`, `readFiles`, `writeFiles`, `deleteFiles`.
5. Capture `keyID` and `applicationKey` (shown once).

## Vercel env

```
STORAGE_PROVIDER=b2
BACKBLAZE_BUCKET=ryzion-dev            # or ryzion-test / ryzion-prod
BACKBLAZE_ENDPOINT=https://s3.us-west-004.backblazeb2.com
BACKBLAZE_REGION=us-west-004
BACKBLAZE_KEY_ID=...
BACKBLAZE_APPLICATION_KEY=...
```

## Object key layout

Enforced by `makeObjectKey()` in `src/lib/storage-b2.server.ts`:

```
org/{orgId}/events/{eventId}/gallery/{filename}
org/{orgId}/events/{eventId}/contracts/{filename}
org/{orgId}/avatars/{filename}
org/{orgId}/exports/{filename}
```

## Signed URLs

- All GET/PUT go through server functions that call `signGetB2` / `signPutB2`.
- **TTL cap: 15 minutes** (enforced in the adapter).
- Bucket stays private forever.

## CDN in front of B2

Cloudflare → **Rules → Cache Rules**: cache-everything for `bucket.<endpoint>/*` with edge TTL 30 days (private-signed URLs already carry `X-Amz-Expires`).

## Migration from Supabase Storage

Rows in `storage_assets` already store `path` (the object key). To migrate:

1. Set `STORAGE_PROVIDER=b2` in one env at a time.
2. Run a one-off copy job (`supabase.storage.download` → `signPutB2`) preserving `path`.
3. Leave Supabase copies in place for 30 days as rollback insurance.
