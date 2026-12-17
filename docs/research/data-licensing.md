# Market data licensing: what it costs to show real-time data to paying members (RES-05)

Read 2026-12-17 by Claude (taken over from Codex). For OWN-06 and the rows flagged `licensed` in
docs/FEATURE_REGISTRY.md. Figures are monthly, per **non-professional** subscriber unless marked, from the
exchanges' and plans' own documents where found. Several come from 2026 rule filings rather than a final
price list: those are marked *(filing)* and must be checked against the live price list before anything is
signed. Nothing here is legal advice; the data agreements themselves decide.

## The options

| Data | What members get | Cost to Brightolio | Terms that matter | Sources (read 2026-12-17) |
| --- | --- | --- | --- | --- |
| **Alpaca, what we use now** | Real-time IEX quotes (one exchange, a small share of volume) and 15-minute delayed consolidated (SIP) prices | Free on Broker API standard plans; Algo Trader Plus (full SIP + OPRA) is $99/month for the account holder | Broker API standard plans are "real time IEX or 15 mins delayed SIP" for end users. A 2022 support answer quoted in a third-party note says Alpaca API data "cannot be redistributed" (unverified); ask Alpaca in writing before showing SIP data from our own key to members | [Alpaca: about market data](https://docs.alpaca.markets/us/docs/about-market-data-api), [Alpaca market data FAQ](https://docs.alpaca.markets/us/docs/market-data-faq), [third-party note](https://github.com/MISHHF93/tradekaiser-public/blob/main/docs/research/2026-12-01-us-stock-price-history/alpaca.md) |
| **Consolidated real-time quotes (SIP, Tapes A, B, C)** | The full US NBBO and last sale for every stock | The old CTA and UTP plans charged $1.00 per tape. The new CT Plan schedule (described as approved June 2026) replaces them with a sliding scale: $0.90 per person for the first 2,000, $0.75 for 2,001–50,000, lower above. Enterprise caps $648,000 (A), $490,000 (B), $648,000 (C). Plus vendor and redistributor fees | A vendor agreement with the plan, a subscriber agreement and non-professional status for each member, monthly usage reports. Effective date of the CT Plan schedule not confirmed | [CT Plan fees](https://consolidatedtape.com/fees), [CT Plan pricing](https://consolidatedtape.com/fees/fees-docs.html), [CTA schedule](https://www.ctaplan.com/publicdocs/ctaplan/Schedule_of_Market_Data_Charges.pdf), [UTP data policies](https://www.utpplan.com/DOC/datapolicies.pdf), [Federal Register 2026-04-03](https://www.govinfo.gov/content/pkg/FR-2026-04-03/pdf/2026-06463.pdf) |
| **Nasdaq Basic** (a cheaper real-time "best quote" from Nasdaq's own markets, widely used by retail apps instead of SIP) | Real-time best bid/offer and last sale from Nasdaq venues | $0.50 a member for the Nasdaq feed, $0.25 each for the NYSE and NYSE American parts *(filing)*. Enterprise licenses $100,000 or $155,000 a month *(filing)*. Nasdaq's older fact sheet says $1.00 non-pro, $100,000 enterprise | A Nasdaq distributor agreement; a "Basic Plus" bundle at $1.00 for all three feeds was filed in 2026 | [Nasdaq Basic fact sheet](https://www.nasdaq.com/solutions/data/equities/nasdaq-basic/factsheet), [SR-NASDAQ-2026-095](https://www.sec.gov/files/rules/sro/nasdaq/2026/34-106824.pdf), [Nasdaq price list](https://www.nasdaqtrader.com/content/ProductsServices/PriceList/Nasdaq_US_Equities_Price_List_2025_2026_2027.pdf) |
| **Level II (Nasdaq TotalView, full depth)** | Every price level of the Nasdaq book | $15 a member a month non-professional; $84 professional (from 2026-01-01) *(filing)*. A $500,000/month enterprise license for display to brokerage customers | Only worth it as a paid add-on: at $15 it costs about three quarters of a $20 plan | [Federal Register 2026-09-16](https://www.govinfo.gov/content/pkg/FR-2026-09-16/pdf/2026-18932.pdf), [TotalView Plus filing](https://thefederalregister.org/documents/2026-18932/self-regulatory-organizations-the-nasdaq-stock-market-llc-notice-of-filing-and-immediate-effectiveness-of-proposed-rule-) |
| **OPRA (real-time options)** | Real-time quotes and trades for US listed options | $1.25 a member for the first 75,000, $1.15 to 150,000, $1.00 to 250,000; $31.50 per professional device. Paid by the vendor, not the member | A vendor agreement with OPRA; per-member counting. For comparison Interactive Brokers charges members $1.50 (waived over $20 commission) | [OPRA fee schedule](https://cdn.opraplan.com/documents/OPRA_Fee_Schedule.pdf), [Interactive Brokers FAQ](https://www.interactivebrokers.com/support/faq/content/market-data-package-need-see-35797042), [Theta Data OPRA guide](https://www.thetadata.net/articles/2026-05-29-opra-fee-guide-for-options-market-data) |
| **Options flow and dark-pool prints** (Unusual Whales, Quant Data, Intrinio and others) | Large or unusual options trades, off-exchange prints | Developer plans $99–$375/month (Unusual Whales), $149.99/month (Quant Data), Intrinio from about $150/month. Showing it to our members needs a commercial or enterprise license (Unusual Whales: from about $625/month billed annually, third-party report) **plus** the OPRA fees above | Unusual Whales and Quant Data developer plans forbid redistribution; a commercial license is required to show the data in another app | [Unusual Whales API](https://unusualwhales.com/public-api), [Quant Data API](https://help.quantdata.us/en/articles/18324276-options-flow-api-consolidated-and-unconsolidated-flow-data), [comparison](https://sentisense.ai/blog/unusual-whales-api-alternatives-options-flow-apis-2026/) |

## What it means for Brightolio

1. **Today stays as it is:** real-time IEX plus delayed SIP from Alpaca, each price labelled with its source
   and delay. This costs nothing and is allowed for Broker API end users.
2. **The cheapest full real-time view** is Nasdaq Basic, about $1.00 a member a month for all three feeds,
   or a consolidated SIP feed at about $0.90 × 3 tapes = $2.70. Either fits inside a $20 plan. Both need a
   distributor or vendor agreement (owner, OWN-06) and per-member counting.
3. **Level II (about $15) and options flow** cost too much to include in a $20 plan: they belong in a
   higher tier or a paid add-on, priced in Admin → Prices.
4. **Per-member fees need two things in the product before any contract:** a non-professional attestation
   from each member who sees licensed data (exchanges require it), and a monthly count of who saw what for
   the usage report. Queued as DATA-01 (built behind a switch, off until a data agreement is signed).

## Open questions for the owner (OWN-06)

- Ask Alpaca in writing whether Broker API end users can see Algo Trader Plus SIP data, and on what terms.
- Get the current Nasdaq Basic and CT Plan price lists from the plans' sales teams (the 2026 filings conflict).
- Choose a vendor (one contract covering exchange fees and reporting) or direct exchange agreements.
