#!/usr/bin/env bash
# Every 5 minutes: is the app healthy, is the disk filling, is a backup recent? Posts to ALERT_WEBHOOK_URL on failure.
cd "$(dirname "$0")/.." || exit 1; url=$(grep '^ALERT_WEBHOOK_URL=' .env | cut -d= -f2-); p=()
curl -fsS -m 8 http://127.0.0.1:3000/healthz >/dev/null || p+=("phone system unhealthy")
[[ $(df --output=pcent / | tail -1 | tr -dc 0-9) -lt 85 ]] || p+=("disk over 85 percent")
[[ $(date +%H) -lt 4 || -n $(find "${BACKUP_DIR:-/var/backups/aimoh}" -name 'aimoh-*' -mmin -1800 2>/dev/null | head -1) || $(awk '{print int($1)}' /proc/uptime) -lt 100000 ]] || p+=("no backup in 30 hours")
s=/run/aimoh-alert; if [[ ${#p[@]} -eq 0 ]]; then rm -f $s; exit 0; fi
m=$(IFS=';'; echo "${p[*]}"); echo "$(date -Is) $m"; [[ -n $url && ! -e $s ]] && curl -fsS -m 10 -H 'content-type: application/json' -d "{\"text\":\"AI Message On Hold: $m\"}" "$url" >/dev/null && touch $s
exit 0
