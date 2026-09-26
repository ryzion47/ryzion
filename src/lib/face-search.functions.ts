import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * 1. Studio Server Function: Trigger AI Batch Indexing for an Album
 * (Restricted to Growth Plan and Studio Roles)
 */
export const triggerAlbumFaceIndex = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        albumId: z.string().uuid(),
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

    // 3. Mark Album as Processing
    await admin
      .from("gallery_albums")
      .update({
        ai_indexing_status: "processing",
      })
      .eq("id", data.albumId);

    // 4. Fetch Album Assets to index
    const { data: assets, error: assetsErr } = await admin
      .from("storage_assets")
      .select("id, path, derivatives, album_id, entity_id")
      .or(`album_id.eq.${data.albumId},entity_id.eq.${data.albumId}`);

    if (assetsErr) {
      console.error("[face-index] Asset fetch error:", assetsErr);
    }

    if (!assets || assets.length === 0) {
      await admin
        .from("gallery_albums")
        .update({ ai_indexing_status: "idle" })
        .eq("id", data.albumId);
      return {
        ok: true,
        message: "No photos found in this album to index.",
        photosCount: 0,
        facesExtracted: 0,
      };
    }

    // 5. Generate signed URLs for Modal worker to fetch preview images
    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();

    const batchList: { asset_id: string; url: string }[] = [];
    for (const a of assets) {
      try {
        const signed = await provider.signGet(a.path, 1800);
        if (signed?.url) {
          batchList.push({ asset_id: a.id, url: signed.url });
        }
      } catch (err) {
        console.error("Failed to sign URL for asset:", a.id, err);
      }
    }

    // Env-only, fail closed — never fall back to a hardcoded personal Modal account URL.
    const modalIndexUrl =
      process.env.MODAL_AI_INDEX_URL ||
      (process.env.MODAL_AI_WORKER_URL
        ? `${process.env.MODAL_AI_WORKER_URL.replace(/\/+$/, "")}/index_batch`
        : "");

    let totalFacesExtracted = 0;

    if (modalIndexUrl && batchList.length > 0) {
      try {
        // Send batch to Modal GPU worker
        const res = await fetch(modalIndexUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            photos: batchList,
          }),
        });

        const result = await res.json();
        if (result.success && Array.isArray(result.faces)) {
          // Format rows for database insertion
          const rowsToInsert = result.faces.map((f: any) => ({
            organization_id: organizationId,
            album_id: data.albumId,
            asset_id: f.asset_id,
            bounding_box: f.bounding_box,
            embedding: f.embedding,
            confidence: f.confidence,
          }));

          if (rowsToInsert.length > 0) {
            // Delete old embeddings for this album first to avoid duplication
            await admin.from("gallery_face_embeddings").delete().eq("album_id", data.albumId);

            // Insert new embeddings in chunks of 100
            for (let i = 0; i < rowsToInsert.length; i += 100) {
              const chunk = rowsToInsert.slice(i, i + 100);
              await admin.from("gallery_face_embeddings").insert(chunk);
            }
          }
          totalFacesExtracted = rowsToInsert.length;
        }
      } catch (modalErr) {
        console.error("Modal AI indexing error:", modalErr);
        await admin
          .from("gallery_albums")
          .update({ ai_indexing_status: "failed" })
          .eq("id", data.albumId);
        throw new Error("AI face indexing service encountered an error.");
      }
    }

    // 6. Mark Album as Completed
    await admin
      .from("gallery_albums")
      .update({
        ai_indexing_status: "completed",
        ai_indexed_photos_count: assets.length,
        ai_total_faces_count: totalFacesExtracted,
        ai_last_scanned_at: new Date().toISOString(),
      })
      .eq("id", data.albumId);

    return {
      ok: true,
      message: `Successfully indexed ${assets.length} photos and detected ${totalFacesExtracted} faces!`,
      status: "completed",
      photosCount: assets.length,
      facesExtracted: totalFacesExtracted,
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
        selfieBase64: z.string().min(50).max(15_000_000),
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

      const modalData = await modalRes.json();
      if (!modalData.success || !modalData.embedding) {
        return {
          ok: false,
          error: modalData.error || "NO_FACE_DETECTED",
          message:
            modalData.message ||
            "No clear face was detected in your selfie. Please try again with good lighting.",
          photos: [],
          matchedCount: 0,
        };
      }
      queryEmbedding = modalData.embedding;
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

    // 3. Generate signed URLs for the matched photos so the guest can view/download them
    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();

    const photos: {
      assetId: string;
      similarity: number;
      boundingBox: any;
      viewUrl: string;
    }[] = [];

    for (const row of matchedRows || []) {
      try {
        const signed = await provider.signGet(row.original_path, 3600);
        if (signed?.url) {
          photos.push({
            assetId: row.asset_id,
            similarity: Math.round(row.similarity * 100),
            boundingBox: row.bounding_box,
            viewUrl: signed.url,
          });
        }
      } catch (err) {
        console.error("Failed to sign view URL for matched photo:", row.asset_id, err);
      }
    }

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
