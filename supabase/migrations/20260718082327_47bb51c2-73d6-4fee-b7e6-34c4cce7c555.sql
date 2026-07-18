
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
