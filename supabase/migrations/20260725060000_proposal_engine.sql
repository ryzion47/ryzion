-- Migration: Create Proposal Engine tables

-- 1. Create crm_packages table
CREATE TABLE IF NOT EXISTS public.crm_packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  price NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Create crm_proposals table
CREATE TABLE IF NOT EXISTS public.crm_proposals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  lead_id UUID NOT NULL REFERENCES public.crm_leads(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.crm_proposals(id) ON DELETE SET NULL,
  version INTEGER NOT NULL DEFAULT 1,
  is_current BOOLEAN NOT NULL DEFAULT true,
  public_token TEXT NOT NULL UNIQUE DEFAULT gen_random_uuid()::text,
  title TEXT NOT NULL DEFAULT 'Proposal',
  company_name TEXT,
  company_address TEXT,
  company_gstin TEXT,
  client_name TEXT NOT NULL,
  client_email TEXT NOT NULL,
  client_phone TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  milestones JSONB NOT NULL DEFAULT '[]'::jsonb,
  gst_enabled BOOLEAN NOT NULL DEFAULT false,
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  gst_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  notes TEXT,
  terms_conditions TEXT,
  valid_until DATE,
  signature_name TEXT,
  signed_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'viewed', 'customer_commented', 'accepted', 'rejected', 'expired', 'converted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Create crm_proposal_comments table
CREATE TABLE IF NOT EXISTS public.crm_proposal_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id UUID NOT NULL REFERENCES public.crm_proposals(id) ON DELETE CASCADE,
  author_role TEXT NOT NULL CHECK (author_role IN ('studio', 'client')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_crm_proposals_org_id ON public.crm_proposals(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_proposals_lead_id ON public.crm_proposals(lead_id);
CREATE INDEX IF NOT EXISTS idx_crm_proposals_token ON public.crm_proposals(public_token);
CREATE INDEX IF NOT EXISTS idx_crm_packages_org_id ON public.crm_packages(organization_id);
CREATE INDEX IF NOT EXISTS idx_crm_comments_proposal_id ON public.crm_proposal_comments(proposal_id);

-- Triggers for updated_at
DROP TRIGGER IF EXISTS trg_crm_packages_updated_at ON public.crm_packages;
CREATE TRIGGER trg_crm_packages_updated_at
  BEFORE UPDATE ON public.crm_packages
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

DROP TRIGGER IF EXISTS trg_crm_proposals_updated_at ON public.crm_proposals;
CREATE TRIGGER trg_crm_proposals_updated_at
  BEFORE UPDATE ON public.crm_proposals
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- Enable Row Level Security (RLS)
ALTER TABLE public.crm_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_proposal_comments ENABLE ROW LEVEL SECURITY;

-- Policies for Packages
DROP POLICY IF EXISTS "Manage packages" ON public.crm_packages;
CREATE POLICY "Manage packages" ON public.crm_packages
  FOR ALL TO authenticated USING (public.is_org_member(auth.uid(), organization_id)) WITH CHECK (public.is_org_member(auth.uid(), organization_id));

-- Policies for Proposals
DROP POLICY IF EXISTS "Manage proposals" ON public.crm_proposals;
CREATE POLICY "Manage proposals" ON public.crm_proposals
  FOR ALL TO authenticated USING (public.is_org_member(auth.uid(), organization_id)) WITH CHECK (public.is_org_member(auth.uid(), organization_id));

-- Policies for Proposal Comments
DROP POLICY IF EXISTS "Manage proposal comments" ON public.crm_proposal_comments;
CREATE POLICY "Manage proposal comments" ON public.crm_proposal_comments
  FOR ALL TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.crm_proposals p
      WHERE p.id = proposal_id AND public.is_org_member(auth.uid(), p.organization_id)
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.crm_proposals p
      WHERE p.id = proposal_id AND public.is_org_member(auth.uid(), p.organization_id)
    )
  );

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_packages TO authenticated;
GRANT ALL ON public.crm_packages TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_proposals TO authenticated;
GRANT ALL ON public.crm_proposals TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_proposal_comments TO authenticated;
GRANT ALL ON public.crm_proposal_comments TO service_role;
