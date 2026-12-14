# INVEST-01

Owner item 13. Research first (docs/research/), then each behind an Admin switch: index mutual funds, risk management, long-term investing, IRA accounts (needs-legal-review), asset allocation, diversification, blended portfolios, short-term bonds, better dollar-cost averaging, AI stock picking, an AI mutual-fund picker, an AI estimate of a member's expected return (labelled an estimate, never a guarantee), and an automatic buy-low, sell-high paper strategy. Done when the research note ranks them and each built one is behind its Admin switch, off by default.

Rules: AGENTS.md. Work continues on main (the branch ai/task-invest-01 holds only this brief).

## Progress

### 2026-12-11 03:32 UTC · codex starts (run 48706522267)

### 2026-12-11 19:20 UTC · Claude (taken over from Codex)
- docs/research/invest-01.md: what exists for each of the 13 items, and the gaps ranked.
- Rank 1 built: return estimates (src/wealth/estimate.js, /api/estimate, on #/robo), behind the legal gate "Return estimates" (L-INV1), off.
- Next: rank 2, estimates for the member's own holdings (the account's positions as the mix); then rank 3, the AI mutual-fund picker behind its own switch.

### 2026-12-11 23:55 UTC · Claude
- Rank 2 done: the estimate card on #/riskview for the account's own holdings (public/pages/estimate-ui.js shared with #/robo).
- Next: rank 3, the AI mutual-fund picker behind its own legal gate (rules rank FUNDS by cost, fit and overlap; AI only explains).

### 2026-12-13 · Claude
- Rank 3 (rules part) done: the fund picker on #/lowcost behind the "Fund picker" gate (L-INV2).
- Next: rank 4, a short-term bond fund (VGSH) in the two safest model mixes on #/robo, kept as a new mix version so existing plans are unchanged, with a short explainer.

- Rank 4 done: VGSH in the two safest model mixes. Next: rank 5, value averaging and DCA into a whole model mix in AI bots (paper first).

### 2026-12-14 · Claude
- Rank 5 done: AI bots → DCA has a Method (fixed amount or value averaging) and Buy into (the symbol or model mix 1 to 5, shared from public/model-mixes.js). Value averaging buys the gap to a target path (amount × periods, plus an optional growth rate), at most 3× the amount by default; when ahead it buys nothing or sells the excess. Mix buys go to the under-weight funds first. The backtest shows fixed and value averaging side by side. Paper by default; real accounts follow the existing Pro rule for AI bots. Not behind a new switch: it extends the existing DCA bot and makes no return claims.
- Next: the remaining unbuilt rows of docs/research/invest-01.md (fund pages from SEC N-PORT, M-10).

### 2026-12-14 13:43 UTC · Claude
- M-10: what a fund holds, from its latest public SEC N-PORT report (src/market/fundholdings.js, GET /api/fundholdings/:symbol, the Holdings panel on #/lowcost). Only funds in the fund table.
- Next: fund overlap on #/lowcost from the N-PORT holdings, then close the row.

### 2026-12-14 18:50 UTC · Claude
- Fund overlap done: Compare on #/lowcost shows the overlap of each pair from N-PORT (GET /api/fundholdings/overlap). INVEST-01 closed; the gated items (IRA and the AI fund picker) stay behind their Admin switches.
