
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
