# Version history
## 0.10.0 (December 27, 2026)
**New:** every store has four scripts: greeting with specials, on hold, after hours, and holiday. Hours for each day of the week and a list of holiday dates. The phones switch between scripts by themselves, on the store's own clock. Hours and scripts can be saved for one store or all stores in the business. Susan opens with the store's greeting word for word.

**New:** hold from a regular phone. Star twice (**) puts the customer on hold with the store's on hold script. 1 brings them back.

**Changed:** a new store has no hours until someone enters them, and counts as open until then. Before, it was given 11 to 9 without asking. A store marked closed all week is now treated as closed.

**Defects found by testing during 0.10:**
- The end of the second star was taken as a key press and ended the hold at once.

## 0.9.0 (December 27, 2026)
**New:** an Orders folder in every store. It opens on a calendar with the number of orders on each day. Tap a day to see its orders in the order they came in, each with the time it was placed, confirmed, ready and picked up. Days follow the store's own time zone. A new order shows a button above the calendar so it is never missed.

## 0.8.0 (December 27, 2026)
**New:** rebuilt around one path. Businesses, then a business's stores, then the store's script. Saving asks: this store only, or all stores in this business. History in each business folder with date, time, person, and the words before and after. Contacts and notes for businesses and stores. Spreadsheet import with scripts. A choice of voice per business. Download the finished message. Erase a customer, delete a store or business. Privacy and terms page (draft).

**Look:** new light design that turns soft dark with the phone's setting. One hue, one corner radius, three text sizes, initials instead of empty pictures.

**Faster:** stores with the same message share one finished recording. 100 stores updated in about one second in the lab.

**Removed:** the Quickbase and CRM connection, and the separate Voiceover Hub screen.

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
