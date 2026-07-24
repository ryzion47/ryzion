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
