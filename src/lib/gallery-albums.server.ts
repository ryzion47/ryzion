import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * The checks RLS used to make on a new gallery folder, for createAlbum's service-role insert.
 *
 * createAlbum writes with the service role, scoped explicitly to the active identity, because under
 * superadmin impersonation the request's RLS client is the superadmin and `owner_id = auth.uid()`
 * refused the studio's own folder (2 Jan 2027). The service role skips RLS and the
 * set_organization_id trigger has no auth.uid() to go on, so both are done here:
 *
 * - A project, when given, must be one the active identity may open: its own, or one in its
 *   current organization that it is a member of. That is the `projects` policy
 *   (organization_id = current_org() AND is_org_member(...)), so staff can still add folders to
 *   their studio's projects, and nobody can hang a folder on another studio's project.
 * - The folder's organization is the identity's current organization, what the trigger would
 *   have filled in.
 *
 * The folder's owner is always the active identity; callers set owner_id themselves.
 */
export async function resolveNewAlbumScope(
  db: SupabaseClient,
  ownerId: string,
  projectId: string | null,
): Promise<{ organizationId: string | null }> {
  const [profileRes, projectRes] = await Promise.all([
    db.from("profiles").select("current_organization_id").eq("id", ownerId).maybeSingle(),
    projectId
      ? db.from("projects").select("id,owner_id,organization_id").eq("id", projectId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (profileRes.error) throw new Error(profileRes.error.message);
  if (projectRes.error) throw new Error(projectRes.error.message);
  const currentOrg: string | null = profileRes.data?.current_organization_id ?? null;

  if (projectId) {
    const project = projectRes.data as {
      owner_id: string;
      organization_id: string | null;
    } | null;
    let allowed = !!project && project.owner_id === ownerId;
    if (project && !allowed && project.organization_id && project.organization_id === currentOrg) {
      const { data: member, error } = await db
        .from("organization_members")
        .select("user_id")
        .eq("organization_id", project.organization_id)
        .eq("user_id", ownerId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      allowed = !!member;
    }
    if (!allowed) throw new Error("Project not found, or you don't have access to it.");
  }

  return { organizationId: currentOrg };
}
