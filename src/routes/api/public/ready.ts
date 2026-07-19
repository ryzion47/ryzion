import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

/** Readiness — DB reachable + required env present. Used by orchestrators before routing traffic. */
export const Route = createFileRoute("/api/public/ready")({
  server: {
    handlers: {
      GET: async () => {
        const started = performance.now();
        const checks: Record<string, { ok: boolean; detail?: string; ms?: number }> = {};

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
        const hasUrl = !!url;
        const hasAnonKey = !!anonKey;
        checks.env = {
          ok: hasUrl && hasAnonKey,
          detail:
            [!hasUrl && "SUPABASE_URL", !hasAnonKey && "SUPABASE_ANON_KEY"]
              .filter(Boolean)
              .join(",") || undefined,
        };

        try {
          const t0 = performance.now();
          const sb = createClient(url!, anonKey!, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const { error } = await sb
            .from("organizations")
            .select("id", { count: "exact", head: true })
            .limit(1);
          checks.database = {
            ok: !error,
            detail: error?.message,
            ms: Math.round(performance.now() - t0),
          };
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
