# VERCEL_SETUP

## Import

1. Vercel Dashboard → **Add New → Project → Import** from GitHub.
2. Framework preset: **Other** (auto-detected via `vercel.json`).
3. Build command: `bun run build` · Install: `bun install` · Output: `.output/public`.

## Environment variables

Add every key from `ENVIRONMENT_VARIABLES.md` for **Development, Preview, Production** scopes. Server-only secrets (`SUPABASE_SERVICE_ROLE_KEY`, `BACKBLAZE_APPLICATION_KEY`, `RAZORPAY_*`, `OPENROUTER_API_KEY`) must **not** carry the `VITE_` prefix.

## Domain

1. Vercel → Project → **Domains** → add `app.ryzion.com`.
2. In Cloudflare DNS add `CNAME app → cname.vercel-dns.com` (DNS-only until first cert issues, then re-enable proxy).

## Deploys

- `main` → Production
- PR branches → Preview

## Runtime notes

- Server functions (`createServerFn`) run on Vercel serverless. No cold-start config required.
- Public API routes live under `src/routes/api/public/*` — no auth on that prefix; verify signatures inside the handler.
- No `sharp`, no `child_process`, no filesystem writes.

## Post-deploy

Run through `PRODUCTION_CHECKLIST.md`.
