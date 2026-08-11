import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Nav } from "@/components/ryzion/nav";
import { Footer } from "@/components/ryzion/rest";

export const Route = createFileRoute("/status")({
  head: () => ({
    meta: [
      { title: "System Status · Ryzion OS" },
      {
        name: "description",
        content: "Live availability and response times for Ryzion OS services.",
      },
      // Status is a point-in-time reading; there is nothing here worth indexing.
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StatusPage,
});

/** Shape of /api/public/health, which deliberately carries no infrastructure detail. */
type Health = {
  status: "healthy" | "degraded";
  version: string;
  env: string;
  ts: string;
  duration_ms: number;
  checks: Record<string, { ok: boolean; detail?: string; ms?: number }>;
};

/** Component keys mapped to something a customer would recognise. */
const LABELS: Record<string, { name: string; blurb: string }> = {
  env: { name: "Configuration", blurb: "Service configuration loaded" },
  database: { name: "Database", blurb: "Client, project and invoice records" },
  rate_limits: { name: "Rate limiting", blurb: "Abuse protection on sign-in and APIs" },
  storage: { name: "Media storage", blurb: "Photo and document delivery" },
  auth: { name: "Authentication", blurb: "Sign-in and session handling" },
};

const REFRESH_MS = 30_000;

function StatusPage() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState(false);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);

  const probe = useCallback(async () => {
    setLoading(true);
    try {
      // The endpoint answers 503 when degraded, which is a valid reading rather
      // than a failure — so parse the body regardless of status code.
      const res = await fetch("/api/public/health", { cache: "no-store" });
      setHealth((await res.json()) as Health);
      setError(false);
    } catch {
      setError(true);
      setHealth(null);
    } finally {
      setCheckedAt(new Date());
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void probe();
    const id = setInterval(() => void probe(), REFRESH_MS);
    return () => clearInterval(id);
  }, [probe]);

  const allOk = health?.status === "healthy";
  const entries = Object.entries(health?.checks ?? {});

  return (
    <div className="min-h-screen bg-white text-black antialiased selection:bg-[#4A5BE0]/20">
      <Nav />
      <main className="mx-auto max-w-3xl px-6 pt-16 pb-28">
        <p className="text-[11px] font-medium tracking-[0.28em] text-black/40 uppercase">Status</p>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="text-4xl font-semibold tracking-[-0.035em] sm:text-5xl">
            {error
              ? "Unable to reach status"
              : !health
                ? "Checking services…"
                : allOk
                  ? "All systems operational"
                  : "Some systems degraded"}
          </h1>
          <span
            aria-hidden
            className={`h-3 w-3 shrink-0 rounded-full ${
              error || (health && !allOk)
                ? "bg-amber-500"
                : allOk
                  ? "animate-pulse bg-emerald-500"
                  : "bg-black/20"
            }`}
          />
        </div>

        <p className="mt-5 text-[17px] leading-relaxed text-black/60">
          {error
            ? "We could not complete a health check from your browser. This may be your network rather than our services."
            : "Live readings, taken directly from the running service and refreshed every 30 seconds."}
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-black/10 pt-6 text-[13px] text-black/45">
          <span aria-live="polite">
            {checkedAt
              ? `Last checked ${checkedAt.toLocaleTimeString("en-GB")}`
              : "Not yet checked"}
          </span>
          {health && <span>· Responded in {health.duration_ms} ms</span>}
          <button
            onClick={() => void probe()}
            disabled={loading}
            className="ml-auto rounded-full border border-black/15 px-3.5 py-1.5 font-medium text-black transition-colors hover:bg-black/5 disabled:opacity-50"
          >
            {loading ? "Checking…" : "Check now"}
          </button>
        </div>

        <ul className="mt-10 space-y-2">
          {entries.length === 0 &&
            !error &&
            // Placeholder rows keep the layout from jumping on first paint.
            Object.keys(LABELS).map((k) => (
              <li
                key={k}
                className="h-[74px] animate-pulse rounded-2xl border border-black/10 bg-black/[0.02]"
              />
            ))}

          {entries.map(([key, check]) => {
            const label = LABELS[key] ?? { name: key, blurb: "Service component" };
            return (
              <li
                key={key}
                className="flex items-center justify-between gap-4 rounded-2xl border border-black/10 bg-black/[0.01] px-5 py-4"
              >
                <div className="min-w-0">
                  <div className="text-[15px] font-semibold tracking-tight">{label.name}</div>
                  <div className="mt-0.5 text-[13px] text-black/50">{label.blurb}</div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {typeof check.ms === "number" && (
                    <span className="op-mono text-[12.5px] text-black/45">{check.ms} ms</span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium ${
                      check.ok ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`h-1.5 w-1.5 rounded-full ${
                        check.ok ? "bg-emerald-500" : "bg-amber-500"
                      }`}
                    />
                    {check.ok ? "Operational" : "Degraded"}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>

        <p className="mt-10 text-[13px] leading-relaxed text-black/45">
          Readings reflect the service as this page sees it, not a historical uptime record. For
          incident history or to report a problem, contact support. Our{" "}
          <a
            href="/security"
            className="text-[#4A5BE0] underline underline-offset-2 hover:text-[#2A3199]"
          >
            security overview
          </a>{" "}
          describes how we protect the service.
        </p>
      </main>
      <Footer />
    </div>
  );
}
