# Feature registry

Every feature in the master plan (docs/research/master-plan.md), one row each, checked against the code (src/, public/pages/, the routes in public/app.js), not only the docs. It is the shared list for Claude, Codex and Grok: **every pull request that adds or changes a feature updates its row**, and `npm test` fails when a page or route is missing from "Every page" at the bottom (test/feature-registry.test.js). The summary is rebuilt by `node scripts/registry.mjs` (the test checks it is current).

How to read a row:
- **Status:** `done` (works, tested, in the menu), `partial` (exists but short of professional), `missing`.
- **Where:** the files and the route (`#/...`) when it exists.
- **Tier:** the plan that unlocks it (DECISIONS.md MP-3): Free (Starter), Pro, Elite, Ultimate, Institutional. These are the app's plan names; the master plan's Plus, Pro and Elite map to Pro, Elite and Ultimate.
- **Flag:** `legal` = needs-legal-review (LEGAL_REVIEW.md L-MP); built only behind its Admin switch, off until the owner signs off (OWN-04). `licensed` = needs a commercial data license before paying customers see it. `delayed` = free source, labelled delayed. `member` = the member's own broker data. `—` = none.
- **V/E:** value 1–5 / effort 1–5 (higher value and lower effort first).

<!-- summary:start -->
## Summary

Rebuilt by `node scripts/registry.mjs` from the rows below: 420 features.

| Section | Done | Partial | Missing |
| --- | --- | --- | --- |
| 1. Professional trading terminal | 54 | 11 | 0 |
| 2. Brightolio AI | 19 | 1 | 0 |
| 3. Advanced market scanners | 18 | 6 | 0 |
| 4. Automated trading ecosystem | 20 | 4 | 0 |
| 5. Institutional financial intelligence | 5 | 7 | 4 |
| 6. Complete portfolio management | 19 | 7 | 0 |
| 7. Financial news and intelligence center | 8 | 5 | 3 |
| 8. Advanced options trading | 12 | 2 | 1 |
| 9. Fundamental research terminal | 10 | 5 | 1 |
| 10. Global multi-asset platform | 6 | 8 | 0 |
| 11. Brightolio Social | 3 | 4 | 7 |
| 12. Brightolio Marketplace | 0 | 5 | 8 |
| 13. Brightolio Academy | 2 | 9 | 2 |
| 14. Professional trade journal | 10 | 2 | 1 |
| 15. Advanced alerts and monitoring | 14 | 1 | 1 |
| 16. Brightolio Enterprise | 35 | 16 | 5 |
| 17. Brightolio Developer Cloud | 1 | 6 | 5 |
| 18. Mobile and desktop ecosystem | 6 | 5 | 1 |
| 19. Security and infrastructure | 26 | 8 | 1 |
| **All** | **268** | **112** | **40** |

### The 20 biggest gaps

Missing or partial rows with the highest value for the effort (V/E), licensed rows left out (they wait for a data license):

| # | ID | Feature | Status | V/E |
| --- | --- | --- | --- | --- |
| 1 | T-59 | A limit order that walks from the middle toward the other side, on the practice account (E-12) | partial | 4/2 |
| 2 | T-61 | Orders on a condition (price, indicator, another symbol's move, time of day), with a log of every check, on the practice account (E-08) | partial | 4/2 |
| 3 | T-44 | More brokers through SnapTrade (SNAP-01): members link a broker on SnapTrade's page to view or trade; every order is reviewed with the broker's estimate and confirmed | partial | 4/2 |
| 4 | I-03 | Congressional stock trading tracker | partial | 4/2 |
| 5 | I-05 | SEC filings monitor | partial | 4/2 |
| 6 | I-16 | Economic intelligence dashboard | partial | 4/2 |
| 7 | P-22 | Investments at other firms, view only (Akoya, AKO-01) | partial | 4/2 |
| 8 | P-26 | Plans through Google Play in the Android app (OWN-23): each purchase is checked with Google, renewals and endings are read from Google, and nobody is charged twice | partial | 4/2 |
| 9 | P-23 | Brightolio Visa debit card, test build on Stripe Issuing (CARD-01): virtual cards, a real-time check of every purchase, test bank transfers in, refills from Bright Cash practice positions | partial | 4/2 |
| 10 | P-25 | What your brokers offer (BRK-01): interest on cash, IRA match, currencies, foreign exchanges | partial | 4/2 |
| 11 | N-03 | Economic calendars | partial | 4/2 |
| 12 | F-02 | Balance sheets | partial | 4/2 |
| 13 | F-03 | Income statements | partial | 4/2 |
| 14 | F-04 | Cash flow statements | partial | 4/2 |
| 15 | AC-08 | AI financial tutor | partial | 4/2 |
| 16 | E-33 | Creator program (GROW-08): rules, draft check, approved creators' links, a record of posts | partial | 4/2 |
| 17 | E-44 | Licensed news stream and economic forecasts (PRO-10; L-NEWS1) | partial | 4/2 |
| 18 | E-46 | News emails to members who asked for them (MAIL-01; L-MAIL1) | partial | 4/2 |
| 19 | AP-02 | iPhone application | partial | 4/2 |
| 20 | AP-03 | Windows application | partial | 4/2 |
<!-- summary:end -->

## 1. Professional trading terminal

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-01 | Real-time market data | partial | src/market/streams.js, src/alpaca/stream.js, src/market/datasources.js, public/fresh.js (one freshness label: Real-time, Delayed up to 15 min, End of day, with the source, on trade, chart, scanner and stock pages) | Consolidated (SIP) quotes for paying users need an exchange license; today real time is the IEX feed or the member's own broker feed | Terminal | Free | licensed | 5/4 |
| T-02 | Advanced interactive charts | done | public/chart.js, #/chart | Tick and second charts | Terminal | Free | — | 5/3 |
| T-03 | Hundreds of technical indicators | partial | public/chart.js (14 built in), public/script.js (custom indicators) | A library of 100+ ready indicators with search | Terminal | Pro | — | 4/3 |
| T-04 | Custom drawing tools | done | public/chart.js (trend line, ray, extended, horizontal and vertical lines, channel, box, arrow, text, Fibonacci, undo and redo, price-alert lines (ALERT-03)), saved to the account per symbol and timeframe (src/market/chartdrawings.js, public/chartsync.js; CHART-01) | Fibonacci extensions (PRO-11) | Terminal | Free | — | 3/2 |
| T-05 | Multiple synchronized charts | done | public/chart.js and public/chartsync.js (1 to 8-chart layouts in colored groups; linked symbol, timeframe or one per pane, and crosshair; the symbol link reaches pop-out windows; CHART-01) | — | Terminal | Pro | — | 4/2 |
| T-06 | Level II market data | partial | public/chart.js order-book ladder (depth for crypto, top of book for stocks) | Level II for stocks needs an exchange depth license | Terminal | Elite | licensed | 3/4 |
| T-07 | Market depth visualization | partial | public/chart.js ladder | A depth chart; stock depth needs the Level II license | Terminal | Elite | licensed | 3/3 |
| T-08 | Time and sales | done | public/pages/tape.js (TAPE-01: on the Trade page under the price ladder; the latest trades newest first with time, price, size and exchange, the tick test colours each print, size filters All/100+/1K+/10K+ for stocks and All/0.1+/1+/10+ for crypto, a summary of volume, VWAP and uptick share, pauses while looked at, refreshes only while visible; the free IEX feed is named), src/alpaca/data.js tape, GET /api/alpaca/data/tape | — | Terminal | Pro | member | 4/2 |
| T-09 | Advanced order types | done | src/trading/paperorders.js, src/alpaca/trading.js, public/pages/orderdesk.js, #/trade (Max and 25/50/75% of buying power in the dollar box, costs and price source in the review, the Trade tools card) | — | Terminal | Free | — | 5/3 |
| T-10 | One-click trading | done | public/orderprefs.js, public/orderkit.js, public/app.js (quick ticket), public/chart.js, GET/PUT /api/prefs/orders; test/orderprefs.test.js | Real money always keeps the review; one tap is for practice and test money (EXEC-03) | Terminal | Free | — | 3/2 |
| T-11 | Options chains | done | src/trading/optionsdesk.js, public/pages/optionsdesk.js, #/options | — | Terminal | Free | member | 5/3 |
| T-12 | Options strategy builder | done | src/trading/options.js, public/pages/optionslab.js, #/optionslab | — | Terminal | Pro | — | 4/3 |
| T-13 | Extended-hours trading | partial | src/alpaca/trading.js (extended_hours), src/trading/active.js; overnight per symbol from the broker asset data, src/market/overnight.js + GET /api/alpaca/assets/:symbol/overnight (TREND-04); NMS 23/5 (2026-12-06): DAY/GTC limit orders, overnight_tradable/overnight_halted order guard with a 7:55 PM ET asset sync, 8-9 PM ATS-only note, optional SIP+ATS quote merge (ALPACA_OVERNIGHT_FEED) | Extended hours on every broker that offers it, and in the paper simulator | Terminal | Free | — | 3/2 |
| T-14 | Multi-broker order execution | done | src/ext/brokers.js, src/trading/brokers.js, #/brokers | — | Terminal | Free | — | 5/4 |
| T-15 | Customizable trading workspaces (WS-01, WS-02): any number of boards, 26 chart types, panels to drag, resize and link, own average price and orders on the charts, saved scanner panels, boards shared by link | done | public/pages/workspace.js, public/ws-core.js, public/ws-charts.js, #/workspace, GET/PUT /api/prefs/boards; test/workspace.test.js | — | Terminal | Pro | — | 4/2 |
| T-16 | Trading hotkeys and the price ladder | done | public/pages/ladder.js (LADDER-01: price ladder on both Trade pages, best bid and ask for stocks with the feed named, the full crypto book grouped per row, a click fills the ticket with a limit order and never sends it, held still while pointed at or tapped), public/pages/hotkeys.js (Buy, Sell, Cancel all, Close all; set up on #/active, off by default, practice money first, real money only with its own switch and always through the review and the server step-up), public/pages/commands.js and public/pages/search.js (the Ctrl+K command bar) | US stock depth (Level II) needs a licensed feed (OWN-06); pinning the ladder beside the ticket | Terminal | Elite | — | 4/2 |
| T-17 | Market replay | done | src/trading/marketreplay.js, public/pages/marketreplay.js, public/replay-core.js (REPLAY-01: a past day bar by bar with pretend money, "Surprise me"), #/chart/marketreplay; the chart's own Replay button | 1-minute bars; short selling and options in the practice | Terminal | Free | — | 3/4 |
| T-18 | Paper trading | done | src/trading/brokers.js paper simulator, src/trading/paperorders.js, #/trade | — | Terminal | Free | — | 5/1 |
| T-19 | Live-UI effects | done | public/fx.js (styles at the end of public/theme.css; the landing beam in public/site.css): gradient border beam (AI input, order tickets, Place order, the landing page's main button), price flash, ticker tape with live dot (#/trade), count-up KPIs (Home), skeleton shimmer, watchlist sparklines, top-right toasts (fills, rejections, alerts), "go to …" in Ctrl+K | — | Terminal | Free | — | 3/2 |
| T-20 | Positions toolbar: Add cash evenly and Trim all positions | done | public/pages/posactions.js, public/pages/trading.js (toolbar next to Equalize positions), src/trading/equalize.js planSpread, POST /api/equalize/spread/preview and /run (POS-02: a percentage or a dollar amount, cash only and never margin, trades under $1.00 skipped and listed, holdings to include, whole shares, leveraged ETFs flagged with their risk note, password to place) | — | Terminal | Free | — | 4/2 |
| T-21 | Positions grouped by strategy | done | public/pages/posgroup.js, src/trading/posstrategy.js, public/pages/trading.js and simple.js (a gear on both Positions pages), GET /api/posstrategy, POST /api/posstrategy/view and /move (POS-03: one section per strategy with its paper or live status, value, day change and P&L, adding up to the combined total; Unassigned; moved from Details and audited; the choice kept for each member; sections collapse on phones). POS-04: the gear holds every Positions setting in both views: combined or grouped, how sections start, the columns shown, row spacing, the detail lines, hiding positions under a dollar amount (still in the totals), and a reset. They are kept for each member (POST /api/posstrategy/prefs).; POS-05: the P/E ratio and earnings growth in Details and as an optional column (src/market/fundamentals.js GET /fundamentals/eps), and phone cards placed by column name with the actions on one row; POS-06: a third view, Group by asset type (stocks vs bonds, then single companies vs ETFs and funds, then sector or a fund's category; a level with one group folds into its parent; a stocks/bonds mix bar; src/market/assetclass.js, GET /api/posstrategy/classes, test/posasset.test.js) | — | Terminal | Free | — | 4/2 |
| T-22 | Risk preview in every order review, and entry rules (RISK-01) | done | src/trading/riskpreview.js (worst case, loss at the stop, a typical and a rough day from 20-day volatility, cash and margin after, weight and effective exposure before and after, a dry run of the member's own rules), POST /api/risk/preview, public/riskpreview.js (quick ticket and Trade page, with a trial stop price), src/trading/risk.js (riskPct, minRewardRisk, lockStops: opt-in, in Risk controls), src/routes/alpaca.js (a locked stop can't be widened); test/riskpreview.test.js | Options orders keep the options desk's numbers; brackets on the paper account (BRKT-01) | Terminal | Free | — | 5/3 |
| T-23 | Leveraged ETF holding calculator (LEV-10) | done | src/trading/levdecay.js (the fund against its multiple of the index over chosen days, split into the daily reset and fees/tracking; the loss when the index ends flat for 1 day to 1 year at its own volatility; days held for the member's own funds; prices that don't fit together are refused), GET /api/tools/decay, #/tradetools?tab=decay; always with the risk note; test/levdecay.test.js | A longest-hold reminder | Terminal | Free | — | 4/2 |
| T-24 | Paper-to-live checklist (READY-01) | done | src/trading/readiness.js (20 finished paper trades, 30 days of keeping the plan, a daily loss limit, a size limit, the basics lesson, two-factor or a passkey), GET /api/daycoach/ready, #/daytrader, and the review of the first order on a real-money account (public/riskpreview.js); informs only, never blocks an order | A longest-hold reminder | Terminal | Free | — | 4/2 |
| T-25 | Why did it trade? (EXPL-01) | done | src/trading/why.js (one sentence per automated order from the values it decided on, no AI; saved in order_intents, paper_orders and fills.why; a trade without one says so), GET /api/why, #/insights?tab=why, the Journal's "Why?", the week's automations on the Coach tab, and Reality Check's verdict history (src/rotation/reality.js verdictHistory) on #/strategy; test/why.test.js refuses an automated order without a reason | A longest-hold reminder | Terminal | Free | — | 4/2 |
| T-26 | Bracket templates and practice brackets (BRKT-01) | done | public/bracket-core.js, public/pages/brackets.js (both tickets), src/trading/brackets.js, GET/PUT /api/brackets, src/trading/paperorders.js (entry, then a target and a stop where one cancels the other), test/brackets.test.js | Short-sale brackets on the practice account | Terminal | Free | — | 4/2 |
| T-59 | A limit order that walks from the middle toward the other side, on the practice account (E-12) | partial | public/walk-core.js, public/pages/walk.js, src/trading/walk.js, POST /api/paper/orders/walk, #/orders; test/walk.test.js | Brokerage accounts, behind an Admin switch | Terminal | Free | — | 4/2 |
| T-60 | Broker setup notes (BROK-03): how each SnapTrade broker connects, what to do there first, links to its own guide, and "May have problems" | done | src/ext/snap-broker-notes.js, src/ext/brokerguide.js, public/pages/addbroker.js (#/brokers?add=), test/snap-broker-notes.test.js | On since the owner's approval (2026-12-30); switch "Broker setup notes (SnapTrade)" | Terminal | Free | — | 4/1 |
| T-61 | Orders on a condition (price, indicator, another symbol's move, time of day), with a log of every check, on the practice account (E-08) | partial | public/cond-core.js, public/pages/conditional.js, src/trading/conditional.js, GET/POST /api/paper/conditional, #/orders; test/conditional.test.js | Brokerage accounts, behind an Admin switch | Terminal | Free | — | 4/2 |
| T-58 | Two linked orders on the practice account, the first to fill cancels the other (E-07) | done | public/pages/linked.js, src/trading/paperorders.js (placePair), POST /api/paper/orders/pair, #/orders; test/linked-orders.test.js | A pair of two entries on Alpaca accounts (the broker links only a target and a stop) | Terminal | Free | — | 4/2 |
| T-27 | Order lists: several orders, one review (STAGE-01) | done | public/staging-core.js, public/pages/staging.js (both tickets), src/trading/staging.js (/api/staging: list, add, check, send), test/staging.test.js | Short-sale brackets on the practice account | Terminal | Free | — | 4/2 |
| T-28 | (ACCT-01) Brokerage accounts: one Alpaca panel for members, Admin list and opening-flow test | done | public/alpaca-ui.js connectPanel (#/account, #/accounts, #/open-account), Admin → Brokerage accounts (#/admin-brokerage, public/pages/brokerage-admin.js, src/admin/brokerage.js), test/brokerage-admin.test.js | — | Terminal | Free | — | 4/2 |
| T-29 | (ACCT-02) Guided account opening: the customer's details in our own fields, encrypted in their browser, handed to Alpaca's application one tap at a time, then Authorize | done | public/alpaca-open.js (#/open-account), test/alpaca-open.test.js | — | Terminal | Free | — | 4/2 |
| T-30 | (ACCT-03) Account-opening assistant: eight screens from start to first trade, one reminder, deposit notice, step counts for Admin | done | public/open-assistant.js, public/photo-check.js (#/open-account), src/alpaca/assistant.js (/api/open-assistant), test/open-assistant.test.js | Off until the owner turns it on in Admin → Brokerage accounts | Terminal | Free | — | 5/3 |
| T-31 | (ASSIST-01) Brightolio Assist: guides members through Alpaca's pages, explains every step and word, copies answers; the page script and contract for typing in the Android app | partial | public/assist.js (#/assist), public/assist-core.js, public/assist-page.js, src/alpaca/assistant.js (/explain), docs/ASSIST.md, test/assist.test.js, test/e2e/run.mjs | The Android screen; Alpaca's OK for typing | Terminal | Free | — | 5/4 |
| T-32 | (ASSIST-03) Assist guides: two-factor, bank linking, payday deposits, tax forms, statements, transfers, options and crypto, support letter, Schwab and TradeStation; OPEN text link; one next-day message | done | public/assist-guides.js, public/assist-tools.js, public/assist.js, src/alpaca/assist-care.js (/api/open-assistant/reminders, /month, /text-ok), docs/ASSIST_PLAN.md, test/assist-care.test.js | — | Terminal | Free | — | 5/4 |
| T-63 | (RISK-03) The member's limits on options orders: what they can lose, by contract size and by the stock | done | src/trading/option-worth.js, src/trading/risk.js, src/routes/alpaca.js, test/option-limits.test.js | — | Terminal | Free | — | 4/2 |
| T-64 | (AIM-01) AI Portfolio Manager: a simulated portfolio for each member, run every trading day by the owner's 130 rules, with every limit checked in code, every decision logged, and daily and weekly reports against the S&P 500 | partial | src/aim/rules.js, src/aim/research.js, src/aim/engine.js, src/aim/routes.js, src/aim/rulebook.js, src/aim/gate.js, public/pages/aimanager.js, /api/aimanager, #/aimanager, job aimanager, tables aim_managers, aim_orders, aim_decisions, aim_days, aim_events, aim_reports and aim_research, test/aim-rules.test.js, test/aim-engine.test.js | The switch (Legal gates, L-AIM1). This row is simulated money only; real money is T-65. Banks, insurers, property trusts and ADRs are left out; a second source for company figures is not connected | Portfolio | Free | legal | 5/4 |
| T-65 | (AIM-02) AI Portfolio Manager with real money: a member turns it on for their own linked Alpaca account after accepting the risks. At most 10% of an account (an owner setting), every rule checked before every order, an order ID of its own, STOP, and an owner button that stops all of it. Members can add their own AI key, or sign in with OpenRouter, for the company readings | partial | src/aim/live.js, src/aim/engine.js, src/aim/rules.js, src/ai/memberkeys.js, public/pages/aimanager.js, public/pages/owner.js, /api/aimanager/live, /api/ai-keys, /api/admin/aim, /oauth/openrouter, table member_ai_keys, test/aim-live.test.js | The owner's switch (Legal gates, L-AIM2, owner only). Alpaca only: other brokers take whole shares only, or need a confirmation for every order. First real day to be watched by the owner | Portfolio | Free | legal | 5/4 |
| T-62 | Safeguards for automatic orders (X-05): orders a day for all or one automation, largest automatic order, a dry run that lists what would have been sent | done | src/trading/autosafe.js, src/trading/risk.js, public/pages/analytics.js (#/risk), GET/PUT /api/risk/auto, test/autosafe.test.js | — | Terminal | Free | — | 4/2 |
| T-33 | (RISK-02) One inbox and push message a day per rule when a rule stops an automated order; the latest stops on Risk controls | done | src/trading/blocked.js, src/trading/risk.js, public/pages/analytics.js (#/risk), test/automation-notices.test.js | — | Terminal | Free | — | 4/2 |
| T-34 | (LEV-11) Longest-hold reminder for leveraged ETFs; never sells | done | src/trading/levhold.js, public/pages/tradetools.js (#/tradetools), /api/tools/decay/remind, test/automation-notices.test.js | — | Terminal | Free | — | 4/2 |
| T-35 | (EXPORT-01) Weekly or monthly CSV exports of trades, profit and loss, and open tax lots, kept in the app | done | src/wealth/exports.js (/api/exports), public/pages/taxes.js (#/tax), test/automation-notices.test.js | — | Terminal | Free | — | 4/2 |
| T-36 | (TVPACK-01) TradingView set-up guide: messages for five strategies and a test on the practice account | done | public/tv-setup.js, public/pages/signals.js (#/signals), docs/research/tradingview-pack.md, test/automation-notices.test.js | — | Terminal | Free | — | 4/2 |
| T-37 | (GAP-01) Gap list and opening-range plan (5, 15 or 30 minutes) with a stretched-from-VWAP note; fills the ticket, never sends | done | src/market/gapplan.js (/api/scanners/gaps, /gap-plan), public/gap-plan.js (#/daytrader), test/gapplan.test.js | — | Terminal | Free | — | 4/2 |
| T-38 | (SIMCOST-01) Backtest cost presets and the odds of a 10, 20, 30 or 50% drop within a year | done | src/trading/engine.js, public/pages/labs.js (#/backtest), test/gapplan.test.js | — | Terminal | Free | — | 4/2 |
| T-39 | (TG-01) The owner's updates in Telegram, with a chart for price alerts and a test picture; admins only, off by default | done | src/messaging/telegram.js (/api/admin/telegram), src/messaging/png-chart.js, public/tg-card.js (#/admin-comms), test/telegram.test.js | — | Terminal | Free | — | 3/2 |
| T-40 | (WALK-01) "Did it hold up?" on seven backtest pages: the result in four periods, against the benchmark where there is one | done | public/period-check.js, public/levorb-core.js (daily equity), test/period-check.test.js | — | Terminal | Free | — | 4/2 |
| T-41 | (ALERT-04) Drag a price alert on the chart to a new price; an alert when the price crosses a drawn trend line | done | public/trendline.js (line math, used by the page and the server), public/chart.js, src/market/price-alerts.js, test/trend-alerts.test.js | — | Terminal | Free | — | 4/2 |
| T-42 | (VON-01) The owner's updates by text and picture message through Vonage, to an admin's own verified phone, with a daily limit; automatic replies to members' texts (VON-02); delivery results at an address each text names itself (VON-03); switch on, idle until the keys are saved | done | src/messaging/vonage.js (/api/admin/vonage, /api/vonage/inbound, /api/vonage/status, /media/chart/:file), public/tg-card.js, test/vonage.test.js | — | Terminal | Free | — | 4/2 |
| T-43 | (HOME-02E) High-dividend paper strategy: one shared $10,000 paper book, dividend safety before yield, rebuilt monthly, with results by month against SPY and SCHD | done | src/trading/highdiv.js, #/strategies/highdiv (public/pages/highdiv.js), /api/highdiv, tables hdiv_book, hdiv_runs, hdiv_nav, hdiv_events, test/highdiv.test.js | — | Terminal | Free | — | 4/2 |
| T-44 | More brokers through SnapTrade (SNAP-01): members link a broker on SnapTrade's page to view or trade; every order is reviewed with the broker's estimate and confirmed | partial | src/ext/snaptrade.js, public/pages/snap.js, /api/snaptrade, /webhooks/snaptrade, #/brokers, test/snaptrade.test.js | Built and tested against a stand-in; the owner's keys, a test link and SnapTrade's production approval, then the switch (OWN-19, Legal gates L-SNAP1) | Terminal | Pro | legal | 4/2 |
| T-45 | Tools across brokers (BTOOL-01): every linked broker on one screen with one total, stocks with crypto and one move alert on everything held, the 30-day dividend and earnings calendar, idle cash with a weekly notice; each behind its own switch | done | src/ext/brokertools.js, src/admin/brokertools.js, public/pages/allbrokers.js, /api/broker-tools, /api/admin/broker-tools, test/brokertools.test.js | — | Portfolio | Pro | member | 4/2 |
| T-46 | Bright Cash (BTOOL-01): cash from a list of positions the member put in order, shown with the expected costs and confirmed once; a notice when cash is under their level; the money stays at their own broker | done | src/trading/brightcash.js, src/trading/orderplan.js, public/pages/orderplan.js, /api/broker-tools/cash, /api/order-plans, table order_plans, test/brokertools.test.js | — | Portfolio | Pro | member | 4/2 |
| T-47 | Rebalance, tax-loss finder and strategies (the leveraged ETF trio included) on a member's own broker (BTOOL-01): orders are prepared, the member reviews and confirms; each behind its own switch | done | src/trading/orderplan.js, src/trading/rules.js, src/wealth/taxpilot.js, src/rotation/ownbroker.js, src/trading/levtrio-own.js, /api/levtrio-own, test/ownbroker.test.js | — | Portfolio | Pro | member | 4/2 |
| T-48 | Orders by text on a real account, reviewed first (BTOOL-01): BUY 5 AAPL and the broker answers with the broker's estimate; CONFIRM and the PIN within four minutes sends it; off until the owner's switch | done | src/messaging/confirm-order.js, src/messaging/commands.js, src/messaging/member-text.js, test/brokertools3.test.js | — | Terminal | Free | member | 4/2 |
| T-49 | Brightolio in Telegram for members (BTOOL-01): link a chat in Settings, then prices, alerts, balances and orders with the same commands and PIN; off until the owner's switch | done | src/messaging/telegram-members.js, src/messaging/telegram.js, public/pages/settings.js, /api/telegram, /webhooks/telegram, test/brokertools3.test.js | — | Terminal | Free | member | 4/2 |
| T-50 | Automatic journal (BTOOL-01): trades made at linked brokers are added every day, with a review of the week on Sunday; the AI gets counts, never amounts; off until the owner's switch | done | src/wealth/autojournal.js, public/pages/analytics.js, /api/auto-journal, test/brokertools3.test.js | — | Portfolio | Pro | member | 4/2 |
| T-51 | Verified results (BTOOL-01): members who join show percentages from all their real accounts together, deposits taken out, three days late, under an alias; off until the owner's switch | done | src/trading/verified.js, public/pages/social.js, /api/verified, tables verified_days and verified_members, test/brokertools3.test.js | — | Social | Free | member | 4/2 |
| T-52 | Linked brokers, part 2 (SNAP-02): stop and stop-limit orders, AI bots that prepare orders the member confirms, a notice when a waiting order ends (each behind its own switch, off); view-only accounts and positions marked everywhere, without trade buttons; the broker sign-in in a browser tab in the Android app | done | src/ai/ownbots.js, src/ext/snaptrade.js, src/ai/aibots.js, public/pages/simple.js, public/pages/allbrokers.js, /api/aibots, table snap_watch, test/snaptrade2.test.js, test/snaplink.test.js (SNAP-03: the way back from the broker) | — | AutoTrade | Pro | member | 4/2 |
| T-55 | Closed positions leave every positions list right away, however they were closed (POS-08) | done | src/trading/held.js (GET /api/positions/held), src/trading/holdings-changed.js (every process and open screen looks again after an order), public/held-watch.js, watchPositions in public/app.js; Positions, All brokers, Home, Trade, All accounts, Every broker, Active desk, My options, Workspace; test/held.test.js; the app: Repo.kt WatchHeld | — | Terminal | Free | — | 4/2 |
| T-54 | Brokers (BROK-01): a card for every broker with its state and what it supports, balances and last answer, the account that opens first, a broker picker on Trade, Positions and Orders, and all brokers in one list | done | src/ext/brokerhub.js, public/pages/brokers.js, public/pages/brokerbar.js (#/brokers), /api/broker-hub, table broker_health, test/brokerhub.test.js | — | Terminal | Free | — | 4/2 |
| T-56 | Next steps for a symbol (LINK-01): links between chart, ticket, option chain, strategy builder, analyzer, orders and positions, the open section's tools under its menu entry, and Chart and Trade buttons in rows | done | public/symlinks.js, public/app.js, test/symlinks.test.js | — | Terminal | Free | — | 4/1 |
| T-57 | Add a broker (BROK-02): search, three questions to choose, and for 14 brokers what to prepare, how to open the account, how to link it and how to end the access; a message when linking opens | done | src/ext/brokerguide.js, public/pages/addbroker.js, public/pages/broker-fit.js (#/brokers?add=, #/brokers?choose=1), /api/broker-guide, table broker_waits, test/brokerguide.test.js | Facts carry a date; most brokers link only once SnapTrade is on (OWN-19) | Terminal | Free | — | 5/2 |
| T-53 | Workspace: map of my positions, what I hold, gain and loss, account value, eight more charts, any number of boards (WS-03) | done | public/ws-panels.js, public/ws-core.js, public/ws-charts.js, public/pages/workspace.js; test/workspace.test.js | Saved Scanner panels, order lines, sharing a layout (WS-02) | Terminal | Pro | — | 4/2 |

## 2. Brightolio AI

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A-01 | AI trading copilot | done | src/ai/chat.js, src/ai/aitrading.js, public/pages/studio.js, #/ai | Confidence on each answer (A-19) | AI | Free | — | 5/2 |
| A-02 | AI stock research | done | src/market/stock.js, src/market/research.js, #/analyze | — | AI | Free | — | 5/2 |
| A-03 | AI portfolio analysis | done | src/wealth/pnlwhy.js (today's P&L by factor, and each holding's move with its news or the market or sector behind it), src/wealth/diversify.js, #/dashboard, #/diversify | — | AI | Pro | — | 4/2 |
| A-04 | AI-powered market scanner | done | src/ai/aisignals.js (nightly), #/aisignals, src/market/scanpresets.js explain() + GET /api/scanners/why/:symbol (why each one-tap scan match matched: the bar, volume against normal, the 52-week high, the 20-day range, the 3-month move, the averages, that day's headlines), #/scanner | — | AI | Elite | — | 4/3 |
| A-05 | AI news interpretation | done | src/market/sentiment.js daily brief, #/news | — | AI | Pro | — | 4/2 |
| A-06 | AI earnings analysis | done | src/market/intel.js earnings-call summaries, #/earnings | — | AI | Elite | — | 4/2 |
| A-07 | AI options strategy analysis | done | src/trading/optionsdesk.js AI strategist, #/options | — | AI | Elite | — | 4/2 |
| A-08 | AI risk detection | done | src/wealth/riskchecks.js (daily rule checks: own position limit, holdings that move together, earnings before an option expires, margin-call distance), GET /api/portfolio-risk/checks, the after-close alert (off by default), src/wealth/portfoliorisk.js, src/tradetools/aiguard.js, #/riskview; XRAY-02: src/wealth/exposure.js (effective exposure, correlation heatmap, 60/40 benchmark; test/exposure.test.js) | — | AI | Elite | — | 4/3 |
| A-09 | AI technical analysis | done | src/ai/chartcopilot.js, src/ai/chat.js technical_snapshot, #/chart | — | AI | Free | — | 4/2 |
| A-10 | AI fundamental analysis | done | src/market/stock.js AI summary, #/analyze | — | AI | Pro | — | 4/2 |
| A-11 | AI-generated daily market briefings | done | src/market/sentiment.js, src/market/newspicks.js, src/wealth/brief.js, public/aihonest.js (AIP-01: not-advice line, record with losses, method on #/newspicks and #/aifunds), #/brief | — | AI | Free | — | 4/2 |
| A-12 | AI trade journal analysis | done | src/wealth/coach.js (journal coach: this week vs last, size after a loss, trading soon after a loss, outside regular hours, by setup and by mood, plus the behaviour-coach habits), GET /api/insights/coach, #/insights?tab=coach, src/wealth/insights.js, src/core/extras.js coach | — | AI | Elite | — | 4/3 |
| A-13 | AI strategy generator | done | src/ai/ai.js, src/trading/playbooks.js aiBuild, #/playbooks | — | AI | Pro | — | 5/2 |
| A-14 | AI financial report reader | done | src/market/research.js (10-K, 10-Q from EDGAR), #/research | — | AI | Pro | — | 4/2 |
| A-15 | Conversational stock screening | done | src/market/askscreen.js (rules first, AI only for what the rules miss, its answer checked against the screen's filters), POST /api/plain-research/ask, src/market/plainresearch.js, #/research "Ask in plain words" | — | AI | Free | — | 4/3 |
| A-16 | Voice-controlled financial assistant | done | public/pages/studio.js (browser voice), src/messaging/hotline.js, #/hotline | — | AI | Free | — | 3/2 |
| A-17 | Personalized market intelligence | done | src/wealth/mybrief.js (Your holdings today: the practice holdings and watchlist, today's moves, sector funds, earnings in 7 days, the last day's headlines), GET /api/mybrief, #/brief, src/market/newspicks.js, src/wealth/brief.js | — | AI | Elite | — | 4/3 |
| A-18 | AI agents that continuously monitor investments | partial | src/ai/ml.js, src/ai/agentic.js, public/watchwords.js, #/agents, #/agenthub | Agents that watch chosen symbols and alert with their reasons, within the plan's AI caps. Watch in plain words (AITOOLS-06) turns a sentence into a price alert or alert-only scanner | AI | Elite | — | 4/3 |
| A-19 | Reasoning, sources and confidence on every AI answer | done | src/ai/ai-evidence.js on the chat, stock summaries, Why your P/L moved, AI tools, AI morning picks and AI signals (as forecasts, never "high"), and the options desk strategist, explainer and review; shown by evidenceHtml in public/app.js | — | AI | Free | — | 5/3 |
| A-20 | AI usage and spend caps per provider | done | src/ai/usage.js, src/ai/llm.js, src/aichat/engine.js, public/pages/owner.js (Admin → AI & privacy), #/admin-ai | Calls, tokens and estimated spend per provider and day; per-use providers capped at $0 until the owner raises the cap (AI-01) | AI | Free | — | 5/2 |

## 3. Advanced market scanners

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| S-01 | Real-time stock scanner | partial | src/market/scanner.js (every 5 minutes on paid plans), #/scanner | Streaming scans on live ticks (needs T-01's real-time data) | Scanner | Elite | licensed | 4/4 |
| S-02 | Premarket scanner | done | src/market/extscan.js, /api/scanners/extended, the premarket card on #/scanner (public/pages/build.js) | Volume for the session itself needs minute bars; consolidated (SIP) prices need the data subscription | Scanner | Pro | member | 4/2 |
| S-03 | After-hours scanner | done | src/market/extscan.js, /api/scanners/extended, the after-hours card on #/scanner (public/pages/build.js) | Volume for the session itself needs minute bars; consolidated (SIP) prices need the data subscription | Scanner | Pro | member | 4/2 |
| S-04 | Unusual volume scanner | done | src/market/scanpresets.js, src/market/scanner.js POST /scanners/preset, #/scanner one-tap scans | — | Scanner | Pro | — | 4/2 |
| S-05 | Breakout scanner | done | src/market/scanpresets.js (52-week high, range breakout), #/scanner one-tap scans, each match links to its chart | — | Scanner | Pro | — | 4/2 |
| S-06 | Momentum scanner | done | src/market/scanpresets.js momentum (3-month rate of change, 50/200-day averages), #/leaders (New leaders) | — | Scanner | Pro | — | 3/2 |
| S-07 | Penny stock scanner | done | src/market/scanpresets.js penny (under $5 from the most active stocks, money traded a day, thin flagged, risk note) | — | Scanner | Pro | — | 3/1 |
| S-08 | Options flow scanner | partial | src/market/intel.js unusual flow from the chain (delay by plan) | Market-wide flow from a paid vendor needs a license; today it is per symbol from the chain | Scanner | Elite | licensed | 4/4 |
| S-09 | Unusual options activity | partial | src/market/intel.js | A market-wide list (S-08's license) | Scanner | Elite | licensed | 4/3 |
| S-10 | Short squeeze indicators | partial | src/trading/shortdesk.js, src/market/intel.js (FINRA short volume) | Short interest (FINRA, twice a month) and days to cover in one score, labelled delayed | Scanner | Pro | delayed | 3/2 |
| S-11 | Insider buying tracker | done | src/market/insiders.js (EDGAR Form 4, a job every 30 minutes), /api/insiders, #/insiders (Research → Insider trades), a link from the stock page | Alerts on a watched symbol (AL-07); saved cluster presets | Scanner | Pro | delayed | 5/2 |
| S-12 | Institutional ownership tracker | partial | src/market/institutions.js (13F by manager), #/institutions | Per-stock ownership: which funds hold it and what changed | Intelligence | Pro | delayed | 4/3 |
| S-13 | Dividend scanner | done | src/market/divscan.js (market-wide, rebuilt daily from Alpaca corporate actions, snapshots and SEC frames), #/divscan (FEAT-01); src/wealth/income.js (holdings), #/dividends | — | Scanner | Pro | — | 4/2 |
| REGIME-01 | Market regime and volatility | done | src/market/regime.js (trend from 50/200-day averages, volatility phase from the 20-day range percentile, swing-point support and resistance, sector breadth, risk-on/off; sample prices never read as a regime), public/pages/regime.js, test/regime.test.js | Intraday levels and a regime alert (S-16 sector rotation builds on it) | Intelligence | Free | — | 4/2 |
| MOMO-01 | Momentum ranking with managed practice positions | done | src/market/momentum.js (12-1 month, 3-month and 52-week-high percentiles, 40/30/30; uptrend filter; sample prices never ranked; the momentum job every 5 minutes in the session holds the top N on the practice account with a trailing stop, a target and rank exits), public/pages/momentum.js, test/momentum.test.js | The ranking is free and managed positions need a paid plan; still missing: a live-money option (behind the live-trading switch) and a backtest of the plan | Scanner | Free | — | 4/3 |
| S-14 | Undervalued stock scanner | done | src/market/stock.js growth-at-a-price, src/market/plainresearch.js, #/valuescan | — | Scanner | Free | — | 4/2 |
| S-15 | Earnings scanner | partial | src/market/events.js, #/earnings | Upcoming and surprise scans with the reaction | Scanner | Pro | — | 3/2 |
| S-16 | Sector rotation scanner | done | src/market/regime.js rotationOf and GET /api/regime/rotation (each sector fund against SPY: 1, 3 and 6-month relative return, a relative-strength ratio and its momentum, quadrant leading / weakening / lagging / improving; sample prices never read), the Sector rotation card on #/regime, test/regime.test.js | A rotation chart (ratio against momentum over time), and rotation for industry groups | Scanner | Pro | — | 3/2 |
| S-17 | Cryptocurrency scanner | done | src/market/scanner.js (crypto at any hour), #/scanner | — | Scanner | Free | — | 3/2 |
| S-18 | Custom scanner builder | done | src/market/scanner.js, src/trading/engine.js rule language, #/scanner | — | Scanner | Free | — | 5/3 |
| S-20 | Panels from a sentence (TREND-05) | done | src/market/panels.js (/api/scanners/panels), public/panels.js on #/scanner and #/active: words to an exact rule over fixed figures, kept, renamed, moved, removed; test/panels.test.js | — | Scanner | Free | — | 4/3 |
| S-21 | Panel alerts (TREND-06): a notice when a stock enters a saved panel | done | src/market/panels.js runPanelAlerts (job panelalerts), public/panels.js, user_settings key panelSeen; test/panels.test.js | — | Scanner | Free | — | 4/2 |
| S-22 | Look back a year at a panel's rule (TREND-07): days met and the next 1, 5 and 20 days beside all days | done | src/market/panels.js lookBack, GET /api/scanners/panels/:id/lookback, public/panels.js; test/panels.test.js | — | Scanner | Free | — | 4/2 |
| S-19 | Financial market heatmaps | done | src/tradetools/math.js sector heatmap (#/tradetools); the market map on #/markets (public/treemap.js: the largest US companies by sector, sized by market value from SEC shares × price, coloured by today's move; UX-03) | — | Scanner | Free | — | 4/2 |

## 4. Automated trading ecosystem

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AT-01 | No-code trading bot builder (DCA, value averaging and DCA into a model mix, grid, scalping, plain-English rules) | done | src/ai/aibots.js, public/model-mixes.js, src/trading/playbooks.js, #/aibots, #/playbooks | — | AutoTrade | Free | — | 5/3 |
| AT-02 | Algorithmic trading | done | src/trading/engine.js, src/core/scheduler.js, #/bots | — | AutoTrade | Pro | — | 5/3 |
| AT-03 | Automated entry and exit rules | done | src/trading/engine.js rule language | — | AutoTrade | Free | — | 5/2 |
| AT-04 | Strategy backtesting | done | src/trading/engine.js, src/rotation/engine.js, #/backtest | — | AutoTrade | Free | — | 5/2 |
| MB-01 | Momentum breakout trading (scanner, backtester, walk-forward (training sees only the bars before its test window, FIX-MB06A), fakeout filters, risk module, paper run, journal) | done | public/breakout-core.js (pure engine: universe, breakout rules, one execution model with the runner (FIX-11: close entries, a resting paper stop order, exits on a close), fills with costs, stops, trailing, scale-out, time stop, walk-forward, filter impact, criteria, drift), src/trading/breakout.js (settings, scan, study on the CPU pool, daily paper run after 3:50 pm New York), public/pages/breakout.js (#/breakout in the Strategies hub), test/breakout.test.js, test/breakout-paper.test.js | Paper only; live trading with small size waits for the live-trading Admin switch and paper matching the backtest; earnings dates (SEC 8-K item 2.02 for past reports, the Finnhub calendar for upcoming ones when its key is set, otherwise an estimate marked as such) power the earnings skip and the sell-before-earnings exit, and the SEC industry the industry filter (MB-07); settings that need share counts, intraday data or the VIX still show switched off; "Today's ideas" turns the scan into sized trade plans with a quality score, near-breakouts and one-check misses, and the backtest suggests what to try next (MB-09) | AutoTrade | Free | — | 4/4 |
| MB-10 | Momentum breakout with real money, paid with credits | partial | src/trading/breakout.js (liveChecks, liveGuard, runLive, runAccount; GET /api/breakout/live, POST /live/on with the password and step-up, POST /live/off; breakout_trades.account), the Live tab in public/pages/breakout.js, the credit cost liveStrategy in src/billing/credits.js, test/breakout-live.test.js | Other strategies (pairs already has its own live switch; bots next); a live-versus-backtest drift alert that pauses new trades by itself. Since 2026-12-13 only the Admin gate and a day of credits are required (no plan, backtest or paper trades) | AutoTrade | Pro | legal | 4/3 |
| MB-11 | Momentum breakout scanner: Buy a signal, and the path to live | done | src/trading/breakout.js (buySignal: the scan runs again on the server, the same sizing, risk vetoes and trade record as the run; POST /api/breakout/buy; the daily run manages hand-bought trades' exits on paper and real accounts), the Scanner tab in public/pages/breakout.js, test/breakout-live.test.js | A limit order at the level instead of a market order; buying several signals at once | AutoTrade | Free | legal | 4/2 |
| LEV-01 | Leveraged ETF opening momentum breakout (intraday, long only, 3x index funds) | done | public/levorb-core.js (pure engine: 9:15 event/VIX filters and gap x pre-market volume ranking, 9:45 RVOL15 score and single pick, opening-range entry on 5-minute closes with marketable limits, OR stop, 1% risk sizing, breakeven/scale-out/EMA-VWAP trail, 15:00 flatten and 15:05 check, daily-loss/loss-streak/drawdown breakers, backtest with slippage and commissions), src/trading/levorb.js (data from Alpaca 15-minute and 1-minute bars and the Cboe VIX file, per-minute runner from the scheduler with the day's state in levorb_days, broker reconcile of partial fills and outside sells, protective stop at the broker, kill switch, live behind the password, the Admin gate and credits, 15% drawdown back to paper, journal, backtest job with a bar cache; LEV-02: the Scanner tab with each candidate's live entry checks, a sized plan and a Buy button re-checked on the server (POST /api/levorb/buy) and then managed by the runner, live size 10-100% of the paper risk with a dollar cap per position, GET /api/levorb/live with paper and live records side by side; LEV-03: a daily-allocation mode (Settings → How much goes in, off by default) that picks one fund every trading day, falling back to the strongest move, and puts allocPct% of yesterday's ending equity into it after the opening range, with the same stop, management and 15:00 flatten; compounded statistics (chained daily returns, simple sum, effect of compounding, geometric day, best and worst day, months) in the backtest and the journal, from levorb_journal.start_equity; real money scales the allocation by the live size; LEV-04: the Scanner tab lists every leveraged and inverse ETF the app knows (about 70) from one Alpaca snapshot call, sorted by highest volume, dollar volume, volume vs yesterday or move, filtered by bull/bear and 2x/3x, refreshed every minute, "vs usual" = today's volume against the 20-day average allowing for the part of the session gone (LEV-05), a flag for funds at 3x usual volume, a 🔔 per fund that sets the existing volume-spike alert at 3× (LEV-06; the alert text carries the leveraged risk note), with the daily-reset risk note (public/levall.js, also on the main Scanner page #/scanner, first 15 rows; a Show drop-down (LEV-07): Leveraged ETFs, Underlying ETFs (the ETFs and three stocks the funds track, with their funds as chips and the bull/bear leveraged flow) or both grouped by underlying; each fund's "vs target" against its leverage times the underlying's move), GET /api/levorb/all; Settings → Selection "Funds scanned" (core 3x index pairs or all leveraged pairs, including 2x single-stock and commodity pairs) and "Rank by" (gap x volume or highest pre-market dollar volume)), #/levorb, test/levorb.test.js, test/levorb-server.test.js | CPI dates built in; an hourly reconcile of positions closed by the broker outside market hours | AutoTrade | Free | legal | 4/3 |
| LEV-08 | Leveraged ETF trio: three a day, 7% trailing stops, closed at 15:30 | done | #/levtrio (public/pages/levtrio.js), /api/levtrio and src/trading/levtrio.js (pickTrio: up on the day, above VWAP, $2M+ traded, tracking its index, scored by dollar volume, move and volume pace, one fund per index; trail; step: buy 9:35, a trailing stop Brightolio checks every minute that cancels the position's 15:30 close, bans the fund for the day and buys a different one with all the cash, no replacements after 15:20, at 15:30 each stop cancelled first then closed; run and close by hand; scheduler every minute 9:35–15:35), table levtrio_days, the scan's VWAP in src/trading/levorb.js; paper by default, a real account only behind the liveStrategies gate and the member's password; LEV-09: the broker's fill price and shares are booked (readFills; a buy with nothing held after 5 minutes is marked unfilled), sales never exceed the shares held, and a real account is picked on the page after 20 finished paper days with the password; test/levtrio.test.js | — | AutoTrade | Free | — | 4/3 |
| AT-05 | Historical market simulation | partial | the backtests (daily and intraday bars) | A tick or minute replay with fills, queue and slippage (with T-17) | AutoTrade | Ultimate | — | 3/4 |
| AT-06 | Forward testing | done | paper deployment, walk-forward (src/trading/engine.js), #/strategies | — | AutoTrade | Free | — | 4/2 |
| AT-07 | Automated stop-loss management | done | src/trading/engine.js stopLoss, src/trading/risk.js | — | AutoTrade | Free | — | 5/2 |
| AT-08 | Trailing stops | done | src/trading/engine.js trailingStop, src/trading/paperorders.js | — | AutoTrade | Free | — | 4/2 |
| AT-09 | Automatic position sizing | done | src/tradetools/math.js, src/trading/pairslive.js sizing, #/tradetools | — | AutoTrade | Pro | — | 4/2 |
| AT-10 | Portfolio rebalancing | done | src/trading/rules.js (DRIFT-01: plans are also checked for drift once a week between their scheduled months, and the alert names what is over and under), src/trading/playbooks.js, #/rules | — | Portfolio | Pro | — | 4/2 |
| AT-11 | Webhook-triggered strategies | done | src/trading/signals.js, #/signals | — | AutoTrade | Free | — | 4/2 |
| AT-12 | Python strategy support | partial | src/trading/code.js (Python in the browser), src/trading/quantconnect.js, #/code, #/quantconnect | Python strategies that run on the server's paper engine on a schedule | AutoTrade | Ultimate | — | 3/4 |
| AT-13 | Custom scripting language | done | public/script.js, src/trading/scripts.js | — | AutoTrade | Pro | — | 4/3 |
| AT-14 | Cloud-hosted trading bots | done | src/core/scheduler.js, src/core/jobs.js, src/trading/orderqueue.js | — | AutoTrade | Pro | — | 5/3 |
| AT-15 | Automated trading schedules | done | src/trading/schedule-plan.js, #/schedule; runs on the server while signed out everywhere, listed with the real orders on #/orders and the Trade card (public/pages/when.js scheduledFor, SCHED-02) | — | AutoTrade | Free | — | 3/2 |
| AT-16 | Emergency shutdown controls | done | src/trading/risk.js kill switch, #/risk | — | AutoTrade | Free | — | 5/1 |
| AT-19 | Pause automation on chosen days (PAUSE-01) | done | src/trading/pausedays.js (own dates, Federal Reserve decision days, earnings days), checked in checkOrder for every source and by each rebalancer before it starts; GET and PUT /api/risk/pause; the card on #/risk; test/pausedays.test.js | — | AutoTrade | Free | — | 5/1 |
| AT-17 | Strategy performance monitoring | done | src/wealth/insights.js by strategy, src/trading/playbooks.js history | — | AutoTrade | Pro | — | 4/2 |
| AT-18 | Trading bot marketplace | partial | src/market/market.js, #/aimarket, #/sharedstrategies (free sharing) | Paid listings and revenue share wait for the legal switch (L-MP2) | Marketplace | Elite | legal | 4/4 |

## 5. Institutional financial intelligence

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I-01 | Hedge fund holdings tracker | done | src/market/institutions.js, #/institutions | — | Intelligence | Pro | delayed | 4/2 |
| I-02 | 13F filing analysis | done | src/market/institutions.js (changes since last quarter) | — | Intelligence | Pro | delayed | 4/2 |
| I-03 | Congressional stock trading tracker | partial | src/market/congress.js (House Clerk yearly PTR index and PTR PDFs, read every 6 hours with no PDF library; ticker, type, owner, trade and filing dates, amount range as filed, days to report with a late flag over 45 days, the official filing link; paper filings listed); Senate eFD electronic PTRs (I-03S: the agreement, the PTR search and each HTML report; chamber filter), #/congress, test/congress.test.js; alerts through AL-07 | Live check of the House and Senate reads from the server | Intelligence | Free | delayed | 4/2 |
| I-04 | Insider transactions | done | src/market/insiders.js (EDGAR Form 4, a job every 30 minutes), /api/insiders, #/insiders (Research → Insider trades), a link from the stock page | Alerts on a watched symbol (AL-07); saved cluster presets | Intelligence | Free | delayed | 5/2 |
| I-05 | SEC filings monitor | partial | src/market/research.js (summaries on request) | A feed of new 8-K, 10-Q, 10-K, S-1 for watched symbols with alerts | Intelligence | Pro | delayed | 4/2 |
| I-06 | Institutional ownership changes | partial | src/market/institutions.js | Per stock, quarter over quarter (with S-12) | Intelligence | Pro | delayed | 3/2 |
| I-07 | Dark pool data analytics | done | src/market/intel.js (FINRA daily Reg SHO files, free) | Weekly ATS volume per venue (FINRA, free, 2–4 weeks late) | Intelligence | Elite | delayed | 3/2 |
| I-08 | Institutional options activity | partial | src/market/intel.js large premium from the chain | Block and sweep detection needs a paid flow feed | Intelligence | Elite | licensed | 3/4 |
| I-09 | Analyst ratings and price targets | partial | src/market/stock.js (Finnhub, where the key allows) | Ratings history; the data needs a commercial-use license | Intelligence | Elite | licensed | 3/3 |
| I-10 | Short interest analytics | partial | src/market/intel.js short volume | Short interest twice a month from FINRA, days to cover | Intelligence | Pro | delayed | 3/2 |
| I-11 | Corporate buyback tracker | missing | — | Buyback authorizations from 8-K and 10-Q text (EDGAR) | Intelligence | Elite | delayed | 2/3 |
| I-12 | IPO tracker | done | src/market/events.js (Finnhub), #/calendar | — | Intelligence | Free | — | 3/2 |
| I-13 | Merger and acquisition tracker | missing | — | Deals from 8-K item 1.01/2.01 and S-4 filings | Intelligence | Elite | delayed | 2/3 |
| I-14 | Institutional capital flow analysis | missing | — | Built on 13F changes across all managers | Intelligence | Ultimate | delayed | 2/4 |
| I-15 | ETF fund flow tracking | missing | — | Shares outstanding changes × price from issuer files (free) | Intelligence | Elite | — | 3/3 |
| I-16 | Economic intelligence dashboard | partial | src/market/rates.js, #/rates | GDP, CPI, jobs, PMI from FRED and BLS (free) on one page | Intelligence | Free | — | 4/2 |

## 6. Complete portfolio management

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P-01 | Multiple brokerage accounts in one dashboard | done | src/trading/consolidate.js, src/wealth/money.js, #/accounts | — | Portfolio | Free | member | 5/3 |
| P-02 | Real-time profit and loss | done | #/positions, #/dashboard | public/pages/posbox.js, public/pages/simple.js, public/pages/trading.js | Portfolio | Free | member | 5/2 |
| P-03 | Historical portfolio performance | done | src/wealth/insights.js, src/wealth/longterm.js, #/longterm | — | Portfolio | Free | — | 4/2 |
| P-04 | Net worth dashboard | done | src/wealth/money.js, src/wealth/brief.js, #/money | — | Portfolio | Pro | — | 4/2 |
| P-05 | Dividend income forecasting | done | src/wealth/income.js, #/dividends | — | Portfolio | Free | — | 4/2 |
| P-06 | Portfolio diversification analysis | done | src/wealth/diversify.js, #/diversify | — | Portfolio | Free | — | 4/2 |
| P-07 | Risk exposure monitoring | done | src/wealth/portfoliorisk.js, #/riskview | — | Portfolio | Free | — | 4/2 |
| P-08 | Sector allocation | done | src/wealth/portfoliorisk.js | — | Portfolio | Free | — | 3/1 |
| P-09 | Portfolio optimization | partial | src/rotation (optimizer for strategies), #/robo | Mean-variance and risk-parity targets for the member's own holdings, as an illustration | Portfolio | Elite | — | 3/3 |
| P-10 | Tax-loss harvesting analysis | done | src/wealth/taxpilot.js, #/taxpilot | — | Portfolio | Elite | — | 4/2 |
| P-11 | Capital gains tracking | done | src/wealth/tax.js, #/tax | — | Portfolio | Free | — | 4/2 |
| P-12 | Retirement planning | done | src/wealth/retirement.js, #/retirement | — | Portfolio | Free | — | 3/2 |
| P-13 | Benchmark comparisons | done | src/wealth/longterm.js, src/wealth/insights.js | — | Portfolio | Free | — | 3/1 |
| P-14 | Portfolio stress testing | done | src/wealth/portfoliorisk.js | — | Portfolio | Pro | — | 4/2 |
| P-15 | Investment scenario simulations | done | src/wealth/insights.js what-if, src/wealth/passive.js passive vs active (#/wealth?tab=passive), src/market/sp500.js, #/sp500 | — | Portfolio | Free | — | 3/2 |
| P-16 | Tax reporting exports | done | src/wealth/books.js, src/wealth/statement.js, #/books | — | Portfolio | Elite | — | 4/2 |
| P-17 | Portfolio fundamentals vs the market | done | src/market/portfolio-fundamentals.js, /api/portfolio/fundamentals, #/riskview (Your holdings as businesses): weighted P/E through earnings yield, earnings and revenue growth, net margin, losses, sector mix, beside the 125 largest US companies | Dividend yield; exact S&P 500 weights need a license (OWN-06) | Portfolio | Free | — | 4/2 |
| P-18 | Return estimates for a fund mix | partial | src/wealth/estimate.js (long-run averages per asset class, 2,000 seeded monthly paths: low, middle and high end values, after inflation, the chance of ending below what was put in, a bad year), POST /api/estimate, the estimate card (public/pages/estimate-ui.js) on #/robo for a model mix and on #/riskview for the account's own holdings, test/estimate.test.js | Current bond yields as a second set of assumptions | Portfolio | Free | legal | 3/2 |
| P-19 | Fund picker for a goal | partial | src/wealth/fundpicker.js (rules over the fund table: fit to the goal, minimum, yearly cost, index first, overlap with holdings; the reasons for each pick and why the others ranked lower), POST /api/fundpicker, the picker card on #/lowcost, test/fundpicker.test.js | An AI paragraph that explains the picks in plain words (with AI-04 sources); more funds (short-term bond funds) | Portfolio | Free | legal | 3/2 |
| P-20 | Dividends received (from Alpaca) | done | src/wealth/divtrack.js (DIV-01: GET /v2/account/activities/DIV and /DIVNRA paged by page_token = the last id, saved by id in dividend_activities so re-runs add nothing, status changes (executed, correct, canceled) updated in place; DIVNRA linked to its dividend by parent_id, else by symbol and day; daily job 'dividends' plus a sync a minute after start; rate limits waited out 1-30 s; optional live stream GET /v2beta1/events/activities for the site keys (ALPACA_ACTIVITY_STREAM=1) with reconnects; GET /api/divtrack, POST /api/divtrack/refresh 4 a minute, the member's own account only, the site account for admins), public/pages/divreceived.js (#/wealth/divreceived: the table, totals by year and month, Refresh now), test/divtrack.test.js | — | Portfolio | Free | — | 4/2 |
| P-21 | Bank linking, deposits and withdrawals for brokerage accounts (ACH-02) | done | src/routes/alpaca.js /broker/ach (typed numbers, or Plaid Link → Alpaca processor token; the Plaid item's token kept encrypted and removed with the bank), /broker/transfers (ACH in and out with an Idempotency-Key per transfer, Alpaca's 403/409/422 and name-mismatch refusals in plain words, frozen withdrawals when the account is locked), src/alpaca/broker.js idemKey/bankError, the Bank accounts and Transfers cards on #/broker (public/pages/trading.js: statuses and reasons), test/ach-plaid.test.js, test/alpaca.test.js | — | Portfolio | Free | — | 4/2 |
| P-22 | Investments at other firms, view only (Akoya, AKO-01) | partial | src/wealth/akoya.js, public/pages/firms.js, /api/akoya, /oauth/akoya/callback, #/money | Built and tested against a stand-in; the owner's Akoya account, keys and agreement, then the switch (OWN-17, Legal gates L-AKO1) | Portfolio | Free | legal | 4/2 |
| P-26 | Plans through Google Play in the Android app (OWN-23): each purchase is checked with Google, renewals and endings are read from Google, and nobody is charged twice | partial | src/billing/play.js, GET /api/billing/play/config, POST /api/billing/play/verify, public/payform.js, android PlayBilling.kt, tables play_accounts and play_subs, test/play.test.js; real-time notifications src/billing/playpush.js, POST /webhooks/google-play, GET /api/admin/security/play-check (the "Check Google Play" button), src/core/google-key.js, test/play-push.test.js; docs/PLAY_BILLING.md | The products in Play Console, the service account key and a test purchase, then the switch (OWN-23, Legal gates L-PLAY1) | Apps | Free | legal | 4/2 |
| P-23 | Brightolio Visa debit card, test build on Stripe Issuing (CARD-01): virtual cards, a real-time check of every purchase, test bank transfers in, refills from Bright Cash practice positions | partial | src/ext/debitcard.js, src/core/card-gate.js, public/pages/debitcard.js, /api/debit-card, /webhooks/stripe-issuing, #/debitcard, test/debitcard.test.js, tables card_accounts, card_cards, card_auths, card_ledger and card_deposits | Test keys only; real cards need Stripe's approval of a consumer prepaid program and a legal review (OWN-20, L-CARD1) | Portfolio | Free | legal | 4/2 |
| P-24 | Intraday margin meter (MARGIN-02) | done | src/trading/margin-room.js, GET /api/invest/margin/room, public/margin-room.js on #/daytrader and #/margin: room before an intraday margin deficit, the lowest of the day, and what one order would do; test/margin-room.test.js | — | Portfolio | Free | — | 4/2 |
| P-25 | What your brokers offer (BRK-01): interest on cash, IRA match, currencies, foreign exchanges | partial | src/ext/perks.js, GET /api/broker-tools/perks, /api/admin/broker-perks, #/allbrokers, #/admin-brokerage; test/perks.test.js | Off by default; an admin fills in each broker's terms, then the switch | Portfolio | Free | — | 4/2 |

## 7. Financial news and intelligence center

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| N-01 | Breaking financial news | done | src/market/sentiment.js (broker news feed), #/news | — | Intelligence | Free | member | 4/2 |
| N-02 | Company-specific news feeds | done | #/news, #/analyze | — | Intelligence | Free | member | 4/2 |
| N-03 | Economic calendars | partial | src/market/events.js, #/calendar | Economic releases (CPI, jobs, GDP) with consensus and actual | Intelligence | Free | — | 4/2 |
| N-04 | Earnings calendars | done | src/market/events.js, #/calendar, #/earnings | — | Intelligence | Free | — | 4/2 |
| N-05 | Dividend calendars | partial | src/wealth/income.js (ex-dates of holdings) | A market-wide ex-dividend calendar | Intelligence | Free | — | 3/2 |
| N-06 | Federal Reserve announcements | partial | src/market/rates.js | FOMC dates, statements and the rate decision on the calendar | Intelligence | Free | — | 3/2 |
| N-07 | Live earnings call transcripts | partial | src/market/intel.js (paste a transcript to summarize) | Live transcripts need a licensed provider | Intelligence | Elite | licensed | 3/4 |
| N-08 | AI-generated news summaries | done | src/market/sentiment.js | — | AI | Pro | — | 4/2 |
| N-09 | News sentiment analysis | done | src/market/sentiment.js | — | Intelligence | Pro | — | 3/2 |
| N-10 | Social media sentiment tracking | done | src/market/sentiment.js (StockTwits) | — | Intelligence | Pro | — | 3/2 |
| N-11 | Global economic events | missing | — | Central banks and major releases worldwide on the calendar | Intelligence | Pro | — | 2/3 |
| N-12 | Personalized financial newsletters | partial | src/wealth/brief.js weekly brief | A daily email or in-app letter built from the member's holdings (opt-in) | Intelligence | Pro | — | 3/2 |
| N-13 | Real-time news alerts | done | src/market/event-alerts.js news alerts on watched symbols, through push, text or email | Real-time push the moment a headline lands (the job checks every 10 minutes) | Intelligence | Pro | member | 4/2 |
| N-14 | Historical news archives | missing | — | Search past headlines per symbol (from the broker news API's history) | Intelligence | Elite | member | 2/3 |
| N-15 | Geopolitical risk monitoring | missing | — | A risk index from news topics, explained, never a prediction | Intelligence | Elite | — | 2/4 |
| N-16 | Why the market moved (the companies behind an index move) | done | src/market/index-movers.js, GET /api/market/why, #/markets | Exact index points need licensed index weights (OWN-06) | Intelligence | Free | — | 4/2 |

## 8. Advanced options trading

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| O-01 | Real-time options chains | done | src/trading/optionsdesk.js, #/options | Real time depends on the member's feed (OPRA license otherwise) | Terminal | Free | member | 5/3 |
| O-02 | Options profit and loss calculator | done | src/trading/options.js payoff, #/optionslab | — | Terminal | Free | — | 4/2 |
| O-03 | Options Greeks visualization | done | src/trading/optionsdesk.js (every Greek, portfolio Greeks) | — | Terminal | Pro | — | 4/2 |
| O-04 | Implied volatility analytics | done | src/trading/optionsdesk.js (IV per contract, expected move), src/trading/ivhistory.js (OPT-01: the 30-day at-the-money IV recorded once a day per symbol in iv_history, on opening the chain and by a daily job after 3:45 PM New York; IV rank and percentile over up to a year once 20 days exist, the year's range, 30-day realized volatility and IV/realized; the strip on the options desk) | — | Terminal | Elite | — | 4/3 |
| O-05 | Probability analysis | done | src/trading/optionsdesk.js (chance in the money, of profit) | — | Terminal | Pro | — | 4/2 |
| O-06 | Multi-leg strategy builder | done | src/trading/options.js templates, #/optionslab | — | Terminal | Pro | — | 4/3 |
| O-07 | Options expiration analytics | done | src/trading/optionsdesk.js expected move per expiration; open interest by strike, call and put walls, max pain and the put/call open-interest ratio (oiLevels, the Open interest levels card) | — | Terminal | Elite | — | 3/2 |
| O-08 | Gamma exposure analysis | partial | src/trading/optionsdesk.js oiLevels (per-strike gamma x open interest x 100 x price^2 x 1%, calls positive and puts negative, net and flip level, labelled an estimate), GET /api/optdesk/levels/:u, the Open interest levels card on #/optionsdesk, test/oilevels.test.js; on #/chart the Options levels toggle draws them as labelled dashed lines (O-08C, public/chartai.js oiLevelLines, test/oi-chart-lines.test.js) | Gamma summed across expirations | Terminal | Ultimate | — | 3/3 |
| O-09 | Options liquidity analysis | partial | src/trading/optionsdesk.js bid/ask and open interest | A liquidity score per contract with a warning on wide spreads | Terminal | Pro | — | 3/2 |
| O-10 | Strategy simulations | done | src/trading/options.js what-if curves | — | Terminal | Pro | — | 3/2 |
| O-11 | Covered call scanner | done | src/trading/options.js, #/optionslab | — | Scanner | Elite | — | 3/2 |
| O-12 | Cash-secured put scanner | done | src/trading/options.js, #/optionslab | — | Scanner | Elite | — | 3/2 |
| O-13 | Options risk management | done | src/trading/optionsdesk.js portfolio Greeks, src/trading/risk.js | — | Terminal | Pro | — | 4/2 |
| O-14 | Volatility surface visualization | missing | — | A 3-D or heatmap surface of IV by strike and expiration | Terminal | Ultimate | — | 2/3 |
| O-15 | (EARNW-01) Checks before an options order: earnings before expiry, implied against usual earnings move, days left, daily time decay in dollars; what-if sliders for price, time and volatility | done | src/trading/optioncheck.js, public/option-check.js, public/pages/optionsdesk.js, public/pages/optionslab.js, public/pages/trading.js, test/option-check.test.js | — | Terminal | Free | — | 5/2 |

## 9. Fundamental research terminal

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F-01 | Company financial statements | done | src/market/stock.js, src/market/fundamentals.js (SEC XBRL), #/analyze | — | Intelligence | Free | delayed | 5/3 |
| ASSET-01 | Asset and company profiles (any ticker) | done | src/market/asset-profiles.js (46 seed profiles), GET /api/asset-profile/:sym, public/pages/assetprofile.js (the drawer), app.js attachLogos (the About button on every ticker), search.js, docs/ASSET_PROFILES_FEATURE.md | Six seed profiles marked needsReview (ANT, SPCX, AIPO, LLYVA, IDGT, DTCR); search results tested by code only here (no symbol data offline) | Intelligence | Free | — | 5/2 |
| F-02 | Balance sheets | partial | src/market/fundamentals.js (key figures) | The full statement, 10 years, quarterly and annual | Intelligence | Pro | delayed | 4/2 |
| F-03 | Income statements | partial | src/market/fundamentals.js | The full statement, 10 years | Intelligence | Pro | delayed | 4/2 |
| F-04 | Cash flow statements | partial | src/market/fundamentals.js | The full statement, 10 years | Intelligence | Pro | delayed | 4/2 |
| F-05 | Historical financial ratios | done | src/market/stock.js (5 years) | — | Intelligence | Pro | — | 4/2 |
| F-06 | Revenue forecasts | partial | src/market/stock.js (EPS estimates where Finnhub allows) | Consensus revenue needs a licensed estimates feed | Intelligence | Elite | licensed | 3/3 |
| F-07 | Valuation calculators | done | src/market/stock.js valuation against its own history; the DCF calculator with the member's inputs (F-08); a fair-value range from P/E multiples (its own average, its sector, the member's P/E and EPS; public/valuation-models.js multiplesRange, FUND-02) | — | Intelligence | Pro | — | 4/2 |
| F-08 | Discounted cash flow models | done | public/valuation-models.js dcf + dcfDefaults (free cash flow, growth from revenue history capped at -5% to 15%, 9% discount, 2.5% terminal, cash and debt from the 10-K), the Discounted cash flow card on the stock page's Valuation view with the member's own inputs, test/valuation-models.test.js (FUND-01) | — | Intelligence | Pro | — | 4/2 |
| F-09 | Competitor comparisons | done | #/compare | — | Intelligence | Free | — | 4/2 |
| F-10 | Company financial health scores | done | src/wealth/income.js dividend safety; public/valuation-models.js piotroski (nine tests, each shown) and altman (five ratios, zones; not for financial companies), the Financial health scores card on the stock page's Fundamentals view, test/valuation-models.test.js (FUND-01) | — | Intelligence | Pro | — | 4/2 |
| F-11 | Industry analysis | done | src/market/categories.js (companies by sector with each sector fund and today's moves), #/categories, src/market/fundamentals.js industry, src/market/stock.js sector | Industry pages with peers' figures side by side (beyond the sector lists) | Intelligence | Pro | — | 3/3 |
| F-12 | Earnings history | done | src/market/stock.js (8-K dates, EPS) | — | Intelligence | Free | — | 3/1 |
| F-13 | Corporate management profiles | missing | — | Officers and directors from proxy and Form 3/4 filings | Intelligence | Elite | delayed | 2/3 |
| F-14 | Global company database | partial | src/market/search.js (US listings and funds) | Companies outside the US need a licensed feed | Intelligence | Ultimate | licensed | 3/5 |
| F-15 | Custom fundamental screening | done | src/market/plainresearch.js, #/valuescan | — | Scanner | Free | — | 4/2 |

## 10. Global multi-asset platform

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| M-01 | Stocks | done | #/trade | — | Terminal | Free | — | 5/1 |
| M-02 | Options | done | #/options | — | Terminal | Free | — | 5/1 |
| M-03 | Cryptocurrency | done | Alpaca crypto, #/trade | — | Terminal | Free | — | 4/1 |
| M-04 | Futures | partial | src/trading/instruments.js, #/invest | Research and quotes; trading only where the member's broker offers futures | Terminal | Elite | member | 3/4 |
| M-05 | Forex | partial | #/currencies | Quotes and conversion; trading through a broker that offers it | Terminal | Elite | member | 2/4 |
| M-06 | ETFs | done | #/trade, #/lowcost | — | Terminal | Free | — | 5/1 |
| M-07 | Bonds | partial | #/alpaca-tools (bonds, rates) | Bond search and yields beyond Treasuries | Terminal | Pro | member | 3/3 |
| M-08 | Commodities | partial | through ETFs and futures (#/invest); gold, silver, oil, gas, copper and farm-goods funds on #/markets (UX-03, futures funds flagged) | A commodities page with the main contracts | Terminal | Pro | — | 2/3 |
| M-09 | REITs | partial | src/market/fundamentals.js, src/wealth/invest.js | REIT metrics (FFO, payout) | Terminal | Pro | — | 2/2 |
| M-10 | Mutual funds | partial | src/market/search.js, #/lowcost, src/market/fundholdings.js (XRAY-01: Portfolio X-ray on #/lowcost looks through every fund an account holds into the companies underneath and adds its own stocks: largest exposures, companies owned more than once, sector (XRAY-02: the 50 largest exposures' SEC industry codes mapped to 11 sectors, approximate, cached a month), kind and country, GET /api/fundholdings/xray?account=; INVEST-02: the Holdings panel compares a fund with an account's own stocks, the share of the fund already owned and the overlap with the mix, GET /api/fundholdings/vsaccount/:symbol?account=, only the member's own accounts; fund overlap: Compare on #/lowcost shows how much each pair of picked funds holds in common, the smaller share of every shared holding matched by CUSIP, GET /api/fundholdings/overlap; what a fund holds from its latest public SEC N-PORT report: top holdings, top-10 share, kinds, countries, net assets; only funds in the fund table; kept a week), GET /api/fundholdings/:symbol, the Holdings button on #/lowcost, test/fundholdings.test.js | Holdings for any fund or ETF (not only the fund table); overlap between two funds from their holdings | Terminal | Free | delayed | 3/2 |
| M-11 | Global indexes | partial | src/market/overview.js (US indexes; world markets through country and region funds, GET /api/market/overview/world, #/markets; UX-03) | The index levels themselves (licensed, OWN-06) | Terminal | Free | — | 3/2 |
| M-12 | Fixed income | partial | #/alpaca-tools, #/rates | Treasury ladder and yield curve tools | Terminal | Pro | — | 2/3 |
| M-13 | Leveraged ETFs on the market overview | done | src/trading/leveraged.js (21 funds by type: broad market, technology, semiconductors, financials, health care, energy; multiple, underlying index), /api/market/overview/leveraged, #/markets with a risk note and each price's source and time. LETF-02: 50 more in pages of 20, behind the switch "More leveraged ETFs" (off) | More funds and their expense ratios; never a recommendation | Terminal | Free | — | 3/1 |
| M-14 | Sectors in detail on the market overview | done | #/markets (Sectors in detail): each sector's fund and its six largest companies with the day's move, no symbol repeated on the page (src/market/categories.js, /api/market/categories) | A size-weighted treemap (S-19) | Terminal | Free | — | 3/1 |

## 11. Brightolio Social

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| SO-01 | Investor profiles | done | src/trading/profiles.js, public/pages/profile.js | — | Social | Free | — | 3/2 |
| SO-02 | Trader communities | partial | src/trading/fleet.js signal channels, #/signalchannels | Community spaces with moderation and reporting | Social | Free | — | 3/4 |
| SO-03 | Public and private groups | missing | — | Groups with owners, invites and moderation | Social | Pro | — | 2/4 |
| SO-04 | Direct messaging | missing | — | Member-to-member messages with blocking and reporting | Social | Pro | — | 2/4 |
| SO-05 | Live trading discussion rooms | missing | — | Rooms on the live channel (SSE), moderated | Social | Elite | — | 2/4 |
| SO-06 | Verified trader performance | done | src/trading/profiles.js (real results, one day late), #/traders | — | Social | Free | — | 4/3 |
| SO-07 | Shareable trading charts | partial | public/chart.js snapshots | A public link to a chart image with the disclosures | Social | Free | — | 3/2 |
| SO-08 | Published investment research | missing | — | Member posts with the "not advice" line and moderation | Social | Pro | legal | 2/3 |
| SO-09 | Community indicators | partial | public/script.js sharing in the marketplace | A gallery of shared indicators | Social | Free | — | 3/2 |
| SO-10 | Strategy sharing | done | src/market/market.js, #/sharedstrategies, #/sharedportfolios | — | Social | Free | — | 4/2 |
| SO-11 | Copy trading through compliant arrangements | partial | src/trading/fleet.js, src/trading/playbooks.js (paper or approve each trade; real-money automatic copy only in adviser mode) | Real-money copy waits for the legal switch (L-MP1) | Social | Elite | legal | 4/4 |
| SO-12 | Paper trading competitions | missing | — | Monthly paper contests with risk-adjusted ranking, no prizes in money until reviewed | Social | Free | — | 3/2 |
| SO-13 | Paid creator memberships | missing | — | Paid memberships that give trade ideas wait for the legal switch (L-MP2) | Social | Elite | legal | 3/4 |
| SO-14 | Expert livestreams | missing | — | Embedded live video with a moderated chat | Social | Elite | legal | 2/4 |

## 12. Brightolio Marketplace

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| MK-01 | Premium indicators | missing | — | Paid indicator listings (no trade ideas, so no legal switch), revenue share | Marketplace | Pro | — | 3/4 |
| MK-02 | Trading strategies | partial | src/market/market.js (free sharing), #/marketplace | Paid strategy listings wait for the legal switch (L-MP2) | Marketplace | Elite | legal | 4/4 |
| MK-03 | Automated trading bots | partial | #/aimarket | Paid bot listings wait for the legal switch (L-MP2) | Marketplace | Elite | legal | 4/4 |
| MK-04 | Professional research reports | missing | — | Paid reports by vetted authors wait for the legal switch | Marketplace | Elite | legal | 2/4 |
| MK-05 | Custom dashboards | missing | — | Shareable dashboard layouts | Marketplace | Pro | — | 2/3 |
| MK-06 | Premium scanners | missing | — | Shared and paid scanner presets | Marketplace | Pro | — | 3/3 |
| MK-07 | Trading education courses | missing | — | Paid courses by instructors (AC-11) | Academy | Pro | — | 2/4 |
| MK-08 | Financial newsletters | missing | — | Paid newsletters wait for the legal switch (they can give trade ideas) | Marketplace | Pro | legal | 2/4 |
| MK-09 | Third-party integrations | partial | TradingView webhooks (src/trading/signals.js), QuickBooks, Plaid, QuantConnect | An integrations directory with install and remove | Marketplace | Free | — | 3/3 |
| MK-10 | Custom AI financial agents | partial | src/ai/mcp.js, src/ai/agentic.js, #/agenthub | Listing third-party agents, within the AI caps | Marketplace | Elite | — | 3/4 |
| MK-11 | Marketplace reviews | missing | — | Verified-purchase reviews only (never invented ones), with reporting | Marketplace | Free | — | 2/2 |
| MK-12 | Creator revenue dashboards | missing | — | Sales, refunds and payouts (Stripe Connect, test mode) | Marketplace | Pro | — | 2/3 |
| MK-13 | Developer publishing tools | partial | publish with a backtest (src/trading/playbooks.js) | Versioned listings, review queue, payouts | Marketplace | Pro | — | 2/3 |

## 13. Brightolio Academy

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AC-01 | Beginner investing courses | partial | #/learn, public/pages/guides.js | Structured courses with lessons in order and progress | Academy | Free | — | 4/3 |
| AC-02 | Advanced trading courses | partial | public/pages/guides-more.js | Structured advanced tracks | Academy | Pro | — | 3/3 |
| AC-03 | Options education | partial | src/trading/lessons.js (unlock lessons) | A full options course | Academy | Free | — | 3/2 |
| AC-04 | Technical analysis training | partial | #/learn glossary and guides | A course with chart exercises | Academy | Free | — | 3/2 |
| AC-05 | Fundamental analysis training | partial | #/learn | A course built on the research pages | Academy | Free | — | 3/2 |
| AC-06 | Risk management courses | partial | src/trading/lessons.js risk notices | A course tied to the risk limits | Academy | Free | — | 3/2 |
| AC-07 | Interactive examinations | partial | src/trading/lessons.js (questions before high-risk instruments) | Quizzes per course with a score | Academy | Free | — | 3/2 |
| AC-08 | AI financial tutor | partial | #/ai (explains) | A tutor mode that teaches and quizzes, within the AI caps | Academy | Pro | — | 4/2 |
| AC-09 | Practice trading accounts | done | the paper account | — | Academy | Free | — | 5/1 |
| AC-10 | Educational market simulations | partial | #/ofi lab sample, #/sp500 projection, #/speedlab (HOME-02F: public/speedlab-core.js, public/pages/speedlab.js) | Guided scenarios on the paper account (a crash, a rally) | Academy | Free | — | 3/3 |
| AC-11 | Professional instructor marketplace | missing | — | Instructors publish courses (MK-07) | Academy | Pro | — | 2/4 |
| AC-12 | Course completion certificates | missing | — | A certificate page per finished course (not a license or credential) | Academy | Free | — | 2/2 |
| AC-13 | How investing can earn money (the earn path) | done | #/earn (public/pages/earn.js): growth, index funds, dividends, interest, time and trading, each with its risks and a link to try it on paper | — | Academy | Free | — | 4/1 |

## 14. Professional trade journal

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| J-01 | Automatic trade imports | done | src/wealth/insights.js automatic journal (every connected account) | — | Portfolio | Free | member | 4/2 |
| J-02 | Trading performance analytics | done | src/wealth/insights.js, #/insights | — | Portfolio | Free | — | 4/2 |
| J-03 | Win and loss statistics | done | src/wealth/insights.js round trips | — | Portfolio | Free | — | 4/1 |
| J-04 | Trading psychology journal | done | src/wealth/insights.js journal notes with mood and plan, #/insights?tab=journal, a By mood table | Prompts before and after a trade | Portfolio | Pro | — | 3/2 |
| J-05 | Risk-to-reward calculations | done | src/tradetools/math.js, #/tradetools | — | Portfolio | Free | — | 3/1 |
| J-06 | Trading mistake detection | partial | src/core/extras.js coach | Rules that flag oversizing, no stop, revenge trades | Portfolio | Elite | — | 4/3 |
| J-07 | Best-performing strategies | done | src/wealth/insights.js P/L by strategy | — | Portfolio | Free | — | 3/1 |
| J-08 | Time-of-day performance | done | src/wealth/insights.js tripStats byHour and byWeekday, #/insights overview | — | Portfolio | Pro | — | 4/2 |
| J-09 | AI performance coaching | partial | src/core/extras.js coach | An AI review with the data it used and its confidence | AI | Elite | — | 4/3 |
| J-10 | Daily trading reports | done | src/wealth/accountwatch.js (WATCH-01: after the close, opt-in), src/wealth/brief.js (weekly) | — | Portfolio | Pro | — | 3/2 |
| J-11 | Historical trade replay | done | src/trading/marketreplay.js `tradeReplay` (REPLAY-01), Replay in #/insights?tab=journal | Options trades | Portfolio | Free | member | 3/3 |
| J-12 | Personalized trading improvement plans | missing | — | A plan from J-06 and J-09 with goals the member sets | AI | Elite | — | 3/3 |
| J-13 | Day trading hub: tilt meter, day plan, review, achievements (DAY-01) | done | #/daytrader (public/pages/daytrader.js), /api/daycoach (src/trading/daycoach.js): the tilt meter (quick re-entries and bigger size after a loss, far more trades than usual, a loss streak, the loss limit used), the day plan (most trades, stop after N losers, no new buys after a time, setups, one rule) enforced on buys from every source when the member turns on "Hold me to this plan" (src/trading/risk.js checkOrder; selling never blocked), no day-trade counter (the pattern-day-trader rule ended June 4, 2026 under the FINRA 4210 amendment; its counter, checks and src/trading/pdt.js were removed on 2026-12-22), the end-of-day review, 10 achievements for discipline only and a plan-kept streak, the ten day-trader problems with links to what helps (docs/research/daytrader-pains.md); the chip on #/trade and #/active with the tilt level and the plan's limit (DAY-02, addDayChip in public/app.js, GET /api/daycoach?lite=1, no broker calls); test/daycoach.test.js | — | Portfolio | Free | — | 5/3 |

## 15. Advanced alerts and monitoring

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AL-01 | Price alerts | done | Set from #/chart too (ALERT-03: right-click, long-press or the 🔔 tool at a price; active alerts drawn as dashed lines, click one to delete it; public/chart.js, public/chartsync.js), src/market/price-alerts.js (ALERT-02: a price, a percent move from yesterday's close or today's open, or a cross of the 20, 50 or 200-day average; once, or repeating with a quiet period of 15 minutes to a week; last sent and how many times; turn a sent alert on again; at most 200 active per member; each one claimed by one UPDATE so it is never sent twice), src/core/scheduler.js (every 5 minutes in market hours), src/market/streams.js (price alerts on the tick), POST/PUT/DELETE /api/alerts, #/schedule, test/price-alerts.test.js | — | Scanner | Free | — | 5/1 |
| AL-02 | Volume alerts | done | src/market/event-alerts.js volume-spike alerts against the 20-day average for the same time of day | — | Scanner | Pro | — | 3/2 |
| AL-03 | Technical indicator alerts | done | src/market/scanner.js rules, src/trading/scripts.js alerts | — | Scanner | Pro | — | 4/2 |
| AL-04 | Options activity alerts | missing | — | Alerts on unusual flow for watched symbols (S-08 data) | Scanner | Elite | licensed | 3/3 |
| AL-05 | News alerts | done | src/market/event-alerts.js (a job every 10 minutes), /api/event-alerts, the News and volume alerts card on #/schedule | Alerts on AI-detected events (AL-09) | Scanner | Pro | member | 4/2 |
| AL-06 | Portfolio risk alerts | done | src/wealth/accountwatch.js (WATCH-01: fall from the high, one large position, near the daily loss limit), #/risk; src/trading/risk.js limits | An alert on margin use | Portfolio | Free | — | 4/2 |
| AL-07 | Insider transaction alerts | done | src/market/event-alerts.js filingAlerts (kinds insider and congress: a new open-market Form 4 buy or sale, or a new House PTR trade, on a watched symbol; once per filing, works without market data), test/filing-alerts.test.js; the alerts card on the Alerts page | Senate trades (I-03S) | Intelligence | Pro | delayed | 3/2 |
| AL-08 | Custom conditional alerts | done | src/trading/scripts.js, src/market/scanner.js | — | Scanner | Pro | — | 4/2 |
| AL-09 | AI-generated event alerts | partial | src/ai/aisignals.js | Alerts with the AI's reason and confidence (A-18) | AI | Elite | — | 3/3 |
| AL-10 | Email notifications | done | src/messaging/notify-user.js | — | Scanner | Free | — | 4/1 |
| AL-11 | SMS notifications | done | src/messaging/notify-user.js (paid plans with a verified phone) | — | Scanner | Pro | — | 3/1 |
| TEXT-01 | Stock texting on Brightolio's own number (Telnyx) | done | src/messaging/textline.js (the number in Admin → Keys as SMS_FROM_NUMBER; Telnyx webhook POST /api/comms/webhooks/sms routes texts to that number here, src/sms-voice/core.js), src/messaging/member-text.js (the same commands as the Twilio hotline: quotes, CHART, NEWS, EARNINGS, WATCH/LIST, ALERT/ALERTS, BAL, POS, ORDERS, paper BUY/SELL with the SMS PIN, DCA, BOTS, PAUSE), Admin → Calls, texts & email "Turn the text line on" (PUT /api/admin/sms-voice/line, audited, off by default), #/schedule Text commands shows the number; members only on a verified phone (texts from anyone else still go to the owner's message drawer when COMMS-FROM gave it the number), STOP/START/HELP (opt-out list stores a hash only), rate limits per member and for the line, site texts (alerts) go out from the line when Twilio is off; orders by text stay on paper unless the Admin legal gate liveByText (L-TXT1) is on | Telnyx 10DLC registration before carriers deliver reliably | Scanner | Pro | legal | 4/2 |
| AL-12 | Mobile push notifications | done | src/messaging/webpush.js (VAPID, RFC 8291), public/sw.js, Settings → Notifications (public/pages/push.js), src/messaging/notify-user.js | — | Apps | Free | — | 5/2 |
| AL-13 | Webhook integrations | done | src/trading/signals.js | — | Developer Cloud | Free | — | 4/2 |
| AL-14 | Automated daily reports | done | src/wealth/accountwatch.js (WATCH-01), src/wealth/brief.js weekly | — | Portfolio | Pro | — | 3/2 |
| AL-15 | In-app inbox | done | src/messaging/inbox.js (INBOX-02: also what used to go only by email or text: the weekly brief and monthly books (reports), the brokerage application steps, a failed plan payment and the trial-end reminder for every trialing member (account), Reality Check and scheduled-trade results; GET/PUT /api/inbox/prefs and "Choose what the inbox keeps" on #/inbox mute alerts, reports or account notices, never order receipts; every message sent to a member's devices is saved first, push or no push: alerts, order receipts, new-key notices, reports; links inside the app only; the latest 300 kept; GET /api/inbox, /api/inbox/count, POST /api/inbox/read, only the member's own, rate limited), src/messaging/webpush.js pushToUser, public/pages/inbox.js (#/inbox: All, Unread, Alerts, Orders, Reports, mark read, older pages), the bell with the unread count in the top bar (public/app.js), test/inbox.test.js | — | Scanner | Free | — | 4/2 |

## 16. Brightolio Enterprise

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| E-01 | Hedge fund dashboards | missing | — | Fund-level P/L, exposure and risk across accounts | Enterprise | Institutional | — | 3/4 |
| E-02 | Financial adviser portals | partial | adviser mode (src/admin/admin-site.js, RIA steps) | Client households, billing and reports; only with the owner's registration (legal) | Enterprise | Institutional | legal | 3/5 |
| E-03 | Institutional portfolio management | partial | src/trading/consolidate.js, src/trading/rules.js | Models across many client accounts | Enterprise | Institutional | — | 3/4 |
| E-04 | Multi-user workspaces | missing | — | Teams that share watchlists, strategies and research | Enterprise | Institutional | — | 3/4 |
| E-05 | Client management | missing | — | A client list with accounts and notes (adviser mode) | Enterprise | Institutional | legal | 2/4 |
| E-06 | Custom financial reporting | partial | src/wealth/statement.js PDF statements | Report builder with the firm's branding | Enterprise | Institutional | — | 2/3 |
| E-07 | Order management systems | partial | src/trading/orderqueue.js durable queue | Blotter, staging, approvals across users | Enterprise | Institutional | — | 2/5 |
| E-08 | Execution management systems | partial | src/trading/execution.js smart routing; src/trading/spreadpaid.js what past orders paid in spread (EXEC-02, /api/exec/spread, #/execution, test/spread-paid.test.js); src/trading/execquality.js how each order filled, by month, broker, type and time of day (X-08, GET /api/exec/quality, test/exec-quality.test.js) | Algorithms (TWAP, VWAP) and broker selection per order | Enterprise | Institutional | — | 2/5 |
| E-09 | Institutional risk management | partial | src/trading/risk.js per user | Firm-wide limits across users and accounts | Enterprise | Institutional | — | 3/4 |
| E-10 | Compliance monitoring | partial | src/tradetools compliance log, audit_log | Surveillance reports and reviews for the firm | Enterprise | Institutional | — | 2/4 |
| E-11 | Trade allocation | partial | src/trading/equalize.js, src/trading/rules.js | Block orders allocated across accounts by rule | Enterprise | Institutional | — | 2/4 |
| E-12 | Professional data exports | partial | CSV exports on several pages | Scheduled exports of every table, API-backed | Enterprise | Elite | — | 3/2 |
| E-13 | Role-based permissions | partial | admin and member roles (src/core/db.js) | Custom roles per team | Enterprise | Institutional | — | 3/3 |
| E-14 | White-label trading platforms | missing | — | Branding and domain per firm | Enterprise | Institutional | — | 2/5 |
| E-15 | Enterprise API access | partial | src/core/apiv1.js | Higher limits and SLAs per contract (DEV-01) | Developer Cloud | Institutional | — | 3/3 |
| E-16 | Dedicated infrastructure | missing | — | A separate server per firm (deploy/ scripts per tenant) | Enterprise | Institutional | — | 1/5 |
| E-17 | Single sign-on | partial | Google and GitHub sign-in (src/core/google.js, src/admin/github.js) | SAML and OpenID Connect per firm | Enterprise | Institutional | — | 3/3 |
| E-18 | Institutional audit trails | partial | audit_log (src/core/db.js), Admin → Security log | Exportable, tamper-evident audit per firm | Enterprise | Institutional | — | 3/3 |
| E-19 | The growth plan in Admin (GROW-01) | done | src/admin/billion-plan.js (six steps from ready to take money to a billion-dollar value, measured from paying members, monthly revenue × 12, the referred share of new members, the deposits, Stripe-live, text-line and live-strategies switches; owner ticks for the lawyer's review, broker agreement, device review, funding, team, new markets; a 3×–10× revenue range marked as an estimate; GET/PUT /api/admin/plan-progress, admin only; turns nothing on), the card on #/admin-money (public/pages/owner.js), docs/research/billion-plan.md, test/billion-plan.test.js | — | Enterprise | Free | — | 4/2 |
| E-20 | Funnel to paid (GROW-02) | done | src/admin/funnel.js (the members who signed up in the period followed through visit → sign-up → first paper trade → free trial → paid, each rate of the step before, the in-app step with the lowest rate named with an honest fix; GET /api/a/funnel, admin only), the Funnel tab of #/admin-analytics (public/pages/analytics-admin.js), the trial card on #/dashboard after the first practice trade for free members who have not used the trial (price from Admin → Prices, hidden without Stripe or a price, "Not now" hides it for good; public/app.js), test/funnel.test.js | — | Enterprise | Free | — | 4/2 |
| E-21 | Referrals: Invite & earn (GROW-03) | done | #/referrals (public/pages/schedule.js: the member's invite link, friends who joined and subscribed, credit earned, bonus milestones; the offer names only what Admin → Money settings give, no reward line when the credit is $0), GET /api/referrals (server.js), the referral credit on a friend's first paid plan (Stripe credit when Stripe is on), the referred share in Admin → Analytics → Funnel (src/admin/funnel.js) and on the growth-plan card (src/admin/billion-plan.js), test/api.test.js, test/funnel.test.js | — | Social | Free | — | 4/2 |
| E-22 | Review packet for the owner's lawyer (GROW-05) | done | Admin → Security → Review packet (public/pages/owner.js), GET /api/admin/legal-packet (admin only; JSON, or `?format=html` for a printable page with no script) in src/admin/legal-packet.js: every switch and its state, the legal gates, the open items in LEGAL_REVIEW.md, the disclosures visitors see; read-only, test/legal-packet.test.js | — | Enterprise | Free | — | 4/2 |
| E-23 | Public company and fund pages for search (SEO-02) | done | /stocks and /stock/<TICKER> (src/market/stockpage.js, server.js): server-rendered, indexable pages for a fixed list of tickers (the editorial profiles, the fund table, the leveraged ETFs with their risk note, the screen's universe) from public SEC filings and the dividend history; no prices or licensed data; in sitemap.xml (src/admin/seo.js); Admin → SEO "Company profiles" retitles the index or hides all of them (noindex); test/stockpage.test.js | — | Intelligence | Free | — | 4/2 |
| E-24 | Homepage product tour and features link in every footer (WEB-03) | done | scripts/home.py (on the Yiddish homepage only since HOME-03; the English page is scripts/home_en.py; the #tour section after "Two ways": four steps, practice money, scanner, order checks, end-of-day review, each a CSS scene marked illustrative with example values on a paper account; the footer's Product column links features.html and /stocks on every generated page), public/site.js (steps every 5 s while on screen, Pause/Play, arrow keys, starts paused with reduced motion), public/site.css (.tour-*); the platform grid and features.html also present Leveraged ETF strategies (#/levtrio, #/levorb) and Margin trading (#/margin, the short desk) with their risk text (scripts/home.py PLATFORM, scripts/pages.py DETAILS); python3 scripts/pages.py | A recorded video version | Apps | Free | — | 4/2 |
| E-25 | Share cards for paper results and scanner lists (GROW-06) | done | src/billing/sharecards.js (paperCard: return since the start, holdings as a share of the account, dollars only when the member ticks it; scanCard: a title and up to ten symbols with why, no prices; cardSvg 1200x630 always marked paper or candidates with "Past results don't predict future results" and not advice; no name or email; 30 a day), /api/share (POST, GET, DELETE to stop sharing), public /s/<id> (noindex) and /s/<id>/card.svg, table share_cards; public/sharecard.js (dialog: create, copy link, share, download a PNG, stop sharing), "Share my paper results" on Home (paper account) and "Share this list" on the one-tap scans (public/pages/build.js); test/sharecards.test.js | A preview picture in PNG for link previews | Social | Free | — | 3/2 |
| E-26 | Churn by month, optional cancel reason and pause (GROW-07) | done | src/billing/retention.js (monthly: paying at each month's start, new paid, back to free and the rate from plan_changes, months before recording shown as unknown; one optional question before the billing portal, asked at most once in 30 days, "Skip" goes straight on; Stripe's portal cancel feedback recorded once per subscription; pause 1–3 months through Stripe pause_collection (void), starting at the end of the paid period, plan_status 'paused' so paid features are off until billing resumes, resume any time; no pause during a free trial), /api/billing/retention (GET, POST reason, pause, resume), /api/admin/churn, tables cancel_reasons and billing_pauses, the subscription webhook in server.js; public/cancelplan.js (the dialog: "Cancel my plan" first, "Keep my plan", "Pause billing"), "Cancel or pause" on Plans & billing (public/pages/billing.js), Admin → Analytics → Business (public/pages/analytics-admin.js); test/retention.test.js | — | Enterprise | Free | — | 4/2 |
| E-27 | Freezes and slow pages kept across deploys (FREEZE-02) | done | src/core/shared-cache.js (sharedSoon, FREEZE-03: the ticket and market lists give the last good price with its time while a source hangs), src/core/client-perf.js (flush every 10 minutes and on shutdown: browser freeze reports per page and API route times added into one row per day, pruned after 30 days; week(): pages worst first, routes by p95 read from bands, the one to fix first), src/core/reliability.js (route bands since the last save), table perf_days, Admin → Hosting "Last 7 days" (public/pages/admin-ops.js); test/perfdays.test.js | The fix of the worst page once a week of real data is in (FREEZE-03) | Enterprise | Free | — | 4/2 |
| E-28 | Android download without GitHub links (APPDL-01) | done | src/core/androidapp.js: /download/android goes to Google Play once ANDROID_PLAY or ANDROID_PLAY_URL is set, else hands out the latest release from the server's own checked copy; /download/brightolio.apk is always the file; GET /api/admin/android and POST /api/admin/android/refresh (admins only) with a card on #/admin-hosting; test/androidapp.test.js refuses a GitHub download link on any page | The fix of the worst page once a week of real data is in (FREEZE-03) | Enterprise | Free | — | 4/2 |
| E-29 | One paid plan (PLAN-01) | done | src/billing/sale.js (ONE_PLAN, ON_SALE, tierOf): Pro has every feature and the top limits; Elite and Ultimate are hidden and a member on one keeps it; Stripe setup needs only the prices entered for plans on sale; #/billing and the homepage show Starter and Pro; test/pricing.test.js, test/stripesetup.test.js | The fix of the worst page once a week of real data is in (FREEZE-03) | Enterprise | Free | — | 4/2 |
| E-30 | Watchlists for every account (WATCH-01) | done | src/market/watchlists.js (/api/watchlists: My watchlist is the one on Market overview; up to 20 lists of 50), #/watchlists shows Alpaca lists beside them; each price with its source and a 30-day trend; test/watchlists.test.js | The fix of the worst page once a week of real data is in (FREEZE-03) | Enterprise | Free | — | 4/2 |
| E-31 | Plan turns on when the member returns from Stripe (PAY-01) | done | src/billing/confirm.js, src/billing/bankpay.js (PAY-03: a first payment from a bank turns the plan on only when it clears), test/bank-payments.test.js, src/billing/checkout.js and src/messaging/paytexts.js (PAY-04: UPGRADE by text and payment picture texts, switches off), /pay, /api/billing/texts, /api/admin/paytexts, test/paytexts.test.js, /api/billing/confirm, public/pages/billing.js, users.checkout_session, test/stripesetup.test.js | The owner's live Stripe steps (OWN-07) | Enterprise | Free | — | 4/2 |
| E-48 | Paying and managing billing inside Brightolio (PAY-05, PAY-06) | done | src/billing/onpage.js, src/billing/manage.js (/api/billing/manage), public/payform.js, public/paylink.js, public/pages/billing.js, public/cancelplan.js, test/billing-manage.test.js | The owner's publishable key (OWN-21); without it Stripe's page opens | Enterprise | Free | — | 5/3 |
| E-49 | Business Books for the owner (BOOKS-01): monthly Stripe sales, refunds, fees and payouts, expenses with receipts, owner contributions, profit and loss, QuickBooks CSV | done | src/business/ownerbooks.js (/api/biz/owner), public/pages/bizbooks.js, test/ownerbooks.test.js | Owner only, refused on the server for everyone else; Stripe is only read | Enterprise | Free | — | 5/3 |
| E-50 | The owner's books by text (QBO-01): receipt photos read on the server, one-time codes, book commands, Pending receipts page, the owner's own QuickBooks | done | src/business/textbooks.js (/api/biz/owner/texts, /api/qbo/callback), src/business/receiptread.js, src/business/ownerqbo.js, public/pages/bizpending.js, test/textbooks.test.js | Owner only; needs the owner's keys (OWN-22); real QuickBooks is off until the owner turns it on | Enterprise | Free | — | 4/4 |
| E-51 | Brightolio's own bookkeeping, core (BOOKS-02): bank rows by CSV or a linked bank, business or personal with payee rules, matching, duplicates, statement check, recurring expenses, tax year, Excel and CSV, accountant access, log | done | src/business/bankbooks.js (/api/books), src/business/bankbooks-core.js, src/core/xlsx.js, public/pages/bizbank.js, test/bankbooks.test.js | The owner and the people they name; the bank link needs the owner's Plaid keys and switch (off at the start) | Enterprise | Free | — | 5/4 |
| E-52 | Brokerage accounting (BOOKS-03): accounts at any broker, every kind of transaction, corporate actions, tax lots, wash sales, 1099 check, estimated tax, statement check, reports, Excel and CSV | done | src/business/invest.js (/api/books/invest), src/business/invest-core.js, public/pages/bizinvest.js, test/invest.test.js, test/invest-core.test.js | The owner and the people they name; personal accounts are hidden from others; estimates, not tax advice | Enterprise | Free | — | 5/5 |
| E-53 | Books analysis (BOOKS-04): time- and money-weighted returns, benchmarks, risk, allocation, concentration limits, correlation, what-if, targets, goals, a look back, own reports, business budget and key figures | done | src/business/invest-stats.js (/api/books/invest/analysis), src/business/bankbooks.js (/api/books/budget), public/pages/bizstats.js, test/invest-stats.test.js | Targets and goals are the owner's alone; past prices only, no promises | Enterprise | Free | — | 5/5 |
| E-54 | The owner's Alpaca account into QuickBooks once a day (QBO-02): preview, practice mode, entries added once, owner's limit, run list, webhook | done | src/business/qbosync.js (/api/books/invest/quickbooks, /api/qbo/webhook), src/business/ownerqbo.js, public/pages/bizqbo.js, test/qbosync.test.js | Owner only; starts off; adds journal entries only, real books behind the owner's switch | Enterprise | Free | — | 5/5 |
| E-55 | Books records and checks (BOOKS-05): documents, approval, closed years, own fields, broker file and 1099-B matching, cost check, missing corporate actions, settlement, option positions, long-term dates, accounts side by side, 12-month look ahead | done | src/business/invest-records.js (/api/books/invest/records), public/pages/bizchecks.js, public/pages/bizbank.js, test/invest-records.test.js | Documents are encrypted; files are kept 7 years unless the owner says so; results are past only | Enterprise | Free | — | 5/5 |
| E-32 | Android releases upload themselves to Play internal testing (PLAY-01) | done | .github/workflows/android.yml, android/play/README.md; signs in to Google without a stored key | The owner's Play service account (OWN-15) | Enterprise | Free | — | 4/2 |
| E-33 | Creator program (GROW-08): rules, draft check, approved creators' links, a record of posts | partial | src/billing/creators.js, public/creators.js, public/pages/creators-admin.js, /api/creators, /api/admin/creators, #/creators, #/admin-money, tables creators and creator_posts; test/creators.test.js | needs-legal-review, off by default (L-CRE1) | Enterprise | Free | legal | 4/2 |
| E-34 | Website fixes (PRO-01): stand-alone sign-in pages, phone menu, About page, broker labels, company descriptions and search | done | src/admin/seo.js, src/market/stockpage.js, src/market/company-summaries.js, public/site.js, scripts/pages.py; test/website-fixes.test.js | Check the summaries against issuer pages; price chart needs OWN-06 | Enterprise | Free | — | 4/2 |
| E-35 | Speed (PRO-02): saved numbers, one live-price connection, open on the last page | done | public/live-prices.js, public/app.js, public/sw.js, public/indicators.js, public/freeze-guard.js; test/live-prices.test.js, test/sw.test.js | Measure on a real low-end phone | Enterprise | Free | — | 4/2 |
| E-36 | Design and navigation (PRO-03): display settings, menu by job, wider search, order checks | done | public/display.js, public/pages/search.js, public/riskpreview.js, src/trading/ordererrors.js, src/core/design-tokens.js; test/display.test.js | Replace the last page-own colors as pages are worked on | Enterprise | Free | — | 4/2 |
| E-37 | Chart core (PRO-04, PRO-11): 11 price styles with Heikin-Ashi, Renko, range bars and point and figure, compare with other symbols or earlier years, any dates, Fibonacci levels and extensions, scored support and resistance, chart and candle patterns with alerts, volume by price, a no-code indicator builder with sharing by link, own timeframes, drawings with undo, templates, 1 to 8 linked charts, indicator alerts | done | public/chart.js, chart-core.js, chart-types.js, chart-levels.js, indicator-notes.js, indicator-builder.js, builder-core.js, src/trading/scripts.js, chart-data.js, chart-shapes.js, chart-store.js, chart-panels.js, src/market/ind-alerts.js; test/chart-core.test.js, test/chart-compare.test.js | Bars shorter than a minute (needs the data switch); a default template per account or workspace | Enterprise | Free | — | 4/2 |
| E-38 | Order basics (PRO-05): checks before sending, size by risk, trailing stops on paper, change in place, order steps, fills with CSV, orders on the chart, price protection | done | public/order-core.js, orderkit.js, chart-orders.js, src/trading/ordercenter.js, protect.js, orderlog.js, src/market/halts.js; test/order-basics.test.js | A real brokerage account and a real halt are not tried yet | Enterprise | Free | — | 4/2 |
| E-39 | Mobile pass (PRO-06): bottom bar that keeps the symbol, finger drawing with a magnifier, chart on its side, 44 px targets, lighter charts on a weak connection | done | public/tabbar.js, net.js, bars-pack.js, chart.js, layout.css; test/mobile-pro.test.js, test/e2e/mobile.mjs | Simulated phones only; a real phone is not tried yet | Enterprise | Free | — | 4/2 |
| E-40 | Whole-market scanner (PRO-07): conditions with AND, OR and groups, ready-made scans, saved scans with schedule and alerts, breadth, option contracts | done | public/scan-core.js, public/pages/scan.js, src/market/marketscan.js, scanstate.js, savedscans.js, /api/scanners/market; test/marketscan.test.js | Volume is one exchange (IEX) until the data subscription; not tried through a full live market day yet | Enterprise | Free | — | 4/2 |
| E-41 | Options suite (PRO-08): fast chain with pickable columns, analysis (put/call, max pain, volatility), 25 strategies on a risk graph with strikes to drag, Greeks and chances in words | done | public/options-core.js, public/optcharts.js, public/pages/optchain.js, optbuild.js, optvol.js, src/trading/optiondata.js, /api/optdesk; test/options-core.test.js, test/options-data.test.js | Real-time quotes wait for the data subscription (OWN-06) | Enterprise | Free | — | 4/2 |
| E-42 | Watchlists, Workspace and sync (PRO-09): folders, columns, flags, notes, quick add, row swipes; Home layouts; panel windows; the same on every open screen | done | src/core/sync.js, src/market/watchlists.js, public/sync.js, public/watch-core.js, public/quickadd.js, public/home-cards.js, public/ws-windows.js, public/pages/watchlists.js, /api/sync; test/sync.test.js | - | Enterprise | Free | — | 4/2 |
| E-43 | Calendars and news (PRO-10): economic, earnings and dividend calendars, the live news feed, filing and word alerts, reminders the day before, chart marks | done | src/market/econ.js, src/market/newsfeed.js, src/market/mydates.js, public/events-core.js, public/pages/newsfeed.js, public/pages/calendars.js, #/news, #/calendar; test/calnews.test.js | - | Enterprise | Free | — | 4/2 |
| E-44 | Licensed news stream and economic forecasts (PRO-10; L-NEWS1) | partial | src/market/newsfeed.js (startWire), src/market/econ.js (forecasts); Admin, Security, Legal gates: licensedNews | Off until the data agreement allows it | Enterprise | Free | legal | 4/2 |
| E-45 | Email (MAIL-01): branded emails, member choices, one-click unsubscribe, delivery reports, sign-in and security notices, receipts, order updates, portfolio summary | done | src/messaging/email.js, src/messaging/email-html.js, public/pages/mailcard.js (#/admin-email), public/pages/mailchoices.js (#/settings), /webhooks/resend, /email/off; test/email.test.js | New kinds are off until switched on in Admin | Enterprise | Free | — | 4/2 |
| E-46 | News emails to members who asked for them (MAIL-01; L-MAIL1) | partial | src/messaging/email.js (runNews), src/messaging/email-write.js, public/pages/mailwrite.js; Admin, Security, Legal gates: newsletter | Off until the owner turns it on and saves the postal address | Terminal | Free | legal | 4/2 |
| E-47 | Admin email (MAIL-02): write to one person or a group with a preview, templates, sent emails, one member's email | done | src/messaging/email-write.js, public/pages/mailwrite.js (#/admin-email), /api/admin/email/write; test/email.test.js | News waits for its legal gate | Enterprise | Free | — | 4/2 |
| DATA-01 | Licensed data: non-professional attestation and monthly usage count | done | src/market/datalicense.js (the exchanges' five questions and a typed-name signature, professional answers refused, a per-member monthly count per licensed feed written once a minute; GET /api/datalicense/me, POST /attest rate-limited, GET /admin admin only with a CSV), the check in every member data route (src/routes/alpaca.js dataLimit), public/data-attest.js (the questions dialog after a 428, the report card on #/admin-data), tables data_attestations and data_usage, the gate dataLicensing (L-DATA1, off), test/datalicense.test.js | — | Intelligence | Free | legal | 4/2 |

## 17. Brightolio Developer Cloud

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| D-01 | Financial data APIs | partial | src/core/apiv1.js | Market data through the API needs redistribution rights (only the member's own data or free sources) | Developer Cloud | Elite | licensed | 3/3 |
| D-02 | Real-time WebSocket feeds | missing | — (the app's own SSE channel is internal) | A public stream for API keys, licensed data only | Developer Cloud | Ultimate | licensed | 2/4 |
| D-03 | Historical market data APIs | partial | src/core/apiv1.js backtests | Raw bars through the API need redistribution rights | Developer Cloud | Elite | licensed | 2/3 |
| D-04 | Financial research APIs | partial | src/core/apiv1.js, src/ai/mcp.js | Endpoints for filings, 13F, scores (free sources) | Developer Cloud | Elite | delayed | 3/2 |
| D-05 | Strategy development SDK | missing | — | A small JavaScript and Python client for /api/v1 | Developer Cloud | Elite | — | 3/3 |
| D-06 | Developer documentation | done | #/developers | — | Developer Cloud | Free | — | 3/1 |
| D-07 | API usage dashboards | missing | — | Calls per key and day against the plan's limit (DEV-01) | Developer Cloud | Elite | — | 3/2 |
| D-08 | Paid API subscriptions | missing | — | Per-plan API limits and metering (DEV-01) | Developer Cloud | Elite | — | 4/3 |
| D-09 | Custom financial applications | partial | API keys with scopes, src/ai/mcp.js | OAuth apps for third parties | Developer Cloud | Ultimate | — | 2/4 |
| D-10 | Third-party plugin framework | missing | — | Sandboxed plugins for pages and charts | Developer Cloud | Ultimate | — | 2/5 |
| D-11 | Developer sandbox | partial | the paper account through /api/v1 | Test keys that can only reach paper, documented | Developer Cloud | Free | — | 3/2 |
| D-12 | AI financial intelligence API | partial | src/ai/mcp.js (Brightolio as an MCP server; per-agent permissions read / paper / live, TREND-01; per-agent allowance and a stop-all-agents switch, TREND-03) | Metered AI endpoints within the $0 caps | Developer Cloud | Elite | — | 3/3 |

## 18. Mobile and desktop ecosystem

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AP-01 | Android application | done | android/ (MOBILE-03: native Home, Markets, Asset, Trade sheet, Activity, Watchlist, Search, Settings; android/play/ Play listing and guide), #/android | Version 3 (2026-12-20): touch charts, swipe-to-confirm orders, price alerts, app lock, targets API 36. 3.1 (MOBILE-04): package com.brightolio.app, Explore tiles for day trading, margin and leveraged ETFs, browser sign-in hand-off page. 3.2 (MOBILE-05): web features inside the app signed in, native sign-in (email, new account, reset, phone code, Google via /api/auth/google-app). 3.3 (MOBILE-06): stop, stop-limit, trailing-stop and bracket orders, candlestick charts with volume and moving averages, native scanner, day trading card Version 3.4 (2026-12-21, MOBILE-08): native Brokerages & accounts (live accounts from the web), Day trading hub, Sectors, Insider trades, Account & security; new app symbol. Version 3.5 (2026-12-21, MOBILE-09): native Trade tools (position size, reward:risk with a 2:1 check, leveraged decay), Options chain and contract (payoff today/halfway/expiry, order on Alpaca), S&P 500 plan (history, projection, auto-invest), Leveraged ETF trio and Leveraged breakout (switches, kill switch, real money with password). Version 3.6 (MOBILE-10): the RISK-01 risk preview in the native order review (POST /api/risk/preview, a stop to try, your rules' refusal shown first) and the LEV-10 leveraged ETF holding calculator in Trade tools → Decay (GET /api/tools/decay). Version 3.7 (MOBILE-11): the READY-01 "Before real money" checklist on the native Day trading hub and in the risk preview of a first real-money order (informs, never blocks), and the "Brightolio account" home-screen widget (account value, today's change, strategy status; amounts hidden with Hide amounts or the app lock). Version 3.8 (MOBILE-12): no vibration on any tap; Hide amounts only in Settings (the eye button left the Home screen); the day-trade counter removed (the pattern-day-trader rule ended); "All 59 features" in Explore (each of the owner's 59 features with its state and where it opens), and native "Why it traded" (GET /api/why, unsaved reasons shown muted, never invented) and "Weekly review" (GET /api/insights/coach). Version 3.9 (MOBILE-13): native Strategies (GET /api/library: Reality Check, last run, mode by hand / approve / by itself with a confirm naming the account; orders waiting for approval with Approve and Skip, POST /api/library/:id/approve), native Performance (GET /api/insights: time-weighted return chart, closed-trade stats, by weekday, by symbol) with the Journal (GET/PUT /api/insights/journal: note, tags, mood), and a "Today" briefing on Home (GET /api/active session, /api/library/pending, best and weakest holding). Version 4.0 (MOBILE-14): the watchlist syncs with the account's "My watchlist" (GET/POST/DELETE /api/watchlists/main; the phone's symbols are merged in once), native Active desk (GET /api/active: session, money, kill switch with confirm via POST /api/risk/kill, engines, positions with Sell, movers), native Margin center (GET /api/invest/margin: cushion in words, what the account qualifies for, margin-call prices, the rules) and native Pause automation (GET/PUT /api/risk/pause: your dates, Fed days, earnings days). Version 4.1 (MOBILE-15): native Portfolio X-ray (GET /api/portfolio-risk: what it acts like in a day, beta, swing, bad and worst day, warnings, what you really own with funds looked through, leveraged and inverse funds with the risk note, a correlation heatmap, today's holdings against the S&P 500 and 60/40, market-fall scenarios); /app#/riskview opens it, and Home's Portfolio mix links to it. Version 4.2 (MOBILE-16): native Backtest (POST /api/backtest with the six ready-made rules, a symbol, 10/5/3 years, optional stop and target: value against holding with a touch chart, an honest verdict, the chance range for next year, walk-forward parts and the latest trades); /app#/backtest opens it, and writing your own rules stays on the website. Version 4.3 (MOBILE-17): native AI signals (GET /api/aisignals: today's signals with their past record, entry, stop, target and risk to reward, Chart and Buy; automatic signal trades switched on or off for the practice account only, after a confirm, via PUT /api/aisignals/auto; recent signal trades); /app#/aisignals opens it. Version 4.4 (MOBILE-18): bracket templates on the order ticket (GET /api/brackets; the same planOf and outcome math as public/bracket-core.js): a tap fills the take-profit, stop-loss and, with a risk %, the shares, capped by cash; the loss at the stop and gain at the target in dollars; brackets now also on the practice account for buys. Version 4.5 (MOBILE-19): an earnings warning on the order ticket and its review when the company reports within 7 days (nextEarnings from GET /api/stock/:symbol/card; estimated dates say so; stop, trailing and bracket orders warn that a stop can gap past its price); none for crypto. Version 4.6 (MOBILE-20): live streaming prices. One shared server-sent-events connection (GET /api/alpaca/stream) in Live.kt, a Kotlin StateFlow with reference-counted symbols, lifecycle-aware (stops in the background), reconnects with backoff, stops when the server says live prices are off; the watchlist, stock page and order ticket use it, with a live dot, bid and ask, and a green or red flash on each tick. Version 4.7 (MOBILE-21): the newest toolkit (Gradle 9.9, Android Gradle Plugin 9.5 with built-in Kotlin, Kotlin 2.5, Compose BOM 2026.12, compileSdk 37.2, current AndroidX), predictive back (the screen follows the back swipe and can be cancelled), a two-pane layout on tablets and foldables (a stock page or tool opens beside the list), and right-to-left-ready icons. Version 4.8 (MOBILE-22): app shortcuts on the icon (Trade, Search, Watchlist, plus the stocks you opened last), explicit intents only, navigation only; profileinstaller for a faster first start. Version 4.9 (MOBILE-23): a terminal layout for the 4-inch Brightolio terminal and short screens (Settings → Layout: Automatic, Terminal, Standard; automatic under 700 dp tall): smaller big numbers and charts, a flush bottom bar, a shorter keypad and a pinned Review button, so the whole order ticket fits on 360 × 640 dp; touch targets stay 48 dp or more. Version 4.10 (MOBILE-25): a terminal kiosk (Settings → Terminal kiosk) with Android screen pinning, pinned again each time the app opens, turned off only after the phone's fingerprint, face or screen lock; no device-admin rights; and Keep the screen on for counter terminals. Version 4.11 (MOBILE-24): Brightolio links in texts, emails and notifications open the app (Android App Links, verified by /.well-known/assetlinks.json; each link opens its screen, a trade link opens the ticket only), and an Updates screen (GET /api/inbox: read, mark read, Mark all read) behind a bell with the unread count on Home. Version 4.12 (MOBILE-28): "Everything on Brightolio", every page of the website's menu in the app (CatalogScreen.kt, the same names and groups as CORE, NAV and HUBS in public/app.js; test/android-catalog.test.js keeps them in step), searchable, native screens marked, switched-off sections left out. Version 4.13 (MOBILE-28): the AI assistant on its own screen (AssistantScreen.kt, POST /api/ai/chat with the evidence line; a practice order needs its button, POST /api/ai/paper-order; a real-money one opens the order ticket; speech input) and Calendar & events (CalendarScreen.kt, GET /api/events/month: earnings, IPOs, dividends, splits, holidays and early closes). Version 4.14 (MOBILE-28): Dividends & income (DividendsScreen.kt, GET /api/income: yearly income, yield, a 12-month forecast by month, announced dividends, safety scores, the reminder switch). Version 4.15 (MOBILE-28): Taxes (TaxScreen.kt, GET /api/tax and /api/tax/books by account and year: gains by term, wash sales, estimated tax with the rates used, quarterly 1040-ES amounts, harvesting ideas, realized sales; planning estimates only; forms and QuickBooks stay on the website page). Version 4.16 (MOBILE-29): Positions, the first tab of Activity (PositionsScreen.kt): live prices with value and gain following them, totals (holdings, today, total gain, cash, cost) and a split bar, sort (value, today, gain $, gain %, A–Z) and winners or losers, a panel per holding (market value, share, cost, today, gain, move to break even; Buy more, Sell, Chart, Close), and Close 25/50/75/100% at market through POST /api/orders after a swipe. Version 4.17 (ERR-01): crash reports (Crashes.kt): a crash is saved on the phone and sent on the next start to POST /api/client-errors (src/core/clienterrors.js: emails, numbers, tokens and link details removed, members only counted, rate limited); admins read them grouped in Account → App errors (GET and DELETE /api/admin/client-errors). Version 4.18 (MOBILE-30): Get started (LearnScreen.kt GuideScreen: the website's five steps for first-time investors: goal, practice money, a first practice purchase that always goes to the paper account through POST /api/orders, two-factor and the app lock, next steps by goal; opens by itself once while the practice account holds nothing) and the Learning center (lessons and quizzes from GET and POST /api/learn, and the dictionary in Glossary.kt, kept word for word with public/pages/glossary.js by test/android-catalog.test.js). Version 4.19 (MOBILE-31): AI morning picks (AiPicksScreen.kt, GET /api/newspicks): the AI's real record first (hit rate, losing picks, worst day), today's ranked picks with reasons and sources, past picks with results, labelled information, not advice; turning picks on and approving a day work on the practice account only (PUT /api/newspicks/settings with the paper account and real money off, POST /api/newspicks/approve); real money stays behind its plan, password and Admin switches on the full page. Version 4.20 (MOBILE-31): the weekly money brief (BriefScreen.kt: GET /api/brief, POST /api/brief/write, PUT /api/brief/email, GET /api/brief/week/:week; facts from the member's own accounts, never advice; the add-on-off message when it is switched off) and "Your holdings today" (GET /api/mybrief: moves, sectors, earnings in 7 days, headlines). Version 4.21 (MOBILE-32): Bots & AI agents (BotsScreen.kt): the approval queue for orders connected AI agents drafted (GET /api/agent; POST /api/agent/orders/:id/approve or reject, checked again on the server: plan, boundaries, risk controls, kill switch; a real-money order asks once more), the switch that stops every agent's orders (POST /api/agent/stop), and My bots on or off (GET /api/aibots, PUT /api/aibots/:id; real accounts only where the plan allows). Building and backtesting bots stay on the full page. Version 4.22 (MOBILE-33): Invite & earn (InviteScreen.kt, GET /api/referrals; Account → Share → Invite friends): the invite link with Android's share sheet and copy, friends who joined and subscribed, credit earned and bonus milestones; the offer names only what Admin → Money settings give (no trial line without extra days, no reward line at $0), and a reward is only a credit off the member's own next bill. Version 4.23 (PERF-05): faster tabs and the app speed check: the main screens keep their last answer in memory and show it at once when the member comes back (LoadedCache in Repo.kt, cleared on sign-out); the app's own ahead-of-time profile (baseline-prof.txt); and Speed.kt, which times the main screens against a local fake API and counts their calls, run by the Android app workflow before publishing (over budget fails, the table goes to the run summary). Version 4.24 (MOBILE-37 part 1): Admin in the app for admins (AdminScreen.kt; Account → Owner): every page of the website's Admin and My business menus (a test keeps the list in step with ADMIN_GROUPS and BIZ_NAV), the Overview native (GET /api/admin/summary, /api/admin/messages) and Users native (search by email, nickname, label or app; the real person / tester / bot / not sure and Android app / website labels and the account check from GET /api/admin/users/check; Load live P&L from /api/admin/users/live-pnl, read only; Details from /api/admin/users/:id; Make or remove admin and Sign out everywhere, each confirmed). The rest open the website's page inside the app. The SEC-27 security question is asked in the app before Admin answers (POST /api/admin/secret-questions/answer). Plan changes and deleting accounts stay on the website. Version 4.25 (MOBILE-36): the beta notice in the app (Beta.kt): user.beta from GET /api/auth/me and, before sign-in, beta from GET /api/public/features, shown as a message the member can close (remembered on the phone for that text) on Home and on the sign-in and sign-up screen, with the label as a tag next to the name; nothing when the server sends null, so the one switch in Admin → Sections removes it in the app too. No text is written into the app. Version 4.26 (MOBILE-37 part 2, TopBar.kt): "Choose what this shows" in the account sheet on Home: the total value and today's change for the account in view, all accounts, or a group (GET /api/combined and /api/combined/groups, as the website's header chip; real and test money never added together); and Owner view for admins under Account → Owner (PUT /api/admin/preview-plan, plans from GET /api/config, password and confirmation for a preview, none to go back). The legal links and risk notice were already at the bottom of Account. Version 4.27 (MOBILE-37 part 3): How to earn native (EarnScreen.kt, "/app#/earn"), the website's wording word for word (test/android-catalog.test.js checks it), linked from Account → Learn; its "try it" links open the app's own screens where there are some. Version 4.28 (MOBILE-37 part 3): All accounts native (AccountsScreen.kt, "/app#/accounts"; GET /api/combined): every Alpaca account counted once with real and test money never added together, the views by group, totals, the value line by period, each account with its status, share and Open, Remove for accounts added with their own keys (DELETE /api/alpaca/accounts/:id, confirmed; nothing changes at Alpaca), holdings across the accounts, and groups made, changed and deleted (POST, PUT, DELETE /api/combined/groups). Adding API keys, account types and Equalize accounts stay on the website page. Version 4.29 (MOBILE-37 part 3): Research & news native (ResearchScreen.kt, "/app#/research" with ?symbol=): look up a company for its latest 10-K or 10-Q in plain words (GET /api/plain-research/filing/:symbol, an AI summary that costs credits, so it runs only on Summarize, with the cost from GET /api/credits shown first) and its news in short with numbered sources (GET /api/plain-research/news/:symbol); find stocks by the numbers from SEC filings (GET /api/plain-research/screen) by preset, sector, min and max of each number, or plain words (POST /api/plain-research/ask). Not a recommendation, as on the website. Version 4.30 (MOBILE-37 part 3): the Stock & fund analyzer native (AnalyzeScreen.kt, "/app#/analyze" with ?symbol=; GET /api/invest/analyze/:symbol): price, trend and volatility; fundamentals (a fund's yearly cost and what it tracks; a company's P/E, P/B, P/S, growth, margin, return on equity and size, with the website's explanations); technical analysis with its notes; earnings against expectations with Beat, Missed or In line; Trade, Chart, Research and Compare. Version 4.31 (SNAP-02): "More brokers", and a broker's sign-in opens in a browser tab. Version 4.32 (EMAIL-01): the emailed sign-up code on its own screen. Version 4.33 (MOBILE-37 part 4): Admin → Support inbox and Admin → Admins native (AdminPagesScreen.kt, "/app#/admin-support" and "/app#/admin-admins"): open messages with Reply by email and Done (POST /api/admin/messages/:id); admin emails and phones with Add and Remove, each confirmed (GET, POST and DELETE /api/admin/site/admins), behind the admin security question; Overview's "Open support" opens the inbox. Version 4.34 (MOBILE-37 part 4): Admin → Money & fees native (AdminMoneyScreen in AdminPagesScreen.kt, "/app#/admin-money"): revenue and performance-fee totals, Assess performance fees now, Fees due (Collected or Waive) and card deposits awaiting transfer (Mark transferred), each confirmed and recorded only (POST /api/admin/ledger/:id; no money moves), the money levers' figures, payment processors and top referrers; changing fees, Stripe and plans stays on the website's page. Version 4.35 (EMAIL-01 in the app): the emailed password-reset link opens the app's own "Choose a new password" screen, signed in or not (ResetPassword.kt; POST /api/auth/reset), then signs in again; "Send reset link" says when password emails are not working; a change the server refuses until the email is confirmed opens the code screen; the six code boxes fit narrow phones. Version 4.36 (MOBILE-37 part 5): Messages and calls native (CommsScreen.kt; /api/comms status, events, sms/send, calls, calls/seen), listed in Account only for members given a number: texts arrive live and are kept in memory only, never saved on the phone and never acknowledged, so the website's inbox still keeps the history; New message with the website's number check and the consent confirmation for a new person; STOP and START notes; call history with missed calls marked seen; placing a call opens the website in the browser (its softphone). Version 4.37 (the website's latest): SEC-30 in the app: when the owner requires two-factor sign-in, Home and Account & security show the deadline during the grace days, and after it the app shows only "Set up two-factor sign-in to continue" with the authenticator set-up (TwoStep.kt; /auth/me mfa; a 403 mfaSetupRequired opens it); MARGIN-02 in the app: the intraday margin meter (MarginRoomScreen.kt, GET /api/invest/margin/room) with room left, required, borrowed, the lowest room today, Try an order (sends nothing; the leveraged-fund note) and the rule in plain words, under Markets → Intraday margin room. Version 4.38: TREND-05, 06 and 07 in the app: My panels (PanelsScreen.kt, /api/scanners/panels): a sentence becomes a panel that always shows its exact rule (the AI note when AI read it), Keep or Discard, saved panels with their live list (every 90 seconds), the alert switch (in the app and as a push), Move up or down, Remove, and Look back a year (how often the rule was met and the next 1, 5 and 20 days beside all days, with the limits). Markets → My panels and the Scanner. Version 4.39: REPLAY-01 in the app: Market replay (ReplayScreen.kt, GET /api/market-replay and /surprise): a real past day plays bar by bar (Play, Next bar, Slow, Normal or Fast) on a native candle chart with B and S marks and the previous close; buy with half or all and sell all with $10,000 of pretend money counted on the phone only, then the result against buying and holding in the website's words. Markets → Market replay. Version 4.40: WATCH-01 in the app: Account alerts (AccountWatchScreen.kt, GET and PUT /api/account-watch): the alert switch, the three levels (fall from the high, one position's share, the day's loss against the daily loss limit), the daily report for Pro and the accounts, under Markets → Account alerts; and EMAIL-01's owner switch "New members must confirm their email" on the app's Admin → Users (GET and PUT /admin/email-confirm; off until the owner turns it on; turning it on sends the owner a test email first). Version 4.41: POS-07 in the app: while Home or Activity is open, the app asks GET /api/positions/held at the pace the server gives (Repo.kt Held and WatchHeld), drops a closed position at once and reads the account again; an account that did not answer, or a server without this address yet (it backs off), never loses a row. Version 4.42: WS-01 in the app: Chart types (ChartTypesScreen.kt, the website's ws-core.js math and words): one symbol in Candles, Heikin-Ashi, Line, Area, Baseline, Renko, Three-line break, Volume (with the 20-bar average), Fall from the high, Volatility or Returns by period, over 1D to 5Y. Markets → Chart types. The board of panels stays on the website. Version 4.43: LINK-01 in the app (SymLinks.kt): a row of links for the same symbol on the chart, Options, analyzer and Chart types screens (Chart, Trade, Option chain, Analyze, Chart types, Orders and positions), the screen itself left out and crypto without options or the analyzer; Options opens on the symbol it is given. Version 4.44: E-07 in the app (LinkedOrdersScreen.kt, the website's linked.js): two linked orders on the practice account, the first to fill cancels the other; the same three plans around the price, both orders read back before POST /api/paper/orders/pair. Markets → Two linked orders. Plans & billing keeps opening the website: Stripe's form inside a Play app needs Google Play's billing rules first (OWN-23). Version 4.45: Google Play Billing, the owner's choice (PlayBilling.kt, docs/PLAY_BILLING.md): Account → Manage plan opens a native Plans screen; with the server's GET /api/billing/play/config on, Google's prices and trials, purchases checked by POST /api/billing/play/verify, Manage in Google Play. Off until the server and the owner's Play Console set-up are ready; until then it links to the website. Version 4.46: WS-02 in the app: the asset chart (line and candles) draws the position's average price and each open order's limit and stop as labelled dashed lines, from GET /api/orders/chart for the account in view, with the list under the chart; the range widens to take in a level within 15% of it. Version 4.47: E-12 in the app (WalkOrderScreen.kt, the website's walk-core.js checks): a limit order that walks on the practice account, from the middle of the bid and ask toward the other side, with the suggested step, wait and worst price, read back before POST /api/paper/orders/walk. Markets → Walk a limit order. Version 4.48: E-08 in the app (ConditionalScreen.kt): orders on a condition on the practice account, the list with each order's conditions, status, last check and the check log (GET /api/paper/conditional, /:id), cancel (DELETE), and a new order with up to three conditions (a price, an indicator, another symbol's move, a time), checked by POST /preview with each condition's value now before POST /. Markets → Orders on a condition. The Android release on GitHub (android-latest) now names the app's version as well as the build, and Admin → Hosting shows it ("version 4.48.90, build 90"). Version 4.49: POSCL-01 in the app (HeldSync.kt): the app follows GET /api/sync/stream while it is in front, and an order that ran elsewhere (a schedule, a bot, the website, another phone) reloads the screens at once, so a closed position leaves the lists right away. Version 4.50: X-08 in the app (ExecQualityScreen.kt): how your orders filled, a month of fills against the price expected when each was sent (GET /api/exec/quality), brokerage or practice, with the totals, sums by broker, order type and time of day, and each fill. Markets → How your orders filled. Version 4.51: PRO-12 saved orders in the app (SavedOrders.kt): the order ticket's row of the website's saved orders (GET/PUT /api/prefs/orders, presets), tap one to fill side, type, size, time in force and, for a buy, the stop and target from their percentages, with the size worked out from a percent of the account at risk (capped at the cash); a saved walking limit opens Walk a limit order; Save this order and Manage (remove), with the website's rules (never less protection than asked, whole shares with a stop, a sell never keeps exits). | Apps | Free | — | 4/1 |
| AP-02 | iPhone application | partial | public/manifest.webmanifest, public/sw.js, public/pages/push.js install guide on #/android | Installable from Safari with push and offline watchlists (APP-02); a native iPhone app is the later row NATIVE-01 | Apps | Free | — | 4/2 |
| AP-03 | Windows application | partial | public/manifest.webmanifest, public/sw.js, public/pages/push.js install guide on #/android | Installable from Edge and Chrome (APP-02); a desktop wrapper is the later row NATIVE-01 | Apps | Free | — | 4/2 |
| AP-04 | Mac application | partial | public/manifest.webmanifest, public/sw.js, public/pages/push.js install guide on #/android | Installable from Safari, Chrome and Edge (APP-02); a desktop wrapper is the later row NATIVE-01 | Apps | Free | — | 4/2 |
| AP-05 | Tablet-optimized interface | partial | public/site.css responsive layout | A two-pane layout at tablet widths | Apps | Free | — | 3/2 |
| AP-06 | Synchronized watchlists | done | watchlists on the server, #/watchlists; offline copy in public/sw.js | — | Apps | Free | — | 4/1 |
| AP-07 | Cloud-saved workspaces | partial | #/workspace | Layouts and drawings saved to the account | Apps | Pro | — | 3/2 |
| AP-08 | Mobile trading widgets | missing | — | Home-screen widgets (Android first) | Apps | Pro | — | 2/3 |
| AP-09 | Biometric authentication | done | passkeys (src/core/security.js, WebAuthn) | — | Apps | Free | — | 4/1 |
| AP-10 | Multi-monitor desktop support | done | public/chart.js pop-out windows | — | Apps | Elite | — | 3/1 |
| AP-11 | Cross-device notifications | done | push on every device that turned it on (src/messaging/webpush.js), email and SMS (src/messaging/notify-user.js) | — | Apps | Free | — | 4/2 |
| AP-12 | Custom themes and layouts | done | public/app.js themes (light, dark, system) | — | Apps | Free | — | 2/1 |

## 19. Security and infrastructure

| ID | Feature | Status | Where | Missing to be professional | Product | Tier | Flag | V/E |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| SEC-01 | Two-factor authentication and passkeys | done | src/core/auth.js TOTP, adminSession and confirmsAdmin (ADMIN-OPEN: no second confirmation inside Admin), src/core/security.js passkeys, src/core/mfa-policy.js, #/security, #/mfa | The code step also takes a passkey or a recovery code (TRUST-02) | Security | Free | — | 5/1 |
| SEC-02 | Encrypted financial information | done | src/core/crypto.js (AES-256-GCM for broker keys at rest), src/core/keystore.js | — | Security | Free | — | 5/1 |
| GIVE-01 | Giving with Daffy (the owner's donor-advised fund) | partial | src/wealth/daffy.js, src/core/keys-catalog.js (DAFFY_API_KEY secret, DAFFY_USERNAME shown), public/pages/giving-admin.js, #/admin-giving, docs/research/daffy.md | Giving from the site is behind the L-DAFFY switch (off); the device's Giving line; members' own Daffy keys | Security | Free | legal | 4/3 |
| GIVE-02 | Members' own Daffy fund next to their portfolio | done | src/wealth/daffy.js connectMember/memberSummary/disconnectMember (the key checked with GET /users/me, stored AES-256-GCM encrypted in the member's settings, only the last 4 shown, a per-key cache, GET calls only), GET/POST/DELETE /api/wealth/daffy (audited), the Giving fund tab on #/wealth, test/daffy-member.test.js | Giving with a member's key (never; giving stays the owner's, behind L-DAFFY) | Portfolio | Free | — | 3/2 |
| ONB-01 | Onboarding: language at sign-up and the setup assistant in the chat | done | public/app.js register form (#regLang, applies at once), public/setup-assistant.js (checklist: language, goal, first practice buy, two-factor, phone; ticked from the account and the guided setup; no AI call), public/pages/studio.js, test/setup-assistant.test.js, test/e2e/run.mjs | — | AI | Free | — | 4/2 |
| SEC-03 | Secure brokerage connections | done | OAuth and encrypted keys (src/ext/brokers.js) | — | Security | Free | — | 5/1 |
| SEC-04 | Fraud detection | partial | Stripe checks, sign-in lockout and rate limits (src/core/auth.js) | Signals on unusual sign-ins and withdrawals, with review | Security | Free | — | 3/3 |
| SEC-05 | Account activity monitoring | done | sessions and sign-in history (src/core/security.js), #/security | — | Security | Free | — | 4/1 |
| SEC-06 | DDoS protection | partial | rate limits, load shedding (src/core/reliability.js), the optional Cloudflare edge (edge/) | The edge switched on for the main address | Security | Free | — | 4/2 |
| SEC-07 | Automated backups | done | src/admin/backup.js | — | Security | Free | — | 5/1 |
| SEC-08 | Disaster recovery | partial | restore workflow (MIGRATION_ORACLE.md) | A tested restore drill on a schedule | Security | Free | — | 4/2 |
| SEC-09 | High-availability infrastructure | partial | one Oracle VM, cluster per CPU (src/core/bus.js); the backup server: a second Always Free VM with a copy every 30 minutes, visitors turned away and no jobs while it is a copy, switch and failover in one workflow, self-fencing by the main address (src/admin/replica.js, deploy/vm/standby.sh, deploy/vm/migrate.sh, .github/workflows/oracle-standby.yml) | The second VM itself (owner, MIGRATION_ORACLE.md), automatic DNS on failover (Cloudflare token), copies more often than every 30 minutes | Security | Free | — | 3/4 |
| SEC-10 | Real-time system monitoring | done | src/admin/trust.js status, /healthz, the deep check | — | Security | Free | — | 4/1 |
| SEC-11 | Market data validation | partial | stale checks and source labels (src/trading/desk.js, src/market/datasources.js) | Cross-checks between sources with an alert on a bad print | Security | Free | — | 4/2 |
| SEC-12 | Duplicate order prevention | done | idempotency keys, the order queue claim (src/trading/orderqueue.js) | — | Security | Free | — | 5/1 |
| SEC-13 | Automated security testing | done | release-gates.yml (audit, secrets scan), the test suite | — | Security | Free | — | 4/1 |
| SEC-14 | User permission management | partial | admin and member roles | Roles per team (E-13) | Security | Free | — | 3/3 |
| SEC-15 | Regulatory reporting infrastructure | missing | — | Only if Brightolio registers (Phase 6); the owner decides | Security | Institutional | legal | 1/5 |
| SEC-16 | Market data licensing and access controls | partial | data delay by plan (src/ai/aiplans.js: end of day, 15-minute delay, real time); public/fresh.js labels every delayed or end-of-day price with its source (test/freshness-labels.test.js) | A source-by-source license table (see Data sources, OWN-06) | Security | Free | licensed | 4/2 |
| SEC-17 | Subscription and billing management | done | src/trading/fees.js, public/credit-cost.js (credit cost before each AI action) and the renewal, cancel, software-not-a-broker and small-account lines on #/funding and the homepage (PRICE-02), src/billing/prices.js (Admin → Prices, #/admin-prices), src/billing/stripe-client.js, #/funding (Stripe test mode; member deposits only behind the owner's Member deposits switch, DEP-01), src/admin/measures.js (Admin → Analytics → Business: conversion, AI-credit attach, churn, surprise-charge messages; MEAS-01) | Live billing waits for the owner; every price is entered by the owner | Security | Free | — | 5/2 |
| SEC-18 | Customer support administration | done | Admin → Support inbox (#/admin-support) | — | Security | Free | — | 4/1 |
| SEC-19 | Owner requests to the AI team (Ask AI) | done | src/ai/ai-requests.js, src/ai/ai-requests-file.js, Admin → AI team → Ask AI (#/admin-agents), ai/requests.md, .github/workflows/ai-requests.yml | — | Security | Free | — | 4/2 |
| SEC-20 | Security receipts for real-money orders and new keys | done | src/messaging/receipts.js (a push for every real-money order sent, filled or rejected, with who sent it and "Not you? lock your account"; a push for every new API key or AI-agent token; never the token itself; the paper account sends nothing), src/trading/brokers.js placeOrder, src/core/apiv1.js, src/ai/mcp.js, test/receipts.test.js | An in-app inbox of receipts; email once the owner turns real emails on | Security | Free | — | 4/1 |
| SEC-21 | Freeze guard: no page left frozen, freezes reported | done | public/freeze-guard.js (a page still loading after 8 s shows "taking longer than usual" with Try again, Reload and Dashboard; long tasks of 200 ms or more and slow loads counted by page), src/core/client-perf.js (POST /api/client-perf, members only, 6 a minute, 8 KB; counts and times only; Admin → Hosting "Freezes and slow pages" with the slowest API routes) | — | Security | Free | — | 3/1 |
| SEC-22 | (SECT-01) A switch for every section: any page or tab can be turned off by hand | done | src/admin/sections.js, public/sections.js, Admin → Sections (#/admin-sections, public/pages/sections.js), /api/admin/sections, setting sections_off, test/sections.test.js | — | Security | Free | — | 4/1 |
| SEC-23 | (ERR-01, ERR-02) Errors on members' screens reported to the owner | done | public/error-report.js (browser), src/core/clienterrors.js, POST /api/client-errors, android Crashes.kt, Admin → Analytics → System health | — | Security | Free | — | 5/2 |
| SEC-24 | (ACCT-01, ACCT-02, ACCT-04, SEC-ADMIN) Account check: real person, tester or bot, made in the app or on the website, and a safety check of admin and Google accounts | done | src/admin/accountcheck.js, src/core/signupfrom.js (written at sign-up: users.signup_from, web_at, app_at), GET /api/admin/users/split (the Overview table), public/pages/accountcheck.js, GET /api/admin/users/check, Admin → Users, src/core/auth.js (adminByEmail), test/beta-accounts.test.js, test/admin-proof.test.js | — | Security | Free | — | 4/1 |
| SEC-25 | (BETA-01) Beta notice for members, with one switch in Admin that removes it everywhere | done | src/admin/beta.js, public/app.js (betaBanner), public/site.js, Admin → Sections, test/beta-accounts.test.js | — | Security | Free | — | 4/1 |
| SEC-27 | Security questions in front of Admin: asked after sign-in and before big changes, with Google as the way back in | done | src/admin/adminquestions.js, public/pages/admin-ask.js, /api/admin/secret-questions, Admin → Security, tables admin_questions and admin_confirms, test/admin-questions.test.js | — | Security | Free | — | 4/2 |
| SEC-28 | Sign-in hardening: proven addresses, reset codes, two-factor and lockout, with the owner's ways in kept open | done | src/core/auth.js (claimAccount), src/core/google.js, src/admin/github.js, src/messaging/notify.js, /.well-known/security.txt, test/signin-hardening.test.js | — | Security | Free | — | 5/2 |
| SEC-29 | Confirm email at sign-up (EMAIL-01): new members with an email and password enter a 6-digit emailed code before they can change anything; Google and GitHub count as confirmed; off until the owner's switch in Admin → Users | done | src/core/email-confirm.js, public/pages/confirm-email.js, /api/auth/confirm-email, /api/admin/email-confirm, #/confirm, table email_codes, test/emailconfirm.test.js | — | Security | Free | — | 4/1 |
| SEC-30 | Two-factor sign-in optional or required for users | done | src/core/mfa-policy.js, public/pages/owner.js, public/pages/protect.js; test/mfa-policy.test.js | Android: open the Security screen when set-up is required | Security | Free | — | 4/1 |
| SEC-31 | Links and codes prove only the address they were sent to; automatic Caddy updates; weekly check of the quantum-safe HTTPS key exchange | done | src/core/auth.js, src/core/email-confirm.js, src/core/crypto.js, deploy/vm/update.sh, scripts/pq-check.mjs, .github/workflows/security.yml, test/address-proof.test.js | — | Security | Free | — | 5/2 |
| SEC-32 | Node.js 26 (LTS until April 2029), with quantum-safe ML-DSA passkeys where a device has them | done | .node-version, Dockerfile, .devcontainer/devcontainer.json, src/core/security.js, test/password-hash.test.js, test/security.test.js | — | Security | Free | — | 5/2 |
| SEC-33 | Stronger password hashing, off the main thread; old hashes renewed at sign-in | done | src/core/crypto.js, src/core/auth.js, test/password-hash.test.js | — | Security | Free | — | 5/2 |

## Data sources and their terms

Free and allowed sources first; a licensed source is used only with the member's own subscription, or after the owner signs a license (OWN-06). Delayed data is labelled delayed.

| Source | What | Terms (summary, checked 2026-11-26) | Flag |
| --- | --- | --- | --- |
| SEC EDGAR | Filings, XBRL facts, 13F, Form 3/4/5, N-PORT | Public domain; fair access: under 10 requests a second with a User-Agent naming the app | delayed |
| FINRA Reg SHO daily files | Short sale volume by venue | Free, end of day | delayed |
| FINRA short interest | Short interest twice a month | Free, published about a week after the settlement date | delayed |
| FINRA ATS transparency | Weekly off-exchange (dark-pool) volume per venue | Free, 2–4 weeks late | delayed |
| House Clerk and Senate eFD | Members' periodic transaction reports | Public; reported up to 45 days after the trade | delayed |
| FRED, BLS | Economic series | Free with attribution | — |
| The member's broker (Alpaca, Schwab, tastytrade, Tradier, TradeStation) | Quotes, bars, news, positions, orders | The member's own feed under their broker agreement; not redistributed to others | member |
| Alpaca market data (the site's keys) | IEX real time; SIP with a paid subscription | IEX is free; SIP shown to paying users needs the subscription and exchange agreements | licensed |
| Finnhub, Twelve Data, Alpha Vantage, FMP, Tiingo, Polygon (free tiers) | Quotes, history, earnings, estimates | Free tiers are mostly for personal or evaluation use; commercial display needs their paid plan | licensed |
| Yahoo Finance, Stooq | Daily history fallback | Not licensed for commercial redistribution; a fallback only, to be replaced before paying customers rely on it | licensed |
| StockTwits | Social sentiment | API terms require attribution; commercial use under their terms | — |
| OPRA (options) | Real-time options | Through the member's broker only; a direct feed needs an OPRA license | licensed |

## Every page

Every page and route of the app, with the registry rows it serves (the test fails when one is missing). Route names are the address after `#/`; files are in public/pages/.

| Page | Rows |
| --- | --- |
| #/dashboard | P-02, A-03 |
| #/start | AC-01 |
| #/trade | T-09, T-18, M-01 |
| #/positions | P-02, T-20 |
| #/orders | T-09 |
| #/watchlists | AP-06 |
| #/markets | S-19, M-11, M-13, M-14 |
| #/analyze | A-02, F-01 |
| #/earnings | A-06, S-15 |
| #/compare | F-09 |
| #/research | A-14 |
| #/news | N-01, N-09 |
| #/intel | I-07, S-08 |
| #/institutions | I-01, I-02 |
| #/insiders | I-04, S-11 |
| #/categories | F-11 |
| #/earn | AC-13 |
| #/rates | I-16, N-06 |
| #/scanner | S-18, S-17 |
| #/leaders | S-06 |
| #/valuescan | S-14, F-15 |
| #/ai | A-01, A-16 |
| #/aitools | A-15 |
| #/calendar | N-03, N-04, I-12 |
| #/active | T-13 |
| #/chart | T-02, T-03, T-04, T-05 |
| #/options | T-11, O-01 |
| #/optionschain | T-11, O-01 |
| #/optionslab | T-12, O-02, O-06 |
| #/short | S-10 |
| #/tradetools | AT-09, J-05, S-19 |
| #/workspace | T-15, AP-07 |
| #/text | A-16 |
| #/hotline | A-16 |
| #/wealth | P-15 |
| #/sp500 | P-15 |
| #/lowcost | M-06, M-10 |
| #/passive | P-06 |
| #/dividends | P-05, S-13 |
| #/divscan | S-13 |
| #/divreceived | P-20 |
| #/regime | REGIME-01 |
| #/momentum | MOMO-01 |
| #/congress | I-03 |
| #/daytrader | J-13 |
| #/levtrio | LEV-08 |
| #/portfolios | AT-10 |
| #/robo | P-09 |
| #/aifunds | A-17 |
| #/rules | AT-10 |
| #/invest | M-04, M-08 |
| #/alpaca-tools | M-07, M-12 |
| #/tokenized | M-01 |
| #/values | S-18 |
| #/spend | P-04 |
| #/strategies | AT-04, AT-06 |
| #/strategy | AT-04 |
| #/playbooks | AT-01, A-13 |
| #/playbook | AT-01 |
| #/backtest | AT-04 |
| #/breakout | MB-01 |
| #/levorb | LEV-01 |
| #/aimanager | T-64 |
| #/highdiv | T-43 |
| #/inbox | AL-15 |
| #/bots | AT-02 |
| #/aibots | AT-01 |
| #/agents | A-18 |
| #/intraday | AT-02 |
| #/signals | AT-11 |
| #/aisignals | A-04, AL-09 |
| #/fleet | SO-11 |
| #/newspicks | A-11 |
| #/schedule | AT-15, AL-01 |
| #/pairs | AT-02 |
| #/statarb | AT-02 |
| #/livepairs | AT-02 |
| #/marketreplay | T-17, J-11 |
| #/ofi | AC-10 |
| #/speedlab | AC-10 |
| #/marketplace | MK-02 |
| #/traders | SO-06 |
| #/aimarket | AT-18, MK-03 |
| #/sharedstrategies | SO-10 |
| #/sharedportfolios | SO-10 |
| #/signalchannels | SO-02 |
| #/developers | D-06 |
| #/agenthub | MK-10, D-12 |
| #/code | AT-12 |
| #/quantconnect | AT-12 |
| #/alpaca-dev | D-11 |
| #/insights | J-01, J-02 |
| #/longterm | P-03 |
| #/execution | E-08 |
| #/riskview | P-07 |
| #/risk | AT-16 |
| #/margin | P-07 |
| #/diversify | P-06 |
| #/tax | P-11 |
| #/taxpilot | P-10 |
| #/money | P-04, P-22 |
| #/private | P-04 |
| #/currencies | M-05 |
| #/retirement | P-12 |
| #/brief | A-11 |
| #/accounts | P-01 |
| #/allbrokers | T-45 |
| #/brightcash | T-46 |
| #/debitcard | P-23 |
| #/brokers | T-14 |
| #/account | P-01 |
| #/open-account | P-01 |
| #/assist | T-31 |
| #/creators | E-33 |
| #/portfolio | P-02, P-03 |
| #/funding | SEC-17 |
| #/billing | SEC-17 |
| #/referrals | SEC-17 |
| #/learn | AC-01 |
| #/security | SEC-01, SEC-05 |
| #/protection | SEC-03 |
| #/android | AP-01 |
| #/settings | AP-12 |
| #/business | E-06 |
| #/invoices | E-06 |
| #/books | P-16 |
| #/bank | P-04 |
| #/inventory | E-06 |
| #/payroll | E-06 |
| #/bizreports | E-06 |
| #/bizbooks | E-49 |
| #/bizbank | E-51 |
| #/bizinvest | E-52 |
| #/bizpending | E-50 |
| #/halal | S-18 |
| #/luach | N-03 |
| #/admin | SEC-18 |
| #/admin-users | SEC-14, SEC-24 |
| #/admin-admins | SEC-14 |
| #/admin-support | SEC-18 |
| #/admin-brokerage | T-28 |
| #/admin-email | E-45, E-46, E-47 |
| #/admin-comms | SEC-18 |
| #/admin-phone | A-16 |
| #/admin-phoneaccts | A-16 |
| #/admin-money | SEC-17 |
| #/admin-prices | SEC-17 |
| #/admin-sponsored | N-01 |
| #/admin-upgrades | E-02 |
| #/admin-readme | D-06 |
| #/admin-seo | SEC-18 |
| #/admin-sections | SEC-22, SEC-25 |
| #/admin-strategies | SO-10 |
| #/admin-trust | SEC-10 |
| #/admin-agents | A-18 |
| #/admin-ai | A-19 |
| #/admin-aichat | A-01 |
| #/admin-routing | E-08 |
| #/admin-giving | GIVE-01 |
| #/admin-keys | SEC-02 |
| #/admin-security | SEC-01, SEC-27 |
| #/admin-data | SEC-16, T-01 |
| #/admin-hosting | SEC-09 |
| #/admin-database | SEC-07 |
| #/admin-setup | SEC-17 |
| #/admin-analytics | SEC-17 |
| #/admin-alpaca | T-14 |
| #/admin-business | E-02 |

| Page file (public/pages/) | Rows |
| --- | --- |
| addons.js | AP-12 |
| admin-main.js | SEC-18 |
| billing.js | SEC-17 |
| labs.js | AT-02, AT-04, AT-12 |
| inbox.js | AL-15 |
| schedule.js | AT-15, AL-01, A-16, AP-01, SEC-17 |
| settings.js | AP-12 |
| taxes.js | P-11 |
| admin-ops.js | SEC-10 |
| brokerage-admin.js | T-28 |
| creators-admin.js | E-33 |
| aichat.js | A-01 |
| aitools.js | A-15 |
| aitrade.js | A-04 |
| altlive.js | P-04 |
| alts.js | P-04 |
| analytics-admin.js | SEC-17 |
| assetprofile.js | ASSET-01 |
| analytics.js | P-03 |
| bell.js | AL-01 |
| brokerbar.js | T-54 |
| execquality.js | E-08 |
| brokers.js | T-14 |
| addbroker.js | T-57 |
| broker-fit.js | T-57 |
| build.js | AT-01 |
| optbuild.js | E-41 |
| optchain.js | E-41 |
| optvol.js | E-41 |
| watchlists.js | E-42 |
| calendars.js | E-43 |
| newsfeed.js | E-43 |
| scan.js | E-40 |
| business.js | E-06 |
| bizbooks.js | E-49 |
| bizbank.js | E-51 |
| bizinvest.js | E-52 |
| bizstats.js | E-53 |
| bizqbo.js | E-54 |
| bizchecks.js | E-55 |
| bizpending.js | E-50 |
| chatmd.js | A-01 |
| clock.js | N-03 |
| combined.js | P-01 |
| commands.js | T-16 |
| hotkeys.js | T-16 |
| conditional.js | T-61 |
| walk.js | T-59 |
| linked.js | T-58 |
| ladder.js | T-16 |
| chartsync.js | T-04, T-05 |
| treemap.js | S-19 |
| comms.js | SEC-18 |
| extras.js | J-06 |
| giving-admin.js | GIVE-01 |
| glossary.js | AC-04 |
| divscan.js | S-13 |
| divreceived.js | P-20 |
| regime.js | REGIME-01 |
| momentum.js | MOMO-01 |
| congress.js | I-03 |
| daytrader.js | J-13 |
| levtrio.js | LEV-08 |
| growth.js | S-14 |
| guides-more.js | AC-02 |
| guides.js | AC-01 |
| insiders.js | I-04, S-11 |
| categories.js | F-11 |
| earn.js | AC-13 |
| instruments.js | M-04 |
| invest.js | M-04 |
| luach.js | N-03 |
| firms.js | P-22 |
| money.js | P-04 |
| marketreplay.js | T-17, J-11 |
| ofilab.js | AC-10 |
| speedlab.js | AC-10 |
| optionsdesk.js | O-01 |
| optionslab.js | O-06 |
| orderdesk.js | T-09 |
| owner.js | SEC-18 |
| pairs.js | AT-02 |
| playbooks.js | AT-01 |
| breakout.js | MB-01 |
| levorb.js | LEV-01 |
| aimanager.js | T-64 |
| highdiv.js | T-43 |
| sections.js | SEC-22 |
| accountcheck.js | SEC-24 |
| admin-ask.js | SEC-27 |
| pnlwhy.js | A-03 |
| profile.js | SO-01 |
| mailcard.js | E-45, E-46 |
| mailchoices.js | E-45 |
| mailwrite.js | E-47 |
| push.js | AL-12, AP-02 |
| posbox.js | P-02 |
| protect.js | SEC-01 |
| retirement.js | P-12 |
| riskpages.js | P-07 |
| rules.js | AT-10 |
| search.js | F-14 |
| signals.js | AT-11 |
| simple.js | AC-01 |
| snap.js | T-44 |
| confirm-email.js | SEC-29 |
| debitcard.js | P-23 |
| allbrokers.js | T-45 |
| orderplan.js | T-46 |
| social.js | SO-06 |
| sp500.js | P-15 |
| sponsored.js | N-01 |
| start.js | AC-01 |
| stock.js | F-01 |
| strategies.js | AT-04 |
| studio.js | A-01 |
| tools.js | AT-09 |
| tradetools.js | J-05 |
| brackets.js | T-26 |
| staging.js | T-27 |
| posactions.js | T-20 |
| posgroup.js | T-21 |
| estimate-ui.js | P-18 |
| tape.js | T-08 |
| trading.js | T-08, T-09, T-18, T-20 |
| trust-admin.js | SEC-10 |
| voice-admin.js | A-16 |
| wealth.js | P-15 |
| when.js | AT-15 |
| workspace.js | T-15, AP-07 |
