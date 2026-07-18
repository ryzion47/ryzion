/**
 * Append-only storage audit trail.
 * Called from every server function that touches storage (upload, delete,
 * signed URL, retier, pipeline). Failures here NEVER block the caller —
 * we log and swallow so a temporary DB blip cannot mask a real upload.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export type StorageAuditAction =
  | "upload"
  | "delete"
  | "download"
  | "signed_url"
  | "pipeline"
  | "retier";

export async function logStorageAudit(
  supabase: SupabaseClient,
  entry: {
    action: StorageAuditAction;
    actorId: string;
    organizationId?: string | null;
    assetId?: string | null;
    objectKey?: string | null;
    bytes?: number | null;
    ip?: string | null;
    userAgent?: string | null;
    detail?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    await supabase.from("storage_audit_events").insert({
      action: entry.action,
      actor_id: entry.actorId,
      organization_id: entry.organizationId ?? null,
      asset_id: entry.assetId ?? null,
      object_key: entry.objectKey ?? null,
      bytes: entry.bytes ?? null,
      ip: entry.ip ?? null,
      user_agent: entry.userAgent ?? null,
      detail: entry.detail ?? {},
    });
  } catch (err) {
    // Best-effort; do not break the caller.
    console.warn("[storage-audit] insert failed", err);
  }
}
