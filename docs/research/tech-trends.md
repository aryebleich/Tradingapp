# Trading-app technology trends (kept current)

Claude, 2026-12-03; updated 2026-12-08 (RES-07, taken over from Codex). Where retail trading apps are going, what Brightolio already has, and the gaps worth building. Updated by each scheduled run (owner request: keep up with the industry). Sources are trade press and company posts, which are often early or promotional, so each claim is a direction to check, not a fact to copy.

## 1. AI agents that trade, with the member's approval

**The trend:**
- Brokers run in-app agents that answer questions, build strategies and place trades, often with an approve-each-trade mode. Robinhood reports more than 150,000 agentic trading accounts.
- Brokers also let outside agents connect to an account: the Robinhood Trading MCP, and Alpaca's official MCP servers.

**Brightolio has:**
- the AI assistant;
- AI bots and signals, with approve-each-trade;
- Agents & API (#/developers/agenthub), and paper trading by default.

**Done (TREND-01, 2026-12-03):** Brightolio was already an MCP server (src/ai/mcp.js, POST /mcp) with tokens that can be revoked and orders checked against each member's boundaries and approvals. TREND-01 added permissions per agent:
- read, practice orders (paper) and real money (live);
- new tokens get read and paper; real money is a separate, unticked choice and still goes through the boundaries, the plan and the approval step;
- an agent sees only the tools it may use, and a call without the permission is refused with the reason.

**Update 2026-12-08:**
- Interactive Brokers announced Autonomous Trading on 2026-10-21: a member's connected AI may send supported orders, but only inside a separate, funded partition of the account, with controls and disclosures.
- Robinhood's agentic trading (announced 2026-05-27) is still a beta, and the agent works only in its own dedicated account.
- Public.com offers an MCP server for stocks, ETFs, options, crypto and bonds. StockBrokers.com counts seven brokers with their own MCP servers in 2026, and notes that a trade-approval toggle for outside agents is off by default.
- **The pattern:** the industry is converging on a *walled-off allowance* for agents (their own money, their own limits), not just per-tool permissions. Brightolio has the permissions (TREND-01) but not the allowance; see TREND-03 below.

**Caution:** analysts note that most retail bots fail within months (overfitting, costs, changing markets). Every agent feature keeps the evidence line, the not-advice note and a paper default.

## 2. Longer trading hours (24/5, and weekends pending)

**The trend:**
- Brokers are moving toward about 24 hours a day, five days a week, through overnight venues.
- Robinhood has announced weekend trading in selected US stocks, pending regulatory review.
- Tokenized stocks trade 24/7 on some crypto venues.

**Brightolio has:** the market clock and session labels, and extended-hours orders on Alpaca.

**Done (TREND-02, 2026-12-03):**
- the shared calendar knows the overnight session (8 PM to 4 AM ET on nights before a trading day) and names every session (public/market-calendar.js `tradingSession`);
- the ticket shows the session, and outside regular hours the limit-only rule, the risk note and what a market order does;
- the server refuses a market order that asks to trade outside the regular session (a plain market order still waits for the open; crypto is not checked);
- paper limit orders fill overnight too, so members can practise 24/5.
- Still open: weekend trading (pending regulators) and a per-symbol list of what trades overnight at each broker.

**Update 2026-12-08:**
- The exchanges' own 23/5 sessions began on Sunday 2026-12-06: Nasdaq, NYSE Arca, Cboe EDGX, MEMX and 24X have conditional SEC approval, with an overnight session of 9 PM to 4 AM ET, Sunday to Thursday. Clearing (NSCC) has run 24/5 since late June 2026.
- Broker support is uneven: some brokers had day-one support, while others, Fidelity among them, said they would wait. Not every stock is in the overnight session.
- Weekend trading is still not approved: a broker-dealer announced plans on 2026-09-29, subject to SEC approval, and the SEC held a roundtable on 24-hour trading on 2026-09-17.
- Brightolio's 8 PM to 4 AM window matches the broker overnight venues (ATS). The exchange session starts at 9 PM, so the label stays "overnight session", and the per-symbol answer comes from the broker (TREND-04 below).

## 3. Tokenized stocks and real-world assets

**The trend:** tokenized equities on blockchains: Robinhood Chain (mainnet July 2026), Kraken xStocks, and about $3 billion distributed according to RWA.xyz in September 2026.

**Brightolio has:** an education page (#/invest/tokenized).

**Gap:**
- These are securities offered mostly outside the US, with legal limits on who may buy them.
- Research only, plus a switched-off feature if ever built (needs legal review). No row yet.

**Update 2026-12-08:** the SEC approved Nasdaq's rule to trade tokenized securities on 2026-03-18 (Russell 1000 stocks, major index ETFs and Treasuries). The token trades on the same order book with the same ticker and CUSIP, settles through a DTC pilot, and Nasdaq must give members 30 days' notice before a security trades in token form. Because a US tokenized share is the same security, Brightolio needs nothing new to show it; the education page gains this paragraph. Offshore tokenized stocks stay research only.

## 4. Type-to-act command bars (2027 interfaces)

**The trend:** pro terminals and the newer retail apps put one box in front of everything: type a ticker, a page or a plain instruction ("buy 10 AAPL") and act without menus. Keyboard-first tools spread from developer software into finance apps.

**Done (UX-02, 2026-12-04):** the Ctrl+K / "/" search is now a command bar (public/pages/commands.js): "buy 10 AAPL", "sell $500 TSLA", "sell all NVDA" open the ticket filled in (never sent: the review and confirm steps stay), plus "chart MSFT", "options SPY", "news AAPL", "dark mode", arrow keys and key hints.

**Done (HOTKEY-01, 2026-12-04):** configurable trading hotkeys (public/pages/hotkeys.js): Buy, Sell, Cancel all and Close all from the keyboard, off by default, paper first, real money only through the review and the step-up. "Go to portfolio" style navigation in the command bar.

**Live feedback, done (UX-02, 2026-12-04):** the live-UI conventions of current trading apps (public/fx.js): a price flash on every real tick, a ticker tape with a connection dot, count-up balances, skeleton loaders, sparklines and fill toasts.

**Done (CHART-01, 2026-12-07):** linked symbol, timeframe and crosshair across the 2- and 4-chart layouts, and drawings saved to the account. **Next:** more drawing tools (channels, text notes, measure, pitchfork; T-04), and saved multi-chart layouts by name.

**Done (LADDER-01, 2026-12-06):** the price ladder on both Trade pages. Stocks show the top of the book with the feed named (Alpaca has depth for crypto only); a click fills the ticket and never sends. **Next:** US stock depth needs a licensed Level II feed (OWN-06); then one-click order modify by dragging an open order on the ladder, paper first.

## 5. Event contracts (prediction markets) and new order types

**The trend:** event contracts are the year's main new product at retail brokers. Robinhood routes them to partner exchanges and reports them as a large revenue line; Interactive Brokers runs ForecastEx and routes Kalshi and CME contracts too; Webull (January 2026), Moomoo (June 2026) and tastytrade (2026-07-27) added them; Schwab does not offer them. Event-contract orders are limit-only. The UK treats financial prediction contracts as binary options.

**Brightolio:** not built and not queued to build. Sports and event contracts raise gambling-law and CFTC questions in many states, and they are a poor fit for "earn money honestly". Research only; if the owner ever wants it, it is a `legal` row behind its Admin switch (LEGAL_REVIEW.md).

No mainstream new order type for stocks appeared in the sources this round; the change is in hours (section 2), not order types.

## 6. Security incidents at brokers (2026)

- **IwaiCosmo Securities, Japan (October 2026):** unauthorized buy and sell orders in customer accounts. Reporting says customer passwords and passkeys played no part; the attackers reached internal systems and spoofed approvals for withdrawals. One source only, so treat details as provisional.
- **GMO hosted desktops, Japan (late October 2026):** trading logins saved in MetaTrader on hosted desktops were exposed, and accounts were traded. GMO is paying users and covering verified losses.

**What this means for Brightolio** (checked against docs/SECURITY_REQUIREMENTS.md):
- Strong sign-in is not enough if the server side can be spoofed: real-money orders and money moves already need a fresh step-up, and admin changes need the admin step-up and are audited. Keep it that way; never let a back-office path skip the step-up.
- Broker keys are stored encrypted on the server and never sent to the browser, so a stolen desktop session cannot copy them.
- Built as SEC-20 (push receipts, 2026-12-14): an email or push note to the member for every real-money order and every new agent token, so an unexpected trade is seen in minutes. Real emails stay off until the owner turns them on (OWN), so this would start as an in-app notice.

## 7. Build next (RES-07 decision)

1. **TREND-03, agent allowance (Claude).** Each agent token gets its own allowance: maximum order size, maximum spent per day, maximum open positions and an optional symbol list, with one "stop all agents" switch on the Agents page. Paper by default; the allowance is checked on the server before the member's boundaries and approvals, which stay. This is the walled-off partition IBKR and Robinhood use, built on TREND-01.
2. **TREND-04, overnight per symbol (Codex).** On the ticket and the stock page, say whether the symbol trades in the overnight session at the member's broker, using the broker's asset data where it says so and "check with your broker" where it doesn't; add the 2026-12-06 exchange 23/5 start to the session help. No order changes.

## 8. Already queued elsewhere

- **Passkeys:** TRUST-02.
- **Asset and company profiles:** ASSET-01, done.
- **Small-screen terminals:** DEV-CYD.

## 9. Update 2026-12-28

Read from search summaries of the press coverage, not from the companies' own pages, so details are provisional.

- **Screens made from a sentence.** Public opened a waitlist on 2026-12-15 for Public Pro: a workspace run by voice or text, where the member describes a tool (unusual volume, open-interest spikes) and gets a panel for it; also backtests, paper trading, options heatmaps and agents that follow the member's rules. Press notes that it doesn't yet explain how a generated tool calculates its numbers. Brightolio already has screening by sentence (A-15) and plain-English bots (AT-01). What is missing is a panel made from a sentence that stays on the member's desk and always shows its exact rule. Built as TREND-05 (2026-12-28).
- **Intraday margin, phase-in.** FINRA's new intraday margin standard replaced the pattern-day-trader rule on 2026-06-04; brokers have until 2027-10-20 to switch, so two brokers can treat the same day differently. A deficit is worked out from the worst point of the day. A member who makes a practice of paying late and misses the fifth business day can be frozen from adding to it for up to 90 days. Built as MARGIN-02 (2026-12-28): the intraday margin meter on the Day trading hub and the Margin center.
- **Automatic investing for free.** Firstrade announced commission-free recurring investments for January 2027. Brightolio has recurring investments.

- **Next for panels (2026-12-28):** panel alerts are built (TREND-06). Queued: a look back at what followed when a rule was met (TREND-07) and speaking a panel (TREND-08).

## Sources
- Added 2026-12-28 (search summaries):
  - [FinanceFeeds: Public's AI agents that build tools](https://financefeeds.com/public-takes-on-active-trading-platforms-with-ai-agents-that-build-tools-and-execute-strategies/)
  - [Finance Magnates: Public will let traders build their own desks](https://financemagnates.com/forex/public-will-let-traders-vibe-code-their-own-trading-desks)
  - [FINRA Regulatory Notice 26-10: intraday margin standards](https://www.finra.org/rules-guidance/notices/26-10)
  - [Federal Register, 2026-04-17: the approved rule text](https://www.federalregister.gov/documents/2026/04/17/2026-07485/self-regulatory-organizations-financial-industry-regulatory-authority-inc-notice-of-filing-of)
  - [FF News: Firstrade recurring investments](https://ffnews.com/news/firstrade-to-launch-no-fee-recurring-investment-on-mobile-app-in-january-2027-af801fe6)

- [CNBC: startups and brokers build AI agents to trade 24/7 (2026-07-28)](https://www.cnbc.com/2026/07/28/ai-agents-build-to-trade-24/7-the-future-of-wall-street.html)
- [Cryptonomist: Robinhood AI trading agents (2026-09-30)](https://en.cryptonomist.ch/2026/09/30/robinhood-ai-trading-agents/)
- [Invezz: Bluwhale AI agents for tokenized stock trading (2026-09-22)](https://invezz.com/news/2026/09/22/bluwhale-delivers-always-on-ai-agents-for-tokenized-stock-trading/)
- [Digital by Default: tokenized equities, 24/5 markets and AI](https://digitalbydefault.ai/blog/quiet-rewrite-of-retail-finance-tokenization-24-5-ai-agents-2026)
- [Analyse Trading: Robinhood, 24/7 markets](https://analyse-trading.com/en/blog/robinhoods-ai-trading-revolution-247-markets-and-the-future-of-retail-investing)
- [Codehypes: AI trading agents in 2026, how they work and the risks](https://codehypes.com/blog/ai-trading-agents-2026)
- [FRNT: AI trading agents and crypto infrastructure](https://frnt.substack.com/p/ai-trading-agents-and-crypto-infrastructure)
- Added 2026-12-08:
  - [StockBrokers.com: best brokers for agentic trading](https://www.stockbrokers.com/guides/ai-agent-brokers) (read 2026-12-08)
  - [Finance Magnates: AI trading agents, the next battleground for retail brokers](https://www.financemagnates.com/forex/ai-trading-agents-the-next-battleground-for-retail-brokers/) (read 2026-12-08)
  - [Social Life Magazine: what brokers now allow AI agents to do (2026)](https://sociallifemagazine.com/finance/ai-trading-agents-brokers/) (read 2026-12-08)
  - [WilmerHale: 23x5 trading comes to US exchanges (2026-09-29)](https://www.wilmerhale.com/en/insights/client-alerts/20260929-23x5-trading-comes-to-us-exchanges-what-firms-should-know-before-launch)
  - [Political.org: Nasdaq and NYSE Arca begin 23-hour, five-day trading (2026-12-06)](https://political.org/2026/12/06/nasdaq-and-nyse-arca-begin-23-hour-five-day-stock-trading-as-major-wall-street-firms-hold-back/)
  - [InvestmentNews: weekend equity trading is coming](https://www.investmentnews.com/equities/weekend-equity-trading-is-coming-what-advisors-need-to-know/268413) (read 2026-12-08)
  - [Nasdaq 8-K exhibit on 23/5 trading (2026)](https://www.sec.gov/Archives/edgar/data/0001120193/000119312526171829/d148002dex991.htm)
  - [CoinDesk: SEC approves Nasdaq tokenized securities trading (2026-03-18)](https://www.coindesk.com/policy/2026/03/18/sec-approves-nasdaq-s-move-to-allow-tokenized-securities-trading)
  - [Dechert: SEC interpretation on tokenized securities (2026-03)](https://www.dechert.com/knowledge/onpoint/2026/3/sec-issues-landmark-interpretation-on-the-application-of-federal.html)
  - [Nasdaq: equity token design](https://ir.nasdaq.com/news-releases/news-release-details/nasdaq-launch-equity-token-design-putting-issuers-center) (read 2026-12-08)
  - [BrokerChooser: IBKR prediction markets and event contracts](https://brokerchooser.com/broker-reviews/interactive-brokers-review/prediction-markets-and-event-contracts) (read 2026-12-08)
  - [DeFi Rate: Moomoo joins the brokerage push into prediction markets](https://defirate.com/news/moomoo-joins-retail-brokerage-push-into-prediction-markets/) (read 2026-12-08)
  - [The Epoch Times: cyberattack allowed unauthorized trades at a Japanese brokerage](https://www.theepochtimes.com/bright/new-type-of-cyberattack-allowed-unauthorized-trades-at-japanese-brokerage-no-user-info-required-6107858) (read 2026-12-08; single source)
  - [IntentDefend: GMO desktop cloud breach and FX account takeovers](https://intentdefend.com/blog/gmo-onamae-desktop-cloud-breach-fx-account-takeover) (read 2026-12-08)
- **Done since (2026-12-28):** alerts on panels (TREND-06), a year's look back at a panel's rule (TREND-07) and a Workspace of draggable panels with 26 chart types (WS-01). Next: WS-02, which puts the saved panels on the Workspace.
