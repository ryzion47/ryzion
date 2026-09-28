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

/**
 * One-click access bundles. Applying a preset turns on exactly its modules and turns the rest
 * off — a starting point the owner can still fine-tune with the per-module toggles.
 *   - manager: full studio operations (everything).
 *   - hr: people & scheduling — team, calendar, tasks, and reporting.
 */
export const STAFF_ROLE_PRESETS: Record<string, { label: string; modules: string[] }> = {
  manager: {
    label: "Manager",
    modules: STAFF_TOGGLEABLE_MODULES.map((m) => m.code),
  },
  hr: {
    label: "HR",
    modules: ["team", "calendar", "tasks", "analytics"],
  },
};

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

    // A hand-tuned module set no longer matches a clean preset — label it Custom.
    await (context.supabase as any)
      .from("team_members")
      .update({ access_role: "custom" })
      .eq("id", data.teamMemberId);

    return { disabled: next };
  });

/** Apply a named access preset (Manager / HR) to a staff member in one go. */
export const applyStaffPreset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        teamMemberId: z.string().uuid(),
        preset: z.enum(["manager", "hr"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const member = await ownedStaff(context.supabase, data.teamMemberId);
    if (!member) throw new Error("Team member not found");
    if (!member.user_id) throw new Error("This member has no login yet.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    // Preserve any disabled entries outside the staff-toggleable set; replace the toggleable
    // portion with the preset's on/off shape.
    const { data: profile } = await admin
      .from("profiles")
      .select("disabled_modules")
      .eq("id", member.user_id)
      .maybeSingle();
    const existing: string[] = Array.isArray(profile?.disabled_modules)
      ? profile.disabled_modules
      : [];
    const nonToggleable = existing.filter((c) => !TOGGLEABLE_SET.has(c));

    const enabled = new Set(STAFF_ROLE_PRESETS[data.preset].modules);
    const presetDisabled = STAFF_TOGGLEABLE_MODULES.filter((m) => !enabled.has(m.code)).map(
      (m) => m.code,
    );

    const next = [...new Set([...nonToggleable, ...presetDisabled])];
    const { error } = await admin
      .from("profiles")
      .update({ disabled_modules: next })
      .eq("id", member.user_id);
    if (error) throw new Error(error.message);

    // Record the preset so the card can show its label.
    await (context.supabase as any)
      .from("team_members")
      .update({ access_role: data.preset })
      .eq("id", data.teamMemberId);

    return { disabled: next, accessRole: data.preset };
  });
