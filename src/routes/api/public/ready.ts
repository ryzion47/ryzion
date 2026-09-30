import { createFileRoute } from "@tanstack/react-router";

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
        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        const hasUrl = !!url;
        const hasServiceKey = !!serviceKey;
        checks.env = {
          ok: hasUrl && hasServiceKey,
          detail:
            [!hasUrl && "SUPABASE_URL", !hasServiceKey && "SUPABASE_SERVICE_ROLE_KEY"]
              .filter(Boolean)
              .join(",") || undefined,
        };

        try {
          const t0 = performance.now();
          // Probe DB *connectivity* with the service-role client, which bypasses RLS.
          // The previous version used the anon key, which cannot read `organizations`
          // (RLS denies it) — so this check reported "degraded" on every environment
          // even when the database was perfectly healthy. The dynamic import keeps the
          // service-role key out of the client bundle (see client.server.ts).
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { error } = await supabaseAdmin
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
