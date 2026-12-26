#!/usr/bin/env bash
# Shares Caddy's certificate with the phone server and TURN. Reloads them only when it changed.
set -euo pipefail
cd "$(dirname "$0")/.."; host=$(grep '^SIP_HOST=' .env | cut -d= -f2); dc="docker compose -f deploy/docker-compose.yml"
changed=$(docker run --rm -v aimoh_caddy:/c:ro -v aimoh_certs:/o debian:12-slim bash -c '
  crt=$(find /c -name "'"$host"'.crt" | head -1); [ -n "$crt" ] || { echo missing; exit; }
  cmp -s "$crt" /o/fullchain.pem && { echo same; exit; }
  cp "$crt" /o/fullchain.pem; cp "${crt%.crt}.key" /o/key.pem; chown 0:1500 /o/*.pem; chmod 640 /o/*.pem; echo changed')
echo "$(date -Is) certificate: $changed"
[[ $changed == missing ]] && { echo "Caddy has no certificate yet. Check DNS and that ports 80 and 443 are open."; exit 1; }
if [[ $changed == changed && -n $($dc ps -q asterisk) ]]; then $dc exec -T asterisk asterisk -rx "module reload res_pjsip.so" >/dev/null; $dc restart coturn; fi
exit 0
