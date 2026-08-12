-- The derivative pipeline has never run a single job, and not because nothing consumed the
-- queue -- nothing ever reached the queue.
--
-- storage_assets.{thumb,avif}_status were created with
--     CHECK (... IN ('pending','ready','failed','skipped'))
-- and enqueue_derivative_jobs (20260716200501) sets them to 'queued'. So the function raises
-- 23514 every time, the INSERT into storage_pipeline_jobs rolls back with it, and
-- finalizeUpload -- which calls it for every image -- returns a 500 after the bytes are
-- already in the bucket. Confirmed by executing the RPC against dev:
--
--     23514 | new row for relation "storage_assets" violates check constraint
--             "storage_assets_avif_status_check"
--
-- That is why the bucket holds objects whose assets are still 'pending' with an empty queue.
-- webp_status escaped it only because 20260716200501 added that column with no CHECK at all.

ALTER TABLE public.storage_assets
  DROP CONSTRAINT IF EXISTS storage_assets_thumb_status_check;
ALTER TABLE public.storage_assets
  DROP CONSTRAINT IF EXISTS storage_assets_avif_status_check;
ALTER TABLE public.storage_assets
  DROP CONSTRAINT IF EXISTS storage_assets_webp_status_check;

-- One vocabulary for all three, now including the value the enqueue function actually writes.
-- 'skipped' is kept for non-images and for formats a source cannot produce.
ALTER TABLE public.storage_assets
  ADD CONSTRAINT storage_assets_thumb_status_check
  CHECK (thumb_status IN ('pending', 'queued', 'ready', 'failed', 'skipped'));
ALTER TABLE public.storage_assets
  ADD CONSTRAINT storage_assets_webp_status_check
  CHECK (webp_status IN ('pending', 'queued', 'ready', 'failed', 'skipped'));
ALTER TABLE public.storage_assets
  ADD CONSTRAINT storage_assets_avif_status_check
  CHECK (avif_status IN ('pending', 'queued', 'ready', 'failed', 'skipped'));

-- ---------------------------------------------------------------------------
-- Claiming jobs
-- ---------------------------------------------------------------------------

-- FOR UPDATE SKIP LOCKED so two concurrent workers -- two cron ticks overlapping, or a
-- fire-and-forget drain racing the schedule -- cannot claim the same job. Without it the
-- worker would re-encode the same image twice and bill two B2 uploads for one derivative.
--
-- Attempts are bumped on claim, not on failure: a job that crashes the worker outright never
-- reaches the failure path, and would otherwise be retried forever.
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
      ORDER BY c.created_at
      LIMIT GREATEST(_limit, 0)
      FOR UPDATE SKIP LOCKED
   )
  RETURNING j.*;
END; $$;

-- Workers run as service_role. `authenticated` has no business claiming another tenant's
-- jobs, and the SECURITY DEFINER body does no ownership check because it is not meant to be
-- reachable by users at all.
REVOKE ALL ON FUNCTION public.claim_derivative_jobs(INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_derivative_jobs(INT) TO service_role;

-- Jobs that exhausted their attempts should not sit in 'running' forever if a worker died
-- mid-flight. Anything running for over 15 minutes is considered abandoned and re-queued.
CREATE OR REPLACE FUNCTION public.requeue_stalled_derivative_jobs()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _n INT;
BEGIN
  UPDATE public.storage_pipeline_jobs
     SET status = CASE WHEN attempts >= 3 THEN 'failed' ELSE 'queued' END,
         error = CASE WHEN attempts >= 3 THEN 'abandoned after 3 attempts' ELSE error END
   WHERE status = 'running'
     AND updated_at < now() - INTERVAL '15 minutes';
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END; $$;

REVOKE ALL ON FUNCTION public.requeue_stalled_derivative_jobs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.requeue_stalled_derivative_jobs() TO service_role;

CREATE INDEX IF NOT EXISTS storage_pipeline_jobs_claim_idx
  ON public.storage_pipeline_jobs(status, created_at)
  WHERE status = 'queued';
