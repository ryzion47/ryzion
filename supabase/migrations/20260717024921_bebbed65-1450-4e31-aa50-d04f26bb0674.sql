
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
