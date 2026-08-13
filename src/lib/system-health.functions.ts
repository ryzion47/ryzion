import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getAppEnv } from "@/lib/env";

export type SystemHealth = {
  ts: string;
  version: string;
  env: string;
  checks: {
    database: { ok: boolean; ms: number };
    auth: { ok: boolean };
    storage: { ok: boolean; provider: string; bucket: string };
    rate_limits: { ok: boolean };
  };
  queues: { kind: string; pending: number; running: number; failed: number; done: number }[];
  recent_events: number;
  rate_limit_violations_24h: number;
  storage_bytes: number | null;
};

async function assertSuper(context: {
  userId: string;
  supabase: import("@supabase/supabase-js").SupabaseClient;
}) {
  const { data } = await context.supabase.rpc(
    "has_role" as never,
    { _user_id: context.userId, _role: "superadmin" } as never,
  );
  if (!data) throw new Response("Forbidden", { status: 403 });
}

export const getSystemHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SystemHealth> => {
    await assertSuper(context as never);
    const supabase = context.supabase;

    // 1. DB ping
    const t0 = performance.now();
    const dbPing = await supabase
      .from("organizations")
      .select("id", { count: "exact", head: true });
    const dbMs = Math.round(performance.now() - t0);

    // 2. queues
    const { data: qs } = await supabase.from("job_stats").select("*");

    // 3. recent security events
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count: evCount } = await supabase
      .from("security_events")
      .select("id", { count: "exact", head: true })
      .gte("created_at", since);
    const { count: rlCount } = await supabase
      .from("security_events")
      .select("id", { count: "exact", head: true })
      .gte("created_at", since)
      .eq("event_type", "rate_limit_exceeded");

    // 4. storage size (approx via storage_assets)
    let storageBytes: number | null = null;
    try {
      const { data: agg } = await supabase
        .from("storage_assets")
        .select("size_bytes.sum()" as never)
        .maybeSingle();
      storageBytes = agg ? Number((agg as { sum?: number }).sum ?? 0) : 0;
    } catch {
      storageBytes = null;
    }

    return {
      ts: new Date().toISOString(),
      version: process.env.APP_VERSION ?? "dev",
      // Resolved the same way security decisions are — a missing VITE_APP_ENV shows
      // here as "production" (fail-closed), which is the signal to go set it.
      env: getAppEnv(),
      checks: {
        database: { ok: !dbPing.error, ms: dbMs },
        auth: { ok: true },
        storage: {
          ok: true,
          provider: process.env.STORAGE_PROVIDER ?? "supabase",
          bucket: process.env.VITE_STORAGE_BUCKET ?? "ryzion-media",
        },
        rate_limits: { ok: true },
      },
      queues: (qs ?? []).map((r) => ({
        kind: String(r.kind ?? "unknown"),
        pending: Number(r.pending ?? 0),
        running: Number(r.running ?? 0),
        failed: Number(r.failed ?? 0),
        done: Number(r.done ?? 0),
      })),
      recent_events: Number(evCount ?? 0),
      rate_limit_violations_24h: Number(rlCount ?? 0),
      storage_bytes: storageBytes,
    };
  });
