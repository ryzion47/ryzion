import { maybeConvertHeicToJpeg } from "./heic-to-jpeg";

/** Longest side of an uploaded link cover. WhatsApp cards are ~800px; this leaves headroom. */
const MAX_SIDE = 1600;

/**
 * A cover photo the studio uploads, made light in the browser: an iPhone HEIC turned into JPEG,
 * then scaled to 1600px and saved as a JPEG of a few hundred KB. A 20 MB camera file would sit
 * in storage for one small card, and the cover endpoint would have to pull all of it each time.
 */
export async function prepareCoverImage(
  picked: File,
): Promise<{ blob: Blob; width: number; height: number }> {
  const file = await maybeConvertHeicToJpeg(picked);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This browser can't read that photo. Try a JPEG or PNG.");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't prepare the photo. Please try again.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.85),
  );
  if (!blob) throw new Error("Couldn't prepare the photo. Please try again.");
  return { blob, width, height };
}
