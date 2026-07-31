-- ==========================================
-- MIGRATION: 20260725030000_dynamic_pricing_and_offers.sql
-- Dynamic Pricing Engine, Offers & Storage Packs
-- ==========================================

-- 1. Enhance public.plans table for dynamic pricing & offers
ALTER TABLE public.plans
  ADD COLUMN IF NOT EXISTS price_yearly NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS offer_price_monthly NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS offer_price_yearly NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS offer_badge TEXT,
  ADD COLUMN IF NOT EXISTS badge_color TEXT DEFAULT 'purple',
  ADD COLUMN IF NOT EXISTS headline TEXT,
  ADD COLUMN IF NOT EXISTS storage_included_gb INT DEFAULT 10;

-- 2. Storage Pricing Packs Table
CREATE TABLE IF NOT EXISTS public.storage_pricing_packs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  size_gb INT NOT NULL,
  price_monthly NUMERIC(10,2) NOT NULL,
  price_yearly NUMERIC(10,2) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.storage_pricing_packs TO authenticated, anon;
GRANT ALL ON public.storage_pricing_packs TO service_role;
ALTER TABLE public.storage_pricing_packs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active storage packs" ON public.storage_pricing_packs;
CREATE POLICY "Public read active storage packs" ON public.storage_pricing_packs FOR SELECT TO authenticated, anon USING (active = true);

-- 3. Promotional Offers & Banners Table
CREATE TABLE IF NOT EXISTS public.pricing_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  banner_text TEXT NOT NULL,
  discount_percent INT NOT NULL DEFAULT 25,
  badge_label TEXT NOT NULL DEFAULT 'FOUNDER LAUNCH',
  countdown_end_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.pricing_offers TO authenticated, anon;
GRANT ALL ON public.pricing_offers TO service_role;
ALTER TABLE public.pricing_offers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read active pricing offers" ON public.pricing_offers;
CREATE POLICY "Public read active pricing offers" ON public.pricing_offers FOR SELECT TO authenticated, anon USING (active = true);

-- Seed Dynamic Plan Pricing & Offers
INSERT INTO public.plans (code, name, price_monthly, price_yearly, offer_price_monthly, offer_price_yearly, offer_badge, headline, max_team_members, max_clients, max_events, max_storage_mb, storage_included_gb, features) VALUES
  ('CREATOR', 'Creator', 599.00, 5990.00, 374.00, 3740.00, 'FOUNDER LAUNCH', 'Perfect for Freelancers and Solo Event Planners', 3, 100, 25, 10240, 10, '["1 Organization Workspace", "Up to 3 Team Seats", "Up to 100 Clients", "Up to 25 Active Events", "Universal Calendar", "Task Management", "Invoice Management", "Standard Email Support"]'::jsonb),
  ('STUDIO', 'Studio', 1299.00, 12990.00, 749.00, 7490.00, 'MOST POPULAR', 'The suite for active planning & photography studios', 10, 99999, 99999, 51200, 50, '["Everything in Creator", "Up to 10 Team Seats", "Unlimited Clients & Events", "Client CRM", "Website Builder & Invites", "Guest Management & RSVPs", "Client Gallery Delivery", "Interactive Client Portal", "Staff Portal, Roles & Permissions", "Finance Dashboard & Reports", "Dedicated AI Assistant", "Priority Email Support"]'::jsonb),
  ('GROWTH', 'Growth', 2499.00, 24990.00, 1499.00, 14990.00, 'ADVANCED SCALE', 'Comprehensive payroll & workflow automation for scaling agencies', 30, 99999, 99999, 102400, 100, '["Everything in Studio", "Up to 30 Team Seats", "Studio Payroll & Compensation", "Staff Attendance & HR Tracker", "Leave & Document Management", "Advanced Workflow Automation", "Developer API & Webhooks Access", "WhatsApp & SMS Campaign Integrations", "Advanced Analytics & Custom Reports", "Priority Customer Support"]'::jsonb),
  ('ENTERPRISE', 'Enterprise', -1.00, -1.00, -1.00, -1.00, 'ENTERPRISE GRADE', 'Custom capabilities for high-volume groups and networks', 99999, 99999, 99999, 10240000, 1000, '["Everything in Growth", "Unlimited Organizations & Users", "White Label & Custom Branding", "SSO & Directory Integration", "Dedicated Infrastructure & SLAs", "Dedicated Account Manager", "Staff Training & Workshops", "Unlimited Custom Storage", "Custom Third-party Integrations"]'::jsonb)
ON CONFLICT (code) DO UPDATE SET
  price_yearly = EXCLUDED.price_yearly,
  offer_price_monthly = EXCLUDED.offer_price_monthly,
  offer_price_yearly = EXCLUDED.offer_price_yearly,
  offer_badge = EXCLUDED.offer_badge,
  headline = EXCLUDED.headline,
  storage_included_gb = EXCLUDED.storage_included_gb,
  features = EXCLUDED.features;

-- Seed Storage Pricing Packs
INSERT INTO public.storage_pricing_packs (code, name, size_gb, price_monthly, price_yearly) VALUES
  ('STORAGE_50', '50 GB Extra Pack', 50, 299.00, 2990.00),
  ('STORAGE_200', '200 GB Extra Pack', 200, 799.00, 7990.00),
  ('STORAGE_500', '500 GB Extra Pack', 500, 1499.00, 14990.00),
  ('STORAGE_1TB', '1 TB Ultra Pack', 1024, 2499.00, 24990.00),
  ('STORAGE_2TB', '2 TB Studio Pack', 2048, 4499.00, 44990.00)
ON CONFLICT (code) DO NOTHING;

-- Seed Promotional Offer
INSERT INTO public.pricing_offers (code, banner_text, discount_percent, badge_label, countdown_end_at) VALUES
  ('FOUNDER_OFFER', 'FOUNDER LAUNCH: Claim locked founding pricing + annual discounts (25% off) and Founder Badge.', 25, 'FOUNDER LAUNCH', now() + INTERVAL '7 days')
ON CONFLICT (code) DO NOTHING;
