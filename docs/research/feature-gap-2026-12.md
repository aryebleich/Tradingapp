# Feature gap check: the owner's professional platform list (2026-12-09, Claude)

The owner asked for a check of five areas against what Brightolio already has, and for whatever is missing to be built. This maps each item to the registry row (docs/FEATURE_REGISTRY.md) or file that covers it, and lists the gaps as queue rows in AI_HANDOFF.md. "Have" means it exists today; "Partial" means part of it exists and the registry row names the rest.

## 1. Autonomous and agentic AI

| Asked for | Status | Where |
| --- | --- | --- |
| External LLM and agent connectors | Have | MCP server and agent hub (TREND-01, TREND-03: src/ai/mcp.js, agentic.js); the bring-your-own key and agents in AI studio |
| Monitoring many assets within risk limits, with approval switches | Partial (A-18) | Agents in the agent hub run on schedules with per-agent limits and an approval queue; live orders stay behind the Admin switch |
| Overnight backtesting, then live routing with an automatic stop and target | Have | AI signals (aisignals.js): overnight run over about 2M scenarios, pre-open signals, an automatic stop and target and trailing management, paper by default |
| Automatic momentum ranking and position management | **Gap → MOMO-01** | S-06 is a momentum scanner only; there is no ranked list with managed paper positions |

## 2. No-code bots

| Asked for | Status | Where |
| --- | --- | --- |
| Strategies from plain English | Have | AI bots (aibots.js): plain English to rules; backtest rule language |
| Pre-built bots (DCA, scalping, grid, ETF rotation) | Have / partial (AT-18) | DCA, grid and scalp in AI bots; rotation templates; a marketplace with reviews is MK-11 (missing) |
| Many bots on 1-minute scans | Have | Intraday bots in src/market/scanner.js |
| Scheduled rebalancing | Have (AT-10) | Portfolio rebalancing |

## 3. Predictive analytics

| Asked for | Status | Where |
| --- | --- | --- |
| Multi-factor probability scores | Have (O-05), plus the AI picks with evidence notes | |
| Summaries of transcripts and SEC filings | Have / partial (N-07) | Plain-language research (filings), market intelligence (transcripts) |
| Dark pool and unusual options flow | Have (I-07) / partial (S-09) | intel.js |
| Congressional and insider trades | Insider: have (S-11). Congressional: **gap → I-03**. Insider alerts: **gap → AL-07** | docs/research/insider-congressional.md has the source plan |
| Volatility and regime analytics, support and resistance | **Built now: REGIME-01** | src/market/regime.js, #/regime |

## 4. Charting

| Asked for | Status | Where |
| --- | --- | --- |
| Conversational chart co-pilot | Have | chartcopilot.js |
| Pattern and trendline detection | Have | public/patterns.js, the co-pilot's trendlines |
| Option open-interest levels on the chart | **Gap → O-08** (gamma and open-interest levels) | |
| Screeners in plain English | Have | askscreen.js, the plain-language research "ask" |
| Sector rotation | **Gap → S-16** (builds on REGIME-01's sector table) | |

## 5. Brokerage and account

| Asked for | Status | Notes |
| --- | --- | --- |
| No-commission and fractional trading | Have, through the broker (Alpaca) | Brightolio is software, not a broker; fees are the broker's |
| Extended and 24-hour sessions | Have / partial (T-13, TREND-04) | Overnight trading where the broker marks a symbol overnight-tradable |
| DMA and Level II | Partial (T-06) | Full depth needs a licensed feed (OWN-06) |
| Many currencies, global exchanges | Partial | Currency page; foreign exchanges need a broker that offers them and a data license |
| Multi-leg options and paper trading | Have (O-06, paper by default) | |
| Copy trading | Partial (SO-11) | Copying a person's trades needs legal review (LEGAL_REVIEW.md) |
| Interest on cash, IRA match | **Not ours to offer** → BRK-01 | These are broker or bank products. Brightolio can show what a connected broker offers, behind an Admin switch that is off, marked needs-legal-review. It never pays interest or a match itself |

## Order of work

1. REGIME-01 (done in this run).
2. MOMO-01: momentum ranking with managed paper positions.
3. I-03 congressional tracker, AL-07 insider alerts.
4. S-16 sector rotation, O-08 open-interest levels.
5. BRK-01: research and a switched-off panel for broker perks (owner and legal sign-off under "Owner later").
