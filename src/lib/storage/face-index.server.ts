/**
 * Face-index worker — turns newly uploaded gallery photos into searchable 512-D face vectors.
 *
 * Server-only. It calls the Modal GPU worker (InsightFace/ArcFace) and writes
 * `gallery_face_embeddings`, which the guest selfie search (match_guest_album_faces) reads.
 *
 * This is the incremental counterpart to triggerAlbumFaceIndex's whole-album re-scan. It
 * mirrors derivatives.server.ts: claim a batch with FOR UPDATE SKIP LOCKED, do the work, mark
 * each job ready/failed, and let a stalled-job requeue + capped attempts stop runaway retries.
 * Embeddings are written PER ASSET (delete-then-insert for just that asset), never a delete-all,
 * so a guest scanning mid-event never races a half-cleared album.
 */

/** Resolve the Modal batch-index endpoint the same way face-search.functions.ts does. */
function modalIndexUrl(): string {
  return (
    process.env.MODAL_AI_INDEX_URL ||
    (process.env.MODAL_AI_WORKER_URL
      ? `${process.env.MODAL_AI_WORKER_URL.replace(/\/+$/, "")}/index_batch`
      : "")
  );
}

/** Whether the GPU indexer's URL is set in this environment. Without it nothing gets indexed. */
export function isFaceIndexConfigured(): boolean {
  return modalIndexUrl() !== "";
}

export type FaceIndexDrainResult = {
  claimed: number;
  indexed: number;
  faces: number;
  failed: number;
  skipped: number;
  errors: { jobId: string; error: string }[];
};

type FaceJob = {
  id: string;
  asset_id: string;
  album_id: string;
  organization_id: string;
};

/**
 * Claim and index a batch of queued photos.
 *
 * Runs as service_role: the queue is cross-tenant by nature. Every job carries its own asset,
 * album and organization, and the object key is read from the asset row, never from a caller.
 */
export async function drainFaceIndexQueue(limit = 4): Promise<FaceIndexDrainResult> {
  const result: FaceIndexDrainResult = {
    claimed: 0,
    indexed: 0,
    faces: 0,
    failed: 0,
    skipped: 0,
    errors: [],
  };

  const url = modalIndexUrl();
  // Not configured → claim nothing, so a misconfigured deploy does not burn every job's
  // attempts (and silently fail them) before anyone notices the GPU endpoint is missing.
  if (!url) return result;

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // claim_face_index_jobs / requeue_stalled_face_index_jobs are not in the generated types yet
  // (they ship with 20261017120000 and types.ts is regenerated separately), same as the
  // derivative worker.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = supabaseAdmin as any;

  await admin.rpc("requeue_stalled_face_index_jobs");

  const { data: jobs, error: claimErr } = await admin.rpc("claim_face_index_jobs", {
    _limit: limit,
  });
  if (claimErr) throw new Error(`claim failed: ${claimErr.message}`);
  result.claimed = jobs?.length ?? 0;
  if (!result.claimed) return result;

  const { getStorageProvider } = await import("../../storage/storage.service");
  const { resolveVariantPath } = await import("../../storage/provider");
  const provider = await getStorageProvider();

  // A transient error puts the job back to 'queued' (it retries until attempts run out) and
  // flags the asset 'failed' for visibility.
  const markFailed = async (job: FaceJob, message: string) => {
    await admin
      .from("gallery_face_index_jobs")
      .update({ status: "queued", error: message.slice(0, 500) })
      .eq("id", job.id);
    await admin
      .from("storage_assets")
      .update({ face_index_status: "failed" })
      .eq("id", job.asset_id);
    result.failed++;
    result.errors.push({ jobId: job.id, error: message });
  };

  // 1. Sign a short-TTL GET per asset and build the batch the Modal worker expects.
  const albums = new Set<string>();
  const jobByAsset = new Map<string, FaceJob>();
  let batch: { asset_id: string; url: string }[] = [];
  // Original-file URLs for the photos sent as a smaller derivative, for the fallback below.
  const originalUrlByAsset = new Map<string, string>();

  for (const job of jobs as FaceJob[]) {
    albums.add(job.album_id);
    jobByAsset.set(job.asset_id, job);
  }

  // One query for the whole batch rather than one per photo.
  const { data: assetRows } = await admin
    .from("storage_assets")
    .select("id, path, derivatives")
    .in(
      "id",
      (jobs as FaceJob[]).map((j) => j.asset_id),
    );
  const assetById = new Map<string, { path: string | null; derivatives: unknown }>(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (assetRows ?? []).map((a: any) => [a.id, a]),
  );

  for (const job of jobs as FaceJob[]) {
    try {
      const asset = assetById.get(job.asset_id);
      if (!asset?.path) throw new Error("asset row or path missing");
      // Send the GPU the ~1800px webp derivative when it exists, not the original. A camera
      // JPEG is ~10 MB; the webp is a few hundred KB, so the worker spends seconds downloading
      // a batch instead of most of a minute, and face detection is just as good at 1800px.
      // Falls back to the original when the derivative isn't rendered yet (a just-uploaded
      // photo). Bounding boxes are then in that image's pixel space; nothing draws them today.
      const source = resolveVariantPath(asset.path, asset.derivatives, "webp");
      const signed = await provider.signGet(source, 1800);
      if (!signed?.url) throw new Error("failed to sign source URL");
      batch.push({ asset_id: job.asset_id, url: signed.url });
      if (source !== asset.path) {
        originalUrlByAsset.set(job.asset_id, (await provider.signGet(asset.path, 1800)).url);
      }
    } catch (e) {
      await markFailed(job, e instanceof Error ? e.message : String(e));
    }
  }

  // 2. One GPU round-trip for the whole batch (same shape triggerAlbumFaceIndex sends).
  if (batch.length) {
    type IndexedFace = {
      asset_id: string;
      bounding_box: unknown;
      embedding: number[];
      confidence?: number;
    };
    const indexBatch = async (photos: { asset_id: string; url: string }[]) => {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photos }),
      });
      const data = await res.json();
      if (!data?.success || !Array.isArray(data.faces)) {
        throw new Error(data?.error || "face indexer returned no faces array");
      }
      return data.faces as IndexedFace[];
    };

    let faces: IndexedFace[] = [];
    try {
      faces = await indexBatch(batch);
      // Safety net for the derivative switch above: if a batch sent as webp comes back with no
      // faces at all, the worker may not be able to decode webp and is failing quietly. Retry
      // that batch once with the originals so photos are never marked indexed with no faces by
      // mistake. (A batch of 8 event photos with genuinely no faces is rare, so this rarely
      // costs a second round-trip.)
      if (faces.length === 0 && originalUrlByAsset.size > 0) {
        batch = batch.map((b) => ({ ...b, url: originalUrlByAsset.get(b.asset_id) ?? b.url }));
        faces = await indexBatch(batch);
      }
    } catch (e) {
      // Whole-batch outage: requeue every job in the batch rather than losing the photos.
      const message = e instanceof Error ? e.message : String(e);
      for (const b of batch) {
        const job = jobByAsset.get(b.asset_id);
        if (job) await markFailed(job, message);
      }
      batch = [];
    }

    // 3. Write embeddings per asset. Delete-then-insert scoped to a single asset_id keeps a
    //    retried job idempotent (no duplicate faces) without ever clearing the whole album.
    if (batch.length) {
      const facesByAsset = new Map<string, typeof faces>();
      for (const f of faces) {
        if (!f?.asset_id) continue;
        const arr = facesByAsset.get(f.asset_id) ?? [];
        arr.push(f);
        facesByAsset.set(f.asset_id, arr);
      }

      for (const b of batch) {
        const job = jobByAsset.get(b.asset_id);
        if (!job) continue;
        try {
          const assetFaces = facesByAsset.get(b.asset_id) ?? [];
          await admin.from("gallery_face_embeddings").delete().eq("asset_id", b.asset_id);
          if (assetFaces.length) {
            const rows = assetFaces.map((f) => ({
              organization_id: job.organization_id,
              album_id: job.album_id,
              asset_id: b.asset_id,
              bounding_box: f.bounding_box,
              embedding: f.embedding,
              confidence: f.confidence ?? 1.0,
            }));
            const { error: insErr } = await admin.from("gallery_face_embeddings").insert(rows);
            if (insErr) throw new Error(insErr.message);
          }
          // A photo with zero faces is still successfully indexed — it just matches no one.
          await admin
            .from("storage_assets")
            .update({ face_index_status: "done", face_indexed_at: new Date().toISOString() })
            .eq("id", b.asset_id);
          await admin
            .from("gallery_face_index_jobs")
            .update({ status: "ready", error: null, faces_count: assetFaces.length })
            .eq("id", job.id);
          result.indexed++;
          result.faces += assetFaces.length;
        } catch (e) {
          await markFailed(job, e instanceof Error ? e.message : String(e));
        }
      }
    }
  }

  // 4. Recompute each touched album's rollups from source. Cheaper than it looks (indexed
  //    counts) and immune to the counter drift that incrementing by hand would accumulate.
  for (const albumId of albums) {
    await recomputeAlbumRollup(admin, albumId);
  }

  return result;
}

/**
 * Rebuild gallery_albums' AI counters/status from the current rows. 'processing' while any job
 * is still queued/running for the album, 'completed' once they drain.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function recomputeAlbumRollup(admin: any, albumId: string): Promise<void> {
  const [{ count: donePhotos }, { count: totalFaces }, { count: pending }] = await Promise.all([
    admin
      .from("storage_assets")
      .select("id", { count: "exact", head: true })
      .eq("album_id", albumId)
      .eq("face_index_status", "done"),
    admin
      .from("gallery_face_embeddings")
      .select("id", { count: "exact", head: true })
      .eq("album_id", albumId),
    admin
      .from("gallery_face_index_jobs")
      .select("id", { count: "exact", head: true })
      .eq("album_id", albumId)
      .in("status", ["queued", "running"]),
  ]);

  await admin
    .from("gallery_albums")
    .update({
      ai_indexed_photos_count: donePhotos ?? 0,
      ai_total_faces_count: totalFaces ?? 0,
      ai_indexing_status: (pending ?? 0) > 0 ? "processing" : "completed",
      ai_last_scanned_at: new Date().toISOString(),
    })
    .eq("id", albumId);
}
