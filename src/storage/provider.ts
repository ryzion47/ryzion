/**
 * StorageProvider — the ONLY interface business logic depends on.
 *
 * Implementations live in sibling files (`backblaze.provider.ts`, and any
 * future R2 / Wasabi / MinIO drop-in). Feature code (galleries, invoices,
 * builder, CRM attachments) MUST use `getStorageProvider()` from
 * `storage.service.ts` — never import a concrete provider directly.
 *
 * Every method that mints a URL clamps its TTL to 15 minutes (900 s).
 * That's a security invariant, not a knob: signed URLs are bearer tokens
 * and any longer window widens the blast radius of a leaked link.
 */

/** Canonical object-key layout for a tenant asset. */
export type ObjectKeyParts = {
  tenantId: string;
  studioId?: string;
  module: string; // e.g. "gallery", "invoices", "builder", "invitations"
  entity?: string; // e.g. "event", "invoice", "site"
  entityId?: string;
  filename: string;
};

export type SignedUrl = {
  url: string;
  method: "GET" | "PUT";
  expiresAt: string; // ISO
  ttlSeconds: number;
};

export type UploadCompletion = {
  etag?: string;
  size?: number;
  contentType?: string;
};

export type ObjectHead = {
  size: number;
  contentType?: string;
  etag?: string;
  lastModified?: string;
};

export interface StorageProvider {
  /** Provider identifier, used in audit logs. */
  readonly id: "b2" | "supabase" | "r2" | "s3";

  /** Public identifier of the backing bucket. */
  readonly bucket: string;

  /**
   * Signed URL for the client to fetch an object directly.
   *
   * `opts.width`, when set, asks the delivery layer to serve a downscaled copy at that pixel
   * width — used so a gallery grid pulls ~400px tiles instead of multi-megabyte originals.
   * It is honoured only on the CDN-backed path (the Cloudflare media proxy) and ignored by
   * providers that hand back a raw signed object URL, since appending an unsigned param to an
   * AWS SigV4 URL would invalidate its signature.
   */
  signGet(objectKey: string, ttlSeconds?: number, opts?: { width?: number }): Promise<SignedUrl>;

  /**
   * True only when signGet hands out URLs on the Cloudflare media Worker, so the bytes travel
   * B2 → Cloudflare (free under the Bandwidth Alliance) rather than straight out of the bucket
   * (billed egress past the free allowance). Client downloads are refused unless this is true.
   * Providers without a CDN path leave it out, which counts as false.
   */
  deliversViaCdn?(): boolean;

  /** Signed URL for the client to upload an object directly. */
  signPut(objectKey: string, contentType: string, ttlSeconds?: number): Promise<SignedUrl>;

  /**
   * Server-side upload of bytes we already hold in memory — used for artifacts the server
   * generates itself (PDFs, exports), where there is no browser to hand a signed URL to.
   * Returns the stored byte length.
   */
  putObject(objectKey: string, body: Uint8Array, contentType: string): Promise<number>;

  /** Delete an object. 404s are treated as success (idempotent). */
  delete(objectKey: string): Promise<void>;

  /** Metadata probe — used by the finalize step to record size/etag/content-type. */
  head(objectKey: string): Promise<ObjectHead | null>;
}

/** Cap for signed-URL TTL, in seconds. Do not raise. */
export const MAX_SIGNED_URL_TTL = 900;

/** Build the canonical object key. Enforces safe filename + tenant scoping. */
export function buildObjectKey(parts: ObjectKeyParts): string {
  if (!parts.tenantId) throw new Error("tenantId required");
  if (!parts.module) throw new Error("module required");
  if (!parts.filename) throw new Error("filename required");
  const safe = parts.filename.replace(/[^\w.-]/g, "_").slice(0, 200);
  const segments: string[] = ["tenant", parts.tenantId];
  if (parts.studioId) segments.push("studio", parts.studioId);
  segments.push(parts.module);
  if (parts.entity && parts.entityId) segments.push(parts.entity, parts.entityId);
  segments.push(safe);
  return segments.join("/");
}

/** One derivative as recorded by the worker in `storage_assets.derivatives`. */
export type DerivativeEntry = {
  path: string;
  bytes?: number;
  width?: number;
  height?: number;
  contentType?: string;
};

/**
 * Pick the object key to serve for a requested variant.
 *
 * Falls back to the original whenever the derivative has not been rendered yet, so a gallery
 * shows a full-size image rather than a broken one while the queue catches up.
 *
 * Tolerates a bare path string as well as the record the worker writes. The readers in
 * gallery.functions and storage.functions both predated the worker and assumed the value was
 * the path itself; handing signGet an object would have produced a nonsense key, and the two
 * copies of that assumption were free to drift apart.
 */
export function resolveVariantPath(
  originalPath: string,
  derivatives: unknown,
  variant: string,
): string {
  if (variant === "original") return originalPath;
  const map = (derivatives ?? {}) as Record<string, string | DerivativeEntry | undefined>;
  const entry = map[variant];
  if (typeof entry === "string") return entry || originalPath;
  return entry?.path || originalPath;
}

/**
 * Largest ORIGINAL a gallery grid may pull straight from the bucket (through an on-the-fly CDN
 * resize) when no thumbnail derivative exists yet. Above this, surfaces show a "Processing…" tile
 * instead of downloading the original — a 100 MB camera RAW rendered into an <img> freezes the tab.
 * Ordinary camera JPEGs are a few MB, well under this, so they keep their fast on-the-fly path.
 */
export const MAX_INLINE_ORIGINAL_BYTES = 12 * 1024 * 1024;

/**
 * Whether it is safe to show an asset's ORIGINAL in a grid tile via an on-the-fly CDN resize.
 * True only when the format is one Cloudflare Image Resizing can actually decode (JPEG/PNG/WebP/
 * GIF/AVIF — NOT camera RAW or TIFF, which the proxy would just serve back untouched) AND the file
 * is small enough not to stall the browser. When false, the caller should omit the URL so the tile
 * shows a placeholder until a real thumbnail derivative is generated.
 */
export function canInlineOriginal(mime?: string | null, bytes?: number | null): boolean {
  const b = Number(bytes ?? 0);
  return canCdnResize(mime) && b > 0 && b <= MAX_INLINE_ORIGINAL_BYTES;
}

/**
 * Whether Cloudflare Image Resizing can downscale this format at all (JPEG/PNG/WebP/GIF/AVIF — NOT
 * camera RAW/TIFF/HEIC, which the proxy would serve back untouched). Unlike {@link canInlineOriginal}
 * this does NOT cap on byte size: a `width=`-resized URL only ever hands the browser the small
 * downscaled image (the CDN fetches the big original once, server-side, and caches it), so a 20–40 MB
 * wedding JPEG is fine to resize even though it's too big to hand to an <img> whole. The studio grid
 * resizes originals this way with no size cap; the client portal must match it, or large JPEGs that
 * have no derivative yet show as blank "Processing" tiles only in the client portal.
 */
export function canCdnResize(mime?: string | null): boolean {
  return /^image\/(jpeg|jpg|png|webp|gif|avif)$/.test((mime ?? "").toLowerCase());
}
