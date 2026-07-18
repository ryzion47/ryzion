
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
