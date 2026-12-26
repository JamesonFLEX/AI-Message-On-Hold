#!/usr/bin/env bash
# Only the web, call audio and the carrier's own addresses can reach this server.
set -euo pipefail
cd "$(dirname "$0")/.."; set -a
# shellcheck disable=SC1090
. <(grep -E '^(CARRIER_MATCH|CARRIER_PORT)=' .env); set +a
ufw --force default deny incoming >/dev/null; ufw --force default allow outgoing >/dev/null
ufw limit 22/tcp comment ssh >/dev/null
for r in 80/tcp 443/tcp 443/udp 3478/tcp 3478/udp 5349/tcp 10000:10999/udp 11000:11199/udp; do ufw allow "$r" >/dev/null; done
IFS=, read -ra ips <<< "$CARRIER_MATCH"; for i in "${ips[@]}"; do ufw allow from "$i" to any port "$CARRIER_PORT" proto tcp comment carrier >/dev/null; done
ufw --force enable >/dev/null; ufw status numbered
