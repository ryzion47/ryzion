/** The columns signClientPhotos needs to produce a photo's thumb/preview/original URLs. */
export type SignableAsset = {
  id: string;
  path: string;
  mime: string | null;
  bytes: number | null;
  derivatives: unknown;
};

/** Signed URLs for one photo. Each is null when it can't be signed or isn't safe to show. */
export type SignedClientPhoto = {
  id: string;
  /** Full original. Download only; never put in an <img> (a camera RAW can be 100 MB). */
  url: string | null;
  /** Small grid thumbnail; null while there's no safe one yet ("Processing" tile). */
  thumbUrl: string | null;
  /** Screen-sized preview for the lightbox / compare view; null when only a raw original exists. */
  previewUrl: string | null;
  hasThumb: boolean;
};

/** How long a client-photo URL stays valid, in seconds. The page re-signs before this runs out. */
export const CLIENT_PHOTO_URL_TTL = 900;

/**
 * Sign a page of gallery photos for a client: the PIN portal (getClientAlbumPhotos) and the
 * logged-in client's photo selection (getSelectionPhotoUrls). Each photo gets a small THUMB (grid),
 * a screen-sized PREVIEW (lightbox) and the full ORIGINAL `url` (download only). Signing only the
 * photos actually scrolled into view is what keeps a thousand-photo wedding loading instantly;
 * the whole album is never signed at once.
 */
export async function signClientPhotos(
  rows: SignableAsset[],
  opts: {
    /**
     * Sign the full original too. Off for the PIN portal's grid, which gets originals only from
     * getClientDownloadUrls (the studio's download switch and the zero-egress check live there).
     */
    includeOriginal?: boolean;
  } = {},
): Promise<SignedClientPhoto[]> {
  const includeOriginal = opts.includeOriginal ?? true;
  const { resolveVariantPath, canCdnResize } = await import("../../storage/provider");
  const { getStorageProvider } = await import("../../storage/storage.service");
  const provider = await getStorageProvider();
  const ttl = CLIENT_PHOTO_URL_TTL;

  return Promise.all(
    rows.map(async (a) => {
      let url: string | null = null;
      let thumbUrl: string | null = null;
      let previewUrl: string | null = null;
      let hasThumb = false;
      if (includeOriginal) {
        try {
          url = (await provider.signGet(a.path, ttl)).url;
        } catch {
          /* ignore — tile renders its placeholder */
        }
      }
      // Whether the original may be pulled on the fly via a CDN downscale when no derivative exists
      // yet. Gated on FORMAT only (not byte size) to match the studio grid: a `width=`-resized URL
      // only ever hands the browser the small image, so a 20–40 MB wedding JPEG resizes fine. Camera
      // RAW/TIFF/HEIC aren't CDN-resizable, so they stay a "Processing…" placeholder — never the raw
      // original in an <img>. A 12 MB cap here is what made large JPEGs blank in the client portal
      // while the studio showed them.
      const inlineable = canCdnResize(a.mime);
      try {
        const thumbPath = resolveVariantPath(a.path, a.derivatives, "thumb");
        hasThumb = thumbPath !== a.path;
        if (hasThumb) {
          thumbUrl = (await provider.signGet(thumbPath, ttl)).url;
        } else if (inlineable) {
          // 400 must stay on the media proxy's ALLOWED_WIDTHS allowlist.
          thumbUrl = (await provider.signGet(a.path, ttl, { width: 400 })).url;
        }
      } catch {
        thumbUrl = null;
      }
      try {
        // Prefer the PRE-GENERATED 1800px webp derivative (served directly: no cold CDN transform,
        // no transformation cost). Fall back to a CDN-downscaled original only when safe to inline.
        const webpPath = resolveVariantPath(a.path, a.derivatives, "webp");
        if (webpPath !== a.path) {
          previewUrl = (await provider.signGet(webpPath, ttl)).url;
        } else if (inlineable) {
          previewUrl = (await provider.signGet(a.path, ttl, { width: 1600 })).url;
        }
      } catch {
        previewUrl = null;
      }
      return { id: a.id, url, thumbUrl, previewUrl, hasThumb };
    }),
  );
}
