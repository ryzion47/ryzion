-- Phase 1 Critical Security Migration (Tasks C-1 & C-2):
-- 1. Drop all legacy owner_id = auth.uid() permissive RLS policies on tenant tables.
-- 2. Create canonical org-scoped RLS policies requiring organization_id = current_org() AND is_org_member(auth.uid(), organization_id).
-- 3. Add organization_id column, backfill from owner profile, add FK constraint, index, trigger, and org-scoped RLS policies for:
--    - invitation_accounts
--    - invitation_orders
--    - user_module_permissions

-- ==========================================
-- 1. DROP LEGACY PERMISSIVE POLICIES
-- ==========================================

DROP POLICY IF EXISTS "own leads" ON public.crm_leads;
DROP POLICY IF EXISTS "own pipelines" ON public.crm_pipelines;
DROP POLICY IF EXISTS "own stages" ON public.crm_stages;
DROP POLICY IF EXISTS "Owners manage their tasks" ON public.crm_tasks;
DROP POLICY IF EXISTS "Owner manages invoices" ON public.invoices;
DROP POLICY IF EXISTS "Owner manages payments" ON public.payments;
DROP POLICY IF EXISTS "Owners manage their projects" ON public.projects;
DROP POLICY IF EXISTS "Users manage own calendar events" ON public.calendar_events;
DROP POLICY IF EXISTS "Owners manage team members" ON public.team_members;
DROP POLICY IF EXISTS "Owners manage attendance" ON public.team_attendance;
DROP POLICY IF EXISTS "Owners manage own invites" ON public.wedding_invites;
DROP POLICY IF EXISTS "Owners manage sites" ON public.builder_sites;
DROP POLICY IF EXISTS "Owners manage versions" ON public.builder_versions;
DROP POLICY IF EXISTS "Owners manage ai generations" ON public.builder_ai_generations;
DROP POLICY IF EXISTS "owner manages pipeline jobs" ON public.storage_pipeline_jobs;

-- ==========================================
-- 2. CREATE CANONICAL ORG-SCOPED RLS POLICIES
-- ==========================================

-- CRM Leads
DROP POLICY IF EXISTS "org members manage leads" ON public.crm_leads;
CREATE POLICY "org members manage leads" ON public.crm_leads
  FOR ALL TO authenticated
  USING (
    (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
    OR auth.uid() = client_user_id
  )
  WITH CHECK (
    organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id)
  );

-- CRM Pipelines
DROP POLICY IF EXISTS "org members manage pipelines" ON public.crm_pipelines;
CREATE POLICY "org members manage pipelines" ON public.crm_pipelines
  FOR ALL TO authenticated
  USING (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
  WITH CHECK (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id));

-- CRM Stages
DROP POLICY IF EXISTS "org members manage stages" ON public.crm_stages;
CREATE POLICY "org members manage stages" ON public.crm_stages
  FOR ALL TO authenticated
  USING (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
  WITH CHECK (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id));

-- CRM Tasks
DROP POLICY IF EXISTS "org members manage tasks" ON public.crm_tasks;
CREATE POLICY "org members manage tasks" ON public.crm_tasks
  FOR ALL TO authenticated
  USING (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
  WITH CHECK (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id));

-- Invoices
DROP POLICY IF EXISTS "org members manage invoices" ON public.invoices;
CREATE POLICY "org members manage invoices" ON public.invoices
  FOR ALL TO authenticated
  USING (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
  WITH CHECK (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id));

-- Payments
DROP POLICY IF EXISTS "org members manage payments" ON public.payments;
CREATE POLICY "org members manage payments" ON public.payments
  FOR ALL TO authenticated
  USING (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
  WITH CHECK (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id));

-- Projects
DROP POLICY IF EXISTS "org members manage projects" ON public.projects;
CREATE POLICY "org members manage projects" ON public.projects
  FOR ALL TO authenticated
  USING (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
  WITH CHECK (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id));

-- Calendar Events
DROP POLICY IF EXISTS "org members manage calendar events" ON public.calendar_events;
CREATE POLICY "org members manage calendar events" ON public.calendar_events
  FOR ALL TO authenticated
  USING (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
  WITH CHECK (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id));

-- Team Members
DROP POLICY IF EXISTS "org admins manage team members" ON public.team_members;
CREATE POLICY "org admins manage team members" ON public.team_members
  FOR ALL TO authenticated
  USING (organization_id = public.current_org() AND public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[]))
  WITH CHECK (organization_id = public.current_org() AND public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[]));

-- Team Attendance
DROP POLICY IF EXISTS "org members manage attendance" ON public.team_attendance;
CREATE POLICY "org members manage attendance" ON public.team_attendance
  FOR ALL TO authenticated
  USING (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
  WITH CHECK (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id));

-- Wedding Invites
DROP POLICY IF EXISTS "org members manage wedding invites" ON public.wedding_invites;
CREATE POLICY "org members manage wedding invites" ON public.wedding_invites
  FOR ALL TO authenticated
  USING (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
  WITH CHECK (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id));

-- Builder Sites
DROP POLICY IF EXISTS "org members manage builder sites" ON public.builder_sites;
CREATE POLICY "org members manage builder sites" ON public.builder_sites
  FOR ALL TO authenticated
  USING (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
  WITH CHECK (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id));

-- Builder Versions
DROP POLICY IF EXISTS "org members manage builder versions" ON public.builder_versions;
CREATE POLICY "org members manage builder versions" ON public.builder_versions
  FOR ALL TO authenticated
  USING (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
  WITH CHECK (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id));

-- Builder AI Generations
DROP POLICY IF EXISTS "org members manage ai generations" ON public.builder_ai_generations;
CREATE POLICY "org members manage ai generations" ON public.builder_ai_generations
  FOR ALL TO authenticated
  USING (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
  WITH CHECK (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id));

-- Storage Pipeline Jobs
DROP POLICY IF EXISTS "org members manage pipeline jobs" ON public.storage_pipeline_jobs;
CREATE POLICY "org members manage pipeline jobs" ON public.storage_pipeline_jobs
  FOR ALL TO authenticated
  USING (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
  WITH CHECK (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id));

-- ==========================================
-- 3. MIGRATION FOR MISSING ORG KEYS (C-2)
-- ==========================================

-- A. invitation_accounts
ALTER TABLE public.invitation_accounts
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;

UPDATE public.invitation_accounts x
SET organization_id = p.current_organization_id
FROM public.profiles p
WHERE x.user_id = p.id AND x.organization_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_invitation_accounts_org ON public.invitation_accounts(organization_id);

DROP TRIGGER IF EXISTS set_organization_id ON public.invitation_accounts;
CREATE TRIGGER set_organization_id
  BEFORE INSERT ON public.invitation_accounts
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_organization_id();

DROP POLICY IF EXISTS "Users can manage their own invitation accounts" ON public.invitation_accounts;
DROP POLICY IF EXISTS "Org members manage invitation accounts" ON public.invitation_accounts;
CREATE POLICY "Org members manage invitation accounts" ON public.invitation_accounts
  FOR ALL TO authenticated
  USING (
    (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
    OR user_id = auth.uid()
  )
  WITH CHECK (
    (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
    OR user_id = auth.uid()
  );

-- B. invitation_orders
ALTER TABLE public.invitation_orders
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;

UPDATE public.invitation_orders o
SET organization_id = a.organization_id
FROM public.invitation_accounts a
WHERE o.invitation_account_id = a.id AND o.organization_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_invitation_orders_org ON public.invitation_orders(organization_id);

DROP TRIGGER IF EXISTS set_organization_id ON public.invitation_orders;
CREATE TRIGGER set_organization_id
  BEFORE INSERT ON public.invitation_orders
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_organization_id();

DROP POLICY IF EXISTS "Users can manage their own invitation orders" ON public.invitation_orders;
DROP POLICY IF EXISTS "Org members manage invitation orders" ON public.invitation_orders;
CREATE POLICY "Org members manage invitation orders" ON public.invitation_orders
  FOR ALL TO authenticated
  USING (
    (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
    OR EXISTS (
      SELECT 1 FROM public.invitation_accounts
      WHERE id = invitation_account_id AND user_id = auth.uid()
    )
  );

-- C. user_module_permissions
ALTER TABLE public.user_module_permissions
  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE;

UPDATE public.user_module_permissions x
SET organization_id = p.current_organization_id
FROM public.profiles p
WHERE x.user_id = p.id AND x.organization_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_user_module_permissions_org ON public.user_module_permissions(organization_id);

DROP TRIGGER IF EXISTS set_organization_id ON public.user_module_permissions;
CREATE TRIGGER set_organization_id
  BEFORE INSERT ON public.user_module_permissions
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_organization_id();

DROP POLICY IF EXISTS "Users read own module permissions" ON public.user_module_permissions;
DROP POLICY IF EXISTS "Users read org module permissions" ON public.user_module_permissions;
CREATE POLICY "Users read org module permissions" ON public.user_module_permissions
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id))
  );
