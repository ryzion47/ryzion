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

/** Rows per catalog page on the Storage page. */
export const STORAGE_PAGE_SIZE = 100;

const STORAGE_ASSET_COLUMNS =
  "id,original_name,bytes,tier,mime,avif_status,webp_status,thumb_status,last_accessed_at,bucket_id,path,derivatives,module,entity,entity_id,width,height,duration_seconds,created_at,organization_id";

/**
 * One page of storage assets, largest first, with an exact total count.
 *
 * `orgId: null` is the superadmin platform view (every org). Everyone else is pinned to their own
 * org; an org-less caller gets the all-zeros UUID and so sees nothing rather than everything. This
 * runs as service_role, so this filter is the only thing keeping tenants apart.
 */
function storageAssetsPageQuery(
  admin: any,
  opts: { orgId: string | null | undefined; offset: number; limit: number },
) {
  const q = admin
    .from("storage_assets")
    .select(STORAGE_ASSET_COLUMNS, { count: "exact" })
    .order("bytes", { ascending: false })
    .order("id", { ascending: true })
    .range(opts.offset, opts.offset + opts.limit - 1);
  if (opts.orgId !== null) {
    q.eq("organization_id", opts.orgId ?? "00000000-0000-0000-0000-000000000000");
  }
  return q;
}

/** The next page of the Storage page's catalog ("Load more"). */
export const listStorageAssetsPage = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        offset: z.number().int().min(0).max(1_000_000),
        limit: z.number().int().min(1).max(STORAGE_PAGE_SIZE).default(STORAGE_PAGE_SIZE),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const [{ data: isSuperAdmin }, { data: callerProfile }] = await Promise.all([
      admin.rpc("has_role", { _user_id: userId, _role: "superadmin" }),
      admin.from("profiles").select("current_organization_id").eq("id", userId).maybeSingle(),
    ]);
    const callerOrgId: string | null = callerProfile?.current_organization_id ?? null;

    const {
      data: rows,
      count,
      error,
    } = await storageAssetsPageQuery(admin, {
      orgId: isSuperAdmin ? null : callerOrgId,
      offset: data.offset,
      limit: data.limit,
    });
    if (error) throw new Error("Couldn't load more files. Try again.");
    return { assets: rows ?? [], total: count ?? null };
  });

/**
 * The dashboard's storage tile and AI Copilot bar: the studio's exact usage, its allocation and
 * the bytes stored at the end of each of the given months. Replaces a browser read of every asset
 * row, which PostgREST capped at 1,000 rows.
 */
export const getStorageSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z.object({ monthEnds: z.array(z.number().int().positive()).max(24) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    // Studio staff and owners only: a client account belongs to the studio's org too.
    const { assertNotClientRole } = await import("./staff-guard.server");
    await assertNotClientRole(userId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: profile } = await admin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .maybeSingle();
    const orgId: string | null = profile?.current_organization_id ?? null;
    if (!orgId) return { usedBytes: 0, fileCount: 0, allocatedBytes: 0, series: [] as number[] };

    const { resolveUserPermissions } = await import("./permissions");
    const [{ data: usage }, permissions] = await Promise.all([
      admin
        .from("storage_usage_by_org")
        .select("file_count, bytes_total")
        .eq("organization_id", orgId)
        .maybeSingle(),
      resolveUserPermissions(userId),
    ]);
    const usedBytes = Number(usage?.bytes_total ?? 0);
    const fileCount = Number(usage?.file_count ?? 0);
    const allocatedBytes = (permissions.maxStorageMb ?? 5120) * 1024 * 1024;

    // Files created since the earliest month end, paged past the 1,000-row cap.
    const ends = [...data.monthEnds].sort((a, b) => a - b);
    const recent: Array<{ bytes: number | null; created_at: string | null }> = [];
    if (ends.length && fileCount > 0) {
      const sinceIso = new Date(ends[0]).toISOString();
      const PAGE = 1000;
      for (let from = 0; from < 100_000; from += PAGE) {
        const { data: rows, error } = await admin
          .from("storage_assets")
          .select("bytes, created_at")
          .eq("organization_id", orgId)
          .gte("created_at", sinceIso)
          .order("id", { ascending: true })
          .range(from, from + PAGE - 1);
        if (error) break;
        recent.push(...(rows ?? []));
        if (!rows || rows.length < PAGE) break;
      }
    }
    const { storageSeriesAt } = await import("./storage-summary");
    return {
      usedBytes,
      fileCount,
      allocatedBytes,
      series: storageSeriesAt(usedBytes, recent, data.monthEnds),
    };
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

    // First page of the catalog only. Totals come from storage_usage_by_org below, never from
    // these rows: summing a 100-row page made a 16 GB studio read "5.5 GB across 100 files".
    const scopedAssets = storageAssetsPageQuery(admin, {
      orgId: isSuperAdmin ? null : callerOrgId,
      offset: 0,
      limit: STORAGE_PAGE_SIZE,
    });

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
      // One row per organization — the tenant of record, the same set the console dashboard
      // counts. This merged `studios` rows (some belong to organizations that no longer exist)
      // with profile studio names keyed by name, so the page showed 42 "studios" against 29
      // organizations, and gave each one a flat 10 GB (QA 31 Dec, ISSUE-095).
      const { orgStorageAllowanceMb } = await import("./permissions");
      const [
        { data: allOrgs },
        { data: dbStudios },
        { data: allUsage },
        { data: dbPlans },
        { data: members },
      ] = await Promise.all([
        admin.from("organizations").select("id, name, plan, status, settings, trial_ends_at"),
        admin.from("studios").select("*"),
        admin
          .from("storage_usage_by_org")
          .select("organization_id, file_count, bytes_total, last_upload_at"),
        admin.from("plans").select("code, max_storage_mb"),
        admin.from("organization_members").select("organization_id, role").neq("role", "client"),
      ]);

      const studioById = new Map<string, any>((dbStudios || []).map((st: any) => [st.id, st]));
      const usageById = new Map<string, any>(
        (allUsage || []).map((u: any) => [u.organization_id, u]),
      );
      const planMaxMb = new Map<string, number | null>(
        (dbPlans || []).map((pl: any) => [String(pl.code).toUpperCase(), pl.max_storage_mb]),
      );
      const teamSize = new Map<string, number>();
      (members || []).forEach((m: any) =>
        teamSize.set(m.organization_id, (teamSize.get(m.organization_id) ?? 0) + 1),
      );

      studioStorageList = (allOrgs || []).map((o: any) => {
        const plan = String(o.plan || "FREE").toUpperCase();
        const studioRow = studioById.get(o.id);
        const usage = usageById.get(o.id);
        const usedBytes = Number(usage?.bytes_total) || 0;
        const allocatedMb = orgStorageAllowanceMb({
          plan,
          isPaid: o.settings?.is_paid === true,
          trialEndsAt: o.trial_ends_at ?? null,
          studioStorageGb: studioRow?.storage_gb,
          storageExpiresAt: studioRow?.storage_expires_at,
          dbPlanMaxStorageMb: planMaxMb.get(plan),
        });
        const allocatedBytes = allocatedMb * 1024 * 1024;
        const usedPercent =
          allocatedBytes > 0 ? Math.min(100, (usedBytes / allocatedBytes) * 100) : 0;
        return {
          organization_id: o.id,
          name: o.name || "Unnamed studio",
          plan,
          allocated_gb: Number((allocatedMb / 1024).toFixed(1)),
          used_bytes: usedBytes,
          used_gb: Number((usedBytes / (1024 * 1024 * 1024)).toFixed(3)),
          asset_count: Number(usage?.file_count) || 0,
          used_percent: Number(usedPercent.toFixed(1)),
          users_count: Math.max(1, teamSize.get(o.id) ?? 0),
          status: studioRow?.status || o.status || "Active",
          last_upload_at: usage?.last_upload_at ?? undefined,
        };
      });
      // Highest usage first
      studioStorageList.sort((a, b) => b.used_bytes - a.used_bytes);
    }

    // resolveUserPermissions always sets this (5 GB on trial); the fallback only
    // guards against an unexpected null and mirrors the free-trial cap.
    const maxStorageMb = permissions.maxStorageMb ?? 5120;
    const maxStorageBytes = maxStorageMb * 1024 * 1024;
    const allAssets = assets.data ?? [];
    // The studio's whole usage, from the per-org rollup (the same figure the upload quota
    // check uses). Superadmins have no studio usage row; their page shows the platform list.
    const usedBytes = Number(usage.data?.bytes_total ?? 0);
    const fileCount = Number(usage.data?.file_count ?? 0);
    const remainingBytes = Math.max(0, maxStorageBytes - usedBytes);
    const usedPercent =
      maxStorageBytes > 0 ? Math.min(100, (usedBytes / maxStorageBytes) * 100) : 100;

    return {
      isSuperAdmin: !!isSuperAdmin,
      studioStorageList,
      buckets: buckets.data ?? [],
      assets: allAssets,
      // Total catalog size for "Load more" (exact count from the same scoped query).
      assetTotal: assets.count ?? allAssets.length,
      rules: rules.data ?? [],
      jobs: jobs.data ?? [],
      usage: usage.data ?? null,
      quota: {
        maxStorageMb,
        maxStorageBytes,
        usedBytes,
        fileCount,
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
    const { userId } = context;
    // Reads and writes below use the service role, scoped to the active identity. storage_assets
    // RLS is owner_id = auth.uid(), and under superadmin impersonation the request's RLS client is
    // the superadmin while userId is the studio, so the reserve insert was refused and no upload
    // could start (2 Jan 2027). The row's owner is always userId and its organization that
    // identity's current one, so a caller can still only upload into its own studio. Usage is the
    // whole organization's, as getStorageSummary shows it (the RLS view saw only the caller's files).
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");

    // 0. Photo folders and link covers take photos only. The browser filters too; this stops a
    // crafted request.
    if (data.module === "gallery" || data.module === "portal-cover") {
      const { isPhotoUpload } = await import("./photo-files");
      if (!isPhotoUpload(data.filename, data.contentType)) {
        throw new Error(
          `"${data.filename}" isn't a photo. Only image files can go in a photo folder.`,
        );
      }
    }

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
    const { data: profile } = await db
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

    const { data: usageRow } = await db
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
    const { data: asset, error } = await db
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
    await logStorageAudit(db, {
      action: "signed_url",
      actorId: userId,
      realActorId: context.realUserId,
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

/**
 * A fresh upload link for a photo already reserved by requestUploadUrl, when the first link
 * expired (15 minutes) before the browser could send the file — a slow connection, or a laptop
 * that went to sleep mid-upload. Re-signs the SAME object, so a retry never creates a second row
 * (that is what left blank "ghost" tiles behind). Only the uploader's own, unfinished reservation.
 */
export const renewUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ assetId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: asset } = await supabaseAdmin
      .from("storage_assets")
      .select("id,path,mime,etag,owner_id")
      .eq("id", data.assetId)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!asset) throw new Response("Not found", { status: 404 });
    if (asset.etag) throw new Response("This upload is already complete", { status: 409 });

    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();
    const signed = await provider.signPut(asset.path, asset.mime ?? "application/octet-stream");
    return { uploadUrl: signed.url, expiresAt: signed.expiresAt };
  });

/**
 * Drop a reservation whose upload gave up, so it doesn't sit in the gallery as a blank tile.
 * Only the uploader's own row, and only while unfinished (etag is set by finalizeUpload) — a
 * finished photo is never touched here.
 */
export const cancelUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ assetId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: asset } = await supabaseAdmin
      .from("storage_assets")
      .select("id,path,etag")
      .eq("id", data.assetId)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!asset || asset.etag) return { removed: false };

    // The object may hold a partial upload; removing a missing object is harmless.
    try {
      const { getStorageProvider } = await import("../storage/storage.service");
      await (await getStorageProvider()).delete(asset.path);
    } catch {
      /* the row still goes; an orphaned partial object is invisible and tiny */
    }
    const { error } = await supabaseAdmin
      .from("storage_assets")
      .delete()
      .eq("id", asset.id)
      .eq("owner_id", context.userId)
      .is("etag", null);
    return { removed: !error };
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
    const { userId } = context;
    // Service role, scoped to the active identity, as requestUploadUrl: under impersonation the
    // RLS client (the superadmin) couldn't see the studio's reservation, so every upload ended in
    // "Not found". Only the caller's own reservation is read, updated and queued.
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");

    const { data: asset, error: fetchErr } = await db
      .from("storage_assets")
      .select("id, path, organization_id, module")
      .eq("id", data.assetId)
      .eq("owner_id", userId)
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

    const { data: updated, error: upErr } = await db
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
      .eq("owner_id", userId)
      .select("id, bytes, etag, mime")
      .single();
    if (upErr) throw new Response(upErr.message, { status: 500 });

    // Kick derivative pipeline for images. The function refuses when the asset's owner isn't
    // auth.uid(), which under impersonation is the superadmin; with the service role auth.uid()
    // is null and that check doesn't apply, so ownership is checked above instead. Logged rather
    // than ignored: a photo with no jobs keeps its thumbnail "pending" until the backfill.
    if ((head.contentType ?? "").startsWith("image/")) {
      const { error: jobsErr } = await db.rpc("enqueue_derivative_jobs", { _asset: asset.id });
      if (jobsErr) console.warn("[finalizeUpload] derivative jobs not queued:", jobsErr.message);
    }

    const { logStorageAudit } = await import("./storage-audit.server");
    await logStorageAudit(db, {
      action: "upload",
      actorId: userId,
      realActorId: context.realUserId,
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
    const { userId } = context;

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

    // Service role, scoped to the active identity's own files: what storage_assets RLS allowed
    // (owner_id = auth.uid()), with the right identity. Under superadmin impersonation the RLS
    // client is the superadmin, so every Storage page "copy link" for the studio's files was "Not
    // found" (2 Jan 2027). The RLS 'admin' role used to be able to sign any asset by id; no longer.
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: asset, error } = await db
      .from("storage_assets")
      .select("id,path,bucket_id,owner_id,organization_id,tier,derivatives")
      .eq("id", data.assetId)
      .eq("owner_id", userId)
      .maybeSingle();
    if (error || !asset) throw new Response("Not found", { status: 404 });

    await db
      .from("storage_assets")
      .update({ last_accessed_at: new Date().toISOString() })
      .eq("id", asset.id)
      .eq("owner_id", userId);

    const { resolveVariantPath } = await import("../storage/provider");
    const objectPath = resolveVariantPath(asset.path, asset.derivatives, data.variant);

    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();
    const signed = await provider.signGet(objectPath, data.ttl);

    const { logStorageAudit } = await import("./storage-audit.server");
    await logStorageAudit(db, {
      action: "signed_url",
      actorId: userId,
      realActorId: context.realUserId,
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
    const { userId } = context;
    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(userId, "delete this file");

    // Service role, scoped to the active identity's own files (what storage_assets RLS allowed:
    // owner_id = auth.uid()), like the gallery's deleteAsset. No screen calls this today; through
    // the RLS client, under superadmin impersonation, it found nothing and said "Not found".
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: asset, error } = await db
      .from("storage_assets")
      .select("id, path, organization_id, bytes")
      .eq("id", data.assetId)
      .eq("owner_id", userId)
      .maybeSingle();
    if (error || !asset) throw new Response("Not found", { status: 404 });

    // Delete object first; if this fails we keep the row so we don't leak
    // orphan bytes at the storage provider.
    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();
    await provider.delete(asset.path);

    const { error: delErr } = await db
      .from("storage_assets")
      .delete()
      .eq("id", asset.id)
      .eq("owner_id", userId);
    if (delErr) throw new Response(delErr.message, { status: 500 });

    const { logStorageAudit } = await import("./storage-audit.server");
    await logStorageAudit(db, {
      action: "delete",
      actorId: userId,
      realActorId: context.realUserId,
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

/** One photo on the logged-in client's selection page: metadata only, no signed URLs. */
export type SelectionPhoto = {
  id: string;
  fileName: string | null;
  isSelected: boolean;
};

/**
 * The signed-in client's studio, their own CRM lead, and the gallery albums of the project(s)
 * linked to that lead. Every photo-selection fn starts here, so a client only ever sees, signs or
 * selects photos of their own event. Photos hang off project -> gallery_albums (project_id) ->
 * storage_assets (album_id), and a project is linked to its lead (projects.lead_id, set at
 * conversion + backfilled). A client with no linked project gets no albums, never the studio's
 * whole library (which is how one couple once saw every other couple's private gallery).
 */
async function clientSelectionScope(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("current_organization_id")
    .eq("id", userId)
    .single();
  if (!profile?.current_organization_id) {
    throw new Error("Client is not linked to a studio.");
  }

  // crm_leads.client_user_id / is_album_submitted aren't in the generated types yet.
  const { data: lead } = (await (supabaseAdmin as any)
    .from("crm_leads")
    .select("id, is_album_submitted")
    .eq("client_user_id", userId)
    .maybeSingle()) as { data: { id: string; is_album_submitted: boolean | null } | null };
  if (!lead) {
    throw new Error("No linked CRM lead found for this client.");
  }

  const { data: projects } = await supabaseAdmin
    .from("projects")
    .select("id")
    .eq("lead_id", lead.id);
  const projectIds = (projects ?? []).map((p) => p.id);
  const { data: albums } = projectIds.length
    ? await supabaseAdmin.from("gallery_albums").select("id,name").in("project_id", projectIds)
    : { data: [] as { id: string; name: string }[] };

  return {
    supabaseAdmin,
    organizationId: profile.current_organization_id,
    lead,
    albums: albums ?? [],
    albumIds: (albums ?? []).map((a) => a.id),
  };
}

/**
 * Every photo of the client's own event, for the selection page, with whether they've selected
 * it. Metadata only: a wedding has thousands of photos, and signing two URLs for each one up
 * front made the page slow. The page signs a screenful at a time, as the client scrolls, via
 * getSelectionPhotoUrls.
 */
export const getAlbumPhotos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    const scope = await clientSelectionScope(userId);
    const { supabaseAdmin, albumIds } = scope;
    const { selectAllPages } = await import("./storage/select-all");

    // Every photo, a page at a time: one select stops at 1000 rows, so a wedding with more photos
    // than that silently lost the rest. Stable order (created_at, then id) so no page skips or
    // repeats a row; the display order is set below.
    type Row = {
      id: string;
      album_id: string | null;
      original_name: string | null;
      path: string;
      created_at: string | null;
    };
    const readPhotos = () =>
      selectAllPages<Row>((from, to, withCount) =>
        supabaseAdmin
          .from("storage_assets")
          .select(
            "id,album_id,original_name,path,created_at",
            withCount ? { count: "exact" } : undefined,
          )
          .in("album_id", albumIds)
          .like("mime", "image/%")
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      );

    // The client's selections, keyed by the photo's storage path (photo_url has always held the
    // path, never a signed URL, so it's stable however the URLs are signed). Paged too: a client
    // can toggle more than 1000 photos. Read alongside the photos; neither needs the other.
    const readSelections = () =>
      selectAllPages<{ photo_url: string; is_selected: boolean }>((from, to, withCount) =>
        (supabaseAdmin as any)
          .from("client_album_selections")
          .select("photo_url, is_selected", withCount ? { count: "exact" } : undefined)
          .eq("client_user_id", userId)
          .order("id", { ascending: true })
          .range(from, to),
      );

    const [rows, selections] = await Promise.all([
      albumIds.length ? readPhotos() : Promise.resolve([] as Row[]),
      readSelections(),
    ]);
    const selected = new Map(selections.map((s) => [s.photo_url, s.is_selected]));

    // Folder by folder, camera file order inside each (DSC_0001, DSC_0002 …), not upload order.
    const { inFolderFileOrder } = await import("./storage/file-order");
    const photos: SelectionPhoto[] = inFolderFileOrder(rows, scope.albums).map((r) => ({
      id: r.id,
      fileName: r.original_name,
      isSelected: selected.get(r.path) ?? false,
    }));

    return {
      photos,
      leadId: scope.lead.id,
      organizationId: scope.organizationId,
      isSubmitted: scope.lead.is_album_submitted ?? false,
    };
  });

/**
 * Signed URLs for a screenful of the client's selection photos (at most 60), by asset id. Ids that
 * aren't photos of the client's own event are dropped, never signed.
 */
export const getSelectionPhotoUrls = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z.object({ assetIds: z.array(z.string().uuid()).min(1).max(60) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin, albumIds, organizationId } = await clientSelectionScope(context.userId);
    if (albumIds.length === 0) return { photos: [] };

    const [{ data: rows, error }, downloads] = await Promise.all([
      supabaseAdmin
        .from("storage_assets")
        .select("id,path,mime,bytes,derivatives")
        .in("id", data.assetIds)
        .in("album_id", albumIds)
        .like("mime", "image/%"),
      // The original (its "Download original" link) only when the studio allows client downloads
      // and they'd travel through the media Worker, the same rule as the PIN portal.
      import("./client-downloads.server").then((m) =>
        m.clientDownloadsEnabled(supabaseAdmin, organizationId),
      ),
    ]);
    if (error) throw new Error(error.message);

    const { inIdOrder } = await import("./storage/file-order");
    const { signClientPhotos } = await import("./storage/sign-client-photos");
    return {
      photos: await signClientPhotos(inIdOrder(data.assetIds, rows ?? []), {
        includeOriginal: downloads,
      }),
    };
  });

export const togglePhotoSelection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z.object({ assetId: z.string().uuid(), isSelected: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { supabaseAdmin, albumIds, lead, organizationId } = await clientSelectionScope(userId);

    // The photo must be one of the client's own event. The page sends only its id; the path and
    // file name come from the database, never from the request.
    const { data: asset } = albumIds.length
      ? await supabaseAdmin
          .from("storage_assets")
          .select("id,path,original_name")
          .eq("id", data.assetId)
          .in("album_id", albumIds)
          .maybeSingle()
      : { data: null };
    if (!asset) throw new Error("Photo not found in your gallery.");

    const { error } = await (supabaseAdmin as any).from("client_album_selections").upsert(
      {
        organization_id: organizationId,
        client_user_id: userId,
        lead_id: lead.id,
        // Keyed by storage path, as every existing selection row is.
        photo_url: asset.path,
        file_name: asset.original_name ?? asset.path.split("/").pop() ?? "photo",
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
