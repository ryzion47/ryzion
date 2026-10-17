/**
 * Camera-to-cloud ingest — headless uploads into one gallery album, authorised by an ingest
 * token instead of a user session.
 *
 * Server-only. Backs the /api/public/ingest/* routes. The flow for a bridge (an FTP server the
 * camera pushes to, or a watch-folder uploader on a laptop) is, per photo:
 *
 *   1. POST /api/public/ingest/sign      { filename, contentType, size } → { assetId, uploadUrl }
 *   2. PUT  <uploadUrl>                  the bytes, straight to storage (never through us)
 *   3. POST /api/public/ingest/finalize  { assetId }                      → queues thumbs + faces
 *
 * and every few photos:
 *
 *   4. POST /api/public/ingest/process   drains a slice of the thumbnail and face-index queues so
 *                                        photos are guest-searchable within seconds, not at the
 *                                        next daily cron.
 *
 * Every call sends `Authorization: Bearer ryz_ing_…`. A token is scoped to one album, expires,
 * can be revoked, and stops working if the studio user who created it leaves the organization.
 * Uploads are owned by that user, so quota, audit and pipelines treat them like their own.
 */

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = any;

export const INGEST_TOKEN_PREFIX = "ryz_ing_";
/** How much of the token is stored in clear for display ("ryz_ing_Ab12Cd34…"). */
const DISPLAY_PREFIX_LENGTH = INGEST_TOKEN_PREFIX.length + 8;

export type IngestContext = {
  tokenId: string;
  organizationId: string;
  albumId: string;
  createdBy: string;
};

export function hashIngestToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** A new random token. The plaintext is returned once and never stored. */
export function generateIngestToken(): { token: string; prefix: string; hash: string } {
  const token = `${INGEST_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { token, prefix: token.slice(0, DISPLAY_PREFIX_LENGTH), hash: hashIngestToken(token) };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

async function admin(): Promise<AnyClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as AnyClient;
}

/**
 * Turn the bearer token on a request into the album it may write to, or throw a 401/403.
 *
 * Errors are deliberately vague about *why* a token failed beyond "expired" / "revoked": a
 * caller holding a valid-looking token learns nothing about other studios or albums.
 */
export async function resolveIngestToken(request: Request): Promise<IngestContext> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
  if (!token.startsWith(INGEST_TOKEN_PREFIX)) {
    throw json({ error: "Missing or malformed ingest token." }, 401);
  }

  const db = await admin();
  const { data: row } = await db
    .from("gallery_ingest_tokens")
    .select("id, organization_id, album_id, created_by, expires_at, revoked_at")
    .eq("token_hash", hashIngestToken(token))
    .maybeSingle();

  if (!row) throw json({ error: "Invalid ingest token." }, 401);
  if (row.revoked_at) throw json({ error: "This ingest token has been revoked." }, 401);
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    throw json({ error: "This ingest token has expired." }, 401);
  }

  // A token outlives nothing it was granted by: if its creator has left the studio, or the
  // album has been deleted or moved, it stops working.
  const [{ data: stillMember }, { data: album }] = await Promise.all([
    db.rpc("is_org_member", { _user: row.created_by, _org: row.organization_id }),
    db
      .from("gallery_albums")
      .select("id")
      .eq("id", row.album_id)
      .eq("organization_id", row.organization_id)
      .maybeSingle(),
  ]);
  if (!stillMember || !album) {
    throw json({ error: "This ingest token is no longer valid for its album." }, 403);
  }

  return {
    tokenId: row.id,
    organizationId: row.organization_id,
    albumId: row.album_id,
    createdBy: row.created_by,
  };
}

// Camera RAW often arrives as application/octet-stream, so for those we go by extension. The
// derivative worker extracts the embedded JPEG preview from RAW, so they get thumbnails too.
const IMAGE_EXT =
  /\.(jpe?g|png|webp|heic|heif|tiff?|cr2|cr3|nef|nrw|arw|sr2|srf|raf|orf|rw2|pef|dng|srw|x3f|3fr|iiq)$/i;

export function isAcceptedImage(filename: string, contentType: string): boolean {
  const ct = contentType.toLowerCase();
  if (ct.startsWith("image/")) return true;
  return ct === "application/octet-stream" && IMAGE_EXT.test(filename);
}

export const signInputSchema = z.object({
  filename: z.string().min(1).max(200),
  contentType: z.string().min(1).max(200),
  size: z.number().int().min(1).max(5_000_000_000),
});

/** Step 1: reserve an asset row in the token's album and return a presigned PUT URL. */
export async function signIngestUpload(ctx: IngestContext, input: z.infer<typeof signInputSchema>) {
  const { enforce } = await import("../rate-limit.server");
  const hit = await enforce("upload", `ingest:${ctx.tokenId}`);
  if (!hit.allowed) {
    throw json({ error: "Too many uploads.", retryAfter: hit.retryAfter }, 429);
  }

  // Camera ingest is for event photos. Anything else goes through the normal app upload.
  if (!isAcceptedImage(input.filename, input.contentType)) {
    throw json({ error: "Only photos can be uploaded with an ingest token." }, 415);
  }

  const db = await admin();
  const { assertUploadQuota } = await import("./upload-core.server");
  await assertUploadQuota(db, ctx.createdBy, ctx.organizationId, input.size);

  // Two photographers' cameras both name their files IMG_0001.JPG. The object key is built from
  // the filename, so without a unique prefix the second camera would overwrite the first's
  // photo. original_name keeps the camera's own name for display and download.
  const { buildObjectKey } = await import("../../storage/provider");
  const objectKey = buildObjectKey({
    tenantId: ctx.organizationId,
    module: "gallery",
    entity: "album",
    entityId: ctx.albumId,
    filename: `${randomUUID().slice(0, 8)}_${input.filename}`,
  });

  const { getStorageProvider } = await import("../../storage/storage.service");
  const provider = await getStorageProvider();
  const signed = await provider.signPut(objectKey, input.contentType);

  const { data: asset, error } = await db
    .from("storage_assets")
    .insert({
      organization_id: ctx.organizationId,
      owner_id: ctx.createdBy,
      path: objectKey,
      original_name: input.filename,
      mime: input.contentType,
      bytes: input.size,
      module: "gallery",
      entity: "album",
      entity_id: ctx.albumId,
      album_id: ctx.albumId,
      tier: "hot",
      thumb_status: "pending",
      webp_status: "pending",
      avif_status: "pending",
    })
    .select("id")
    .single();
  if (error) throw json({ error: `Could not reserve the upload: ${error.message}` }, 500);

  const { logStorageAudit } = await import("../storage-audit.server");
  await logStorageAudit(db, {
    action: "signed_url",
    actorId: ctx.createdBy,
    organizationId: ctx.organizationId,
    assetId: asset.id,
    objectKey,
    detail: { method: "PUT", provider: provider.id, via: "ingest_token", tokenId: ctx.tokenId },
  });

  return {
    assetId: asset.id as string,
    uploadUrl: signed.url,
    method: signed.method,
    expiresAt: signed.expiresAt,
    // The PUT must carry the same content-type the URL was signed for.
    headers: { "content-type": input.contentType },
  };
}

export const finalizeInputSchema = z.object({
  assetId: z.string().uuid(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  checksum: z.string().max(128).optional(),
});

/** Step 3: confirm the bytes landed, record them, and queue thumbnails + face indexing. */
export async function finalizeIngestUpload(
  ctx: IngestContext,
  input: z.infer<typeof finalizeInputSchema>,
) {
  const db = await admin();

  // Scoped to the token's own album and studio, so a token cannot finalize (and so trigger
  // pipelines on) any asset it did not create.
  const { data: asset } = await db
    .from("storage_assets")
    .select("id, path, organization_id, album_id")
    .eq("id", input.assetId)
    .eq("album_id", ctx.albumId)
    .eq("organization_id", ctx.organizationId)
    .maybeSingle();
  if (!asset) throw json({ error: "Upload not found for this token." }, 404);

  const { getStorageProvider } = await import("../../storage/storage.service");
  const provider = await getStorageProvider();
  const head = await provider.head(asset.path);
  if (!head) {
    throw json(
      { error: "Upload not confirmed at storage backend. The signed URL may have expired." },
      409,
    );
  }

  const { assertNotExecutable, queueUploadPipelines } = await import("./upload-core.server");
  assertNotExecutable(head.contentType, asset.path);

  const { error: upErr } = await db
    .from("storage_assets")
    .update({
      bytes: head.size,
      mime: head.contentType ?? undefined,
      etag: head.etag ?? null,
      checksum: input.checksum ?? null,
      width: input.width ?? null,
      height: input.height ?? null,
      last_accessed_at: new Date().toISOString(),
    })
    .eq("id", asset.id);
  if (upErr) throw json({ error: upErr.message }, 500);

  await queueUploadPipelines(db, asset, head.contentType);
  await db.rpc("bump_ingest_token_usage", { _token: ctx.tokenId });

  const { logStorageAudit } = await import("../storage-audit.server");
  await logStorageAudit(db, {
    action: "upload",
    actorId: ctx.createdBy,
    organizationId: ctx.organizationId,
    assetId: asset.id,
    objectKey: asset.path,
    bytes: head.size,
    detail: { provider: provider.id, module: "gallery", via: "ingest_token", tokenId: ctx.tokenId },
  });

  return { assetId: asset.id as string, bytes: head.size, mime: head.contentType ?? null };
}

/**
 * Step 4: drain a small slice of the thumbnail and face-index queues.
 *
 * Like processDerivativesNow, this works the shared queue rather than only this token's jobs:
 * the work is exactly what the cron would do and the response carries only counts. It is rate
 * limited per token so it cannot be used as a compute tap. Limits are small to stay well inside
 * the function time limit (the face batch makes one GPU round-trip).
 */
export async function drainForIngest(ctx: IngestContext) {
  const { enforce } = await import("../rate-limit.server");
  const hit = await enforce("upload", `ingest-drain:${ctx.tokenId}`);
  if (!hit.allowed) return { rateLimited: true, derivatives: null, faces: null };

  const [{ drainDerivativeQueue }, { drainFaceIndexQueue }] = await Promise.all([
    import("./derivatives.server"),
    import("./face-index.server"),
  ]);
  const derivatives = await drainDerivativeQueue(4);
  const faces = await drainFaceIndexQueue(4);
  return { rateLimited: false, derivatives, faces };
}

/**
 * Shared wrapper for the ingest routes: authenticate, parse the JSON body, run the step, and
 * turn every failure into a JSON error with the right status. Failures from the shared upload
 * core are thrown as text Responses (that is what the browser path expects); a bridge gets them
 * as `{ error }` like everything else here.
 */
export async function handleIngest<S extends z.ZodTypeAny, R>(
  request: Request,
  schema: S | null,
  step: (ctx: IngestContext, input: z.infer<S>) => Promise<R>,
): Promise<Response> {
  try {
    const ctx = await resolveIngestToken(request);
    let input: z.infer<S> = undefined as z.infer<S>;
    if (schema) {
      const body = await request.json().catch(() => null);
      const parsed = schema.safeParse(body);
      if (!parsed.success) {
        return json({ error: "Invalid request body.", issues: parsed.error.issues }, 400);
      }
      input = parsed.data;
    }
    return json(await step(ctx, input));
  } catch (e: unknown) {
    if (e instanceof Response) {
      if ((e.headers.get("content-type") ?? "").includes("application/json")) return e;
      return json({ error: await e.text() }, e.status);
    }
    console.error("[ingest] unexpected error:", e);
    return json({ error: "Ingest failed. Please retry." }, 500);
  }
}
