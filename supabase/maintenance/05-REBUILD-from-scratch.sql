-- ============================================================================
-- RYZION · REBUILD FROM SCRATCH
--
-- GENERATED FILE — do not edit by hand.
--   Regenerate: node src/scripts/build_rebuild_sql.mjs
--   Generated:  2026-08-10 from 61 migrations
--
-- DESTRUCTIVE. Drops the entire public schema and rebuilds it. Everything in
-- public is lost: profiles, organizations, invitation accounts, galleries.
--
-- What SURVIVES: auth.users. Logins are in the auth schema and are not touched,
-- which is why the superadmin seed at the end can find the existing account.
--
-- WHAT IT DOES, in one transaction — any failure rolls the whole thing back and
-- leaves the database exactly as it was:
--   0. Reset the public schema
--   1. All 61 migrations in version order
--   2. Module-access table grants   (no migration covers these)
--   3. Superadmin table grants      (no migration covers these either)
--   4. Anonymous column scoping     (no migration covers this)
--   5. Re-seed profiles + superadmin for surviving auth.users
--   6. Populate CLI migration history so `supabase db push` works afterwards
--
-- Run it in the Supabase SQL editor. Read section 5 before you run it.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 0 · RESET
-- ============================================================================

DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON SCHEMA public TO postgres;
ALTER SCHEMA public OWNER TO postgres;

-- Objects the migrations create outside public. DROP SCHEMA cannot reach these,
-- so they survive the reset and the bare CREATE below would fail with 42710
-- "already exists" — which is what broke the first production run, on
-- "owner reads ryzion-media". Dropping them here makes the rebuild re-runnable.
-- Storage OBJECTS are untouched: this drops access policies, never files.
--
-- Guarded on to_regclass because DROP POLICY IF EXISTS guards the POLICY, not the
-- RELATION: on a project without the storage tables it would still throw
-- "relation storage.objects does not exist". Every Supabase project ships the
-- storage schema, but this file should not depend on that being true.
DO $rebuild_cleanup$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "owner reads ryzion-media" ON storage.objects;
    DROP POLICY IF EXISTS "owner writes ryzion-media" ON storage.objects;
    DROP POLICY IF EXISTS "owner updates ryzion-media" ON storage.objects;
    DROP POLICY IF EXISTS "owner deletes ryzion-media" ON storage.objects;
    DROP POLICY IF EXISTS "Public select on ryzion-media" ON storage.objects;
    DROP POLICY IF EXISTS "Authenticated upload on ryzion-media" ON storage.objects;
    DROP POLICY IF EXISTS "Authenticated delete/update on ryzion-media" ON storage.objects;
  END IF;
  IF to_regclass('auth.users') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
  END IF;
END
$rebuild_cleanup$;


-- ============================================================================
-- 1 · MIGRATIONS (61 files, version order)
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 20260716183200_3c219f29-70a6-407a-8ad6-3fe72bd735b5.sql
-- ----------------------------------------------------------------------------
-- Roles enum + user_roles + profiles + auto-profile trigger
CREATE TYPE public.app_role AS ENUM ('superadmin','admin','staff','photographer','client','vendor');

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


-- ----------------------------------------------------------------------------
-- 20260716183222_42d01eb5-2bbf-4eaf-bf2d-108eb7731da6.sql
-- ----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;


-- ----------------------------------------------------------------------------
-- 20260716190934_1bbdd1ab-95f5-47bd-9253-417bd2d41260.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260716194845_e6c5d3dc-dd0b-46ce-a2b2-ab76b8458493.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260716195227_3661f029-2bdf-48fb-947c-e4410bd69918.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260716195720_3511fef0-2d32-4436-8e5c-13c965727fb3.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260716195739_258054ba-3957-4bd4-bea0-a43b7461c89d.sql
-- ----------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.ensure_default_pipeline(uuid) FROM PUBLIC, anon, authenticated;


-- ----------------------------------------------------------------------------
-- 20260716200501_5f0d7f37-4523-463f-a722-e707c2620a70.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260716200524_231ef3e6-f54e-41f8-9788-fa351d9ec31e.sql
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.enqueue_derivative_jobs(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enqueue_derivative_jobs(uuid) TO authenticated, service_role;


-- ----------------------------------------------------------------------------
-- 20260716201358_cd96e052-54ae-48e1-bbde-da8331c86e7b.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260716201856_78a5af70-e591-49ea-bb6a-2cb9e3e683f3.sql
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS company_type TEXT,
  ADD COLUMN IF NOT EXISTS categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS onboarded_at TIMESTAMPTZ;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_company_type_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_company_type_check
  CHECK (company_type IS NULL OR company_type IN ('photography','planner','venue','decor','invitation','catering','makeup'));


-- ----------------------------------------------------------------------------
-- 20260716202342_fe9860f1-2c26-416b-a00b-5cd79141bb4b.sql
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS team_size INTEGER,
  ADD COLUMN IF NOT EXISTS weddings_per_month INTEGER,
  ADD COLUMN IF NOT EXISTS disabled_modules JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS recommended_plan TEXT;


-- ----------------------------------------------------------------------------
-- 20260717001945_fa596e5a-40ba-4407-b963-29733636c8fe.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260717002314_84a8a3fe-ed5d-4472-9e69-149eb86f8f3f.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260717005624_d3ad88f7-ed24-433b-a64d-8d3b802316a2.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260717010206_ecddcc0b-4372-4c34-854f-a5d8cb612965.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260717024447_0a0b0b9e-418e-4b78-ba61-5b9dbfacb906.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260717024921_bebbed65-1450-4e31-aa50-d04f26bb0674.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260717025146_afd61115-ea1d-4508-86be-62f532a55c96.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260718081955_c140cf63-261a-45a0-8935-bd26fa8deeaf.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260718082327_47bb51c2-73d6-4fee-b7e6-34c4cce7c555.sql
-- ----------------------------------------------------------------------------
-- event_type_enum
CREATE TYPE public.event_type_enum AS ENUM (
  'wedding','engagement','birthday','anniversary','corporate','conference',
  'festival','concert','exhibition','tradeshow','product_launch','brand_activation',
  'gala','fundraiser','sports','religious','cultural','graduation','baby_shower',
  'reunion','retreat','workshop','photoshoot','film_production','other'
);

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


-- ----------------------------------------------------------------------------
-- 20260718082846_7d82f11a-e49a-4142-a195-2e662b41bbd7.sql
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deleted'));

CREATE INDEX IF NOT EXISTS idx_profiles_deleted_at ON public.profiles(deleted_at);
CREATE INDEX IF NOT EXISTS idx_profiles_status ON public.profiles(status);


-- ----------------------------------------------------------------------------
-- 20260718145004_e3f138d7-e1a3-4515-894d-5d35c1756b43.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260718145656_520839b1-a885-4cf0-8f5b-c02db4eeafc3.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260718152937_1667e50a-d1ea-4edf-a559-2134975c6388.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260718153545_f10adf9d-555e-4dfc-b527-701326cbd7d8.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260718153605_4208e50c-66ae-4bb7-ad60-7e146a262de4.sql
-- ----------------------------------------------------------------------------
ALTER VIEW public.storage_usage_by_org SET (security_invoker = true);


-- ----------------------------------------------------------------------------
-- 20260718180000_auth_extension.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260719000000_invitation_customers.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260719000001_fix_invitation_onboarding.sql
-- ----------------------------------------------------------------------------
-- ==========================================
-- MIGRATION: Fix invitation onboarding backfill
-- Description: Ensures all INVITATION users have onboarded_at set
--              and have a corresponding invitation_accounts row.
-- ==========================================

-- 1. Backfill onboarded_at for INVITATION users who are missing it
UPDATE public.profiles
SET onboarded_at = NOW()
WHERE user_type = 'INVITATION'
  AND onboarded_at IS NULL;

-- 2. Create placeholder invitation_accounts rows for INVITATION users
--    who somehow have a profile but no invitation_accounts entry.
--    This uses a default slug based on user ID to guarantee uniqueness.
INSERT INTO public.invitation_accounts (user_id, bride_name, groom_name, event_date, slug, status, payment_status)
SELECT
  p.id,
  COALESCE(split_part(p.full_name, ' ', 1), 'Bride'),
  'Groom',
  (NOW() + INTERVAL '3 months')::date,
  'wedding-' || REPLACE(p.id::text, '-', '') ,
  'draft',
  'pending'
FROM public.profiles p
WHERE p.user_type = 'INVITATION'
  AND NOT EXISTS (
    SELECT 1 FROM public.invitation_accounts ia WHERE ia.user_id = p.id
  );


-- ----------------------------------------------------------------------------
-- 20260719183000_human_friendly_urls.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260720120000_builder_document.sql
-- ----------------------------------------------------------------------------
-- Add builder_document column to invitation_accounts
ALTER TABLE public.invitation_accounts ADD COLUMN IF NOT EXISTS builder_document JSONB;


-- ----------------------------------------------------------------------------
-- 20260720210000_platform_administration.sql
-- ----------------------------------------------------------------------------
-- Platform Administration Schema Migration
-- Migration: 20260720210000_platform_administration.sql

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


-- ----------------------------------------------------------------------------
-- 20260720220000_module_access_engine.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260722120000_promotions_and_billing.sql
-- ----------------------------------------------------------------------------
-- Migration: Promotions and Billing rules columns
CREATE TABLE IF NOT EXISTS public.promotions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL, -- e.g. 'founder_member', 'coupon', 'regional'
    status TEXT NOT NULL DEFAULT 'active', -- 'active', 'inactive'
    applies_to TEXT[] NOT NULL, -- list of plans e.g. {'starter', 'premium', 'creator', 'studio', 'growth'}
    pricing_scope TEXT[] NOT NULL, -- e.g. {'monthly', 'yearly', 'one-time'}
    discount_type TEXT NOT NULL, -- 'flat', 'percentage', 'custom_price'
    discount_value NUMERIC NOT NULL DEFAULT 0,
    custom_price JSONB, -- maps plan key to custom price
    founder_limit INTEGER,
    current_claims INTEGER DEFAULT 0,
    start_date TIMESTAMPTZ,
    end_date TIMESTAMPTZ,
    annual_discount NUMERIC,
    allow_price_lock BOOLEAN NOT NULL DEFAULT TRUE,
    price_lock_months INTEGER,
    show_banner BOOLEAN NOT NULL DEFAULT FALSE,
    show_countdown BOOLEAN NOT NULL DEFAULT FALSE,
    show_badge BOOLEAN NOT NULL DEFAULT FALSE,
    priority INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS for promotions
ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read of promotions" ON public.promotions;
CREATE POLICY "Allow public read of promotions" ON public.promotions
    FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "Allow superadmins write of promotions" ON public.promotions;
CREATE POLICY "Allow superadmins write of promotions" ON public.promotions
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.user_roles
            WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin'
        )
    );

-- Alter subscriptions table to track promotion billing rules
ALTER TABLE public.subscriptions 
    ADD COLUMN IF NOT EXISTS promotion_id UUID REFERENCES public.promotions(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS original_price NUMERIC,
    ADD COLUMN IF NOT EXISTS discount NUMERIC,
    ADD COLUMN IF NOT EXISTS final_price NUMERIC,
    ADD COLUMN IF NOT EXISTS founder_status BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS subscription_date TIMESTAMPTZ DEFAULT now(),
    ADD COLUMN IF NOT EXISTS price_lock_expiry TIMESTAMPTZ;


-- ----------------------------------------------------------------------------
-- 20260722130000_superadmin_tables.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260724210000_client_workflow.sql
-- ----------------------------------------------------------------------------
-- 1. Extend crm_leads table
ALTER TABLE public.crm_leads 
  ADD COLUMN IF NOT EXISTS client_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_converted BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_features_unlocked BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_album_submitted BOOLEAN DEFAULT false;

-- 2. Create client_album_selections table
CREATE TABLE IF NOT EXISTS public.client_album_selections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  client_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.crm_leads(id) ON DELETE CASCADE,
  photo_url TEXT NOT NULL,
  file_name TEXT NOT NULL,
  is_selected BOOLEAN NOT NULL DEFAULT false,
  selected_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(client_user_id, photo_url)
);

-- 3. Enable RLS and setup policies
ALTER TABLE public.client_album_selections ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist to avoid duplication errors
DROP POLICY IF EXISTS "Users read own selections" ON public.client_album_selections;
DROP POLICY IF EXISTS "Users write own selections" ON public.client_album_selections;
DROP POLICY IF EXISTS "Studio staff read selections" ON public.client_album_selections;
DROP POLICY IF EXISTS "Clients read own lead" ON public.crm_leads;

CREATE POLICY "Users read own selections" ON public.client_album_selections 
  FOR SELECT TO authenticated USING (auth.uid() = client_user_id);

CREATE POLICY "Users write own selections" ON public.client_album_selections 
  FOR ALL TO authenticated USING (auth.uid() = client_user_id) 
  WITH CHECK (auth.uid() = client_user_id);

CREATE POLICY "Studio staff read selections" ON public.client_album_selections 
  FOR SELECT TO authenticated USING (public.is_org_member(auth.uid(), organization_id));

-- 4. RLS for crm_leads to allow clients to read their own lead details
CREATE POLICY "Clients read own lead" ON public.crm_leads
  FOR SELECT TO authenticated USING (auth.uid() = client_user_id);

-- 5. Auto-fill organization_id trigger
DROP TRIGGER IF EXISTS set_organization_id ON public.client_album_selections;
CREATE TRIGGER set_organization_id
  BEFORE INSERT ON public.client_album_selections
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_organization_id();

-- 6. Grant privileges
GRANT ALL ON public.client_album_selections TO authenticated;
GRANT ALL ON public.client_album_selections TO service_role;


-- ----------------------------------------------------------------------------
-- 20260724230000_phase1_critical_security.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260724233000_phase2_high_priority.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260725000000_phase3_medium_priority.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260725010000_business_type_engine.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260725020000_fix_company_type_constraint.sql
-- ----------------------------------------------------------------------------
-- Migration: 20260725020000_fix_company_type_constraint.sql
-- Drop legacy restrictive profiles_company_type_check constraint to allow all EventOS business types

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_company_type_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_company_type_check
  CHECK (
    company_type IS NULL OR 
    company_type IN (
      'photography',
      'planner',
      'event_company',
      'videography',
      'decor',
      'makeup',
      'rental',
      'venue',
      'corporate',
      'custom',
      'invitation',
      'catering'
    )
  );


-- ----------------------------------------------------------------------------
-- 20260725030000_dynamic_pricing_and_offers.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260725040000_full_pricing_cms.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260725050000_fix_impersonation.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260725060000_proposal_engine.sql
-- ----------------------------------------------------------------------------
-- Migration: Create Proposal Engine tables

-- 1. Create crm_packages table
CREATE TABLE IF NOT EXISTS public.crm_packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  price NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Create crm_proposals table
CREATE TABLE IF NOT EXISTS public.crm_proposals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.crm_leads(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.crm_proposals(id) ON DELETE SET NULL,
  version INTEGER NOT NULL DEFAULT 1,
  is_current BOOLEAN NOT NULL DEFAULT true,
  public_token TEXT NOT NULL UNIQUE DEFAULT gen_random_uuid()::text,
  title TEXT NOT NULL DEFAULT 'Proposal',
  company_name TEXT,
  company_address TEXT,
  company_gstin TEXT,
  client_name TEXT NOT NULL,
  client_email TEXT NOT NULL,
  client_phone TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  milestones JSONB NOT NULL DEFAULT '[]'::jsonb,
  gst_enabled BOOLEAN NOT NULL DEFAULT false,
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  gst_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  notes TEXT,
  terms_conditions TEXT,
  valid_until DATE,
  signature_name TEXT,
  signed_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'viewed', 'customer_commented', 'accepted', 'rejected', 'expired', 'converted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Create crm_proposal_comments table
CREATE TABLE IF NOT EXISTS public.crm_proposal_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id UUID NOT NULL REFERENCES public.crm_proposals(id) ON DELETE CASCADE,
  author_role TEXT NOT NULL CHECK (author_role IN ('studio', 'client')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_crm_proposals_org_id ON public.crm_proposals(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_proposals_lead_id ON public.crm_proposals(lead_id);
CREATE INDEX IF NOT EXISTS idx_crm_proposals_token ON public.crm_proposals(public_token);
CREATE INDEX IF NOT EXISTS idx_crm_packages_org_id ON public.crm_packages(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_comments_proposal_id ON public.crm_proposal_comments(proposal_id);

-- Triggers for updated_at
DROP TRIGGER IF EXISTS trg_crm_packages_updated_at ON public.crm_packages;
CREATE TRIGGER trg_crm_packages_updated_at
  BEFORE UPDATE ON public.crm_packages
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

DROP TRIGGER IF EXISTS trg_crm_proposals_updated_at ON public.crm_proposals;
CREATE TRIGGER trg_crm_proposals_updated_at
  BEFORE UPDATE ON public.crm_proposals
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- Enable Row Level Security (RLS)
ALTER TABLE public.crm_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_proposal_comments ENABLE ROW LEVEL SECURITY;

-- Policies for Packages
DROP POLICY IF EXISTS "Manage packages" ON public.crm_packages;
CREATE POLICY "Manage packages" ON public.crm_packages
  FOR ALL TO authenticated USING (public.is_org_member(auth.uid(), organization_id)) WITH CHECK (public.is_org_member(auth.uid(), organization_id));

-- Policies for Proposals
DROP POLICY IF EXISTS "Manage proposals" ON public.crm_proposals;
CREATE POLICY "Manage proposals" ON public.crm_proposals
  FOR ALL TO authenticated USING (public.is_org_member(auth.uid(), organization_id)) WITH CHECK (public.is_org_member(auth.uid(), organization_id));

-- Policies for Proposal Comments
DROP POLICY IF EXISTS "Manage proposal comments" ON public.crm_proposal_comments;
CREATE POLICY "Manage proposal comments" ON public.crm_proposal_comments
  FOR ALL TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.crm_proposals p
      WHERE p.id = proposal_id AND public.is_org_member(auth.uid(), p.organization_id)
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.crm_proposals p
      WHERE p.id = proposal_id AND public.is_org_member(auth.uid(), p.organization_id)
    )
  );

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_packages TO authenticated;
GRANT ALL ON public.crm_packages TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_proposals TO authenticated;
GRANT ALL ON public.crm_proposals TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_proposal_comments TO authenticated;
GRANT ALL ON public.crm_proposal_comments TO service_role;


-- ----------------------------------------------------------------------------
-- 20260725070000_client_password_tracking.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260726080000_fix_notification_insert_rls.sql
-- ----------------------------------------------------------------------------
-- Fix notification INSERT RLS policy: restrict to superadmins only.
-- Previously used WITH CHECK (true) which allowed any authenticated user
-- to insert notifications for any user_id.


DROP POLICY IF EXISTS "Superadmins create notifications" ON public.notifications;

CREATE POLICY "Superadmins create notifications"
  ON public.notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'superadmin'));


-- ----------------------------------------------------------------------------
-- 20260803000000_create_ryzion_media_bucket.sql
-- ----------------------------------------------------------------------------
-- Initialize storage bucket for Ryzion media assets
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'ryzion-media',
  'ryzion-media',
  true,
  524288000, -- 500 MB limit
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/avif',
    'image/gif',
    'application/pdf',
    'video/mp4',
    'video/webm',
    'audio/mpeg',
    'audio/wav'
  ]
)
ON CONFLICT (id) DO UPDATE SET public = true;

-- Enable RLS & create permissive policies for ryzion-media storage objects
CREATE POLICY "Public select on ryzion-media"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'ryzion-media');

CREATE POLICY "Authenticated upload on ryzion-media"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'ryzion-media');

CREATE POLICY "Authenticated delete/update on ryzion-media"
  ON storage.objects FOR ALL
  TO authenticated
  USING (bucket_id = 'ryzion-media');


-- ----------------------------------------------------------------------------
-- 20260803140000_project_team_members.sql
-- ----------------------------------------------------------------------------
-- Create junction table to map team members to projects
CREATE TABLE public.project_team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.team_members(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (project_id, member_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_team_members TO authenticated;
GRANT ALL ON public.project_team_members TO service_role;

ALTER TABLE public.project_team_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage project team members" ON public.project_team_members
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_team_members.project_id
        AND p.owner_id = auth.uid()
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_team_members.project_id
        AND p.owner_id = auth.uid()
    )
  );


-- ----------------------------------------------------------------------------
-- 20260803141000_add_client_pin.sql
-- ----------------------------------------------------------------------------
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS client_pin TEXT NOT NULL DEFAULT '0000';


-- ----------------------------------------------------------------------------
-- 20260803150000_platform_grants.sql
-- ----------------------------------------------------------------------------
-- Migration: Platform administration table grants for authenticated and service_role
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchases TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.billing_ledgers TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscription_history TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.impersonation_logs TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_module_permissions TO authenticated, service_role;


-- ----------------------------------------------------------------------------
-- 20260803151000_wedding_guests.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- 20260804200000_promotions_grants.sql
-- ----------------------------------------------------------------------------
-- Migration: Fix RLS grants for promotions table (previously missing).
-- The initial promotions migration enabled RLS + policies but did not GRANT
-- table privileges to service_role / anon / authenticated, so all writes
-- were blocked by Postgres role privileges (not RLS).
GRANT ALL ON public.promotions TO service_role;
GRANT SELECT ON public.promotions TO anon, authenticated;


-- ----------------------------------------------------------------------------
-- 20260804210000_bump_founder_claim.sql
-- ----------------------------------------------------------------------------
-- Migration: Atomic bump function for promotion claims (enforces founder_limit cap under concurrency).
CREATE OR REPLACE FUNCTION public.bump_founder_claim(promo_slug text)
RETURNS TABLE(current_claims int, founder_limit int, cap_reached boolean)
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
  updated_row RECORD;
BEGIN
  UPDATE public.promotions
     SET current_claims = COALESCE(current_claims, 0) + 1,
         updated_at = now()
   WHERE slug = promo_slug
     AND status = 'active'
     AND COALESCE(current_claims, 0) < COALESCE(founder_limit, 999999999)
  RETURNING promotions.current_claims, promotions.founder_limit
    INTO updated_row;

  IF FOUND THEN
    current_claims := updated_row.current_claims;
    founder_limit := updated_row.founder_limit;
    cap_reached := false;
    RETURN NEXT;
  ELSE
    -- Cap already reached OR promo not active — return current state, cap_reached=true.
    SELECT promotions.current_claims, promotions.founder_limit
      INTO current_claims, founder_limit
      FROM public.promotions
     WHERE slug = promo_slug;
    cap_reached := true;
    RETURN NEXT;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.bump_founder_claim(text) TO service_role;


-- ----------------------------------------------------------------------------
-- 20260807000000_grant_has_role_execute.sql
-- ----------------------------------------------------------------------------
-- ============================================================================
-- Restore EXECUTE on public.has_role to authenticated.
--
-- 20260716183222 does:
--     REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role)
--       FROM PUBLIC, anon;
--
-- PUBLIC is what gave `authenticated` its EXECUTE, so that revoke silently
-- removed it and nothing ever granted it back. Every other revoked function in
-- this repo is re-granted in the same migration -- enqueue_derivative_jobs,
-- rl_hit, rl_prune, claim_jobs -- has_role was the one that was missed.
--
-- 64 RLS policies call has_role(). Without EXECUTE, evaluating any of them fails
-- with 42501 "permission denied for function has_role", and PostgREST returns
-- 403 for the whole request. The tables involved look correctly granted, which
-- is what makes this so hard to spot: profiles, user_roles and
-- organization_members all have their table grants, all have their policies, and
-- every read still fails.
--
-- Found on production 2026-08-07: a superadmin could sign in but every
-- authenticated read returned 403, stranding them on /app/welcome forever.
--
-- anon is deliberately excluded. That revoke was intentional and anonymous
-- traffic is served through the service-role client, which bypasses RLS.
-- ============================================================================

GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

-- Verify: both should be true.
--   select has_function_privilege('authenticated',
--            'public.has_role(uuid, public.app_role)', 'EXECUTE') as authenticated,
--          has_function_privilege('service_role',
--            'public.has_role(uuid, public.app_role)', 'EXECUTE') as service_role;


-- ----------------------------------------------------------------------------
-- 20260807010000_free_trial_plan.sql
-- ----------------------------------------------------------------------------
-- ============================================================================
-- FREE trial plan: the expiry concept, and the limits row that defines it.
--
-- Two gaps this closes.
--
-- 1. There was no expiry concept anywhere in the schema. `organizations.plan`
--    said which plan an org was on, but nothing said when a trial ran out, so
--    a FREE org stayed FREE forever and "14 day trial" could not be expressed.
--
-- 2. `subscription_limits` has had the right columns since 20260722130000 but
--    was read by nothing and seeded with nothing. It is now the single source
--    of truth for plan caps, read server-side by src/lib/subscription.server.ts.
--
-- trial_ends_at is NULLABLE and NULL means "no trial, never expires".
-- That is deliberate: every organization that already exists predates the trial
-- and must not be locked out by this migration. Only orgs created from here on
-- by a FREE signup get a timestamp. Backfilling a date onto existing rows would
-- lock live studios out of their own data the moment this deploys.
--
-- A plan with no subscription_limits row is treated as unlimited by the reader,
-- so seeding only FREE leaves CREATOR/STUDIO/PREMIUM behaving exactly as they
-- do today. Add rows here when those plans need caps.
-- ============================================================================

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ;

COMMENT ON COLUMN public.organizations.trial_ends_at IS
  'When a FREE trial expires. NULL means no trial and never expires. Read by assertSubscriptionActive() in src/lib/subscription.server.ts.';

-- Partial index: the only query is "is this org past its trial", and the vast
-- majority of rows are NULL.
CREATE INDEX IF NOT EXISTS organizations_trial_ends_at_idx
  ON public.organizations (trial_ends_at)
  WHERE trial_ends_at IS NOT NULL;

-- FREE plan caps: 1 org / 1 team member / 1 client / 1 event / 5 GB.
-- max_invitations stays 1 as well; invitations remain pay-to-publish and are
-- gated separately by publishInvitation(), not by this row.
INSERT INTO public.subscription_limits (
  plan_code,
  max_organizations,
  max_team_members,
  max_clients,
  max_events,
  max_storage_mb,
  max_invitations,
  max_automation_runs,
  max_api_requests
) VALUES (
  'FREE',
  1,
  1,
  1,
  1,
  5120,
  1,
  0,
  0
)
ON CONFLICT (plan_code) DO UPDATE SET
  max_organizations = EXCLUDED.max_organizations,
  max_team_members  = EXCLUDED.max_team_members,
  max_clients       = EXCLUDED.max_clients,
  max_events        = EXCLUDED.max_events,
  max_storage_mb    = EXCLUDED.max_storage_mb,
  max_invitations   = EXCLUDED.max_invitations,
  updated_at        = now();

-- Verify:
--   select column_name, is_nullable from information_schema.columns
--    where table_name='organizations' and column_name='trial_ends_at';
--   -- expect: trial_ends_at | YES
--
--   select plan_code, max_organizations, max_team_members, max_clients,
--          max_events, max_storage_mb
--     from public.subscription_limits where plan_code='FREE';
--   -- expect: FREE | 1 | 1 | 1 | 1 | 5120
--
--   select count(*) from public.organizations where trial_ends_at is not null;
--   -- expect: 0 immediately after this migration


-- ----------------------------------------------------------------------------
-- 20260808000000_subscription_write_path.sql
-- ----------------------------------------------------------------------------
-- Subscription write path: close the plan-forgery hole and make the post-payment
-- records actually persist.
--
-- Three defects, all verified by execution against Ryzion-dev on 2026-08-08.
--
-- 1. ENTITLEMENT BYPASS. `organizations` carries a FOR ALL policy for owner/admin
--    (20260718081955). RLS has no column granularity, so the policy that lets an
--    owner rename their workspace also lets them do this, with nothing but their
--    own JWT and the public anon key:
--
--        PATCH /rest/v1/organizations?id=eq.<own-org>
--        {"plan":"STUDIO","trial_ends_at":null}      -> 200 OK
--
--    permissions.ts resolves entitlements from organizations.plan, so that is a
--    free upgrade to the top tier plus a cleared trial clock. Column-level UPDATE
--    grants are the fix -- RLS cannot express it, and a trigger would be a second
--    mechanism to keep in sync. plan and trial_ends_at now move only through
--    service_role (updateSubscriptionPlan, platform-admin, seed-demo).
--
-- 2. BROKEN FK. subscriptions / subscription_history / billing_ledgers all key
--    studio_id -> studios(id), but signUpUser creates an organizations row and no
--    studios row -- only completeStudioSignup and completeGoogleStudioOnboarding
--    do. Dev held 4 organizations and 1 studios row. Every post-payment insert for
--    an org born of normal signup died on 23503. Backfilled, then made structural
--    with a trigger so no future code path can reintroduce it.
--
-- 3. UNREADABLE SUBSCRIPTION. subscriptions has exactly one policy, superadmin-only,
--    so a paying owner cannot read back the row describing their own plan.
--
-- Deploy ordering (RUNBOOK "Deploy ordering"): this migration must be applied to an
-- environment BEFORE the code that accompanies it. The code switches the seven
-- post-payment writes in updateSubscriptionPlan to supabaseAdmin; if the code lands
-- first, those writes still fail RLS. If this lands first, the old code merely keeps
-- failing exactly as it already does. Migration first is the safe order.

-- ---------------------------------------------------------------------------
-- 1. organizations: plan and trial_ends_at are no longer user-writable
-- ---------------------------------------------------------------------------

-- REVOKE drops the table-wide UPDATE; the GRANT re-adds every column except the
-- two entitlement fields. Enumerated deliberately: a column added later is not
-- writable by `authenticated` until it is added here. That fails closed, which is
-- the right direction for this table.
REVOKE UPDATE ON public.organizations FROM authenticated;

GRANT UPDATE (
  id,
  name,
  slug,
  company_type,
  status,
  storage_provider,
  storage_config,
  settings,
  created_by,
  created_at,
  updated_at,
  business_type
) ON public.organizations TO authenticated;

-- service_role is unaffected by column grants (it owns/bypasses), but state it so
-- the intent survives a future GRANT ALL audit.
GRANT UPDATE ON public.organizations TO service_role;

-- ---------------------------------------------------------------------------
-- 2. studios: backfill, then guarantee one row per organization
-- ---------------------------------------------------------------------------

INSERT INTO public.studios (id, name, plan, status)
SELECT o.id, o.name, COALESCE(o.plan, 'FREE'), 'active'
FROM public.organizations o
LEFT JOIN public.studios s ON s.id = o.id
WHERE s.id IS NULL
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.tg_organizations_ensure_studio()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- SECURITY DEFINER: the caller is `authenticated` during signup and has no
  -- write access to studios (superadmin-only policy). DO NOTHING keeps this
  -- compatible with completeStudioSignup, which writes a richer row of its own.
  INSERT INTO public.studios (id, name, plan, status)
  VALUES (NEW.id, NEW.name, COALESCE(NEW.plan, 'FREE'), 'active')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS t_organizations_ensure_studio ON public.organizations;
CREATE TRIGGER t_organizations_ensure_studio
  AFTER INSERT ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_organizations_ensure_studio();

-- ---------------------------------------------------------------------------
-- 3. subscriptions: let an org read its own row (read-only)
-- ---------------------------------------------------------------------------

-- Deliberately SELECT only. The writes move to service_role in the accompanying
-- code change; granting owners INSERT here would hand them the ability to forge
-- the very record that documents what they paid.
DROP POLICY IF EXISTS "Org members read own subscription" ON public.subscriptions;
CREATE POLICY "Org members read own subscription" ON public.subscriptions
  FOR SELECT TO authenticated
  USING (
    public.org_has_role(auth.uid(), studio_id, ARRAY['owner','admin']::public.org_role_enum[])
  );

-- ---------------------------------------------------------------------------
-- 4. audit_events: service_role can prune (open item #4)
-- ---------------------------------------------------------------------------

-- 20260718180000 granted only SELECT, INSERT, so the table could never be cleared.
-- DELETE goes to service_role alone -- audit stays append-only for everyone else.
GRANT DELETE ON public.audit_events TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Inoculation against the has_role revoke trap (see 20260807000000)
-- ---------------------------------------------------------------------------

-- These four are called from RLS policies across the schema and rely on the
-- default PUBLIC EXECUTE. has_role relied on the same thing until a REVOKE ... FROM
-- PUBLIC silently stripped `authenticated` and broke 64 policies. Grant explicitly
-- so the same revoke cannot repeat the outage here.
GRANT EXECUTE ON FUNCTION public.acting_uid() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_org() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_org_member(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.org_has_role(uuid, uuid, public.org_role_enum[])
  TO authenticated, service_role;


-- ----------------------------------------------------------------------------
-- 20260808100000_proposal_gst_rate.sql
-- ----------------------------------------------------------------------------
-- The GST rate was never stored. `crm_proposals` carried `gst_enabled` plus the three money
-- columns, and the rate itself lived as a literal `0.18` in the proposal builder and as the
-- string "18%" in three separate views. A studio on a different slab -- 5% and 12% are both
-- ordinary for event services -- had no way to say so, and a proposal rendered months later
-- would relabel itself if the literal ever changed.
--
-- 18 is the correct backfill, not merely a convenient default: every existing row had its
-- gst_amount computed at 18% by the old literal, so stamping 18 on them keeps the stored
-- amount and the stored rate consistent with each other.
ALTER TABLE public.crm_proposals
  ADD COLUMN IF NOT EXISTS gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18;

-- A percentage, not a multiplier. The builder divides by 100; storing 0.18 here would be a
-- silent 100x error on every total, so the upper bound is deliberately 100 and not 1.
ALTER TABLE public.crm_proposals
  DROP CONSTRAINT IF EXISTS crm_proposals_gst_rate_range;
ALTER TABLE public.crm_proposals
  ADD CONSTRAINT crm_proposals_gst_rate_range CHECK (gst_rate >= 0 AND gst_rate <= 100);

COMMENT ON COLUMN public.crm_proposals.gst_rate IS
  'GST percentage applied when gst_enabled is true, e.g. 18 for 18%. Amounts stay exclusive: subtotal excludes GST, gst_amount is the tax, total_amount is their sum.';


-- ----------------------------------------------------------------------------
-- 20260808110000_organization_logo.sql
-- ----------------------------------------------------------------------------
-- Studio branding had nowhere to live. `profiles` carries the studio's business identity
-- (studio, legal_name, gstin, website) but a profile is one person, and the client portal has
-- to resolve branding from the *organization* a client belongs to — it has no way to know
-- which human to ask. So the logo goes on `organizations`, next to name and slug.
--
-- This also gives `profiles.preferences.portal_branding` ("Show studio logo") something to
-- switch. That toggle has shipped since the settings page was written and has never had a
-- logo to show or hide.
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS logo_url TEXT;

COMMENT ON COLUMN public.organizations.logo_url IS
  'Public URL of the studio logo in the ryzion-media bucket. Written only by an owner, via updateOrganizationLogo. NULL means fall back to the workspace name.';

-- Deliberately NOT granted to `authenticated`.
--
-- 20260808000000 revoked table-wide UPDATE on organizations and re-granted an enumerated
-- column list, precisely so that "a column added later is not writable by `authenticated`
-- until it is added here". logo_url is such a column and it stays off that list: the only
-- write path is updateOrganizationLogo, which runs as service_role and checks that the
-- caller is the workspace owner.
--
-- An owner-only RLS policy was drafted here and removed. It would have been worse than
-- nothing: `org admins update organizations` (20260718081955) already permits UPDATE for
-- owner AND admin, and RLS policies are permissive — they OR together. A second policy can
-- only widen access, never narrow it. So an "owners update organization branding" policy
-- would enforce nothing while advertising owner-only enforcement, and the moment anyone
-- added logo_url to the column grant, admins would be able to write it through the older
-- policy. Owner-only lives in one place, in application code, where it is actually checked.


-- ----------------------------------------------------------------------------
-- 20260810000000_derivative_pipeline_unblock.sql
-- ----------------------------------------------------------------------------
-- The derivative pipeline has never run a single job, and not because nothing consumed the
-- queue -- nothing ever reached the queue.
--
-- storage_assets.{thumb,avif}_status were created with
--     CHECK (... IN ('pending','ready','failed','skipped'))
-- and enqueue_derivative_jobs (20260716200501) sets them to 'queued'. So the function raises
-- 23514 every time, the INSERT into storage_pipeline_jobs rolls back with it, and
-- finalizeUpload -- which calls it for every image -- returns a 500 after the bytes are
-- already in the bucket. Confirmed by executing the RPC against dev:
--
--     23514 | new row for relation "storage_assets" violates check constraint
--             "storage_assets_avif_status_check"
--
-- That is why the bucket holds objects whose assets are still 'pending' with an empty queue.
-- webp_status escaped it only because 20260716200501 added that column with no CHECK at all.

ALTER TABLE public.storage_assets
  DROP CONSTRAINT IF EXISTS storage_assets_thumb_status_check;
ALTER TABLE public.storage_assets
  DROP CONSTRAINT IF EXISTS storage_assets_avif_status_check;
ALTER TABLE public.storage_assets
  DROP CONSTRAINT IF EXISTS storage_assets_webp_status_check;

-- One vocabulary for all three, now including the value the enqueue function actually writes.
-- 'skipped' is kept for non-images and for formats a source cannot produce.
ALTER TABLE public.storage_assets
  ADD CONSTRAINT storage_assets_thumb_status_check
  CHECK (thumb_status IN ('pending', 'queued', 'ready', 'failed', 'skipped'));
ALTER TABLE public.storage_assets
  ADD CONSTRAINT storage_assets_webp_status_check
  CHECK (webp_status IN ('pending', 'queued', 'ready', 'failed', 'skipped'));
ALTER TABLE public.storage_assets
  ADD CONSTRAINT storage_assets_avif_status_check
  CHECK (avif_status IN ('pending', 'queued', 'ready', 'failed', 'skipped'));

-- ---------------------------------------------------------------------------
-- Claiming jobs
-- ---------------------------------------------------------------------------

-- FOR UPDATE SKIP LOCKED so two concurrent workers -- two cron ticks overlapping, or a
-- fire-and-forget drain racing the schedule -- cannot claim the same job. Without it the
-- worker would re-encode the same image twice and bill two B2 uploads for one derivative.
--
-- Attempts are bumped on claim, not on failure: a job that crashes the worker outright never
-- reaches the failure path, and would otherwise be retried forever.
CREATE OR REPLACE FUNCTION public.claim_derivative_jobs(_limit INT DEFAULT 5)
RETURNS SETOF public.storage_pipeline_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.storage_pipeline_jobs j
     SET status = 'running',
         attempts = j.attempts + 1
   WHERE j.id IN (
     SELECT c.id
       FROM public.storage_pipeline_jobs c
      WHERE c.status = 'queued'
        AND c.attempts < 3
      ORDER BY c.created_at
      LIMIT GREATEST(_limit, 0)
      FOR UPDATE SKIP LOCKED
   )
  RETURNING j.*;
END; $$;

-- Workers run as service_role. `authenticated` has no business claiming another tenant's
-- jobs, and the SECURITY DEFINER body does no ownership check because it is not meant to be
-- reachable by users at all.
REVOKE ALL ON FUNCTION public.claim_derivative_jobs(INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_derivative_jobs(INT) TO service_role;

-- Jobs that exhausted their attempts should not sit in 'running' forever if a worker died
-- mid-flight. Anything running for over 15 minutes is considered abandoned and re-queued.
CREATE OR REPLACE FUNCTION public.requeue_stalled_derivative_jobs()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _n INT;
BEGIN
  UPDATE public.storage_pipeline_jobs
     SET status = CASE WHEN attempts >= 3 THEN 'failed' ELSE 'queued' END,
         error = CASE WHEN attempts >= 3 THEN 'abandoned after 3 attempts' ELSE error END
   WHERE status = 'running'
     AND updated_at < now() - INTERVAL '15 minutes';
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END; $$;

REVOKE ALL ON FUNCTION public.requeue_stalled_derivative_jobs() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.requeue_stalled_derivative_jobs() TO service_role;

CREATE INDEX IF NOT EXISTS storage_pipeline_jobs_claim_idx
  ON public.storage_pipeline_jobs(status, created_at)
  WHERE status = 'queued';


-- ============================================================================
-- 2 · MODULE-ACCESS TABLE GRANTS   (from 02-FIX-module-table-grants.sql)
-- ============================================================================
-- ============================================================================
-- FIX 2 · Missing GRANTs on the module-access tables
-- These 6 tables exist with correct RLS policies (superadmin-manage +
-- user-read-own) but have NO table-level grant to any role, so every read
-- fails with 42501. resolveUserModuleAccess() discards the error and falls
-- back to empty maps, so EVERY module resolves to "Visible" and all plan,
-- studio, role and superadmin gating silently no-ops.
-- No migration in the repository covers these — platform_grants.sql grants
-- only the six platform_administration tables.
-- RLS still enforces access; this only restores table privileges.
-- ============================================================================

GRANT SELECT, INSERT, UPDATE, DELETE ON public.plan_module_defaults     TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.studio_module_overrides  TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.role_module_overrides    TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_module_overrides    TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manual_module_overrides  TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.module_audit_events      TO authenticated, service_role;


-- Verify: should return 0 rows.
-- select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
--  where n.nspname='public' and c.relkind='r'
--    and not exists (select 1 from information_schema.role_table_grants g
--                    where g.table_schema='public' and g.table_name=c.relname
--                      and g.grantee in ('anon','authenticated','service_role'));


-- ============================================================================
-- 3 · SUPERADMIN TABLE GRANTS   (from 04-FIX-superadmin-table-grants.sql)
-- ============================================================================
-- ============================================================================
-- FIX 4 · Missing GRANTs on the superadmin_tables set
--
-- 20260722130000_superadmin_tables.sql creates 6 tables, enables RLS and defines
-- policies on them, but contains ZERO GRANT statements. Same defect as the
-- module-override tables in fix 02. Without table privileges every read returns
-- 42501 regardless of what the RLS policies allow.
--
-- Run this AFTER 03-APPLY-pending-migrations.sql, which creates the tables.
-- RLS still governs row access; this only restores table privileges.
-- ============================================================================

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pricing_rules       TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.feature_flags       TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscription_limits TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.storage_plans       TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coupon_codes        TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.usage_tracking      TO authenticated, service_role;


-- Verify — expect 0 rows:
-- select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
-- where n.nspname='public' and c.relkind='r'
--   and not exists (select 1 from information_schema.role_table_grants g
--                   where g.table_schema='public' and g.table_name=c.relname
--                     and g.grantee in ('anon','authenticated','service_role'));


-- ============================================================================
-- 4 · ANONYMOUS COLUMN SCOPING   (from 01-FIX-anon-column-scope.sql)
-- ============================================================================
-- ============================================================================
-- FIX 1 · Column-scope anonymous read on invitation_accounts
-- MUST run before 20260725070000_client_password_tracking, which adds
-- initial_password to this table. anon currently holds SELECT on ALL columns
-- for any row where status='published', so that migration would publish
-- plaintext passwords to logged-out visitors.
-- Public wedding pages are served via getPublicInvitation(), which uses the
-- service-role client, so this does not affect them.
-- ============================================================================

REVOKE SELECT ON public.invitation_accounts FROM anon;

GRANT SELECT (
  id, bride_name, groom_name, event_date,
  slug, public_slug, website_name, slug_status,
  story, venue_address, template_id, status, published_at
) ON public.invitation_accounts TO anon;


-- Verify: should list only the columns above.
-- select column_name from information_schema.column_privileges
--  where table_name='invitation_accounts' and grantee='anon' order by 1;


-- ============================================================================
-- 5 · RE-SEED PROFILES AND SUPERADMIN
--
-- Section 0 dropped public.profiles and public.user_roles. The logins in
-- auth.users survived, but the AUTHORITY did not: assertSuperAdmin() calls
-- has_role(), which reads public.user_roles. Without this section you can still
-- sign in and every admin screen answers
-- "Forbidden — Platform Administration access required".
--
-- handle_new_user() only fires on INSERT into auth.users, so it will not
-- backfill accounts that already existed. That is what this does.
--
-- READ THIS BEFORE RUNNING: it grants superadmin to EVERY surviving auth user.
-- That is correct when the project has exactly one account (production had 1).
-- If yours has more, replace the WHERE clause with an explicit address:
--     WHERE u.email = 'you@example.com'
-- ============================================================================

-- user_type and onboarded_at are seeded deliberately. An earlier version of this
-- script wrote only (id, email, full_name), and the result was a superadmin who
-- could sign in but landed on the /app/welcome "How would you like to use
-- Ryzion?" chooser on every visit, because shell.tsx routes on user_type and the
-- onboarding gate reads onboarded_at. Both are NULL after a rebuild since
-- handle_new_user() never fires for accounts that already existed.
-- STUDIO matches how a superadmin is set up on dev. current_organization_id is
-- deliberately left NULL — dev's superadmin has none either, so no organization
-- needs to exist for the console to work.
INSERT INTO public.profiles (id, email, full_name, user_type, onboarded_at)
SELECT u.id,
       u.email,
       COALESCE(u.raw_user_meta_data ->> 'full_name', split_part(u.email, '@', 1)),
       'STUDIO',
       now()
FROM auth.users u
ON CONFLICT (id) DO UPDATE
  SET user_type    = COALESCE(public.profiles.user_type, EXCLUDED.user_type),
      onboarded_at = COALESCE(public.profiles.onboarded_at, EXCLUDED.onboarded_at);

INSERT INTO public.user_roles (user_id, role)
SELECT u.id, 'superadmin'::public.app_role
FROM auth.users u
ON CONFLICT (user_id, role) DO NOTHING;


-- ============================================================================
-- 6 · CLI MIGRATION HISTORY
--
-- Records all 61 migrations as applied. Without this the history is empty
-- and the next `supabase db push` tries to replay everything from scratch
-- against the schema it just built.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version TEXT PRIMARY KEY,
  statements TEXT[],
  name TEXT
);

INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES
  ('20260716183200', '20260716183200_3c219f29-70a6-407a-8ad6-3fe72bd735b5.sql'),
  ('20260716183222', '20260716183222_42d01eb5-2bbf-4eaf-bf2d-108eb7731da6.sql'),
  ('20260716190934', '20260716190934_1bbdd1ab-95f5-47bd-9253-417bd2d41260.sql'),
  ('20260716194845', '20260716194845_e6c5d3dc-dd0b-46ce-a2b2-ab76b8458493.sql'),
  ('20260716195227', '20260716195227_3661f029-2bdf-48fb-947c-e4410bd69918.sql'),
  ('20260716195720', '20260716195720_3511fef0-2d32-4436-8e5c-13c965727fb3.sql'),
  ('20260716195739', '20260716195739_258054ba-3957-4bd4-bea0-a43b7461c89d.sql'),
  ('20260716200501', '20260716200501_5f0d7f37-4523-463f-a722-e707c2620a70.sql'),
  ('20260716200524', '20260716200524_231ef3e6-f54e-41f8-9788-fa351d9ec31e.sql'),
  ('20260716201358', '20260716201358_cd96e052-54ae-48e1-bbde-da8331c86e7b.sql'),
  ('20260716201856', '20260716201856_78a5af70-e591-49ea-bb6a-2cb9e3e683f3.sql'),
  ('20260716202342', '20260716202342_fe9860f1-2c26-416b-a00b-5cd79141bb4b.sql'),
  ('20260717001945', '20260717001945_fa596e5a-40ba-4407-b963-29733636c8fe.sql'),
  ('20260717002314', '20260717002314_84a8a3fe-ed5d-4472-9e69-149eb86f8f3f.sql'),
  ('20260717005624', '20260717005624_d3ad88f7-ed24-433b-a64d-8d3b802316a2.sql'),
  ('20260717010206', '20260717010206_ecddcc0b-4372-4c34-854f-a5d8cb612965.sql'),
  ('20260717024447', '20260717024447_0a0b0b9e-418e-4b78-ba61-5b9dbfacb906.sql'),
  ('20260717024921', '20260717024921_bebbed65-1450-4e31-aa50-d04f26bb0674.sql'),
  ('20260717025146', '20260717025146_afd61115-ea1d-4508-86be-62f532a55c96.sql'),
  ('20260718081955', '20260718081955_c140cf63-261a-45a0-8935-bd26fa8deeaf.sql'),
  ('20260718082327', '20260718082327_47bb51c2-73d6-4fee-b7e6-34c4cce7c555.sql'),
  ('20260718082846', '20260718082846_7d82f11a-e49a-4142-a195-2e662b41bbd7.sql'),
  ('20260718145004', '20260718145004_e3f138d7-e1a3-4515-894d-5d35c1756b43.sql'),
  ('20260718145656', '20260718145656_520839b1-a885-4cf0-8f5b-c02db4eeafc3.sql'),
  ('20260718152937', '20260718152937_1667e50a-d1ea-4edf-a559-2134975c6388.sql'),
  ('20260718153545', '20260718153545_f10adf9d-555e-4dfc-b527-701326cbd7d8.sql'),
  ('20260718153605', '20260718153605_4208e50c-66ae-4bb7-ad60-7e146a262de4.sql'),
  ('20260718180000', '20260718180000_auth_extension.sql'),
  ('20260719000000', '20260719000000_invitation_customers.sql'),
  ('20260719000001', '20260719000001_fix_invitation_onboarding.sql'),
  ('20260719183000', '20260719183000_human_friendly_urls.sql'),
  ('20260720120000', '20260720120000_builder_document.sql'),
  ('20260720210000', '20260720210000_platform_administration.sql'),
  ('20260720220000', '20260720220000_module_access_engine.sql'),
  ('20260722120000', '20260722120000_promotions_and_billing.sql'),
  ('20260722130000', '20260722130000_superadmin_tables.sql'),
  ('20260724210000', '20260724210000_client_workflow.sql'),
  ('20260724230000', '20260724230000_phase1_critical_security.sql'),
  ('20260724233000', '20260724233000_phase2_high_priority.sql'),
  ('20260725000000', '20260725000000_phase3_medium_priority.sql'),
  ('20260725010000', '20260725010000_business_type_engine.sql'),
  ('20260725020000', '20260725020000_fix_company_type_constraint.sql'),
  ('20260725030000', '20260725030000_dynamic_pricing_and_offers.sql'),
  ('20260725040000', '20260725040000_full_pricing_cms.sql'),
  ('20260725050000', '20260725050000_fix_impersonation.sql'),
  ('20260725060000', '20260725060000_proposal_engine.sql'),
  ('20260725070000', '20260725070000_client_password_tracking.sql'),
  ('20260726080000', '20260726080000_fix_notification_insert_rls.sql'),
  ('20260803000000', '20260803000000_create_ryzion_media_bucket.sql'),
  ('20260803140000', '20260803140000_project_team_members.sql'),
  ('20260803141000', '20260803141000_add_client_pin.sql'),
  ('20260803150000', '20260803150000_platform_grants.sql'),
  ('20260803151000', '20260803151000_wedding_guests.sql'),
  ('20260804200000', '20260804200000_promotions_grants.sql'),
  ('20260804210000', '20260804210000_bump_founder_claim.sql'),
  ('20260807000000', '20260807000000_grant_has_role_execute.sql'),
  ('20260807010000', '20260807010000_free_trial_plan.sql'),
  ('20260808000000', '20260808000000_subscription_write_path.sql'),
  ('20260808100000', '20260808100000_proposal_gst_rate.sql'),
  ('20260808110000', '20260808110000_organization_logo.sql'),
  ('20260810000000', '20260810000000_derivative_pipeline_unblock.sql')
ON CONFLICT (version) DO NOTHING;

COMMIT;

-- ============================================================================
-- VERIFY — run after COMMIT. Expect migrations=55, superadmins>=1, ungranted=0.
-- (tables is informational — it moves whenever a migration adds one.)
-- ============================================================================
-- select (select count(*) from supabase_migrations.schema_migrations)      as migrations,
--        (select count(*) from pg_tables where schemaname='public')        as tables,
--        (select count(*) from public.user_roles where role='superadmin')  as superadmins,
--        (select count(*) from pg_class c
--           join pg_namespace n on n.oid=c.relnamespace
--          where n.nspname='public' and c.relkind='r'
--            and not exists (select 1 from information_schema.role_table_grants g
--                            where g.table_schema='public' and g.table_name=c.relname
--                              and g.grantee in ('anon','authenticated','service_role')))
--                                                                          as ungranted;
