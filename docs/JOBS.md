# Background Jobs

_Ryzion Production Hardening 3.0_

## Design

- One generic `public.jobs` table + a pluggable `JobQueue` interface.
- Default adapter: **Postgres** (`postgresQueue` in `src/lib/jobs/queue.server.ts`).
- Future adapters (Redis/BullMQ, SQS, Cloudflare Queues) implement the same
  `JobQueue` interface and are selected in `getQueue()` — nothing else changes.

## Named queues

| Import (`@/lib/jobs/queues.server`) | Kind key          | Typical payload                    |
| ----------------------------------- | ----------------- | ---------------------------------- |
| `EmailQueue.enqueue(...)`           | `email`           | `{ to, template, data }`           |
| `ThumbnailQueue.enqueue(...)`       | `thumbnail`       | `{ asset_id, sizes }`              |
| `NotificationQueue.enqueue(...)`    | `notification`    | `{ user_id, type, data }`          |
| `AiQueue.enqueue(...)`              | `ai`              | `{ user_id, prompt, model }`       |
| `ExportQueue.enqueue(...)`          | `export`          | `{ format, filter, requested_by }` |
| `StorageCleanupQueue.enqueue(...)`  | `storage_cleanup` | `{ bucket, prefix, older_than }`   |

## Semantics

- `enqueue()` inserts a row with `status = pending`, `run_at = now() + delay_ms`.
- `claim_jobs(kinds, limit, lease_seconds)` (SECURITY DEFINER, service-role only)
  atomically leases up to `limit` due jobs using `FOR UPDATE SKIP LOCKED`.
  Failing to complete before `locked_until` allows another worker to reclaim.
- `complete(id)` marks the job `done`.
- `fail(id, error)` records the error, backs off 30 s, and retries until
  `attempts >= max_attempts`, then transitions to `failed`.

## Worker

Workers are external — a Vercel cron, a Cloudflare cron trigger, or a small
Node service can be added later without schema changes:

```ts
import { getQueue } from "@/lib/jobs/queue.server";

const q = getQueue();
const jobs = await q.claim(["email", "notification"], 25);
for (const j of jobs) {
  try {
    // ... dispatch by j.kind ...
    await q.complete(j.id);
  } catch (e) {
    await q.fail(j.id, e instanceof Error ? e.message : String(e));
  }
}
```

## Observability

- Every enqueue/claim/complete/fail hop is logged through
  `src/lib/observability/logger.server.ts` (structured, with `request_id`).
- Aggregated counts appear in `/app/admin → System Health → Queues`.
- Failure spikes surface as `security_events` when they exceed configurable
  thresholds (planned).

## Migration to Redis

When traffic warrants it:

1. Implement `redisQueue: JobQueue` in `src/lib/jobs/queue.redis.server.ts`.
2. Update `getQueue()` to return it when `QUEUE_PROVIDER=redis`.
3. Leave existing pending Postgres jobs to drain, or migrate them with a small
   script that reads `jobs.status = 'pending'` and enqueues to Redis.

No caller code changes.
