# Deployment

Ryzion has two supported deployment targets. Both run the same build.

| Target | Runtime | DB | Storage | Use when |
|---|---|---|---|---|
| **Lovable Cloud** (managed) | Cloudflare Workers | Managed Supabase | Backblaze B2 | Zero-ops, fastest path |
| **Vercel + own Supabase** | Vercel Serverless / Edge | Your Supabase project | Backblaze B2 | Full control, custom infra |

## Lovable Cloud path

1. Open the project.
2. Add all required secrets under **Cloud → Secrets** (see `docs/environment.md`).
3. Click **Publish** in the top-right of the editor.
4. Bind a custom domain under **Project Settings → Domains**.

Backend changes (migrations, edge functions, server functions) deploy
immediately. Frontend changes need the **Update** button in the Publish
dialog.

## Vercel path

Full checklist in `docs/vercel.md`. Summary:

1. Push repo to GitHub.
2. Vercel → **Add New → Project** → import repo.
3. Set env vars for Production and Preview (see `docs/environment.md`).
4. Deploy.
5. Add custom domain, point DNS via Cloudflare (orange cloud).
6. Add DNS for Resend (SPF + DKIM) — see Resend dashboard.

## Pre-launch checklist

- [ ] All secrets in the platform's env-var UI (`.env.example` is the source of truth for names).
- [ ] Backblaze bucket private, CORS configured for production origin.
- [ ] Supabase RLS enabled on every business table (verify with `SELECT relname FROM pg_class WHERE relrowsecurity = false AND relnamespace = 'public'::regnamespace`).
- [ ] `docs/backblaze-storage.md` completed (bucket + key created).
- [ ] `POST /api/public/health` returns 200.
- [ ] Sign-up / sign-in / password reset roundtrip works on production URL.
- [ ] Upload a real photo end-to-end → row appears in `storage_assets`, event in `storage_audit_events`.
- [ ] Razorpay live keys present; webhook secret set; webhook URL configured in Razorpay dashboard.
- [ ] Resend sender verified; a real send lands in the inbox.
- [ ] Cloudflare zone active with orange cloud on app + cdn hosts.
- [ ] Sentry DSN wired (optional but strongly recommended).
- [ ] Backup: Supabase PITR enabled, B2 file versioning on.

## Rollback

- **Frontend** (Vercel): Deployments → last good → **Promote to Production**.
- **Frontend** (Lovable): use the Version history sidebar.
- **Database**: Supabase → Database → Backups → **Restore point-in-time**.
- **Storage**: B2 keeps prior versions per your bucket's lifecycle rule.

## Zero-downtime deploys

Both targets use immutable deployments. New builds serve from a fresh
Worker/Lambda; old versions keep serving in-flight requests until they
drain. No user-facing pause.

## Operational runbook

Day-two operations live in `docs/OPERATIONS_RUNBOOK.md` — incidents,
backups, log locations, on-call rotation.
