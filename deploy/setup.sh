#!/usr/bin/env bash
# First-time setup on a fresh Ubuntu 24.04 or Debian 12 server. Safe to run again.
# Usage: sudo deploy/setup.sh phones.yourdomain.com you@example.com
set -euo pipefail
[[ $EUID -eq 0 && $# -eq 2 ]] || { echo "Usage: sudo $0 <hostname> <email>"; exit 1; }
cd "$(dirname "$0")/.."; host=$1; mail=$2
[[ $host =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || { echo "Bad hostname"; exit 1; }
command -v docker >/dev/null || { apt-get update; apt-get install -y ca-certificates curl; curl -fsSL https://get.docker.com | sh; }
apt-get install -y ufw unattended-upgrades openssl cron >/dev/null
ip=$(curl -4fsS https://api.ipify.org); dns=$(getent ahostsv4 "$host" | awk 'NR==1{print $1}')
[[ $ip == "$dns" ]] || { echo "DNS: point an A record for $host at $ip, wait a few minutes, then run this again. (It currently shows '${dns:-nothing}'.)"; exit 1; }
if [[ ! -f .env ]]; then
  cp .env.example .env; chmod 600 .env
  put() { sed -i "s|^$1=.*|$1=$2|" .env; }
  put SIP_HOST "$host"; put TURN_HOST "$host"; put PUBLIC_ORIGIN "https://$host"; put PUBLIC_IP "$ip"; put ACME_EMAIL "$mail"; put VAPID_CONTACT "mailto:$mail"
  for k in APP_SECRET AMI_SECRET TURN_SECRET CRM_KEY AI_WEBHOOK_KEY; do put $k "$(openssl rand -hex 32)"; done
  own=$(ip -4 route get 1.1.1.1 | grep -oP 'src \K\S+'); [[ $own == "$ip" ]] || put PRIVATE_IP "$own"
fi
deploy/firewall.sh
# Two vCPUs and 2 GB of memory can run short while compiling Asterisk. Swap makes the build reliable.
if [[ -z $(swapon --show) ]]; then fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab; fi
dc="docker compose -f deploy/docker-compose.yml"
$dc build
grep -q '^VAPID_PUBLIC=$' .env && $dc run --rm --no-deps app node server/cli.js vapid | while IFS='=' read -r k v; do sed -i "s|^$k=.*|$k=$v|" .env; done
$dc up -d init app caddy
echo "Waiting for the HTTPS certificate"
for _ in $(seq 60); do curl -fsS -o /dev/null "https://$host/" && break; sleep 3; done
deploy/certs.sh; $dc up -d
printf '%s\n' "15 3 * * * root $PWD/deploy/backup.sh >> /var/log/aimoh-backup.log 2>&1" "30 4 * * * root $PWD/deploy/certs.sh >> /var/log/aimoh-certs.log 2>&1" "*/5 * * * * root $PWD/deploy/check.sh >> /var/log/aimoh-check.log 2>&1" > /etc/cron.d/aimoh
echo; echo "Running. Create your admin sign-in link with:"; echo "  $dc exec app node server/cli.js admin \"Your Name\" $mail"
