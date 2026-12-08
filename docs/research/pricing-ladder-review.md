# Pricing ladder review (RES-04)

**Date:** 2026-12-08 · **Author:** Claude (taken over from Codex) · **Status:** proposals only.

Prices are set only by the owner in Admin → Prices (DECISIONS.md PR-1, MP-3). Nothing in this note changes a price in the app. Every figure below is a third-party snapshot from October–December 2026 and should be checked on the vendor's own page before it is used in marketing.

## The ladder today (DECISIONS.md MP-3)

The ladder is a proposal kept in docs/research/growth-plan.md; the app itself carries no prices until the owner enters them in Admin → Prices.

| Plan | Monthly | Yearly |
| --- | --- | --- |
| Starter (Free) | $0 | $0 |
| Pro | $14.99 | $149 |
| Elite | $39.99 | $399 |
| Ultimate | $89.99 | $899 |
| Institutional | from $499 (annual contract, sales-led) | — |
| AI credit packs | 500 for $5 · 3,000 for $25 · 12,000 for $80 | Plans include 100 / 1,000 / 3,000 / 10,000 credits a month |

## What the market charges (December 2026)

| Product | Tiers (monthly billing) | Notes |
| --- | --- | --- |
| TradingView | Essential $14.95 · Plus $34.95 · Premium $69.95 · Ultimate $239.95 | About 17% off yearly ($12.95 / $29.95 / $59.95). Charting leader; no broker of its own. |
| Robinhood Gold | $5 (about $50 a year) | A broker perk bundle: cash yield, cheaper margin, Level II, Morningstar research. |
| Trade Ideas | Standard about $89 yearly-billed (up to $127 monthly) · Premium about $178 yearly-billed (up to $254) | The AI signals (Holly) are only in Premium. |
| TrendSpider | About $50–$137, with heavy first-year promotions | Prices vary a lot by source and promotion. |
| Danelfin | Free · Plus $29 ($22 yearly) · Pro $79 | AI stock scores. |
| Composer | Free · Advanced about $10 · Pro about $32 yearly-billed | Automated strategies; discloses trading and regulatory fees separately. |

## Findings

1. **Pro at $14.99 is right.** It sits $0.04 above TradingView Essential, the price most retail traders already know. Keep it.
2. **Elite at $39.99 is fair, but only if the agents and backtests are visible on the pricing page.** It sits between TradingView Plus ($34.95) and Danelfin Pro ($79). Keep it; lead with "AI agents with spending limits" (TREND-03), which none of the charting tools above offer.
3. **Ultimate at $89.99 is the riskiest rung.** It equals Trade Ideas Standard but has no single feature that is clearly only in Ultimate. Keep the price, and give it a clear reason, such as the 10,000 monthly credits, the most agents and the fastest data refresh, or merge its features into Elite later. No change now.
4. **Robinhood Gold at $5 sets the floor for "broker perks".** Do not compete on that: Brightolio does not hold customer cash. Say plainly on the pricing page that Brightolio is software and the broker is the user's own (Alpaca).
5. **Yearly billing is the norm, and the ladder already matches it.** TradingView, Trade Ideas, Danelfin and Composer all offer about 15–25% off for a year; the ladder's yearly prices are about two months free (17%). Keep them, and keep the wording plain: no countdowns and no "offer ends".
6. **Promotions.** TrendSpider's large first-year discounts make its real price hard to see. Do not copy that: show one price, the renewal price, and how to cancel, on the same screen.
7. **AI credits are priced sensibly.** 500 for $5 (1¢ each) falling to about 0.67¢ at 12,000 is a normal volume step. Keep it, and show the credit cost of each AI action before the user runs it.
8. **Subscription cost versus account size.** Several reviews point out that a $480-a-year tool needs about a 10% return on a $5,000 account just to break even. Proposal: a short, honest note on the pricing page ("Free and Pro cover most small accounts") rather than pushing small accounts upward. This matches LEGAL_REVIEW.md: no promised returns.
9. **Institutional from $499** is within the range of data and API products and needs no change until there is a team feature to sell.

## Recommendations (for the owner)

| # | Proposal | Where |
| --- | --- | --- |
| 1 | Keep Pro $14.99, Elite $39.99, Ultimate $89.99, Institutional from $499 and the credit packs | No change |
| 2 | Enter the monthly and yearly prices when ready to sell (OWN-07) | Admin → Prices (owner) |
| 3 | Give Ultimate one clear headline feature, or plan to merge it into Elite | Next pricing task |
| 4 | Pricing page: "software, not a broker" line, renewal price and cancel link next to each plan, small-account note | A future UI row |
| 5 | Show the credit cost before each AI action | A future UI row |

## Sources (read 2026-12-08)

- [StockBrokers.com — TradingView review 2026](https://www.stockbrokers.com/review/tools/tradingview)
- [QuantVPS — TradingView pricing 2026](https://www.quantvps.com/blog/tradingview-pricing)
- [chartwatch.tv — TradingView plans compared 2026](https://chartwatch.tv/tradingview-plans)
- [promocode.network — TradingView pricing plans compared 2026](https://promocode.network/guides/trading/tradingview-pricing-plans-compared-2026/)
- [finpresso — Robinhood Gold 2026](https://finpresso.com/blog/robinhood-gold-cost)
- [WallStreetSurvivor — Is Robinhood Gold worth it (2026)](https://www.wallstreetsurvivor.com/is-robinhood-gold-worth-it/)
- [pricemyai — Trade Ideas pricing 2026](https://pricemyai.com/pricing/trade-ideas/)
- [toolworthy.ai — Best AI trading tools 2026](https://www.toolworthy.ai/blog/best-ai-trading-tools)
- [teachaitools.blog — AI stock trading tools 2026](https://teachaitools.blog/blog/ai-based-stock-trading-in-2026-best-tools-risks-and-smart-setup)
- [altFINS — Best AI stock trading apps 2026](https://altfins.com/best/best-ai-trading-platforms/best-ai-stock-trading-apps/)
