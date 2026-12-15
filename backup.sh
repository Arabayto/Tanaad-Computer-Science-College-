#!/usr/bin/env bash
# Nightly Postgres backup. Cron example (03:00 daily):
#   0 3 * * * /path/to/backup.sh >> /var/log/tanaad-backup.log 2>&1
# Then sync ~/tanaad-backups off-box (Cloudflare R2 free 10 GB via rclone,
# or Oracle Object Storage Always Free 20 GB). A backup on the same VM
# does not survive losing the VM.
set -euo pipefail
cd "$(dirname "$0")"
set -a; source .env; set +a
mkdir -p "$HOME/tanaad-backups"
STAMP=$(date +%F-%H%M)
docker compose exec -T db pg_dump -U "${POSTGRES_USER:-tanaad}" "${POSTGRES_DB:-tanaad}" \
  | gzip > "$HOME/tanaad-backups/tanaad-$STAMP.sql.gz"
# Keep 14 days locally
find "$HOME/tanaad-backups" -name 'tanaad-*.sql.gz' -mtime +14 -delete
echo "backup ok: tanaad-$STAMP.sql.gz"
