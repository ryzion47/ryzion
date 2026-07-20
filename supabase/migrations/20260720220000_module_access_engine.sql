-- Module Access Engine Migration
-- Migration: 20260720220000_module_access_engine.sql

-- 1. Plan Module Defaults
CREATE TABLE IF NOT EXISTS public.plan_module_defaults (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan TEXT NOT NULL,
  module_code TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'Visible',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(plan, module_code)
);

ALTER TABLE public.plan_module_defaults ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read plan module defaults" ON public.plan_module_defaults FOR SELECT TO authenticated USING (true);
CREATE POLICY "Superadmin manage plan module defaults" ON public.plan_module_defaults FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- 2. Studio Module Overrides
CREATE TABLE IF NOT EXISTS public.studio_module_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id UUID NOT NULL REFERENCES public.studios(id) ON DELETE CASCADE,
  module_code TEXT NOT NULL,
  state TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(studio_id, module_code)
);

ALTER TABLE public.studio_module_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read studio module overrides" ON public.studio_module_overrides FOR SELECT TO authenticated USING (true);
CREATE POLICY "Superadmin manage studio module overrides" ON public.studio_module_overrides FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- 3. Role Module Overrides
CREATE TABLE IF NOT EXISTS public.role_module_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role TEXT NOT NULL,
  module_code TEXT NOT NULL,
  state TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(role, module_code)
);

ALTER TABLE public.role_module_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read role module overrides" ON public.role_module_overrides FOR SELECT TO authenticated USING (true);
CREATE POLICY "Superadmin manage role module overrides" ON public.role_module_overrides FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- 4. User Module Overrides
CREATE TABLE IF NOT EXISTS public.user_module_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  module_code TEXT NOT NULL,
  state TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, module_code)
);

ALTER TABLE public.user_module_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own user module overrides" ON public.user_module_overrides FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Superadmin manage user module overrides" ON public.user_module_overrides FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- 5. Manual Module Overrides (Highest Priority)
CREATE TABLE IF NOT EXISTS public.manual_module_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_id UUID NOT NULL,
  target_type TEXT NOT NULL DEFAULT 'user',
  module_code TEXT NOT NULL,
  state TEXT NOT NULL,
  is_forced BOOLEAN NOT NULL DEFAULT true,
  locked BOOLEAN NOT NULL DEFAULT false,
  reason TEXT NOT NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(target_id, target_type, module_code)
);

ALTER TABLE public.manual_module_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read manual module overrides" ON public.manual_module_overrides FOR SELECT TO authenticated USING (true);
CREATE POLICY "Superadmin manage manual module overrides" ON public.manual_module_overrides FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- 6. Module Audit Events
CREATE TABLE IF NOT EXISTS public.module_audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  target_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  module_code TEXT NOT NULL,
  old_state TEXT,
  new_state TEXT NOT NULL,
  reason TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.module_audit_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Superadmin read module audit events" ON public.module_audit_events FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin'));
CREATE POLICY "Superadmin insert module audit events" ON public.module_audit_events FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- Populate Default Plan Modules
INSERT INTO public.plan_module_defaults (plan, module_code, state) VALUES
  ('FREE', 'dashboard', 'Visible'),
  ('FREE', 'builder', 'Visible'),
  ('FREE', 'templates', 'Visible'),
  ('FREE', 'gallery', 'Visible'),
  ('FREE', 'crm', 'Upgrade Required'),
  ('FREE', 'ai', 'Upgrade Required'),

  ('STARTER', 'dashboard', 'Visible'),
  ('STARTER', 'builder', 'Visible'),
  ('STARTER', 'templates', 'Visible'),
  ('STARTER', 'gallery', 'Visible'),
  ('STARTER', 'guests', 'Visible'),
  ('STARTER', 'rsvp', 'Visible'),

  ('PROFESSIONAL', 'dashboard', 'Visible'),
  ('PROFESSIONAL', 'builder', 'Visible'),
  ('PROFESSIONAL', 'templates', 'Visible'),
  ('PROFESSIONAL', 'gallery', 'Visible'),
  ('PROFESSIONAL', 'guests', 'Visible'),
  ('PROFESSIONAL', 'rsvp', 'Visible'),
  ('PROFESSIONAL', 'crm', 'Visible'),
  ('PROFESSIONAL', 'analytics', 'Visible'),
  ('PROFESSIONAL', 'storage', 'Visible'),
  ('PROFESSIONAL', 'ai', 'Visible'),

  ('BUSINESS', 'dashboard', 'Visible'),
  ('BUSINESS', 'builder', 'Visible'),
  ('BUSINESS', 'templates', 'Visible'),
  ('BUSINESS', 'gallery', 'Visible'),
  ('BUSINESS', 'guests', 'Visible'),
  ('BUSINESS', 'rsvp', 'Visible'),
  ('BUSINESS', 'crm', 'Visible'),
  ('BUSINESS', 'analytics', 'Visible'),
  ('BUSINESS', 'storage', 'Visible'),
  ('BUSINESS', 'ai', 'Visible'),
  ('BUSINESS', 'finance', 'Visible'),
  ('BUSINESS', 'marketing', 'Visible'),
  ('BUSINESS', 'client-portal', 'Visible'),
  ('BUSINESS', 'website-builder', 'Visible'),

  ('ENTERPRISE', 'dashboard', 'Visible'),
  ('ENTERPRISE', 'builder', 'Visible'),
  ('ENTERPRISE', 'templates', 'Visible'),
  ('ENTERPRISE', 'gallery', 'Visible'),
  ('ENTERPRISE', 'guests', 'Visible'),
  ('ENTERPRISE', 'rsvp', 'Visible'),
  ('ENTERPRISE', 'crm', 'Visible'),
  ('ENTERPRISE', 'analytics', 'Visible'),
  ('ENTERPRISE', 'storage', 'Visible'),
  ('ENTERPRISE', 'ai', 'Visible'),
  ('ENTERPRISE', 'finance', 'Visible'),
  ('ENTERPRISE', 'marketing', 'Visible'),
  ('ENTERPRISE', 'client-portal', 'Visible'),
  ('ENTERPRISE', 'website-builder', 'Visible'),
  ('ENTERPRISE', 'reports', 'Visible')
ON CONFLICT (plan, module_code) DO NOTHING;
