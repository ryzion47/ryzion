import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * Every storage object an asset owns: the original plus each generated derivative
 * (thumb / webp / avif). Deleting an asset used to remove only the original, so the derivatives
 * were orphaned in the bucket and kept counting against the studio's storage.
 */
export function assetStoragePaths(asset: {
  path?: string | null;
  derivatives?: unknown;
}): string[] {
  const paths: string[] = [];
  if (asset.path) paths.push(asset.path);
  const derivs = (asset.derivatives ?? {}) as Record<string, { path?: string } | null>;
  for (const d of Object.values(derivs)) {
    if (d?.path) paths.push(d.path);
  }
  return paths;
}

/** Rows per request: the API returns at most 1000 rows for one select (Supabase "max rows"). */
const STATS_PAGE = 1000;

/**
 * Every album photo's album and size, for the album cards' counts. Read in pages, a few at a time:
 * a single select stops at 1000 rows, so once a studio had more photos than that the counts were
 * silently cut short (a new 62-photo album showed "1 photo · 3.6 MB"). Only album photos are read
 * (album_id set, or uploaded with entity "album"), not every file the studio has.
 */
async function readAlbumPhotoStats(supabase: SupabaseClient): Promise<
  {
    album_id: string | null;
    entity_id: string | null;
    bytes: number | null;
    starred: boolean | null;
  }[]
> {
  return readAlbumPhotoRows(supabase, "album_id,entity_id,bytes,starred");
}

/** Every album photo with the given columns, read the same paged way as readAlbumPhotoStats. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- column list decides the row shape
async function readAlbumPhotoRows<T = any>(
  supabase: SupabaseClient,
  columns: string,
): Promise<T[]> {
  const page = (from: number, withCount: boolean) =>
    supabase
      .from("storage_assets")
      .select(columns, withCount ? { count: "exact" } : undefined)
      .or("album_id.not.is.null,entity.eq.album")
      .order("id", { ascending: true })
      .range(from, from + STATS_PAGE - 1);

  const first = await page(0, true);
  if (first.error) {
    console.error("[listAlbums] album photo stats:", first.error);
    return [];
  }
  const rows = [...((first.data ?? []) as T[])];
  const total: number = first.count ?? rows.length;
  const starts: number[] = [];
  for (let from = STATS_PAGE; from < total; from += STATS_PAGE) starts.push(from);
  for (let i = 0; i < starts.length; i += 6) {
    const pages = await Promise.all(starts.slice(i, i + 6).map((from) => page(from, false)));
    for (const p of pages) {
      if (p.error) console.error("[listAlbums] album photo stats:", p.error);
      else rows.push(...((p.data ?? []) as T[]));
    }
  }
  return rows;
}

/**
 * Photos uploaded from the Gallery's own Upload button with no folder chosen ("Unsorted"). They
 * used to show only under "Recent uploads", which the front page no longer has. Gallery uploads
 * (or old rows with no module), images only, with no album either way.
 */
function unsortedFilter<Q>(q: Q): Q {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- supabase-js builder types
  return (q as any)
    .is("album_id", null)
    .is("entity_id", null)
    .or("module.is.null,module.eq.gallery")
    .like("mime", "image/%");
}

export const listAlbums = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const [albumsRes, assets] = await Promise.all([
      supabase.from("gallery_albums").select("*").order("created_at", { ascending: false }),
      readAlbumPhotoStats(supabase),
    ]);
    const albums = albumsRes.data ?? [];
    const stats = new Map<string, { count: number; bytes: number; starred: number }>();
    for (const a of assets) {
      const albumKey = a.album_id || a.entity_id;
      if (!albumKey) continue;
      const s = stats.get(albumKey) ?? { count: 0, bytes: 0, starred: 0 };
      s.count += 1;
      s.bytes += Number(a.bytes || 0);
      if (a.starred) s.starred += 1;
      stats.set(albumKey, s);
    }
    return albums.map((a) => ({
      ...a,
      count: stats.get(a.id)?.count ?? 0,
      bytes: stats.get(a.id)?.bytes ?? 0,
      starred: stats.get(a.id)?.starred ?? 0,
    }));
  });

/**
 * The Gallery front page: one card per client (project) with a cover, its folders, and loose
 * folders plus the unsorted photos. Counts and covers come from one paged read of every album
 * photo's small columns, so the page costs the same few queries however many clients there are.
 */
export const listGalleryOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const { selectAllPages } = await import("./storage/select-all");
    const { buildGalleryOverview } = await import("./storage/gallery-overview");
    const { chosenCoverId, isChosenCoverFormat } = await import("./storage/client-cover");
    type Photo = import("./storage/gallery-overview").OverviewPhoto;
    type CoverRef = import("./storage/gallery-overview").CoverRef;

    const [albumsRes, photos, unsortedRows] = await Promise.all([
      supabase.from("gallery_albums").select("*").order("created_at", { ascending: false }),
      // The thumbnail's width/height only, not the whole derivative map: a photo's shape decides
      // whether it can be a (landscape) cover, and browser uploads leave the asset's own empty.
      readAlbumPhotoRows<Photo>(
        supabase,
        "id,album_id,entity_id,bytes,starred,mime,original_name,created_at,thumb_status,width,height," +
          "thumb_width:derivatives->thumb->width,thumb_height:derivatives->thumb->height",
      ),
      selectAllPages<{ bytes: number | null }>((from, to, withCount) =>
        unsortedFilter(
          supabase
            .from("storage_assets")
            .select("bytes", withCount ? { count: "exact" } : undefined),
        )
          .order("id", { ascending: true })
          .range(from, to),
      ).catch((err: unknown) => {
        console.error("[listGalleryOverview] unsorted photos:", err);
        return [] as { bytes: number | null }[];
      }),
    ]);
    const albums = albumsRes.data ?? [];

    const projectIds = [...new Set(albums.map((a) => a.project_id).filter(Boolean))] as string[];
    const { data: projects } = projectIds.length
      ? await supabase.from("projects").select("id,name,event_date,type,notes").in("id", projectIds)
      : { data: [] };

    // The cover the studio picked for a project's portal link, when it still belongs to that
    // project (one of its folders' photos, or an upload made for it) and has finished uploading.
    const chosenIds = new Map<string, string>();
    for (const p of projects ?? []) {
      const id = chosenCoverId(p.notes);
      if (id) chosenIds.set(p.id, id);
    }
    const chosenCovers = new Map<string, CoverRef>();
    if (chosenIds.size) {
      const { data: rows } = await supabase
        .from("storage_assets")
        .select("id,album_id,entity,entity_id,etag,mime,thumb_status")
        .in("id", [...new Set(chosenIds.values())]);
      const byId = new Map((rows ?? []).map((r) => [r.id, r]));
      for (const [projectId, assetId] of chosenIds) {
        const r = byId.get(assetId);
        if (!r?.etag || !isChosenCoverFormat(r.mime)) continue;
        const inFolder = albums.some((a) => a.project_id === projectId && a.id === r.album_id);
        const forProject = r.entity === "project" && r.entity_id === projectId;
        if (inFolder || forProject) {
          chosenCovers.set(projectId, { id: r.id, thumbReady: r.thumb_status === "ready" });
        }
      }
    }

    const overview = buildGalleryOverview(
      albums,
      (projects ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        event_date: p.event_date,
        type: p.type,
      })),
      photos,
      chosenCovers,
    );
    return {
      ...overview,
      unsorted: {
        count: unsortedRows.length,
        bytes: unsortedRows.reduce((s, r) => s + Number(r.bytes || 0), 0),
      },
    };
  });

export const createAlbum = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        name: z.string().min(1),
        cover_tint: z.string().optional(),
        project_id: z.string().uuid().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("gallery_albums")
      .insert({
        owner_id: userId,
        name: data.name,
        cover_tint: data.cover_tint || "from-rose-300 via-fuchsia-300 to-violet-400",
        project_id: data.project_id ?? null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const deleteAlbum = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(context.userId, "delete this album");
    const { supabase } = context;

    // Cascade: remove the album's photos (DB rows + their storage objects, including derivatives)
    // before the album row itself. Deleting only the album left every file in the bucket and still
    // counted against the studio's storage quota — the orphaned-storage bug.
    const { data: assets } = await supabase
      .from("storage_assets")
      .select("id, path, derivatives")
      .or(`album_id.eq.${data.id},entity_id.eq.${data.id}`);

    if (assets && assets.length > 0) {
      const { getStorageProvider } = await import("../storage/storage.service");
      const provider = await getStorageProvider();
      const paths = assets.flatMap((a) => assetStoragePaths(a));
      await Promise.all(
        paths.map((p) =>
          provider.delete(p).catch((err) => console.warn("[gallery] storage delete warning:", err)),
        ),
      );
      const { error: delAssetsErr } = await supabase
        .from("storage_assets")
        .delete()
        .in(
          "id",
          assets.map((a) => a.id),
        );
      if (delAssetsErr) throw new Error(delAssetsErr.message);
    }

    const { error } = await supabase.from("gallery_albums").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true, deletedAssets: assets?.length ?? 0 };
  });

export const listGalleryAssets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        albumId: z.string().uuid().nullable().optional(),
        // A page's worth of tiles. Kept small so the browser only downloads and decodes a
        // screenful of images at a time — pulling hundreds of full-res originals at once is what
        // freezes the client. The UI pages through the rest with `offset`.
        limit: z.number().min(1).max(200).default(40),
        offset: z.number().min(0).default(0),
        /** Only the client's selections — used to gather every starred photo for the ZIP. */
        starredOnly: z.boolean().optional(),
        /** Photos uploaded to the Gallery with no folder ("Unsorted"), newest first. */
        unsorted: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    // storage_assets is owner-scoped by RLS (owner_id = auth.uid()). Under superadmin
    // impersonation `context.supabase` is authed as the superadmin, not the impersonated user,
    // so the owner-scoped read returns nothing and the client's photos appear empty. Read via
    // service role scoped explicitly to `context.userId` (the active identity) — same owner-only
    // visibility, correct identity. A caller still only ever sees assets their identity owns.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const columns =
      "id,original_name,bytes,mime,path,bucket_id,starred,album_id,entity_id,thumb_status,webp_status,created_at,width,height,derivatives";
    // Each photo carries its shape so the grid can show it uncropped; the derivative map itself
    // (internal object keys) isn't needed by the page.
    const { aspectRatioOf } = await import("./storage/aspect");
    const withRatio = <
      R extends { derivatives?: unknown; width?: number | null; height?: number | null },
    >(
      rows: R[],
    ) =>
      rows.map(({ derivatives, ...rest }) => ({
        ...rest,
        ratio: aspectRatioOf({ derivatives, width: rest.width, height: rest.height }),
      }));

    // A folder is shown in camera file order (DSC_0001, DSC_0002 …), not upload order — see
    // storage/file-order.ts. The ordered id list is built first, then only this page is fetched.
    if (data.albumId) {
      const albumId = data.albumId;
      const { assetIdsInFileOrder, inIdOrder } = await import("./storage/file-order");
      const ids = await assetIdsInFileOrder(supabaseAdmin, (q) => {
        let f = q
          .eq("owner_id", context.userId)
          .or(`album_id.eq.${albumId},entity_id.eq.${albumId}`);
        if (data.starredOnly) f = f.eq("starred", true);
        return f;
      });
      const pageIds = ids.slice(data.offset, data.offset + data.limit);
      if (pageIds.length === 0) return [];
      const { data: rows, error } = await supabaseAdmin
        .from("storage_assets")
        .select(columns)
        .in("id", pageIds);
      if (error) throw new Error(error.message);
      return withRatio(inIdOrder(pageIds, rows ?? []));
    }

    // Unsorted: Gallery uploads with no folder, newest first (the front page's "Unsorted photos").
    if (data.unsorted) {
      const { data: rows, error } = await unsortedFilter(
        supabaseAdmin.from("storage_assets").select(columns).eq("owner_id", context.userId),
      )
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(data.offset, data.offset + data.limit - 1);
      if (error) throw new Error(error.message);
      return withRatio(rows ?? []);
    }

    // No folder: the studio's "Recent uploads", newest first. Link-cover uploads aren't gallery
    // photos, so they stay out (module can be null on old rows, hence the or).
    let q = supabaseAdmin
      .from("storage_assets")
      .select(columns)
      .eq("owner_id", context.userId)
      .or("module.is.null,module.neq.portal-cover")
      .order("created_at", { ascending: false })
      .range(data.offset, data.offset + data.limit - 1);
    if (data.starredOnly) q = q.eq("starred", true);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return withRatio(rows ?? []);
  });

export const toggleStar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ id: z.string().uuid(), starred: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("storage_assets")
      .update({ starred: data.starred })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const registerUploadedAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        path: z.string().min(1),
        original_name: z.string().min(1),
        bytes: z.number().min(0),
        mime: z.string().optional(),
        album_id: z.string().uuid().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // `path` is caller-supplied. Without the tenant-prefix check below, a user
    // could register a row pointing at another tenant's object key and then get
    // a signed URL for it via signAssetUrl, which signs asset.path with service
    // credentials. Keys are built by buildObjectKey as `tenant/<orgId>/...`.
    const { data: profile } = await supabase
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .maybeSingle();
    const organizationId = profile?.current_organization_id ?? null;
    if (!organizationId) throw new Error("User has no active organization link.");

    // Reject traversal segments before the prefix test. `startsWith` alone would
    // accept `tenant/<myOrg>/../<otherOrg>/...`, which is a literal S3 key today
    // (so head() rejects it) but only because no provider in the chain collapses
    // `..`. That is the provider's property, not ours, and this boundary has
    // already been exploited once — see QA-001. Keys from buildObjectKey never
    // contain these segments, so nothing legitimate is refused.
    const segments = data.path.split("/");
    if (segments.some((s) => s === "" || s === "." || s === "..")) {
      throw new Error("Forbidden — object key contains an invalid path segment");
    }

    const expectedPrefix = `tenant/${organizationId}/`;
    if (!data.path.startsWith(expectedPrefix)) {
      throw new Error("Forbidden — object key does not belong to your organization");
    }

    // Only register objects that actually landed. A failed browser-side PUT
    // otherwise leaves a permanent row pointing at nothing, which renders as a
    // broken tile in the gallery forever. finalizeUpload already does this.
    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();
    const head = await provider.head(data.path);
    if (!head) throw new Error("Upload not found in storage — the file did not finish uploading.");

    const { data: row, error } = await supabase
      .from("storage_assets")
      .insert({
        owner_id: userId,
        organization_id: organizationId,
        bucket_id: null,
        path: data.path,
        original_name: data.original_name,
        bytes: head.size || data.bytes,
        mime: head.contentType ?? data.mime ?? "image/jpeg",
        album_id: data.album_id ?? null,
        tier: "hot",
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const signAssetUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        id: z.string().uuid(),
        ttl: z.number().min(60).max(900).default(900),
        variant: z.enum(["original", "thumb", "webp", "avif"]).default("original"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: asset } = await supabase
      .from("storage_assets")
      .select("id,path,bucket_id,derivatives")
      .eq("id", data.id)
      .maybeSingle();
    if (!asset) return { url: null as string | null };

    const { resolveVariantPath } = await import("../storage/provider");
    const objectPath = resolveVariantPath(asset.path, asset.derivatives, data.variant);

    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();
    const signed = await provider.signGet(objectPath, data.ttl);
    return { url: signed.url };
  });

/**
 * Batched variant of {@link signAssetUrl}. The gallery grid needs a signed URL for every visible
 * tile; issuing one server-fn request per asset means 60 HTTP round-trips (each re-running the
 * auth middleware and its own DB query), and the grid stays blank until the slowest one returns.
 * Signing is a local HMAC presign — no per-object network call — so the whole page's worth of URLs
 * can be produced from a single request backed by one `.in(...)` query.
 */
export const signAssetUrls = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        items: z
          .array(
            z.object({
              id: z.string().uuid(),
              variant: z.enum(["original", "thumb", "webp", "avif"]).default("original"),
            }),
          )
          .max(200),
        ttl: z.number().min(60).max(900).default(900),
        // Requested delivery width in px. Passed to the CDN media proxy so a grid pulls
        // downscaled tiles instead of full-size originals; ignored on the raw-S3 path.
        width: z.number().int().min(1).max(4096).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const ids = [...new Set(data.items.map((i) => i.id))];
    if (ids.length === 0) return { urls: {} as Record<string, string> };

    const { data: rows } = await supabase
      .from("storage_assets")
      .select("id,path,bucket_id,derivatives,bytes,mime")
      .in("id", ids);
    const byId = new Map((rows ?? []).map((r) => [r.id, r]));

    const { resolveVariantPath, canInlineOriginal } = await import("../storage/provider");
    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();

    const urls: Record<string, string> = {};
    await Promise.all(
      data.items.map(async (item) => {
        const asset = byId.get(item.id);
        if (!asset) return;
        const objectPath = resolveVariantPath(asset.path, asset.derivatives, item.variant);
        // A real derivative is already downscaled: serve it directly, no CDN resize (which would
        // bill a transformation and is pointless on an already-small file).
        const hasDerivative = objectPath !== asset.path;
        if (hasDerivative) {
          const signed = await provider.signGet(objectPath, data.ttl);
          if (signed.url) urls[item.id] = signed.url;
          return;
        }

        // No derivative yet, so we'd fall back to the ORIGINAL. Only let the CDN resize it on the
        // fly when that is actually safe and cheap:
        //   - the format is one Cloudflare Image Resizing can decode (JPEG/PNG/WebP/GIF/AVIF) —
        //     camera RAW (CR2/CR3/NEF/ARW/DNG) and TIFF are NOT, so a resize request just serves
        //     the untouched original back, and
        //   - the file is small enough that downloading it into an <img> won't stall the browser.
        // A 100 MB RAW fails BOTH tests. Handing that to the grid is exactly what froze the tab, so
        // we return no URL for it: the gallery shows a "Processing…" tile until the generator (which
        // can extract a RAW's embedded preview) produces a real thumbnail. This keeps normal JPEG
        // galleries fast while big/RAW files never download their original into the grid.
        if (!data.width || !canInlineOriginal(asset.mime, asset.bytes)) return; // → "Processing…"

        const signed = await provider.signGet(objectPath, data.ttl, { width: data.width });
        if (signed.url) urls[item.id] = signed.url;
      }),
    );
    return { urls };
  });

export const deleteAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(context.userId, "delete this photo");
    const { data: asset } = await supabase
      .from("storage_assets")
      .select("path,bucket_id,derivatives")
      .eq("id", data.id)
      .maybeSingle();
    if (asset?.path) {
      try {
        const { getStorageProvider } = await import("../storage/storage.service");
        const provider = await getStorageProvider();
        // Original + every derivative, so nothing is left orphaned in the bucket.
        await Promise.all(
          assetStoragePaths(asset).map((p) =>
            provider
              .delete(p)
              .catch((err) => console.warn("[gallery] storage delete warning:", err)),
          ),
        );
      } catch (err) {
        console.warn("[gallery] storage delete warning:", err);
      }
    }
    const { error } = await supabase.from("storage_assets").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
