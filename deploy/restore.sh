#!/usr/bin/env bash
# Usage: sudo deploy/restore.sh /var/backups/aimoh/aimoh-<date>.tgz[.enc]   Replaces current data.
set -euo pipefail
cd "$(dirname "$0")/.."; f=$(readlink -f "${1:?backup file}"); pass=${BACKUP_PASSPHRASE_FILE:-/root/.aimoh-backup-pass}; dc="docker compose -f deploy/docker-compose.yml"
read -rp "This replaces all current restaurants, staff and audio with $(basename "$f"). Type RESTORE to continue: " a; [[ $a == RESTORE ]] || exit 1
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
if [[ $f == *.enc ]]; then openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in "$f" -out "$t/b.tgz" -pass "file:$pass"; else cp "$f" "$t/b.tgz"; fi
[[ $(tar tzf "$t/b.tgz" | grep -cx backup.db) == 1 ]] || { echo "Not a valid backup"; exit 1; }
$dc stop app
docker run --rm -v aimoh_data:/data -v "$t":/t:ro debian:12-slim bash -c 'rm -rf /data/aimoh.db* /data/assets /data/voicemail /data/prompts && tar xzf /t/b.tgz -C /data && mv /data/backup.db /data/aimoh.db && chown -R 1500:1500 /data && chmod -R u+rwX,g+rwX,o-rwx /data'
$dc up -d app; echo "Restored. Published audio rebuilds itself within a minute."
