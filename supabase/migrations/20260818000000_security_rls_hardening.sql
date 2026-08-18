-- ============================================================================
-- Security hardening — RLS lockdown for guest PII, coupon codes, feature flags
-- ============================================================================
-- Closes findings from SECURITY-ASSESSMENT-2026-08-18.md:
--
--   C1 (Critical) wedding_guests — was public SELECT/INSERT/UPDATE with USING (true), i.e.
--                 any anonymous holder of the anon key could read/insert/overwrite EVERY
--                 guest's PII (name, email, dietary, notes) across all events. Every real
--                 code path (getInvitationGuests, addInvitationGuest, submitWeddingRsvp,
--                 getWeddingGuestForRsvp, the admin count) goes through supabaseAdmin
--                 (service role), which bypasses RLS — so the public policies were pure
--                 attack surface, not used by the app. Replaced with org-scoped policies;
--                 the public RSVP flow keeps working through the service-role server fns.
--
--   M1 (Medium)   promotions — was world-readable, exposing every coupon slug (= redeemable
--                 code), discount and custom_price. Read server-side via supabaseAdmin only.
--                 Public read is now restricted to NON-coupon rows so the pricing banner
--                 (founder_member / regional / discount) still renders, while coupon codes
--                 are no longer harvestable by anon.
--
--   I1 (Info)     feature_flags — was world-readable. Not read client-side anywhere;
--                 restricted to authenticated.
--
-- Idempotent: policies dropped-then-created, grants revoked defensively. Uses the existing
-- helpers public.is_org_member(uuid,uuid) and public.has_role(uuid, app_role).
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- C1 — wedding_guests: org-scoped, no anonymous access
-- ---------------------------------------------------------------------------
ALTER TABLE public.wedding_guests ENABLE ROW LEVEL SECURITY;

-- Remove the three permissive public policies.
DROP POLICY IF EXISTS "Allow public select of guests" ON public.wedding_guests;
DROP POLICY IF EXISTS "Allow public insert of guests" ON public.wedding_guests;
DROP POLICY IF EXISTS "Allow public update of guests" ON public.wedding_guests;

-- Revoke the blanket table grants that let the anon/authenticated roles reach the table at
-- all. Service-role (the server functions) is unaffected and retains full access.
REVOKE ALL ON public.wedding_guests FROM anon;
REVOKE ALL ON public.wedding_guests FROM authenticated;

-- Give authenticated members of the OWNING organisation scoped access, matched through the
-- guest's invitation_account -> organization_id. This is defence in depth: today all access
-- is service-role, but if a client ever reads guests directly it is correctly scoped.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wedding_guests TO authenticated;

DROP POLICY IF EXISTS "Org members read guests" ON public.wedding_guests;
CREATE POLICY "Org members read guests" ON public.wedding_guests
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.invitation_accounts ia
      WHERE ia.id = wedding_guests.invitation_account_id
        AND ia.organization_id IS NOT NULL
        AND public.is_org_member(auth.uid(), ia.organization_id)
    )
    OR public.has_role(auth.uid(), 'superadmin'::public.app_role)
  );

DROP POLICY IF EXISTS "Org members write guests" ON public.wedding_guests;
CREATE POLICY "Org members write guests" ON public.wedding_guests
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.invitation_accounts ia
      WHERE ia.id = wedding_guests.invitation_account_id
        AND ia.organization_id IS NOT NULL
        AND public.is_org_member(auth.uid(), ia.organization_id)
    )
  );

DROP POLICY IF EXISTS "Org members update guests" ON public.wedding_guests;
CREATE POLICY "Org members update guests" ON public.wedding_guests
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.invitation_accounts ia
      WHERE ia.id = wedding_guests.invitation_account_id
        AND ia.organization_id IS NOT NULL
        AND public.is_org_member(auth.uid(), ia.organization_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.invitation_accounts ia
      WHERE ia.id = wedding_guests.invitation_account_id
        AND ia.organization_id IS NOT NULL
        AND public.is_org_member(auth.uid(), ia.organization_id)
    )
  );

-- ---------------------------------------------------------------------------
-- M1 — promotions: hide coupon codes from anonymous readers
-- ---------------------------------------------------------------------------
-- The pricing page's promo banner needs founder_member / regional / discount rows, which are
-- non-secret. Coupon rows carry the redeemable slug, so they must not be world-readable; they
-- are resolved server-side (supabaseAdmin) at checkout regardless.
DROP POLICY IF EXISTS "Allow public read of promotions" ON public.promotions;
CREATE POLICY "Allow public read of non-coupon promotions" ON public.promotions
  FOR SELECT USING (type <> 'coupon');

-- ---------------------------------------------------------------------------
-- I1 — feature_flags: authenticated-only
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Allow public read of feature_flags" ON public.feature_flags;
CREATE POLICY "Authenticated read of feature_flags" ON public.feature_flags
  FOR SELECT TO authenticated USING (true);
REVOKE SELECT ON public.feature_flags FROM anon;

COMMIT;
