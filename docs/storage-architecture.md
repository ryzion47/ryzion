# Storage Architecture

Ryzion stores every user-uploaded asset in a **single tenant-scoped bucket**
behind the `StorageProvider` abstraction. Business code never talks to a
provider directly.

## Layers

```
Feature code (gallery, invoices, builder, CRM…)
        │
        ▼
src/lib/storage.functions.ts       ← server functions, RLS + rate limits
        │
        ▼
src/storage/storage.service.ts     ← getStorageProvider() – singleton
        │
        ▼
src/storage/provider.ts            ← StorageProvider interface
        │
        ▼
src/storage/backblaze.provider.ts  ← S3-compatible SigV4 driver (aws4fetch)
        │
        ▼
Backblaze B2 (S3-compatible endpoint)
```

Adding a new backend = one new `*.provider.ts` implementing `StorageProvider`

- a branch in `storage.service.ts`. No feature code changes.

## Object key layout

Every key is built with `buildObjectKey()`:

```
tenant/{tenantId}/[studio/{studioId}/]{module}/[{entity}/{entityId}/]{filename}
```

Examples:

```
tenant/8fc50ec.../gallery/event/bd5a825c.../cover.jpg
tenant/8fc50ec.../invoices/invoice/f848f773.../invoice-2026-001.pdf
tenant/8fc50ec.../builder/site/0cd430e7.../hero.webp
tenant/8fc50ec.../avatars/user/2577df80.../me.png
```

The tenant prefix is the authorization boundary at the storage layer, in
addition to Postgres RLS on `storage_assets`.

## Upload flow

```
Browser  ─────►  requestUploadUrl()
                     │  validate tenant + module
                     │  reserve storage_assets row (pending)
                     │  provider.signPut(objectKey, mime)       ← 15-min cap
                     ▼
                 { assetId, uploadUrl, expiresAt }
Browser  ─── PUT ──►  Backblaze directly
Browser  ─────►  finalizeUpload({ assetId, width, height, checksum })
                     │  provider.head(objectKey)  ← confirms bytes + etag
                     │  update storage_assets (bytes, etag, dimensions)
                     │  RPC enqueue_derivative_jobs (images only)
                     │  log storage_audit_events (action=upload)
                     ▼
                 { id, bytes, etag, mime }
```

If `finalizeUpload` returns 409, the client should retry the whole flow —
the signed URL likely expired before the client PUT finished.

## Read flow (signed download URL)

```
Browser  ─────►  issueSignedUrl({ assetId, variant })
                     │  RLS: only rows in caller's org are visible
                     │  provider.signGet(objectPath, ttl)   ← ≤ 15 min
                     │  audit event action=signed_url
                     ▼
                 { url, expiresAt, provider }
Browser  ─── GET ──►  Backblaze directly (or Cloudflare in front)
```

## Delete flow

```
deleteAsset({ assetId })
    │  RLS: caller must be able to SELECT the row
    │  provider.delete(objectKey)         ← storage backend first
    │  DELETE FROM storage_assets         ← DB row second
    │  audit event action=delete
```

Order matters: if the provider call fails we keep the DB row so we never
leak orphaned bytes at the storage backend. A background reconciler can
retry the delete without needing to guess the object key.

## Metadata columns (typed, not JSON)

```
storage_assets(
  id, organization_id, owner_id, path, bucket_id,
  module, entity, entity_id,          -- provenance
  original_name, mime, bytes, etag,   -- file identity
  width, height, duration_seconds,    -- media metadata
  tier, thumb_status, webp_status, avif_status,
  derivatives (jsonb),
  last_accessed_at, created_at, updated_at
)
```

Indexed on `(organization_id, module, entity, entity_id)` so any
per-entity listing (all gallery photos for event X) is one B-tree seek.

## Tenant usage rollup

`public.storage_usage_by_org` is a `security_invoker` view that aggregates
bytes, file count, and per-type counts per organization. It's the read
source for future storage plans (100 GB / 500 GB / 1 TB / Unlimited).

## Audit trail

`public.storage_audit_events` is append-only. Every server fn writes one
row per action (upload / delete / download / signed_url / pipeline /
retier). Failures don't block the caller — the log is best-effort so a
transient DB blip cannot mask a real upload.

## Security invariants

1. **Never** return storage credentials to the client.
2. **Signed URLs are capped at 15 minutes** in `provider.ts::MAX_SIGNED_URL_TTL`.
   Do not raise. Any caller that passes a larger `ttl` is silently clamped.
3. **RLS on `storage_assets`** enforces per-org isolation at the DB layer.
   The tenant prefix in the object key is a second line of defense.
4. **The B2 bucket must be PRIVATE.** Public buckets bypass the whole
   authorization chain.
5. **Rate limits** on `upload` and `signed_url` prevent enumeration and
   abuse (see `src/lib/rate-limit.server.ts`).

## Cloudflare in front of B2

Optional but recommended for public-ish surfaces (e.g. builder site
thumbnails). Configure a Cloudflare zone that proxies to the B2 origin,
set `Cache-Control: public, max-age=31536000, immutable` on derivatives,
and use content-hashed filenames so cache-busting is automatic. Signed
private URLs bypass the CDN.
