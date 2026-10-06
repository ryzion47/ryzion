# Derivative cron Worker

A **free** background thumbnail pipeline. A Cloudflare **Cron Trigger** (available on the free
Workers plan) periodically POSTs to the app's `/api/public/process-derivatives` endpoint, which
renders a small batch of image derivatives (thumb/webp/avif) with Sharp on Vercel and marks the
jobs done.

Why this design (vs. Cloudflare Queues):

- **Free** — Cron Triggers need no paid add-on; Queues require Workers Paid.
- **No per-image transformation cost** — rendering stays on Vercel/Sharp, so it never touches the
  Cloudflare Image Transformations quota (which only the on-the-fly CDN resize fallback uses).
- **No app changes** — `finalizeUpload` already enqueues jobs into `storage_pipeline_jobs`; this
  just drains that queue on a schedule, off the web-request path (so no 524s).
- **Reliable for HEIC** — Sharp decodes HEIC → WebP, which browsers can actually display.

Each call uses a small `DRAIN_LIMIT` so it finishes under Cloudflare's ~100s edge limit. The app
endpoint claims jobs `FOR UPDATE SKIP LOCKED`, so overlapping runs divide the queue safely.

## Setup

Secrets are per-environment and must match the app's worker secret for that environment.

### Dev

```bash
cd workers/derivative-cron
npm install
npx wrangler deploy
npx wrangler secret put DRAIN_SECRET        # value = dev app's DERIVATIVES_WORKER_SECRET (or CRON_SECRET)
```

### Production

```bash
cd workers/derivative-cron
npx wrangler deploy --env production
npx wrangler secret put DRAIN_SECRET --env production   # value = PROD app's secret
```

## Verify

Manually trigger a drain (same secret as the Authorization header):

```bash
curl -sS -X POST "https://ryzion-derivative-cron.<your-workers-subdomain>.workers.dev" \
  -H "authorization: Bearer <DRAIN_SECRET>"
# → {"ok":true,"rounds":1,"lastClaimed":6}   (lastClaimed:0 means the queue is empty)
```

Watch the scheduled runs:

```bash
npx wrangler tail             # dev
npx wrangler tail --env production
```

## Tuning

- `DRAIN_LIMIT` (wrangler.toml `vars`): jobs per call. ~9s/job, so keep it so `LIMIT × 9s` stays
  comfortably under 100s (6 ≈ 54s). Raising it drains faster but risks a 524 if a batch runs long.
- `crons`: `*/2 * * * *` is every 2 minutes. Lower the interval to drain backlogs faster.
- At very large scale, revisit with Cloudflare Queues (paid) + a per-asset render endpoint.
