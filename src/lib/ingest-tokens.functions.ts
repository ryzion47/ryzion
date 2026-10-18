import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * Studio-side management of camera ingest tokens ("Connect a camera" on an album).
 *
 * A token lets a camera bridge upload into ONE album without a login — see
 * src/lib/storage/ingest.server.ts. Creating and revoking are staff-only; the plaintext token
 * is returned exactly once, at creation, and only its hash is stored.
 */

/** Upper bound on live (unrevoked, unexpired) tokens per album — one per camera is typical. */
const MAX_ACTIVE_TOKENS_PER_ALBUM = 10;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = any;

async function callerOrg(userId: string): Promise<{ admin: AnyClient; organizationId: string }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as AnyClient;
  const { data: profile } = await admin
    .from("profiles")
    .select("current_organization_id")
    .eq("id", userId)
    .maybeSingle();
  const organizationId = profile?.current_organization_id as string | undefined;
  if (!organizationId) throw new Error("No active organization found.");
  return { admin, organizationId };
}

async function assertAlbumInOrg(admin: AnyClient, albumId: string, organizationId: string) {
  const { data: album } = await admin
    .from("gallery_albums")
    .select("id")
    .eq("id", albumId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (!album) throw new Error("Album not found.");
}

const TOKEN_COLUMNS =
  "id, label, token_prefix, expires_at, revoked_at, last_used_at, upload_count, created_at";

export const createIngestToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        albumId: z.string().uuid(),
        label: z.string().trim().min(1).max(60).default("Camera"),
        // An event is hours, not weeks. Default covers a two-day wedding; cap is two weeks.
        validHours: z
          .number()
          .int()
          .min(1)
          .max(24 * 14)
          .default(48),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(userId, "connect a camera");

    const { admin, organizationId } = await callerOrg(userId);
    await assertAlbumInOrg(admin, data.albumId, organizationId);

    // Live camera upload ships alongside AI face scan, on the same plans.
    const { orgHasFaceScan } = await import("./storage/upload-core.server");
    if (!(await orgHasFaceScan(organizationId))) {
      throw new Error(
        "Live camera upload is available on the Growth Plan. Upgrade under Studio → Settings → Plan & Billing.",
      );
    }

    const nowIso = new Date().toISOString();
    const { count: active } = await admin
      .from("gallery_ingest_tokens")
      .select("id", { count: "exact", head: true })
      .eq("album_id", data.albumId)
      .is("revoked_at", null)
      .gt("expires_at", nowIso);
    if ((active ?? 0) >= MAX_ACTIVE_TOKENS_PER_ALBUM) {
      throw new Error(
        `This album already has ${MAX_ACTIVE_TOKENS_PER_ALBUM} active camera tokens. Revoke one first.`,
      );
    }

    const { generateIngestToken } = await import("./storage/ingest.server");
    const { token, prefix, hash } = generateIngestToken();
    const expiresAt = new Date(Date.now() + data.validHours * 3600 * 1000).toISOString();

    const { data: row, error } = await admin
      .from("gallery_ingest_tokens")
      .insert({
        organization_id: organizationId,
        album_id: data.albumId,
        created_by: userId,
        label: data.label,
        token_prefix: prefix,
        token_hash: hash,
        expires_at: expiresAt,
      })
      .select(TOKEN_COLUMNS)
      .single();
    if (error) throw new Error(`Could not create the token: ${error.message}`);

    // The only time the plaintext leaves the server.
    return { ...row, token };
  });

export const listIngestTokens = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ albumId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { admin, organizationId } = await callerOrg(context.userId);
    const { data: rows, error } = await admin
      .from("gallery_ingest_tokens")
      .select(TOKEN_COLUMNS)
      .eq("album_id", data.albumId)
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (rows ?? []) as {
      id: string;
      label: string;
      token_prefix: string;
      expires_at: string;
      revoked_at: string | null;
      last_used_at: string | null;
      upload_count: number;
      created_at: string;
    }[];
  });

export const revokeIngestToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(userId, "disconnect a camera");

    const { admin, organizationId } = await callerOrg(userId);
    const { data: row, error } = await admin
      .from("gallery_ingest_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("organization_id", organizationId)
      .is("revoked_at", null)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { revoked: !!row };
  });
