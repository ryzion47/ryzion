CREATE TABLE public.crm_tasks (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id UUID NOT NULL,
  lead_id UUID REFERENCES public.crm_leads(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  notes TEXT,
  priority TEXT NOT NULL DEFAULT 'med' CHECK (priority IN ('low','med','high')),
  status TEXT NOT NULL DEFAULT 'backlog' CHECK (status IN ('backlog','in_progress','review','done')),
  due_date DATE,
  assignee TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_tasks TO authenticated;
GRANT ALL ON public.crm_tasks TO service_role;

ALTER TABLE public.crm_tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage their tasks" ON public.crm_tasks
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE INDEX crm_tasks_owner_status_pos_idx ON public.crm_tasks(owner_id, status, position);
CREATE INDEX crm_tasks_owner_due_idx ON public.crm_tasks(owner_id, due_date);

CREATE TRIGGER crm_tasks_touch_updated_at
  BEFORE UPDATE ON public.crm_tasks
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();