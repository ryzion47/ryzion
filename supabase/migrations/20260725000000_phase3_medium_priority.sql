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
