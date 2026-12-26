import type { Loose } from "./db-loose";

/**
 * Client photo downloads (studio request, 26 Dec): may a client save the full-resolution originals
 * from their portal?
 *
 * Two conditions, both required:
 *  1. The studio hasn't switched it off (Settings → Preferences → "Client photo downloads"). The
 *     switch lives in the workspace OWNER's profile preferences, like portal branding, and a
 *     profile that never touched it counts as on.
 *  2. Delivery goes through the Cloudflare media Worker. B2 → Cloudflare transfer is free (the
 *     Bandwidth Alliance); a direct signed B2 URL is billed egress once past the free allowance.
 *     A deployment without the Worker configured refuses downloads rather than paying for them.
 */

/** Pure: the switch's value from a preferences object. Missing or malformed means on. */
export function downloadsSwitchOn(preferences: unknown): boolean {
  if (!preferences || typeof preferences !== "object") return true;
  return (preferences as { client_downloads?: unknown }).client_downloads !== false;
}

/** The workspace owner's saved preferences, or null when there's no owner row. */
async function ownerPreferences(admin: Loose, orgId: string): Promise<unknown> {
  // limit(1), not maybeSingle(): nothing stops a workspace having two owner rows.
  const { data: owners } = await admin
    .from("organization_members")
    .select("user_id")
    .eq("organization_id", orgId)
    .eq("role", "owner")
    .limit(1);
  const ownerId: string | null = owners?.[0]?.user_id ?? null;
  if (!ownerId) return null;
  const { data: profile } = await admin
    .from("profiles")
    .select("preferences")
    .eq("id", ownerId)
    .maybeSingle();
  return profile?.preferences ?? null;
}

/** Whether originals reach the browser through the Worker (zero egress). */
export async function downloadsAreZeroEgress(): Promise<boolean> {
  const { getStorageProvider } = await import("../storage/storage.service");
  const provider = await getStorageProvider();
  return provider.deliversViaCdn?.() === true;
}

/**
 * Both conditions above. Callers pass an organization they have already proven access to (the
 * PIN-unlocked project's, or the signed-in client's), never one taken from the request.
 */
export async function clientDownloadsEnabled(
  admin: Loose,
  orgId: string | null | undefined,
): Promise<boolean> {
  if (!orgId) return false;
  const [prefs, zeroEgress] = await Promise.all([
    ownerPreferences(admin, orgId),
    downloadsAreZeroEgress(),
  ]);
  if (!zeroEgress) {
    console.warn(
      "[downloads] client downloads are off: the media Worker isn't configured " +
        "(CLOUDFLARE_CDN_URL + MEDIA_TOKEN_SECRET), and direct B2 links would be billed egress.",
    );
    return false;
  }
  return downloadsSwitchOn(prefs);
}
