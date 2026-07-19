/**
 * Postgres-backed job queue. Uses the `jobs` table + `claim_jobs()` RPC.
 * Service-role only for writes/claims. Read stats via publishable client (RLS-protected).
 */
import type { JobKind, JobPayload, EnqueuedJob, JobQueue } from "./types";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as never as import("@supabase/supabase-js").SupabaseClient;
}

export const postgresQueue: JobQueue = {
  name: "postgres",

  async enqueue(kind, payload, opts) {
    const sb = await admin();
    const run_at = opts?.delay_ms
      ? new Date(Date.now() + opts.delay_ms).toISOString()
      : new Date().toISOString();
    const { data, error } = await sb
      .from("jobs")
      .insert({
        kind,
        payload,
        run_at,
        max_attempts: opts?.max_attempts ?? 5,
        organization_id: opts?.org_id ?? null,
        owner_id: opts?.owner_id ?? null,
      })
      .select("id, kind, payload, run_at")
      .single();
    if (error || !data) throw new Error(`enqueue failed: ${error?.message}`);
    return data as EnqueuedJob;
  },

  async claim(kind, limit) {
    const sb = await admin();
    const kinds = Array.isArray(kind) ? kind : [kind];
    const { data, error } = await sb.rpc(
      "claim_jobs" as never,
      { _kinds: kinds, _limit: limit } as never,
    );
    if (error) throw new Error(`claim failed: ${error.message}`);
    return (
      (data as Array<{
        id: string;
        kind: JobKind;
        payload: JobPayload;
        run_at: string;
        attempts: number;
      }>) ?? []
    );
  },

  async complete(id) {
    const sb = await admin();
    await sb.from("jobs").update({ status: "done", locked_until: null }).eq("id", id);
  },

  async fail(id, error) {
    const sb = await admin();
    const { data } = await sb.from("jobs").select("attempts, max_attempts").eq("id", id).single();
    const done =
      data &&
      (data as { attempts: number; max_attempts: number }).attempts >=
        (data as { attempts: number; max_attempts: number }).max_attempts;
    await sb
      .from("jobs")
      .update({
        status: done ? "failed" : "pending",
        error,
        locked_until: null,
        run_at: new Date(Date.now() + 30_000).toISOString(), // backoff 30s
      })
      .eq("id", id);
  },

  async stats() {
    const sb = await admin();
    const { data } = await sb.from("job_stats").select("*");
    const agg = { pending: 0, running: 0, failed: 0, done: 0 };
    for (const row of (data ?? []) as Array<{
      pending: number;
      running: number;
      failed: number;
      done: number;
    }>) {
      agg.pending += Number(row.pending ?? 0);
      agg.running += Number(row.running ?? 0);
      agg.failed += Number(row.failed ?? 0);
      agg.done += Number(row.done ?? 0);
    }
    return agg;
  },
};

let cached: JobQueue | null = null;
export function getQueue(): JobQueue {
  if (cached) return cached;
  // Future: switch on process.env.QUEUE_PROVIDER === "redis" | "sqs" | ...
  cached = postgresQueue;
  return cached;
}
