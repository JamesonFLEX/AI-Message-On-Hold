# No tablet needed: use the restaurant's own phone
The restaurant keeps its number and its regular phone. Nothing is shipped or installed.

1. A customer calls the restaurant's usual number.
2. The phone company forwards the call to that restaurant's AI number.
3. Susan answers and takes the order. Several callers can talk to her at the same time.
4. **Pay at pickup:** we call the store's phone and read the order aloud. Someone presses 1 to confirm, or 2 to hear it again.
5. **Needs a person, or wants to pay now:** the store's phone rings, we read the order, and pressing 1 connects the customer.
6. Every order also appears in the **Orders** page, on any phone, tablet or computer.

## What the restaurant needs
| | |
|---|---|
| Number customers call | Stays the same |
| A phone the team answers | **A different line.** A second line or a cell phone |
| A phone, tablet or computer with internet | Optional, for the Orders page |

**Why a different line?** When every call to the main number is forwarded, a call from us to that number would be forwarded straight back to Susan. The app refuses this setup. If only one line exists, choose "Only calls we miss or when we are busy", or move the number to this service after a successful pilot. If a loop happens anyway, it is caught on the first pass and a warning shows in the app.

## Set it up
- [ ] **Businesses**, open the business, **Add store**: number customers call, phone the team answers.
- [ ] Add the number Susan answers, then **Turn on phone line**.
- [ ] Setup, Phone setup, **How calls reach your team**, **Call it now to test**. The store's phone should ring.
- [ ] Turn on forwarding at the restaurant. The Settings page shows the steps with the right number filled in.

| Forward | Turn on | Turn off |
|---|---|---|
| Every call | *72, then the number | *73 |
| When busy | *90, then the number | *91 |
| When nobody answers | *92, then the number | *93 |

These are common codes. Phone companies differ, so confirm with the restaurant's.

> **Ask the phone company this one question:** "How many calls can be forwarded at the same time?" Some basic lines forward only one. If so, the second caller gets a busy signal before the call ever reaches us, and nothing here can fix that. Ask them to raise it to at least 5.

**Hold:** staff press star twice (**) to put a customer on hold with your script, and 1 to go back. The phone's own hold button plays nothing from us.

## If nobody picks up
- **Order readout:** three tries over about three to four minutes. Then the order is marked "Nobody confirmed" in red on the Orders page and devices with notifications get an alert.
- **A customer waiting for a person:** keeps hearing the specials while we ring again, then hears your busy message and the call ends, or goes back to Susan if you choose that in Settings. We do not take voicemails.
- **The store's voicemail picks up:** it cannot press 1, so the customer is never dropped into a voicemail box and the order is never marked as heard.
- The store phone takes one customer at a time. Others wait on the specials.

## The Orders page
| Place | Who | What |
|---|---|---|
| Calendar | Managers | Opens first. Orders per day, tap a day for its list with times and a spreadsheet |
| Open orders | Everyone | Orders being taken now, new, making, ready |
| Search all orders | Managers | Name, phone, item or order number, any dates |
| What sells | Managers | Best sellers, busy hours and days, average order, repeat callers |

You also get **Sales** across every store on the home screen.

Customer names and phone numbers are erased from orders after 180 days (`RETAIN_CALL_DAYS`). Items, totals and times are kept for the sales numbers. Totals are before tax, and "sales" means orders Susan took. It is not proof the customer paid.

## Not included
- Text message or email copies of orders.
- A natural voice for the readout. It uses a basic built-in voice, so it costs nothing per order.
- Sending orders into the restaurant's register system.
