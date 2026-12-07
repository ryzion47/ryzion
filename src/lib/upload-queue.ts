/**
 * The gallery upload engine, kept free of React so it can be tested on its own.
 *
 * Rebuilt after photographer feedback (Dec 2026) — "very slow", "upload error when the screen
 * sleeps": files upload several at a time through one shared queue, every step retries (see
 * upload-retry.ts), an expired upload link is renewed for the same photo, and a photo that still
 * fails is cancelled so it doesn't leave a blank tile in the gallery.
 */
import { reservationError, withRetries, type RetryDeps } from "./upload-retry";

export type UploadJob = { file: File; albumId?: string };

export type UploadDeps = {
  /** Prepare the file (e.g. HEIC → JPEG). */
  convert: (file: File) => Promise<File>;
  /** Reserve the photo; resolves to its upload link, or a refusal `message`. */
  reserve: (
    job: UploadJob,
    file: File,
    contentType: string,
  ) => Promise<{ assetId?: string; uploadUrl?: string; message?: string } | null | undefined>;
  /** Send the bytes. Defaults to a PUT with fetch. */
  put?: (url: string, file: File, contentType: string) => Promise<{ ok: boolean; status: number }>;
  /** A fresh upload link for the same reserved photo. */
  renew: (assetId: string) => Promise<string>;
  finalize: (assetId: string) => Promise<unknown>;
  cancel: (assetId: string) => Promise<unknown>;
  retry?: RetryDeps;
};

const fetchPut = (url: string, file: File, contentType: string) =>
  fetch(url, { method: "PUT", headers: { "content-type": contentType }, body: file });

const DEFAULT_REFUSAL =
  "The studio's storage plan rejected this upload. Check the storage limit in Settings → Billing.";

/** Upload one file: reserve → send (renewing an expired link) → confirm. Throws when it gives up. */
export async function uploadFile(job: UploadJob, deps: UploadDeps): Promise<void> {
  const file = await deps.convert(job.file);
  const contentType = file.type || "image/jpeg";
  const put = deps.put ?? fetchPut;

  const reservation = await withRetries(async () => {
    const res = await deps.reserve(job, file, contentType);
    // A refusal (storage full, no plan, too many uploads) comes back without an assetId.
    if (!res?.uploadUrl || !res?.assetId) throw reservationError(res?.message ?? DEFAULT_REFUSAL);
    return { assetId: res.assetId, uploadUrl: res.uploadUrl };
  }, deps.retry);

  let url = reservation.uploadUrl;
  try {
    await withRetries(async () => {
      let res = await put(url, file, contentType);
      // The signed link lasts 15 minutes; after a long sleep it has expired. Renew it for the same
      // photo instead of reserving a new one (which would leave a duplicate behind).
      if (res.status === 401 || res.status === 403) {
        url = await deps.renew(reservation.assetId);
        res = await put(url, file, contentType);
      }
      if (!res.ok) throw new Error(`Upload failed (${res.status})`);
    }, deps.retry);
    await withRetries(() => deps.finalize(reservation.assetId), deps.retry);
  } catch (err) {
    // Gave up: drop the reservation so it doesn't sit in the gallery as a blank tile.
    void Promise.resolve()
      .then(() => deps.cancel(reservation.assetId))
      .catch(() => {});
    throw err;
  }
}

export type QueueEvents = {
  onStart?: (id: string) => void;
  onDone?: (id: string, job: UploadJob, doneInBatch: number) => void;
  onFailed?: (id: string, message: string) => void;
  /** The queue emptied: totals for the batch that just finished. */
  onIdle?: (batch: { done: number; failed: number; albums: Set<string | undefined> }) => void;
};

/**
 * One queue for every batch: files added mid-upload join the same lanes rather than starting a
 * second set of uploads. At most `concurrency` files are in flight at once.
 */
export class UploadQueue {
  private jobs = new Map<string, UploadJob>();
  private pending: string[] = [];
  private active = 0;
  private batch = { done: 0, failed: 0, albums: new Set<string | undefined>() };

  constructor(
    private deps: () => UploadDeps,
    private events: () => QueueEvents,
    readonly concurrency = 4,
  ) {}

  get busy(): boolean {
    return this.active > 0 || this.pending.length > 0;
  }

  /** Files currently being sent (for tests and diagnostics). */
  get inFlight(): number {
    return this.active;
  }

  add(items: { id: string; job: UploadJob }[]): void {
    for (const { id, job } of items) {
      this.jobs.set(id, job);
      this.pending.push(id);
    }
    this.pump();
  }

  /** Re-queue failed files that still have their File. Returns how many were queued. */
  retry(ids: string[]): number {
    const ready = ids.filter((id) => this.jobs.has(id));
    this.pending.push(...ready);
    this.pump();
    return ready.length;
  }

  canRetry(id: string): boolean {
    return this.jobs.has(id);
  }

  forget(ids: string[]): void {
    for (const id of ids) this.jobs.delete(id);
  }

  private pump(): void {
    while (this.active < this.concurrency && this.pending.length > 0) {
      const id = this.pending.shift()!;
      const job = this.jobs.get(id);
      if (!job) continue;
      this.active++;
      this.events().onStart?.(id);
      void uploadFile(job, this.deps())
        .then(() => {
          this.jobs.delete(id); // let the File be garbage-collected
          this.batch.done++;
          this.batch.albums.add(job.albumId);
          this.events().onDone?.(id, job, this.batch.done);
        })
        .catch((err: unknown) => {
          this.batch.failed++;
          this.events().onFailed?.(id, err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          this.active--;
          this.pump();
          if (!this.busy) {
            const finished = this.batch;
            this.batch = { done: 0, failed: 0, albums: new Set() };
            this.events().onIdle?.(finished);
          }
        });
    }
  }
}
