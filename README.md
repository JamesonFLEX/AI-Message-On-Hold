# AI Message On Hold v0.1
Inbound-only pilot starter, not production-ready. No carrier account or server is provisioned. Simulation is local to one browser and does not represent shared live state.

## Preview
Run `python3 -m http.server 8000` from this directory and visit http://localhost:8000. Simulate multiple callers, answer the offered call, hold and end it. Local settings do not configure the PBX. HTTPS is required for microphone and PWA installation outside localhost.

## Live pilot setup
1. Provision a Linux VPS with public IP, DNS and trusted TLS certificate. Install supported Asterisk with PJSIP, WebSocket, WebRTC and queue modules. Configure HTTPS/WSS in Asterisk http.conf (TLS certificate and key), firewall, RTP ports, NAT and TURN as necessary. Do not expose management interfaces publicly.
2. Merge the sample pbx configs into the server configuration; replace all placeholders, use unique strong credentials, and configure the carrier-specific authenticated trunk and DID routing. The sample intentionally omits carrier-specific configuration. Configure music-on-hold and greeting audio on Asterisk. Queue uses round-robin available agents; callers wait up to 180 seconds. Set overflow destination and carrier failover before use.
3. Build a local SIP.js browser bundle: `npm install --save-exact sip.js@0.21.2 esbuild@0.25.0` then `mkdir -p vendor` and `npx esbuild node_modules/sip.js/lib/index.js --bundle --format=esm --outfile=vendor/sip.js`. Serve this folder over HTTPS. Review dependencies before deployment.
4. Open the app on two devices, connect each with a different SIP extension and WSS URL. Grant microphone permission. Call the test DID from three phones. Verify independent audio, queue routing, disconnects, timeout, failover and caller ID. Do not port a business number before acceptance testing.
5. Browser must remain active; mobile background ringing is not guaranteed. Live hold, agent availability synchronization, queue dashboard, tenant authentication, billing, AI, recordings and POS are not implemented. No emergency or outbound calling is enabled; retain separate emergency calling access.

## Commercial architecture
Separate tenant IDs, DIDs, queues and extensions; authenticated backend API with role-based access and tenant-scoped database; server-side Asterisk events for live metrics; carrier capacity limits and per-tenant rate limits; TLS/SRTP, secret rotation, audit logs, backups, monitoring and tested failover. Add payment subscriptions only after cost validation. AI opt-in requires a separate voice service, disclosure and applicable consent. Never record payment card data. Flat subscriptions should specify fair-use limits. Estimated pilot budget: VPS $5–20/month plus number and usage, not a verified quote. Production availability and compliance cost more.
