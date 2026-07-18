/**
 * Backblaze B2 storage adapter (S3-compatible).
 *
 * Server-only — imported dynamically from server-function handlers.
 * Activated when STORAGE_PROVIDER=b2. Uses AWS SigV4 via the S3-compatible
 * endpoint. TTL for signed URLs is capped at 15 minutes.
 *
 * Object key layout is enforced by callers:
 *   org/{orgId}/events/{eventId}/gallery/{filename}
 *   org/{orgId}/events/{eventId}/contracts/{filename}
 *   org/{orgId}/avatars/{filename}
 *   org/{orgId}/exports/{filename}
 */

import { AwsClient } from "aws4fetch";

export type B2Config = {
  bucket: string;
  endpoint: string; // e.g. https://s3.us-west-004.backblazeb2.com
  region: string; // e.g. us-west-004
  keyId: string;
  applicationKey: string;
};

function readB2Config(): B2Config | null {
  const bucket = process.env.BACKBLAZE_BUCKET;
  const endpoint = process.env.BACKBLAZE_ENDPOINT;
  const region = process.env.BACKBLAZE_REGION;
  const keyId = process.env.BACKBLAZE_KEY_ID;
  const applicationKey = process.env.BACKBLAZE_APPLICATION_KEY;
  if (!bucket || !endpoint || !region || !keyId || !applicationKey) return null;
  return { bucket, endpoint, region, keyId, applicationKey };
}

export function isB2Enabled(): boolean {
  return (
    (process.env.STORAGE_PROVIDER ?? "supabase").toLowerCase() === "b2" &&
    readB2Config() !== null
  );
}

function client(cfg: B2Config) {
  return new AwsClient({
    accessKeyId: cfg.keyId,
    secretAccessKey: cfg.applicationKey,
    service: "s3",
    region: cfg.region,
  });
}

/** Generate a short-TTL (max 15 min) signed GET URL for an object key. */
export async function signGetB2(objectKey: string, ttlSeconds = 900): Promise<string> {
  const cfg = readB2Config();
  if (!cfg) throw new Error("B2 not configured");
  const ttl = Math.min(Math.max(60, ttlSeconds), 900);
  const url = `${cfg.endpoint.replace(/\/+$/, "")}/${cfg.bucket}/${encodeURI(objectKey)}?X-Amz-Expires=${ttl}`;
  const signed = await client(cfg).sign(
    new Request(url, { method: "GET" }),
    { aws: { signQuery: true } },
  );
  return signed.url;
}

/** Generate a short-TTL signed PUT URL for uploads. */
export async function signPutB2(
  objectKey: string,
  contentType: string,
  ttlSeconds = 900,
): Promise<string> {
  const cfg = readB2Config();
  if (!cfg) throw new Error("B2 not configured");
  const ttl = Math.min(Math.max(60, ttlSeconds), 900);
  const url = `${cfg.endpoint.replace(/\/+$/, "")}/${cfg.bucket}/${encodeURI(objectKey)}?X-Amz-Expires=${ttl}`;
  const signed = await client(cfg).sign(
    new Request(url, { method: "PUT", headers: { "content-type": contentType } }),
    { aws: { signQuery: true } },
  );
  return signed.url;
}

export async function deleteB2(objectKey: string): Promise<void> {
  const cfg = readB2Config();
  if (!cfg) throw new Error("B2 not configured");
  const url = `${cfg.endpoint.replace(/\/+$/, "")}/${cfg.bucket}/${encodeURI(objectKey)}`;
  const res = await client(cfg).fetch(url, { method: "DELETE" });
  if (!res.ok && res.status !== 404) {
    throw new Error(`B2 delete failed: ${res.status}`);
  }
}

/** Compose the canonical object key for a tenant asset. */
export function makeObjectKey(parts: {
  orgId: string;
  scope: "events" | "avatars" | "exports";
  eventId?: string;
  kind?: "gallery" | "contracts";
  filename: string;
}): string {
  const safe = parts.filename.replace(/[^\w.\-]/g, "_");
  if (parts.scope === "events") {
    if (!parts.eventId || !parts.kind) throw new Error("eventId+kind required");
    return `org/${parts.orgId}/events/${parts.eventId}/${parts.kind}/${safe}`;
  }
  return `org/${parts.orgId}/${parts.scope}/${safe}`;
}
