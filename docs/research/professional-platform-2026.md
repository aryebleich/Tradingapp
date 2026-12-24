# Brightolio professional product and industry-trends brief
_Last researched: 2026-12-01 · Status: IDEAS / REVIEW ONLY · Owner request for Claude Code implementation planning_

> This is a supplementary product brief, **not a new active task** or an instruction to change production. Read the live `AI_HANDOFF.md` and `AGENTS.md` first. Existing active work, owner decisions, the feature registry, and legal/data/real-money gates take precedence. Claude should evaluate, de-duplicate, scope, queue, test and implement proposals only when available and appropriately scheduled.

## North star
Make Brightolio a genuinely professional, trustworthy **trading intelligence workspace** that is fast and coherent on desktop and mobile: market discovery → evidence-based analysis → risk-aware paper test → explicit order preview → tracked outcome → useful learning. Do not optimize for number of features or speculative returns. A calm, reliable, data-transparent product beats a crowded dashboard.

## Repository reality (verify before coding)
- Already documented: multi-broker links, paper trading, AI research, scanners, options, backtesting/Playbooks, alerts, portfolio analytics, API, mobile/PWA, risk controls and extensive design rules.
- Read `docs/FEATURE_REGISTRY.md` for **done/partial/missing** and `docs/MASTER_ROADMAP.md` for priorities. Never advertise a feature as absent without verifying implementation.
- Current handoff named UX-02 (responsive Markets/Watchlists) and DEV-CYD (device stream) as active, plus a development-first queue. Do not interrupt or claim those tasks on the basis of this document.
- Reuse `DESIGN_SYSTEM.md` / existing `public/theme.css`, `public/layout.css`; preserve disclosures and order confirmation controls. Tests already exercise mobile/desktop widths.

## 2026 external signals — hypotheses to benchmark, not product requirements
1. **Converged research + execution workflows.** A 2026 78-app/17-country benchmark describes a split between effortless mass-market apps and professional integrated platforms. Brightolio can bridge them through a progressive interface: simple default, pro workspace when needed.
2. **Assistive AI rather than opaque autonomous trades.** Industry research highlights AI for research, summaries and copilot workflows. Favor source-grounded explanations, uncertainty, user controls, and paper-first backtests; do not let an LLM silently place live orders.
3. **Professional-grade visualization and scanning.** TradingView publicly emphasizes multi-chart layouts, screeners and compound alerts. Compete on coherent watchlist → chart → scanner → preview workflows, not a raw indicator-count contest.
4. **Liquidity, execution quality and transparency matter.** Institutional 2026 surveys emphasize market access, liquidity and execution analytics. For a broker-integrated app, prioritize data freshness, order-state correctness, estimates versus fills, and understandable costs.
5. **Trust is a feature.** SEC/FINRA and other applicable rules may constrain data redistribution, AI communications, order routing, auto-trading, marketing and performance claims. Independently confirm applicability with counsel; never switch real-money, billing or licensed feeds on to demonstrate a feature.

**Benchmark references** (review publication date, access terms and current version before using):
- Sia Partners 2026 Investment Application Benchmark: https://www.sia-partners.com/en/insights/publications/investment-application-benchmark-2026
- J.P. Morgan 2026 e-Trading Survey: https://markets.jpmorgan.com/discover-more/e-trading-survey-report
- TradingView feature tiers: https://www.tradingview.com/pricing/
- FINRA 2026 Annual Regulatory Oversight Report: https://www.finra.org/sites/default/files/2025-12/2026-annual-regulatory-oversight-report.pdf
- State Street investor research, Q1 2026: https://www.ssga.com/library-content/assets/pdf/north-america/equities/2026/investor-intelligence-exchange.pdf

## Proposal backlog — rank after checking existing registry and code

### P0 · World-class polish and core reliability (first priority)
**PRO-P0-01 — Unified professional workspace.** Design a clean, role-adaptive desktop view and phone-first core journey; one clear action per screen; customizable but stable watchlists, chart, scanner, positions and order ticket; saved layouts and keyboard-friendly navigation. Support zero-config beginner mode and optional Pro density. Start with UX-02, not a competing rewrite.
- Acceptance: 390/768/1280/1440px visual checks; no horizontal page scroll; accessible focus, keyboard and screen-reader controls; saved settings survive reload; no displaced risk disclosures; no new blocking interaction before a trade.

**PRO-P0-02 — End-to-end instrument workflow.** One symbol/search context preserved across watchlist, scanner, research, chart, order preview, watch alerts and journal; deep-links work when shared; no disconnected symbol pickers.
- Acceptance: one paper-trading E2E journey from scanner result → chart → evidence → order preview → simulated execution → journal, with data state labels at each handoff.

**PRO-P0-03 — Data trust and freshness.** Every quote, chart, signal, scanner and AI response displays source, as-of UTC/local time where relevant, delayed vs real-time vs estimated vs sample, market-session state, and stale-data failure mode. Fail closed for trade previews dependent on stale prices.
- Acceptance: deterministic tests for delayed/outage/reconnect and timezone/daylight-saving changes; clear nonmisleading empty states; no fabricated realtime badges.

**PRO-P0-04 — Order and portfolio correctness.** Audit duplicate-submit protection, broker disconnects, partial fills, rejected/cancelled orders, decimal currency math, corporate actions, and reconciliation; paper/live indicators always visible.
- Acceptance: state-machine and idempotency tests, reconciliation alerts, audit events; simulated fault cases cannot cause repeat orders.

### P1 · Better differentiation and professional tools
**PRO-P1-01 — Charting workstation.** Finish existing CHART-01: synchronized multi-chart, account-saved drawings, templates/indicators, linked symbols and time frames, usable phone controls. Only use data providers/licenses and charting assets permitted by contract.
- Acceptance: multi-chart sync and drawing persistence E2E, performance budget for common watchlists, screenshot/accessibility review.

**PRO-P1-02 — Powerful but explainable scanner.** Build on existing scan rows: premarket/after-hours, relative volume, breakouts, gaps, earnings, options liquidity, volatility, filters/presets, watchlist export and compound alerts. Label data delays/coverage.
- Acceptance: deterministic scanner fixtures, timezone/calendar handling, source and freshness labels, rate limits, understandable filter explanations.

**PRO-P1-03 — Evidence-linked AI analyst.** On a symbol or portfolio: summarize filing/news/catalysts, cite dated sources, distinguish facts from inference, expose missing data, compare bullish/bearish scenarios and risks; optional natural-language screener generating editable filters. No “guaranteed profit” scores or secret returns. Do not expose private broker data to a model without clear user authorization.
- Acceptance: citation traceability, prompt-injection resistance, permission checks, no unsupported price forecasts, user-visible uncertainty and feedback.

**PRO-P1-04 — Portfolio risk cockpit.** Consolidated broker holdings, concentration, sector/currency exposure, drawdown, correlation, volatility scenarios, options Greeks when licensed, alert thresholds and an understandable “what changed” view. Separate historical facts from modeled projections.
- Acceptance: reproducible fixture math, exposure drilldowns, clear data-gap warnings and no advice masquerading as certainty.

**PRO-P1-05 — Strategy lab / honest paper-to-live progression.** Save strategy versions, compare cost/slippage-sensitive backtests, out-of-sample and walk-forward checks, benchmark selection, paper forward-testing, transparent losses and risk controls. Keep real-money promotion behind existing approval and step-up gates.
- Acceptance: no lookahead bias in tests, explicit fees/slippage assumptions, versioned results, rollback and kill-switch tests.

**PRO-P1-06 — Options decision support.** Improve chain filtering, strategy payoff diagrams, break-even, Greeks, max loss and expiration scenarios. Validate contract multiplier, exercise/assignment risks and liquidity; no hidden defaults.
- Acceptance: edge-case test vectors (multi-leg, early exercise, expired contracts), comprehensible risks and fee assumptions.

### P2 · Daily engagement, retention and revenue
**PRO-P2-01 — Personalized market morning/evening brief.** User-selected watchlists and holdings, market calendar and verified catalysts with source timestamps, concise “since your last visit”, quiet hours and opt-in delivery. No fabricated news.
**PRO-P2-02 — Trade journal that teaches.** Import fills, tag setup/emotion/plan vs actual, show expectancy and costs with sample-size warnings, support export and private-by-default insights.
**PRO-P2-03 — Learning and onboarding.** Interactive demo/paper tutorials, plain-language “what is this?” on complicated controls, accessible terminology and optional Yiddish/Hebrew localization checked by native reviewers.
**PRO-P2-04 — Transparent paid tiers.** Test usefulness of professional tools through consent-based analytics and free demos; improve plan comparison, straightforward cancellation, clear metered API/AI costs and visible data licensing caveats. Do not change prices without owner decision.

### P3 · Longer-term bets; not automatic scope
**PRO-P3-01 — Desktop-grade terminal** with detachable/saved workspaces, advanced keyboard shortcuts, multi-monitor support where technically feasible, performance instrumentation.
**PRO-P3-02 — Developer and integrations ecosystem** with strongly scoped read-only-by-default APIs, webhooks, sandbox, audit trail, documentation and usage controls.
**PRO-P3-03 — International assets and enterprise/team permissions** only after exchange data rights, market calendars, tax/legal feasibility and firm-level access controls are assessed.
**PRO-P3-04 — AI agent research assistant** for *read-only* monitoring, reproducible tool calls, an action log, model evaluation, budget caps and human confirmation for any consequential action. No autonomous live brokerage execution without formal product/legal/security approval.
**PRO-P3-05 — Community strategies** with verified methodology, privacy, moderation, losses visible and clear separation of illustrative backtests from real accounts; monetization only with legal clearance.

## Professional-quality standard for every new feature
- **Product**: user problem and success metric in one sentence; compare against currently shipped UI; preserve a cohesive information hierarchy, responsive accessibility, loading/error/empty/offline states.
- **Truthfulness**: accurate market-data licensing and timestamps; demonstrate actual broker state; don't imply execution or accuracy the app cannot guarantee.
- **Safety**: paper-first, explicit limits, user confirmation, no surprise live orders, no dark patterns, risk disclosures and legally reviewed marketing.
- **Engineering**: small scope, fixtures and integration tests; `npm test`, `npm run clean`, `npm run security:check` where applicable; performance and layout gates; secrets protected; monitor incidents and rollback paths.
- **Product measurement**: instrument privacy-aware onboarding completion, scanner→research→paper flow completion, quote freshness/errors, page load stability, return use and paid conversion. Do not infer profitability from vanity metrics.
- **Handoff**: every implementation updates `docs/FEATURE_REGISTRY.md`, the existing task file and `AI_HANDOFF.md`, and records decisions in `DECISIONS.md`. Avoid duplicating existing IDs/rows.

## Claude Code playbook when available
1. Read `CLAUDE.md`, `AGENTS.md`, `AI_HANDOFF.md`, current task branch/notes and recent commits FIRST. This brief comes second and may be stale.
2. Confirm active/paused tasks and owner priorities; **finish existing work first**. Compare each proposal with `docs/FEATURE_REGISTRY.md` and implementation. Mark as **existing / partial / proposed / blocked** with evidence; do not auto-queue all items.
3. Produce a short gap analysis with top **three** incremental opportunities, expected user impact, dependencies, compliance and data-license gates, risk and rough effort; add citations for any new external claims.
4. Propose one small task to the owner or coordinate through the existing AI handoff queue. Follow normal claim/branch/test/decision rules; protect any existing branch, do not modify another assistant's active task.
5. Implement only once appropriately assigned; update registry/docs/tests and hand off to Codex for review. Keep this brief alive with dates, verified findings and links when the market changes, preferably quarterly, not with unsourced hype.

## First suggested scoped work (after current work frees up)
Audit and improve **scanner → symbol research → chart → paper-order preview** on mobile, specifically: persistent selected symbol, 390px reachability, quote source/as-of badge, accessible actions and no loading layout shift. This aligns UX-02/CHART-01/SCAN-02 and can yield a tested, visible quality gain without touching live-money permissions.

_This brief was prepared as a review proposal by ChatGPT. No assertions here override the owner's current active work or the existing release workflow._
