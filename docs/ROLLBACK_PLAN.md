# ROLLBACK_PLAN

## Code (Vercel)

1. Vercel → Project → **Deployments**.
2. Locate the last known-good deployment.
3. **... → Promote to Production**. Instant swap.
4. Revert offending commit on `main` afterwards.

## Database (Supabase)

- Never restore a lower-env DB into prod.
- For a bad migration: author a **compensating migration** that inverts the change; replay in order.
- Point-in-time restore: Supabase Pro dashboard → Database → Backups (max 7 days on Pro).

## Storage (Backblaze B2)

- Bucket lifecycle rule: keep prior versions **30 days**.
- Restore a file: Backblaze UI → Browse Files → version history → **Restore**.
- Bulk restore: `b2 sync --keepDaysOrDelete 30 ...`.

## Storage provider swap-back

If B2 misbehaves:

1. Set `STORAGE_PROVIDER=supabase` in Vercel → redeploy (30 s).
2. Existing `storage_assets.path` rows keep resolving from Supabase Storage (kept as warm mirror).

## Auth

- Broken Google OAuth: disable provider in Supabase Auth; users fall back to email/password.
- Compromised super admin: rotate password via `admin-users.functions.ts` → `resetPassword`, then re-seed via `/api/public/seed-dev-admin` (dev only).

## Cloudflare

- WAF false positive: **Security → Events** → find rule → **Add exception**.
- Cache poisoning: **Caching → Configuration → Purge Everything**.

## Incident channels

- Vercel status: <https://vercel-status.com>
- Supabase status: <https://status.supabase.com>
- Backblaze status: <https://status.backblaze.com>
- Cloudflare status: <https://www.cloudflarestatus.com>
