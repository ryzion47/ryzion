/**
 * Derivative worker — turns an uploaded original into the sizes actually served.
 *
 * Server-only. `sharp` is a native module and must never reach the client bundle.
 *
 * Why this exists: every gallery grid was serving full-resolution originals as thumbnails.
 * `derivatives` was not referenced in a single component, `storage_pipeline_jobs` had never
 * held a row, and `enqueue_derivative_jobs` raised 23514 on every call (see
 * 20260810000000). A 500-photo wedding at 5 MB each is ~2.5 GB per gallery view; the same
 * grid in `thumb` is a few tens of MB. Bandwidth is free through the Cloudflare/B2
 * Bandwidth Alliance, but the request count, the latency and the client's data plan are not.
 */

// Type-only. `sharp` is a native module: it cannot run on Cloudflare Workers, and
// vite.config's nitro preset defaults to `cloudflare-module` whenever VERCEL is unset. A
// static value-import would be pulled into that build and break it even though nothing on
// the Workers path ever calls this. It is imported dynamically inside renderDerivative
// instead, so the cost and the constraint land only on the code that actually encodes.
import type { Sharp } from "sharp";
import { getStorageProvider } from "../../storage/storage.service";

export type DerivativeKind = "thumb" | "webp" | "avif";

export type DerivativeSpec = {
  /** Longest edge, in pixels. Originals smaller than this are never upscaled. */
  maxEdge: number;
  contentType: string;
  extension: string;
  quality: number;
};

/**
 * `thumb` is the grid image and is the one that matters for cost — it is requested once per
 * photo per page load. `webp` and `avif` are the lightbox/full-view pair; a browser picks
 * whichever it supports, so avif is not a replacement for webp but an alternative to it.
 */
export const DERIVATIVE_SPECS: Record<DerivativeKind, DerivativeSpec> = {
  thumb: { maxEdge: 480, contentType: "image/webp", extension: "webp", quality: 72 },
  webp: { maxEdge: 1800, contentType: "image/webp", extension: "webp", quality: 80 },
  avif: { maxEdge: 1800, contentType: "image/avif", extension: "avif", quality: 50 },
};

/** Anything larger is left alone rather than pulled into a serverless function's memory. */
export const MAX_SOURCE_BYTES = 50 * 1024 * 1024;

export type DerivativeRecord = {
  path: string;
  bytes: number;
  width: number;
  height: number;
  contentType: string;
};

/**
 * Derivatives live beside the original under a `derivatives/<assetId>/` folder, so they stay
 * inside the same `tenant/<id>/…` prefix as the source. Anything that reasons about tenant
 * ownership from the key — the storage audit, usage rollups, a future lifecycle rule —
 * keeps working without being taught about a second location.
 */
export function derivativeKey(originalPath: string, assetId: string, kind: DerivativeKind) {
  const dir = originalPath.includes("/")
    ? originalPath.slice(0, originalPath.lastIndexOf("/"))
    : "";
  const { extension } = DERIVATIVE_SPECS[kind];
  return `${dir ? `${dir}/` : ""}derivatives/${assetId}/${kind}.${extension}`;
}

function encode(pipeline: Sharp, kind: DerivativeKind) {
  const { quality } = DERIVATIVE_SPECS[kind];
  return kind === "avif"
    ? pipeline.avif({ quality, effort: 4 })
    : pipeline.webp({ quality, effort: 4 });
}

/**
 * Render one derivative and store it. Returns what to record in `storage_assets.derivatives`.
 *
 * Reads the original through a signed GET rather than provider-specific SDK calls, so this
 * works unchanged against B2, R2, S3 or Supabase storage.
 */
export async function renderDerivative(
  originalPath: string,
  assetId: string,
  kind: DerivativeKind,
): Promise<DerivativeRecord> {
  const provider = await getStorageProvider();
  const spec = DERIVATIVE_SPECS[kind];

  const head = await provider.head(originalPath);
  if (!head) throw new Error(`source object missing: ${originalPath}`);
  if (head.size > MAX_SOURCE_BYTES) {
    throw new Error(`source too large: ${head.size} bytes exceeds ${MAX_SOURCE_BYTES}`);
  }

  const signed = await provider.signGet(originalPath, 900);
  const res = await fetch(signed.url);
  if (!res.ok) throw new Error(`source fetch failed: ${res.status} ${res.statusText}`);
  const input = Buffer.from(await res.arrayBuffer());

  const sharp = (await import("sharp")).default;

  const output = await encode(
    // `unlimited: true` lifts libvips/libheif's input safety limits. iPhone HEICs routinely trip
    // libheif's "Security limit exceeded" guard (many items/tiles) and would otherwise fail to
    // decode, leaving every iPhone photo without a thumbnail. `failOn: "none"` keeps a slightly
    // corrupt JPEG from aborting the whole render.
    sharp(input, { failOn: "none", unlimited: true })
      // `withoutEnlargement` keeps a 300px source from being blown up to 1800px and
      // becoming larger than the original it was supposed to shrink.
      .rotate() // honour EXIF orientation before resizing, or portraits come out sideways
      .resize({
        width: spec.maxEdge,
        height: spec.maxEdge,
        fit: "inside",
        withoutEnlargement: true,
      }),
    kind,
  ).toBuffer({ resolveWithObject: true });

  const key = derivativeKey(originalPath, assetId, kind);
  const put = await provider.signPut(key, spec.contentType, 900);
  const putRes = await fetch(put.url, {
    method: "PUT",
    headers: { "content-type": spec.contentType },
    body: new Uint8Array(output.data),
  });
  if (!putRes.ok) {
    throw new Error(`derivative upload failed: ${putRes.status} ${putRes.statusText}`);
  }

  return {
    path: key,
    bytes: output.info.size,
    width: output.info.width,
    height: output.info.height,
    contentType: spec.contentType,
  };
}

export type DrainResult = {
  claimed: number;
  ready: number;
  failed: number;
  skipped: number;
  errors: { jobId: string; kind: string; error: string }[];
};

/**
 * Claim and process a batch of queued jobs.
 *
 * Runs as service_role: the queue is cross-tenant by nature and there is no caller identity
 * to scope it to. Every job carries its own asset, and the object key is read from the asset
 * row rather than from anything a user supplied.
 */
export async function drainDerivativeQueue(limit = 5): Promise<DrainResult> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // The generated Supabase types do not know claim_derivative_jobs or
  // requeue_stalled_derivative_jobs (they arrive with 20260810000000 and types.ts is
  // regenerated separately), and the status column is computed per job kind. Same reason
  // module-access.server.ts disables this rule.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = supabaseAdmin as any;

  const result: DrainResult = { claimed: 0, ready: 0, failed: 0, skipped: 0, errors: [] };

  await admin.rpc("requeue_stalled_derivative_jobs");

  const { data: jobs, error: claimErr } = await admin.rpc("claim_derivative_jobs", {
    _limit: limit,
  });
  if (claimErr) throw new Error(`claim failed: ${claimErr.message}`);
  result.claimed = jobs?.length ?? 0;
  if (!result.claimed) return result;

  for (const job of jobs as { id: string; asset_id: string; kind: DerivativeKind }[]) {
    const statusColumn = `${job.kind}_status`;
    try {
      const { data: asset } = await admin
        .from("storage_assets")
        .select("id, path, mime, derivatives")
        .eq("id", job.asset_id)
        .maybeSingle();

      if (!asset?.path) throw new Error("asset row or path missing");

      // Non-images are marked skipped rather than failed. A PDF has no thumbnail and never
      // will, so retrying it three times is pure waste.
      if (asset.mime && !String(asset.mime).startsWith("image/")) {
        await admin
          .from("storage_pipeline_jobs")
          .update({ status: "ready", error: null })
          .eq("id", job.id);
        await admin
          .from("storage_assets")
          .update({ [statusColumn]: "skipped" })
          .eq("id", asset.id);
        result.skipped++;
        continue;
      }

      const record = await renderDerivative(asset.path, asset.id, job.kind);

      // Merge, never replace: the three kinds complete independently and in any order, so
      // writing the whole object would let whichever finished last erase the other two.
      const merged = { ...(asset.derivatives ?? {}), [job.kind]: record };

      await admin
        .from("storage_assets")
        .update({ derivatives: merged, [statusColumn]: "ready" })
        .eq("id", asset.id);
      await admin
        .from("storage_pipeline_jobs")
        .update({ status: "ready", error: null, output_path: record.path })
        .eq("id", job.id);

      result.ready++;
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      // attempts was already incremented at claim time, so a job that keeps throwing runs
      // out on its own rather than looping forever.
      await admin
        .from("storage_pipeline_jobs")
        .update({ status: "queued", error: message.slice(0, 500) })
        .eq("id", job.id);
      await admin
        .from("storage_assets")
        .update({ [statusColumn]: "failed" })
        .eq("id", job.asset_id);
      result.failed++;
      result.errors.push({ jobId: job.id, kind: job.kind, error: message });
    }
  }

  return result;
}
