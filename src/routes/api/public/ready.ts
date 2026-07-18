import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

/** Readiness — DB reachable + required env present. Used by orchestrators before routing traffic. */
export const Route = createFileRoute("/api/public/ready")({
  server: {
    handlers: {
      GET: async () => {
        const started = performance.now();
        const checks: Record<string, { ok: boolean; detail?: string; ms?: number }> = {};

        const need = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"];
        checks.env = { ok: need.every((k) => !!process.env[k]), detail: need.filter((k) => !process.env[k]).join(",") || undefined };

        try {
          const t0 = performance.now();
          const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const { error } = await sb.from("organizations").select("id", { count: "exact", head: true }).limit(1);
          checks.database = { ok: !error, detail: error?.message, ms: Math.round(performance.now() - t0) };
        } catch (e) {
          checks.database = { ok: false, detail: e instanceof Error ? e.message : "unknown" };
        }

        const ok = Object.values(checks).every((c) => c.ok);
        return new Response(
          JSON.stringify({
            status: ok ? "ready" : "degraded",
            env: process.env.VITE_APP_ENV ?? "unknown",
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
