/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Owner-controlled per-staff module visibility.
 *
 * The owner decides which modules each staff login can open. This writes the staff's
 * `profiles.disabled_modules` array — the same field the shell already uses to hide nav items
 * and block routes, and that resolveUserModuleAccess honours server-side. So a single write
 * governs the whole app, no parallel system.
 *
 * Scoping: the caller may only manage staff on their own roster. team_members has an
 * owner_id = auth.uid() RLS policy, so reading the roster row through the caller's client
 * proves ownership; the profile write then runs as service_role because it touches another
 * user's row.
 */

import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/** Modules an owner may grant/deny a staff member. Core surfaces (dashboard, settings) and
 *  platform-only ones (admin) are deliberately absent — a staff can always reach the basics. */
export const STAFF_TOGGLEABLE_MODULES: Array<{ code: string; label: string }> = [
  { code: "crm", label: "CRM & Leads" },
  { code: "proposals", label: "Proposals" },
  { code: "clients", label: "Clients & Portal" },
  { code: "projects", label: "Projects" },
  { code: "calendar", label: "Calendar" },
  { code: "tasks", label: "Tasks" },
  { code: "gallery", label: "Gallery" },
  { code: "builder", label: "Website Builder" },
  { code: "finance", label: "Finance & Invoices" },
  { code: "team", label: "Team" },
  { code: "analytics", label: "Analytics" },
  { code: "storage", label: "Storage" },
];

const TOGGLEABLE_SET = new Set(STAFF_TOGGLEABLE_MODULES.map((m) => m.code));

/** Resolve a roster row the caller owns; returns null if it isn't theirs (RLS-scoped). */
async function ownedStaff(
  supabase: any,
  teamMemberId: string,
): Promise<{ id: string; user_id: string | null; full_name: string } | null> {
  const { data } = await supabase
    .from("team_members")
    .select("id, user_id, full_name")
    .eq("id", teamMemberId)
    .maybeSingle();
  return data ?? null;
}

/** Current module access for a staff member: which toggleable modules are on. */
export const getStaffAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ teamMemberId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const member = await ownedStaff(context.supabase, data.teamMemberId);
    if (!member) throw new Error("Team member not found");

    if (!member.user_id) {
      return {
        hasLogin: false as const,
        modules: STAFF_TOGGLEABLE_MODULES,
        disabled: [] as string[],
      };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile } = await (supabaseAdmin as any)
      .from("profiles")
      .select("disabled_modules")
      .eq("id", member.user_id)
      .maybeSingle();

    const disabled: string[] = Array.isArray(profile?.disabled_modules)
      ? profile.disabled_modules
      : [];

    return {
      hasLogin: true as const,
      fullName: member.full_name,
      modules: STAFF_TOGGLEABLE_MODULES,
      disabled,
    };
  });

/** Grant (enabled=true) or revoke (enabled=false) one module for a staff member. */
export const setStaffModuleAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        teamMemberId: z.string().uuid(),
        module: z.string(),
        enabled: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (!TOGGLEABLE_SET.has(data.module))
      throw new Error("That module can't be changed for staff.");

    const member = await ownedStaff(context.supabase, data.teamMemberId);
    if (!member) throw new Error("Team member not found");
    if (!member.user_id) throw new Error("This member has no login yet.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: profile } = await admin
      .from("profiles")
      .select("disabled_modules")
      .eq("id", member.user_id)
      .maybeSingle();

    const current = new Set<string>(
      Array.isArray(profile?.disabled_modules) ? profile.disabled_modules : [],
    );
    if (data.enabled) current.delete(data.module);
    else current.add(data.module);

    const next = [...current];
    const { error } = await admin
      .from("profiles")
      .update({ disabled_modules: next })
      .eq("id", member.user_id);
    if (error) throw new Error(error.message);

    return { disabled: next };
  });
