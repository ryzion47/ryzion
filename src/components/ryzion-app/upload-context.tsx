import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Check, Loader2, X } from "lucide-react";
import {
  requestUploadUrl,
  finalizeUpload,
  processDerivativesNow,
  processFaceIndexNow,
} from "@/lib/storage.functions";

/**
 * App-wide photo upload state.
 *
 * Uploads used to live in the Project Photos page, so navigating to another module unmounted the
 * page and the progress popup (and the in-flight uploads' UI) vanished. This provider is mounted
 * once at the /app layout (app.tsx), above the per-page shells, so an upload keeps running and its
 * progress stays visible no matter where the user navigates inside the app.
 */

export type UploadStatus = "pending" | "uploading" | "done" | "failed";
export type UploadItem = { id: string; name: string; status: UploadStatus; error?: string };

type UploadContextValue = {
  queue: UploadItem[];
  /** How many files are still pending or uploading. */
  uploading: number;
  /**
   * Upload files into the gallery; runs independently of any page so progress survives navigation.
   * `albumId` targets a specific album; omit it to upload into the studio's general gallery (the
   * albums-list "Recent uploads"). This is the single upload path for the whole app — both the
   * Gallery module and a project's Photos tab go through it, so the UX is identical everywhere.
   */
  startUpload: (files: File[], opts?: { albumId?: string }) => Promise<void>;
};

const UploadContext = createContext<UploadContextValue | null>(null);

export function useUpload(): UploadContextValue {
  const ctx = useContext(UploadContext);
  if (!ctx) throw new Error("useUpload must be used within <UploadProvider>");
  return ctx;
}

/** Fired when an album's uploads finish, so an open gallery can refresh that album. */
export const GALLERY_UPLOADED_EVENT = "ryzion:gallery-uploaded";

let idSeq = 0;
const nextId = () => `u${Date.now()}_${idSeq++}`;

/**
 * Convert an iPhone HEIC/HEIF to JPEG in the browser before upload. HEIC can't be decoded in the
 * server (Vercel) derivative pipeline — libheif WASM won't bundle there — so we decode it at the
 * source. We use libheif-js (pure WebAssembly, no eval) so the CSP needs only 'wasm-unsafe-eval',
 * not 'unsafe-eval'. It's imported lazily so its WASM never weighs down the main bundle. If anything
 * fails we fall back to the original file (it just won't get a thumbnail) rather than block upload.
 */
async function maybeConvertHeicToJpeg(file: File): Promise<File> {
  const looksHeic = /\.(heic|heif)$/i.test(file.name) || /^image\/(heic|heif)/i.test(file.type);
  if (!looksHeic) return file;
  try {
    const mod = await import("libheif-js/wasm-bundle");
    const libheif = mod.default ?? (mod as unknown as typeof mod.default);
    if (libheif.ready) await libheif.ready;

    const decoder = new libheif.HeifDecoder();
    const images = decoder.decode(new Uint8Array(await file.arrayBuffer()));
    if (!images.length) throw new Error("no image in HEIC");
    const img = images[0];
    const width = img.get_width();
    const height = img.get_height();
    const rgba = await new Promise<Uint8ClampedArray>((resolve, reject) => {
      img.display({ data: new Uint8ClampedArray(width * height * 4), width, height }, (d) =>
        d ? resolve(d.data) : reject(new Error("HEIF decode failed")),
      );
    });
    for (const i of images) i.free?.();

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no 2d canvas context");
    const imageData = ctx.createImageData(width, height);
    imageData.data.set(rgba);
    ctx.putImageData(imageData, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.92),
    );
    if (!blob) throw new Error("canvas.toBlob returned null");

    const name = file.name.replace(/\.(heic|heif)$/i, ".jpg");
    return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
  } catch (err) {
    console.warn("[upload] HEIC→JPEG conversion failed; uploading original", err);
    return file;
  }
}

export function UploadProvider({ children }: { children: ReactNode }) {
  const reqUploadUrlFn = useServerFn(requestUploadUrl);
  const finalizeUploadFn = useServerFn(finalizeUpload);
  const processDerivativesFn = useServerFn(processDerivativesNow);
  const processFaceIndexFn = useServerFn(processFaceIndexNow);

  const [queue, setQueue] = useState<UploadItem[]>([]);

  const setStatus = useCallback((id: string, patch: Partial<UploadItem>) => {
    setQueue((prev) => prev.map((u) => (u.id === id ? { ...u, ...patch } : u)));
  }, []);

  const startUpload = useCallback(
    async (files: File[], opts?: { albumId?: string }) => {
      if (!files.length) return;
      const albumId = opts?.albumId;
      const items: UploadItem[] = files.map((f) => ({
        id: nextId(),
        name: f.name,
        status: "pending",
      }));
      setQueue((prev) => [...prev, ...items]);

      const notifyGallery = () => {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent(GALLERY_UPLOADED_EVENT, { detail: { albumId } }));
        }
      };

      let completed = 0;
      for (let i = 0; i < files.length; i++) {
        const item = items[i];
        setStatus(item.id, { status: "uploading" });
        try {
          // iPhone HEIC can't be decoded server-side (no bundleable decoder on Vercel), so convert
          // it to JPEG here in the browser before upload. Everything downstream — storage, the
          // derivative pipeline, the galleries — then deals only with JPEG.
          const file = await maybeConvertHeicToJpeg(files[i]);
          const uploadRes = await reqUploadUrlFn({
            data: {
              module: "gallery",
              // No album → a general-gallery upload (albums-list "Recent uploads"), same as the
              // Gallery module's old inline path allowed.
              entity: albumId ? "album" : undefined,
              entityId: albumId,
              filename: file.name,
              contentType: file.type || "image/jpeg",
              size: file.size,
            },
          });
          // A rejected intent (402 quota / missing storage plan) resolves without an assetId.
          if (!uploadRes?.uploadUrl || !uploadRes?.assetId) {
            throw new Error(
              (uploadRes as { message?: string })?.message ??
                "The studio's storage plan rejected this upload. Check the storage limit in Settings → Billing.",
            );
          }
          const putRes = await fetch(uploadRes.uploadUrl, {
            method: "PUT",
            headers: { "content-type": file.type || "image/jpeg" },
            body: file,
          });
          if (!putRes.ok) throw new Error("Upload failed");
          await finalizeUploadFn({ data: { assetId: uploadRes.assetId } });
          setStatus(item.id, { status: "done" });
          completed++;
          // Refresh the open gallery every few files so new photos appear progressively (like
          // Google Drive), instead of all at once when the whole batch finishes.
          if (completed % 5 === 0) notifyGallery();
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setStatus(item.id, { status: "failed", error: msg });
          toast.error(`Failed to upload ${files[i].name}: ${msg}`);
        }
      }

      // Drain the derivative queue in a bounded loop so thumbnails (~20 KB) stream into the open
      // grid within seconds, refreshing after each pass — rather than the grid holding full-size
      // originals until the scheduled cron runs. Each pass is limited (≈ <40s, under Cloudflare's
      // 100s limit — bigger batches 524'd). Fire-and-forget; the cron is the safety net for whatever
      // a very large burst leaves behind, and the pass cap means this can never run forever.
      void (async () => {
        for (let pass = 0; pass < 24; pass++) {
          let res: { rateLimited?: boolean; claimed?: number } | undefined;
          try {
            res = await processDerivativesFn({ data: { limit: 12 } });
          } catch {
            break; // transient failure — the scheduled drain catches these up
          }
          notifyGallery();
          if (res?.rateLimited || !res?.claimed) break;
        }
      })();

      // Same bounded drain for face indexing, so guests can find new photos by selfie within seconds
      // (live events) rather than waiting for the daily cron. A no-op (empty queue) on plans without
      // AI face scan — finalizeUpload only queues jobs for Growth/Enterprise albums.
      void (async () => {
        for (let pass = 0; pass < 12; pass++) {
          let res: { rateLimited?: boolean; claimed?: number } | undefined;
          try {
            res = await processFaceIndexFn({ data: { limit: 8 } });
          } catch {
            break; // the cron catches these up
          }
          if (res?.rateLimited || !res?.claimed) break;
        }
      })();

      // Final refresh so the last (< 5) files land too.
      notifyGallery();
    },
    [reqUploadUrlFn, finalizeUploadFn, processDerivativesFn, processFaceIndexFn, setStatus],
  );

  const uploading = useMemo(
    () => queue.filter((u) => u.status === "pending" || u.status === "uploading").length,
    [queue],
  );

  const value = useMemo<UploadContextValue>(
    () => ({ queue, uploading, startUpload }),
    [queue, uploading, startUpload],
  );

  const doneCount = queue.filter((u) => u.status === "done").length;

  return (
    <UploadContext.Provider value={value}>
      {children}
      {/* App-wide progress popup — stays up after the last file so failures remain readable. */}
      {queue.length > 0 && (
        <div className="fixed bottom-6 right-6 z-50 w-80 overflow-hidden rounded-2xl border border-white/10 bg-neutral-900/95 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <span className="text-xs font-semibold text-white/80">
              {uploading > 0
                ? `Uploading ${doneCount}/${queue.length}`
                : `${doneCount} of ${queue.length} uploaded`}
            </span>
            {uploading === 0 && (
              <button
                onClick={() => setQueue([])}
                className="rounded-lg p-1 text-white/40 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="h-1 w-full bg-white/5">
            <div
              className="h-full bg-emerald-400 transition-all duration-300"
              style={{ width: `${(doneCount / queue.length) * 100}%` }}
            />
          </div>

          <div className="max-h-56 overflow-y-auto p-2">
            {queue.map((item) => (
              <div key={item.id} className="flex items-center gap-2.5 px-2 py-1.5">
                <span className="shrink-0">
                  {item.status === "done" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : item.status === "failed" ? (
                    <X className="h-3.5 w-3.5 text-rose-400" />
                  ) : item.status === "uploading" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-white/60" />
                  ) : (
                    <span className="block h-1.5 w-1.5 rounded-full bg-white/20" />
                  )}
                </span>
                <span
                  className={`flex-1 truncate text-[11px] ${
                    item.status === "failed" ? "text-rose-300" : "text-white/60"
                  }`}
                  title={item.error || item.name}
                >
                  {item.name}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </UploadContext.Provider>
  );
}
