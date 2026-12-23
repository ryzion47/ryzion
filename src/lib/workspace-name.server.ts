/**
 * The studio name clients see (client portal header, shared-link previews, the sidebar) is the
 * workspace's `organizations.name`, not the profile's `studio` field. Settings edits both.
 * Server-only: takes the service-role client, and the user id must come from the session.
 */

/** Who may rename the workspace: the same owner/admin pair RLS allows to update organizations. */
const CAN_RENAME = new Set(["owner", "admin"]);

type Workspace = { id: string; name: string; role: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any;

/** The user's current workspace and their role in it, or null when they have none. */
export async function readWorkspace(admin: Admin, userId: string): Promise<Workspace | null> {
  const { data: profile } = await admin
    .from("profiles")
    .select("current_organization_id")
    .eq("id", userId)
    .maybeSingle();
  const orgId: string | null = profile?.current_organization_id ?? null;
  if (!orgId) return null;
  const [{ data: org }, { data: membership }] = await Promise.all([
    admin.from("organizations").select("id,name").eq("id", orgId).maybeSingle(),
    admin
      .from("organization_members")
      .select("role")
      .eq("organization_id", orgId)
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  if (!org || !membership) return null;
  return { id: org.id, name: org.name ?? "", role: membership.role };
}

/**
 * Rename the user's current workspace. Returns true when renamed, false when the user may not
 * (not owner/admin, or no workspace), and null when there is nothing to do (blank name).
 */
export async function renameWorkspace(
  admin: Admin,
  userId: string,
  rawName: string | undefined,
): Promise<boolean | null> {
  const name = rawName?.trim();
  if (!name) return null;
  const ws = await readWorkspace(admin, userId);
  if (!ws || !CAN_RENAME.has(ws.role)) return false;

  const { error } = await admin.from("organizations").update({ name }).eq("id", ws.id);
  if (error) throw new Error(error.message);
  // The platform admin's customer list reads the studios row (same id) made at signup.
  const { error: studioError } = await admin.from("studios").update({ name }).eq("id", ws.id);
  if (studioError) console.error("[settings] studios name sync failed", studioError.message);
  return true;
}
