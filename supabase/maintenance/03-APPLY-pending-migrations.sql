-- ============================================================================
-- FIX 3 · The 13 pending migrations, dependency-ordered, ONE transaction.
-- Regenerated 2026-08-06T09:23:38Z after fixing a syntax error.
--
-- FIXED: 20260722130000_superadmin_tables.sql had 6 statements reading
--   'CREATE POLICY ... ON <table> ALL USING (...)'. Postgres requires FOR ALL.
--   That file has NEVER been applicable, which is very likely why this whole
--   set of migrations was abandoned. Corrected at source in supabase/migrations/.
--
-- PREREQUISITE: run 01-FIX-anon-column-scope.sql FIRST.
--
-- Validated: all 13 files parse cleanly with the real PostgreSQL parser
--   (libpg_query via pg-query-emscripten), 204 statements total.
-- Zero DROP TABLE / DROP COLUMN / DELETE / TRUNCATE. 4 UPDATEs, all backfills.
-- One transaction: any failure rolls the whole set back. Safe to re-run.
--
-- WARNING · add_client_pin creates projects.client_pin NOT NULL DEFAULT '0000'.
--   App code reads the PIN from projects.notes and fails closed, so this
--   changes nothing today. Do not point the app at client_pin until studios
--   are forced to set a real value.
-- ============================================================================

BEGIN;

-- ───────────────────────────────────────────── 20260720120000_builder_document.sql
-- Add builder_document column to invitation_accounts
ALTER TABLE public.invitation_accounts ADD COLUMN IF NOT EXISTS builder_document JSONB;

-- ───────────────────────────────────────────── 20260722130000_superadmin_tables.sql
-- Migration: Super Admin management tables (V3 Architecture Prep)

-- 1. Pricing Rules Table
CREATE TABLE IF NOT EXISTS public.pricing_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_code TEXT NOT NULL,
    billing_period TEXT NOT NULL, -- 'monthly', 'yearly', 'one-time'
    price NUMERIC NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    country TEXT NOT NULL DEFAULT 'IN',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(plan_code, billing_period, currency, country)
);

-- 2. Feature Flags Table
CREATE TABLE IF NOT EXISTS public.feature_flags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    flag_name TEXT UNIQUE NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    description TEXT,
    applies_to_plans TEXT[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Subscription Limits Table
CREATE TABLE IF NOT EXISTS public.subscription_limits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_code TEXT UNIQUE NOT NULL,
    max_organizations INTEGER NOT NULL DEFAULT 1,
    max_team_members INTEGER NOT NULL DEFAULT 1,
    max_clients INTEGER NOT NULL DEFAULT 100,
    max_events INTEGER NOT NULL DEFAULT 25,
    max_storage_mb INTEGER NOT NULL DEFAULT 10240,
    max_invitations INTEGER NOT NULL DEFAULT 99999,
    max_automation_runs INTEGER NOT NULL DEFAULT 0,
    max_api_requests INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Storage Plans Table
CREATE TABLE IF NOT EXISTS public.storage_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tier_id TEXT UNIQUE NOT NULL, -- e.g. '100gb'
    size_gb INTEGER NOT NULL,
    price_monthly NUMERIC NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Coupon Codes Table
CREATE TABLE IF NOT EXISTS public.coupon_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL,
    discount_type TEXT NOT NULL, -- 'flat', 'percentage'
    discount_value NUMERIC NOT NULL,
    max_redemptions INTEGER,
    redemptions_count INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Usage Tracking Table
CREATE TABLE IF NOT EXISTS public.usage_tracking (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    month TEXT NOT NULL, -- e.g. '2026-07'
    automation_runs INTEGER NOT NULL DEFAULT 0,
    api_requests INTEGER NOT NULL DEFAULT 0,
    invitations_created INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(organization_id, month)
);

-- Enable RLS for all tables
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_tracking ENABLE ROW LEVEL SECURITY;

-- Select policies (public readable or standard authenticated)
CREATE POLICY "Allow public read of pricing_rules" ON public.pricing_rules FOR SELECT USING (TRUE);
CREATE POLICY "Allow public read of feature_flags" ON public.feature_flags FOR SELECT USING (TRUE);
CREATE POLICY "Allow public read of subscription_limits" ON public.subscription_limits FOR SELECT USING (TRUE);
CREATE POLICY "Allow public read of storage_plans" ON public.storage_plans FOR SELECT USING (TRUE);
CREATE POLICY "Allow authenticated read of coupon_codes" ON public.coupon_codes FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Allow users read of own usage_tracking" ON public.usage_tracking FOR SELECT USING (
    EXISTS (
        SELECT 1 FROM public.organization_members
        WHERE organization_members.organization_id = usage_tracking.organization_id
          AND organization_members.user_id = auth.uid()
    )
);

-- Admin write policies
CREATE POLICY "Allow superadmins write of pricing_rules" ON public.pricing_rules FOR ALL USING (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin')
);
CREATE POLICY "Allow superadmins write of feature_flags" ON public.feature_flags FOR ALL USING (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin')
);
CREATE POLICY "Allow superadmins write of subscription_limits" ON public.subscription_limits FOR ALL USING (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin')
);
CREATE POLICY "Allow superadmins write of storage_plans" ON public.storage_plans FOR ALL USING (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin')
);
CREATE POLICY "Allow superadmins write of coupon_codes" ON public.coupon_codes FOR ALL USING (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin')
);
CREATE POLICY "Allow superadmins write of usage_tracking" ON public.usage_tracking FOR ALL USING (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin')
);

-- ───────────────────────────────────────────── 20260724230000_phase1_critical_security.sql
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

-- ───────────────────────────────────────────── 20260724233000_phase2_high_priority.sql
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

-- ───────────────────────────────────────────── 20260725000000_phase3_medium_priority.sql
-- Phase 3 Medium Priority Migration (Tasks M-1 & M-4):
-- 1. Create dynamic RBAC tables
CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(organization_id, code)
);

CREATE TABLE IF NOT EXISTS public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(role_id, permission_id)
);

GRANT SELECT ON public.roles TO authenticated;
GRANT SELECT ON public.permissions TO authenticated;
GRANT SELECT ON public.role_permissions TO authenticated;
GRANT ALL ON public.roles TO service_role;
GRANT ALL ON public.permissions TO service_role;
GRANT ALL ON public.role_permissions TO service_role;

ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read permissions" ON public.permissions;
CREATE POLICY "Users read permissions" ON public.permissions FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Users read org roles" ON public.roles;
CREATE POLICY "Users read org roles" ON public.roles FOR SELECT TO authenticated
  USING (is_system = true OR organization_id IS NULL OR (organization_id = public.current_org() AND public.is_org_member(auth.uid(), organization_id)));

DROP POLICY IF EXISTS "Users read org role permissions" ON public.role_permissions;
CREATE POLICY "Users read org role permissions" ON public.role_permissions FOR SELECT TO authenticated
  USING (true);

-- Seed System Permissions
INSERT INTO public.permissions (code, name, category, description) VALUES
  ('leads.read', 'Read Leads', 'crm', 'View CRM leads'),
  ('leads.write', 'Write Leads', 'crm', 'Create and edit CRM leads'),
  ('finance.read', 'Read Finance', 'finance', 'View invoices and financial reports'),
  ('finance.write', 'Write Finance', 'finance', 'Create and manage invoices'),
  ('gallery.read', 'Read Gallery', 'gallery', 'View client galleries'),
  ('gallery.write', 'Write Gallery', 'gallery', 'Upload and manage galleries'),
  ('builder.manage', 'Manage Website Builder', 'builder', 'Edit website builder templates'),
  ('settings.manage', 'Manage Org Settings', 'settings', 'Manage workspace settings and team')
ON CONFLICT (code) DO NOTHING;

-- 2. Database-Driven Plans (Task M-4)
CREATE TABLE IF NOT EXISTS public.plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  price_monthly NUMERIC(10,2) NOT NULL DEFAULT 0,
  max_team_members INT NOT NULL DEFAULT 1,
  max_clients INT NOT NULL DEFAULT 100,
  max_events INT NOT NULL DEFAULT 25,
  max_storage_mb INT NOT NULL DEFAULT 10240,
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.plans TO authenticated;
GRANT ALL ON public.plans TO service_role;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active plans" ON public.plans;
CREATE POLICY "Public read active plans" ON public.plans FOR SELECT TO authenticated USING (active = true);

INSERT INTO public.plans (code, name, price_monthly, max_team_members, max_clients, max_events, max_storage_mb) VALUES
  ('CREATOR', 'Creator', 599.00, 3, 100, 25, 10240),
  ('STUDIO', 'Studio', 1299.00, 10, 99999, 99999, 51200),
  ('GROWTH', 'Growth', 2499.00, 30, 99999, 99999, 102400),
  ('ENTERPRISE', 'Enterprise', -1.00, 99999, 99999, 99999, 10240000)
ON CONFLICT (code) DO NOTHING;

-- ───────────────────────────────────────────── 20260725010000_business_type_engine.sql
-- Migration: 20260725010000_business_type_engine.sql
-- Event Business Operating System Business Type Engine

-- 1. Add business_type column to organizations
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS business_type TEXT NOT NULL DEFAULT 'photography';

CREATE INDEX IF NOT EXISTS idx_organizations_business_type ON public.organizations(business_type);

-- 2. Create business_types reference table for platform management
CREATE TABLE IF NOT EXISTS public.business_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  description TEXT,
  default_modules JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.business_types TO authenticated;
GRANT ALL ON public.business_types TO service_role;
ALTER TABLE public.business_types ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read business_types" ON public.business_types;
CREATE POLICY "Public read business_types" ON public.business_types FOR SELECT TO authenticated USING (active = true);

-- Seed Business Types
INSERT INTO public.business_types (code, name, category, description) VALUES
  ('photography', 'Photography Studio', 'Media & Creative', 'Photography studios, portrait artists, and commercial photographers'),
  ('planner', 'Wedding Planner', 'Planning & Management', 'Full-service wedding planners and coordinators'),
  ('event_company', 'Event Management Company', 'Planning & Management', 'Event producers and concert organizers'),
  ('videography', 'Videography & Cinema Studio', 'Media & Creative', 'Wedding cinematographers and film producers'),
  ('decor', 'Decorator & Designer', 'Design & Production', 'Stage designers, floral artists, and lighting producers'),
  ('makeup', 'Makeup & Styling Studio', 'Beauty & Styling', 'Bridal makeup artists and hair stylists'),
  ('rental', 'Equipment & Rental Company', 'Operations & Rental', 'AV rental, furniture, sound and lighting providers'),
  ('venue', 'Venue & Property Manager', 'Venue & Property', 'Wedding resorts, banquet halls, and convention centers'),
  ('corporate', 'Corporate Event Producer', 'Corporate Events', 'Corporate event managers and summit organizers'),
  ('custom', 'Custom Event Business', 'General Event Business', 'Flexible event service business')
ON CONFLICT (code) DO NOTHING;

-- ───────────────────────────────────────────── 20260725030000_dynamic_pricing_and_offers.sql
-- ==========================================
-- MIGRATION: 20260725030000_dynamic_pricing_and_offers.sql
-- Dynamic Pricing Engine, Offers & Storage Packs
-- ==========================================

-- 1. Enhance public.plans table for dynamic pricing & offers
ALTER TABLE public.plans
  ADD COLUMN IF NOT EXISTS price_yearly NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS offer_price_monthly NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS offer_price_yearly NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS offer_badge TEXT,
  ADD COLUMN IF NOT EXISTS badge_color TEXT DEFAULT 'purple',
  ADD COLUMN IF NOT EXISTS headline TEXT,
  ADD COLUMN IF NOT EXISTS storage_included_gb INT DEFAULT 10;

-- 2. Storage Pricing Packs Table
CREATE TABLE IF NOT EXISTS public.storage_pricing_packs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  size_gb INT NOT NULL,
  price_monthly NUMERIC(10,2) NOT NULL,
  price_yearly NUMERIC(10,2) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.storage_pricing_packs TO authenticated, anon;
GRANT ALL ON public.storage_pricing_packs TO service_role;
ALTER TABLE public.storage_pricing_packs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active storage packs" ON public.storage_pricing_packs;
CREATE POLICY "Public read active storage packs" ON public.storage_pricing_packs FOR SELECT TO authenticated, anon USING (active = true);

-- 3. Promotional Offers & Banners Table
CREATE TABLE IF NOT EXISTS public.pricing_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  banner_text TEXT NOT NULL,
  discount_percent INT NOT NULL DEFAULT 25,
  badge_label TEXT NOT NULL DEFAULT 'FOUNDER LAUNCH',
  countdown_end_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.pricing_offers TO authenticated, anon;
GRANT ALL ON public.pricing_offers TO service_role;
ALTER TABLE public.pricing_offers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active pricing offers" ON public.pricing_offers;
CREATE POLICY "Public read active pricing offers" ON public.pricing_offers FOR SELECT TO authenticated, anon USING (active = true);

-- Seed Dynamic Plan Pricing & Offers
INSERT INTO public.plans (code, name, price_monthly, price_yearly, offer_price_monthly, offer_price_yearly, offer_badge, headline, max_team_members, max_clients, max_events, max_storage_mb, storage_included_gb, features) VALUES
  ('CREATOR', 'Creator', 599.00, 5990.00, 374.00, 3740.00, 'FOUNDER LAUNCH', 'Perfect for Freelancers and Solo Event Planners', 3, 100, 25, 10240, 10, '["1 Organization Workspace", "Up to 3 Team Seats", "Up to 100 Clients", "Up to 25 Active Events", "Universal Calendar", "Task Management", "Invoice Management", "Standard Email Support"]'::jsonb),
  ('STUDIO', 'Studio', 1299.00, 12990.00, 749.00, 7490.00, 'MOST POPULAR', 'The suite for active planning & photography studios', 10, 99999, 99999, 51200, 50, '["Everything in Creator", "Up to 10 Team Seats", "Unlimited Clients & Events", "Client CRM", "Website Builder & Invites", "Guest Management & RSVPs", "Client Gallery Delivery", "Interactive Client Portal", "Staff Portal, Roles & Permissions", "Finance Dashboard & Reports", "Dedicated AI Assistant", "Priority Email Support"]'::jsonb),
  ('GROWTH', 'Growth', 2499.00, 24990.00, 1499.00, 14990.00, 'ADVANCED SCALE', 'Comprehensive payroll & workflow automation for scaling agencies', 30, 99999, 99999, 102400, 100, '["Everything in Studio", "Up to 30 Team Seats", "Studio Payroll & Compensation", "Staff Attendance & HR Tracker", "Leave & Document Management", "Advanced Workflow Automation", "Developer API & Webhooks Access", "WhatsApp & SMS Campaign Integrations", "Advanced Analytics & Custom Reports", "Priority Customer Support"]'::jsonb),
  ('ENTERPRISE', 'Enterprise', -1.00, -1.00, -1.00, -1.00, 'ENTERPRISE GRADE', 'Custom capabilities for high-volume groups and networks', 99999, 99999, 99999, 10240000, 1000, '["Everything in Growth", "Unlimited Organizations & Users", "White Label & Custom Branding", "SSO & Directory Integration", "Dedicated Infrastructure & SLAs", "Dedicated Account Manager", "Staff Training & Workshops", "Unlimited Custom Storage", "Custom Third-party Integrations"]'::jsonb)
ON CONFLICT (code) DO UPDATE SET
  price_yearly = EXCLUDED.price_yearly,
  offer_price_monthly = EXCLUDED.offer_price_monthly,
  offer_price_yearly = EXCLUDED.offer_price_yearly,
  offer_badge = EXCLUDED.offer_badge,
  headline = EXCLUDED.headline,
  storage_included_gb = EXCLUDED.storage_included_gb,
  features = EXCLUDED.features;

-- Seed Storage Pricing Packs
INSERT INTO public.storage_pricing_packs (code, name, size_gb, price_monthly, price_yearly) VALUES
  ('STORAGE_50', '50 GB Extra Pack', 50, 299.00, 2990.00),
  ('STORAGE_200', '200 GB Extra Pack', 200, 799.00, 7990.00),
  ('STORAGE_500', '500 GB Extra Pack', 500, 1499.00, 14990.00),
  ('STORAGE_1TB', '1 TB Ultra Pack', 1024, 2499.00, 24990.00),
  ('STORAGE_2TB', '2 TB Studio Pack', 2048, 4499.00, 44990.00)
ON CONFLICT (code) DO NOTHING;

-- Seed Promotional Offer
INSERT INTO public.pricing_offers (code, banner_text, discount_percent, badge_label, countdown_end_at) VALUES
  ('FOUNDER_OFFER', 'FOUNDER LAUNCH: Claim locked founding pricing + annual discounts (25% off) and Founder Badge.', 25, 'FOUNDER LAUNCH', now() + INTERVAL '7 days')
ON CONFLICT (code) DO NOTHING;

-- ───────────────────────────────────────────── 20260725040000_full_pricing_cms.sql
-- ==========================================
-- MIGRATION: 20260725040000_full_pricing_cms.sql
-- Full Dynamic Pricing CMS & Founder Control Center
-- ==========================================

-- 1. Full Pricing Page CMS Table
CREATE TABLE IF NOT EXISTS public.pricing_cms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL UNIQUE,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.pricing_cms TO authenticated, anon;
GRANT ALL ON public.pricing_cms TO service_role;
ALTER TABLE public.pricing_cms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read pricing cms" ON public.pricing_cms;
CREATE POLICY "Public read pricing cms" ON public.pricing_cms FOR SELECT TO authenticated, anon USING (true);

-- Seed Default Hero, Personal Plans, Addons, and FAQs CMS data
INSERT INTO public.pricing_cms (key, data) VALUES
  ('hero', '{
    "badge": "PRICING PLANS",
    "headline": "Simple pricing that grows with your business.",
    "subtitle": "Launch your first event website or manage thousands of events with one platform. Dedicated pipelines for wedding planners, photography studios, and creative agencies.",
    "primaryCta": "Start Free",
    "secondaryCta": "Interactive Calculator"
  }'::jsonb),

  ('personal_plans', '[
    {
      "id": "starter",
      "dbKey": "STANDARD",
      "name": "Starter",
      "bestFor": "SINGLE EVENT",
      "price": 399,
      "originalPrice": 499,
      "description": "Perfect for creating a digital invitation website for a single event.",
      "cta": "Create Invitation",
      "badge": "FOUNDER",
      "features": ["1 Event Invitation Website", "Single Invitation Website (Bride OR Groom)", "Basic Theme Preset", "Digital RSVP Collection"]
    },
    {
      "id": "premium",
      "dbKey": "PREMIUM",
      "name": "Premium",
      "bestFor": "RECOMMENDED",
      "price": 699,
      "originalPrice": 899,
      "description": "Perfect for premium weddings requiring separate invitation websites.",
      "cta": "Go Premium",
      "badge": "RECOMMENDED",
      "features": ["Everything in Starter", "Access to Premium Themes", "Separate Bride Website", "Separate Groom Website", "Separate URLs (bride.yourdomain, groom.yourdomain)", "Unlimited Editing", "Priority Customer Support"]
    }
  ]'::jsonb),

  ('addons', '[
    { "id": "team_member", "name": "Extra Team Seats", "priceMonthly": 199, "displayPrice": "₹199 / seat / mo" },
    { "id": "domain", "name": "Custom Domain Mapping", "priceYearly": 499, "displayPrice": "₹499 / yr" },
    { "id": "whitelabel", "name": "White-Label Branding", "priceMonthly": 999, "displayPrice": "₹999 / mo" },
    { "id": "whatsapp", "name": "WhatsApp Broadcasts", "priceMonthly": 0, "isUsageBased": true, "displayPrice": "₹0.15 / message" }
  ]'::jsonb),

  ('faqs', '[
    {
      "question": "Can I upgrade or downgrade my plan at any time?",
      "answer": "Yes! You can upgrade your plan immediately from your account settings. Unused credit from your current plan will be prorated automatically."
    },
    {
      "question": "What is the Founder Launch pricing discount?",
      "answer": "Founding members receive a permanent 25% discount lock on all plans and extra storage packs for life, plus a Founder Badge in their workspace."
    },
    {
      "question": "Is storage included with subscription plans?",
      "answer": "Yes! Creator includes 10 GB, Studio includes 50 GB, Growth includes 100 GB, and Enterprise includes 1,000 GB custom storage. You can add extra storage packs at any time."
    }
  ]'::jsonb)
ON CONFLICT (key) DO UPDATE SET
  data = EXCLUDED.data,
  updated_at = now();

-- ───────────────────────────────────────────── 20260725050000_fix_impersonation.sql
-- ==========================================
-- MIGRATION: 20260725050000_fix_impersonation.sql
-- Fix superadmin impersonation under RLS rules
-- ==========================================

-- 1. Create acting_uid() function
CREATE OR REPLACE FUNCTION public.acting_uid()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (
      SELECT target_user_id 
      FROM public.impersonation_logs 
      WHERE impersonator_id = auth.uid() 
        AND ended_at IS NULL 
        AND public.has_role(auth.uid(), 'superadmin'::public.app_role) 
      LIMIT 1
    ),
    auth.uid()
  );
$$;

-- 2. Update current_org() function to use acting_uid()
CREATE OR REPLACE FUNCTION public.current_org()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT current_organization_id FROM public.profiles WHERE id = public.acting_uid();
$$;

-- 3. Update is_org_member() function to use acting_uid()
CREATE OR REPLACE FUNCTION public.is_org_member(_user UUID, _org UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE user_id = (CASE WHEN _user = auth.uid() THEN public.acting_uid() ELSE _user END)
      AND organization_id = _org
  );
$$;

-- 4. Update org_has_role() function to use acting_uid()
CREATE OR REPLACE FUNCTION public.org_has_role(_user UUID, _org UUID, _roles public.org_role_enum[])
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE user_id = (CASE WHEN _user = auth.uid() THEN public.acting_uid() ELSE _user END)
      AND organization_id = _org AND role = ANY(_roles)
  );
$$;

-- ───────────────────────────────────────────── 20260725070000_client_password_tracking.sql
-- Add client credential tracking columns to invitation_accounts
ALTER TABLE public.invitation_accounts
  ADD COLUMN IF NOT EXISTS initial_password TEXT,
  ADD COLUMN IF NOT EXISTS password_changed_by_client BOOLEAN DEFAULT FALSE;

-- Backfill existing invitation_accounts with a flag
-- (existing clients who already have accounts - we don't know their passwords)
UPDATE public.invitation_accounts
  SET password_changed_by_client = TRUE
  WHERE user_id IS NOT NULL
    AND initial_password IS NULL;

-- ───────────────────────────────────────────── 20260803141000_add_client_pin.sql
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS client_pin TEXT NOT NULL DEFAULT '0000';

-- ───────────────────────────────────────────── 20260803150000_platform_grants.sql
-- Migration: Platform administration table grants for authenticated and service_role
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchases TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.billing_ledgers TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscription_history TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.impersonation_logs TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_module_permissions TO authenticated, service_role;

-- ───────────────────────────────────────────── 20260803151000_wedding_guests.sql
-- Migration: 20260803151000_wedding_guests.sql
-- Create wedding_guests table
CREATE TABLE IF NOT EXISTS public.wedding_guests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_account_id UUID NOT NULL REFERENCES public.invitation_accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT,
  side TEXT NOT NULL CHECK (side IN ('Bride', 'Groom', 'Both')) DEFAULT 'Bride',
  rsvp_status TEXT NOT NULL CHECK (rsvp_status IN ('Pending', 'Going', 'Not Going', 'Maybe')) DEFAULT 'Pending',
  food_preference TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.wedding_guests ENABLE ROW LEVEL SECURITY;

-- Allow public insert of RSVPs (required for public guest RSVP form submission)
CREATE POLICY "Allow public insert of guests" ON public.wedding_guests 
  FOR INSERT WITH CHECK (true);

-- Allow public update of RSVPs (required for pre-invited guests updating response)
CREATE POLICY "Allow public update of guests" ON public.wedding_guests
  FOR UPDATE USING (true) WITH CHECK (true);

-- Allow public select of guest records (required to display pre-filled name on mount)
CREATE POLICY "Allow public select of guests" ON public.wedding_guests
  FOR SELECT USING (true);

-- Allow full access for owners of the invitation account
CREATE POLICY "Owners manage all wedding guests" ON public.wedding_guests
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.invitation_accounts
      WHERE invitation_accounts.id = wedding_guests.invitation_account_id
        AND invitation_accounts.user_id = auth.uid()
    )
  );

-- Database grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wedding_guests TO authenticated, anon, service_role;

COMMIT;
