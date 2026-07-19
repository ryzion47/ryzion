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
