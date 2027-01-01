import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { isPhotoFile } from "./storage/photo-kind";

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
 * Ids per `.in("id", …)` delete. Each uuid adds ~37 bytes to the request URL, so one list for a
 * whole wedding folder (thousands of photos) is a URL too long for the API to accept.
 */
export const DELETE_ID_CHUNK = 200;

/**
 * Every album photo's album and size, for the album cards' counts. Read in pages, a few at a time:
 * a single select stops at 1000 rows, so once a studio had more photos than that the counts were
 * silently cut short (a new 62-photo album showed "1 photo · 3.6 MB"). Only album photos are read
 * (album_id set, or uploaded with entity "album"), not every file the studio has.
 */
async function readAlbumPhotoStats(
  supabase: SupabaseClient,
  ownerId: string,
): Promise<
  {
    album_id: string | null;
    entity_id: string | null;
    bytes: number | null;
    starred: boolean | null;
    mime: string | null;
    original_name: string | null;
  }[]
> {
  return readAlbumPhotoRows(
    supabase,
    ownerId,
    "album_id,entity_id,bytes,starred,mime,original_name",
  );
}

/**
 * Every album photo of one owner with the given columns, read the same paged way as
 * readAlbumPhotoStats. The explicit owner_id filter matters for speed, not only scope: the
 * storage_assets read policy is `owner_id = auth.uid() OR has_role(…, 'admin')`, and that OR stops
 * Postgres using the owner index, so without the filter every customer's files are scanned (and the
 * policy run on each) just to find this studio's photos.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- column list decides the row shape
async function readAlbumPhotoRows<T = any>(
  supabase: SupabaseClient,
  ownerId: string,
  columns: string,
): Promise<T[]> {
  const page = (from: number, withCount: boolean) =>
    supabase
      .from("storage_assets")
      .select(columns, withCount ? { count: "exact" } : undefined)
      .eq("owner_id", ownerId)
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
    // Service role, scoped to the active identity, like listGalleryOverview (only the on-hold
    // portfolio editor calls this). Through the RLS client, under superadmin impersonation, both
    // reads were the superadmin's, so the studio's folders came back empty.
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const [albumsRes, assets] = await Promise.all([
      db
        .from("gallery_albums")
        .select("*")
        .eq("owner_id", context.userId)
        .order("created_at", { ascending: false }),
      readAlbumPhotoStats(db, context.userId),
    ]);
    const albums = albumsRes.data ?? [];
    // `count` is photos only; a stray notes.txt is counted under `files`, not as a photo
    // ("6 photos" for 5 photos and a text file, QA 26 Dec, ISSUE-086). Bytes cover everything.
    const stats = new Map<
      string,
      { count: number; files: number; bytes: number; starred: number }
    >();
    for (const a of assets) {
      const albumKey = a.album_id || a.entity_id;
      if (!albumKey) continue;
      const s = stats.get(albumKey) ?? { count: 0, files: 0, bytes: 0, starred: 0 };
      if (isPhotoFile(a.mime, a.original_name)) s.count += 1;
      else s.files += 1;
      s.bytes += Number(a.bytes || 0);
      if (a.starred) s.starred += 1;
      stats.set(albumKey, s);
    }
    return albums.map((a) => ({
      ...a,
      count: stats.get(a.id)?.count ?? 0,
      files: stats.get(a.id)?.files ?? 0,
      bytes: stats.get(a.id)?.bytes ?? 0,
      starred: stats.get(a.id)?.starred ?? 0,
    }));
  });

/**
 * The Gallery front page: one card per client (project) with a cover, its folders, and loose
 * folders plus the unsorted photos. Counts and covers come from one paged read of every album
 * photo's small columns, so the page costs the same few queries however many clients there are.
 *
 * Read with the service role, scoped explicitly to the active identity, like listGalleryAssets:
 * the same owner-only rows, but the owner index is used instead of every customer's files going
 * through the storage_assets policy, and it stays right under superadmin impersonation (where the
 * user-scoped client is the superadmin). The covers come back signed, so the page doesn't wait on a
 * second request (each one pays the auth middleware again) before it can show them.
 */
export const listGalleryOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const owner = context.userId;
    // Each step's time goes back as Server-Timing, so a slow front page can be read in the browser.
    const { serverTimer } = await import("./server-timing");
    const timer = serverTimer();
    const handlerStart = performance.now();
    const [
      { supabaseAdmin: db },
      { selectAllPages },
      { buildGalleryOverview },
      { chosenCoverId, isChosenCoverFormat },
    ] = await timer.time(
      "imports",
      Promise.all([
        import("@/integrations/supabase/client.server"),
        import("./storage/select-all"),
        import("./storage/gallery-overview"),
        import("./storage/client-cover"),
      ]),
    );
    type Photo = import("./storage/gallery-overview").OverviewPhoto;
    type CoverRef = import("./storage/gallery-overview").CoverRef;

    const albumsP = timer.time(
      "albums",
      db
        .from("gallery_albums")
        .select("*")
        .eq("owner_id", owner)
        .order("created_at", { ascending: false })
        .then((r) => {
          if (r.error) throw new Error(r.error.message);
          return r.data ?? [];
        }),
    );

    // Projects (names, dates, chosen covers) only need the albums, so they're read while the
    // photo rows are still coming in rather than after them.
    const projectsP = albumsP.then(async (albums) => {
      const projectIds = [...new Set(albums.map((a) => a.project_id).filter(Boolean))] as string[];
      if (projectIds.length === 0)
        return { projects: [], chosenCovers: new Map<string, CoverRef>() };
      const { data: projects } = await timer.time(
        "projects",
        db.from("projects").select("id,name,event_date,type,notes").in("id", projectIds),
      );

      // The cover the studio picked for a project's portal link, when it still belongs to that
      // project (one of its folders' photos, or an upload made for it) and has finished uploading.
      const chosenIds = new Map<string, string>();
      for (const p of projects ?? []) {
        const id = chosenCoverId(p.notes);
        if (id) chosenIds.set(p.id, id);
      }
      const chosenCovers = new Map<string, CoverRef>();
      if (chosenIds.size) {
        const { data: rows } = await timer.time(
          "chosen",
          db
            .from("storage_assets")
            .select("id,album_id,entity,entity_id,etag,mime,thumb_status")
            .eq("owner_id", owner)
            .in("id", [...new Set(chosenIds.values())]),
        );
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
      return { projects: projects ?? [], chosenCovers };
    });

    const [albums, photos, unsortedRows, { projects, chosenCovers }] = await Promise.all([
      albumsP,
      // The thumbnail's width/height only, not the whole derivative map: a photo's shape decides
      // whether it can be a (landscape) cover, and browser uploads leave the asset's own empty.
      timer.time(
        "photos",
        readAlbumPhotoRows<Photo>(
          db,
          owner,
          "id,album_id,entity_id,bytes,starred,mime,original_name,created_at,thumb_status,width,height," +
            "thumb_width:derivatives->thumb->width,thumb_height:derivatives->thumb->height",
        ),
      ),
      timer.time(
        "unsorted",
        selectAllPages<{ bytes: number | null }>((from, to, withCount) =>
          unsortedFilter(
            db
              .from("storage_assets")
              .select("bytes", withCount ? { count: "exact" } : undefined)
              .eq("owner_id", owner),
          )
            .order("id", { ascending: true })
            .range(from, to),
        ).catch((err: unknown) => {
          console.error("[listGalleryOverview] unsorted photos:", err);
          return [] as { bytes: number | null }[];
        }),
      ),
      projectsP,
    ]);

    const buildStart = performance.now();
    const overview = buildGalleryOverview(
      albums,
      projects.map((p) => ({ id: p.id, name: p.name, event_date: p.event_date, type: p.type })),
      photos,
      chosenCovers,
    );
    timer.record("build", performance.now() - buildStart);

    // Every card's cover, signed the way the page's own signAssetUrls call would (thumbnail when
    // ready, else a 400px CDN downscale of a safe original). null = signing failed: the page then
    // signs them itself, so a storage hiccup costs a moment, not the covers.
    const covers = new Map<string, CoverRef>();
    for (const c of [...overview.projects, ...overview.albums])
      if (c.cover) covers.set(c.cover.id, c.cover);
    let coverUrls: Record<string, string> | null = {};
    if (covers.size) {
      try {
        const { data: rows, error } = await timer.time(
          "coverRows",
          db
            .from("storage_assets")
            .select("id,path,derivatives,bytes,mime")
            .eq("owner_id", owner)
            .in("id", [...covers.keys()]),
        );
        if (error) throw new Error(error.message);
        const { signVariantUrls } = await import("./storage/sign-variants");
        coverUrls = await timer.time(
          "sign",
          signVariantUrls(
            rows ?? [],
            [...covers.values()].map((c) => ({
              id: c.id,
              variant: c.thumbReady ? "thumb" : "original",
            })),
            { ttl: 900, width: 400 },
          ),
        );
      } catch (err) {
        console.error("[listGalleryOverview] cover urls:", err);
        coverUrls = null;
      }
    }

    timer.record("handler", performance.now() - handlerStart);
    await timer.flush();
    return {
      ...overview,
      unsorted: {
        count: unsortedRows.length,
        bytes: unsortedRows.reduce((s, r) => s + Number(r.bytes || 0), 0),
      },
      coverUrls,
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
    // gallery_albums is owner-scoped by RLS (owner_id = auth.uid()). Under superadmin
    // impersonation the RLS-scoped `context.supabase` is authed as the SUPERADMIN (the real JWT)
    // while `context.userId` is the impersonated studio, so this insert was refused with "new row
    // violates row-level security policy" and New Folder did nothing (2 Jan 2027). Written with
    // the service role instead, scoped to `context.userId` (the ACTIVE identity), the way
    // getProjectDetails reads these rows: the owner is always the active identity, and a project,
    // when given, must be one that identity may open (resolveNewAlbumScope).
    const { userId } = context;
    const [{ supabaseAdmin }, { resolveNewAlbumScope }] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("./gallery-albums.server"),
    ]);
    const projectId = data.project_id ?? null;
    const { organizationId } = await resolveNewAlbumScope(supabaseAdmin, userId, projectId);
    const { data: row, error } = await supabaseAdmin
      .from("gallery_albums")
      .insert({
        owner_id: userId,
        organization_id: organizationId,
        name: data.name,
        cover_tint: data.cover_tint || "from-rose-300 via-fuchsia-300 to-violet-400",
        project_id: projectId,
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

    // Service role, scoped to the active identity, for the same reason as createAlbum: under
    // superadmin impersonation the RLS client is the superadmin, so the album delete matched no
    // rows and reported success while the studio's folder stayed. Every read and delete below
    // filters owner_id = context.userId, so a caller still only deletes its own folder and photos.
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const owner = context.userId;

    const { data: album, error: albumErr } = await db
      .from("gallery_albums")
      .select("id")
      .eq("id", data.id)
      .eq("owner_id", owner)
      .maybeSingle();
    if (albumErr) throw new Error(albumErr.message);
    if (!album) throw new Error("Folder not found, or you don't have permission to delete it.");

    // Cascade: remove the album's photos (DB rows + their storage objects, including derivatives)
    // before the album row itself. Deleting only the album left every file in the bucket and still
    // counted against the studio's storage quota — the orphaned-storage bug.
    //
    // Read in pages: one select stops at 1000 rows, so in a big wedding folder every photo past
    // the first 1000 was left behind, its album_id set NULL by the FK, showing up as "Unsorted"
    // and still counting against storage. selectAllPages throws on any failed page, so a failed
    // read stops here, before anything is deleted, rather than leaving photos behind.
    const { selectAllPages } = await import("./storage/select-all");
    const assets = await selectAllPages<{ id: string; path: string | null; derivatives: unknown }>(
      (from, to, withCount) =>
        db
          .from("storage_assets")
          .select("id, path, derivatives", withCount ? { count: "exact" } : undefined)
          .eq("owner_id", owner)
          .or(`album_id.eq.${data.id},entity_id.eq.${data.id}`)
          .order("id", { ascending: true })
          .range(from, to),
    );

    // A chunk at a time, rows first and then that chunk's files, so a row never outlives its file
    // (a broken tile) whatever fails. A failed row delete stops before its chunk's files are
    // touched, and the folder row stays with the photos not yet deleted, so deleting it again
    // finishes the job. A failed file delete only leaves an unreferenced object in the bucket,
    // logged as before. One `.in()` list of every id was also a ~37 KB URL for 1000 photos, which
    // the API can refuse outright.
    if (assets.length > 0) {
      const { getStorageProvider } = await import("../storage/storage.service");
      const provider = await getStorageProvider();
      for (let i = 0; i < assets.length; i += DELETE_ID_CHUNK) {
        const chunk = assets.slice(i, i + DELETE_ID_CHUNK);
        const { error: delAssetsErr } = await db
          .from("storage_assets")
          .delete()
          .eq("owner_id", owner)
          .in(
            "id",
            chunk.map((a) => a.id),
          );
        if (delAssetsErr) throw new Error(delAssetsErr.message);
        await Promise.all(
          chunk
            .flatMap((a) => assetStoragePaths(a))
            .map((p) =>
              provider
                .delete(p)
                .catch((err) => console.warn("[gallery] storage delete warning:", err)),
            ),
        );
      }
    }

    const { error } = await db
      .from("gallery_albums")
      .delete()
      .eq("id", data.id)
      .eq("owner_id", owner);
    if (error) throw new Error(error.message);
    return { ok: true, deletedAssets: assets.length };
  });

/** A photo row as listGalleryAssets reads it: its columns, plus who picked it once that exists. */
type GalleryAssetRow = {
  id: string;
  original_name: string | null;
  bytes: number;
  mime: string | null;
  path: string;
  bucket_id: string | null;
  starred: boolean;
  album_id: string | null;
  entity_id: string | null;
  thumb_status: string;
  webp_status: string;
  created_at: string;
  width: number | null;
  height: number | null;
  derivatives: unknown;
  bride_pick?: boolean;
  groom_pick?: boolean;
};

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
        /** Only the bride's, the groom's, or both of their picks (photo-picks.ts), for a ZIP. */
        pick: z.enum(["bride", "groom", "both"]).optional(),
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
    const { selectWithPicks } = await import("./photo-picks");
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
        if (data.pick === "bride" || data.pick === "both") f = f.eq("bride_pick", true);
        if (data.pick === "groom" || data.pick === "both") f = f.eq("groom_pick", true);
        return f;
      });
      const pageIds = ids.slice(data.offset, data.offset + data.limit);
      if (pageIds.length === 0) return [];
      const { data: rows, error } = await selectWithPicks(columns, (cols) =>
        supabaseAdmin.from("storage_assets").select(cols).in("id", pageIds),
      );
      if (error) throw new Error(error.message);
      return withRatio(inIdOrder(pageIds, (rows ?? []) as GalleryAssetRow[]));
    }

    // Unsorted: Gallery uploads with no folder, newest first (the front page's "Unsorted photos").
    if (data.unsorted) {
      const { data: rows, error } = await selectWithPicks(columns, (cols) =>
        unsortedFilter(
          supabaseAdmin.from("storage_assets").select(cols).eq("owner_id", context.userId),
        )
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(data.offset, data.offset + data.limit - 1),
      );
      if (error) throw new Error(error.message);
      return withRatio((rows ?? []) as GalleryAssetRow[]);
    }

    // No folder: the studio's "Recent uploads", newest first. Link-cover uploads aren't gallery
    // photos, so they stay out (module can be null on old rows, hence the or).
    const { data: rows, error } = await selectWithPicks(columns, (cols) => {
      let q = supabaseAdmin
        .from("storage_assets")
        .select(cols)
        .eq("owner_id", context.userId)
        .or("module.is.null,module.neq.portal-cover")
        .order("created_at", { ascending: false })
        .range(data.offset, data.offset + data.limit - 1);
      if (data.starredOnly) q = q.eq("starred", true);
      return q;
    });
    if (error) throw new Error(error.message);
    return withRatio((rows ?? []) as GalleryAssetRow[]);
  });

/**
 * How many photos of a folder the bride, the groom, and both of them picked, for the studio's
 * download menu. Null when the counts can't be read (e.g. the pick migration hasn't run yet).
 */
export const getAlbumPickCounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ albumId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // Service role scoped to the active identity, as listGalleryAssets does (impersonation).
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const count = async (col: "starred" | "bride_pick" | "groom_pick", also?: "groom_pick") => {
      let q = supabaseAdmin
        .from("storage_assets")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", context.userId)
        .or(`album_id.eq.${data.albumId},entity_id.eq.${data.albumId}`)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- pick columns aren't in the generated types yet
        .eq(col as any, true);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
      if (also) q = q.eq(also as any, true);
      const { count: n, error } = await q;
      if (error) throw new Error(error.message);
      return n ?? 0;
    };
    try {
      const [selected, bride, groom, both] = await Promise.all([
        count("starred"),
        count("bride_pick"),
        count("groom_pick"),
        count("bride_pick", "groom_pick"),
      ]);
      return { selected, bride, groom, both };
    } catch {
      return null;
    }
  });

export const toggleStar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ id: z.string().uuid(), starred: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    // Service role, scoped to the active identity. storage_assets RLS is owner_id = auth.uid(),
    // and under superadmin impersonation the RLS client is the superadmin, so this update matched
    // no rows and the star silently didn't stick. No matching row is now an error, not "ok".
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("storage_assets")
      .update({ starred: data.starred })
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .select("id");
    if (error) throw new Error(error.message);
    if (!rows?.length) {
      throw new Error("Photo not found, or you don't have permission to change it.");
    }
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
    const { userId } = context;
    // Service role, scoped to the active identity, like requestUploadUrl (no screen calls this
    // today). Through the RLS client, under superadmin impersonation, the profile read was the
    // studio's but the insert (owner_id = the studio, auth.uid() = the superadmin) was refused.
    // The owner is always userId and the organization that identity's current one, and the
    // tenant-prefix check below is what keeps the object key inside it.
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");

    // `path` is caller-supplied. Without the tenant-prefix check below, a user
    // could register a row pointing at another tenant's object key and then get
    // a signed URL for it via signAssetUrl, which signs asset.path with service
    // credentials. Keys are built by buildObjectKey as `tenant/<orgId>/...`.
    const { data: profile } = await db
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

    const { data: row, error } = await db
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
    // Service role, scoped to the active identity, like listGalleryAssets: through the RLS client
    // a superadmin impersonating a studio could list its photos but not sign them (blank tiles).
    // Only the identity's own photos are signed.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: asset } = await supabaseAdmin
      .from("storage_assets")
      .select("id,path,bucket_id,derivatives")
      .eq("id", data.id)
      .eq("owner_id", context.userId)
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
    const ids = [...new Set(data.items.map((i) => i.id))];
    if (ids.length === 0) return { urls: {} as Record<string, string> };

    // Service role, scoped to the active identity, as signAssetUrl.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows } = await supabaseAdmin
      .from("storage_assets")
      .select("id,path,derivatives,bytes,mime")
      .eq("owner_id", context.userId)
      .in("id", ids);
    const { signVariantUrls } = await import("./storage/sign-variants");
    const urls = await signVariantUrls(rows ?? [], data.items, {
      ttl: data.ttl,
      width: data.width,
    });
    return { urls };
  });

export const deleteAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(context.userId, "delete this photo");
    // Service role, scoped to the active identity, as deleteAlbum: under impersonation the RLS
    // client (the superadmin) found no photo and its delete matched nothing, yet reported success.
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: asset, error: readErr } = await db
      .from("storage_assets")
      .select("path,bucket_id,derivatives")
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (readErr) throw new Error(readErr.message);
    if (!asset) throw new Error("Photo not found, or you don't have permission to delete it.");
    if (asset.path) {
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
    const { error } = await db
      .from("storage_assets")
      .delete()
      .eq("id", data.id)
      .eq("owner_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
