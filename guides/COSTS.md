# Costs and pricing
Checked December 25, 2026. Prices change, so confirm before buying.

## Pilot, first month
| Item | Cost | Source |
|---|---|---|
| Server, 2 vCPU 2 GB | $18.00 | DigitalOcean list price |
| One local number | $1.00 | [Telnyx pricing](https://telnyx.com/pricing/elastic-sip) |
| 1,000 test minutes at $0.0032 | $3.20 | same |
| Encrypted calling (TLS, SRTP) | $0 | same |
| Domain | $0 | already owned |
| **Total** | **about $22** | three months is about $67 |

Carrier taxes and surcharges are extra and vary. Keep the prepaid balance small.

## Is $49 sustainable?
Per restaurant per month at the proposed **2,000 included minutes**, with 10 restaurants sharing the server:

| | Cost |
|---|---|
| Phone minutes, 2,000 x $0.0032 | $6.40 |
| Number | $1.00 |
| Share of server and backups | about $2.20 |
| Card fee, 2.9% + 30 cents | $1.72 |
| **Direct cost** | **about $11.30** |
| **Left for support, filings, tax and profit** | **about $37.70** |

2,000 minutes is about 65 minutes a day. Overage is set to 2 cents a minute, over six times cost. Both can be changed for each store under Contact and notes. Overage is calculated and shown but **never charged automatically**. Do not advertise "unlimited".

## Ringing the store's regular phone
Calls out cost about half a cent a minute at Telnyx's listed $0.005. A 45 second order readout is under half a cent. A transferred customer uses two lines at once, about $0.0082 a minute together. At 50 orders a day read aloud, plan on roughly $6 to $8 a month per store.

## How many lines?
The phone company side is effectively unlimited: Telnyx lists unlimited concurrent inbound calls at no charge on per-minute billing. The real limits are:

1. **The server.** 150 callers held at once with clean audio used about 35 percent of one CPU core and 84 MB of memory in testing. The practical ceiling on the recommended server is likely several hundred, but only 150 is proven.
2. **Your bill.** Every waiting caller costs $0.0032 a minute. 100 people holding for 3 minutes is 96 cents.
3. **Staff.** More lines means more people hear the special. It does not mean more people get answered.

Each restaurant is capped at 50 calls at once by default, and the server at 100, so a robocall flood cannot run up a bill. Raise them under Contact and notes, and with `MAX_CALLS`.

## AI voice versus AI conversation
| | Cost per call | In V0.3 |
|---|---|---|
| **AI voice reading your specials** | Nothing extra. Generated once, played forever | Built |
| **Susan taking calls and orders** | Roughly 5 to 10 cents a minute on top of the phone cost | Built, off until connected. Each restaurant has a monthly minute cap |

At 500 AI conversation minutes a month, two-way AI alone could cost $25 to $50 and erase the margin. Sell it as an add-on, not part of $49.
