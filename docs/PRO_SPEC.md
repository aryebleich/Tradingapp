# Pro feature checklist

The owner's request of 2026-12-29: bring every feature below up to a professional level, and fix the website first. The detailed text for each ID is in the owner's spec document; this file tracks progress by the same IDs.

**Rules for every item:** improve what exists instead of adding a second copy; paper first; licensed data, brokers and real money stay behind Admin switches that start off; delayed or modeled data is labeled; works at 360 px and on desktop, by keyboard and in dark mode; hypothetical results say so; tests before a push.

**Status words:** to check (not compared with the code yet), partly (exists, not up to the spec), done, waiting (needs a data license or the owner).

**Build order:** the PRO rows in [AI_HANDOFF.md](../AI_HANDOFF.md), step by step.

## Engineering standards

| ID | Feature | Status | Notes |
| --- | --- | --- | --- |
| R-01 | Reliability | to check | |
| R-02 | Performance | to check | |
| R-03 | Security | to check | |
| R-04 | Transparency | to check | |
| R-05 | Testing | to check | |
| R-06 | Graceful failure | to check | |
| R-07 | Scalability | to check | |
| R-08 | Accessibility | to check | |

## Website fixes

| ID | Feature | Status | Notes |
| --- | --- | --- | --- |
| W-01 | Clean sign-up and sign-in pages | done | PRO-01 |
| W-02 | Credit pack prices | done | Hidden until priced in Admin |
| W-03 | Phone menu and smooth scrolling | done | PRO-01 |
| W-04 | Show content right away | done | PRO-01 |
| W-05 | About page and contact details | done | Owner types who runs it in Admin → SEO |
| W-06 | Honest broker labels | done | PRO-01 |
| W-07 | Better company pages | done | Price chart built, off: needs a data license |

## Charts and technical analysis

| ID | Feature | Status | Notes |
| --- | --- | --- | --- |
| C-01 | Real-time interactive charts | done | Real-time prices need the data switch; otherwise delayed, with a label. A trading halt is not in the price source, so the chart only says that no trades came in |
| C-02 | Advanced candlestick charts | done |  |
| C-03 | Heikin-Ashi charts | done |  |
| C-04 | Renko charts | done | An ATR size can move older bricks a little as prices come in; the settings say so |
| C-05 | Point-and-figure charts | done | Buy and Sell labels are off by default |
| C-06 | Line, area and bar charts | done |  |
| C-07 | Multiple chart layouts | done | 8 charts on the paid plan, 1 on Starter |
| C-08 | Multi-timeframe analysis | partly | 1 minute to 1 month and any own minutes or hours. Seconds wait for the data switch |
| C-09 | Indicator library | done | 129 indicators; the way to 400+ is member-made ones (C-10) |
| C-10 | Custom indicator creation | done | Links can be stopped; copies others saved stay theirs |
| C-11 | Moving averages | done | Alerts on bars of 5 minutes or longer |
| C-12 | RSI | done |  |
| C-13 | MACD | done |  |
| C-14 | Bollinger Bands | done | %B and band width are in the indicator list |
| C-15 | Fibonacci retracement tools | done | Points go to highs and lows by themselves |
| C-16 | Fibonacci extension tools | done |  |
| C-17 | Support and resistance detection | done | The score says how a level held before, not that it will |
| C-18 | Trendline drawing tools | done |  |
| C-19 | Volume profile charts | done | Worked out from the chart's own bars, not from single trades |
| C-20 | Price pattern recognition | done | "Fits the shape" is not a chance of success; the chart says so |

## Stock scanning and discovery

| ID | Feature | Status | Notes |
| --- | --- | --- | --- |
| S-01 | Advanced stock screener | done | Float is the public float in dollars from the annual report; a share count needs licensed data |
| S-02 | Real-time stock scanner | done | Hourly on the free plan, 5 minutes on Pro, 1 minute only with the data switch |
| S-03 | Custom scanning conditions | done | Live count covers figures; conditions on bars are counted when the scan runs |
| S-04 | Unusual volume scanner | done | Volume is one exchange (IEX) until the data subscription |
| S-05 | Unusual options activity scanner | to check | |
| S-06 | Gap-up and gap-down scanner | done | From 4:00 AM with the trades this price feed has |
| S-07 | Premarket stock scanner | to check | |
| S-08 | After-hours stock scanner | to check | |
| S-09 | Breakout stock scanner | done |  |
| S-10 | Oversold and overbought scanner | done |  |
| S-11 | High-volatility stock scanner | done | Implied volatility rank shows after 60 trading days of history |
| S-12 | Penny stock scanner | done | OTC stocks are not in the price feed, so they are left out and the page says so |
| S-13 | Dividend stock scanner | done | Years of growth from up to 10 annual reports |
| S-14 | Fundamental stock scanner | done | Yearly figures; filing dates fill in over the first nights |
| S-15 | Technical indicator-based scanner | done |  |
| S-16 | Options liquidity scanner | done | About 120 of the most traded underlyings, read twice a day |
| S-17 | High-short-interest scanner | to check | |
| S-18 | New 52-week highs and lows scanner | done |  |
| S-19 | Custom saved scanning strategies | done |  |
| S-20 | Automatic scan alerts | done | Telegram for the owner only; a real alert is not tried yet |

## Options trading

| ID | Feature | Status | Notes |
| --- | --- | --- | --- |
| O-01 | Full options chain | done | Prices are labeled delayed until the data switch (OWN-06) |
| O-02 | Calls and puts analysis | done | Open interest is counted once a day by the exchanges |
| O-03 | Options Greeks | done |  |
| O-04 | Implied volatility analysis | done | Rank and percentile show after 20 recorded trading days per symbol |
| O-05 | Historical volatility analysis | done |  |
| O-06 | Options probability calculator | done |  |
| O-07 | Options profit-and-loss calculator | done |  |
| O-08 | Options strategy builder | done |  |
| O-09 | Covered call | done |  |
| O-10 | Cash-secured put | done |  |
| O-11 | Iron condor | done |  |
| O-12 | Iron butterfly | done |  |
| O-13 | Bull call spreads | done |  |
| O-14 | Bear put spreads | done |  |
| O-15 | Calendar spreads | done |  |
| O-16 | Diagonal spreads | done |  |
| O-17 | Straddles and strangles | done |  |
| O-18 | Options risk profile visualization | to check | |
| O-19 | Options backtesting | to check | |
| O-20 | Options rolling and adjustment tools | to check | |

## Trading execution and order management

| ID | Feature | Status | Notes |
| --- | --- | --- | --- |
| E-01 | Market orders | done |  |
| E-02 | Limit orders | done | Extended hours with an Alpaca account |
| E-03 | Stop orders | done |  |
| E-04 | Stop-limit orders | done |  |
| E-05 | Trailing stop orders | done | Alpaca's own trailing stop on Alpaca accounts |
| E-06 | Bracket orders | done | Editing the entry moves both exits on the practice account; at Alpaca each part is edited on its own |
| E-07 | OCO orders | done | Practice account: public/pages/linked.js, src/trading/paperorders.js `placePair`; Alpaca: the Trade page's OCO order class |
| E-08 | Conditional orders | partial | Practice account done: src/trading/conditional.js, public/cond-core.js, public/pages/conditional.js, test/conditional.test.js. Real money waits for the X-05 safeguards and an Admin switch |
| E-09 | Multi-leg options orders | done | Up to 4 legs as one order at a net price, from the strategy builder (public/pages/optbuild.js) or by hand from the chain; never sent leg by leg. Needs a connected Alpaca account (its paper account counts): the built-in practice account holds no options. The limits count what the order can lose (RISK-03) |
| E-10 | One-click trading | done | One-tap orders on practice and test money, off by default, turned on after a confirmation in Order settings; a starting size per symbol (public/orderprefs.js, public/orderkit.js). Real money always opens the review (owner rule), where Ctrl or ⌘ with Enter sends. Keyboard shortcuts for buy, sell and cancel all: public/pages/hotkeys.js |
| E-11 | Price ladder | partial | public/pages/ladder.js: bid and ask sizes, a click fills the ticket. Missing: working orders and the position on their rows, dragging an order; stock depth needs the M-09 license |
| E-12 | Price-walking limit orders | partial | Practice account done: src/trading/walk.js, public/pages/walk.js. Brokerage accounts wait for their own limits and an Admin switch |
| E-13 | Pre-market trading | done | Alpaca accounts and the practice account: limit only, marked on the ticket, with the risk note. Practice fills only at a fresh bid or ask, whole shares (src/trading/paperorders.js `look`, test/paper-hours.test.js). Overnight practice trading (8 PM to 4 AM) is not offered |
| E-14 | After-hours trading | done | Same as E-13. A day order that trades after hours ends at 8 PM (5 PM after an early close), the others at the close |
| E-15 | Order modification and cancellation | done | Practice and Alpaca accounts; other brokerages: in their own app |
| E-16 | Real-time order status | done | Not tried with a real brokerage account yet |
| E-17 | Trade execution history | done | Fees are an estimate |
| E-18 | Advanced order templates | done | Saved orders with side, amount, type, trail, and a stop and target as percentages (public/orderprefs.js, public/orderkit.js, test/orderprefs.test.js) |
| E-19 | Position entry and exit visualization | done |  |
| E-20 | Automatic trade execution | done | Strategies, bots, scanners and webhooks place orders through one checked path (src/trading/brokers.js placeOrder) with the X-05 safeguards; paper by default |

## Market intelligence and research

| ID | Feature | Status | Notes |
| --- | --- | --- | --- |
| M-01 | Real-time market news | done | Summaries of filings come from their official category; headlines keep the source summary |
| M-02 | Live financial news streaming | done | Filings and official releases arrive within about two minutes; the instant headline stream waits behind the switch Licensed news and forecasts |
| M-03 | Economic calendar | done | Forecasts need a licensed source (same switch); the column is empty until then |
| M-04 | Earnings calendar | done | Announced dates and estimates need the Finnhub key; without it dates are estimates from past SEC reports and say so |
| M-05 | Dividend calendar | done |  |
| M-06 | Analyst upgrades and downgrades | to check | |
| M-07 | Institutional block trade alerts | to check | |
| M-08 | Market breadth indicators | to check | |
| M-09 | Level II market data | to check | |
| M-10 | Time and sales | to check | |

## Automation, simulation and customization

| ID | Feature | Status | Notes |
| --- | --- | --- | --- |
| A-01 | Brightolio scripting language | to check | |
| A-02 | Custom trading indicators | to check | |
| A-03 | Custom automated scanning algorithms | to check | |
| A-04 | Strategy backtesting | to check | |
| A-05 | Paper trading simulator | to check | |
| A-06 | Virtual portfolio tracking | to check | |
| A-07 | Historical strategy performance analysis | to check | |
| A-08 | Customizable watchlists | done | The next-earnings column needs the Finnhub key |
| A-09 | Customizable trading workspace | done |  |
| A-10 | Cross-device synchronization | done | The Android app shares watchlists and alerts through the same account; its own screens are the Android rows |

## Performance and speed

| ID | Feature | Status | Notes |
| --- | --- | --- | --- |
| P-01 | Instant startup | done | Not yet: numbers saved after the tab closes (kept for the tab only, for privacy) |
| P-02 | Freeze prevention | done | Pauses logged in Admin → Hosting |
| P-03 | Real-time data streaming | done | One stream per tab (Server-Sent Events); positions beyond 30 update with the page |
| P-04 | Fast multi-chart loading | done |  |
| P-05 | Low resource use | done | Tried with a slowed processor; a real low-end phone is still to do |
| P-06 | Instant workspace switching | done |  |
| P-07 | Fast order submission | done |  |
| P-08 | Instant execution feedback | done |  |
| P-09 | Fast options chains | done | Rows on screen are refreshed every 5 seconds from one shared answer, not a live stream |
| P-10 | Indicator optimization | done | Kept results; slowest 11 ms on 5,000 bars |

## Interface and experience

| ID | Feature | Status | Notes |
| --- | --- | --- | --- |
| U-01 | Modern interface | partly | One type scale, five corner sizes, green and red for gains and losses. Some pages still have colors of their own |
| U-02 | Simplified navigation | done | Nine groups: the eight listed and Invest |
| U-03 | Beginner mode | to check | |
| U-04 | Universal search | done | Recent items are kept per device |
| U-05 | One-click actions | done | Trade from a watchlist row (the quick ticket), an alert from a right-click on the chart, close from the positions list (public/pages/posactions.js). Each follows the one-tap setting of E-10 |
| U-06 | Smart order entry | done | Options tickets show their own check; Smart route picks the account first, so no buying power is shown |
| U-07 | Flexible workspace | done |  |
| U-08 | Window management | done | Browsers open several windows only after a press, so closed ones come back with a Reopen button |
| U-09 | Readable interface | done | Settings → Display and language |
| U-10 | Unified experience | to check | |

## Charting improvements

| ID | Feature | Status | Notes |
| --- | --- | --- | --- |
| CH-01 | Instant chart configuration | partly | Default for every chart, stocks, ETFs and crypto. Per account, per workspace and for options: not yet |
| CH-02 | Reliable drawing tools | done |  |
| CH-03 | Smart trendlines | done |  |
| CH-04 | Complete chart customization | done |  |
| CH-05 | Instant chart rendering | done |  |
| CH-06 | Synchronized charts | done | Charts of the same symbol share their drawings |
| CH-07 | Easy indicator configuration | done |  |
| CH-08 | No-code indicator builder | done | Up to 4 lines and 6 conditions; more in a script |
| CH-09 | Advanced time intervals | done | Range bars from loaded bars; second and tick bars wait for a feed of every trade (OWN-06) and say so |
| CH-10 | Historical analysis and replay | done | As far back as the data source goes; the chart names the first date |

## Trading execution improvements

| ID | Feature | Status | Notes |
| --- | --- | --- | --- |
| X-01 | Custom hotkeys | done | public/pages/hotkeys.js, test/hotkeys.test.js: buy, sell, close or reverse the stock on screen, cancel all, close all, double or halve the size, open a ticket, ? lists every key; off by default, set per device, never while typing. Reverse is for practice and test money only |
| X-02 | Automatic position sizing | done |  |
| X-03 | Visual options builder | done |  |
| X-04 | Easy order modification | done |  |
| X-05 | Advanced automation | done | Risk controls → Safeguards for automatic orders: orders a day (all, each automation, one automation), largest automatic order, a dry run that lists what would have been sent, and the kill switch (src/trading/autosafe.js). Holds for strategies, bots, scanners, webhooks, conditional and scheduled orders and the options income bot |
| X-06 | Transparent order status | done |  |
| X-07 | Volatility protection | done | The halt list is not tried against a real halt yet |
| X-08 | Execution quality analytics | done | src/trading/execquality.js, public/pages/execquality.js, #/execution, test/exec-quality.test.js. Next to what orders paid in spread (EXEC-02) |
| X-09 | One-click position closing | done |  |
| X-10 | Custom order templates | done | With E-18: a size rule (percent of the account at risk) and a limit that walks (practice account, like E-12) |

## Mobile app

| ID | Feature | Status | Notes |
| --- | --- | --- | --- |
| MB-01 | Professional mobile charts | done | An iPhone has no page full screen: there the chart fills the window when turned |
| MB-02 | Touch-friendly drawing | done | Not tried on a real phone yet |
| MB-03 | Adaptive interface | done | The mobile suite fails on a target under 44 px |
| MB-04 | Advanced mobile options chain | done | Checked at 320 and 360 px in the browser, not on a real phone yet |
| MB-05 | Consistent updates | to check | |
| MB-06 | Fast mobile charts | done | Weak connection tried in tests only |
| MB-07 | Mobile workspace customization | done |  |
| MB-08 | Unified navigation | done | Menu stays as a sixth tab; since NAV-01 Workspace stands in Watchlist's place; the earlier bar is a choice in Settings |
| MB-09 | Flexible mobile interface | done | Checked at 360 px in the browser, not on a real phone yet |
| MB-10 | Cross-platform feature parity | to check | |
