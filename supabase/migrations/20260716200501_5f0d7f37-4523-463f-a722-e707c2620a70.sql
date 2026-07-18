
ALTER TABLE public.storage_assets
  ADD COLUMN IF NOT EXISTS derivatives JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS webp_status TEXT NOT NULL DEFAULT 'pending';

CREATE TABLE IF NOT EXISTS public.storage_pipeline_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES public.storage_assets(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('thumb','webp','avif')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','ready','failed')),
  attempts INT NOT NULL DEFAULT 0,
  error TEXT,
  output_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.storage_pipeline_jobs TO authenticated;
GRANT ALL ON public.storage_pipeline_jobs TO service_role;

ALTER TABLE public.storage_pipeline_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner manages pipeline jobs"
  ON public.storage_pipeline_jobs FOR ALL
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

CREATE INDEX IF NOT EXISTS storage_pipeline_jobs_asset_idx ON public.storage_pipeline_jobs(asset_id);
CREATE INDEX IF NOT EXISTS storage_pipeline_jobs_status_idx ON public.storage_pipeline_jobs(status);

CREATE TRIGGER trg_pipeline_jobs_updated
  BEFORE UPDATE ON public.storage_pipeline_jobs
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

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
        avif_status  = CASE WHEN avif_status  = 'ready' THEN avif_status  ELSE 'queued' END
    WHERE id = _asset;

  RETURN QUERY
    INSERT INTO public.storage_pipeline_jobs(asset_id, owner_id, kind)
    SELECT _asset, _owner, k
    FROM (VALUES ('thumb'), ('webp'), ('avif')) AS v(k)
    WHERE _mime IS NULL OR _mime LIKE 'image/%'
    RETURNING *;
END; $$;

CREATE POLICY "owner reads ryzion-media"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'ryzion-media' AND owner = auth.uid());

CREATE POLICY "owner writes ryzion-media"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'ryzion-media' AND owner = auth.uid());

CREATE POLICY "owner updates ryzion-media"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'ryzion-media' AND owner = auth.uid());

CREATE POLICY "owner deletes ryzion-media"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'ryzion-media' AND owner = auth.uid());
