# Troubleshooting
Run from the project folder on the server. `dc` below means `docker compose -f deploy/docker-compose.yml`.

| Problem | Check |
|---|---|
| Is everything up? | `curl http://127.0.0.1:3000/healthz` and `dc ps` |
| Calls never arrive | `dc exec asterisk asterisk -rx "pjsip show endpoint carrier"` should list Telnyx's addresses. Then confirm the number is assigned to the connection, port 5061, TLS |
| Caller gets "not in service" | The restaurant is not turned on, or its number does not match the Telnyx number |
| Caller gets busy | The restaurant or server call limit is reached |
| Employee shows App closed | Reopen the app. If it stays on "Connecting your phone", check `dc logs app` |
| Rings but no sound | UDP 10000 to 10999 must be open at the hosting provider too. If the server is behind NAT, set PRIVATE_IP. Then `dc up -d --force-recreate asterisk` |
| No sound on one restaurant's Wi-Fi only | Their network blocks UDP. TURN on 5349 should handle it. Check `dc logs coturn` |
| New voiceover is not playing | Voiceovers shows the exact live audio and any publishing error. Callers already on hold keep the old loop until they rejoin |
| "Phone active on another device" | One phone per employee. Tap Use this device instead |
| Employee forgot password | Team, New sign-in link |
| Admin forgot password | `dc exec app node server/cli.js admin "Name" email` |
| Upgrade | `deploy/backup.sh && git pull && dc build && dc up -d` (restarting Asterisk drops active calls, so do it after closing) |
