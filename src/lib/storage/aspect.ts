/**
 * A photo's display shape (width ÷ height), for laying galleries out in true proportions instead
 * of cropping every photo to a square.
 *
 * The thumbnail pipeline records each derivative's size after honouring EXIF rotation (see
 * derivatives.server.ts), so a portrait camera file reads as portrait here. The asset's own
 * width/height columns are a fallback (browser uploads don't fill them). Unknown → null, and the
 * gallery measures the image once it loads.
 */
type Sized = { width?: unknown; height?: unknown } | string | null | undefined;

function ratioOf(entry: Sized): number | null {
  if (!entry || typeof entry === "string") return null;
  const w = Number(entry.width);
  const h = Number(entry.height);
  return w > 0 && h > 0 ? Math.round((w / h) * 1000) / 1000 : null;
}

export function aspectRatioOf(asset: {
  derivatives?: unknown;
  width?: number | null;
  height?: number | null;
}): number | null {
  const d = (asset.derivatives ?? {}) as Record<string, Sized>;
  return ratioOf(d.thumb) ?? ratioOf(d.webp) ?? ratioOf(d.avif) ?? ratioOf(asset);
}
