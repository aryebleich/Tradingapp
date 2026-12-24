# Brightolio against Robinhood, Webull and Public (2026-12-24, Claude)

The owner's goal: make Brightolio one of the best trading apps on the market, competing with Robinhood, Webull and Public. This note covers the three steps the owner asked for: (1) what the leaders do well and where users complain, (2) Brightolio's biggest gaps, (3) the gaps ranked by what grows users and revenue fastest. The ranked list is the queue in AI_HANDOFF.md (rows ERR-01, MOBILE-30 to MOBILE-35, PERF-05).

**Scope (owner, 2026-12-24):** this session works on the Android app only; the website is another Claude Code session's work. Every row below is about the app; where a website change would help, it is written as a note for that session.

The sources are public reviews and news from 2026, listed at the end. Several of the competitors' features were announced as "coming soon", and reviews disagree on some numbers, so treat the details as approximate.

## 1. What the leaders do

| | Robinhood | Webull | Public |
| --- | --- | --- | --- |
| Why people pick it | The simplest design; first to new products | Charting, many order types, paper trading, a strong free mobile app | A clean design, AI built in, high-yield cash |
| AI | Robinhood Agents (announced 2026-09): research, strategies and trading from a separate sandbox account, with trade approval on by default; "Loops" run a standing strategy | AI summaries; less central | Agents (plain language → a workflow the member approves before it runs), Generated Assets (AI-built custom indexes, a paid add-on), Alpha (chat about market data), earnings summaries, market briefings; every AI answer disclaimed as not advice |
| Speed and devices | A new engine meant to halve load times; layouts for foldables and tablets | A good mobile app; the desktop app for many charts | Smooth, simple app |
| New products | Weekend stock trading, longer options hours, perpetual futures, live earnings calls with trading, social posts with charts and P&L | Crypto in the main app, extended hours | Bonds, treasuries, high-yield cash |

**Where users complain**

- Robinhood: outages at busy moments, little explanation during them, account restrictions, slow support.
- Webull: slow or automated-only support, account holds and withdrawals, a busy screen for beginners, occasional slow fills.
- All three: support that is hard to reach, fees and payment for order flow that are hard to see.

**What this means for Brightolio**: the leaders win on a simple first screen, AI with approval steps and clear "not advice" labels, speed, and trust. Users leave over outages without explanation, support, and surprise restrictions. Brightolio can win on clear explanations, a public status page, plain fees (it is software; the broker's fees are shown as the broker's), and AI that shows its evidence.

## 2. Brightolio today

Brightolio's website already has most of what the three offer, and more: AI picks with evidence, an AI assistant, bots and agents with approval queues, paper trading by default, options tools, taxes, a status page, step-up sign-in, an audit log and Admin switches for every money feature. The gaps are in **reach and polish**:

1. **The Android app shows only part of it natively.** About 35 of the website's 109 pages have native screens (version 4.16); the other 74 open the website page inside the app. Robinhood, Webull and Public are fully native. The most-used missing pages are Get started and Learning, the AI daily insights (morning picks, weekly brief, portfolio insights), bots and AI agents, Invite and earn, Earnings, and Portfolios.
2. **No error monitoring from users' devices.** The server has /healthz, the status page and live-site checks, but a crash on a member's phone was never reported. (The same is true of browsers: a note for the website session.) That breaks the owner's "error monitoring, no broken releases" standard and hides the problems users complain about elsewhere.
3. **First-time investors.** The website's Get started page exists, but the app opens straight to a full home screen. Robinhood and Public win beginners with a short first-run guide.
4. **Speed is measured on the server, not in the app.** PERF-00 to PERF-03 measured the server. There is no check that the app starts and opens its main screens in under 1 second.
5. **AI agents with approvals in the app.** Brightolio has agents and an approval queue on the website, which is what Robinhood and Public just announced. In the app it is a website page.
6. **Positions round two.** Close all, close later, and add cash evenly / trim all / equalize are on the website only.

**Not gaps to chase now**: perpetual futures, weekend trading and high-yield cash are broker products (BRK-01: shown only when a connected broker offers them, behind an Admin switch). Social posts with P&L need legal review (SO-11).

**An owner question, not a task**: plans and billing in the Android app. Google Play requires its own billing for digital subscriptions bought inside the app, with exceptions that depend on the country. Until the owner chooses, the app keeps opening the website page for plans, and nothing in the app takes payment (OWN-16).

## 3. The order of work

Ranked by how fast each grows users or revenue, with reliability first because everything else depends on it:

| Rank | Row | What | Why it grows users or revenue |
| --- | --- | --- | --- |
| 1 | ERR-01 | Crash reports from the Android app, grouped, readable by the owner in the app (Account → App errors) | Find and fix what breaks for members before they leave; the owner's reliability standard |
| 2 | MOBILE-30 | Get started and Learning center native in the app: a short first-run guide for new investors | Activation: first-time investors are the largest group Robinhood and Public win |
| 3 | MOBILE-31 | AI insights native: today's AI picks with their evidence, the weekly brief, portfolio insights; every one labelled information, not advice | Daily reasons to open the app; the paid AI tiers |
| 4 | MOBILE-32 | Bots and AI agents native, with approvals on by default and paper first | Parity with Robinhood Agents and Public Agents; the paid tiers |
| 5 | MOBILE-33 | Invite and earn native (behind its Admin switch) | Word of mouth is the cheapest growth channel |
| 6 | PERF-05 | An app speed check: cold start and the main screens under 1 second, measured in CI | The owner's speed standard; users leave slow apps |
| 7 | MOBILE-34 | Positions round two: Close all, Close later, add cash evenly / trim all / equalize | Keeps active traders in the app |
| 8 | MOBILE-35 | Earnings native (calendar, expected vs reported, the call summary) | A daily-use feature the leaders promote |

After these: Portfolios and automated portfolios, scheduled trades, tax autopilot and the other pages that still open the website.

Every money, live-trading and payment feature stays behind its Admin switch, off until the owner turns it on; AI output stays labelled as information, not advice; orders go through the server's checks.

## Sources

- [Robinhood newsroom: HOOD Summit 2026](https://robinhood.com/newsroom/hood-summit-2026/)
- [Crypto Briefing: Robinhood HOOD Summit 2026 features](https://cryptobriefing.com/robinhood-hood-summit-2026-new-features/)
- [TipRanks: Robinhood AI agents, predictions and 24/7 trading](https://www.tipranks.com/news/robinhood-expands-ai-agent-predictions-and-24-7-trading-tools-in-bold-end-to-2026)
- [Girls Rock Investing: Robinhood's two new features](https://girlsrockinvesting.com/2026/09/30/robinhood-commits-to-giving-traders-an-edge-with-2-new-features/)
- [StockBrokers.com: Webull review 2026](https://www.stockbrokers.com/review/webull)
- [Finder: Webull review 2026](https://www.finder.com/stock-trading/webull-trading)
- [NerdWallet: Public.com review 2026](https://www.nerdwallet.com/investing/reviews/public)
- [Fortunly: Public.com review 2026](https://fortunly.com/reviews/public-com-review/)
- [Investormint: Public.com review 2026](https://investormint.com/investing/public-com-review-2026)
- [Trustpilot: Webull reviews](https://www.trustpilot.com/review/webull.com)
- [Unstar: Robinhood vs Webull 2026](https://unstar.app/blog/stock-trading-app-reviews-robinhood-webull-fidelity-etrade-2026)
