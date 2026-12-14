# INVEST-01: long-term investing features (owner item 13)

Claude, 2026-12-11. Taken over from Codex (its branch held only the brief). For each of the 13 items: what Brightolio already has, what is missing, and a rank for building the gap. Every new piece is behind an Admin switch that is off by default (Admin → Security → Legal gates), because projections, fund picks and retirement accounts sit close to investment advice.

## What already exists

| # | Item | Already built | Gap |
| --- | --- | --- | --- |
| 1 | Index mutual funds | #/lowcost: 27 index and mutual funds side by side (yearly cost, minimum, 30-year cost of fees), the closest ETF for each mutual fund (Alpaca has no mutual funds) | Fund pages with holdings from SEC N-PORT (registry M-10) |
| 2 | Risk management | #/riskview (allocation, concentration, stress tests, daily risk checks), #/risk (limits), the margin center | — |
| 3 | Long-term investing | src/wealth/longterm.js (growth vs the S&P 500, Sharpe, drawdown), #/sp500 plan, #/passive (passive vs active), #/earn | — |
| 4 | IRA accounts | #/retirement: 2026 limits, Traditional vs Roth, the planner, marking accounts as IRAs | Opening real IRAs: needs Alpaca Broker API IRA support and legal review (custodian, tax reporting). Research only |
| 5 | Asset allocation | Allocation by holding, kind and sector (portfoliorisk.js); target mixes as rebalancing plans (#/rules) | — |
| 6 | Diversification | #/diversify: a score and up to three suggestions with a before/after preview | — |
| 7 | Blended portfolios | #/robo: five questions → five model mixes of index funds, set up as a rebalancing plan you approve | Short-term bonds are not in the mixes (item 8) |
| 8 | Short-term bonds | SGOV (Treasury bills) in the two safest mixes; bonds and rates on #/alpaca-tools | A short-term bond fund (VGSH or BSV) in the safer mixes, and a short-term bond explainer |
| 9 | Better dollar-cost averaging | AI bots → DCA: a set amount on a schedule, extra buys on dips, a backtest. **Built** (2026-12-14): value averaging (buy the gap to a target path, capped; buy nothing or sell the excess when ahead) and DCA into a whole model mix, where new money goes to the under-weight funds first; the backtest compares both methods on the same prices | — |
| 10 | AI stock picking | AI morning picks, AI tools, AI long/short portfolios (#/aifunds), with sources and confidence (AI-04) | — |
| 11 | AI mutual-fund picker | — | Missing. Rank funds that fit a goal by cost, what they hold and overlap with the member's holdings (rules decide; AI only explains). Behind a switch |
| 12 | AI estimate of expected return | — | **Built now** (P-18): an estimate for a fund mix, labelled an estimate, behind the "Return estimates" switch |
| 13 | Automatic buy-low, sell-high paper strategy | AI bots → Grid (buys each step down, sells each step up) on the paper account; momentum breakout and pairs on paper | — |

## Ranking of the gaps

Ranked by value to a long-term investor against the work, with the legal weight in mind.

1. **Return estimates (item 12)**: done in this run. src/wealth/estimate.js, POST /api/estimate, shown under the model mix on #/robo. Long-run averages per asset class (Damodaran, NYU Stern, 1928-2024), 2,000 seeded monthly paths, the 10th/50th/90th percentile end values, after inflation, the chance of ending below what was put in, and a bad year. The method, the assumptions and the limits are shown with every result (FINRA Rule 2214 for investment analysis tools). Switch: "Return estimates" (L-INV1), off.
2. **Estimates for the member's own holdings**: done. The same card on #/riskview with the account's holdings and cash as the mix; holdings not in the fund table count as the whole stock market, with a note that single stocks, leveraged funds and crypto swing more (and how much of the account they are).
3. **Done (rules part): fund picker (item 11)** on #/lowcost behind the "Fund picker" gate (L-INV2), src/wealth/fundpicker.js; the AI paragraph that explains the picks is the remaining part. Original plan: rules rank the FUNDS table (cost first, then fit to the asked goal and overlap with what the member holds); the AI writes the plain-words why, with sources (AI-04). Behind a new switch, off.
4. **Done: short-term bonds in the safer mixes (item 8)**: VGSH is 20% of Conservative and 10% of Moderately conservative, with a "Why short-term bonds?" note; plans already set up keep their mix. Original plan: add VGSH to the Conservative and Moderately conservative mixes and a short explainer (yield, interest-rate risk, vs bills and a savings account). Changes model mixes members may already follow, so the old mixes stay for existing plans.
5. **Value averaging and DCA into a mix (item 9)**: a new DCA mode in AI bots, paper first.
6. **Fund pages with holdings (item 1)**: SEC N-PORT, free; registry M-10.
7. **Real IRA accounts (item 4)**: research only until the broker offers it and the owner has legal advice; stays in "Owner later".

## Rules kept

- Every estimate says "estimate", gives a range (never one number) and shows the chance of a loss.
- Nothing is called safe; leveraged funds keep their risk note.
- Nothing trades from these pages: the model mix becomes a plan the member approves, paper by default.
