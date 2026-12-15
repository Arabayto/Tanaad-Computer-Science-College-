#!/usr/bin/env bash
# Bootstrap Tanaad College on an Oracle Cloud Ubuntu VM.
# Usage: sudo ./oracle-bootstrap.sh portal.example.com
# If there is no domain yet, a hostname such as 203.0.113.10.sslip.io works
# for the first HTTPS deployment; replace it with the college domain later.
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo "Run this script with sudo." >&2
  exit 1
fi

DOMAIN=${1:-}
if [[ -z "$DOMAIN" || ! "$DOMAIN" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]]; then
  echo "Usage: sudo ./oracle-bootstrap.sh portal.example.com" >&2
  exit 1
fi

SOURCE_DIR=$(cd "$(dirname "$0")" && pwd)
APP_DIR=${APP_DIR:-/opt/tanaad}

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y \
  ca-certificates \
  curl \
  docker.io \
  openssl \
  rsync \
  ufw \
  unattended-upgrades

if ! docker compose version >/dev/null 2>&1; then
  apt-get install -y docker-compose-v2 || true
fi

if ! docker compose version >/dev/null 2>&1; then
  arch=$(dpkg --print-architecture)
  case "$arch" in
    amd64) compose_arch=x86_64 ;;
    arm64) compose_arch=aarch64 ;;
    *) echo "Unsupported architecture: $arch" >&2; exit 1 ;;
  esac
  install -d -m 0755 /usr/local/lib/docker/cli-plugins
  curl -fsSL \
    "https://github.com/docker/compose/releases/latest/download/docker-compose-linux-${compose_arch}" \
    -o /usr/local/lib/docker/cli-plugins/docker-compose
  chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
fi

systemctl enable --now docker
systemctl enable --now unattended-upgrades || true
timedatectl set-timezone Africa/Mogadishu || true

# Host firewall. The OCI security list / NSG must also allow TCP 22, 80, 443.
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

install -d -m 0755 "$APP_DIR"
if [[ "$SOURCE_DIR" != "$APP_DIR" ]]; then
  rsync -a --delete --exclude '.env' "$SOURCE_DIR"/ "$APP_DIR"/
fi
cd "$APP_DIR"
chmod +x backup.sh oracle-bootstrap.sh

if [[ ! -f .env ]]; then
  postgres_password=$(openssl rand -hex 24)
  jwt_secret=$(openssl rand -hex 32)
  admin_password=$(openssl rand -base64 24 | tr -d '\n' | tr '+/' '-_')
  staff_password=$(openssl rand -base64 24 | tr -d '\n' | tr '+/' '-_')

  umask 077
  cat > .env <<EOF
DOMAIN=$DOMAIN
POSTGRES_DB=tanaad
POSTGRES_USER=tanaad
POSTGRES_PASSWORD=$postgres_password
JWT_SECRET=$jwt_secret
ADMIN_INITIAL_PASSWORD=$admin_password
STAFF_INITIAL_PASSWORD=$staff_password
EOF

  cat > /root/tanaad-initial-credentials.txt <<EOF
Tanaad College initial login
URL: https://$DOMAIN
Admin username: admin
Admin password: $admin_password
Staff username: staff
Staff password: $staff_password

Change both passwords after first login, then delete this file.
EOF
  chmod 600 .env /root/tanaad-initial-credentials.txt
else
  # Keep existing secrets and database passwords; only update the hostname.
  if grep -q '^DOMAIN=' .env; then
    sed -i "s|^DOMAIN=.*|DOMAIN=$DOMAIN|" .env
  else
    echo "DOMAIN=$DOMAIN" >> .env
  fi
  chmod 600 .env
fi

# Nightly local database backup. Sync /root/tanaad-backups off the VM too.
cat > /etc/cron.d/tanaad-backup <<EOF
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
0 3 * * * root $APP_DIR/backup.sh >> /var/log/tanaad-backup.log 2>&1
EOF
chmod 644 /etc/cron.d/tanaad-backup

docker compose up -d --build

echo "Waiting for https://$DOMAIN/api/health ..."
for _ in $(seq 1 60); do
  if curl -fsS --max-time 5 "https://$DOMAIN/api/health" >/dev/null; then
    echo "Tanaad College is live: https://$DOMAIN"
    if [[ -f /root/tanaad-initial-credentials.txt ]]; then
      echo "Initial credentials: /root/tanaad-initial-credentials.txt"
    fi
    docker compose ps
    exit 0
  fi
  sleep 5
done

echo "The containers started, but HTTPS health checks did not pass yet." >&2
echo "Check DNS, OCI ingress rules for TCP 80/443, and these logs:" >&2
docker compose ps >&2 || true
docker compose logs --tail=100 app caddy db >&2 || true
exit 1
