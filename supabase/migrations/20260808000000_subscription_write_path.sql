-- Subscription write path: close the plan-forgery hole and make the post-payment
-- records actually persist.
--
-- Three defects, all verified by execution against Ryzion-dev on 2026-08-08.
--
-- 1. ENTITLEMENT BYPASS. `organizations` carries a FOR ALL policy for owner/admin
--    (20260718081955). RLS has no column granularity, so the policy that lets an
--    owner rename their workspace also lets them do this, with nothing but their
--    own JWT and the public anon key:
--
--        PATCH /rest/v1/organizations?id=eq.<own-org>
--        {"plan":"STUDIO","trial_ends_at":null}      -> 200 OK
--
--    permissions.ts resolves entitlements from organizations.plan, so that is a
--    free upgrade to the top tier plus a cleared trial clock. Column-level UPDATE
--    grants are the fix -- RLS cannot express it, and a trigger would be a second
--    mechanism to keep in sync. plan and trial_ends_at now move only through
--    service_role (updateSubscriptionPlan, platform-admin, seed-demo).
--
-- 2. BROKEN FK. subscriptions / subscription_history / billing_ledgers all key
--    studio_id -> studios(id), but signUpUser creates an organizations row and no
--    studios row -- only completeStudioSignup and completeGoogleStudioOnboarding
--    do. Dev held 4 organizations and 1 studios row. Every post-payment insert for
--    an org born of normal signup died on 23503. Backfilled, then made structural
--    with a trigger so no future code path can reintroduce it.
--
-- 3. UNREADABLE SUBSCRIPTION. subscriptions has exactly one policy, superadmin-only,
--    so a paying owner cannot read back the row describing their own plan.
--
-- Deploy ordering (RUNBOOK "Deploy ordering"): this migration must be applied to an
-- environment BEFORE the code that accompanies it. The code switches the seven
-- post-payment writes in updateSubscriptionPlan to supabaseAdmin; if the code lands
-- first, those writes still fail RLS. If this lands first, the old code merely keeps
-- failing exactly as it already does. Migration first is the safe order.

-- ---------------------------------------------------------------------------
-- 1. organizations: plan and trial_ends_at are no longer user-writable
-- ---------------------------------------------------------------------------

-- REVOKE drops the table-wide UPDATE; the GRANT re-adds every column except the
-- two entitlement fields. Enumerated deliberately: a column added later is not
-- writable by `authenticated` until it is added here. That fails closed, which is
-- the right direction for this table.
REVOKE UPDATE ON public.organizations FROM authenticated;

GRANT UPDATE (
  id,
  name,
  slug,
  company_type,
  status,
  storage_provider,
  storage_config,
  settings,
  created_by,
  created_at,
  updated_at,
  business_type
) ON public.organizations TO authenticated;

-- service_role is unaffected by column grants (it owns/bypasses), but state it so
-- the intent survives a future GRANT ALL audit.
GRANT UPDATE ON public.organizations TO service_role;

-- ---------------------------------------------------------------------------
-- 2. studios: backfill, then guarantee one row per organization
-- ---------------------------------------------------------------------------

INSERT INTO public.studios (id, name, plan, status)
SELECT o.id, o.name, COALESCE(o.plan, 'FREE'), 'active'
FROM public.organizations o
LEFT JOIN public.studios s ON s.id = o.id
WHERE s.id IS NULL
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.tg_organizations_ensure_studio()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- SECURITY DEFINER: the caller is `authenticated` during signup and has no
  -- write access to studios (superadmin-only policy). DO NOTHING keeps this
  -- compatible with completeStudioSignup, which writes a richer row of its own.
  INSERT INTO public.studios (id, name, plan, status)
  VALUES (NEW.id, NEW.name, COALESCE(NEW.plan, 'FREE'), 'active')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS t_organizations_ensure_studio ON public.organizations;
CREATE TRIGGER t_organizations_ensure_studio
  AFTER INSERT ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.tg_organizations_ensure_studio();

-- ---------------------------------------------------------------------------
-- 3. subscriptions: let an org read its own row (read-only)
-- ---------------------------------------------------------------------------

-- Deliberately SELECT only. The writes move to service_role in the accompanying
-- code change; granting owners INSERT here would hand them the ability to forge
-- the very record that documents what they paid.
DROP POLICY IF EXISTS "Org members read own subscription" ON public.subscriptions;
CREATE POLICY "Org members read own subscription" ON public.subscriptions
  FOR SELECT TO authenticated
  USING (
    public.org_has_role(auth.uid(), studio_id, ARRAY['owner','admin']::public.org_role_enum[])
  );

-- ---------------------------------------------------------------------------
-- 4. audit_events: service_role can prune (open item #4)
-- ---------------------------------------------------------------------------

-- 20260718180000 granted only SELECT, INSERT, so the table could never be cleared.
-- DELETE goes to service_role alone -- audit stays append-only for everyone else.
GRANT DELETE ON public.audit_events TO service_role;

-- ---------------------------------------------------------------------------
-- 5. Inoculation against the has_role revoke trap (see 20260807000000)
-- ---------------------------------------------------------------------------

-- These four are called from RLS policies across the schema and rely on the
-- default PUBLIC EXECUTE. has_role relied on the same thing until a REVOKE ... FROM
-- PUBLIC silently stripped `authenticated` and broke 64 policies. Grant explicitly
-- so the same revoke cannot repeat the outage here.
GRANT EXECUTE ON FUNCTION public.acting_uid() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_org() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_org_member(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.org_has_role(uuid, uuid, public.org_role_enum[])
  TO authenticated, service_role;
