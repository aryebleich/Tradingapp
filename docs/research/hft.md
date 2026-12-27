# High-frequency trading for retail investors (HOME-02F, 2026-12-25, Claude)

The question: can Brightolio offer high-frequency trading (HFT) to members? **Answer: no, and it should say so plainly.** What it can offer is a simulator that shows why (#/speedlab), and tools for slower styles where speed matters little.

## What HFT is

Firms place, change and cancel large numbers of orders by computer and hold positions for seconds or less. Two common styles:
- **Market making:** offer to buy just under the price and sell just over it, and earn the spread many times.
- **Latency arbitrage:** when the price moves in one place, take the old offers elsewhere before they are changed.

The second is what hurts a slow version of the first: the slow quotes are the ones taken.

## Why retail can't compete on speed

- **The races last millionths of a second.** Aquilina, Budish and O'Neill studied messages for the FTSE 350: about one race a minute in each FTSE 100 stock, a typical race of 5 to 10 microseconds, about 20% of trading volume, and about £2 for the winner of an average race. [1][2]
- **Being near the exchange is a paid service.** As one example, ICE's price list for its UK data center gives a 10 Gb package at £4,650 or £4,900 a month, for exchange members only. [3] We didn't find a full current price for US stock exchanges, so no total is given here.
- **Broker APIs limit requests.** Alpaca documents 200 Trading API requests a minute for each account. [4] A market maker in one busy stock can need more than that in seconds.
- **The rules are changing slowly.** The SEC's half-cent price steps and lower exchange fee cap were moved to November 2027. We read a summary of the notice, not the full text, so check it before relying on the date. [5]
- **Trading often is already hard without the race.** Of Brazilian futures day traders who kept at it for more than 300 days, 97% lost money. [6]

## The simulator (public/speedlab-core.js, #/speedlab)

One stock, one market maker, made-up prices. Everyday orders pay it half the spread. The fair price jumps now and then; if a rival arrives before the quote is changed, the quote is taken at a loss of the jump minus half the spread. Positions are capped and closed at the end of the day. Every speed is run on the same days, so only speed differs.

With the starting numbers (half a cent of half-spread, 4 orders a minute of which 30% arrive, 1 jump a minute averaging 1.5 cents, rivals averaging 10 microseconds, 100 shares, 60 days), the average simulated day is:

| Speed | Average day |
| --- | --- |
| 1 microsecond | +$157 |
| 10 microseconds | -$48 |
| 0.1 millisecond or slower, including a home connection | -$178 |

**These are results of the assumptions, not market data.** Only the one race a minute comes from the study; the rest are our choices, and the member can change them. What does carry over: once you are slower than the rivals, being a little less slow buys nothing, so a rented server doesn't solve it.

Left out: place in the queue, partial fills, late data, and trends after a jump. Most of these would make the slow trader's result worse.

## What Brightolio should do

1. Never call anything HFT or promise speed. AI intraday already says it is slow and rule-based; keep that.
2. Point members to longer holding periods, limit orders, fewer trades and backtests with costs.
3. Don't build a live market-making bot. It would lose to faster traders, and heavy quoting and cancelling can raise questions with brokers and regulators.
4. Next idea: show the spread paid on a member's own past orders (Execution & routing), where a real saving is possible.

## Sources

1. [NBER working paper 29011](https://www.nber.org/papers/w29011)
2. [NBER Digest, October 2021](https://www.nber.org/digest/202110/race-exploit-stock-price-differences-between-exchanges)
3. [ICE European Liquidity Center price list](https://www.ice.com/publicdocs/European_Liquidity_Center_Colocation_Pricing_and_Services_List.pdf)
4. [Alpaca: usage limits](https://alpaca.markets/support/usage-limit-api-calls)
5. [Summary: SEC extends the deadlines for tick sizes and access fees](https://www.findknowdo.com/node/660563)
6. [Chague, De-Losso and Giovannetti, "Day Trading for a Living?"](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=3423101)

Read through search results on 2026-12-25; the full papers and price lists were not opened.
