# Test report, version 0.3.0
December 25, 2026. Asterisk 22.12.0, Chromium, Node 22, on a 2-core Linux machine.

**How it was tested:** real SIP callers with real two-way G.711 audio called a real Asterisk server. Real browsers answered over encrypted WebRTC. Each caller and employee had a unique tone, so the tests prove exactly who heard whom. "Match" compares what the caller heard to the published file.

**What that does not prove:** no call came from the public phone network, and no physical phone was used.

## Passed: phone system (26 of 26)
| Test | Result | Detail |
|---|---|---|
| Setup: Asterisk, app, two restaurants, three employee devices | Pass | Asterisk 22.12.0 |
| Three simultaneous callers, one number: two go to separate devices, third waits on hold audio | Pass | picked up within 1 ms of each other, hold audio match 100.0% |
| Hold, resume and mute | Pass | sound within 160 ms of answering, hold audio match 99.9% |
| Answer speed over 12 calls | Pass | sound in 294 ms typical, 371 ms slowest |
| Pass sends the call to the next employee | Pass |  |
| Caller hangs up while waiting: logged as abandoned, phone stops ringing | Pass |  |
| Pressing a key skips the opening message | Pass | rang 88 ms after the key |
| Paused employee is never rung | Pass |  |
| Nobody answers in time: busy message, then voicemail is recorded and playable | Pass | 5.0 sec recorded |
| No employee signed in: caller goes straight to the busy message | Pass |  |
| Closed hours: closed message plays, nobody is rung | Pass |  |
| Business hours follow the restaurant clock and time zone | Pass |  |
| Staff-first mode: staff ring before pickup, AI voice only when everyone is busy | Pass |  |
| Hub: one upload goes live on two restaurants, at answer and on hold | Pass | hold loop 15.0 sec |
| Ending the special in the hub removes it everywhere | Pass |  |
| Changing audio while a caller is on hold does not drop or silence the caller | Pass |  |
| Restaurants are isolated: calls, live state, API and SIP logins | Pass |  |
| Unknown numbers and outbound calls are refused | Pass | outbound refused with 403 |
| Line limit: extra caller gets a busy signal instead of being billed | Pass |  |
| Employee signaling drops mid-call: audio continues, phone reconnects, hang up still works | Pass | survived a full web app restart |
| Employee phone dies mid-call: caller returns to the front and reaches someone else | Pass | reached a coworker after 13.5 sec |
| Second device takes over the same employee | Pass |  |
| Turning off an employee cuts access and their phone at once | Pass |  |
| Phone server crash: app reports it, devices reconnect, next call works | Pass | phones back 2.1 sec after restart |
| Usage and billing math match the call log | Pass | 34 calls, 6 min |
| Load: 150 callers on hold at once while a real conversation continues | Pass | 150/150 clean, Asterisk used 34% of one CPU core and 84 MB |

## Passed: encrypted carrier connection
A second Asterisk played the carrier using the production TLS and SRTP settings. Certificate verified, audio arrived intact, health check worked, and an unencrypted call was refused.

## Passed: security and logic (16 of 16)
Hours including past midnight, signed-out access, cross-site requests, role limits, protected price and number fields, one-time links, sign-in rate limits, cookie flags, no stored passwords or phone credentials in readable form, configuration injection, CRM connection including awkward Quickbase values, duplicate numbers, CSV import, fake audio files and malicious playlists, scheduled specials, billing math, payment webhook signatures, path tricks.

## Failed
None in the final run. Earlier failures and their fixes are in CHANGELOG.md.

## Untested
| Item | Why | How to close it |
|---|---|---|
| Calls from the public phone network through Telnyx | No account, number or server yet | GO-LIVE steps 1 to 6 |
| Real iPhone and Android devices, Safari, Firefox | None available here | GO-LIVE step 5 and 6 |
| Ringing with the phone locked, push delivery | Needs real devices and a public server | GO-LIVE step 6 |
| Docker images, HTTPS certificate, firewall, setup script | The workspace cannot reach the Docker registry. Files were syntax-checked only | First run of deploy/setup.sh |
| Backup and restore scripts | They depend on Docker | Run both once on the server |
| TURN relay for restrictive networks | Needs a public server | Test from a guest or office network |
| A real Quickbase webhook | Needs the live server. Tested with simulated Quickbase messages | CRM.md, last step |
| ElevenLabs voice, Stripe checkout | No keys | Add keys, try one script and one test-mode payment |
| Two-way AI assistant and its transfer to staff | Optional, off, no AI phone address | Test before offering it |
| Real network loss, packet loss, week-long stability | Lab network is perfect | One-week pilot |
