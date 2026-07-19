import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * Phase 6+ — Storage delivery pipeline
 *
 * Every storage server fn goes through the `StorageProvider` abstraction
 * in `src/storage/`. Business logic never touches B2 directly.
 *
 * Endpoints:
 * - listStorageOverview   – dashboard read (RLS-scoped)
 * - issueSignedUrl        – short-TTL GET URL for a stored asset
 * - requestUploadUrl      – short-TTL PUT URL + reserves a metadata row
 * - finalizeUpload        – confirms upload, records size/etag, kicks pipeline
 * - deleteAsset           – deletes object + row + writes audit event
 * - enqueuePipeline       – existing derivative pipeline (thumb/webp/avif)
 * - retierAsset           – move between hot/warm/cold
 */

const uploadSchema = z.object({
  module: z.string().min(1).max(64),
  entity: z.string().min(1).max(64).optional(),
  entityId: z.string().uuid().optional(),
  filename: z.string().min(1).max(200),
  contentType: z.string().min(1).max(200),
  size: z.number().int().min(0).max(5_000_000_000).optional(),
});

export const listStorageOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const [buckets, assets, rules, jobs, usage] = await Promise.all([
      supabase.from("storage_buckets").select("*").order("tier"),
      supabase
        .from("storage_assets")
        .select(
          "id,original_name,bytes,tier,mime,avif_status,webp_status,thumb_status,last_accessed_at,bucket_id,path,derivatives,module,entity,entity_id,width,height,duration_seconds",
        )
        .order("bytes", { ascending: false })
        .limit(50),
      supabase.from("storage_tier_rules").select("*").eq("enabled", true),
      supabase
        .from("storage_pipeline_jobs")
        .select("id,asset_id,kind,status,updated_at")
        .order("updated_at", { ascending: false })
        .limit(20),
      supabase.from("storage_usage_by_org").select("*").maybeSingle(),
    ]);
    return {
      buckets: buckets.data ?? [],
      assets: assets.data ?? [],
      rules: rules.data ?? [],
      jobs: jobs.data ?? [],
      usage: usage.data ?? null,
    };
  });

export const requestUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => uploadSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // 1. Rate limit (uploads are the most abused surface).
    const { enforce, logSecurityEvent } = await import("./rate-limit.server");
    const hit = await enforce("upload", `user:${userId}`);
    if (!hit.allowed) {
      await logSecurityEvent({
        eventType: "rate_limit_exceeded",
        severity: "warn",
        userId,
        bucket: "upload",
        route: "storage/request-upload",
        detail: { retry_after: hit.retryAfter },
      });
      throw new Response(`Too many uploads. Try again in ${hit.retryAfter}s.`, {
        status: 429,
        headers: { "Retry-After": String(hit.retryAfter) },
      });
    }

    // 2. Resolve tenant.
    const { data: profile } = await supabase
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .maybeSingle();
    const organizationId = profile?.current_organization_id ?? null;
    if (!organizationId) {
      throw new Response("Organization not resolved", { status: 400 });
    }

    // 3. Build tenant-scoped object key.
    const { buildObjectKey } = await import("../storage/provider");
    const objectKey = buildObjectKey({
      tenantId: organizationId,
      module: data.module,
      entity: data.entity,
      entityId: data.entityId,
      filename: data.filename,
    });

    // 4. Sign PUT (15-minute cap enforced inside the provider).
    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();
    const signed = await provider.signPut(objectKey, data.contentType);

    // 5. Reserve the metadata row (pending status; finalized on confirm).
    const { data: asset, error } = await supabase
      .from("storage_assets")
      .insert({
        organization_id: organizationId,
        owner_id: userId,
        path: objectKey,
        original_name: data.filename,
        mime: data.contentType,
        bytes: data.size ?? 0,
        module: data.module,
        entity: data.entity ?? null,
        entity_id: data.entityId ?? null,
        tier: "hot",
        thumb_status: "pending",
        webp_status: "pending",
        avif_status: "pending",
      })
      .select("id")
      .single();
    if (error) throw new Response(`asset reserve failed: ${error.message}`, { status: 500 });

    const { logStorageAudit } = await import("./storage-audit.server");
    await logStorageAudit(supabase, {
      action: "signed_url",
      actorId: userId,
      organizationId,
      assetId: asset.id,
      objectKey,
      detail: { method: "PUT", provider: provider.id },
    });

    return {
      assetId: asset.id,
      objectKey,
      uploadUrl: signed.url,
      method: signed.method,
      expiresAt: signed.expiresAt,
      provider: provider.id,
    };
  });

export const finalizeUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        assetId: z.string().uuid(),
        width: z.number().int().positive().optional(),
        height: z.number().int().positive().optional(),
        durationSeconds: z.number().nonnegative().optional(),
        checksum: z.string().max(128).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: asset, error: fetchErr } = await supabase
      .from("storage_assets")
      .select("id, path, organization_id, module")
      .eq("id", data.assetId)
      .maybeSingle();
    if (fetchErr || !asset) throw new Response("Not found", { status: 404 });

    // Probe object to confirm the client actually uploaded and to capture etag/size.
    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();
    const head = await provider.head(asset.path);
    if (!head) {
      throw new Response(
        "Upload not confirmed at storage backend. The signed URL may have expired.",
        { status: 409 },
      );
    }

    const { data: updated, error: upErr } = await supabase
      .from("storage_assets")
      .update({
        bytes: head.size,
        mime: head.contentType ?? undefined,
        etag: head.etag ?? null,
        checksum: data.checksum ?? null,
        width: data.width ?? null,
        height: data.height ?? null,
        duration_seconds: data.durationSeconds ?? null,
        last_accessed_at: new Date().toISOString(),
      })
      .eq("id", asset.id)
      .select("id, bytes, etag, mime")
      .single();
    if (upErr) throw new Response(upErr.message, { status: 500 });

    // Kick derivative pipeline for images.
    if ((head.contentType ?? "").startsWith("image/")) {
      await supabase.rpc("enqueue_derivative_jobs", { _asset: asset.id });
    }

    const { logStorageAudit } = await import("./storage-audit.server");
    await logStorageAudit(supabase, {
      action: "upload",
      actorId: userId,
      organizationId: asset.organization_id,
      assetId: asset.id,
      objectKey: asset.path,
      bytes: head.size,
      detail: { provider: provider.id, module: asset.module },
    });

    return updated;
  });

export const issueSignedUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        assetId: z.string().uuid(),
        ttl: z.number().min(60).max(900).default(900),
        variant: z.enum(["original", "thumb", "webp", "avif"]).default("original"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { enforce, logSecurityEvent } = await import("./rate-limit.server");
    const hit = await enforce("signed_url", `user:${userId}`);
    if (!hit.allowed) {
      await logSecurityEvent({
        eventType: "rate_limit_exceeded",
        severity: "warn",
        userId,
        bucket: "signed_url",
        route: "storage/signed-url",
        detail: { retry_after: hit.retryAfter },
      });
      throw new Response(`Too many signed-URL requests. Try again in ${hit.retryAfter}s.`, {
        status: 429,
        headers: { "Retry-After": String(hit.retryAfter) },
      });
    }

    // RLS enforces tenant + ownership: this SELECT returns null for other tenants' assets.
    const { data: asset, error } = await supabase
      .from("storage_assets")
      .select("id,path,bucket_id,owner_id,organization_id,tier,derivatives")
      .eq("id", data.assetId)
      .maybeSingle();
    if (error || !asset) throw new Response("Not found", { status: 404 });

    await supabase
      .from("storage_assets")
      .update({ last_accessed_at: new Date().toISOString() })
      .eq("id", asset.id);

    const derivatives = (asset.derivatives ?? {}) as Record<string, string | undefined>;
    const objectPath =
      data.variant === "original" ? asset.path : (derivatives[data.variant] ?? asset.path);

    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();
    const signed = await provider.signGet(objectPath, data.ttl);

    const { logStorageAudit } = await import("./storage-audit.server");
    await logStorageAudit(supabase, {
      action: "signed_url",
      actorId: userId,
      organizationId: asset.organization_id,
      assetId: asset.id,
      objectKey: objectPath,
      detail: { method: "GET", variant: data.variant, provider: provider.id },
    });

    return {
      url: signed.url,
      expiresAt: signed.expiresAt,
      issuedBy: userId,
      variant: data.variant,
      provider: provider.id,
    };
  });

export const deleteAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ assetId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // RLS enforces the caller can only see rows in their own org.
    const { data: asset, error } = await supabase
      .from("storage_assets")
      .select("id, path, organization_id, bytes")
      .eq("id", data.assetId)
      .maybeSingle();
    if (error || !asset) throw new Response("Not found", { status: 404 });

    // Delete object first; if this fails we keep the row so we don't leak
    // orphan bytes at the storage provider.
    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();
    await provider.delete(asset.path);

    const { error: delErr } = await supabase.from("storage_assets").delete().eq("id", asset.id);
    if (delErr) throw new Response(delErr.message, { status: 500 });

    const { logStorageAudit } = await import("./storage-audit.server");
    await logStorageAudit(supabase, {
      action: "delete",
      actorId: userId,
      organizationId: asset.organization_id,
      assetId: asset.id,
      objectKey: asset.path,
      bytes: asset.bytes,
      detail: { provider: provider.id },
    });

    return { deleted: true };
  });

export const enqueuePipeline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ assetId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: jobs, error } = await supabase.rpc("enqueue_derivative_jobs", {
      _asset: data.assetId,
    });
    if (error) throw new Response(error.message, { status: 400 });

    const { data: asset } = await supabase
      .from("storage_assets")
      .select("path, organization_id")
      .eq("id", data.assetId)
      .maybeSingle();

    const { logStorageAudit } = await import("./storage-audit.server");
    await logStorageAudit(supabase, {
      action: "pipeline",
      actorId: userId,
      organizationId: asset?.organization_id ?? null,
      assetId: data.assetId,
      objectKey: asset?.path ?? null,
      detail: { queued: jobs?.length ?? 0 },
    });

    return { queued: jobs?.length ?? 0 };
  });

export const retierAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ assetId: z.string().uuid(), toTier: z.enum(["hot", "warm", "cold"]) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: updated, error } = await supabase
      .from("storage_assets")
      .update({ tier: data.toTier, updated_at: new Date().toISOString() })
      .eq("id", data.assetId)
      .select("id,tier,organization_id,path")
      .maybeSingle();
    if (error) throw new Response(error.message, { status: 400 });

    const { logStorageAudit } = await import("./storage-audit.server");
    await logStorageAudit(supabase, {
      action: "retier",
      actorId: userId,
      organizationId: updated?.organization_id ?? null,
      assetId: updated?.id ?? null,
      objectKey: updated?.path ?? null,
      detail: { toTier: data.toTier },
    });

    return updated;
  });
