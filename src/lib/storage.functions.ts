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
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { resolveUserPermissions } = await import("./permissions");
    const permissions = await resolveUserPermissions(userId);

    const { data: isSuperAdmin } = await admin.rpc("has_role", {
      _user_id: userId,
      _role: "superadmin",
    });

    // The caller's own organization. Everything below runs as service_role, which bypasses
    // RLS, so scoping here is the ONLY thing keeping one tenant's storage out of another's
    // page — the assets query used to have no filter at all and returned the 100 largest
    // assets across every organization, filenames and paths included, to any signed-in user.
    const { data: callerProfile } = await admin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .maybeSingle();
    const callerOrgId: string | null = callerProfile?.current_organization_id ?? null;

    const scopedAssets = admin
      .from("storage_assets")
      .select(
        "id,original_name,bytes,tier,mime,avif_status,webp_status,thumb_status,last_accessed_at,bucket_id,path,derivatives,module,entity,entity_id,width,height,duration_seconds,created_at,organization_id",
      )
      .order("bytes", { ascending: false })
      .limit(100);
    // Superadmins are the platform view and are meant to see everything. Everyone else is
    // pinned to their own org, and an org-less account sees nothing rather than everything.
    if (!isSuperAdmin) {
      scopedAssets.eq("organization_id", callerOrgId ?? "00000000-0000-0000-0000-000000000000");
    }

    const [buckets, assets, rules, jobs, usage] = await Promise.all([
      admin
        .from("storage_buckets")
        .select("id,code,name,provider,tier,region,price_per_gb_month,active")
        .order("tier"),
      scopedAssets,
      admin.from("storage_tier_rules").select("*").eq("enabled", true),
      admin
        .from("storage_pipeline_jobs")
        .select("id,asset_id,kind,status,updated_at")
        .order("updated_at", { ascending: false })
        .limit(20),
      // Same problem, quieter: this view has one row per organization and was read with
      // maybeSingle() and no filter, so it returned an arbitrary org's totals (or errored
      // once there was more than one). That is the "storage shows 10GB then corrects
      // itself" flicker.
      admin
        .from("storage_usage_by_org")
        .select(
          "organization_id,file_count,bytes_total,image_count,video_count,document_count,last_upload_at",
        )
        .eq("organization_id", callerOrgId ?? "00000000-0000-0000-0000-000000000000")
        .maybeSingle(),
    ]);

    let studioStorageList: Array<{
      organization_id: string;
      name: string;
      plan: string;
      allocated_gb: number;
      used_bytes: number;
      used_gb: number;
      asset_count: number;
      used_percent: number;
      users_count?: number;
      status?: string;
      last_upload_at?: string;
    }> = [];

    if (isSuperAdmin) {
      const [{ data: dbStudios }, { data: dbProfiles }, { data: allAssets }, { data: allOrgs }] =
        await Promise.all([
          admin.from("studios").select("*"),
          admin
            .from("profiles")
            .select("id, studio, current_organization_id, company_type, onboarded_at")
            .not("studio", "is", null),
          admin.from("storage_assets").select("id, organization_id, owner_id, bytes, created_at"),
          admin.from("organizations").select("id, plan"),
        ]);

      // The organization's actual plan. This used to read
      // profiles.recommended_plan, which was only ever onboarding's suggestion
      // and is no longer set at all — every new studio would have shown "STUDIO".
      const orgPlanMap = new Map<string, string>(
        (allOrgs || []).map((o: any) => [o.id, String(o.plan || "FREE").toUpperCase()]),
      );

      const orgMap = new Map<string, { bytes: number; count: number; lastUpload?: string }>();
      (allAssets || []).forEach((a: any) => {
        const key = a.organization_id || a.owner_id || "unassigned";
        const current = orgMap.get(key) || { bytes: 0, count: 0 };
        current.bytes += Number(a.bytes) || 0;
        current.count += 1;
        if (!current.lastUpload || a.created_at > current.lastUpload) {
          current.lastUpload = a.created_at;
        }
        orgMap.set(key, current);
      });

      const studioMap = new Map<string, any>();

      // 1. Include studios from studios table
      (dbStudios || []).forEach((s: any) => {
        const stats = orgMap.get(s.id) || { bytes: 0, count: 0 };
        const allocatedGb = Number(s.storage_gb) || 10;
        const allocatedBytes = allocatedGb * 1024 * 1024 * 1024;
        const usedGb = stats.bytes / (1024 * 1024 * 1024);
        const usedPercent =
          allocatedBytes > 0 ? Math.min(100, (stats.bytes / allocatedBytes) * 100) : 0;

        studioMap.set(s.name.toLowerCase(), {
          organization_id: s.id,
          name: s.name,
          plan: (s.plan || "STUDIO").toUpperCase(),
          allocated_gb: Number(allocatedGb.toFixed(1)),
          used_bytes: stats.bytes,
          used_gb: Number(usedGb.toFixed(3)),
          asset_count: stats.count,
          used_percent: Number(usedPercent.toFixed(1)),
          users_count: s.users_count || 1,
          status: s.status || "Active",
          last_upload_at: stats.lastUpload,
        });
      });

      // 2. Include onboarded profiles with studios
      (dbProfiles || []).forEach((p: any) => {
        const name = p.studio?.trim();
        if (!name) return;
        const key = p.current_organization_id || p.id;
        const stats = orgMap.get(p.current_organization_id) ||
          orgMap.get(p.id) || { bytes: 0, count: 0 };

        if (!studioMap.has(name.toLowerCase())) {
          const allocatedGb = 10;
          const allocatedBytes = allocatedGb * 1024 * 1024 * 1024;
          const usedGb = stats.bytes / (1024 * 1024 * 1024);
          const usedPercent =
            allocatedBytes > 0 ? Math.min(100, (stats.bytes / allocatedBytes) * 100) : 0;

          studioMap.set(name.toLowerCase(), {
            organization_id: key,
            name: name,
            plan: orgPlanMap.get(p.current_organization_id) || "FREE",
            allocated_gb: Number(allocatedGb.toFixed(1)),
            used_bytes: stats.bytes,
            used_gb: Number(usedGb.toFixed(3)),
            asset_count: stats.count,
            used_percent: Number(usedPercent.toFixed(1)),
            users_count: 1,
            status: "Active",
            last_upload_at: stats.lastUpload,
          });
        } else {
          const existing = studioMap.get(name.toLowerCase());
          if (stats.bytes > existing.used_bytes) {
            existing.used_bytes = stats.bytes;
            existing.used_gb = Number((stats.bytes / (1024 * 1024 * 1024)).toFixed(3));
            existing.asset_count = stats.count;
          }
        }
      });

      studioStorageList = Array.from(studioMap.values());
      // Sort by highest storage usage first
      studioStorageList.sort((a, b) => b.used_bytes - a.used_bytes);
    }

    // resolveUserPermissions always sets this (5 GB on trial); the fallback only
    // guards against an unexpected null and mirrors the free-trial cap.
    const maxStorageMb = permissions.maxStorageMb ?? 5120;
    const maxStorageBytes = maxStorageMb * 1024 * 1024;
    const allAssets = assets.data ?? [];
    const usedBytes = allAssets.reduce((sum: number, a: any) => sum + (Number(a.bytes) || 0), 0);
    const remainingBytes = Math.max(0, maxStorageBytes - usedBytes);
    const usedPercent =
      maxStorageBytes > 0 ? Math.min(100, (usedBytes / maxStorageBytes) * 100) : 100;

    return {
      isSuperAdmin: !!isSuperAdmin,
      studioStorageList,
      buckets: buckets.data ?? [],
      assets: allAssets,
      rules: rules.data ?? [],
      jobs: jobs.data ?? [],
      usage: usage.data ?? null,
      quota: {
        maxStorageMb,
        maxStorageBytes,
        usedBytes,
        remainingBytes,
        usedPercent: Number(usedPercent.toFixed(1)),
        isFull: usedBytes >= maxStorageBytes && maxStorageBytes > 0,
        isZeroPlan: maxStorageMb === 0,
      },
    };
  });

export const requestUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => uploadSchema.parse(d))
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

    // 2.5. Enforce organizational storage quota
    const { resolveUserPermissions } = await import("./permissions");
    const permissions = await resolveUserPermissions(userId);
    const maxBytes = permissions.maxStorageMb * 1024 * 1024;

    if (permissions.maxStorageMb === 0) {
      throw new Response(
        "NO_STORAGE_PLAN: No storage plan is currently active for your studio. Please add or upgrade a storage plan to upload media.",
        { status: 402 },
      );
    }

    const { data: usageRow } = await supabase
      .from("storage_usage_by_org")
      .select("bytes_total")
      .eq("organization_id", organizationId)
      .maybeSingle();

    const currentBytes = Number((usageRow as any)?.bytes_total ?? 0);
    const requestedBytes = data.size ?? 0;

    if (currentBytes + requestedBytes > maxBytes) {
      const usedMb = (currentBytes / (1024 * 1024)).toFixed(1);
      const limitMb = permissions.maxStorageMb;
      const neededMb = Math.ceil((currentBytes + requestedBytes - maxBytes) / (1024 * 1024));
      throw new Response(
        `QUOTA_EXCEEDED: Storage quota exceeded! Studio is using ${usedMb} MB of ${limitMb} MB limit. You need at least ${neededMb} MB more storage. Please upgrade your storage plan.`,
        { status: 402 },
      );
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
        album_id: data.entity === "album" ? (data.entityId ?? null) : null,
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
  .validator((d) =>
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
      .select("id, path, organization_id, module, album_id")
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

    // Validate server-side MIME type and extension to reject executable files (Task H-4)
    const detectedMime = (head.contentType ?? "").toLowerCase();
    const FORBIDDEN_MIMES = [
      "application/x-executable",
      "application/x-msdownload",
      "application/x-sh",
      "application/x-php",
      "text/x-php",
    ];
    if (
      FORBIDDEN_MIMES.includes(detectedMime) ||
      asset.path.endsWith(".exe") ||
      asset.path.endsWith(".php") ||
      asset.path.endsWith(".sh") ||
      asset.path.endsWith(".bat")
    ) {
      throw new Response("Invalid file type: Executable files are strictly forbidden.", {
        status: 400,
      });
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

    // Queue incremental face indexing for gallery-album images on Growth/Enterprise, so a guest
    // scanning the event QR finds a shot within seconds of it being taken. Plan-gated here so
    // lower tiers never incur GPU cost; enqueue_face_index_job additionally skips non-images and
    // assets not in an album, and dedupes open jobs. A failure here must never fail the upload —
    // the manual "Index now" backfill and the cron are the safety net (mirrors the derivative
    // kick being fire-and-forget).
    if ((head.contentType ?? "").startsWith("image/") && asset.album_id) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: org } = await (supabaseAdmin as any)
          .from("organizations")
          .select("plan")
          .eq("id", asset.organization_id)
          .maybeSingle();
        const plan = String(org?.plan ?? "starter").toUpperCase();
        if (plan === "GROWTH" || plan === "ENTERPRISE") {
          // enqueue_face_index_job ships with 20261017120000; types.ts is regenerated separately
          // (same reason the derivative worker casts its admin client to any).
          await (supabase as any).rpc("enqueue_face_index_job", { _asset: asset.id });
        }
      } catch (e) {
        console.warn("[finalizeUpload] face-index enqueue skipped:", e);
      }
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
  .validator((d) =>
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

    const { resolveVariantPath } = await import("../storage/provider");
    const objectPath = resolveVariantPath(asset.path, asset.derivatives, data.variant);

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
  .validator((d) => z.object({ assetId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(userId, "delete this file");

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
  .validator((d) => z.object({ assetId: z.string().uuid() }).parse(d))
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
  .validator((d) =>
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

export const getAlbumPhotos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { z } = await import("zod");

    // 1. Get client profile
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();

    if (!profile?.current_organization_id) {
      throw new Error("Client is not linked to a studio.");
    }

    // 2. Get client lead
    const { data: lead } = await (supabaseAdmin as any)
      .from("crm_leads")
      .select("id, is_album_submitted")
      .eq("client_user_id", userId)
      .maybeSingle();

    if (!lead) {
      throw new Error("No linked CRM lead found for this client.");
    }

    // 3. Get image assets scoped to THIS client's own project(s).
    //    Previously this returned every image in the studio's organization, so one couple could
    //    see every other couple's private gallery. Photos hang off project -> gallery_albums
    //    (project_id) -> storage_assets (album_id), and a project is linked to its lead
    //    (projects.lead_id, set at conversion + backfilled). Walk that chain; if this client
    //    has no linked project, return no photos rather than leak the whole org.
    let assets: { id: string; original_name: string | null; path: string; bytes: number }[] = [];
    const { data: clientProjects } = await supabaseAdmin
      .from("projects")
      .select("id")
      .eq("lead_id", lead.id);
    const projectIds = (clientProjects ?? []).map((p: { id: string }) => p.id);

    if (projectIds.length > 0) {
      const { data: albums } = await supabaseAdmin
        .from("gallery_albums")
        .select("id")
        .in("project_id", projectIds);
      const albumIds = (albums ?? []).map((a: { id: string }) => a.id);

      if (albumIds.length > 0) {
        const { data: scoped } = await supabaseAdmin
          .from("storage_assets")
          .select("id, original_name, path, bytes, mime, derivatives")
          .in("album_id", albumIds)
          .like("mime", "image/%");
        assets = scoped ?? [];
      }
    }

    // 4. Get current client selections
    const { data: selections } = await (supabaseAdmin as any)
      .from("client_album_selections")
      .select("photo_url, is_selected")
      .eq("client_user_id", userId);

    const selectionMap = new Map<string, boolean>();
    (selections ?? []).forEach((s: any) => {
      selectionMap.set(s.photo_url, s.is_selected);
    });

    // 5. Sign URLs for rendering.
    // Two URLs per photo: a small, CDN-downscaled THUMB for the gallery grid, and the full
    // ORIGINAL only for the lightbox / compare / download. The grid used to load every original
    // at full resolution, so a large album (10–15 GB) made the client's browser download and
    // decode gigabytes at once and froze their laptop. The thumb variant is a fraction of the
    // size and falls back to the original automatically while a derivative is still queued;
    // width= also tells the CDN media proxy to downscale even that fallback.
    const { resolveVariantPath, canInlineOriginal } = await import("../storage/provider");
    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();

    const photos = await Promise.all(
      (assets ?? []).map(async (asset: any) => {
        let photoUrl = "";
        let thumbUrl: string | null = null;
        let previewUrl: string | null = null;
        let hasThumb = false;
        const inlineable = canInlineOriginal(asset.mime, asset.bytes);
        try {
          const signed = await provider.signGet(asset.path, 900);
          photoUrl = signed.url;
        } catch {
          // Fallback or ignore — the tile just renders empty.
        }
        try {
          const thumbPath = resolveVariantPath(asset.path, asset.derivatives, "thumb");
          hasThumb = thumbPath !== asset.path;
          if (hasThumb) {
            // A real thumb derivative is already ~480px WebP — serve it untouched.
            thumbUrl = (await provider.signGet(thumbPath, 900)).url;
          } else if (inlineable) {
            // No derivative yet, but a small, resizable JPEG/PNG is safe to downscale on the fly.
            // 400 must stay on the media proxy's ALLOWED_WIDTHS allowlist.
            thumbUrl = (await provider.signGet(asset.path, 900, { width: 400 })).url;
          }
          // Otherwise leave thumbUrl null (big file or camera RAW): the UI shows a "Processing"
          // tile rather than downloading the full original, which is what froze the gallery.
        } catch {
          thumbUrl = null;
        }
        try {
          // Screen-sized preview for the lightbox / compare view. Prefer the pre-generated webp
          // derivative; else a safe on-the-fly downscale; else null (never the raw original).
          const webpPath = resolveVariantPath(asset.path, asset.derivatives, "webp");
          if (webpPath !== asset.path) {
            previewUrl = (await provider.signGet(webpPath, 900)).url;
          } else if (inlineable) {
            previewUrl = (await provider.signGet(asset.path, 900, { width: 1600 })).url;
          }
        } catch {
          previewUrl = null;
        }
        return {
          id: asset.id,
          path: asset.path,
          fileName: asset.original_name,
          photoUrl,
          // null = no safe thumbnail yet; the portal renders a placeholder instead of the original.
          thumbUrl,
          // Screen-sized preview for lightbox/compare; null when only a raw original exists.
          previewUrl,
          // Lets the client portal detect photos still missing a thumbnail and generate them in
          // the background on open, so a client's gallery becomes fast with zero manual steps.
          hasThumb,
          bytes: asset.bytes,
          isSelected: selectionMap.get(asset.path) ?? false,
        };
      }),
    );

    return {
      photos,
      leadId: lead.id,
      organizationId: profile.current_organization_id,
      isSubmitted: lead.is_album_submitted ?? false,
    };
  });

export const togglePhotoSelection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        photoPath: z.string(),
        fileName: z.string(),
        isSelected: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // 1. Get client profile
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();

    if (!profile?.current_organization_id) {
      throw new Error("Client is not linked to a studio.");
    }

    // 2. Get client lead
    const { data: lead } = await (supabaseAdmin as any)
      .from("crm_leads")
      .select("id")
      .eq("client_user_id", userId)
      .maybeSingle();

    if (!lead) {
      throw new Error("No linked CRM lead found for this client.");
    }

    // 3. Upsert selection
    const { error } = await (supabaseAdmin as any).from("client_album_selections").upsert(
      {
        organization_id: profile.current_organization_id,
        client_user_id: userId,
        lead_id: lead.id,
        photo_url: data.photoPath,
        file_name: data.fileName,
        is_selected: data.isSelected,
        selected_at: new Date().toISOString(),
      },
      {
        onConflict: "client_user_id,photo_url",
      },
    );

    if (error) throw new Error(`Failed to toggle selection: ${error.message}`);
    return { ok: true };
  });

export const submitAlbumSelection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // 1. Get client profile & lead
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .single();

    if (!profile?.current_organization_id) {
      throw new Error("Client is not linked to a studio.");
    }

    const { data: lead } = await (supabaseAdmin as any)
      .from("crm_leads")
      .select("id")
      .eq("client_user_id", userId)
      .maybeSingle();

    if (!lead) {
      throw new Error("No linked CRM lead found.");
    }

    // 2. Update lead selection status and update last activity
    const { error } = await (supabaseAdmin as any)
      .from("crm_leads")
      .update({
        is_album_submitted: true,
        last_activity_at: new Date().toISOString(),
      })
      .eq("id", lead.id);

    if (error) throw new Error(`Failed to submit selection: ${error.message}`);
    return { ok: true };
  });

/**
 * Drain a slice of the derivative queue on behalf of a signed-in user.
 *
 * The scheduled drain (`/api/public/process-derivatives`) is the steady-state worker, but a
 * schedule alone is not enough: Vercel's Hobby plan caps cron at once per day, so a studio
 * would upload a gallery and see full-size originals until tomorrow. Calling this right
 * after an upload finishes makes thumbnails appear immediately, on any plan, and leaves the
 * cron as the safety net for anything that failed or was uploaded by another path.
 *
 * It drains the shared queue rather than only the caller's own jobs. That is deliberate: the
 * work is identical to what the cron would do, the response carries nothing but counts, and
 * the worker only ever moves an asset's bytes between paths it already owns — so processing
 * a neighbour's job leaks nothing to the caller. Rate limited on the `upload` bucket so it
 * cannot be used as a compute tap.
 */
export const processDerivativesNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ limit: z.number().int().min(1).max(12).default(6) }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;

    const { enforce } = await import("./rate-limit.server");
    const hit = await enforce("upload", `derivatives:${userId}`);
    if (!hit.allowed) {
      // Not an error the UI should shout about — the cron will catch these up.
      return { claimed: 0, ready: 0, failed: 0, skipped: 0, rateLimited: true };
    }

    const { drainDerivativeQueue } = await import("./storage/derivatives.server");
    const result = await drainDerivativeQueue(data.limit);
    return { ...result, rateLimited: false };
  });

/**
 * Drain a slice of the face-index queue right after an upload, the same way
 * processDerivativesNow drains derivatives. The daily cron (/api/public/process-face-index) is
 * the steady-state worker, but on Vercel's Hobby plan cron fires once a day — so without this a
 * studio would upload an event and guests would find no faces until tomorrow. Calling it
 * fire-and-forget after a batch makes photos searchable within seconds on any plan, and the
 * cron mops up anything that failed or was uploaded by another path.
 *
 * Rate limited on the shared `upload` bucket so it cannot be used as a compute tap.
 */
export const processFaceIndexNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ limit: z.number().int().min(1).max(8).default(4) }).parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;

    const { enforce } = await import("./rate-limit.server");
    const hit = await enforce("upload", `faceindex:${userId}`);
    if (!hit.allowed) {
      return { claimed: 0, indexed: 0, faces: 0, failed: 0, skipped: 0, rateLimited: true };
    }

    const { drainFaceIndexQueue } = await import("./storage/face-index.server");
    const result = await drainFaceIndexQueue(data.limit);
    return { ...result, rateLimited: false };
  });
