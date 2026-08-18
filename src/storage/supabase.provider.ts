/**
 * SupabaseStorageProvider — Supabase Storage driver implementation.
 *
 * Used for local development or when STORAGE_PROVIDER="supabase".
 * Automatically ensures the target bucket (default: "ryzion-media") exists in Supabase.
 */

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  MAX_SIGNED_URL_TTL,
  type ObjectHead,
  type SignedUrl,
  type StorageProvider,
} from "./provider";

function clampTtl(ttlSeconds: number | undefined): number {
  const t = ttlSeconds ?? MAX_SIGNED_URL_TTL;
  return Math.min(Math.max(60, t), MAX_SIGNED_URL_TTL);
}

export class SupabaseStorageProvider implements StorageProvider {
  readonly id = "supabase" as const;
  readonly bucket: string;

  constructor(bucketName?: string) {
    this.bucket = bucketName || process.env.STORAGE_BUCKET || "ryzion-media";
  }

  private async ensureBucket(): Promise<void> {
    try {
      const { data: bucket } = await supabaseAdmin.storage.getBucket(this.bucket);
      if (!bucket) {
        await supabaseAdmin.storage.createBucket(this.bucket, {
          public: true,
          fileSizeLimit: 524288000, // 500MB
        });
      }
    } catch (err: any) {
      console.warn("[supabase-storage] ensureBucket error:", err?.message);
    }
  }

  async signGet(objectKey: string, ttlSeconds?: number): Promise<SignedUrl> {
    await this.ensureBucket();
    const ttl = clampTtl(ttlSeconds);
    const { data, error } = await supabaseAdmin.storage
      .from(this.bucket)
      .createSignedUrl(objectKey, ttl);

    if (error || !data?.signedUrl) {
      // Fall back to public URL
      const { data: pub } = supabaseAdmin.storage.from(this.bucket).getPublicUrl(objectKey);
      return {
        url: pub.publicUrl,
        method: "GET",
        ttlSeconds: ttl,
        expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
      };
    }

    return {
      url: data.signedUrl,
      method: "GET",
      ttlSeconds: ttl,
      expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
    };
  }

  async signPut(objectKey: string, contentType: string, ttlSeconds?: number): Promise<SignedUrl> {
    await this.ensureBucket();
    const ttl = clampTtl(ttlSeconds);

    let { data, error } = await supabaseAdmin.storage
      .from(this.bucket)
      .createSignedUploadUrl(objectKey);

    if (error) {
      // Try explicitly creating bucket and retrying
      await supabaseAdmin.storage.createBucket(this.bucket, { public: true }).catch(() => {});
      const retry = await supabaseAdmin.storage.from(this.bucket).createSignedUploadUrl(objectKey);
      data = retry.data;
      error = retry.error;
    }

    if (error || !data?.signedUrl) {
      // If createSignedUploadUrl is unavailable, fall back to public object URL endpoint for direct upload
      const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      if (supabaseUrl) {
        const directUploadUrl = `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/${this.bucket}/${objectKey}`;
        return {
          url: directUploadUrl,
          method: "PUT",
          ttlSeconds: ttl,
          expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
        };
      }
      throw new Error(
        `Supabase Storage signed upload URL error: ${error?.message || "Resource missing"}`,
      );
    }

    return {
      url: data.signedUrl,
      method: "PUT",
      ttlSeconds: ttl,
      expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
    };
  }

  async putObject(objectKey: string, body: Uint8Array, contentType: string): Promise<number> {
    await this.ensureBucket();
    const { error } = await supabaseAdmin.storage
      .from(this.bucket)
      .upload(objectKey, body, { contentType, upsert: true });
    if (error) throw new Error(`Supabase storage put failed: ${error.message}`);
    return body.byteLength;
  }

  async delete(objectKey: string): Promise<void> {
    await this.ensureBucket();
    const { error } = await supabaseAdmin.storage.from(this.bucket).remove([objectKey]);
    if (error) {
      console.warn(`Supabase storage delete warning: ${error.message}`);
    }
  }

  async head(objectKey: string): Promise<ObjectHead | null> {
    await this.ensureBucket();
    const lastSlash = objectKey.lastIndexOf("/");
    const dir = lastSlash !== -1 ? objectKey.substring(0, lastSlash) : "";
    const filename = lastSlash !== -1 ? objectKey.substring(lastSlash + 1) : objectKey;

    const { data, error } = await supabaseAdmin.storage
      .from(this.bucket)
      .list(dir, { search: filename });

    if (error || !data || data.length === 0) {
      // Fallback: return default head assumption
      return {
        size: 0,
        contentType: "image/png",
      };
    }

    const file = data.find((f) => f.name === filename) || data[0];
    return {
      size: file.metadata?.size ?? 0,
      contentType: file.metadata?.mimetype ?? undefined,
      etag: file.id ?? undefined,
      lastModified: file.updated_at ?? undefined,
    };
  }
}
