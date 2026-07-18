
-- 1. Enum for org roles
CREATE TYPE public.org_role_enum AS ENUM (
  'owner','admin','manager','sales','marketing','finance','support',
  'photographer','videographer','editor','freelancer','employee','client','guest'
);

-- 2. Organizations
CREATE TABLE public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  company_type TEXT,
  plan TEXT NOT NULL DEFAULT 'starter',
  status TEXT NOT NULL DEFAULT 'active',
  storage_provider TEXT NOT NULL DEFAULT 'supabase',
  storage_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.organizations TO authenticated;
GRANT ALL ON public.organizations TO service_role;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER trg_organizations_updated_at
BEFORE UPDATE ON public.organizations FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- 3. Organization members
CREATE TABLE public.organization_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.org_role_enum NOT NULL DEFAULT 'employee',
  invited_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  invited_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(organization_id, user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.organization_members TO authenticated;
GRANT ALL ON public.organization_members TO service_role;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
CREATE INDEX idx_org_members_user ON public.organization_members(user_id);
CREATE INDEX idx_org_members_org ON public.organization_members(organization_id);

-- 4. current_organization_id on profiles
ALTER TABLE public.profiles
  ADD COLUMN current_organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL;

-- 5. Helper functions
CREATE OR REPLACE FUNCTION public.is_org_member(_user UUID, _org UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE user_id = _user AND organization_id = _org
  );
$$;

CREATE OR REPLACE FUNCTION public.org_has_role(_user UUID, _org UUID, _roles public.org_role_enum[])
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE user_id = _user AND organization_id = _org AND role = ANY(_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.current_org()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT current_organization_id FROM public.profiles WHERE id = auth.uid();
$$;

-- 6. RLS on new tables
CREATE POLICY "org members read organizations"
  ON public.organizations FOR SELECT TO authenticated
  USING (public.is_org_member(auth.uid(), id) OR public.has_role(auth.uid(), 'superadmin'));

CREATE POLICY "org admins update organizations"
  ON public.organizations FOR UPDATE TO authenticated
  USING (public.org_has_role(auth.uid(), id, ARRAY['owner','admin']::public.org_role_enum[]))
  WITH CHECK (public.org_has_role(auth.uid(), id, ARRAY['owner','admin']::public.org_role_enum[]));

CREATE POLICY "authenticated create organizations"
  ON public.organizations FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

CREATE POLICY "org owners delete organizations"
  ON public.organizations FOR DELETE TO authenticated
  USING (public.org_has_role(auth.uid(), id, ARRAY['owner']::public.org_role_enum[]));

CREATE POLICY "members read own memberships"
  ON public.organization_members FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_org_member(auth.uid(), organization_id));

CREATE POLICY "org admins manage memberships"
  ON public.organization_members FOR ALL TO authenticated
  USING (
    user_id = auth.uid()
    OR public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[])
  )
  WITH CHECK (
    public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[])
    OR (user_id = auth.uid() AND role = 'owner')
  );

-- 7. Backfill orgs from profiles
INSERT INTO public.organizations (name, slug, company_type, created_by)
SELECT
  COALESCE(NULLIF(p.studio,''), NULLIF(p.full_name,''), split_part(p.email,'@',1)) || ' Workspace',
  lower(regexp_replace(
    COALESCE(NULLIF(p.studio,''), split_part(p.email,'@',1)),
    '[^a-zA-Z0-9]+','-','g'
  )) || '-' || substr(p.id::text, 1, 8),
  p.company_type,
  p.id
FROM public.profiles p
WHERE NOT EXISTS (
  SELECT 1 FROM public.organization_members m WHERE m.user_id = p.id
);

INSERT INTO public.organization_members (organization_id, user_id, role, accepted_at)
SELECT o.id, o.created_by, 'owner'::public.org_role_enum, now()
FROM public.organizations o
WHERE o.created_by IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.organization_members m
    WHERE m.organization_id = o.id AND m.user_id = o.created_by
  );

UPDATE public.profiles p SET current_organization_id = m.organization_id
FROM public.organization_members m
WHERE m.user_id = p.id AND p.current_organization_id IS NULL;

-- 8. Add organization_id to tenant tables + backfill
DO $backfill$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'builder_ai_generations','builder_sites','builder_versions',
    'calendar_events','crm_leads','crm_pipelines','crm_stages','crm_tasks',
    'gallery_albums','invoices','marketplace_vendors','payments','projects',
    'storage_assets','storage_pipeline_jobs','team_attendance','team_members',
    'wedding_invites'
  ] LOOP
    EXECUTE format(
      'ALTER TABLE public.%I ADD COLUMN organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE',
      t
    );
    EXECUTE format(
      'UPDATE public.%I x SET organization_id = p.current_organization_id FROM public.profiles p WHERE x.owner_id = p.id',
      t
    );
    EXECUTE format(
      'CREATE INDEX idx_%I_org ON public.%I(organization_id)',
      t, t
    );
  END LOOP;
END $backfill$;
