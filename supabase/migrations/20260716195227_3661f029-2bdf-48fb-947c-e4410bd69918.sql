
CREATE TABLE IF NOT EXISTS public.builder_sites (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  tenant_id uuid,
  slug text not null,
  title text not null default 'Untitled site',
  template_code text,
  seo_title text,
  seo_description text,
  seo_og_image text,
  primary_font text default 'Instrument Serif',
  body_font text default 'Inter',
  palette jsonb not null default '["#0f0f10","#ffffff","#5B7FFF"]'::jsonb,
  content jsonb not null default '{"sections":[]}'::jsonb,
  published boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, slug)
);

CREATE TABLE IF NOT EXISTS public.builder_versions (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.builder_sites(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  label text,
  content jsonb not null,
  created_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS idx_builder_versions_site ON public.builder_versions(site_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.builder_templates (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  category text not null default 'wedding',
  tint text,
  sections jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

CREATE TABLE IF NOT EXISTS public.builder_ai_generations (
  id uuid primary key default gen_random_uuid(),
  site_id uuid references public.builder_sites(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  prompt text not null,
  output jsonb not null,
  created_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS idx_builder_ai_gen_site ON public.builder_ai_generations(site_id, created_at DESC);

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.builder_sites TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.builder_versions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.builder_templates TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.builder_ai_generations TO authenticated;
GRANT ALL ON public.builder_sites, public.builder_versions, public.builder_templates, public.builder_ai_generations TO service_role;

-- RLS
ALTER TABLE public.builder_sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.builder_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.builder_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.builder_ai_generations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage sites"
  ON public.builder_sites FOR ALL TO authenticated
  USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Owners manage versions"
  ON public.builder_versions FOR ALL TO authenticated
  USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Templates readable by authenticated"
  ON public.builder_templates FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage templates"
  ON public.builder_templates FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Owners manage ai generations"
  ON public.builder_ai_generations FOR ALL TO authenticated
  USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- Touch triggers
DROP TRIGGER IF EXISTS builder_sites_touch ON public.builder_sites;
CREATE TRIGGER builder_sites_touch BEFORE UPDATE ON public.builder_sites
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- Seed templates
INSERT INTO public.builder_templates (code, name, category, tint, sections) VALUES
  ('aurora', 'Aurora', 'wedding', 'from-rose-300 to-violet-400',
   '[{"type":"nav"},{"type":"hero","variant":"gradient"},{"type":"events"},{"type":"gallery"},{"type":"rsvp"},{"type":"footer"}]'::jsonb),
  ('monolith', 'Monolith', 'wedding', 'from-zinc-300 to-zinc-500',
   '[{"type":"nav"},{"type":"hero","variant":"minimal"},{"type":"story"},{"type":"events"},{"type":"rsvp"},{"type":"footer"}]'::jsonb),
  ('meadow', 'Meadow', 'wedding', 'from-emerald-300 to-teal-400',
   '[{"type":"nav"},{"type":"hero","variant":"image"},{"type":"events"},{"type":"gallery"},{"type":"rsvp"},{"type":"footer"}]'::jsonb),
  ('riviera', 'Riviera', 'wedding', 'from-sky-300 to-indigo-400',
   '[{"type":"nav"},{"type":"hero","variant":"split"},{"type":"story"},{"type":"gallery"},{"type":"rsvp"},{"type":"footer"}]'::jsonb)
ON CONFLICT (code) DO NOTHING;
