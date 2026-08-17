-- ============================================================================
-- Two-sided referral — phase 2a schema (attribution + referee discount)
-- ============================================================================
-- referral_codes: one shareable code per user (issued for every account).
-- referrals:      one row per referred signup, life-cycled pending → qualified →
--                 rewarded → void. This migration lands the tables + RLS; the
--                 reward/credit machinery (2b) is deliberately not here.
--
-- Writes are SERVICE-ROLE ONLY, exactly as 20260808000000 locked the
-- subscription/ledger tables: an owner may read their own referral data but can
-- never write a reward, so a discount or a credit can't be forged from the client.
--
-- Idempotent.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. referral_codes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_codes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  code       text NOT NULL UNIQUE,
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- One active code per user.
CREATE UNIQUE INDEX IF NOT EXISTS referral_codes_user_active_uidx
  ON public.referral_codes (user_id) WHERE active;

ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;

-- Owner reads their own code; nobody writes from the client.
DROP POLICY IF EXISTS "own referral code read" ON public.referral_codes;
CREATE POLICY "own referral code read" ON public.referral_codes
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- A referee needs to know a code is valid at signup, but must not be able to read
-- WHO owns it or enumerate the table. Resolution is done server-side (service role),
-- so authenticated users get no direct SELECT beyond their own row above.

REVOKE ALL ON public.referral_codes FROM anon, authenticated;
GRANT SELECT ON public.referral_codes TO authenticated;   -- gated by RLS to own row
GRANT ALL ON public.referral_codes TO service_role;

-- ---------------------------------------------------------------------------
-- 2. referrals
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.referral_status AS ENUM ('pending','qualified','rewarded','void');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.referrals (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code             text NOT NULL,
  referrer_id      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  referee_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status           public.referral_status NOT NULL DEFAULT 'pending',
  referee_order_id text,
  reward_amount    numeric,
  referee_discount numeric,
  created_at       timestamptz NOT NULL DEFAULT now(),
  qualified_at     timestamptz,
  rewarded_at      timestamptz,
  -- A person can be attributed to a referrer exactly once, ever. This is the
  -- anti-double-attribution guarantee the reward logic leans on.
  CONSTRAINT referrals_referee_once UNIQUE (referee_id)
);

CREATE INDEX IF NOT EXISTS referrals_referrer_idx ON public.referrals (referrer_id);
CREATE INDEX IF NOT EXISTS referrals_status_idx   ON public.referrals (status);

ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

-- Either side of a referral may read it; no client writes (rewards are service-role).
DROP POLICY IF EXISTS "own referrals read" ON public.referrals;
CREATE POLICY "own referrals read" ON public.referrals
  FOR SELECT TO authenticated
  USING (referrer_id = auth.uid() OR referee_id = auth.uid());

REVOKE ALL ON public.referrals FROM anon, authenticated;
GRANT SELECT ON public.referrals TO authenticated;   -- gated by RLS to own rows
GRANT ALL ON public.referrals TO service_role;

COMMIT;

-- ============================================================================
-- AFTER RUNNING
-- ============================================================================
-- Codes are issued lazily by getOrCreateReferralCode() the first time a user
-- opens their referral panel (or is looked up), so there is nothing to backfill.
-- Phase 2b adds the reward worker, the 7-day clawback hold, the ₹998 credit
-- ledger write, and the per-referrer cap of 10.
-- ============================================================================
