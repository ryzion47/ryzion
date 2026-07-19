/**
 * Background job framework — pluggable queue adapter.
 * No Redis required. Default adapter uses Postgres (jobs table). Swap by
 * setting a different adapter in getQueue().
 */

export type JobKind = "email" | "thumbnail" | "notification" | "ai" | "export" | "storage_cleanup";

export type JobPayload = Record<string, unknown>;

export interface EnqueuedJob {
  id: string;
  kind: JobKind;
  payload: JobPayload;
  run_at: string;
}

export interface JobQueue {
  name: string;
  enqueue(
    kind: JobKind,
    payload: JobPayload,
    opts?: {
      delay_ms?: number;
      max_attempts?: number;
      org_id?: string | null;
      owner_id?: string | null;
    },
  ): Promise<EnqueuedJob>;
  /** Pull up to `limit` due jobs, lock them, and return. Adapter-specific atomic lease. */
  claim(
    kind: JobKind | JobKind[],
    limit: number,
  ): Promise<Array<EnqueuedJob & { attempts: number }>>;
  complete(id: string): Promise<void>;
  fail(id: string, error: string): Promise<void>;
  stats(): Promise<{ pending: number; running: number; failed: number; done: number }>;
}
