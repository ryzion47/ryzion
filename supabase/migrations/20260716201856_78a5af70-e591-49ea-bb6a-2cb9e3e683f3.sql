
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS company_type TEXT,
  ADD COLUMN IF NOT EXISTS categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS onboarded_at TIMESTAMPTZ;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_company_type_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_company_type_check
  CHECK (company_type IS NULL OR company_type IN ('photography','planner','venue','decor','invitation','catering','makeup'));
