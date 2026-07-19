# Storage Architecture

## Current State

**Single provider**: Supabase Storage. Bucket `ryzion-media` (private). All uploads flow through the browser Supabase client using signed upload URLs minted server-side.

Multi-provider adapter (B2 / R2 / Bunny / DO Spaces / MinIO) is **planned** — schema and `organizations.storage_provider` column exist, but only the Supabase adapter is wired.

## Tables

| Table                   | Role                                                                                                                                                |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage_buckets`       | Bucket registry per org (name, provider, region, credentials-ref).                                                                                  |
| `storage_assets`        | Every logical file. Columns include `mime`, `size`, `tier` (hot/warm/cold), `thumb_status`, `webp_status`, `avif_status`, `checksum`, `object_key`. |
| `storage_pipeline_jobs` | Queue for derivative work (thumb, webp, avif).                                                                                                      |
| `storage_tier_rules`    | Age → tier lifecycle rules per org.                                                                                                                 |
| `storage_usage_daily`   | Daily byte roll-up per org for billing / analytics.                                                                                                 |

## Provider Abstraction (planned)

```
src/lib/storage/
  ├── providers/
  │   ├── supabase.ts     ← current
  │   ├── b2.ts           ← planned
  │   ├── r2.ts           ← planned
  │   ├── bunny.ts        ← planned
  │   ├── s3.ts           ← planned
  │   └── minio.ts        ← planned
  └── index.ts            ← selects adapter from organizations.storage_provider
```

Each adapter implements: `upload`, `download`, `signGet`, `signPut`, `delete`, `head`.

## File Upload Flow

```mermaid
sequenceDiagram
  participant U as Browser
  participant S as createServerFn: createUpload
  participant SB as Supabase Storage
  participant DB as Postgres
  U->>S: { filename, mime, size }
  S->>DB: insert storage_assets (pending)
  S->>SB: createSignedUploadUrl
  S-->>U: { assetId, signedUrl }
  U->>SB: PUT file
  U->>S: markUploaded(assetId)
  S->>DB: enqueue_derivative_jobs(assetId)
  DB-->>S: 3 job rows (thumb/webp/avif)
```

## Download / Signed URLs

- All reads go through server-fn `getSignedUrl(assetId)` which validates RLS then returns a Supabase signed GET URL.
- Default TTL currently 1 hour; **planned reduction to 15 minutes**.

## Image Processing

- Rows in `storage_pipeline_jobs` are marked `queued → running → ready | failed`.
- Actual encoder worker is **not yet deployed** — jobs land in the queue and are consumed by an external worker (planned). Frontend gracefully falls back to the original file until `webp_status = 'ready'`.

## Tiering

- `storage_tier_rules` describes age thresholds (e.g. `> 90 days → warm`, `> 365 days → cold`).
- Daily job (planned) moves objects across tiers and updates `storage_assets.tier`.
- Currently tiers are recorded but not physically enforced — placeholder for future adapters that support tier classes (B2, R2).

## Future Migration

Because file identity lives in `storage_assets` (not the bucket path), a provider swap is a background copy job that rewrites `object_key` while keeping `id` stable. No frontend or DB reference churn.
