# Test report, version 0.10.0
December 27, 2026. Asterisk 22.12.0, Chromium, Node 22, on a 2-core Linux machine.

**How it was tested:** real SIP callers with real two-way G.711 audio called a real Asterisk server. Real browsers answered over encrypted WebRTC. Each caller and employee had a unique tone, so the tests prove exactly who heard whom. "Match" compares what the caller heard to the published file.

**What that does not prove:** no call came from the public phone network, and no physical phone was used.

## Passed: phone system (44 of 44)
| Test | Result | Detail |
|---|---|---|
| Setup: Asterisk, app, two restaurants, three employee devices | Pass | Asterisk 22.12.0 |
| Three simultaneous callers, one number: two go to separate devices, third waits on hold audio | Pass | picked up within 0 ms of each other, hold audio match 95.5% |
| Hold, resume and mute | Pass | sound within 160 ms of answering, hold audio match 96.4% |
| Answer speed over 12 calls | Pass | sound in 290 ms typical, 364 ms slowest |
| Pass sends the call to the next employee | Pass |  |
| Caller hangs up while waiting: logged as abandoned, phone stops ringing | Pass |  |
| Pressing a key skips the opening message | Pass | rang 81 ms after the key |
| Paused employee is never rung | Pass |  |
| Nobody answers in time: busy message, goodbye, and the call ends with no recording | Pass |  |
| No employee signed in: caller goes straight to the busy message | Pass |  |
| Closed hours: closed message plays, nobody is rung | Pass |  |
| Business hours follow the restaurant clock and time zone | Pass |  |
| Staff-first mode: staff ring before pickup, AI voice only when everyone is busy | Pass |  |
| Hub: one upload goes live on two restaurants, at answer and on hold | Pass | hold loop 15.0 sec |
| Ending the special in the hub removes it everywhere | Pass |  |
| Changing audio while a caller is on hold does not drop or silence the caller | Pass |  |
| Typing a new script: the next caller hears it on hold, the other store does not change | Pass | new recording on the phones 0.9 sec after saving, draft voice |
| Owner in a real browser: add a business and stores, apply a script to all, a caller hears it, history shows it | Pass |  |
| Apply to all 100 stores of one business | Pass | all 100 on the phones in 1.0 sec, draft voice |
| Closing time passes: the greeting switches to the after hours script by itself, then a holiday uses the holiday script | Pass | first caller after closing heard it 3 sec past the minute, nothing was pressed |
| Restaurants are isolated: calls, live state, API and SIP logins | Pass |  |
| Unknown numbers and outbound calls are refused | Pass | outbound refused with 403 |
| Line limit: extra caller gets a busy signal instead of being billed | Pass |  |
| Employee signaling drops mid-call: audio continues, phone reconnects, hang up still works | Pass | survived a full web app restart |
| Employee phone dies mid-call: caller returns to the front and reaches someone else | Pass | reached a coworker after 12.4 sec |
| Second device takes over the same employee | Pass |  |
| Turning off an employee cuts access and their phone at once | Pass |  |
| Phone server crash: app reports it, devices reconnect, next call works | Pass | phones back 2.0 sec after restart |
| Susan answers first, knows the right restaurant, takes a full order to pay at pickup | Pass | Susan connected in 80 ms, order on both screens |
| Susan hands the caller to a team member to pay, with the order on their screen | Pass |  |
| Susan busy, silent, or lost mid-call: the caller always lands with the specials and the team | Pass | recovered 17 sec after Susan vanished |
| More callers than AI lines: extras go straight to the specials and the team | Pass |  |
| Caller hangs up mid-order: nothing is sent to the store | Pass |  |
| AI minute cap turns Susan off instead of running up a bill | Pass |  |
| No tablet: transferred caller rings the regular phone, order is read first, 1 connects them | Pass |  |
| No tablet: store voicemail or silence cannot take a caller; caller stays on hold and gets the next try | Pass |  |
| No tablet: pickup order is called in and read aloud; 1 confirms it on every screen | Pass |  |
| No tablet: nobody answers the order call: three tries, then the order is flagged on screen | Pass |  |
| No tablet: staff phone that forwards back to us is caught instead of looping | Pass |  |
| No tablet: star star on the store phone plays the hold message to the customer, 1 brings them back | Pass |  |
| No tablet: two callers, one store phone: second waits on specials, then gets through | Pass |  |
| Every call to a store phone is signed for the carrier; unsigned ones are refused | Pass |  |
| Usage and billing math match the call log | Pass | 56 calls, 8 min |
| Load: 150 callers on hold at once while a real conversation continues | Pass | 150/150 clean, Asterisk used 24% of one CPU core and 86 MB |

In the Susan tests a stand-in voice endpoint answered the calls and used the real order and transfer connections. It was not ElevenLabs. In the No tablet tests a simulated phone stood in for the store's phone: it answered, listened, pressed keys, ignored calls, and forwarded back to us.

## Passed: encrypted carrier connection
A second Asterisk played the carrier using the production TLS and SRTP settings. Certificate verified, audio arrived intact, health check worked, and an unencrypted call was refused.

## Passed: security and logic (35 of 35)
Hours including past midnight, signed-out access, cross-site requests, role limits, protected price and number fields, one-time links, sign-in rate limits, cookie flags, no stored passwords or phone credentials in readable form, configuration injection, businesses and stores, applying a script to all stores, undo, history, import, deleting, duplicate numbers, CSV import, fake audio files and malicious playlists, scheduled specials, website reading (menus, hours, PDF, blocked private addresses), approval before use, order pricing, billing math, payment webhook signatures, path tricks.

## Susan's conversation (ElevenLabs simulated callers)
Two full-order scripts, three runs each, passed 6 of 6: pay at pickup, and changing the order then trying to read a card number. She corrected the order, totaled it right, refused the card and offered the team.

Two older scripts passed 2 of 6. The four misses are outdated expectations, not new mistakes: they were written when Susan was not allowed to finish orders, and they count the pickup time in her instructions as invented. These were text simulations of the demo agent, not phone calls.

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
| Star twice to hold, on real desk phones and cell phones | The lab phone sends clean key presses. Real ones vary | GO-LIVE step 6, try each store's phone |
| Importing a real customer list | Tested with sample rows only | Import a copy of your list and compare the counts |
| Ringing a real store phone, real key presses, and forwarding from a real phone company | Needs the live server and number | NO-HARDWARE.md, Set it up |
| Orders page on a real computer and phone browser | Tested in Chromium at phone and computer sizes only | Open it on each device |
| Time to publish a changed script in Susan's ElevenLabs voice | Measured with the built-in draft voice only | Change one script after adding the keys |
| ElevenLabs voice, Stripe checkout | No keys | Add keys, try one script and one test-mode payment |
| Susan by phone through ElevenLabs, the live order tool, and the real transfer | Needs the public server | SUSAN.md, step 8 |
| Reading real restaurant websites | Tested on a sample site and PDF only. Some sites hide menus in pictures or ordering apps | Try the first ten customers and check every price |
| Real network loss, packet loss, week-long stability | Lab network is perfect | One-week pilot |
