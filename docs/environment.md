# Environment Variables

## Where secrets live

| Environment        | Where                           | Notes                              |
| ------------------ | ------------------------------- | ---------------------------------- |
| Local dev          | `.env` (git-ignored)            | copy from `.env.example`           |
| Vercel             | Project → Environment Variables | set per env (Prod / Preview / Dev) |
| Cloudflare Workers | `wrangler secret put`           | only if self-hosting               |

**Never commit real values.** Only `.env.example` — with names, not values —
lives in git.

## Full variable reference

| Name                            | Owner      | Required         | Server-only | Notes                                                        |
| ------------------------------- | ---------- | ---------------- | ----------- | ------------------------------------------------------------ |
| `NODE_ENV`                      | app        | yes              | no          | `production` in prod                                         |
| `VITE_APP_ENV`                  | app        | yes              | no          | `development` / `staging` / `production` — drives env banner |
| `SITE_URL`                      | app        | yes              | no          | public URL of marketing site                                 |
| `APP_URL`                       | app        | yes              | no          | public URL of the app                                        |
| `CDN_URL`                       | app        | no               | no          | Cloudflare hostname for `cdn.ryzion.app`                     |
| `VITE_SUPABASE_URL`             | Supabase   | yes              | no          | client-visible                                               |
| `VITE_SUPABASE_ANON_KEY`        | Supabase   | yes              | no          | client-visible                                               |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase   | yes              | no          | new-format key                                               |
| `SUPABASE_URL`                  | Supabase   | yes              | yes         | server mirror                                                |
| `SUPABASE_ANON_KEY`             | Supabase   | yes              | yes         | server mirror                                                |
| `SUPABASE_PUBLISHABLE_KEY`      | Supabase   | yes              | yes         | server mirror                                                |
| `SUPABASE_SERVICE_ROLE_KEY`     | Supabase   | yes              | yes         | **service role** — RLS-bypassing; never expose               |
| `SUPABASE_DB_URL`               | Supabase   | yes              | yes         | pooled Postgres                                              |
| `DATABASE_URL`                  | Supabase   | yes              | yes         | pooled (6543) — used by drivers                              |
| `DIRECT_URL`                    | Supabase   | yes              | yes         | direct (5432) — migrations                                   |
| `JWT_SECRET`                    | app        | yes              | yes         | 32+ char random, rotate on incident                          |
| `SESSION_SECRET`                | app        | yes              | yes         | 32+ char random                                              |
| `STORAGE_PROVIDER`              | app        | yes              | yes         | `b2` in production                                           |
| `VITE_STORAGE_BUCKET`           | app        | yes              | no          | display name for storage UI                                  |
| `BACKBLAZE_BUCKET`              | B2         | yes*             | yes         | *when `STORAGE_PROVIDER=b2`                                  |
| `BACKBLAZE_ENDPOINT`            | B2         | yes*             | yes         | e.g. `https://s3.us-west-004.backblazeb2.com`                |
| `BACKBLAZE_REGION`              | B2         | yes*             | yes         | e.g. `us-west-004`                                           |
| `BACKBLAZE_KEY_ID`              | B2         | yes*             | yes         | bucket-scoped key                                            |
| `BACKBLAZE_APPLICATION_KEY`     | B2         | yes*             | yes         | bucket-scoped secret                                         |
| `BACKBLAZE_PUBLIC_URL`          | B2         | no               | no          | Cloudflare-fronted origin                                    |
| `OPENROUTER_API_KEY`            | OpenRouter | yes              | yes         | AI Gateway                                                   |
| `ZEPTOMAIL_API_KEY`             | ZeptoMail  | yes              | yes         | transactional email; one Mail Agent key per env              |
| `EMAIL_FROM`                    | app        | no               | no          | defaults to `Ryzion OS <noreply@ryzionos.com>`               |
| `RESEND_API_KEY`                | Resend     | no               | yes         | fallback only when `ZEPTOMAIL_API_KEY` is unset; to remove   |
| `RAZORPAY_KEY_ID`               | Razorpay   | yes              | yes         | live in prod, test in dev/staging                            |
| `RAZORPAY_KEY_SECRET`           | Razorpay   | yes              | yes         | payments-guard blocks live in non-prod                       |
| `RAZORPAY_WEBHOOK_SECRET`       | Razorpay   | yes              | yes         | HMAC verify webhooks                                         |
| `SENTRY_DSN`                    | Sentry     | no               | mixed       | client + server                                              |
| `POSTHOG_KEY`                   | PostHog    | no               | no          | client analytics                                             |
| `POSTHOG_HOST`                  | PostHog    | no               | no          | usually `https://us.i.posthog.com`                           |
| `DEV_SUPER_ADMIN_EMAIL`         | app        | dev/staging only | yes         | bootstraps platform admin                                    |
| `DEV_SUPER_ADMIN_PASSWORD`      | app        | dev/staging only | yes         | do not set in production                                     |

## Rotation policy

| Secret                          | Rotate every | Trigger                                       |
| ------------------------------- | ------------ | --------------------------------------------- |
| `JWT_SECRET` / `SESSION_SECRET` | 180 days     | any employee off-boarding                     |
| Backblaze keys                  | 90 days      | any employee off-boarding                     |
| Supabase service role           | 90 days      | any employee off-boarding, using the Cloud UI |
| Razorpay                        | on request   | Razorpay policy                               |
| ZeptoMail agent keys            | 90 days      | employee off-boarding                         |
