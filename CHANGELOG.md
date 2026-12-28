# Version history
## 0.7.0 (December 27, 2026)
**New:** change a script by typing. Find the store, edit the words, tap **Update the phones now**. The message is recorded again and new callers hear it within seconds. Works for one store, or for every store sent together from the hub. Undo keeps the last five versions. A change is refused if the script's price does not match the price Susan charges.

## 0.6.0 (December 27, 2026)
**New:** store numbers. Every call, order, alert and spreadsheet shows the company and store, like "Flyers store 69". One call log across every store, with search by company, store number or customer phone, and spreadsheet download.

**Removed:** voicemail, everywhere. Callers who cannot be reached hear the busy message, then the call ends, or they go back to Susan if the store chooses that.

## 0.5.0 (December 27, 2026)
**New:** works with no tablet. The store keeps its number and regular phone. Pickup orders are called in and read aloud, 1 confirms. Customers who need a person ring the store's phone, the order is read first, and 1 connects them. Orders page for any phone or computer: live, history with search and spreadsheet download, best sellers, busy hours and days. Sales across every restaurant in Central Command. Loop protection for forwarded lines. Carrier sign-in for calls to stores.

**Defects found by testing during 0.5:**
- After any phone server restart, the store's phone would never ring, because the queue loaded before the phone's route existed.
- When the store hung up normally, the customer was put back in line as if a device had crashed.

## 0.4.0 (December 25, 2026)
**New:** Susan answers first and takes complete pickup orders. Pay at pickup, or transfer to a team member with the order on their screen. Website required for each restaurant, read automatically, checked weekly, nothing used until approved. Order tickets with chime. Specials Susan can sell. Monthly AI minute cap. Falls back to the specials message and team whenever Susan cannot help.

**Defects found by testing during 0.4:**
- When Susan's connection died mid-call, the caller was sometimes hung up on. The phone server reports a dead line and a normal goodbye the same way, and the true cause arrives slightly late. Callers are now always kept unless Susan really said goodbye.
- Sizes in PDF menus were read as part of the item name.

## 0.3.0 (December 25, 2026)
**New:** real server-side phone system on Asterisk 22 LTS, accounts and roles, restaurant isolation, Central Command, Voiceover Hub, CRM connection, scheduled specials, recording in the app, AI voice scripts, answer styles, voicemail, hours and holidays, call log and stats, usage and billing math, Stripe preparation, push notifications, deployment, backups, monitoring, test suites.

**Defects found in 0.2 and fixed:**
- Live calling could not work: the SIP library was never included.
- Registration did not recover after any connection drop.
- Hold was marked as held before the phone server agreed, and could desync.
- `leavewhenempty=yes` would have disconnected every waiting caller the moment the last employee's connection blinked.
- Every restaurant shared one hard-coded queue. No sign-in existed.
- Scripts and settings were saved only in one browser and never reached the phone system.
- The audio mixer failed if music was shorter than the voiceover.
- Old cached files were never cleared after an update.

**Defects found by testing during 0.3:**
- Binding the browser transport to 127.0.0.1 silently broke all call audio.
- Privacy-protected browser addresses made Asterisk give up on audio and ignore the Hold button.
- One to two seconds of silence after pickup, now about a tenth of a second for the audio link.
- Phones did not reconnect after a page reload or server restart.

**Kept from 0.2:** call simulation (now a separate demo), hold audio preview and download, `tools/mix.py`, $49 plan, dark interface with large controls.

## 0.2 and 0.1
Prototypes. Preserved as the first two commits in this repository.
