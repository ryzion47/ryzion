/**
 * Whether a stored file is a photo the gallery can show (or will once its preview is generated).
 * A browser often uploads camera RAW with an empty or vendor mime, so the name counts too.
 * Anything else (a notes.txt, a PDF) is a stray file: it gets a file tile, not a "Processing"
 * spinner that never ends (QA 25 Dec, ISSUE-071).
 */
const PHOTO_EXT =
  /\.(jpe?g|png|webp|gif|avif|heic|heif|tiff?|bmp|cr2|cr3|nef|nrw|arw|sr2|srf|raf|orf|rw2|pef|dng|srw|x3f|raw|3fr|dcr|k25|kdc|mrw|erf|mef|iiq)$/i;

export function isPhotoFile(mime: string | null | undefined, name: string | null | undefined) {
  if (mime && /^image\//i.test(mime)) return true;
  return !!name && PHOTO_EXT.test(name);
}

/** "notes.txt" → "TXT", for the stray-file tile. */
export function fileExtLabel(name: string | null | undefined): string {
  const m = /\.([a-z0-9]{1,5})$/i.exec(name ?? "");
  return m ? m[1]!.toUpperCase() : "FILE";
}
