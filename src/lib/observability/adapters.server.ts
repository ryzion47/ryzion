/**
 * Provider adapters for error tracking / product analytics.
 * All optional — activate by setting env vars. No runtime dependency required.
 */
import { registerSink, type LogSink, type LogEntry } from "./logger.server";

/** Sentry — HTTP ingest via DSN, no SDK needed. */
export function initSentryAdapter() {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\//, "");
    const publicKey = u.username;
    const host = u.host;
    const endpoint = `https://${host}/api/${projectId}/store/`;

    const sink: LogSink = {
      name: "sentry",
      async write(entry) {
        if (entry.level !== "error") return;
        const payload = {
          event_id: crypto.randomUUID().replace(/-/g, ""),
          timestamp: entry.ts,
          logger: entry.service,
          environment: entry.env,
          level: "error",
          message: entry.msg,
          tags: { route: entry.route, org_id: entry.org_id },
          user: entry.user_id ? { id: entry.user_id } : undefined,
          exception: entry.error
            ? {
                values: [
                  {
                    type: entry.error.name,
                    value: entry.error.message,
                    stacktrace: entry.error.stack ? { frames: [] } : undefined,
                  },
                ],
              }
            : undefined,
          extra: {
            ...entry.fields,
            request_id: entry.request_id,
            correlation_id: entry.correlation_id,
          },
        };
        try {
          await fetch(endpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Sentry-Auth": `Sentry sentry_version=7,sentry_client=ryzion/1.0,sentry_key=${publicKey}`,
            },
            body: JSON.stringify(payload),
          });
        } catch {
          /* never throw from sinks */
        }
      },
    };
    registerSink(sink);
  } catch {
    /* invalid DSN — silently skip */
  }
}

/** Better Stack (Logtail) — HTTP ingest. Ships all levels. */
export function initBetterStackAdapter() {
  const token = process.env.BETTERSTACK_TOKEN ?? process.env.LOGTAIL_TOKEN;
  const endpoint = process.env.BETTERSTACK_ENDPOINT ?? "https://in.logs.betterstack.com";
  if (!token) return;
  const sink: LogSink = {
    name: "betterstack",
    async write(entry: LogEntry) {
      try {
        await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(entry),
        });
      } catch {
        /* ignore */
      }
    },
  };
  registerSink(sink);
}

/** PostHog — capture events via HTTP. */
export function initPostHogAdapter() {
  const key = process.env.POSTHOG_KEY ?? process.env.VITE_POSTHOG_KEY;
  const host = process.env.POSTHOG_HOST ?? "https://us.i.posthog.com";
  if (!key) return;
  const sink: LogSink = {
    name: "posthog",
    async write(entry: LogEntry) {
      // Only ship warn/error/perf events; keep noise down.
      if (entry.level === "debug") return;
      try {
        await fetch(`${host}/capture/`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            api_key: key,
            event: entry.msg,
            distinct_id: entry.user_id ?? "system",
            timestamp: entry.ts,
            properties: {
              level: entry.level,
              env: entry.env,
              route: entry.route,
              request_id: entry.request_id,
              correlation_id: entry.correlation_id,
              duration_ms: entry.duration_ms,
              ...entry.fields,
              error_name: entry.error?.name,
              error_message: entry.error?.message,
            },
          }),
        });
      } catch {
        /* ignore */
      }
    },
  };
  registerSink(sink);
}

/** Initialize all configured providers exactly once. */
let initialized = false;
export function initObservability() {
  if (initialized) return;
  initialized = true;
  initSentryAdapter();
  initBetterStackAdapter();
  initPostHogAdapter();
}
