-- 1. Typed metadata columns
ALTER TABLE public.storage_assets
  ADD COLUMN IF NOT EXISTS module text,
  ADD COLUMN IF NOT EXISTS entity text,
  ADD COLUMN IF NOT EXISTS entity_id uuid,
  ADD COLUMN IF NOT EXISTS etag text,
  ADD COLUMN IF NOT EXISTS width integer,
  ADD COLUMN IF NOT EXISTS height integer,
  ADD COLUMN IF NOT EXISTS duration_seconds numeric(10,3);

CREATE INDEX IF NOT EXISTS idx_storage_assets_module_entity
  ON public.storage_assets (organization_id, module, entity, entity_id);

-- 2. Audit trail (append-only)
CREATE TABLE IF NOT EXISTS public.storage_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid,
  actor_id uuid,
  action text NOT NULL CHECK (action IN ('upload','delete','download','signed_url','pipeline','retier')),
  asset_id uuid,
  object_key text,
  bytes bigint,
  ip inet,
  user_agent text,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.storage_audit_events TO authenticated;
GRANT ALL ON public.storage_audit_events TO service_role;

ALTER TABLE public.storage_audit_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "audit events readable within org"
  ON public.storage_audit_events FOR SELECT
  TO authenticated
  USING (
    organization_id = public.current_org()
    AND public.is_org_member(auth.uid(), organization_id)
  );

CREATE POLICY "audit events writable by members"
  ON public.storage_audit_events FOR INSERT
  TO authenticated
  WITH CHECK (
    (actor_id IS NULL OR actor_id = auth.uid())
    AND (
      organization_id IS NULL
      OR public.is_org_member(auth.uid(), organization_id)
    )
  );

CREATE INDEX IF NOT EXISTS idx_storage_audit_events_org_created
  ON public.storage_audit_events (organization_id, created_at DESC);

CREATE TRIGGER trg_storage_audit_events_org
  BEFORE INSERT ON public.storage_audit_events
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_organization_id();

-- 3. Per-tenant usage rollup (view — always fresh, no worker needed)
CREATE OR REPLACE VIEW public.storage_usage_by_org AS
SELECT
  organization_id,
  COUNT(*)                                                              AS file_count,
  COALESCE(SUM(bytes), 0)                                               AS bytes_total,
  COUNT(*) FILTER (WHERE mime LIKE 'image/%')                           AS image_count,
  COALESCE(SUM(bytes) FILTER (WHERE mime LIKE 'image/%'), 0)            AS image_bytes,
  COUNT(*) FILTER (WHERE mime LIKE 'video/%')                           AS video_count,
  COALESCE(SUM(bytes) FILTER (WHERE mime LIKE 'video/%'), 0)            AS video_bytes,
  COUNT(*) FILTER (WHERE mime LIKE 'application/%' OR mime LIKE 'text/%') AS document_count,
  COALESCE(SUM(bytes) FILTER (WHERE mime LIKE 'application/%' OR mime LIKE 'text/%'), 0) AS document_bytes,
  MAX(created_at)                                                       AS last_upload_at
FROM public.storage_assets
WHERE organization_id IS NOT NULL
GROUP BY organization_id;

GRANT SELECT ON public.storage_usage_by_org TO authenticated;
GRANT ALL   ON public.storage_usage_by_org TO service_role;