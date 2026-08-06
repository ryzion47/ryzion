-- Migration: Promotions and Billing rules columns
CREATE TABLE IF NOT EXISTS public.promotions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL, -- e.g. 'founder_member', 'coupon', 'regional'
    status TEXT NOT NULL DEFAULT 'active', -- 'active', 'inactive'
    applies_to TEXT[] NOT NULL, -- list of plans e.g. {'starter', 'premium', 'creator', 'studio', 'growth'}
    pricing_scope TEXT[] NOT NULL, -- e.g. {'monthly', 'yearly', 'one-time'}
    discount_type TEXT NOT NULL, -- 'flat', 'percentage', 'custom_price'
    discount_value NUMERIC NOT NULL DEFAULT 0,
    custom_price JSONB, -- maps plan key to custom price
    founder_limit INTEGER,
    current_claims INTEGER DEFAULT 0,
    start_date TIMESTAMPTZ,
    end_date TIMESTAMPTZ,
    annual_discount NUMERIC,
    allow_price_lock BOOLEAN NOT NULL DEFAULT TRUE,
    price_lock_months INTEGER,
    show_banner BOOLEAN NOT NULL DEFAULT FALSE,
    show_countdown BOOLEAN NOT NULL DEFAULT FALSE,
    show_badge BOOLEAN NOT NULL DEFAULT FALSE,
    priority INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS for promotions
ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read of promotions" ON public.promotions;
CREATE POLICY "Allow public read of promotions" ON public.promotions
    FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "Allow superadmins write of promotions" ON public.promotions;
CREATE POLICY "Allow superadmins write of promotions" ON public.promotions
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.user_roles
            WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'superadmin'
        )
    );

-- Alter subscriptions table to track promotion billing rules
ALTER TABLE public.subscriptions 
    ADD COLUMN IF NOT EXISTS promotion_id UUID REFERENCES public.promotions(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS original_price NUMERIC,
    ADD COLUMN IF NOT EXISTS discount NUMERIC,
    ADD COLUMN IF NOT EXISTS final_price NUMERIC,
    ADD COLUMN IF NOT EXISTS founder_status BOOLEAN DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS subscription_date TIMESTAMPTZ DEFAULT now(),
    ADD COLUMN IF NOT EXISTS price_lock_expiry TIMESTAMPTZ;
