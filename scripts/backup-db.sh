#!/usr/bin/env bash
#
# Daily Postgres backup for the Supabase database.
#
# Supabase's free tier has NO managed backups, so we take our own: pg_dump the
# database, upload a dated compressed dump to Backblaze B2 (S3-compatible, the
# same store the app already uses for media), and keep only the most recent N.
#
# Required env (never commit these — use a secret manager / CI secrets):
#   SUPABASE_DB_URL             Postgres connection string. In the Supabase
#                               dashboard: Settings -> Database -> Connection
#                               string -> URI. Use the "Session pooler" or
#                               "Direct connection" string (port 5432) — the
#                               transaction pooler (port 6543) does NOT work
#                               with pg_dump. It contains the DB password.
#   BACKBLAZE_KEY_ID            B2 application key id (reused from the app env).
#   BACKBLAZE_APPLICATION_KEY   B2 application key.
#   BACKBLAZE_ENDPOINT          e.g. s3.us-east-005.backblazeb2.com (no scheme).
# Optional:
#   BACKUP_BUCKET               B2 bucket for backups (default: BACKBLAZE_BUCKET).
#                               A separate bucket from media is recommended.
#   BACKUP_PREFIX               key prefix within the bucket (default: db-backups).
#   BACKUP_KEEP                 how many dumps to retain (default: 7).
#
# Dependencies: pg_dump (postgresql-client / libpq) and the AWS CLI (aws).
#   macOS:  brew install libpq awscli && brew link --force libpq
#
# Usage:  bash scripts/backup-db.sh
# Restore (into a fresh, empty database):
#   pg_restore --no-owner --no-privileges -d "<TARGET_DB_URL>" ryzion-db-<stamp>.dump

set -euo pipefail

require() { [ -n "${!1:-}" ] || { echo "ERROR: $1 is not set" >&2; exit 1; }; }
require SUPABASE_DB_URL
require BACKBLAZE_KEY_ID
require BACKBLAZE_APPLICATION_KEY
require BACKBLAZE_ENDPOINT

BUCKET="${BACKUP_BUCKET:-${BACKBLAZE_BUCKET:-}}"
[ -n "$BUCKET" ] || { echo "ERROR: set BACKUP_BUCKET (or BACKBLAZE_BUCKET)" >&2; exit 1; }
PREFIX="${BACKUP_PREFIX:-db-backups}"
KEEP="${BACKUP_KEEP:-7}"

command -v pg_dump >/dev/null 2>&1 || { echo "ERROR: pg_dump not found (install postgresql-client / libpq)" >&2; exit 1; }
command -v aws >/dev/null 2>&1 || { echo "ERROR: aws CLI not found (install awscli)" >&2; exit 1; }

STAMP="$(date -u +%Y-%m-%d-%H%M)"
FILE="ryzion-db-${STAMP}.dump"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "[backup] dumping database -> ${FILE}"
pg_dump "$SUPABASE_DB_URL" --no-owner --no-privileges -Fc -f "${TMP}/${FILE}"
SIZE="$(du -h "${TMP}/${FILE}" | cut -f1)"
echo "[backup] dump complete (${SIZE})"

# B2 is S3-compatible: the AWS CLI reaches it with --endpoint-url and the B2 key as AWS creds.
export AWS_ACCESS_KEY_ID="$BACKBLAZE_KEY_ID"
export AWS_SECRET_ACCESS_KEY="$BACKBLAZE_APPLICATION_KEY"
# BACKBLAZE_ENDPOINT may be stored with or without a scheme; normalise to exactly one https://.
EP="https://${BACKBLAZE_ENDPOINT#http*://}"
DEST="s3://${BUCKET}/${PREFIX}/${FILE}"

echo "[backup] uploading -> ${DEST}"
aws s3 cp "${TMP}/${FILE}" "$DEST" --endpoint-url "$EP"

# Prune to the newest KEEP. The date stamp in the name sorts lexically, so the
# oldest keys are at the top. `|| true` keeps the first-ever run (no matches) alive.
echo "[backup] pruning to the newest ${KEEP}"
aws s3 ls "s3://${BUCKET}/${PREFIX}/" --endpoint-url "$EP" \
  | awk '{print $4}' | { grep -E '^ryzion-db-.*\.dump$' || true; } | sort > "${TMP}/keys.txt"
COUNT="$(wc -l < "${TMP}/keys.txt" | tr -d ' ')"
if [ "$COUNT" -gt "$KEEP" ]; then
  head -n "$((COUNT - KEEP))" "${TMP}/keys.txt" | while read -r k; do
    [ -n "$k" ] || continue
    echo "[backup] deleting old ${k}"
    aws s3 rm "s3://${BUCKET}/${PREFIX}/${k}" --endpoint-url "$EP"
  done
fi

echo "[backup] done: ${DEST} (${SIZE}); retaining ${KEEP} most recent"
