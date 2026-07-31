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
