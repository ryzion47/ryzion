
CREATE TABLE IF NOT EXISTS public.jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','done','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_until TIMESTAMPTZ,
  error TEXT,
  organization_id UUID,
  owner_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS jobs_due_idx ON public.jobs(kind, status, run_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS jobs_org_idx ON public.jobs(organization_id);

GRANT SELECT ON public.jobs TO authenticated;
GRANT ALL ON public.jobs TO service_role;

ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Superadmins read all jobs"
  ON public.jobs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin'));

CREATE POLICY "Org members read own jobs"
  ON public.jobs FOR SELECT TO authenticated
  USING (organization_id IS NOT NULL AND public.is_org_member(auth.uid(), organization_id));

CREATE OR REPLACE FUNCTION public.tg_jobs_touch()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS jobs_touch ON public.jobs;
CREATE TRIGGER jobs_touch BEFORE UPDATE ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.tg_jobs_touch();

-- Atomic claim: lease up to _limit due jobs of the given kinds. Service-role only.
CREATE OR REPLACE FUNCTION public.claim_jobs(_kinds TEXT[], _limit INTEGER, _lease_seconds INTEGER DEFAULT 60)
RETURNS SETOF public.jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.jobs j
     SET status = 'running',
         attempts = j.attempts + 1,
         locked_until = now() + make_interval(secs => _lease_seconds)
   WHERE j.id IN (
     SELECT id FROM public.jobs
      WHERE status = 'pending'
        AND kind = ANY(_kinds)
        AND run_at <= now()
        AND (locked_until IS NULL OR locked_until < now())
      ORDER BY run_at
      LIMIT _limit
      FOR UPDATE SKIP LOCKED
   )
  RETURNING j.*;
END; $$;

REVOKE ALL ON FUNCTION public.claim_jobs(TEXT[], INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_jobs(TEXT[], INTEGER, INTEGER) TO service_role;

-- Aggregated stats for admin dashboard.
CREATE OR REPLACE VIEW public.job_stats AS
  SELECT kind,
         COUNT(*) FILTER (WHERE status = 'pending')  AS pending,
         COUNT(*) FILTER (WHERE status = 'running')  AS running,
         COUNT(*) FILTER (WHERE status = 'failed')   AS failed,
         COUNT(*) FILTER (WHERE status = 'done')     AS done
    FROM public.jobs
   GROUP BY kind;

GRANT SELECT ON public.job_stats TO authenticated;
