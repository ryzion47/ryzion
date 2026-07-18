
-- CRM Leads / Pipeline / Wedding Countdowns

CREATE TABLE public.crm_pipelines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_pipelines TO authenticated;
GRANT ALL ON public.crm_pipelines TO service_role;
ALTER TABLE public.crm_pipelines ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own pipelines" ON public.crm_pipelines FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE TABLE public.crm_stages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pipeline_id UUID NOT NULL REFERENCES public.crm_pipelines(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#5B7FFF',
  position INT NOT NULL DEFAULT 0,
  is_won BOOLEAN NOT NULL DEFAULT false,
  is_lost BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_stages TO authenticated;
GRANT ALL ON public.crm_stages TO service_role;
ALTER TABLE public.crm_stages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own stages" ON public.crm_stages FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE TABLE public.crm_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pipeline_id UUID NOT NULL REFERENCES public.crm_pipelines(id) ON DELETE CASCADE,
  stage_id UUID NOT NULL REFERENCES public.crm_stages(id) ON DELETE RESTRICT,
  couple_name TEXT NOT NULL,
  contact_email TEXT,
  contact_phone TEXT,
  city TEXT,
  event_type TEXT,
  wedding_date DATE,
  budget_amount NUMERIC(12,2),
  currency TEXT NOT NULL DEFAULT 'INR',
  source TEXT,
  notes TEXT,
  position INT NOT NULL DEFAULT 0,
  score INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  last_activity_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_leads TO authenticated;
GRANT ALL ON public.crm_leads TO service_role;
ALTER TABLE public.crm_leads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own leads" ON public.crm_leads FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE INDEX crm_leads_stage_idx ON public.crm_leads(stage_id, position);
CREATE INDEX crm_leads_pipeline_idx ON public.crm_leads(pipeline_id);
CREATE INDEX crm_leads_wedding_idx ON public.crm_leads(wedding_date);

CREATE TRIGGER trg_pipelines_touch BEFORE UPDATE ON public.crm_pipelines FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE TRIGGER trg_stages_touch BEFORE UPDATE ON public.crm_stages FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE TRIGGER trg_leads_touch BEFORE UPDATE ON public.crm_leads FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- Bootstrap a default pipeline & stages when a lead is inserted without one
CREATE OR REPLACE FUNCTION public.ensure_default_pipeline(_user UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid UUID;
BEGIN
  SELECT id INTO pid FROM public.crm_pipelines WHERE owner_id = _user AND is_default = true LIMIT 1;
  IF pid IS NULL THEN
    INSERT INTO public.crm_pipelines(owner_id, name, is_default) VALUES (_user, 'Wedding Sales', true) RETURNING id INTO pid;
    INSERT INTO public.crm_stages(pipeline_id, owner_id, name, color, position, is_won, is_lost) VALUES
      (pid, _user, 'New Enquiry', '#5B7FFF', 0, false, false),
      (pid, _user, 'Qualified', '#8B5CF6', 1, false, false),
      (pid, _user, 'Proposal Sent', '#EC4899', 2, false, false),
      (pid, _user, 'Negotiation', '#F59E0B', 3, false, false),
      (pid, _user, 'Booked', '#10B981', 4, true, false),
      (pid, _user, 'Lost', '#EF4444', 5, false, true);
  END IF;
  RETURN pid;
END; $$;
