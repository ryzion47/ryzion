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

  private objectUrl(objectKey: string): string {
    const cdn = process.env.CLOUDFLARE_CDN_URL || process.env.BACKBLAZE_CDN_HOST;
    if (cdn) {
      const baseUrl = cdn.startsWith("http") ? cdn : `https://${cdn}`;
      return `${baseUrl.replace(/\/+$/, "")}/${encodeURI(objectKey)}`;
    }
    return `${this.cfg.endpoint}/${this.cfg.bucket}/${encodeURI(objectKey)}`;
  }

  async signGet(objectKey: string, ttlSeconds?: number): Promise<SignedUrl> {
    const ttl = clampTtl(ttlSeconds);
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
      url: signed.url,
      method: "PUT",
      ttlSeconds: ttl,
      expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
    };
  }

  async delete(objectKey: string): Promise<void> {
    const res = await this.client.fetch(this.objectUrl(objectKey), { method: "DELETE" });
    if (!res.ok && res.status !== 404) {
      const body = await res.text().catch(() => "");
      throw new Error(`B2 delete failed [${res.status}]: ${body.slice(0, 200)}`);
    }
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
