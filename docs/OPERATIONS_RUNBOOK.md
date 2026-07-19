# Ryzion — Operations Runbook

> **Audience:** any engineer on-call. Assumes zero prior context about the
> codebase. If a section says "do X", do exactly X — do not improvise on a
> production incident.

_Last reviewed: 2026-07-18_

---

## 0. System at a glance

| Layer                                          | Provider           | Access                              |
| ---------------------------------------------- | ------------------ | ----------------------------------- |
| Frontend + SSR (TanStack Start on Vercel Edge) | Vercel             | Vercel dashboard → project `ryzion` |
| Database + Auth + Realtime                     | Supabase (managed) | Backend                             |
| Storage                                        | Backblaze B2       | —                                   |
| AI Gateway                                     | AI Gateway         | via `OPENROUTER_API_KEY`            | B2 web console |
| CDN + DNS                                      | Cloudflare         | Cloudflare dashboard                |
| Payments                                       | Razorpay           | Razorpay dashboard                  |

Three environments, fully isolated (see `docs/ENVIRONMENTS.md`):

- **development** — sandbox previews, seeded demo data, no real payments.
- **staging** — production-shaped, real integrations in test mode.
- **production** — live customers. Sacred.

Never point a lower environment at production credentials. Never copy
production DB rows down without scrubbing PII first (§7.3).

---

## 1. Deployment

### 1.1 Standard release (frontend)

1. Merge PR to `main` after CI green (lint + tsgo + tests + `bun run build`).
2. Vercel auto-builds the preview. Confirm build passes:
   `Vercel → Deployments → latest → View build logs`.
3. Smoke-check the preview URL: `/`, `/login`, `/app` (signed-in).
4. Promote: `Vercel → Deployments → ⋯ → Promote to Production`.
5. Watch the first 5 minutes of `Vercel → Analytics` for error-rate spike
   and `Admin → System Health` in the app for DB latency spike.

### 1.2 Backend release (DB migrations, server functions)

Backend changes deploy **immediately** when merged — there is no promote
step. Migrations run in-order via the migration tool. If a migration is
risky, gate it behind a feature flag and ship the DDL as an additive-only
change first (add column NULL, backfill, then enforce NOT NULL in a later
release).

### 1.3 Storage / bucket changes

B2 buckets are created once per environment. To change lifecycle rules or
CORS, use the B2 web console — never from application code. Update
`docs/BACKBLAZE_SETUP.md` after any change so the config is reproducible.

### 1.4 Pre-flight checklist

Run `docs/PRODUCTION_CHECKLIST.md` end-to-end before **every** production
promotion.

---

## 2. Rollback

### 2.1 Frontend

`Vercel → Deployments → find last known-good → ⋯ → Promote to Production`.
Effect is immediate (edge cache flushes in < 30 s). No rebuild needed.

### 2.2 Backend / database

Migrations are forward-only. To undo:

1. Write a new **compensating migration** that reverses the change (drop
   column, restore prior policy, etc.).
2. Ship it via the migration tool.
3. If data was destroyed and the compensating migration cannot restore it,
   go to §5 (Backup & restore).

Never edit past migration files. Never run destructive SQL by hand on prod.

### 2.3 Storage

B2 buckets have **object lock + versioning** enabled in production (see
`docs/BACKBLAZE_SETUP.md`). To recover:

1. B2 console → bucket → find object → **Versions** → download prior
   version → re-upload as current.
2. For bulk recovery, use `b2 sync --allow-empty-source` scoped to the
   affected key prefix.

### 2.4 Full rollback decision matrix

| Symptom                           | Rollback action                                            |
| --------------------------------- | ---------------------------------------------------------- |
| UI regression, no data touched    | Frontend rollback (§2.1)                                   |
| Migration broke reads/writes      | Compensating migration (§2.2)                              |
| Data corrupted / mass-deleted     | Restore from PITR (§5.2)                                   |
| Storage objects deleted           | B2 version restore (§2.3)                                  |
| Auth broken (users can't sign in) | Frontend rollback + check Supabase Auth settings unchanged |

---

## 3. Environment variables

All secrets are managed through the hosting provider's environment settings (runtime) or
Vercel env vars (build/edge). **No `.env` file is committed.**

### 3.1 Where each var lives

See `docs/ENVIRONMENT_VARIABLES.md` for the full matrix. Summary:

| Variable                                                                  | Scope                  | Managed via                |
| ------------------------------------------------------------------------- | ---------------------- | -------------------------- |
| `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`                     | Build (public)         | Auto-injected              |
| `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | Runtime (server)       | Provider secrets           |
| `BACKBLAZE_*` (bucket, endpoint, region, keyId, appKey)                   | Runtime                | Provider secrets           |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`                                 | Runtime                | Provider secrets           |
| `OPENROUTER_API_KEY`                                                      | Runtime                | Provider secrets (managed) |
| `DEV_SUPER_ADMIN_EMAIL` / `DEV_SUPER_ADMIN_PASSWORD`                      | Runtime, non-prod only | Provider secrets           |
| `SENTRY_DSN`, `BETTERSTACK_TOKEN`, `POSTHOG_KEY`                          | Runtime                | Provider secrets           |
| `APP_ENV` / `VITE_APP_ENV`                                                | Both                   | Vercel per-env             |

### 3.2 Adding or rotating a secret

- **Rotate `OPENROUTER_API_KEY`** — use your provider settings.
- **Rotate anything else** — set the new value in the provider secrets,
  redeploy backend automatically re-picks up, then invalidate the old key
  in the upstream provider (Razorpay, B2, etc.).
- **Never** paste a secret into chat, logs, or issue tracker.

### 3.3 Sanity check after rotation

Run:

```
curl -fsS https://<prod-domain>/api/public/health | jq .
```

Every subsystem should return `"status":"ok"`.

---

## 4. Monitoring & dashboards

### 4.1 In-app

- `/app/admin → System Health` — DB latency, queue depth, storage usage,
  recent security events. First stop for any live incident.
- `/app/admin → Security` — auth/rate-limit violations, filterable by
  severity.

### 4.2 External

| Dashboard               | URL                                | What to watch                             |
| ----------------------- | ---------------------------------- | ----------------------------------------- |
| Vercel Analytics        | vercel.com/<team>/ryzion/analytics | 4xx/5xx rate, TTFB, edge errors           |
| Supabase Reports        | Supabase Dashboard → Reports       | DB CPU, connections, slow queries         |
| Cloudflare Analytics    | dash.cloudflare.com                | Cache hit rate, WAF blocks, origin errors |
| B2 Reports              | secure.backblaze.com               | Bandwidth, request count, storage size    |
| Sentry (if wired)       | sentry.io/<org>/ryzion             | Uncaught exceptions, release health       |
| Better Stack (if wired) | betterstack.com                    | Uptime, log tail                          |

### 4.3 Health endpoints

- `GET /api/public/live` — liveness (should always 200 while the process is up).
- `GET /api/public/ready` — readiness (200 once DB reachable).
- `GET /api/public/health` — deep probe (DB, queue, storage, security).

Cloudflare uptime monitor pings `/api/public/ready` every 60s.

---

## 5. Backup & restore

Full detail: `docs/BACKUPS_AND_DR.md`.

### 5.1 What is backed up

| Asset                        | Mechanism                                                | Retention                    |
| ---------------------------- | -------------------------------------------------------- | ---------------------------- |
| Postgres (all tables + auth) | Supabase automatic daily backup + Point-in-Time-Recovery | 7 days PITR, 30 days daily   |
| B2 objects                   | Bucket versioning + lifecycle rules                      | 30 days for deleted versions |
| Migrations                   | Git (`supabase/migrations/`)                             | forever                      |
| Env/secrets                  | Provider secrets store                                   | forever, rotate per §3.2     |
| SSL certs                    | Cloudflare / Vercel edge                                 | 90 days, auto-managed        |
| Domain names                 | Cloudflare Registrar                                     | annual, auto-renew           |
| Code history                 | Git (main)                                               | standard git branch rules    |

### 5.2 Restoring from backup (Database)

1. Supabase Dashboard → Database → Backups → pick a timestamp within PITR window.
2. Choose **restore into a new project** (never in-place on prod).
3. Point staging at the restored project, verify data.
4. If restore is required in prod, coordinate the DNS/URL swap:
   - Update `SUPABASE_URL` and keys in Vercel prod env.
   - Redeploy frontend so edge picks up new env.
5. Announce completion in incident channel; file post-mortem.

### 5.3 Restoring storage objects

Bulk: `b2 ls b2://ryzion-media-prod --versions --recursive`
then `b2 copy-file-by-id <version-id> ryzion-media-prod <key>` for each
object. Scripted recipe in `docs/BACKUPS_AND_DR.md`.

### 5.4 Backup drill

Quarterly. Restore prod snapshot into a scratch project, run
`docs/PRODUCTION_CHECKLIST.md → Feature smoke`, then destroy the scratch
project. Log the drill outcome in `docs/CHANGELOG.md`.

---

## 6. Incident response

### 6.1 Severity levels

| Sev   | Definition                                | Response time        |
| ----- | ----------------------------------------- | -------------------- |
| SEV-1 | Total outage or data loss risk            | Immediate, all-hands |
| SEV-2 | Major feature broken for many users       | < 30 min             |
| SEV-3 | Minor feature degraded, workaround exists | < 4 h business       |
| SEV-4 | Cosmetic / low impact                     | Next sprint          |

### 6.2 First 15 minutes (SEV-1/2)

1. **Acknowledge** in incident channel. Assign a single Incident Commander.
2. **Assess blast radius** — check `/api/public/health`, Vercel error rate,
   Supabase status page, Cloudflare status.
3. **Contain** — if a bad deploy caused it, rollback immediately (§2). Do
   not attempt a fix-forward under fire.
4. **Communicate** — post status update every 15 minutes. Even "still
   investigating" counts.

### 6.3 During the incident

- Do NOT ship experimental fixes on the hotpath. Every change goes through
  §9 Hotfix workflow.
- Preserve evidence: screenshot dashboards, capture log excerpts, note
  timestamps.

### 6.4 After the incident

1. Restore normal operations, confirm via health checks.
2. Write post-mortem within 48 h using template in
   `docs/KNOWN_ISSUES.md`. Focus on process, not blame.
3. File follow-up tickets for prevention.

---

## 7. Log locations

### 7.1 Runtime

| Source                        | Where                                                                       |
| ----------------------------- | --------------------------------------------------------------------------- |
| SSR / server-fn stdout+stderr | Vercel → Deployments → Functions → Logs                                     |
| Supabase Postgres logs        | Supabase Dashboard → Logs → Database                                        |
| Supabase Auth logs            | Supabase Dashboard → Logs → Auth                                            |
| Realtime                      | Supabase Dashboard → Logs → Realtime                                        |
| B2 access logs                | B2 console → bucket → Reports                                               |
| Cloudflare edge               | dash.cloudflare.com → Logs (Enterprise only)                                |
| Structured app logs           | via `src/lib/observability/logger.server.ts` → Better Stack (if configured) |

### 7.2 Correlation

Every server-fn request emits a `request_id` header (`x-req-id`) that flows
into structured logs. When a user reports a bug, ask for the `request_id`
from DevTools → Network → response headers to jump straight to the trace.

### 7.3 PII

Logs must never contain: raw passwords, service-role keys, full JWTs,
customer email bodies, or Razorpay signing secrets. The logger redacts
known keys; audit before adding new log sites.

---

## 8. Queue management

Framework lives in `src/lib/jobs/`. Storage is the `jobs` table; leasing is
via the `claim_jobs` RPC. Kinds:
`email`, `thumbnail`, `notification`, `ai`, `export`, `storage_cleanup`.

### 8.1 Inspect queue

```sql
select kind, status, count(*)
from public.jobs
group by 1, 2
order by 1, 2;
```

Or open `/app/admin → System Health → Queues`.

### 8.2 Stuck jobs

A job stuck in `running` past its `locked_until` will be re-claimed
automatically on next worker tick. If a job repeatedly fails:

```sql
select id, kind, attempts, last_error
from public.jobs
where status = 'failed'
order by updated_at desc
limit 20;
```

To retry a specific failed job:

```sql
update public.jobs
set status = 'pending', attempts = 0, run_at = now(), locked_until = null
where id = '<id>';
```

To purge dead jobs (older than 30 days, failed):

```sql
delete from public.jobs where status = 'failed' and updated_at < now() - interval '30 days';
```

### 8.3 Scaling workers

Workers run inside scheduled server routes triggered by `pg_cron`. If
backlog grows, temporarily lower the cron interval (e.g. every minute
instead of every 5) via `cron.alter_job`. Do not spawn ad-hoc workers.

---

## 9. Hotfix workflow

For SEV-1/2 patches that cannot wait for normal release:

1. Branch off `main` — never off a feature branch.
2. **Smallest possible diff.** No refactors. No dependency bumps.
3. Local verification: `bun run build`, `tsgo`, and Playwright smoke against
   the affected route.
4. Open PR, tag with `hotfix`. Require 1 reviewer even under time pressure.
5. Merge. Vercel builds. Promote immediately per §1.1.
6. Verify with `/api/public/health` and the failing user's exact repro.
7. Backport to any release branch if we run them.
8. Within 24 h: raise a "root cause" ticket and add a regression test.

---

## 10. Storage maintenance

### 10.1 Key layout (enforced)

```
org/{orgId}/events/{eventId}/gallery/{filename}
org/{orgId}/events/{eventId}/contracts/{filename}
org/{orgId}/avatars/{filename}
org/{orgId}/exports/{filename}
```

Any object outside this pattern is a bug — file a ticket, do not delete
without confirming ownership.

### 10.2 Signed URL TTL

Hard-capped at 15 minutes in `src/lib/storage-b2.server.ts`. Never widen
without a security review.

### 10.3 Orphan cleanup

Nightly `storage_cleanup` job compares `storage_assets` rows against B2
listings and marks orphans. Manual sweep:

```sql
select count(*) from public.storage_assets where deleted_at is not null
  and updated_at < now() - interval '7 days';
```

Then confirm and hard-delete via a maintenance server function — never
`DELETE` from prod SQL directly on this table (RLS trigger cascade risk).

### 10.4 Cost monitoring

B2 console → Reports weekly. If bandwidth spikes, check `/app/admin →
System Health → Storage` for hot assets and confirm Cloudflare cache is
proxying (`CF-Cache-Status: HIT` on GETs).

---

## 11. Database maintenance

### 11.1 Vacuum & analyze

Supabase runs autovacuum. Manual `VACUUM ANALYZE` only when advised by
Supabase support or after a large purge.

### 11.2 Slow queries

`Supabase Dashboard → Reports → Slow queries`. Anything over 500 ms should
get an index or a query rewrite. Prefer covering indexes on
`(organization_id, <filter col>)` because every RLS policy filters by org.

### 11.3 Connection pool

If saturating pooler connections, first check for a leaked long-running
transaction in `pg_stat_activity`. Kill with `pg_terminate_backend(pid)`
only if idle-in-transaction > 5 min.

### 11.4 Rate-limit table

`rate_limits` is pruned by the `rl_prune()` function. Cron runs it every
15 min. If the table balloons, run `select public.rl_prune();` manually.

### 11.5 Migrations

- Additive first (new nullable column, new table).
- Backfill in a separate migration.
- Constrain (NOT NULL, FK) in a third migration once app code is deployed.
- Every `CREATE TABLE public.X` must include `GRANT` + `ENABLE RLS` + at
  least one `CREATE POLICY` in the same migration.

---

## 12. User support procedures

### 12.1 Ticket triage

Support tickets land in the `support_tickets` table via the Client Portal
form. Superadmin surface: `/app/admin → Support`. Assign an owner, tag
severity, resolve within SLA.

### 12.2 Common asks & runbooks

| Ask                        | Procedure                                                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| "I can't sign in"          | 1. Confirm email in `auth.users`. 2. Check `security_events` for lockouts. 3. Send password reset from `/app/admin → Users`. |
| "My data is gone"          | 1. Confirm `organization_id` matches. 2. Check `storage_assets.deleted_at`. 3. If truly lost → §5.2.                         |
| "Move me to another org"   | Use admin UI's role management; never manually mutate `organization_members`.                                                |
| "Delete my account (GDPR)" | Admin UI → Users → Soft delete; hard-delete after 30-day grace via maintenance function. Log in audit trail.                 |
| "Payment failed"           | Cross-check Razorpay dashboard. Never manually mark `payments.status = 'paid'`.                                              |

### 12.3 Impersonation

There is **no login-as-user** feature. If a customer's issue requires
seeing their view, ask them to share a screen recording. Never
`update auth.users` password directly.

### 12.4 PII requests

Export (GDPR SAR): run the `export_user_data` server function; delivers
signed URL to the requester's verified email. Never email raw JSON.

---

## 13. Release process

### 13.1 Cadence

- **Frontend:** rolling. Ship as soon as CI + review pass.
- **Backend / DB:** batched. Aim for one migration set per business day so
  rollbacks are targeted.

### 13.2 Versioning

Update `docs/CHANGELOG.md` in the same PR that makes a user-visible
change. Use `Added` / `Changed` / `Fixed` / `Removed` / `Security`
sections.

### 13.3 Feature flags

Enable a new module by writing to the org's `settings.modules_enabled`
JSON. Never gate features by code branch — gate by data.

### 13.4 Communication

- Breaking API change → 2 weeks notice via in-app banner (`preview-banner`
  pattern) and email.
- Scheduled downtime → 72 h notice, plus status page update.

---

## 14. Disaster recovery

### 14.1 Recovery objectives

- **RTO (Recovery Time Objective):** 2 hours for full service restore.
- **RPO (Recovery Point Objective):** ≤ 5 minutes data loss (PITR window).

### 14.2 Scenarios

| Scenario               | Playbook                                                                                                                                                                                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel outage          | Cloudflare page rule serves static maintenance page. No DB write available. Wait for Vercel or fail over to Cloudflare Pages (procedure in `docs/DEPLOYMENT.md`).                                                                                                   |
| Supabase outage        | App shows read-only cached data via SW. Wait for Supabase; no DIY failover. Communicate every 15 min.                                                                                                                                                               |
| B2 outage              | Uploads queue via `storage_pipeline_jobs`; reads fall back to Supabase Storage if provisioned. Otherwise galleries show placeholders.                                                                                                                               |
| Data corruption        | §5.2 PITR restore into new project, cut over env vars.                                                                                                                                                                                                              |
| Region loss            | Provision Supabase in alternate region from latest daily backup. Restore B2 from cross-region replica. Update DNS via Cloudflare. Expected total time ≈ 4 h; documented separately in `docs/BACKUPS_AND_DR.md`.                                                     |
| Credentials compromise | 1. Rotate `SUPABASE_SERVICE_ROLE_KEY` in provider settings. 2. Rotate B2 application key. 3. Rotate Razorpay keys. 4. Revoke all sessions: `select auth.sign_out_all_users();` (custom fn). 5. Force password reset for admin accounts. 6. Audit `security_events`. |

### 14.3 DR contact tree

1. Incident Commander (on-call engineer)
2. CTO
3. Founder
4. Legal (if PII exposure suspected — within 72 h GDPR clock)

### 14.4 Post-DR

- File post-mortem within 48 h.
- Update this runbook with anything that went wrong or was unclear.
- Schedule follow-up drill within 30 days.

---

## Appendix A — Quick command reference

```bash
# Health
curl -fsS https://<domain>/api/public/health | jq .

# Queue snapshot (via supabase read tool or psql)
select kind, status, count(*) from public.jobs group by 1,2;

# Force queue retry of a stuck job
update public.jobs set status='pending', attempts=0, run_at=now(), locked_until=null where id='<id>';

# Prune rate limits
select public.rl_prune();

# Slow query check
select query, calls, mean_exec_time from pg_stat_statements order by mean_exec_time desc limit 20;

# Terminate a stuck backend
select pg_terminate_backend(<pid>);
```

## Appendix B — Related docs

- `docs/DEPLOYMENT.md` — deploy specifics per platform
- `docs/ENVIRONMENT_VARIABLES.md` — full env var matrix
- `docs/BACKUPS_AND_DR.md` — backup mechanics & DR playbooks
- `docs/JOBS.md` — job framework internals
- `docs/OBSERVABILITY.md` — logging + tracing + metrics
- `docs/SECURITY.md` / `docs/SECURITY_AUDIT.md` — security posture
- `docs/PRODUCTION_CHECKLIST.md` — pre-release gate
- `docs/ROLLBACK_PLAN.md` — rollback details per subsystem
- `docs/KNOWN_ISSUES.md` — post-mortem template + open risks
