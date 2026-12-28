# Security, privacy and legal checklist
## Built in
| Risk | Protection |
|---|---|
| Toll fraud | Staff and callers cannot dial out. The server itself can only call the one US number saved for each restaurant. International-rate and 900 numbers are refused, with a daily limit per store. Someone who took over the server could still place calls, so keep a prepaid balance and a daily spend limit at the carrier. Only the carrier's addresses can reach the SIP port |
| Bill flooding | Per-restaurant and server-wide call limits. Extra calls get a busy signal, unanswered |
| Stolen employee login | 12-character minimum, scrypt hashing, rate limits, one-time setup links. Turning someone off cuts their session and phone at once |
| Phone credentials | Derived per employee, never stored. Asterisk holds only a digest hash. Usable only through a signed-in session |
| One restaurant seeing another | The restaurant comes from the signed-in account, never from the request. Tested |
| Config injection | Names and scripts never reach phone configuration |
| Malicious uploads | Files are identified by content, decoded with a restricted ffmpeg and re-encoded. Originals are deleted |
| Cross-site attacks | Same-origin checks, strict cookies, content security policy |
| Exposed admin ports | Asterisk's management and WebSocket ports listen on the server itself only |

Changes are written to an activity log that owners can read. Caller numbers and order names are erased after 180 days, logs after 365 (change in `.env`). Nothing accepts or stores card numbers. Stripe's own page does.

## Do before real customers
- [ ] Put a passphrase in `/root/.aimoh-backup-pass` so backups are encrypted, and copy backups off the server. A backup on the same machine is not a backup.
- [ ] Practice `deploy/restore.sh` once.
- [ ] SSH keys only, no passwords.
- [ ] Watch [Asterisk security advisories](https://github.com/asterisk/asterisk/security/advisories) and rebuild when one lands.
- [ ] Two-factor sign-in for admins is **not built yet**. Use a long unique password.

## Launch checklist
| Item | Status |
|---|---|
| Privacy, terms, refunds, cookies | Written as drafts on one page, linked at sign-in and on the home screen. **Needs legal review, and your real refund terms** |
| Cookie consent | The app has one sign-in cookie. The demo asks before loading analytics, and none is turned on |
| Erase a customer, delete a store or business | Built. Deleting asks you to type the name. Copies can remain in backups for up to 14 nights |
| Only needed data, no hidden fees, no fake reviews, no unsupported claims | Checked. The demo uses made-up businesses and says so |
| Contrast, keyboard use, labels | Built in. Not audited by an outside tester |
| Unsubscribe link | The app sends no email |
| Children | Terms say 18 and older. The app is for businesses |

## Legal items to take to a telecom attorney
This is research, not legal advice.

1. **FCC filing.** USAC says there are no exemptions from registering and filing FCC Form 499-A for providers of VoIP services, because of relay-service fund contributions. This appears to cover inbound-only service. Resolve before charging customers. [USAC](https://www.usac.org/service-providers/contributing-to-the-usf/who-must-contribute/)
2. **911.** The FCC's definition of interconnected VoIP covers services that can both receive and place public calls, and for 911 it extends to services that only place them. This product receives calls, and since 0.5 also calls the store's own phone automatically. Staff cannot dial out. Ask the attorney whether those automatic calls change anything. Turning on staff outbound later would. Tell every restaurant in writing that this app cannot call 911. [47 CFR 9.3](https://www.law.cornell.edu/cfr/text/47/9.3)
3. **Recording.** California requires consent of all parties to record a confidential communication. Conversations are not recorded here. There is no voicemail. Any future call recording or AI transcription needs notice first. [Penal Code 632](https://california.public.law/codes/penal_code_section_632)
4. **Music.** Hold music needs a license that covers telephone hold. The app makes the uploader confirm it, but the obligation is yours and the restaurant's.
5. **Voices.** Get written permission from voice talent. Use a paid ElevenLabs plan with commercial rights.
6. **Porting.** Do not port a live restaurant number until the pilot passes.
