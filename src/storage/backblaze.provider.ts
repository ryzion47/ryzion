/**
 * BackblazeStorageProvider — S3-compatible driver for Backblaze B2.
 *
 * Server-only. Uses aws4fetch for SigV4 so the same code runs on
 * Cloudflare Workers, Vercel Serverless (Node), and Node self-host.
 * No AWS SDK, no native deps.
 */

import { AwsClient } from "aws4fetch";
import {
  MAX_SIGNED_URL_TTL,
  type ObjectHead,
  type SignedUrl,
  type StorageProvider,
} from "./provider";

type Config = {
  bucket: string;
  endpoint: string; // https://s3.<region>.backblazeb2.com
  region: string;
  keyId: string;
  applicationKey: string;
};

function readConfig(): Config {
  const cfg = {
    bucket: process.env.BACKBLAZE_BUCKET ?? "",
    endpoint: (process.env.BACKBLAZE_ENDPOINT ?? "").replace(/\/+$/, ""),
    region: process.env.BACKBLAZE_REGION ?? "",
    keyId: process.env.BACKBLAZE_KEY_ID ?? "",
    applicationKey: process.env.BACKBLAZE_APPLICATION_KEY ?? "",
  };
  const missing = Object.entries(cfg)
    .filter(([, v]) => !v)
    .map(([k]) => k);
  if (missing.length) {
    throw new Error(`Backblaze not configured: missing ${missing.join(", ")}`);
  }
  return cfg;
}

function clampTtl(ttlSeconds: number | undefined): number {
  const t = ttlSeconds ?? MAX_SIGNED_URL_TTL;
  return Math.min(Math.max(60, t), MAX_SIGNED_URL_TTL);
}

/** Decode the handful of XML entities S3 list responses escape keys/version ids with. */
function xmlDecode(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'");
}

export class BackblazeStorageProvider implements StorageProvider {
  readonly id = "b2" as const;

  private cfg = readConfig();
  private client = new AwsClient({
    accessKeyId: this.cfg.keyId,
    secretAccessKey: this.cfg.applicationKey,
    service: "s3",
    region: this.cfg.region,
  });

  get bucket(): string {
    return this.cfg.bucket;
  }

  /**
   * The real object URL, always on the B2 endpoint. Everything is signed against this.
   *
   * SigV4 covers the Host header (`X-Amz-SignedHeaders=host`) and the path. Signing against
   * the CDN hostname — which is what this method used to return — produces a signature B2
   * cannot verify: Cloudflare has to rewrite Host to the bucket endpoint for B2 to route the
   * request at all, and B2 then recomputes the signature over that host and gets a different
   * value. Measured against the live bucket:
   *
   *   signed over the B2 host,  fetched at B2   -> 200
   *   signed over a CDN host,   fetched at B2   -> 403   (the old behaviour)
   *   signed over the B2 host,  query replayed  -> 200   (this behaviour)
   */
  private objectUrl(objectKey: string): string {
    return `${this.cfg.endpoint}/${this.cfg.bucket}/${encodeURI(objectKey)}`;
  }

  /** Configured CDN origin, scheme included, or null when delivery is straight from B2. */
  private cdnOrigin(): string | null {
    const cdn = process.env.CLOUDFLARE_CDN_URL || process.env.BACKBLAZE_CDN_HOST;
    if (!cdn) return null;
    const withScheme = cdn.startsWith("http") ? cdn : `https://${cdn}`;
    try {
      return new URL(withScheme).origin;
    } catch {
      // A malformed value must not take down every signed URL in the app.
      return null;
    }
  }

  /**
   * Reads go through the media Worker when — and only when — BOTH the CDN origin and the
   * shared token secret are configured. Either one alone falls back to a direct B2 URL.
   *
   * That "both or neither" rule is not defensiveness, it is the failure we already shipped:
   * setting CLOUDFLARE_CDN_URL on its own used to hand the browser an AWS-signed URL on the
   * CDN hostname, and the Worker — which looks for `exp` and `token` — rejected every one of
   * them with 403, so the entire gallery went blank. There is deliberately no code path left
   * that can produce a SigV4 URL pointing at the CDN.
   *
   * Uploads, HEAD and DELETE never use this; see signPut below.
   */
  /** The same "both or neither" rule signGet uses to pick the Worker path. */
  deliversViaCdn(): boolean {
    return !!(this.cdnOrigin() && process.env.MEDIA_TOKEN_SECRET);
  }

  async signGet(
    objectKey: string,
    ttlSeconds?: number,
    opts?: { width?: number },
  ): Promise<SignedUrl> {
    const ttl = clampTtl(ttlSeconds);
    const origin = this.cdnOrigin();
    const secret = process.env.MEDIA_TOKEN_SECRET;

    if (origin && secret) {
      const { buildMediaUrl } = await import("../lib/media-token");
      return {
        // A width is only meaningful through the CDN proxy, which is the sole thing that can
        // resize. The raw-S3 fallback below deliberately ignores it — adding a param there would
        // break the SigV4 signature.
        url: await buildMediaUrl(origin, secret, objectKey, ttl, opts?.width),
        method: "GET",
        ttlSeconds: ttl,
        expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
      };
    }

    const url = `${this.objectUrl(objectKey)}?X-Amz-Expires=${ttl}`;
    const signed = await this.client.sign(new Request(url, { method: "GET" }), {
      aws: { signQuery: true },
    });
    return {
      url: signed.url,
      method: "GET",
      ttlSeconds: ttl,
      expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
    };
  }

  async signPut(objectKey: string, contentType: string, ttlSeconds?: number): Promise<SignedUrl> {
    const ttl = clampTtl(ttlSeconds);
    const url = `${this.objectUrl(objectKey)}?X-Amz-Expires=${ttl}`;
    const signed = await this.client.sign(
      new Request(url, { method: "PUT", headers: { "content-type": contentType } }),
      { aws: { signQuery: true } },
    );
    return {
      // Uploads deliberately bypass the CDN and go straight to B2. There is nothing to cache
      // on a PUT, a proxy only adds a hop, and Cloudflare caps request bodies (100 MB on the
      // free plan) well below what a raw wedding photo or a video can be — routing uploads
      // through it would fail exactly on the largest, most valuable files.
      url: signed.url,
      method: "PUT",
      ttlSeconds: ttl,
      expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
    };
  }

  async putObject(objectKey: string, body: Uint8Array, contentType: string): Promise<number> {
    // Server-to-B2 PUT, straight to the bucket endpoint — same reasoning as signPut: uploads
    // have nothing to cache and the CDN caps body size. aws4fetch signs the body via SigV4.
    const res = await this.client.fetch(this.objectUrl(objectKey), {
      method: "PUT",
      headers: { "content-type": contentType },
      // Uint8Array is a valid fetch body at runtime; the DOM lib's BodyInit type is narrower.
      body: body as unknown as BodyInit,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`B2 put failed [${res.status}]: ${detail.slice(0, 200)}`);
    }
    return body.byteLength;
  }

  async delete(objectKey: string): Promise<void> {
    // On a VERSIONED bucket (B2's default "Keep all versions"), a plain S3 DeleteObject only adds a
    // hide/delete marker and keeps the bytes — so space is not freed until a lifecycle rule runs.
    // To free it immediately we list every version of this exact key and delete each by versionId
    // (this also works on a non-versioned bucket). If version listing isn't available for any
    // reason, we fall back to a plain delete so the deletion flow never breaks — lifecycle then
    // reclaims the bytes as a backstop.
    try {
      const versions = await this.listVersions(objectKey);
      if (versions.length > 0) {
        for (const versionId of versions) {
          const url = `${this.objectUrl(objectKey)}?versionId=${encodeURIComponent(versionId)}`;
          const res = await this.client.fetch(url, { method: "DELETE" });
          if (!res.ok && res.status !== 404) {
            const body = await res.text().catch(() => "");
            throw new Error(`B2 version delete failed [${res.status}]: ${body.slice(0, 200)}`);
          }
        }
        return;
      }
      // No versions returned — fall through to a plain delete (object already gone, or no history).
    } catch (err) {
      console.warn("[b2] version-aware delete fell back to plain delete:", err);
    }

    // Server-to-B2, never through the CDN: no caching value, and a proxy in the path would
    // only be another thing that can fail or serve a stale 200.
    const res = await this.client.fetch(this.objectUrl(objectKey), { method: "DELETE" });
    if (!res.ok && res.status !== 404) {
      const body = await res.text().catch(() => "");
      throw new Error(`B2 delete failed [${res.status}]: ${body.slice(0, 200)}`);
    }
  }

  /**
   * Every versionId (live versions and delete markers) for this EXACT object key, via the S3
   * ListObjectVersions API (`GET /<bucket>?versions&prefix=<key>`), which B2 supports. The prefix
   * can match sibling keys, so we keep only rows whose <Key> equals objectKey. One page (up to
   * 1000) is plenty for a single object; a truncated result (effectively never) is left to the
   * lifecycle backstop.
   */
  private async listVersions(objectKey: string): Promise<string[]> {
    const url = `${this.cfg.endpoint}/${this.cfg.bucket}?versions&prefix=${encodeURIComponent(objectKey)}`;
    const res = await this.client.fetch(url, { method: "GET" });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`B2 list-versions failed [${res.status}]: ${body.slice(0, 200)}`);
    }
    const xml = await res.text();
    const ids: string[] = [];
    const blockRe = /<(?:Version|DeleteMarker)\b[^>]*>([\s\S]*?)<\/(?:Version|DeleteMarker)>/g;
    let m: RegExpExecArray | null;
    while ((m = blockRe.exec(xml))) {
      const block = m[1];
      const key = xmlDecode((block.match(/<Key>([\s\S]*?)<\/Key>/)?.[1] ?? "").trim());
      const vid = xmlDecode((block.match(/<VersionId>([\s\S]*?)<\/VersionId>/)?.[1] ?? "").trim());
      if (key === objectKey && vid) ids.push(vid);
    }
    return ids;
  }

  async head(objectKey: string): Promise<ObjectHead | null> {
    const res = await this.client.fetch(this.objectUrl(objectKey), { method: "HEAD" });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`B2 head failed [${res.status}]`);
    }
    const size = Number(res.headers.get("content-length") ?? 0);
    return {
      size,
      contentType: res.headers.get("content-type") ?? undefined,
      etag: (res.headers.get("etag") ?? "").replace(/^"|"$/g, "") || undefined,
      lastModified: res.headers.get("last-modified") ?? undefined,
    };
  }
}
