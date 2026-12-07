# AI tools: ranked shortlist (AITOOLS-01)

**Author:** Claude · **Date:** 2026-12-07 · **Row:** AITOOLS-01 (owner item 9)

What is already live (docs/FEATURE_REGISTRY.md, A-01 to A-19): the AI copilot, stock research and summaries, Why your P/L moved, the news brief, earnings-call summaries, the options strategist, chart copilot, the strategy generator, filings in plain words, voice, AI morning picks and AI long/short portfolios (now with the AIP-01 honesty block), and the four AI tools (what-if scenarios, news to trades, theme to watchlist, head to head). Every AI answer carries its evidence line (A-19).

So this list does not add new chat boxes. It finishes the six partial rows, with the most value to a member first. Every tool follows the same rules as the rest:
- It has a plain fallback that works with no AI set up.
- AI calls count against the AI tools' daily quota (src/ai/aiplans.js; the prices are the owner's, set in Admin).
- Each answer shows the evidence line and a not-advice note.
- Nothing places an order on its own.

## Ranked shortlist

| Rank | Tool | Registry | Why members want it | Plain fallback | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | **Ask the screener in plain words.** "Profitable tech companies under 20 times earnings with sales growing over 10%" becomes the screen's own filters. The member sees and edits them before reading any result. | A-15 | It is the most common first question and needs no finance words. It turns the existing SEC screen into something a beginner can use. | Rule parser for sizes, P/E, P/B, P/S, margins, growth, "between", common words and sectors | **Live** (src/market/askscreen.js, POST /api/plain-research/ask, #/research) |
| 2 | **Journal coach.** A weekly read of the member's own closed trades: holding losers longer than winners, bigger size after a loss, trading outside the plan's hours, results by setup. | A-12 | It turns the journal into habits, from the member's own record, with no market prediction. | Statistics alone (hold times, win/loss size, by weekday and setup) with fixed wording | **Live** (src/wealth/coach.js, #/insights → Coach) |
| 3 | **Risk alerts in words.** A daily check for one position over a set share of the account, earnings before an option's expiry, several holdings that move together, or a margin call distance. | A-08 | It catches the costly surprises before they happen. | The checks are rules; AI only writes the sentence | **Live** (src/wealth/riskchecks.js, #/riskview → Daily risk checks) |
| 4 | **Why it matched.** On each scanner and one-tap scan match (SCAN-02): the bar that triggered it, the volume against normal, and the news that day. | A-04 | It answers the obvious follow-up to every scan match. | The figures alone (the preset already gives "why") | **Live** (scanpresets.js explain(), GET /api/scanners/why/:symbol, #/scanner "Why?") |
| 5 | **My brief.** The morning brief cut to the member's holdings and watchlist: their earnings dates, their news, and their sector moves. | A-17 | It is personal, not generic market talk. | A list of the same facts without summaries | **Live** (src/wealth/mybrief.js, #/brief → Your holdings today) |
| 6 | **Watch agents.** A standing instruction ("tell me if NVDA closes under its 50-day average, or its guidance changes") checked on a schedule. | A-18 | It is set-and-forget monitoring. | Rule alerts (already exist) | Live (AITOOLS-06: #/bots/agents, Watch in plain words) |

## Left out on purpose

- **Price targets or "buy" calls from the AI.** These would be advice; see LEGAL_REVIEW.md and COMPLIANCE_REVIEW.md.
- **AI that places trades without an approval step on a real account.** Paper first; real money stays behind its Admin switches.
- **Win-rate marketing for any AI tool.** Records show losses (AIP-01). Nothing goes on the public pages until OWN-04.

## Sources

- docs/FEATURE_REGISTRY.md (AI section)
- docs/research/ai-picks-review.md (RES-02)
- src/ai/aitools.js
- src/market/plainresearch.js
