/** The columns signVariantUrls needs for each photo. */
export type VariantSignable = {
  id: string;
  path: string;
  derivatives: unknown;
  bytes: number | null;
  mime: string | null;
};

export type VariantRequest = { id: string; variant: "original" | "thumb" | "webp" | "avif" };

/**
 * Signed URLs for studio gallery tiles and covers (signAssetUrls, and the covers that come back
 * with the Gallery front page). Signing is a local presign, with no network call per photo.
 *
 * A real derivative is already small, so it's served directly with no CDN resize (that would bill
 * a transformation for nothing). With no derivative yet the fallback is the ORIGINAL, allowed only
 * through a CDN downscale (`width`) and only when that's safe and cheap: a format Cloudflare can
 * decode (not camera RAW or TIFF, which come back untouched) and a file small enough not to stall
 * the browser. A 100 MB RAW fails both, so it gets no URL and the page shows "Processing…" until
 * the thumbnail generator has made a real one. That is what stopped big RAWs freezing the tab.
 */
export async function signVariantUrls(
  rows: VariantSignable[],
  items: VariantRequest[],
  { ttl, width }: { ttl: number; width?: number },
): Promise<Record<string, string>> {
  const { resolveVariantPath, canInlineOriginal } = await import("../../storage/provider");
  const { getStorageProvider } = await import("../../storage/storage.service");
  const provider = await getStorageProvider();
  const byId = new Map(rows.map((r) => [r.id, r]));

  const urls: Record<string, string> = {};
  await Promise.all(
    items.map(async (item) => {
      const asset = byId.get(item.id);
      if (!asset) return;
      const objectPath = resolveVariantPath(asset.path, asset.derivatives, item.variant);
      if (objectPath !== asset.path) {
        const signed = await provider.signGet(objectPath, ttl);
        if (signed.url) urls[item.id] = signed.url;
        return;
      }
      if (!width || !canInlineOriginal(asset.mime, asset.bytes)) return; // → "Processing…"
      const signed = await provider.signGet(objectPath, ttl, { width });
      if (signed.url) urls[item.id] = signed.url;
    }),
  );
  return urls;
}
