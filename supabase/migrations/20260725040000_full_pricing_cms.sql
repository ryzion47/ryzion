-- ==========================================
-- MIGRATION: 20260725040000_full_pricing_cms.sql
-- Full Dynamic Pricing CMS & Founder Control Center
-- ==========================================

-- 1. Full Pricing Page CMS Table
CREATE TABLE IF NOT EXISTS public.pricing_cms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL UNIQUE,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.pricing_cms TO authenticated, anon;
GRANT ALL ON public.pricing_cms TO service_role;
ALTER TABLE public.pricing_cms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read pricing cms" ON public.pricing_cms;
CREATE POLICY "Public read pricing cms" ON public.pricing_cms FOR SELECT TO authenticated, anon USING (true);

-- Seed Default Hero, Personal Plans, Addons, and FAQs CMS data
INSERT INTO public.pricing_cms (key, data) VALUES
  ('hero', '{
    "badge": "PRICING PLANS",
    "headline": "Simple pricing that grows with your business.",
    "subtitle": "Launch your first event website or manage thousands of events with one platform. Dedicated pipelines for wedding planners, photography studios, and creative agencies.",
    "primaryCta": "Start Free",
    "secondaryCta": "Interactive Calculator"
  }'::jsonb),

  ('personal_plans', '[
    {
      "id": "starter",
      "dbKey": "STANDARD",
      "name": "Starter",
      "bestFor": "SINGLE EVENT",
      "price": 399,
      "originalPrice": 499,
      "description": "Perfect for creating a digital invitation website for a single event.",
      "cta": "Create Invitation",
      "badge": "FOUNDER",
      "features": ["1 Event Invitation Website", "Single Invitation Website (Bride OR Groom)", "Basic Theme Preset", "Digital RSVP Collection"]
    },
    {
      "id": "premium",
      "dbKey": "PREMIUM",
      "name": "Premium",
      "bestFor": "RECOMMENDED",
      "price": 699,
      "originalPrice": 899,
      "description": "Perfect for premium weddings requiring separate invitation websites.",
      "cta": "Go Premium",
      "badge": "RECOMMENDED",
      "features": ["Everything in Starter", "Access to Premium Themes", "Separate Bride Website", "Separate Groom Website", "Separate URLs (bride.yourdomain, groom.yourdomain)", "Unlimited Editing", "Priority Customer Support"]
    }
  ]'::jsonb),

  ('addons', '[
    { "id": "team_member", "name": "Extra Team Seats", "priceMonthly": 199, "displayPrice": "₹199 / seat / mo" },
    { "id": "domain", "name": "Custom Domain Mapping", "priceYearly": 499, "displayPrice": "₹499 / yr" },
    { "id": "whitelabel", "name": "White-Label Branding", "priceMonthly": 999, "displayPrice": "₹999 / mo" },
    { "id": "whatsapp", "name": "WhatsApp Broadcasts", "priceMonthly": 0, "isUsageBased": true, "displayPrice": "₹0.15 / message" }
  ]'::jsonb),

  ('faqs', '[
    {
      "question": "Can I upgrade or downgrade my plan at any time?",
      "answer": "Yes! You can upgrade your plan immediately from your account settings. Unused credit from your current plan will be prorated automatically."
    },
    {
      "question": "What is the Founder Launch pricing discount?",
      "answer": "Founding members receive a permanent 25% discount lock on all plans and extra storage packs for life, plus a Founder Badge in their workspace."
    },
    {
      "question": "Is storage included with subscription plans?",
      "answer": "Yes! Creator includes 10 GB, Studio includes 50 GB, Growth includes 100 GB, and Enterprise includes 1,000 GB custom storage. You can add extra storage packs at any time."
    }
  ]'::jsonb)
ON CONFLICT (key) DO UPDATE SET
  data = EXCLUDED.data,
  updated_at = now();
