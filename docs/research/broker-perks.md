# Broker perks: cash interest, IRA match, currencies, foreign exchanges (BRK-01)

Checked 2026-12-28 from search summaries of comparison sites, not from the brokers' own pages (most are blocked from the work container). **The sources disagree with each other, so none of these figures is shown on the site.** They show the range only.

| Broker | Interest on uninvested cash | IRA match |
| --- | --- | --- |
| Alpaca | High-Yield Cash, up to about 3.56%; another post gives 0.38% | — |
| Fidelity | About 3.3 to 3.5% (money fund, 7-day yield) | None found |
| Interactive Brokers | About 3.4 to 3.6% on Pro, nothing on the first $10,000 | None found |
| Public | About 3.3%, 3.75% with Reserve | 1%, 4% with Reserve |
| Robinhood | About 3.35 to 3.75% with Gold | 1%, 3% with Gold |
| Schwab | About 0.01% | None found |
| Webull | 0.50%, about 3.6 to 3.85% with Premium | 1%, 3.5% with Premium |

Sources: [investingintheweb.com](https://investingintheweb.com/brokers/best-brokers-for-interest-on-cash-usd/), [dollarsahead.com](https://dollarsahead.com/brokerage-cash-sweep-rates/), [brokerfineprint.com](https://brokerfineprint.com/cash-rates), [brokerchampion.com](https://brokerchampion.com/brokers-that-pay-interest-on-cash), [Alpaca](https://alpaca.markets/blog/alpaca-launches-high-yield-cash-program-for-trading-api-users-enabling-growth-on-deposits/). Alpaca lists German, UK, Dutch and Hong Kong stocks; its currency fee was not found on an official page.

## What we built from it

- Rates move with the Fed and hide conditions (a paid plan, a minimum, a first $10,000 that earns nothing), so a wrong number is worse than none. A broker appears only after an admin copies its terms from the broker's own page, with the link and the date.
- A rate is hidden 45 days after that date, until someone checks it again.
- The list is alphabetical, without a ranking, a "best" label or paid places. The page says it is not a recommendation to move an account.
- Members see an estimate for their own cash, before tax, at each linked broker.
