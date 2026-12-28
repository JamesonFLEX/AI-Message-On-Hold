# Go live: first real phone call
Budget: under $100. Time: about an hour, mostly waiting. Do not port an existing restaurant number until every box in step 6 is checked.

## 1. Server
- [ ] Create an Ubuntu 24.04 server with 2 vCPU and 2 GB memory, West Coast region (DigitalOcean listed this at $18 a month in December 2026).
- [ ] Add an A record on your existing domain, for example `phones.yourdomain.com`, pointing at the server's IP address.

## 2. Install
```
git clone https://github.com/JamesonFLEX/AI-Message-On-Hold.git && cd AI-Message-On-Hold
sudo deploy/setup.sh phones.yourdomain.com you@example.com
```
This creates every secret, locks the firewall, gets the HTTPS certificate, builds and starts everything, and schedules backups and health checks. The first build compiles Asterisk and takes 10 to 20 minutes.

- [ ] Run the last command it prints. Open the one-time link and choose your admin password.

## 3. Telnyx
- [ ] Create an account and add a small prepaid balance. Turn on two-factor sign-in.
- [ ] Set a low daily spend limit, and allow calls to the United States only. If every restaurant uses the app on a tablet, skip the outbound step below.
- [ ] Buy one local number in the area code you want.
- [ ] SIP Trunking, new connection, type **FQDN**. Add `phones.yourdomain.com`, port **5061**.
- [ ] Inbound: transport **TLS**, encrypted media **SRTP**, codec **G711U**, number format **+E.164**.
- [ ] Outbound, needed to ring a store's regular phone: create an **Outbound Voice Profile** limited to the United States with a small daily spend limit, and attach it to this connection. Set outbound authentication to **Credentials**, choose a username and password, and put them in `.env` on the server as `CARRIER_USER` and `CARRIER_PASS`. Then `docker compose -f deploy/docker-compose.yml up -d`.
- [ ] Assign the number to that connection.
- [ ] Outage fallback: on the number, set call forwarding **on failure** to a phone someone answers. This works even if this server is completely down.

## 4. First restaurant
- [ ] **Businesses**, **Add business**, then **Add store**. In the store, open **Contact and notes**, enter the Telnyx number as the number Susan answers, save, then **Turn on**.
- [ ] Write the four scripts on the store page. Set **Hours and holidays**.
- [ ] Setup, Staff: add two employees, send each their link.

No tablet? Skip step 5 and follow [NO-HARDWARE.md](NO-HARDWARE.md).

## 5. Employee phones
- [ ] Open the link, choose a password, tap **Go available for calls**, allow the microphone and notifications.
- [ ] iPhone: Share, **Add to Home Screen**, then open it from there. iPhones only allow notifications for installed apps.

## 6. Pilot checklist (real phones)
- [ ] Call from three phones at once. Two employees answer different callers. The third hears hold audio.
- [ ] Hold, resume, mute, end. Pass a call to the other employee.
- [ ] Hang up while waiting. It shows as Hung up.
- [ ] Turn one employee's Wi-Fi off mid-call, on both iPhone and Android. The caller should reach the other employee.
- [ ] Lock the phone screen, then call. Note whether it rings. See the limits below.
- [ ] Stop the server (`docker compose -f deploy/docker-compose.yml stop`) and call. The Telnyx fallback should ring.
- [ ] From a regular store phone, press ** during a call. The customer should hear the on hold script. Press 1 to go back. Try it with the real phone, because some send key presses differently.
- [ ] Set the restaurant to closed, then call. The closed message should play and the call should end.
- [ ] Leave it running for a week with test calls before any real restaurant uses it.

## Phone screen limits, honestly
A web app cannot ring like a native phone app once the phone locks. When a caller is waiting, employees who marked themselves available but whose app went to sleep get a push notification. They tap it, the app reconnects, and the queue offers the call. For a counter tablet or computer that stays awake, none of this matters, and that is the recommended setup. If locked-phone ringing becomes essential, the next step is a small native wrapper using CallKit on iPhone and ConnectionService on Android.

## ElevenLabs voice
- [ ] Put `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` in `.env` on the server.
- [ ] `docker compose -f deploy/docker-compose.yml up -d app`
- [ ] `docker compose -f deploy/docker-compose.yml exec app node server/cli.js prompts` re-records the built-in system messages in that voice.
