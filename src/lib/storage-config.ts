/**
 * Centralized storage configuration.
 * Change `MEDIA_BUCKET` here or set VITE_STORAGE_BUCKET / STORAGE_BUCKET env
 * to switch buckets without touching feature code.
 *
 * Provider switching (Backblaze / R2 / S3 / MinIO) is handled at the
 * Supabase Storage layer — the bucket name stays stable; only the
 * underlying storage backend changes in Supabase config.
 */

// Read from env in browser and server; fall back to the seeded bucket name.
const envBucket =
  (typeof process !== "undefined" && process.env?.STORAGE_BUCKET) ||
  (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_STORAGE_BUCKET) ||
  "ryzion-media";

export const MEDIA_BUCKET = envBucket;

/** Human-readable label for UI surfaces. */
export const MEDIA_BUCKET_LABEL = "Ryzion OS Media";
