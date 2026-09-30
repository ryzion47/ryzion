/**
 * Ryzion media proxy — serves private Backblaze B2 objects through Cloudflare.
 *
 *   guest → cdn.ryzionos.com/<objectKey>?exp=…&token=…  →  this Worker  →  B2 (private)
 *
 * Two things this buys, neither of which a plain CNAME can:
 *
 *  1. **Zero egress.** B2→Cloudflare transfer is free under the Bandwidth Alliance, but only
 *     when the bytes actually travel through Cloudflare. Handing the browser a signed B2 URL
 *     — which is what Ryzion did before this — sends the guest straight to Backblaze and is
 *     billed. An Origin Rule cannot fix that on a non-Enterprise plan, because rewriting the
 *     Host breaks the AWS SigV4 signature and the Host Header override is Enterprise-only.
 *     Signing here, inside the Worker, sidesteps the whole problem: the request to B2 is
 *     constructed with B2's own hostname, so the signature is correct by construction.
 *
 *  2. **A cache that actually hits.** An AWS signature changes on every request, so signed B2
 *     URLs are a fresh cache key each time and Cloudflare never serves a repeat. Here the
 *     access token is verified and then *stripped from the cache key*, so one object is
 *     fetched from B2 once and every subsequent guest is served from the edge.
 *
 * The B2 application key never leaves this Worker, and the bucket stays private.
 */

import { AwsClient } from "aws4fetch";
import { verifyMediaToken } from "../../../src/lib/media-token";

export interface Env {
  B2_APPLICATION_KEY_ID: string;
  B2_APPLICATION_KEY: string;
  B2_ENDPOINT: string; // https://s3.us-east-005.backblazeb2.com
  B2_REGION: string; // us-east-005
  B2_BUCKET: string; // ryzion-media-dev
  MEDIA_TOKEN_SECRET: string;
  /** Seconds the edge may keep an object. Objects are write-once, so this can be generous. */
  MEDIA_CACHE_TTL?: string;
  /**
   * `"on"` enables on-the-fly downscaling of `?w=<px>` image requests via Cloudflare Image
   * Resizing. Left unset (or anything other than `"on"`) the Worker serves originals exactly as
   * before, so this can ship dark and be switched on only once Image Resizing is enabled on the
   * zone. Image Resizing is a billed transform on Cloudflare, hence the explicit opt-in.
   */
  IMAGE_RESIZING?: string;
}

const DEFAULT_CACHE_TTL = 86_400; // 1 day — a gallery's viewing burst is measured in hours

/**
 * Widths the proxy will resize to. An allowlist rather than "any integer" bounds two things at
 * once: the number of distinct edge-cache entries per object, and the number of unique billed
 * transformations. 400 is the gallery grid tile; the rest cover retina tiles and lightbox views.
 */
const ALLOWED_WIDTHS = new Set([200, 400, 800, 1200, 1600]);

/**
 * `<img>` needs no CORS, but `fetch()` does — and the gallery's "Download Selected (ZIP)"
 * fetches each original to build the archive in the browser. Without these headers the
 * thumbnails render perfectly while the download silently fails, which is a miserable bug to
 * diagnose. `*` matches the CORS rule already on the bucket, and costs nothing here: the
 * token in the URL is what authorises the request, not the origin it came from.
 */
function withCors(headers: Headers): Headers {
  headers.set("access-control-allow-origin", "*");
  headers.set("access-control-expose-headers", "content-length, content-type, etag");
  return headers;
}

function deny(status: number, reason: string): Response {
  // Deliberately terse and uniform: a guest poking at URLs should not learn whether an object
  // exists, only that they are not allowed to have it. CORS headers are present on errors too,
  // so a failure surfaces in the browser as its real status rather than an opaque CORS error.
  return new Response(reason, {
    status,
    headers: withCors(
      new Headers({ "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }),
    ),
  });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // A cross-origin fetch() for a range request or with custom headers triggers a preflight.
    // Answer it before the auth check: a preflight carries no token and rejecting it would
    // make the real request never happen.
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: withCors(
          new Headers({
            "access-control-allow-methods": "GET, HEAD, OPTIONS",
            "access-control-allow-headers": "range, content-type",
            "access-control-max-age": "86400",
          }),
        ),
      });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return deny(405, "Method not allowed");
    }

    for (const required of [
      "B2_APPLICATION_KEY_ID",
      "B2_APPLICATION_KEY",
      "B2_ENDPOINT",
      "B2_BUCKET",
      "MEDIA_TOKEN_SECRET",
    ] as const) {
      // Fail closed. A half-configured Worker must not fall back to serving anything.
      if (!env[required]) return deny(503, "Media proxy is not configured");
    }

    const url = new URL(request.url);
    const objectKey = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    if (!objectKey) return deny(404, "Not found");

    // `..` cannot escape a bucket the way it escapes a filesystem, but a key containing it
    // would still address something the token was not minted for.
    if (objectKey.includes("..")) return deny(400, "Bad request");

    const exp = Number(url.searchParams.get("exp"));
    const token = url.searchParams.get("token") ?? "";
    const verdict = await verifyMediaToken(env.MEDIA_TOKEN_SECRET, objectKey, exp, token);
    if (!verdict.ok) {
      return deny(403, verdict.reason === "expired" ? "Link expired" : "Forbidden");
    }

    // A resize width is honoured only when the feature is switched on, the value is on the
    // allowlist, and the caller isn't range-requesting (ranges are for video/resumable downloads,
    // which resizing has no business touching). Anything else falls through to the untouched
    // original — an unknown or absent `w` never fails a request.
    const resizingOn = env.IMAGE_RESIZING === "on";
    const requestedWidth = Number(url.searchParams.get("w"));
    const range = request.headers.get("range");
    const width =
      resizingOn && !range && ALLOWED_WIDTHS.has(requestedWidth) ? requestedWidth : null;

    // The cache key omits exp and token, so every guest with a valid token for the same photo
    // shares one cached copy. This is the difference between a CDN and an expensive proxy. Width
    // is part of the key so each rendition caches independently rather than clobbering the last.
    const cacheKey = new Request(
      width ? `${url.origin}/${objectKey}?w=${width}` : `${url.origin}/${objectKey}`,
      { method: "GET" },
    );
    const cache = caches.default;

    const cached = await cache.match(cacheKey);
    if (cached) {
      const hit = new Response(cached.body, cached);
      hit.headers.set("x-ryzion-cache", "HIT");
      withCors(hit.headers);
      return hit;
    }

    const client = new AwsClient({
      accessKeyId: env.B2_APPLICATION_KEY_ID,
      secretAccessKey: env.B2_APPLICATION_KEY,
      service: "s3",
      region: env.B2_REGION || "us-east-005",
    });

    const originUrl = `${env.B2_ENDPOINT.replace(/\/+$/, "")}/${env.B2_BUCKET}/${objectKey
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`;

    // Range is forwarded so video seeking and resumable downloads keep working. Ranged
    // responses (206) are deliberately not cached below. `range` was resolved above.
    const signed = await client.sign(originUrl, {
      method: "GET",
      headers: range ? { range } : {},
    });

    // When a width is in play, ask Cloudflare to resize on the way through. The output format is
    // chosen from the browser's Accept header — AVIF then WebP, else the source format — so modern
    // clients get the smaller encoding; `fit: "scale-down"` never upscales. If the transform path
    // errors (the source isn't an image, or Image Resizing misbehaves) we fall back to the
    // untouched original below so a tile never breaks.
    const accept = request.headers.get("accept") ?? "";
    const format = accept.includes("image/avif")
      ? "avif"
      : accept.includes("image/webp")
        ? "webp"
        : undefined;
    let originRes = await fetch(
      signed,
      width
        ? {
            cf: {
              image: { width, fit: "scale-down", quality: 82, ...(format ? { format } : {}) },
            },
          }
        : undefined,
    );
    if (width && !originRes.ok && originRes.status !== 206) {
      originRes = await fetch(signed);
    }

    if (!originRes.ok && originRes.status !== 206) {
      // Never surface B2's XML error body: it names the bucket and the key.
      return deny(originRes.status === 404 ? 404 : 502, "Not found");
    }

    const ttl = Number(env.MEDIA_CACHE_TTL ?? DEFAULT_CACHE_TTL) || DEFAULT_CACHE_TTL;
    const headers = withCors(new Headers(originRes.headers));
    headers.set("cache-control", `public, max-age=${ttl}`);
    headers.set("x-ryzion-cache", "MISS");
    // B2 echoes internal identifiers that are no business of the browser's.
    for (const h of [
      "x-bz-file-id",
      "x-bz-file-name",
      "x-bz-upload-timestamp",
      "x-amz-request-id",
      "x-amz-id-2",
    ]) {
      headers.delete(h);
    }

    const response = new Response(originRes.body, { status: originRes.status, headers });

    // Only whole objects are cacheable. Storing a 206 under the full-object key would serve
    // a partial file to the next guest who asked for the whole thing.
    if (originRes.status === 200 && request.method === "GET") {
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    }

    return response;
  },
};
