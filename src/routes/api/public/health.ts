import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

/** Deep health probe — DB, storage config, rate-limit table. */
export const Route = createFileRoute("/api/public/health")({
  server: {
    handlers: {
      GET: async () => {
        const started = performance.now();
        const version = process.env.APP_VERSION ?? "dev";
        const env = process.env.VITE_APP_ENV ?? "development";
        const checks: Record<string, { ok: boolean; detail?: string; ms?: number }> = {};

        // 1. env presence
        const url =
          process.env.SUPABASE_URL ||
          process.env.VITE_SUPABASE_URL ||
          import.meta.env.VITE_SUPABASE_URL;
        const anonKey =
          process.env.SUPABASE_ANON_KEY ||
          process.env.VITE_SUPABASE_ANON_KEY ||
          process.env.SUPABASE_PUBLISHABLE_KEY ||
          process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
          import.meta.env.VITE_SUPABASE_ANON_KEY;
        // service_role is used server-side only so DB probes bypass RLS
        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        checks.env = { ok: !!url && !!anonKey };

        // 2. DB round-trip (use service_role so RLS doesn't mask reachability)
        let sb: ReturnType<typeof createClient> | null = null;
        try {
          const t0 = performance.now();
          sb = createClient(url!, serviceKey ?? anonKey!, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const { error } = await sb
            .from("organizations")
            .select("id", { count: "exact", head: true })
            .limit(1);
          checks.database = {
            ok: !error,
            detail: error?.message || undefined,
            ms: Math.round(performance.now() - t0),
          };
        } catch (e) {
          checks.database = { ok: false, detail: e instanceof Error ? e.message : "unknown" };
        }

        // 3. rate_limits table reachable
        if (sb) {
          try {
            const t0 = performance.now();
            const { error } = await sb
              .from("rate_limits")
              .select("bucket", { count: "exact", head: true })
              .limit(1);
            checks.rate_limits = {
              ok: !error,
              detail: error?.message || undefined,
              ms: Math.round(performance.now() - t0),
            };
          } catch (e) {
            checks.rate_limits = { ok: false, detail: e instanceof Error ? e.message : "unknown" };
          }
        }

        // 4. storage config
        checks.storage = {
          ok: true,
          detail:
            (process.env.STORAGE_PROVIDER ?? "supabase") +
            " / " +
            (process.env.VITE_STORAGE_BUCKET ?? "ryzion-media"),
        };

        // 5. auth (best-effort)
        checks.auth = { ok: !!process.env.SUPABASE_URL };

        const ok = Object.values(checks).every((c) => c.ok);
        return new Response(
          JSON.stringify({
            status: ok ? "healthy" : "degraded",
            version,
            env,
            ts: new Date().toISOString(),
            duration_ms: Math.round(performance.now() - started),
            checks,
          }),
          {
            status: ok ? 200 : 503,
            headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
          },
        );
      },
    },
  },
});
