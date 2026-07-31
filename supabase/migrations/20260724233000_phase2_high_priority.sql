-- Phase 2 High Priority Migration (Tasks H-1 & H-2):
-- 1. Create core clients table
CREATE TABLE IF NOT EXISTS public.clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.clients TO authenticated;
GRANT ALL ON public.clients TO service_role;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_clients_org ON public.clients(organization_id);
CREATE INDEX IF NOT EXISTS idx_clients_user ON public.clients(user_id);

DROP POLICY IF EXISTS "org members manage clients" ON public.clients;
CREATE POLICY "org members manage clients" ON public.clients
  FOR ALL TO authenticated
  USING (
    (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
    OR user_id = auth.uid()
  )
  WITH CHECK (
    organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id)
  );

DROP TRIGGER IF EXISTS set_organization_id ON public.clients;
CREATE TRIGGER set_organization_id
  BEFORE INSERT ON public.clients
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_organization_id();

DROP TRIGGER IF EXISTS t_clients_upd ON public.clients;
CREATE TRIGGER t_clients_upd
  BEFORE UPDATE ON public.clients
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- 2. Create core events table
CREATE TABLE IF NOT EXISTS public.events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  event_type public.event_type_enum NOT NULL DEFAULT 'wedding',
  event_date DATE,
  venue_address TEXT,
  budget_amount NUMERIC(12,2),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'planning' CHECK (status IN ('lead','planning','confirmed','completed','archived','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.events TO authenticated;
GRANT ALL ON public.events TO service_role;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_events_org ON public.events(organization_id);
CREATE INDEX IF NOT EXISTS idx_events_client ON public.events(client_id);
CREATE INDEX IF NOT EXISTS idx_events_date ON public.events(event_date);

DROP POLICY IF EXISTS "org members manage events" ON public.events;
CREATE POLICY "org members manage events" ON public.events
  FOR ALL TO authenticated
  USING (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
  WITH CHECK (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id));

DROP TRIGGER IF EXISTS set_organization_id ON public.events;
CREATE TRIGGER set_organization_id
  BEFORE INSERT ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_organization_id();

DROP TRIGGER IF EXISTS t_events_upd ON public.events;
CREATE TRIGGER t_events_upd
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- 3. Link event_id and client_id to tenant tables
ALTER TABLE public.crm_leads
  ADD COLUMN IF NOT EXISTS client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS event_id UUID REFERENCES public.events(id) ON DELETE SET NULL;

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS event_id UUID REFERENCES public.events(id) ON DELETE SET NULL;

ALTER TABLE public.gallery_albums
  ADD COLUMN IF NOT EXISTS event_id UUID REFERENCES public.events(id) ON DELETE SET NULL;

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS client_id UUID REFERENCES public.clients(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS event_id UUID REFERENCES public.events(id) ON DELETE SET NULL;

-- 4. High Priority Composite Indexes (Task H-2)
CREATE INDEX IF NOT EXISTS idx_crm_leads_org_stage ON public.crm_leads(organization_id, stage_id);
CREATE INDEX IF NOT EXISTS idx_invoices_org_status ON public.invoices(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_gallery_albums_org ON public.gallery_albums(organization_id);
