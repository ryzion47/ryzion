-- ============================================================================
-- F3 — a user may only point their profile at an org they belong to
-- ============================================================================
-- profiles."own profile update" is USING (auth.uid() = id) with no WITH CHECK, so an
-- authenticated user could PATCH their own current_organization_id to ANY org uuid,
-- including one they are not a member of. Confirmed live: the write returned 200.
--
-- It leaks nothing today — every data policy is a compound
-- `organization_id = current_org() AND is_org_member(auth.uid(), organization_id)`,
-- so the stale pointer grants no access. This closes it at the source anyway, before
-- some future policy trusts current_org() on its own.
--
-- A trigger, not a WITH CHECK, and deliberately so:
--   * It fires only when current_organization_id actually CHANGES, so ordinary profile
--     edits (name, avatar) are never affected — a plain WITH CHECK evaluates the whole
--     new row and would reject a name change while the pointer is NULL (every new user)
--     or points at an org the user was since removed from.
--   * NULL targets are allowed (a user with no active org is normal).
--   * auth.uid() IS NULL exempts service_role — onboarding and platform-admin set this
--     pointer to a freshly created org via the service key, before/around the moment the
--     membership row lands, and must not be blocked.
--
-- Idempotent.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.guard_profile_org_pointer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND NEW.current_organization_id IS DISTINCT FROM OLD.current_organization_id
     AND NEW.current_organization_id IS NOT NULL
     AND NOT public.is_org_member(auth.uid(), NEW.current_organization_id) THEN
    RAISE EXCEPTION 'cannot set current_organization_id to an organization you are not a member of'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_profile_org_pointer ON public.profiles;
CREATE TRIGGER guard_profile_org_pointer
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_org_pointer();

COMMIT;

-- ============================================================================
-- AFTER RUNNING
-- ============================================================================
-- As an authenticated user, PATCH profiles.current_organization_id to an org you do
-- NOT belong to -> 42501/check_violation. Switching to an org you ARE a member of, and
-- editing any other profile field, both still succeed. Service-role onboarding is
-- unaffected (auth.uid() is NULL there).
-- ============================================================================
