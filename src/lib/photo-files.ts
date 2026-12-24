/**
 * Which files belong in a photo folder. The pickers say `accept="image/*"`, but drag-and-drop and
 * the picker's "All files" option ignore that, and a notes.txt used to upload, sit on
 * "Processing" forever, count as a photo and show the couple a broken tile
 * (QA 24 Dec, ISSUE-007/011/025).
 */
const PHOTO_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "avif",
  "heic",
  "heif",
  "tif",
  "tiff",
  "bmp",
]);

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** True for a photo by MIME type or, when the browser gives none (some HEIC), by extension. */
export function isPhotoFile(file: { name: string; type?: string }): boolean {
  const type = (file.type || "").toLowerCase();
  if (type.startsWith("image/")) return true;
  if (type && type !== "application/octet-stream") return false;
  return PHOTO_EXTENSIONS.has(fileExtension(file.name));
}

/** Server-side check on the declared upload: an image MIME type or a known photo extension. */
export function isPhotoUpload(filename: string, contentType: string): boolean {
  return isPhotoFile({ name: filename, type: contentType });
}
