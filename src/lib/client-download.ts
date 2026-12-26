/**
 * Client-portal photo downloads, browser side (studio request, 26 Dec).
 *
 * Every byte comes through the Cloudflare media Worker (getClientDownloadUrls only signs Worker
 * URLs), so nothing here costs B2 egress. What this file handles is the browser:
 *  - one photo: fetched, then handed to the phone's share sheet ("Save to Photos") or saved as a
 *    file with its original name. A plain <a download> can't do it: browsers ignore `download` on
 *    another origin's URL and just open the image;
 *  - a folder: a ZIP built in the browser (zip-download.ts). Chrome/Edge stream it to disk, so any
 *    size works; other browsers hold it in memory, so it is split into parts that fit.
 */

const MB = 1024 * 1024;

/** Size assumed for a photo whose byte count isn't known: a typical camera JPEG. */
export const UNKNOWN_PHOTO_BYTES = 25 * MB;

/** Largest ZIP part when the archive has to be held in memory: phones, then desktops. */
export const ZIP_PART_BYTES_TOUCH = 500 * MB;
export const ZIP_PART_BYTES_DESKTOP = 2048 * MB;

/** Split items into consecutive parts of at most `maxBytes` each (a bigger photo gets its own). */
export function planZipParts<T extends { bytes?: number | null }>(
  items: T[],
  maxBytes: number,
): T[][] {
  const parts: T[][] = [];
  let current: T[] = [];
  let size = 0;
  for (const item of items) {
    const b = item.bytes && item.bytes > 0 ? item.bytes : UNKNOWN_PHOTO_BYTES;
    if (current.length > 0 && size + b > maxBytes) {
      parts.push(current);
      current = [];
      size = 0;
    }
    current.push(item);
    size += b;
  }
  if (current.length > 0) parts.push(current);
  return parts;
}

/** Total size of a set of photos, counting unknown sizes as a typical photo. */
export function totalBytes(items: { bytes?: number | null }[]): number {
  return items.reduce((n, i) => n + (i.bytes && i.bytes > 0 ? i.bytes : UNKNOWN_PHOTO_BYTES), 0);
}

/** "840 MB", "2.4 GB". */
export function formatSize(bytes: number): string {
  if (bytes >= 1024 * MB) return `${(bytes / (1024 * MB)).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / MB))} MB`;
}

/** True when the browser can stream a ZIP straight to disk (Chrome/Edge desktop). */
export function canStreamZip(): boolean {
  return (
    typeof (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker === "function"
  );
}

/** A phone or tablet: no hover, coarse pointer. */
export function isTouchDevice(): boolean {
  try {
    return window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  } catch {
    return false;
  }
}

/** The largest ZIP part this browser can build safely; Infinity when it streams to disk. */
export function zipPartLimit(): number {
  if (canStreamZip()) return Number.POSITIVE_INFINITY;
  return isTouchDevice() ? ZIP_PART_BYTES_TOUCH : ZIP_PART_BYTES_DESKTOP;
}

/**
 * Hands out a fresh download URL per photo, signing in batches (one server call per 60 photos
 * rather than one per photo). A URL is handed out once: a second request for the same photo means
 * the first attempt failed (expired link, dropped connection), so it is re-signed. URLs older than
 * `maxAgeMs` are re-signed too, so a ZIP that runs past the link lifetime keeps going.
 */
export function createUrlBatcher(
  ids: string[],
  signBatch: (ids: string[]) => Promise<Record<string, string>>,
  opts: { batchSize?: number; maxAgeMs?: number; now?: () => number } = {},
): (id: string) => Promise<string | null> {
  const batchSize = opts.batchSize ?? 60;
  const maxAgeMs = opts.maxAgeMs ?? 10 * 60 * 1000;
  const now = opts.now ?? Date.now;
  const cache = new Map<string, { url: string; at: number }>();
  const handedOut = new Set<string>();
  let pending: Promise<void> | null = null;

  const signFrom = async (id: string) => {
    const start = Math.max(0, ids.indexOf(id));
    const batch = ids.slice(start, start + batchSize);
    if (!batch.includes(id)) batch.unshift(id);
    const urls = await signBatch(batch);
    const at = now();
    for (const b of batch) {
      const url = urls[b];
      if (url) cache.set(b, { url, at });
      else cache.delete(b);
      handedOut.delete(b);
    }
  };

  return async (id: string) => {
    const hit = cache.get(id);
    const fresh = hit && !handedOut.has(id) && now() - hit.at < maxAgeMs;
    if (!fresh) {
      // Concurrent ZIP fetches share one signing call rather than each starting their own.
      while (pending) await pending;
      const again = cache.get(id);
      if (!(again && !handedOut.has(id) && now() - again.at < maxAgeMs)) {
        pending = signFrom(id).finally(() => {
          pending = null;
        });
        await pending;
      }
    }
    const entry = cache.get(id);
    if (!entry) return null;
    handedOut.add(id);
    return entry.url;
  };
}

/** Fetch one photo's bytes, reporting progress (0–1) when the size is known. */
export async function fetchPhoto(
  url: string,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const res = await fetch(url, signal ? { signal } : undefined);
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);
  const total = Number(res.headers.get("content-length")) || 0;
  const type = res.headers.get("content-type") || "image/jpeg";
  if (!total || !onProgress) return new Blob([await res.arrayBuffer()], { type });
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onProgress(Math.min(1, received / total));
  }
  return new Blob(chunks as BlobPart[], { type });
}

/** Save a Blob as a file with this name (the browser's normal download). */
export function saveBlobAsFile(blob: Blob, name: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

export type SaveOutcome = "shared" | "saved" | "cancelled" | "needs-tap";

/**
 * Save one photo. On a phone the share sheet comes first, because its "Save Image" puts the photo
 * in the camera roll (a plain download lands in Files/Downloads). Browsers only open the share
 * sheet straight from a tap, so after a long download it can refuse: "needs-tap" tells the caller
 * to offer a Save button, whose tap calls this again with `fromTap`.
 */
export async function savePhoto(
  blob: Blob,
  name: string,
  opts: { fromTap?: boolean } = {},
): Promise<SaveOutcome> {
  if (isTouchDevice()) {
    const file = new File([blob], name, { type: blob.type || "image/jpeg" });
    const nav = navigator as Navigator & {
      canShare?: (data: { files: File[] }) => boolean;
    };
    if (nav.canShare?.({ files: [file] }) && typeof nav.share === "function") {
      try {
        await nav.share({ files: [file] } as ShareData);
        return "shared";
      } catch (err) {
        const errName = (err as { name?: string })?.name;
        if (errName === "AbortError") return "cancelled";
        if (errName === "NotAllowedError" && !opts.fromTap) return "needs-tap";
        // Anything else: fall through to a plain download.
      }
    }
  }
  saveBlobAsFile(blob, name);
  return "saved";
}
