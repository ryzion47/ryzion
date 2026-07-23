-- ==========================================
-- MIGRATION: 20260716183200_3c219f29-70a6-407a-8ad6-3fe72bd735b5.sql
-- ==========================================


DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_role') THEN
    CREATE TYPE public.app_role AS ENUM ('superadmin','admin','staff','photographer','client','vendor');
  END IF;
END $$;

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  avatar_url TEXT,
  studio TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own profile read" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "own profile update" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id);

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE(user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own roles read" ON public.user_roles FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

-- Superadmin can read all profiles + roles
CREATE POLICY "superadmin reads all profiles" ON public.profiles FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin'));
CREATE POLICY "superadmin reads all roles" ON public.user_roles FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin'));

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END; $$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


-- ==========================================
-- MIGRATION: 20260716183222_42d01eb5-2bbf-4eaf-bf2d-108eb7731da6.sql
-- ==========================================


REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;


-- ==========================================
-- MIGRATION: 20260716190934_1bbdd1ab-95f5-47bd-9253-417bd2d41260.sql
-- ==========================================


-- STUDIOS
CREATE TABLE public.studios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  owner_email text,
  plan text NOT NULL DEFAULT 'Creator',
  status text NOT NULL DEFAULT 'Active',
  mrr numeric NOT NULL DEFAULT 0,
  storage_gb numeric NOT NULL DEFAULT 0,
  users_count int NOT NULL DEFAULT 1,
  health int NOT NULL DEFAULT 90,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.studios TO authenticated;
GRANT ALL ON public.studios TO service_role;
ALTER TABLE public.studios ENABLE ROW LEVEL SECURITY;
CREATE POLICY "superadmin all studios" ON public.studios FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- SUBSCRIPTIONS
CREATE TABLE public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id uuid REFERENCES public.studios(id) ON DELETE CASCADE,
  plan text NOT NULL,
  status text NOT NULL DEFAULT 'Active',
  amount numeric NOT NULL DEFAULT 0,
  renews_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscriptions TO authenticated;
GRANT ALL ON public.subscriptions TO service_role;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "superadmin all subs" ON public.subscriptions FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- COUPONS
CREATE TABLE public.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  percent_off int NOT NULL DEFAULT 10,
  active boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  redemptions int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coupons TO authenticated;
GRANT ALL ON public.coupons TO service_role;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "superadmin all coupons" ON public.coupons FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- TEMPLATES
CREATE TABLE public.templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text NOT NULL DEFAULT 'Wedding',
  published boolean NOT NULL DEFAULT false,
  uses int NOT NULL DEFAULT 0,
  preview_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.templates TO authenticated;
GRANT ALL ON public.templates TO service_role;
ALTER TABLE public.templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "superadmin all templates" ON public.templates FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- DOMAINS
CREATE TABLE public.domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id uuid REFERENCES public.studios(id) ON DELETE CASCADE,
  domain text NOT NULL,
  verified boolean NOT NULL DEFAULT false,
  ssl boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.domains TO authenticated;
GRANT ALL ON public.domains TO service_role;
ALTER TABLE public.domains ENABLE ROW LEVEL SECURITY;
CREATE POLICY "superadmin all domains" ON public.domains FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- SUPPORT
CREATE TABLE public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id uuid REFERENCES public.studios(id) ON DELETE SET NULL,
  requester_email text,
  subject text NOT NULL,
  priority text NOT NULL DEFAULT 'normal',
  status text NOT NULL DEFAULT 'open',
  body text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_tickets TO authenticated;
GRANT ALL ON public.support_tickets TO service_role;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "superadmin all tickets" ON public.support_tickets FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- updated_at trigger
CREATE OR REPLACE FUNCTION public.tg_touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE TRIGGER t_studios_upd BEFORE UPDATE ON public.studios FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE TRIGGER t_subs_upd BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE TRIGGER t_coup_upd BEFORE UPDATE ON public.coupons FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE TRIGGER t_tmpl_upd BEFORE UPDATE ON public.templates FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE TRIGGER t_dom_upd BEFORE UPDATE ON public.domains FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
CREATE TRIGGER t_tick_upd BEFORE UPDATE ON public.support_tickets FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- SEED
INSERT INTO public.studios (name, owner_email, plan, status, mrr, storage_gb, users_count, health) VALUES
('Lens & Light Studios','studio@demo.com','Pro','Active',28000,42.3,12,94),
('Kriya Studios','ravi@kriya.co','Enterprise','Active',120000,318.2,42,98),
('Frame & Feather','owner@frameandfeather.in','Pro','Active',28000,88.4,12,91),
('Vermilion House','neha@vermilion.in','Creator','Trial',8400,12.1,4,74),
('Studio Aether','aether@studios.co','Creator','Active',8400,6.8,3,88),
('Beloved Frames','beloved@studios.co','Enterprise','Overdue',120000,412.7,28,62);

INSERT INTO public.subscriptions (studio_id, plan, status, amount, renews_at)
SELECT id, plan, CASE status WHEN 'Overdue' THEN 'past_due' WHEN 'Trial' THEN 'trialing' ELSE 'active' END, mrr, now() + interval '30 days' FROM public.studios;

INSERT INTO public.coupons (code, percent_off, active, expires_at, redemptions) VALUES
('LAUNCH50', 50, true, now() + interval '30 days', 142),
('WEDDING20', 20, true, now() + interval '90 days', 58),
('DIWALI30', 30, false, now() - interval '10 days', 214),
('CREATOR10', 10, true, null, 23);

INSERT INTO public.templates (name, category, published, uses, preview_url) VALUES
('Ivory Bloom', 'Wedding', true, 428, 'https://ryzion.app/t/ivory-bloom'),
('Midnight Vows', 'Wedding', true, 312, 'https://ryzion.app/t/midnight-vows'),
('Coastal Sangeet', 'Sangeet', true, 187, 'https://ryzion.app/t/coastal-sangeet'),
('Regal Baraat', 'Wedding', false, 0, null),
('Minimal Save-the-date', 'STD', true, 522, 'https://ryzion.app/t/minimal-std');

INSERT INTO public.domains (studio_id, domain, verified, ssl)
SELECT id, lower(replace(name,' ','')) || '.ryzion.app', true, true FROM public.studios;

INSERT INTO public.domains (studio_id, domain, verified, ssl)
SELECT id, 'www.' || lower(replace(name,' ','')) || '.com', false, false FROM public.studios LIMIT 3;

INSERT INTO public.support_tickets (studio_id, requester_email, subject, priority, status, body)
SELECT s.id, s.owner_email,
  (ARRAY['Payment failed on renewal','R2 upload keeps timing out','Custom domain not verifying','Need to change primary owner','Bulk restore deleted album'])[1 + (random()*4)::int],
  (ARRAY['low','normal','high','urgent'])[1 + (random()*3)::int],
  (ARRAY['open','pending','open','resolved'])[1 + (random()*3)::int],
  'Auto-generated seed ticket for demo.'
FROM public.studios s, generate_series(1,2);


-- ==========================================
-- MIGRATION: 20260716194845_e6c5d3dc-dd0b-46ce-a2b2-ab76b8458493.sql
-- ==========================================


-- Buckets registry
CREATE TABLE IF NOT EXISTS public.storage_buckets (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  provider text not null check (provider in ('r2','b2','bunny','s3','local')),
  tier text not null check (tier in ('hot','warm','cold')),
  region text,
  price_per_gb_month numeric(10,4) not null default 0,
  price_per_gb_egress numeric(10,4) not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Assets
CREATE TABLE IF NOT EXISTS public.storage_assets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid,
  owner_id uuid references auth.users(id) on delete set null,
  bucket_id uuid references public.storage_buckets(id) on delete set null,
  path text not null,
  original_name text,
  mime text,
  bytes bigint not null default 0,
  checksum text,
  tier text not null default 'hot' check (tier in ('hot','warm','cold')),
  thumb_status text not null default 'pending' check (thumb_status in ('pending','ready','failed','skipped')),
  avif_status text not null default 'pending' check (avif_status in ('pending','ready','failed','skipped')),
  webp_status text not null default 'pending' check (webp_status in ('pending','ready','failed','skipped')),
  last_accessed_at timestamptz,
  signed_url_ttl_seconds int not null default 3600,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
CREATE INDEX IF NOT EXISTS idx_storage_assets_tenant ON public.storage_assets(tenant_id);
CREATE INDEX IF NOT EXISTS idx_storage_assets_tier ON public.storage_assets(tier);
CREATE INDEX IF NOT EXISTS idx_storage_assets_last_accessed ON public.storage_assets(last_accessed_at);

-- Daily usage rollup
CREATE TABLE IF NOT EXISTS public.storage_usage_daily (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid,
  bucket_id uuid references public.storage_buckets(id) on delete cascade,
  day date not null,
  bytes_stored bigint not null default 0,
  bytes_egress bigint not null default 0,
  requests_get bigint not null default 0,
  requests_put bigint not null default 0,
  cost_estimate numeric(12,4) not null default 0,
  unique (tenant_id, bucket_id, day)
);
CREATE INDEX IF NOT EXISTS idx_storage_usage_daily_tenant_day ON public.storage_usage_daily(tenant_id, day);

-- Tier automation rules
CREATE TABLE IF NOT EXISTS public.storage_tier_rules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid,
  name text not null,
  from_tier text not null check (from_tier in ('hot','warm','cold')),
  to_tier text not null check (to_tier in ('hot','warm','cold')),
  older_than_days int not null,
  mime_prefix text,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.storage_buckets TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.storage_assets TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.storage_usage_daily TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.storage_tier_rules TO authenticated;
GRANT ALL ON public.storage_buckets, public.storage_assets, public.storage_usage_daily, public.storage_tier_rules TO service_role;

-- RLS
ALTER TABLE public.storage_buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_usage_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_tier_rules ENABLE ROW LEVEL SECURITY;

-- Buckets: readable by all authenticated (shared registry); admins manage.
CREATE POLICY "Buckets readable by authenticated"
  ON public.storage_buckets FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins manage buckets"
  ON public.storage_buckets FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Assets: owner or admin
CREATE POLICY "Owners view their assets"
  ON public.storage_assets FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Owners insert their assets"
  ON public.storage_assets FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());
CREATE POLICY "Owners update their assets"
  ON public.storage_assets FOR UPDATE TO authenticated
  USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Owners delete their assets"
  ON public.storage_assets FOR DELETE TO authenticated
  USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- Usage: admin only for now (aggregation data)
CREATE POLICY "Admins view usage"
  ON public.storage_usage_daily FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins manage usage"
  ON public.storage_usage_daily FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Rules: admin only
CREATE POLICY "Admins manage tier rules"
  ON public.storage_tier_rules FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Seed buckets and rules
INSERT INTO public.storage_buckets (code, name, provider, tier, region, price_per_gb_month, price_per_gb_egress)
VALUES
  ('r2-hot', 'Hot · Cloudflare R2', 'r2', 'hot', 'auto', 0.015, 0.000),
  ('b2-warm', 'Warm · Backblaze B2', 'b2', 'warm', 'us-west-004', 0.006, 0.010),
  ('bunny-cold', 'Cold · Bunny Edge', 'bunny', 'cold', 'global', 0.001, 0.005)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.storage_tier_rules (name, from_tier, to_tier, older_than_days, mime_prefix)
VALUES
  ('Auto-warm delivered media after 30d', 'hot', 'warm', 30, 'image/'),
  ('Auto-cold archives after 90d', 'warm', 'cold', 90, null),
  ('Auto-cold RAW footage after 60d', 'hot', 'cold', 60, 'video/')
ON CONFLICT DO NOTHING;


-- ==========================================
-- MIGRATION: 20260716195227_3661f029-2bdf-48fb-947c-e4410bd69918.sql
-- ==========================================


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


-- ==========================================
-- MIGRATION: 20260716195720_3511fef0-2d32-4436-8e5c-13c965727fb3.sql
-- ==========================================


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


-- ==========================================
-- MIGRATION: 20260716195739_258054ba-3957-4bd4-bea0-a43b7461c89d.sql
-- ==========================================

REVOKE EXECUTE ON FUNCTION public.ensure_default_pipeline(uuid) FROM PUBLIC, anon, authenticated;

-- ==========================================
-- MIGRATION: 20260716200501_5f0d7f37-4523-463f-a722-e707c2620a70.sql
-- ==========================================


ALTER TABLE public.storage_assets
  ADD COLUMN IF NOT EXISTS derivatives JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS webp_status TEXT NOT NULL DEFAULT 'pending';

CREATE TABLE IF NOT EXISTS public.storage_pipeline_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES public.storage_assets(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('thumb','webp','avif')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','ready','failed')),
  attempts INT NOT NULL DEFAULT 0,
  error TEXT,
  output_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.storage_pipeline_jobs TO authenticated;
GRANT ALL ON public.storage_pipeline_jobs TO service_role;

ALTER TABLE public.storage_pipeline_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner manages pipeline jobs"
  ON public.storage_pipeline_jobs FOR ALL
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

CREATE INDEX IF NOT EXISTS storage_pipeline_jobs_asset_idx ON public.storage_pipeline_jobs(asset_id);
CREATE INDEX IF NOT EXISTS storage_pipeline_jobs_status_idx ON public.storage_pipeline_jobs(status);

CREATE TRIGGER trg_pipeline_jobs_updated
  BEFORE UPDATE ON public.storage_pipeline_jobs
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

CREATE OR REPLACE FUNCTION public.enqueue_derivative_jobs(_asset UUID)
RETURNS SETOF public.storage_pipeline_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _owner UUID;
  _mime TEXT;
BEGIN
  SELECT owner_id, mime INTO _owner, _mime FROM public.storage_assets WHERE id = _asset;
  IF _owner IS NULL THEN RAISE EXCEPTION 'asset not found'; END IF;
  IF _owner <> auth.uid() THEN RAISE EXCEPTION 'forbidden'; END IF;

  UPDATE public.storage_assets
    SET thumb_status = CASE WHEN thumb_status = 'ready' THEN thumb_status ELSE 'queued' END,
        webp_status  = CASE WHEN webp_status  = 'ready' THEN webp_status  ELSE 'queued' END,
        avif_status  = CASE WHEN avif_status  = 'ready' THEN avif_status  ELSE 'queued' END
    WHERE id = _asset;

  RETURN QUERY
    INSERT INTO public.storage_pipeline_jobs(asset_id, owner_id, kind)
    SELECT _asset, _owner, k
    FROM (VALUES ('thumb'), ('webp'), ('avif')) AS v(k)
    WHERE _mime IS NULL OR _mime LIKE 'image/%'
    RETURNING *;
END; $$;

CREATE POLICY "owner reads ryzion-media"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'ryzion-media' AND owner = auth.uid());

CREATE POLICY "owner writes ryzion-media"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'ryzion-media' AND owner = auth.uid());

CREATE POLICY "owner updates ryzion-media"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'ryzion-media' AND owner = auth.uid());

CREATE POLICY "owner deletes ryzion-media"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'ryzion-media' AND owner = auth.uid());


-- ==========================================
-- MIGRATION: 20260716200524_231ef3e6-f54e-41f8-9788-fa351d9ec31e.sql
-- ==========================================


REVOKE ALL ON FUNCTION public.enqueue_derivative_jobs(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enqueue_derivative_jobs(uuid) TO authenticated, service_role;


-- ==========================================
-- MIGRATION: 20260716201358_cd96e052-54ae-48e1-bbde-da8331c86e7b.sql
-- ==========================================


-- Invoices
CREATE TABLE public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL,
  number TEXT NOT NULL,
  client_name TEXT NOT NULL,
  lead_id UUID REFERENCES public.crm_leads(id) ON DELETE SET NULL,
  amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'draft', -- draft|sent|paid|overdue|void
  due_date DATE,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at TIMESTAMPTZ,
  notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX invoices_owner_idx ON public.invoices(owner_id, issued_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoices TO authenticated;
GRANT ALL ON public.invoices TO service_role;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner manages invoices" ON public.invoices FOR ALL
  USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
CREATE TRIGGER invoices_touch BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- Payments
CREATE TABLE public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL,
  invoice_id UUID REFERENCES public.invoices(id) ON DELETE SET NULL,
  amount NUMERIC(14,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  method TEXT NOT NULL, -- razorpay_upi|razorpay_card|neft|cash|other
  reference TEXT,
  client_name TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payments_owner_idx ON public.payments(owner_id, received_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payments TO authenticated;
GRANT ALL ON public.payments TO service_role;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner manages payments" ON public.payments FOR ALL
  USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

-- Marketplace vendors — cross-tenant directory
CREATE TABLE public.marketplace_vendors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL, -- photographer|caterer|dj|florist|decor|mua|venue|other
  city TEXT,
  starting_price NUMERIC(14,2),
  price_unit TEXT DEFAULT 'package',
  rating NUMERIC(3,2) DEFAULT 5.0,
  jobs_completed INT NOT NULL DEFAULT 0,
  is_pro BOOLEAN NOT NULL DEFAULT false,
  is_verified BOOLEAN NOT NULL DEFAULT false,
  cover_tint TEXT DEFAULT 'from-[var(--op-brand)] to-purple-400',
  description TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  tags TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active', -- active|paused|removed
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX vendors_cat_idx ON public.marketplace_vendors(category, status);
GRANT SELECT ON public.marketplace_vendors TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.marketplace_vendors TO authenticated;
GRANT ALL ON public.marketplace_vendors TO service_role;
ALTER TABLE public.marketplace_vendors ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone auth can browse active vendors" ON public.marketplace_vendors
  FOR SELECT TO authenticated USING (status = 'active' OR owner_id = auth.uid());
CREATE POLICY "Vendors manage own listing" ON public.marketplace_vendors
  FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
CREATE POLICY "Vendors update own listing" ON public.marketplace_vendors
  FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
CREATE POLICY "Vendors delete own listing" ON public.marketplace_vendors
  FOR DELETE TO authenticated USING (owner_id = auth.uid());
CREATE TRIGGER vendors_touch BEFORE UPDATE ON public.marketplace_vendors
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- Quote requests
CREATE TABLE public.vendor_quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID NOT NULL REFERENCES public.marketplace_vendors(id) ON DELETE CASCADE,
  requester_id UUID NOT NULL,
  event_date DATE,
  budget NUMERIC(14,2),
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending|responded|booked|declined
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX quotes_vendor_idx ON public.vendor_quotes(vendor_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE ON public.vendor_quotes TO authenticated;
GRANT ALL ON public.vendor_quotes TO service_role;
ALTER TABLE public.vendor_quotes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Requester or vendor owner reads quotes" ON public.vendor_quotes
  FOR SELECT TO authenticated USING (
    requester_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.marketplace_vendors v WHERE v.id = vendor_id AND v.owner_id = auth.uid())
  );
CREATE POLICY "Anyone auth requests quote" ON public.vendor_quotes
  FOR INSERT TO authenticated WITH CHECK (requester_id = auth.uid());
CREATE POLICY "Vendor owner updates quote" ON public.vendor_quotes
  FOR UPDATE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.marketplace_vendors v WHERE v.id = vendor_id AND v.owner_id = auth.uid())
  );


-- ==========================================
-- MIGRATION: 20260716201856_78a5af70-e591-49ea-bb6a-2cb9e3e683f3.sql
-- ==========================================


ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS company_type TEXT,
  ADD COLUMN IF NOT EXISTS categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS onboarded_at TIMESTAMPTZ;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_company_type_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_company_type_check
  CHECK (company_type IS NULL OR company_type IN ('photography','planner','venue','decor','invitation','catering','makeup'));


-- ==========================================
-- MIGRATION: 20260716202342_fe9860f1-2c26-416b-a00b-5cd79141bb4b.sql
-- ==========================================


ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS team_size INTEGER,
  ADD COLUMN IF NOT EXISTS weddings_per_month INTEGER,
  ADD COLUMN IF NOT EXISTS disabled_modules JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS recommended_plan TEXT;


-- ==========================================
-- MIGRATION: 20260717001945_fa596e5a-40ba-4407-b963-29733636c8fe.sql
-- ==========================================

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

-- ==========================================
-- MIGRATION: 20260717002314_84a8a3fe-ed5d-4472-9e69-149eb86f8f3f.sql
-- ==========================================


CREATE TABLE public.projects (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'Wedding',
  event_date DATE,
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  team_size INTEGER NOT NULL DEFAULT 1 CHECK (team_size >= 0),
  budget_inr NUMERIC(14,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Planning' CHECK (status IN ('Kickoff','Planning','On track','At risk','Delivery','Wrap-up','Completed','Cancelled')),
  accent TEXT NOT NULL DEFAULT 'from-rose-400 to-orange-300',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.projects TO authenticated;
GRANT ALL ON public.projects TO service_role;

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage their projects" ON public.projects
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE TRIGGER projects_touch_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

CREATE INDEX projects_owner_event_idx ON public.projects(owner_id, event_date);


-- ==========================================
-- MIGRATION: 20260717005624_d3ad88f7-ed24-433b-a64d-8d3b802316a2.sql
-- ==========================================

CREATE TABLE public.calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  event_type TEXT NOT NULL DEFAULT 'meeting' CHECK (event_type IN ('shoot','meeting','wedding','delivery','call','other')),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  all_day BOOLEAN NOT NULL DEFAULT false,
  location TEXT,
  color TEXT NOT NULL DEFAULT '#5B7FFF',
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX calendar_events_owner_starts_idx ON public.calendar_events(owner_id, starts_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.calendar_events TO authenticated;
GRANT ALL ON public.calendar_events TO service_role;

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own calendar events"
  ON public.calendar_events FOR ALL
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

CREATE TRIGGER calendar_events_touch_updated_at
  BEFORE UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- ==========================================
-- MIGRATION: 20260717010206_ecddcc0b-4372-4c34-854f-a5d8cb612965.sql
-- ==========================================


CREATE TABLE public.team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'Crew',
  city TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','on_leave')),
  load_pct INT NOT NULL DEFAULT 0 CHECK (load_pct BETWEEN 0 AND 100),
  jobs_count INT NOT NULL DEFAULT 0,
  rating NUMERIC(3,1) DEFAULT 0,
  base_salary NUMERIC(12,2) DEFAULT 0,
  tint TEXT DEFAULT 'from-violet-400 to-indigo-300',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_members TO authenticated;
GRANT ALL ON public.team_members TO service_role;

ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage team members" ON public.team_members
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE TRIGGER team_members_touch_updated_at
  BEFORE UPDATE ON public.team_members
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

CREATE INDEX team_members_owner_idx ON public.team_members(owner_id);


CREATE TABLE public.team_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.team_members(id) ON DELETE CASCADE,
  day DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'present' CHECK (status IN ('present','absent','leave','half_day')),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (member_id, day)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.team_attendance TO authenticated;
GRANT ALL ON public.team_attendance TO service_role;

ALTER TABLE public.team_attendance ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage attendance" ON public.team_attendance
  FOR ALL USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE INDEX team_attendance_owner_day_idx ON public.team_attendance(owner_id, day);


-- ==========================================
-- MIGRATION: 20260717024447_0a0b0b9e-418e-4b78-ba61-5b9dbfacb906.sql
-- ==========================================


CREATE TABLE public.gallery_albums (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  cover_tint TEXT NOT NULL DEFAULT 'from-rose-300 via-fuchsia-300 to-violet-400',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.gallery_albums TO authenticated;
GRANT ALL ON public.gallery_albums TO service_role;

ALTER TABLE public.gallery_albums ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner manages gallery albums"
ON public.gallery_albums FOR ALL
USING (auth.uid() = owner_id)
WITH CHECK (auth.uid() = owner_id);

CREATE TRIGGER gallery_albums_updated_at
BEFORE UPDATE ON public.gallery_albums
FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

ALTER TABLE public.storage_assets
  ADD COLUMN IF NOT EXISTS album_id UUID REFERENCES public.gallery_albums(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS starred BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_storage_assets_album ON public.storage_assets(album_id);
CREATE INDEX IF NOT EXISTS idx_storage_assets_owner_created ON public.storage_assets(owner_id, created_at DESC);


-- ==========================================
-- MIGRATION: 20260717024921_bebbed65-1450-4e31-aa50-d04f26bb0674.sql
-- ==========================================


CREATE TABLE public.wedding_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  couple_a TEXT NOT NULL DEFAULT '',
  couple_b TEXT NOT NULL DEFAULT '',
  wedding_date DATE,
  venue TEXT NOT NULL DEFAULT '',
  template TEXT NOT NULL DEFAULT 'marigold',
  rsvp_slug TEXT NOT NULL DEFAULT '',
  recipient_count INT NOT NULL DEFAULT 0,
  channels JSONB NOT NULL DEFAULT '{"whatsapp":true,"email":true,"sms":false,"print":false}'::jsonb,
  status TEXT NOT NULL DEFAULT 'draft',
  version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.wedding_invites TO authenticated;
GRANT ALL ON public.wedding_invites TO service_role;

ALTER TABLE public.wedding_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage own invites" ON public.wedding_invites
  FOR ALL TO authenticated
  USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

CREATE INDEX idx_wedding_invites_owner ON public.wedding_invites(owner_id, updated_at DESC);

CREATE TRIGGER trg_wedding_invites_touch
  BEFORE UPDATE ON public.wedding_invites
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();


-- ==========================================
-- MIGRATION: 20260717025146_afd61115-ea1d-4508-86be-62f532a55c96.sql
-- ==========================================


ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS legal_name TEXT,
  ADD COLUMN IF NOT EXISTS gstin TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS website TEXT,
  ADD COLUMN IF NOT EXISTS preferences JSONB NOT NULL DEFAULT '{
    "two_factor": true,
    "portal_branding": true,
    "auto_invoicing": true,
    "marketplace_listing": false,
    "copilot_enabled": true
  }'::jsonb;


-- ==========================================
-- MIGRATION: 20260718081955_c140cf63-261a-45a0-8935-bd26fa8deeaf.sql
-- ==========================================


-- 1. Enum for org roles
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'org_role_enum') THEN
    CREATE TYPE public.org_role_enum AS ENUM (
      'owner','admin','manager','sales','marketing','finance','support',
      'photographer','videographer','editor','freelancer','employee','client','guest'
    );
  END IF;
END $$;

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


-- ==========================================
-- MIGRATION: 20260718082327_47bb51c2-73d6-4fee-b7e6-34c4cce7c555.sql
-- ==========================================


-- event_type_enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'event_type_enum') THEN
    CREATE TYPE public.event_type_enum AS ENUM (
      'wedding','engagement','birthday','anniversary','corporate','conference',
      'festival','concert','exhibition','tradeshow','product_launch','brand_activation',
      'gala','fundraiser','sports','religious','cultural','graduation','baby_shower',
      'reunion','retreat','workshop','photoshoot','film_production','other'
    );
  END IF;
END $$;

-- Auto-fill organization_id trigger
CREATE OR REPLACE FUNCTION public.tg_set_organization_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NEW.organization_id IS NULL THEN
    NEW.organization_id := public.current_org();
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'builder_sites','builder_versions','builder_ai_generations',
    'calendar_events','coupons','crm_leads','crm_pipelines','crm_stages','crm_tasks',
    'domains','gallery_albums','invoices','marketplace_vendors','payments',
    'projects','storage_assets','storage_buckets','storage_pipeline_jobs',
    'storage_tier_rules','storage_usage_daily','studios','subscriptions',
    'support_tickets','team_attendance','team_members','templates',
    'vendor_quotes','wedding_invites'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = t AND column_name = 'organization_id'
    ) THEN
      EXECUTE format(
        'DROP TRIGGER IF EXISTS set_organization_id ON public.%I;
         CREATE TRIGGER set_organization_id
           BEFORE INSERT ON public.%I
           FOR EACH ROW EXECUTE FUNCTION public.tg_set_organization_id();',
        t, t
      );
    END IF;
  END LOOP;
END $$;

-- event_type on projects & wedding_invites
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS event_type public.event_type_enum NOT NULL DEFAULT 'wedding';

ALTER TABLE public.wedding_invites
  ADD COLUMN IF NOT EXISTS event_type public.event_type_enum NOT NULL DEFAULT 'wedding';

-- Client-name aliases on wedding_invites
ALTER TABLE public.wedding_invites
  ADD COLUMN IF NOT EXISTS primary_client_name text,
  ADD COLUMN IF NOT EXISTS secondary_client_name text;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='wedding_invites' AND column_name='couple_a') THEN
    UPDATE public.wedding_invites SET primary_client_name = couple_a WHERE primary_client_name IS NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='wedding_invites' AND column_name='couple_b') THEN
    UPDATE public.wedding_invites SET secondary_client_name = couple_b WHERE secondary_client_name IS NULL;
  END IF;
END $$;


-- ==========================================
-- MIGRATION: 20260718082846_7d82f11a-e49a-4142-a195-2e662b41bbd7.sql
-- ==========================================


ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deleted'));

CREATE INDEX IF NOT EXISTS idx_profiles_deleted_at ON public.profiles(deleted_at);
CREATE INDEX IF NOT EXISTS idx_profiles_status ON public.profiles(status);


-- ==========================================
-- MIGRATION: 20260718145004_e3f138d7-e1a3-4515-894d-5d35c1756b43.sql
-- ==========================================


-- =========================
-- Rate limiting (Postgres-backed, adapter-swappable)
-- =========================
CREATE TABLE IF NOT EXISTS public.rate_limits (
  bucket TEXT NOT NULL,
  key    TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (bucket, key, window_start)
);
CREATE INDEX IF NOT EXISTS rate_limits_expires_idx ON public.rate_limits(expires_at);

GRANT ALL ON public.rate_limits TO service_role;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
-- No public policies: only accessed via SECURITY DEFINER RPC.

-- Atomic "hit" — fixed-window counter. Returns allowed / remaining / reset_at / retry_after_seconds.
CREATE OR REPLACE FUNCTION public.rl_hit(
  _bucket TEXT,
  _key    TEXT,
  _limit  INTEGER,
  _window_seconds INTEGER
) RETURNS TABLE(allowed BOOLEAN, remaining INTEGER, reset_at TIMESTAMPTZ, retry_after INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _now TIMESTAMPTZ := now();
  _wstart TIMESTAMPTZ := to_timestamp(floor(extract(epoch FROM _now) / _window_seconds) * _window_seconds);
  _reset  TIMESTAMPTZ := _wstart + make_interval(secs => _window_seconds);
  _cnt INTEGER;
BEGIN
  INSERT INTO public.rate_limits(bucket, key, window_start, count, expires_at)
  VALUES (_bucket, _key, _wstart, 1, _reset + interval '1 hour')
  ON CONFLICT (bucket, key, window_start)
  DO UPDATE SET count = public.rate_limits.count + 1
  RETURNING count INTO _cnt;

  IF _cnt > _limit THEN
    RETURN QUERY SELECT
      FALSE,
      0,
      _reset,
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM (_reset - _now)))::INTEGER);
  ELSE
    RETURN QUERY SELECT
      TRUE,
      GREATEST(0, _limit - _cnt),
      _reset,
      0;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.rl_hit(TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rl_hit(TEXT, TEXT, INTEGER, INTEGER) TO authenticated, anon, service_role;

-- Housekeeping: prune old buckets. Run manually or via pg_cron later.
CREATE OR REPLACE FUNCTION public.rl_prune() RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n INTEGER;
BEGIN
  DELETE FROM public.rate_limits WHERE expires_at < now();
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END; $$;
REVOKE ALL ON FUNCTION public.rl_prune() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rl_prune() TO service_role;

-- =========================
-- Security events (audit log for rate-limit violations + auth events)
-- =========================
CREATE TABLE IF NOT EXISTS public.security_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  event_type TEXT NOT NULL,      -- rate_limit_exceeded, login_failed, signup_blocked, etc.
  severity TEXT NOT NULL DEFAULT 'info', -- info | warn | critical
  ip TEXT,
  user_id UUID,
  email TEXT,
  bucket TEXT,
  route TEXT,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS security_events_created_idx ON public.security_events(created_at DESC);
CREATE INDEX IF NOT EXISTS security_events_type_idx ON public.security_events(event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS security_events_ip_idx ON public.security_events(ip);

GRANT SELECT ON public.security_events TO authenticated;
GRANT ALL ON public.security_events TO service_role;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;

-- Only superadmins can read.
CREATE POLICY "superadmins_read_security_events" ON public.security_events
FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'superadmin'::app_role));


-- ==========================================
-- MIGRATION: 20260718145656_520839b1-a885-4cf0-8f5b-c02db4eeafc3.sql
-- ==========================================


CREATE TABLE IF NOT EXISTS public.jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','done','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_until TIMESTAMPTZ,
  error TEXT,
  organization_id UUID,
  owner_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS jobs_due_idx ON public.jobs(kind, status, run_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS jobs_org_idx ON public.jobs(organization_id);

GRANT SELECT ON public.jobs TO authenticated;
GRANT ALL ON public.jobs TO service_role;

ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Superadmins read all jobs"
  ON public.jobs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin'));

CREATE POLICY "Org members read own jobs"
  ON public.jobs FOR SELECT TO authenticated
  USING (organization_id IS NOT NULL AND public.is_org_member(auth.uid(), organization_id));

CREATE OR REPLACE FUNCTION public.tg_jobs_touch()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS jobs_touch ON public.jobs;
CREATE TRIGGER jobs_touch BEFORE UPDATE ON public.jobs
  FOR EACH ROW EXECUTE FUNCTION public.tg_jobs_touch();

-- Atomic claim: lease up to _limit due jobs of the given kinds. Service-role only.
CREATE OR REPLACE FUNCTION public.claim_jobs(_kinds TEXT[], _limit INTEGER, _lease_seconds INTEGER DEFAULT 60)
RETURNS SETOF public.jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.jobs j
     SET status = 'running',
         attempts = j.attempts + 1,
         locked_until = now() + make_interval(secs => _lease_seconds)
   WHERE j.id IN (
     SELECT id FROM public.jobs
      WHERE status = 'pending'
        AND kind = ANY(_kinds)
        AND run_at <= now()
        AND (locked_until IS NULL OR locked_until < now())
      ORDER BY run_at
      LIMIT _limit
      FOR UPDATE SKIP LOCKED
   )
  RETURNING j.*;
END; $$;

REVOKE ALL ON FUNCTION public.claim_jobs(TEXT[], INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_jobs(TEXT[], INTEGER, INTEGER) TO service_role;

-- Aggregated stats for admin dashboard.
CREATE OR REPLACE VIEW public.job_stats AS
  SELECT kind,
         COUNT(*) FILTER (WHERE status = 'pending')  AS pending,
         COUNT(*) FILTER (WHERE status = 'running')  AS running,
         COUNT(*) FILTER (WHERE status = 'failed')   AS failed,
         COUNT(*) FILTER (WHERE status = 'done')     AS done
    FROM public.jobs
   GROUP BY kind;

GRANT SELECT ON public.job_stats TO authenticated;


-- ==========================================
-- MIGRATION: 20260718152937_1667e50a-d1ea-4edf-a559-2134975c6388.sql
-- ==========================================

-- 1. Backfill orphan pipelines with the six seed stages.
INSERT INTO public.crm_stages (pipeline_id, owner_id, name, color, position, is_won, is_lost)
SELECT p.id, p.owner_id, v.name, v.color, v.position, v.is_won, v.is_lost
FROM public.crm_pipelines p
CROSS JOIN LATERAL (
  VALUES
    ('New Enquiry',   '#5B7FFF', 0, false, false),
    ('Qualified',     '#8B5CF6', 1, false, false),
    ('Proposal Sent', '#EC4899', 2, false, false),
    ('Negotiation',   '#F59E0B', 3, false, false),
    ('Booked',        '#10B981', 4, true,  false),
    ('Lost',          '#EF4444', 5, false, true)
) AS v(name, color, position, is_won, is_lost)
WHERE NOT EXISTS (
  SELECT 1 FROM public.crm_stages s WHERE s.pipeline_id = p.id
);

-- 2. Enforce one default pipeline per owner.
CREATE UNIQUE INDEX IF NOT EXISTS crm_pipelines_one_default_per_owner
  ON public.crm_pipelines (owner_id)
  WHERE is_default = true;

-- ==========================================
-- MIGRATION: 20260718153545_f10adf9d-555e-4dfc-b527-701326cbd7d8.sql
-- ==========================================

-- 1. Typed metadata columns
ALTER TABLE public.storage_assets
  ADD COLUMN IF NOT EXISTS module text,
  ADD COLUMN IF NOT EXISTS entity text,
  ADD COLUMN IF NOT EXISTS entity_id uuid,
  ADD COLUMN IF NOT EXISTS etag text,
  ADD COLUMN IF NOT EXISTS width integer,
  ADD COLUMN IF NOT EXISTS height integer,
  ADD COLUMN IF NOT EXISTS duration_seconds numeric(10,3);

CREATE INDEX IF NOT EXISTS idx_storage_assets_module_entity
  ON public.storage_assets (organization_id, module, entity, entity_id);

-- 2. Audit trail (append-only)
CREATE TABLE IF NOT EXISTS public.storage_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid,
  actor_id uuid,
  action text NOT NULL CHECK (action IN ('upload','delete','download','signed_url','pipeline','retier')),
  asset_id uuid,
  object_key text,
  bytes bigint,
  ip inet,
  user_agent text,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.storage_audit_events TO authenticated;
GRANT ALL ON public.storage_audit_events TO service_role;

ALTER TABLE public.storage_audit_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "audit events readable within org"
  ON public.storage_audit_events FOR SELECT
  TO authenticated
  USING (
    organization_id = public.current_org()
    AND public.is_org_member(auth.uid(), organization_id)
  );

CREATE POLICY "audit events writable by members"
  ON public.storage_audit_events FOR INSERT
  TO authenticated
  WITH CHECK (
    (actor_id IS NULL OR actor_id = auth.uid())
    AND (
      organization_id IS NULL
      OR public.is_org_member(auth.uid(), organization_id)
    )
  );

CREATE INDEX IF NOT EXISTS idx_storage_audit_events_org_created
  ON public.storage_audit_events (organization_id, created_at DESC);

CREATE TRIGGER trg_storage_audit_events_org
  BEFORE INSERT ON public.storage_audit_events
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_organization_id();

-- 3. Per-tenant usage rollup (view — always fresh, no worker needed)
CREATE OR REPLACE VIEW public.storage_usage_by_org AS
SELECT
  organization_id,
  COUNT(*)                                                              AS file_count,
  COALESCE(SUM(bytes), 0)                                               AS bytes_total,
  COUNT(*) FILTER (WHERE mime LIKE 'image/%')                           AS image_count,
  COALESCE(SUM(bytes) FILTER (WHERE mime LIKE 'image/%'), 0)            AS image_bytes,
  COUNT(*) FILTER (WHERE mime LIKE 'video/%')                           AS video_count,
  COALESCE(SUM(bytes) FILTER (WHERE mime LIKE 'video/%'), 0)            AS video_bytes,
  COUNT(*) FILTER (WHERE mime LIKE 'application/%' OR mime LIKE 'text/%') AS document_count,
  COALESCE(SUM(bytes) FILTER (WHERE mime LIKE 'application/%' OR mime LIKE 'text/%'), 0) AS document_bytes,
  MAX(created_at)                                                       AS last_upload_at
FROM public.storage_assets
WHERE organization_id IS NOT NULL
GROUP BY organization_id;

GRANT SELECT ON public.storage_usage_by_org TO authenticated;
GRANT ALL   ON public.storage_usage_by_org TO service_role;

-- ==========================================
-- MIGRATION: 20260718153605_4208e50c-66ae-4bb7-ad60-7e146a262de4.sql
-- ==========================================

ALTER VIEW public.storage_usage_by_org SET (security_invoker = true);

-- ==========================================
-- MIGRATION: 20260718180000_auth_extension.sql
-- ==========================================

-- Auth Extension Migration
-- Tables: user_sessions, org_invitations, client_portal_invitations, audit_events, trusted_devices

-- 1. Create user_sessions table
CREATE TABLE IF NOT EXISTS public.user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL UNIQUE,
  device_name TEXT,
  browser TEXT,
  os TEXT,
  ip_address TEXT,
  location TEXT,
  last_activity TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read own sessions" ON public.user_sessions FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own sessions" ON public.user_sessions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own sessions" ON public.user_sessions FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own sessions" ON public.user_sessions FOR DELETE TO authenticated USING (auth.uid() = user_id);
CREATE INDEX idx_user_sessions_user ON public.user_sessions(user_id);
CREATE INDEX idx_user_sessions_session_id ON public.user_sessions(session_id);

-- 2. Create org_invitations table
CREATE TABLE IF NOT EXISTS public.org_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  role public.org_role_enum NOT NULL DEFAULT 'employee',
  token TEXT NOT NULL UNIQUE,
  invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  accepted_at TIMESTAMPTZ,
  UNIQUE(email, organization_id)
);

ALTER TABLE public.org_invitations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read invitations for organization" ON public.org_invitations FOR SELECT TO authenticated
  USING (public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[]));
CREATE POLICY "Admins manage invitations for organization" ON public.org_invitations FOR ALL TO authenticated
  USING (public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[]))
  WITH CHECK (public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[]));
CREATE INDEX idx_org_invitations_token ON public.org_invitations(token);

-- 3. Create client_portal_invitations table
CREATE TABLE IF NOT EXISTS public.client_portal_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  accepted_at TIMESTAMPTZ,
  UNIQUE(email, organization_id)
);

ALTER TABLE public.client_portal_invitations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read client invitations" ON public.client_portal_invitations FOR SELECT TO authenticated
  USING (public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[]));
CREATE POLICY "Admins manage client invitations" ON public.client_portal_invitations FOR ALL TO authenticated
  USING (public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[]))
  WITH CHECK (public.org_has_role(auth.uid(), organization_id, ARRAY['owner','admin']::public.org_role_enum[]));
CREATE INDEX idx_client_invitations_token ON public.client_portal_invitations(token);

-- 4. Create audit_events table
CREATE TABLE IF NOT EXISTS public.audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own audit logs" ON public.audit_events FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Superadmins read all audit logs" ON public.audit_events FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin'));
CREATE INDEX idx_audit_events_user ON public.audit_events(user_id);
CREATE INDEX idx_audit_events_created_at ON public.audit_events(created_at DESC);

-- 5. Create trusted_devices table
CREATE TABLE IF NOT EXISTS public.trusted_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_key TEXT NOT NULL UNIQUE,
  device_name TEXT,
  last_used_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.trusted_devices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own trusted devices" ON public.trusted_devices FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE INDEX idx_trusted_devices_user ON public.trusted_devices(user_id);

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sessions TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.org_invitations TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_portal_invitations TO authenticated, service_role;
GRANT SELECT, INSERT ON public.audit_events TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trusted_devices TO authenticated, service_role;


-- ==========================================
-- MIGRATION: 20260719000000_invitation_customers.sql
-- ==========================================

-- Alter profiles table to add user_type column (nullable to track selection)
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS user_type TEXT CHECK (user_type IN ('STUDIO', 'INVITATION'));

-- Backfill existing profiles to STUDIO user_type
UPDATE public.profiles SET user_type = 'STUDIO' WHERE user_type IS NULL;

-- Create invitation_accounts table
CREATE TABLE public.invitation_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bride_name TEXT NOT NULL,
  groom_name TEXT NOT NULL,
  event_date DATE NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('draft', 'published')) DEFAULT 'draft',
  payment_status TEXT NOT NULL CHECK (payment_status IN ('pending', 'paid', 'cancelled')) DEFAULT 'pending',
  selected_plan TEXT CHECK (selected_plan IN ('STANDARD', 'PREMIUM')),
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Create invitation_orders table
CREATE TABLE public.invitation_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_account_id UUID NOT NULL REFERENCES public.invitation_accounts(id) ON DELETE CASCADE,
  plan TEXT NOT NULL CHECK (plan IN ('STANDARD', 'PREMIUM')),
  amount NUMERIC NOT NULL,
  payment_status TEXT NOT NULL CHECK (payment_status IN ('pending', 'paid', 'failed')) DEFAULT 'pending',
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.invitation_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitation_orders ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users can manage their own invitation accounts" ON public.invitation_accounts
  FOR ALL TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "Users can view public published invitation accounts" ON public.invitation_accounts
  FOR SELECT TO anon, authenticated USING (status = 'published');

CREATE POLICY "Users can manage their own invitation orders" ON public.invitation_orders
  FOR ALL TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.invitation_accounts
      WHERE id = invitation_account_id AND user_id = auth.uid()
    )
  );

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invitation_accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invitation_orders TO authenticated;
GRANT SELECT ON public.invitation_accounts TO anon;
GRANT ALL ON public.invitation_accounts TO service_role;
GRANT ALL ON public.invitation_orders TO service_role;

-- Alter invitation_accounts to add public_slug, website_name, slug_reserved_at, slug_status, template_id, story, venue_address
ALTER TABLE public.invitation_accounts ADD COLUMN IF NOT EXISTS public_slug TEXT UNIQUE;
ALTER TABLE public.invitation_accounts ADD COLUMN IF NOT EXISTS website_name TEXT;
ALTER TABLE public.invitation_accounts ADD COLUMN IF NOT EXISTS slug_reserved_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.invitation_accounts ADD COLUMN IF NOT EXISTS slug_status TEXT CHECK (slug_status IN ('draft', 'reserved', 'published')) DEFAULT 'draft';
ALTER TABLE public.invitation_accounts ADD COLUMN IF NOT EXISTS template_id TEXT DEFAULT 'classic';
ALTER TABLE public.invitation_accounts ADD COLUMN IF NOT EXISTS story TEXT;
ALTER TABLE public.invitation_accounts ADD COLUMN IF NOT EXISTS venue_address TEXT;

-- Index public_slug
CREATE INDEX IF NOT EXISTS idx_invitation_accounts_public_slug ON public.invitation_accounts(public_slug);

-- Create slugify function
CREATE OR REPLACE FUNCTION public.slugify(value TEXT)
RETURNS TEXT AS $$
DECLARE
  slugified TEXT;
BEGIN
  -- Lowercase and convert spaces/underscores/special chars to hyphens
  slugified := lower(trim(value));
  -- Replace spaces and other separator characters with hyphens
  slugified := regexp_replace(slugified, '[^a-z0-9]+', '-', 'g');
  -- Remove leading and trailing hyphens
  slugified := regexp_replace(slugified, '^-+|-+$', '', 'g');
  RETURN slugified;
END;
$$ LANGUAGE plpgsql;

-- Backfill existing invitation_accounts
DO $$
DECLARE
  rec RECORD;
  base_slug TEXT;
  target_slug TEXT;
  counter INTEGER;
BEGIN
  FOR rec IN SELECT id, bride_name, groom_name, payment_status FROM public.invitation_accounts WHERE public_slug IS NULL LOOP
    -- Generate base slug: bride_name-groom_name
    base_slug := public.slugify(rec.bride_name || '-' || rec.groom_name);
    
    -- Ensure min length of 3
    IF length(base_slug) < 3 THEN
      base_slug := base_slug || '-wedding';
    END IF;
    
    -- Truncate to maximum 50 characters
    base_slug := substring(base_slug, 1, 50);
    
    target_slug := base_slug;
    counter := 2;
    
    -- Loop until we find a unique slug
    WHILE EXISTS (SELECT 1 FROM public.invitation_accounts WHERE public_slug = target_slug) LOOP
      target_slug := substring(base_slug, 1, 45) || '-' || counter;
      counter := counter + 1;
    END LOOP;
    
    -- Update the record
    UPDATE public.invitation_accounts
    SET 
      public_slug = target_slug,
      website_name = rec.bride_name || ' & ' || rec.groom_name,
      slug_status = CASE WHEN rec.payment_status = 'paid' THEN 'published'::text ELSE 'draft'::text END,
      slug_reserved_at = now()
    WHERE id = rec.id;
  END LOOP;
END $$;

-- ==========================================
-- MIGRATION: 20260720210000_platform_administration.sql
-- ==========================================

-- 1. Create purchases table for manual & automated add-on grants
CREATE TABLE IF NOT EXISTS public.purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  studio_id UUID REFERENCES public.studios(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL,
  amount NUMERIC NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  payment_method TEXT NOT NULL,
  reference_number TEXT NOT NULL,
  reason TEXT NOT NULL,
  granted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  invoice_id TEXT,
  status TEXT NOT NULL DEFAULT 'completed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own purchases" ON public.purchases FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Superadmins manage all purchases" ON public.purchases FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));
CREATE INDEX IF NOT EXISTS idx_purchases_user ON public.purchases(user_id);
CREATE INDEX IF NOT EXISTS idx_purchases_studio ON public.purchases(studio_id);

-- 2. Create billing_ledgers table
CREATE TABLE IF NOT EXISTS public.billing_ledgers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  studio_id UUID REFERENCES public.studios(id) ON DELETE CASCADE,
  purchase_id UUID REFERENCES public.purchases(id) ON DELETE SET NULL,
  amount NUMERIC NOT NULL,
  type TEXT NOT NULL DEFAULT 'debit',
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.billing_ledgers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own billing ledgers" ON public.billing_ledgers FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Superadmins manage all billing ledgers" ON public.billing_ledgers FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- 3. Create subscription_history table
CREATE TABLE IF NOT EXISTS public.subscription_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_id UUID REFERENCES public.studios(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  previous_plan TEXT,
  new_plan TEXT NOT NULL,
  action TEXT NOT NULL,
  reason TEXT NOT NULL,
  performed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.subscription_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own subscription history" ON public.subscription_history FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Superadmins manage subscription history" ON public.subscription_history FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- 4. Create impersonation_logs table
CREATE TABLE IF NOT EXISTS public.impersonation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  impersonator_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  ip_address TEXT,
  user_agent TEXT
);

ALTER TABLE public.impersonation_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Superadmins read impersonation logs" ON public.impersonation_logs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin'));
CREATE POLICY "Superadmins insert impersonation logs" ON public.impersonation_logs FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'superadmin'));
CREATE POLICY "Superadmins update impersonation logs" ON public.impersonation_logs FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin'));

-- 5. Create notifications table
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'system',
  read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own notifications" ON public.notifications FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users update own notifications" ON public.notifications FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Superadmins create notifications" ON public.notifications FOR INSERT TO authenticated WITH CHECK (true);

-- 6. Create user_module_permissions table
CREATE TABLE IF NOT EXISTS public.user_module_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  module_code TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, module_code)
);

ALTER TABLE public.user_module_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own module permissions" ON public.user_module_permissions FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Superadmins manage module permissions" ON public.user_module_permissions FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'superadmin')) WITH CHECK (public.has_role(auth.uid(), 'superadmin'));

-- ==========================================
-- MIGRATION: 20260720220000_module_access_engine.sql
-- ==========================================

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




