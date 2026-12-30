import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

/** Fired after the active workspace changes (e.g. renamed in Settings) so every useOrganizations reloads. */
export const ORG_CHANGED_EVENT = "ryzion:org-changed";

export type Organization = {
  id: string;
  name: string;
  slug: string | null;
  company_type: string | null;
  role: string; // membership role
};

/**
 * Client-side hook: returns the user's organizations and the currently-active one.
 * The active org is stored on `profiles.current_organization_id` and used by
 * the DB trigger `tg_set_organization_id` to stamp new rows.
 */
export function useOrganizations() {
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const impersonatingRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data: s } = await supabase.auth.getSession();
    const uid = s.session?.user?.id;
    if (!uid) {
      setOrgs([]);
      setActiveId(null);
      setLoading(false);
      return;
    }

    // A superadmin impersonating a studio works in that studio's workspace. Reading the
    // superadmin's own memberships (none) left every page that needs the active org — the
    // Dashboard first — empty while impersonating (QA 31 Dec, ISSUE-090). The profile lookup
    // only succeeds for a superadmin (RLS: own profile, or "superadmin reads all profiles"), so a
    // stale key in anyone else's browser falls back to their own id.
    let actingId = uid;
    impersonatingRef.current = false;
    const impersonatedEmail =
      typeof window !== "undefined"
        ? window.localStorage.getItem("ryzion.impersonating_user")
        : null;
    if (impersonatedEmail) {
      const { data: target } = await supabase
        .from("profiles")
        .select("id")
        .eq("email", impersonatedEmail)
        .maybeSingle();
      if (target?.id && target.id !== uid) {
        actingId = target.id;
        impersonatingRef.current = true;
      }
    }

    const [{ data: memberships }, { data: profile }] = await Promise.all([
      supabase
        .from("organization_members")
        .select("role, organizations:organization_id(id,name,slug,company_type)")
        .eq("user_id", actingId),
      supabase.from("profiles").select("current_organization_id").eq("id", actingId).maybeSingle(),
    ]);

    const list: Organization[] = ((memberships ?? []) as any[])
      .filter((m) => m.organizations)
      .map((m: any) => ({
        id: m.organizations.id,
        name: m.organizations.name,
        slug: m.organizations.slug,
        company_type: m.organizations.company_type,
        role: m.role,
      }));

    setOrgs(list);
    setActiveId(profile?.current_organization_id ?? list[0]?.id ?? null);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const onChanged = () => void load();
    window.addEventListener(ORG_CHANGED_EVENT, onChanged);
    window.addEventListener("ryzion:impersonation_changed", onChanged);
    return () => {
      window.removeEventListener(ORG_CHANGED_EVENT, onChanged);
      window.removeEventListener("ryzion:impersonation_changed", onChanged);
    };
  }, [load]);

  const switchOrg = useCallback(async (orgId: string) => {
    // While impersonating, switch the view only: writing the superadmin's (or the customer's)
    // saved workspace would outlive the session.
    if (impersonatingRef.current) {
      setActiveId(orgId);
      return;
    }
    const { data: s } = await supabase.auth.getSession();
    const uid = s.session?.user?.id;
    if (!uid) return;
    await supabase.from("profiles").update({ current_organization_id: orgId }).eq("id", uid);
    setActiveId(orgId);
  }, []);

  const active = orgs.find((o) => o.id === activeId) ?? null;
  return { orgs, active, activeId, loading, switchOrg, reload: load };
}
