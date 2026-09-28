/**
 * Restricted-role write guard.
 *
 * Server-only. Staff accounts (user_roles.role = 'staff') join a workspace the owner set up;
 * by default they can view and work but must not perform destructive actions. This throws for
 * the 'staff' role so a staff login can't delete records without the owner. Owners and admins
 * never carry the 'staff' role, so they pass straight through.
 *
 * This is the safe default. Finer-grained "the owner grants staff X" lives on top of the
 * module-access system (Team & roles), which can already hide a whole module or mark it
 * Read Only per role.
 */

/** Throw if the caller is a staff member trying to perform a destructive action. */
export async function assertStaffCanMutate(userId: string, action = "do this"): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: roles } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  const isStaff = (roles ?? []).some((r: { role: string }) => r.role === "staff");
  if (isStaff) {
    throw new Error(
      `You don't have permission to ${action}. Ask your studio owner to do it or grant you access.`,
    );
  }
}
