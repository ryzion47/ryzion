import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * 1. Studio Server Function: index an album's faces for AI Face Scan
 * (Restricted to Growth Plan and Studio Roles)
 *
 * Works a page at a time: the studio's button calls it with offset 0, then again with each
 * returned `nextOffset` until `done`, showing progress in between. One page is a single round of
 * worker batches, so every call stays well inside the platform's time limit however big the
 * album is. (It used to send the whole album, as full-size originals, in one call, and reported
 * "Successfully indexed N photos and detected 0 faces" even when the worker wasn't configured or
 * failed.) The GPU part lives in storage/face-index-core.ts.
 */
export const triggerAlbumFaceIndex = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        albumId: z.string().uuid(),
        offset: z.number().int().min(0).default(0),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = (supabaseAdmin || supabase) as any;

    // 1. Verify User and Organization Link
    const { data: profile } = await admin
      .from("profiles")
      .select("current_organization_id")
      .eq("id", userId)
      .maybeSingle();

    const organizationId = profile?.current_organization_id;
    if (!organizationId) {
      throw new Error("No active organization found.");
    }

    // 2. Verify Growth / Enterprise Plan Entitlement
    const { data: org } = await admin
      .from("organizations")
      .select("plan")
      .eq("id", organizationId)
      .single();

    const plan = (org?.plan || "starter").toUpperCase();
    if (plan !== "GROWTH" && plan !== "ENTERPRISE") {
      throw new Error(
        "AI Face Scan is exclusively available on the Growth Plan. Please upgrade your subscription.",
      );
    }

    // 3. The album must be one this user can see (their own RLS-scoped client, the same access
    //    the gallery page lists albums with). Indexing rewrites the album's face data with the
    //    admin client, so it must never run on someone else's album id.
    const { data: ownAlbum } = await supabase
      .from("gallery_albums")
      .select("id")
      .eq("id", data.albumId)
      .maybeSingle();
    if (!ownAlbum) {
      throw new Error("Album not found.");
    }

    // 4. The GPU worker. Env-only, fail closed — never fall back to a hardcoded personal Modal
    //    account URL. Missing config is an error, not a "0 faces" success.
    const modalIndexUrl =
      process.env.MODAL_AI_INDEX_URL ||
      (process.env.MODAL_AI_WORKER_URL
        ? `${process.env.MODAL_AI_WORKER_URL.replace(/\/+$/, "")}/index_batch`
        : "");
    if (!modalIndexUrl) {
      console.error("[face-index] MODAL_AI_INDEX_URL (or MODAL_AI_WORKER_URL) is not set");
      throw new Error("AI Face Scan isn't available right now. Please try again later.");
    }

    // 5. This page of the album's photos, in a stable order so offsets line up between calls.
    const { FACE_INDEX_PAGE, indexFaces, parseWorkerReply } =
      await import("./storage/face-index-core");
    const {
      data: rows,
      count,
      error: assetsErr,
    } = await admin
      .from("storage_assets")
      .select("id, path, derivatives, mime", { count: "exact" })
      .or(`album_id.eq.${data.albumId},entity_id.eq.${data.albumId}`)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(data.offset, data.offset + FACE_INDEX_PAGE - 1);

    if (assetsErr) {
      console.error("[face-index] Asset fetch error:", assetsErr);
      throw new Error("Couldn't load this album's photos. Please try again.");
    }

    const total: number = count ?? 0;
    const pageRows = (rows ?? []) as {
      id: string;
      path: string;
      derivatives: unknown;
      mime: string | null;
    }[];

    if (data.offset === 0 && total === 0) {
      await admin
        .from("gallery_albums")
        .update({ ai_indexing_status: "idle" })
        .eq("id", data.albumId);
      return {
        ok: true,
        done: true,
        nextOffset: 0,
        processed: 0,
        total: 0,
        facesExtracted: 0,
        message: "No photos found in this album to index.",
      };
    }

    if (data.offset === 0) {
      await admin
        .from("gallery_albums")
        .update({ ai_indexing_status: "processing" })
        .eq("id", data.albumId);
    }

    // Videos and other files have no faces to find.
    const photos = pageRows.filter((a) => !a.mime || a.mime.startsWith("image/"));

    const { getStorageProvider } = await import("../storage/storage.service");
    const { resolveVariantPath } = await import("../storage/provider");
    const provider = await getStorageProvider();

    let facesExtracted = 0;
    try {
      const faces = await indexFaces(photos, {
        previewKey: (a) => resolveVariantPath(a.path, a.derivatives, "webp"),
        sign: async (key) => (await provider.signGet(key, 900)).url,
        callWorker: async (batch) => {
          const res = await fetch(modalIndexUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ photos: batch }),
          });
          const body = await res.json().catch(() => null);
          return parseWorkerReply(res.status, body);
        },
      });

      // Replace this page's photos' faces (delete-then-insert per photo: re-running is safe and
      // guests searching meanwhile never see the whole album wiped).
      const ids = photos.map((p) => p.id);
      if (ids.length > 0) {
        const { error: delErr } = await admin
          .from("gallery_face_embeddings")
          .delete()
          .eq("album_id", data.albumId)
          .in("asset_id", ids);
        if (delErr) throw delErr;
      }
      const rowsToInsert = faces.map((f) => ({
        organization_id: organizationId,
        album_id: data.albumId,
        asset_id: f.asset_id,
        bounding_box: f.bounding_box,
        embedding: f.embedding,
        confidence: f.confidence,
      }));
      for (let i = 0; i < rowsToInsert.length; i += 100) {
        const { error: insErr } = await admin
          .from("gallery_face_embeddings")
          .insert(rowsToInsert.slice(i, i + 100));
        if (insErr) throw insErr;
      }
      facesExtracted = rowsToInsert.length;
    } catch (err) {
      console.error("[face-index] Indexing failed:", err);
      await admin
        .from("gallery_albums")
        .update({ ai_indexing_status: "failed" })
        .eq("id", data.albumId);
      throw new Error("AI Face Scan couldn't finish indexing this album. Please try again.");
    }

    const nextOffset = data.offset + pageRows.length;
    const done = pageRows.length < FACE_INDEX_PAGE || nextOffset >= total;

    if (!done) {
      return {
        ok: true,
        done: false,
        nextOffset,
        processed: nextOffset,
        total,
        facesExtracted,
        message: `Indexed ${nextOffset} of ${total} photos…`,
      };
    }

    // 6. Finished: album totals from the stored faces (covers every page of this run).
    const { count: totalFaces } = await admin
      .from("gallery_face_embeddings")
      .select("id", { count: "exact", head: true })
      .eq("album_id", data.albumId);

    await admin
      .from("gallery_albums")
      .update({
        ai_indexing_status: "completed",
        ai_indexed_photos_count: total,
        ai_total_faces_count: totalFaces ?? 0,
        ai_last_scanned_at: new Date().toISOString(),
      })
      .eq("id", data.albumId);

    return {
      ok: true,
      done: true,
      nextOffset,
      processed: total,
      total,
      facesExtracted: totalFaces ?? 0,
      message:
        (totalFaces ?? 0) > 0
          ? `Indexed ${total} photos and found ${totalFaces} faces. Guests can now find their photos.`
          : `Indexed ${total} photos but found no faces. Check the photos show people's faces clearly, then try again.`,
    };
  });

/**
 * 2. Public / Guest Server Function: Unlock and Search Photos by Selfie
 * (Privacy-First Zero-Browse Policy: Returns ONLY photos that match the guest's selfie)
 */
export const unlockGuestPhotosBySelfie = createServerFn({ method: "POST" })
  .validator((d) =>
    z
      .object({
        albumId: z.string().uuid(),
        // The guest pages downscale selfies to ~1024px (a few hundred KB). Capped well under
        // Vercel's 4.5 MB request-body limit, which rejects anything larger before this runs.
        selfieBase64: z.string().min(50).max(4_000_000),
        // Lower bound is a privacy floor, not a convenience knob: a low threshold makes the
        // matcher return other guests' faces too, defeating the "only your photos" guarantee.
        threshold: z.number().min(0.5).max(0.9).default(0.5),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    // Unauthenticated + calls a paid GPU per request + returns signed photo URLs. Rate-limit by
    // IP+album so a leaked album link cannot be turned into a cost/DoS or scraping amplifier.
    const { getRequest } = await import("@tanstack/react-start/server");
    const { enforce, clientIpFromRequest, tooManyRequests, logSecurityEvent } =
      await import("./rate-limit.server");
    const ip = clientIpFromRequest(getRequest());
    const hit = await enforce("face_scan", `ip:${ip}:album:${data.albumId}`);
    if (!hit.allowed) {
      await logSecurityEvent({
        eventType: "rate_limit_exceeded",
        severity: "warn",
        ip,
        bucket: "face_scan",
        route: "face-search/unlock",
        detail: { albumId: data.albumId, retry_after: hit.retryAfter },
      });
      throw tooManyRequests(hit, "Too many scans. Please wait a bit and try again.");
    }

    // Endpoint is env-only and fails closed. A hardcoded personal Modal URL must never be the
    // fallback — it couples prod to one developer's account and leaks that infra in the bundle.
    const modalSelfieUrl =
      process.env.MODAL_AI_SELFIE_URL ||
      (process.env.MODAL_AI_WORKER_URL
        ? `${process.env.MODAL_AI_WORKER_URL.replace(/\/+$/, "")}/extract_selfie`
        : "");

    if (!modalSelfieUrl) {
      throw new Error("AI Face Scan service endpoint is not configured.");
    }

    // 1. Call Modal GPU worker to extract 512-D normalized vector from selfie
    let queryEmbedding: number[] = [];

    try {
      const modalRes = await fetch(modalSelfieUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image_base64: data.selfieBase64 }),
      });

      const modalData = await modalRes.json().catch(() => null);
      const { interpretSelfieReply, endpointTail } = await import("./storage/selfie-reply");
      const reply = interpretSelfieReply(modalRes.status, modalData);
      if (!reply.ok) {
        if (reply.kind !== "no_face") {
          // Not the guest's photo: a setup or worker problem. Say which endpoint answered.
          console.error("[face-scan] selfie worker returned no embedding", {
            kind: reply.kind,
            status: modalRes.status,
            error: reply.error,
            endpoint: endpointTail(modalSelfieUrl),
          });
        }
        return {
          ok: false,
          error: reply.error,
          message: reply.message,
          photos: [],
          matchedCount: 0,
        };
      }
      queryEmbedding = reply.embedding;
    } catch (err: any) {
      console.error("Modal AI Worker error:", err);
      throw new Error(
        "AI Face Scan service is momentarily unavailable. Please retry in a few seconds.",
      );
    }

    // 2. Call high-performance PostgreSQL RPC function for cosine similarity
    const startTime = Date.now();
    let matchedRows: any[] = [];
    let rpcError: any = null;

    const rpcRes = await admin.rpc("match_guest_album_faces", {
      p_album_id: data.albumId,
      p_query_embedding: queryEmbedding,
      p_match_threshold: data.threshold,
      p_match_limit: 200,
    });

    if (rpcRes.error) {
      console.warn(
        "Retrying match_guest_album_faces with vector string representation...",
        rpcRes.error,
      );
      const retryRes = await admin.rpc("match_guest_album_faces", {
        p_album_id: data.albumId,
        p_query_embedding: `[${queryEmbedding.join(",")}]`,
        p_match_threshold: data.threshold,
        p_match_limit: 200,
      });
      matchedRows = retryRes.data || [];
      rpcError = retryRes.error;
    } else {
      matchedRows = rpcRes.data || [];
    }

    const durationMs = Date.now() - startTime;

    if (rpcError) {
      console.error("match_guest_album_faces error:", rpcError);
      throw new Error(
        `Failed to match gallery faces: ${rpcError.message || JSON.stringify(rpcError)}`,
      );
    }

    // 3. Sign URLs for the matched photos. Three per photo, the same split the studio gallery and
    //    client portal use: a small THUMB for the grid, a screen-sized PREVIEW for the lightbox,
    //    and the ORIGINAL only for download. The grid used to load every original — 56 matches of
    //    ~10 MB each is over half a gigabyte on a guest's phone, so tiles sat blank.
    const { getStorageProvider } = await import("../storage/storage.service");
    const { resolveVariantPath, canCdnResize } = await import("../storage/provider");
    const provider = await getStorageProvider();

    // A photo can match more than once (two faces in it both close to the selfie). Rows arrive
    // best match first, so keep the first row per photo.
    const seen = new Set<string>();
    const uniqueRows = (matchedRows || []).filter((row) => {
      if (seen.has(row.asset_id)) return false;
      seen.add(row.asset_id);
      return true;
    });

    const { data: assetRows } = uniqueRows.length
      ? await admin
          .from("storage_assets")
          .select("id, mime, derivatives")
          .in(
            "id",
            uniqueRows.map((r) => r.asset_id),
          )
      : { data: [] };
    type MatchedAsset = { id: string; mime: string | null; derivatives: unknown };
    const assetById = new Map<string, MatchedAsset>(
      ((assetRows ?? []) as MatchedAsset[]).map((a) => [a.id, a]),
    );

    // Prefer the pre-rendered derivative; else a CDN downscale of the original (width must stay
    // on the media proxy's ALLOWED_WIDTHS list); else null and the page falls back.
    const signVariant = async (
      path: string,
      asset: { mime: string | null; derivatives: unknown } | undefined,
      variant: "thumb" | "webp",
      width: number,
    ): Promise<string | null> => {
      const derived = resolveVariantPath(path, asset?.derivatives, variant);
      if (derived !== path) return (await provider.signGet(derived, 3600)).url;
      if (canCdnResize(asset?.mime)) return (await provider.signGet(path, 3600, { width })).url;
      return null;
    };

    const signed = await Promise.all(
      uniqueRows.map(async (row) => {
        try {
          const asset = assetById.get(row.asset_id);
          const [original, thumbUrl, previewUrl] = await Promise.all([
            provider.signGet(row.original_path, 3600),
            signVariant(row.original_path, asset, "thumb", 400).catch(() => null),
            signVariant(row.original_path, asset, "webp", 1600).catch(() => null),
          ]);
          if (!original?.url) return null;
          return {
            assetId: row.asset_id as string,
            similarity: Math.round(row.similarity * 100),
            boundingBox: row.bounding_box,
            // Full-resolution original — for download only.
            viewUrl: original.url,
            thumbUrl,
            previewUrl,
          };
        } catch (err) {
          console.error("Failed to sign URLs for matched photo:", row.asset_id, err);
          return null;
        }
      }),
    );
    const photos = signed.filter((p): p is NonNullable<typeof p> => p !== null);

    return {
      ok: true,
      matchedCount: photos.length,
      searchDurationMs: durationMs,
      photos,
    };
  });

/**
 * 3. Public Server Function: Get Public Album Header & Event Info
 */
export const getPublicAlbumFaceScanInfo = createServerFn({ method: "GET" })
  .validator((d) => z.object({ albumId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: album, error } = await admin
      .from("gallery_albums")
      .select(
        "id, name, cover_tint, created_at, organization_id, ai_indexed_photos_count, ai_total_faces_count",
      )
      .eq("id", data.albumId)
      .maybeSingle();

    if (error) {
      console.error("[getPublicAlbumFaceScanInfo] DB error:", error);
    }

    if (!album) {
      return null;
    }

    let organizationName = "Event Studio";
    if (album.organization_id) {
      const { data: org } = await admin
        .from("organizations")
        .select("name")
        .eq("id", album.organization_id)
        .maybeSingle();
      if (org?.name) organizationName = org.name;
    }

    // Get cover photo thumbnail if available
    let coverPhotoUrl = null;
    const { data: firstAsset } = await admin
      .from("storage_assets")
      .select("id, path")
      .or(`album_id.eq.${data.albumId},entity_id.eq.${data.albumId}`)
      // Browsers can show these; a cover from a HEIC, video or stray text file was a broken
      // image on the public guest page (QA 24 Dec, ISSUE-025).
      .in("mime", ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (firstAsset?.path) {
      try {
        const { getStorageProvider } = await import("../storage/storage.service");
        const provider = await getStorageProvider();
        const s = await provider.signGet(firstAsset.path, 3600);
        coverPhotoUrl = s?.url || null;
      } catch (e) {
        console.warn("Could not sign cover url:", e);
      }
    }

    return {
      id: album.id,
      name: album.name,
      coverTint: album.cover_tint,
      createdAt: album.created_at,
      organizationName,
      coverPhotoUrl,
      photosCount: album.ai_indexed_photos_count || 0,
      facesCount: album.ai_total_faces_count || 0,
    };
  });
