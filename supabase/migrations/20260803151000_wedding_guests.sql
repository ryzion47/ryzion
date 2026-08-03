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
