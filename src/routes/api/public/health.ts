import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

/**
 * Deep health probe — DB, storage config, rate-limit table.
 *
 * This route is public and unauthenticated, so it reports whether a component is
 * reachable and how long it took, and nothing else. It previously echoed the
 * storage provider and bucket name, plus raw Postgres error strings, straight to
 * any caller — infrastructure detail that tells an attacker where to aim and is
 * of no use to a monitor. `detail` is now a fixed vocabulary; anything
 * diagnostic belongs in the authenticated admin health view.
 */
export const Route = createFileRoute("/api/public/health")({
  server: {
    handlers: {
      GET: async ({ request }) => {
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
            detail: error ? "unreachable" : undefined,
            ms: Math.round(performance.now() - t0),
          };
        } catch {
          checks.database = { ok: false, detail: "unreachable" };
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
              detail: error ? "unreachable" : undefined,
              ms: Math.round(performance.now() - t0),
            };
          } catch {
            checks.rate_limits = { ok: false, detail: "unreachable" };
          }
        }

        // 4. storage config — reported as configured or not, never which provider
        checks.storage = {
          ok: true,
          detail: process.env.VITE_STORAGE_BUCKET ? "configured" : "default",
        };

        // 5. auth (best-effort)
        checks.auth = { ok: !!process.env.SUPABASE_URL };

        const ok = Object.values(checks).every((c) => c.ok);

        // The public body is deliberately minimal — just the up/down status a monitor needs.
        // env, version, per-subsystem timings and the check breakdown disclose infrastructure
        // topology to anonymous callers, so they are returned only when the caller presents
        // HEALTH_DETAIL_TOKEN (header `x-health-token` or `?token=`). If the token is unset,
        // detail is never exposed publicly.
        const detailToken = process.env.HEALTH_DETAIL_TOKEN;
        const provided =
          request.headers.get("x-health-token") ??
          new URL(request.url).searchParams.get("token") ??
          "";
        const showDetail = !!detailToken && provided === detailToken;

        const body = showDetail
          ? {
              status: ok ? "healthy" : "degraded",
              version,
              env,
              ts: new Date().toISOString(),
              duration_ms: Math.round(performance.now() - started),
              checks,
            }
          : { status: ok ? "healthy" : "degraded", ts: new Date().toISOString() };

        return new Response(JSON.stringify(body), {
          status: ok ? 200 : 503,
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
        });
      },
    },
  },
});
