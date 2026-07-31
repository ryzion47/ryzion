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
