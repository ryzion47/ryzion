/* eslint-disable @typescript-eslint/no-explicit-any */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type StudioBranding = {
  /** The caller's own organization id. Used to build the org-scoped logo upload path. */
  organizationId: string;
  /** The organization's name. Always present — the fallback when there is no logo. */
  name: string;
  /** Public logo URL, or null when unset or switched off by the studio. */
  logoUrl: string | null;
  /** True only for the workspace owner — the one member allowed to change the logo. */
  canEdit: boolean;
};

/**
 * The bucket that holds studio logos. Note its storage policies are deliberately permissive
 * ("Authenticated upload on ryzion-media", no path predicate — see
 * 20260803000000_create_ryzion_media_bucket.sql), so uploading a file is NOT the privileged
 * step and cannot be made one from here. What is privileged is pointing the organization at
 * a file, and that goes through updateOrganizationLogo below.
 */
const MEDIA_BUCKET = "ryzion-media";

/** Folder inside the bucket. Logos are grouped per organization beneath it. */
export const LOGO_FOLDER = "org-logos";

/**
 * Image types the bucket will actually accept. This is a subset of `allowed_mime_types` on
 * the ryzion-media bucket (20260803000000) — notably SVG is NOT there, so offering it in the
 * file picker would let a user choose a file the upload then rejects.
 */
export const ALLOWED_LOGO_MIME = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/avif",
  "image/gif",
] as const;

/** 2 MB. The bucket's own ceiling is 500 MB, which is sized for wedding video, not a logo. */
export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

/** The org-scoped prefix a logo must live under. Shared by the uploader and the check. */
export function logoPathPrefix(orgId: string): string {
  return `${LOGO_FOLDER}/${orgId}/`;
}

/**
 * A logo URL must be a file in our own bucket, under this organization's own folder.
 *
 * Without the bucket check, `logo_url` becomes an arbitrary URL rendered into the client
 * portal — an open door to off-site image loads and tracking pixels aimed at someone else's
 * clients. Without the org-folder check, an owner could point their portal at another
 * studio's uploaded asset.
 */
function assertOwnLogoUrl(url: string, orgId: string) {
  // The client builds this URL with getPublicUrl(), which uses VITE_SUPABASE_URL, while the
  // server reads SUPABASE_URL. They are the same project today but are separate variables on
  // each Vercel project and can drift, so accept either rather than rejecting every upload
  // with a message that points nowhere near the real cause.
  const hosts = [process.env.SUPABASE_URL, process.env.VITE_SUPABASE_URL]
    .filter((h): h is string => !!h)
    .map((h) => h.replace(/\/$/, ""));
  if (hosts.length === 0) {
    // Failing open here would let any host through, so fail loudly instead.
    throw new Response("Server is missing SUPABASE_URL; cannot validate the logo location", {
      status: 500,
    });
  }
  const ok = hosts.some((h) =>
    url.startsWith(`${h}/storage/v1/object/public/${MEDIA_BUCKET}/${logoPathPrefix(orgId)}`),
  );
  if (!ok) {
    throw new Response("Logo must be a file uploaded to this workspace's own media folder", {
      status: 400,
    });
  }
}

/**
 * Set (or clear, with null) the caller's organization logo.
 *
 * Owner-only. `organization_members.role = 'owner'` is the check — an admin or a client in
 * the same workspace gets a 403.
 *
 * This is the ONLY place owner-only is enforced, by design. RLS cannot do it: policies are
 * permissive and OR together, and `org admins update organizations` (20260718081955) already
 * permits UPDATE for owner AND admin, so any policy added alongside it could only widen
 * access. `logo_url` is also deliberately absent from the column GRANT in 20260808000000, so
 * `authenticated` cannot write it directly at all — every write comes through here.
 */
export const updateOrganizationLogo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ logoUrl: z.string().url().max(1000).nullable() }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: profile } = await admin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .maybeSingle();
    const orgId: string | null = profile?.current_organization_id ?? null;
    if (!orgId) throw new Response("No active organization", { status: 400 });

    const { data: membership } = await admin
      .from("organization_members")
      .select("role")
      .eq("organization_id", orgId)
      .eq("user_id", userId)
      .maybeSingle();
    if (membership?.role !== "owner") {
      throw new Response("Only the workspace owner can change the studio logo", { status: 403 });
    }

    if (data.logoUrl) {
      assertOwnLogoUrl(data.logoUrl, orgId);
    }

    const { data: row, error } = await admin
      .from("organizations")
      .update({ logo_url: data.logoUrl })
      .eq("id", orgId)
      .select("id,name,logo_url")
      .single();
    if (error) throw new Response(error.message, { status: 400 });
    return { name: row.name as string, logoUrl: (row.logo_url ?? null) as string | null };
  });

/** Studio identity as a client sees it. No ids, nothing internal. */
export type PublicStudioBranding = {
  name: string;
  logoUrl: string | null;
};

/**
 * Resolve one organization's public branding, honouring the owner's `portal_branding`
 * toggle. A plain async function, not a server fn, because the two client-facing surfaces
 * that need it authenticate completely differently: `/app/client-portal` has a session and a
 * `current_organization_id`, while `/client/:projectId` is anonymous behind a PIN and knows
 * only the project. They must not diverge on what a client is shown, so the resolution lives
 * here once and each caller supplies the organization it has already proven the right to.
 *
 * Callers pass a service_role client; there is no RLS between this and the data, so the
 * organization id must already be established, never taken from user input.
 */
export async function resolveOrgBranding(
  admin: any,
  orgId: string | null | undefined,
): Promise<PublicStudioBranding | null> {
  if (!orgId) return null;

  const { data: org } = await admin
    .from("organizations")
    .select("name,logo_url")
    .eq("id", orgId)
    .maybeSingle();
  if (!org) return null;

  // limit(1), not maybeSingle(): nothing stops a workspace having two owner rows, and
  // maybeSingle throws outright on more than one match.
  const { data: owners } = await admin
    .from("organization_members")
    .select("user_id")
    .eq("organization_id", orgId)
    .eq("role", "owner")
    .limit(1);
  const ownerId: string | null = owners?.[0]?.user_id ?? null;

  let brandingOn = true;
  if (ownerId) {
    const { data: ownerProfile } = await admin
      .from("profiles")
      .select("preferences")
      .eq("id", ownerId)
      .maybeSingle();
    brandingOn = ownerProfile?.preferences?.portal_branding !== false;
  }

  return {
    name: (org.name ?? "") as string,
    logoUrl: brandingOn ? ((org.logo_url ?? null) as string | null) : null,
  };
}

/**
 * Branding for the caller's own organization, for the client portal header.
 *
 * Scoped to `profiles.current_organization_id` and nothing the caller sends, so a client can
 * only ever read the workspace they belong to. Honours the studio's
 * `preferences.portal_branding` toggle, which is read from the *owner's* profile — the client
 * has their own preferences and they are not the ones that decide how the studio is presented.
 */
export const getStudioBranding = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<StudioBranding | null> => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: profile } = await admin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .maybeSingle();
    const orgId: string | null = profile?.current_organization_id ?? null;
    if (!orgId) return null;

    // Same resolution the anonymous PIN portal uses, so the two surfaces cannot drift on
    // what a client is shown.
    const branding = await resolveOrgBranding(admin, orgId);
    if (!branding) return null;

    // canEdit is the caller's OWN membership role — the identical check
    // updateOrganizationLogo authorizes on. Deriving it from "whoever the first owner row
    // happens to be" instead would disagree with the server in any workspace with two
    // owners: the second owner would be authorized to write but shown no control.
    const { data: membership } = await admin
      .from("organization_members")
      .select("role")
      .eq("organization_id", orgId)
      .eq("user_id", userId)
      .maybeSingle();
    const canEdit = membership?.role === "owner";

    // resolveOrgBranding has already applied the owner's portal_branding toggle. The owner
    // still needs to see the logo they are editing, so re-read it for them specifically.
    const { data: raw } = canEdit
      ? await admin.from("organizations").select("logo_url").eq("id", orgId).maybeSingle()
      : { data: null };

    return {
      organizationId: orgId,
      name: branding.name,
      // The owner still needs to see the logo they are editing even with the client-facing
      // toggle off, so the toggle suppresses it for everyone except the owner.
      logoUrl: canEdit ? ((raw?.logo_url ?? null) as string | null) : branding.logoUrl,
      canEdit,
    };
  });
