# The 59-feature list, checked against the app (2026-12-21)

The owner sent a list of 59 features. Each one was looked up in docs/FEATURE_REGISTRY.md and searched for in the code. **Built** means the feature is there. **Part** means a piece is missing (named). **Missing** means no code was found. This was a code and registry check, not a click-through of all 59 screens.

| # | Feature | State | What is there, and what is missing | Row |
| --- | --- | --- | --- | --- |
| 1 | Visual risk preview before each order | Built now | public/riskpreview.js in the review of the quick ticket and the Trade page (RISK-01). Options orders keep the options desk's own numbers | RISK-01 |
| 2 | One-click bracket templates | Done | Saved templates on both tickets; brackets on the practice account and Alpaca (BRKT-01) | BRKT-01 |
| 3 | Order-staging baskets | Done | Add orders to a list on either ticket, check them together and send them with one review (STAGE-01) | STAGE-01 |
| 4 | Pre-market and after-hours orders | Built | Limit only, with the session's warning (T-13 is partial for brokers other than Alpaca) | — |
| 5 | Position-size calculator | Built | #/tradetools | — |
| 6 | Hotkeys | Built | public/pages/hotkeys.js | — |
| 7 | Level 2 and depth | Part | Only what the connected data gives; full depth needs a data license (OWN-06) | — |
| 8 | Trade journal | Part | Notes, tags, mood and plan; no screenshots | JRNL-01 |
| 9 | Options payoff with what-if sliders | Done | Checks before every options order, and price, time and volatility sliders (EARNW-01) | EARNW-01 |
| 10 | Price and indicator alerts | Built | AL-01, AL-03, AL-08 | — |
| 11 | No-code strategy builder | Built | AT-01, AT-03, the strategy studio | — |
| 12 | Multi-sleeve portfolios | Built | src/rotation (four sleeves at 25% each is a template) | — |
| 13 | Signals before the close | Built | Rotation strategies and playbooks notify before the close | — |
| 14 | Strategy marketplace with Reality Check | Part | Sharing and Reality Check exist; selling stays behind its legal gate | MKT-01 |
| 15 | Walk-forward testing | Built | Walk-forward on Backtest, Playbooks and Momentum breakout; a four-period check on the other strategy pages | WALK-01 |
| 16 | Monte Carlo | Built | Return projection plus the odds of deep drops and of losing half | SIMCOST-01 |
| 17 | Cost and slippage presets | Built | Low, normal and thin-stock presets in the backtest | SIMCOST-01 |
| 18 | Drift timeline | Built now | Strategy page → Reality Check → History (EXPL-01) | EXPL-01 |
| 19 | Pause automation on set dates | Part | Only the leveraged opening-range strategy skips event days | PAUSE-01 |
| 20 | Intraday backtests | Part | 15-minute bars for the opening-range strategy; no 1- and 5-minute tests for the trio | INTRA-01 |
| 21 | Portfolio X-ray | Done | Effective exposure on #/riskview (XRAY-02) | XRAY-02 |
| 22 | Leveraged ETF decay | Built now | Planning tools → Leveraged ETF holding (LEV-10) | LEV-10 |
| 23 | Calendar tied to positions | Part | Earnings yes; the economic calendar is partial | EARNW-01 |
| 24 | Benchmarks | Done | 60/40 beside the S&P 500 on #/riskview (XRAY-02) | XRAY-02 |
| 25 | Correlation heatmap | Done | Heatmap of the 10 largest holdings on #/riskview (XRAY-02) | XRAY-02 |
| 26 | Tax lots and harvesting | Built | P-10, P-11, src/wealth/taxpilot.js | — |
| 27 | Dividends | Built | P-05, P-20 | — |
| 28 | "Why did it buy this?" | Built now | Insights → Why it traded, and "Why?" in the Journal (EXPL-01) | EXPL-01 |
| 29 | Weekly review | Built now | Insights → Coach: this week against last, patterns, and what each automation did (EXPL-01) | EXPL-01 |
| 30 | English to strategy draft | Built | A-13 | — |
| 31 | Filing summaries | Built | A-14 | — |
| 32 | Behavior coaching | Built | The tilt meter and coach.js | — |
| 33 | More brokers | Part | Alpaca, Tradier, tastytrade, Schwab, TradeStation. Others need the owner's developer accounts | owner |
| 34 | Crypto exchanges | Missing | Crypto trades through Alpaca; an exchange needs its own keys and review | later |
| 35 | Public API and Python SDK | Part | /api/v1 exists; no SDK | DEV-01 |
| 36 | TradingView pack | Built | Webhooks, ready messages, a guided set-up and a practice test | TVPACK-01 |
| 37 | Scheduled exports | Built | Weekly or monthly files, kept in the app | EXPORT-01 |
| 38 | Learning academy | Part | Lessons and quizzes; no courses | ACAD-01 |
| 39 | Paper-to-live checklist | Built now | Day trading hub → Before real money, and the first real-money order review (READY-01) | READY-01 |
| 40 | Discipline leaderboard | Missing | SOC-01 now says: rank plan-keeping and risk control, never profit | SOC-01 |
| 41 | Community space | Part | Social pages; no forum (needs moderation) | later |
| 42 | Goal planner | Part | S&P 500 plan and retirement; no home or education goals | GOAL-01 |
| 43 | Read-only sharing | Missing | — | VIEW-01 |
| 44 | iOS and Google Play | Part | The Android app is in its own session; iPhone is the installable web app | NATIVE-01 |
| 45 | Push for fills, stops, signals, blocks | Built | Fills, stops, signals and rule blocks | RISK-02 |
| 46 | Home-screen widgets | Missing | Android session | — |
| 47 | Themes and compact mode | Built | AP-12 and row spacing on Positions | — |
| 48 | More languages | Built | Hebrew and Spanish exist. New text stays English for now, by the owner's rule | — |
| 49 | Referrals | Built | E-21 | — |
| 50 | Onboarding quiz | Part | Onboarding exists; no risk profile. Recommending strategies to a person needs a legal look, so it would explain options, not recommend | QUIZ-01 |
| 51 | Catalysts and earnings | Done | Checks before every options order, and price, time and volatility sliders (EARNW-01) | EARNW-01 |
| 52 | Gap and opening range | Built | Gap list, opening-range plan that fills the ticket, stretched note | GAP-01 |
| 53 | Short selling | Built | src/trading/shortdesk.js: borrow, plan with a stop, squeeze score. Real short-interest data is licensed | — |
| 54 | Swing pullbacks | Built | The pullback strategy (200-day average, exits) | — |
| 55 | Relative strength and rotation | Built | Momentum ranking, sector rotation, auto-rebalance | — |
| 56 | Short-dated options | Done | Checks before every options order, and price, time and volatility sliders (EARNW-01) | EARNW-01 |
| 57 | Leveraged ETFs and index | Built | Entry gates, the holding calculator (LEV-10) and a longest-hold reminder | LEV-11 |
| 58 | High-frequency trading | Part | Pairs and mean reversion exist; the explainer is Grok's row | HOME-02F |
| 59 | Risk asymmetry and sizing | Built now | Reward-to-risk rule, loss-at-the-stop rule, locked stops (RISK-01), tilt meter | RISK-01 |
