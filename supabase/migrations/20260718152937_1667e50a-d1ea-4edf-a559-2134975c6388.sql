-- 1. Backfill orphan pipelines with the six seed stages.
INSERT INTO public.crm_stages (pipeline_id, owner_id, name, color, position, is_won, is_lost)
SELECT p.id, p.owner_id, v.name, v.color, v.position, v.is_won, v.is_lost
FROM public.crm_pipelines p
CROSS JOIN LATERAL (
  VALUES
    ('New Enquiry',   '#5B7FFF', 0, false, false),
    ('Qualified',     '#8B5CF6', 1, false, false),
    ('Proposal Sent', '#EC4899', 2, false, false),
    ('Negotiation',   '#F59E0B', 3, false, false),
    ('Booked',        '#10B981', 4, true,  false),
    ('Lost',          '#EF4444', 5, false, true)
) AS v(name, color, position, is_won, is_lost)
WHERE NOT EXISTS (
  SELECT 1 FROM public.crm_stages s WHERE s.pipeline_id = p.id
);

-- 2. Enforce one default pipeline per owner.
CREATE UNIQUE INDEX IF NOT EXISTS crm_pipelines_one_default_per_owner
  ON public.crm_pipelines (owner_id)
  WHERE is_default = true;