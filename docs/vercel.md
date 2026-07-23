# Vercel Deployment

Ryzion's frontend and TanStack Start SSR run on **either** Cloudflare
Workers **or** Vercel (self-hosted
promotion target). This doc covers the Vercel path.

The same code runs unchanged on both because every server function uses
fetch, aws4fetch, and Web Crypto — no Node-only dependencies.

## 1. Import the project

1. Push the repo to GitHub / GitLab.
2. In Vercel: **Add New → Project → Import your repo**.
3. Framework preset: **Other** (TanStack Start ships its own Vite config).
4. Build command: (leave default from `package.json`).
5. Output directory: `.output/public` — matches the TanStack Start build.

## 2. Environment variables

Set every variable from `.env.example` for Production **and** Preview
(Preview inherits from Production unless overridden — set staging values
explicitly).

Required for production:

| Variable                                       | Value                           | Notes                 |
| ---------------------------------------------- | ------------------------------- | --------------------- |
| `SITE_URL`                                     | `https://ryzion.app`            | canonical URL         |
| `APP_URL`                                      | `https://app.ryzion.app`        | app URL               |
| `VITE_SUPABASE_URL` / `SUPABASE_URL`           | your Supabase project URL       |                       |
| `VITE_SUPABASE_ANON_KEY` / `SUPABASE_ANON_KEY` | your anon key                   |                       |
| `SUPABASE_SERVICE_ROLE_KEY`                    | service role                    | server-only           |
| `DATABASE_URL`                                 | pooled Postgres URL (port 6543) | for prisma/pg queries |
| `DIRECT_URL`                                   | direct URL (port 5432)          | migrations only       |
| `JWT_SECRET`                                   | 32+ char random                 | app-issued            |
| `SESSION_SECRET`                               | 32+ char random                 | app-issued            |
| `STORAGE_PROVIDER`                             | `b2`                            |                       |
| `BACKBLAZE_*`                                  | see `docs/backblaze-storage.md` | five variables        |
| `RESEND_API_KEY`                               | Resend server API key           |                       |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`      | Razorpay live keys              |                       |
| `RAZORPAY_WEBHOOK_SECRET`                      | webhook signing secret          | HMAC verification     |
| `OPENROUTER_API_KEY`                           | AI Gateway                      |                       |

## 3. Custom domain

**Project Settings → Domains → Add** the apex + `app.` subdomain. Vercel
issues Let's Encrypt certs automatically. Point DNS at Cloudflare and
proxy through the orange cloud for CDN + DDoS + Bandwidth Alliance.

## 4. `vercel.json`

The repo ships one already. It sets long-lived immutable cache headers on
`/assets/*` and forces the `/api/public/*` webhook prefix to run as a
serverless function.

## 5. Verify

After first deploy:

- `curl https://<vercel-url>/api/public/health` → 200 JSON
- Open `/app`, sign in, upload an image → check `storage_audit_events`.
- Trigger a Razorpay test payment → check webhook logs.

## 6. Rollback

Vercel keeps every deployment. **Deployments → find last good → Promote to
Production**. Instant, no rebuild.

## 7. Preview branches

Every non-`main` branch gets a preview URL. Configure Backblaze CORS to
allow the exact preview domain or move preview uploads to a separate
`ryzion-preview` bucket to keep production data clean.

## 8. Multi-Environment Setup (Hobby Plan)

For full environment isolation (distinct databases, keys, and domains) on a Hobby account, create **three separate projects** in Vercel pointing to this single repository:

* **Production (`ryzion`)**: Tracks the `main` branch.
* **Testing (`ryzion-test`)**: Tracks the `testing` branch.
* **Development (`ryzion-dev`)**: Tracks the `develop` branch.

### Step-by-Step Branch Setup in Vercel
1. Add a new project in Vercel and import this repository.
2. Go to the project's **Settings -> Environments -> Production** (or **Settings -> Git** on older layouts).
3. Under **Branch Tracking**, change the branch from `main` to your target branch (`develop` or `testing`) and click **Save**.
4. Go to **Deployments** and select **Redeploy** to trigger a build of the correct branch.

