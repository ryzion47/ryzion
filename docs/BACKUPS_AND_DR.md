# Backups & Disaster Recovery

_Version_: 1.0 · Ryzion Production Hardening 3.0

## 1. What must be backed up

| Asset           | Where it lives              | Backup mechanism                                         | RPO    | RTO    |
| --------------- | --------------------------- | -------------------------------------------------------- | ------ | ------ |
| Postgres data   | Supabase                    | Daily automated backup (managed) + on-demand CSV exports | 24 h   | 1 h    |
| Auth users      | Supabase `auth.*`           | Included in Supabase backup                              | 24 h   | 1 h    |
| Storage objects | Backblaze B2 `ryzion-{env}` | B2 lifecycle + versioning + cross-region copy            | 24 h   | 4 h    |
| Env/secrets     | Platform Secrets            | Recorded in password manager under `Ryzion / {env}`      | manual | 30 min |
| Code            | Git (main)                  | Standard git remotes                                     | 0      | 0      |

## 2. Postgres

- **Managed daily backups** run automatically on Supabase.
- **On-demand export** (Supabase → Advanced Settings → Export Data) before every
  production migration or major release.
- **Point-in-time recovery** is available via Supabase support if enabled on
  the paid plan.
- **Table-level CSV export** for a specific investigation: use the read-only
  psql access to `\copy` a query result into a CSV.

## 3. Backblaze B2

- Enable **Object Lock** and **Versioning** on the `ryzion-prod` bucket.
- Configure a **lifecycle rule**:
  - keep last 3 versions of any object
  - transition non-current versions to cold class after 30 days
  - permanently delete non-current versions after 180 days
- Optionally schedule a nightly `rclone sync ryzion-prod:/ ryzion-prod-mirror:/`
  to a second B2 bucket in a different region.

## 4. Recovery playbook

| Scenario                | Response                                                                                                                            |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Accidental row deletion | Restore from the latest daily backup into a scratch DB, then re-insert the affected rows.                                           |
| Bad migration           | Roll forward with a corrective migration; if catastrophic, restore the whole DB from the previous daily backup.                     |
| B2 object deleted       | Restore the previous version via B2 console or `b2 restore-file-version`.                                                           |
| B2 bucket compromised   | Rotate B2 keys, restore from the mirror bucket, invalidate all signed URLs (15-min TTL means natural expiry within a quarter hour). |
| Full region outage      | Redeploy the Vercel frontend against the staging Supabase project temporarily; restore prod DB from backup once available.          |

## 5. Testing

Run a **quarterly restore drill**:

1. Spin up a scratch Supabase project.
2. Restore the most recent production backup.
3. Point a preview deploy at it and run the smoke checklist (`docs/PRODUCTION_CHECKLIST.md`).
4. Record time-to-restore in `docs/DR_TEST_LOG.md`.

A restore that has not been tested does not exist.
