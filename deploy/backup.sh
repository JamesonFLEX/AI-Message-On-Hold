#!/usr/bin/env bash
# Nightly: consistent database copy plus voiceovers and voicemail, encrypted when BACKUP_PASSPHRASE_FILE exists. Keeps 14.
set -euo pipefail
cd "$(dirname "$0")/.."; out=${BACKUP_DIR:-/var/backups/aimoh}; pass=${BACKUP_PASSPHRASE_FILE:-/root/.aimoh-backup-pass}; mkdir -p "$out"; chmod 700 "$out"; f="$out/aimoh-$(date +%F-%H%M).tgz"
docker compose -f deploy/docker-compose.yml exec -T app node --disable-warning=ExperimentalWarning -e '
  const {DatabaseSync}=require("node:sqlite"),fs=require("fs");fs.rmSync("/data/backup.db",{force:true});const d=new DatabaseSync("/data/aimoh.db");d.exec("VACUUM INTO \"/data/backup.db\"".replaceAll("\"","\x27"));const c=new DatabaseSync("/data/backup.db",{readOnly:true}).prepare("PRAGMA integrity_check").get();if(c.integrity_check!=="ok")process.exit(1)'
docker run --rm -v aimoh_data:/data:ro -v "$out":/b debian:12-slim tar czf "/b/$(basename "$f")" -C /data backup.db assets voicemail prompts
if [[ -s $pass ]]; then openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -in "$f" -out "$f.enc" -pass "file:$pass"; rm "$f"; f=$f.enc; fi
chmod 600 "$f"; ls -1t "$out"/aimoh-* | tail -n +15 | xargs -r rm --
echo "$(date -Is) $f $(du -h "$f" | cut -f1)"
