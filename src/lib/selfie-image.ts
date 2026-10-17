/**
 * Browser helpers shared by the guest selfie-search pages (the event gallery link and the
 * invitation page). Both call unlockGuestPhotosBySelfie.
 */

/** Longest edge of the selfie we send. Plenty for face matching (the camera path uses 640). */
const SELFIE_MAX_EDGE = 1024;

/**
 * Shrink a picked photo to a small JPEG data URL before it leaves the phone.
 *
 * Sending the original file as base64 turned a 4–8 MB phone photo into a 6–11 MB request, and
 * Vercel rejects any request body over 4.5 MB with "Request Entity Too Large" before the server
 * fn runs. A 1024px JPEG is ~100–300 KB and matches just as well. createImageBitmap honours EXIF
 * rotation, so sideways phone photos come out upright.
 */
export async function downscaleSelfie(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, SELFIE_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no 2d canvas context");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    bitmap.close();
  }
}

/**
 * One matched photo from a selfie search. `viewUrl` is the full-resolution original and is only
 * for download; grids show `thumbUrl` (~400px) and lightboxes `previewUrl` (~1600px), so opening
 * the results doesn't pull every 10 MB original onto the guest's phone.
 */
export type MatchedGuestPhoto = {
  assetId: string;
  similarity: number;
  viewUrl: string;
  thumbUrl: string | null;
  previewUrl: string | null;
};
