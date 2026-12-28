# AI Message On Hold
Cloud phone system for restaurants. Callers hear current specials instead of silence, employees answer from any phone, tablet or computer, and every location is updated from one screen.

**Status:** the phone system works end to end in a test lab with real SIP calls and real browsers. It has not yet carried a call from the public phone network. That needs a server, a domain and a Telnyx number. See [guides/TEST-REPORT.md](guides/TEST-REPORT.md).

## What it does
- **Businesses:** each business is a folder of its stores. Contacts, notes and a dated history of every change live inside it. This is the CRM.
- **Scripts:** type the new words and save, for one store or every store in that business. The app records the voice, puts the hold music behind it and publishes it. Undo is one tap.
- **AI voice that answers:** per restaurant, either on every call first, or only when staff are busy.
- **Live queue:** one number, many callers at once, next free employee rings. Answer, pass, hold, mute, end, caller ID, wait times, abandoned calls.
- **Safety nets:** busy and closed messages, holidays, line limits. If an employee's phone dies mid-call, the caller goes to the front of the line and rings someone else.
- **Roles:** platform admin, owner, manager, employee. Each restaurant is walled off from the others.

## Start here
| You want to | Read |
|---|---|
| Click through it now | [Live demo](https://jamesonflex.github.io/AI-Message-On-Hold/) (simulated calls) |
| Put it on a real phone number | [guides/GO-LIVE.md](guides/GO-LIVE.md) |
| Run a restaurant with no tablet | [guides/NO-HARDWARE.md](guides/NO-HARDWARE.md) |
| Change a store's hold message | [guides/CHANGE-A-SCRIPT.md](guides/CHANGE-A-SCRIPT.md) |
| Know what it costs | [guides/COSTS.md](guides/COSTS.md) |
| See what passed and what is untested | [guides/TEST-REPORT.md](guides/TEST-REPORT.md) |
| Set up Susan, the AI that takes orders | [guides/SUSAN.md](guides/SUSAN.md) |
| Move your customer list in | [guides/MOVE-YOUR-LIST.md](guides/MOVE-YOUR-LIST.md) |
| Security, privacy and legal checklist | [guides/SECURITY.md](guides/SECURITY.md) |
| Fix a problem | [guides/TROUBLESHOOTING.md](guides/TROUBLESHOOTING.md) |

## How it fits together
```
Caller -> phone network -> Telnyx -> (TLS, SRTP) -> Asterisk -> queue -> (WebRTC, encrypted) -> employee's browser
                                                       ^
              web app (Node, SQLite) writes config, watches events, publishes audio
```
`server/` API, live call tracking, audio engine. `web/` the installable app. `pbx/` Asterisk templates. `deploy/` server setup, TLS, firewall, backups. `docs/` the public demo. `tests/` security and phone tests.

Calls keep flowing if the web app restarts: routing, hours, and hold audio all run inside Asterisk.

## Develop
```
npm ci && npm run build
npm test                         # security, roles, billing, scripts, history, import
AST_PREFIX=/usr npm run test:telephony   # real calls; needs Asterisk 22, ffmpeg, espeak-ng, Playwright
npm run demo                     # rebuild docs/
```
