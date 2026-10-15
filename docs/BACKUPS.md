# Database Backups

Supabase's free tier has **no managed backups**, so we take our own until the prod
project moves to Supabase Pro (which adds daily backups / PITR). See the upgrade
thresholds in [BUSINESS_MODEL.md](BUSINESS_MODEL.md#4-infrastructure-cost--upgrade-thresholds).

[`scripts/backup-db.sh`](../scripts/backup-db.sh) runs `pg_dump`, uploads a dated
compressed dump to Backblaze B2 (the S3-compatible store the app already uses), and
keeps the most recent 7.

## One-time setup

1. **Get the connection string.** Supabase dashboard → **Settings → Database →
   Connection string → URI**. Use the **Session pooler** or **Direct connection**
   (port **5432**). The **transaction pooler (6543) will not work** with `pg_dump`.

2. **(Recommended) make a separate B2 bucket** for backups, e.g. `ryzion-backups`,
   so a media key leak can't reach them. A key scoped to just that bucket is ideal.

3. **Install the tools** (local runs):
   ```bash
   brew install libpq awscli && brew link --force libpq
   ```

## Run it manually

```bash
SUPABASE_DB_URL="postgresql://postgres.[ref]:[PASSWORD]@...pooler.supabase.com:5432/postgres" \
BACKBLAZE_KEY_ID="…" BACKBLAZE_APPLICATION_KEY="…" \
BACKBLAZE_ENDPOINT="s3.us-east-005.backblazeb2.com" BACKUP_BUCKET="ryzion-backups" \
bash scripts/backup-db.sh
```

Keep the secrets in your shell env or a secret manager — never in a committed file.

## Daily, hands-off (GitHub Actions)

[`.github/workflows/db-backup.yml`](../.github/workflows/db-backup.yml) runs the script
every day at 01:00 UTC. It is **inert until you add these repo secrets** (Settings →
Secrets and variables → Actions):

- `SUPABASE_DB_URL`
- `BACKBLAZE_KEY_ID`, `BACKBLAZE_APPLICATION_KEY`, `BACKBLAZE_ENDPOINT`
- `BACKUP_BUCKET`

Then run it once from the Actions tab (**Run workflow**) to confirm it works.

**Local cron alternative** (if you'd rather not use Actions) — runs daily at 02:00,
reading the vars from a non-committed env file:

```bash
0 2 * * * set -a; . "$HOME/.ryzion-backup.env"; set +a; bash /path/to/ryzion/scripts/backup-db.sh >> "$HOME/ryzion-backup.log" 2>&1
```

## Restore

Into a **fresh, empty** database (never over a live one):

```bash
pg_restore --no-owner --no-privileges -d "<TARGET_DB_URL>" ryzion-db-<stamp>.dump
```

Download a dump from B2 first with `aws s3 cp s3://<bucket>/db-backups/<file> . --endpoint-url https://<endpoint>`.

## Verify (do this once)

An untested backup is not a backup. After the first run, restore a dump into a throwaway
database and confirm the tables and row counts look right. Repeat occasionally.
