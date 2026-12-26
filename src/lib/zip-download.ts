import { Zip, ZipPassThrough } from "fflate";

/**
 * Download many files as one ZIP, built in the browser. Browser-only.
 *
 * The first version fetched every original one after another into memory, then zipped the lot
 * (a second full copy) before anything was saved, with a spinner and no progress. A normal
 * selection of 20–30 MB camera JPEGs takes minutes on a cold CDN (~1 MB/s per file from the
 * storage origin), so it looked broken; a large one could run the tab out of memory; and a
 * missing original went into the archive as a broken file. This version:
 *  - streams the archive to disk when the browser can (Chrome/Edge "Save as"), otherwise collects
 *    it as Blob parts without a second in-memory copy;
 *  - fetches a few files at a time (the CDN pulls them from storage in parallel) while writing
 *    them to the archive in order, so memory stays at a few files whatever the selection size;
 *  - reports progress and skips files that can't be fetched, naming them afterwards.
 * Files are stored, not re-compressed: photos are already compressed.
 */

export type ZipSource = {
  /** File name inside the archive. Duplicates get " (2)", " (3)"… */
  name: string;
  /** A fresh, short-lived URL for the file (signed on demand so long downloads don't expire). */
  getUrl: () => Promise<string | null | undefined>;
};

export type ZipProgress = {
  /** Files finished (saved or skipped). */
  done: number;
  total: number;
  /** Bytes downloaded so far. */
  bytes: number;
};

export type ZipResult =
  | { status: "saved"; saved: number; skipped: string[] }
  | { status: "cancelled" }
  | { status: "empty"; skipped: string[] };

/** How many files are fetched at once. Enough to overlap origin latency, few enough for memory. */
const CONCURRENCY = 3;

type SaveFilePicker = (opts: {
  suggestedName?: string;
  types?: { description: string; accept: Record<string, string[]> }[];
}) => Promise<{ createWritable: () => Promise<WritableLike> }>;
type WritableLike = {
  write: (data: Uint8Array) => Promise<void>;
  close: () => Promise<void>;
  abort: () => Promise<void>;
};

function uniqueNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((raw) => {
    // A "/" would become a folder inside the archive.
    let name = (raw || "file").replace(/[\\/]/g, "_");
    if (used.has(name.toLowerCase())) {
      const dot = name.lastIndexOf(".");
      const base = dot > 0 ? name.slice(0, dot) : name;
      const ext = dot > 0 ? name.slice(dot) : "";
      let n = 2;
      while (used.has(`${base} (${n})${ext}`.toLowerCase())) n++;
      name = `${base} (${n})${ext}`;
    }
    used.add(name.toLowerCase());
    return name;
  });
}

/** Fetch a file's bytes, reporting downloaded bytes as they arrive. Null when it can't be had. */
async function fetchBytes(
  source: ZipSource,
  onBytes: (n: number) => void,
  signal?: AbortSignal,
): Promise<Uint8Array | null> {
  // One retry with a freshly signed URL covers a link that expired mid-download.
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal?.aborted) return null;
    let url: string | null | undefined;
    try {
      url = await source.getUrl();
    } catch {
      url = null;
    }
    if (!url) return null;
    let res: Response;
    try {
      res = await fetch(url, signal ? { signal } : undefined);
    } catch {
      if (signal?.aborted) return null;
      continue;
    }
    if (res.status === 403) continue;
    if (!res.ok || !res.body) return null;

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        length += value.byteLength;
        onBytes(value.byteLength);
      }
    } catch {
      onBytes(-length); // drop the partial bytes from the progress count, then retry
      if (signal?.aborted) return null;
      continue;
    }
    if (chunks.length === 1) return chunks[0]!;
    const out = new Uint8Array(length);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    return out;
  }
  return null;
}

export async function downloadZip(
  filename: string,
  sources: ZipSource[],
  onProgress: (p: ZipProgress) => void,
  opts: {
    /** Aborting stops the downloads, discards the partial archive and resolves "cancelled". */
    signal?: AbortSignal;
  } = {},
): Promise<ZipResult> {
  const { signal } = opts;
  // Ask where to save first, while the click still counts as a user gesture.
  const picker = (window as unknown as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker;
  let writable: WritableLike | null = null;
  if (picker) {
    try {
      const handle = await picker({
        suggestedName: filename,
        types: [{ description: "ZIP archive", accept: { "application/zip": [".zip"] } }],
      });
      writable = await handle.createWritable();
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return { status: "cancelled" };
      writable = null; // picker unavailable here (e.g. inside an iframe): fall back
    }
  }

  const parts: Uint8Array[] = [];
  let writeChain: Promise<void> = Promise.resolve();
  let writeError: unknown = null;
  const zip = new Zip((err, chunk, final) => {
    if (err) {
      writeError = err;
      return;
    }
    if (writable) {
      const w = writable;
      writeChain = writeChain.then(() => w.write(chunk));
      if (final) writeChain = writeChain.then(() => w.close());
    } else {
      parts.push(chunk);
    }
  });

  const names = uniqueNames(sources.map((s) => s.name));
  const skipped: string[] = [];
  let saved = 0;
  let done = 0;
  let bytes = 0;
  const report = () => onProgress({ done, total: sources.length, bytes });
  report();

  // Sliding window: up to CONCURRENCY downloads in flight, written to the archive in order.
  const inflight = new Map<number, Promise<Uint8Array | null>>();
  const start = (i: number) => {
    if (i < sources.length) {
      inflight.set(
        i,
        fetchBytes(
          sources[i]!,
          (n) => {
            bytes += n;
            report();
          },
          signal,
        ),
      );
    }
  };
  for (let i = 0; i < CONCURRENCY; i++) start(i);

  try {
    for (let i = 0; i < sources.length; i++) {
      const data = await inflight.get(i)!;
      inflight.delete(i);
      if (signal?.aborted) {
        await writable?.abort().catch(() => {});
        return { status: "cancelled" };
      }
      start(i + CONCURRENCY);
      if (data) {
        const entry = new ZipPassThrough(names[i]!);
        zip.add(entry);
        entry.push(data, true);
        saved++;
        // Let the disk catch up before taking on more, so memory stays bounded.
        await writeChain;
        if (writeError) throw writeError;
      } else {
        skipped.push(names[i]!);
      }
      done++;
      report();
    }

    if (saved === 0) {
      await writable?.abort().catch(() => {});
      return { status: "empty", skipped };
    }

    zip.end();
    await writeChain;
    if (writeError) throw writeError;
  } catch (err) {
    await writable?.abort().catch(() => {});
    throw err;
  }

  if (!writable) {
    // Blob parts let the browser keep the archive off the JS heap (and on disk if it needs to).
    const blob = new Blob(parts as BlobPart[], { type: "application/zip" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }
  return { status: "saved", saved, skipped };
}
