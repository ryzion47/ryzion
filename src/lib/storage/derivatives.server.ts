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

/**
 * Anything larger is left alone rather than pulled into a serverless function's memory. Raised to
 * admit ~100 MB camera RAW: for RAW/HEIC we only decode a small embedded/derived JPEG, not the full
 * sensor data, so memory stays bounded well under the function limit.
 */
export const MAX_SOURCE_BYTES = 120 * 1024 * 1024;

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

// Formats Sharp/libvips cannot decode as shipped here: HEIC/HEIF (its prebuilt libheif has no HEVC
// decoder plugin) and proprietary camera RAW. Detected by filename extension OR mime, since a
// browser often uploads RAW with an empty or vendor-specific mime.
const HEIC_EXT = /\.(heic|heif)$/i;
const RAW_EXT =
  /\.(cr2|cr3|nef|nrw|arw|sr2|srf|raf|orf|rw2|pef|dng|srw|x3f|raw|3fr|dcr|k25|kdc|mrw|erf|mef|iiq)$/i;
const HEIC_MIME = /^image\/(heic|heif)/i;
const RAW_MIME = /^image\/(x-|x-adobe-dng)/i;

function isFormat(
  name: string | null | undefined,
  mime: string | null | undefined,
  ext: RegExp,
  mimeRe: RegExp,
) {
  return (name ? ext.test(name) : false) || (mime ? mimeRe.test(mime) : false);
}

/**
 * Scan for the LARGEST embedded baseline JPEG (`FF D8` … `FF D9`). Camera RAW files
 * (CR2/CR3/NEF/ARW/DNG…) embed one or more JPEG previews — usually a tiny thumbnail plus a
 * near-full-resolution preview — and the largest is the one worth deriving from. This is
 * format-agnostic and dependency-free, so it needs no native RAW decoder (which couldn't run on
 * the Vercel/Workers split anyway). It reads only the bytes, never demosaics the sensor data, so
 * memory stays small even for a 100 MB RAW.
 */
export function extractLargestEmbeddedJpeg(buf: Buffer): Buffer | null {
  let best: Buffer | null = null;
  let bestLen = 0;
  let i = 0;
  const n = buf.length;
  while (i < n - 1) {
    if (buf[i] === 0xff && buf[i + 1] === 0xd8) {
      let j = i + 2;
      while (j < n - 1 && !(buf[j] === 0xff && buf[j + 1] === 0xd9)) j++;
      if (j < n - 1) {
        const len = j + 2 - i;
        if (len > bestLen) {
          bestLen = len;
          best = buf.subarray(i, j + 2);
        }
        i = j + 2;
        continue;
      }
    }
    i++;
  }
  // A usable preview is at least a few KB; anything smaller isn't a real image.
  return best && bestLen > 2048 ? best : null;
}

type HeicOpts = { buffer: Buffer | Uint8Array; format: "JPEG"; quality?: number };

/**
 * Decode a HEIC/HEIF buffer to a JPEG buffer.
 *
 * heic-convert is old CommonJS (`module.exports = one; module.exports.all = all`). `await import`
 * gets it BUNDLED (createRequire couldn't find it at runtime in the traced function), but the
 * CJS→ESM interop for the reassigned `module.exports` is bundler-dependent: the single-image
 * default `one` sometimes doesn't land on `.default` (Vercel saw "not a function"). So we try the
 * default across the shapes interop can produce, then fall back to the reliably-named `all` export
 * (a named property always survives) and take the primary image. Its decoder is
 * libheif-js/wasm-bundle — self-contained WASM, so it bundles with no native dependency.
 */
async function decodeHeicToJpeg(input: Buffer): Promise<Buffer> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mod: any = await import("heic-convert");
  const one =
    (typeof mod === "function" && mod) ||
    (typeof mod?.default === "function" && mod.default) ||
    (typeof mod?.default?.default === "function" && mod.default.default) ||
    null;
  if (one) {
    return Buffer.from(await one({ buffer: input, format: "JPEG", quality: 0.92 } as HeicOpts));
  }
  const all = mod?.all ?? mod?.default?.all;
  if (typeof all === "function") {
    const images = await all({ buffer: input, format: "JPEG", quality: 0.92 } as HeicOpts);
    if (images?.length) return Buffer.from(await images[0].convert());
  }
  throw new Error(
    `heic-convert not usable (defaultType=${typeof mod?.default}, hasAll=${typeof (mod?.all ?? mod?.default?.all)})`,
  );
}

/**
 * Turn an uploaded original into a buffer Sharp can actually decode.
 *
 * - HEIC/HEIF → decoded to JPEG by heic-convert (WASM libheif; works on Vercel with no native dep).
 * - Camera RAW → its largest embedded JPEG preview is extracted.
 * - Everything else (JPEG/PNG/WebP/TIFF/GIF) → handed to Sharp unchanged.
 */
async function decodeToSharpInput(
  input: Buffer,
  name: string | null | undefined,
  mime: string | null | undefined,
): Promise<Buffer> {
  if (isFormat(name, mime, HEIC_EXT, HEIC_MIME)) {
    return decodeHeicToJpeg(input);
  }
  if (isFormat(name, mime, RAW_EXT, RAW_MIME)) {
    const jpeg = extractLargestEmbeddedJpeg(input);
    if (!jpeg) throw new Error(`no embedded JPEG preview in RAW: ${name ?? "(unknown)"}`);
    return jpeg;
  }
  return input;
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
  source?: { name?: string | null; mime?: string | null },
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

  // HEIC and camera RAW can't go straight to Sharp — decode/extract a JPEG first (see
  // decodeToSharpInput). JPEG/PNG/WebP/TIFF pass through untouched.
  const decoded = await decodeToSharpInput(input, source?.name, source?.mime);

  const sharp = (await import("sharp")).default;

  const output = await encode(
    // `unlimited: true` lifts libvips's input safety limits (large images / many items) so a very
    // high-resolution preview still renders. `failOn: "none"` keeps a slightly corrupt JPEG from
    // aborting the whole render.
    sharp(decoded, { failOn: "none", unlimited: true })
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
        .select("id, path, mime, original_name, derivatives")
        .eq("id", job.asset_id)
        .maybeSingle();

      if (!asset?.path) throw new Error("asset row or path missing");

      // Decide renderability by mime AND filename, because a browser often uploads camera RAW with
      // an empty or `application/octet-stream` mime — judging on mime alone would wrongly skip it.
      const name: string | null = asset.original_name ?? null;
      const renderable =
        (asset.mime ? String(asset.mime).startsWith("image/") : false) ||
        isFormat(name, asset.mime, HEIC_EXT, HEIC_MIME) ||
        isFormat(name, asset.mime, RAW_EXT, RAW_MIME) ||
        /\.(jpe?g|png|webp|gif|tiff?|bmp)$/i.test(name ?? "");

      // Non-images are marked skipped rather than failed. A PDF has no thumbnail and never will,
      // so retrying it three times is pure waste.
      if (!renderable) {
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

      const record = await renderDerivative(asset.path, asset.id, job.kind, {
        name,
        mime: asset.mime,
      });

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
