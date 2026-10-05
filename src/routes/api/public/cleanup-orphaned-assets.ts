import { createFileRoute } from "@tanstack/react-router";

/**
 * One-time (safe to repeat) cleanup of orphaned gallery assets.
 *
 * POST or GET /api/public/cleanup-orphaned-assets?limit=100
 *   Authorization: Bearer <DERIVATIVES_WORKER_SECRET | CRON_SECRET>
 *
 * Why it exists: before the deleteAlbum cascade fix, deleting a photo folder removed only the
 * gallery_albums row and left every storage_assets row — and its Backblaze objects — behind. Those
 * files kept counting against the studio's storage and could never be reached from the UI again.
 * This endpoint finds gallery assets whose album no longer exists and deletes them (original +
 * thumb/webp/avif derivatives from the bucket, then the DB rows).
 *
 * Scope is deliberately narrow and safe: only rows with a non-null `album_id` that does NOT match
 * any existing gallery_albums id. `album_id` is gallery-specific, so this never touches invitation,
 * document, or other-module assets (which link via `entity_id`), nor unfiled assets.
 *
 * Like the derivative drain, the bearer secret is the whole gate (it runs service-role across
 * tenants), and it is safe to call repeatedly — each call deletes up to `limit` orphans; loop until
 * it returns `deleted: 0`.
 */
const cleanup = async ({ request }: { request: Request }) => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });

  // EITHER secret is accepted (see process-derivatives for why both exist).
  const secrets = [process.env.DERIVATIVES_WORKER_SECRET, process.env.CRON_SECRET].filter(
    (s): s is string => !!s && s.length > 0,
  );
  if (secrets.length === 0) {
    return json({ error: "Worker secret is not configured" }, 503);
  }

  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  const { timingSafeEqual } = await import("node:crypto");
  const authorized = secrets.some((s) => {
    const expected = Buffer.from(`Bearer ${s}`);
    return provided.length === expected.length && timingSafeEqual(provided, expected);
  });
  if (!authorized) {
    return json({ error: "Unauthorized" }, 401);
  }

  const url = new URL(request.url);
  const requested = Number(url.searchParams.get("limit") ?? 100);
  // Bounded so one call cannot run past the function's execution limit.
  const limit = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 500) : 100;
  // ?dryRun=1 scans and reports what WOULD be deleted without touching anything — run this first
  // on prod to confirm the count looks right before deleting for real.
  const dryRun = ["1", "true", "yes"].includes(
    (url.searchParams.get("dryRun") ?? "").toLowerCase(),
  );

  try {
    const started = Date.now();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assetStoragePaths } = await import("@/lib/gallery.functions");

    // Existing album ids — an asset whose album_id isn't here belongs to a deleted folder.
    const { data: albumRows, error: albumErr } = await supabaseAdmin
      .from("gallery_albums")
      .select("id");
    if (albumErr) throw new Error(`album scan failed: ${albumErr.message}`);
    const albumIds = (albumRows ?? []).map((a: { id: string }) => a.id);

    let q = supabaseAdmin
      .from("storage_assets")
      .select("id, path, derivatives, bytes")
      .not("album_id", "is", null)
      .limit(limit);
    // When no albums exist at all, every album_id-tagged asset is orphaned; the `in` filter would
    // be invalid with an empty list, so only add it when there are albums to keep.
    if (albumIds.length > 0) {
      q = q.not("album_id", "in", `(${albumIds.join(",")})`);
    }
    const { data: orphans, error: orphanErr } = await q;
    if (orphanErr) throw new Error(`orphan scan failed: ${orphanErr.message}`);

    const batch = orphans ?? [];
    const freedBytesScan = batch.reduce((sum, a) => sum + Number(a.bytes || 0), 0);

    if (dryRun) {
      // Breakdown so we can see WHERE the files are: how many gallery assets exist, how many carry
      // an album_id vs none, and how many album-less ones point at a (possibly deleted) album via
      // entity. This tells us whether leaked files are album_id-orphans (what we delete) or
      // entity_id-linked / unfiled (which this scope deliberately skips).
      const head = { count: "exact" as const, head: true };
      const [totalGallery, withAlbumId, nullAlbumId, entityAlbumNoAlbumId] = await Promise.all([
        supabaseAdmin.from("storage_assets").select("id", head).eq("module", "gallery"),
        supabaseAdmin.from("storage_assets").select("id", head).not("album_id", "is", null),
        supabaseAdmin.from("storage_assets").select("id", head).is("album_id", null),
        supabaseAdmin
          .from("storage_assets")
          .select("id", head)
          .is("album_id", null)
          .not("entity_id", "is", null)
          .eq("entity", "album"),
      ]);
      return json({
        dryRun: true,
        wouldDelete: batch.length,
        freedBytes: freedBytesScan,
        diagnostics: {
          albums: albumIds.length,
          totalGalleryAssets: totalGallery.count ?? null,
          assetsWithAlbumId: withAlbumId.count ?? null,
          assetsWithoutAlbumId: nullAlbumId.count ?? null,
          albumLinkedViaEntityOnly: entityAlbumNoAlbumId.count ?? null,
        },
        ms: Date.now() - started,
      });
    }

    if (batch.length === 0) {
      return json({ deleted: 0, freedBytes: 0, ms: Date.now() - started });
    }

    const { getStorageProvider } = await import("@/storage/storage.service");
    const provider = await getStorageProvider();

    const paths = batch.flatMap((a) => assetStoragePaths(a));
    await Promise.all(
      paths.map((p) =>
        provider.delete(p).catch((err) => console.warn("[cleanup] storage delete warning:", err)),
      ),
    );

    const { error: delErr } = await supabaseAdmin
      .from("storage_assets")
      .delete()
      .in(
        "id",
        batch.map((a) => a.id),
      );
    if (delErr) throw new Error(`row delete failed: ${delErr.message}`);

    return json({ deleted: batch.length, freedBytes: freedBytesScan, ms: Date.now() - started });
  } catch (e: unknown) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
};

export const Route = createFileRoute("/api/public/cleanup-orphaned-assets")({
  server: {
    handlers: {
      GET: cleanup,
      POST: cleanup,
    },
  },
});
