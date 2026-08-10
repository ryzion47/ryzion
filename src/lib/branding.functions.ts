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
 * Logos live in Backblaze alongside gallery photos, not in Supabase storage.
 *
 * They used to be uploaded to the public `ryzion-media` Supabase bucket and stored as a
 * permanent public URL. That split media across two providers for no reason, and the bucket's
 * policies are permissive enough that the URL had to be validated by string prefix. B2 is
 * already where every photo lives, it is private, and reads now go through the media Worker
 * with free egress — so the logo gets the same treatment as everything else.
 *
 * `organizations.logo_url` therefore holds an OBJECT KEY, not a URL. Rows written before this
 * change still hold an `https://…supabase.co/…` URL and are passed through untouched, so no
 * backfill is needed and an old logo keeps rendering until it is replaced.
 */

/** Folder inside the bucket. Logos are grouped per organization beneath it. */
export const LOGO_FOLDER = "branding";

/**
 * Image types accepted for a logo. Deliberately excludes SVG: it can carry script, and it
 * would be rendered into a client portal that other people's customers visit.
 */
export const ALLOWED_LOGO_MIME = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/avif",
  "image/gif",
] as const;

/** 2 MB. A logo larger than this is a mistake, not a requirement. */
export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

/** The org-scoped prefix a logo must live under. Shared by the uploader and the check. */
export function logoPathPrefix(orgId: string): string {
  return `tenant/${orgId}/${LOGO_FOLDER}/`;
}

/** True for values written before logos moved to B2. */
function isLegacySupabaseUrl(value: string): boolean {
  return value.startsWith("http://") || value.startsWith("https://");
}

/**
 * A logo key must sit under this organization's own branding prefix.
 *
 * Without it, an owner could point their portal at another studio's object — the read path
 * signs whatever key is stored, so this check is the only thing scoping it.
 */
function assertOwnLogoKey(key: string, orgId: string) {
  const prefix = logoPathPrefix(orgId);
  if (!key.startsWith(prefix) || key.includes("..")) {
    throw new Response("Logo must be a file uploaded to this workspace's own folder", {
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
  .validator((d: unknown) => z.object({ logoKey: z.string().max(1024).nullable() }).parse(d))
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

    if (data.logoKey) {
      assertOwnLogoKey(data.logoKey, orgId);
    }

    const { data: row, error } = await admin
      .from("organizations")
      .update({ logo_url: data.logoKey })
      .eq("id", orgId)
      .select("id,name,logo_url")
      .single();
    if (error) throw new Response(error.message, { status: 400 });
    return { name: row.name as string, logoKey: (row.logo_url ?? null) as string | null };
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

  const stored = brandingOn ? ((org.logo_url ?? null) as string | null) : null;
  return { name: (org.name ?? "") as string, logoUrl: await toLogoUrl(stored) };
}

/**
 * Turn what is stored into something a browser can load.
 *
 * A B2 object key is signed on every read — through the media Worker when the CDN is
 * configured, direct from B2 otherwise. Legacy Supabase URLs are already public and are
 * returned unchanged, so logos uploaded before the move keep working without a backfill.
 * A signing failure yields null rather than throwing: a missing logo is a cosmetic problem
 * and must not take down the client portal that renders it.
 */
export async function toLogoUrl(stored: string | null): Promise<string | null> {
  if (!stored) return null;
  if (isLegacySupabaseUrl(stored)) return stored;
  try {
    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();
    return (await provider.signGet(stored, 900)).url;
  } catch {
    return null;
  }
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
    // The owner sees their own logo even with the client-facing toggle off, so re-read the
    // raw value for them specifically rather than the toggle-filtered one.
    const { data: raw } = canEdit
      ? await admin.from("organizations").select("logo_url").eq("id", orgId).maybeSingle()
      : { data: null };

    return {
      organizationId: orgId,
      name: branding.name,
      // The owner still needs to see the logo they are editing even with the client-facing
      // toggle off, so the toggle suppresses it for everyone except the owner.
      logoUrl: canEdit
        ? await toLogoUrl((raw?.logo_url ?? null) as string | null)
        : branding.logoUrl,
      canEdit,
    };
  });

/**
 * Signed PUT for a new logo, straight to Backblaze.
 *
 * Owner-only, same check as updateOrganizationLogo — because unlike the old Supabase bucket
 * (whose policies let any authenticated user write anywhere in it), this returns a URL that
 * writes into a specific organization's folder. The key is built here from the caller's own
 * organization and never taken from the request, so it cannot be aimed at another studio.
 */
export const requestLogoUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        contentType: z.enum(ALLOWED_LOGO_MIME),
        size: z.number().int().positive().max(MAX_LOGO_BYTES),
      })
      .parse(d),
  )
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

    const ext = data.contentType.split("/")[1].replace("jpeg", "jpg");
    // Timestamped so replacing a logo is a new object: the old URL may still be cached at the
    // edge for up to a day, and reusing the key would serve the previous image until it aged out.
    const key = `${logoPathPrefix(orgId)}logo-${Date.now()}.${ext}`;

    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();
    const signed = await provider.signPut(key, data.contentType, 900);

    return { uploadUrl: signed.url, key, contentType: data.contentType };
  });
