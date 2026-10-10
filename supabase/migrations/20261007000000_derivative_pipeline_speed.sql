-- Make gallery thumbnails appear fast (Pixieset-style), without new infra or cost.
--
-- Two bottlenecks made a freshly-uploaded album sit on slow on-the-fly resizes of full
-- originals for up to an hour before real derivatives existed:
--
--   1. Every image enqueued THREE jobs — thumb, webp AND avif — but no gallery surface ever
--      requests the avif variant. The grid reads `thumb`; the lightbox reads `webp`; the CDN
--      fallback already negotiates avif on the fly via the Accept header. So a third of all
--      rendering work produced a derivative nothing displays, delaying the two that matter.
--
--   2. claim_derivative_jobs was strict FIFO (ORDER BY created_at), so grid thumbnails — the
--      thing the user actually stares at on folder open — were interleaved behind every
--      lightbox (and formerly avif) job for earlier photos.
--
-- Fix: enqueue only thumb + webp, mark avif 'skipped' so nothing waits on it, and claim
-- thumbs before webp so the whole grid completes before any lightbox preview is rendered.

begin;

-- 1. Enqueue only the derivatives the UI serves. avif is marked 'skipped' (not 'queued') so
--    status rollups treat it as intentionally absent rather than perpetually pending.
CREATE OR REPLACE FUNCTION public.enqueue_derivative_jobs(_asset UUID)
RETURNS SETOF public.storage_pipeline_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _owner UUID;
  _mime TEXT;
BEGIN
  SELECT owner_id, mime INTO _owner, _mime FROM public.storage_assets WHERE id = _asset;
  IF _owner IS NULL THEN RAISE EXCEPTION 'asset not found'; END IF;
  IF _owner <> auth.uid() THEN RAISE EXCEPTION 'forbidden'; END IF;

  UPDATE public.storage_assets
    SET thumb_status = CASE WHEN thumb_status = 'ready' THEN thumb_status ELSE 'queued' END,
        webp_status  = CASE WHEN webp_status  = 'ready' THEN webp_status  ELSE 'queued' END,
        -- avif is no longer generated: nothing reads it, and the CDN serves avif on the fly
        -- from the Accept header when a width is requested. Mark it skipped so it never shows
        -- as an outstanding derivative.
        avif_status  = CASE WHEN avif_status  = 'ready' THEN avif_status  ELSE 'skipped' END
    WHERE id = _asset;

  RETURN QUERY
    INSERT INTO public.storage_pipeline_jobs(asset_id, owner_id, kind)
    SELECT _asset, _owner, k
    FROM (VALUES ('thumb'), ('webp')) AS v(k)
    WHERE _mime IS NULL OR _mime LIKE 'image/%'
    RETURNING *;
END; $$;

-- 2. Claim thumbnails before anything else. (kind = 'thumb') DESC puts every grid thumb
--    ahead of every lightbox webp; created_at keeps photos in upload order within each kind.
CREATE OR REPLACE FUNCTION public.claim_derivative_jobs(_limit INT DEFAULT 5)
RETURNS SETOF public.storage_pipeline_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.storage_pipeline_jobs j
     SET status = 'running',
         attempts = j.attempts + 1
   WHERE j.id IN (
     SELECT c.id
       FROM public.storage_pipeline_jobs c
      WHERE c.status = 'queued'
        AND c.attempts < 3
      ORDER BY (c.kind = 'thumb') DESC, c.created_at
      LIMIT GREATEST(_limit, 0)
      FOR UPDATE SKIP LOCKED
   )
  RETURNING j.*;
END; $$;

-- 3. Drop any avif jobs already sitting in the queue from before this change, and stop
--    existing assets from reporting avif as pending. Nothing renders them, so they are pure
--    queue weight competing with the thumbs and webps the gallery needs.
DELETE FROM public.storage_pipeline_jobs WHERE kind = 'avif' AND status <> 'ready';

UPDATE public.storage_assets
   SET avif_status = 'skipped'
 WHERE avif_status IN ('pending', 'queued', 'failed');

commit;
