# Brightolio AI handoff

The shared work board of **Claude**, **Codex (ChatGPT)** and **Grok**. Each assistant picks up exactly where the last one stopped. The rules are in [AGENTS.md](AGENTS.md).

**Read it from anywhere, including a web chat:**
- This board: https://raw.githubusercontent.com/aryebleich/Tradingapp/main/AI_HANDOFF.md
- The same in JSON: https://raw.githubusercontent.com/aryebleich/Tradingapp/main/ai/status.json
- The rules: https://raw.githubusercontent.com/aryebleich/Tradingapp/main/AGENTS.md

**About this file:**
- `ai/status.json` is generated from this file (`npm run ai:status`, and the AI status workflow after every push). Never edit it by hand.
- Both files are public: no secrets, emails, server addresses, account details or private plans. test/ai-status.test.js checks this.
- Keep the queue sorted: active, paused, ready by priority (1 is first), blocked, done this week. Older done rows and hand-offs go to [docs/archive/AI_HANDOFF-history.md](docs/archive/AI_HANDOFF-history.md).

<!-- open:start -->
## Unfinished tasks

Rebuilt by `npm run ai:status`. Start every session by continuing the first row: its branch and its note `ai/tasks/<ID>.md`, never from scratch, and write "taken over from <assistant>" in the hand-off.

| Task | Owner | State | Branch | Last update (UTC) | Next action |
| --- | --- | --- | --- | --- | --- |
| PRO-12 | Claude | ready | main | 2027-01-01 19:30 UTC | E-11: show the member's working orders and position on their price rows in public/pages/ladder.js, then let an order be dragged to a new price (PATCH /api/paper/orders/:id, with the review on real accounts). |
| MOBILE-37 | Claude | ready | main | 2027-01-01 17:47 UTC | E-10 in the app (263aead): the ticket starts with the member's saved size for each symbol (/api/prefs/orders sizes). |
| MOBILE-28 | Codex | ready | ai/task-mobile-28 | 2026-12-30 00:41 UTC | Claude or Grok: take MOBILE-28 from ai/task-mobile-28 |
| AIM-01 | Claude | blocked | main | 2027-01-01 19:10 UTC | Claude: after the switches are on, check the first trading day's decisions and fills in Admin → Security, and compare three companies' figures with their SEC filings. |
| FREEZE-03 | Claude | blocked | main | 2026-12-28 13:46 UTC | Owner: copy the "Fix first" line from Admin → Hosting → Last 7 days into Admin → AI team → Ask AI. |
| TEXT-01 | Claude | blocked | main | 2026-12-17 03:06 UTC | Owner: turn the text line on in Admin → Calls, texts & email once the deploy is green |
| DEVICE-01 | Claude | blocked | main | 2026-12-15 13:45 UTC | Owner: say when to build the #/terminal paper prototype. |
| DEV-CYD | Claude | blocked | ai/task-device | 2026-12-06 18:45 UTC | Owner: say when to merge ai/task-device (OWN-09); then Claude merges it, the owner runs docs/device/bench-test.md, and Claude starts OTA (part 6) |
<!-- open:end -->

## Current phase and bug list

**Two streams** (the owner's order, 2026-11-30): Brightolio development on main (row by row, Phase 1 below), and the device stream DEV-CYD on the branch ai/task-device (device/esp32-cyd/, docs/device/, and later the Admin flashing page). If both touch one file, the device stream stops and the Brightolio change goes first. Last update 2026-11-30 02:13 UTC.

**Phase 1: development** (the owner's order, 2026-11-30): build the development items below, ranked by value, visible progress first. Bugs are only fixed now when they block the feature being built; every other bug goes on the list below. Phase 2 (bug fixing by severity, then every page on desktop and mobile) starts once the development items are done or each is blocked and written up.

Development, ranked: ~~UX-01~~ (done 2026-11-30 01:59) · AITOOLS-01 · HOME-02 (P/E view and scanner first) · CHART-01 · AIP-01 · HOTKEY-01 · SCAN-02 · FUND-01 · FEAT-01 · FEAT-03.

| Bug | Severity | Where | What happens | Found |
| --- | --- | --- | --- | --- |
| B-01 | fixed | npm test | One full-suite run failed once (2026-11-29 18:57 UTC) and passed on the rerun with no change; the failing test wasn't captured. Most likely B-03: the result was cut off before it was written | Claude |
| B-04 | fixed | the AI loop | The loop named a task's branch only from its ID, so DEV-CYD (whose work is on ai/task-device) got a new ai/task-dev-cyd from a Codex run on 2026-11-30 11:39 (only a brief; left in place). Fixed: a row may name its branch in its text (scripts/ai-status.mjs branchFor) | Claude |
| B-03 | fixed | npm test | The number of tests changed between identical runs: --test-force-exit cut off the last results on a busy machine. Fixed in test/setup.js, guarded by test/runner.test.js (2026-12-24) | Claude |
| B-02 | low | the AI loop | Codex's loop runs hand rows back (QA-03, DATA-01, REV-02B) because GitHub won't let the workflows open pull requests; needs OWN-08, not code | Claude |
| B-05 | fixed | the top bar, admin view | It was 11 px too wide at 1280 px and up to 49 px at 1000 and 1200 px; it fits at every width now (2026-12-24) | Claude |

## Assistants

| Assistant | Task | State | Updated (UTC) | Last SHA | Next action | Reset (UTC) |
| --- | --- | --- | --- | --- | --- | --- |
| Claude | MOBILE-37 | active | 2027-01-01 17:47 | — | Android session (native app only): MOBILE-37. 4.51: saved orders in the ticket (PRO-12 in the app); next E-10 starting sizes in the app | — |
| Codex | PRO-12 | ready | P2 | Claude | — | 2027-01-01 19:30 | Owner request (2026-12-29), docs/PRO_SPEC.md. Advanced orders and execution analytics. Left: E-11, the price ladder (working orders and the position on their rows, dragging an order). Branch ai/task-pro-12 holds only a progress note. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| Grok | RES-03 | done | 2026-11-26 22:13 | a545db7 | Idle. FEAT-02 and FEAT-03 are ready from the research note. | — |

## Queue

Suggested assistant: Claude for big multi-file changes and careful reviews, Codex for focused coding tasks and tests, Grok for market, news and product research and second opinions. Anyone may take a ready row when the others are idle.

| ID | State | Priority | Suggested | Claimed by | Updated (UTC) | Task and done when |
| --- | --- | --- | --- | --- | --- | --- |
| PRO-12 | ready | P2 | Claude | — | 2027-01-01 17:28 | Owner request (2026-12-29), docs/PRO_SPEC.md. Advanced orders and execution analytics: E-07 to E-14, E-18, E-20, X-01, X-05, X-08, X-10, U-05. Compare each ID with the code first, bring what exists up to the spec, build what is missing, and set the status of each ID there. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| MOBILE-37 | ready | P1 | Claude | — | 2026-12-30 16:09 | Owner request (from another session, 2026-12-25): the app gets everything the website has, and web-view pages become native. Order: (1) Admin hub and Users, done in 4.24; (2) the top bar: beta badge (MOBILE-36), live/paper switch, "Choose what this shows" for the total, Owner view; footer links (Terms, Privacy, Risk Disclosure, Support) and the trading risk notice in Account; (3) How to earn, Accounts, Research & news, Stock & fund analyzer native; (4) Admin → Support inbox, Admins, Money & fees native; (5) the Messages and calls panel (texts and calls), without saving anyone's text history; (6) My business pages; (7) the rest of the ~70 website pages, most used first. Plans & billing stays the website's page until OWN-16 (Google Play billing rules). Done when every website menu item is in the app and the most used ones are native. |
| MOBILE-28 | ready | P1 | Claude | — | 2026-12-30 00:41 | Owner request ("Inspect app.brightolio.com, take all features that still don't exist and turn them on in the Android app"). Every section of the website's menu (NAV and HUBS in public/app.js) is listed in the app's All features catalog, grouped as on the website, opening the app's own screen when it has one and the website page inside the app otherwise; sections switched off in Admin (user.hide) stay hidden; a test fails when the website gains a section the app does not list. Then native screens for the most used missing pages, one per push (AI assistant, calendar and earnings, dividends). Done when the remaining most-used pages (Tax autopilot, Portfolios) open natively; catalog, AI assistant, calendar, dividends, taxes and bots are done. |
| MOBILE-34 | ready | P2 | Claude |  | 2026-12-24 22:17 | Positions round two in the app: Close all (with the website's confirmation), Close later (the website's scheduled close) and add cash evenly / trim all / equalize (POST /api/equalize/spread/preview and run, password step). Rank 7. Done when all three work on the paper account with confirmations. |
| MOBILE-35 | ready | P2 | Claude |  | 2026-12-24 22:17 | Earnings native in the app: the calendar, expected vs reported, and the call summary. Rank 8. Done when /app#/earnings opens natively. |
| MOBILE-26 | ready | P2 | Claude | — | — | Order lists in the Android app (STAGE-01's GET/POST /api/staging): add orders to a list from the ticket, review the list, then send it together through the same Review and Confirm step (the step-up check stays). Done when a list of two orders can be built, reviewed and sent on the practice account in the app. |
| MOBILE-27 | ready | P3 | Claude | — | — | Price-alert notifications in the Android app open the alert's stock (the notification's link goes through the app's link reader from MOBILE-24), and the Updates screen gets the website's mute choices (GET/PUT /api/inbox/prefs). Done when a tapped alert opens its stock and a muted kind stops showing. |
| PRO-13 | ready | P3 | Claude | — | 2026-12-29 02:53 | Owner request (2026-12-29), docs/PRO_SPEC.md. Scripting and automation: A-01 to A-07. Compare each ID with the code first, bring what exists up to the spec, build what is missing, and set the status of each ID there. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| PRO-14 | ready | P3 | Claude | — | 2026-12-29 02:53 | Owner request (2026-12-29), docs/PRO_SPEC.md. Options depth: O-18 to O-20. Compare each ID with the code first, bring what exists up to the spec, build what is missing, and set the status of each ID there. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| PRO-15 | ready | P3 | Claude | — | 2026-12-29 02:53 | Owner request (2026-12-29), docs/PRO_SPEC.md. Beginner mode and feature parity: U-03, U-10, MB-05, MB-10. Compare each ID with the code first, bring what exists up to the spec, build what is missing, and set the status of each ID there. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| PRO-16 | ready | P3 | Claude | — | 2026-12-29 02:53 | Owner request (2026-12-29), docs/PRO_SPEC.md. Licensed data features, built switched off: M-06 to M-10, S-05, S-07, S-08, S-17. Compare each ID with the code first, bring what exists up to the spec, build what is missing, and set the status of each ID there. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| TREND-08 | ready | P3 | Codex | — | 2026-12-28 18:53 | Speak a panel: a microphone button beside the sentence box on the Scanner, using the browser's own speech input, hidden where it is missing; the text is shown to edit first. Done when it works at 390 and 1280 px and nothing is sent without a tap. |
| MB-08 | ready | P3 | Codex | — | — | Yiddish for the momentum breakout page (#/breakout): titles, tabs, settings labels, the reality note and the journal lines, in the yi- dictionary files. Done when the page reads in Yiddish with no English left except symbols and numbers, and the i18n tests pass. |
| GOAL-01 | ready | P2 | Codex | — | 2026-12-28 23:46 | Item 42. Goals (home, education, retirement) tied to the S&P 500 plan, with the range of outcomes and no promised return. Done when a goal shows its monthly amount and range. |
| AIM-01 | blocked | P1 | Claude | Claude | 2027-01-01 19:10 | Owner request (2027-01-01): the AI Portfolio Manager, simulated money and real money (AIM-02), on main with both switches off. Done when the owner turned the switches on (OWN-24) and the first trading day was checked |
| FREEZE-03 | blocked | P2 | Claude | Claude | 2026-12-28 13:46 | From FREEZE-02: from 2026-12-28, read Admin → Hosting "Last 7 days" (or GET /api/client-perf/admin → week) and fix its "Fix first" page or route. Done when that page has no stuck loads in the next week. The server side is done (2026-12-28): the ticket price and the market lists no longer wait for a stalled source. What is left needs the week's figures, which only an admin can see: Owner: copy the "Fix first" line from Admin → Hosting → Last 7 days into Admin → AI team → Ask AI. |
| TEXT-01 | blocked | 1 | Claude | Claude | 2026-12-17 03:06 | Stock texting on Brightolio's Telnyx number (SMS_FROM_NUMBER in Admin → Keys): members on a verified phone get the hotline commands (quotes, watchlist, alerts, balance, positions, orders, paper orders) by text, with STOP and HELP; orders stay on paper behind the legal gate liveByText (L-TXT1); the line is off until the owner turns it on in Admin → Calls, texts & email. Merged to main on the owner's yes (2026-12-17). Done when deployed green and the owner turns the line on. |
| DEVICE-01 | blocked | 9 | Grok | Claude | 2026-12-15 13:45 | Owner item 2. Trading device (card and payment hardware, money transmission; behind an off-by-default switch): a research note in docs/research/ with a hardware and compliance plan for a single-app terminal (fingerprint and face approval of trades, tap or swipe a debit card to fund the brokerage cash, background AI), then a software prototype in paper mode only, behind an Admin switch. Nothing live. Done when the research note and the paper prototype (off by default) are in. |
| DEV-CYD | blocked | 2 | Claude | Claude | 2026-12-06 18:45 | Device stream (branch ai/task-device; the owner's ESP32-2432S028R "Cheap Yellow Display", blank). Part 1 research (docs/device/board-research.md), Part 2 bring-up firmware in device/esp32-cyd/ (blink test, touch test with calibration, then the minimum app: paper portfolio value, 5-symbol watchlist, paper "Buy 1 share" with a confirm step), Part 3 Admin → Devices → Flash (Web Serial and esptool-js, SHA-256 before and after, a firmware registry with stable and beta, Recover, audit log, a revocable token per device, OTA later), Part 4 device routes (register, watchlist prices, paper trade through src/trading/risk.js, token and rate limit). Paper only. Done when the owner's bench test (docs/device/bench-test.md) passes each step and the flashing page writes and verifies a build. |
| ASSIST-02 | later | P3 | Claude | — | 2026-12-27 22:36 | The owner said to skip it (2026-12-27, in the Claude chat): no Alpaca Assist browser screen in the Android app. Not to be started unless the owner asks again. docs/ASSIST.md stays as the design. |
| DEV-BIO | later | 20 | Claude | — | — | Fingerprint and face approval of trades on a device: needs a board with that hardware (the CYD has neither) and a legal review of biometric data. Research only until both. Done when the research note names the hardware and the legal review is written. |
| DEV-CARD | later | 20 | Claude | — | — | Tap or swipe a debit card to fund the brokerage cash: needs a certified card reader, a payment processor and a legal review (money transmission, PCI DSS). Nothing built until then. Done when the research note and the legal review are written. |
| REPLAY-01 | later | 40 | Claude | — | — | Phase 3 (registry T-17, AT-05). Market replay: a past session bar by bar on the chart with paper orders. Done when a replayed session can be traded on paper in the e2e tests. See docs/FEATURE_REGISTRY.md. |
| SOC-01 | later | 41 | Codex | — | — | Phase 4 (registry SO-12). Monthly paper-trading competitions ranked by plan-keeping and risk control, not profit (owner, item 40), no money prizes until reviewed. Done when a contest can be joined and ranked in tests. See docs/FEATURE_REGISTRY.md. |
| ACAD-01 | later | 42 | Claude | — | — | Phase 4 (registry AC-01 to AC-07). Structured courses with lessons in order, quizzes and progress, built on the learning center. Done when one full course is live with tests. See docs/FEATURE_REGISTRY.md. |
| ENT-01 | later | 43 | Claude | — | — | Phase 5 (registry E-04, E-13, E-17). Teams: shared workspaces, custom roles and single sign-on for the Institutional plan. Done when a two-person team shares a watchlist in tests. See docs/FEATURE_REGISTRY.md. |
| MKT-01 | later | 44 | Claude | — | — | Phase 4 (registry MK-01, MK-11, MK-12). Paid indicator listings (no trade ideas, so no legal gate) with verified-purchase reviews and creator payouts in Stripe test mode. Done when a listing can be bought in test mode. See docs/FEATURE_REGISTRY.md. |
| NATIVE-01 | later | 45 | Claude | — | — | Later (registry AP-02 to AP-04, DECISIONS.md MP-6). A native iPhone app or a desktop wrapper, only if the installable web app (APP-02) falls short. Done when the reasons and the choice are in DECISIONS.md. See docs/FEATURE_REGISTRY.md. |
| VIEW-01 | later | 46 | Claude | — | — | Item 43. A read-only view for a spouse, accountant or adviser: accounts and tax reports, no trading, an expiry date and one-tap removal. Security review first. Done when a viewer can read but every write is refused in tests. |
| INTRA-01 | later | 47 | Claude | — | — | Item 20. 1- and 5-minute backtests for the leveraged ETF day strategies; depends on how much minute history the data plan gives. Done when the trio has a tested minute-bar backtest. |
| QUIZ-01 | later | 49 | Claude | — | — | Item 50. A risk-comfort quiz that explains what fits which risk level. Naming strategies for a person is advice, so it stays behind a legal gate. Done when the quiz explains without recommending. |
| JRNL-01 | later | 50 | Codex | — | — | Item 8. Screenshots on journal entries: size limits, image checks and private storage. Done when a screenshot can be added and removed privately. |
| DEV-01 | later | 9 | Codex | — | — | Developer API as a paid tier: usage metering per key, per-plan limits, and an OpenAPI file. Done when limits are enforced in tests and the docs page shows them. |
| AI-02 | later | 14 | Claude | — | — | AI work queue (AIADMIN-4 and SEVEN-6, built once): ai-queue.yml and an Admin page to list, add, cancel and prioritise queued AI tasks. Done when the Work status buttons use it. |
| AI-03 | later | 15 | Codex | — | — | GitHub Actions in Admin (was AIADMIN-5): recent runs, start the read-only workflows, and status, logs and health tools in the chat. Done when tested with a mocked GitHub API. |
| QA-01 | later | 16 | Codex | — | — | Readability checks everywhere (was SEVEN-7): reading level and jargon on every page's copy, with fixes. Done when a test fails on new hard copy. |
| TICK-01 | later | 19 | Claude | — | — | The tick engine (Part B): a design note in DECISIONS.md first, reviewed by Grok for market realism, then the build. Done when the design is agreed and the first slice is tested. |
| CHAT-04 | later | 20 | Codex | — | — | A live check of the Codex activity stream in Admin → AI chat, with one short test message. Done when the result is written here (no message text in logs). |
| PARTA-1 | later | 21 | Claude | — | — | Part A items A1, A3, A4, A7 and A8 (definitions in DECISIONS.md and CHANGELOG_AI.md). Done when each one is a commit. |
| TAX-27 | done | P1 | Claude | Claude | 2027-01-01 13:47 | The official 2027 tax brackets, capital gains limits, payroll wage cap, retirement limits and loan limit, and tests that broke on January 1. Done when every 2027 figure is the official one and npm test passes in the new year. |
| MEMBER-01 | done | P1 | Claude | Claude | 2026-12-31 19:43 | Fixes from a member's view: credits follow the plan, the home page survives a failed download, one wording on Phone & text with the number hidden until the owner ticks "10DLC is approved". On main with the owner's yes. Done when it is on main |
| POSCL-01 | done | P1 | Claude | Claude | 2026-12-31 19:43 | A position closed by a schedule, a bot or a text leaves the list at once, and a scheduled close tries again when the broker didn't answer. On main with the owner's yes. Done when it is on main |
| LETF-02 | done | P2 | Claude | Claude | 2026-12-31 19:30 | 50 more leveraged ETFs on the Market overview card, in pages of 20, behind the switch "More leveraged ETFs (LETF-02)". On main, and on for members since 2026-12-31 20:10 with the owner's yes. Done when it is on main |
| SNAP-03 | done | P1 | Claude | Claude | 2026-12-31 18:55 | A broker linked through SnapTrade (E*TRADE) came back but its accounts never showed. On main with the owner's yes (2026-12-31). The owner links E*TRADE again | — |
| PLAY-03 | done | P1 | Claude | Claude | 2026-12-31 18:10 | Google Play payments, server side (OWN-23, docs/PLAY_BILLING.md), with signed real-time notifications, one free trial per person and the key as a file. Done when it is on main with the switch off |
| WS-02 | done | P1 | Claude | Claude | 2026-12-30 13:43 | Workspace round two: the member's saved panels (TREND-05) as a Workspace panel, their open orders and average entry price as lines on the Workspace charts, and sharing a board as a link that copies only its layout (no notes, no accounts). Lines only show; nothing is sent from a chart. Done when all three work at 390 and 1280 px with tests. |
| SUP-02 | done | P2 | Claude | — | 2026-12-30 13:39 | Owner yes (2026-12-30): each contact message keeps the kind of device and the page it came from (path only), shown in Admin → Support inbox, and the form says so. Done when a new message shows both. |
| LOOP-03 | done | P2 | Claude | — | 2026-12-30 13:39 | Owner yes (2026-12-30): the hourly AI loop starts nothing on the owner's rest days, or so late that it would run into one. Done when scripts/ai-loop.mjs resting is asked before each pick and review. |
| BOOKS-05 | done | P1 | Claude | — | 2026-12-30 02:06 | Owner request (2026-12-30): their full brokerage bookkeeping list, compared line by line with what is live, and the gaps built: documents on transactions, approval, settlement and confirmation checks, account comparison, missing cost, holding-period view, corporate action help, sharing and record keeping. Done when every line is live, or named with what it waits for. |
| BOOKS-02 | done | P1 | Claude | — | 2026-12-30 01:45 | Owner request (2026-12-30). Brightolio's own bookkeeping, part 1 (core), on Business Books: bank link through Plaid (off until its key and switch are on) and CSV import, business or personal per transaction with payee rules, matching with entered expenses, duplicates, statement check, recurring expenses, tax-year summary, Excel and CSV, receipts, log, accountant access with roles. QuickBooks stays export only. Done when all of it works at 390 and 1280 px with tests. |
| BOOKS-03 | done | P1 | Claude | — | 2026-12-30 01:45 | Owner request (2026-12-30), part 2 (brokerage accounting), after BOOKS-02: broker accounts with cash and securities, deposits, withdrawals, transfers, fees and statements; trades with commissions, options, shorts, margin interest and currencies; corporate actions; tax lots (FIFO, LIFO, chosen shares), wash sales, 1099 checks, estimated tax; gain, dividend, fee, holdings, balance sheet, cash flow and household reports. Compare with src/wealth/tax.js, books.js and exports.js first. Done when each item works with tests or waits for a named provider. |
| QBO-02 | done | P1 | Claude | — | 2026-12-30 02:00 | Owner request (2026-12-30): their Alpaca account into their own QuickBooks once a day (realized gains, dividends, interest, fees, today's value), practice mode first, off by default, plus the QuickBooks webhook and one sign-in address for both kinds of connection. Done when it runs against a stand-in for QuickBooks with tests, never adds twice, and the page works at 390 and 1280 px. |
| BOOKS-04 | done | P2 | Claude | — | 2026-12-30 01:45 | Owner request (2026-12-30), part 3 (analytics), after BOOKS-03: allocation, benchmarks, time- and money-weighted returns, volatility, beta, Sharpe, drawdown, correlation, exposure, concentration alerts, rebalancing, goals, what-if, dashboards, budgets and KPIs over all books accounts. Reuse the pages that exist; paid data stays behind an Admin switch, off. Done when each item works with tests or waits for a named provider. |
| PRO-11 | done | P2 | Claude | — | 2026-12-30 00:05 | Owner request (2026-12-29), docs/PRO_SPEC.md. Advanced charts: C-03 to C-05, C-09, C-10, C-15 to C-17, C-19, C-20, CH-08 to CH-10. Compare each ID with the code first, bring what exists up to the spec, build what is missing, and set the status of each ID there. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| BROK-03 | done | P1 | Claude | — | 2026-12-30 19:09 | Owner request (2026-12-30): setup help for each SnapTrade broker, behind "Broker setup notes (SnapTrade)" (off, admins only). Done when badges, "Before you connect", "Having trouble?", the fallback and "May have problems" show for admins, with tests of the link rule; the owner approved it for members on 2026-12-30 | — |
| BROK-02 | done | P1 | Claude | — | 2026-12-29 22:42 | Owner request (2026-12-29): a better flow to add a broker, on top of Brokers, and a path to choose one with exact steps to open an account (Fidelity and others) and link it. Done when a member can search or be guided to a broker, sees what to prepare, how to open it, how to link it and how to end the access, with sources and the date checked; at 360 px, with tests | — |
| QBO-01 | done | P1 | Claude | — | 2026-12-29 20:44 | Owner request (2026-12-29): the owner's own QuickBooks by text and picture message on the existing Vonage number: receipt photo, free text reading on the server, a one-time code before each save, commands, a Pending receipts page. Done when the five test cases pass (good photo, blurry photo, duplicate, wrong sender, expired code) and real QuickBooks stays off until the owner turns it on | — |
| BOOKS-01 | done | P1 | Claude | — | 2026-12-29 20:23 | Owner request (2026-12-29): the owner-only Business Books page. Done when monthly Stripe sales, refunds, fees and payouts, expenses with receipts, owner contributions, profit and loss and the QuickBooks CSV work, totals match Stripe, and the server refuses everyone else | — |
| LINK-01 | done | P1 | Claude | — | 2026-12-29 19:39 | Owner request (2026-12-29, "Integrate sections as needed"): shortcuts inside Charts and Options, and links between chart, ticket, option chain, strategy builder, orders and positions, without a longer menu. Done when each of those pages leads to the next step for the same symbol, at 360 px too; with tests | — |
| PAY-05 | done | P1 | Claude | — | 2026-12-29 19:12 | Owner request (2026-12-29): members pay on Brightolio, not on a page of Stripe's. Plan, credit packs and bank payments open Stripe's own payment form inside the page. Done when no member payment leaves the site, card numbers only reach Stripe's fields, 3D Secure and receipts work, it stays behind the live-payments switch, and it is live with tests | — |
| PAY-06 | done | P1 | Claude | — | 2026-12-29 19:12 | Owner request (2026-12-29, "1"): members manage their own billing in the app: change the card, switch plan, see and download invoices, cancel or resume. Done when each works under Plans & billing with a clear confirmation, Stripe's own portal is only a fallback, and it is live with tests | — |
| EXEC-03 | done | P1 | Claude | — | 2026-12-29 18:33 | Owner request (2026-12-29): the tick on the limit order notice is optional, and sending orders is quicker and more professional. Done when no price notice needs a tick, a notice can be hidden and shown again, one-tap orders exist for practice money and are off at first, orders can be saved, and a quick ticket opens from lists; with tests | — |
| POS-08 | done | P1 | Claude | Claude | 2026-12-29 19:25 | Owner request (2026-12-29): closed positions leave the positions list right away, no matter how they are closed. Done when every list on the site drops a closed position within seconds, also after a stop, a bot or the broker's own app. |
| POS-07 | done | P1 | Claude | — | 2026-12-29 18:33 | Owner request (2026-12-29): a better name for "Combined" in Positions settings, and a more professional panel. Done when the option is called Single list and the panel has grouped sections, a sort order, profit and loss as dollars or percent, a first list, and a reset; with tests | — |
| BROK-01 | done | P1 | Claude | — | 2026-12-29 17:49 | Owner request (2026-12-29): brokers as an own section, always shown, more professional, and tied into Positions, Orders, Trade and Net Worth. Done when each broker has a card with its state, what it supports, balance and sync time; a default account can be picked; Positions and Orders filter by broker; and it is live with tests | — |
| NAV-03 | done | P2 | Claude | — | 2026-12-29 17:49 | Owner request (2026-12-29): the All my money section is now called Net Worth. Done when the menu, page, links, search and the Android list say so, and it is live | — |
| NAV-02 | done | P1 | Claude | — | 2026-12-29 17:35 | Owner request (2026-12-29): Charts and Options in a better place in the menu, because they have no sub-sections. Done when the single pages stand together at the top and only groups follow, with a browser step, and it is live | — |
| MAIL-02 | done | P1 | Claude | — | 2026-12-29 16:27 | Owner request (2026-12-29): manage email and send it from Admin. Admin → Email: write to one person or a group with a preview and the number of people, templates, sent emails with their state, one member's email. Done when group news goes only to members who asked, nothing goes out without a preview, and it is live with tests | — |
| NAV-01 | done | P1 | Claude | — | 2026-12-29 16:27 | Owner request (2026-12-29): Trade, Positions and Workspace always shown in the menu and the bar on phones; How to earn moved into the Account group. Done when both hold on phone and desktop, with a browser step, and it is live | — |
| MAIL-01 | done | P1 | Claude | — | 2026-12-29 16:00 | Owner request (2026-12-29): get every benefit of the Resend email service. Branded emails, member choices with one-click unsubscribe, delivery reports and bounced addresses in Admin, sign-in and security notices, receipts, order emails, portfolio summary, and news to members who ask (new kinds behind Admin switches, off). Done when each works on a mock Resend, with tests, and is live | — |
| PRO-10 | done | P2 | Claude | — | 2026-12-29 14:00 | Owner request (2026-12-29), docs/PRO_SPEC.md. Research calendars and news: M-01 to M-05, free or delayed sources first. Compare each ID with the code first, bring what exists up to the spec, build what is missing, and set the status of each ID there. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| PRO-09 | done | P2 | Claude | — | 2026-12-29 13:16 | Owner request (2026-12-29), docs/PRO_SPEC.md. Watchlists, workspace and sync: A-08 to A-10, U-07, U-08, P-06, MB-07, MB-09. Compare each ID with the code first, bring what exists up to the spec, build what is missing, and set the status of each ID there. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| PRO-08 | done | P2 | Claude | — | 2026-12-29 11:17 | Owner request (2026-12-29), docs/PRO_SPEC.md. Options core: O-01 to O-17, P-09, X-03, MB-04. Compare each ID with the code first, bring what exists up to the spec, build what is missing, and set the status of each ID there. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| PRO-07 | done | P2 | Claude | — | 2026-12-29 09:22 | Owner request (2026-12-29), docs/PRO_SPEC.md. Scanner engine: S-01 to S-04, S-06, S-09 to S-16, S-18 to S-20. Compare each ID with the code first, bring what exists up to the spec, build what is missing, and set the status of each ID there. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| PRO-06 | done | P2 | Claude | Claude | 2026-12-29 08:15 | Owner request (2026-12-29), docs/PRO_SPEC.md. Mobile pass on the website: MB-01, MB-02, MB-03, MB-06, MB-08 (the spec's IDs, not this board's). Compare each ID with the code first, bring what exists up to the spec, build what is missing, and set the status of each ID there. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| PRO-05 | done | P1 | Claude | Claude | 2026-12-29 06:07 | Owner request (2026-12-29), docs/PRO_SPEC.md. Order basics on paper: E-01 to E-06, E-15 to E-17, E-19, X-02, X-04, X-06, X-07, X-09, P-07, P-08. Compare each ID with the code first, bring what exists up to the spec, build what is missing, and set the status of each ID there. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| PRO-04 | done | P1 | Claude | Claude | 2026-12-29 04:52 | Owner request (2026-12-29), docs/PRO_SPEC.md. Chart core: C-01, C-02, C-06 to C-08, C-11 to C-14, C-18, CH-01 to CH-07, P-04. Compare each ID with the code first, bring what exists up to the spec, build what is missing, and set the status of each ID there. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| PRO-03 | done | P1 | Claude | Claude | 2026-12-29 04:11 | Owner request (2026-12-29), docs/PRO_SPEC.md. Design system and navigation: U-01, U-02, U-04, U-06, U-09. Compare each ID with the code first, bring what exists up to the spec, build what is missing, and set the status of each ID there. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| PRO-02 | done | P1 | Claude | Claude | 2026-12-29 03:45 | Owner request (2026-12-29), docs/PRO_SPEC.md. Speed foundations: P-01, P-02, P-03, P-05, P-10. Compare each ID with the code first, bring what exists up to the spec, build what is missing, and set the status of each ID there. Done when every ID in it is done or waiting in docs/PRO_SPEC.md. |
| PRO-01 | done | P1 | Claude | Claude | 2026-12-29 03:14 | Owner request (2026-12-29), step 1 of docs/PRO_SPEC.md: the website fixes W-01 to W-07 (clean sign-up page, credit pack prices, phone menu, no blank sections, About page and contact email, honest broker labels, better company pages). Done when all seven are live. |
| WS-03 | done | P1 | Claude | Claude | 2026-12-29 02:34 | Owner request: no limit on Workspace boards; more charts, first a map of the member's own positions (size: market value, color: today's move); a more professional look. |
| SEC-30 | done | P1 | Claude | Claude | 2026-12-29 02:16 | Owner request: Admin → Security chooses whether two-factor sign-in is optional (as today) or required for users, with who it applies to and how many days they get. |
| SEC-32 | done | P2 | Claude | Claude | 2026-12-29 02:42 | Node.js 26 LTS on the server, in CI and in the dev container; 22 and 24 still allowed for local work. Quantum-safe passkeys where a device has them. |
| SEC-33 | done | P3 | Claude | Claude | 2026-12-29 02:42 | Password hash at OWASP's minimum, off the main thread; old hashes renewed at sign-in; four timing holes around sign-in and phone codes closed. |
| SEC-31 | done | P0 | Claude | Claude | 2026-12-29 02:23 | Owner request: attack review of everything added since SEC-28, and readiness for quantum computers. Links and codes tied to their address, automatic Caddy updates, weekly quantum-safe check. |
| TREND-07 | done | P2 | Claude | Claude | 2026-12-28 23:41 | Look back at a panel's rule (TREND-05): on how many days of the last year each stock met it, and the spread of moves over the next 1, 5 and 20 trading days beside the same stocks on all days, losses shown as clearly as gains, with the limits (today's list of stocks, daily bars, no costs) and no promise. Done when a saved panel shows it, with tests. |
| WS-01 | done | P1 | Claude | Claude | 2026-12-28 20:41 | Owner request (2026-12-28): a much better Workspace with many more chart types, free dragging and resizing, in the menu where Watchlists was; Watchlists stays as a tab beside it. Done when it works at 390 and 1280 px with tests. |
| TREND-06 | done | P2 | Claude | Claude | 2026-12-28 18:53 | Panel alerts: tell a member when a stock enters one of their saved panels (TREND-05), at most one notice per stock a day, off until they switch it on. Done when the alert works from src/market/panels.js with tests. |
| GROW-08 | done | P3 | Grok | Claude | 2026-12-28 18:43 | From GROW-04: creator program research (FINRA Rule 2210 and influencer rules, labels for paid partnerships) and a rules page with per-creator referral links behind a legal-gate switch, off by default (needs-legal-review). Done when the note and the switched-off page exist. |
| BRK-01 | done | P3 | Grok | Claude | 2026-12-28 18:43 | Broker perks (interest on cash, IRA match, currencies, foreign exchanges): research what connected brokers offer; a read-only panel behind an Admin switch that is off by default. Done when a research note and an off-by-default panel exist. |
| TREND-05 | done | P2 | Claude | Claude | 2026-12-28 14:06 | Panels from a sentence (docs/research/tech-trends.md, section 9): the member writes "stocks up over 3% on twice their usual volume" and gets a panel that stays on their desk, always showing its exact rule and where the data comes from; rules first, AI only for what they miss, never an order. Done when a panel can be made, renamed, moved and removed, with tests. |
| MARGIN-02 | done | P2 | Claude | Claude | 2026-12-28 13:56 | Intraday margin meter (docs/research/tech-trends.md, section 9): for the chosen account, how much room is left before an intraday margin deficit, the change an order would make, the lowest room of the day and what the rule means, in plain words with "your broker's figure wins". Done when it shows on the Day trading hub for paper and Alpaca accounts, with tests. |
| REPLAY-01 | done | P2 | Claude | Claude | 2026-12-27 23:13 | Owner request (add features): market replay with pretend money and Replay on a member's own closed trade (registry T-17, J-11) | — |
| WATCH-01 | done | P2 | Claude | Claude | 2026-12-27 23:13 | Owner request (add features): account alerts before a limit trips and a report after the close, both off until a member turns them on (registry AL-06, J-10, AL-14) | — |
| CARD-01 | done | P1 | Claude | Claude | 2026-12-27 23:43 | Owner request: Visa debit card test build on Stripe Issuing, test keys only, switch off. Built and tested against a stand-in; the owner adds test keys (OWN-20). The clear and glowing card is on hold (registry P-23) | — |
| SNAP-02 | done | P1 | Claude | Claude | 2026-12-28 03:30 | Owner request: deeper SnapTrade. View-only accounts look different and can't trade; stop orders, AI bots and end-of-order notices behind three switches (off); broker sign-in in a browser tab in the Android app. Tested against a stand-in (registry T-52) | — |
| EMAIL-01 | done | P1 | Claude | Claude | 2026-12-28 03:58 | Owner request: new members confirm their email at sign-up with a 6-digit code, on the website and in the Android app (4.32). Switch in Admin → Users, off (registry SEC-29) | — |
| FREEZE-04 | done | P1 | Claude | Claude | 2026-12-27 23:03 | Owner request (make sure the website is reliable): every page crawled with the data provider working and hanging; waits capped at 8 to 12 s, a gate per kind of data that fails at once during an outage, incomplete stock pages kept one minute instead of hours, market prices on the status page | — |
| BTOOL-01 | done | P1 | Claude | Claude | 2026-12-27 19:50 | Owner request: ten tools across linked brokers and Bright Cash, each behind its own switch (off): one screen, crypto, calendar, idle cash, Bright Cash, rebalance, tax losses, strategies, text and Telegram orders, automatic journal, verified results. Done and tested against stand-ins; the owner tries each and turns it on (OWN-19). |
| MOBILE-36 | done | P2 | Claude | Claude | 2026-12-25 17:17 | Beta notice in the Android app: the server's text as a closable message on Home and sign-in or sign-up, and the label as a tag next to the name; gone when the Admin switch is off. Done in Android 4.25. |
| PERF-05 | done | P2 | Claude | Claude | 2026-12-25 13:50 | App speed check in CI (Speed.kt: the main screens timed against a local fake API with time and call budgets, run by the Android app workflow before publishing, table in the run summary) and faster tabs (LoadedCache) and a baseline profile. Done in Android 4.23. |
| MOBILE-33 | done | P1 | Claude | Claude | 2026-12-24 23:39 | Invite & earn native in the Android app: the invite link with the share sheet, friends who joined and subscribed, credit and milestones; the offer only names what Admin → Money settings give. Done in Android 4.22. |
| MOBILE-32 | done | P1 | Claude | Claude | 2026-12-24 23:08 | Bots & AI agents native in the Android app: the approval queue (approve or reject each agent order, real money asks twice), the stop-every-agent switch, and My bots on or off. Done in Android 4.21. |
| MOBILE-31 | done | P1 | Claude | Claude | 2026-12-24 22:56 | AI insights native in the Android app: AI morning picks (4.19: the real record, picks with reasons and sources, approve with practice money) and the weekly money brief with today's holdings (4.20); portfolio insights were already native (Performance). All labelled information, not advice. |
| MOBILE-30 | done | P1 | Claude | Claude | 2026-12-24 22:33 | Get started and the Learning center native in the Android app: the five-step guide for new investors (a first practice purchase on the paper account, two-factor and the app lock), opening once while the practice account is empty; lessons with quizzes and the dictionary. Done in Android 4.18. |
| SEC-28 | done | P0 | Claude | Claude | 2026-12-25 16:45 | Security inspection (owner request): sign-in hardening, with the owner's ways in kept open. |
| SNAP-01 | done | P1 | Claude | Claude | 2026-12-27 18:41 | Owner request: more brokers through SnapTrade for Pro members, orders confirmed one by one. Built and tested against a stand-in; switch off (OWN-19). |
| ACCT-04 | done | P1 | Claude | Claude | 2026-12-27 17:50 | Owner request: Admin Overview splits users by type and by app, website or both; recorded at sign-up. |
| EXEC-02 | done | P3 | Claude | Claude | 2026-12-25 18:05 | What past orders paid in spread, on Execution & routing. |
| PAY-04 | done | P1 | Claude | Claude | 2026-12-25 17:31 | Owner request: pay by text (UPGRADE) and payment picture texts, behind two switches that are off. |
| PAY-03 | done | P1 | Claude | Claude | 2026-12-25 17:09 | Bank payments at checkout: Pro and credits only when the money arrives. |
| AKO-01 | done | P1 | Claude | Claude | 2026-12-25 16:49 | Investments at other firms through Akoya, view only, behind a switch that is off. |
| ACCT-02 | done | P1 | Claude | Claude | 2026-12-25 16:45 | Admin → Users: real person, tester or bot, and app or website, on every account. |
| SEC-27 | done | P0 | Claude | Claude | 2026-12-25 16:50 | Security questions in front of Admin (owner request), Google as the way back in. |
| SEC-ADMIN | done | P0 | Claude | Claude | 2026-12-25 16:10 | Admin access by address needs a proven address (Google, GitHub or a reset link). |
| BETA-01 | done | P1 | Claude | Claude | 2026-12-25 16:10 | Beta notice for members, one switch in Admin → Sections removes all of it. The app reads `beta` from /api/auth/me. |
| ACCT-01 | done | P1 | Claude | Claude | 2026-12-25 16:10 | Admin → Users → Account check: real or test sign-ups, admin and Google accounts. |
| HOME-02F | done | P3 | Grok | Claude | 2026-12-25 13:40 | High-frequency trading for retail: docs/research/hft.md and the simulator #/speedlab (made-up prices, never places orders). |
| ERR-02 | done | P0 | Claude | Claude | 2026-12-24 23:45 | The website half of ERR-01: browser errors reported and shown with the app's in Admin → Analytics → System health; one shared list for all server processes. |
| SEC-ERR | done | P0 | Claude | Claude | 2026-12-24 23:45 | Security: a huge crash report could keep the server busy for seconds; text is cut before it is cleaned. |
| ERR-01 | done | P0 | Claude | Claude | 2026-12-24 22:23 | Crash reports from the Android app (docs/research/competitive-gap-2026-12-24.md, rank 1): a crash is saved on the phone and sent on the next start to POST /api/client-errors (no personal data, rate limited); admins read them grouped in the app (Account → App errors). Done in Android 4.17. A browser reporter is a note for the website session. |
| MOBILE-29 | done | P1 | Claude | Claude | 2026-12-24 22:06 | Owner request ("Focus on positions additional features and add it to the app"): a native Positions tab in Activity with live prices, totals and the split, sort and filters, a panel per holding and Close part or all after a swipe (POST /api/orders). Done in Android 4.16. |
| MOBILE-24 | done | P2 | Claude | Claude | 2026-12-24 17:48 | Owner request ("The massages should also be compatible with the android app"). For the session that owns android/: links in texts (https://app.brightolio.com/app#/…) open in the app instead of the browser (App Links; assetlinks.json is already served), and the member's updates (GET /api/inbox) can be read in the app. Done when a texted link opens the right screen in the app and the updates list works on a phone. |
| PLAY-02 | done | P1 | Claude | Claude | 2026-12-24 20:06 | Owner: the Google Play upload signs in without a stored key. |
| VON-03 | done | P1 | Claude | Claude | 2026-12-24 19:44 | Owner: set the Vonage status address from the server. Each text names its own; no dashboard page needed. |
| BUG-06 | done | P2 | Claude | Claude | 2026-12-24 18:56 | Bugs B-01, B-03 (test results cut off) and B-05 (the top bar too wide for the admin). |
| PAY-01 | done | P1 | Claude | Claude | 2026-12-24 18:26 | Owner: a smooth, automatic payment flow. The plan turns on when the member returns from Stripe. |
| PLAY-01 | done | P1 | Claude | Claude | 2026-12-24 18:26 | Owner: each Android release uploads itself to Play Console (internal testing). Waits for OWN-15. |
| HOME-03 | done | P1 | Claude | Claude | 2026-12-24 18:00 | Owner: a cleaner, shorter homepage and plain prompts. |
| SECT-01 | done | P1 | Claude | Claude | 2026-12-24 17:53 | Owner: a switch in Admin for every section of the app. |
| VON-02 | done | P1 | Claude | Claude | 2026-12-24 17:39 | Automatic replies on the Vonage number, with chart pictures. |
| HOME-02E | done | P3 | Codex | Claude | 2026-12-24 13:43 | High-dividend paper strategy with monthly rebuilds and results by month. |
| VON-01 | done | P1 | Claude | Claude | 2026-12-24 03:06 | Owner request: Vonage texts and picture messages to the owner's phone; switch on, waiting for the keys, number and campaign. |
| SMS-CONSENT | done | P1 | Claude | Claude | 2026-12-24 03:06 | Owner request: texting wording live on Privacy, Terms and Settings → Phone. |
| ALERT-04 | done | P3 | Claude | Claude | 2026-12-23 23:45 | Drag a chart alert to a new price; alerts on a drawn trend line. |
| WALK-01 | done | P3 | Claude | Claude | 2026-12-23 18:40 | A four-period check on the seven strategy pages without a walk-forward. |
| TG-01 | done | P2 | Claude | Claude | 2026-12-23 18:20 | The owner's updates in Telegram, off by default. |
| GAP-01 | done | P3 | Claude | Claude | 2026-12-23 16:50 | Gap list and opening-range plan that fills the ticket. |
| SIMCOST-01 | done | P3 | Claude | Claude | 2026-12-23 16:50 | Cost presets and drop odds. Walk-forward on every strategy page moved to WALK-01. |
| RISK-02 | done | P3 | Claude | Claude | 2026-12-23 16:41 | One message a day per rule when an automated order is stopped. |
| LEV-11 | done | P3 | Claude | Claude | 2026-12-23 16:41 | Optional longest-hold reminder; never sells. |
| EXPORT-01 | done | P3 | Claude | Claude | 2026-12-23 16:41 | Scheduled CSV files kept in the app. |
| TVPACK-01 | done | P3 | Claude | Claude | 2026-12-23 16:41 | TradingView guide with a practice test. |
| ASSIST-03 | done | P1 | Claude | Claude | 2026-12-23 16:18 | Two-factor plan and ten Assist helpers, behind the assistant switch; texts have their own switch. |
| MOBILE-06 | done | P1 | Claude | Claude | 2026-12-21 18:30 | Owner request (chat): keep building toward a large professional trading app. Done: version 3.3 with stop, stop-limit, trailing-stop and bracket orders in the ticket, candlestick charts with volume and moving averages, a native market scanner (POST /api/scanners/run), and a day trading card on Home (GET /api/daycoach?lite=1). |
| MOBILE-07 | done | P1 | Claude | Claude | 2026-12-21 19:10 | Owner request (chat): a more professional symbol and the 512 px Play icon. Done: a rising line ending in a bright point on navy to blue; android/play/icon-512.png, adaptive and monochrome launcher icons, splash, in-app logo, feature graphic, and the website favicon, icon-512 and share image. |
| MOBILE-08 | done | P1 | Claude | Claude | 2026-12-21 19:10 | Owner request (chat): the app shows the real-money accounts connected on the web, and draws its sections itself. Done: version 3.4 with native Brokerages & accounts (connect Alpaca by sign-in or keys, the other brokerages, pick the account, live accounts in red), Day trading hub, Sectors, Insider trades and Account & security (password, two-factor, devices, delete account); website links to those paths open the native screens; accounts reload each time the app opens. |
| MOBILE-09 | done | P1 | Claude | Claude | 2026-12-21 20:30 | Owner request (chat): rebuild Trade tools, the options chain, the S&P 500 plan and the leveraged ETF strategies natively. Done: version 3.5 with native Trade tools (position size, reward:risk with a 2:1 warning, leveraged decay), Options chain + contract (payoff with a today/halfway/expiry what-if, risk acknowledgement, limit order on an Alpaca account), S&P 500 plan (history, projection bands, auto-invest, stop a plan), Leveraged ETF trio and Leveraged breakout (on/off, run/close, kill switch, real money behind the password; advanced breakout settings stay on the website). |
| MOBILE-10 | done | P1 | Claude | Claude | 2026-12-21 22:45 | Owner request (chat): bring RISK-01 and LEV-10 to the app. Done: version 3.6, the risk preview in the order review (loss bars, weight, cash, margin, exposure, reward to risk, shares that fit, rules that would refuse, a stop to try for the preview only) and the leveraged ETF holding calculator in Trade tools → Decay (funds you hold, chart against the index multiple, where the gap came from, flat-index table). Next: MOBILE-11 home-screen widgets. |
| MOBILE-11 | done | P1 | Claude | Claude | 2026-12-22 00:40 | Owner request (chat, "Both"): the READY-01 checklist in the app and home-screen widgets. Done: version 3.7, "Before real money" on the Day trading hub (steps not done open where they are done) and in the order review's risk preview on a first real-money order (no links there, never blocks); the "Brightolio account" widget (value, today's change, ETF trio and breakout on/off, updated every 30 minutes and when the app opens; amounts hidden with Hide amounts or the app lock). |
| MOBILE-12 | done | P1 | Claude | Claude | 2026-12-22 02:19 | Owner request (chat): no vibration on taps, the hide-amounts eye only in Settings, the ended PDT rule removed, and the 59 features in the app. Done: Android 3.8 without haptics; Hide amounts only in Settings; PDT counter, checks and src/trading/pdt.js removed on the web and in the app; Explore → All 59 features (state and where each opens), native Why it traded and Weekly review. The missing pieces stay as their own rows. |
| MOBILE-13 | done | P1 | Claude | Claude | 2026-12-22 03:05 | Owner request (chat): "make it the best trading app in 2027 style". Done: Android 3.9 with native Strategies (Reality Check, mode with confirm, approve or skip today's orders), native Performance with the trade journal, and a Today briefing on Home. |
| MOBILE-14 | done | P1 | Claude | Claude | 2026-12-22 16:00 | Owner request (chat): "continue to add features". Done: Android 4.0 with the watchlist synced to the account, and native Active desk, Margin center and Pause days. |
| MOBILE-15 | done | P1 | Claude | Claude | 2026-12-22 18:27 | Owner request (chat): "continue to make better the app". Done: Android 4.1 with a native Portfolio X-ray (exposure, heatmap, 60/40). |
| MOBILE-16 | done | P1 | Claude | Claude | 2026-12-22 21:49 | Owner request (chat, scheduled runs): continue the app. Done: Android 4.2 with a native Backtest. |
| MOBILE-17 | done | P1 | Claude | Claude | 2026-12-23 13:46 | Owner request (chat, scheduled runs): continue the app. Done: Android 4.3 with native AI signals. |
| MOBILE-18 | done | P1 | Claude | Claude | 2026-12-23 17:45 | Owner request (chat, scheduled runs): continue the app. Done: Android 4.4 with bracket templates on the ticket. |
| MOBILE-19 | done | P1 | Claude | Claude | 2026-12-23 21:46 | Owner request (chat, scheduled runs): continue the app. Done: Android 4.5 with an earnings warning on the ticket. |
| MOBILE-20 | done | P1 | Claude | Claude | 2026-12-24 02:08 | Owner request (chat): the best trading app with the latest Android technology. Done: Android 4.6 with live streaming prices. Next: MOBILE-21 (newer toolkit, tablet and terminal layouts), MOBILE-22 (app shortcuts, faster start). |
| MOBILE-21 | done | P1 | Claude | Claude | 2026-12-24 02:38 | Owner request (chat): the latest Android technology. Done: Android 4.7 on Gradle 9.9 and AGP 9.5, Kotlin 2.5, Compose 2026.12, predictive back, tablet two-pane. |
| MOBILE-22 | done | P2 | Claude | Claude | 2026-12-24 02:51 | Owner request (chat): the latest Android technology. Done: Android 4.8 with app shortcuts and profileinstaller. |
| MOBILE-23 | done | P1 | Claude | Claude | 2026-12-24 03:10 | Owner request (chat): the terminal compact mode. Done: Android 4.9 with Settings → Layout and a terminal layout that fits the whole ticket on 360 × 640 dp. |
| MOBILE-25 | done | P2 | Claude | Claude | 2026-12-24 13:45 | Owner plan (development context): a kiosk mode for the terminals. Done: Android 4.10 with screen pinning and Keep the screen on. |
| MOBILE-05 | done | P1 | Claude | Claude | 2026-12-21 16:00 | Owner request (chat): the app should never need the website to sign in, and should do everything in the app. Done: every web feature opens inside the app already signed in (WebScreen.kt, the app's session as the web view's cookie); native sign-in by email, new account, reset link, phone code and Google (Credential Manager, POST /api/auth/google-app). Version 3.2. |
| MOBILE-04 | done | P1 | Claude | Claude | 2026-12-20 21:00 | Owner requests (chat): Explore tiles for the new web features, the name spelled Brightolio everywhere in the app (com.brightolio.app), and a fix for sign-in that kept loading. Done: version 3.1 released from main. |
| MOBILE-03 | done | P1 | Claude | Claude | 2026-12-20 12:00 | Owner request (chat): a powerful native Android app for Google Play with a modern design, smooth touch and most web features. Done: Android app v3 (Compose): new design system, home, markets, asset pages with touch charts, trade ticket with swipe to confirm, watchlist, orders, alerts, settings, app lock, splash, in-app updates, target SDK 36, Play listing and screenshots in android/play/. |
| OPS-02 | done | 30 | Claude | Claude | 2026-12-16 16:30 | Closed: the owner chose the Oracle database only (2026-12-16). Turso refused every read from 2026-12-01 to 16, so the data from before November 22 was never copied; it stays at Turso, untouched. Everything for Turso was removed from the code (FIX-CHECKS-2: the scheduled merge workflow, the merge steps, scripts and tests, the pending flag and banners; MIGRATION_ORACLE.md "Turso: dropped"). |
| FIX-TEXT02 | done | P1 | Claude | Claude | 2026-12-18 16:05 | Owner report (chat): keys saved, texts from the phone reach the website, but no texts reach the phone. Cause: the live site shows the text line off, so texts to the number go to the message drawer and nothing replies. Added Admin → Calls, texts & email → "Send a test text to my phone": from the line to the admin's verified phone, with Telnyx's delivery status, error code and what to do (10DLC, STOP). |
| DATA-01 | done | P2 | Claude | Claude | 2026-12-18 15:05 | From RES-05. src/market/datalicense.js behind the legal gate dataLicensing (L-DATA1, off): with a licensed feed (SIP) in use, members answer the exchanges' five non-professional questions and sign before real-time prices (a dialog after a 428; "Not now" waits 10 minutes); professionals refused; each member's use counted per month and feed; Admin → Market data shows the counts and a CSV. Off: nothing changes. |
| GROW-03 | done | P2 | Codex | Claude | 2026-12-18 14:10 | Taken over from Codex (its branch held only the brief). Invite & earn already showed the link, joins and credit, and the growth card already read the referred share. Added: the offer says no reward when Admin sets the credit to $0 (it said "Get $0"), prices formatted, and the referred share of sign-ups in Admin → Analytics → Funnel. Registry E-21. |
| ON-23 | done | P2 | Claude | Claude | 2026-12-17 21:50 | Owner request (chat, Alpaca overnight prompt): reviewed the order code for the NMS 23/5 overnight session (exchanges since 2026-12-06). Already in place from TREND-04: limit with DAY/GTC and extended_hours, overnight_tradable / overnight_halted with the 7:55 PM ET sync, the 8–9 PM ET ATS-only note, the SIP + ATS overnight feed option (ALPACA_OVERNIGHT_FEED=sip). Added the missing test of the limit/DAY/GTC rule. |
| ACH-02 | done | P1 | Claude | Claude | 2026-12-17 21:35 | Owner request (chat, Alpaca Broker API prompt). Bank links by Plaid (processor token for Alpaca) besides typed numbers; every transfer with an Idempotency-Key; Alpaca's 403/409/422 and name-mismatch refusals in plain words; transfer statuses and reasons on #/broker. Sandbox first: BROKER_BASE_URL decides sandbox or live. |
| GROW-02 | done | P1 | Claude | Claude | 2026-12-17 20:55 | Owner request (Claude Duet). Admin → Analytics → Funnel (src/admin/funnel.js): visit → sign-up → first paper trade → free trial → paid for the members who signed up in the period, with rates and the step to fix first. The fix: after the first practice trade, one dismissible card on Portfolio with what Pro adds, its price from Admin → Prices and the free trial (no countdown). Next: read the live funnel after a week and fix the step it names. |
| RES-05 | done | 9 | Grok | Claude | 2026-12-17 19:05 | Taken over from Codex. docs/research/data-licensing.md: Alpaca (free IEX + delayed SIP now), consolidated SIP (CT Plan about $0.90 a tape a member), Nasdaq Basic (about $1.00 a member for three feeds), TotalView Level II ($15), OPRA ($1.25), options-flow vendors (commercial license needed), with dated sources; the cheapest full real-time view fits a $20 plan, Level II and flow belong in a paid tier. Queued DATA-01. |
| EARNW-01 | done | P2 | Codex | Claude | 2026-12-23 13:47 | Checks before every options order: earnings before expiry, implied against usual move, days left, decay in dollars; what-if sliders. |
| BRK-STATE-01 | done | P1 | Claude | Claude | 2026-12-23 13:39 | Schwab and TradeStation sign-ins keep their state in the database and finish only for the member who started them. |
| ASSIST-01 | done | P1 | Claude | Claude | 2026-12-23 03:22 | Brightolio Assist on the website, plus the page script and contract for the app; behind Admin switches that start off. |
| ACCT-03 | done | P1 | Claude | Claude | 2026-12-23 03:03 | Account-opening assistant, eight screens; behind an Admin switch that starts off. |
| ACCT-01 | done | P1 | Claude | Claude | 2026-12-23 02:21 | Accounts section rebuilt around one Alpaca card with one button; Admin → Brokerage accounts with a test of the opening flow; a guided opening helper (ACCT-02). |
| ALP-CONNECT-02 | done | P1 | Claude | Claude | 2026-12-23 01:09 | Alpaca Connect: sign-ins finish on any server process, only for the member who started; plain messages for every failure; the setup note is in Admin only. |
| STAGE-01 | done | P2 | Codex | Claude | 2026-12-22 23:44 | Item 3. Order lists on both tickets: add orders, check them together, send with one review; a refused one does not stop the rest. |
| ADMIN-OPEN | done | P0 | Claude | Claude | 2026-12-22 22:46 | The owner's request: no second password, code or Google question inside Admin. |
| BRKT-01 | done | P2 | Codex | Claude | 2026-12-22 18:45 | Items 2 and 52 (the bracket part). Bracket templates on both tickets and bracket orders on the practice account; the kill switch no longer cancels a waiting practice stop. |
| XRAY-02 | done | P2 | Claude | Claude | 2026-12-22 15:59 | Items 21, 24 and 25. Portfolio & risk: effective exposure, correlation heatmap, 60/40 benchmark; margin loans and shorts counted; the margin-call check fixed. |
| PAUSE-01 | done | P2 | Claude | Claude | 2026-12-22 13:43 | Item 19. Pause all automation on chosen dates (own dates, Fed decision days, earnings), next to the kill switch; protective sells still run. |
| LOOK-01 | done | P1 | Claude | Claude | 2026-12-22 03:11 | Owner request: use the whole site like a person, fix what is broken, 2027 look (with WATCH-01, watchlists for every account). |
| PLAN-01 | done | P1 | Claude | Claude | 2026-12-22 03:20 | Owner request: one paid plan, Pro at $9.00 a month with every feature; the higher plans hidden. |
| APPDL-01 | done | P1 | Claude | Claude | 2026-12-22 02:35 | Owner request: the Android download buttons go to our own address, which serves the latest release (or Google Play once it is set). No page links to a GitHub download. |
| EXPL-01 | done | P2 | Claude | Claude | 2026-12-22 02:30 | "Why did it trade?" on every automated trade, the Reality Check history, and the week's automations on the Coach tab. Also fixed: the strategy page was wider than a phone screen. |
| READY-01 | done | P1 | Claude | Claude | 2026-12-22 00:05 | Paper-to-live checklist on the Day trading hub and in the review of the first order on a real-money account. It informs and links; it never blocks an order. |
| LEV-10 | done | P1 | Claude | Claude | 2026-12-21 20:30 | Leveraged ETF holding calculator in Planning tools. Also fixed: phones hid the first row of name-and-value tables (order review, calculators), and `npm test` could silently skip tests in three files. |
| RISK-01 | done | P1 | Claude | Claude | 2026-12-21 20:05 | The owner's 59-feature list: every item checked (docs/research/feature-list-59.md), and the first gap built: a risk preview in every stock and crypto order review, plus opt-in rules for loss at the stop, reward to risk and locked stops. |
| FREEZE-02 | done | P2 | Claude | Claude | 2026-12-21 18:44 | The freeze data lived in memory and restarted with every deploy (several a day), so a week of it never built up. Now saved per day (30 days) and shown in Admin → Hosting "Last 7 days" with the page or route to fix first. A local sweep of 122 pages found none slower than about 1 s (no live data here). |
| GROW-07 | done | P2 | Codex | Claude | 2026-12-21 13:43 | Taken over from Codex. Admin → Analytics → Business: churn by month and why members cancelled; Plans & billing → "Cancel or pause": one optional question (never blocks cancelling), pause 1–3 months from the end of the paid period, resume any time. |
| GROW-06 | done | P3 | Codex | Claude | 2026-12-20 20:37 | Share cards: "Share my paper results" on Home and "Share this list" on one-tap scans; a picture and a link at /s/<id>, always marked paper or candidates with the past-results line, percentages unless the member chooses dollars, stop sharing any time. |
| WEB-04 | done | P2 | Claude | Claude | 2026-12-20 20:16 | Owner request: Leveraged ETF strategies and Margin trading presented on the website first (homepage platform grid and features.html sections with their risk text); margin center note no longer cites the ended day-trade rule. Android links held until the web is out. |
| WEB-03 | done | P3 | Claude | Claude | 2026-12-20 19:51 | Homepage product tour (four illustrative scenes on a paper account, pausable, still with reduced motion) and "All features" plus "Company profiles" links in the footer of every public page. |
| FIX-PDT01 | done | P1 | Claude | Claude | 2026-12-20 18:54 | Owner note: the pattern-day-trader rule ended June 4, 2026 (FINRA 4210 amendment). The intraday, news-picks and pairs engines stop blocking day trades for accounts under $25,000 after that date; the hub, chip, active desk, margin center and growth limits say the rule ended. Old behaviour kept for dates before June 4, 2026. |
| LEV-09 | done | P2 | Claude | Claude | 2026-12-20 18:48 | #/levtrio: the broker's fills booked (pending buys, unfilled after 5 minutes, sales capped at shares held, fill prices on sells), and the real-account picker with the password after 20 finished paper days, behind liveStrategies. |
| LEV-08 | done | P1 | Claude | Claude | 2026-12-20 18:34 | Owner request (Claude Duet): #/levtrio, three leveraged ETFs a day (indicators, volume, move), buy 9:35, sell 15:30, 7% trailing stop run by Brightolio, a stop cancels the scheduled close and buys a different fund with all the cash (stopped fund out for the day), at 15:30 stops cancelled first then closed, run and close by hand. Paper by default. |
| DAY-02 | done | P2 | Claude | Claude | 2026-12-20 18:24 | The day trading chip on #/trade and #/active: tilt level, day trades left per real account, the held plan's limit or "no plan for today yet", linking to #/daytrader. |
| DAY-01 | done | P1 | Claude | Claude | 2026-12-20 18:13 | Owner request (chat 2026-12-20): ten day-trader problems and their solutions in the site, plus enjoyment. #/daytrader: tilt meter, day plan enforced on buys when held, day trades left, end-of-day review, achievements for discipline and a streak, the ten problems with links; docs/research/daytrader-pains.md. |
| SEO-02 | done | P2 | Claude | Claude | 2026-12-18 23:53 | /stocks and /stock/<TICKER>: public, indexable company and fund pages from SEC filings and the editorial profiles (no prices), the leveraged ETF risk note, a "Try it on paper" link, in sitemap.xml; Admin → SEO can hide them. |
| GROW-04 | done | P2 | Grok | Claude | 2026-12-18 23:42 | Taken over from Codex. docs/research/growth-channels.md: channels ranked (search, referrals, creators, newsletters, communities), trial-to-paid about 45% and 5–7% monthly churn benchmarks with sources; queued SEO-02, GROW-06, GROW-07, GROW-08. |
| GROW-05 | done | P2 | Claude | Claude | 2026-12-18 18:44 | Growth plan step 1: Admin → Security → Review packet for the owner's lawyer (switches and states, legal gates, LEGAL_REVIEW.md items, disclosures); prints on 6 Letter pages. |
| GROW-01 | done | P1 | Claude | Claude | 2026-12-17 16:10 | Owner request (chat): the growth plan to a billion-dollar value. docs/research/billion-plan.md and the card on Admin → Money (src/admin/billion-plan.js): six steps measured from the site's numbers, owner ticks, an estimated value range. Queued GROW-02 to GROW-05. |
| DIV-01 | done | P1 | Claude | Claude | 2026-12-17 14:00 | Owner request (chat, 2026-12-17): dividends received from Alpaca. src/wealth/divtrack.js syncs GET /v2/account/activities/DIV and /DIVNRA (page_token = the last id, saved by id, status changes updated, 429 backoff) daily and a minute after start; DIVNRA linked to its dividend; optional live stream /v2beta1/events/activities (ALPACA_ACTIVITY_STREAM=1, reconnects); #/wealth/divreceived: table, totals by year and month, Refresh now. |
| FIX-11 | done | P1 | Claude | Claude | 2026-12-15 23:55 | One execution model for the breakout runner and the backtest: B.barExit, B.nextStop and B.firstStop in public/breakout-core.js drive both; the default entry is at the signal day's close (what the run does); the target and the partial exit fill on a close; on paper a GTC stop order rests at the broker after each entry and follows the trailing stop; the runner now takes part off and exits on collapsing volume. A test runs 220 days of the same bars through both and gets the same 18 trades (prices equal, R within 0.02). |
| MB-06 | done | P2 | Codex | Claude | 2026-12-15 19:25 | Reviewed (the hand-off of 2026-12-15 19:25 UTC). Fixed now: the walk-forward training saw the test window (FIX-MB06A); a study or scan could loosen the locked criteria (FIX-MB06B). Queued: FIX-11 (the runner and the backtest fill differently). |
| LEV-07 | done | P1 | Claude | Claude | 2026-12-15 15:35 | The owner's request: the leveraged ETF scanner gets a Show drop-down with the underlying ETFs (their funds, leveraged flow) and both grouped; "vs target" per fund. |
| FREEZE-01 | done | P1 | Claude | Claude | 2026-12-15 15:35 | The owner's request "make sure the site never freezes": crawl of every menu page (no freeze found), a still-loading bar with a way out after 8 s, and freeze reports by page in Admin → Hosting. |
| ALERT-03 | done | P3 | Codex | Claude | 2026-12-15 14:25 | Alerts from a chart: right-click, long-press or the 🔔 tool at a price on #/chart sets a one-time price alert there; active alerts are drawn as dashed lines, click one to delete it. Tested at 390 and 1280 px. |
| ALERT-02 | done | P2 | Claude | Claude | 2026-12-15 05:00 | Smarter price alerts: alerts on percent moves from the open or the previous close, on crossing a moving average, and a quiet period so one alert does not repeat; each alert shows when it last fired, and every alert lands in the inbox. Done when tested and shown on the Alerts page at 390 and 1280 px. |
| INBOX-02 | done | P3 | Codex | Claude | 2026-12-15 04:10 | Inbox part 2: messages that today go only by email (the weekly report, plan and billing notices, the brokerage application steps) also land in the inbox, and Settings lets a member mute a kind in the inbox and on push separately. Done when tested and each message kind is listed in the registry row AL-15. |
| WEB-02 | done | P3 | Claude | Claude | 2026-12-15 03:20 | Homepage part 2: a sharper hero with real screenshots of the scanner and the order desk (paper account, marked illustrative), and the platform tiles linked to short feature pages. English only. Done when the page gate passes at 390 and 1280 px. |
| INBOX-01 | done | P2 | Claude | Claude | 2026-12-15 00:20 | An in-app inbox (the bell in the top bar): every alert, receipt and plan notice the member was sent, newest first, with read and unread, so nothing depends on push or email being on. Done when tested and shown at 390 and 1280 px. |
| HEAT-01 | done | P3 | Claude | Claude | 2026-12-14 22:00 | Already built as the Market map on Market overview (UX-03, S-19); the Scanner page now links to it. Nothing else to build. |
| DRIFT-01 | done | P2 | Claude | Claude | 2026-12-14 21:50 | Plans in Rules across accounts (and Automated portfolios) are checked for drift weekly between their scheduled months; the alert names what is over and under; trades still wait for approval. |
| XRAY-02 | done | P2 | Claude | Claude | 2026-12-14 21:25 | Sectors in the Portfolio X-ray from SEC industry codes (approximate), the 50 largest exposures. |
| LEV-06 | done | P2 | Claude | Claude | 2026-12-14 21:00 | 🔔 per fund on the leveraged list sets the volume-spike alert at 3× usual volume for the time of day (once a day); leveraged alerts carry the risk note. |
| XRAY-01 | done | P2 | Claude | Claude | 2026-12-14 20:35 | Portfolio X-ray on #/lowcost: the companies under every fund an account holds plus its own stocks, the doubles, kind and country. Sector needs a data source (later). |
| INVEST-02 | done | P2 | Claude | Claude | 2026-12-14 20:10 | Fund overlap with what an account holds: Holdings on #/lowcost → "Against what you already own" (share of the fund already owned, overlap with the mix, the shared companies). |
| LEV-05 | done | P2 | Claude | Claude | 2026-12-14 19:05 | Leveraged ETF list: "vs usual" pace against the 20-day average (time-of-day adjusted) and a flag for funds at 3× usual volume. Alerts on unusual volume left for later. |
| INVEST-01 | done | 8 | Grok | Claude | 2026-12-13 | Owner item 13. Research first (docs/research/), then each behind an Admin switch: index mutual funds, risk management, long-term investing, IRA accounts (needs-legal-review), asset allocation, diversification, blended portfolios, short-term bonds, better dollar-cost averaging, AI stock picking, an AI mutual-fund picker, an AI estimate of a member's expected return (labelled an estimate, never a guarantee), and an automatic buy-low, sell-high paper strategy. Done when the research note ranks them and each built one is behind its Admin switch, off by default. Progress (Claude): docs/research/invest-01.md ranks the gaps; return estimates built behind the "Return estimates" gate (P-18). Estimates for the member's own holdings on #/riskview done. Ranks 3-5 done (fund picker, VGSH, value averaging and DCA into a model mix, 2026-12-14). Next: fund pages from SEC N-PORT (M-10). |
| SEC-09 | done | 2 | Claude | Claude | 2026-12-14 | The owner's request: a backup Oracle server. Done: a warm standby with a copy every 30 minutes, switch and failover (oracle-standby.yml), visitors turned away and no jobs on the copy, self-fencing. The backup VM runs (1 CPU / 6 GB, Ubuntu 24.04), first copy and status checked. Owner leftovers in OWN-12. |
| LEV-03 | done | 1 | Claude | Claude | 2026-12-14 | The owner's request: the leveraged ETF opening breakout must pick one leveraged ETF every day and put yesterday's ending money into it, with compound-return statistics. Done: a daily-allocation mode (off by default) and compounded statistics in the backtest and the journal. |
| LEV-02 | done | 1 | Claude | Claude | 2026-12-14 | The owner's request: the leveraged ETF breakout better for live, a Buy button in its scanner, a better live design. Done: Scanner tab with live entry checks and Buy (re-checked on the server, managed by the runner), live size and cap, live bar with kill switch, the Live tab as steps with both records. |
| LEV-01 | done | 1 | Claude | Claude | 2026-12-13 | The owner's spec "Leveraged ETF Opening Momentum Breakout": long-only intraday on 9 bull/bear 3x index-fund pairs. Done: the pure engine (public/levorb-core.js: 9:15 events/VIX and gap x pre-market volume ranking, 9:45 RVOL15 score and single pick, OR breakout entry on 5-minute closes with marketable limits and a 2-minute cancel, OR stop, 1% risk, breakeven/scale/EMA-VWAP trail, 15:00 flatten and 15:05 check, breakers), the per-minute runner with broker reconcile and a protective stop at the broker, kill switch, live behind the password, the L-LIVE1 gate and credits, 15% drawdown back to paper, 2-year 1-minute backtest, #/levorb in the Strategies hub, 16 tests. |
| MB-10 | done | 1 | Claude | Claude | 2026-12-13 | The owner's request: allow live trading on strategies, paid with credits. Momentum breakout first: behind a new Admin legal gate (off), the paid plan, a connected live account, a passing backtest, at least 10 paper trades, the password and an "I understand" box; each live day costs credits set in Admin → Money; exits always run; no new entries without credits. Done: the Live tab with every check and its reason, the gate "Strategies trading real money" (L-LIVE1), 5 credits a day that opens trades (Admin → Money), exits always run; test/breakout-live.test.js; registry MB-10. |
| MB-09 | done | 1 | Claude | Claude | 2026-12-13 | The owner's request: better momentum breakout suggestions. Done: a "Today's ideas" tab (each breakout as a trade plan sized for the chosen account with a quality score, stocks within 3% of a breakout, one-check misses) and "What to try next" tips from the backtest; tests in test/breakout.test.js. |
| POS-06 | done | 1 | Claude | Claude | 2026-12-13 | The owner's request: a Positions setting that divides the view into bonds vs stocks, then individual vs ETF, then sector. Done: Group by asset type in the gear (registry T-21), tested and checked at 390 and 1280 px. |
| POS-05 | done | P1 | Claude | Claude | 2026-12-11 17:58 | Owner request: the P/E ratio in the position details. Done when Details shows the P/E from SEC earnings per share (a loss, a fund or no filing says so), it is an optional column, and phone cards stay in order with any columns. |
| MB-07 | done | P3 | Claude | Claude | 2026-12-11 14:05 | Momentum breakout: switch on the settings that wait for data. Add an earnings-calendar source (free, cached) so the "skip stocks with earnings within N days" filter and the earnings exit can run, and the sector include and exclude from the company profile. Done when those settings can be turned on, the backtest and the scan use them, and tests cover them. |
| PERF-03 | done | P1 | Claude | Claude | 2026-12-10 23:55 | Owner request: fast loading on every page, and the app never freezes. Measure first-load JS and long tasks on every route (e2e page gate plus a long-task probe). Split the next biggest modules, break up work that takes over 50 ms, and put time limits on slow fetches so a page never hangs. Done when every route's first paint and longest task are recorded in PERFORMANCE.md, with a test budget. Progress: measured (PERFORMANCE.md), #/ofi analysis in a worker (216 to 79 ms), time limits on every API call. Left: #/intel 86 ms, #/dashboard 54 ms, a CI budget. |
| MB-01 | done | P2 | Claude | Claude | 2026-12-10 20:12 | Owner request (momentum breakout, Phase 1 and 5). A Momentum Breakout strategy type on paper. It has the settings from the owner's plan: universe and liquidity, breakout level and lookback, close-based or intraday trigger, buffer, relative volume, consecutive bars, ATR floor and cap, gap limit, trading window, entry type, retest, stops (fixed, ATR, below level, trailing), R targets, time stop, flat by end of day. Every value is a starting point to test, not a recommendation. Reuse S-05 and the strategies engine. Done when a scan ranks candidates and paper orders follow the rules, with tests. |
| MB-02 | done | P2 | Claude | Claude | 2026-12-10 20:12 | Momentum breakout, Phase 3. A backtester with commissions, slippage (fills at the next bar's open, not the signal price) and short borrow costs. Walk-forward windows (train and test, rolled forward), a minimum trade count, and a fixed parameter search with a penalty for too many parameters. Done when out-of-sample results show expectancy, profit factor and max drawdown after costs, with tests. |
| MB-03 | done | P2 | Claude | Claude | 2026-12-10 20:12 | Momentum breakout, Phase 4. Fakeout filters, each one on or off and measured one at a time by expectancy after costs, not win rate: close above the level, sustained volume, holding a retest, relative strength against the index, overhead supply, gap and extension limits, market trend (index above its 50-day average), and trades per day. Done when the backtest shows a filter-impact table, with tests. |
| MB-04 | done | P2 | Claude | Claude | 2026-12-10 20:12 | Momentum breakout risk module. A separate module that can veto any order: risk per trade, maximum position (% of equity and % of average daily volume), maximum concurrent positions, maximum exposure per sector, a daily loss kill switch, a weekly drawdown limit, trades per day, a cash buffer, margin off by default, and pauses on a VIX level or market breadth. Done when every veto goes to the journal, with tests. |
| MB-05 | done | P3 | Claude | Claude | 2026-12-10 20:12 | Momentum breakout, Phase 6. Success criteria are set before the run and locked afterwards: expectancy after costs out of sample, profit factor, maximum drawdown, paper results within a set distance of the backtest, and a minimum number of trades. A drift alert fires when live paper results move away from the backtest. The trade journal records the setup, regime, filters passed and R-multiple. Done when the criteria and the drift alert work on paper, with tests. Live money stays behind its Admin switch. |
| POS-04 | done | P1 | Claude | Claude | 2026-12-10 21:00 | Owner request: better Positions settings in all views. The gear holds every setting for both pages and both views: combined or grouped, how sections start, the columns shown, row spacing, the detail lines, hiding small positions (still in the totals), expand or collapse all, and a reset. Kept for each member. Done: public/pages/posgroup.js cleanPrefs and settingsDialog, posbox.js, test/posgroup.test.js. |
| POS-03 | done | P1 | Claude | Claude | 2026-12-10 20:05 | Owner request: a gear on #/positions with a "Group by strategy" setting, remembered for each user. Each strategy gets its own section with its name, paper or live status, total value, day change and P&L, and positions opened without a strategy go under "Unassigned". The strategy totals add up to the combined total. Positions can be assigned or moved from the position's detail view, and each move is written to the audit log. The sections stack and collapse on phones. Done with tests for grouping, totals, moves and Unassigned. Done: public/pages/posgroup.js, src/trading/posstrategy.js, test/posgroup.test.js. |
| HOME-02C | done | P2 | Codex | Claude | 2026-12-10 19:20 | Split from HOME-02. Passive vs active, live: an index-fund paper portfolio against the member's own active paper trading since the same date, after costs. Done when the comparison shows on #/wealth with a test. Done: #/wealth?tab=passive, src/wealth/passive.js, test/passive-active.test.js. |
| APP-01 | done | 13 | Codex | Claude | 2026-12-10 18:36 | Phase B (performance). A smaller app.js: Home and settings load as lazy files (PRO_REVIEW #20). Done when the first-load JS is at least 25% smaller and the e2e tests pass. |
| PERF-02 | done | 13 | Codex | Claude | 2026-12-10 18:15 | Phase B (performance). A smaller subset of the font (the only performance miss, 334 ms against 300 ms). Done when the subset is served, every supported language still renders, and the sizes are recorded in PERFORMANCE.md. |
| OPT-01 | done | 30 | Codex | Claude | 2026-12-10 18:11 | Phase 3, options (registry O-04, O-07). IV rank and percentile from stored IV history (open interest by strike and max pain are done in O-08). Done when the options desk shows them with tests. See docs/FEATURE_REGISTRY.md. |
| TAPE-01 | done | 31 | Codex | Claude | 2026-12-10 18:02 | Phase 1 extra (registry T-08). Time and sales from the trade stream, with size filters. Done when the trade page shows the tape with a test. See docs/FEATURE_REGISTRY.md. |
| POS-02 | done | P1 | Claude | Claude | 2026-12-10 17:54 | Owner request: on Positions, next to Equalize, "Add cash evenly" (cash split evenly across holdings, a percentage or a dollar amount) and "Trim all" (sell a percentage or a dollar amount of every holding evenly), trades under $1.00 skipped, and a more professional toolbar. Done when both place orders after a preview and the password, with tests. |
| FUND-02 | done | P2 | Claude | Claude | 2026-12-10 14:20 | Phase 2, fundamentals (registry F-07). A fair-value range from multiples (P/E, EV/EBITDA, P/S against the stock's own five-year history and its sector), each input changeable by the member, next to the DCF on the Valuation view. Done when the range and its inputs show with tests. |
| HOME-02B | done | P2 | Claude | Claude | 2026-12-10 14:40 | Split from HOME-02. AI hedge-fund style strategies (long/short factor, market-neutral pairs, risk parity) run on paper with live results since start, each with its rules, drawdown and a no-promise note. Done when three strategies run on paper with a results table and tests. Already built: src/ai/aifunds.js (#/aifunds), market-neutral momentum, hedged leaders, all-weather trend and multi-strategy on paper with results. |
| HOME-02D | done | P2 | Claude | Claude | 2026-12-10 14:40 | Split from HOME-02. AI news trading on paper: each morning the AI names the stock it predicts will gain most from the news, buys a small paper position and closes it at the end of the day; every pick and result is kept, wins and losses. Done when a week of picks shows with results and tests, labelled paper only. Already built: src/market/newspicks.js (#/newspicks), the AI morning news picks: paper by default, closed before the close, every day kept with losses. |
| HOME-02 | done | 7 | Codex | Claude | 2026-12-10 14:08 | Owner item 5. Home charts and tools: a better P/E view and a high-P/E-with-solid-earnings scanner, paper futures, AI hedge-fund style strategies with live paper results, AI diversification, mutual funds, passive vs active with live results, supply and demand per stock, high-frequency trading research and paper simulation, AI news trading (including a daily paper strategy on the predicted biggest gainer), fundamental and technical analysis, dividend investing and an AI high-dividend paper strategy, an interest-rate view, and a pre-buy confirmation with the company overview, earnings and rates. Split into rows as each starts; mutual funds and futures are needs-legal-review for anything beyond paper. Done when each part is its own row and the first two (the P/E view and scanner, the pre-buy confirmation) are live with tests. |
| ONB-01 | done | 12 | Claude | Claude | 2026-12-10 13:53 | Phase B. Onboarding with the language choice at sign-up and the setup assistant in the chat. Done when the e2e sign-up covers both. |
| GIVE-02 | done | 11 | Claude | Claude | 2026-12-09 20:48 | Owner item (Daffy). Members connect their own Daffy key (stored encrypted per member, revocable) and see their fund next to their portfolio; read only until L-DAFFY is signed off. docs/research/daffy.md. Done when the member page, encrypted storage and tests are on main, and the key never leaves the server. |
| FUND-01 | done | 10 | Codex | Claude | 2026-12-09 20:34 | Phase 2, fundamentals (registry F-08, F-10, F-07). A DCF with the member's own inputs (defaults from filings, labelled an illustration), and Piotroski and Altman scores from SEC data, explained. Done when the stock page shows them with tests. See docs/FEATURE_REGISTRY.md. |
| O-08C | done | P2 | Codex | Claude | 2026-12-09 20:13 | Draw the open-interest levels (call wall, put wall, max pain, gamma flip) on the price chart as labelled dashed lines from GET /api/optdesk/levels/:u, behind a chart toggle. Done when the toggle draws them with a test. |
| FEAT-03 | done | 11 | Codex | Claude | 2026-12-09 20:05 | Congressional PTR tracker (I-03), from docs/research/insider-congressional.md: House + Senate table with amount ranges, 45-day lag label, official filing links, not-advice copy. Done when the page and tests are on main and the registry row is updated. Done as I-03 (House, 1f2263b) and I-03S (Senate, bc9c217). |
| I-03S | done | P2 | Claude | Claude | 2026-12-09 20:06 | Senate congressional trades: read the Senate eFD PTR search (accept-terms session) into congress_tx with chamber Senate. Done when Senate rows show on #/congress with tests. |
| O-08 | done | P2 | Claude | Claude | 2026-12-09 18:46 | Open-interest and gamma levels by strike on the chart (an estimate, labelled), from the options chain. Done when the chart shows labelled open-interest levels, with tests. |
| S-16 | done | P2 | Codex | Claude | 2026-12-09 17:17 | Sector rotation: relative strength of the 11 sector funds over 1, 3 and 6 months, built on REGIME-01. Done when the sector rotation table is on a page with tests. |
| AL-07 | done | P2 | Codex | Claude | 2026-12-09 17:11 | Insider transaction alerts: a Form 4 on a watched symbol sends an in-app alert (builds on S-11). Done when a watched symbol's Form 4 creates an alert, with a test. |
| I-03 | done | P1 | Claude | Claude | 2026-12-09 17:05 | Congressional trades tracker from the House and Senate periodic transaction reports (plan in docs/research/insider-congressional.md). Done when filings are parsed, stored and shown on a page with tests. |
| MOMO-01 | done | P1 | Claude | Claude | 2026-12-09 16:49 | Momentum ranking (12-1 and 3-month returns, distance from the 52-week high, trend) with an optional paper hold-top-N and preset stop and target (docs/research/feature-gap-2026-12.md). Done when a ranked list and a paper hold-top-N with tests. |
| REGIME-01 | done | P1 | Claude | Claude | 2026-12-09 16:30 | Market regime and volatility analytics: trend, compression/expansion, support/resistance, sector breadth (owner feature list, item 3) |
| PRICE-02 | done | 10 | Claude | Claude | 2026-12-09 16:13 | From RES-04 (docs/research/pricing-ladder-review.md). Plans page and homepage prices: a "software, not a broker" line, the renewal price and a cancel link next to each plan, a small-account note, and the credit cost shown before each AI action. Prices still come only from Admin → Prices. Done when the page gate passes at 390 and 1280 and a test checks the lines. |
| SCHED-02 | done | 1 | Claude | Claude | 2026-12-09 16:01 | Owner request 2026-12-09. Scheduled closes run while the member is signed out on every device, and scheduled orders show with the real orders on Orders (the account chosen in the side panel) and the Trade card. Done when a test signs out everywhere and the orders still run, and the rows show at 390 and 1280. |
| TREND-04 | done | 6 | Codex | Claude | 2026-12-09 13:54 | Trend (docs/research/tech-trends.md 7.2). Overnight per symbol: the ticket and stock page say whether the symbol trades in the overnight session at the member's broker (from the broker's asset data, else "check with your broker"), and the session help mentions the exchanges' 23/5 start on 2026-12-06. No order changes. Done when the label shows for a mocked overnight and non-overnight symbol in a test. |
| RES-04 | done | 5 | Grok | Claude | 2026-12-08 23:44 | Market-realism review of the price ladder (DECISIONS.md MP-3: Pro $14.99, Elite $39.99, Ultimate $89.99, Institutional from $499) against TradingView, Robinhood Gold and AI trading tools today. Done when docs/research/pricing-ladder-review.md lists what to keep or change, with dated sources. See docs/FEATURE_REGISTRY.md. |
| FEAT-01 | done | 11 | Claude | Claude | 2026-12-08 19:00 | Phase B. Dividend scanner: about 2,000 symbols, yield, safety, growth and scores, labelled not advice. Done when the scanner page and its tests are on main. |
| TREND-03 | done | 5 | Claude | Claude | 2026-12-08 13:53 | Trend (docs/research/tech-trends.md 7.1). Agent allowance: each agent token gets its own limits (largest order, most spent per day, orders per day, optional symbol list) checked on the server before the member's boundaries and approvals, plus one "stop all agents" switch on the Agents page. Paper by default; real money keeps the live switch and step-up. Done when the MCP order tool refuses an order over the allowance with the reason, the stop switch blocks every agent, and tests cover both. |
| RES-07 | done | 5 | Grok | Claude | 2026-12-08 13:47 | Update docs/research/tech-trends.md with the newest trading-app technology (AI agents, 24/5 and weekend trading, tokenized assets, new order types, security incidents), each with a dated source, and say which two ideas Brightolio should build next. Done when the note is updated and the two ideas are written as ready rows in the hand-off. |
| PAGES-01 | done | 8 | Codex | Claude | 2026-12-08 14:05 | The GitHub Pages deploy fails with "No artifacts named github-pages". Done when a Pages run is green. Green since 762cb96, but 28a0514 hit the same transient GitHub error (artifact metadata fetch), so pages.yml now waits and retries the deploy once. |
| MEAS-01 | done | 9 | Claude | Claude | 2026-12-08 04:57 | Measurement in Admin (docs/research/growth-plan.md): free-to-Pro conversion, the AI-credit attach rate, churn, and support tickets about surprise charges. Done when Admin shows the four numbers from the database, with tests on the math. |
| AI-01 | done | 8 | Claude | Claude | 2026-12-08 04:44 | Phase B. AI usage and caps in Admin: spend and tokens per day and month per provider, a monthly cap per provider ($0 default for per-use billing), and calls stop at the cap with a clear reason. Done when the tests with mocks pass. |
| TRUST-02 | done | 7 | Claude | Claude | 2026-12-08 04:32 | Phase B. Passkeys (WebAuthn) as a sign-in option and two-factor sign-in, with the site-wide "Require two-factor sign-in" switch of SEC-01. Done when passkey sign-up and sign-in work in the e2e tests. |
| RES-06 | done | 3 | Grok | Claude | 2026-12-08 04:04 | Confirm the six asset profiles marked needsReview in src/market/asset-profiles.js (ANT, SPCX, AIPO, LLYVA, IDGT, DTCR; docs/ASSET_PROFILES_FEATURE.md): the issuer or company, a 2-3 sentence plain overview, 3-5 holdings or products, with a dated source each. Done when the note docs/research/asset-profiles-check.md has all six, for Claude or Codex to update the data file. |
| AITOOLS-06 | done | 6 | Claude | Claude | 2026-12-07 23:44 | Rank 6 on docs/research/ai-tools.md: watch agents (registry A-18). A standing instruction in plain words ('tell me if NVDA closes under its 50-day average') turned into an existing rule alert, shown back before it is saved. Off by default; alerts only, never orders. Done when #/agents saves one from words and a test covers the parsing. |
| AITOOLS-05 | done | 6 | Claude | Claude | 2026-12-07 18:46 | Rank 5 on docs/research/ai-tools.md: my brief (registry A-17). The morning brief cut to the member's own holdings and watchlist: their earnings dates this week, their headlines, their sector moves. Facts listed without AI; AI may only summarise, with its evidence line. Done when #/brief shows a 'Your holdings' section from the paper account and a test covers it. |
| AITOOLS-04 | done | 6 | Claude | Claude | 2026-12-07 17:45 | Rank 4 on docs/research/ai-tools.md: why it matched (registry A-04). On each one-tap scan match (SCAN-02) and saved-scanner hit: the bar that triggered it, volume against its 20-day average, and that day's headlines with sources. Figures from rules; AI may only write one sentence, with its evidence line. Done when a scan match on #/scanner opens its reasons and a test covers them. |
| AITOOLS-03 | done | 6 | Claude | Claude | 2026-12-07 17:38 | Rank 3 on docs/research/ai-tools.md: risk alerts in words (registry A-08). A daily rule check of the member's own account: one position over a set share of the account, earnings before an option's expiry, several holdings that move together, margin-call distance. Rules decide; AI may only write the sentence. Off by default per member, paper first. Done when #/riskview shows the checks for the paper account and a test covers each rule. |
| AITOOLS-02 | done | 6 | Claude | Claude | 2026-12-07 17:30 | Rank 2 on docs/research/ai-tools.md: the journal coach (registry A-12). A weekly read of the member's own closed trades: losers held longer than winners, size after a loss, trades outside the plan's hours, results by setup. Statistics alone with no AI; AI only writes the sentences, with its evidence line and not-advice note. Done when #/insights shows it from paper trades and a test checks the statistics. |
| AITOOLS-01 | done | 6 | Claude | Claude | 2026-12-07 17:22 | Owner item 9. New AI tools, most user value first (a shortlist ranked in docs/research/ai-tools.md, then built one by one, each with its evidence line and not-advice note). Done when the list is written and the first tool is live. |
| CI-01 | done | 5 | Codex | Claude | 2026-12-07 17:14 | Fix the Deep check (its issue-opening step). The clean-check part is done: the ai/ allowlist is on main (dc4d309), the same rule as the prepared branch ai/grok-ci-01-clean-check, which is superseded. Done when the Deep check is green on main. |
| SCAN-02 | done | 6 | Codex | Claude | 2026-12-07 17:13 | Phase 2, scanners (registry S-04, S-05, S-06, S-07). One-tap presets: unusual volume (relative to the 20-day average), breakout (52-week high, range), momentum and penny stocks (with liquidity and risk notes). Done when each preset runs on #/scanner with a test. See docs/FEATURE_REGISTRY.md. |
| AIP-01 | done | 3 | Codex | Claude | 2026-12-07 16:57 | Phase A. The AI picks honesty UI (docs/research/ai-picks-review.md): on the AI morning picks and AI portfolios, an always-visible not-advice line, a track-record strip that includes losses, and a short methodology note. Done when each page shows all three and a test checks them. |
| UX-03 | done | 2 | Claude | Claude | 2026-12-07 16:47 | Owner item (2026-12-07): the Market Overview sections, the design system and the page layouts at 390 and 1280. (1) A market treemap: the largest US companies by sector, sized by market value and coloured by today's move (registry S-19). (2) World markets, rates, the dollar and commodities through funds named as stand-ins (M-11, M-08). (3) Console errors and layout problems found on the pages touched. Done when the overview shows both, the page gate passes and the e2e checks them. |
| CHART-01 | done | 3 | Codex | Claude | 2026-12-07 13:58 | Phase 1, charting (registry T-05, T-04). Linked symbol, timeframe and crosshair across the 2- and 4-chart layouts, and drawings saved to the account instead of the device. Done when the e2e chart flow covers both and the rows are updated. See docs/FEATURE_REGISTRY.md. |
| LADDER-01 | done | 4 | Claude | Claude | 2026-12-06 19:01 | Phase 1, terminal (registry T-16, the rest of it). A price ladder on the Trade page: price levels around the last price with the bid and ask (top of book for stocks, full depth for crypto from /api/alpaca/data/orderbook), click a level to fill the ticket with a limit order at that price (never sent without the review), paper first. Done when unit tests cover the levels and the click-to-ticket, the page gate passes at 390 and 1280, and T-16 is done in the registry. See docs/research/tech-trends.md §4. |
| UX-02 | done | 2 | Claude | Claude | 2026-12-04 18:52 | Owner item: a modern, professional refresh: colours with clear contrast in light and dark, consistent spacing, one clear purpose and order per page, less clutter; on phones stacked content, large tap targets, no sideways scroll, short navigation; on desktop side-by-side panels with the key numbers above the fold. Done when each page, refreshed one by one, passes the gate at 390 and 1280 px. |
| HOTKEY-01 | done | 4 | Codex | Claude | 2026-12-04 13:47 | Phase 1, terminal (registry T-16). Configurable trading hotkeys (buy, sell, cancel all, flatten), off by default, paper first, and the usual step-up before any real-money order. Done when unit and e2e tests cover paper and the live step-up. See docs/FEATURE_REGISTRY.md. |
| TREND-02 | done | 4 | Codex | Claude | 2026-12-03 17:23 | Trend (docs/research/tech-trends.md 2). Overnight session: a clear session label and a session-aware ticket (limit orders only, wider spreads and a risk note outside regular hours), with paper support. Done when the ticket shows the session, refuses market orders overnight, and tests cover each session. |
| TREND-01 | done | 3 | Claude | Claude | 2026-12-03 16:57 | Trend (docs/research/tech-trends.md 1). A Brightolio MCP server for members' own AI agents: read the account and place paper orders, scoped per agent and revocable, with an approve step; real money stays behind the live switch and step-up. Done when an agent can list positions and place a paper order with approval through MCP, with tests for scopes and revocation. |
| ASSET-01 | done | 1 | Claude | Claude | 2026-12-03 13:53 | Owner priority (docs/ASSET_PROFILES_FEATURE.md, 2026-12-01). Click any ticker for a company or fund profile drawer: asset type, sector, overview, key products or holdings, a risk banner on leveraged funds, the member's position with a concentration warning over 15%, and a fallback for unknown tickers; the 46 seed tickers in src/market/asset-profiles.js. Done when the drawer opens from portfolio, watchlist and search tickers, tests cover the data and the warning, and the registry row is in. |
| SECT-01 | done | 1 | Claude | Claude | 2026-11-30 14:09 | Owner item: a sector-by-sector view on Market Overview with more tickers per sector (the sector fund and its largest companies with the day's move), no duplicate symbols anywhere on the page. Done when it is on #/markets with a no-duplicates test. |
| LETF-01 | done | 1 | Claude | Claude | 2026-11-30 14:06 | Owner item (2026-11-30): a leveraged ETF section in Market Overview, grouped by type (broad market, tech, semiconductors, financials, health care, energy): the day's move, the leverage multiple, the underlying index, the source and time of every price, one row per symbol, and a clear risk note (high risk, for experienced investors, daily reset; never "safe"). Done when it is on #/markets with tests and the gate passes at 390 px. |
| VAL-02 | done | 2 | Claude | Claude | 2026-11-30 13:46 | Equity research: the portfolio fundamentals view. For the member's holdings, the weighted P/E, earnings growth, dividend yield and sector mix, side by side with the S&P 500, from SEC filings and today's prices, each figure explained, not advice. Done when it is on the portfolio page with tests and the page gate passes at 390 px. |
| QA-03 | done | 2 | Codex | Claude | 2026-11-30 03:44 | Owner item 10. Check every page at 390, 768 and 1280 px (the page gate plus a click-through), and fix layout and broken features. Done when the gate passes on all pages and the click-through finds nothing broken. (SWEEP-01 did the page-load part on 2026-11-29: gate on all 90 pages and an error sweep of all 135 routes at 1280 and 390 px, clean; the click-through of buttons and forms is what is left.) |
| UX-01 | done | 5 | Claude | Claude | 2026-11-30 01:59 | Owner item 3 (redesign). A professional layout for desktop and small phones: simple navigation, a "how to earn" path, company categories (healthcare, finance and so on), and a company overview before any buy. Done when the page gate passes at 390 px and the overview shows before every buy. |
| MOVE-01 | done | 4 | Claude | Claude | 2026-11-30 00:00 | Owner item 3 (news). AI news and sentiment panel: why a stock or an index moved, from the companies that drove an index move (contribution by weight) and the news about them, not just the index percentage. Done when the panel names the top contributors and their news, with tests. |
| PNL-02 | done | 4 | Claude | Claude | 2026-11-29 23:44 | Owner item 6. The Home AI analysis box reads the portfolio and open positions and explains which factors moved today's P&L, from news and research on the holdings and the market (builds on src/wealth/pnlwhy.js). Done when each holding's move cites its news or the market factor, with tests. |
| PAPER-02 | done | 3 | Codex | Claude | 2026-11-29 18:55 | Owner item 7. Everyone can run every advanced algorithm and AI strategy in paper mode (free plan included); paid plans only change limits and live money. Done when a test signs up a free member and starts each one on paper. |
| README-02 | done | 3 | Claude | Claude | 2026-11-29 18:36 | Owner item 4. The private README (Admin → README): a short "Active work" section built from the board (no duplicates), and the Admin setup list ranked most important first, both regenerated on every deploy. Done when both sections come from the code with a test for duplicates. |
| ASK-01 | done | 2 | Claude | Claude | 2026-11-29 18:22 | Owner item 1. Admin "Ask AI" box: the owner types upgrade requests in plain English; each is saved, exported to ai/requests.md (no private data) for every assistant to read at each push, and each request shows its status (new, queued as <ID>, in progress, done). Done when the box, the file and its test are in. |
| ALP-02 | done | 2 | Claude | Claude | 2026-11-29 18:22 | Owner item 11. Clean up the Alpaca integration (one place for connect, status and help), and a "Contact Alpaca" button in black on Alpaca yellow with an Alpaca mark. Done when the Alpaca pages share one connect flow and the button is in, with tests. |
| SWEEP-01 | done | 1 | Claude | Claude | 2026-11-29 18:04 | Owner item 12. Full error and bug sweep (beta: no sign-off needed): server errors in the logs and tests, console errors on every page, broken buttons. Each bug found is fixed and pushed with a test. Done when a sweep finds none left. |
| FIX-04 | done | 1 | Claude | Claude | 2026-11-29 17:44 | Owner item 8. The market overview on #/trade shows a symbol twice when it has no separate name ("SPY SPY"). Done when each tile shows the symbol once, with a test. |
| DATA-01 | done | 3 | Codex | Claude | 2026-11-29 13:49 | Phase 1, data (registry SEC-16, T-01). Label every delayed or end-of-day figure "Delayed" or "End of day" with its source, from one helper. Done when a test finds no unlabelled delayed quote on the trade, chart, scanner and stock pages. See docs/FEATURE_REGISTRY.md. |
| FIX-03 | done | 1 | Claude | Claude | 2026-11-29 06:22 | The page gate fails on #/trade with unchanged code: the date-picker days and the "(in 10d 22h)" countdown change with today's date, so its figures check depends on the day it runs. Done when gate.sh passes on app/trade on two different dates (test it with a fixed clock) and the countdowns and picker days are excluded like other clocks. |
| REV-02B | done | 2 | Codex | Claude | 2026-11-29 06:15 | Follow-up of REV-02 (PR #60): label the paid controls on the 10 most-used pages by Admin → Analytics route counts, and add a test that every entry in public/paid-controls.js matches a server check (upgrade() or needPlan()). Done when both are in. |
| JRN-01 | done | 8 | Codex | Claude | 2026-11-28 23:46 | Phase 2, trade journal (registry J-08, J-04). Performance by hour and weekday, and a private note, mood and plan per trade. Done when #/insights shows both with tests. See docs/FEATURE_REGISTRY.md. |
| ALERT-01 | done | 7 | Codex | Claude | 2026-11-28 18:42 | Phase 2, alerts (registry AL-05, N-13, AL-02). News alerts for watched symbols and a one-tap volume-spike alert, through the existing email and text channels and push once APP-02 lands. Done when tests cover the trigger and the opt-out. See docs/FEATURE_REGISTRY.md. |
| FIX-01 | done | 1 | Codex | Claude | 2026-11-28 13:43 | The page gate's homepage FAQ answers at 1440 px are sometimes read as "no longer visible" (seen twice, passes on rerun). Done when the gate waits for the FAQ to settle and three runs in a row pass. See docs/FEATURE_REGISTRY.md. |
| FEAT-02 | done | 10 | Claude | Claude | 2026-11-27 23:48 | Insider Form 4 tracker (S-11 + I-04), from docs/research/insider-congressional.md: market buys list, cluster filter, per-symbol strip, EDGAR links, lag and not-advice copy, Plus alerts optional. Done when pages and tests are on main and registry rows are updated. |
| SCAN-01 | done | 5 | Claude | Claude | 2026-11-27 18:47 | Phase 2, scanners (registry S-02, S-03). Premarket and after-hours scanners: gappers and volume from 4:00 New York time and after the close, each figure labelled real time or delayed. Done when both scanners are on #/scanner with tests and the rows are updated. See docs/FEATURE_REGISTRY.md. |
| AI-04B | done | 2 | Codex | Claude | 2026-11-27 15:37 | Follow-up of AI-04 (registry A-19): add the evidence line (src/ai/ai-evidence.js evidence(), shown with H.evidenceHtml) to the AI morning picks, AI signals and the options desk's AI strategist and contract explainer. Done when test/ai-evidence.test.js also checks those routes and A-19 is done. See docs/FEATURE_REGISTRY.md. The loop runs so far failed only because GitHub refused to open the pull request (OWN-08). |
| LOOP-01 | done | 0 | Claude | Claude | 2026-11-27 15:28 | The loop without the owner: GitHub settings checked, the owner-approved gate removed, Owner later, the Unfinished tasks overview, batch pull requests. Done in 5271077. |
| PRICE-01 | done | 0 | Claude | Claude | 2026-11-27 15:28 | Prices only from Admin → Prices (currency, effective date, history) and the Stripe live switch; no price in the code. |
| REV-03 | done | 4 | Claude | Claude | 2026-11-27 13:46 | Phase A. Honest trial-end notices: in-app 3 days and 1 day before a trial ends, with the price and a one-tap cancel; no countdowns. Done when tests cover the timing, the copy and the opt-out, and real email is sent only with the user's comms opt-in. |
| AI-04 | done | 2 | Claude | Claude | 2026-11-27 00:31 | Phase 1, AI (registry A-19). Every AI answer shows the data and sources it used and a plain confidence line, and never promises profit; one shared helper for chat, stock summaries, picks and tools. Done when a test fails on an AI answer without sources or confidence, and A-19 is done in the registry. See docs/FEATURE_REGISTRY.md. Done in 447c3c1 for chat, stock summaries, Why your P/L moved and AI tools; the rest is AI-04B. |
| APP-02 | done | 1 | Claude | Claude | 2026-11-27 00:31 | Phase 1 (master plan section 18). The installable web app for iPhone, Windows and Mac (registry AP-02, AP-03, AP-04, AL-12, AP-06): an install guide per device, Web Push for alerts (opt-in per alert, keys in Admin → Keys), and watchlists that open offline. A native app or desktop wrapper stays a later row (DECISIONS.md MP-6). Done when push and the offline watchlist are tested and the registry rows are updated. See docs/FEATURE_REGISTRY.md. |
| MP-01 | done | 0 | Claude | Claude | 2026-11-27 00:06 | The master plan (docs/research/master-plan.md): save it, map its documents to what exists (MASTER_ROADMAP, FEATURE_REGISTRY, SYSTEM_ARCHITECTURE, SECURITY_REQUIREMENTS), the feature registry with its coverage test, one price ladder, the legal and data gates, and the queue by the plan's phases. Done when all are on main and the queue holds about 20 ready rows linked to the registry. |
| REV-02 | done | 2 | Codex | Codex | 2026-11-27 00:02 | Phase A. "Unlock with Pro" labels on paid-only controls before they are pressed, from one list of paid features (PR #60, Codex). Done when PR #60 is merged and deployed. Merged as PR #66 (4384872). |
| REV-01 | done | 1 | Claude | Claude | 2026-11-27 00:02 | Phase A. Most of it exists: plans with yearly billing (10× monthly, about 17% off), the comparison table, AI credits (monthly allowance, packs of 500/3,000/12,000, Stripe checkout, Admin → Money). Left: move the plan prices to the Hybrid option (docs/research/pricing.md: Pro about $12–15, Elite about $39–49) in src/trading/fees.js and scripts/home.py (then python3 scripts/pages.py and the pinned prices in the tests), and guard checkout so it refuses while the Stripe price differs from the plan table until the owner re-runs Stripe setup; Stripe stays in test mode. Done when the pages, the plan table and checkout show one price, a test covers the guard, and the page baseline is refreshed for the new figures. Done in MP-01: the price ladder (DECISIONS.md MP-3) and the checkout price guard (04f9fa6). |
| TRUST-01 | done | 6 | Codex | Claude | 2026-11-27 00:02 | Phase B. A public status page (/status): uptime from /healthz history, the last incidents, and data-provider health, without internal details. Done when it is linked in the footer and tested. Already built: src/admin/trust.js and /status (registry SEC-10). |
| RES-03 | done | 10 | Grok | Grok | 2026-11-26 22:13 | Insider and congressional tracker research (S-11, I-04, I-03). Done when docs/research/insider-congressional.md lists sources, competitors, product recommendations and FEAT-02/FEAT-03 done-when rows. |
| QA-02 | done | 0 | Claude | Claude | 2026-11-26 19:37 | The page gate (release-gates.yml: disclosures, figures, controls, accessibility at four widths) fails on main itself against its 2026-11-16 baseline (test/golden/layout-baseline.json), so no branch can merge automatically. A run of 4 pages on main: 22 disclosure, 16 figure and 52 control differences (for example the homepage webhook sentence, and the Orders note on Day orders after the 4 PM close). Review each difference: restore every disclosure that was lost by mistake; then regenerate the baseline (test/layout/run.mjs) for the intended changes only, with the list in DECISIONS.md. Done when the page gate passes on main and on PR #60. |
| TEAM-03 | done | 1 | Claude | Claude | 2026-11-26 18:53 | The Claude → Grok → Codex chain: an unfinished task moves on at a usage limit (paused with the reset time), Grok can code within its cap, Codex through GitHub, the chain waits for the first reset; task pull requests merge themselves when the required checks pass (owner-approved label for workflows, legal, secrets, live billing, live money); the chain in Admin → Work status. Done when the tests for each step pass. |
| SEC-01 | done | 1 | Claude | Claude | 2026-11-26 18:53 | Site-wide "Require two-factor sign-in" in Admin → Security, off by default: scope (admins, live-trading accounts, everyone), a grace period with a "Set up now" banner, passkeys count, step-up and audit for the switch, an admin lock-out check, and recovery codes. Done when the tests for every rule pass. |
| SMOKE-01 | done | 0 | Claude | Claude | 2026-11-26 16:32 | End-to-end test of the AI inbox (the path Grok's results take): a hand-off through the AI hand-off form is checked and committed to the board by ai-inbox.yml. Done when the test issue is closed with the hand-off on the board. |
| TEAM-02 | done | 0 | Claude | Claude | 2026-11-26 16:08 | The loop without paid keys: Codex through its GitHub integration (@codex tasks and reviews, on the ChatGPT plan), Grok through grok.com with its GitHub connection plus an AI hand-off inbox (an issue form, committed by a workflow), and Claude through the subscription token. Done when ai-loop.yml, the inbox workflow, the prompts and the rules work without OPENAI_API_KEY or XAI_API_KEY, and tests cover them. |
| TEAM-01 | done | 0 | Claude | Claude | 2026-11-26 15:41 | Three-assistant loop: rules, board, ai/status.json, prompts, Grok provider, Admin work status, ai-loop.yml. Done when all are on main and npm test passes. |
| RES-02 | done | 17 | Grok | Grok | 2026-11-26 15:37 | A second opinion on the AI morning picks and AI portfolios: are the disclosures, sources and loss records clear and honest? Done when docs/research/ai-picks-review.md lists the findings, for Claude or Codex to fix. |
| RES-01 | done | 6 | Grok | Grok | 2026-11-26 15:33 | Pricing and competitor research: plans and prices of the top retail platforms (public sources, with dates and links). Done when docs/research/pricing.md lists each one and gives 3 pricing options for Brightolio, with their trade-offs. |
| PERF-01 | done | 0 | Codex | Codex | 2026-11-26 14:10 | Stock cards precomputed for the starter symbols and shared across workers (5c80fec). |
| OPS-01 | done | 0 | Claude | Claude | 2026-11-26 13:55 | The Render files are removed after the DNS cutover. |
| PERF-00 | done | 0 | Claude | Claude | 2026-11-25 16:33 | Performance phase 2: CPU pool, shared caches, load test passing (PERFORMANCE.md). |

## Owner later

Things only the owner can do, whenever it suits. **None of them blocks a task:** the work goes on around them, and each one only turns on something that stays off until then.

**Skipped for now (the owner's order, 2026-12-07):** OWN-01 to OWN-09 and OWN-10 below. The assistants don't block on them, don't ask about them and don't try to do them: a feature that needs one is built behind an Admin switch that is off by default, with its last step written here; a workflow that can't open a pull request pushes its task branch and the loop goes on. ai/task-device stays on its branch, unmerged.

| ID | What only the owner can do |
| --- | --- |
| OWN-01 | In the Render dashboard, remove the custom domain app.brightolio.com, then suspend the service. |
| OWN-02 | GitHub: delete the secret RENDER_DEPLOY_HOOK_URL, and set the variable APP_URL to https://app.brightolio.com. |
| OWN-03 | Off-site backups: create an Oracle Object Storage pre-authenticated write URL and save it as OCI_BACKUP_PAR_URL in Admin → Keys. Backups are only on the server until then. |
| OWN-04 | Removed 2026-12-09: the owner dropped the legal sign-off step. Legal-flagged features stay behind their off-by-default switches in Admin → Security → Legal gates; the owner turns one on when they choose. |
| OWN-05 | To run the loop without paid keys: (1) Claude: run `claude setup-token` and add the repository secret CLAUDE_CODE_OAUTH_TOKEN; (2) Codex: connect Codex (chatgpt.com/codex) to this repo, turn on code review, set the repository variable CODEX_GITHUB=1, and optionally add CODEX_MENTION_TOKEN (your token, Pull requests: write) so @codex comments come from you; (3) Grok: connect GitHub in Grok's settings and paste ai/prompts/grok.md. Per-use keys (XAI_API_KEY, OPENAI_API_KEY) stay optional, behind the $0 caps. |
| OWN-06 | Market data licenses before paying customers see licensed data (registry flag `licensed`, LEGAL_REVIEW.md L-MP): real-time consolidated quotes, Level II, OPRA options, options-flow and dark-pool vendor data, live transcripts and estimates. Until then only free and allowed sources are shown, labelled delayed. |
| OWN-07 | Pro is $9.00 a month since 2026-12-22 (PLAN-01). To charge real cards: (1) Admin → Keys: the live Stripe secret key; (2) Admin → Prices → Stripe live: tick "Charge real money through Stripe"; (3) Admin → Money & fees → Stripe: press "Finish setup" and check it says "Customers can pay". Credit packs still have no price. |
| OWN-08 | GitHub → Settings → Actions → General → Workflow permissions: choose "Read and write permissions" and tick "Allow GitHub Actions to create and approve pull requests". Until then the AI loop pushes task branches and the gates merge them without a pull request (Codex through @codex needs the pull request). |
| OWN-09 | Device bench test (DEV-CYD): the device stream stays on ai/task-device until you say so. When you want to test your board: tell Claude to merge it into main (the Flash page then appears in Admin → Devices; admins only, paper only), or flash by hand with docs/device/first-flash.md Option B. Then run docs/device/bench-test.md and note each step's result in the hand-off form. |
| OWN-10 | Open pull requests #86 (docs: the professional trading roadmap and 2026 industry trends) and #68 (assistant usage-limit hand-offs): review them and merge or close them when it suits. The assistants leave both open and unchanged. |
| OWN-12 | The backup server (SEC-09) runs and is copied every 30 minutes (made by Claude through Oracle's API, 2026-12-14). Left for the owner, none blocking: (1) set the variable ORACLE_STANDBY_HOST to the backup's new IP (the oracle-standby runs show it in a warning; until then each run looks it up through Oracle's API, about a minute longer); (2) delete the secret ORACLE_STANDBY_SSH_KEY (it holds a key the backup does not use; the main key works); (3) billing: the account runs more ARM CPUs than the Always Free allowance (4 CPUs / 24 GB) because of another project's instance, so Oracle may charge for the excess: check Billing → Cost analysis. Optional: a short DNS TTL for app.brightolio.com. |
| OWN-11 | AI spend caps (AI-01): providers billed per use (Claude, ChatGPT, Grok) now start at a $0 monthly cap, so if the app used one of them, its AI features use the free providers (Groq, Gemini, OpenRouter) instead, or stop if none is set. To keep Claude or ChatGPT: Admin → AI & privacy → AI usage and caps, set a cap and, for ChatGPT, its real rate. Nothing blocks a task. |
| OWN-14 | Links in texts and emails open the Play Store copy of the app (MOBILE-24): add Google's app-signing certificate SHA-256 (Play Console → Test and release → App integrity) to `ANDROID_CERT_SHA256` in Admin → Keys, next to the upload key's, comma-separated. Until then those links open the website, as now. |
| OWN-16 | Choose how the Android app sells plans (docs/research/competitive-gap-2026-12-24.md): Google Play requires its own billing for digital subscriptions bought in the app, with country exceptions. Until then the app opens the website page for plans and takes no payment. |
| OWN-17 | Akoya (AKO-01): (1) sign up at Akoya's Data Recipient Hub and make an app with the redirect address https://app.brightolio.com/oauth/akoya/callback; (2) Admin → Keys: AKOYA_CLIENT_ID, AKOYA_CLIENT_SECRET, AKOYA_ENV = sandbox, then try it on All my money (only admins see the test accounts); (3) ask Akoya for production access (security review, signed agreement, price); (4) put in the production keys, AKOYA_ENV = production and AKOYA_PROVIDERS, add a line about it to the Privacy page, then Admin → Security → Legal gates → Investments at other firms. |
| OWN-18 | Payments by bank and by text (PAY-03, PAY-04): (1) in Stripe, check that the live webhook has checkout.session.async_payment_succeeded and checkout.session.async_payment_failed, then switch on ACH Direct Debit under Payment methods; (2) Admin → Calls, texts & email → Payment texts: turn on the texts to you once the Vonage campaign is approved; (3) for texts to members, first widen the campaign to member payment texts and add payment updates to the list of texts on the Privacy and Terms pages. |
| OWN-19 | SnapTrade (SNAP-01): (1) in the SnapTrade dashboard make a Commercial test key and save SNAPTRADE_CLIENT_ID and SNAPTRADE_CONSUMER_KEY in Admin → Keys; (2) Admin → Brokerage accounts → More brokers: tap Check the keys, and set the webhook address shown there in the dashboard; (3) link one of your own brokers on Brokerages and place one small order; (4) for members: SnapTrade's production approval and billing, a line on the Privacy page, the production keys, then the switch in Admin → Security → Legal gates. |
| OWN-20 | Test debit card (CARD-01): (1) in Stripe, switch to test mode and turn on Issuing; (2) save the test keys as STRIPE_ISSUING_TEST_KEY and STRIPE_ISSUING_PUBLISHABLE_KEY in Admin → Keys; (3) add the test webhook shown in Admin → Brokerage accounts, make it the real-time authorization address in Issuing settings (decline when no answer comes), and save its secret as STRIPE_ISSUING_WEBHOOK_SECRET; (4) add test money to the Issuing balance and try a purchase on the card page. For real cards later: ask Stripe sales for the consumer prepaid program (private preview, with a bank partner's approval), then the legal review in L-CARD1. |
| OWN-21 | Copy Stripe's publishable key (dashboard.stripe.com/apikeys, it starts with pk_live_) into Admin → Keys → STRIPE_PUBLISHABLE_KEY. It is a public key. With it, members pay inside Brightolio (PAY-05); without it Stripe's page opens |
| OWN-24 | AI Portfolio Manager: in Admin → Security → Legal gates turn on "AI Portfolio Manager" (simulated money), and when you want it, "AI Portfolio Manager with real money" (owner only). Ask a lawyer first about investment adviser registration: it trades for members by itself. Then turn it on for your own Alpaca account and watch the first trading day |
| OWN-23 | Google Play Billing (chosen 2026-12-30): the app side is in 4.45 and the server side is on the live site, switch off. Left for the owner: (1) Admin → Prices: Pro, yearly, "Fill in $90.00" and save; (2) Play Console → Monetization setup: Send test notification; (3) one plan bought in the app with the admin account, as a license tester; (4) Admin → Security → Legal gates → Check Google Play: when every line says Works, turn the switch on. |
| OWN-22 | QuickBooks by text (QBO-01): (1) in Admin → Keys save OWNER_PHONE, VONAGE_SIGNATURE_SECRET, BOOKS_QBO_CLIENT_ID and BOOKS_QBO_CLIENT_SECRET (the development keys of the Intuit app); (2) in the Vonage application turn on Enhanced Inbound Media Security; (3) open Business → Pending receipts, press Check the number, then Connect QuickBooks and pick a sandbox company; (4) text a receipt. Real QuickBooks stays off until you turn it on there |
| OWN-15 | Automatic Play uploads work since 2026-12-24 (PLAY-02): the first release reached internal testing. Left, optional: delete the unused GitHub secret `PLAY_SERVICE_ACCOUNT_JSON` and its key in Google Cloud. |

## Scheduled runs

The scheduled tasks that continue this work. Each run updates its line, so the next run knows where to pick up. The work itself is always on main (or the task branch `ai/task-<id>`); a run continues the first row of "Unfinished tasks".

| Run | Where it works | When (New York) | Last run (UTC) | State | Next run should |
| --- | --- | --- | --- | --- | --- |
| Claude check-in (Claude Code scheduled task, this chat) | aryebleich/Tradingapp, main | 8:37, 13:37, 18:37 weekdays | 2027-01-01 19:30 UTC | LOCK-02, AIM-01 and AIM-02 (switches off), E-13 and E-14 on main | PRO-12: E-11 (price ladder) |

## Hand-offs

### 2027-01-01 18:12 UTC · Claude · LOCK-02 · done
- **Last SHA:** see `git log` ("LOCK-02").
- **Changed:** src/core/db.js: a save that met a busy database tries again on a fresh connection, so it no longer stays refused after the lock is gone.
- **Checks:** npm test, clean-check, test/db-lock.test.js 14 times under load.
- **Blockers:** none.
- **Next action:** PRO-12: E-13 and E-14, practice limit orders before the open and after the close (src/trading/paperorders.js, extendedSession in src/core/time.js); then E-11.
### 2027-01-01 19:30 UTC · Claude · PRO-12 · paused (E-13 and E-14 done, E-11 left)
- **Last SHA:** see `git log` ("E-13, E-14").
- **Changed:** practice limit orders can also trade before the open and after the close; without that box a waiting practice order now waits for the open (src/trading/paperorders.js).
- **Checks:** npm test, clean-check, test/paper-hours.test.js (5), a browser at 1280, 390 and 360 px.
- **Choices made:** practice market orders still fill at any hour; no overnight practice trading.
- **Blockers:** none.
- **Next action:** E-11: show the member's working orders and position on their price rows in public/pages/ladder.js, then let an order be dragged to a new price (PATCH /api/paper/orders/:id, with the review on real accounts).

### 2027-01-01 19:10 UTC · Claude · AIM-01 · blocked (on main, waits for the owner's switches)
- **Last SHA:** see `git log` ("AIM-02").
- **Changed:** AIM-01 (simulated) is on main. AIM-02: real money in a member's own Alpaca account (src/aim/live.js), the 10% limit and the stop for everyone in Admin → Security, members' own AI keys and the OpenRouter sign-in (src/ai/memberkeys.js).
- **Checks:** npm test, clean-check, test/aim-live.test.js (14), a browser at 1280, 390 and 360 px.
- **Choices made:** Alpaca only; the real-money switch is the owner's and starts off; turning it off sells nothing.
- **Blockers:** the owner's two switches (OWN-24). SEC filings and real prices can't be read from the coding session, so no real company was researched yet.
- **Next action:** Claude: after the switches are on, check the first trading day's decisions and fills in Admin → Security, and compare three companies' figures with their SEC filings.
### 2027-01-01 17:47 UTC · Claude · MOBILE-37 · active (PRO-12 saved orders in the app)
- **Last SHA:** see `git log` (the Android 4.51 commit on main).
- **Changed:** Android 4.51: SavedOrders.kt, saved orders in the order ticket (/api/prefs/orders presets), save and manage.
- **Checks:** Android unit tests (SavedOrdersTest), screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check. Practice account only in the screenshots; no order was placed.
- **Blockers:** none.
- **Next action:** E-10 in the app (263aead): the ticket starts with the member's saved size for each symbol (/api/prefs/orders `sizes`).

### 2027-01-01 17:28 UTC · Codex · PRO-12 · ready
- **Last SHA:** c9ddabd2
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take PRO-12 from ai/task-pro-12

### 2027-01-01 13:46 UTC · Claude · MOBILE-37 · active (X-08 in the app)
- **Last SHA:** see `git log` (the Android 4.50 commit on main).
- **Changed:** Android 4.50: ExecQualityScreen.kt, how your orders filled (/api/exec/quality).
- **Checks:** Android unit tests (ExecQTest), screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** PRO-12 in the app (793fc4b): saved orders keep a stop, a target and a size rule, and a saved limit can walk.
### 2027-01-01 13:59 UTC · Claude · PRO-12 · ready
- **Last SHA:** see `git log` ("E-10: a starting size for each symbol").
- **Changed:** TAX-27: the official 2027 tax, payroll, retirement and loan figures, and three tests that broke on January 1. RISK-03: the member's own limits now hold for options orders and for Alpaca orders by shares. E-10: a starting size per symbol, and a confirmation before one-tap is turned on. E-09 and U-05 checked and marked done.
- **Security:** RISK-03 closes a gap: options orders and orders by shares could pass the daily and largest-order limits. npm audit: 0 vulnerabilities.
- **Checks:** npm test, clean-check, the ticket at 1280, 390 dark and 360 px, Retirement at 1280 and 390.
- **Choices made:** an order with an uncovered sold call counts as the stock behind it; with a limit set, an options market order is refused with a reason.
- **Blockers:** none for PRO-12. MEMBER-02 is built on its branch and waits for the owner's yes.
- **Next action:** PRO-12: E-13 and E-14, practice limit orders before the open and after the close (src/trading/paperorders.js, extendedSession in src/core/time.js); then E-11.

### 2027-01-01 00:40 UTC · Codex · PRO-12 · ready
- **Last SHA:** 438b3a89
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take PRO-12 from ai/task-pro-12

### 2026-12-31 23:53 UTC · Claude · PRO-12 · ready
- **Last SHA:** 34e5379.
- **Changed:** X-05: safeguards for automatic orders in Risk controls (orders a day, largest order, dry run, for all or one automation). E-20 marked done with it. LOCK-01, found on the way: orders and other writes in the same moment failed with "database is locked"; they take turns now (src/core/db.js).
- **Security:** the options income bot now passes the account lock and every risk rule; the daily limit is counted in one statement, so a burst can't pass it. npm audit: 0 vulnerabilities.
- **Checks:** npm test (1,748 pass), clean-check, the page at 1280, 390 dark and 360 px.
- **Choices made:** all limits start off, so nothing that runs today changes; a refused order counts toward the limit; closing a position is never held back.
- **Blockers:** none for PRO-12. MEMBER-02 is built on its branch and waits for the owner's yes.
- **Next action:** PRO-12: E-09. Compare the options lab's one-order send (public/pages/optionslab.js, up to 4 legs) with the spec and set its status; then U-05 and E-10 (default size for a symbol).

### 2026-12-31 20:02 UTC · Claude · MOBILE-37 · active (POSCL-01 in the app)
- **Last SHA:** see `git log` (the Android 4.49 commit on main).
- **Changed:** Android 4.49: HeldSync.kt, the app reloads when an order ran elsewhere (/api/sync/stream, topic holdings). Also: the Android release and Admin → Hosting name the app version.
- **Checks:** Android unit tests (HeldSyncTest), screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** X-08 in the app (6be9101): how your orders filled, slippage and times by month, broker, type and hour.

### 2026-12-31 19:43 UTC · Claude · MEMBER-01 and POSCL-01 · done
- **Last SHA:** the commits "MEMBER-01" and "POSCL-01" on main, with the owner's yes.
- **Changed:** see the changelog.
- **Checks:** npm test, clean check, the live build.
- **Blockers:** none. Nothing waits on `claude/apply-patches-push-uqawlf` any more.
- **Next action:** PRO-12: X-05.

### 2026-12-31 19:30 UTC · Claude · LETF-02 · done
- **Last SHA:** the commits "LETF-02" on main, with the owner's yes.
- **Changed:** the longer leveraged ETF card; members keep the 21-fund card while the switch is off, admins see the new one.
- **Checks:** npm test, clean check.
- **Blockers:** none. On for members since 2026-12-31 20:10. MEMBER-01 and POSCL-01 still wait on `claude/apply-patches-push-uqawlf` for the owner's yes.
- **Next action:** PRO-12: X-05.

### 2026-12-31 19:27 UTC · Claude · PRO-12 · ready
- **Last SHA:** 60dcb21 on main.
- **Changed:** taken over from Codex. E-18 and X-10 (saved orders keep a stop, a target and a size rule; a saved limit can walk) and X-01 (hotkeys close or reverse the stock on screen, change the size, ? lists every key) are done and marked in docs/PRO_SPEC.md.
- **Checks:** npm test and the clean check before each push, browser runs at 1280, 390 and 360 px, npm audit: 0 vulnerabilities.
- **Blockers:** none. Separate from this row, MEMBER-01, LETF-02 and POSCL-01 are built on branch `claude/apply-patches-push-uqawlf` and wait for the owner's yes.
- **Next action:** build X-05, the safeguards every automatic order passes, and set its status in docs/PRO_SPEC.md; then E-09, E-10, E-11, E-13, E-14, E-20 and U-05.

### 2026-12-31 18:55 UTC · Claude · SNAP-03 · done
- **Last SHA:** the commit "SNAP-03" on main, with the owner's yes.
- **Changed:** accounts linked through SnapTrade show, or the page says why not. See the changelog.
- **Checks:** npm test, clean check, the live build.
- **Blockers:** none. MEMBER-01 and LETF-02 wait on `claude/apply-patches-push-uqawlf` for the owner's yes.
- **Next action:** the owner links E*TRADE again; then POSCL-01 (closed positions leave the list at once) on the same branch.

### 2026-12-31 18:48 UTC · Codex · PRO-12 · ready
- **Last SHA:** 1ce73e51
- **Changed:** see the commits (taken over from Claude)
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take PRO-12 from ai/task-pro-12

### 2026-12-31 17:46 UTC · Claude · MOBILE-37 · active (E-08 in the app)
- **Last SHA:** see `git log` (the Android 4.48 commit on main).
- **Changed:** Android 4.48: ConditionalScreen.kt, orders on a condition on the practice account (/api/paper/conditional).
- **Checks:** Android unit tests (CondTest), 85 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check. No order was set.
- **Blockers:** none.
- **Next action:** X-08 in the app (6be9101): how your orders filled, slippage and times by month, broker, type and hour.
### 2026-12-31 18:10 UTC · Claude · PLAY-03 · done
- **Last SHA:** see `git log` (the PLAY-03 commits on main).
- **Changed:** the Google Play routes are on main on the owner's yes, switch off; POST /webhooks/google-play; one free trial per person; the key as a file in Admin → Keys; "Fill in $90.00" for Pro yearly in Admin → Prices. No price and no switch was changed.
- **For the Android session (MOBILE-37):** ask `GET /api/billing/play/config?trial=1`. When a product has `trial: 0`, offer the base plan without the free phase; when it is above 0, pick the trial offer as today. Until then a member whose trial is used is sent to the website. Show the message of a 409 from `/verify`.
- **Checks:** npm test, clean check; Admin → Keys and Prices at 1280, 390 (dark) and 360 px.
- **Blockers:** OWN-23 is the owner's. SNAP-03 waits for the owner's yes to go live.
- **Next action:** PRO-12: E-18 with X-10 (stop and target percentage, size rule and walking limit in saved orders).

### 2026-12-31 13:47 UTC · Claude · MOBILE-37 · active (E-12 in the app)
- **Last SHA:** see `git log` (the Android 4.47 commit on main).
- **Changed:** Android 4.47: WalkOrderScreen.kt, a walking limit order on the practice account (POST /api/paper/orders/walk).
- **Checks:** Android unit tests (WalkTest), 84 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check. No order was sent.
- **Blockers:** none.
- **Next action:** read the newest website commits (E-08 and on, from PRO-12) and bring the next one the app lacks.
### 2026-12-31 14:15 UTC · Claude · PRO-12 · active
- **Last SHA:** 6be9101 (X-08), 3cb953e (E-08), and this commit.
- **Changed:** E-08 orders on a condition on the practice account; X-08 how orders filled, by month, broker, type and hour; E-10, E-11, E-13, E-14, E-18, X-01 and X-10 compared with the code and set to partial, each with what is missing. Choices: conditions are joined with "and" only; a limit order waits until that day's close; real money stays out of E-08 until X-05 has its safeguards.
- **Checks:** npm test, clean-check, npm audit 0, Orders and Execution & routing at 1280, 390 (dark) and 360 px.
- **Blockers:** none for PRO-12. SNAP-03 and PLAY-03 each wait for the owner's yes.
- **Next action:** E-18 with X-10: add a stop and target percentage, a size rule and the walking limit to saved orders (public/orderprefs.js, public/orderkit.js).

### 2026-12-31 13:46 UTC · Claude · PRO-12 · active
- **Last SHA:** see git log ("handoff: claim PRO-12").
- **Changed:** taken over from Codex, whose branch ai/task-pro-12 holds only the brief. Also: ws 8.23.4 (four advisories), and the replay test no longer picks a half trading day (it failed CI on main today).
- **Checks:** npm test, clean-check, npm audit 0.
- **Blockers:** none.
- **Next action:** E-08, conditional orders on the practice account, on main.

### 2026-12-31 13:46 UTC · Claude · SNAP-03 · blocked
- **Last SHA:** the commit "SNAP-03" on branch `claude/apply-patches-push-uqawlf` (not on main).
- **Changed:** src/ext/snaptrade.js, public/pages/snap.js, public/pages/brokers.js, src/core/connect-state.js, test/snaplink.test.js. A second try deleted the link it was finishing; accounts that were not there yet were next read six hours later; in the Android app the return could stay in a browser tab that is not signed in.
- **Checks:** npm test, clean-check, Brokers at 390 and 1280 px, against a stand-in for SnapTrade.
- **Blockers:** the owner's yes to go live.
- **Next action:** after the yes, cherry-pick "SNAP-03" onto main, test and push; the owner links E*TRADE again.

### 2026-12-30 22:08 UTC · Codex · PRO-12 · ready
- **Last SHA:** 80509313
- **Changed:** see the commits (taken over from Claude)
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take PRO-12 from ai/task-pro-12

### 2026-12-30 21:46 UTC · Claude · MOBILE-37 · active (WS-02 in the app)
- **Last SHA:** see `git log` (the Android 4.46 commit on main).
- **Changed:** Android 4.46: the asset chart draws the average price and open orders (GET /api/orders/chart); ChartLevel, ChartLayer, ChartMath.withLevels.
- **Checks:** Android unit tests (ChartLayerTest), 83 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** E-12 in the app (ad39b1b): the price-walking limit order on the practice account, as an order type in the trade ticket.

### 2026-12-30 20:11 UTC · Claude · SEC-34 · done
- **Last SHA:** see git log ("SEC-34").
- **Changed:** Remove admin in Admin → Users works for accounts on an admin list too, and shows its answer next to the button (src/core/auth.js `removeAdmin`, src/admin/site.js `adminsRemoved`). One former owner address is removed once at start (`retireOwner`).
- **Checks:** npm test, clean-check, Admin → Users at 390 and 1280 px.
- **Blockers:** none.
- **Next action:** PRO-12 goes on with E-08.

### 2026-12-30 20:02 UTC · Claude · PLAY-03 · blocked
- **Last SHA:** 73cf212 on branch `claude/apply-patches-push-uqawlf` (not on main).
- **Changed:** src/billing/play.js with GET /api/billing/play/config and POST /api/billing/play/verify, as docs/PLAY_BILLING.md describes, a job that reads renewals and endings from Google, and the switch "Google Play payments in the Android app" (Legal gates, off).
- **Checks:** npm test, clean-check, Plans & billing at 320, 390 and 1280 px. Tried against a stand-in for Google, not the real service.
- **Blockers:** the owner said a production release waits for a separate yes, and a push to main is one.
- **Next action:** after the yes, merge the branch into main, test and push. Until then PRO-12 goes on with E-08.

### 2026-12-30 19:13 UTC · Claude · MOBILE-37 · active (Google Play Billing, app side)
- **Last SHA:** see `git log` (the Android 4.45 commit on main).
- **Changed:** Android 4.45: PlayBilling.kt (Play Billing Library 8.3, native Plans screen, dormant until the server says on); docs/PLAY_BILLING.md with the server contract and the owner's steps.
- **Checks:** Android unit tests (PlayPlansTest), 83 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check. Nothing was bought.
- **Blockers:** the server routes GET /api/billing/play/config and POST /api/billing/play/verify (website session) and the owner's Play Console set-up (OWN-23).
- **Next action:** WS-02 on the app's charts (fdc4ef3): the average price and open orders drawn on the asset chart.
### 2026-12-30 19:19 UTC · Claude · BROK-03 · done
- **Last SHA:** see `git log` (the commit that turns the notes on).
- **Changed:** the owner approved the setup notes for members, so "Broker setup notes (SnapTrade)" is on unless it is turned off in Admin (`live` in src/admin/brokertools.js). SnapTrade's own switch is unchanged.
- **Checks:** npm test, clean-check.
- **Blockers:** none.
- **Next action:** PRO-12, E-08. With the SnapTrade keys saved, "Check the keys" names any note that matches no broker.

### 2026-12-30 19:09 UTC · Claude · BROK-03 · done
- **Last SHA:** see `git log` (the BROK-03 commit on main).
- **Changed:** src/ext/snap-broker-notes.js (one entry per broker), src/ext/brokerguide.js, src/ext/snaptrade.js (is_degraded and url, list kept one hour), public/pages/addbroker.js, the switch in src/admin/brokertools.js.
- **Checks:** npm test, clean-check, the finder and four broker pages at 320, 390 and 1280 px and dark. Tried against the stand-in for SnapTrade, not the live service.
- **Blockers:** SnapTrade publishes no slug list, so some slugs in the file are unconfirmed; the name match covers them, and "Check the keys" in Admin → Brokerage accounts names every note that matches no broker.
- **Next action:** with the keys saved, run "Check the keys" and correct any slug it names. PRO-12 goes on with E-08.

### 2026-12-30 18:41 UTC · Claude · PRO-12 · active
- **Last SHA:** see `git log` (the E-12 commit on main).
- **Changed:** E-12 walking limit order on the practice account (public/walk-core.js, src/trading/walk.js, public/pages/walk.js, POST /api/paper/orders/walk, Orders → "Walk a limit order"). The failed e2e run on 228295b was the missing OWN-23 rank, fixed by 50f78b5.
- **Checks:** npm test, clean-check, Orders at 320, 390 and 1280 px and dark, npm audit 0. Tried with made-up bid and ask prices, not with the live feed. No order was sent to a broker.
- **Blockers:** none.
- **Next action:** E-08, conditional orders on the practice account: a price, an indicator, another symbol's move or a time of day, with a log of each check.

### 2026-12-30 17:48 UTC · Claude · MOBILE-37 · active (E-07 in the app)
- **Last SHA:** see `git log` (the Android 4.44 commit on main).
- **Changed:** Android 4.44: LinkedOrdersScreen.kt, two linked orders on the practice account (POST /api/paper/orders/pair). PAY-05/06 stays on the website in the app (OWN-23).
- **Checks:** Android unit tests (LinkedTest), 82 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check. No order was sent.
- **Blockers:** none.
- **Next action:** WS-02 on the app's charts (fdc4ef3): the average price and open orders drawn on the asset chart.

### 2026-12-30 16:09 UTC · Codex · MOBILE-37 · ready
- **Last SHA:** 61615972
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take MOBILE-37 from ai/task-mobile-37

### 2026-12-30 13:48 UTC · Claude · PRO-12 · active
- **Last SHA:** see `git log` (the E-07 commit on main).
- **Changed:** E-07 linked orders on the practice account (POST /api/paper/orders/pair, Orders → "Place two linked orders"). The other IDs of the row are still "to check" in docs/PRO_SPEC.md.
- **Checks:** npm test, clean-check, Orders at 320, 390 and 1280 px and dark. No order was sent to a broker.
- **Blockers:** none.
- **Next action:** E-12, the price-walking limit order, on the practice account first: start at the middle, step toward the far side, stop at the member's worst price.

### 2026-12-30 13:43 UTC · Claude · WS-02 · done
- **Last SHA:** see `git log` (the WS-02 commit on main).
- **Changed:** Workspace charts show the member's average price and working orders (GET /api/orders/chart, the source of the full chart; a setting per chart turns them off); "My scanner panel" as a Workspace panel; a board shared by a link that holds only its layout and symbols (public/ws-core.js `shareCode`, `fromShare`, `linesOf`).
- **Checks:** npm test, clean-check, Workspace at 320, 390 and 1280 px and dark. Prices were sample prices; a real Alpaca account was not tried.
- **Blockers:** none.
- **Next action:** PRO-12 (docs/PRO_SPEC.md): read its IDs, compare each with what is live, and build the first missing one.
### 2026-12-30 13:46 UTC · Claude · MOBILE-37 · active (LINK-01 in the app)
- **Last SHA:** see `git log` (the Android 4.43 commit on main).
- **Changed:** Android 4.43: SymLinks.kt, a row of links for the same symbol on the asset, Options, analyzer and Chart types screens; Screen.Options(symbol).
- **Checks:** Android unit tests (SymLinksTest), 81 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** read PAY-05/06 (billing inside Brightolio, f3fdefb) and bring the app's Plans screen in line, keeping Stripe in test mode and behind the Admin switches.

### 2026-12-30 13:39 UTC · Claude · SUP-02, LOOP-03 · done
- **Last SHA:** see `git log`.
- **Changed:** contact messages keep the kind of device and the page (server.js, public/site.js); the AI loop rests on the owner's rest days (scripts/ai-loop.mjs `resting`, .github/workflows/ai-loop.yml).
- **Checks:** npm test, clean-check.
- **Blockers:** none. autofix.yml (repairs a failed run) is not part of the loop and still runs at any time.
- **Next action:** WS-02: the member's open orders and average entry price as lines on the Workspace charts (public/ws-charts.js).

### 2026-12-30 07:56 UTC · Codex · MOBILE-37 · ready
- **Last SHA:** a90fb88d
- **Changed:** see the commits (taken over from Claude)
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take MOBILE-37 from ai/task-mobile-37

### 2026-12-30 02:06 UTC · Claude · BOOKS-05 · done
- **Last SHA:** see `git log` (the BOOKS-05 commit on main).
- **Changed:** Investments → Checks & files (src/business/invest-records.js, public/pages/bizchecks.js), own fields and documents on transactions, a 12-month look ahead on Budget.
- **Checks:** npm test, clean-check, the page at 320, 390 and 1280 px and dark. Not tried: a real broker's 1099-B file.
- **Choices made:** no public link to the books; approval covers investment entries.
- **Blockers:** reading PDF statements, short interest and prices of foreign securities need a data provider (OWN-06). Open futures contracts are kept as results only.
- **Next action:** WS-02: start with the member's open orders and average entry price as lines on the Workspace charts (public/ws-charts.js), showing only, nothing sent from a chart.

### 2026-12-30 02:00 UTC · Claude · QBO-02 · done
- **Last SHA:** see `git log` (the QBO-02 commit on main).
- **Changed:** src/business/qbosync.js, Investments → QuickBooks, the webhook, and one QuickBooks sign-in address for the owner and for members.
- **Checks:** npm test with stand-ins for Alpaca and Intuit, clean-check, the page at 320, 390 and 1280 px and dark. Not tried: Intuit's own test company.
- **Choices made:** starts off; practice mode first; a change above $1,000 waits for a yes; realized gains and dividends accounts must exist by name in real books, the others may be added.
- **Blockers:** the owner connects QuickBooks once and enters the webhook address in the Intuit app.
- **Next action:** BOOKS-05: list the owner's lines that have no page yet, and start with documents on investment transactions.

### 2026-12-30 01:45 UTC · Claude · BOOKS-02, BOOKS-03, BOOKS-04 · done
- **Last SHA:** see `git log` (the BOOKS commits on main).
- **Changed:** Brightolio's own bookkeeping, under My business. Transactions & tax year (#/bizbank): bank rows, business or personal, rules, matching, duplicates, recurring bills, statement check, tax year, budget, accountant and bookkeeper access. Investments (#/bizinvest): accounts at any broker, tax lots, wash sales, corporate actions, 1099 check, estimated tax, reports, analysis, targets and goals. QuickBooks stays export only.
- **Checks:** npm test, clean-check, every new page at 320, 390 and 1280 px and dark. Not tried: a real bank through Plaid, a real broker's file and a real linked account.
- **Choices made:** a new brokerage account is personal until the owner says otherwise; splits, mergers, spin-offs and assignments in a file are listed for a person; limits warn on the page only.
- **Blockers:** the bank link needs the owner's Plaid keys and its switch. Reading PDF statements, international prices and more news need a paid provider (OWN-06).
- **Next action:** WS-02: start with the member's open orders and average entry price as lines on the Workspace charts (public/ws-charts.js), showing only, nothing sent from a chart.

### 2026-12-30 00:41 UTC · Codex · MOBILE-28 · ready
- **Last SHA:** 33515e1e
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take MOBILE-28 from ai/task-mobile-28

### 2026-12-30 00:05 UTC · Claude · PRO-11 · done
- **Last SHA:** see `git log` (the PRO-11 commits on main).
- **Changed:** C-03, C-04, C-05, C-09, C-10, C-15, C-16, C-17, C-19, C-20, CH-08, CH-09 and CH-10 are done in docs/PRO_SPEC.md. New on the chart: Heikin-Ashi, Renko, range bars and point and figure; Fibonacci tools; scored support and resistance; chart patterns; volume by price; an indicator library; a no-code indicator builder with share links; compare; any date.
- **Checks:** npm test, clean-check, the chart at 320, 390 and 1280 px and dark. Not tried: live market prices, and a real 20-year load from Alpaca.
- **Choices made:** a shared indicator is a copy as it was when shared; at most four own indicators and four comparisons; Buy and Sell labels of point and figure are off by default.
- **Blockers:** second and tick bars need a feed of every trade (OWN-06).
- **Next action:** WS-02: start with the member's open orders and average entry price as lines on the Workspace charts (public/ws-charts.js), showing only, nothing sent from a chart.

### 2026-12-29 22:42 UTC · Claude · BROK-02 · done
- **Last SHA:** see `git log` (the BROK-02 commit on main).
- **Changed:** Brokers starts with "Add a broker" (search and two lists), "Help me choose" (three questions, public/pages/broker-fit.js) and a page for each of 14 brokers: what to prepare, opening, linking, ending the access (public/pages/addbroker.js, src/ext/brokerguide.js). "Tell me when I can link it" (table broker_waits, job brokerwaits). The connect forms moved from the cards into those pages.
- **Checks:** npm test, clean-check, npm audit, the pages at 320, 390 and 1280 px and dark. Not tried: a real sign-in at any broker.
- **Blockers:** linking Fidelity, Robinhood, Vanguard, Webull and E*TRADE needs OWN-19.
- **Next action:** PRO-11: compare C-03 to C-05 in docs/PRO_SPEC.md with public/chart.js and public/chart-core.js, then build what is missing.

### 2026-12-29 21:47 UTC · Claude · MOBILE-37 · active (Chart types)
- **Last SHA:** see `git log` (the Android 4.42 commit on main).
- **Changed:** Android 4.42: ChartTypesScreen.kt (eleven of the Workspace's chart types, the ws-core.js math), Markets → Chart types.
- **Checks:** Android unit tests (ChartKindsTest), 81 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** read LINK-01 (Charts, Options, Trade and Positions lead to each other) and PAY-05/06 (billing inside Brightolio) on main and bring what the app lacks; then the remaining chart types (compare, ratio, volume profile).

### 2026-12-29 20:44 UTC · Claude · QBO-01 · done
- **Last SHA:** see `git log` (the QBO-01 commit on main).
- **Changed:** src/business/textbooks.js (the flow, codes, commands and page routes), receiptread.js (Tesseract), ownerqbo.js (the owner's own QuickBooks), src/messaging/vonage.js (hands the owner's messages over; the webhook address did not change), public/pages/bizpending.js, the book_texts table, Dockerfile (tesseract-ocr), four new key names.
- **Checks:** npm test with stand-ins for Vonage and QuickBooks (good photo, blurry photo, duplicate, wrong sender, expired code), real Tesseract on made-up receipts, clean-check, npm audit, and the page at 320, 390 and 1280 px. Not run: the real Vonage number and Intuit's own sandbox, because their keys are not saved yet.
- **Blockers:** OWN-22 (the owner's keys).
- **Next action:** PRO-11: compare C-03 to C-05 in docs/PRO_SPEC.md with public/chart.js and public/chart-core.js, then build what is missing.

### 2026-12-29 20:23 UTC · Claude · BOOKS-01 · done
- **Last SHA:** see `git log` (the BOOKS-01 commit on main).
- **Changed:** src/business/ownerbooks.js (new, /api/biz/owner), public/pages/bizbooks.js (new, #/bizbooks), the stripe_ledger table, the My business menu, the Admin sections and the app's list of Admin pages. Receipt photos upload again on Bank & receipts: the site's security policy blocked the preview they were made smaller with.
- **Checks:** npm test, clean-check, npm audit, and the page in a browser at 320, 390 and 1280 px, light and dark. Totals were compared with a Stripe stand-in, not with real sales.
- **Blockers:** none. With a live Stripe key the page reads Stripe only while Stripe live is on in Admin, like every other call.
- **Next action:** QBO-01: read src/messaging/vonage.js, then build the receipt flow behind an Admin switch that starts off.

### 2026-12-29 19:39 UTC · Claude · LINK-01 · done
- **Last SHA:** see `git log` (the LINK-01 commit on main).
- **Changed:** public/symlinks.js (new: the row of next steps for a symbol, and the open section's tools under its menu entry), public/app.js, public/pages/optionslab.js (its tabs keep the symbol), trading.js, simple.js and scan.js (Chart and Trade buttons in the rows). No menu entry was added, moved or renamed.
- **Checks:** npm test, clean-check, npm audit, the browser and phone suites, and the pages at 320, 360 and 1280 px.
- **Blockers:** none.
- **Next action:** PRO-11: compare C-03 to C-05 in docs/PRO_SPEC.md with public/chart.js and public/chart-core.js, then build what is missing.

### 2026-12-29 19:12 UTC · Claude · PAY-05, PAY-06 · done
- **Last SHA:** see `git log` (the PAY-05 commit on main).
- **Changed:** src/billing/onpage.js (Stripe's form in the page, and what the browser may load), src/billing/manage.js (/api/billing/manage), public/payform.js, public/paylink.js, public/pages/billing.js, public/cancelplan.js; the checkout, credits and deposit routes answer { embed } when asked with onPage: true, and { url } as before otherwise.
- **Checks:** npm test, clean-check, npm audit, the browser and phone suites, and the billing pages at 320, 390 and 1280 px with a stand-in for Stripe. Not tried with Stripe itself.
- **Blockers:** the form needs STRIPE_PUBLISHABLE_KEY in Admin → Keys (owner). Until then Stripe's page opens as before; card changes too. Switch, cancel, keep and invoices work without it.
- **Next action:** LINK-01.

### 2026-12-29 19:25 UTC · Claude · POS-08 · done
- **Last SHA:** see `git log` (the POS-08 merge on main).
- **Changed:** src/trading/held.js (GET /api/positions/held), public/held-watch.js, watchPositions in public/app.js, and one call in each page with a positions list. A page that shows positions marks its rows with data-held and calls H.watchPositions(el, [accounts]).
- **Checks:** npm test, clean-check, and a browser run of the lists at 390 and 1280 px.
- **Blockers:** none.
- **Next action:** Android session: check a close on the paper account in 4.41 against the live address.
### 2026-12-29 18:33 UTC · Claude · EXEC-03, POS-07 · done
- **Last SHA:** see `git log` (the EXEC-03 commit on main).
- **Changed:** new public/orderprefs.js (GET/PUT /api/prefs/orders); the notices, saved orders and order settings in public/orderkit.js; the quick ticket (`quickOrder`, any button with data-qo) in public/app.js; the Positions settings in public/pages/posgroup.js.
- **Checks:** npm test, clean-check, npm audit, the browser and phone suites, and the pages at 320, 390 and 1280 px.
- **Blockers:** none. Android session: `/api/posstrategy` prefs gained sort, pnl and start.
- **Next action:** PAY-05: Stripe's embedded checkout inside Plans & billing.
### 2026-12-29 18:54 UTC · Claude · MOBILE-37 · active (POS-07 app part)
- **Last SHA:** see `git log` (the Android 4.41 commit on main).
- **Changed:** Android 4.41: Repo.kt Held and WatchHeld on Home and Activity, for GET /api/positions/held (the server part is the security inspection session's, branch claude/sharp-maxwell-c5vz64).
- **Checks:** Android unit tests (HeldTest), 80 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none; the app waits for the server address and changes nothing until it is live.
- **Next action:** when /api/positions/held is on main, check a close on the paper account in the app; then the Workspace (WS-01) as a native screen.

### 2026-12-29 18:52 UTC · Codex · MOBILE-28 · ready
- **Last SHA:** f8d68d46
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take MOBILE-28 from ai/task-mobile-28

### 2026-12-29 18:26 UTC · Claude · MOBILE-37 · active (account alerts, email switch)
- **Last SHA:** see `git log` (the Android 4.40 commit on main).
- **Changed:** Android 4.40: AccountWatchScreen.kt (WATCH-01), the EMAIL-01 owner switch on Admin → Users (AdminPagesScreen.kt EmailConfirmCard).
- **Checks:** Android unit tests (AccountWatchTest, EmailConfirmTest), 80 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none. Owner: turn on "New members must confirm their email" (Admin → Users, website or app) to require the code at sign-up.
- **Next action:** the website's Workspace (WS-01, public/pages/workspace.js, ws-core.js, ws-charts.js) as a native screen.

### 2026-12-29 18:00 UTC · Claude · BROK-01 · done
- **Last SHA:** see `git log` (the BROK-01 commit on main).
- **Changed:** new src/ext/brokerhub.js (/api/broker-hub), public/pages/brokerbar.js; rewritten public/pages/brokers.js; the menu (Brokers is its own entry with Every broker and Bright Cash); Net Worth counts real accounts only; option positions at linked brokers count 100 shares a contract.
- **Checks:** npm test, clean-check, npm audit, the browser and phone suites, the pages at 320, 390 and 1280 px and in dark mode, against stand-ins for Tradier and SnapTrade. Not tried with a real broker account.
- **Blockers:** none. Android session: GET /api/accounts?all=1 can carry `isDefault: true`; CatalogScreen.kt has the new name "My brokers". The app's own Brokers screen was not touched.
- **Next action:** PRO-11: compare C-03 to C-05 in docs/PRO_SPEC.md with public/chart.js and public/chart-core.js first.
### 2026-12-29 17:47 UTC · Claude · MOBILE-37 · active (Market replay)
- **Last SHA:** see `git log` (the Android 4.39 commit on main).
- **Changed:** Android 4.39: ReplayScreen.kt (REPLAY-01 practice on a past day with pretend money); Markets → Market replay.
- **Checks:** Android unit tests (ReplayTest), 78 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** the website's account alerts and daily report (WATCH-01, public/watch-core.js and watchwords.js) as a native screen.

### 2026-12-29 17:35 UTC · Claude · NAV-02 · done
- **Last SHA:** see `git log` (the NAV-02 commit on main).
- **Changed:** the menu (public/app.js CORE and NAV, src/admin/sections.js): Charts and Options stand under Workspace.
- **Checks:** npm test, clean-check, the menu on a phone and a desktop screen.
- **Blockers:** none.
- **Next action:** PRO-11: compare C-03 to C-05 in docs/PRO_SPEC.md with public/chart.js and public/chart-core.js first.

### 2026-12-29 16:27 UTC · Claude · MAIL-02, NAV-01 · done
- **Last SHA:** see `git log` (the MAIL-02 commit on main).
- **Changed:** new src/messaging/email-write.js and public/pages/mailwrite.js (#/admin-email); group sending in email.js (runNews); comms.js says when an email can't be sent; the menu (public/app.js CORE and NAV, src/admin/sections.js), the phone bar (app.html, tabbar.js).
- **Checks:** npm test, clean-check, npm audit, the browser suite, the phone suite, and the new page at 320, 360, 390 and 1280 px. Against a stand-in for Resend: no real email was sent.
- **Blockers:** none. Android session: the website's phone bar now starts with Workspace in place of Watchlist (Watchlists is its second tab); the app's own bar was not touched. In android/ only the new Admin page's name was added to AdminScreen.kt, which a test asks for; it reaches phones with the next app build.
- **Next action:** PRO-11: compare C-03 to C-05 in docs/PRO_SPEC.md with public/chart.js and public/chart-core.js first.

### 2026-12-29 16:00 UTC · Claude · MAIL-01 · done
- **Last SHA:** see `git log` (the MAIL-01 commit on main).
- **Changed:** new src/messaging/email.js and email-html.js, public/pages/mailcard.js (Admin, Calls, texts & email) and mailchoices.js (Settings), /webhooks/resend, /email/off, /api/email-choices, /api/admin/email; every sender passes its kind; legal-gates.js (newsletter, off); test/email.test.js.
- **Checks:** npm test, clean-check, npm audit, the browser suite, the phone suite, and the new cards at 320, 360, 390 and 1280 px, light and dark. All against a stand-in for Resend: no real email was sent. Not tried: a real delivery report, how the page looks in Gmail and Outlook.
- **Blockers:** none. Owner: Admin → Calls, texts & email → Connect delivery reports, then the kinds to turn on; the postal address before any news email.
- **Next action:** PRO-11: compare C-03 to C-05 in docs/PRO_SPEC.md with public/chart.js and public/chart-core.js first.

### 2026-12-29 14:00 UTC · Claude · PRO-10 · done
- **Last SHA:** see `git log` (the PRO-10 commit on main).
- **Changed:** new src/market/econ.js, newsfeed.js, mydates.js, public/events-core.js, public/pages/newsfeed.js, calendars.js; event-alerts.js (filings and words), chart.js (E and D marks), trading.js (month), workspace.js, home-cards.js, sync.js, legal-gates.js (licensedNews, off); test/calnews.test.js.
- **Checks:** npm test, clean-check, npm audit, the browser suite, the phone suite, and the new pages at 320, 360, 390 and 1280 px. Not tried: the real BLS and BEA calendar files (this container cannot reach them; a built-in list of dates stands in when they fail), a real release day, the licensed stream.
- **Blockers:** none. Announced earnings dates and expected earnings need the Finnhub key; forecasts need its paid plan and the switch.
- **Next action:** PRO-11: compare C-03 to C-05 in docs/PRO_SPEC.md with public/chart.js and public/chart-core.js first.
### 2026-12-29 13:47 UTC · Claude · MOBILE-37 · active (My panels)
- **Last SHA:** see `git log` (the Android 4.38 commit on main).
- **Changed:** Android 4.38: PanelsScreen.kt (TREND-05, 06, 07: panels from a sentence, alerts, the one-year look-back); Markets → My panels and the Scanner.
- **Checks:** Android unit tests (PanelsTest), 77 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** the website's Workspace (WS-01) in the app: read public/workspace*.js and bring its saved layouts and chart types to a native screen.

### 2026-12-29 13:16 UTC · Claude · PRO-09 · done
- **Last SHA:** see `git log` (the PRO-09 commit on main).
- **Changed:** new src/core/sync.js, public/sync.js, watch-core.js, quickadd.js, home-core.js, home-cards.js, ws-windows.js, public/pages/watchlists.js (moved out of trading.js); src/market/watchlists.js, src/core/settings.js, public/pages/workspace.js, ws-core.js, chart.js, sw.js, app.js; test/sync.test.js.
- **Checks:** npm test, clean-check, npm audit, the browser suite, the phone suite, and two screens of one member side by side at 1280 and 360 px, light and dark. Not tried: a second monitor, a real phone, the Android app next to the website, a real market day.
- **Blockers:** none. The next-earnings column needs the Finnhub key.
- **Next action:** PRO-10: compare M-01 to M-05 in docs/PRO_SPEC.md with public/pages/research.js, the calendar page and src/market first.

### 2026-12-29 11:17 UTC · Claude · PRO-08 · done
- **Last SHA:** see `git log` (the PRO-08 commit on main).
- **Changed:** new public/options-core.js (one copy of the options math for page and server), src/trading/optiondata.js (chains in parts, open interest, volatility; shared answers), public/pages/optchain.js, optbuild.js, optvol.js, public/optcharts.js; optionsdesk.js, optionslab.js, options.js and option-check.js use them; test/options-core.test.js, test/options-data.test.js.
- **Checks:** npm test, clean-check, npm audit, the browser suite, the phone suite on the options desk, and all 25 strategies built, dragged and reviewed at 1280, 360 and 320 px, light and dark, with a made-up chain. Not tried: real option prices in market hours, a real multi-leg order, a real phone.
- **Blockers:** none. Real-time option quotes wait for the data subscription (OWN-06); until then every price says it is delayed.
- **Next action:** PRO-09: compare A-08 to A-10, U-07, U-08, P-06, MB-07 and MB-09 in docs/PRO_SPEC.md with public/pages/workspace.js and the watchlist code first.
### 2026-12-29 11:02 UTC · Codex · MOBILE-37 · ready
- **Last SHA:** 9f0dfd9e
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take MOBILE-37 from ai/task-mobile-37

### 2026-12-29 09:22 UTC · Claude · PRO-07 · done
- **Last SHA:** see `git log` (the PRO-07 commit on main).
- **Changed:** new public/scan-core.js (figures, conditions, ready-made scans; shared by page and server), src/market/scanstate.js (a year of bars per stock as a small state), marketscan.js (nightly build, today's prices on top, scans, breadth, options), savedscans.js (save, folders, share, schedule, alerts), public/pages/scan.js (the page); build.js, scanner.js, db.js, jobs.js; test/marketscan.test.js.
- **Checks:** npm test, clean-check, npm audit, the mobile suite on the scanner page, 320 to 1280 px, light and dark, and a made-up market of 5,500 stocks (20 MB of memory, a few milliseconds a scan). Not tried: real live prices through a full market day, and a real alert by phone, email or text.
- **Blockers:** none. The first whole-market list is built a few minutes after the deploy; sectors and filing dates fill in over the first nights, implied volatility rank after 60 trading days.
- **Next action:** PRO-08, options core: compare O-01 to O-17, P-09, X-03 and MB-04 in docs/PRO_SPEC.md with public/pages/optionsdesk.js and optionslab.js first.

### 2026-12-29 08:15 UTC · Claude · PRO-06 · done
- **Last SHA:** see `git log` (the PRO-06 commit on main).
- **Changed:** new public/tabbar.js (the phone's bottom bar), net.js (weak connection), bars-pack.js (smaller price history); public/chart.js, chart-shapes.js, chart-data.js, live-prices.js, display.js, app.js, app.html, layout.css, theme.css; src/alpaca/stream.js, src/routes/alpaca.js; test/mobile-pro.test.js and test/e2e/mobile.mjs, which now fails when a button or field inside a page is under 44 px on a touch screen.
- **Checks:** npm test, clean-check, the browser suite, every menu page at 360, 375, 390, 393, 414 and 740 px sideways, light and dark, and two new finger flows (the bar with the symbol; drawing, undo, turning the phone). All on simulated phones. Not tried: a real iPhone or Android phone, a real weak connection, live prices in market hours.
- **Blockers:** none. For the Android app: GET /api/alpaca/data/bars takes `compact=1` (public/bars-pack.js has the format) and /api/alpaca/stream takes `pace=slow`; both are optional and the old answers are unchanged.
- **Next action:** PRO-07, the scanner: compare its IDs in docs/PRO_SPEC.md with public/pages/scanner.js and src/market/ first.

### 2026-12-29 06:07 UTC · Claude · PRO-05 · done
- **Last SHA:** see `git log` (the PRO-05 commit on main).
- **Changed:** new public/order-core.js, orderkit.js, chart-orders.js, src/trading/ordercenter.js, protect.js, orderlog.js, src/market/halts.js; src/trading/paperorders.js (change in place, trailing stops, steps), risk.js, brokers.js, desk.js, src/routes/alpaca.js, server.js, and the trade, orders, positions, chart and risk pages.
- **Checks:** npm test, clean-check, the browser suite, and the trade, orders, fills, chart and positions pages at 360, 390 and 1280 px, light and dark. Not tried: a real brokerage account (changes, partial fills, refusals), the exchanges' halt list with a real halt, a drag on a real phone.
- **Blockers:** none. For the Android app: an order or a change whose limit is 10% or more through the market now answers 409 with `needsConfirm: "price"`; send it again with `confirmPrice: true` after asking the member. New reads: /api/orders/one, /orders/chart, /orders/fills; PATCH /api/paper/orders/:id changes an order.
- **Next action:** PRO-06, the mobile pass: compare its IDs in docs/PRO_SPEC.md with the pages at 360 px first.

### 2026-12-29 04:52 UTC · Claude · PRO-04 · done
- **Last SHA:** see `git log` (the PRO-04 commit on main).
- **Changed:** public/chart.js (rebuilt), chart-core.js, chart-data.js, chart-shapes.js, chart-store.js, chart-panels.js and src/market/ind-alerts.js (new), public/chartsync.js, indicators.js, src/market/chartdrawings.js, price-alerts.js, src/alpaca/data.js, src/core/scheduler.js, src/core/settings.js, the plan texts (8 charts per layout).
- **Checks:** npm test, clean-check, the browser suite, and the Chart page at 360, 390 and 1280 px, light and dark, with touch, keyboard and sample prices. Not tried: a real phone, real prices through a trading session, a real trading halt.
- **Blockers:** none. Left for later: bars shorter than a minute (C-08, need the data switch), a default template per account or per workspace (CH-01).
- **Next action:** PRO-05, order basics on paper, starting with its IDs in docs/PRO_SPEC.md compared with src/trading/paperorders.js and public/pages/orderdesk.js.

### 2026-12-29 04:11 UTC · Claude · PRO-03 · done
- **Last SHA:** see `git log` (the PRO-03 commit on main).
- **Changed:** public/display.js (new), src/trading/ordererrors.js (new), src/core/design-tokens.js, public/theme.css, styles.css, layout.css, public/app.js, public/pages/search.js, public/riskpreview.js, src/trading/riskpreview.js, src/admin/sections.js, src/alpaca/http.js and the tickets (home, Trade, Workspace, hotkeys).
- **Checks:** npm test, clean-check, 18 pages at 360, 390 and 1280 px with normal and large text, dark and high contrast: no sideways scrolling. Not tried: a real brokerage's refusal of an order (the wording is tested with sample answers).
- **Blockers:** none. U-01 stays partly done: some pages still have colors of their own, to replace as each page is worked on.
- **Next action:** PRO-04, the chart core, starting with its IDs in docs/PRO_SPEC.md compared with public/chart.js.

### 2026-12-29 03:45 UTC · Claude · PRO-02 · done
- **Last SHA:** see `git log` (the PRO-02 commit on main).
- **Changed:** public/live-prices.js (new), public/pages/trading.js, public/fx.js, public/indicators.js, public/chart.js, public/ws-charts.js, public/app.js, public/sw.js, public/freeze-guard.js, src/core/client-perf.js, public/pages/admin-ops.js, public/error-report.js.
- **Checks:** npm test, clean-check, and timings in a browser with the processor slowed 4 times (PERFORMANCE.md). Not tried on a real low-end phone, or with a live price feed.
- **Blockers:** none.
- **Next action:** PRO-03, starting with U-01 (one set of design tokens in public/theme.css, then the pages that still use their own sizes and colors).

### 2026-12-29 03:14 UTC · Claude · PRO-01 · done
- **Last SHA:** see `git log` (the PRO-01 commit on main).
- **Changed:** public/app.js (sign-in pages stand alone), scripts/home.py, home_en.py, pages.py and the pages they write, public/site.js, public/site.css, src/admin/seo.js, src/market/stockpage.js, src/market/company-summaries.js (new), public/pages/admin-ops.js, .github/workflows/pages.yml (copies about.html).
- **Checks:** npm test, clean-check and the phone flows passed; the local end-to-end run hit its time limit partway (its one real failure, Workspace 7 px too wide at 320 px, is fixed), so read the CI run. Pages checked at 360, 390 and 1280 px. The company summaries are not yet checked against each company's own pages, and each page says so.
- **Blockers:** none. Owner, when ready (Admin → SEO → About, contact and brokers): who runs Brightolio, the company name, and the price chart switch, which needs a data license that covers public pages. Credit pack prices are in Admin → Prices.
- **Next action:** PRO-02, starting with P-02 (find and fix long tasks over 50 ms on the chart pages, public/ws-charts.js and public/pages/chart.js).

### 2026-12-29 02:41 UTC · Claude · MOBILE-37 · active (the website's latest)
- **Last SHA:** see `git log` (the Android 4.37 commit on main).
- **Changed:** Android 4.37: TwoStep.kt (SEC-30 required two-factor: grace notice, set-up screen, 403 mfaSetupRequired), MarginRoomScreen.kt (MARGIN-02), Markets → Intraday margin room.
- **Checks:** Android unit tests (MarginRoomTest), 76 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** the stock panels in the app: panels from a sentence, alerts when a stock enters one, and the one-year look-back (TREND-05, 06, 07 on the website's Scanner).
### 2026-12-29 02:42 UTC · Claude · SEC-32, SEC-33 · done
- **Last SHA:** see `git log` (the SEC-32 commit on main).
- **Changed:** .node-version, Dockerfile, dev container; src/core/crypto.js and every caller of its password checks (now async), src/core/auth.js, server.js (phone code); test/password-hash.test.js; docs.
- **Checks:** npm test on Node.js 26, clean-check; sign-in with old hashes, both kinds of passkey.
- **Blockers:** none. Going back to a version before SEC-33 would stop renewed passwords from working: to undo, keep src/core/crypto.js and change only COST or the Node.js version.
- **Next action:** Codex reviews SEC-31 to SEC-33 (above all the awaited password checks).

### 2026-12-29 02:34 UTC · Claude · WS-03 · done
- **Last SHA:** see `git log` (the WS-03 commit on main).
- **Changed:** public/ws-panels.js (new), public/ws-core.js, public/ws-charts.js, public/pages/workspace.js, public/theme.css, server.js (a larger request for /api/prefs/boards only).
- **Checks:** npm test, clean-check, the page at 390, 1280 and 1440 px in light and dark, 43 boards, and the WS-01 drag, resize, undo and keyboard checks again. Today's moves were filled in by the test; not seen with live prices yet.
- **Blockers:** none.
- **Next action:** WS-02, starting with the saved Scanner panels as a Workspace panel (public/pages/workspace.js, GET /api/scanners/panels/:id/list).

### 2026-12-29 02:23 UTC · Claude · SEC-31 · done
- **Last SHA:** see `git log` (the SEC-31 commit on main).
- **Changed:** src/core/auth.js, email-confirm.js, crypto.js, db.js (users.reset_to), src/messaging/smssignup.js, src/admin/backup.js; deploy/vm/setup.sh and update.sh (automatic Caddy updates; this changes one apt settings file on the server at the next deploy, so that the program behind HTTPS gets security fixes); scripts/pq-check.mjs and security.yml; docs.
- **Checks:** npm test, clean-check, npm audit; every admin route in server.js refuses visitors and members. SEC-30 reviewed: no problem found.
- **Blockers:** none.
- **Next action:** Codex reviews SEC-31, then SEC-32 (Node.js LTS).

### 2026-12-29 02:26 UTC · Codex · MOBILE-37 · ready
- **Last SHA:** c41315cd
- **Changed:** see the commits (taken over from Claude)
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take MOBILE-37 from ai/task-mobile-37

### 2026-12-29 02:16 UTC · Claude · SEC-30 · done
- **Last SHA:** see `git log` (the SEC-30 commit on main).
- **Changed:** src/core/mfa-policy.js (scope "members"; the account lock always answers), public/pages/owner.js (Optional or Required), public/pages/protect.js (authenticator set-up on the Security page). Still optional until the owner changes it.
- **Checks:** npm test, clean-check, both pages in a browser: required, a member past the deadline, a wrong and a right code, back to optional.
- **Blockers:** none.
- **Next action:** in the Android app, open the Security screen when an answer is 403 with `mfaSetupRequired` (Api.kt, SecurityScreen.kt); today it only shows the message.

### 2026-12-28 23:41 UTC · Claude · TREND-07 · done
- **Last SHA:** see `git log` (the TREND-07 commit on main).
- **Changed:** src/market/panels.js (lookBack), public/panels.js, src/market/scanner.js (loadBars takes a number of days); docs.
- **Checks:** npm test, clean-check, npm audit, the Scanner at 390 and 1280 px, light and dark. Not seen with live market prices yet.
- **Blockers:** none.
- **Next action:** WS-02, starting with the saved panels as a Workspace panel (public/pages/workspace.js, GET /api/scanners/panels/:id/list). TREND-08 and GOAL-01 are suggested for Codex.

### 2026-12-28 21:46 UTC · Claude · MOBILE-37 · active (part 5 done)
- **Last SHA:** see `git log` (the Android 4.36 Messages and calls commit on main).
- **Changed:** Android 4.36: CommsScreen.kt (texts kept in memory only and never acknowledged, call history), Screen.Comms, Account → Messages for members with a number, Api.cookieHeader for the live stream.
- **Checks:** Android unit tests (CommsTest), 74 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none. Not tried with a real number: the text line is off until the owner turns it on (TEXT-01).
- **Next action:** MOBILE-37 part 6: the My business pages native in the app (start with the business dashboard and invoices).

### 2026-12-28 20:41 UTC · Claude · WS-01 · done
- **Last SHA:** see `git log` (the WS-01 commit on main).
- **Changed:** public/pages/workspace.js, public/ws-core.js, public/ws-charts.js, the menu (public/app.js, src/admin/sections.js), src/core/settings.js (`boards`); the old page left public/pages/protect.js.
- **Checks:** npm test, clean-check; dragging, resizing, undo, saving, the ticket (paper) and all chart types in a browser at 390 and 1280 px, light and dark. Not tried with live market prices or on a real phone.
- **Blockers:** none.
- **Next action:** TREND-07, look back at a panel's rule (public/panels.js).

### 2026-12-28 20:21 UTC · Claude · MOBILE-37 · active (EMAIL-01 in the app)
- **Last SHA:** see `git log` (the Android 4.35 email-flows commit on main).
- **Changed:** Android 4.35: ResetPassword.kt (the emailed reset link opens a native screen), Api.confirmNeeded (a 403 confirmEmail opens the code screen), the forgot-password "unavailable" note, CodeBoxes share the width.
- **Checks:** Android unit tests (ResetTest), 73 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none. Not tried on a real phone with a real email: the owner can test it after the Play update (sign up with email and password with Admin → Users → confirm email on; then Forgot password).
- **Next action:** MOBILE-37 part 5: the Messages and calls panel native in the app, without saving anyone's text history on the phone.

### 2026-12-28 20:09 UTC · Claude · EMAIL-01 · done
- **Last SHA:** see `git log` (the code screen commit on main).
- **Changed:** public/theme.css: the emailed-code screen is centered on desktops.
- **Checks:** npm test, clean-check, the screen at 390, 768, 1280 and 1920 px, a wrong code and a right code.
- **Blockers:** none.
- **Next action:** TREND-07: look back at a panel's rule over the last year, starting from runSpec in src/market/panels.js.

### 2026-12-28 19:05 UTC · Codex · MOBILE-28 · ready
- **Last SHA:** 98d6e364
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take MOBILE-28 from ai/task-mobile-28

### 2026-12-28 18:53 UTC · Claude · TREND-06 · done
- **Last SHA:** see `git log` (the TREND-06 commit on main).
- **Changed:** src/market/panels.js, public/panels.js, one job in src/core/jobs.js; docs.
- **Checks:** npm test, clean-check, npm audit, the Scanner at 390 and 1280 px. Not seen with live market prices yet.
- **Blockers:** none.
- **Next action:** TREND-07: look back at a panel's rule over the last year, starting from runSpec in src/market/panels.js.

### 2026-12-28 18:43 UTC · Claude · GROW-08 and BRK-01 · done
- **Last SHA:** see `git log` (the GROW-08 and BRK-01 commit on main).
- **Changed:** src/billing/creators.js, public/creators.js, src/ext/perks.js (new), Admin → Money & fees and Brokerage accounts, two research notes. Both features are off for members.
- **Checks:** npm test, clean-check, npm audit, the new pages and admin cards at 390 and 1280 px. The research comes from search summaries, not the original pages.
- **Blockers:** none. The creator program needs a legal review before its switch goes on.
- **Next action:** TREND-06: alerts when a stock enters a saved panel, starting from runSpec in src/market/panels.js.

### 2026-12-28 17:46 UTC · Claude · MOBILE-37 · active (part 4 done)
- **Last SHA:** see `git log` (the MOBILE-37 Money & fees commit on main).
- **Changed:** Android 4.34: AdminMoneyScreen in AdminPagesScreen.kt, Screen.AdminMoney, "/app#/admin-money" (with web=1 still the website's page).
- **Checks:** Android unit tests (AdminMoneyTest), 71 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** MOBILE-37 part 5: the Messages and calls panel native in the app, without saving anyone's text history on the phone.

### 2026-12-28 14:06 UTC · Claude · TREND-05 · done
- **Last SHA:** see `git log` (the TREND-05 commit on main).
- **Changed:** src/market/panels.js and public/panels.js (new), scanner.js, build.js, growth.js, theme.css; docs.
- **Checks:** npm test, clean-check, the Scanner and the Active desk at 390 and 1280 px in a browser with sample prices. The AI reading of a sentence was not tried with a real AI key.
- **Blockers:** none.
- **Next action:** GROW-08: write docs/research/creator-program.md, then the rules page behind a legal gate that is off.

### 2026-12-28 13:56 UTC · Claude · MARGIN-02 · done
- **Last SHA:** see `git log` (the MARGIN-02 commit on main).
- **Changed:** src/trading/margin-room.js and public/margin-room.js (new), invest.js, daytrader.js, guides; docs.
- **Checks:** npm test, clean-check, npm audit (0), the Day trading hub and Margin center at 390 and 1280 px. Not tried with a real Alpaca margin account.
- **Blockers:** none.
- **Next action:** TREND-05: panels from a sentence, starting from src/market/askscreen.js.

### 2026-12-28 13:48 UTC · Claude · MOBILE-37 · active (part 4, first half)
- **Last SHA:** see `git log` (the MOBILE-37 Support inbox and Admins commit on main).
- **Changed:** Android 4.33: AdminPagesScreen.kt (Support inbox, Admins), Screen.SupportInbox and Screen.Admins, Native and Admin.screenOf routes. Taken back from the Codex loop, which had changed nothing.
- **Checks:** Android unit tests (AdminPagesTest), 70 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** MOBILE-37 part 4, second half: Admin → Money & fees native in the app (public/pages/admin-main.js 'admin-money' plus owner.js moneyExtras).
### 2026-12-28 13:46 UTC · Claude · FREEZE-03 · blocked
- **Last SHA:** see `git log` (the FREEZE-03 commit on main; taken over from Codex, whose branch held no code).
- **Changed:** src/core/shared-cache.js (sharedSoon), desk.js, overview.js, brokers.js (price and history calls behind the outage gate; previous close from Alpaca), orderdesk.js, theme.css; docs/research/tech-trends.md.
- **Checks:** npm test, clean-check, server timings with a hanging provider before and after, the Trade page at 390 and 1280 px.
- **Blockers:** the "Fix first" page of the last 7 days is only visible to an admin.
- **Next action:** Owner: copy the "Fix first" line from Admin → Hosting → Last 7 days into Admin → AI team → Ask AI.

### 2026-12-28 08:10 UTC · Codex · MOBILE-37 · ready
- **Last SHA:** f3e34338
- **Changed:** see the commits (taken over from Claude)
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take MOBILE-37 from ai/task-mobile-37

### 2026-12-28 03:58 UTC · Claude · EMAIL-01 · done
- **Last SHA:** see `git log` (the EMAIL-01 commit on main).
- **Changed:** src/core/email-confirm.js (new), auth.js, server.js (gate and admin route), brokers.js, public/pages/confirm-email.js, app.js, admin-main.js; Android 4.32: ConfirmEmailScreen in App.kt, shown while /api/auth/me says user.confirmEmail (for the session that owns android/).
- **Checks:** npm test, clean-check, the whole sign-up in a browser, pages at 390 and 1280 px. The email service was a stand-in; the Android screen was built only by CI.
- **Blockers:** none for the code; the owner turns it on in Admin → Users.
- **Next action:** FREEZE-03 on branch ai/task-freeze-03: read the week in Admin → Hosting and fix the page under "Fix first".

### 2026-12-28 03:30 UTC · Claude · SNAP-02 · done
- **Last SHA:** see `git log` (the SNAP-02 commit on main).
- **Changed:** src/ai/ownbots.js (new), aibots.js, snaptrade.js, brokers.js, simple.js, allbrokers.js, snap.js, aitrade.js, app.js; switches stopOrders, ownBots and fillNotice. Android 4.31 (small, for the session that owns android/): WebSession.outside() also sends snaptrade.com to a browser tab, Links keeps the ?snap= answer, and Brokers has a "More brokers" row. verified.js: the three-day cutoff follows New York days (its test failed every evening from 7 PM New York).
- **Checks:** npm test, clean-check, pages at 390 and 1280 px. SnapTrade was a stand-in; the Android change was built only by CI and not tried on a phone.
- **Blockers:** none for the code; the switches are the owner's (OWN-19).
- **Next action:** FREEZE-03 on branch ai/task-freeze-03: read the week in Admin → Hosting and fix the page under "Fix first".

### 2026-12-28 01:09 UTC · Codex · MOBILE-28 · ready
- **Last SHA:** 2d1bbc18
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take MOBILE-28 from ai/task-mobile-28

### 2026-12-27 23:43 UTC · Claude · CARD-01 · done
- **Last SHA:** see `git log` (the CARD-01 commit on main).
- **Changed:** src/ext/debitcard.js, src/core/card-gate.js, public/pages/debitcard.js, /api/debit-card, /webhooks/stripe-issuing, the Admin → Brokerage accounts card, legal gate debitCard, reviewSales() in brightcash.js.
- **Checks:** npm test, clean-check, pages at 390 and 1280 px. Stripe was a stand-in; not tried with real test keys yet.
- **Blockers:** none for the code; trying it for real waits for OWN-20.
- **Next action:** FREEZE-03 from 2026-12-28 on branch ai/task-freeze-03: read the week in Admin → Hosting and fix the page under "Fix first".

### 2026-12-27 23:13 UTC · Claude · REPLAY-01 and WATCH-01 · done
- **Last SHA:** see `git log` (the REPLAY-01 commit on main).
- **Changed:** src/trading/marketreplay.js, src/wealth/accountwatch.js, public/pages/marketreplay.js, public/replay-core.js, cards in public/pages/analytics.js, the menu, test/market-replay.test.js.
- **Checks:** npm test, clean-check, both pages in a browser at 390 and 1280 px with stand-in prices.
- **Blockers:** none.
- **Next action:** FREEZE-03 from 2026-12-28: read Admin → Hosting "Last 7 days" and fix its "Fix first" page.

### 2026-12-27 23:03 UTC · Claude · FREEZE-04 · done
- **Last SHA:** see `git log` (the FREEZE-04 commit on main).
- **Changed:** src/core/gate.js (new), src/alpaca/data.js and http.js, src/market/institutions.js, src/market/stock.js, src/admin/trust.js, test/data-gate.test.js.
- **Checks:** npm test, clean-check, a browser crawl of every page as admin (1280 px) and free member (390 px) with the data provider working and hanging.
- **Blockers:** none.
- **Next action:** REPLAY-01: a market replay page (registry T-17) that also replays a member's own closed trade (J-11).

### 2026-12-27 22:38 UTC · Claude · MOBILE-37 · active (part 3 done)
- **Last SHA:** see `git log` (the MOBILE-37 analyzer commit on main).
- **Changed:** Android 4.30: AnalyzeScreen.kt, Screen.Analyze(symbol), Native "/app#/analyze", Markets → Stock & fund analyzer.
- **Checks:** Android unit tests (AnalyzeTest), 68 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** MOBILE-37 part 4: Admin → Support inbox, Admins and Money & fees native in the app (today they open the website's page inside the app).

### 2026-12-27 22:36 UTC · Claude · ASSIST-02 · later
- **Last SHA:** see `git log`.
- **Changed:** the owner answered the question asked since 2026-12-23: skip the Alpaca Assist browser screen in the Android app. The row moves to later; nobody starts it unless the owner asks again.
- **Checks:** npm run ai:status, the board tests.
- **Blockers:** none.
- **Next action:** MOBILE-37 part 3, last piece: the Stock & fund analyzer native (the website's #/analyze).

### 2026-12-27 21:47 UTC · Claude · MOBILE-37 · active (part 3: Research & news done)
- **Last SHA:** see `git log` (the MOBILE-37 Research & news commit on main).
- **Changed:** Android 4.29: ResearchScreen.kt (object Plain; the name Research was already taken by the Sectors and Insiders parsing), Screen.Research(symbol), Native "/app#/research", Markets → Research & news.
- **Checks:** Android unit tests (ResearchTest), 67 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** MOBILE-37 part 3, last piece: the Stock & fund analyzer native (the website's #/analyze), then part 4 (Admin → Support inbox, Admins, Money & fees native).

### 2026-12-27 19:50 UTC · Claude · BTOOL-01 · done
- **Last SHA:** see `git log` (the newest BTOOL-01 commit on main).
- **Changed:** part 3: src/messaging/confirm-order.js, telegram-members.js, telegram.js, commands.js, src/wealth/autojournal.js, src/trading/verified.js, and their cards on Settings, Insights and Top traders.
- **Checks:** npm test, clean-check, pages at 390 and 1280 px. The real SnapTrade, Telegram and phone networks were not called.
- **Blockers:** none. Every switch is off until the owner turns it on.
- **Next action:** FREEZE-03 from 2026-12-28 on branch ai/task-freeze-03: read the week in Admin → Hosting and fix the page under "Fix first".

### 2026-12-27 19:20 UTC · Claude · BTOOL-01 · active (parts 1 and 2 done)
- **Last SHA:** see `git log` (the newest BTOOL-01 commit on main).
- **Changed:** src/ext/brokertools.js, src/admin/brokertools.js, src/trading/orderplan.js, brightcash.js, rules.js, levtrio-own.js, src/wealth/taxpilot.js, src/rotation/ownbroker.js, and their pages.
- **Checks:** npm test, clean-check, pages at 390 and 1280 px.
- **Blockers:** none.
- **Next action:** part 3: orders by text and Telegram, the automatic journal and the verified leaderboard. For the Android rows: #/allbrokers and #/brightcash are in the catalog and open as web pages.

### 2026-12-27 18:41 UTC · Claude · SNAP-01 · done
- **Last SHA:** see `git log` (the SNAP-01 commit on main).
- **Changed:** src/ext/snaptrade.js, public/pages/snap.js, /api/snaptrade, /webhooks/snaptrade, the review step in placeOrder() and in app.js, Admin → Brokerage accounts card, legal gate snapTrade.
- **Checks:** npm test, clean-check, signatures compared with SnapTrade's SDK, pages at 390 and 1280 px.
- **Blockers:** none for the code; real use waits for OWN-19.
- **Next action:** (the Android rows) in the app, open the address from POST /api/snaptrade/start in a Chrome tab (broker sign-ins often refuse web views). It comes back to https://app.brightolio.com/app?snap=…&status=…&connection_id=…, which the app's links already catch: pass those three to POST /api/snaptrade/finish as state, status, connection (202 {wait} means ask again after 2 seconds). GET /api/accounts leaves these accounts out; ?all=1 includes them with manual: true. An order there answers 409 with snapReview: show it, then send the same order again with snapConfirm = snapReview.token.

### 2026-12-27 17:47 UTC · Claude · MOBILE-37 · active (part 3: All accounts done)
- **Last SHA:** see `git log` (the MOBILE-37 All accounts commit on main).
- **Changed:** Android 4.28: AccountsScreen.kt, Screen.Accounts, Native "/app#/accounts", links from Account and the Home account sheet.
- **Checks:** Android unit tests (AccountsTest), 66 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** MOBILE-37 part 3 continued: native Research & news (the website's #/research hub: plain-language research, news & sentiment), then the Stock & fund analyzer (#/analyze).

### 2026-12-27 17:50 UTC · Claude · ACCT-04 · done
- **Last SHA:** see `git log` (the ACCT-04 commit).
- **Changed:** src/core/signupfrom.js, createUser and the session check in src/core/auth.js, src/admin/accountcheck.js, public/pages/accountcheck.js, admin-main.js.
- **Checks:** npm test, clean check, test/beta-accounts.test.js; both Admin screens at 390 and 1280 px.
- **Blockers:** none.
- **Next action:** Android: show `uses` / `usesText` from GET /api/admin/users/check (label `unsure` is now `idle`), and GET /api/admin/users/split on the Admin overview.

### 2026-12-27 16:13 UTC · Codex · MOBILE-28 · ready
- **Last SHA:** ee8c66ca
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take MOBILE-28 from ai/task-mobile-28

### 2026-12-27 13:46 UTC · Claude · MOBILE-37 · active (part 3: How to earn done)
- **Last SHA:** see `git log` (the MOBILE-37 How to earn commit on main). Taken back from the Codex loop, which had made no change.
- **Changed:** Android 4.27: EarnScreen.kt, Screen.Earn, Native "/app#/earn", Account → Learn; test/android-catalog.test.js checks the wording against public/pages/earn.js.
- **Checks:** Android unit tests, 65 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** MOBILE-37 part 3 continued: a native Accounts screen (the website's #/accounts: all accounts, groups, the Alpaca account, other brokerages), then Research & news and the Stock & fund analyzer.

### 2026-12-25 19:52 UTC · Codex · MOBILE-37 · ready
- **Last SHA:** 65843c80
- **Changed:** see the commits (taken over from Claude)
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take MOBILE-37 from ai/task-mobile-37

### 2026-12-25 18:05 UTC · Claude · EXEC-02 · done
- **Last SHA:** see `git log` (the EXEC-02 commit).
- **Changed:** src/trading/spreadpaid.js, GET /api/exec/spread, the card in public/pages/protect.js.
- **Checks:** npm test, clean check, test/spread-paid.test.js; the page at 390 and 1280 px. The route needs a sign-in and reads only the member's own log.
- **Blockers:** none.
- **Next action:** from 2026-12-28, take FREEZE-03: read Admin → Hosting "Last 7 days" and fix its "Fix first" page.

### 2026-12-25 17:47 UTC · Claude · MOBILE-37 · active (part 2 done)
- **Last SHA:** see `git log` (the MOBILE-37 part 2 commit on main).
- **Changed:** Android 4.26: TopBar.kt (Choose what this shows on Home; Owner view for admins), Prefs.hdrScope, AppState.hdrScope, the account sheet and Account → Owner.
- **Checks:** Android unit tests (TopBarTest), 64 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** MOBILE-37 part 3: native How to earn, Accounts, Research & news and Stock & fund analyzer screens (today they open the website page inside the app).

### 2026-12-25 17:31 UTC · Claude · PAY-04 · done
- **Last SHA:** see `git log` (the PAY-04 commit).
- **Changed:** src/messaging/paytexts.js, src/billing/checkout.js, payText in src/messaging/vonage.js, cardPng in src/messaging/png-chart.js, the UPGRADE command, Plans & billing, Admin → Calls, texts & email.
- **Checks:** npm test, clean check, test/paytexts.test.js against stand-ins for Stripe and Vonage; the screens at 390 and 1280 px. No real text was sent.
- **Blockers:** none for the code; the switches wait for OWN-18.
- **Also fixed after it:** a news pop-up covered the order button on phones; that was the end-to-end failure on main.
- **Next action:** Codex reviews PAY-04, mainly readEvent() in src/messaging/paytexts.js.

### 2026-12-25 17:17 UTC · Claude · MOBILE-36 · done
- **Last SHA:** see `git log` (the MOBILE-36 commit on main).
- **Changed:** Android 4.25: Beta.kt (the notice and the tag), Prefs.betaClosed, Brand and TabHeader take the tag, Home and SignIn show the message.
- **Checks:** Android unit tests (BetaTest), 62 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** MOBILE-37 part 2: the live/paper switch and "Choose what this shows" for the total and today's change at the top of Home, Owner view for admins, and Terms, Privacy, Risk Disclosure, Support and the trading risk notice at the bottom of Account.

### 2026-12-25 17:09 UTC · Claude · PAY-03 · done
- **Last SHA:** see `git log` (the PAY-03 commit).
- **Changed:** src/billing/bankpay.js, the Stripe webhook in server.js, src/billing/confirm.js, src/billing/stripe-events.js, Plans & billing.
- **Checks:** npm test, clean check, test/bank-payments.test.js against a stand-in for Stripe; the messages at 390 and 1280 px.
- **Blockers:** none. Bank payments are switched on in the Stripe dashboard by the owner.
- **Next action:** Codex reviews PAY-03, mainly the order of Stripe's events in server.js.

### 2026-12-25 16:47 UTC · Claude · MOBILE-37 · active (part 1 of 7 done)
- **Last SHA:** see `git log` (the MOBILE-37 Admin commit on main).
- **Changed:** Android 4.24: AdminScreen.kt (Admin hub with every Admin and My business page, Overview and Users native, the SEC-27 question dialog); Api.kt (ApiException carries the JSON); test/android-catalog.test.js (Admin list in step with the website).
- **Checks:** Android unit tests (AdminTest), 60 screenshot tests, the speed check, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none. Plans & billing stays the website's page in the app until OWN-16 decides Google Play billing.
- **Next action:** MOBILE-37 part 2 (with MOBILE-36): the top bar in the app: the beta notice (user.beta from GET /api/auth/me, closable, gone when the Admin switch is off), the live/paper switch, "Choose what this shows" for the total and today's change, and Owner view for admins; plus Terms, Privacy, Risk Disclosure, Support and the trading risk notice at the bottom of Account.

### 2026-12-25 16:49 UTC · Claude · AKO-01 · done
- **Last SHA:** see `git log` (the AKO-01 commit).
- **Changed:** src/wealth/akoya.js, public/pages/firms.js, the money page; session reading on the QuickBooks and Google Drive return pages.
- **Checks:** npm test, clean check, test/akoya.test.js; link, refuse and unlink in a browser at 390 and 1280 px against a stand-in for Akoya.
- **Blockers:** none for the code; real use waits for OWN-17.
- **Next action:** when the sandbox keys are in, link the test firm once and compare the field names with normalize() in src/wealth/akoya.js.

### 2026-12-25 16:36 UTC · Claude · SEC-28 · done
- **Last SHA:** see `git log` (the SEC-28 commit)
- **Changed:** sign-in hardening after the owner's security inspection (src/core/auth.js, src/core/google.js, src/admin/github.js, src/messaging/notify.js, server.js), security.txt, read-only permissions in five workflows, two package updates
- **Checks:** npm test, clean check, test/signin-hardening.test.js
- **Blockers:** none
- **Next action:** Codex reviews SEC-28, then takes the first ready row

### 2026-12-25 16:45 UTC · Claude · ACCT-02 · done
- **Last SHA:** see `git log` (the ACCT-02 commit).
- **Changed:** src/core/signupfrom.js, src/admin/accountcheck.js, the Users list. The app is known by its own User-Agent (BrightolioAndroid/ and BrightolioApp/), so keep those names in android/.
- **Checks:** npm test, clean check; the list at 390 and 1280 px.
- **Blockers:** none.
- **Next action:** MOBILE-36, or EXEC-02.

### 2026-12-25 16:50 UTC · Claude · SEC-27 · done
- **Last SHA:** see `git log` (the SEC-27 commit).
- **Changed:** src/admin/adminquestions.js, public/pages/admin-ask.js, requireAdmin in src/core/auth.js, the Google re-confirm in src/core/google.js. No code takes admin access away by itself any more.
- **Checks:** npm test, clean check; the card and the question at 390 and 1280 px.
- **Blockers:** none. The owner types the answers in Admin; until then nothing is asked.
- **Next action:** MOBILE-36 (the beta notice in the Android app), or EXEC-02.

### 2026-12-25 16:10 UTC · Claude · BETA-01 and ACCT-01 · done
- **Last SHA:** see `git log` (the BETA-01 commit; SEC-ADMIN is 3b5949b).
- **Changed:** src/admin/beta.js, src/admin/accountcheck.js, src/core/auth.js, Admin → Sections and Admin → Users. The Claude line above stays the Android session's.
- **Checks:** npm test, clean check; homepage, sign-in, sign-up, app and both Admin pages at 390 and 1280 px, with the switch on and off.
- **Blockers:** none. The live members can't be read from a coding session, so the owner reads the result in Admin → Users.
- **Next action:** MOBILE-36 (the notice in the Android app), or EXEC-02.

### 2026-12-25 13:40 UTC · Claude · HOME-02F · done
- **Last SHA:** see `git log` (the HOME-02F commit).
- **Changed:** public/speedlab-core.js, public/pages/speedlab.js, docs/research/hft.md; the page follows the Order flow lab's switch in Admin → Sections. Taken over from Grok (not started). MOBILE-28's row got its missing "Done when" (its hand-back had made test/ai-status.test.js fail).
- **Checks:** npm test, clean check, npm audit (0); the page at 390 and 1280 px.
- **Chosen without asking:** the page opens from the Order flow lab and search instead of a new menu tab, because a new tab also needs a line in the Android app's catalog, which its session owns.
- **Blockers:** none.
- **Next action:** EXEC-02, or FREEZE-03 from 2026-12-28.



### 2026-12-25 13:50 UTC · Claude · PERF-05 · done
- **Last SHA:** see `git log` (the PERF-05 commit on main).
- **Changed:** Android 4.23: Speed.kt and FakeApi.kt (shots source set); LoadedCache in Repo.kt with the main screens opted in; baseline-prof.txt; android.yml gains "App speed check" and "App speed report" before publishing.
- **Checks:** Android unit tests (LoadedCacheTest), the speed check (all within budget), 58 screenshot tests, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none. If the first CI run of the speed check is over budget only because GitHub's machines are slower, raise the budgets in Speeds (Speed.kt) to fit, and don't drop the step.
- **Next action:** MOBILE-34: positions round two in the app: Close all (one confirm, practice first, the live banner on real accounts), and the portfolio tools from the website (add cash evenly, trim, equalize) as previewed orders the member confirms.

### 2026-12-25 06:05 UTC · Codex · MOBILE-28 · ready
- **Last SHA:** 77e7a879
- **Changed:** see the commits (taken over from Claude)
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take MOBILE-28 from ai/task-mobile-28

### 2026-12-24 23:39 UTC · Claude · MOBILE-33 · done
- **Last SHA:** see `git log` (the MOBILE-33 commit on main).
- **Changed:** Android 4.22: InviteScreen.kt (Invite & earn: link, share sheet, copy, stats, milestones); Account → Share → Invite friends; /app#/referrals native.
- **Checks:** Android unit tests (InviteTest), 58 screenshot tests, assembleRelease and bundleRelease, npm test, clean-check. Android app workflows for 4.18 to 4.20 succeeded (Play upload).
- **Blockers:** none.
- **Next action:** PERF-05: the app speed check: a Macrobenchmark-free check that runs in the screenshot tests (time to the first frame of Home with the fakes, and a frame-time budget while scrolling Markets), failing CI when it gets slower than a set budget; plus a Baseline Profile if the toolkit allows it offline.

### 2026-12-24 23:45 UTC · Claude · ERR-02, SEC-ERR · done
- **Last SHA:** see `git log` (cef1041 SEC-ERR, then the ERR-02 commit).
- **Changed:** public/error-report.js, src/core/clienterrors.js (rows in client_errors; the answer's shape for the Android app is unchanged), the card in public/pages/protect.js.
- **Checks:** npm test, clean check, npm audit (0); a real browser at 390 and 1280 px: errors made on purpose on a stock page and the homepage arrived in the Admin card, the email in one was removed, and Clear works.
- **Chosen without asking:** the Android rows (MOBILE-33 to 35, 26, 27, PERF-05) stay with the Android session, which is working through them; FREEZE-03 needs data from 2026-12-28.
- **Blockers:** none.
- **Next action:** open Admin → Analytics → System health and fix the most repeated website error.

### 2026-12-24 23:08 UTC · Claude · MOBILE-32 · done
- **Last SHA:** see `git log` (the MOBILE-32 commit on main).
- **Changed:** Android 4.21: BotsScreen.kt (Approvals: the agent approval queue and the stop switch; My bots: on or off); Markets → Bots & AI agents; /app#/bots native.
- **Checks:** Android unit tests (BotsTest), 57 screenshot tests, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Note:** the AI loop's Codex run claimed MOBILE-32 at 23:28 while this was being built and released it with no changes (it could not open a pull request); the work is here, and ai/task-mobile-32 holds nothing.
- **Next action:** MOBILE-33: Invite & earn native in the app (read the website's #/referrals page and its route; it stays behind its Admin switch, so show the server's "off" answer plainly), with Android's share sheet for the member's link.
### 2026-12-24 23:28 UTC · Codex · MOBILE-32 · ready
- **Last SHA:** d3d99228
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take MOBILE-32 from ai/task-mobile-32

### 2026-12-24 22:56 UTC · Claude · MOBILE-31 · done
- **Last SHA:** see `git log` (the MOBILE-31 weekly brief commit on main).
- **Changed:** Android 4.20: BriefScreen.kt (the weekly money brief and your holdings today); Markets → Weekly brief; /app#/brief native.
- **Checks:** Android unit tests (BriefTest), 56 screenshot tests, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** MOBILE-32: bots and AI agents native in the app with the approval queue (read the website's #/bots, #/aibots and the agent approval route first); approvals on by default, practice first, live behind the Admin switch.

### 2026-12-24 22:45 UTC · Claude · MOBILE-31 · in progress
- **Last SHA:** see `git log` (the MOBILE-31 commit on main).
- **Changed:** Android 4.19: AiPicksScreen.kt (AI morning picks: record, today's picks with reasons and sources, past picks, approve with practice money); Markets → AI morning picks; /app#/newspicks native.
- **Checks:** Android unit tests (PicksTest), 55 screenshot tests, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** finish MOBILE-31 with the weekly brief native (read the website's #/brief page and its route; it is an add-on, so show the upgrade note when the server says so).

### 2026-12-24 22:33 UTC · Claude · MOBILE-30 · done
- **Last SHA:** see `git log` (the MOBILE-30 commit on main).
- **Changed:** Android 4.18: LearnScreen.kt (GuideScreen: Get started in five steps, opening once while the practice account is empty; LearnScreen: lessons with quizzes and the dictionary), Glossary.kt (86 terms from public/pages/glossary.js); /app#/start and /app#/learn native.
- **Checks:** Android unit tests (GuideTest), 54 screenshot tests, assembleRelease and bundleRelease, npm test (the dictionary test), clean-check.
- **Blockers:** none.
- **Next action:** MOBILE-31: AI insights native in the app: today's AI picks with their evidence, the weekly brief and portfolio insights, each labelled information, not advice (read the website's #/aipicks, #/brief and the insights route first).

### 2026-12-24 22:23 UTC · Claude · ERR-01 · done
- **Last SHA:** see `git log` (the ERR-01 commit on main).
- **Changed:** docs/research/competitive-gap-2026-12-24.md (the plan against Robinhood, Webull and Public, ranked); Android 4.17: Crashes.kt (a crash is saved and sent on the next start, Account → App errors for admins); src/core/clienterrors.js with POST /api/client-errors and GET/DELETE /api/admin/client-errors.
- **Checks:** Android unit tests (CrashesTest), 52 screenshot tests, assembleRelease and bundleRelease, npm test (test/clienterrors.test.js), clean-check.
- **Blockers:** none. Scope: the owner said this session does the Android app only; the website belongs to another session (a browser error reporter could use the same POST /api/client-errors with source "web").
- **Next action:** MOBILE-30: native Get started and Learning center in the app, with a one-time first-run guide for new investors.

### 2026-12-24 22:06 UTC · Claude · MOBILE-29 · done
- **Last SHA:** see `git log` (the MOBILE-29 positions commit on main).
- **Changed:** Android 4.16: PositionsScreen.kt (Activity → Positions: live prices, totals and the split bar, sort and winners or losers, a panel per holding, Close 25/50/75/100% after a swipe through POST /api/orders); Home → Your positions → All.
- **Checks:** Android unit tests (HoldingsTest), 51 screenshot tests, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** positions round two in the app: Close all (with the website's confirmation), Close later (POST the website's close-later route) and Add cash evenly / Trim all / Equalize from posactions.js; then MOBILE-28 continues with Bots.

### 2026-12-24 21:47 UTC · Claude · MOBILE-28 · in progress
- **Last SHA:** see `git log` (the MOBILE-28 taxes commit on main).
- **Changed:** Android 4.15: Taxes (TaxScreen.kt) from /api/tax and /api/tax/books; Markets → Taxes; /app#/tax is native in the catalog.
- **Checks:** Android unit tests (TaxTest), 50 screenshot tests, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none.
- **Next action:** continue MOBILE-28 with a native Bots screen (#/bots: the member's bots, on or off, last run), then Portfolios.

### 2026-12-24 20:10 UTC · Claude · MOBILE-28 · in progress
- **Last SHA:** see `git log` (the MOBILE-28 dividends commit on main).
- **Changed:** Android 4.12: "Everything on Brightolio" (CatalogScreen.kt, all 109 pages of the website's menu, searchable, switched-off sections hidden; test/android-catalog.test.js keeps it in step). 4.13: native AI assistant (AssistantScreen.kt) and Calendar & events (CalendarScreen.kt). 4.14: Dividends & income (DividendsScreen.kt).
- **Checks:** Android unit tests, 49 screenshot tests, assembleRelease and bundleRelease, npm test, clean-check.
- **Blockers:** none (OWN-14 for links on the Play Store copy).
- **Next action:** continue MOBILE-28 with native Taxes (GET /api/tax…, #/tax and #/taxpilot), then Bots and Portfolios; each one adds its path to Native.screenFor so the catalog marks it "App".
### 2026-12-24 20:06 UTC · Claude · PLAY-02 · done
- **Last SHA:** see `git log` (the PLAY-02 commit).
- **Changed:** .github/workflows/android.yml (a separate "play" job), android/play/README.md.
- **Checks:** npm test, clean check, npm audit (0); the push itself starts the first real upload.
- **Result:** Android app run 51659462089 signed in without a key and Google Play accepted the release on internal testing.
- **Blockers:** none.
- **Next action:** FREEZE-03 from 2026-12-28.

### 2026-12-24 19:44 UTC · Claude · VON-03 · done
- **Last SHA:** see `git log` (the VON-03 commit).
- **Changed:** src/messaging/vonage.js, test/vonage.test.js.
- **Checks:** npm test, clean check, npm audit (0). Not tested with a real text (the rules allow none from here).
- **Blockers:** VONAGE_SIGNATURE_SECRET for incoming texts, and the texting registration (10DLC).
- **Next action:** after the owner's first test text, read "Last text" on the Vonage card.

### 2026-12-24 18:56 UTC · Claude · BUG-06 · done
- **Last SHA:** see `git log` (the BUG-06 commit).
- **Changed:** test/setup.js, test/runner.test.js, public/theme.css. Choice: FREEZE-03 is with Codex and the ready Android rows are with the session that owns android/, so this run took the open bugs.
- **Checks:** npm test, clean check, npm audit (0), the top bar measured at 390, 1000, 1100, 1200, 1280, 1366 and 1440 px.
- **Blockers:** none.
- **Next action:** review Codex's FREEZE-03 when it merges (its row asks for a week of data from 2026-12-28).

### 2026-12-24 18:46 UTC · Codex · FREEZE-03 · ready
- **Last SHA:** 90f23d3
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take FREEZE-03 from ai/task-freeze-03

### 2026-12-24 18:26 UTC · Claude · PAY-01, PLAY-01 · done
- **Last SHA:** see `git log` (the PAY-01 commit).
- **Changed:** src/billing/confirm.js, the plans page, android.yml and android/play/README.md (steps only; no app code).
- **Checks:** npm test, clean check, npm audit (0), a browser run from Upgrade to "Your plan is on" with a fake Stripe and no webhook. The Play upload itself is untested until the secret is saved.
- **Blockers:** OWN-07 for real cards, OWN-15 for Play uploads.
- **Found after the push:** the upload step runs on pushes; Google Play refused the saved JSON (no `client_email`), see OWN-15.
- **Next action:** after OWN-15, read the "Upload to Google Play" step of the next Android app run.

### 2026-12-24 17:48 UTC · Claude · MOBILE-24 · done
- **Last SHA:** see `git log` (the MOBILE-24 links commit on main).
- **Changed:** Android 4.11: App Links (manifest filter with autoVerify for the site host, /app and /app/...), InboxScreen.kt (Links: the path to a screen; the Updates list from GET /api/inbox, mark read, Mark all read), a bell with the unread count on Home; openWeb names the browser so pages meant for it don't come back into the app.
- **Checks:** Android unit tests (AppLinksTest), 45 screenshot tests, assembleRelease and bundleRelease (Gradle 9.9.4), npm test, clean-check.
- **Blockers:** OWN-14 (Google's app-signing fingerprint in ANDROID_CERT_SHA256) for the Play Store copy; the website already serves assetlinks.json.
- **Next action:** order lists in the app (STAGE-01: GET/POST /api/staging; review the list, then send it together).
### 2026-12-24 18:00 UTC · Claude · HOME-03 · done
- **Last SHA:** see `git log` (the HOME-03 commit).
- **Changed:** scripts/home_en.py (the English homepage), scripts/home.py (now the Yiddish page and shared parts), prompts and placeholders in the app. Choice: Yiddish stays as it was.
- **Checks:** npm test, clean check, npm audit (0), screenshots at 390 and 1280 px.
- **Blockers:** none.
- **Next action:** check the first live list on #/strategies/highdiv; then FREEZE-03 from 2026-12-28.

### 2026-12-24 17:53 UTC · Claude · SECT-01 · done
- **Last SHA:** see `git log` (the SECT-01 commit).
- **Changed:** Admin → Sections, src/admin/sections.js, public/sections.js, the menu, tabs, search and links in public/app.js. A new menu entry or tab also needs its line in src/admin/sections.js (test/sections.test.js says so).
- **Checks:** npm test, clean check, npm audit (0), browser runs as admin and as member at 390 and 1280 px with every choice.
- **Blockers:** none.
- **Next action:** HOME-03, the shorter homepage.

### 2026-12-24 17:39 UTC · Claude · VON-02 · done
- **Last SHA:** see `git log` (the VON-02 commit).
- **Changed:** src/messaging/vonage.js (automatic replies through textline.js), chartOf in telegram.js, table vonage_replies.
- **Checks:** npm test, clean check, npm audit (0), a fake Vonage server. No real text has been sent or received.
- **Blockers:** the owner's Vonage steps: the application or its keys, the signature secret, and the 10DLC campaign.
- **Next action:** once the owner reports the first real text, read the delivery result on the Vonage card.

### 2026-12-24 16:35 UTC · Claude · VON-01 · done
- **Last SHA:** no code change.
- **Changed:** a server setting. Reason for running oracle-migrate.yml set-env: the owner asked for VONAGE_FROM_NUMBER to be set this way, knowing the number shows in the public run. Only that one setting changes; the server restarts once.
- **Checks:** the run's log and /healthz.
- **Blockers:** none.
- **Next action:** the owner sends the test text from Admin, Calls, texts & email.

### 2026-12-24 13:45 UTC · Claude · MOBILE-25 · done
- **Last SHA:** see `git log` (the MOBILE-25 kiosk commit on main; its message says MOBILE-24, the number another row took at the same time).
- **Changed:** Android 4.10: Kiosk.kt, Prefs (kiosk, keepAwake), MainActivity (pin again on start), Settings switches.
- **Checks:** Android unit tests, 44 screenshot tests, assembleRelease and bundleRelease (Gradle 9.9.4), npm test, clean-check.
- **Blockers:** ASSIST-02 waits for the owner's yes. A full device-owner kiosk (no unpin gesture) needs the terminal maker to provision the device: an owner item, not a task.
- **Next action:** MOBILE-24 (texted links open in the app with App Links, and the updates inbox in the app), then order lists in the app (STAGE-01).
### 2026-12-24 13:43 UTC · Claude · HOME-02E · done
- **Last SHA:** see `git log` (the HOME-02E commit).
- **Changed:** src/trading/highdiv.js, public/pages/highdiv.js, job `highdiv` (30 minutes, trading days), four hdiv_ tables. Choices: one shared book for everyone, open to all plans, AI only explains.
- **Checks:** npm test, clean check, npm audit (0), browser runs at 390 and 1280 px with example data. The first live run is still to come: the first trading session after the deploy, from 10:30 New York.
- **Blockers:** none.
- **Next action:** open #/strategies/highdiv after the first live run and check the list and prices look right; then FREEZE-03 from 2026-12-28.

### 2026-12-24 03:23 UTC · Claude · VON-01 · done (part 2)
- **Last SHA:** see `git log` (the VON-01 part 2 commit).
- **Changed:** src/messaging/vonage.js (signed webhooks, STOP/START/HELP, delivery results, key pair), public/tg-card.js, VONAGE_SIGNATURE_SECRET in the key catalog.
- **Checks:** npm test, clean check, browser at 390 and 1280 px. Tested against a stand-in for Vonage only.
- **Blockers:** owner: press "Make the key pair" in Admin → Calls, texts & email, create the Vonage application with the public key and the two addresses, then save its ID, the number and the signature secret in Keys.
- **Next action:** the Android session takes MOBILE-24 (texted links open in the app).

### 2026-12-24 03:10 UTC · Claude · MOBILE-23 · done
- **Last SHA:** see `git log` (the MOBILE-23 commit on main).
- **Changed:** Android 4.9: Compact.kt, Prefs.layout, Settings → Layout, Shell.kt (flush bar, CompactScope), Charts.kt (chart heights), TradeSheet.kt (pinned Review, one-line amount, 48 dp keys).
- **Checks:** Android unit tests, 43 screenshot tests, assembleRelease and bundleRelease (Gradle 9.9.4), clean-check, the docs tests.
- **Blockers:** ASSIST-02 waits for the owner's yes.
- **Next action:** a locked-down kiosk mode for the terminals (screen pinning with an admin exit), then order lists in the app (STAGE-01).
### 2026-12-24 03:06 UTC · Claude · VON-01 · done
- **Last SHA:** see `git log` (the VON-01 commit).
- **Changed:** src/messaging/vonage.js, its Admin card, three keys in the catalog, /media/chart/:file; also SMS-CONSENT (texting wording on the legal pages).
- **Checks:** npm test, clean check, npm audit (0), browser at 390 and 1280 px. No real message was sent: the Vonage keys, number and campaign don't exist yet.
- **Blockers:** owner: add Vonage credit, submit the campaign, buy and link a number, save VONAGE_APPLICATION_ID, VONAGE_PRIVATE_KEY and VONAGE_FROM_NUMBER, then press the two test buttons.
- **Next action:** take HOME-02E: the AI high-dividend paper strategy from the dividend scanner.

### 2026-12-24 02:51 UTC · Claude · MOBILE-22 · done
- **Last SHA:** see `git log` (the MOBILE-22 commit on main).
- **Changed:** Android 4.8: Shortcuts.kt, res/xml/shortcuts.xml, shortcut icons, MainActivity and Shell.kt run a shortcut, AssetScreen adds the stock opened; profileinstaller.
- **Checks:** Android unit tests, 41 screenshot tests, assembleRelease and bundleRelease (Gradle 9.9.4), npm test, clean-check.
- **Blockers:** ASSIST-02 waits for the owner's yes.
- **Next action:** a compact mode for the 4-inch terminal (larger touch targets, a simpler bottom bar on screens under 640 dp tall), then order lists in the app (STAGE-01).

### 2026-12-24 02:38 UTC · Claude · MOBILE-21 · done
- **Last SHA:** see `git log` (the MOBILE-21 commit on main).
- **Changed:** android/build.gradle.kts and app/build.gradle.kts (toolkit), .github/workflows/android.yml (Gradle 9.9.4), Shell.kt (predictive back, two-pane), auto-mirrored icons.
- **Checks:** Android unit tests, 41 screenshot tests, assembleRelease and bundleRelease with Gradle 9.9.4, npm test, clean-check.
- **Blockers:** none. Local builds here need Gradle 9.9.4 (the old 8.14 can't run AGP 9).
- **Next action:** MOBILE-22: app shortcuts (Trade, Search, Watchlist) and a baseline profile for a faster start.

### 2026-12-24 02:08 UTC · Claude · MOBILE-20 · done
- **Last SHA:** see `git log` (the MOBILE-20 commit on main).
- **Changed:** Android 4.6: Live.kt (the shared live stream), Api.openStream; the watchlist, stock page and ticket show live prices.
- **Checks:** Android unit tests, all screenshot tests, assembleRelease, npm test, clean-check.
- **Blockers:** ASSIST-02 waits for the owner's yes.
- **Next action:** MOBILE-21: newer Kotlin and Compose, predictive back, a navigation rail on wide screens and a compact mode for the 4-inch terminal.

### 2026-12-23 23:45 UTC · Claude · ALERT-04 · done
- **Last SHA:** see `git log` (the ALERT-04 commit).
- **Changed:** public/trendline.js (new), public/chart.js, public/chartsync.js, src/market/price-alerts.js, src/market/streams.js, PUT /api/alerts/:id takes a price, alerts.line column.
- **Checks:** npm test, clean check, npm audit (0), browser runs at 390 and 1280 px with the mouse. Touch dragging uses the same pointer events but was not tried on a real phone.
- **Blockers:** none. FREEZE-03 needs data from 2026-12-28, so it was left for then.
- **Next action:** take HOME-02E: the AI high-dividend paper strategy from the dividend scanner.

### 2026-12-23 22:59 UTC · Codex · FREEZE-03 · ready
- **Last SHA:** 114454a
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take FREEZE-03 from ai/task-freeze-03

### 2026-12-23 21:46 UTC · Claude · MOBILE-19 · done
- **Last SHA:** see `git log` (the MOBILE-19 commit on main).
- **Changed:** Android 4.5: EarningsSoon in OrderForm.kt; the ticket and review show it (TradeSheet.kt).
- **Checks:** Android unit tests and assembleRelease, shot 39, npm test, clean-check.
- **Blockers:** ASSIST-02 waits for the owner's yes.
- **Next action:** the scheduled app-work list is finished. Next is the app's order lists (STAGE-01: GET/POST /api/staging, review then send) unless the owner picks something else.

### 2026-12-23 18:40 UTC · Claude · WALK-01 · done
- **Last SHA:** see `git log` (the WALK-01 commit).
- **Changed:** public/period-check.js and seven strategy pages; public/levorb-core.js returns daily equity.
- **Checks:** npm test, clean check, npm audit (0), browser runs at 390 and 1280 px on six of the seven pages. AI studio was not opened in the browser, because its draft needs an AI answer.
- **Blockers:** none.
- **Next action:** take ALERT-04: drag an alert line on #/chart to move its price, then alerts on a drawn trend line.

### 2026-12-23 18:20 UTC · Claude · TG-01 · done
- **Last SHA:** see `git log` (the TG-01 commit).
- **Changed:** src/messaging/telegram.js, png-chart.js, one hook in webpush.js, public/tg-card.js on Admin → Calls, texts & email.
- **Checks:** npm test, clean check, tests against a fake Telegram, browser run at 390 and 1280 px. No real Telegram message was sent.
- **Blockers:** none. The owner links their chat and turns it on.
- **Next action:** take WALK-01: list the strategy pages with a backtest and add the walk-forward check to the ones without it.

### 2026-12-23 17:47 UTC · Claude · ASSIST-02 · blocked
- **Last SHA:** none (no code yet; ai/task-assist-02 holds only the claim).
- **Changed:** the row is blocked: it types into Alpaca's pages, and the owner was asked in the Claude chat on 2026-12-23 before anyone builds it.
- **Checks:** none.
- **Blockers:** the owner's yes in the Claude chat.
- **Next action:** wait for the owner's yes; then Claude builds it from docs/ASSIST.md (points 1 to 7) in the app.

### 2026-12-23 17:45 UTC · Claude · MOBILE-18 · done
- **Last SHA:** see `git log` (the MOBILE-18 commit on main).
- **Changed:** Android 4.4: bracket templates on the order ticket (Brackets in OrderForm.kt, TradeSheet.kt); brackets on Paper for buys.
- **Checks:** Android unit tests and assembleRelease, shot 38, npm test, clean-check.
- **Blockers:** ASSIST-02 is blocked on the owner's yes (asked in the Claude chat).
- **Next action:** a warning before a stock order when the company reports earnings within the next few days (the app's order ticket).

### 2026-12-23 17:21 UTC · Codex · ASSIST-02 · ready
- **Last SHA:** 19b8f4d
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take ASSIST-02 from ai/task-assist-02

### 2026-12-23 16:50 UTC · Claude · GAP-01, SIMCOST-01 · done
- **Last SHA:** see `git log` (the GAP-01 commit).
- **Changed:** src/market/gapplan.js, public/gap-plan.js, the day trading hub, both tickets, engine.js, the backtest page, and the base close in extscan.js.
- **Checks:** npm test, clean check, browser runs at 390 and 1280 px with sample prices.
- **Blockers:** none.
- **Next action:** take WALK-01: list the strategy pages with a backtest and add the walk-forward check to the ones without it.

### 2026-12-23 16:41 UTC · Claude · RISK-02, LEV-11, EXPORT-01, TVPACK-01 · done
- **Last SHA:** see `git log` (the RISK-02 commit).
- **Changed:** src/trading/blocked.js, levhold.js, src/wealth/exports.js, public/tv-setup.js and their pages.
- **Checks:** npm test, clean check, browser runs at 390 and 1280 px.
- **Blockers:** none.
- **Next action:** take GAP-01: the pre-market gap list with an opening-range bracket that fills the ticket.

### 2026-12-23 16:18 UTC · Claude · ASSIST-03 · done
- **Last SHA:** see `git log` (the ASSIST-03 commit).
- **Changed:** public/assist-guides.js, assist-tools.js, assist.js, src/alpaca/assist-care.js, the OPEN reply, docs/ASSIST_PLAN.md; `pause` in the page script.
- **Checks:** npm test, clean check, browser runs at 390 and 1280 px.
- **Blockers:** none. The switches are the owner's.
- **Next action:** the Android session adds `pause` to ASSIST-02 (docs/ASSIST.md, points 6 and 7).

### 2026-12-23 13:46 UTC · Claude · MOBILE-17 · done
- **Last SHA:** see `git log` (the MOBILE-17 commit on main).
- **Changed:** Android 4.3: SignalsScreen.kt (GET /api/aisignals, paper-only auto switch); /app#/aisignals opens it.
- **Checks:** Android unit tests and assembleRelease, shot 37, npm test, clean-check.
- **Blockers:** ASSIST-02 waits for the owner's yes in chat (typing into Alpaca's pages; see docs/ASSIST.md).
- **Next action:** bracket templates from GET /api/brackets (BRKT-01) on the app's order ticket, with paper bracket orders.
### 2026-12-23 13:47 UTC · Claude · EARNW-01 · done
- **Last SHA:** see `git log` (the EARNW-01 commit).
- **Changed:** src/trading/optioncheck.js and public/option-check.js (new), POST /api/optdesk/precheck, the reviews on the Options desk, Options lab and Spread builder, sliders.
- **Checks:** npm test, clean check, browser at 390 and 1280 px on all three pages (no page wider than the window).
- **Blockers:** none. Item 23 (economic calendar tied to positions) stays partial.
- **Next action:** Codex or Claude takes RISK-02 (one message when a rule blocks a bot's order).

### 2026-12-23 13:39 UTC · Claude · BRK-STATE-01 · done
- **Last SHA:** see `git log` (the BRK-STATE-01 commit). Taken over from Codex, whose branch ai/task-brk-state-01 holds only its note.
- **Changed:** src/core/connect-state.js (new, shared with Alpaca Connect), src/ext/brokers.js, src/ext/routes.js, src/core/memo.js, public/pages/brokers.js.
- **Checks:** npm test, clean check, npm audit (0), test/broker-signin.test.js.
- **Blockers:** none. Not tried against the real Schwab or TradeStation, which need the owner's developer accounts.
- **Next action:** Claude or Codex takes EARNW-01 (warnings before an options order).

### 2026-12-23 10:06 UTC · Codex · BRK-STATE-01 · ready
- **Last SHA:** 3ae0552
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take BRK-STATE-01 from ai/task-brk-state-01

### 2026-12-23 03:22 UTC · Claude · ASSIST-01 · done
- **Last SHA:** see `git log` (the ASSIST-01 commit).
- **Changed:** public/assist.js, assist-core.js, assist-page.js, the /explain route, the typing switch, docs/ASSIST.md.
- **Checks:** npm test, clean check, browser runs of the panel and of the page script on a stand-in for Alpaca.
- **Blockers:** Alpaca's OK before typing is switched on (the owner asks).
- **Next action:** the Android session builds ASSIST-02 from docs/ASSIST.md.

### 2026-12-23 03:03 UTC · Claude · ACCT-03 · done
- **Last SHA:** see `git log` (the ACCT-03 commit).
- **Changed:** public/open-assistant.js, public/photo-check.js, src/alpaca/assistant.js, the open_flow table, the hourly job, the Admin switch and step counts.
- **Checks:** npm test, clean check, a browser run of all eight screens against a stand-in for Alpaca at 1280 and 390 px.
- **Blockers:** none. The switch is the owner's. The labels in Alpaca's own form could not be checked from here.
- **Next action:** Claude takes BRK-STATE-01 (the sign-in fix for Schwab and TradeStation).

### 2026-12-23 02:21 UTC · Claude · ACCT-01 · done
- **Last SHA:** see `git log` (the ACCT-01 commit).
- **Changed:** public/alpaca-ui.js, the account pages, public/pages/brokerage-admin.js, src/admin/brokerage.js, the broker_tests table.
- **Checks:** npm test, clean check, browser runs at 1280 and 390 px against a stand-in for Alpaca (link, unlink, checks, both kinds of test).
- **Blockers:** none.
- **Next action:** Claude takes BRK-STATE-01 (the sign-in fix for Schwab and TradeStation).

### 2026-12-23 01:09 UTC · Claude · ALP-CONNECT-02 · done
- **Last SHA:** see `git log` (the ALP-CONNECT-02 commit).
- **Changed:** src/alpaca/connections.js, http.js, src/routes/alpaca.js, the callback in server.js, the connect_states table, public/alpaca-ui.js, the Alpaca account page, the Admin note, docs/ALPACA_CONNECT.md.
- **Checks:** npm test, clean check, a browser run with two server processes against a stand-in for Alpaca (error page, denied, approved, disconnect).
- **Blockers:** Alpaca's review of the app (the owner's).
- **Next action:** Claude takes BRK-STATE-01 (the same fix for Schwab and TradeStation).

### 2026-12-22 23:44 UTC · Claude · STAGE-01 · done
- **Last SHA:** see `git log` (the STAGE-01 commit).
- **Changed:** src/trading/staging.js, public/staging-core.js, public/pages/staging.js, both tickets, the staged_orders table, test/e2e/run.mjs (no password in Admin).
- **Checks:** npm test, clean check, npm audit, the desktop end-to-end run, both tickets used at 1280 and 390 px (the Alpaca one against the mock).
- **Blockers:** none.
- **Next action:** Codex reviews src/trading/staging.js; Claude or Codex then takes EARNW-01 (earnings before expiry, daily time decay).

### 2026-12-22 22:46 UTC · Claude · ADMIN-OPEN · done
- **Last SHA:** see `git log` (the ADMIN-OPEN commit).
- **Changed:** src/core/auth.js (adminSession, confirmsAdmin), src/admin/server-admin.js (isUnlocked), the admin routes that asked for a password, secureConfirm in public/app.js.
- **Checks:** npm test, clean check, all 29 admin pages opened at 1280 and 390 px with no question; members 403, visitors 401.
- **Blockers:** none. Don't add a second confirmation to Admin again unless the owner asks.
- **Next action:** Claude or Codex takes STAGE-01 (order staging: several orders, one review).

### 2026-12-22 21:49 UTC · Claude · MOBILE-16 · done
- **Last SHA:** see `git log` (the MOBILE-16 commit on main).
- **Changed:** Android 4.2: BacktestScreen.kt (POST /api/backtest with the ready-made rules); /app#/backtest opens it.
- **Checks:** Android unit tests and assembleRelease, shot 36, npm test, clean-check.
- **Blockers:** none.
- **Next action:** native Signals screen in the app (AI signals and alerts), then bracket templates from GET /api/brackets (BRKT-01) on the app's order ticket.

### 2026-12-22 18:45 UTC · Claude · BRKT-01 · done
- **Last SHA:** see `git log` (the BRKT-01 commit).
- **Changed:** src/trading/paperorders.js, src/trading/brackets.js, public/bracket-core.js, public/pages/brackets.js, both tickets, the kill-switch rule for waiting practice orders.
- **Checks:** npm test, clean check, npm audit, both tickets used at 1280 and 390 px (the Alpaca one against the mock).
- **Blockers:** none.
- **Next action:** Codex reviews src/trading/paperorders.js; Claude or Codex then takes STAGE-01 (order staging: several orders, one review).

### 2026-12-22 18:27 UTC · Claude · MOBILE-15 · done
- **Last SHA:** see `git log` (the MOBILE-15 commit on main).
- **Changed:** Android 4.1: XrayScreen.kt (Portfolio X-ray from /api/portfolio-risk); /app#/riskview opens it; a Home link; Explore; features 21, 24 and 25.
- **Checks:** Android unit tests and assembleRelease, shots 35 and 35b, npm test, clean-check.
- **Blockers:** none.
- **Next action:** native Signals and Backtest screens in the app (the scheduled app-work runs pick this up).

### 2026-12-22 15:59 UTC · Claude · XRAY-02 · done
- **Last SHA:** see `git log` (the XRAY-02 commit).
- **Changed:** src/wealth/exposure.js, src/wealth/portfoliorisk.js, #/riskview.
- **Checks:** npm test, clean check, the page at 1280 and 390 px, light and dark.
- **Blockers:** none.
- **Next action:** Claude or Codex: BRKT-01 (saved bracket templates on both tickets, and bracket orders on the paper account).

### 2026-12-22 16:00 UTC · Claude · MOBILE-14 · done
- **Last SHA:** see `git log` (the MOBILE-14 commit on main).
- **Changed:**
  - Android 4.0: DeskScreens.kt (Active desk, Margin center, Pause days) and WatchSync with AppState.syncWatch in Shell.kt.
  - /app#/active and /app#/margin open the native screens.
- **Checks:** Android unit tests and assembleRelease, shots 32 to 34, npm test, clean-check.
- **Blockers:** none.
- **Next action:** Codex reviews MOBILE-12 to MOBILE-14 (the approve and kill-switch confirms, journal and pause saves, the watchlist merge).

### 2026-12-22 13:43 UTC · Claude · PAUSE-01 · done
- **Last SHA:** see `git log` (the PAUSE-01 commit).
- **Changed:** src/trading/pausedays.js; checkOrder; every runner that rebalances or opens positions; the card on #/risk; the Fed calendar for 2027.
- **Checks:** npm test, clean check, the card used at 1280 and 390 px; npm audit: no advisories.
- **Blockers:** none.
- **Next action:** Claude: XRAY-02 (portfolio risk page: effective exposure with leveraged funds at their multiple, correlation heatmap, 60/40 benchmark). A new automation that sells first and buys after must ask pausedFor() before it starts.

### 2026-12-22 08:57 UTC · Codex · FREEZE-03 · ready
- **Last SHA:** ab08607
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take FREEZE-03 from ai/task-freeze-03

### 2026-12-22 03:11 UTC · Claude · LOOK-01 · done
- **Last SHA:** see `git log` (the LOOK-01 commit after PLAN-01).
- **Changed:** src/market/watchlists.js and #/watchlists; the LOOK-01 block at the end of public/layout.css and public/site.css; the setup-note filter in public/app.js; menu icons; hero picture.
- **Checks:** 156 pages opened at 1280 and 390 px, 993 buttons pressed on 127 pages as a new member (no crash), npm test, clean check, browser test.
- **Blockers:** none.
- **Next action:** Claude: PAUSE-01.

### 2026-12-22 03:05 UTC · Claude · MOBILE-13 · done
- **Last SHA:** see `git log` (the MOBILE-13 commit on main).
- **Changed:** Android 3.9: StrategiesScreen.kt (GET /api/library, PUT mode, POST approve), PerformanceScreen.kt (GET /api/insights, journal GET/PUT), Briefing.kt on Home (GET /api/active, /api/library/pending); /app#/strategies and /app#/insights open them.
- **Checks:** Android unit tests and assembleRelease, shots 30 and 31, npm test, clean-check.
- **Blockers:** none.
- **Next action:** Codex reviews MOBILE-12 and MOBILE-13 (the approve flow on real accounts, the mode-change confirm, journal saves, and the PDT removal in intraday, newspicks and pairslive).

### 2026-12-22 03:20 UTC · Claude · PLAN-01 · done
- **Last SHA:** see `git log` (the PLAN-01 commit after bb2f2cc).
- **Changed:** src/billing/sale.js decides which plans are sold; every limit reads tierOf(plan); plans page, homepage, upgrade window and Stripe setup follow it; the owner's price is entered once at start (applyOwnerOrder in src/billing/prices.js).
- **Checks:** npm test; clean check; the plans page and homepage in a browser at 390 and 1280 px; Stripe setup and checkout against the stand-in Stripe. No real Stripe call was made.
- **Blockers:** none for code. Real charges wait for OWN-07.
- **Next action:** Claude: PAUSE-01. A new limit by plan must use tierOf from src/billing/sale.js.

### 2026-12-22 02:35 UTC · Claude · APPDL-01 · done
- **Last SHA:** see `git log` (the APPDL-01 commit after c697738).
- **Changed:** src/core/androidapp.js, the download routes, the links on the home pages, the Android page and README, a card on Admin → Hosting.
- **Checks:** npm test; clean check; a browser at 390 and 1280 px; the real release fetched and its checksum compared with GitHub's.
- **Blockers:** none. Owner, later: set ANDROID_PLAY to 1 in Admin → Keys once the app is live on Google Play; every button then goes there.
- **Next action:** Claude: PAUSE-01.
### 2026-12-22 02:19 UTC · Claude · MOBILE-12 · done
- **Last SHA:** see `git log` (the MOBILE-12 commit on main).
- **Changed:**
  - Android 3.8: no haptics; the Home eye button is removed (Settings → Hide amounts stays); the day-trade counter is removed; Explore → All 59 features, Why it traded, Weekly review.
  - Web: the pattern-day-trader leftovers are removed (src/trading/pdt.js, the engine checks, the counters and notices on the hub, chip, desk, margin center and intraday page, and the Alpaca pdt_check setting).
- **Checks:** npm test, clean-check, Android unit tests and assembleRelease, shots 27 to 29.
- **Blockers:** none.
- **Next action:** Codex reviews MOBILE-09 to MOBILE-12 (the option order body, the real-money password flows, widget privacy and the PDT removal in intraday, newspicks and pairslive).

### 2026-12-22 02:30 UTC · Claude · EXPL-01 · done
- **Last SHA:** see `git log` (the EXPL-01 commit after ee7bdad).
- **Changed:** src/trading/why.js, GET /api/why, a `why` on every automated placeOrder call, columns fills.why, order_intents.why and paper_orders.why; Insights tabs Why it traded, Journal and Coach; Reality Check history on the strategy page.
- **Checks:** npm test; clean check; npm run e2e; browser at 390 and 1280 px with a real paper run of one strategy. The history was seen with sample days. Not seen with a real Alpaca account. Trades from before this change have no saved reason and say so. The Momentum breakout tool keeps its own journal and is not on the new tab.
- **Blockers:** none.
- **Next action:** Claude: PAUSE-01. A new automation must pass `why` with its order (test/why.test.js checks it).

### 2026-12-22 00:05 UTC · Claude · READY-01 · done
- **Last SHA:** see `git log` (the READY-01 commit after 5f5b45c).
- **Changed:** src/trading/readiness.js, GET /api/daycoach/ready, the "Before real money" card on #/daytrader, and the checklist in the review of the first real-money order (public/riskpreview.js).
- **Checks:** npm test; clean check; npm run e2e (409 checks passed, the last layout checks still running at the push); browser at 390 and 1280 px. The review was seen with a stand-in answer, not with a real-money account. Option orders have no risk preview, so the checklist doesn't show there.
- **Blockers:** none.
- **Next action:** Claude: PAUSE-01.

### 2026-12-21 22:15 UTC · Claude · FIX-RISK01 · done
- **Last SHA:** see `git log` (the FIX-RISK01 commit after 1258007).
- **Changed:** src/trading/riskpreview.js: crypto pairs get their own price and volatility; tests in test/riskpreview.test.js and test/alpaca.test.js.
- **Checks:** npm test; clean check; the desktop part of npm run e2e.
- **Blockers:** none.
- **Next action:** Claude: READY-01. Run `CHROMIUM_PATH=/opt/pw-browsers/chromium npm run e2e` before pushing a change to an order ticket.

### 2026-12-22 00:40 UTC · Claude · MOBILE-11 · done
- **Last SHA:** see `git log` (the MOBILE-11 commit on main).
- **Changed:** android/ Readiness.kt (new; GET /api/daycoach/ready on the Day trading hub, `ready` from POST /api/risk/preview in the order review), AccountWidget.kt with res/layout/widget_account.xml, res/xml/widget_account_info.xml, res/drawable/widget_bg.xml and the manifest receiver; Shell.kt refreshes the widget when the app opens; tests ReadyAndWidgetTest; screenshots 25 and 26; version 3.7.
- **Checks:** Android unit tests and release build; npm test; clean-check. Screenshot 26 draws the widget layout with sample data; check it placed on a real home screen.
- **Blockers:** none.
- **Next action:** Codex reviews MOBILE-09 to MOBILE-11 (option order body, real-money password flows, widget privacy).

### 2026-12-21 22:45 UTC · Claude · MOBILE-10 · done
- **Last SHA:** see `git log` (the MOBILE-10 commit on main).
- **Changed:** android/ RiskPreview.kt (new; POST /api/risk/preview inside the TradeSheet review), DecayHolding.kt (new; GET /api/tools/decay in Trade tools → Decay), tests RiskAndDecayTest, screenshots 23 and 24, version 3.6.
- **Checks:** Android unit tests and release build; npm test; clean-check. Seen only with sample data, not against a real account.
- **Blockers:** none. The three new rules (riskPct, minRewardRisk, lockStops) are still set on the website's Risk controls; the app shows their effect in the preview.
- **Next action:** Claude: MOBILE-11, home-screen widgets (equity, today's P&L, strategy status), as the owner agreed.

### 2026-12-21 20:30 UTC · Claude · MOBILE-09 · done
- **Last SHA:** see `git log` (the MOBILE-09 commit on main).
- **Changed:** android/ TradeToolsScreen.kt, OptionsScreen.kt, Sp500Screen.kt, LeveragedScreens.kt (new); Native.kt and Shell.kt route /app#/tradetools, /options, /optionschain, /sp500, /levtrio, /levorb to them; tests (TradingScreensTest) and screenshots 17-22; version 3.5.
- **Checks:** Android unit tests and release build; npm test; clean-check.
- **Blockers:** none. From the owner's 59-idea list (docs/research/feature-list-59.md) the app now has position sizing (#5), the payoff what-if (#9), leveraged decay (#22/#57) and the 2:1 reward-to-risk check (#59).
- **Next action:** Codex reviews MOBILE-09 (the option order body, the real-money password flows).

### 2026-12-21 20:30 UTC · Claude · LEV-10 · done
- **Last SHA:** see `git log` (the LEV-10 commit after 287b5cc).
- **Changed:** src/trading/levdecay.js, GET /api/tools/decay, the new Planning tools tab; labelTables in public/app.js (name-and-value tables keep their first row on phones); test/test-files.test.js refuses imports awaited after a file's first test, and ai-loop, daycoach and levtrio tests were fixed for it.
- **Checks:** npm test; clean check; browser at 390 and 1280 px with sample prices. Not seen with real fund prices here.
- **Blockers:** none.
- **Next action:** Claude: READY-01, the paper-to-live checklist.

### 2026-12-21 20:05 UTC · Claude · RISK-01 · done
- **Last SHA:** see `git log` (the RISK-01 commit after a843f9d).
- **Changed:** src/trading/riskpreview.js and POST /api/risk/preview, public/riskpreview.js in both order reviews, three opt-in rules in src/trading/risk.js and Risk controls, locked stops in src/routes/alpaca.js; docs/research/feature-list-59.md with the state of all 59 requested features, and 18 new queue rows from it.
- **Checks:** npm test; clean check; browser at 390 and 1280 px on the paper account. Not tried against a real Alpaca account, only the mock.
- **Blockers:** none.
- **Next action:** Claude: LEV-10, the leveraged ETF holding calculator.

### 2026-12-21 19:10 UTC · Claude · MOBILE-08 · done
- **Last SHA:** see `git log` (the MOBILE-08 commit on main).
- **Changed:** android/: Native.kt (which website paths the app draws, Action, Input, Section), BrokersScreen.kt, DayTradingScreen.kt, ResearchScreens.kt (Sectors, Insider trades), SecurityScreen.kt; Shell.kt (screens, loadAccounts on every resume, web() opens native screens first); WebScreen.kt (a page that lands on a native path, as after a broker's sign-in, switches to the native screen); Account and Settings links; tests (NativeScreensTest) and screenshots 12 to 16; version 3.4. MOBILE-07: new symbol in the app, Play icon and feature graphic, and on the website (favicon.svg, icon-512.png, og-brightolio.png; test/batch10 checks the new mark). No server change.
- **Checks:** Android unit tests and release build; screenshots of the five new screens; npm test; clean check.
- **Blockers:** none. Plans & billing stays on the website page inside the app: Google Play's payments policy covers in-app purchase of digital plans.
- **Next action:** Claude: MOBILE-09, native screens for Trade tools (position size and risk/reward), the options chain, the S&P 500 plan and the leveraged ETF trio, then push notifications.

### 2026-12-21 19:00 UTC · Codex · FREEZE-03 · ready
- **Last SHA:** 61143f0
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take FREEZE-03 from ai/task-freeze-03

### 2026-12-21 18:44 UTC · Claude · FREEZE-02 · done
- **Last SHA:** see `git log` (the FREEZE-02 commit after bfce96d).
- **Changed:** src/core/client-perf.js (flush, week, bandP95, start), src/core/reliability.js (route bands), src/core/db.js (perf_days), server.js (start, flush on shutdown), public/pages/admin-ops.js (Last 7 days), test/perfdays.test.js, registry E-27, a security line.
- **Checks:** npm test, clean check; Admin → Hosting at 390 and 1280 px; a local sweep of 122 menu pages (all settled in about 1 s or less; the slowest call /api/stock/scan 857 ms without live data).
- **Blockers:** none. Decision: production's admin data can't be read from here and it was reset by every deploy, so this run made it last; the fix of the worst page is FREEZE-03.
- **Next action:** ALERT-04 (drag an alert line on #/chart); FREEZE-03 from 2026-12-28.

### 2026-12-21 18:30 UTC · Claude · MOBILE-06 · done
- **Last SHA:** see `git log` (the MOBILE-06 commit on main).
- **Changed:** android/: OrderForm.kt (order types per account, checks and the order body) and the TradeSheet ticket; Charts.kt CandleChart and ChartMath.sma; AssetScreen chart tools (Line / Candles, SMA 20 / 50, OHLC readout); ScannerScreen.kt (universes, filters, patterns, sorting) as an Explore tile; HomeScreen DayCard; tests (OrderFormTest, MovingAverageTest, ScanTest) and the scanner screenshot; listing and What's new. No server change.
- **Checks:** Android unit tests and release build; screenshots of the scanner, home and ticket; npm test; clean check.
- **Blockers:** none.
- **Next action:** Claude: MOBILE-07, push notifications for filled orders and price alerts (needs Firebase; check what the server already sends), then a home-screen watchlist widget.

### 2026-12-21 16:00 UTC · Claude · MOBILE-05 · done
- **Last SHA:** see `git log` (the MOBILE-05 commit on main).
- **Changed:** android/: WebScreen.kt (web pages inside the app with the app's session; downloads, file uploads, Google pages and app links outside), GoogleSignIn.kt, App.kt sign-in (email, create account, forgot password, phone code, Google), web() opens in the app once signed in, sign-out clears the web view's cookies; src/core/google.js appRouter (GET /api/auth/google-app/nonce, POST /api/auth/google-app, checked with Google's tokeninfo), server.js mount; test/google-app.test.js; Play guide step 2b.
- **Checks:** npm test, clean check, Android unit tests and release build, sign-in screenshot.
- **Blockers:** none. OWN-13: the Android OAuth client in Google Cloud, for the Google button.
- **Next action:** Codex: review MOBILE-05 (src/core/google.js appRouter and android/ WebScreen.kt).

### 2026-12-21 13:43 UTC · Claude · GROW-07 · done
- **Last SHA:** see `git log` (the GROW-07 commit after 7cff80c). Taken over from Codex (its branch ai/task-grow-07 held only the brief).
- **Changed:** src/billing/retention.js, server.js (routes, subscription webhook), src/core/db.js (cancel_reasons, billing_pauses), public/cancelplan.js, public/pages/billing.js, public/pages/analytics-admin.js, public/theme.css, test/retention.test.js, registry E-26, a security line.
- **Checks:** npm test, clean check; the dialog and Admin → Business at 390 and 1280 px (no sideways scroll, no console errors). Pause tested with a fake Stripe; not run against Stripe test mode (needs the owner's test key on a running server).
- **Blockers:** none. Decisions: pause = no charge and the free plan until it resumes (Stripe pause_collection void), starting after the paid period; the cancel question is asked at most once in 30 days.
- **Next action:** FREEZE-02: read Admin → Hosting "Freezes and slow pages" and fix the slowest page.

### 2026-12-20 22:26 UTC · Codex · GROW-07 · ready
- **Last SHA:** 553c1c0
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take GROW-07 from ai/task-grow-07

### 2026-12-20 20:37 UTC · Claude · GROW-06 · done
- **Last SHA:** see `git log` (the GROW-06 commit after 8c08a59). Taken over from the Codex suggestion (owner asked Claude).
- **Changed:** src/billing/sharecards.js, server.js (/api/share, /s/<id>, /s/<id>/card.svg), table share_cards in src/core/db.js, public/sharecard.js, public/app.js (Home button on the paper account), public/pages/build.js (one-tap scans), public/theme.css, test/sharecards.test.js, registry E-25, a security line.
- **Checks:** npm test, clean check; Home share dialog and the public page at 390 and 1280 px (picture loads, PNG downloads, no sideways scroll, no console errors).
- **Blockers:** none. Link previews show text only (SVG isn't accepted as og:image); a PNG preview would need an image library.
- **Next action:** FREEZE-02.
### 2026-12-20 21:00 UTC · Claude · MOBILE-04 · done
- **Last SHA:** see `git log` (the MOBILE-04 commit on main).
- **Changed:** android/ package moved to com.brightolio.app; brightolio:// sign-in link; brightolio.apk / .aab (android.yml, site links, server.js); /api/auth/app-handoff now a page with an "Open the Brightolio app" button; app loading spinner and time limits; five Explore tiles; Play listing and What's new. Server internals keep the old spelling on purpose.
- **Checks:** npm test, clean check, Android unit tests and release build.
- **Blockers:** none. Anyone with the old com.brightfolio.app build installs 3.1 as a new app (browser sign-in in the old build stops working).
- **Next action:** Codex: review MOBILE-03 and MOBILE-04 (android/, src/core/auth.js hand-off page).

### 2026-12-20 20:16 UTC · Claude · WEB-04 · done
- **Last SHA:** see `git log` (the WEB-04 commit after 2fd70d1).
- **Changed:** scripts/home.py PLATFORM (two tiles: Leveraged ETF strategies, Margin trading), scripts/pages.py DETAILS (two features.html sections with risk text), regenerated public/*.html; src/wealth/invest.js margin-center note after June 4, 2026.
- **Checks:** npm test, clean check; homepage and features page at 390 and 1280 px (no sideways scroll, no console errors).
- **Blockers:** none.
- **Next action:** Android: add Explore tiles in android/app/src/main/java/com/brightfolio/app/MarketsScreen.kt for #/levtrio, #/levorb, #/margin, #/active and #/daytrader (the owner wants the web first).

### 2026-12-20 19:51 UTC · Claude · WEB-03 · done
- **Last SHA:** see `git log` (the WEB-03 commit after e58840a).
- **Changed:** scripts/home.py (tour section, footer links), public/site.js, public/site.css, regenerated public/*.html; registry E-24. Sent the new web routes (#/daytrader, #/levtrio, /stock/<TICKER>, the pattern-day-trader change) to the Claude session building the Android app (branch claude/optimistic-dirac-6tvy74, MOBILE-03), which owns android/.
- **Checks:** npm test, clean check; homepage at 390 and 1280 px (no sideways scroll, no console errors, steps advance, Pause holds).
- **Blockers:** none.
- **Next action:** FREEZE-02, or GROW-06 share cards.

### 2026-12-20 12:00 UTC · Claude · MOBILE-03 · done
- **Last SHA:** see `git log` on claude/optimistic-dirac-6tvy74 (merged to main).
- **Changed:** android/ rebuilt: Theme.kt (Inter, dark and light palettes), Shell.kt (tabs, side rail, transitions), Home, Markets, Asset (touch chart, alerts), Search and Watchlist, Activity (orders, alerts), Account and Settings, TradeSheet (keypad, review, swipe to confirm), Data.kt, Repo.kt, Prefs.kt, Ui.kt, Charts.kt; splash, adaptive icons, biometric app lock, Play in-app updates; AGP 8.10.1, compile and target SDK 36, R8. android/play/ holds the listing text, 11 screenshots, the feature graphic and the step-by-step Play guide. Registry AP-01.
- **Checks:** Android unit tests (18) and release APK and AAB build; Robolectric screenshot run (`-Pshots`); npm test; clean check. Not run on a device or emulator.
- **Blockers:** none. Owner later: the Play Console steps in android/play/README.md (developer account, upload key secrets, testers).
- **Next action:** Codex: review the MOBILE-03 Android changes, then merge the branch to main so android.yml builds the signed bundle.
### 2026-12-20 18:54 UTC · Claude · FIX-PDT01 · done
- **Last SHA:** see `git log` (the FIX-PDT01 commit after 0b70f1d).
- **Changed:** src/trading/pdt.js (PDT_ENDED 2026-06-04, pdtInForce, PDT_ENDED_TEXT; pdtAllowed takes t), callers in src/market/intraday.js, src/market/newspicks.js, src/trading/pairslive.js, src/trading/active.js, src/wealth/invest.js, src/trading/daycoach.js; pages daytrader.js, invest.js, growth.js, app.js (day chip); tests for before and after the end date.
- **Checks:** npm test, clean check.
- **Blockers:** none. Sources are secondary (news and broker explainers); the FINRA notice text should be read when reachable.
- **Next action:** WEB-03.

### 2026-12-20 18:48 UTC · Claude · LEV-09 · done
- **Last SHA:** see `git log` (the LEV-09 commit after 501909a).
- **Changed:** src/trading/levtrio.js (readFills, fill prices from placeOrder, sales capped at shares held, PAPER_DAYS = 20 and paperDays, accounts and paper progress in GET, the paper-days check in POST /live), public/pages/levtrio.js (Real money card with progress, account picker, risk box and password; pending and estimated labels), theme.css, tests in test/levtrio.test.js, registry LEV-08, security line.
- **Checks:** npm test, clean check; page gate at 390 and 1280 px. The Real money card shows only with the liveStrategies gate on (off here), so it was checked by tests, not in the browser.
- **Blockers:** none. Owner later: liveStrategies stays off until the lawyer review.
- **Next action:** WEB-03.

### 2026-12-20 18:34 UTC · Claude · LEV-08 · done
- **Last SHA:** see `git log` (the LEV-08 commit after fd40113).
- **Changed:** owner request via Claude Duet. src/trading/levtrio.js (picker, trailing stop, the day's steps, routes), #/levtrio (public/pages/levtrio.js, menu Automate → Leveraged ETF trio), scheduler hook 9:35–15:35, table levtrio_days, VWAP in the leveraged scan, guide text, test/levtrio.test.js (a whole day with fake data), registry LEV-08, a security line.
- **Checks:** npm test, clean check; page gate at 390 and 1280 px (no sideways scroll, no console errors).
- **Blockers:** none. Decisions: paper by default, real money only behind liveStrategies and the password; "full buying power" = all cash, never margin; no replacement after 15:20; one fund per index; stops checked once a minute by Brightolio (a gap can sell below the stop); the picker is rules-based (volume, move, VWAP, pace), no paid AI call.
- **Next action:** LEV-09: real-account picker and broker fill read-back on #/levtrio.

### 2026-12-20 18:24 UTC · Claude · DAY-02 · done
- **Last SHA:** see `git log` (the DAY-02 commit after 4ad44f2).
- **Changed:** addDayChip in public/app.js (#/trade and #/active), GET /api/daycoach?lite=1 (no broker calls), .dtchip styles, a test in test/daycoach.test.js, registry J-13.
- **Checks:** npm test, clean check; page gate at 390 and 1280 px on both pages (one chip, no sideways scroll, no console errors).
- **Blockers:** none.
- **Next action:** WEB-03 (product tour; features page in every public footer).

### 2026-12-20 18:13 UTC · Claude · DAY-01 · done
- **Last SHA:** see `git log` (the DAY-01 commit).
- **Changed:** owner request in chat. src/trading/daycoach.js and /api/daycoach; the plan check in src/trading/risk.js; table day_plans; #/daytrader (public/pages/daytrader.js, menu Trade tools → Day trading hub, styles in theme.css); test/daycoach.test.js; registry J-13; docs/research/daytrader-pains.md; a security line.
- **Checks:** npm test, clean check; page gate at 390 and 1280 px (no sideways scroll, no console errors; plan, review and badges saved).
- **Blockers:** none. Decisions: achievements reward discipline only (never trade counts or profit); a held plan blocks buys only.
- **Next action:** DAY-02: show the tilt level and day trades left on the Trade page next to the order ticket.

### 2026-12-19 02:15 UTC · Codex · GROW-07 · ready
- **Last SHA:** 9c40d0f
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take GROW-07 from ai/task-grow-07

### 2026-12-18 23:53 UTC · Claude · SEO-02 · done
- **Last SHA:** see `git log` (the SEO-02 commit after bf3bca9).
- **Changed:** src/market/stockpage.js (public /stocks and /stock/<TICKER>), the routes in server.js, the sitemap and the Admin → SEO "Company profiles" entry in src/admin/seo.js, styles in public/site.css (version strings updated by scripts/pages.py), test/stockpage.test.js, registry E-23, a security line.
- **Checks:** npm test, clean check; page gate at 390 and 1280 px on /stocks, NVDA, TQQQ, SPY, MOS (no sideways scroll, no console errors).
- **Blockers:** none. Decision: no prices on public pages (licensing, OWN-06); only a fixed ticker list gets a page. The static GitHub Pages copy can't link to /stocks (no server there), so the homepage footer doesn't link it yet; the sitemap and the pages' own header do. Owner later: submit the sitemap in Google Search Console (Admin → SEO).
- **Next action:** WEB-03 (product tour and the features page in every public footer).

### 2026-12-18 23:42 UTC · Claude · GROW-04 · done
- **Last SHA:** see `git log` (the GROW-04 commit after 3f53a1e). Taken over from Codex (ai/task-grow-04 held only the brief).
- **Changed:** docs/research/growth-channels.md (where retail investors learn, channels ranked for a no-spend launch, trial-to-paid and churn benchmarks with dated sources, what step 3 needs in sign-ups); queued SEO-02, GROW-06, GROW-07, GROW-08; ai/tasks/GROW-04.md progress.
- **Checks:** npm test, clean check. Research only, no code.
- **Blockers:** none. Owner later: any paid creator deal needs the lawyer first.
- **Next action:** SEO-02: public ticker pages /stock/<TICKER> in the sitemap.

### 2026-12-18 18:44 UTC · Claude · GROW-05 · done
- **Last SHA:** see `git log` (GROW-05 commit after 772518e)
- **Changed:** src/admin/legal-packet.js (GET /api/admin/legal-packet, admin only: JSON or a printable page with no script), the Review packet card in Admin → Security (public/pages/owner.js), the mount in server.js, test/legal-packet.test.js, registry E-22, a security line. The packet lists every switch and its state, the legal gates, the open LEGAL_REVIEW.md items and the disclosures; it changes nothing.
- **Checks:** npm test, clean check; browser at 390 and 1280 px (no sideways scroll, no console errors); the page prints on 6 Letter pages.
- **Blockers:** none. Owner later: share the packet with the lawyer.
- **Next action:** WEB-03.

### 2026-12-18 16:05 UTC · Claude · FIX-TEXT02 · done

- **Last SHA:** see `git log` (after 99c5154).
- **Changed:** src/messaging/textline.js testText and DELIVERY_HINTS; src/sms-voice/telnyx.js messageStatus and Telnyx's error detail on refusals (adapter.js ProviderError.detail); POST /api/admin/sms-voice/line/test (admin, 5 an hour, audited); the button and result on the Members' text line card (public/pages/admin-ops.js); test/textline.test.js.
- **Checks:** npm test (0 fail), clean check; card at 390 and 1280.
- **Security review:** admin only (the /api/admin mount), rate-limited, sends only to the admin's own verified phone (no number from the request), no phone number or text logged (the audit keeps the status and code only).
- **Blockers:** owner: turn the line on (Admin → Calls, texts & email), verify the phone in Settings → Phone, then press the test button; a 40010 result means the 10DLC campaign isn't approved yet.
- **Next action:** GROW-05: a lawyer review packet in Admin.

### 2026-12-18 15:05 UTC · Claude · DATA-01 · done

- **Last SHA:** see `git log` (after 416aafd).
- **Changed:** src/market/datalicense.js (questions, classify, attestation cache, usage count flushed each minute, report and CSV, /api/datalicense routes); src/routes/alpaca.js (every member data route awaits the check); src/core/db.js (data_attestations, data_usage); src/core/legal-gates.js and LEGAL_REVIEW.md (gate dataLicensing, L-DATA1, off); server.js (mount, the attest flag in errors, a flush on shutdown); public/app.js (the dialog after a 428, then the request once more); public/data-attest.js (dialog, admin card); public/pages/admin-ops.js (card on #/admin-data); theme.css. Registry DATA-01 (legal).
- **Checks:** npm test (0 fail), clean check, npm audit 0; test/datalicense.test.js (4); browser at 390 and 1280 with the gate on and SIP: the dialog, "Not now", signing, the admin card; no sideways scroll. Found and fixed in the check: "Not now" matched the first "No" answer.
- **Security review:** routes need a session, the report is admin only and lists account numbers only, the attestation is rate-limited and validated, no keys involved. docs/SECURITY_REQUIREMENTS.md updated (also ACH-02).
- **Blockers:** none. The gate stays off until the owner signs a data agreement (OWN-06). The live stream (SSE) is not counted yet; it uses the same feed setting.
- **Next action:** GROW-05: a lawyer review packet in Admin (balances, deposits, live trading, texting, the switches, disclosures, the LEGAL_REVIEW.md items) to print or share.

### 2026-12-18 13:55 UTC · Codex · GROW-04 · ready
- **Last SHA:** e1abfaa
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take GROW-04 from ai/task-grow-04

### 2026-12-18 14:10 UTC · Claude · GROW-03 · done

- **Last SHA:** see `git log` (after f9f48e1, the claim). Taken over from Codex; ai/task-grow-03 held only the brief, so the work is on main.
- **Changed:** public/pages/schedule.js (the Invite & earn offer drops the reward line when the credit is $0 and the trial line when there is none; amounts through money()); src/admin/funnel.js and the Funnel tab (how many sign-ups came through an invite link); test/funnel.test.js. Registry E-21.
- **Checks:** npm test (0 fail), clean check; browser at 390 and 1280: #/referrals with the default and a $0 credit, the funnel line; no sideways scroll, no console errors.
- **Security review:** no new route; the funnel read stays admin only; the page escapes nothing new from members (numbers and settings only).
- **Blockers:** none. Note: this container had Node 22.23.5, below the SEC-NODE floor; the run used Node 22.24.0 from nodejs.org (checksum checked).
- **Next action:** DATA-01: the non-professional attestation and the monthly count of who saw which live feed, behind a switch that is off by default.

### 2026-12-17 21:16 UTC · Codex · GROW-03 · ready
- **Last SHA:** 6b05031
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take GROW-03 from ai/task-grow-03

### 2026-12-17 21:50 UTC · Claude · ON-23 · done

- **Last SHA:** see `git log` (after af24294).
- **Changed:** test/overnight-nms.test.js: the extended-hours rule (limit, DAY or GTC) now has a test. Nothing else needed: every point of Alpaca's 2026-12-06 overnight note was already built (src/alpaca/trading.js, src/market/overnight.js, src/alpaca/data.js stockFeeds/mergeQuotes, the ATS-only note in src/routes/alpaca.js).
- **Checks:** npm test (0 fail), clean check.
- **Blockers:** none. Owner: overnight trading must be turned on for the Alpaca account (Alpaca support); ALPACA_OVERNIGHT_FEED=sip only with the Algo Trader Plus data plan.
- **Next action:** DATA-01: the non-professional attestation and the monthly count of who saw which live feed, behind a switch that is off by default.

### 2026-12-17 21:35 UTC · Claude · ACH-02 · done

- **Last SHA:** see `git log` (after 3d95742).
- **Changed:** src/alpaca/http.js (extra headers); src/alpaca/broker.js (idemKey, bankError, createTransfer sends Idempotency-Key); src/routes/alpaca.js (POST /broker/ach/plaid-token and /broker/ach/plaid, Plaid item removed with the bank, friendly errors on links and transfers, status shows whether Plaid is set up); public/pages/trading.js (Link with Plaid, one key per transfer form, status names and reasons). Registry P-21.
- **Checks:** npm test (0 fail), clean check; test/ach-plaid.test.js (2), test/alpaca.test.js now checks the header on the wire.
- **Security review:** Broker and Plaid keys stay on the server; the browser gets only a Plaid link token; the Plaid access token is stored encrypted (AES via core/crypto) per member and removed with the bank; inputs are pattern-checked; link tokens are rate-limited (10 an hour). The bank links and transfers were not behind a switch before and still are not: they move money in the member's own Alpaca account, and sandbox or live follows BROKER_BASE_URL.
- **Blockers:** none. Owner: PLAID_CLIENT_ID / PLAID_SECRET with the Auth product, and Plaid's Alpaca integration turned on, for the Plaid button.
- **Next action:** ON-23: review the order code for the 23/5 overnight session (exchanges from Dec 6, 2026): limit with day/gtc and extended hours, overnight_tradable / overnight_halted, the 8–9 PM ET ATS-only hour.

### 2026-12-17 20:55 UTC · Claude · GROW-02 · done

- **Last SHA:** see `git log` (the GROW-02 commit after 4642860, the claim).
- **Changed:** src/admin/funnel.js and GET /api/a/funnel (admin only); the Funnel tab of Admin → Analytics; a trial card on Portfolio after the first practice trade (free members who haven't used the trial; hidden without Stripe or a Pro price; "Not now" hides it for good). Registry E-20.
- **Checks:** npm test (0 fail), clean check; test/funnel.test.js (4); browser at 390 and 1280: Funnel tab and the card, no sideways scroll, no console errors, "Not now" keeps it hidden after a reload.
- **Security review:** the funnel route is admin only and reads counts only; the card shows only public plan data (no performance-fee rates).
- **Blockers:** none. Only the live numbers show which step really drops most; the card fixes the trial step, which the empty test database pointed to.
- **Next action:** ACH-02 (owner request): check the Broker API bank linking, deposits and withdrawals against Alpaca's reference and add what is missing, behind the deposits switch.

### 2026-12-17 19:05 UTC · Claude · RES-05 · done

- **Last SHA:** see `git log` (the RES-05 commit after 36f1af7, which claimed it). Taken over from Codex, whose run left only the brief.
- **Changed:** docs/research/data-licensing.md: what real-time consolidated quotes, Nasdaq Basic, TotalView (Level II), OPRA options and options-flow or dark-pool vendors cost to show to paying members, with the terms and dated sources; figures from 2026 rule filings are marked as such. Queued DATA-01 (non-professional attestation and per-member usage counting, behind a switch).
- **Checks:** npm test (0 fail), clean check. No code changed.
- **Security review:** no code; the note holds no private data.
- **Blockers:** OWN-06 (a data agreement) stays the owner's; the note lists three questions to ask Alpaca, Nasdaq and the CT Plan.
- **Next action:** GROW-02: measure visit → sign-up → first paper trade → trial → paid in Admin → Analytics and fix the biggest drop.

### 2026-12-17 16:10 UTC · Claude · GROW-01 · done

- **Last SHA:** see `git log` (the GROW-01 commit); FIX-TEXT01 is e3b8b2d.
- **Changed:** owner request in chat: the plan to a billion-dollar company. docs/research/billion-plan.md (the six steps, what the site measures, what only the owner can do, what the assistants build); src/admin/billion-plan.js and the "The growth plan" card at the top of Admin → Money (step now, progress per step from paying members, revenue, the referred share and the switches; ticks for the owner-only items; a 3×–10× value range marked as an estimate). Nothing turns a switch on. Queued GROW-02 (funnel to paid), GROW-03 (referrals), GROW-04 (research, Grok), GROW-05 (lawyer review packet).
- **Checks:** npm test (0 fail), clean check, test/billion-plan.test.js, the card at 390 and 1280 px (no sideways scroll, a tick saves), npm audit.
- **Security review:** GET/PUT /api/admin/plan-progress are admin only (session + admin role, CSRF on PUT); PUT takes only the listed keys; no member data leaves the server, only counts.
- **Blockers:** steps 1 and 4 are the owner's (switches, lawyer, broker agreement). FIX-TEXT01: the live site shows the text line off; the Telnyx keys are now in Admin → Keys and the card names what is missing.
- **Next action:** GROW-02: measure visit → sign-up → paper trade → trial → paid in Admin → Analytics and fix the biggest drop.

### 2026-12-17 14:00 UTC · Claude · DIV-01 · done

- **Last SHA:** see `git log` (the DIV-01 commit).
- **Changed:** owner request in chat (dividend tracking from the Alpaca Trading API). New src/wealth/divtrack.js (sync, backoff, DIVNRA linking, totals, the optional SSE stream, GET /api/divtrack and POST /api/divtrack/refresh), public/pages/divreceived.js (#/wealth/divreceived, a tab of the Investing toolkit), Trading.activitiesOf in src/alpaca/trading.js, tables dividend_activities and dividend_sync in src/core/db.js, the daily job 'dividends' in src/core/jobs.js, the start-up sync and the stream in server.js, ALPACA_ACTIVITY_STREAM in .env.example, a guide, a link from Dividends & income. Choices made: every member with a connected Alpaca account gets their own dividends (their keys stay encrypted on the server); the site's environment keys are a second account shown to admins only; the stream runs only for the site keys (one connection, not one per member) and is off until ALPACA_ACTIVITY_STREAM=1; the guide is English only (owner: skip Yiddish).
- **Checks:** npm test (0 fail), clean check, test/divtrack.test.js (6), the page at 390 and 1280 px (no sideways scroll, no console errors, year filter, a failed refresh shows "Last try failed"), npm audit.
- **Security review:** keys never leave the server or reach a log; both routes need a session, a member sees only their own account (403 otherwise), the site account is admin only; refresh 4 a minute; the page escapes every value from Alpaca.
- **Blockers:** none. Optional for the owner: ALPACA_ACTIVITY_STREAM=1 turns on the live stream (documented in .env.example).
- **Next action:** WEB-03 (homepage part 3); Codex reviews DIV-01.

### 2026-12-17 03:06 UTC · Claude · TEXT-01 · blocked
- **Last SHA:** see the branch claude/text-line
- **Changed:** src/messaging/textline.js (new): texts to SMS_FROM_NUMBER, arriving on the Telnyx webhook, go to the members' text line instead of a user's message drawer; src/messaging/member-text.js (new): the Twilio hotline's member reply (plan check, rate limit, credits, audit) moved out of server.js so both numbers share it; src/messaging/commands.js: helpText and LIVE_OFF, live orders refused when liveAllowed is false; legal gate liveByText (L-TXT1, off); table sms_line_optout (hashes only); notify.js sends site texts from the line when Twilio is off; Admin → Calls, texts & email has the on/off switch (PUT /api/admin/sms-voice/line, audited); #/schedule shows the number. The Twilio hotline is unchanged.
- **Checks:** test/textline.test.js; CI on the branch claude/text-line
- **Blockers:** Telnyx 10DLC registration before carriers deliver reliably (the owner said put it live, 2026-12-17)
- **Next action:** Owner: turn the text line on in Admin → Calls, texts & email once the deploy is green

### 2026-12-17 01:55 UTC · Claude · SEC-NODE · done
- **Last SHA:** see the branch claude/node-floor-1217
- **Changed:** the Node.js security floor raised to 22.24.0, 24.24.0 and 26.15.0 (security/node-floor.json, package.json and package-lock.json engines). The Security check of 2026-12-15 (issue #111) failed at its own test step, so it never committed the raise.
- **Checks:** CI on the branch
- **Blockers:** none (the owner said to push it, 2026-12-17)
- **Next action:** close issue #111 once the deploy is green

### 2026-12-16 16:30 UTC · Claude · FIX-CHECKS-2 · done
- **Last SHA:** see the branch claude/remove-turso
- **Changed:** Turso removed from the code (owner, 2026-12-16: the Oracle database only). oracle-merge-scheduled.yml deleted; the merge steps out of oracle-migrate.yml and deploy/vm/migrate.sh; the merge, sync-copy and final-copy scripts and their tests deleted (scripts/old-db-cleanup.sh, then the script itself); TURSO_MERGE_PENDING, the moved banner and the Admin → Database merge banner gone; oracle.yml settings drops DATABASE_URL and DATABASE_AUTH_TOKEN. Nothing deleted at Turso.
- **Checks:** CI and e2e.yml on the branch before main
- **Blockers:** none
- **Next action:** none. Optional for the owner: remove DATABASE_URL and DATABASE_AUTH_TOKEN from the ORACLE_ENV secret

### 2026-12-16 01:16 UTC · Codex · RES-05 · ready
- **Last SHA:** a2619f2
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take RES-05 from ai/task-res-05

### 2026-12-15 23:55 UTC · Claude · FIX-11 · done

- **Last SHA:** see `git log` (the FIX-11 part 2 commit after dbae1cb).
- **Changed:** part 1 (dbae1cb) put one execution model in public/breakout-core.js (barExit, nextStop, firstStop; the 'close' entry is the default; target and part exit fill on a close). Part 2: src/trading/breakout.js runs exits through manage(): a filled paper stop order closes the trade at its fill (a gap below the stop is named), otherwise barExit on the day's bar (part exits sell a whole number of shares and re-place the stop for the rest; a full exit cancels the stop order first, and if it filled meanwhile that is the exit), then nextStop and the resting stop follows it. Entries (the daily run and the scanner's Buy) take the stop from the fill price and place a GTC paper stop order. Real accounts have no broker stop yet: their stop is checked at the run (as before). New columns on breakout_trades: stop_order, scaled, realized, orig_shares, hh_high. evaluate() returns the bar's high.
- **Checks:** npm test (0 fail), clean check, the new same-bars test (18 trades, 6 kinds of exit, identical), npm audit 0.
- **Security review:** stop status and cancel are scoped by user_id; stop orders only on the paper account; no new route; nothing printed. Note: a member can cancel the stop order on the Orders page; the next run places it again and meanwhile the stop is checked at the run.
- **Blockers:** none. Notes: the retest entry is backtest-only (the runner enters on the signal day); a broker stop on real accounts waits for the live order work.
- **Next action:** WEB-03 (homepage part 3); Codex reviews FIX-11.

### 2026-12-15 19:25 UTC · Claude · MB-06 · done
- **Last SHA:** c793051 (the fixes are in the commit after it)
- **Review of the momentum breakout** (public/breakout-core.js, src/trading/breakout.js, public/pages/breakout.js), on the five points of the row:
  1. **Fill prices.** Backtest entries fill at the next bar's open plus slippage; a limit fills at the open when the open is under it, else at the limit when the low reaches it. Right. Slippage is added to limit fills too, so they can come out above the limit: a little pessimistic, kept (note). Exits on a close (back below the level, the time stop, collapsing volume, before earnings) fill at that close; the "Fills" label only speaks of entries (note).
  2. **A stop inside a bar.** In the backtest a gap below the stop fills at the open, a touch fills at the stop, and the stop is checked before the target and the partial exit on the same bar (the safe order). But **the runner is different** (FIX-11): it has no stop order at the broker, checks the day's low after 3:50 pm and sells at that moment's price; it buys at the signal day's 3:50 pm price, not the next open; and it has no partial exit and no volume-collapse exit. The paper results therefore drift from the backtest for reasons that are not the market.
  3. **The walk-forward saw only training days?** **No, fixed now (FIX-MB06A):** the training runs got every bar, so a trade opened near the end of a training window was managed and scored on the test window's bars (on a test series its training expectancy changed from 0.394 R to -0.517 R). Training now gets only the bars before its test window (barsBefore); each window reports its last training exit. The old walk-forward test made no trades, so its out-of-sample check was empty; the new test has trades in every window.
  4. **The paper run touches only the paper account.** Yes: runPaper and the scheduler call runAccount with 'paper'; another account only through runLive, where new entries need the Admin gate and the day's credits, and the scanner's Buy needs the gate, a connected account, "I understand" and the password. The test that pins this still passes.
  5. **The criteria lock.** Saving cannot loosen locked criteria, but **/scan and /study took criteria from the request**, so a study could report a pass against looser numbers while paper ran. **Fixed now (FIX-MB06B):** settingsWith() puts the locked criteria back. Turning paper off and on again starts a new lock (the record and the audit log keep both): a note, not a bug.
  - Also checked: the page escapes symbols, reasons and messages; every route needs a signed-in member and is rate limited; Buy and Live on need step-up; no secrets.
- **Checks:** full suite and clean check; test/breakout.test.js +1, test/breakout-paper.test.js +1.
- **Blockers:** none.
- **Next action:** FIX-11: one execution model for the breakout runner and backtest (a broker stop order after each paper entry first).

### 2026-12-15 15:35 UTC · Claude · FREEZE-01 · done
- **Last SHA:** 7e52ad8 (the code is in the commit after it)
- **Changed:** The owner's two requests. LEV-07: the leveraged scanner's Show drop-down (Leveraged ETFs, Underlying ETFs, Both grouped), the underlyings' leveraged flow and fund chips, "vs target" per fund (public/levall.js, src/trading/levorb.js allLeveraged, public/levorb-core.js). FREEZE-01: crawl of every menu page (no freeze), public/freeze-guard.js (the still-loading bar, freeze counts), src/core/client-perf.js and the Admin → Hosting card.
- **Checks:** full suite and clean check; test/levorb.test.js +1, test/freeze-guard.test.js 3; Chromium at 390 and 1280 px.
- **Blockers:** none. Security: the report route is members only, 6 a minute, 8 KB, counts only; admin-only read.
- **Next action:** FREEZE-02 after a week of real reports; Claude's next check-in takes WEB-03.

### 2026-12-15 14:25 UTC · Claude · ALERT-03 · done
- **Last SHA:** 538a873 (the code is in the commit after it)
- **Changed:** #/chart sets price alerts: the 🔔 tool, or right-click or long-press at a price with any tool, opens a bar under the chart ("Alert me when SPY rises to $106.75", editable); it posts a one-time price alert. Active alerts show as dashed lines; clicking one offers Delete. public/chart.js, public/chartsync.js (pure helpers), theme.css, the chart guide, registry AL-01 and T-04.
- **Checks:** full suite and clean check; test/chartsync.test.js +2; Chromium at 1280 and 390 px (set by right-click, set with the tool, delete from the line, long-press, no sideways scroll, no page errors).
- **Blockers:** none. Security: no new route; uses the member's own /api/alerts with the same validation and limits.
- **Next action:** ALERT-04 (drag an alert line to move it) for Codex; Claude's next check-in takes WEB-03.

### 2026-12-15 13:45 UTC · Claude · DEVICE-01 · blocked
- **Last SHA:** 8fbfe1b
- **Changed:** Board only. The AI loop set DEVICE-01 back to ready (run 49469162107, no work on the branch), but the owner paused it (skip passkeys for now). Now blocked on the owner, so the loops leave it alone. The research note and the L-DEV1 gate are done.
- **Checks:** board only.
- **Blockers:** the owner's go-ahead on passkeys.
- **Next action:** Owner: say when to build the #/terminal paper prototype.

### 2026-12-15 13:45 UTC · Claude · ALERT-03 · active
- **Last SHA:** 8fbfe1b
- **Changed:** Claimed ALERT-03 (suggested for Codex; Codex's runs only claim and hand back).
- **Checks:** board only.
- **Blockers:** none.
- **Next action:** Set a price alert from #/chart and draw active alerts as lines on it.

### 2026-12-15 05:13 UTC · Codex · DEVICE-01 · ready
- **Last SHA:** 8be516b
- **Changed:** see the commits (taken over from Claude)
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take DEVICE-01 from ai/task-device-01

### 2026-12-15 05:00 UTC · Claude · ALERT-02 · done
- **Last SHA:** (this push)
- **Changed:** Price alerts on percent moves (from the close or the open) and 20/50/200-day average crosses, one-time or repeating with a quiet period, last sent, turn on again; new src/market/price-alerts.js used by the scheduler and the tick. Queued ALERT-03 (alerts from the chart).
- **Checks:** npm test and the clean check pass; Chromium at 390 and 1280 px. Security: own alerts only on PUT and DELETE, input checked by parseAlert, 200 active alerts per member, one-UPDATE claim.
- **Blockers:** none.
- **Next action:** ALERT-03 or the first ready row by priority.

### 2026-12-15 04:10 UTC · Claude · INBOX-02 · done (taken from Codex's suggestion; Codex idle)
- **Last SHA:** (this push)
- **Changed:** Email- and text-only messages now also reach the inbox and push (brief, books, brokerage steps, failed payment, trial reminder for every trialing member, Reality Check, scheduled trades); an "account" kind; #/inbox lets a member mute alerts, reports or account notices, never order receipts. Queued ALERT-02.
- **Checks:** npm test and the clean check pass; Chromium at 390 and 1280 px. Security: prefs only for the signed-in member, kinds checked against a list, rate limited.
- **Blockers:** none.
- **Next action:** ALERT-02: percent-move and moving-average price alerts with a quiet period.

### 2026-12-15 03:20 UTC · Claude · WEB-02 · done
- **Last SHA:** (this push)
- **Changed:** features.html (/features) with a section per homepage platform tile; tiles open their section. Queued WEB-03.
- **Checks:** npm test and the clean check pass; Chromium at 390 and 1280 px.
- **Blockers:** none.
- **Next action:** INBOX-02 (email-only messages into the inbox, mute per kind), suggested for Codex; otherwise Claude takes it.

### 2026-12-15 02:55 UTC · Claude · WEB-02 · active (part 1 pushed)
- **Last SHA:** (this push)
- **Changed:** Hero tabs Portfolio · Scanner · Order desk; the two new screens are paper-account screenshots marked illustrative, the scanner one with the leveraged risk note. pages.yml copies the images.
- **Checks:** npm test and the clean check pass; Chromium at 390 and 1280 px.
- **Blockers:** none.
- **Next action:** Part 2: short feature pages for the platform tiles (what it does, a screenshot, the risk line, Start free), linked from each tile.

### 2026-12-15 00:40 UTC · Claude · WEB-02 · active
- **Last SHA:** 20c48f5
- **Changed:** Claimed WEB-02 (owner: continue).
- **Checks:** board only.
- **Blockers:** none.
- **Next action:** Hero tabs Portfolio · Scanner · Order desk with paper-account screenshots, then short feature pages for the platform tiles.

### 2026-12-15 00:20 UTC · Claude · INBOX-01 · done
- **Last SHA:** (this push)
- **Changed:** The in-app inbox (registry AL-15): every message sent to a member's devices is also kept in #/inbox (alerts, order receipts, new-key notices, reports), with the bell and unread count in the top bar, filters, mark read and older pages. Queued INBOX-02 (email-only messages in the inbox, mute per kind).
- **Checks:** npm test and the clean check pass; test/inbox.test.js; Chromium at 390 and 1280 px clean. Security review: own rows only, in-app links only, escaped text, rate limit, npm audit 0.
- **Blockers:** none.
- **Next action:** WEB-02: the homepage hero with real screenshots of the scanner and the order desk (English only).

### 2026-12-14 23:40 UTC · Claude · DEVICE-01 · paused
- **Last SHA:** 26c8f27
- **Changed:** Board fix only: the research note docs/research/device-01.md and the legal gate L-DEV1 (off) are in. The owner said to skip passkeys for now, so the #/terminal paper prototype waits.
- **Checks:** none needed (board only).
- **Blockers:** the owner's go-ahead on passkeys.
- **Next action:** When the owner says so, build #/terminal (paper only, behind an Admin switch) from ai/tasks/DEVICE-01.md.

### 2026-12-14 23:40 UTC · Claude · INBOX-01 · active
- **Last SHA:** 75030d0
- **Changed:** Claimed INBOX-01 (scheduled check-in). Codex and Grok had no new commits.
- **Checks:** board only.
- **Blockers:** none.
- **Next action:** Build the inbox: store every push message per member, the bell with an unread count, a page to read and mark read.

### 2026-12-14 22:45 UTC · Claude · FIX-DESKTOP · done (owner report)
- **Last SHA:** (this push)
- **Changed:** The owner reported that switching a phone browser to "Desktop site" fell into Google sign-in. Chrome reloads the page's first address, which after a Google or GitHub sign-in is the spent return address; it now sends a signed-in browser to the app. The signed-out checks are unchanged.
- **Checks:** npm test and the clean check pass; test/google-signals.test.js covers the reload.
- **Blockers:** none.
- **Next action:** INBOX-01 the in-app inbox.

### 2026-12-14 22:20 UTC · Claude · SEC-20 · done (security receipts)
- **Last SHA:** (this push)
- **Changed:** SEC-20: a push for every real-money order (sent, filled or rejected: what, which broker, who sent it, "Not you? lock your account") and for every new API key or AI-agent token (never the token); push only, no credits or email; the paper account sends nothing. The "Order fills and rejections" push choice existed but nothing used it. HEAT-01 closed: the Market map on Market overview already does it; the Scanner page links to it. Queued INBOX-01.
- **Checks:** npm test and the clean check pass. Security review: no secret in any message, the receipt can never block or fail an order (fire and forget), only the member's own devices.
- **Blockers:** none.
- **Next action:** INBOX-01 the in-app inbox.

### 2026-12-14 21:50 UTC · Claude · DRIFT-01 · done
- **Last SHA:** (this push)
- **Changed:** a gap fixed: #/robo promised a check "whenever a fund drifts 5% from its share", but plans were only checked in their scheduled months. runRules now also checks each plan once a week between those months (not while trades wait for approval); the alert names what is over and under ("VTI 70% (target 60%)"). Trades still need the member's approval. Queued HEAT-01.
- **Checks:** npm test and the clean check pass.
- **Blockers:** none.
- **Next action:** HEAT-01 market heatmap on #/scanner.

### 2026-12-14 21:25 UTC · Claude · XRAY-02 · done
- **Last SHA:** (this push)
- **Changed:** the Portfolio X-ray shows sectors: the 50 largest exposures' SEC industry codes (SIC) mapped to 11 broad sectors, approximate and labelled so, the rest "Not classified"; lookups 5 at a time, cached a month. Queued DRIFT-01.
- **Checks:** npm test and the clean check pass; Chromium at 1280 and 390 px.
- **Blockers:** none.
- **Next action:** DRIFT-01 drift alerts for model-mix plans.

### 2026-12-14 21:00 UTC · Claude · LEV-06 · done
- **Last SHA:** (this push)
- **Changed:** the leveraged ETF list (#/scanner and #/levorb) has a 🔔 per fund that turns on or off the existing volume-spike alert at 3× usual volume for the time of day (once a day, push, text or email as usual); alerts on leveraged funds carry the risk note. Queued XRAY-02 (sectors from SEC industry codes).
- **Checks:** npm test and the clean check pass; Chromium at 1280 and 390 px against the real alerts route: on and off work, no errors, no sideways scroll.
- **Blockers:** none.
- **Next action:** XRAY-02 sectors in the Portfolio X-ray.

### 2026-12-14 20:35 UTC · Claude · XRAY-01 · done
- **Last SHA:** (this push)
- **Changed:** Portfolio X-ray card on #/lowcost (GET /api/fundholdings/xray?account=: the member's own accounts, up to 12 funds looked through from N-PORT, cached a week): largest exposures (direct and through funds), companies owned more than once, kind and country.
- **Checks:** npm test and the clean check pass; Chromium at 1280 and 390 px: no errors, no sideways scroll.
- **Blockers:** none.
- **Next action:** LEV-06 unusual-volume alerts for leveraged ETFs.

### 2026-12-14 20:10 UTC · Claude · INVEST-02 · done
- **Last SHA:** (this push)
- **Changed:** Holdings on #/lowcost has "Against what you already own": pick an account, see how much of the fund is in companies it already owns, the overlap with its mix and the shared companies (GET /api/fundholdings/vsaccount/:symbol, signed in, the member's own accounts, 20 a minute). From now on new text is English only (owner: skip Yiddish).
- **Checks:** npm test and the clean check pass; Chromium at 1280 and 390 px: no errors, no sideways scroll.
- **Blockers:** none.
- **Next action:** WEB-01 part 2 (a sharper hero), then alerts when a leveraged ETF trades at unusual volume.

### 2026-12-14 19:40 UTC · Claude · WEB-01 · active (owner: "make the website for the best trading app in the world")
- **Last SHA:** (this push)
- **Changed:** the homepage (scripts/home.py → public/index.html and yi.html) gains a platform tour (#platform: 8 tiles for scanners, order desk, options and futures, AI assistant, Reality Check, fund research, guardrails, brokers, each opening its page, two with small illustrations marked as examples), a band of true numbers, and "Built to be trusted, not to make you trade more" (#pledge: no promised returns, paper first, no pressure tricks, prices in plain sight, your data). "Platform" in the top menu. All in Yiddish too. Every old sentence stays (the golden test).
- **DEVICE-01 paused:** the owner said to skip passkeys for now. The research note is on main (docs/research/device-01.md); the #/terminal prototype waits.
- **Checks:** npm test and the clean check pass; Chromium at 1280 and 390 px (English and Yiddish): no errors, no sideways scroll.
- **Blockers:** none.
- **Next action:** WEB-01 part 2: a sharper hero (a product screenshot of the scanner and the order desk) and a "compare plans" refresh; then INVEST-02.

### 2026-12-14 19:05 UTC · Claude · LEV-05 · done
- **Last SHA:** (this push)
- **Changed:** the leveraged ETF list compares today's volume with the 20-day average (daily bars, cached 6 hours), adjusted for the part of the session gone; "Volume vs usual" sort; a pill counts funds at 3× usual volume or more. Before 9:30 it still compares with yesterday and says so.
- **Checks:** npm test and the clean check pass.
- **Blockers:** none.
- **Next action:** INVEST-02 (fund overlap with what an account already holds).

### 2026-12-14 18:50 UTC · Claude · INVEST-01 · done (fund overlap)
- **Last SHA:** (this push)
- **Changed:** Compare on #/lowcost now shows how much each pair of picked funds overlaps (the smaller share of every shared holding, matched by CUSIP, from N-PORT), with the largest shared holdings; share classes of one fund say so. GET /api/fundholdings/overlap; the N-PORT cache key moved to sec:nport2 (it now keeps every holding's weight; the holdings route leaves them out).
- **Checks:** npm test and the clean check pass; Chromium at 1280 and 390 px with a stubbed overlap: no errors, no sideways scroll.
- **Blockers:** none.
- **Next action:** the MB-06 review, then the first ready row in the queue.

### 2026-12-14 18:30 UTC · Claude · LEV-04 · done (the leveraged list on #/scanner too)
- **Last SHA:** (this push)
- **Changed:** public/levall.js shared card on #/scanner and #/levorb?tab=scan: bull/bear and 2x/3x filters, ranks, chart links, refresh every minute.
- **Checks:** npm test and the clean check pass; Chromium at 1280 and 390 px on both pages: no errors, no sideways scroll.
- **Blockers:** none.
- **Next action:** INVEST-01 fund overlap on #/lowcost from the N-PORT holdings.

### 2026-12-14 18:05 UTC · Claude · LEV-04 · done (owner request: scan all leveraged ETFs by volume)
- **Last SHA:** (this push)
- **Changed:** #/levorb Scanner tab lists every leveraged and inverse ETF (about 70) sorted by highest volume, dollar volume, volume vs yesterday or move (GET /api/levorb/all, one Alpaca snapshot call cached 60 s), with the risk note; Settings → Selection: "Funds scanned" (core or all 22 pairs) and "Rank by" (gap x volume or highest pre-market dollar volume). NUGT/DUST and ERX/ERY are labelled 2x. Earlier today: TNA fractional sells (rounding, fractional day-order rules, cancel the open stop before selling everything).
- **Checks:** npm test and the clean check pass; Chromium at 390 and 1280 px: no errors, no sideways scroll.
- **Blockers:** none.
- **Next action:** INVEST-01 fund overlap on #/lowcost from the N-PORT holdings.

### 2026-12-14 17:12 UTC · Claude · SEC-09 · done (the backup server runs)
- **Last SHA:** (this push)
- **Changed:** oracle-backup-vm.yml (inspect, recreate, remove-old through Oracle's API with OCI_CONFIG / OCI_API_KEY); deploy/vm/backup-host.sh (the workflows find the backup's address and the key it accepts, through Oracle's API when the variable is out of date); setup.sh clones the app before Caddy (a new server failed `caddy validate`); oracle.yml keeps REPLICA=1 on a backup after setup.sh's starter settings (promote leaves data/.promoted); a login refusal says which user and key the server accepts.
- **Checks:** the backup instance recreated with Ubuntu 24.04, 1 CPU / 6 GB and the main server's key (Oracle can't change an instance's key); Oracle server setup (backup, full and settings) green; /healthz from the internet shows host oracle-2 with `replica`; oracle-standby sync copied the database (136 tables, 4 users) and status shows main and backup correctly. npm test and the clean check pass.
- **Blockers:** none. Owner leftovers (OWN-12): the ORACLE_STANDBY_HOST variable, the unused ORACLE_STANDBY_SSH_KEY secret, and ARM usage above the free allowance (another project's instance).
- **Next action:** watch the next scheduled oracle-standby runs (:11 and :41); then INVEST-01 fund overlap on #/lowcost.

### 2026-12-14 13:43 UTC · Claude · INVEST-01 · active
- **Last SHA:** (this push)
- **Changed:** M-10 fund holdings from SEC N-PORT: src/market/fundholdings.js, GET /api/fundholdings/:symbol, the Holdings panel on #/lowcost, test/fundholdings.test.js, the mock SEC. Rank 5 (value averaging, DCA into a mix) was done earlier today.
- **Checks:** npm test, clean check, Chromium at 390 and 1280 px with the stand-in SEC. Not yet run against the real EDGAR (the sandbox can't reach sec.gov); the first real look-up shows whether the series filing list answers as expected.
- **Blockers:** none.
- **Next action:** check /api/fundholdings/VTI on production once deployed; then fund overlap on #/lowcost (how much two picked funds hold in common, from their N-PORT holdings), the last INVEST-01 item before closing the row.

### 2026-12-14 07:58 UTC · Codex · DEVICE-01 · ready
- **Last SHA:** dd7e9ab
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take DEVICE-01 from ai/task-device-01

### 2026-12-14 · Claude · SEC-09 · done (code; the VM is OWN-12)

- **Last SHA:** (this push)
- **Changed:** src/admin/replica.js (new), src/admin/hosting.js and main-address.js (REPLICA is a standby; fenced when the main address answers from another server), server.js (the gate, /healthz replica age, the main-address check before jobs start, no backups on the copy), deploy/vm/migrate.sh (snapshot-out/-in, promote, demote, register-backup), restore.sh (KEEP=0), oracle-create.sh (NAME, free allowance, other availability domain), deploy/vm/standby.sh and .github/workflows/oracle-standby.yml (new), oracle.yml (server: backup), the REPLICA key in Admin → Keys.
- **Checks:** npm test 1023 pass, clean check, shellcheck on the scripts; a local server with REPLICA=1 answers /healthz and turns /app and the API away with 503.
- **Blockers:** OWN-12 (the second VM and its IP).
- **Next action:** once ORACLE_STANDBY_HOST is set: run Oracle server setup (server: backup, full), then Oracle backup server → sync and status, and check Admin → Hosting lists oracle-2.

### 2026-12-14 · Claude · LEV-03 · done

- **Last SHA:** (this push); INVEST-01 rank 5 in 4c79e7b.
- **Changed:** public/levorb-core.js (allocMode 'daily', allocShares, dailyStop, dailyPick, compound), src/trading/levorb.js (daily scanner, live scale of the allocation, compoundFor, start_equity in the journal), src/core/db.js (migration), #/levorb settings, warning, backtest and journal compounding cards. INVEST-01 rank 5: value averaging and DCA into a model mix in AI bots (src/ai/aibots.js, public/model-mixes.js, #/aibots).
- **Checks:** npm test, clean check; levorb tests 22/22, aitrade tests 8/8; Chromium at 390 and 1280 px (settings warning and save, overview rule, backtest and journal compounding, daily scanner; no errors, no sideways scroll).
- **Blockers:** none.
- **Next action:** Codex reviews LEV-01 to LEV-03 (the daily-allocation entry in tick() and scanNow first) and INVEST-01 rank 5 (stepBot's mix path).

### 2026-12-14 · Claude · LEV-02 · done

- **Last SHA:** (this push)
- **Changed:** #/levorb Scanner tab (timeline, candidate cards with entry checks and a sized plan, Buy on paper or Alpaca), POST /api/levorb/buy and GET /api/levorb/scan and /live in src/trading/levorb.js (scanNow, buyNow, liveStatus), live size 10-100% and a position cap, the live bar and the Live tab as steps; credits now charged by account.
- **Checks:** npm test, clean check; test/levorb-server.test.js 9 tests; Chromium at 390 and 1280 px (real server refuses a stubbed Buy with no data; stubbed scan and live-on views).
- **Blockers:** none.
- **Next action:** Codex reviews LEV-01 and LEV-02 (buyNow and reconcile first); then INVEST-01 rank 5.

### 2026-12-13 · Claude · LEV-01 · done

- **Last SHA:** (this push)
- **Changed:** the owner's "Leveraged ETF Opening Momentum Breakout" spec as #/levorb (Strategies hub): public/levorb-core.js (one config section with the spec's defaults, tick/applyFill shared by the backtest, paper and live), src/trading/levorb.js (Alpaca 15-minute and 1-minute bars, the Cboe VIX file, the day's state in levorb_days so restarts never enter twice, reconcile of partial fills and outside sells, stop at the broker, 15:00 flatten with retries, kill switch, journal, alerts, backtest job with a bar cache), scheduler every minute 9:15 to 15:15 on full trading days (half-days skipped), live on Alpaca accounts behind L-LIVE1 + password + credits.
- **Checks:** npm test, clean check; test/levorb.test.js (engine) and test/levorb-server.test.js (whole days through a simulated broker: restart, partial fill, kill, FOMC, half-day, backtest); Chromium at 390 and 1280 px with stubbed day and backtest.
- **Blockers:** none. The backtest needs Alpaca market data in production; the VIX file comes from cdn.cboe.com (half size when it can't be read).
- **Next action:** Codex reviews LEV-01 (src/trading/levorb.js reconcile and flatten paths first); then INVEST-01 rank 5.

### 2026-12-13 · Claude · MB-11 · done

- **Last SHA:** (this push)
- **Changed:** the momentum breakout Scanner: a Buy button on every buy signal (paper or a connected account; the server re-checks the signal and sizes it; real money behind the L-LIVE1 gate, the password and the day's credits), and a three-step path from scan to the paper run or Live. Hand-bought trades get their stops and exits from the daily run.
- **Checks:** npm test, clean check; Chromium at 390 and 1280 px.
- **Blockers:** none.
- **Next action:** INVEST-01 rank 5 (value averaging and DCA into a whole mix); Codex reviews MB-09 to MB-11 under MB-06.

### 2026-12-13 · Claude · MB-10 follow-up · done

- **Last SHA:** (this push)
- **Changed:** at the owner's request, live momentum breakout needs only the Admin gate and a day of credits (no paid plan, account check, backtest or paper trades), and no member is asked to type or confirm their email address anywhere (src/core/auth.js confirmsIdentity, the security dialog in public/app.js, Settings). Password accounts still enter their password.
- **Checks:** npm test, clean check; Chromium at 390 and 1280 px; gate on → live on and off for a member with no backtest.
- **Blockers:** none.
- **Next action:** INVEST-01 rank 5 (value averaging and DCA into a whole mix).

### 2026-12-13 · Claude · MB-10 · done

- **Last SHA:** (this push)
- **Changed:** momentum breakout can trade the member's own brokerage account (src/trading/breakout.js runLive/runAccount, the Live tab). Turning it on needs the new legal gate "Strategies trading real money" (L-LIVE1, off), a paid plan, a connected account, a passing backtest of the exact settings in the last 30 days, 10 closed paper trades, credits, the "I understand" box, the password and the step-up check. Size is 10/25/50/100% of the paper risk per trade (25% default). Each day it opens new trades costs credits (liveStrategy, 5 by default, set in Admin → Money); without credits, a lapsed plan, the gate off or changed settings it opens nothing and writes why in the journal; exits always run. breakout_trades has an account column (paper rows unchanged), so the paper record and drift check stay paper-only.
- **Checks:** npm test, clean check; Chromium at 390 and 1280 px (the real "off" state as the owner, then a stubbed "on" state): no errors, no sideways scroll; turning on with the gate off is refused with the reason.
- **Blockers:** none. Turning the gate on is the owner's (Admin → Security → Legal gates).
- **Next action:** INVEST-01 rank 5 (value averaging and DCA into a whole mix), or Codex reviews MB-09/MB-10 under MB-06.

### 2026-12-13 · Claude · MB-09 · done

- **Last SHA:** (this push)
- **Changed:** momentum breakout "Today's ideas" tab (public/pages/breakout.js): each breakout today as a plan (entry, stop, shares and dollars at risk from the risk settings, sized for the chosen account), a 0-100 quality score from strength, volume, trend, market and room, the reasons for and against; the stocks within 3% of their trigger; the stocks one check short. The backtest adds "What to try next" from what it measured (a filter that helped with enough trades, the settings walk-forward kept choosing, too few trades, drawdown over the limit). Engine in public/breakout-core.js (suggest, quality, planFor, tips); /api/breakout/scan returns the suggestions. Also fixed a ticker showing two logos when both its cell and the bold symbol qualified (public/app.js).
- **Checks:** npm test, clean check; Chromium at 390 and 1280 px with a stubbed scan (the mock has no daily bars): no errors, no sideways scroll.
- **Blockers:** none.
- **Next action:** MB-10: live trading for momentum breakout, paid with credits, behind a new Admin legal gate.

### 2026-12-13 · Claude · INVEST-01 · active

- **Last SHA:** (this push)
- **Changed:** rank 3 of docs/research/invest-01.md: the fund picker on #/lowcost (src/wealth/fundpicker.js, /api/fundpicker) behind the new legal gate "Fund picker" (L-INV2), off. Taken back from Codex's ready hand-back (its run made no change).
- **Checks:** npm test, clean check, npm audit 0, Chromium at 390 and 1280 px with the gate on.
- **Blockers:** none.
- **Next action:** rank 5 of docs/research/invest-01.md: value averaging (buy more when behind a target path, less when ahead) and DCA into a whole model mix, as new modes in AI bots (src/ai/aibots.js), paper first. Rank 4 (VGSH in the two safest mixes) is done in the same run.

### 2026-12-13 · Claude · POS-06 · done

- **Last SHA:** (this push)
- **Changed:** the owner's request: Positions settings → View → Group by asset type (stocks vs bonds, then individual vs ETFs and funds, then sector or fund category), on both Positions pages. src/market/assetclass.js, GET /api/posstrategy/classes, public/pages/posgroup.js (groupByAsset, mountAssets, the groupBy setting), theme.css.
- **Checks:** npm test, clean check, npm audit 0, Chromium at 390 and 1280 px with ten mixed holdings.
- **Blockers:** none.
- **Next action:** INVEST-01 rank 3 (the AI mutual-fund picker behind its own legal gate); Codex handed INVEST-01 back as ready, so it stays open for Claude.

### 2026-12-12 11:11 UTC · Codex · INVEST-01 · ready
- **Last SHA:** c9987a3
- **Changed:** see the commits (taken over from Claude)
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take INVEST-01 from ai/task-invest-01

### 2026-12-11 20:57 UTC · Codex · DEVICE-01 · ready
- **Last SHA:** 1d18f51
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take DEVICE-01 from ai/task-device-01

### 2026-12-11 23:55 · Claude · INVEST-01 · active

- **Last SHA:** (this push)
- **Changed:** rank 2 of docs/research/invest-01.md: return estimates for the account's own holdings on #/riskview, behind the "Return estimates" gate (off). The card is shared (public/pages/estimate-ui.js); the estimate takes dollar values and up to 200 holdings, with a note when single stocks or unknown funds are counted as the market.
- **Checks:** npm test, clean check, npm audit 0, Chromium #/riskview at 390 and 1280 px and #/robo with the gate on.
- **Blockers:** none.
- **Next action:** rank 3: the AI mutual-fund picker behind its own legal gate (rules rank the FUNDS table in src/wealth/invest.js by cost, fit to the goal and overlap with holdings; the AI only explains, with sources).

### 2026-12-11 19:30 · Claude · INVEST-01 · active

- **Last SHA:** 2734539
- **Changed:** taken over from Codex. docs/research/invest-01.md maps the 13 items to what exists and ranks the gaps. Rank 1 built: return estimates for a fund mix (src/wealth/estimate.js, /api/estimate, shown on #/robo) behind the new legal gate "Return estimates" (L-INV1), off by default. Earlier in this run: the About card falls back to the company's own filings (ef23f7b).
- **Checks:** npm test 983 pass, clean check, Chromium #/robo at 390 and 1280 px with the gate on (no errors, no sideways scroll). Security: session required, inputs validated, rate limit, escaped output.
- **Blockers:** none. Chose INVEST-01 because it was the first unfinished task and Grok had not taken it in 15 hours.
- **Next action:** rank 2 in docs/research/invest-01.md: return estimates for the member's own holdings (the account's positions as the mix) on #/riskview, behind the same gate.

### 2026-12-11 17:58 · Claude · POS-05 · done

- **Last SHA:** (this push)
- **Changed:** P/E and earnings growth in Positions → Details and as an optional column (public/pages/posgroup.js, public/pages/posbox.js, GET /api/fundamentals/eps in src/market/fundamentals.js); phone cards placed by column name with the actions on one row (public/theme.css).
- **Checks:** npm test, clean check, Chromium at 390 and 1280 px with the SEC stand-in, npm audit 0.
- **Blockers:** none. The owner asked to skip the owner-only items for now.
- **Next action:** keep improving existing pages: run the speed and layout checks over the Trade and Orders pages and fix what they find.

### 2026-12-11 14:05 · Claude · MB-07 · done

- **Last SHA:** (this push)
- **Changed:** public/breakout-core.js (earningsWithin, earningsNext, sectorOk; the earnings check, the sell-before-earnings exit, events passed through backtest, walk-forward, filter impact, scan and study), src/trading/breakout.js (loadEvents, marketData: SEC 8-K 2.02 dates and SIC industry, the Finnhub calendar when its key is set, otherwise an estimate marked as one), public/pages/breakout.js (industry words, next earnings and industry in the scanner, the rules in words), tests.
- **Checks:** npm test, clean check, Chromium on the Settings, Overview and Scanner tabs at 1280 and 390 px (no sideways scroll, no errors), npm audit 0.
- **Blockers:** none. Chose MB-07 over INVEST-01: INVEST-01 is research first and suggested for Grok, and its branch holds only the brief.
- **Next action:** take the next ready row for Claude; until then, MB-06 (Codex) reviews the breakout code, including this change.

### 2026-12-11 03:33 UTC · Codex · INVEST-01 · ready
- **Last SHA:** 2e555ca
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take INVEST-01 from ai/task-invest-01

### 2026-12-10 23:55 · Claude · PERF-03 · done

- **Last SHA:** (this push)
- **Changed:** the menu only moves its highlight on a page change instead of being rebuilt (public/app.js); money(), money0() and the trade tape's time build their formatters once; a speed budget in test/e2e/run.mjs (10 heavy pages, 4 s to draw, no task over 250 ms); PERFORMANCE.md.
- **Checks:** npm test, clean check, npm run e2e (all passed, budget included), npm audit 0; menu highlight and groups checked in Chromium on four pages.
- **Blockers:** none.
- **Next action:** MB-07: add a free, cached earnings-calendar source so the breakout settings "skip stocks with earnings within N days" and the earnings exit can be turned on.

### 2026-12-10 20:12 · Claude · MB-01 to MB-05 · done

- **Last SHA:** (this push)
- **Changed:** Momentum breakout at #/breakout (Strategies hub tab). public/breakout-core.js is the pure engine: universe, breakout and volume rules, next-open fills with commission and slippage, ATR/percent/level stops, trailing and chandelier stops, scale-out, target, time stop, walk-forward over a small grid with a penalty for moving settings, each fakeout filter measured on its own, the risk module's vetoes, the criteria and paper-versus-backtest drift. src/trading/breakout.js: settings (criteria locked while the paper run is on), scan, the study on the CPU pool, the daily paper run after 3:50 pm New York (paper account only), the journal; the tables breakout_trades and breakout_journal. The page has Overview, Scanner, Backtest, Paper trading, Settings and Journal tabs; settings that need data the app lacks (fundamentals, earnings dates, intraday) show switched off. Paper positions group under "Momentum breakout" on Positions.
- **Checks:** npm test, clean check; Chromium at 1280 and 390 px on every tab: no sideways scroll, no errors; without volume bars the scan and the backtest say so clearly; saving the settings with the paper run on locks the criteria.
- **Blockers:** none. Live trading with small size stays off (behind the live-trading switch).
- **Next action:** PERF-03 rest: cut the #/intel (86 ms) and #/dashboard (54 ms) long tasks at 4x CPU, then add a CI browser budget.

### 2026-12-10 21:30 · Claude · PERF-03 · paused (part done)

- **Last SHA:** (this push)
- **Changed:**
  - Every route was measured at a 4x CPU slowdown: all draw in under 1 s (see PERFORMANCE.md).
  - The OFI analysis now runs in a module worker, with a fallback on the page; its longest task fell from 216 to 79 ms.
  - Every API call has a time limit: 45 s for reads, 2 minutes for changes, with a "may still have gone through" message.
- **Checks:** npm test, clean-check, test/no-freeze.test.js; Chromium #/ofi at 4x slowdown (the worker loads under the site's security policy, no errors).
- **Blockers:** none. The owner asked for Momentum Breakout next, so MB-01 is claimed.
- **Next action:** PERF-03: profile #/intel (86 ms) and #/dashboard (54 ms) and split their work; add a CI browser budget.

### 2026-12-10 21:00 · Claude · POS-04 · done

- **Last SHA:** (this push)
- **Changed:**
  - The Positions gear now holds every setting, the same on both Positions pages and in both views: combined or grouped by strategy, how sections start (as left, open or collapsed), the columns shown, row spacing, the detail lines, hiding positions under a dollar amount (they still count in every total, and the list says how many are hidden), and a reset.
  - The grouped view has Expand all and Collapse all.
  - Settings are kept for each member on the server (posPrefs). The earlier posGroup switch is still read.
- **Checks:** npm test, clean-check; Chromium on the paper and Alpaca pages at 390 and 1280 px (no sideways scroll, no errors; the settings survive a reload, and reset works).
- **Security:** settings are cleaned by the same function on the page and the server (known columns only, the amount capped); writes are limited to 120 a minute.
- **Measured for PERF-03 at 4x CPU slowdown:**
  - Every route draws in under 1 s.
  - The longest tasks are #/ofi at 216 ms, #/intel at 86 ms and #/dashboard at 54 ms.
  - #/admin-keys waits for the password confirmation.
- **Blockers:** none.
- **Next action:** PERF-03: break up the 216 ms task on #/ofi and the 86 ms task on #/intel, and add request time limits so a page never hangs.

### 2026-12-10 20:05 · Claude · POS-03 · done

- **Last SHA:** (this push)
- **Changed:**
  - A gear on both Positions pages turns on "Group by strategy", remembered for each member on the server.
  - One section per strategy: its name, its kind, a Paper or Live label, and its value, day change and P&L. Positions with no strategy go under Unassigned. A line confirms the sections add up to the combined total, summed in cents.
  - Each position belongs to one strategy at a time: the automation whose order opened it (from the fill's source), or the strategy the member moved it to from the row's Details dialog. Every move is written to the audit log as `position.strategy`. A move applies until the position is closed and opened again.
  - The sections collapse, and stay collapsed after a reload. On phones they stack.
- **Checks:** npm test, clean-check, test/posgroup.test.js; Chromium on the paper and Alpaca pages at 390 and 1280 px (no sideways scroll, no errors; the move, the collapse and switching back all work).
- **Security:**
  - The routes need a signed-in member and only reach that member's own data.
  - Accounts and symbols are checked, and the strategy must be one of the member's own.
  - Writes are limited to 120 a minute.
  - Names are escaped in the page.
- **Blockers:** none.
- **Next action:** PERF-03: measure first load and the longest task on every route, then split or break up what is over budget.

### 2026-12-10 19:20 · Claude · HOME-02C · done

Taken over from Codex.
- **Last SHA:** (this push)
- **Changed:** src/wealth/passive.js (pure passiveVsActive plus passiveReport); GET /api/wealth/passive; the "Passive vs active" tab on #/wealth. It compares the paper account with VOO, SPY, VTI or QQQ bought on the same first recorded day, after the fund's yearly fee and an estimated trading cost per trade (5 basis points by default, 0 to 100). Includes a curve, a cost breakdown, the note and Yiddish.
- **Checks:** npm test, clean-check; Chromium at 390 and 1280 px (no sideways scroll, no errors, the fund and cost carried in the link).
- **Blockers:** none.
- **Next action:** POS-03: group positions by strategy on #/positions (owner request).

Newest first. Use these fields every time; the next assistant continues from **Next action**.

### 2026-12-10 18:36 UTC · Claude · APP-01 · done
- **Last SHA:** (this push)
- **Changed:** taken over from Codex (idle). Six lazy page files out of app.js (taxes, labs, schedule, billing, settings, admin-main) and pages/trading.js on demand; KIT/TRADING_KIT; lazyRoutes calls own[k]; test/app-source.js; registry rows; PERFORMANCE.md
- **Checks:** npm test, clean-check, full e2e, Chromium pass over every moved page (same text as before, no errors)
- **Blockers:** none
- **Next action:** HOME-02C: passive vs active paper comparison on #/wealth

### 2026-12-10 18:15 UTC · Claude · PERF-02 · done
- **Last SHA:** (this push)
- **Changed:** taken over from Codex (idle). public/fonts/inter-latin.woff2 48→29 KB, inter-latin-ext.woff2 85→56 KB (weights 400–800, used features only, no hinting, same characters); scripts/font-subset.py; test/font-subset.test.js; PERFORMANCE.md
- **Checks:** npm test, clean-check, Chromium render of 13 Latin scripts at 400–800 (same widths old vs new)
- **Blockers:** none
- **Next action:** APP-01: lazy-load Home and settings out of app.js

### 2026-12-10 18:11 UTC · Claude · OPT-01 · done
- **Last SHA:** (this push)
- **Changed:** taken over from Codex (idle). src/trading/ivhistory.js (iv30, ivStats, realizedVol, record, deskIv, recordDaily); iv_history table; chain() returns iv; scheduler job after 3:45 PM; options desk IV strip; Yiddish; test/iv-rank.test.js; registry O-04 done
- **Checks:** npm test, clean-check, Chromium 1280 and 390 (options desk, building-history state)
- **Blockers:** none (rank and percentile appear once 20 days are recorded per symbol)
- **Next action:** HOME-02C: passive vs active paper comparison

### 2026-12-10 18:02 UTC · Claude · TAPE-01 · done
- **Last SHA:** (this push)
- **Changed:** taken over from Codex (idle). public/pages/tape.js (Time & sales card under the ladder, left column so the sticky ticket never covers it); src/alpaca/data.js tape; GET /api/alpaca/data/tape; mock trades; theme.css; Yiddish; test/tape.test.js; registry T-08
- **Checks:** npm test, clean-check, Chromium 1280 and 390 (AAPL and BTC/USD, size filters)
- **Blockers:** none
- **Next action:** OPT-01: IV rank and percentile from stored IV history

### 2026-12-10 17:54 UTC · Claude · POS-02 · done
- **Last SHA:** (this push)
- **Changed:** src/trading/equalize.js planSpread + /api/equalize/spread/preview and /run; public/pages/posactions.js; Positions toolbar in public/pages/trading.js; theme.css; Yiddish; test/spread-trim.test.js; registry T-20; app.js tables can opt out of stacking (.nostack)
- **Checks:** npm test, clean-check, Chromium 1280 and 390 (mock Alpaca: preview, password, 4 sells placed)
- **Blockers:** none
- **Next action:** Codex reviews POS-02; then the ready Codex rows (APP-01, PERF-02, OPT-01, TAPE-01, HOME-02C/E)

### 2026-12-10 14:20 UTC · Claude · FUND-02 · done
- **Last SHA:** 6a6e24e
- **Changed:** public/valuation-models.js multiplesRange; stock.js models.multiples; stock page; tests
- **Checks:** npm test, clean-check, Chromium 1280 (Pro) and 390 (free lock)
- **Blockers:** none
- **Next action:** Claude rows are done; next highest-value ready rows are Codex's (APP-01, PERF-02, OPT-01, TAPE-01, HOME-02C/E) and Grok's research (INVEST-01, DEVICE-01, RES-05, BRK-01, HOME-02F)

### 2026-12-10 14:08 UTC · Claude · HOME-02 · done
- **Last SHA:** b25136a
- **Changed:** taken over from Codex. src/market/rates.js latestRates/rateCompare; card route rates; public/app.js pre-buy card; rows HOME-02B-02F
- **Checks:** npm test, clean-check, npm audit 0
- **Blockers:** none
- **Next action:** HOME-02D: AI news trading on paper (daily pick, closed at day end, every result kept)

### 2026-12-10 13:53 UTC · Claude · ONB-01 · done
- **Last SHA:** 0017d3f
- **Changed:** public/app.js sign-up language; public/setup-assistant.js; public/pages/studio.js; e2e block; tests
- **Checks:** npm test, clean-check, e2e onboarding block in Chromium
- **Blockers:** none
- **Next action:** HOME-02 is Codex's (ready on ai/task-home-02); Claude next: FUND-02 multiples fair-value range

### 2026-12-09 21:05 UTC · Codex · HOME-02 · ready
- **Last SHA:** 863deb8
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take HOME-02 from ai/task-home-02

### 2026-12-09 20:48 UTC · Claude · GIVE-02 · done
- **Last SHA:** 003baeb
- **Changed:** src/wealth/daffy.js member keys; src/wealth/wealth.js /daffy routes; public/pages/wealth.js Giving fund tab; test/daffy-member.test.js
- **Checks:** npm test, clean-check, Chromium 1280/390
- **Blockers:** Daffy unreachable from this container; live connect unverified
- **Next action:** ONB-01: language choice at sign-up and the setup assistant in the chat

### 2026-12-09 20:34 UTC · Claude · FUND-01 · done
- **Last SHA:** 0f847ca
- **Changed:** public/valuation-models.js; src/market/stock.js models; public/pages/stock.js DCF and health cards; tests
- **Checks:** npm test, clean-check, Chromium 1280/390
- **Blockers:** none
- **Next action:** GIVE-02: members connect their own Daffy key (encrypted, read only)

### 2026-12-09 20:13 UTC · Claude · O-08C · done
- **Last SHA:** 912adb7
- **Changed:** public/chartai.js oiLevelLines; public/chart.js toggle and drawOiLines; test/oi-chart-lines.test.js
- **Checks:** npm test, clean-check, Chromium 1280/390
- **Blockers:** none
- **Next action:** FUND-01: DCF with the member's inputs, Piotroski and Altman scores

### 2026-12-09 20:06 UTC · Claude · I-03S · done
- **Last SHA:** bc9c217
- **Changed:** src/market/congress.js senateIngest, parseSenatePtr, chamber filter; server.js; public/pages/congress.js; guide + Yiddish; test/congress.test.js
- **Checks:** npm test, clean-check
- **Blockers:** The Senate site is unreachable from this container; the first live read is unverified
- **Next action:** O-08C: draw the open-interest levels on the price chart

### 2026-12-09 18:46 UTC · Claude · O-08 · done
- **Last SHA:** 6430345
- **Changed:** src/trading/optionsdesk.js oiLevels and /levels route, public/pages/optionsdesk.js levels card, theme.css, test/oilevels.test.js
- **Checks:** npm test pass, clean check, page check 1280/390, npm audit 0
- **Blockers:** none
- **Next action:** I-03S: Senate congressional trades

### 2026-12-09 17:17 UTC · Claude · S-16 · done
- **Last SHA:** b5bb8b0
- **Changed:** src/market/regime.js rotation, public/pages/regime.js rotation card, test/regime.test.js
- **Checks:** npm test pass, clean check, page check 1280/390
- **Blockers:** none
- **Next action:** O-08: open-interest and gamma levels on the chart

### 2026-12-09 17:11 UTC · Claude · AL-07 · done
- **Last SHA:** f84cc99
- **Changed:** src/market/event-alerts.js filingAlerts, test/filing-alerts.test.js, app.js alerts text
- **Checks:** npm test pass, clean check
- **Blockers:** none
- **Next action:** S-16: sector rotation on the regime page

### 2026-12-09 17:05 UTC · Claude · I-03 · done
- **Last SHA:** 1f2263b
- **Changed:** src/market/congress.js, public/pages/congress.js, test/congress.test.js, congress job, congress tables
- **Checks:** npm test pass, clean check, page check 1280/390
- **Blockers:** House site unreachable from the build container; first live read is on the server
- **Next action:** Check /api/congress on production after the first 6-hour run; then AL-07 insider alerts

### 2026-12-09 16:49 UTC · Claude · MOMO-01 · done
- **Last SHA:** 0819d9b
- **Changed:** src/market/momentum.js, public/pages/momentum.js, test/momentum.test.js, jobs.js momentum job, db.js momo tables
- **Checks:** npm test pass, clean check, page check 1280/390, npm audit
- **Blockers:** none
- **Next action:** I-03: congressional trades tracker (plan in docs/research/insider-congressional.md)

### 2026-12-09 16:30 UTC · Claude · REGIME-01 · done
- **Last SHA:** 0677316
- **Changed:** src/market/regime.js, public/pages/regime.js, test/regime.test.js, docs/research/feature-gap-2026-12.md
- **Checks:** npm test 875 pass, clean check, page check 1280/390
- **Blockers:** none
- **Next action:** MOMO-01: momentum ranking with managed paper positions

### 2026-12-09 16:13 UTC · Claude · PRICE-02 · done
- **Last SHA:** 442bf7c
- **Changed:** public/credit-cost.js (new), public/app.js (plan cards, honestHtml, optimizer cost), riskpages.js (filing cost, no charge on load), studio.js (agent cost), scripts/home.py + yi_home.py (homepage lines, Yiddish), site.css, theme.css, test/price-honesty.test.js
- **Checks:** npm test 875 pass, clean check, browser 1280 and 390 (homepage, /yi, Plans & billing, cost notes), no sideways scroll
- **Blockers:** none (prices still only from Admin → Prices, OWN-07)
- **Next action:** Claude: GIVE-02 (Daffy, member's own key, encrypted, read only behind L-DAFFY)

### 2026-12-09 16:01 UTC · Claude · SCHED-02 · done
- **Last SHA:** a01194e
- **Changed:** src/core/auth.js (POST /auth/sessions/signout-all), public/pages/when.js (scheduledFor, scheduledCells, wireScheduled), trading.js and simple.js Orders + Trade card, app.js Settings button, test/schedule.test.js
- **Checks:** npm test 867 pass, clean check, browser 1280 and 390 (practice and Alpaca Orders, Trade card, cancel, sign-out button), no console errors
- **Blockers:** none
- **Next action:** Claude: PRICE-02 pricing page honesty lines

### 2026-12-09 13:54 UTC · Claude · TREND-04 · done
- **Last SHA:** c4235f2
- **Changed:** src/market/overnight.js (new), src/routes/alpaca.js (GET /assets/:symbol/overnight), public/market-calendar.js, public/pages/orderdesk.js, trading.js, invest.js, app.js, theme.css, tests
- **Checks:** npm test 871 pass, clean check, browser 1280 and 390 (AAPL yes, AMZN no, MSFT unknown, no overflow, no console errors), npm audit 0
- **Blockers:** none
- **Next action:** Claude: PRICE-02 pricing page honesty lines (software not a broker, renewal price and cancel link per plan, small-account note, credit cost before AI actions)

### 2026-12-09 05:50 UTC · Codex · TREND-04 · ready
- **Last SHA:** baa6617
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take TREND-04 from ai/task-trend-04

### 2026-12-08 23:44 UTC · Claude · RES-04 · done
- **Last SHA:** 6697d8d
- **Changed:** docs/research/pricing-ladder-review.md (new), CHANGELOG_AI.md
- **Checks:** npm test 869 pass, clean check
- **Blockers:** none
- **Next action:** Claude: PRICE-02 pricing page honesty lines (software not a broker, renewal price + cancel link per plan, small-account note, credit cost before AI actions), then GIVE-02

### 2026-12-08 20:32 UTC · Codex · RES-04 · ready
- **Last SHA:** aba4487
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take RES-04 from ai/task-res-04

### 2026-12-08 19:00 UTC · Claude · FEAT-01 · done
- **Last SHA:** cc13e02
- **Changed:** #/scanner/divscan: every US-listed dividend payer, rebuilt daily from Alpaca corporate actions and snapshots plus SEC frames; yield, schedule, growth, payout, quick safety with its parts, next ex-date, high-yield flag; filters and five presets; free members see 25 rows, paid all. Registry S-13 done.
- **Checks:** npm test 866 pass, clean check, npm audit 0, browser check at 390 and 1280 against mock data
- **Blockers:** none
- **Next action:** Claude: GIVE-02 (Daffy, read only) or ONB-01 (onboarding); after the first daily build on the server, check the row count in Admin

### 2026-12-08 13:53 UTC · Claude · TREND-03 · done
- **Last SHA:** d538fff
- **Changed:** Per-agent allowance (largest order, most per day, orders per day, symbols) checked on the server after the shared boundaries and counted per agent; edit per token (owner only, audited); Stop all agents on Agents & API refuses every agent order until resumed; get_boundaries shows the agent its allowance. RES-07 done before it (28a0514).
- **Checks:** npm test 862 pass, clean check, browser check at 390 and 1280 (no overflow, no console errors)
- **Blockers:** none
- **Next action:** Claude: FEAT-01 dividend scanner (TREND-04 overnight-per-symbol is suggested for Codex)

### 2026-12-08 13:47 UTC · Claude · RES-07 · done
- **Last SHA:** 28a0514
- **Changed:** docs/research/tech-trends.md: dated 2026-12 updates on agent partitions (IBKR, Robinhood, Public MCP), the exchanges' 23/5 start on 2026-12-06, Nasdaq tokenized securities, event contracts (research only) and two broker incidents; two ideas queued as TREND-03 and TREND-04. Tokenized page notes the US Nasdaq rule. PAGES-01 closed (green since 762cb96).
- **Checks:** npm test 860 pass, clean check
- **Blockers:** none
- **Next action:** Claude: TREND-03 agent allowance

### 2026-12-08 08:14 UTC · Codex · RES-07 · ready
- **Last SHA:** 5941da0
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take RES-07 from ai/task-res-07

### 2026-12-08 04:57 UTC · Claude · MEAS-01 · done
- **Last SHA:** 2f391bb
- **Changed:** src/admin/measures.js (new), plan_changes table, server.js (plan history in the Stripe and admin plan handlers; GET /api/admin/measures), public/pages/analytics-admin.js (Business tab), tests
- **Checks:** npm test (full), clean-check, browser check 390/1280; e2e workflow for the 762cb96 fix still running at hand-off
- **Blockers:** none
- **Next action:** Claude: confirm the e2e workflow is green on 762cb96 or later; then FEAT-01 (dividend scanner)

### 2026-12-08 04:44 UTC · Claude · AI-01 · done
- **Last SHA:** a82d0fd
- **Changed:** src/ai/usage.js (new), ai_provider_usage table, src/ai/llm.js, src/aichat/engine.js, src/messaging/textapply.js, server.js (GET/PUT /api/admin/ai/usage), public/pages/owner.js (AI usage and caps card), tests
- **Checks:** npm test, clean-check, page gate (admin-ai re-baselined: new card), browser check 390/1280 with the password step
- **Blockers:** Owner: set a cap in Admin → AI & privacy if the app should keep using Claude or ChatGPT (per-use keys are /bin/bash by default)
- **Next action:** Claude: MEAS-01 (measurement in Admin) or FEAT-01 (dividend scanner)

### 2026-12-08 04:32 UTC · Claude · TRUST-02 · done
- **Last SHA:** d9dc8e9
- **Changed:** public/app.js (#/mfa: passkey and recovery-code options), public/theme.css, test/redraw-guard.test.js, SECURITY_REQUIREMENTS, registry SEC-01
- **Checks:** npm test, clean-check, browser check with a virtual authenticator (recovery code, passkey, authenticator code); passkey e2e green in CI mobile job
- **Blockers:** none
- **Next action:** Codex: review today's Claude work (AITOOLS-01 to 06, RES-06, the e2e fixes, TRUST-02)

### 2026-12-08 04:04 UTC · Claude · RES-06 · done
- **Last SHA:** a2ff609
- **Changed:** src/market/asset-profiles.js (six profiles confirmed), docs/research/asset-profiles-check.md (new, dated sources), docs/ASSET_PROFILES_FEATURE.md, test/asset-profiles.test.js (guard)
- **Checks:** npm test, clean-check
- **Blockers:** none
- **Next action:** Claim TRUST-02 (passkeys) behind an Admin switch, off by default

### 2026-12-07 23:44 UTC · Claude · AITOOLS-06 · done
- **Last SHA:** b954d2b
- **Changed:** public/watchwords.js (new), public/pages/studio.js (Watch in plain words card on #/bots/agents), server.js (POST /api/alerts input checks), test/watchwords.test.js, registry A-18, ai-tools.md rank 6 Live, CHANGELOG_AI, SECURITY_REQUIREMENTS
- **Checks:** npm test 846 pass, clean-check ok, browser check 390/1280 (parse, save scanner + alert, no overflow, no console errors), bad alert returns 400
- **Blockers:** none
- **Next action:** Claim TRUST-02 (passkeys): add WebAuthn sign-in behind an Admin switch that is off by default

### 2026-12-07 22:55 UTC · Codex · RES-06 · ready
- **Last SHA:** a874e48
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take RES-06 from ai/task-res-06

### 2026-12-07 18:46 UTC · Claude · AITOOLS-05 · done
- **Last SHA:** 5a0659b
- **Changed:** src/wealth/mybrief.js + GET /api/mybrief + #/brief Your holdings today (A-17 done); security: rate limits on /portfolio-risk/checks and /insights/coach (4962672)
- **Checks:** npm test pass; clean-check pass; npm audit 0; browser 390/1280 after a paper buy, no console errors, no horizontal scroll; gate app/brief PASS
- **Blockers:** none (owner items OWN-01 to OWN-10 skipped by the owner's order)
- **Next action:** AITOOLS-06: watch agents in plain words (A-18): parse 'tell me if NVDA closes under its 50-day average' into an existing rule alert, shown back before saving, alerts only

### 2026-12-07 17:45 UTC · Claude · AITOOLS-04 · done
- **Last SHA:** 46afb41
- **Changed:** src/market/scanpresets.js explain() + GET /api/scanners/why/:symbol + #/scanner Why? row on each one-tap match (A-04 done)
- **Checks:** npm test pass; clean-check pass; route called from a signed-in browser (200 with plain unavailable on mock history, 400 for a bad symbol)
- **Blockers:** none
- **Next action:** AITOOLS-05: my brief (A-17), rank 5 on docs/research/ai-tools.md

### 2026-12-07 17:38 UTC · Claude · AITOOLS-03 · done
- **Last SHA:** f56d362
- **Changed:** src/wealth/riskchecks.js + GET/PUT /api/portfolio-risk/checks + after-close alert (off by default) + #/riskview Daily risk checks card (A-08 done)
- **Checks:** npm test pass; clean-check pass; browser 390/1280 with a paper position (Look then OK after limit change), no console errors; gate app/riskview PASS
- **Blockers:** none
- **Next action:** AITOOLS-04: why it matched (A-04), rank 4 on docs/research/ai-tools.md

### 2026-12-07 17:30 UTC · Claude · AITOOLS-02 · done
- **Last SHA:** 0373a1b
- **Changed:** src/wealth/coach.js + GET /api/insights/coach + #/insights Coach tab (A-12 done)
- **Checks:** npm test pass; clean-check pass; browser 390/1280 after 4 paper round trips, no console errors; gate app/insights PASS
- **Blockers:** none
- **Next action:** AITOOLS-03: risk alerts in words (A-08), rank 3 on docs/research/ai-tools.md

### 2026-12-07 17:22 UTC · Claude · AITOOLS-01 · done
- **Last SHA:** b1a33b5
- **Changed:** docs/research/ai-tools.md ranked shortlist; src/market/askscreen.js + POST /api/plain-research/ask + #/research Ask in plain words (A-15 done)
- **Checks:** npm test pass; clean-check pass; browser 390/1280 form filled, no console errors; gate app/research PASS
- **Blockers:** none
- **Next action:** AITOOLS-02: journal coach (A-12), rank 2 on docs/research/ai-tools.md

### 2026-12-07 17:14 UTC · Claude · CI-01 · done
- **Last SHA:** 672cafc
- **Changed:** No code change: verified only
- **Checks:** Deep check green on main 8 runs in a row since 2026-12-06 20:11 UTC (the last failures were 2026-12-05 and 2026-12-06 19:24)
- **Blockers:** none
- **Next action:** AITOOLS-01: write the ranked AI tools shortlist (docs/research/ai-tools.md), then build the first tool

### 2026-12-07 17:13 UTC · Claude · SCAN-02 · done
- **Last SHA:** 672cafc
- **Changed:** src/market/scanpresets.js (unusual volume, 52-week high, range breakout, momentum, penny stocks with liquidity and risk notes); POST /api/scanners/preset (free 5 matches, paid all; bars keep volume); #/scanner One-tap scans card
- **Checks:** npm test pass; clean-check pass; browser 390/1280 all five presets, no console errors; gate app/scanner PASS after re-baseline
- **Blockers:** none
- **Next action:** Next ready row by priority (FUND-01)

### 2026-12-07 16:57 UTC · Claude · AIP-01 · done
- **Last SHA:** c4cb15a
- **Changed:** public/aihonest.js: not-advice line, record strip that counts losses, method note, first on #/newspicks and #/aifunds; newspicks METHOD; aifunds NOT_ADVICE, METHOD, fundRecord per portfolio
- **Checks:** npm test 816 pass; clean-check pass; browser 390/1280 both pages, no console errors
- **Blockers:** none
- **Next action:** SCAN-02: one-tap scanner presets (unusual volume, breakout, momentum, penny stocks with liquidity and risk notes)

### 2026-12-07 16:47 UTC · Claude · UX-03 · done
- **Last SHA:** 56ae077
- **Changed:** Market map (treemap.js, SEC shares × price), world markets/rates/commodities card (funds as stand-ins, futures funds flagged), FIX-10 prefetch skip for admin pages, compact phone index tiles, e2e step with SEC mock
- **Checks:** npm test 805 pass; clean-check pass; page gate PASS app/markets and app/dashboard; local e2e all passed
- **Blockers:** none
- **Next action:** Claim AIP-01 (next ready row by priority)

### 2026-12-07 16:39 UTC · Claude · UX-03 · active
- **Last SHA:** c731fa2
- **Changed:** public/treemap.js (market map), /api/market/categories market values, /api/market/overview/world + world card, FIX-10 (prefetch skips password pages), e2e step with the SEC stand-in
- **Checks:** npm test, clean check, page gate app/markets PASS (baseline updated for the new fund names), local e2e all pass
- **Blockers:** none
- **Next action:** UX-03 part 3: design-system pass on the Market Overview's older cards (the index tiles' mixed text alignment on phones, the movers and most-active tables), then the page gate on app/markets and app/dashboard

### 2026-12-07 13:58 UTC · Claude · CHART-01 · done
- **Last SHA:** 23a9acd
- **Changed:** public/chartsync.js, public/chart.js (linked symbol, timeframe or one per pane, crosshair; symbol link to pop-outs), src/market/chartdrawings.js + chart_drawings table (drawings on the account), test/chartsync.test.js, e2e step; taken over from Codex (its run only wrote the brief)
- **Checks:** npm test pass, clean check, npm audit 0, page gate app/chart 390+1280 PASS, local e2e all pass incl. linked charts
- **Blockers:** none
- **Next action:** AIP-01: the AI picks honesty UI (not-advice line, track record with losses, methodology) on AI morning picks and AI portfolios

### 2026-12-07 00:17 UTC · Codex · CHART-01 · ready
- **Last SHA:** fde64cf
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take CHART-01 from ai/task-chart-01

### 2026-12-06 19:01 UTC · Claude · LADDER-01 · done
- **Last SHA:** 58b9eb9
- **Changed:** Price ladder on both Trade pages (public/pages/ladder.js): top of book for stocks with the feed named, the crypto book grouped per row, a click fills the ticket with a limit order (never sends), held still under the pointer; the desk quote returns bid and ask sizes; T-16 done. Also: the AI loop no longer asks Codex again where GitHub refused its PR (62dd105); DEV-CYD blocked on OWN-09
- **Checks:** npm test 794 pass; clean check; test/ladder.test.js 6; browser run Alpaca 1280 and paper 390/1280 (click fills Sell, Limit, price; no console errors); page gate app/trade: disclosures pass, new figures re-baselined; npm audit 0
- **Blockers:** none
- **Next action:** Take CHART-01 (linked symbol, timeframe and crosshair across chart layouts; drawings saved to the account), or the next ready row by priority

### 2026-12-06 18:45 UTC · Claude · DEV-CYD · blocked
- **Last SHA:** f1abf53
- **Changed:** Nothing new: part 3 (Flash a board, firmware registry) is on ai/task-device; set to blocked so the hourly loop stops claiming it
- **Checks:** —
- **Blockers:** OWN-09: the owner's bench test with the Flash page
- **Next action:** Owner: say when to merge ai/task-device (OWN-09); then Claude merges it, the owner runs docs/device/bench-test.md, and Claude starts OTA (part 6)

### 2026-12-06 17:54 UTC · Codex · DEV-CYD · ready
- **Last SHA:** 8c8853c
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take DEV-CYD from ai/task-device

### 2026-12-06 08:54 UTC · Codex · DEV-CYD · ready
- **Last SHA:** b95c6d5
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take DEV-CYD from ai/task-device

### 2026-12-06 01:02 UTC · Codex · DEV-CYD · ready
- **Last SHA:** 523dbef
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take DEV-CYD from ai/task-device

### 2026-12-05 19:16 UTC · Codex · DEV-CYD · ready
- **Last SHA:** 1b7b0dd
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take DEV-CYD from ai/task-device

### 2026-12-05 10:45 UTC · Codex · DEV-CYD · ready
- **Last SHA:** d18e4da
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take DEV-CYD from ai/task-device

### 2026-12-05 01:50 UTC · Codex · DEV-CYD · ready
- **Last SHA:** b1a9951
- **Changed:** see the commits (taken over from Claude)
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take DEV-CYD from ai/task-device

### 2026-12-04 23:51 UTC · Claude · DEV-CYD · paused
- **Last SHA:** 937673e
- **Changed:** Taken over from codex. On ai/task-device: merged main (src/ext/devices.js); part 3 Admin → Devices → Flash a board (Web Serial, vendored esptool-js 0.7.1, SHA-256 before writing and on the read-back, Recover) and the firmware registry src/ext/firmware.js (beta and stable, admins only, audited); the Device firmware workflow builds *-merged.bin
- **Checks:** npm test 800 pass; clean check; test/firmware.test.js 5 pass; page gate admin-devices and admin-users at 4 widths PASS; npm audit 0
- **Blockers:** none
- **Next action:** Owner: flash the board from Admin → Devices → Flash (docs/device/first-flash.md Option A) and run docs/device/bench-test.md; Claude then merges ai/task-device to main and starts OTA (part 6). Until then Claude takes LADDER-01

### 2026-12-04 19:07 UTC · Codex · DEV-CYD · ready
- **Last SHA:** 1409649
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take DEV-CYD from ai/task-device

### 2026-12-04 18:52 UTC · Claude · UX-02 · done
- **Last SHA:** c730aa0
- **Changed:** Accessibility pass: labels on the unlabelled inputs, select and textarea (Admin AI team, Business, Risk pages, Analytics); 24px+ tap targets on the ticker tape and the Direct deposit summary; page-gate baseline refreshed (admin-readme text reworded by the auto README)
- **Checks:** npm test 787 pass; clean check; full page gate 90 pages x 4 widths: only the admin-readme reworded text, then PASS; npm audit 0
- **Blockers:** none
- **Next action:** Take LADDER-01: a price ladder with click-to-ticket on the Trade page, paper first

### 2026-12-04 13:47 UTC · Claude · HOTKEY-01 · done
- **Last SHA:** 4fc99e9
- **Changed:** Trading hotkeys (public/pages/hotkeys.js): Buy, Sell, Cancel all, Close all; settings on #/active; off by default, paper first, real money only through the review and the server step-up; hint on both tickets; the Trade tools card no longer claims a ladder
- **Checks:** npm test 787 pass; clean check; npm audit 0; hotkeys.test.js 8; browser check (keys, refusals, Alt+B buy 2 MSFT, no fire while typing, confirmations); page gate re-baselined
- **Blockers:** none
- **Next action:** LADDER-01: a price ladder (top of book for stocks, depth for crypto) with click-to-trade on paper first

### 2026-12-04 09:43 UTC · Codex · UX-02 · ready
- **Last SHA:** b284432
- **Changed:** see the commits (taken over from Claude)
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take UX-02 from ai/task-ux-02

### 2026-12-04 02:07 UTC · Claude · UX-02 · active
- **Last SHA:** e7ea7ef
- **Changed:** Live-UI effects (public/fx.js): beam on the AI input, tickets, Place order and the landing CTA; price flash on real changes; ticker tape with live dot; count-up KPIs; skeletons; watchlist sparklines; top-right toasts; go-to in Ctrl+K; Calm mode now opt-in
- **Checks:** npm test 774 pass; clean check; e2e 444 checks pass; page gate (tape figures re-baselined, 2px phone overflow fixed); mock-Alpaca browser check
- **Blockers:** none
- **Next action:** Configurable trading hotkeys (T-16) on the paper account first, with step-up before live

### 2026-12-04 01:25 UTC · Claude · UX-02 · active
- **Last SHA:** f2e832c
- **Changed:** Side panel back to the plain list (owner request); Trade page: Max in the shares box, 25/50/75%, trade tools row
- **Checks:** npm test 773 pass; clean check; page gate trade/dashboard/orders (new chips re-baselined); mock-Alpaca browser check
- **Blockers:** none
- **Next action:** Configurable trading hotkeys (T-16) on the paper account first, with step-up before live

### 2026-12-04 01:19 UTC · Claude · UX-02 · active
- **Last SHA:** 689a91d
- **Changed:** Side panel in sections (Trade first with tools folded under it; Explore; Owner; Membership); Home ticket trade tools strip that follows the symbol
- **Checks:** npm test 769 pass; clean check; page gate dashboard/trade/orders 390+1280 PASS
- **Blockers:** none
- **Next action:** Configurable trading hotkeys (T-16) on the paper account first, with step-up before live

### 2026-12-04 01:07 UTC · Claude · UX-02 · active
- **Last SHA:** d96e6ed
- **Changed:** Ctrl+K command bar (buy 10 AAPL, sell $500 TSLA, sell all, chart/options/news, theme; arrow keys); Prices line names what really priced the holdings (sample prices never labelled live); practice Positions shows it; header account chip 44px on phones (CI mobile fix)
- **Checks:** npm test 772/772, clean check, page gate positions/dashboard, browser checks of the command bar, header tap targets 44px at 360/390
- **Blockers:** none
- **Next action:** Watch CI mobile on d96e6ed; then configurable trading hotkeys (registry T-16), paper first, step-up before live

### 2026-12-03 23:46 UTC · Claude · UX-02 · active
- **Last SHA:** d43dd5c
- **Changed:** Orders: key numbers first, Value column, status pills, each fill's real price source (new fills.price_source); fix: an empty chart keeps its canvas (CI end-to-end failed on Insights/Workspace since b8514d4)
- **Checks:** npm test 769/769, clean check, npm audit 0, page gate orders, browser check 390/1280; full e2e and mobile re-running locally
- **Blockers:** none
- **Next action:** Positions page on phones: key numbers first (value, day, total P/L) and each price's source and time, at 390 and 1280

### 2026-12-03 21:45 UTC · Claude · UX-02 · active
- **Last SHA:** 5302a8d
- **Changed:** Max fills buying power (margin note when it exceeds cash); 25/50/75% quick amounts; Trade tools card on both Trade pages
- **Checks:** npm test 768/768, clean check, page gate trade/dashboard, browser check 390/1280
- **Blockers:** none
- **Next action:** Orders page: open orders first with a cancel button and each fill's price source and time, at 390 and 1280. Codex: src/ modules moved, so merge main into ai/task-device and use npm run move paths

### 2026-12-03 21:39 UTC · Claude · UX-02 · active
- **Last SHA:** b3eb946
- **Changed:** Header mode label with no overlap 320-1440; Max in every dollar box; review shows costs and price source/time; Home tiles with a % chip; gain/loss chart colours by default; empty-chart note; Markets 'No price yet' plus a source/time line; loading pill fixed; src/ in domain folders (docs/CODE_STRUCTURE.md); pages.yml deploy paths fixed; gate baseline keeps unmeasured pages
- **Checks:** npm test 767/767, clean check, full e2e passed (after the moves), page gate markets/orders/dashboard/trade/positions 390-1440, homepage deploy green
- **Blockers:** none
- **Next action:** Orders page: open orders first with a cancel button and each fill's price source and time, at 390 and 1280. Codex: src/ modules moved, so merge main into ai/task-device and use npm run move paths

### 2026-12-03 21:32 UTC · Claude · UX-02 · active
- **Last SHA:** c92b31f
- **Changed:** Header mode label (Paper / Test money / Live, broker name) with no overlap at 320-1440; Max button in every dollar box (Home ticket, Trade page) fills cash minus a 0.5% buffer, or the position's value when selling; review dialog shows costs and the price source and time; Home tiles with a % chip; gain/loss chart colours by default; src/ split into domain folders (docs/CODE_STRUCTURE.md) with npm run move; pages.yml deploy paths fixed
- **Checks:** npm test 767/767, clean check, full e2e passed, page gate dashboard/trade/positions 390-1440
- **Blockers:** none
- **Next action:** Markets and Orders pages: key numbers first, source and time on prices, at 390 and 1280. Codex: src/ modules moved, so merge main into ai/task-device and use npm run move paths

### 2026-12-03 19:54 UTC · Claude · UX-02 · active
- **Last SHA:** be6e6f7
- **Changed:** Order review shows costs, fees and price source/time before Place order on both tickets (28856d7); price line on Positions (311cc08); no control under 24px on phones (a820f0e); e2e flows press Place order in the new dialog (be6e6f7)
- **Checks:** npm test 762/762, clean check, mobile e2e flows PASS, gate re-baselined (disclosure moves only); full e2e re-running after the dialog fix
- **Blockers:** none
- **Next action:** Confirm the full e2e (npm run e2e) is green on be6e6f7; then app/markets and app/orders: key numbers first, no inline one-off colours (replace style= colours with tokens).

### 2026-12-03 18:49 UTC · Claude · UX-02 · active
- **Last SHA:** 116048b
- **Changed:** Dashboard trust: the header mode button says Paper / Test money / Live (Live only for real money); Home positions show the price source and time (priceInfo from GET /api/account)
- **Checks:** npm test 760/760, clean check, gate PASS on app/dashboard, app/trade, app/positions, npm audit 0
- **Blockers:** none
- **Next action:** app/trade: show the estimated fees and costs inside the review-order confirmation before Place, with the price source and time; then app/positions the same price line as Home.

### 2026-12-03 18:13 UTC · Codex · DEV-CYD · ready
- **Last SHA:** f0f568e
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take DEV-CYD from ai/task-device

### 2026-12-03 17:52 UTC · Claude · UX-02 · active
- **Last SHA:** 71e76fc
- **Changed:** Step 1 of the owner's UX brief: one design system (src/core/design-tokens.js → theme.css, site.css; npm run tokens; test/design-tokens.test.js), one blue-teal brand, paper/live colours, DESIGN_SYSTEM.md; the home page on it (no duplicate top bar, filled primary CTA, 'Sample data' demo, full-width stat tiles, 44px phone tap targets) (taken over from Codex)
- **Checks:** npm test 758/758, clean check, page gate (axe 0 new; disclosures only moved), baseline re-written
- **Blockers:** none
- **Next action:** Page structure, next page: the app dashboard (app/dashboard) at 390 and 1280: key numbers first, data source and time on each price, paper/live label in the paper/live tokens; then app/trade (fees before confirm).

### 2026-12-03 17:23 UTC · Claude · TREND-02 · done
- **Last SHA:** 367fb1c
- **Changed:** Overnight session in the shared calendar (tradingSession), limit-only rule in placeOrder, session chip and note on the ticket, paper limit orders fill overnight; label-in-name fixes on the header figure and the chart Fib tool
- **Checks:** npm test pass; clean check; page gate PASS in test and staging modes (90 pages)
- **Blockers:** None
- **Next action:** UX-03 design system: one token set, applied to Home on mobile and desktop (owner request 2026-12-03)

### 2026-12-03 16:57 UTC · Claude · TREND-01 · done
- **Last SHA:** 058cb2c
- **Changed:** Per-agent permissions for MCP tokens (read, paper, live) in src/ai/mcp.js; checkboxes and a Permissions column on Agents & API; old tokens keep full access
- **Checks:** npm test 750 pass; clean check; browser at 1280 and 390
- **Blockers:** None
- **Next action:** TREND-02: an overnight-session label and a session-aware ticket (limit orders only, wider-spread note), with paper practice outside regular hours

### 2026-12-03 16:40 UTC · Claude · DEPS · done
- **Last SHA:** ee0b85b
- **Changed:** Maintenance never pauses trading and the top banner is gone (081e7da, owner request). Grok, ChatGPT and Claude web prompts updated, with RES-06 and RES-07 queued (00c7d35). Dependabot #81 (esbuild, axe-core, playwright), #82 (@anthropic-ai/sdk 1.14.0, which sends API version 2026-10-21; no Claude call sends sampling settings, documents in assistant turns or citations) and #83 (@simplewebauthn/server 14.1.0) merged into main.
- **Checks:** npm test 747 pass; clean check; npm audit 0; phone flows (add a passkey, sign in with it) pass
- **Blockers:** None. Owner: close PR #68 (superseded by FIX-02); PR #86 (a roadmap doc) is unreviewed
- **Next action:** TREND-01: a Brightolio MCP server for members' own AI agents, paper orders with approval

### 2026-12-03 13:53 UTC · Claude · ASSET-01 · done
- **Last SHA:** a9e81d0
- **Changed:** Asset and company profiles behind every ticker (owner priority): src/market/asset-profiles.js (46 seed profiles, six marked needsReview for the owner), GET /api/asset-profile/:sym, the drawer (pages/assetprofile.js) with the position and a 15% concentration warning, the About button on every ticker, the leveraged list and search. Also: ws security fix (bda0a4a), the gate fixes the futures calendar day, two date-dependent tests fixed. Trends note docs/research/tech-trends.md with TREND-01 and TREND-02 queued.
- **Checks:** npm test 742 pass; gate PASS in both modes; browser at 1280 and 390 (AAPL with position, TQQQ with risk banner, Esc returns focus); npm audit 0
- **Blockers:** None. The owner confirms the six needsReview profiles (docs/ASSET_PROFILES_FEATURE.md)
- **Next action:** TREND-01: a Brightolio MCP server for members' own AI agents, paper orders with approval

### 2026-12-02 16:10 UTC · Codex · UX-02 · ready
- **Last SHA:** 396da36
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take UX-02 from ai/task-ux-02

### 2026-12-01 19:22 UTC · Codex · UX-02 · ready
- **Last SHA:** f339b5f
- **Changed:** see the commits (taken over from Claude)
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take UX-02 from ai/task-ux-02

### 2026-12-01 02:11 UTC · Codex · DEV-CYD · ready
- **Last SHA:** 236534c
- **Changed:** see the commits (taken over from Claude)
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take DEV-CYD from ai/task-device

### 2026-11-30 23:53 UTC · Claude · UX-02 · active
- **Last SHA:** b7a2307
- **Changed:** Scheduled run: compact positions and orders cards on phones (about half the height), whole shares in orders. Release gates green on GitHub (run 46521303455).
- **Checks:** npm test 739 pass; gate on positions and orders PASS; all end-to-end checks passed
- **Blockers:** None. PR #68 is superseded by FIX-02 (owner to close)
- **Next action:** UX-02 on Markets and Watchlists at 390 and 1280; then open the next work as an ai/task-<id> pull request now that the gates pass on GitHub

### 2026-11-30 22:13 UTC · Claude · UX-02 · active
- **Last SHA:** ed222ed
- **Changed:** Release gates green on GitHub for the first time in the last 100 runs (run 46521303455, ai/task-device 4d6609b): end-to-end, the page gate and the production-mode page gate all PASS. Fixed on the way: the options e2e step (BUG-005 review, mock expiry), the gate sealed from SEC and from developer keys, session IPs as live data, and the production-mode gate's http://localhost start (GATE_STAGING=1 only).
- **Checks:** release-gates.yml success on GitHub; npm test 0 fail; both gate modes PASS here
- **Blockers:** None. Watch: Admin → Upgrades at 768 px once rendered nearly empty in a production-mode run here (passed twice on rerun), so possibly a slow-load flake
- **Next action:** UX-02 on Positions and Orders at 390; task branches can merge by themselves again, so new work can go through ai/task-<id> pull requests

### 2026-11-30 20:47 UTC · Claude · UX-02 · active
- **Last SHA:** 54beef8
- **Changed:** Scheduled run: Trade's account box fits at 1280 and 1024 (figures scale, no break inside a number), whole shares without decimals. PR #68 is superseded by FIX-02 on main (left for the owner to close).
- **Checks:** npm test 739 pass; gate on trade, dashboard, positions PASS
- **Blockers:** None
- **Next action:** Read the release-gates result for ai/task-device d32b34c (the first GitHub run with the gate sealed from SEC); then UX-02 on Positions and Orders at 390

### 2026-11-30 20:42 UTC · Claude · UX-02 · active
- **Last SHA:** 2dfae25
- **Changed:** Steps 2 to 4 and the owner's header request: dark-mode contrast checked by the gate on every push; tap targets; Home key numbers first; the header shows the total value (holdings and cash) of the account in view, all accounts or a group, chosen in its menu; Plans & billing in the main menu; Workspace a tab of Chart, Weekly brief a tab of Performance. GIVE-01 (Daffy) also on main. The page gate is sealed from SEC (it failed on GitHub with live data).
- **Checks:** npm test 739 pass; full gate PASS in light and dark; all end-to-end checks passed
- **Blockers:** None
- **Next action:** Watch the next task-branch run of release-gates.yml: with the gate sealed from SEC it should pass on GitHub; if it still differs, read the printed excerpt. Then UX-02 on Trade at 390 and 1280.

### 2026-11-30 20:42 UTC · Claude · DEV-CYD · active
- **Last SHA:** d32b34c
- **Changed:** Firmware 0.2.1: the home screen shows the owner's Daffy fund (available to give) when the server sends it; /device/v1/home adds giving only for an admin's device, read only. Main merged into ai/task-device; the gate baseline re-measured for the admin pages with the Devices tab.
- **Checks:** npm test 747 pass on the branch; Unity logic tests pass; gate on the admin pages PASS
- **Blockers:** Testing on the owner's board needs the board
- **Next action:** Flash 0.2.1 on the owner's board (docs/device/first-flash.md), then build the Admin → Devices flashing tool (Web Serial, esptool-js, the images and SHA-256 sums from the Device firmware workflow)

### 2026-11-30 18:19 UTC · Claude · UX-02 · active
- **Last SHA:** 49e294b
- **Changed:** Step 1 (contrast): axe colour-contrast over every page in both themes (the gate checks light only): 19 failures fixed with solid-fill tokens --gr-fill/--rd-fill for Buy and Danger buttons and theme-aware colours for tags, counters and chips. Positions: the Qty column is back, CSS sort arrows, phone labels kept after a redraw. The end-to-end gate is green again (options step confirms the BUG-005 order review and pins the clock before the mock's expiry).
- **Checks:** npm test 726 pass; the 10 affected pages pass the contrast rule in light and dark; gate PASS on dashboard, trade, start, calendar, options, settings (positions re-measured on purpose); all end-to-end checks passed
- **Blockers:** None
- **Next action:** UX-02 step 2: add the dark theme to the page gate's accessibility run (test/layout/run.mjs, so dark-mode contrast is checked on every push), then refresh Home first: key numbers above the fold at 1280, stacked at 390, gate at both

### 2026-11-30 18:19 UTC · Claude · DEV-CYD · active
- **Last SHA:** c87ab37
- **Changed:** Firmware 0.2.0 on ai/task-device: Wi-Fi and USB-serial setup (wifi, token, server https only, show, forget, test), HTTPS verified against pinned roots (include/roots.h: ISRG X1/X2, USERTrust RSA/ECC, from tools/make_roots.sh, no insecure mode), home (paper value, cash, 5 prices), Buy 1 share with a confirm screen; Admin → Devices (a device key shown once, list, revoke). Main merged in twice (changelog and registry-summary conflicts only; public/app.js gains one Admin tab and one lazy route).
- **Checks:** npm test 733 pass, clean check; Unity logic tests run here with g++ and in the Device firmware workflow; both boards build on GitHub (run 46469569159 success); Admin → Devices browser check at 1280 and 390
- **Blockers:** None for the code. Testing on the owner's board needs the board (owner).
- **Next action:** Flash 0.2.0 on the owner's board (docs/device/first-flash.md), then build the Admin → Devices flashing tool: Web Serial with esptool-js, the firmware images and SHA-256 sums from the Device firmware workflow artifact, and the serial setup typed from the page

### 2026-11-30 14:09 UTC · Claude · SECT-01 · done
- **Last SHA:** b471855
- **Changed:** Sectors in detail on #/markets (each sector's fund and six largest companies), placed last; no symbol twice on the page (test); registry M-14
- **Checks:** npm test 715 pass; clean-check; gate #/markets PASS after a noted re-measure; sweep clean; desktop screenshot checked
- **Blockers:** none
- **Next action:** UX-02: start the design refresh with Market Overview and Home (contrast and spacing tokens in light and dark, one purpose per page, the key numbers above the fold on desktop, stacked on phones)

### 2026-11-30 14:06 UTC · Claude · LETF-01 · done
- **Last SHA:** 51d6827
- **Changed:** src/trading/leveraged.js, /api/market/overview/leveraged, the section on #/markets (21 funds by type, multiple, index, each price's source and time, a risk note); registry M-13
- **Checks:** npm test pass; clean-check; gate #/markets PASS after a noted re-measure; sweep clean; phone screenshot checked
- **Blockers:** none
- **Next action:** SECT-01 is pushed with it; then UX-02 page by page

### 2026-11-30 13:49 UTC · Claude · DEV-CYD · active
- **Last SHA:** fc240a6
- **Changed:** No new device code this run: B-04 fixed so the loop and the board use ai/task-device for this row (a Codex run had made ai/task-dev-cyd from main with only a brief; left in place, not used)
- **Checks:** Branch ai/task-device unchanged since fc240a6: 709 pass there, the touch-test firmware builds on GitHub (run 46342558650)
- **Blockers:** none; the owner's bench test is still to come
- **Next action:** Add the root-certificate bundle to the firmware build (verified HTTPS to app.brightolio.com, no insecure mode), then the device screens: home (paper value), the watchlist, Buy 1 share with its confirm, over /device/v1

### 2026-11-30 13:46 UTC · Claude · VAL-02 · done
- **Last SHA:** b9f736b
- **Changed:** src/market/portfolio-fundamentals.js, /api/portfolio/fundamentals, the card at the end of #/riskview; registry P-17
- **Checks:** npm test pass; clean-check; gate and sweep on #/riskview pass; the card wasn't seen rendered (no SEC access on the test server)
- **Blockers:** Dividend yield not covered yet; exact S&P weights need a license (OWN-06)
- **Next action:** Look at the card on the live site once deployed; then the dividend yield column, or the next equity row (FUND-01 DCF, CHART-01)

### 2026-11-30 11:39 UTC · Codex · DEV-CYD · ready
- **Last SHA:** fe37f69
- **Changed:** see the commits (taken over from Claude)
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take DEV-CYD from ai/task-dev-cyd

### 2026-11-30 03:44 UTC · Claude · QA-03 · done
- **Last SHA:** 7750f37
- **Changed:** A click-through of all 137 routes at 1280 and 390 px (scratchpad, local test server with the mock broker): fixed chart Replay on a short history (it threw), the tax-lot comparison without a symbol, and the AI scenario example 'Inflation comes in hot' (422 without an AI); empty events are asked for (taken over from Codex)
- **Checks:** npm test 706 pass; clean-check; re-runs of the fixed pages clean; no uncaught errors left at either width
- **Blockers:** none; the remaining 400s are the server's validation of empty forms, and two sources the test server can't reach
- **Next action:** VAL-02: the portfolio fundamentals view (weighted P/E, earnings growth, dividend yield, sector mix vs the S&P 500)

### 2026-11-30 02:52 UTC · Claude · DEV-CYD · active
- **Last SHA:** fc240a6
- **Changed:** Branch ai/task-device: step 2 the touch test (raw and calibrated coordinates, a crosshair) with a 4-point calibration saved on the board; the app's pure logic (money text, a 5-symbol watchlist, the paper buy that needs a confirm screen); device routes src/devices.js (a revocable token per device stored as a hash, register, home, a confirmed paper buy of 1 share through placeOrder and src/trading/risk.js, rate limits, audit); docs/device/first-flash.md; the phone check in bench-test.md; registry AP-13. server.js and src/core/db.js are shared with main: two small additions, no Brightolio change pending in them
- **Checks:** npm test 709 pass on the branch; clean-check; Device firmware build green for the touch test (run 46342558650) after fixing an Arduino macro clash (DEFAULT) that broke run 46341904153
- **Blockers:** none for code; the board itself needs the owner's bench test (flashing from Android is not proven for the CH340, see bench-test step 0)
- **Next action:** The minimum app screens on the device (home with the paper value, the watchlist, Buy 1 share and confirm) talking to /device/v1 over Wi-Fi; then Admin → Devices → Flash

### 2026-11-30 02:13 UTC · Claude · DEV-CYD · active
- **Last SHA:** d7abe15
- **Changed:** Branch ai/task-device: docs/device/board-research.md (chip, flash, CH340, pins, both display revisions, LovyanGFX chosen, factory restore, sources); device/esp32-cyd blink test (RGB LED, backlight, eight named colour bars, serial log of chip, flash, MAC and pins at 115200), cyd and cyd2usb builds; docs/device/bench-test.md; .github/workflows/device-build.yml; test/device-board.test.js; the clean check keeps device/ (scripts/clean-check.mjs is shared with main; no Brightolio change touches it)
- **Checks:** npm test 706 pass on the branch; clean-check clean; the Device firmware workflow built both images and ran the logic tests on GitHub (run 46339219157, artifact brightolio-cyd-firmware with SHA256SUMS); not yet run on the board
- **Blockers:** PlatformIO can't download its toolchain in this container (the registry host is refused), so builds run on GitHub
- **Next action:** Owner: bench test steps 1 and 2 with the cyd build from the artifact; Claude: step 2 of the firmware, the touch test with calibration

### 2026-11-30 01:59 UTC · Claude · UX-01 · done
- **Last SHA:** 5f5ebc3
- **Changed:** #/categories (companies by sector, every large company now in its sector); the pre-buy card shows the category and why it moved today; #/earn (How to earn) in the main menu; phone layouts checked by screenshot
- **Checks:** npm test 704 pass 0 fail 0 cancelled; clean-check; gate Home, trade, positions, categories PASS after a noted re-measure; error sweep clean at 390 px
- **Blockers:** none
- **Next action:** AITOOLS-01: rank the new AI tools by user value in docs/research/ai-tools.md and build the first

### 2026-11-30 01:27 UTC · Codex · QA-03 · ready
- **Last SHA:** ea6c297
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take QA-03 from ai/task-qa-03

### 2026-11-30 00:00 UTC · Claude · MOVE-01 · done
- **Last SHA:** 774a0cf
- **Changed:** src/market/index-movers.js + GET /api/market/why: the large companies whose market value changed most today with their news; the card on #/markets; the trade pages get safeUrl and evidenceHtml; registry N-16. Also ASK-01 follow-up (empty sync changes nothing; the workflow now works end to end)
- **Checks:** npm test 698 pass; clean-check; gate #/markets PASS after a noted re-measure; error sweep clean
- **Blockers:** Exact index points need licensed weights (OWN-06); the card says it shows market-value changes
- **Next action:** UX-01: the company overview before every buy (with why the stock moved today) and company categories, then the small-phone layout

### 2026-11-29 23:44 UTC · Claude · PNL-02 · done
- **Last SHA:** 4a31442
- **Changed:** src/wealth/pnlwhy.js holdingLines (each holding: market, sector, or its own news; 'not known' when none), news for every holding plus market headlines, given to the AI too; Home shows them folded; registry A-03
- **Checks:** npm test 694 pass; clean-check; gate Home PASS after a noted re-measure (new figures only)
- **Blockers:** none
- **Next action:** MOVE-01: why a stock or index moved, from the companies that drove the index move (weight × return) and their news

### 2026-11-29 19:16 UTC · Codex · QA-03 · ready
- **Last SHA:** 4497ef4
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take QA-03 from ai/task-qa-03

### 2026-11-29 18:55 UTC · Claude · PAPER-02 · done
- **Last SHA:** 2066092
- **Changed:** Free plan on paper: strategy optimizer (credits), AI morning picks, AI intraday, automatic AI-signal trades; growth.js forms for everyone with real accounts labelled; the plan comparison updated; DECISIONS.md PAPER-02
- **Checks:** npm test 692 pass 0 fail 0 cancelled; clean-check; gate signals, bots, funding, pricing, home PASS; test/paper-for-all.test.js with a real free member
- **Blockers:** none
- **Next action:** PNL-02: the Home AI analysis box cites each holding's news or the market factor behind today's P&L (builds on src/wealth/pnlwhy.js)

### 2026-11-29 18:36 UTC · Claude · README-02 · done
- **Last SHA:** b492c1f
- **Changed:** src/admin/readme-auto.js boardSections (Active work; Admin setup ranked by OWNER_RANK), merged after the checklist at every read and start; owner.js marks them data-no-fig; batch7 test expects the new order
- **Checks:** npm test 690 pass 0 fail 0 cancelled; clean-check; gate Admin → README PASS after a noted re-measure
- **Blockers:** none
- **Next action:** PAPER-02: a test that signs up a free member and starts every advanced algorithm and AI strategy on paper; fix any that refuse

### 2026-11-29 18:22 UTC · Claude · ASK-01 · done
- **Last SHA:** c420541
- **Changed:** Admin → AI team → Ask AI; src/ai/ai-requests.js + src/ai/ai-requests-file.js; ai/requests.md; .github/workflows/ai-requests.yml + scripts/ai-requests.mjs (hourly, CRON_SECRET, statuses back to Admin); AGENTS.md step 1 and the web prompts read ai/requests.md; registry SEC-19
- **Checks:** npm test 687 pass; clean-check; gate admin-agents PASS; error sweep clean; YAML parse and bash -n on the workflow (no actionlint here). GitHub push protection caught a fake Stripe-style key in a test; replaced with a neutral string before it was pushed
- **Blockers:** The workflow needs CRON_SECRET in the repository secrets (it is already used by other workflows)
- **Next action:** README-02: the private README's Active work section and the ranked Admin setup list, built from the board

### 2026-11-29 18:22 UTC · Claude · ALP-02 · done
- **Last SHA:** 172679b
- **Changed:** public/alpaca-ui.js (mark, yellow Alpaca button, Contact Alpaca to alpaca.markets/support); used on #/brokers, Settings and the review notice
- **Checks:** npm test pass; gate #/accounts PASS; error sweep #/brokers and #/account clean; screenshot checked
- **Blockers:** none
- **Next action:** ASK-01

### 2026-11-29 18:04 UTC · Claude · SWEEP-01 · done
- **Last SHA:** 130c540
- **Changed:** Page gate on all 90 pages x 4 widths (passes; real-calendar dates no longer read as figures, six baselines re-measured); an error sweep of all 135 routes at 1280 and 390 px (uncaught, console, failed API calls, server log): one bug, #/strategy without an id, fixed
- **Checks:** npm test 681 pass; clean-check; gate all pages PASS after the re-measure; sweep 135/135 clean at both widths
- **Blockers:** none
- **Next action:** ALP-02: one Alpaca connect flow and the Contact Alpaca button

### 2026-11-29 17:44 UTC · Claude · FIX-04 · done
- **Last SHA:** 9f83422
- **Changed:** tileName() in public/pages/trading.js: the symbol once when there is no separate name; #/markets baseline re-measured
- **Checks:** npm test 680 pass; clean-check; gate trade+markets PASS
- **Blockers:** none
- **Next action:** SWEEP-01: console and server errors on every page

### 2026-11-29 13:49 UTC · Claude · DATA-01 · done
- **Last SHA:** e5771d1
- **Changed:** public/fresh.js (freshBadge: Real-time, Delayed up to 15 min, End of day, closed, simulated, with the source; unknown reads as delayed); used on #/trade (ticket, market tiles, legend), charts (daily/weekly End of day; intraday Delayed up to 15 min, the conservative choice), scanner results, the stock page and the risk page; registry T-01 and SEC-16 updated (still partial: license OWN-06) (taken over from Codex)
- **Checks:** npm test 679 pass 0 fail; clean-check clean; page gate trade/chart/scanner/stock/risk PASS
- **Blockers:** none
- **Next action:** CHART-01: linked symbol, timeframe and crosshair across the 2- and 4-chart layouts, and drawings saved to the account (first ready row by priority)

### 2026-11-29 10:27 UTC · Codex · DATA-01 · ready
- **Last SHA:** 3a2d4d1
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** Codex can only be asked on a pull request, and GitHub refused to open one (OWN-08)
- **Next action:** Claude or Grok: take DATA-01 from ai/task-data-01

### 2026-11-29 06:22 UTC · Claude · FIX-03 · done
- **Last SHA:** 9c21a8e
- **Changed:** public/pages/clock.js data-no-fig on the date picker; test/layout/run.mjs skips Nd Nh countdowns; app/trade baseline re-measured
- **Checks:** npm test pass; clean-check clean; gate.sh app/trade PASS with the browser pinned to 2026-11-16 and 2026-12-03
- **Blockers:** none
- **Next action:** DATA-01: label every delayed or end-of-day figure with its source from one helper (first ready row by priority)

### 2026-11-29 06:15 UTC · Claude · REV-02B · done
- **Last SHA:** 1cb06d7
- **Changed:** Taken over from Codex. FIX-02 first (ai-loop.yml read every run as failed: joined step outcomes never equal success; ported from PR #68, plus blocked-on-publish and a failing run when the hand-off can't be saved). BUG-003/004/005 fixed with tests (margin room inside the fill transaction, early P/L refresh charged only after success, options orders through the app's order review). REV-02B: test/paid-controls-server.test.js maps all 20 paid labels to their server check; Pro stat-arb baskets raised to free's 30; labels added for scheduled orders, the trading PIN and the second webhook. (taken over from Codex)
- **Checks:** npm test 675 pass 0 fail 0 todo; clean-check clean; page gate on dashboard/trade/schedule/settings/signals: no disclosure moved; #/trade figures fail on unchanged code too (FIX-03); actionlint not run (download refused), YAML parse and bash -n instead
- **Blockers:** none. The Admin route counts are private, so the busiest pages were chosen by hand. PR #68's fixes are on main; the owner may close it.
- **Next action:** FIX-03: make the #/trade figures check independent of today's date (date-picker days and the countdown)

### 2026-11-29 01:19 UTC · Codex · REV-02B · ready
- **Last SHA:** 2d97493
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** the run failed (run 46210587885)
- **Next action:** Any assistant: take REV-02B again from ai/task-rev-02b

### 2026-11-28 23:46 UTC · Claude · JRN-01 · done
- **Last SHA:** 273342c
- **Changed:** src/wealth/insights.js (mood and plan per journal note, P/L by hour opened, weekdays in calendar order, by mood), src/core/db.js migrations, public/pages/analytics.js (By hour card after the what-if chart, mood menu and plan field, By mood table, private note), Yiddish, test/journal.test.js, registry J-04 and J-08 done
- **Checks:** npm test 667 pass, clean-check clean, page gate app/insights PASS (the By hour table first pushed the what-if disclosure 148px down at 390px, so it moved to its own card below it)
- **Blockers:** none
- **Next action:** Take the next ready row by priority (FEAT-03 congressional trades, or DATA-01)

### 2026-11-28 20:08 UTC · Codex · REV-02B · ready
- **Last SHA:** 75f3dd5
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** the run failed (run 46184725405)
- **Next action:** Any assistant: take REV-02B again from ai/task-rev-02b

### 2026-11-28 18:42 UTC · Claude · ALERT-01 · done
- **Last SHA:** 3744008
- **Changed:** src/market/event-alerts.js (news once per headline, volume spike once a day in session, opt-out), a 10-minute job, /api/event-alerts, the card on #/schedule, Yiddish; registry AL-05, N-13, AL-02 done
- **Checks:** npm test 665 pass; clean check; page gate on #/schedule
- **Blockers:** none for code; OWN-08 still keeps Codex's loop runs empty
- **Next action:** Claude: FEAT-03 (congressional trades, I-03) or JRN-01. Grok: RES-04 or RES-05.

### 2026-11-28 13:43 UTC · Claude · FIX-01 · done
- **Last SHA:** fa4f6d1
- **Changed:** test/layout/run.mjs (closed details count as shown), public/site.css (FAQ fade-in respects reduced motion), pages rebuilt (taken over from Codex)
- **Checks:** homepage gate 3 passes in a row; npm test; clean check
- **Blockers:** Codex can't work loop tasks until OWN-08: its runs leave only the brief and hand the row back
- **Next action:** Claude: FEAT-03 (congressional trades) or ALERT-01. Grok: RES-04 (price ladder review) or RES-05 (data licensing).

### 2026-11-28 11:50 UTC · Codex · FIX-01 · ready
- **Last SHA:** 7b79368
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** the run failed (run 46141697304)
- **Next action:** Any assistant: take FIX-01 again from ai/task-fix-01

### 2026-11-28 02:43 UTC · Codex · FIX-01 · ready
- **Last SHA:** babd1da
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** the run failed (run 46099404941)
- **Next action:** Any assistant: take FIX-01 again from ai/task-fix-01

### 2026-11-27 23:48 UTC · Claude · FEAT-02 · done
- **Last SHA:** 53a385b
- **Changed:** src/market/insiders.js (Form 4 parsing, per-stock view, 30-minute EDGAR job into insider_tx, cluster filter), /api/insiders, #/insiders page, guide text, a link from the stock page, Yiddish; registry S-11 and I-04 done
- **Checks:** npm test 662 pass; clean check; README check; page gate on Research and the stock analyzer
- **Blockers:** none for code; OWN-08 still limits the AI loop
- **Next action:** Claude: FEAT-03 (congressional trades, I-03) or ALERT-01; Codex: FIX-01. Follow-up: insider alerts on watched symbols (AL-07).

### 2026-11-27 19:59 UTC · Codex · FIX-01 · ready
- **Last SHA:** 91632b6
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** the run failed (run 46060401500)
- **Next action:** Any assistant: take FIX-01 again from ai/task-fix-01

### 2026-11-27 18:47 UTC · Claude · SCAN-01 · done
- **Last SHA:** 8cb96bf
- **Changed:** src/market/extscan.js, GET /api/scanners/extended, the premarket and after-hours card at the end of #/scanner, Yiddish, registry S-02 and S-03 done
- **Checks:** npm test 659 pass; clean check; page gate on #/scanner passes and its screenshot shows the card
- **Blockers:** none for code; OWN-08 (Actions may not open pull requests) still limits the AI loop
- **Next action:** Claude: FEAT-02 (insider Form 4 tracker, from docs/research/insider-congressional.md). Codex: FIX-01.

### 2026-11-27 15:37 UTC · Claude · AI-04B · done
- **Last SHA:** 2952f95
- **Changed:** LOOP-01 (no owner gate, Owner later, Unfinished tasks overview, batch pull requests, the loop merges without a pull request when GitHub refuses one), PRICE-01 (Admin → Prices with currency and effective date, Stripe live switch off, no price in the code), AI-04B (evidence on picks, signals, options AI). Choices: the app's plan names stay; the live-trading and email/text guards are the existing member opt-in and provider keys; tests enter prices through setPrice (taken over from Codex)
- **Checks:** npm test 656 pass; clean check; actionlint on ai-loop, release-gates, batch-close; page gate re-measured on the six pages with prices
- **Blockers:** single blocker: GitHub → Settings → Actions → General → Workflow permissions ('Read and write' and 'Allow GitHub Actions to create and approve pull requests'). The proxy refuses that API path and the workflows' token can never get the administration permission. Until then the loop merges task branches without a pull request, and Codex via @codex can't be asked. Also by GitHub's rule the built-in token can't push workflow files.
- **Next action:** Claude: SCAN-01 (premarket and after-hours scanners). Codex: FIX-01, or batch the open task branches (AGENTS.md).

### 2026-11-27 13:46 UTC · Claude · REV-03 · done
- **Last SHA:** 0d0c595
- **Changed:** src/billing/trial-notice.js (in-app notice 3 days and 1 day before, opt-in emails once per stage), /me fields, Plans & billing opt-in, the trial banner; also the AI loop PR fix (5129ce3)
- **Checks:** npm test 649 pass; clean check; page gate on Plans & billing and Home
- **Blockers:** OWN-08 (Actions may not open pull requests) blocks the AI loop's task runs
- **Next action:** Claude: SCAN-01 (premarket and after-hours scanners). Codex: AI-04B once OWN-08 is done.

### 2026-11-27 10:56 UTC · Codex · AI-04B · ready
- **Last SHA:** acaa5f6
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** the run failed (run 45986190634)
- **Next action:** Any assistant: take AI-04B again from ai/task-ai-04b

### 2026-11-27 02:13 UTC · Codex · AI-04B · ready
- **Last SHA:** 6094daa
- **Changed:** see the commits
- **Checks:** see the run
- **Blockers:** the run failed (run 45926986309)
- **Next action:** Any assistant: take AI-04B again from ai/task-ai-04b

### 2026-11-27 00:31 UTC · Claude · APP-02 · done
- **Last SHA:** 447c3c1
- **Changed:** Web Push (src/messaging/webpush.js), Settings → Notifications, offline app page and watchlists (public/sw.js), install guide for iPhone, Windows and Mac; also AI-04: the evidence line on AI answers (src/ai/ai-evidence.js); test databases now deleted after each run
- **Checks:** npm test 646 pass; clean check; registry and status checks; page gate on Settings, the Apps page and Plans & billing; the full e2e run was still going at hand-off
- **Blockers:** none for code; owner items OWN-04, OWN-06, OWN-07
- **Next action:** Codex: AI-04B (the evidence line on picks, signals and the options strategist); Claude: DATA-01 or CHART-01 next.

### 2026-11-27 00:06 UTC · Claude · MP-01 · done
- **Last SHA:** 87d4ea8
- **Changed:** docs/research/master-plan.md; docs/MASTER_ROADMAP.md, FEATURE_REGISTRY.md (287 rows, coverage test), SYSTEM_ARCHITECTURE.md, SECURITY_REQUIREMENTS.md; growth-plan.md Revenue; price ladder (Pro 14.99, Elite 39.99, Ultimate 89.99, Institutional from 499) with the checkout price guard; legal gates in Admin → Security (all off); the queue by phases with a later state
- **Checks:** npm test 638 pass; clean check; secrets scan; readme check; registry --check; page gate on the changed pages
- **Blockers:** OWN-04 legal sign-off, OWN-06 data licenses, OWN-07 approve the prices before Stripe goes live
- **Next action:** Claude: APP-02, the installable app with push and offline watchlists (registry AP-02..04, AL-12).

### 2026-11-26 22:13 UTC · Grok · RES-03 · done
- **Last SHA:** a545db7
- **Changed:** docs/research/insider-congressional.md — Form 4 + STOCK Act sources, competitor snapshot (OpenInsider, Capitol Trades, Quiver, Unusual Whales), product recommendations, FEAT-02 and FEAT-03 queue rows. Board updated.
- **Checks:** Research only; public sources (SEC EDGAR, House/Senate PTR paths, competitor pages Oct–Nov 2026). Pushed to main (docs/ only).
- **Blockers:** none
- **Next action:** Claude: finish MP-01 then REV-01. Codex: finish REV-02 (PR #60) and AIP-01. Either may claim FEAT-02 (insider) or FEAT-03 (Congress) from the research note. Owner: merge PR #65 (mobile→desktop) when green.

### 2026-11-26 19:37 UTC · Claude · QA-02 · done
- **Last SHA:** 1ae64f7
- **Changed:** the page gate's baseline after review (DECISIONS.md QA2-1 to QA2-5), the gate stable from day to day, Retirement accessibility, reduced motion on the homepage tabs, live numbers excluded
- **Checks:** the full page gate passes on main (89 pages × 4 widths); npm test; the clean check
- **Blockers:** none
- **Next action:** Claude: REV-01's price step (Hybrid prices and the checkout guard). PR #60 merges itself once its gates pass.

### 2026-11-26 18:53 UTC · Claude · TEAM-03 · done
- **Last SHA:** 17aa6f7
- **Changed:** the chain (scripts/ai-loop.mjs chain/owner/addrow), Grok code mode, ai-loop.yml rewritten, release-gates squash auto-merge with owner-approved paths, Admin chain view, AGENTS.md
- **Checks:** npm test 627 pass; actionlint clean
- **Blockers:** the automatic runs need CLAUDE_CODE_OAUTH_TOKEN, CODEX_GITHUB=1 and a Codex environment (OWN-05)
- **Next action:** Claude: finish QA-02 (baseline verification), then REV-01's price step.

### 2026-11-26 18:53 UTC · Claude · SEC-01 · done
- **Last SHA:** 17aa6f7
- **Changed:** src/core/mfa-policy.js, Admin → Security, the member banner and set-up redirect, recovery codes; test/mfa-policy.test.js
- **Checks:** npm test 627 pass (3 known TODO); clean check
- **Blockers:** none
- **Next action:** Owner: try Admin → Security (off by default). Claude: TEAM-03 next.

### 2026-11-26 16:32 UTC · Claude · SMOKE-01 · done
- **Last SHA:** 9f8cad0
- **Changed:** nothing in the app; an end-to-end test of the AI hand-off inbox, the path Grok's results take (form, ai-inbox.yml, the board) (from issue #61)
- **Checks:** this issue is the test: the workflow checks it, commits it and closes the issue
- **Blockers:** none
- **Next action:** Grok: paste ai/prompts/grok.md into grok.com and send the result through this form

### 2026-11-26 16:08 UTC · Claude · TEAM-02 · done
- **Last SHA:** 980b657
- **Changed:** ai-loop.yml (Codex through @codex, codex-verdict), ai-inbox.yml with the ai-handoff issue form and scripts/ai-inbox.mjs, prompts and AGENTS.md (Without paid keys), the clean check keeps ai/, tests; REV-02 started for Codex on PR #60
- **Checks:** npm test 610 (3 known TODO); clean check and actionlint pass
- **Blockers:** Codex answers @codex only once it is connected to this repo (OWN-05); the comment on PR #60 was posted from the owner's account
- **Next action:** Codex: REV-02 on PR #60. Claude: review PR #60 when Codex pushes, then take REV-01. Grok: paste ai/prompts/grok.md into grok.com for the next research row.

### 2026-11-26 15:41 UTC · Claude · TEAM-01 · done
- **Last SHA:** cd63970
- **Changed:** AGENTS.md, CLAUDE.md, AI_HANDOFF.md, ai/status.json and ai/prompts/, scripts/ai-status.mjs, ai-loop.mjs and ai-grok.mjs, src/ai/ai-loop.js, Grok in src/ai/llm.js, Admin AI team Work status, ai-loop.yml, ai-status.yml, the review gate in release-gates.yml, tests
- **Checks:** npm test 606 (3 known TODO); actionlint clean
- **Blockers:** none; automatic runs need the owner's keys and caps (OWN-05)
- **Next action:** Claude: take REV-01 (Plans and billing with credits). Codex: take REV-02. Grok: idle; RES-01 and RES-02 are done.

### 2026-11-26 15:37 UTC · Grok · RES-02 · done
- **Last SHA:** 144eb75 (research) / 3b3cf0a (.env.example)
- **Changed:** docs/research/ai-picks-review.md — honesty review of AI morning picks (NOT_ADVICE, loss-inclusive record, paper-first, real-money gates). Recommendations: always-visible not-advice, track-record strip, methodology blurb. Also documented XAI_API_KEY / AI providers in .env.example.
- **Checks:** Research + docs only. Grok provider already present in src/ai/llm.js.
- **Blockers:** none. Owner still needs OWN-05 (XAI_API_KEY + raise Grok monthly cap) for live Grok use.
- **Next action:** Claude: finish TEAM-01, then use RES-01 pricing note for REV-01 and RES-02 findings for any AI-picks UI polish. Codex: take REV-02.

### 2026-11-26 15:33 UTC · Grok · RES-01 · done
- **Last SHA:** 3c8ebaf
- **Changed:** Added docs/research/pricing.md — competitor prices (TradingView, Schwab/thinkorswim, IBKR, eToro, Robinhood Gold) with dates/links + three Brightolio pricing options (Accessible premium, Software ladder, Hybrid recommended) and trade-offs.
- **Checks:** Research only; no code. Public sources only.
- **Blockers:** none.
- **Next action:** Claude: finish TEAM-01, then use the pricing note when implementing REV-01 (plans + AI credits). Codex: take REV-02. Grok next: RES-02 when free.

### 2026-11-26 14:05 UTC · Claude · TEAM-01 · active
- **Last SHA:** 84a43b1
- **Changed:** the three-assistant board (this file), scripts/ai-status.mjs, ai/status.json.
- **Checks:** npm test (to be run before the push).
- **Blockers:** none.
- **Next action:** Claude: finish TEAM-01 (prompts, Grok provider, Admin work status, ai-loop.yml).

### 2026-11-26 13:55 UTC · Claude · OPS-01 · done
- **Last SHA:** a00ae2e
- **Changed:** render.yaml and src/render-redirect.js deleted, with their tests, after dns-cutover.yml confirmed that app.brightolio.com answers straight from the Oracle server (issue #55 closed).
- **Checks:** npm test 590 pass (3 known TODO reviews).
- **Blockers:** none.
- **Next action:** Codex: push PERF-01.

### 2026-11-26 14:10 UTC · Codex · PERF-01 · done
- **Last SHA:** 5c80fec
- **Changed:** stock cards precomputed for four starter symbols and shared across workers (server.js, src/market/stock.js, src/core/memo.js, test/stock-routes.test.js). Board updated by Claude from the commit, because the push did not update it.
- **Checks:** npm test passes on main after the rebase (run by Claude).
- **Blockers:** none.
- **Next action:** Codex: take REV-02.

## Checkpoint fields

Use these each time you hand off: UTC time · assistant · task · state in the heading, then Last SHA, Changed, Checks, Blockers and Next action.
