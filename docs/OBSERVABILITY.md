# Observability

_Ryzion Production Hardening 3.0_

## Layers

| Layer             | Where                                                         | Purpose                                                                              |
| ----------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Structured logs   | `src/lib/observability/logger.server.ts`                      | Request-scoped JSON logs with `request_id` / `correlation_id`.                       |
| Provider adapters | `src/lib/observability/adapters.server.ts`                    | Optional Sentry, Better Stack, PostHog sinks — enabled purely by env vars.           |
| Health probes     | `/api/public/live`, `/api/public/ready`, `/api/public/health` | Uptime, readiness, deep dependency check.                                            |
| System Health tab | `/app/admin → System Health`                                  | Superadmin dashboard: DB latency, queue depth, security event volume, storage usage. |

## Enabling providers

Set any of the following in the environment. Missing keys silently disable the
provider — nothing else needs to change.

| Provider          | Env var                                       | Notes                         |
| ----------------- | --------------------------------------------- | ----------------------------- |
| Sentry            | `SENTRY_DSN`                                  | Errors + captured exceptions. |
| Better Stack Logs | `BETTERSTACK_SOURCE_TOKEN`                    | All structured logs at info+. |
| PostHog           | `POSTHOG_API_KEY` (+ optional `POSTHOG_HOST`) | Server-side product events.   |

Optional tuning:

- `LOG_LEVEL` — `debug` | `info` | `warn` | `error` (default `info`).
- `APP_VERSION` — surfaced in health responses.

## Correlation IDs

- Inbound `x-request-id` / `x-correlation-id` headers are honored.
- Missing headers get generated IDs (`req_...`).
- Every log line inside the request scope carries the same IDs, and server
  functions inherit them via `AsyncLocalStorage`.

## Health endpoints

- `GET /api/public/live` → 200 while the worker is up.
- `GET /api/public/ready` → 200 when DB is reachable and required env vars are
  present. Use for load-balancer readiness probes.
- `GET /api/public/health` → deep check: DB round-trip, rate limiter, storage
  config. Returns per-check status + latency; overall status is `ok` /
  `degraded` / `down`.

## Admin dashboard

`/app/admin → System Health` shows:

- DB ping latency
- Queue depth (pending / running / failed) grouped by kind
- Security event count in the last 24 h
- Storage bytes in use
- App version and environment

Auto-refreshes every 15 s.

## Where logs go

- Locally: `stdout` (JSON per line).
- On Cloudflare/Vercel: whatever the platform captures (Vercel Logs / Workers
  logs), plus any configured provider sink.
