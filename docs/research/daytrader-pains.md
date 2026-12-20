# The ten problems day traders have, and what Brightolio does about each (DAY-01)

Owner request (chat, 2026-12-20): take 10 pain points of day traders, work out solutions and build them into
the site, and add more enjoyment. Written by Claude. The solutions are about process (planning, limits,
reviews); none predicts prices or promises results.

| # | Problem | Evidence | What Brightolio does | Where |
| --- | --- | --- | --- | --- |
| 1 | Most day traders lose money | Brazil: 97% of people who day traded futures for 300+ days lost money after costs (Chague, De-Losso, Giovannetti). Taiwan: day traders as a group lost money net of fees in each of 15 years; about 15% earned abnormal returns (Barber, Lee, Liu, Odean). US: the most active Schwab accounts earned 11.4% a year against the market's 17.9% (Barber and Odean) | Paper account by default, honest performance and journal coach; the hub says plainly that most people lose | #/insights, #/daytrader |
| 2 | Revenge trading after a loss | Coach findings: trading again soon after a loss, bigger size after a loss | **New:** the tilt meter (quick re-entries, bigger size after a loss, far more trades than usual, a loss streak, the share of the loss limit used); the cool-down after a losing trade (existing) | #/daytrader, #/risk |
| 3 | Overtrading | Each trade pays the spread; more trades, more cost | **New:** the day plan's most-trades limit, enforced on every buy when the member turns on "Hold me to this plan" | #/daytrader |
| 4 | A bad day becomes a disaster | — | Daily loss limit and kill switch (existing); **new:** "stop after N losing trades" in the plan | #/risk, #/daytrader |
| 5 | Margin and buying-power surprises | The pattern-day-trader rule ($25,000, 3 day trades in 5 days) ended June 4, 2026 (FINRA 4210 amendment, Regulatory Notice 26-10); brokers now apply intraday margin to day-trading buying power | Day trades counted per real account; buying power on the active desk; the margin center explains the rules | #/daytrader, #/active, #/margin |
| 6 | Hidden costs | Spreads, slippage, fees | Execution & routing (price received against the quote); prices shown before paying | #/execution |
| 7 | No plan | — | **New:** the day plan (setups, one rule, stop time); the position size calculator and guardian stops (existing) | #/daytrader, #/tradetools |
| 8 | Apps fail at the open | — | Hotkeys and price ladder, status page, a queue that keeps automated orders when a broker is briefly down | #/active, /status |
| 9 | Hype and noise | FINRA Foundation: 26% of investors acted on a finfluencer's recommendation (GROW-04 note) | Plain-language news summaries; morning picks with reasons and risks | #/newspicks, #/research |
| 10 | Learning alone | — | **New:** the end-of-day review (follow-the-plan score, kept or not, one lesson); journal, habits coach, mistake replay, learning center (existing) | #/daytrader, #/insights |

## Enjoyment, without dark patterns

- **Achievements for discipline only** (10): writing plans, holding to them, reviews, a cool head after losses,
  practicing on paper, journaling, walking away after a 3-loss streak. Never for the number of trades, profit or
  risk taken, so they can't push anyone to trade more. test/daycoach.test.js checks the wording.
- **A streak** of days with a plan kept (written plan plus a review that says it was kept).
- **A live tilt meter** that turns from calm to warm to hot.
- No countdowns, no confetti for trades, no leaderboards by profit.

## Sources

- Chague, De-Losso, Giovannetti, "Day Trading for a Living?": https://ideas.repec.org/p/spa/wpaper/2019wpecon47.html
- Barber, Lee, Liu, Odean, "Do Day Traders Rationally Learn About Their Ability?": https://faculty.haas.berkeley.edu/odean/papers/day%20traders/day%20trading%20and%20learning%20110217.pdf
- Barber, Lee, Liu, Odean, "The Cross-Section of Speculator Skill": https://faculty.haas.berkeley.edu/odean/papers/day%20traders/Day%20Trading%20Skill%20110523.pdf
- CNBC on Robinhood power users and day trader losses: https://www.cnbc.com/2020/11/20/attention-robinhood-power-users-most-day-traders-lose-money.html
- FINRA Foundation (GROW-04): docs/research/growth-channels.md
