-- Alter profiles table to add user_type column (nullable to track selection)
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS user_type TEXT CHECK (user_type IN ('STUDIO', 'INVITATION'));

-- Backfill existing profiles to STUDIO user_type
UPDATE public.profiles SET user_type = 'STUDIO' WHERE user_type IS NULL;

-- Create invitation_accounts table
CREATE TABLE public.invitation_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bride_name TEXT NOT NULL,
  groom_name TEXT NOT NULL,
  event_date DATE NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('draft', 'published')) DEFAULT 'draft',
  payment_status TEXT NOT NULL CHECK (payment_status IN ('pending', 'paid', 'cancelled')) DEFAULT 'pending',
  selected_plan TEXT CHECK (selected_plan IN ('STANDARD', 'PREMIUM')),
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Create invitation_orders table
CREATE TABLE public.invitation_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invitation_account_id UUID NOT NULL REFERENCES public.invitation_accounts(id) ON DELETE CASCADE,
  plan TEXT NOT NULL CHECK (plan IN ('STANDARD', 'PREMIUM')),
  amount NUMERIC NOT NULL,
  payment_status TEXT NOT NULL CHECK (payment_status IN ('pending', 'paid', 'failed')) DEFAULT 'pending',
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.invitation_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitation_orders ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users can manage their own invitation accounts" ON public.invitation_accounts
  FOR ALL TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "Users can view public published invitation accounts" ON public.invitation_accounts
  FOR SELECT TO anon, authenticated USING (status = 'published');

CREATE POLICY "Users can manage their own invitation orders" ON public.invitation_orders
  FOR ALL TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.invitation_accounts
      WHERE id = invitation_account_id AND user_id = auth.uid()
    )
  );

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invitation_accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invitation_orders TO authenticated;
GRANT SELECT ON public.invitation_accounts TO anon;
GRANT ALL ON public.invitation_accounts TO service_role;
GRANT ALL ON public.invitation_orders TO service_role;
