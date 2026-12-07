# Trading-app technology trends (kept current)

Claude, 2026-12-03. Where retail trading apps are going, what Brightolio already has, and the gaps worth building. Updated by each scheduled run (owner request: keep up with the industry). Sources are trade press and company posts, which are often early or promotional, so each claim is a direction to check, not a fact to copy.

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

## 3. Tokenized stocks and real-world assets

**The trend:** tokenized equities on blockchains: Robinhood Chain (mainnet July 2026), Kraken xStocks, and about $3 billion distributed according to RWA.xyz in September 2026.

**Brightolio has:** an education page (#/invest/tokenized).

**Gap:**
- These are securities offered mostly outside the US, with legal limits on who may buy them.
- Research only, plus a switched-off feature if ever built (needs legal review). No row yet.

## 4. Type-to-act command bars (2027 interfaces)

**The trend:** pro terminals and the newer retail apps put one box in front of everything: type a ticker, a page or a plain instruction ("buy 10 AAPL") and act without menus. Keyboard-first tools spread from developer software into finance apps.

**Done (UX-02, 2026-12-04):** the Ctrl+K / "/" search is now a command bar (public/pages/commands.js): "buy 10 AAPL", "sell $500 TSLA", "sell all NVDA" open the ticket filled in (never sent: the review and confirm steps stay), plus "chart MSFT", "options SPY", "news AAPL", "dark mode", arrow keys and key hints.

**Done (HOTKEY-01, 2026-12-04):** configurable trading hotkeys (public/pages/hotkeys.js): Buy, Sell, Cancel all and Close all from the keyboard, off by default, paper first, real money only through the review and the step-up. "Go to portfolio" style navigation in the command bar.

**Live feedback, done (UX-02, 2026-12-04):** the live-UI conventions of current trading apps (public/fx.js): a price flash on every real tick, a ticker tape with a connection dot, count-up balances, skeleton loaders, sparklines and fill toasts.

**Done (CHART-01, 2026-12-07):** linked symbol, timeframe and crosshair across the 2- and 4-chart layouts, and drawings saved to the account. **Next:** more drawing tools (channels, text notes, measure, pitchfork; T-04), and saved multi-chart layouts by name.

**Done (LADDER-01, 2026-12-06):** the price ladder on both Trade pages. Stocks show the top of the book with the feed named (Alpaca has depth for crypto only); a click fills the ticket and never sends. **Next:** US stock depth needs a licensed Level II feed (OWN-06); then one-click order modify by dragging an open order on the ladder, paper first.

## 5. Already queued elsewhere

- **Passkeys:** TRUST-02.
- **Asset and company profiles:** ASSET-01, done.
- **Small-screen terminals:** DEV-CYD.

## Sources

- [CNBC: startups and brokers build AI agents to trade 24/7 (2026-07-28)](https://www.cnbc.com/2026/07/28/ai-agents-build-to-trade-24/7-the-future-of-wall-street.html)
- [Cryptonomist: Robinhood AI trading agents (2026-09-30)](https://en.cryptonomist.ch/2026/09/30/robinhood-ai-trading-agents/)
- [Invezz: Bluwhale AI agents for tokenized stock trading (2026-09-22)](https://invezz.com/news/2026/09/22/bluwhale-delivers-always-on-ai-agents-for-tokenized-stock-trading/)
- [Digital by Default: tokenized equities, 24/5 markets and AI](https://digitalbydefault.ai/blog/quiet-rewrite-of-retail-finance-tokenization-24-5-ai-agents-2026)
- [Analyse Trading: Robinhood, 24/7 markets](https://analyse-trading.com/en/blog/robinhoods-ai-trading-revolution-247-markets-and-the-future-of-retail-investing)
- [Codehypes: AI trading agents in 2026, how they work and the risks](https://codehypes.com/blog/ai-trading-agents-2026)
- [FRNT: AI trading agents and crypto infrastructure](https://frnt.substack.com/p/ai-trading-agents-and-crypto-infrastructure)
