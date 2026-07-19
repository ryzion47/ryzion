/**
 * Named queue helpers — thin wrappers around the shared queue adapter.
 * Import from server-only code (functions/routes).
 */
import { getQueue } from "./queue.server";
import type { JobPayload } from "./types";

const q = () => getQueue();

export const EmailQueue = {
  enqueue: (
    payload: JobPayload,
    opts?: { org_id?: string; owner_id?: string; delay_ms?: number },
  ) => q().enqueue("email", payload, opts),
};
export const ThumbnailQueue = {
  enqueue: (
    payload: JobPayload,
    opts?: { org_id?: string; owner_id?: string; delay_ms?: number },
  ) => q().enqueue("thumbnail", payload, opts),
};
export const NotificationQueue = {
  enqueue: (
    payload: JobPayload,
    opts?: { org_id?: string; owner_id?: string; delay_ms?: number },
  ) => q().enqueue("notification", payload, opts),
};
export const AiQueue = {
  enqueue: (
    payload: JobPayload,
    opts?: { org_id?: string; owner_id?: string; delay_ms?: number },
  ) => q().enqueue("ai", payload, opts),
};
export const ExportQueue = {
  enqueue: (
    payload: JobPayload,
    opts?: { org_id?: string; owner_id?: string; delay_ms?: number },
  ) => q().enqueue("export", payload, opts),
};
export const StorageCleanupQueue = {
  enqueue: (
    payload: JobPayload,
    opts?: { org_id?: string; owner_id?: string; delay_ms?: number },
  ) => q().enqueue("storage_cleanup", payload, opts),
};

export const AllQueues = {
  Email: EmailQueue,
  Thumbnail: ThumbnailQueue,
  Notification: NotificationQueue,
  Ai: AiQueue,
  Export: ExportQueue,
  StorageCleanup: StorageCleanupQueue,
};
