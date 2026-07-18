
-- Invoices
CREATE TABLE public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL,
  number TEXT NOT NULL,
  client_name TEXT NOT NULL,
  lead_id UUID REFERENCES public.crm_leads(id) ON DELETE SET NULL,
  amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'draft', -- draft|sent|paid|overdue|void
  due_date DATE,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at TIMESTAMPTZ,
  notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX invoices_owner_idx ON public.invoices(owner_id, issued_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoices TO authenticated;
GRANT ALL ON public.invoices TO service_role;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner manages invoices" ON public.invoices FOR ALL
  USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);
CREATE TRIGGER invoices_touch BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- Payments
CREATE TABLE public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL,
  invoice_id UUID REFERENCES public.invoices(id) ON DELETE SET NULL,
  amount NUMERIC(14,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  method TEXT NOT NULL, -- razorpay_upi|razorpay_card|neft|cash|other
  reference TEXT,
  client_name TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payments_owner_idx ON public.payments(owner_id, received_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.payments TO authenticated;
GRANT ALL ON public.payments TO service_role;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner manages payments" ON public.payments FOR ALL
  USING (auth.uid() = owner_id) WITH CHECK (auth.uid() = owner_id);

-- Marketplace vendors — cross-tenant directory
CREATE TABLE public.marketplace_vendors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL, -- photographer|caterer|dj|florist|decor|mua|venue|other
  city TEXT,
  starting_price NUMERIC(14,2),
  price_unit TEXT DEFAULT 'package',
  rating NUMERIC(3,2) DEFAULT 5.0,
  jobs_completed INT NOT NULL DEFAULT 0,
  is_pro BOOLEAN NOT NULL DEFAULT false,
  is_verified BOOLEAN NOT NULL DEFAULT false,
  cover_tint TEXT DEFAULT 'from-[var(--op-brand)] to-purple-400',
  description TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  tags TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active', -- active|paused|removed
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX vendors_cat_idx ON public.marketplace_vendors(category, status);
GRANT SELECT ON public.marketplace_vendors TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.marketplace_vendors TO authenticated;
GRANT ALL ON public.marketplace_vendors TO service_role;
ALTER TABLE public.marketplace_vendors ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone auth can browse active vendors" ON public.marketplace_vendors
  FOR SELECT TO authenticated USING (status = 'active' OR owner_id = auth.uid());
CREATE POLICY "Vendors manage own listing" ON public.marketplace_vendors
  FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
CREATE POLICY "Vendors update own listing" ON public.marketplace_vendors
  FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
CREATE POLICY "Vendors delete own listing" ON public.marketplace_vendors
  FOR DELETE TO authenticated USING (owner_id = auth.uid());
CREATE TRIGGER vendors_touch BEFORE UPDATE ON public.marketplace_vendors
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- Quote requests
CREATE TABLE public.vendor_quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID NOT NULL REFERENCES public.marketplace_vendors(id) ON DELETE CASCADE,
  requester_id UUID NOT NULL,
  event_date DATE,
  budget NUMERIC(14,2),
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending|responded|booked|declined
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX quotes_vendor_idx ON public.vendor_quotes(vendor_id, created_at DESC);
GRANT SELECT, INSERT, UPDATE ON public.vendor_quotes TO authenticated;
GRANT ALL ON public.vendor_quotes TO service_role;
ALTER TABLE public.vendor_quotes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Requester or vendor owner reads quotes" ON public.vendor_quotes
  FOR SELECT TO authenticated USING (
    requester_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.marketplace_vendors v WHERE v.id = vendor_id AND v.owner_id = auth.uid())
  );
CREATE POLICY "Anyone auth requests quote" ON public.vendor_quotes
  FOR INSERT TO authenticated WITH CHECK (requester_id = auth.uid());
CREATE POLICY "Vendor owner updates quote" ON public.vendor_quotes
  FOR UPDATE TO authenticated USING (
    EXISTS (SELECT 1 FROM public.marketplace_vendors v WHERE v.id = vendor_id AND v.owner_id = auth.uid())
  );
