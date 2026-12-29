import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Check, Loader2, RotateCw, WifiOff, X } from "lucide-react";
import {
  requestUploadUrl,
  renewUploadUrl,
  cancelUpload,
  finalizeUpload,
  processDerivativesNow,
  processFaceIndexNow,
} from "@/lib/storage.functions";
import { maybeConvertHeicToJpeg } from "@/lib/heic-to-jpeg";
import { isPhotoFile } from "@/lib/photo-files";
import { UploadQueue, type QueueEvents, type UploadDeps } from "@/lib/upload-queue";

/**
 * App-wide photo upload state.
 *
 * Uploads used to live in the Project Photos page, so navigating to another module unmounted the
 * page and the progress popup (and the in-flight uploads' UI) vanished. This provider is mounted
 * once at the /app layout (app.tsx), above the per-page shells, so an upload keeps running and its
 * progress stays visible no matter where the user navigates inside the app.
 *
 * How a batch runs (rebuilt after photographer feedback, Dec 2026 — "very slow", "errors when the
 * screen sleeps"):
 *  - Several files upload at once (UPLOAD_CONCURRENCY). One at a time, a single connection to the
 *    storage region managed ~1.2 MB/s from India; four at once ~2.7 MB/s.
 *  - Every step retries with growing pauses and waits for the internet to come back, so a Wi-Fi
 *    blip or a short sleep no longer fails photos for good. An expired upload link is renewed for
 *    the same photo rather than starting a new one.
 *  - The screen is kept awake while uploads run (Screen Wake Lock), and leaving the page asks first.
 *  - A photo that still fails is removed from the gallery (no blank tile) and can be retried with
 *    one click; the batch ends with one summary instead of a red toast per photo.
 */

export type UploadStatus = "pending" | "uploading" | "done" | "failed";
/** `albumId` lets a folder tell that its own photos are still on the way (no album = general gallery). */
export type UploadItem = {
  id: string;
  name: string;
  status: UploadStatus;
  error?: string;
  albumId?: string;
};

/** How often an open folder refreshes while its uploads land: often enough to feel live, without
 * re-reading a 2,000-photo folder on every file. */
const NOTIFY_EVERY_MS = 1500;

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

/** Files uploading at the same time. More than ~4 stops helping and starts competing for bandwidth. */
const UPLOAD_CONCURRENCY = 4;

/** Rows shown in the progress panel; a 2,000-photo batch must not render 2,000 rows. */
const PANEL_ROWS = 40;

let idSeq = 0;
const nextId = () => `u${Date.now()}_${idSeq++}`;

export function UploadProvider({ children }: { children: ReactNode }) {
  const reqUploadUrlFn = useServerFn(requestUploadUrl);
  const renewUploadUrlFn = useServerFn(renewUploadUrl);
  const cancelUploadFn = useServerFn(cancelUpload);
  const finalizeUploadFn = useServerFn(finalizeUpload);
  const processDerivativesFn = useServerFn(processDerivativesNow);
  const processFaceIndexFn = useServerFn(processFaceIndexNow);

  const [queue, setQueue] = useState<UploadItem[]>([]);
  const [online, setOnline] = useState(true);

  const heicChain = useRef<Promise<unknown>>(Promise.resolve());
  const draining = useRef(false);
  const wakeLock = useRef<WakeLockSentinel | null>(null);

  const setStatus = useCallback((id: string, patch: Partial<UploadItem>) => {
    setQueue((prev) => prev.map((u) => (u.id === id ? { ...u, ...patch } : u)));
  }, []);

  const notifyGallery = useCallback((albumId?: string) => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(GALLERY_UPLOADED_EVENT, { detail: { albumId } }));
    }
  }, []);
  // One pending refresh per folder. The first finished photo shows within ~1.5 s, even in a batch
  // of five (the folder used to refresh only every fifth photo and at the very end, QA ISSUE-008).
  const notifyTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const scheduleNotify = useCallback(
    (albumId?: string) => {
      const key = albumId ?? "";
      if (notifyTimers.current.has(key)) return;
      notifyTimers.current.set(
        key,
        setTimeout(() => {
          notifyTimers.current.delete(key);
          notifyGallery(albumId);
        }, NOTIFY_EVERY_MS),
      );
    },
    [notifyGallery],
  );
  const flushNotify = useCallback((albumId?: string) => {
    const key = albumId ?? "";
    const t = notifyTimers.current.get(key);
    if (t) clearTimeout(t);
    notifyTimers.current.delete(key);
  }, []);

  // ---- Keep the screen awake while uploading -------------------------------------------------
  const keepAwake = useCallback(async () => {
    if (wakeLock.current || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    try {
      const lock = await navigator.wakeLock.request("screen");
      wakeLock.current = lock;
      lock.addEventListener("release", () => {
        if (wakeLock.current === lock) wakeLock.current = null;
      });
    } catch {
      /* not allowed here (e.g. tab hidden) — uploads still run */
    }
  }, []);
  const letSleep = useCallback(() => {
    void wakeLock.current?.release().catch(() => {});
    wakeLock.current = null;
  }, []);

  // ---- Thumbnails / face index after uploads ---------------------------------------------------
  // Drain the derivative queue in a bounded loop so thumbnails (~20 KB) stream into the open grid
  // within seconds, rather than the grid holding full-size originals until the scheduled cron runs.
  // Each pass is limited (under Cloudflare's 100s limit). The cron is the safety net. Guarded so a
  // long batch (which kicks this periodically) never runs two drains at once.
  const drainPipelines = useCallback(() => {
    if (draining.current) return;
    draining.current = true;
    void (async () => {
      try {
        for (let pass = 0; pass < 24; pass++) {
          let res: { rateLimited?: boolean; claimed?: number } | undefined;
          try {
            res = await processDerivativesFn({ data: { limit: 12 } });
          } catch {
            break;
          }
          notifyGallery();
          if (res?.rateLimited || !res?.claimed) break;
        }
        // Face indexing (a no-op without AI face scan), so guests find new photos by selfie soon.
        for (let pass = 0; pass < 12; pass++) {
          let res: { rateLimited?: boolean; claimed?: number } | undefined;
          try {
            res = await processFaceIndexFn({ data: { limit: 8 } });
          } catch {
            break;
          }
          if (res?.rateLimited || !res?.claimed) break;
        }
      } finally {
        draining.current = false;
      }
    })();
  }, [processDerivativesFn, processFaceIndexFn, notifyGallery]);

  // ---- The engine (src/lib/upload-queue.ts) wired to the server and this UI -------------------
  // Read through refs so the queue, created once, always calls the latest functions.
  const depsRef = useRef<UploadDeps | null>(null);
  depsRef.current = {
    // iPhone HEIC can't be decoded server-side, so it's converted to JPEG here. One conversion
    // at a time: decoding a HEIC holds the whole photo in memory.
    convert: (file) => {
      const converted = heicChain.current.then(() => maybeConvertHeicToJpeg(file));
      heicChain.current = converted.catch(() => undefined);
      return converted;
    },
    reserve: (job, file, contentType) =>
      reqUploadUrlFn({
        data: {
          module: "gallery",
          // No album → a general-gallery upload (albums-list "Recent uploads").
          entity: job.albumId ? "album" : undefined,
          entityId: job.albumId,
          filename: file.name,
          contentType,
          size: file.size,
        },
      }) as ReturnType<UploadDeps["reserve"]>,
    renew: async (assetId) => (await renewUploadUrlFn({ data: { assetId } })).uploadUrl,
    finalize: (assetId) => finalizeUploadFn({ data: { assetId } }),
    cancel: (assetId) => cancelUploadFn({ data: { assetId } }),
  };
  const eventsRef = useRef<QueueEvents>({});
  eventsRef.current = {
    onStart: (id) => setStatus(id, { status: "uploading", error: undefined }),
    onDone: (id, job, doneInBatch) => {
      setStatus(id, { status: "done" });
      // New photos appear progressively; thumbnails are generated as a long batch goes.
      scheduleNotify(job.albumId);
      if (doneInBatch % 50 === 0) drainPipelines();
    },
    onFailed: (id, message) => setStatus(id, { status: "failed", error: message }),
    onIdle: ({ done, failed, albums }) => {
      letSleep();
      for (const albumId of albums) {
        flushNotify(albumId);
        notifyGallery(albumId);
      }
      drainPipelines();
      if (failed > 0) {
        toast.error(`${failed} photo${failed === 1 ? "" : "s"} couldn't upload`, {
          description: done
            ? `${done} uploaded. Use "Retry failed" in the upload panel.`
            : 'Use "Retry failed" in the upload panel.',
        });
      } else if (done > 0) {
        toast.success(`${done} photo${done === 1 ? "" : "s"} uploaded`);
      }
    },
  };
  const engine = useRef<UploadQueue | null>(null);
  if (!engine.current) {
    engine.current = new UploadQueue(
      () => depsRef.current!,
      () => eventsRef.current,
      UPLOAD_CONCURRENCY,
    );
  }

  useEffect(() => {
    // The browser drops the wake lock when the tab is hidden; take it back on return.
    const onVisible = () => {
      if (document.visibilityState === "visible" && engine.current?.busy) void keepAwake();
    };
    // Leaving mid-upload would abandon the rest; the browser asks first.
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (engine.current?.busy) e.preventDefault();
    };
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    setOnline(typeof navigator === "undefined" ? true : navigator.onLine);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [keepAwake]);

  const startUpload = useCallback(
    async (picked: File[], opts?: { albumId?: string }) => {
      const files = picked.filter(isPhotoFile);
      const skipped = picked.filter((f) => !isPhotoFile(f));
      if (skipped.length) {
        const names = skipped
          .slice(0, 3)
          .map((f) => f.name)
          .join(", ");
        const more = skipped.length > 3 ? ` and ${skipped.length - 3} more` : "";
        toast.error(
          `Skipped ${skipped.length === 1 ? "1 file" : `${skipped.length} files`} that ${skipped.length === 1 ? "isn't a photo" : "aren't photos"}: ${names}${more}.`,
        );
      }
      if (!files.length) return;
      const items: UploadItem[] = files.map((f) => ({
        id: nextId(),
        name: f.name,
        status: "pending",
        albumId: opts?.albumId,
      }));
      // A new batch clears the last batch's finished rows; files added mid-batch just join it.
      const continuing = engine.current!.busy;
      setQueue((prev) => [
        ...(continuing ? prev : prev.filter((u) => u.status !== "done")),
        ...items,
      ]);
      void keepAwake();
      engine.current!.add(
        items.map((item, i) => ({ id: item.id, job: { file: files[i]!, albumId: opts?.albumId } })),
      );
    },
    [keepAwake],
  );

  const retryFailed = useCallback(() => {
    const ids = queue
      .filter((u) => u.status === "failed" && engine.current!.canRetry(u.id))
      .map((u) => u.id);
    if (!ids.length) return;
    ids.forEach((id) => setStatus(id, { status: "pending", error: undefined }));
    void keepAwake();
    engine.current!.retry(ids);
  }, [queue, setStatus, keepAwake]);

  const uploading = useMemo(
    () => queue.filter((u) => u.status === "pending" || u.status === "uploading").length,
    [queue],
  );

  const value = useMemo<UploadContextValue>(
    () => ({ queue, uploading, startUpload }),
    [queue, uploading, startUpload],
  );

  const doneCount = queue.filter((u) => u.status === "done").length;
  const failedCount = queue.filter((u) => u.status === "failed").length;

  // A batch that finished cleanly closes its panel after a few seconds; "1 of 1 uploaded" used to
  // sit on screen until it was closed by hand (QA 26 Dec, ISSUE-085). Failures keep it open so
  // "Retry failed" stays in reach, and a new upload cancels the timer.
  useEffect(() => {
    if (queue.length === 0 || uploading > 0 || failedCount > 0) return;
    const ids = queue.map((u) => u.id);
    const t = window.setTimeout(() => {
      engine.current?.forget(ids);
      setQueue((prev) => (prev.length === ids.length ? [] : prev));
    }, 6000);
    return () => window.clearTimeout(t);
  }, [queue, uploading, failedCount]);
  // Failures and in-flight files first, then what's next; finished rows only if there's room.
  const panelRows = useMemo(() => {
    const rank = { failed: 0, uploading: 1, pending: 2, done: 3 } as const;
    return [...queue].sort((a, b) => rank[a.status] - rank[b.status]).slice(0, PANEL_ROWS);
  }, [queue]);

  return (
    <UploadContext.Provider value={value}>
      {children}
      {/* App-wide progress panel — stays up after the last file so failures remain readable. */}
      {queue.length > 0 && (
        <div className="fixed bottom-6 right-6 z-50 w-80 overflow-hidden rounded-2xl border border-white/10 bg-neutral-900/95 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
            <span className="text-xs font-semibold text-white/80">
              {uploading > 0
                ? `Uploading ${doneCount}/${queue.length}`
                : `${doneCount} of ${queue.length} uploaded`}
              {failedCount > 0 && <span className="text-rose-300"> · {failedCount} failed</span>}
            </span>
            <div className="flex items-center gap-1">
              {uploading === 0 && failedCount > 0 && (
                <button
                  onClick={retryFailed}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-medium text-white transition hover:bg-white/20"
                >
                  <RotateCw className="h-3 w-3" /> Retry failed
                </button>
              )}
              {uploading === 0 && (
                <button
                  onClick={() => {
                    engine.current!.forget(queue.map((u) => u.id));
                    setQueue([]);
                  }}
                  aria-label="Close upload panel"
                  className="rounded-lg p-1 text-white/40 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
          <div className="h-1 w-full bg-white/5">
            <div
              className="h-full bg-emerald-400 transition-all duration-300"
              style={{ width: `${(doneCount / queue.length) * 100}%` }}
            />
          </div>

          {uploading > 0 && (
            <p
              className={`flex items-center gap-1.5 border-b border-white/5 px-4 py-2 text-[11px] ${
                online ? "text-white/45" : "text-amber-300"
              }`}
            >
              {online ? (
                <>
                  {UPLOAD_CONCURRENCY} at a time · keep this tab open — the screen stays on while
                  uploading.
                </>
              ) : (
                <>
                  <WifiOff className="h-3 w-3" /> No internet — uploads continue when you&apos;re
                  back online.
                </>
              )}
            </p>
          )}

          <div className="max-h-56 overflow-y-auto p-2">
            {panelRows.map((item) => (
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
            {queue.length > PANEL_ROWS && (
              <p className="px-2 py-1.5 text-[11px] text-white/35">
                + {queue.length - PANEL_ROWS} more
              </p>
            )}
          </div>
        </div>
      )}
    </UploadContext.Provider>
  );
}
