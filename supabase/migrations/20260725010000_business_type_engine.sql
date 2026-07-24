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
