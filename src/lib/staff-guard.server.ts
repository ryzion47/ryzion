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

/**
 * Reject client-role callers from studio-only operations.
 *
 * A converted CRM client (`user_roles.role = 'client'`) is created inside the
 * studio's OWN organization, so its `current_organization_id` is a CRM-enabled
 * org and it sails through `assertModuleAccess(userId, "crm")` — that guard only
 * checks the organization's plan entitlement, never the caller's role. The CRM
 * read fns (getCrmBoard, getUpcomingWeddings) then read every lead in the org
 * through the service-role client, bypassing RLS, so without this a signed-in
 * client could pull the studio's entire pipeline — every other couple's email,
 * budget and notes — from the network response, and the lead mutations
 * (create/move/update/delete/convert) would be invokable too.
 *
 * Clients have their own self-scoped serverFns (getClientLead, getAlbumPhotos);
 * they never need the studio board. Mirrors assertStaffCanMutate — same
 * `user_roles` role source, where the convert flow writes `role = 'client'`.
 */
export async function assertNotClientRole(userId: string): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: roles } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  const isClient = (roles ?? []).some((r: { role: string }) => r.role === "client");
  if (isClient) {
    throw new Error("Forbidden — this area is not available to client accounts.");
  }
}
