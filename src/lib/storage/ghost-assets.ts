/**
 * Finds and removes "ghost" storage_assets rows: photos whose upload never landed.
 *
 * requestUploadUrl reserves a row (etag null) before the browser sends the file; finalizeUpload
 * HEADs the object and records its etag. If the upload fails or the tab closes, the row stays with
 * etag null and nothing in the bucket. It shows as a blank tile (the CDN 404s), can be starred, and
 * its reserved `bytes` still count against the studio's quota (storage_usage_by_org sums every row).
 *
 * `etag is null` alone is NOT proof of a ghost: registerUploadedAsset used to insert finished photos
 * without an etag. So every candidate is HEADed, and the bucket decides:
 *   - HEAD returns null  → ghost: its objects (original + derivatives) and its row are deleted.
 *   - HEAD finds it      → a real photo: its etag is filled in, so it leaves the candidate set.
 *   - HEAD throws        → unknown: left alone, tried again on the next run.
 *
 * Only rows older than {@link GHOST_MIN_AGE_HOURS} are looked at, so an upload still in flight
 * (renewUploadUrl lets a slow one re-sign) is never touched. Pages by id, so rows that are kept
 * never block the rows behind them. Safe to repeat.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ObjectHead } from "../../storage/provider";
import { assetStoragePaths } from "../gallery.functions";

export const GHOST_MIN_AGE_HOURS = 24;
export const GHOST_DEFAULT_LIMIT = 50;
export const GHOST_MAX_LIMIT = 200;
/** HEADs in flight at once: enough to finish a full batch well inside the function's time limit. */
const HEAD_CONCURRENCY = 8;

export type GhostRow = {
  id: string;
  path: string | null;
  derivatives: unknown;
  bytes: number | null;
};

export type GhostProvider = {
  head(objectKey: string): Promise<ObjectHead | null>;
  delete(objectKey: string): Promise<void>;
};

export type GhostCleanupResult = {
  dryRun: boolean;
  /** Candidate rows looked at in this batch (etag null, older than the cutoff). */
  scanned: number;
  /** Rows whose original object is missing from the bucket. */
  ghosts: number;
  /** Ghost rows actually removed (0 on a dry run). */
  deleted: number;
  /** Rows whose object exists: real photos that only lacked an etag. */
  present: number;
  /** Present rows whose etag was filled in (0 on a dry run). */
  backfilled: number;
  /** Rows left alone because HEAD failed or gave no etag to record. */
  skipped: number;
  /** Bytes the deleted rows had reserved against their studios' quota. */
  releasedBytes: number;
  /** Pass back as `after` for the next batch; null once the scan reached the end. */
  nextCursor: string | null;
  /** The ghost rows' ids, on a dry run only, so they can be checked before deleting. */
  ghostIds?: string[];
};

/** Clamp a requested batch size to 1..GHOST_MAX_LIMIT, falling back to the default. */
export function clampGhostLimit(requested: unknown): number {
  const n = Number(requested);
  if (requested === null || requested === undefined || requested === "" || !Number.isFinite(n)) {
    return GHOST_DEFAULT_LIMIT;
  }
  return Math.min(Math.max(Math.floor(n), 1), GHOST_MAX_LIMIT);
}

async function mapLimited<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export async function cleanupGhostAssets(opts: {
  db: SupabaseClient;
  provider: GhostProvider;
  /** Batch size; a query-string value is fine, it is clamped to 1..GHOST_MAX_LIMIT. */
  limit?: number | string | null;
  /** Last id of the previous batch (its `nextCursor`). */
  after?: string | null;
  dryRun?: boolean;
  now?: Date;
}): Promise<GhostCleanupResult> {
  const { db, provider } = opts;
  const limit = clampGhostLimit(opts.limit);
  const dryRun = opts.dryRun ?? false;
  const now = opts.now ?? new Date();
  const cutoff = new Date(now.getTime() - GHOST_MIN_AGE_HOURS * 3600_000).toISOString();

  let q = db
    .from("storage_assets")
    .select("id,path,derivatives,bytes")
    .is("etag", null)
    .lt("created_at", cutoff)
    .order("id", { ascending: true })
    .limit(limit);
  if (opts.after) q = q.gt("id", opts.after);
  const { data, error } = await q;
  if (error) throw new Error(`ghost scan failed: ${error.message}`);
  const rows = (data ?? []) as GhostRow[];

  // HEAD each original. Only a definite "not found" (null) marks a ghost; an error means unknown.
  type Probe =
    | { row: GhostRow; kind: "missing" }
    | { row: GhostRow; kind: "present"; etag: string | undefined }
    | { row: GhostRow; kind: "error" };
  const probes = await mapLimited(rows, HEAD_CONCURRENCY, async (row): Promise<Probe> => {
    // No path means nothing could ever have been uploaded for it.
    if (!row.path) return { row, kind: "missing" };
    try {
      const head = await provider.head(row.path);
      return head ? { row, kind: "present", etag: head.etag } : { row, kind: "missing" };
    } catch (err) {
      console.warn(`[ghost-assets] HEAD failed for ${row.id}:`, err);
      return { row, kind: "error" };
    }
  });

  const ghosts = probes.filter((p) => p.kind === "missing").map((p) => p.row);
  const present = probes.filter(
    (p): p is Extract<Probe, { kind: "present" }> => p.kind === "present",
  );
  const withEtag = present.filter((p) => !!p.etag);
  const errors = probes.filter((p) => p.kind === "error").length;

  const result: GhostCleanupResult = {
    dryRun,
    scanned: rows.length,
    ghosts: ghosts.length,
    deleted: 0,
    present: present.length,
    backfilled: 0,
    skipped: errors + (present.length - withEtag.length),
    releasedBytes: 0,
    nextCursor: rows.length === limit ? rows[rows.length - 1].id : null,
  };

  if (dryRun) {
    result.ghostIds = ghosts.map((g) => g.id);
    result.releasedBytes = ghosts.reduce((s, g) => s + Number(g.bytes || 0), 0);
    return result;
  }

  // Real photos: record the etag finalizeUpload would have. The etag-null guard means a row that
  // finished meanwhile keeps its own value.
  const updated = await mapLimited(withEtag, HEAD_CONCURRENCY, async (p) => {
    const { error: upErr } = await db
      .from("storage_assets")
      .update({ etag: p.etag })
      .eq("id", p.row.id)
      .is("etag", null);
    if (upErr) console.warn(`[ghost-assets] etag backfill failed for ${p.row.id}:`, upErr.message);
    return !upErr;
  });
  result.backfilled = updated.filter(Boolean).length;
  result.skipped += updated.length - result.backfilled;

  if (ghosts.length === 0) return result;

  // Objects first, then rows: if the row delete fails, the ghost is still there for the next run
  // rather than a derivative leaking with no row pointing at it. The original is already missing,
  // and deleting a missing object counts as success.
  const paths = ghosts.flatMap((g) => assetStoragePaths(g));
  await Promise.all(
    paths.map((p) =>
      provider.delete(p).catch((err) => console.warn("[ghost-assets] storage delete:", err)),
    ),
  );

  const { data: gone, error: delErr } = await db
    .from("storage_assets")
    .delete()
    .in(
      "id",
      ghosts.map((g) => g.id),
    )
    .is("etag", null)
    .select("id");
  if (delErr) throw new Error(`ghost row delete failed: ${delErr.message}`);

  const goneIds = new Set(((gone ?? []) as { id: string }[]).map((r) => r.id));
  result.deleted = goneIds.size;
  result.releasedBytes = ghosts
    .filter((g) => goneIds.has(g.id))
    .reduce((s, g) => s + Number(g.bytes || 0), 0);
  return result;
}
