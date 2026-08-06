-- Migration: Super Admin management tables (V3 Architecture Prep)

-- 1. Pricing Rules Table
CREATE TABLE IF NOT EXISTS public.pricing_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_code TEXT NOT NULL,
    billing_period TEXT NOT NULL, -- 'monthly', 'yearly', 'one-time'
    price NUMERIC NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    country TEXT NOT NULL DEFAULT 'IN',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(plan_code, billing_period, currency, country)
);

-- 2. Feature Flags Table
CREATE TABLE IF NOT EXISTS public.feature_flags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    flag_name TEXT UNIQUE NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    description TEXT,
    applies_to_plans TEXT[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Subscription Limits Table
CREATE TABLE IF NOT EXISTS public.subscription_limits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_code TEXT UNIQUE NOT NULL,
    max_organizations INTEGER NOT NULL DEFAULT 1,
    max_team_members INTEGER NOT NULL DEFAULT 1,
    max_clients INTEGER NOT NULL DEFAULT 100,
    max_events INTEGER NOT NULL DEFAULT 25,
    max_storage_mb INTEGER NOT NULL DEFAULT 10240,
    max_invitations INTEGER NOT NULL DEFAULT 99999,
    max_automation_runs INTEGER NOT NULL DEFAULT 0,
    max_api_requests INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Storage Plans Table
CREATE TABLE IF NOT EXISTS public.storage_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tier_id TEXT UNIQUE NOT NULL, -- e.g. '100gb'
    size_gb INTEGER NOT NULL,
    price_monthly NUMERIC NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Coupon Codes Table
CREATE TABLE IF NOT EXISTS public.coupon_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL,
    discount_type TEXT NOT NULL, -- 'flat', 'percentage'
    discount_value NUMERIC NOT NULL,
    max_redemptions INTEGER,
    redemptions_count INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Usage Tracking Table
CREATE TABLE IF NOT EXISTS public.usage_tracking (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    month TEXT NOT NULL, -- e.g. '2026-07'
    automation_runs INTEGER NOT NULL DEFAULT 0,
    api_requests INTEGER NOT NULL DEFAULT 0,
    invitations_created INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(organization_id, month)
);

-- Enable RLS for all tables
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_tracking ENABLE ROW LEVEL SECURITY;

-- Select policies (public readable or standard authenticated)
CREATE POLICY "Allow public read of pricing_rules" ON public.pricing_rules FOR SELECT USING (TRUE);
CREATE POLICY "Allow public read of feature_flags" ON public.feature_flags FOR SELECT USING (TRUE);
CREATE POLICY "Allow public read of subscription_limits" ON public.subscription_limits FOR SELECT USING (TRUE);
CREATE POLICY "Allow public read of storage_plans" ON public.storage_plans FOR SELECT USING (TRUE);
CREATE POLICY "Allow authenticated read of coupon_codes" ON public.coupon_codes FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Allow users read of own usage_tracking" ON public.usage_tracking FOR SELECT USING (
    EXISTS (
        SELECT 1 FROM public.organization_members
        WHERE organization_members.organization_id = usage_tracking.organization_id
          AND organization_members.user_id = auth.uid()
    )
);

-- Admin write policies
CREATE POLICY "Allow superadmins write of pricing_rules" ON public.pricing_rules FOR ALL USING (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin')
);
CREATE POLICY "Allow superadmins write of feature_flags" ON public.feature_flags FOR ALL USING (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin')
);
CREATE POLICY "Allow superadmins write of subscription_limits" ON public.subscription_limits FOR ALL USING (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin')
);
CREATE POLICY "Allow superadmins write of storage_plans" ON public.storage_plans FOR ALL USING (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin')
);
CREATE POLICY "Allow superadmins write of coupon_codes" ON public.coupon_codes FOR ALL USING (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin')
);
CREATE POLICY "Allow superadmins write of usage_tracking" ON public.usage_tracking FOR ALL USING (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin')
);
