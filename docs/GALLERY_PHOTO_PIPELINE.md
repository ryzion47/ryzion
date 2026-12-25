# Gallery Photo Pipeline — how photos load fast (and free)

How Ryzion serves wedding-scale galleries (hundreds–thousands of large photos)
without lag and without paying for bandwidth or image transforms. Written as a
reference: the architecture, the exact code paths, why each choice was made, and
a troubleshooting guide for when a gallery goes blank or slow.

Last updated: 2026-10-10.

---

## 1. The core principle

**A browser must never download the full-resolution original to show it in a grid.**

A single 12–100 MB photo in an `<img>` stalls the tab; a folder of them is
gigabytes per page view. Every fast gallery (Pixieset, ShootProof, SmugMug)
solves this the same way, and so do we:

| What the viewer sees | What is actually served                                                        | Size                                  |
| -------------------- | ------------------------------------------------------------------------------ | ------------------------------------- |
| Grid thumbnail       | `thumb` derivative (480px WebP) **or** a CDN-downscaled original (`width=400`) | ~15–60 KB                             |
| Lightbox / full view | `webp` derivative (1800px WebP) **or** CDN-downscaled original (`width=1600`)  | ~150–400 KB                           |
| "Download original"  | the real original file                                                         | 12–100 MB (only on an explicit click) |

The original is stored for **download only**. It is never the `src` of a grid or
lightbox image.

---

## 2. Where photos live and how they travel (all free)

```
  Upload  ──▶  Backblaze B2 (origin bucket, versioned)
                     │
                     │  Bandwidth Alliance = $0 egress B2 → Cloudflare
                     ▼
            Cloudflare media-proxy Worker  (cdn.ryzionos.com / cdn-dev.ryzionos.com)
                     │  $0 egress Cloudflare → viewer
                     ▼
                  Browser
```

- **Backblaze B2** holds the originals and the generated derivatives.
- **Cloudflare** sits in front via a CNAME to `s3.us-east-005.backblazeb2.com`
  (Proxied), one Worker per environment. See `CLOUDFLARE_SETUP.md`.
- **B2 → Cloudflare egress is free** (Bandwidth Alliance), and **Cloudflare →
  end-user egress is free**. So even a client downloading a 100 MB original costs
  us nothing in bandwidth. The only real cost is _storing_ the originals
  (~$6/TB/month on B2).

> **Why not Cloudflare R2?** R2 would **cost more**, not less — we'd lose the free
> B2↔Cloudflare egress. Stay on B2.

### Two ways a derivative URL is produced

1. **Pre-generated derivative (preferred, $0 transform cost):** the pipeline
   renders `thumb`/`webp` files once and stores them in B2. We serve them
   **directly** through Cloudflare. No per-image cost, ever.
2. **On-the-fly CDN resize (fallback):** when a derivative doesn't exist yet, we
   sign the _original_ with a `width=` hint (`400` or `1600`). Cloudflare Image
   Resizing fetches the original once (server-side), shrinks it, caches it, and
   hands the browser only the small image. This path **does** consume the
   Cloudflare Image Transformations quota (5,000 unique/month free, then
   ~$0.50/1,000), so it's a bridge until the pre-generated derivative lands.

`width=400` and `width=1600` must stay on the media proxy's `ALLOWED_WIDTHS`
allowlist (`{200,400,800,1200,1600}`) or the proxy serves the full original.

---

## 3. The derivative pipeline (how thumbnails get made)

Rendering uses **Sharp** (libvips), which cannot run in a Cloudflare Worker
(native module), so it runs on **Vercel**. Work is queued and drained off the
web-request path so it never causes a 524 (Cloudflare's 100s edge limit).

```
 finalizeUpload ──▶ enqueue_derivative_jobs ──▶ storage_pipeline_jobs (queue)
                                                      │
          Cloudflare Cron Trigger (every 2 min, FREE) │ POST /api/public/process-derivatives
                                                      ▼
                              drainDerivativeQueue  →  renderDerivative (Sharp, on Vercel)
                                                      ▼
                        thumb/webp/avif written to B2 + storage_assets.derivatives updated
```

Key files:

- **`src/lib/storage/derivatives.server.ts`** — `renderDerivative` (Sharp
  resize + encode), `drainDerivativeQueue` (claims a batch `FOR UPDATE SKIP
LOCKED`), and the specs:
  - `thumb`: 480px max edge, WebP q72 — the grid image, the one that matters most.
  - `webp`: 1800px max edge, WebP q80 — the lightbox image.
  - `avif`: 1800px max edge, q50 — optional alternative to webp.
  - `MAX_SOURCE_BYTES` — originals larger than this are skipped by the renderer.
- **`workers/derivative-cron/`** — the free Cloudflare Cron Worker that drains
  the queue on a schedule (`*/2 * * * *`). Not Cloudflare Queues (those need a
  paid plan). Tuning lives in its `wrangler.toml` (`DRAIN_LIMIT`,
  `DRAIN_ROUNDS`) and `README.md`.

Why a background cron instead of rendering on upload: Sharp takes ~9s per
derivative; doing it inline on the request would blow the 100s edge limit (524)
and starve other requests. The cron drains in small batches, so galleries never
go blank waiting on a render.

### HEIC note

iPhone HEICs tripped libheif's "Security limit exceeded" guard and failed to
decode. Fixed by passing `{ unlimited: true }` to Sharp in `renderDerivative`.
If old HEICs still show no thumbnail, their jobs ran out of retry attempts
_before_ the fix — reset those jobs so the cron reprocesses them.

### Backfill

Regenerate derivatives for existing photos via the drain endpoint
(`/api/public/process-derivatives`) or the studio's "Regenerate thumbnails"
button. The cron also steadily catches up on any backlog.

### Ghost uploads (blank tiles)

`requestUploadUrl` reserves the `storage_assets` row before the browser uploads.
If the upload never lands, the row stays with `etag` null and no object: a blank
tile that still counts against the studio's quota. `etag is null` alone is not
proof — `registerUploadedAsset` used to insert finished photos without one — so
`/api/public/cleanup-ghost-assets` HEADs every `etag`-null row older than 24h:
missing object → row and derivative objects deleted; object present → its etag is
filled in; HEAD error → left for the next run. Same bearer secret as the drain.

```bash
curl -s -H "Authorization: Bearer $CRON_SECRET" "https://<env-host>/api/public/cleanup-ghost-assets?dryRun=1&limit=50"
```

Drop `dryRun=1` to delete. Pass `&after=<nextCursor>` until `nextCursor` is null.

---

## 4. The client portal gallery (Pixieset-style, paginated)

Route: **`src/routes/client.$projectId.tsx`** (the PIN-gated page clients open,
e.g. `studio.ryzionos.com/client/<projectId>`). Server fns:
**`src/lib/projects.functions.ts`**.

This is the surface that must feel instant on a 1,000-photo wedding. It works
exactly like Pixieset's `loadphotos?size=8` streaming:

1. **Unlock → metadata only.** `getClientProjectDetails` returns _lightweight_
   photo metadata (id, album_id, starred, name, dimensions) with **no signed
   URLs**. Signing every URL up front is what made big albums load slowly and
   only half-fill. Returning just metadata makes the first paint instant at any
   album size.
2. **Scroll → sign one page at a time.** `getClientAlbumPhotos({ albumId,
offset, limit })` signs and returns `PAGE_SIZE` (24) photos. The grid renders
   a window of tiles and an IntersectionObserver sentinel (`rootMargin: 600px`)
   loads the next page as you approach it. Signed URLs are merged into a
   `signed` map keyed by asset id.
3. **Lightbox → load on demand.** Opening a photo ensures its page (and
   neighbours, for ←/→) is signed, shows the thumb instantly as a blurred
   placeholder, then fades in the 1800px preview. Neighbours are prefetched so
   next/prev is instant.

`signClientPhotos` is the helper that signs each photo's `thumbUrl`,
`previewUrl`, and (download-only) `url`, preferring a pre-generated derivative
and falling back to a CDN resize.

### Tile states (how to read the grid)

- **Image** — a signed thumbnail is ready.
- **Soft shimmer (no text)** — that photo's _page_ hasn't been fetched yet.
- **Spinner + "Processing"** — the page loaded, but this photo has no derivative
  yet _and_ its format isn't CDN-resizable (true RAW/TIFF/HEIC). It resolves
  once the derivative is generated.

---

## 5. The studio gallery (project Photos tab)

Route/component: **`src/components/ryzion-app/project-details.tsx`**, server fns in
**`src/lib/storage.functions.ts`** (`listGalleryAssets`, `signGalleryAssetUrls`).

The studio grid signs the `thumb` variant with `width=400` and **no byte-size
cap** — it CDN-downscales originals of any size. It loads up to 100 assets per
album with a small per-tile `LazyImage` that preloads ahead of the viewport.

> This is why the studio can show large JPEGs even when the client portal
> couldn't (see §7) — the two surfaces had different fallback rules. They're now
> aligned via `canCdnResize`.

---

## 6. Signing & variant resolution (the shared plumbing)

- **`src/storage/provider.ts`**
  - `resolveVariantPath(originalPath, derivatives, variant)` — picks the
    derivative's object key if it exists, else falls back to the original path.
  - `canCdnResize(mime)` — format-only check (JPEG/PNG/WebP/GIF/AVIF). Used to
    decide whether the on-the-fly resize fallback is allowed. Excludes
    RAW/TIFF/HEIC, which the CDN can't decode. **No byte cap** — a `width=`-resized
    URL only hands the browser the small image, so even a 20–40 MB JPEG is fine.
  - `canInlineOriginal(mime, bytes)` — stricter: `canCdnResize` **and** under
    `MAX_INLINE_ORIGINAL_BYTES` (12 MB). Used where handing a larger original to
    the path isn't desired.
- **`src/storage/backblaze.provider.ts`** — `signGet(path, ttl, { width })`
  produces the signed Cloudflare URL; `delete()` purges _all_ B2 versions by
  versionId so deleting a photo reclaims space immediately (see §8).

Signed URL TTL is 900s. Signing is a local HMAC (no network), but signing
_thousands_ at once is still work — which is exactly why the client portal signs
per page, not per album.

---

## 7. How photos link to folders (album_id vs entity_id)

A photo (`storage_assets` row) belongs to a folder (`gallery_albums`) via
**`album_id`**. New uploads set it:
`album_id = (entity === "album" ? entityId : null)` in
`finalizeUpload` (`src/lib/storage.functions.ts`).

Older uploads used a legacy **`entity_id`** link with `album_id` NULL. Both the
studio and client portal query by `album_id`, so a photo with only `entity_id`
set won't appear in a folder. If a folder was deleted without cascading these,
its photos become **orphans** — invisible but still taking up storage.

**Recovery:** recreate the folder (reusing the old album id so `entity_id`
matches) and set `album_id` on the orphaned assets. **Cleanup:** the orphan
endpoint scans both `album_id` and `entity_id` columns.

---

## 8. Storage hygiene (don't leak bytes)

- **Deleting a folder cascades.** `deleteAlbum` (`src/lib/gallery.functions.ts`)
  removes the album's photos — DB rows _and_ their B2 objects (including
  derivatives) — matching `.or(album_id.eq.X, entity_id.eq.X)`. Before this,
  deleting a folder left every file in the bucket, still counted against quota.
- **B2 is versioned.** A plain S3 delete on a versioned bucket only writes a
  "hide marker" and keeps the bytes. `backblaze.provider.ts delete()` lists
  versions and deletes each by versionId, so space is reclaimed **instantly**
  (no waiting on a lifecycle rule). A "keep only last version" lifecycle rule is
  a backstop.
- **Consequence:** deleting a folder/photo in prod is now **truly
  irreversible** — the bytes are gone from B2 right away.

---

## 9. Why it stays free

| Cost center            | How we avoid paying                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Bandwidth B2 → CDN     | Bandwidth Alliance = $0                                                                                              |
| Bandwidth CDN → viewer | Cloudflare egress = $0                                                                                               |
| Image transforms       | Pre-generated derivatives served directly = $0; only the _fallback_ resize touches the 5,000/mo free transform quota |
| Rendering compute      | Sharp on existing Vercel functions = $0 extra                                                                        |
| Queue / scheduler      | Cloudflare Cron Trigger (free plan), not paid Queues = $0                                                            |
| Storage                | The only real cost: ~$6/TB/month on B2 for originals                                                                 |

To keep storage in check, originals can be expired by a B2 lifecycle rule a set
time after delivery (clients still download during the window).

---

## 10. Troubleshooting

**Whole client-portal gallery is blank (tiles render but no images):**

- The signing endpoint is likely throwing. Check that every function
  `signClientPhotos`/`getClientAlbumPhotos` depends on is actually **committed and
  deployed** — a helper that exists only in uncommitted WIP resolves to
  `undefined` at runtime and throws on every call, emptying the `signed` map.
  Verify on the clean committed tree, not your working tree.
- Confirm the deploy for the relevant commit shows **Ready / Production** before
  judging a fix.

**Gallery goes blank only after scrolling / browsing a while:**

- Rate limiting. The PIN gate (`assertClientPin`) uses the `public_form` bucket
  (20/hour per project). It must only count **failed** PIN attempts, never
  successful paginated reads — otherwise a viewer scrolling a large album
  exhausts the budget and pages start returning "Too many attempts".

**Large JPEGs show "Processing" forever in one surface but not another:**

- A byte-size cap in the fallback path. Use `canCdnResize` (format-only), not
  `canInlineOriginal` (12 MB cap), for the on-the-fly resize — large JPEGs are
  safe to resize because the browser only receives the small output.

**iPhone (HEIC) photos never get thumbnails:**

- Ensure Sharp is called with `{ unlimited: true }` (libheif security limit),
  then reset the failed jobs so the cron reprocesses them.

**True camera RAW (.CR2/.NEF/.ARW) shows no thumbnail:**

- Sharp/libvips can't decode proprietary RAW, and neither can the CDN. The
  gallery needs a browser-viewable image: either upload JPEG exports for the
  gallery (keep RAW as a download archive), or extract the embedded JPEG preview
  from the RAW server-side. Until then those tiles stay "Processing".

---

## 11. File map (quick reference)

| Concern                                                   | File                                            |
| --------------------------------------------------------- | ----------------------------------------------- |
| Client portal page (grid + lightbox + pagination)         | `src/routes/client.$projectId.tsx`              |
| Client portal server fns (metadata + paged signing + PIN) | `src/lib/projects.functions.ts`                 |
| Studio Photos tab                                         | `src/components/ryzion-app/project-details.tsx` |
| Studio gallery server fns                                 | `src/lib/storage.functions.ts`                  |
| Album create/delete (+ cascade)                           | `src/lib/gallery.functions.ts`                  |
| Derivative rendering + queue drain                        | `src/lib/storage/derivatives.server.ts`         |
| Background cron worker                                    | `workers/derivative-cron/`                      |
| Signing, variant resolution, resize gates                 | `src/storage/provider.ts`                       |
| B2 provider (signGet, versioned delete)                   | `src/storage/backblaze.provider.ts`             |
| Lazy grid image component                                 | `src/components/ui/lazy-image.tsx`              |
| CDN / media proxy setup                                   | `CLOUDFLARE_SETUP.md`, `BACKBLAZE_SETUP.md`     |

</content>
