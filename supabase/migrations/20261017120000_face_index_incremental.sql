-- Migration: 20261017120000_face_index_incremental.sql
-- Description: Incremental, auto-triggered face indexing.
--
-- The original AI face scan (20260815000000) only ran as a manual, whole-album job:
-- triggerAlbumFaceIndex DELETES every embedding for the album and re-indexes all photos on
-- each press. That is fine for a one-shot "index this finished gallery", but it cannot keep
-- up with a live event — two photographers at a dandiya shooting into the album while guests
-- are already scanning the QR. Re-paying the GPU for every photo on every new shot, and
-- racing a guest's scan against a half-deleted embedding set, does not scale.
--
-- This adds a per-asset face-index queue that mirrors the proven derivative pipeline
-- (storage_pipeline_jobs + claim_derivative_jobs + requeue_stalled_derivative_jobs): a photo
-- is enqueued the moment its upload finalizes, a worker claims and indexes only NEW photos,
-- and embeddings are inserted per asset (never a delete-all). The guest match RPC and the
-- embeddings table are unchanged.

BEGIN;

-- 1. Per-asset face-index status on storage_assets.
--    Vocabulary mirrors the derivative *_status columns, plus 'processing'/'done' for the
--    GPU stages and 'skipped' for non-image / non-album assets that are never indexed.
ALTER TABLE public.storage_assets
  ADD COLUMN IF NOT EXISTS face_index_status TEXT NOT NULL DEFAULT 'idle'
    CHECK (face_index_status IN ('idle', 'queued', 'processing', 'done', 'failed', 'skipped')),
  ADD COLUMN IF NOT EXISTS face_indexed_at TIMESTAMPTZ;

-- Lets the worker and the album rollup count not-yet-indexed photos per album cheaply.
CREATE INDEX IF NOT EXISTS storage_assets_face_index_status_idx
  ON public.storage_assets(album_id, face_index_status);

-- 2. The face-index job queue. Separate table from storage_pipeline_jobs because the work,
--    the worker and the retry semantics differ, and because a face job is scoped to an album
--    and an organization, not just an owner.
CREATE TABLE IF NOT EXISTS public.gallery_face_index_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES public.storage_assets(id) ON DELETE CASCADE,
  album_id UUID NOT NULL REFERENCES public.gallery_albums(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'ready', 'failed')),
  attempts INT NOT NULL DEFAULT 0,
  faces_count INT NOT NULL DEFAULT 0,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.gallery_face_index_jobs TO authenticated;
GRANT ALL ON public.gallery_face_index_jobs TO service_role;

ALTER TABLE public.gallery_face_index_jobs ENABLE ROW LEVEL SECURITY;

-- Studio staff can see their own org's queue (for a progress UI); the worker runs as
-- service_role and bypasses RLS, as with the derivative queue.
CREATE POLICY "org members read face index jobs"
  ON public.gallery_face_index_jobs FOR SELECT TO authenticated
  USING (
    organization_id = public.current_org()
    AND public.is_org_member(auth.uid(), organization_id)
  );

-- Reuse the shared updated_at trigger (the same one storage_pipeline_jobs uses), so
-- requeue_stalled_face_index_jobs can detect abandoned 'running' rows by updated_at.
CREATE TRIGGER trg_face_index_jobs_updated
  BEFORE UPDATE ON public.gallery_face_index_jobs
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

CREATE INDEX IF NOT EXISTS gallery_face_index_jobs_claim_idx
  ON public.gallery_face_index_jobs(status, created_at) WHERE status = 'queued';
CREATE INDEX IF NOT EXISTS gallery_face_index_jobs_asset_idx
  ON public.gallery_face_index_jobs(asset_id);

-- 3. Enqueue one asset for face indexing. Called from finalizeUpload (as the uploading user)
--    and from the manual backfill / worker (as service_role).
--
--    Ownership check mirrors enqueue_derivative_jobs: an authenticated caller may enqueue only
--    their own upload; service_role (auth.uid() IS NULL) is trusted and skips the check. The
--    plan gate (Growth/Enterprise) lives in the server fn, not here — this function only
--    decides *eligibility* (gallery-album image, not already done) and dedupes open jobs.
CREATE OR REPLACE FUNCTION public.enqueue_face_index_job(_asset UUID)
RETURNS SETOF public.gallery_face_index_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _owner UUID;
  _org UUID;
  _album UUID;
  _mime TEXT;
  _status TEXT;
BEGIN
  SELECT owner_id, organization_id, album_id, mime, face_index_status
    INTO _owner, _org, _album, _mime, _status
    FROM public.storage_assets WHERE id = _asset;
  IF _owner IS NULL THEN RAISE EXCEPTION 'asset not found'; END IF;
  IF auth.uid() IS NOT NULL AND _owner <> auth.uid() THEN RAISE EXCEPTION 'forbidden'; END IF;

  -- Only gallery-album images are face-indexed. Anything else is marked skipped so album
  -- rollups treat it as intentionally absent, and nothing is enqueued.
  IF _album IS NULL OR _mime IS NULL OR _mime NOT LIKE 'image/%' THEN
    UPDATE public.storage_assets SET face_index_status = 'skipped' WHERE id = _asset;
    RETURN;
  END IF;

  -- Already indexed → leave it. A re-index means deleting the asset's embeddings first (the
  -- manual backfill does that explicitly); this auto path never re-does completed work.
  IF _status = 'done' THEN
    RETURN;
  END IF;

  UPDATE public.storage_assets SET face_index_status = 'queued' WHERE id = _asset;

  -- Nudge the album into a visible "working" state. Leave 'processing' alone so a drain in
  -- flight is not downgraded.
  UPDATE public.gallery_albums
     SET ai_indexing_status = 'queued'
   WHERE id = _album AND ai_indexing_status IS DISTINCT FROM 'processing';

  -- One open job per asset: a second finalize (or a double-click) must not double-bill the GPU.
  RETURN QUERY
    INSERT INTO public.gallery_face_index_jobs (asset_id, album_id, organization_id)
    SELECT _asset, _album, _org
    WHERE NOT EXISTS (
      SELECT 1 FROM public.gallery_face_index_jobs j
       WHERE j.asset_id = _asset AND j.status IN ('queued', 'running')
    )
    RETURNING *;
END; $$;

REVOKE ALL ON FUNCTION public.enqueue_face_index_job(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enqueue_face_index_job(UUID) TO authenticated, service_role;

-- 4. Claim a batch for the worker. FOR UPDATE SKIP LOCKED so overlapping drains (a
--    post-upload kick racing the cron) divide the queue instead of double-indexing. Attempts
--    bump on claim so a job that crashes the worker outright still ages out after 3 tries.
CREATE OR REPLACE FUNCTION public.claim_face_index_jobs(_limit INT DEFAULT 4)
RETURNS SETOF public.gallery_face_index_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.gallery_face_index_jobs j
     SET status = 'running',
         attempts = j.attempts + 1
   WHERE j.id IN (
     SELECT c.id
       FROM public.gallery_face_index_jobs c
      WHERE c.status = 'queued'
        AND c.attempts < 3
      ORDER BY c.created_at
      LIMIT GREATEST(_limit, 0)
      FOR UPDATE SKIP LOCKED
   )
  RETURNING j.*;
END; $$;

REVOKE ALL ON FUNCTION public.claim_face_index_jobs(INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_face_index_jobs(INT) TO service_role;

-- 5. Re-queue jobs stuck 'running' past 15 minutes (a worker died mid-flight), failing them
--    once attempts are exhausted. Same policy as requeue_stalled_derivative_jobs.
CREATE OR REPLACE FUNCTION public.requeue_stalled_face_index_jobs()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _n INT;
BEGIN
  UPDATE public.gallery_face_index_jobs
     SET status = CASE WHEN attempts >= 3 THEN 'failed' ELSE 'queued' END,
         error = CASE WHEN attempts >= 3 THEN 'abandoned after 3 attempts' ELSE error END
   WHERE status = 'running'
     AND updated_at < now() - INTERVAL '15 minutes';
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END; $$;

REVOKE ALL ON FUNCTION public.requeue_stalled_face_index_jobs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.requeue_stalled_face_index_jobs() TO service_role;

COMMIT;
