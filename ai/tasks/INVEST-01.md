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
