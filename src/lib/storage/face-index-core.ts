/**
 * The GPU side of AI Face Scan indexing, kept free of Supabase and fetch so it can be tested on
 * its own (src/tests/face-index-core.test.ts). The server fn (face-search.functions.ts) supplies
 * the storage signing and the worker call.
 *
 * Fixes from production (Dec 2026), where an album reported "indexed 62 photos, 0 faces":
 * - The worker is sent each photo's ~1800px webp derivative instead of the camera original. The
 *   derivative is small (a few hundred KB vs ~10 MB) and already upright; the worker reads an
 *   original without applying its EXIF rotation, so sideways portraits lost their faces (on dev
 *   data: faces found in 8/8 photos from webp vs 3/8 from the originals).
 * - If a batch sent as webp comes back with no faces at all, it is retried once with the
 *   originals, so a worker that can't read webp can never leave an album "indexed" with nothing.
 * - Photos go in small batches, a few at a time, so one call stays well inside the platform's
 *   time limit; a worker failure is an error, never a silent "0 faces".
 */

export type FaceIndexAsset = { id: string; path: string; derivatives?: unknown };

export type WorkerFace = {
  asset_id: string;
  bounding_box: unknown;
  embedding: number[];
  confidence: number;
};

export type FaceIndexDeps = {
  /** The key to send for a photo: its webp derivative when one exists, else the original. */
  previewKey: (asset: FaceIndexAsset) => string;
  /** A short-lived URL the worker can download `key` from. */
  sign: (key: string) => Promise<string>;
  /** Run the worker on one batch. Throws when the worker fails. */
  callWorker: (photos: { asset_id: string; url: string }[]) => Promise<WorkerFace[]>;
};

/** Photos per worker call, and worker calls in flight at once. */
export const FACE_INDEX_BATCH = 8;
export const FACE_INDEX_PARALLEL = 3;
/** Photos handled per server call (one round of parallel batches). */
export const FACE_INDEX_PAGE = FACE_INDEX_BATCH * FACE_INDEX_PARALLEL;

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

async function indexBatch(batch: FaceIndexAsset[], deps: FaceIndexDeps): Promise<WorkerFace[]> {
  const keys = batch.map((a) => deps.previewKey(a));
  const send = async (pick: (a: FaceIndexAsset, i: number) => string) =>
    deps.callWorker(
      await Promise.all(
        batch.map(async (a, i) => ({ asset_id: a.id, url: await deps.sign(pick(a, i)) })),
      ),
    );

  const faces = await send((_, i) => keys[i]!);
  const usedDerivative = batch.some((a, i) => keys[i] !== a.path);
  if (faces.length > 0 || !usedDerivative) return faces;
  // Nothing found from the derivatives: try the originals once before accepting "no faces".
  return send((a) => a.path);
}

/** Index a page of photos: batches of FACE_INDEX_BATCH, FACE_INDEX_PARALLEL at a time. */
export async function indexFaces(
  assets: FaceIndexAsset[],
  deps: FaceIndexDeps,
): Promise<WorkerFace[]> {
  const batches = chunk(assets, FACE_INDEX_BATCH);
  const faces: WorkerFace[] = [];
  for (const round of chunk(batches, FACE_INDEX_PARALLEL)) {
    const results = await Promise.all(round.map((b) => indexBatch(b, deps)));
    for (const r of results) faces.push(...r);
  }
  // Only keep faces for photos we actually sent.
  const sent = new Set(assets.map((a) => a.id));
  return faces.filter((f) => sent.has(f.asset_id));
}

/** Parse the worker's reply; anything but a success with a faces list is an error. */
export function parseWorkerReply(status: number, body: unknown): WorkerFace[] {
  const reply = (body ?? {}) as { success?: unknown; faces?: unknown; error?: unknown };
  if (status < 200 || status >= 300) throw new Error(`Face worker returned HTTP ${status}`);
  if (reply.success !== true || !Array.isArray(reply.faces)) {
    throw new Error(`Face worker failed: ${String(reply.error ?? "no faces list in reply")}`);
  }
  return reply.faces as WorkerFace[];
}
