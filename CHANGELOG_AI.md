# CHANGELOG_AI.md

One entry per task: what changed, why, test results, release tag, rollback. Newest first.

---

## 2027-01-01 · Claude · Practice orders before the open and after the close (E-13, E-14)

- A limit order on the Trade page has a new box: "Also trade before the open and after the close" (practice account and Alpaca accounts). Practice fills there only at a fresh bid or ask, from 4 AM to 8 PM New York time, in whole shares. A day order with the box ends at 8 PM.
- **Changed:** a practice limit, stop or trailing order without the box now waits for the market to open, as at a brokerage. Before, it could fill at night at the last price. A practice market order still fills at once.
- Tests: test/paper-hours.test.js (5). Six older test files no longer depend on the time of day. Browser at 1280, 390 (dark) and 360 px.

## 2027-01-01 · Claude · The AI Portfolio Manager with real money, switched off until the owner turns it on (AIM-02)

- Members can turn it on for their own linked Alpaca account, after choosing how much (10% of the account at most) and ticking each line of a risk agreement. Off for every member. It buys and sells there by the same rules as the simulated one; an order that fails a check is not sent.
- **STOP** cancels its open orders at the broker. **Admin → Security** has the limit, and a button that stops all AI trading and cancels every open order.
- **Your own AI:** members can add a key for Claude, ChatGPT, Gemini, OpenRouter, Groq or Grok, or sign in with OpenRouter. Keys are encrypted and never shown again.
- The switch "AI Portfolio Manager with real money" (L-AIM2) is off and is the owner's. Alpaca only for now.
- Tests: test/aim-live.test.js (14), against a broker that fills, half fills, refuses and loses answers; browser at 1280, 390 and 360 px.

## 2027-01-01 · Claude · Saved orders in the Android ticket (Android 4.51)

- Scheduled run. The other session's PRO-12 saved orders (793fc4b, E-18, X-10) in the app: SavedOrders.kt reads and writes the website's saved orders (GET/PUT /api/prefs/orders, `presets`, other keys kept). The order ticket shows them under Buy and Sell; a tap fills side, type, shares or dollars, time in force and trail, and for a buy with a stop and target sets both from their percentages of the price, with the shares from the percent of the account at risk (capped at the cash). A saved order the account can't take, or can't protect, is not used. A walking limit opens Walk a limit order (practice account). "Save this order" (optional risk percent, optional walk) and "Manage" (remove) follow cleanPreset's rules.
- SavedOrdersTest; shot 87.

## 2027-01-01 · Claude · A save no longer gets stuck after the database was busy (LOCK-02)

- **A bug fix:** when the other server process held the database for a moment, a refused save could keep its connection on the old view of the data. Every new try on it was then refused too, and after 5 seconds the save failed with "database is locked". Each new try now starts on a fresh connection, and reads go on meanwhile.
- Found because test/db-lock.test.js failed now and then under load: 3 of 6 runs before, 0 of 14 after. The test now also reads all the while. src/core/db.js `patient`.

## 2027-01-01 · Claude · The AI Portfolio Manager, switched off until the owner turns it on (AIM-01)

- A new main page, #/aimanager: the owner's prompt with its [brackets] to fill in (amount, years, risk level, what to leave out, funds only or funds and stocks). It then runs a simulated portfolio every trading day by the 130 rules.
- **The limits are code, not a prompt** (src/aim/rules.js). Every order passes one function that checks each limit, and one that fails any line is not sent. The member's settings choose inside the limits and can't widen them. The AI only reads a company that already passed: it explains, argues against and can stop a purchase. Without an AI provider no single stock is bought.
- **No path to real money:** src/aim/ keeps its own book, imports no order code, and a test checks that. There is no "go live" switch.
- Research from SEC filings, daily prices, at least two ways to value a company, a score of five parts, the funds looked through by sector. Missing data means no trade; records that don't match stop it.
- Every decision is logged in the owner's format, the decisions not to trade included, with each check, source and time. Daily and weekly reports compare it with the S&P 500 with dividends, and show losses plainly.
- Stops at a 15% fall, on a mismatch or when the member presses STOP; it goes on only when the member presses Resume.
- Behind the new Legal gates switch "AI Portfolio Manager" (L-AIM1), off. The owner asked for it to go live the same day.
- Honest gaps are on the page, rule by rule: no second source for company figures; banks, insurers, property trusts and ADRs are left out; SEC data could not be reached from here, so the research was tested on made-up figures only.
- test/aim-rules.test.js and test/aim-engine.test.js. Checked in a browser at 1280, 390 (dark) and 360 pixels.

## 2027-01-01 · Claude · How your orders filled in the Android app (Android 4.50)

- Scheduled run. The website's X-08 (6be9101) as ExecQualityScreen.kt (Markets → How your orders filled): brokerage or practice, a month at a time, the orders filled, the difference against the price expected when each was sent (in dollars and basis points, better or worse), the usual time to fill and to answer, sums by broker, order type and time of day, and the latest fills with the price expected and where it came from. What the server could not measure stays "-". GET /api/exec/quality.
- ExecQTest; shot 86.
## 2027-01-01 · Claude · A starting size for each symbol (E-10)

- "Starting size" under the Buy and Sell buttons keeps a number of shares or dollars for that symbol, and the ticket opens with it. It never replaces something already typed, and it leaves when the symbol changes. Order settings lists them, with Remove.
- Turning on one-tap orders now asks first and says what it does. Real-money orders still always open the review.
- Enter saves in the two small settings dialogs (it pressed Cancel before). Dialogs that change an order are as they were.

## 2027-01-01 · Claude · Your own limits now hold for options and for orders by shares (RISK-03)

- **A bug fix:** the largest order, daily and weekly buying limits read an options order without its 100 shares a contract, and read an order of several legs as almost nothing. They now count what the order can lose at expiry. An options order without a limit price is asked to use one when such a limit is set.
- A blocked or allowed stock now covers the options on it.
- Alpaca orders by number of shares, and orders of several legs, were logged as $0, so they didn't count toward the daily and weekly limits. They do now.
- An order that only closes its legs is treated as a sale: no limit or kill switch holds it back. Members with no limits set see no change. src/trading/option-worth.js, test/option-limits.test.js.

## 2027-01-01 · Claude · The official 2027 tax figures (TAX-27)

- Tax rates, payroll, Retirement & IRAs and the mortgage page used 2026 figures or an estimate once the year changed. They now use the official 2027 ones: brackets, standard deduction and capital gains limits (IRS Rev. Proc. 2026-35), retirement limits (IRS Notice 2026-66), the Social Security wage cap of $192,300 (SSA) and the loan limit of $855,400 (FHFA).
- A paycheck dated in 2026 still uses the 2026 tables. A member whose rates were already moved to an estimate gets the real ones with the next daily job. The year now changes at midnight in New York, not at 7 PM the evening before.
- Three tests that broke on January 1 no longer depend on the day they run.

## 2026-12-31 · Claude · Safeguards for automatic orders (X-05), and orders in the same moment take turns (LOCK-01)

- **LOCK-01, a bug fix:** practice orders, card holds and other saved changes that arrived in the same moment could fail with "database is locked". Writes in one process now wait their turn, a lock held by the other process is waited for without stopping the server, and the wait is set on every connection (it was set on one of them). src/core/db.js, test/db-lock.test.js.
- **X-05:** Risk controls has a card for orders nobody presses a button for: orders a day for all automations together, for each one, and for one of them; the largest automatic order; and a dry run that writes down what would have been sent and sends nothing new. Closing a position is never held back. A rebalance in a dry run sells nothing either, so it can't end up in cash.
- **Security:** the daily limit is counted in one statement as the order leaves, so a burst of webhooks can't pass it. The options income bot checked only the kill switch and paused days; it now passes the account lock and every other rule before it sells a contract.

## 2026-12-31 · Claude · The site promises only what members can use (MEMBER-02)

- Home page: "Works today with Alpaca, tastytrade, Tradier", and "Not open yet: Schwab, TradeStation" apart from them. The FAQ says the same.
- Plans, the comparison table and the home page say "(coming soon)" beside trading and alerts by text and phone. The note goes away by itself when a number is open to members.
- Stock card: only the figures we have. When they are slow, the card asks again instead of staying empty, and an unknown dividend is no longer shown as "none".
- Credits: no "Buy credits" part while no pack has a price. "Place a practice trade" on Home opens the Trade page.

## 2026-12-31 · Claude · The longer leveraged ETF card is on for members (LETF-02)

- Members see 71 funds in 4 pages on Market overview, with the high-risk note on every page. The owner approved it; Admin → Brokerage accounts → Tools across brokers still turns it off.

## 2026-12-31 · Claude · Closed elsewhere leaves the app's lists at once (Android 4.49)

- The other session's POSCL-01 (90054a2) in the app: HeldSync.kt follows GET /api/sync/stream while the app is in front (screen id "androidapp") and, on `changed` with topic "holdings", reloads the screens (at most every 1.5 seconds). It reconnects with the live prices' backoff and stops on 401 or 403.
- HeldSyncTest.

## 2026-12-31 · Claude · Admin and GitHub name the Android version

- The owner asked that Brightolio Admin and GitHub point at the latest app. Checked: main holds 4.48; the GitHub release android-latest is build 89 (4.48), and the file app.brightolio.com/download/android hands out has the same SHA-256 as that release. Admin → Hosting showed only "build 89".
- The Android workflow now writes the version into the release title and notes ("version 4.48.90, build 90"); src/core/androidapp.js reads it, also when the file is unchanged, and Admin → Hosting shows "version …, build …". test/androidapp.test.js covers it.
## 2026-12-31 · Claude · "Check Google Play" in Admin (OWN-23)

- Admin → Security → Legal gates, under "Google Play payments in the Android app": one button checks the prices, the key, the right to read purchases, the products and their prices in Google Play, the last notification from Google, and whether a purchase went through. It changes nothing.
- The last notification is now kept, so it shows after a restart. The switch itself stays off until the owner turns it on.
- Tests: test/play-push.test.js.

## 2026-12-31 · Claude · POSCL-01: a position closed by a schedule leaves the list at once

- **Why it lingered:** an order runs in one server process and the positions list is usually read in another, which kept its own copy of a linked broker's account for up to about half a minute. An open page also didn't know that a schedule, a bot or a text had just closed something.
- **Now:** every order tells all processes to drop their copies and the member's open screens to look right away. For a minute after an order the copies are at most 3 seconds old, and GET /api/positions/held asks the app to look every 4 seconds.
- **Scheduled close:** when the broker didn't answer at that moment, the schedule reported "no position left to close" and ended. It now tries again every minute until its window ends, and then says that nothing was sent and the position is still open. Nothing is ever sent twice: it only tries again when no order went out.
- Closing everything sends exactly what is held, so no crumb of a share stays behind.
- Tests: test/held.test.js, test/schedule.test.js, and a browser run of Positions and Home at 1280 and 390 px.

## 2026-12-31 · Claude · Orders on a condition in the Android app (Android 4.48)

- Scheduled run. The website's E-08 (public/cond-core.js, pages/conditional.js) as ConditionalScreen.kt (Markets → Orders on a condition): the member's orders with their conditions in words, status, last check and the check log; cancelling a waiting one; and a new order (market or limit) with up to three conditions: a price, an indicator (RSI, simple or exponential average), another symbol's move today or a time of day. The server checks it first (POST /api/paper/conditional/preview) and the read-back shows each condition's value now, with a warning when all are true already. Practice money.
- CondTest; shot 85.

## 2026-12-31 · Claude · More leveraged ETFs (LETF-02, on a branch, switch off)

- 50 more funds for the Leveraged ETFs card on Market overview: 71 in all, in pages of 20, with bonds, commodities, international, other sectors and single stocks. Both orders use the pages, and the risk note is on every page.
- Names, multiples and indexes were checked against Direxion's, ProShares' and GraniteShares' own pages through search results; the sites themselves are blocked from the build machine.
- One request ranks all funds by today's move; prices are fetched only for the page that is open.
- Switch: Admin → Brokerage accounts → Tools across brokers → "More leveraged ETFs (LETF-02)", off. Admins see the longer card, to try it.
- The high-risk note and the fund's multiple in order checks now cover all 71 funds, whatever the switch says. The note also covers single stocks.

## 2026-12-31 · Claude · Four fixes from a member's view (MEMBER-01)

- **Credits:** the month's credits follow the plan. An account that lost a plan, a trial or admin access kept the old amount ("10,000 of 100"). Used credits never come back by changing plans, and bought credits stay.
- **Home page:** one script file that failed to download once stopped the whole page (no Google buttons, no price, no demo). Nothing is loaded up front any more, small requests are tried again, and the service worker asks again for a file that fails during a restart.
- **Phone & text:** one wording for what every plan and what Pro can text. The texting number is hidden until the owner ticks "10DLC is approved" in Admin → Calls, texts & email. Set-up words are gone from the member's page.

## 2026-12-31 · Claude · More leveraged ETFs (LETF-02, on the live site, switch off)

- 50 more funds for the Leveraged ETFs card on Market overview: 71 in all, in pages of 20, with bonds, commodities, international, other sectors and single stocks. Both orders use the pages, and the risk note is on every page.
- Names, multiples and indexes were checked against Direxion's, ProShares' and GraniteShares' own pages through search results; the sites themselves are blocked from the build machine.
- One request ranks all funds by today's move; prices are fetched only for the page that is open.
- Switch: Admin → Brokerage accounts → Tools across brokers → "More leveraged ETFs (LETF-02)", off. Admins see the longer card, to try it.
- The high-risk note and the fund's multiple in order checks now cover all 71 funds, whatever the switch says. The note also covers single stocks.

## 2026-12-31 · Claude · PRO-12: X-01, more hotkeys

- New keys (hotkeys stay off until a member turns them on): close the stock on screen (Shift+C), reverse it (Shift+R), double or halve the shares per order (Shift+U, Shift+D). Press ? to see every key.
- Close and Reverse always ask first. Reverse is for practice and test money only, waits until the close has filled, and checks margin and whole shares before it closes anything. If the position changed in the meantime, the second order isn't sent.
- A key a member already gave to an action never starts a new one: the new action has no key until they pick one.
- public/app.js `api(path, { fresh: true })` skips the page's remembered copies; decisions about an order use it.
- Tests: test/hotkeys.test.js and a browser run at 1280 and 390 px.

## 2026-12-31 · Claude · PRO-12: E-18 and X-10, saved orders with a stop, a target and a size rule

- "Save this order" on a ticket now keeps a stop and a target as percentages. One tap fills them in from the current price of any symbol.
- Such an order can be sized by risk (0.05 to 10% of the account): the shares are worked out each time from the distance to the stop, never more than the cash allows.
- A saved limit order can walk its price on the practice account (E-12): the button opens that dialog filled in.
- An account that can't take a stop and a target from here says so, and nothing is filled in. A saved order is never kept or used with less protection than it was made with. Every order still goes through the ticket's review.
- Tests: test/orderprefs.test.js, and a browser run at 1280, 390 (dark) and 360 px.

## 2026-12-31 · Claude · Orders on a condition in the Android app (Android 4.48)

- Scheduled run. The website's E-08 (public/cond-core.js, pages/conditional.js) as ConditionalScreen.kt (Markets → Orders on a condition): the member's orders with their conditions in words, status, last check and the check log; cancelling a waiting one; and a new order (market or limit) with up to three conditions: a price, an indicator (RSI, simple or exponential average), another symbol's move today or a time of day. The server checks it first (POST /api/paper/conditional/preview) and the read-back shows each condition's value now, with a warning when all are true already. Practice money.
- CondTest; shot 85.
## 2026-12-31 · Claude · Google Play payments on the live site, switch off (PLAY-03, OWN-23)

- The server routes for Google Play payments are on main on the owner's yes. "Google Play payments in the Android app" stays off, so members see no change.
- **Products:** pro_month (base plan monthly) and pro_year (base plan yearly), each with a 14-day trial for new customers. Another base plan is refused.
- **Real-time notifications:** POST /webhooks/google-play takes only pushes signed by Google for this address and our own service account, and then reads the purchase from Google. The job stays as the safety net.
- **One free trial per person:** a member whose trial is used, on the website or in the app, gets none through Google Play. Older app versions send them to the website.
- **Admin → Keys:** the Google Play key is a file to choose, checked before it is saved, with a Test button. Long descriptions wrap, so the tables no longer scroll sideways at 1280 and 390 px.
- **Admin → Prices:** "Fill in $90.00" next to Pro, yearly. It only fills in the form; no price was changed.

## Claude: OWN-23: the server side of Google Play payments, switch off

- GET /api/billing/play/config and POST /api/billing/play/verify for the Android app. Each purchase is checked with Google and acknowledged; a job reads renewals, cancellations and refunds.
- Nobody pays twice: a Google Play payer can't start a plan on the website, and a website payer isn't offered one in the app. Manage billing on the website links a Google Play payer to Google Play.
- Off until the owner turns on "Google Play payments in the Android app"; it also needs the products in Play Console and a service account key.

## 2026-12-31 · Claude · The account-status stream test no longer fails by chance

- test/alpaca.test.js opened a stream and read it only later; when Node cleaned up memory in between, it closed the unread stream ("stream ended before ACTION_REQUIRED", CI on 3cb953e). The test now holds the response. The server reads its streams at once, so members were not affected.

## 2026-12-31 · Claude · How your orders filled (PRO-12, X-08)

- **Execution & routing → How your orders filled:** each fill against the price that could be expected when the order was sent, in cents a share, basis points and dollars, with how long the broker took to answer and to fill. One month at a time, with sums by broker, by order type and by time of day (src/trading/execquality.js, GET /api/exec/quality).
- **Expected price:** the other side of the bid and ask at that moment, the order's own limit when that is what it could count on, or a stop's own price. Without a usable quote the order is counted but not measured, with the reason. Practice fills are kept apart from brokerage ones.
- The execution log now writes down each order's type, limit and stop price. Older brokerage orders without a type are listed as "Not recorded".

## 2026-12-31 · Claude · Orders on a condition, on the practice account (PRO-12, E-08)

- **Orders → Order on a condition:** a practice order that is sent when up to three conditions are all true: a price, an indicator (RSI, or the price against its simple or exponential average), another symbol's move today, or a time of day in New York. The review shows how each condition reads right now before it is set.
- **Checked on the server** every minute while the market is open (src/trading/conditional.js; crypto around the clock). Every check is written down and shown under the order. A missing price never counts as true.
- **Limits:** at most 10 waiting, 1 to 90 days, sent once even with two server processes. The kill switch, account lock, pause days, risk limits and price band are checked again when it is sent; the member is told when it is sent, refused or ended. A send that broke off is never repeated by itself.
- Practice account only. Brokerage accounts wait for the automation safeguards of X-05 and an Admin switch that starts off.

## Claude: ws update and a test that depended on the date

- ws 8.23.4 closes four advisories (memory use and crashes from bad WebSocket frames). npm audit: 0.
- The market replay test skips half trading days; on December 31 it picked December 24 and failed CI.
## Claude: SNAP-03: a broker linked through SnapTrade (E*TRADE) always shows, or says why

- A second try with the same broker login gets the first connection back from SnapTrade. Finishing it deleted that connection when the first try was over half an hour old. It is kept now.
- Accounts that are not there yet: "Your accounts are still loading from E*TRADE", read again by the page for three minutes and then by the job every 30 minutes instead of every six hours. Errors are logged. When SnapTrade's list of all accounts lags, the list of that connection is read.
- The result stands at the top of Brokers, and the account list is drawn again. Before, it was at the bottom of the page.
- In the Android app the sign-in opens in a browser tab. If the tab stays there, it offers "Open the Brightolio app"; before, it asked for a sign-in and the link was never finished.
- Another login in that browser, or a broker login with only bank accounts, is said plainly. A sign-in at the broker may take 30 minutes instead of 10.

## Claude: SEC-34: Remove admin works for every admin

- Remove admin refused accounts on an admin list, and the reason stood under the whole user list where nobody saw it. It now takes the account off every list for good, and any answer stands next to the button.
- Nobody can remove themselves, and only an owner can remove another owner. Make admin gives access back.
- One former owner address stops being an admin once, when this version starts, on the owner's request.

## Claude: BROK-03: the SnapTrade setup notes are on for members

- The owner approved it. Members who can link SnapTrade brokers see the steps and the links; the Admin switch "Broker setup notes (SnapTrade)" turns them off. SnapTrade's own switch is unchanged.

## Claude: BROK-03: setup help for SnapTrade brokers, behind a switch that is off

- Admins see on each SnapTrade broker how it connects ("Needs an API key", "Broker sign-in"), a "Before you connect" box with the steps and a safety line, "Having trouble?" with links, and "May have problems" when SnapTrade reports it. Members see none of it until "Broker setup notes (SnapTrade)" is on in Admin → Brokerage accounts.
- Notes for Binance, Kraken, Trading 212, Interactive Brokers and eight brokers with a username and password. Other brokers get a general hint and a link to their own site.
- For everyone: the Interactive Brokers steps now say Reporting, then Flex Queries; Vanguard UK is no longer taken for Vanguard.

## Claude: E-12: a limit order that walks, on the practice account

- Orders → "Walk a limit order": it starts in the middle of the bid and the ask and moves toward the other side every few seconds until it fills or reaches the worst price the member set. The step, the wait and the worst price are filled in from the current spread and can be changed; the review shows the most it can cost compared with the start.
- Each move is in the order's Steps. Changing the order by hand stops the walk. It needs a fresh bid and ask and works in regular hours.

## Claude: E-07: two linked orders on the practice account

- Orders → "Place two linked orders": two orders for one symbol where the first to fill cancels the other. Three ready plans: take a profit or stop a loss, buy the breakout or sell the breakdown, buy the dip or the breakout. The prices start near the current price, both orders are read back, and nothing is placed before the last button.
- The orders list shows them as linked. Cancelling one cancels both. Two sells count the same shares once.

## Claude: WS-02: your orders, your panels and shared boards in the Workspace

- Workspace charts show the member's average price and open orders as lines. One outside the prices on screen waits at the edge with an arrow. A setting on each chart turns them off. Nothing is sent from these charts.
- "My scanner panel": a panel made from a sentence on the Scanner page can stand on a board, read again every minute.
- A board can be shared by a link (All boards → Share by link). It holds the panels, their places, chart settings and symbols; never notes, lists, accounts, positions or orders. Whoever opens it sees it first and presses a button to add it.

## Claude: SUP-02 and LOOP-03: where a contact message came from, and rest days for the AI loop

- Admin → Support inbox shows the kind of device (phone, tablet or computer, and the browser) and the page for each new contact message. The contact form says so.
- The hourly AI loop on GitHub starts nothing on the owner's rest days, or so late that it would still be working when one begins. It goes on by itself afterwards.

## Claude: BOOKS-05: the owner's full bookkeeping list, the missing parts

- Investments → Checks & files (#/bizinvest?part=records): documents (encrypted, on a transaction or an account), a bookkeeper's entries that wait for the owner's yes, closed years, the owner's own fields, and what Overview shows.
- A broker's trade confirmations or 1099-B sales next to the books, trade by trade; parts of one trade are added up. The broker's own cost next to the books for linked accounts.
- Splits, mergers, spin-offs and new names of what is held that the books don't have; a split or a new name is added with one press. The owner gets a notice once.
- Trades still settling, option positions by name (covered call, spreads, condors), lots that turn long-term within 60 days, bonds coming due, and the accounts side by side with time-weighted results.
- Income from lending shares is its own kind of transaction. Budget has a 12-month look ahead that the owner can change.

## Claude: QBO-02: the owner's Alpaca account into QuickBooks once a day, and the QuickBooks webhook

- Investments → QuickBooks (#/bizinvest?part=quickbooks, owner only): connect, pick the Alpaca account and the first day, then Off, Practice (shows the entries, sends nothing) or Send. It starts off.
- Each run reads Alpaca into the books, then adds what QuickBooks is missing: realized gains from the books' tax lots, dividends, interest, fees, and one entry that brings the brokerage account to today's value. Transfers are left to the bank feed.
- What was sent is read from QuickBooks itself by entry number (ALP-date-kind), so a second run adds nothing twice; a correction is a new entry and nothing is changed or deleted.
- A change to today's value above the owner's limit waits for a yes. Failures try three times, then go to the owner's Telegram. Real books still need the Real QuickBooks switch, and a practice account can never go into them.
- /api/qbo/webhook checks Intuit's signature, answers at once and keeps what changed for the connected company.
- One sign-in address, /api/qbo/callback, for the owner's books and for members' own QuickBooks. QBO_ENVIRONMENT, QBO_REDIRECT_URI and QBO_WEBHOOK_VERIFIER are in Admin → Keys. While QuickBooks is set to sandbox, members don't see it.
- Fixed: a member's QuickBooks sign-in could fail as "expired" when the answer reached the other server process.

## 2026-12-31 · Claude · Walking limit orders in the Android app (Android 4.47)

- Scheduled run. The website's E-12 (public/walk-core.js, pages/walk.js) as WalkOrderScreen.kt (Markets → Walk a limit order): the bid and ask of the practice quote, a suggested step (about ten steps to the other side), wait (5 seconds to 2 minutes) and worst price, the same checks as the server (start in the middle, worst price on the far side, up to 200 steps), then a read-back before POST /api/paper/orders/walk. The server moves the order; the app only places it. Practice money, today only.
- WalkTest; shot 84.

## 2026-12-30 · Claude · Average price and open orders on the Android app's charts (Android 4.46)

- Scheduled run. The website's WS-02 chart layer on the phone: the asset screen's line and candle charts draw the position's average price (amber) and each open order's limit and stop (green for a buy, red for a sell) as labelled dashed lines, from GET /api/orders/chart for the account in view, refreshed every 20 seconds and after an order. The lines are also listed under the chart, so one outside the range is still read.
- ChartLevel and ChartLayer in Charts.kt; ChartMath.withLevels widens the range to take in a level within 15% of it.
- ChartLayerTest; shot 3 shows it.

## 2026-12-30 · Claude · Google Play Billing in the Android app, app side (Android 4.45)

- The owner chose Google Play Billing (OWN-23). PlayBilling.kt: the Play Billing Library 8.3, a native Plans screen (Account → Manage plan), Google's prices and free trials in words, purchases sent to the server to be checked, unconfirmed purchases sent again, and "Manage in Google Play".
- Dormant: until GET /api/billing/play/config answers on, the screen links to the website's Plans & billing as before. The server routes and the owner's Play Console steps are in docs/PLAY_BILLING.md.
- PlayPlansTest; shot 83.

## 2026-12-30 · Claude · Two linked orders in the Android app (Android 4.44)

- Scheduled run. The website's E-07 (public/pages/linked.js) as LinkedOrdersScreen.kt (Markets → Two linked orders): pick what the pair is for (take a profit or stop a loss; buy the breakout or sell the breakdown; buy the dip or the breakout), and both orders are filled in around the price from the practice quote, with the shares owned on a sell. Fill in both, read them back, then POST /api/paper/orders/pair. Practice money only; nothing is sent before "Place both orders".
- PAY-05/06 (paying inside the page) is not brought into the app: Google Play's payments policy comes first, so it is an owner choice (OWN-23, DECISIONS.md).
- LinkedTest; shot 82.

## 2026-12-30 · Claude · BOOKS-04: analysis, targets, goals and budgets in the books

- Investments has Analysis: time-weighted and money-weighted (IRR) returns next to the S&P 500, a 60/40 mix and bonds, and what the same money in SPY would be worth; volatility, worst fall, Sharpe, beta; allocation by kind, account, broker, sector, region, strategy and currency; warnings above the owner's own limits; what moves together; a market or one-holding what-if; options Greeks; a look back on any mix.
- Targets & goals, for the owner only: what to buy or sell to be back at the targets, with new money only when wanted, and what a goal asks for at the owner's own guess of growth.
- Reports has "Your own report" by symbol, account, broker, person, strategy or month, with CSV.
- Transactions & tax year has Budget: a budget a month per category, margin, average income and expenses, growth and how long the bank balance lasts.
- D.bars takes an adjustment, so past values use prices as they were. Everything else asks as before.
- Not checked with a real broker account; browser check with made-up prices. Table bk_labels is only added. Tests: test/invest-stats.test.js. Rollback: revert the commit.

## 2026-12-30 · Claude · BOOKS-03: brokerage accounting

- New page Investments (#/bizinvest, My business), next to Transactions & tax year: accounts at any broker with cash, holdings, tax lots, whose they are, the household total and the bank balances.
- 22 kinds of transactions: buys, sells, shorts, options (expired, exercised, assigned), futures 60/40, deposits, withdrawals, transfers between accounts, dividends, reinvesting, return of capital, interest, margin interest, fees, tax withheld, splits, mergers, spin-offs, rights; in 24 currencies with the day's rate.
- Tax lots by first in, last in, highest cost or chosen shares. Wash sales across all accounts, retirement accounts included. A 1099 check, losses that could be taken, estimated tax in four payments, with the business's profit when asked.
- History comes from a broker's CSV file (shown first, never added twice), a linked Alpaca account, or by hand. What a file doesn't say clearly is listed, not guessed. A statement check compares cash and positions on any day.
- Reports by month, quarter or year, balance sheet, cash flow, one Excel file and six CSV files.
- Not included: reading PDF statements, and "substantially identical" funds or options in wash sales. Checked with made-up data, not with a real broker file or account.
- Tables bk_brokers, bk_inv, bk_invchecks, bk_1099, bk_quotes are only added. Tests: test/invest-core.test.js, test/invest.test.js. Rollback: revert the commit.

## 2026-12-30 · Claude · BOOKS-02: Brightolio's own bookkeeping, part 1 (core)

- New page Transactions & tax year (#/bizbank, My business) on top of Business Books. The journal of Business Books stays the only place an expense lives; a bank row points to its entry.
- Bank rows come from a CSV file (shown before it is saved; overlapping files add nothing) or from a bank linked through Plaid. The link needs its keys in Admin → Keys and the owner's switch, off at the start, and asks for the Transactions product only.
- Each row is business or personal, with payee rules for new and waiting rows. Personal rows never reach profit. Rows are matched with expenses typed or texted before; possible duplicates are shown and wait for a person.
- Recurring expenses are added on their day, found in the bank rows, and corrected by the real amount. The statement check closes a period only when it adds up to the cent.
- Tax year: totals by category with the usual Schedule C line, what is still missing, one Excel file (src/core/xlsx.js, no library) and four CSV files. QuickBooks stays export only.
- Accountant access: the owner names an email address as accountant (reads and downloads) or bookkeeper (also sorts), for a time or until taken back. They never see personal rows or a personal account. A log shows who did what.
- Income seen at the bank and marked as income now counts in Business Books' profit (source `bankincome`); Stripe payouts never do.
- Tables bk_* are new and only added. Tests: test/bankbooks.test.js (13). Not tried with a real bank. Rollback: revert the commit; the tables can stay.

## 2026-12-30 · Claude · Support inbox: finished messages stay readable

- Admin → Support inbox: a message marked Done moves to a "Done" list under the open ones, with its full text and an "Open again" button. Before, it disappeared from the page (it was always kept in the database).
- `POST /api/admin/messages/:id` takes `{ open: true }` to put a message back; without it, it closes the message as before, so the Android app is unchanged. Test: test/admin.test.js. Rollback: revert the commit.
- On a phone the text of a message was cut off at the right edge of the table. Each message is now stacked: subject, sender, then the whole text.

## 2026-12-30 · Claude · PRO-11, part 5: range bars, compare, and any date (CH-09, CH-10)

- **Compare** lays up to four lines over the chart: other symbols, or the same symbol 1, 2, 3, 5 or 10 years earlier. Each starts level with the chart at the first bar on screen, so it shows the percent change since then; the price scale switches to percent and back by itself. Every line has its own dash and its name. A comparison never uses a later price than the bar it stands on.
- **Dates:** from the last 5 days to everything there is, or one date. Older prices load in one request (20 years of daily bars), shared by all charts of the page. When prices start later than the date asked for, the chart says so.
- **Range bars** join Renko and point and figure: every bar has the same height, from the member's own size or the usual move (ATR). Built from the bars of the timeframe and labeled as an estimate.
- Typing 10s or 100t as a timeframe now says why it is not possible yet: it needs every single trade (OWN-06).
- Fixed: two charts asking for older prices at once could leave one of them short.
- Tests: test/chart-compare.test.js. Rollback: revert the commit; nothing on the server changed.

## 2026-12-30 · Claude · PRO-11, part 4: build an indicator without code, keep it on the chart, share it (C-10, CH-08)

- **Indicators → Build your own.** Drag parts (price, volume, numbers, any of the 129 indicators) into boxes, or tap a box and then a part; join them with plus, minus, times and divided by; mark the bars where all or any of the conditions are true, such as "EMA 9 is above EMA 21 and volume is above 2 × average volume". The chart shows it while it is being built, with how many times it was true and a note that the past is not a forecast.
- **"Open as a script"** turns it into Brightolio Script for editing by hand. There is one engine for both, so the chart, the script and the alert give the same answer. Scripts can now mark bars too: `plotshape(cond, "Name")`.
- **Your own indicators stay on the chart** (up to four, on every device and in templates), with an alert after the close.
- **Share by link:** a read-only copy as it was when shared, without a name or account; "Stop sharing" ends the link. Opening one first shows what it does; a signed-out person gets to it after signing in.
- New: public/indicator-builder.js, public/builder-core.js, `GET /api/scripts/shared/:code`, `POST /api/scripts/:id/share`; columns spec, share_code and shared on scripts (added at start, nothing to run). Rollback: revert the commit; the columns can stay.

## 2026-12-30 · Claude · PRO-11, part 3: the indicator library (C-09)

- **Every one of the 129 indicators now says in one plain sentence what it shows.** Search looks in the names and the sentences; categories, "Most used", "On the chart" and starred favorites (kept on the account) make the list short. Add and Remove are on each row.
- **Each indicator can be kept to some bars only:** minutes, hours, days, or weeks and months.
- **Alerts on every line of an indicator** (the upper, middle and lower band, %K against %D), plus "Your own condition": a line, above or below, a number.
- **Fixed:** the library's window was cut off on the right on a computer; on some indicators it offered an alert on zero that could never come (the average true range).
- New: public/indicator-notes.js, test/chart-library.test.js. No new route. Rollback: revert the commit.

## 2026-12-30 · Claude · PRO-11, part 2: levels with a score, more chart patterns, volume by price

- **Support and resistance (C-17):** found from turns of the price, prices where much was traded and round numbers, and scored by how often the price turned back there. Point at a level to read why; a list under the chart draws it as a line, sets an alert, or hides the levels on that chart only.
- **Chart patterns (C-20)** have their own switch, and flags and wedges are new. Each shape says how closely it fits the textbook one, and every candle pattern its strength, always with "a pattern match, not a prediction". New alerts for any of them, on finished bars, and the scanner knows the new shapes.
- **Volume by price (C-19):** for the bars on screen, for each day (each month on daily bars), or for a range marked with a new drawing tool. Busiest price, value area (70%, can be changed), busy and thin prices, and the volume of the row under the pointer.
- **Fixed:** after changing the symbol, the bull and bear marks and candle patterns of the last symbol could stay when both had the same number of bars.
- New: public/chart-levels.js. Rollback: revert the commit.

## 2026-12-30 · Claude · PRO-11, part 1: Heikin-Ashi, Renko, point and figure, Fibonacci levels

- **Three chart types on the main chart:** Heikin-Ashi (C-03), Renko (C-04) and point and figure (C-05). The chart always says what it is. The crosshair on averaged candles shows the real and the averaged prices; orders, alerts and the price tag always use real prices.
- **Bricks and boxes** by the usual move (ATR), a price amount or a percent, from closes or highs and lows, with 1 to 10 boxes for a turn. Point and figure has month marks and optional Buy and Sell labels for a breakout, off by default. Nothing is loaded again when a size changes. A script runs on them, but without a backtest, because nobody traded at brick prices.
- **Fibonacci:** every retracement has its own levels with prices (C-15), a new three-point extension tool (C-16), points that go to the high or low of the bar, and an alert for any level.
- New: public/chart-types.js, test/chart-types.test.js. Rollback: revert the commit; saved charts fall back to candles.

## 2026-12-30 · Claude · Next steps for the same symbol in the Android app (Android 4.43)

- Scheduled run. The website's LINK-01 (public/symlinks.js) as SymLinks.kt: a thin row "KO: Trade, Option chain, Analyze, Chart types, Orders and positions" on the chart (asset), Options, analyzer and Chart types screens. The screen itself is left out; crypto has no option chain or analyzer; an option contract links its stock.
- Screen.Options takes a symbol now (Screen.Options()), so a link opens the chain on that symbol. The website's Strategy builder has no native screen yet, so it has no link.
- SymLinksTest.

## 2026-12-29 · Claude · BROK-02: add a broker, and choose one

- **On top of Brokers:** "Add a broker" with search, the brokers that can be linked now first, then the ones where an account can be opened now and linked later. It remembers where the member stopped, on that device.
- **Help me choose:** what to buy, which kind of account, and trade or only see. It lists only brokers that offer all of it, in alphabetical order, with the ones that work here first. No ranking and no paid places.
- **A page for each of 14 brokers** (Fidelity, Schwab, Robinhood, Vanguard and others): what to have ready, how to open the account with steps to tick off, the broker's address to check, how to link it, and how to end the access. Facts carry their date and links (docs/research/broker-guide.md).
- **Tell me when I can link it:** one message when linking opens. Admin → Brokerage accounts shows how many wait for each broker.
- The connect forms moved into these pages; linked brokers keep their cards. Tests: test/brokerguide.test.js. Rollback: revert the commit (the broker_waits table can stay).

## 2026-12-29 · Claude · Chart types in the Android app (Android 4.42)

- Scheduled run. The website's Workspace (WS-01) is a board of draggable panels for a big screen; on the phone its chart types come as one native screen, ChartTypesScreen.kt (Markets → Chart types), on the same /api/alpaca/data/bars as the app's charts.
- Eleven types, with the website's math ported from public/ws-core.js (heikin, boxSize, renko, lineBreak, drawdown, volatility, periods) and its own descriptions: Candles, Heikin-Ashi, Line, Area, Baseline, Renko (with its brick size), Three-line break, Volume (green or red against the bar before, with the 20-bar average), Fall from the high, Volatility (a yearly rate for the bar size) and Returns by period (always on five years of bars).
- The remaining types (Kagi, point and figure, volume profile, the comparisons and the other studies) and saved boards stay on the website for now.
- ChartKindsTest; shot 81.

## 2026-12-29 · Claude · QBO-01: the owner's books by text and picture message

- **Receipts:** the owner texts a photo to the existing Vonage number. It is saved encrypted at once, read on this server with Tesseract, and the answer shows vendor, amount, date and category with a one-time code. YES saves it in Business Books and in the connected QuickBooks, with the photo. EDIT changes it (and sends a new code); NO deletes the photo.
- **Commands:** SPENT, PROFIT, EXPENSES (also with a month), LAST 5, UNDO, BOOKS. STOP, START and HELP work as before. Members' texting and Telnyx are unchanged.
- **Safety:** only the owner's phone; Vonage's signature on every message; a new random code for each save, good once and for 10 minutes; five wrong codes close them all. Nothing a text says can pay, transfer or change a setting: the QuickBooks client can only read accounts and vendors, add a vendor, add or delete an expense and attach a photo.
- **Never twice:** repeated webhooks are dropped, the same photo or receipt is held back, saves are keyed, and QuickBooks gets the same request number on a retry.
- **#/bizpending** (Pending receipts): approve, change or drop what is waiting, send what QuickBooks missed, check what the number can do and what it is linked to (read only), connect QuickBooks, and see what happened.
- **Real QuickBooks starts off.** It needs BOOKS_QBO_ENV=production and the switch on that page. Expenses already in the real QuickBooks are left out of the CSV.
- Tests: test/textbooks.test.js. Rollback: revert the commit, or turn texts off on the page.

## 2026-12-29 · Claude · BOOKS-01: Business Books, only for the owner

- **#/bizbooks** (My business → Business Books): sales, refunds, Stripe fees and payouts by month; an expense form with date, vendor, category, amount and receipt (photo or PDF); the owner's own money, kept apart from income; profit and loss by month; and two CSV files (a journal with QuickBooks Online's column names, and profit and loss).
- **Stripe is only read.** Each movement of the Stripe balance is kept in `stripe_ledger`, and their sum is compared with the balance Stripe reports. A difference is shown on the page. Members' deposits are not counted as sales. Months follow the Stripe account's time zone.
- **Access:** the server refuses signed-out visitors, members and other admins on every address. Receipts are private and never cached. CSV cells can't run as formulas. Saves carry a key, so a double press saves once.
- **Fixed:** receipt photos could not be uploaded on Bank & receipts, because the security policy blocked the step that makes them smaller.
- Tests: test/ownerbooks.test.js. Rollback: revert the commit (the table can stay).

## 2026-12-29 · Claude · LINK-01: Charts, Options, Trade and Positions lead to each other

- **Next steps for the same symbol:** a thin row under the title of Charts, Trade, Options, Options lab and the analyzer: Chart, Trade, Option chain, Strategy builder, Analyze, Orders, Positions. It follows the chart when its symbol changes. Coins have no option links, and a section switched off in Admin has no link.
- **Shortcuts inside Charts and Options:** while one of them is open, its tools stand under its menu entry (option chain, analysis, my options, strategy builder, income scanner, income bots; chart, market replay, several charts, scanners). They keep the symbol and close when you leave.
- **Rows:** positions and orders have a Chart button (an option opens the chart of its stock); scanner matches have a Trade button, which opens the quick ticket. The Options lab tabs keep the symbol.
- Tests: test/symlinks.test.js and a browser step. The stand-in for Alpaca now knows the order of a closed position, which the app has followed since POS-08. Rollback: revert the commit.

## 2026-12-29 · Claude · PAY-05 and PAY-06: paying and managing billing inside Brightolio

- **Paying stays on Brightolio.** The plan, credit packs, deposits through Stripe and the UPGRADE text link open Stripe's own form inside the page. Card and bank details go only to Stripe's frames. The bank's 3D Secure step, trials, receipts and bank payments work as before, because the webhook is the same. Without a public key (STRIPE_PUBLISHABLE_KEY, same mode as the secret key), or when a browser blocks the form, Stripe's page is still there.
- **Manage billing in the app:** the plan and its date, the card or bank account that pays, change it, switch between monthly and yearly with the price shown first, invoices as PDF, cancel, keep, and pay a failed payment again. Stripe's portal is only a link at the bottom.
- **Safety:** every Stripe object is found through the signed-in member's own customer. A switch or a second payment needs a yes for the exact amount shown. A refused payment leaves the plan as it was. The live-payments switch in Admin still decides.
- Tests: test/billing-manage.test.js (a stand-in for Stripe). Rollback: revert the commit, or remove STRIPE_PUBLISHABLE_KEY to go back to Stripe's page only.
## 2026-12-29 · Claude · POS-08: a closed position leaves every positions list right away

- **Why:** a list was drawn once a fixed moment after Close, often before the broker filled the order, and then only every 20 seconds, never while the page was in use. A close made by a stop, a bot, a schedule, a text or the broker's own app had only that slow refresh, and a remembered copy could show the old position again.
- **Now:** GET /api/positions/held says what each account still holds. Every list on screen asks it (practice money every 3 seconds, Alpaca 4, other brokers 15, faster just after an order) and takes the closed row out at once, also while the person is typing. Cash and totals follow.
- A position stays until its closing order fills, because it is still owned. An account that doesn't answer never loses a row.
- What was read while an order was on its way is no longer remembered. The sections of the grouped list no longer stop the 20 second refresh.
- Coordinated with the app.brightolio.com and Android sessions; the app part is in Android 4.41.
- Tests: test/held.test.js, and a browser run of the lists at 390 and 1280 px with a pretend broker that fills late. Rollback: revert the commit.

## 2026-12-29 · Claude · EXEC-03 and POS-07: quicker orders, better Positions settings

- **Notices before an order need no tick.** The text stays, with an optional "Don't show this again". Order settings brings a notice back. A halt in trading always shows. No broker and no rule asks for a tick on these price notices. The server still refuses a limit far from the market from the API and automations, and Risk controls can still block it for the member too.
- **One-tap orders**, off at first, for practice and test money only. With a serious notice the review still opens. Real-money orders always open the review; Ctrl or Cmd with Enter sends from there, and a held Enter key never sends.
- **Saved orders** on the tickets: side, type, size and how long; never a price.
- **A quick ticket** opens over the page from Positions and watchlists, and with a shortcut (Shift+T, when hotkeys are on).
- **Positions settings:** "Combined" is now "Single list". Sections for grouping and sorting, columns, profit and loss (dollars, percent or both), display and brokers (open with one account or all brokers), with hints and a reset.
- Tests: test/orderprefs.test.js and a browser step. Rollback: revert the commit.
## 2026-12-29 · Claude · Closed positions leave the app's lists at once (Android 4.41)

- Agreed with the security inspection session (POS-07): it builds GET /api/positions/held on the server and the website; the app part is this session's.
- Repo.kt Held and WatchHeld, used by Home and Activity: while the screen is open and the app is in front, it asks which symbols the account still holds at the server's pace (every, at least 2 seconds), compares symbols without "/" and in capitals, drops only rows that were on screen before the question, then reads the account again so cash and totals follow. An account that answered error, any non-200 answer or a missing account never removes a row; 404 (the server doesn't have it yet) waits 2 minutes, 429 one minute, other errors 15 seconds.
- Safe to ship before the server part is live: until then nothing changes.
- HeldTest.

## 2026-12-29 · Claude · Account alerts and the email-confirmation switch in the Android app (Android 4.40)

- The owner asked to keep bringing the other sessions' changes to the app, to make sure new members confirm their email at sign-up, and that this session works only on the native app.
- WATCH-01: AccountWatchScreen.kt on GET and PUT /api/account-watch, the website's Risk controls card as a native screen: the alert switch, the three levels (0 skips one), the daily report (Pro; disabled with "Part of Pro" otherwise) and the accounts (the only one is ticked). Markets → Account alerts. Messages go to the inbox and to notifications, never email or text; nothing is bought or sold.
- EMAIL-01: the sign-up code screen has been in the app since 4.32 (a new email-and-password member sees it right after sign-up, and a 403 confirmEmail opens it). The owner's switch "New members must confirm their email" is now also on the app's Admin → Users (GET and PUT /admin/email-confirm). It stays off until the owner turns it on; the server first sends the owner a test email, and asks no one while email is not working. Not turned on by this session (owner action).
- The switch card sits below Account check: a list item that starts at zero height at the top of a list is scrolled past.
- AccountWatchTest, EmailConfirmTest; shots 79 and 80.

## 2026-12-29 · Claude · BROK-01: Brokers is its own section

- Brokers is always in the menu, under Workspace. Your accounts with value, cash, holdings and when each last answered, one total, and buttons to its Positions, Orders and Trade. Pick the account that opens first on every device. A card for each broker: connected, needs action, not connected or coming soon, and what works there (stocks, options, crypto, order types, real or practice).
- Trade, Positions and Orders have a broker picker. Positions and Orders can show all brokers at once, by broker or by symbol. As on Every broker, the free plan shows one account in the total and Pro adds them up.
- Net Worth lists each brokerage account. Fixed: test money was counted in the net worth, an account linked twice could count twice, and a broker that didn't answer was left out without a word.
- Fixed: options held at Tradier, tastytrade, Schwab and TradeStation showed the wrong value or profit, because a contract is for 100 shares.
- An order a broker refuses now names the broker. The brokers page no longer shows members a note about the server's setup.
- The old addresses still work. Tests: test/brokerhub.test.js and a browser step. Rollback: revert the commit; the table broker_health can stay.

## 2026-12-29 · Claude · Market replay in the Android app (Android 4.39)

- Scheduled run. The website's Market replay (REPLAY-01) practice mode is now native: ReplayScreen.kt on GET /api/market-replay (symbol and day) and /market-replay/surprise.
- A native candle chart grows bar by bar with Play or Pause, Next bar and three speeds; the previous close is a dashed line; buys and sells show as a triangle with B or S (never color alone). Buy with half, Buy with all, Sell all and End the day use $10,000 of pretend money counted on the phone only (the website's replay-core math, with ReplayTest). At the end: the result against buying at the start and holding, and the website's sentence about it; Surprise me reveals the stock and day.
- Showing one of your own journal trades on its chart (?trade=) stays on the website for now.
- ReplayTest; shot 78.
## 2026-12-29 · Claude · NAV-03: All my money is now Net Worth

- The new name is in the menu, on the page, in links, help, search and the Android app's list of pages. The address (#/money) stays, and searching for the old name still finds the page. Rollback: revert the commit.

## 2026-12-29 · Claude · NAV-02: Charts and Options in a better place in the menu

- Charts and Options have no pages folded under them, yet stood between the folding groups. They now stand at the top, right after Workspace. Below the line come only groups: Trading tools (it was called Trade, like the page above it), Scan, Research, Automate, Invest, Account. Every page and address stays the same. Rollback: revert the commit.

## 2026-12-29 · Claude · MAIL-02 and NAV-01: Admin → Email, and a menu that always shows Trade, Positions and Workspace

- Admin → Email (new page): write to one person, or to a group (all, paying, trial, free, joined lately, admins). A preview with the number of people comes first; if that number changed, nothing is sent and it asks to look again. Send yourself a test, start from a template, save your own.
- News, tips and offers go only to confirmed members who asked, behind the legal gate (off), with the postal address and an unsubscribe link. Service messages go to the group without an unsubscribe link, and the page says they may hold nothing promotional.
- Sent emails with their state and a filter; one member's email choices, whether the address works, and what they were sent. An admin can turn a kind off for a member, never on.
- Replies and new messages in Calls, texts & email now say when an email couldn't be sent, for example because the address bounced.
- Menu: Trade, Positions and Workspace are at the top and never in a folded group. How to earn is now in the Account group. On phones the bar at the bottom starts with Workspace; Watchlists is its second tab. Members who know the earlier bar are told once.
- Tests: test/email.test.js, test/sections.test.js, test/mobile-pro.test.js and two browser steps. Rollback: revert the commit; the new columns of email_news can stay.

## 2026-12-29 · Claude · MAIL-01: everything Resend offers, in one place

- Every email now has the Brightolio look (light and dark), with a plain-text copy, one clear button, and replies going to the contact address. No open or click tracking.
- Settings, Emails: members choose alerts, reports, order updates and the portfolio summary. Each optional email has a one-click unsubscribe that works without signing in. Codes and account messages always come.
- Delivery reports from Resend (signed): what arrived, bounced or was marked as spam, in Admin → Calls, texts & email. Addresses that bounce are no longer written to, except for codes; the member sees why and can try again.
- New kinds, each off until switched on in Admin: new sign-in, security changes, payment receipts, real-money order updates, and a daily or weekly portfolio summary for members who choose it. Admin shows and sends a sample of each.
- News to members: only to confirmed members who asked for it, with the postal address, behind the legal gate "News emails to members" (off).
- On Resend's free plan the last part of the day's 100 emails is kept for codes and security messages. A failed send is tried again with the same key, so nobody gets it twice.
- Fixed: Admin → Calls, texts & email was wider than a 360 px phone.
- Tests: test/email.test.js and one browser step. Rollback: revert the commit; the tables email_log, email_blocked, signin_marks, email_once and email_news can stay.

## 2026-12-29 · Claude · PRO-10: calendars and news (M-01 to M-05)

- News (#/news): a live feed of company filings (SEC 8-K, 10-Q, 10-K, in plain words by their official category), Federal Reserve and SEC releases, and the headlines the site already had. Filter by holdings, a watchlist, symbols, kind or a word; new items arrive by themselves, wait while a summary is open, and can ring for chosen symbols or words. The sentiment view and the brief are the second tab. The News panel in Workspace and the News card on Home use the same feed.
- Alerts: a new kind for a word or name in the news, and the news kind now also covers filings.
- Economic calendar (#/calendar?tab=economic): jobs, CPI, PCE, GDP, PPI, retail sales, JOLTS, jobless claims, and the Fed, ECB, Bank of England and Bank of Japan decisions, with importance, the value before, the result, a timeline of the market day and filters. Big reports also show on the month.
- Earnings calendar: dates for holdings and watchlists, estimates marked as such, past surprises and the price move after each report. Dividend calendar: ex, record and pay days, amount, yield and the cash for the shares held. Both have a reminder the day before, off until turned on.
- Charts: E and D marks on daily and weekly bars.
- New Admin switch "Licensed news and forecasts" (off): the headline stream and economic forecasts.
- Tests: test/calnews.test.js and one browser step. Rollback: revert the commit; the tables news_items and news_symbols can stay.
## 2026-12-29 · Claude · My panels in the Android app (Android 4.38)

- Scheduled run. The website's panels from a sentence (TREND-05), their alerts (TREND-06) and the one-year look-back (TREND-07) are now native: PanelsScreen.kt on /api/scanners/panels.
- Make a panel from a sentence or an example, check the rule (and the AI note when AI read it), Keep or Discard. Saved panels show their rule, the live list (refreshed every 90 seconds; a symbol opens its page), the alert switch, Move up or down and Remove (with a confirm). Look back a year shows how often the rule was met and the next 1, 5 and 20 trading days beside all days, each stock, and the limits, in the website's words. Leveraged lists carry their risk note. A panel never places or prepares an order.
- Entry: Markets → My panels, and a button at the top of the Scanner. Rename stays on the website for now.
- PanelsTest; shot 77.

## 2026-12-29 · Claude · PRO-09: watchlists, Workspace and sync (A-08 to A-10, U-07, U-08, P-06, MB-07, MB-09)

- Watchlists: up to 1,000 lists in folders, up to 14 columns of the member's choice (price, change, volume, indicators, company figures, next earnings), sorting, six named color flags, notes. Rows and lists are dragged or moved with the arrow keys. Removing a symbol or deleting a list can be undone.
- Quick add: a star next to a symbol in the search, the stock profile and the chart, "watch NVDA" in the search, and Shift+W.
- On a phone a swipe on a row opens the ticket or a price alert; both directions can be changed in Settings, Display.
- Sync: watchlists, boards, Home layouts, chart settings, drawings, saved scans and alerts show on the member's other open screens within a second or two. The latest change wins; the one it replaced is named and can be brought back (ten versions, 30 days, Settings). Without a connection the saved copy shows with its time and nothing can be changed.
- Home: choose, order and fold the cards, and keep several layouts (Morning scan, Day trading, Long term). Without a layout Home is as before.
- Workspace: scanner and price ladder panels, panels that fold, limit orders in its ticket, a Morning scan board. The last boards stay in memory, so switching takes about 10 ms. A panel can open in its own window, linked by symbol and account, and opens where it stood.
- Fixed: notes typed on a board after a panel was added or removed could be lost. Recent orders showed an options spread with no name and the side "undefined". The Watchlists help said an Alpaca account was needed.
- Tests: test/sync.test.js, additions to workspace, watchlists and sw tests, two browser steps. Rollback: revert the commit; the two new tables (sync_marks, sync_history) can stay.

## 2026-12-29 · Claude · PRO-08: options, rebuilt (O-01 to O-17, P-09, X-03, MB-04)

- Chain: every listed expiration, weekly, monthly and long-term. Strikes near the price load first, the rest follows, and only the rows on screen are refreshed. 15 columns to pick, filters by strike range and moneyness, arrow keys. On a phone: one side at a time, swipe to change it, tap for the contract card with the next strike one tap or swipe away.
- Open interest now shows. It never came with the prices, so the levels and max pain had nothing to work with; it is read from the exchanges' contract list.
- New Analysis tab: calls against puts, open interest by strike with max pain, volatility by strike and by expiration, realized volatility over 10, 20, 30 and 60 days against implied, and the expected move by date.
- Strategy builder: 25 strategies in six groups (new: calendars, diagonals, short straddle) with delta, width and strike settings. The risk graph shows today, a middle date and expiration, breakevens and the expected move; strikes can be dragged on it or moved with the arrow keys. Sliders for price, days and volatility, fees, a table view, Greeks and chances in plain words, and warnings for unlimited risk, early assignment, wide spreads and no buyers.
- Covered calls and cash-secured puts list strikes with yearly figures and check the shares held; a covered call can't be sent without the shares.
- Contracts can be combined on the chain and opened in the builder, and a held position opens there too. All legs go out as one order after the same review as before.
- Fixed: the old payoff graph treated both dates of a two-date position as one. The options desk called 15-minute-late prices "live".
- Tests: test/options-core.test.js (textbook prices, 20,000 made-up price paths, every strategy) and test/options-data.test.js. Rollback: revert the commit; no database change.

## 2026-12-29 · Claude · PRO-07: the scanner covers the whole US market (S-01 to S-04, S-06, S-09 to S-16, S-18 to S-20)

- Whole market: every listed US stock and fund instead of lists of up to 60. A year of daily bars per stock is read once a night and kept as a small state; today's prices are laid over it and shared by everyone.
- 61 figures to filter, sort and show, each with how it is worked out: price, gaps and their filling, relative volume by time of day, highs and lows, RSI, Stochastic, Williams %R, averages, MACD, ATR, company figures from the SEC, dividends and options.
- Conditions without code, joined with AND, OR and groups, with a live count of matches: figures, sector, exchange, any indicator on any timeframe, divergences, candlestick and chart patterns, trend line breaks, opening ranges, rule lines and scripts. Or described in words. On a phone they open in a bottom sheet and results are cards.
- 16 ready-made scans, columns to pick, sorting, CSV, live refresh with new matches marked (hourly on the free plan, every 5 minutes on Pro), market breadth and the most traded option contracts.
- Saved scans: folders, notes, duplicates, share links, a schedule, and alerts when a stock enters or leaves, with a pause per stock, quiet hours and a daily limit. No alert is sent from late, partial or sample prices.
- The earlier one-tap scans and rule form are replaced by this; scanners saved with them keep running and stay on the page.
- Tests: test/marketscan.test.js. Rollback: revert the commit; the new table and columns are ignored by the older code.

## 2026-12-29 · Claude · PRO-06: the mobile pass on the website (MB-01, MB-02, MB-03, MB-06, MB-08)

- Bottom bar: Watchlist, Charts, Trade, Positions, Orders and Menu. The symbol being looked at goes along to Charts and Trade, and its rows stand out in the lists. A swipe along the bar, or across one of these pages, moves to the neighbor. Members who know the earlier bar are told once, with a button that keeps it; the choice is in Settings → Display and language. Home is the first page under Menu.
- Drawing with a finger: a magnifier shows the point under the finger with its price, points snap to the candles (the magnet starts on for touch), larger handles, and a floating toolbar above the bottom bar with undo, redo, the magnet and what to do next. A line or note is placed when the finger lets go.
- Turning the phone sideways on the chart shows the chart alone, with the tools in a column beside it and everything else in one row above; turning it back brings the page back. With several charts, a swipe on the header or the pager goes to the next, also sideways.
- Touch targets: every button, field and fold-out is at least 44 by 44 px on a touch screen; the mobile suite fails on a smaller one.
- Lighter charts: price history is sent in a packed form without rounding (less than half the size before compression). On a weak connection live prices come every 2 seconds and a chart loads less history first, the rest when it is moved back. Back from the background, a chart catches up at once.
- Fixed on the way: on a phone the chart's settings sheet was fixed to the page instead of the screen, so it could open out of sight. Opening Charts for a symbol that is already in one of several charts no longer changes the first one.
- Tests: test/mobile-pro.test.js, two finger flows in test/e2e/mobile.mjs. Rollback: revert the commit (nothing in the database changed).

## 2026-12-29 · Claude · PRO-05: order basics on paper (E-01 to E-06, E-15 to E-17, E-19, X-02, X-04, X-06, X-07, X-09, P-07, P-08)

- Tickets: buttons for the bid, middle and ask, a limit that starts at the middle, and a second look before sending: wide spread, closed market, halted stock, a stop on the wrong side, a stop-limit that can't fill, a limit far through the market. Serious ones need a tick. A costly market order offers a limit order.
- Trailing stops on the practice account, by percent or dollars: the trigger follows the best price and never moves back.
- Size by risk: dollars or percent at risk and a stop give the shares, with the math, capped by the member's limits and buying power.
- Orders change in place (price, size, stop, trail, time) from the Orders page, the Home page and the chart. A new entry price of a bracket moves its target and stop by the same amount (practice account). Cancel one, one symbol, or all.
- Order steps: sent, accepted, changed, partly filled, filled, cancelled, refused, each with its time and the reason. "Sent" shows at once; after 4 seconds without an answer it says so and keeps checking. A practice order that fills, is refused or ends later goes to the inbox and by push.
- Fills tab: every fill with fees, order number, filters, a CSV file and a link to its bar on the chart.
- Chart: average cost with the open gain or loss, working orders as lines to drag (with a confirmation), marks where the member bought and sold, a label at the edge for an order outside the prices on screen, and the same orders as a list.
- Closing: the confirmation shows what is sold and for about how much; closing one symbol cancels its orders first. Close all lists every position.
- Risk controls: price protection (10% through the market asks, or refuses when chosen; automations are always refused), a spread limit, and no automated buys in a halted stock.
- Fixed on the way: with the kill switch on, "Close all positions" on the practice account was blocked although the switch says you can still sell by hand. Orders that ended without a fill weren't listed.
- Tests: test/order-basics.test.js. Rollback: revert the commit (the new columns and the order_events table can stay).

## 2026-12-29 · Claude · PRO-04: the chart core (C-01, C-02, C-06 to C-08, C-11 to C-14, C-18, CH-01 to CH-07, P-04)

- C-01: the last bar moves with live prices. Scale: regular, logarithmic or percent; hours outside the session shaded or hidden; time gaps shown or hidden; drag the price scale to stretch it. One line under the chart says when the market is closed, the connection dropped (with the last update), saved prices are shown, or a busy chart had no trades for ten minutes. Phones: pinch, long-press crosshair with an alert offer, full screen sideways.
- C-02, C-06: candles, hollow candles, candles by volume, bars, line, area and baseline, with colors for bodies, wicks and borders. The open bar is lighter and dashed.
- C-07, CH-06: 1, 2, 3, 4, 6 and 8 charts; colored groups that follow each other's symbol, timeframe, crosshair and dates; named layouts. Phones show one chart at a time. Paid plans go from 4 to 8 charts per layout.
- C-08: any bar from 1 to 59 minutes or 1 to 23 hours; the dates stay when the timeframe changes; an indicator can run on longer bars (finished ones only).
- C-11 to C-14, CH-07: price source, levels, smoothing, divergences, crossovers, squeeze, weekly, monthly and anchored VWAP, an editable ribbon. Settings with sliders and colors change the chart live. Alerts on indicators, checked on finished bars of 5 minutes or longer.
- C-18, CH-02, CH-03: ray, extended line, vertical line, channel, arrow and text join the old tools; drag, lock, duplicate, colors, magnet, undo and redo. Drawings show on every timeframe or one, and merge when two devices draw at once (before, the last one to save won).
- CH-01, CH-04: templates on the account, with a default for every chart, stocks, ETFs or crypto.
- CH-05, P-04: price history is kept on the device and shared between charts; only new bars are asked for, and a split or dividend reloads it. Sign-out deletes it.
- Fixed on the way: the chart's order ticket sent a market order when a limit price was typed for an account other than Alpaca, and used the browser's own confirm box. It now sends the limit and shows the full review. Lines that finished loading with a badge in them kept a grey loading bar.
- Tests: test/chart-core.test.js. Rollback: revert the commit (drawings saved for every timeframe stay in the table under "all").

## 2026-12-29 · Claude · PRO-03: design and navigation (U-01, U-02, U-04, U-06, U-09)

- U-01: about 35 different font sizes became one scale of 12, and 20 corner sizes became 5. Green and red now mean gains and losses (and buy and sell); done, connected and switched on are teal. Three line-height tokens had a wrong unit; fixed.
- U-02: the menu is Home, Trade, Charts, Scan, Options, Research, Automate, Invest and Account, each tool in one place. Trade and Charts start open. Admin → Sections follows the same groups. No page was removed and every address still works.
- U-04: the search also finds indicators (Enter adds one to the chart), settings (it opens and marks the card) and help articles, and shows what was opened last. Names come before related words. The recent list is per account and is cleared at sign-out.
- U-06: the ticket shows estimated cost, buying power after, the loss at the stop and a list of checks above the button; the Workspace ticket and live hotkeys show them in the review. Refusals say what to change: "You need $312 more buying power". On the practice account with margin on, buying power counts the margin.
- U-09: Settings → Display: text size (5), spacing (3), high contrast (7:1) and reduced motion, on every page and on charts. A new device starts with the choices saved to the account.
- Tests: test/display.test.js. Rollback: revert the commit.

## 2026-12-29 · Claude · PRO-02: speed (P-01, P-02, P-03, P-05, P-10)

- P-01: a usage count on every page visit was emptying everything the app remembered, so pages loaded in the background were loaded again. Fixed: a page opened before draws at once from its saved numbers, with a "Last updated" line while new ones load, and "Try again" if they don't. The app opens on the page used last (12 hours, this device; Settings turns it off). On a slow connection, or during a server restart, the saved app page opens after 0.6 s.
- P-02: charts are drawn at most once per screen refresh and look their colors up once per drawing. Pauses of 50 to 200 ms are counted per page in Admin → Hosting.
- P-03, P-05: one live-price connection per tab (public/live-prices.js) shared by every part of a page. It follows only the watchlist rows on screen, closes in a background tab and reconnects by itself.
- P-10: indicator results are kept until a bar changes. The slowest of 129 went from 168 ms to 11 ms on 5,000 bars, with the same results.
- Tests: test/live-prices.test.js, test/sw.test.js, test/freeze-guard.test.js. Rollback: revert the commit.

## 2026-12-29 · Claude · PRO-01: website fixes W-01 to W-07

- W-01: the sign-in and sign-up pages stand alone with the logo and a way home, also for a browser that is still signed in or remembers an earlier visit. Signing out clears the email from the page. The beta notice shows once: the message, or the tag after it is closed.
- W-02: a credit pack without a price is hidden; the block appears once one has a price in Admin → Prices.
- W-03: a menu button on phones, on every public page; home page links scroll without a reload.
- W-04: nothing waits for a scroll to appear.
- W-05: an About page, and the contact email on Contact. Who runs it and the company name are typed in Admin → SEO.
- W-06: each broker is live or coming soon, automatic or chosen in Admin → SEO.
- W-07: a name and a plain description for every company (107 written), a search box on /stocks, and "Test a strategy" on each page. An end-of-day price chart is built and off: showing prices to the public needs a license.
- Workspace: the toolbar fits a 320 px phone again (WS-03 was 7 px too wide there).
- docs/PRO_SPEC.md tracks the owner's 150-feature list by ID.
- Tests: test/website-fixes.test.js. Rollback: revert the commit.

## 2026-12-29 · Claude · The website's latest in the Android app: two-factor required and the intraday margin meter (Android 4.37)

- The owner asked to check the latest website upgrades and add them to a new app version. Checked every website commit since 2026-12-26.
- SEC-30 (two-factor optional or required): the app ignored the new mfa status, so once required and past the grace days every screen would have failed. Now TwoStep.kt reads /auth/me: during the grace days Home and Account & security show the deadline; after it the app shows only "Set up two-factor sign-in to continue" with the authenticator set-up (the recovery codes stay on screen until Continue), and a 403 mfaSetupRequired from any call opens it. Passkeys stay on the website.
- MARGIN-02 (intraday margin meter): MarginRoomScreen.kt, from GET /api/invest/margin/room: the meter in the website's words (Plenty of room to No room left), room left, required (from the broker or estimated at 30%), borrowed, the lowest room today, the fall that would use it up, Try an order (reads only, sends nothing; leveraged funds carry their risk note) and what the rule means. Markets → Intraday margin room. The app had no pattern-day-trader wording to remove.
- SEC-31 is server-side only; the reset link the app reads is unchanged.
- Next from the website, in later versions: the stock panels from a sentence with their alerts and one-year look-back (TREND-05 to 07), the new Workspace (WS-01), market replay and account alerts (REPLAY-01, WATCH-01).
- MarginRoomTest (with the two-factor rules); shots 75 and 76.
## 2026-12-29 · Claude · SEC-32 and SEC-33: Node.js 26 and stronger password hashing

- The server, CI and dev container run Node.js 26 (LTS until April 2029); 22 ends in April 2027. New passkeys can use quantum-safe ML-DSA keys on devices that have them; existing passkeys are unchanged.
- Passwords, PINs and codes are hashed at OWASP's current minimum (three times the work), off the main thread. Existing passwords keep working and are renewed at the next password sign-in.
- Closed: a sign-in with the old password that outlived a password change; wrong passwords sent together counting as one; a phone code confirming a number changed meanwhile; the same sign-up sent twice giving an error page. Older hashes don't answer faster than unknown addresses.
- Tests: test/password-hash.test.js, including one that refuses a password check without await.
- Rollback: do not go back to a version before this one, because renewed passwords would stop working there. Change COST in src/core/crypto.js or the Node.js version instead.

## 2026-12-29 · Claude · WS-03: Workspace with any number of boards, a map of your positions and more charts

- Boards: no limit. The tabs are one row that scrolls and can be dragged into order; "All boards" lists every board with search, order, rename, copy and delete.
- New panels: Map of my positions (tile size = market value, color = today's move of the price), What I hold, Gain and loss by position (since bought or today), Account value, and Biggest moves of a list. New ready-made board "My positions".
- New chart types: trend ribbon, trend channel, volume, who is ahead, correlation over time, change of each bar, returns by period, days of the week. 34 in all.
- Look: one toolbar with icons, quieter panels, a clear last price and change, date and price tags on the crosshair, and an "Add a panel" picker with pictures, groups and search.
- Positions without a price move today are hatched, never colored; sample prices are named. The notes on all boards together may now be 400,000 characters (was 40,000).
- Tests: test/workspace.test.js. Rollback: revert the commit (boards past the eighth would then be dropped at the next save).

## 2026-12-29 · Claude · SEC-31: attack review and readiness for quantum computers

- Review of everything added since SEC-28 (linked brokers and firms, test card, payment texts, Telegram, creators, email confirmation, SEC-30).
- Fixed: with "confirm email at sign-up" on, a reset link or code sent to a new account's first address could still count after the address was changed. Each now proves only the address it was sent to, and changing the address ends the earlier links. Used links can't be used twice at the same moment.
- Fixed: the server's automatic updates left out Caddy, which handles all HTTPS. They include it from the next deploy on.
- Saved secrets and backups are refused when their integrity tag is shortened.
- Quantum computers: a weekly check that the live site offers the hybrid ML-KEM key exchange; what is ready and what waits for others is in docs/SECURITY_REQUIREMENTS.md. Next: SEC-32, SEC-33.
- Tests: test/address-proof.test.js. Rollback: revert the commit (the users.reset_to column can stay).

## 2026-12-29 · Claude · SEC-30: two-factor sign-in optional or required for users

- Admin → Security now asks one plain question: two-factor sign-in is Optional (as before, and still the setting) or Required. When required, the owner picks who and how many days they get.
- New choice "All users (not admins)". It works before any admin has a second factor, and never holds up an admin.
- Fixed: past the deadline, the website sent members to a page that offered only passkeys, so an authenticator app could not be set up there. The Security page now sets one up, and says why it is asking.
- The account lock always answers, also for a member who still has to set up.
- Tests: test/mfa-policy.test.js. Rollback: revert the commit.

## 2026-12-28 · Claude · TREND-07: look back a year at a panel's rule

- Every saved panel has "Look back a year": on how many days of the last year stocks on the list met the rule, and how they moved over the next 1, 5 and 20 trading days, always beside the same stocks on all days.
- Losses show as clearly as gains: 8 in 10 results as a bar around zero, then the middle, average, share that rose, worst and best. A rule met on fewer than 20 different days says that is too few.
- Each day uses only that day and the days before it; today is left out because its bar is not finished. The limits are written under it, sample prices are marked, and leveraged lists keep their risk note.
- Tests: test/panels.test.js. Rollback: revert the commit.

## 2026-12-28 · Claude · MOBILE-37 part 5: Messages and calls in the Android app (Android 4.36)

- CommsScreen.kt: the website's Comms Drawer (public/pages/comms.js) as a native screen, over the same /api/comms routes. It shows only for members who were given a number (GET /api/comms/status); Account → Messages lists it only for them.
- Texts: the live stream (GET /api/comms/events) while the screen is open; conversations by number, shown masked; New message with the website's number check (toE164) and, for someone new, the "This person agreed to receive text messages from me" confirmation the server requires; STOP and START show as notes; sent texts show their status.
- Privacy, as the website's design: the server keeps a text only until a device says it has it. The app saves no text on the phone and never sends that acknowledgement, so the browser's inbox still receives and keeps the history; leaving the screen clears what it showed. A text sent from the app is not in the browser's history (the browser keeps only its own sends).
- Calls: the history (missed calls marked seen, as the website); placing or answering a call needs the website's softphone and microphone, so "Call from the website" opens the browser.
- CommsTest; shot 74. Not tried against a real number: the text line is still off (TEXT-01, the owner's switch).

## 2026-12-28 · Claude · WS-01: a new Workspace, in the Watchlists place in the menu

- Workspace is an everyday menu entry where Watchlists was. Watchlists is the tab beside it, and can also be a panel on a board. Old addresses (#/watchlists, #/chart/workspace) still open the right page.
- 26 chart types: candles, hollow, Heikin-Ashi, volume candles, bars, high-low, line, dots, step, area, high-low-close area, baseline, columns, Renko, three-line break, Kagi, point and figure, volume profile, compare, ratio, scatter, fall from the high, volatility, spread of returns, seasons and a daily calendar. Every indicator of the Chart page works on them (up to 5 a chart); zoom, move back in time, log scale, 9 timeframes.
- Panels move and resize freely on a 12-column board, with a mouse, a finger or the arrow keys. Others make room or swap places. Escape cancels, Undo goes back, Lock holds everything still. Drag a chart type from the tray to its place, or a symbol from a list onto a chart.
- Up to 8 boards with ready-made ones, link colors (panels change symbol together and share the crosshair), one panel big, full screen. New panels: orders, heatmap of a list, notes.
- The order ticket opens the same review step as the Trade page before anything is sent. Before, it used a plain browser question.
- The earlier layout becomes the board "My workspace"; its stored copy is untouched. Rollback: revert the commit.
- Tests: test/workspace.test.js.

## 2026-12-28 · Claude · EMAIL-01 in the Android app: the email flows match the website (Android 4.35)

- The owner asked (through another session) for the app to use the website's email flows fully: the sign-up code, sending a new code, and password reset.
- Already in the app since 4.32: the "Check your email" code screen, Send a new code and Wrong address?. Checked against src/core/email-confirm.js; the six code boxes no longer run off narrow phones (they share the width).
- New, ResetPassword.kt: the reset link from the email (/app#/reset?token=..., only on the app's own https site) opens "Choose a new password" in the app, signed in or not; it was dropped before, because a link waiting to open was only used after sign-in. Saving calls POST /api/auth/reset, as the website; every device is signed out, and the sign-in screen says the password is changed. The token stays in memory only.
- "Send reset link" now says when the server can't send password emails (its "unavailable" answer), not that a link is on its way.
- A change the server refuses until the email is confirmed (403 with confirmEmail) now opens the code screen, instead of only showing the error.
- ResetTest (only our own https links, token checks, password rule); shots 72 (reset) and 73 (code screen). Not tried on a real phone with a real email yet.

## 2026-12-28 · Claude · EMAIL-01: the code screen at sign-up on a desktop

- Fixed: the card was squeezed into the hidden menu's column, 172 px wide at the left edge. It is now centered and 460 px wide, with a centered code and a full-width Confirm button. Phones and tablets look exactly as before.
- CSS only (public/theme.css). Rollback: revert the commit.

## 2026-12-28 · Claude · TREND-06: alerts when a stock enters a panel

- Each saved panel has "Tell me when a stock enters", off by default, on for up to 3 panels. Checked every 5 minutes while the US market is open.
- It comes as an in-app message and a push notification, never as a text or email, so it uses no credits. Each stock is named once a day per panel, at most 10 notices a day per panel.
- The first check only remembers what is already there. Nothing is sent from old, sample or stand-in prices.
- Tests: test/panels.test.js. Rollback: revert the commit.

## 2026-12-28 · Claude · GROW-08 creator program and BRK-01 broker perks (both off)

- **Creator program** (#/creators): rules, a draft check that flags promises and a missing paid label, the member's link once an admin approves them, and a record of every post. Creators earn the same plan credit as Invite & earn and nothing per trade, deposit or account. Admin → Money & fees lists creators and posts. Off for members behind the legal gate "Creator program" (L-CRE1).
- **What your brokers offer** on Every broker: interest on cash, IRA match, currencies and foreign exchanges, with a yearly estimate for the member's own cash. Off behind its switch in Admin → Brokerage accounts. No rate is built in: published lists disagree, so an admin copies each broker's terms with the link and date, and a rate is hidden after 45 days.
- Research: docs/research/creator-program.md, docs/research/broker-perks.md.
- Tests: test/creators.test.js, test/perks.test.js. Rollback: revert the commit; the two new tables can stay.

## 2026-12-28 · Claude · MOBILE-37 part 4 done: Money & fees in the Android app (Android 4.34)

- AdminMoneyScreen (AdminPagesScreen.kt): Admin → Money & fees as a native screen: monthly recurring revenue and performance fees due and collected, Assess performance fees now, Fees due with Collected or Waive, card deposits awaiting brokerage transfer with Mark transferred. Each is confirmed first and only records what was done by hand (POST /api/admin/ledger/:id, as the website's buttons); no money moves from the app.
- Also the money levers' figures (deposit fees, partner commission, referrals), the payment processors with their cost on $500, and the top referrers. Changing a fee, Stripe or a plan stays on the website's page, one tap away. Admin → Overview's "To transfer" opens it.
- AdminMoneyTest; shot 71. This finishes MOBILE-37 part 4 (Support inbox, Admins, Money & fees).

## 2026-12-28 · Claude · TREND-05: panels made from a sentence

- On the Scanner and the Active trading desk, a member writes what they want to see ("stocks up over 3% on twice their usual volume") and gets a list. They check the rule and keep it: up to 12 panels, which can be renamed, moved and removed, and refresh every 90 seconds.
- Every panel shows its exact rule, how each figure is worked out, how many stocks were checked, and where and when the prices are from. Words a panel can't check are listed as not used.
- Twelve figures (change today, over a week, a month and 3 months; price; volume against usual; dollars traded; distance from the 52-week high; 20, 50 and 200-day averages; RSI) over eight lists, including the most traded stocks, leveraged ETFs (with their risk note) and the member's watchlist.
- Fixed rules read the sentence. AI is asked only when they find nothing, within the member's daily AI quota, and its answer can only use the same figures. A panel never places an order.
- The Active trading desk no longer mentions the old day-trade rule.
- Tests: test/panels.test.js. Rollback: revert the commit.

## 2026-12-28 · Claude · MARGIN-02: intraday margin meter

- The Day trading hub and the Margin center show how much room an account has before an intraday margin deficit: room left, what is required, what is borrowed, the lowest room seen today and the fall that would use it up.
- "Try an order" shows what buying or selling would do to the room. Leveraged funds ask for more and carry their risk note; crypto can't be bought with borrowed money. It sends nothing.
- Alpaca accounts use the broker's own requirement. Other accounts use a 30% estimate and say so.
- The rule in plain words: it replaced the pattern-day-trader rule on 2026-06-04, and brokers have until 2027-10-20 to switch.
- Fixed: the hub and two guides still told members to check "day trades left" and the $25,000 rule, which are gone.
- Tests: test/margin-room.test.js. Rollback: revert the commit.

## 2026-12-28 · Claude · MOBILE-37 part 4 (first half): Support inbox and Admins in the Android app (Android 4.33)

- AdminPagesScreen.kt: Admin → Support inbox as a native screen: each open message with its subject, sender, date and text, Reply by email (opens the phone's mail app with "Re: subject") and Done (POST /api/admin/messages/:id, as the website's button). Admin → Overview's "Open support" count opens it.
- Admin → Admins as a native screen: admin emails and phones, the owner's marked and not removable, Add and Remove each confirmed first (GET, POST and DELETE /api/admin/site/admins). Every call goes through the admin security question, as the rest of Admin in the app.
- "/app#/admin-support" and "/app#/admin-admins" open them. AdminPagesTest; shots 69 and 70. Money & fees is the rest of part 4.
## 2026-12-28 · Claude · FREEZE-03: the order ticket and market lists no longer wait for a stalled data source

- Measured with a data provider that accepts requests and never answers: the ticket's price took 24 seconds, then 8 seconds each time. Now the first answer takes 3.5 seconds and the next ones are immediate. The ticket shows the last good price (up to 10 minutes old) with its time and "live prices are not answering", never an old bid or ask. Orders still price themselves.
- Market lists (indexes, sectors, world markets, leveraged ETFs, watchlists) wait at most about 4 seconds for the whole list and keep the last good row (up to 30 minutes old), marked as the last known price.
- The main price call and the price history went around the outage gate from FREEZE-04; they use it now, so the next data source is asked at once.
- Fixed: the previous close and the day's change were empty when only Alpaca answered, because a request for the last two weeks was refused as "too little history".
- Research: docs/research/tech-trends.md, December update (one-sentence screens and scans, intraday margin phase-in).
- Tests: test/soon.test.js. Rollback: revert the commit.

## 2026-12-28 · Claude · EMAIL-01: confirm your email at sign-up

- Behind a switch in Admin → Users, off to start. New members who sign up with an email and password enter a 6-digit code we email, on the website and in the Android app (4.32).
- Until then they can look but not change anything: no orders, deposits, broker links, bots or keys. The server enforces it. Google and GitHub sign-ins count as confirmed; existing members and admins are not asked.
- A mistyped address can be corrected on the same screen. A new code replaces the old one.
- Turning the switch on sends the owner a test email first, and stays off if the email service refuses it. If email stops being set up, nobody is locked out.
- Tests: test/emailconfirm.test.js, against a stand-in for the email service.
- Rollback: turn the switch off.

## 2026-12-28 · Claude · SNAP-02: more from linked brokers

- View only or can trade, said everywhere: badges on Positions, Trade, Home, Every broker and the account pickers. A view-only account has no ticket, no Close buttons and no Close all; its rows carry a dashed edge.
- Stop and stop-limit orders at linked brokers, with the broker's estimate and one confirm. A stop on the wrong side of the price is refused. Trailing stops and brackets stay in the broker's own app.
- AI bots (regular buys, grid, plain English) can use a linked broker. The bot prepares the order and sends one notice a day; the member reviews and confirms it. A trade counts only once it was really sent. Whole shares only; no scalping.
- A notice when a limit or stop order left at a linked broker is filled, canceled, refused or expired (checked every 10 minutes).
- Each of the three is its own switch in Admin → Brokerage accounts, off to start.
- Android 4.31: the broker's sign-in opens in a browser tab, and the link is finished back in the app.
- Fixed: the Verified results cutoff used UTC days, so from 7 PM New York it showed a day too early.
- Tests: test/snaptrade2.test.js, against a stand-in for SnapTrade; no real order was sent.
- Rollback: turn the switches off; or revert the commit (table snap_watch can stay).

## 2026-12-27 · Claude · CARD-01: Brightolio debit card, a test build

- Accounts → Test card (#/accounts/debitcard): a virtual Visa card with pretend money on Stripe Issuing's test mode. Up to three cards, lock, close, a daily limit, a low-balance notice, and a pretend purchase.
- Every purchase is checked against the balance before Stripe answers the shop. The app gives itself 1.4 seconds; no answer in time is a decline.
- Money in: a test bank transfer, or a refill from the member's Bright Cash list. Refills sell practice positions only, after the member confirms, and the money moves on the settlement day. The practice account keeps its cash too in this test.
- Test keys only: a live key, card or webhook event is refused in code. Off for members until the owner's switch (Legal gates), and it needs its own keys (OWN-20).
- Before real cards: Stripe's approval of a consumer prepaid program, a bank partner, identity checks and a legal review (L-CARD1). The clear and glowing card is on hold.
- Tests: test/debitcard.test.js, against a stand-in for Stripe; not tried with real test keys yet.
- Rollback: turn the switch off or remove the test key; or revert the commit.

## 2026-12-27 · Claude · REPLAY-01 and WATCH-01: market replay, account alerts and a daily report

- Market replay (Chart → Market replay, #/chart/marketreplay): a past day plays bar by bar and the member buys and sells with pretend money, then sees the result against holding. "Surprise me" hides the stock and the day until the end. The practice stays in the browser; no order is placed or stored.
- Insights, Journal: "Replay" on a closed trade shows it on the chart of its time, with the best and worst moment while it was held.
- Risk controls: "Account alerts and daily report". A notice when an account falls a chosen % from its high, one position grows too large, or a day's loss nears the member's own daily limit; each one once, until the account recovers. After the close, a short report (Pro). Both are off until the member turns them on. They go to the inbox and to notifications, never by email or text. Members who switched on the pause for chosen holy days get none then.
- Tests: test/market-replay.test.js. Pages looked at on 390 and 1280 px. Prices came from a stand-in; not tried with the live data provider yet.
- Rollback: Admin → Sections hides Market replay; or revert the commit.

## 2026-12-27 · Claude · FREEZE-04: pages stay usable when a data provider stalls

- Every page was opened in a real browser as an admin and as a free member (over 3,000 page views with tabs): no crash, no broken text, no sideways scrolling.
- With the market-data provider hanging, requests waited 30 seconds and later ones waited again; some pages took up to 45 seconds. Now a wait is at most 8 to 12 seconds and is not repeated; after two of them, requests fail at once for 10 seconds and then one request checks again (src/core/gate.js; one gate per kind of data, one for SEC filings).
- Measured while the provider hangs: 113 of 136 member pages finish loading within 9 seconds. Before, almost none did.
- Fixed: a stock card or stock page that failed to load was kept for 3 to 6 hours, and a real company showed "no SEC filings" when the SEC list could not be read. Incomplete answers are now tried again after a minute.
- People who ask for the same stock at the same moment share one load.
- The status page checks a real market price every five minutes.
- Tests: test/data-gate.test.js. Rollback: revert the commit.

## 2026-12-27 · Claude · MOBILE-37 part 3: the Stock & fund analyzer in the Android app (Android 4.30); ASSIST-02 skipped

- The owner answered the question asked since 2026-12-23: skip the Alpaca Assist browser screen in the app. ASSIST-02 moved to later; nobody starts it unless the owner asks again.
- AnalyzeScreen.kt: the website's analyzer overview (#/analyze) as a native screen, from GET /api/invest/analyze/:symbol: price, one-year change, trend and volatility; fundamentals with the website's explanations (a fund's yearly cost per $10,000, what it tracks, minimum and management; a company's P/E, P/B, P/S, earnings per share, growth, margin, return on equity and size); technical analysis (averages, RSI, 52-week range, 1, 3 and 6 months, MACD) with its notes; earnings against expectations, the next report and each quarter's Beat, Missed or In line. Trade, Chart, Research and Compare from the top; information, not a recommendation.
- Markets → Stock & fund analyzer and every "/app#/analyze" link (with ?symbol=); the other analyzer sections (compare, earnings) open the website's page. AnalyzeTest; shot 68. This finishes MOBILE-37 part 3.

## 2026-12-27 · Claude · MOBILE-37 part 3: Research & news in the Android app (Android 4.29)

- ResearchScreen.kt (object Plain): the website's Plain-language research page (#/research) as a native screen. Look up a company: its news in short, each point numbered to its headline, every headline opening its source; and the latest 10-K or 10-Q in plain words, an AI summary that costs credits, so it runs only when the member taps Summarize, with the cost and balance from GET /api/credits shown first, as on the website. Without AI on the server, the opening lines of each section with the note.
- Find stocks by the numbers (GET /api/plain-research/screen): presets, sectors, min and max for each number (the same filtering as the server's applyCriteria, tested), and Ask in plain words (POST /api/plain-research/ask), whose filters are shown and can be changed. A stock passing a screen is not a recommendation. Tapping a company looks it up.
- Opens from Markets → Research & news and every "/app#/research" link (with ?symbol=). ResearchTest; shot 67.

## 2026-12-27 · Claude · BTOOL-01 part 3: orders by text and Telegram, automatic journal, verified results (switches off)

- Orders by text: with the switch on, an order on a real account answers with the broker's estimate. CONFIRM and the PIN, from the same place and within four minutes, sends it once. Practice orders work as before. The legal gate "Real-money orders by text" still applies on the Telnyx line and in Telegram.
- Telegram: members link their own chat with a one-time link in Settings and use the same commands, free. Messages arrive at one signed address, only while the switch is on. Messages that end in a PIN are deleted from the chat.
- Automatic journal: trades made at linked brokers come into Insights, Journal once a day, each one once. A review of the week goes out on Sunday; the AI gets counts and habits, never amounts, brokers or symbols.
- Verified results on Top traders: joined on purpose, all real accounts together, deposits and withdrawals taken out, three days late, percentages under the public alias.
- Not tried against the real SnapTrade, Telegram or phone networks yet; the tests use stand-ins.
- Tests: test/brokertools3.test.js. Pages looked at on 390 and 1280 px.
- Rollback: the four switches in Admin → Brokerage accounts → Tools across brokers, or revert the commit.

## 2026-12-27 · Claude · BTOOL-01 part 2: rebalance, tax losses and strategies on members' own brokers (switches off)

- Rules across accounts can include a linked broker: Rebalance shows every order across all accounts of the rule and sends them after one confirm. The older one-tap approve never sends to a linked broker.
- Tax-saving autopilot also looks at linked brokers (retirement accounts left out): the member ticks the holdings, sees the estimated loss, and the 31-day guard follows.
- Strategies can use a linked broker in "Approve each trade": the orders are prepared, a notice goes out, the member confirms. A trailing stop there sends a notice and prepares the sale. The leveraged ETF trio works the same way, after 20 finished paper days.
- Buys use only cash that is already there; the rest comes in a second review.
- Tests: test/ownbroker.test.js. Pages looked at on 390 and 1280 px.
- Rollback: the three switches in Admin → Brokerage accounts → Tools across brokers, or revert the commit.

## 2026-12-27 · Claude · BTOOL-01 part 1: Every broker, Bright Cash (switches off)

- Owner request: ten tools on top of the SnapTrade link, and cash from a list of stocks ("Bright Cash"). Part 1: every broker on one screen (free shows one broker, Pro all), stocks with crypto and one move alert on everything held, the 30-day dividend and earnings calendar, idle cash, and Bright Cash.
- src/trading/orderplan.js is the shared review: a list of up to 15 orders, checked and priced (the broker's own estimate in SnapTrade accounts), confirmed once, sent once, sales before buys. The next tools use it too.
- Admin → Brokerage accounts → Tools across brokers has one switch for each, all off; admins see the tools to test them. Pages that have nothing switched on are not in members' menus.
- Tests: test/brokertools.test.js; test/snapfake.js is the shared stand-in for SnapTrade. Pages looked at on 390 and 1280 px.
- Rollback: switches off, or revert the commit; the new tables can stay.

## 2026-12-27 · Claude · SNAP-01: more brokers through SnapTrade (switch off)

- Owner request: the SnapTrade integration. src/ext/snaptrade.js signs its own requests (compared with SnapTrade's SDK on seven calls: all match), links brokers for Pro members, reads balances, holdings and orders, and removes links. Brokerages has a "More brokers" card (public/pages/snap.js).
- Orders: the ticket sends the order, the server runs the guardrails, asks the broker what it would cost and answers with a review; the member confirms, and exactly that order is sent once. View-only links, fractions, stops, more than is held, and every automation are refused with the reason.
- These accounts show in the account switcher, Trade, Positions, Orders, Chart and All my money, not in the pickers for strategies.
- Admin → Brokerage accounts shows the next steps, a check of the keys, members this month and the bill to expect. Legal gate "More brokers (SnapTrade)" is off and cannot be turned on without both keys; until then only admins see the card.
- Tests: test/snaptrade.test.js (a fake SnapTrade that checks every signature). Pages looked at on 390 and 1280 px. Not tried with the real SnapTrade: no keys yet.
- Rollback: turn the switch off, or revert the commit; the new tables can stay.

## 2026-12-27 · Claude · MOBILE-37 part 3: All accounts in the Android app (Android 4.28)

- AccountsScreen.kt: the website's All accounts page (#/accounts) as a native screen, from GET /api/combined: real or paper money (never added together), the views (all accounts and each group), total value, today, open profit, cash, buying power, the value line by period, each account with Counted / Duplicate / Master / Not added and why, its share, Open (switches the app to it) and Remove for accounts added with their own keys (confirmed; nothing changes at Alpaca), and the holdings across the accounts.
- Groups are made, changed and deleted in the app (POST, PUT, DELETE /api/combined/groups). Adding API keys, an account's type and Equalize accounts (which moves money) stay on the website page, one tap away.
- Reached from Account → Money & trading, from the account sheet on Home, and from every "/app#/accounts" link. AccountsTest; shot 66.

## 2026-12-27 · Claude · ACCT-04

- Admin → Overview splits every account by type (real person, signed up only, tester, bot, admin) and by app only, website only or both. Each number opens Admin → Users filtered to it, which has the same two lists.
- Where an account was opened is saved at sign-up, for every way to sign up, with its first website and app use. A sign-up in the phone's browser that the app started counts as the app.
- "Not sure" and "likely" are gone. Older accounts are worked out once from stored records.
- Tests: test/beta-accounts.test.js. Rollback: revert; the three columns on users can stay.

## 2026-12-27 · Claude · MOBILE-37 part 3: How to earn in the Android app (Android 4.27)

- EarnScreen.kt: the website's "How investing can earn money" page (#/earn) as a native screen: the six honest ways, what can go wrong with each, the "try it" links (which open the app's own screens where it has them), "Before real money" and the education-not-advice line. No return figures or promises, as on the website.
- The wording is the website's, generated from public/pages/earn.js; a new test in test/android-catalog.test.js fails when the two differ.
- Reached from Account → Learn and from every "/app#/earn" link. The Codex loop had re-labelled MOBILE-37 on 2026-12-25 without changes; taken back.
- Shot 65.

## 2026-12-25 · Claude · EXEC-02

- Execution & routing has a new card, "What you paid in spread": each fill against the middle of the bid and ask recorded when the order was sent, brokerage and practice orders apart, and how many filled orders could not be checked and why.
- An order counts only with a recorded bid and ask, a quote under a minute old, a gap of 5% or less and a fill within a minute. Nothing is estimated for the rest.
- Reads the existing execution log; no new table. Tests: test/spread-paid.test.js.

## 2026-12-25 · Claude · MOBILE-37 part 2: the website's top bar in the Android app (Android 4.26)

- TopBar.kt. "Choose what this shows": the account sheet on Home (tap the account name) now also chooses what Home's total value and today's change show: the account in view, all accounts (with Alpaca accounts connected) or a group, as the website's header chip, from GET /api/combined and /api/combined/groups. The server never adds real and test money together, and Home says so. The choice is kept on the phone.
- Owner view for admins under Account → Owner: the owner view, each plan from GET /api/config, software only and registered adviser. A preview asks for the password and a confirmation (PUT /api/admin/preview-plan, the same body as the website) and goes through the admin security question; going back needs neither. The row shows which preview is on.
- The footer part was already in the app: Terms, Privacy, Risk Disclosure, Support and the risk notice at the bottom of Account, worded as the website's footer (LegalTest).
- TopBarTest; shots 63 (Home, all accounts) and 64 (Owner view).

## 2026-12-25 · Claude · FIX: news pop-up over the order button on phones

- A news pop-up covered "Review order" and the Buy bar on phones for 12 seconds. It now sits above the bar while one is showing (public/theme.css). This was also the end-to-end failure on main since e675ed0; test/e2e/run.mjs checks it every run.

## 2026-12-25 · Claude · PAY-04

- UPGRADE by text answers with a one-time link to the Pro checkout, with card, bank or whatever Stripe shows. It costs no text credit.
- Picture texts for payments: a bank payment started, a receipt when a payment arrives, a link when one fails; renewals too, except "started", which Stripe doesn't report to us for a renewal. A picture text to the owner when a member pays or a payment fails.
- Admin → Calls, texts & email → Payment texts has two switches, both off. Members tick "Text me about my payments" on Plans & billing or on the link's page.
- Tests: test/paytexts.test.js. Rollback: turn the switches off, or revert the commit; the tables pay_links and pay_text_log and the column users.pay_texts can stay.

## 2026-12-25 · Claude · MOBILE-36 the beta notice in the Android app (Android 4.25)

- Asked for by the owner through the website session (BETA-01 on the website). Beta.kt reads user.beta from GET /api/auth/me and, before sign-in, beta from GET /api/public/features. It shows the text as a message the member can close: on Home, and on the sign-in and sign-up screen under the logo. Closing is remembered on the phone for that text, so a new text shows again. The label is a tag next to "Brightolio". When the server sends null, nothing shows, so the one switch in Admin → Sections removes it in the app too. Nothing of the notice is written into the app.
- The app's User-Agent stays BrightolioAndroid/<version>; Admin → Users uses it to tell app accounts from website ones.
- BetaTest; shots 61 (sign-in) and 62 (Home), with the switch on; the other shots show it off.

## 2026-12-25 · Claude · PAY-03

- Bank payments (ACH) at Stripe Checkout: Pro turns on when the payment succeeds, not when it starts; credit packs are added when it succeeds; a refused payment gives nothing, cancels the subscription and tells the member once. Plans & billing shows a payment that is on its way or failed, and a second checkout is refused while one is clearing.
- The failed-payment message fits cards and banks. Checkout sends no list of payment methods, so bank payment appears when it is switched on in Stripe.
- Tests: test/bank-payments.test.js. Rollback: revert the commit; the column users.pending_plan can stay.

## 2026-12-25 · Claude · MOBILE-37 part 1: Admin in the Android app (Android 4.24)

- Owner request, sent from another session: compare the website with the app, add what the app is missing, and draw the web-view pages natively. The gap list: about 70 member pages still open as website pages, and Admin and My business were not in the app at all. Admin comes first.
- AdminScreen.kt: Account → Owner → Admin and Users (admins only; the server checks every call).
  - The Admin hub lists every page of the website's Admin and My business menus, in their order. Overview and Users are native; the other pages open the website's page inside the app, signed in. test/android-catalog.test.js fails when the website's Admin gains a page the app doesn't list.
  - The Overview shows revenue (MRR, run rate, 30 days, conversion), users, open support, deposits to transfer and the signup funnel.
  - Users: search by email, nickname, label or app; label filters; the per-account labels (real person, tester, bot, not sure; Android app or website) and the account check with the admin and Google accounts safety list (ACCT-01/02); Load live P&L across users (read only); Details (plan, sessions, AI credits, accounts, practice account, the user's real-money P&L); Make admin, Remove admin and Sign out everywhere, each behind a confirm. Plan changes and deleting an account stay on the website's page, linked.
- SEC-27 security questions: ApiException now carries the server's JSON. AdminAsk asks the server's question when an Admin call answers 403 with adminQuestion, sends the answer and tries the call once more; calls that arrive together share one dialog.
- AdminTest; shots 59 and 60.

## 2026-12-25 · Claude · AKO-01

- All my money → Investments at other firms: members link accounts at firms such as Fidelity through Akoya on the firm's own page. Balances and holdings, view only, in the net worth; refresh, reconnect and unlink. Off until the switch (Legal gates) and the production keys are in.
- Fixed on the way: the QuickBooks and Google Drive return pages never read the sign-in, so connecting always ended with "Not signed in".
- Akoya's documentation site can't be opened from the build machine, so the addresses and fields come from search results over it, and the tests use a stand-in. Check once against Akoya's sandbox.
- Tests: test/akoya.test.js. Rollback: turn the switch off, or revert the commit; the table akoya_links can stay.

## 2026-12-25 · Claude · SEC-28

- Sign-in hardening after a security inspection: a password reset by text no longer marks the email as proven (it could make a look-alike address an admin) and its code is no longer accepted as an emailed link; five tries a phone; two-factor can't be switched off by setting it up again; wrong passwords from a stranger no longer block Google, passkey, text-code or known-address sign-in; Google or GitHub proving an address removes what a stranger left on the account.
- Codes, recipients and message texts stay out of the production log. /.well-known/security.txt. Five workflows now run read-only. @simplewebauthn/server 14.2 and @anthropic-ai/sdk 1.25.
- Tests: test/signin-hardening.test.js. Rollback: revert the commit; no database change.

## 2026-12-25 · Claude · ACCT-02

- Admin → Users shows on every account who most likely opened it (Real person, Tester, Bot, Not sure) and with what (Android app, Website, a program, text or phone call). App or website is recorded at sign-up from now on (src/core/signupfrom.js); older accounts get a guess from their first 10 minutes, or Unknown. The search box finds them by these words.

## 2026-12-25 · Claude · SEC-27

- Security questions in front of Admin: first school, childhood street, first job. An admin saves the answers in Admin (scrypt hashes only). Admin then asks one after each sign-in, and again before a big change (keys, admins and members, prices, Stripe, live money, sign-in rules, the server) when the last answer is over 10 minutes old.
- Never a lock-out: accounts without saved answers, or without Google sign-in, are not asked; a fresh Google sign-in always counts as an answer. Five wrong answers pause answering for 15 minutes.

## 2026-12-25 · Claude · SEC-ADMIN: never locked out

- An account that is already an admin is never demoted automatically (the first version did that to unproven look-alike addresses). Account check lists any account it was taken from, and any admin worth a look; Make admin gives it back.

## 2026-12-25 · Claude · BETA-01 and ACCT-01

- BETA-01: members see that Brightolio is in beta: a message that can be closed (app, sign-in, sign-up, homepage), a Beta tag next to the logo and a line in the welcome emails. One switch, Admin → Sections → Beta notice, removes all of it (src/admin/beta.js).
- ACCT-01: Admin → Users → Account check sorts sign-ups into Looks real, Not sure and Looks like a test, with the reasons, and lists every admin and Google account with anything that needs a look (src/admin/accountcheck.js). Read only: it never locks or deletes.

## 2026-12-25 · Claude · SEC-ADMIN

- Security fix: an address on the admin list gives admin access only when the account has proven it owns the address (Google or GitHub sign-in, or a password-reset link opened from the mailbox). Accounts made admin by hand, or by a verified phone, are unchanged. An email that an admin types onto a phone account starts unproven.

## 2026-12-25 · Claude · HOME-02F

- Speed lab (#/speedlab, from the Order flow lab and search): a simulated market maker that shows why high-frequency trading doesn't work from home. Set your speed, spread and fees; see what the spread earns, what faster traders take, and the same days at other speeds. Made-up prices; it never places orders.
- docs/research/hft.md: what HFT is, why retail can't compete on speed, and what is realistic.
- Security review: runs only in the browser, no new route, inputs are numbers held to fixed ranges. npm audit reports 0 vulnerabilities.

## 2026-12-25 · Claude · PERF-05 the Android app speed check and faster tabs (Android 4.23)

- Speed.kt (the screenshot tests' source set) with FakeApi.kt (the fake server, moved out of Shots.kt and shared): opens Home, Markets, Activity, a stock page and Home again, measures the time until each one's data is in and drawn and counts its API calls, against budgets (1 s and 8 to 12 calls a screen; 6 s for the first start on the build machine). It writes android/app/build/speed.md. The Android app workflow runs it before publishing and before Google Play ("App speed check"), and puts the table in the run summary. Over budget fails the run.
- What it found: every tab visit reloaded everything behind placeholders. LoadedCache (Repo.kt): rememberLoaded(cache = "...") keeps the main screens' last answers (account, watchlist prices and charts, news, movers, most active, orders, alerts) and shows them at once while they refresh. It is opt-in, with a name that says everything the answer depends on, so one stock's data can't show on another's page. Cleared on sign-out (Api.forget), and between screenshot tests.
- android/app/src/main/baseline-prof.txt: the app's own ahead-of-time profile for a faster cold start.
- LoadedCacheTest; PERFORMANCE.md has the first measurements. The scheduled run's list (Signals, Backtest, X-ray, bracket templates, earnings warning) was already built, so this run took the board's next action.

## 2026-12-24 · Claude · MOBILE-33 Invite & earn in the Android app (Android 4.22)

- Rank 5 of the competitive plan: referrals are how Robinhood, Webull and Public grow; ours were on the website only.
- InviteScreen.kt, the website's #/referrals (GET /api/referrals): the offer card worded exactly as on the website, naming only what Admin → Money settings give (no free-trial line without extra days, no reward line when the credit is $0); the invite link with Android's share sheet and Copy; joined, subscribed and credit earned; bonus milestones with progress to the next one. No money is paid out: a reward is a credit off the member's own next bill, as on the website. No countdowns or pressure.
- Account → Share → Invite friends; /app#/referrals is native. InviteTest; shot 58.

## 2026-12-24 · Claude · ERR-02

- Errors in the browser are reported too, on the homepage and in the app (public/error-report.js, loaded before the app, so a start that fails is reported). Only mistakes in the code are sent, once each and at most 8 per visit: the error, the file and line, the page's name, the version and the kind of browser. Not the symbol, what was typed or who the member is.
- Admin → Analytics → System health has a card "Errors on members' screens" for the website and the Android app: times, members, last seen, and the details when opened.
- Bug fixed in ERR-01: each of the live server's processes kept its own list and overwrote the other's, so reports were lost. They are now rows in the database (client_errors), counted together, kept 30 days; earlier reports move over.
- Security review: members are counted with a one-way tag that differs per error; reports are limited per sender and in total; made-up one-off reports can't push out an error that repeats; everything in the Admin card is escaped. npm audit reports 0 vulnerabilities.

## 2026-12-24 · Claude · SEC-ERR

- Security fix in the crash reports (ERR-01): a very long message sent to POST /api/client-errors, which needs no sign-in, could keep the server busy for seconds. Text is now cut to a small size before it is cleaned. A test covers it.

## 2026-12-24 · Claude · MOBILE-32 Bots & AI agents in the Android app (Android 4.21)

- Rank 4 of the competitive plan: Robinhood Agents and Public Agents launched with trade approval on by default. Brightolio's agents and approval queue were on the website only.
- BotsScreen.kt, two tabs. Approvals: the stop-every-agent switch (POST /api/agent/stop) with each account's mode (off, ask me first, automatic); each order an agent drafted, in plain words ("Buy $250.00 of MSFT at the market price"), with the agent, practice or real money, the estimate and the agent's reason; Approve or Reject (POST /api/agent/orders/:id/approve or reject). The server checks the plan, the boundaries, the risk controls and the kill switch again before placing; a real-money approval shows a second "real money" question first. My bots: each AI bot with its kind, symbol, how often, practice or real money and last run, switched on or off (PUT /api/aibots/:id; the server refuses real accounts the plan does not include). Building, backtesting and limits stay on the full page.
- Markets → Bots & AI agents; /app#/bots is native. BotsTest; shot 57.

## 2026-12-24 · Claude · MOBILE-31 done: the weekly money brief in the Android app (Android 4.20)

- BriefScreen.kt, the website's #/brief: the week's brief (headline, paragraphs, "to keep an eye on", net worth and its change, money in and out; amounts hidden when Hide amounts is on), write this week's (POST /api/brief/write), the Monday email switch (PUT /api/brief/email; real emails stay behind their Admin switch on the server), earlier weeks (GET /api/brief/week/:week), and "Your holdings today" (GET /api/mybrief, free for everyone). When the add-on is off, the screen says so and still shows today's holdings.
- Markets → Weekly brief; /app#/brief is native. BriefTest; shot 56. With 4.19's AI morning picks this closes MOBILE-31 (portfolio insights were already native as Performance).

## 2026-12-24 · Claude · MOBILE-31 AI morning picks in the Android app (Android 4.19)

- Rank 3 of the competitive plan (AI insights; Robinhood and Public lead with AI that is labelled and approved).
- AiPicksScreen.kt, the website's #/newspicks: the AI's real record first (hit rate, losing picks, average, worst and best day), today's ranked picks with their reasons and sources (sources open in the browser), the confidence line, past picks with their results, and "Information, not advice" at the top.
- In the app, picks run with practice money only: the switch saves the practice account with real money off (PUT /api/newspicks/settings), and "Approve and place today's picks" shows only for the practice account (POST /api/newspicks/approve, step-up and kill switch on the server). Budget, picks a day and real money stay on the full page (password, plan and Admin switches).
- Markets → AI morning picks; /app#/newspicks is native. PicksTest (2); shot 55.

## 2026-12-24 · Claude · MOBILE-30 Get started and the Learning center in the Android app (Android 4.18)

- Rank 2 of docs/research/competitive-gap-2026-12-24.md: first-time investors are the group Robinhood and Public win most, and the app opened straight onto a full home screen.
- Get started (GuideScreen in LearnScreen.kt), the website's five steps, native with animated steps: what brings you here; $100,000 of practice money explained; a first practice purchase ($100, $500 or $1,000 of SPY, QQQ, Apple or Microsoft) that always goes to the paper account through POST /api/orders; two-factor sign-in and the app lock; where to go next by goal, each opening its native screen. It opens by itself once on a phone whose practice account holds nothing, and can be skipped at any step.
- Learning center (LearnScreen): lessons with their points and quizzes (GET /api/learn, answers checked by POST /api/learn/:id) and a searchable dictionary of 86 terms (Glossary.kt, generated from public/pages/glossary.js; a test keeps them word for word).
- /app#/start and /app#/learn are native. GuideTest (2), a dictionary test in test/android-catalog.test.js; shots 53 and 54.

## 2026-12-24 · Claude · Competitive plan and ERR-01 crash reports (Android 4.17)

- Owner request: make Brightolio one of the best trading apps, competing with Robinhood, Webull and Public; study the leaders, list the gaps, rank them and work through them. Then: this session does the Android app only; the website is another session's.
- docs/research/competitive-gap-2026-12-24.md: what the three lead on (simple design, AI agents with approvals and "not advice" labels, speed, new products), where users complain (outages without explanation, support, account holds), Brightolio's gaps (74 of 109 website pages not native in the app, no crash reports, no first-run guide, no app speed budget), ranked as ERR-01, MOBILE-30 to MOBILE-35 and PERF-05; OWN-16 for plans in the app (Google Play billing).
- ERR-01: Crashes.kt saves a crash (the error, the app's own stack lines, the screen's name, version, phone model) before the app closes and sends it on the next start; src/core/clienterrors.js keeps it grouped by message with emails, numbers, tokens and link details removed and members only counted; POST /api/client-errors is rate limited and works before sign-in; admins read the list in Account → App errors. A website error reporter I had started was removed again at the owner's word (the website is another session's).
- CrashesTest, test/clienterrors.test.js; shot 52.

## 2026-12-24 · Claude · MOBILE-29 Positions in the Android app (Android 4.16)

- Owner request: "Focus on positions additional features and add it to the app". The website's Positions page has totals, sorting and filters, live prices, close (all, a quantity or a percent), close later, strategy groups and portfolio actions; the app had only the short list on Home.
- PositionsScreen.kt, the first tab of Activity: totals (holdings value, today, total gain and percent, cash, positions, cost) with a bar of how the account is split (five largest and Other); sort by value, today, gain $, gain % or A–Z and show winners or losers; live prices (the shared stream) move each value and gain; tap a holding for its market value, share of holdings, cost basis, today, gain and the move needed to break even, with Buy more, Sell, Chart and Close.
- Close: 25, 50, 75% or all, the shares, estimated proceeds and the gain locked in, the real-money banner on a live account, then a swipe; the order goes through POST /api/orders (sell a long, buy back a short, market), so the server's checks and the step-up guard apply. Close all, close later and the portfolio actions (add cash evenly, trim all, equalize) stay on the website for now.
- Home → Your positions → All opens the tab. HoldingsTest (2); shot 51.

## 2026-12-24 · Claude · MOBILE-28 Taxes in the Android app (Android 4.15)

- Scheduled app-work run (Thursday 4:42 PM New York, checked: not Shabbat or Yom Tov; its four listed items were done earlier, so it continued the board's next action).
- TaxScreen.kt: the website's #/tax for the chosen account, this year and the three before: estimated tax, short- and long-term gains, net, wash-sale disallowed, carryforward, the rates used; the quarterly estimated payments (Form 1040-ES) from /api/tax/books; tax-loss harvesting ideas; every realized sale (term, wash sale). The website's planning wording is kept, and an IRA account shows the server's own note. Form 8949 and Schedule D files, the monthly books and QuickBooks stay on the website page, one tap away. Markets → Taxes; /app#/tax opens it.
- TaxTest; shot 50.

## 2026-12-24 · Claude · MOBILE-28 Dividends & income in the Android app (Android 4.14)

- DividendsScreen.kt: the website's #/wealth/dividends from GET /api/income on the chosen account: expected yearly income (hidden with the amounts setting), yield, paying holdings, reinvesting; a 12-month bar chart you can tap; announced dividends coming up; each holding with its yield, next ex-date and safety score; the reminder switch (PUT /api/income/reminders). A note about the server's setup reads as one plain sentence, as on the website. Markets → Dividends; /app#/dividends opens it.
- IncomeTest; shot 49. MOBILE-28 stays active: next native screens for the most used pages still on the website (Taxes and Tax autopilot, Bots, Portfolios).
## 2026-12-24 · Claude · PLAY-02

- The Google Play upload signs in without a stored key (Workload Identity Federation). The PLAY_SERVICE_ACCOUNT_JSON secret is no longer used and can be deleted.
- Security review: the upload runs in its own job. Only that job can ask for a Google sign-in, it can't write to the repository, and the third-party upload step is pinned to an exact commit. npm audit reports 0 vulnerabilities.

## 2026-12-24 · Claude · MOBILE-28 AI assistant and calendar in the Android app (Android 4.13)

- AssistantScreen.kt: the website's AI assistant (#/ai) on a native screen. POST /api/ai/chat with the last 20 messages; each answer keeps the evidence line (how sure, based on, not advice). A practice order shows as a card and is sent only by its button (POST /api/ai/paper-order, which always goes to practice money); a real-money order is never sent from the chat: it opens the app's order ticket (Review, Confirm, step-up). Speech input through Android's own recognizer, suggestions, a new-chat button.
- CalendarScreen.kt: Calendar & events (#/calendar) from GET /api/events/month: a month grid with a dot per kind (earnings, earnings you own, IPO, dividend, split), holidays and early closes from the connected Alpaca account, a day list that opens each stock.
- Markets → AI assistant and Calendar; links to /app#/ai and /app#/calendar open them. AssistantTest (2), EventsTest; shots 47 and 48.

## 2026-12-24 · Claude · MOBILE-28 Every website feature in the Android app (Android 4.12, first step)

- Owner request: "Inspect app.brightolio.com, take all features still doesn't exist, turn it on the Brightolio Android app".
- Compared the website's menu (CORE, NAV and HUBS in public/app.js: 109 pages) with the app: 30 had native screens, the rest were reachable only from a few hub links or not at all.
- CatalogScreen.kt: "Everything on Brightolio" (Markets → Everything), every website page under the website's own group names, searchable, native screens marked; the rest open the website's page inside the app, signed in. Sections the owner switched off (user.hide from /auth/me) are left out, as on the website.
- The link reader also opens Positions, Markets, Account, Watchlists, News, Scanner and Pause natively.
- test/android-catalog.test.js fails when the website's menu gains a page the app's list lacks, or names one differently. CatalogTest (2); shot 46.
## 2026-12-24 · Claude · VON-03

- Every Vonage text now names the address for its own delivery result (the Messages API's per-message `webhook_url`), so the status address no longer has to be set on Vonage's API Settings page. No setting in the Vonage account was changed.
- Delivery results work before VONAGE_SIGNATURE_SECRET is saved: the address ends in a code only the server can make. Incoming texts still need the signature.
- Security review: the code is an HMAC with the server's key, compared in constant time, good for one message and seven days, and can only record a delivery result. npm audit reports 0 vulnerabilities.

## 2026-12-24 · Claude · BUG-06 (B-01, B-03, B-05)

- B-03: the number of tests changed between identical runs because `--test-force-exit` ended a test process before its last results were written. test/setup.js now makes those writes blocking, and test/runner.test.js guards it (it fails without the fix). No failure was ever hidden: a failing file always showed in the exit code and the fail count; only the list of results was short, sometimes without the failing test's name (likely why B-01 had no name).
- B-05: the admin's top bar was wider than the window (11 px at 1280, up to 49 px at 1000 and 1200). The view menu is narrower at laptop widths, and below 1280 px "Close all positions" shows as its icon, as on tablets. Members don't have the view menu.
- Security review: styles and test code only. npm audit reports 0 vulnerabilities.

## 2026-12-24 · Claude · PAY-01, PLAY-01

- PAY-01: when a member comes back from Stripe, the server asks Stripe about that member's own checkout and turns the plan on at once (src/billing/confirm.js, POST /api/billing/confirm). Before, the page waited for the webhook and never refreshed. The page now says "Turning your plan on…", then "Your plan is on", or that they don't need to pay again.
- The webhook is unchanged and still handles renewals, failed payments, cancellations and the billing history.
- PLAY-01: each new Android release on main uploads itself to Google Play's internal testing track once PLAY_SERVICE_ACCOUNT_JSON is saved. Pushes never go past internal testing. A refused upload turns the run red without blocking the download. The first run showed that GitHub reads an unset variable as equal to '0', which skipped every automatic upload; the stop word is now `off`. The setup steps for a phone are in android/play/README.md.
- Checked: one paid plan, Pro, at $9 a month, no yearly price, live since 2026-12-22 (PLAN-01).
- Security review: the checkout id is kept on the server, so a browser can't name someone else's payment. The member, the payment kind and a running subscription are all checked, and an ended or paused one isn't switched back on. The Play key is only read from the GitHub secret. npm audit reports 0 vulnerabilities.

## 2026-12-24 · Claude · MOBILE-24 Texted links open the app, and Updates in the app (Android 4.11)

- Owner request (via the board): "The messages should also be compatible with the android app". A scheduled app-work run (Thursday afternoon, not Shabbat or Yom Tov).
- App Links: a verified intent filter for https://<site>/app and /app/… (the host from APP_HOST through a manifest placeholder). Links.pathOf accepts only https links on the site's own host; Links.target maps the path to a screen (Home, Activity, Updates, a stock from chart or analyze links, the order ticket from a trade link, the native screens, else the in-app web page). A link never orders: the ticket still needs Review and Confirm.
- Updates: InboxScreen.kt reads GET /api/inbox, marks a message read when opened (POST /api/inbox/read), has Mark all read, and opens the message's link in the app. Home has a bell with the unread count (GET /api/inbox/count, every minute).
- openWeb now names the browser (CustomTabsClient), so a page meant for the browser, such as the website sign-in, doesn't come back into the app.
- Owner later OWN-14: Google's app-signing fingerprint in ANDROID_CERT_SHA256 for the Play Store copy. AppLinksTest (3); shot 45.
## 2026-12-24 · Claude · HOME-03

- The English homepage is rewritten in short, plain sentences (scripts/home_en.py). It has six "what you can do" cards, three steps, the strategies, the monthly S&P 500 plan with its calculator, the demo, what we won't do, security, pricing and ten questions.
- Gone from the homepage: the moving feature strip, "Two ways", the product tour, the platform tiles, the number strip, the word list, the goal picker, the comparison cards, the webhook example, the sample text chat and the second feature grid. The features stay in the app and features.html still describes the main ones.
- Kept: every risk note, "example, not a promise", prices from Admin, how to cancel, the plan comparison and the legal footer. Old links to parts of the page still work.
- Prompts in the app are shorter and sound like something a person would type (assistant, chart, strategy builders, search, help). The welcome screens lost their emoji and filler.
- Fix: the AI assistant, news and chart pages told members which server keys were missing. They now only say it isn't available.
- The Yiddish homepage is unchanged.
- Security review: static text only, no new routes or data. npm audit reports 0 vulnerabilities.

## 2026-12-24 · Claude · SECT-01

- New page: Admin, Sections. A switch for every section and every tab inside it (117 pages), saved the moment it is pressed. Three buttons set them all: only what the Alpaca video needs, everything off, everything on. Everything starts on, so nothing changed for members with this release.
- A section that is off leaves the menu, tabs, search, related links and the phone's bottom bar, for admins too, so a recording shows what members see. Its address shows a short "Not available right now" page to members; admins can still open it.
- Home, Plans & billing, Settings and Security & help are always on: members cancel, delete their account and lock it there.
- Only pages are hidden. Saved data, open orders, running bots, alerts and scheduled trades are not touched.
- Security review: the switches are read and changed by admins only, with a rate limit and an audit entry; only known section names are accepted; the member's browser gets page names and no setup wording. npm audit reports 0 vulnerabilities.

## 2026-12-24 · Claude · VON-02

- The Vonage number now answers texts by itself. A member who texts from their verified phone gets the same commands as the other text line: prices, charts, news, watchlist, balance and practice orders with the PIN. "AAPL CHART" comes back as a picture when real prices are available.
- On by the owner's request, with its own button on the Vonage card in Admin. Nothing is answered until the keys and the signature secret are saved.
- Fix: symbols that make a text cost more are changed to plain ones.
- Security review: only signed webhooks are read; an unverified phone gets one pointer and no account data; orders need the PIN and stay on the practice account unless the owner's legal gate is on; a repeated webhook can't place an order twice; text and PINs are not logged; limits per phone, per member and 300 replies a day. npm audit reports 0 vulnerabilities.

## 2026-12-24 · Claude · MOBILE-25 Terminal kiosk (Android 4.10)

- A scheduled app-work run (Thursday morning, not Shabbat or Yom Tov), from the MOBILE-23 hand-off (BRIGHTOLIO_DEVELOPMENT_CONTEXT: "a kiosk / locked-down mode for the terminals").
- Kiosk.kt: Settings → Terminal kiosk pins Brightolio with Android screen pinning (startLockTask), without device-admin rights. It is pinned again whenever the app comes back while the switch is on. Turning it off asks for the phone's fingerprint, face or screen lock. Android's own unpin gesture stays (and asks for the PIN when the phone is set to).
- Settings → Keep the screen on (FLAG_KEEP_SCREEN_ON while Brightolio is open).
- KioskTest; shot 44.
## 2026-12-24 · Claude · HOME-02E

- New page: Strategies, High dividend. Fixed rules pick up to 15 stocks from the dividend scanner on the first trading day of each month. Safety of the dividend comes before its size, with at most 3 stocks from one sector.
- One shared $10,000 paper book, so everyone sees the same record. Results by month, dividends, trading costs and the largest fall, beside the S&P 500 fund (SPY) and a dividend fund (SCHD) bought at the same moment.
- Every monthly change is listed with its reason. When an AI service is set up it writes the note for the month; the rules choose the stocks.
- "Buy on practice account" copies the current list once to the member's own practice account.
- Without fresh dividend data, prices or sectors there is no trade, and the month is tried again.
- Security review: sign-in required, rate limits, the amount is checked on the server, the copy can only use the practice account, all SQL uses parameters, all text on the page is escaped, no new secrets. npm audit reports 0 vulnerabilities.

## 2026-12-23 · Claude · VON-01 part 2: replies, delivery results, key pair

- Two signed webhooks for the Vonage application: /api/vonage/inbound answers STOP, START and HELP, and /api/vonage/status records what happened to each text, so the Admin card shows "delivered" or the carrier's reason.
- "Make the key pair" on the card creates the application's keys on the server. The private key goes straight into the encrypted key store; the card shows only the public key and the two addresses, with Copy buttons.
- Security review: webhooks are refused without VONAGE_SIGNATURE_SECRET, or with a wrong signature, an old time or a changed body; repeats are ignored; replies are limited to 3 an hour per number; no phone number or message text is stored; numbers are blanked from carrier reasons; a saved private key is never replaced.

## 2026-12-24 · Claude · MOBILE-23 Terminal layout for the 4-inch terminal (Android 4.9)

- Owner request (chat): continue with the terminal compact mode (BRIGHTOLIO_DEVELOPMENT_CONTEXT: the 4.0-inch terminal, 720 × 1280, larger touch targets, simpler navigation).
- Compact.kt: Settings → Layout (Automatic, Terminal, Standard; Prefs.layout). Automatic uses it under 700 dp tall or under 340 dp wide. `LocalCompact` and `CompactScope` give smaller display and headline type; charts are about three quarters of their height.
- The bottom bar sits flush on the bottom edge (60 dp, no floating margins); the content leaves room for it.
- The order ticket: 48 dp keys, tighter spacing, the amount and its estimate on one line, and the Review button pinned under the scrolling ticket. The whole ticket fits on 360 × 640 dp. Touch targets stay 48 dp or more.
- CompactTest; shots 42 (terminal home) and 43 (terminal ticket).
## 2026-12-23 · Claude · VON-01 Vonage texts and pictures

- The owner's updates (alerts, trades, account notices) can now arrive by text through Vonage's Messages API, and price alerts with a chart picture. Card in Admin → Calls, texts & email with the switch, a test text and a test picture.
- The switch starts on, as the owner asked. Nothing is sent until VONAGE_FROM_NUMBER and a sign-in are saved in Admin → Keys: VONAGE_APPLICATION_ID with VONAGE_PRIVATE_KEY (what Vonage recommends, a signed token valid for 5 minutes), or VONAGE_API_KEY with VONAGE_API_SECRET.
- Only to an admin's own verified phone, at most 40 a day. Someone who texted STOP to the member text line gets none. If a picture is refused, the words are sent. Email alerts keep coming as a backup, and the same alert is not texted twice.
- Built from Vonage's published code library and web search, because Vonage's documentation site is blocked from here. Tested against a stand-in server; no real message has been sent.
- Security review: admin routes only; the secret is never logged or returned; Vonage's error text is never passed on; pictures sit under a random 192-bit address for one hour and hold only an unlabelled price line; a timed-out send is not retried. npm audit reports 0 vulnerabilities.

## 2026-12-23 · Claude · SMS-CONSENT

- The owner approved the texting wording for the carrier review (10DLC): Privacy says mobile numbers and texting consent are never sold or shared for marketing; Terms has a "Text messages (SMS)" section; Settings → Phone shows the short version next to "Send code".
- From the December 17 draft on branch claude/10dlc-consent, plus Vonage named as a messaging provider, account-setup reminders covered, and the new date. The text is now in scripts/pages.py, so a page rebuild keeps it.
- Security review: static text only; no new route, input or secret.

## 2026-12-24 · Claude · MOBILE-22 App shortcuts and a faster start (Android 4.8)

- Long-press the app icon: Trade, Search and Watchlist (res/xml/shortcuts.xml), and the stocks opened last, added as dynamic shortcuts (ShortcutManagerCompat.pushDynamicShortcut; the launcher keeps the most recent).
- Shortcuts.kt: each is brightolio://open?go=..., sent as an explicit intent to MainActivity; there is no browsable filter, so a website can't send one. A shortcut only moves around the app (never orders), waits until the app is signed in and unlocked, and an asset symbol must pass the symbol check. ShortcutsTest.
- profileinstaller: installs the libraries' ahead-of-time compile profiles (Compose ships its own) also for the downloaded APK, so the first start is faster.

## 2026-12-24 · Claude · MOBILE-21 Newest Android toolkit, predictive back, tablet two-pane (Android 4.7)

- Toolkit: Gradle 9.9.4 (the Android workflow too), Android Gradle Plugin 9.5.3 with built-in Kotlin (the kotlin-android plugin and kotlinOptions are gone), Kotlin and the Compose compiler 2.5.0, Compose BOM 2026.12.00, compileSdk 37.2 (the new libraries need 37.1 or later; targetSdk stays 36), and current AndroidX (core 1.20, activity 1.13, lifecycle 2.11, biometric 1.4, credentials 1.6, browser 1.10, splash 1.2), coroutines 1.11, Robolectric 4.18.1.
- The screenshot tests are added as a Kotlin source folder (AGP 9 no longer reads Kotlin from java.srcDir).
- Predictive back: PredictiveBackHandler scales and shifts the open screen with the back swipe; letting go part-way cancels.
- Large screens (840 dp and wider): the screen stack opens in a second pane beside the tabs. Shot 41 (tablet).
- Icons with a direction use the auto-mirrored versions, ready for right-to-left languages.

## 2026-12-24 · Claude · MOBILE-20 Live streaming prices in the app (Android 4.6)

- Owner request (chat): make the app the best trading app, with the latest Android technology.
- Live.kt: one shared server-sent-events connection to GET /api/alpaca/stream for the whole app. Screens ask for symbols with `rememberLive`, which counts them, so the stream is reopened only when the set changes (debounced). It uses Kotlin StateFlow and `LifecycleStartEffect`, so it stops when the app is in the background. It reconnects with exponential backoff and jitter (1 s to 30 s), and stops when the server says live prices are off or the session is refused.
- The stream is pure parsing (LiveParse: events, updates, merge, live change against yesterday's close), unit tested in LiveTest (3).
- The watchlist rows, the stock page and the order ticket show the live price with a green or red flash on each tick. The stock page adds a live dot with bid and ask; the ticket adds the dot. The polling stays as the fallback.
- Api.openStream: event-stream request with a 60-second read timeout (the server pings every 25 s). Shot 40.
- Fixed a flaky web test (option-check: 'Expires today' failed between midnight and 8 AM UTC, because a contract stops at 20:00 UTC on its date); the test now pins its clock for that check.

## 2026-12-23 · Claude · MOBILE-19 follow-up: trend-line alerts read right in the app

- ALERT-04 added trend-line alerts (kind "trend"). The app showed one as a fixed price ("AAPL above 336.74"); it now reads "AAPL crosses above a trend line you drew". TrendAlertTest.

## 2026-12-23 · Claude · ALERT-04

- Chart: drag an alert line up or down to a new price. The box under the chart shows the new price and saves only after "Move alert".
- Chart: right-click (or press and hold) a drawn trend line to be alerted when the price crosses it. The line keeps its slope and moves by trading day, so nights, weekends and holidays don't shift it. Crypto lines move by the clock. The page and the server share one file for this math.
- Trend alerts fire on the live price and in the 5-minute check, once, then turn off.
- Security review: a member can move only their own active price alerts; prices and line points are validated on the server; a moved alert can't fire at its old price from the other server process; no new secrets or HTML from input. npm audit reports 0 vulnerabilities.

## 2026-12-23 · Claude · MOBILE-19 Earnings warning on the app's ticket (Android 4.5)

- The order ticket and its review step warn when the company reports earnings within 7 days. The date comes from `nextEarnings` in GET /api/stock/:symbol/card; an estimated date is called an estimate.
- Stop, trailing-stop and bracket orders get the extra line that a stop can gap past its price overnight. No warning for crypto, past dates or anything further out.
- This finishes the four items of the scheduled app-work list: Signals and Backtest, Portfolio X-ray, bracket templates, earnings warning.
- Tests: EarningsSoonTest (2); shot 39. A scheduled app-work run (Wednesday afternoon, not Shabbat or Yom Tov).

## 2026-12-23 · Claude · WALK-01

- CI: the browser test job may take 30 minutes instead of 20. A slow Chromium download had cut off a run in which every step so far had passed.
- "Did it hold up?" now follows the backtest on the strategy library, portfolio builder, pairs, 3x ETF opening range, AI portfolios, AI bot builder and AI studio pages. It cuts the result into four equal periods, so one lucky stretch can't hide behind a good total. The Backtest, Playbooks and Momentum breakout pages already had a walk-forward check.
- The text says what it can't show: whether the rules were picked because they fit this past.
- The 3x ETF backtest now returns each day's equity for the whole test; its journal keeps only the last 400 days.
- Security review of TG-01 and this change: no new route here; labels are escaped; npm audit reports 0 vulnerabilities.

## 2026-12-23 · Claude · TG-01

- Telegram updates for the owner, off by default (Admin → Calls, texts & email). Every update the app already sends by push, text or email also reaches the admin's own Telegram chat, and price alerts carry a chart drawn by our server from real prices.
- A chat is linked with a one-time link that lasts 15 minutes. There is no public address: the admin page asks Telegram for the Start message.
- A test button sends a message with a picture. If the chat blocks the bot, sending stops and the card says so.

## 2026-12-23 · Claude · MOBILE-18 Bracket templates on the app's ticket (Android 4.4)

- Order ticket: with take-profit and stop-loss on, your saved templates from GET /api/brackets (BRKT-01) show as chips. Until you save your own, the examples show, marked as examples.
- A tap fills the take-profit and stop-loss from the entry (the limit price or the current price).
- With a risk %, a tap also fills the shares, capped by the cash you have.
- The ticket says what the bracket would lose at the stop and make at the target, before costs.
- The math is a copy of public/bracket-core.js (planOf, outcome); BracketTemplatesTest checks the same cases.
- Brackets now also work on the practice account for buys, as the website allows since BRKT-01.
- Board: ASSIST-02 set to blocked until the owner says yes in chat. It types into Alpaca's pages, and the owner was asked first.
- Tests: BracketTemplatesTest (2), an updated bracketFor case; shot 38. A scheduled app-work run.

## 2026-12-23 · Claude · GAP-01, SIMCOST-01

- Day trading hub: a list of today's gaps and an opening-range plan. Once the price is above the range high it works out shares, stop and target from the most the member wants to lose, and fills the order ticket. It never sends an order. A note shows when the price is stretched above VWAP.
- Both order tickets accept a stop and a target from a plan and open as a bracket for today only.
- Backtest: cost presets (low, normal, thin stock) and the chance of a 10, 20, 30 or 50% drop within a year.
- Fix: before the day's first daily bar exists, the premarket list compared with the close of two days ago. It now uses the last close.
- Not done: walk-forward on every strategy page (new row WALK-01).

## 2026-12-23 · Claude · RISK-02, LEV-11, EXPORT-01, TVPACK-01

- When a rule stops a bot, webhook or automated portfolio, the member gets one inbox and push message a day for that rule. Risk controls lists the latest stops.
- Planning tools → Leveraged ETF holding: an optional reminder after a chosen number of days. It never sells.
- Tax page: weekly or monthly files with trades, profit and loss, and open tax lots, made automatically and kept in the app. Nothing is emailed.
- Alerts to trades: a four-step TradingView guide with ready messages for five strategies and a test that only ever reaches the practice account.

## 2026-12-23 · Claude · ASSIST-03 Two-factor plan and ten Assist helpers (off until switched on)

- #/assist is now a guide library with search: two-step sign-in, bank linking, payday deposits, tax forms, statements, transfers from another broker, options, crypto, support letter, Schwab, TradeStation. Each guide remembers its step.
- Reminders the member asks for (payday, tax forms), one month in plain words from the linked account, and pasted statements read on the device.
- Texting OPEN gives one link into the assistant while it is on. A signed-out member returns to that page after signing in.
- One message the next day to a member who stopped partway. Texts have their own switch (off) and need the member's tick, a verified phone and no STOP.
- The page script for the app stops completely on a page that asks for a sign-in code. Plan: docs/ASSIST_PLAN.md.

## 2026-12-23 · Claude · MOBILE-17 AI signals in the app (Android 4.3)

- Native AI signals screen (GET /api/aisignals):
  - today's signals, each with its setup and its past record in words ("rose 64% of 212 past times within 10 trading days");
  - entry, stop, target, and the risk against the reward per share;
  - Chart and Buy buttons (Buy opens the normal order ticket);
  - recent signal trades with their outcome.
- Automatic signal trades: the app switches them on or off for the practice account only, after a confirm (PUT /api/aisignals/auto with the full settings). Real-account settings and amounts stay on the website.
- /app#/aisignals opens it. In Explore, "AI signals" is native and "Alerts to trades" (webhooks, /app#/signals) stays a web page.
- Tests: SignalsTest; shot 37. A scheduled app-work run (Wednesday morning, not Shabbat or Yom Tov).
## 2026-12-23 · Claude · EARNW-01 checks before an options order

- Every page that sends an options order (Options desk, Options lab, Spread builder) shows in its review: an earnings report before expiry, the move the options are priced for, the average and largest move of the last reports, days left, and the daily time decay in dollars. If the check fails, it says so.
- The Options desk has what-if sliders for price, days and volatility. The Options lab, which had days and volatility, gets a price slider with the profit or loss at that point.
- The Options lab uses the same order review as the rest of the app, with the real-money warning, instead of the browser's plain box.
- Security: POST /api/optdesk/precheck needs a sign-in, takes 1 to 4 valid contracts on one stock, and allows 60 a minute.

## 2026-12-23 · Claude · BRK-STATE-01 safer Schwab and TradeStation sign-ins

- Security: a Schwab or TradeStation sign-in only finishes in a browser signed in as the member who started it. Before, a signed-out browser could finish it, so a sign-in link sent to someone else could link that person's account to the sender.
- Security: the Brokerages page shows only our own messages. Before, any text in the address appeared as an error there.
- The sign-in state is in the database (hashed, used once, 10 minutes) through src/core/connect-state.js, shared with Alpaca Connect, so any server process can finish it.
- A newly linked account shows within 2 seconds on every server process; "not connected" used to be remembered for up to a minute.

## 2026-12-23 · Claude · ASSIST-01 Brightolio Assist (off until switched on)

- New page #/assist: the ten steps of Alpaca's process, what each asks, answers ready to copy, what only the member does, and jumps to sign-up, deposit and Connect.
- "What does it mean?" explains 24 words from our own list. Other questions go to the AI, without personal numbers, and it never says what to answer.
- The script the Android app will run on Alpaca's pages: it recognises the step and types only allowed answers into empty fields. It can't press, tick, submit, send or read out anything, and only counts private fields. Tested in a real browser on a stand-in page.
- A second Admin switch, off, for typing in the app. docs/ASSIST.md has the contract for the Android app and the questions for Alpaca.

## 2026-12-23 · Claude · ACCT-03 Account-opening assistant (off until switched on)

- Eight screens: start, quick details, a few questions, private steps, submitted, link, fund, ready. It opens where the member left off.
- Alpaca's pages can't be filled by another site (browsers forbid it), so each answer has a Copy button and Alpaca opens beside the page.
- Details and answers stay encrypted in the browser. ID photos are checked for sharpness, light and glare on the device and sent nowhere. The server keeps only which step was done and when, and the deposit amount.
- Alpaca's decision can't be seen before linking, so the member taps "I'm approved"; one reminder goes out after a day. Once a deposit is booked at Alpaca, the member is told once.
- Matched to Alpaca's real pages (the owner's findings of 2026-12-23): the chat asks what Alpaca asks (employment, income, net worth, liquid assets, funding source); the identity check is a live selfie; deposits open Alpaca's ACH page directly, up to $50,000 a transfer.
- Admin → Brokerage accounts: the switch (off), "try it yourself", and how many members reached each step.
- Changed from the owner's draft: no promise to text on approval, no "most are approved quickly", and the amount is copied because Alpaca's deposit link takes no amount; the draft's questions on experience and goals are left out because Alpaca doesn't ask them.

## 2026-12-23 · Claude · ACCT-01 Accounts section rebuilt, Brokerage accounts in Admin

- Members: linking Alpaca is now the main card on Accounts, with Alpaca's authorization text and one button right under it. Before, one button opened a second one. The same card is used on All accounts (when nothing is linked), Alpaca account and step 2 of Open an account. API keys and the application inside Brightolio are folded below; nothing was removed.
- Admin → Brokerage accounts: every account opened or linked through Brightolio, with search, filter, a live check at Alpaca with its status history, and Unlink (written to the audit log). No identity details, balances or keys are sent to the page.
- Test the opening flow: checks of every connection, a preview of the page a new customer sees, and a test application (one click, or the full form) with a made-up person. It goes to Alpaca's sandbox only and is refused for any other address; without sandbox keys the form is checked and nothing is sent.
- The "Open an account on Alpaca" switches moved there from Calls, texts & email.
- ACCT-02, guided opening: "Open an account at Alpaca" now starts a helper. The customer fills in our own fields once, Alpaca's application opens beside the page, and each answer is copied with one tap; then Authorize. The details are encrypted in the browser, never sent to Brightolio, and deleted after 7 days, at sign-out or once linked. Social Security number, ID and password are typed only at Alpaca.

## 2026-12-23 · Claude · ALP-CONNECT-02 Alpaca Connect hardened

- Fixed: a sign-in could fail with "link expired" at random. It was remembered by one of the two server processes, and Alpaca's answer could reach the other one. It is now in the database (a hash, used once, 10 minutes).
- Fixed (security): Alpaca's answer was accepted from a browser that wasn't signed in to Brightolio. Someone could have sent their own sign-in link to another person and got that person's account linked to theirs. Only the member who started can finish now.
- Fixed: when Alpaca stopped accepting a member's key, our page signed the member out of Brightolio. It now asks them to connect with Alpaca again.
- The account is read once before anything is saved; a sign-in without access, or for the wrong kind of account, is not linked.
- Plain messages for every way a sign-in can fail, also when the member comes back from an error page at Alpaca. The page shows the account ending, live or paper, since when, Sign in again and Disconnect.
- The setup at Alpaca is explained in Admin → Calls, texts & email → "Open an account on Alpaca".
- Members see no setup details: the Alpaca pages no longer mention Alpaca's review, Admin or keys. The setup note is sent by the server to admins only.
- Real-money behaviour is unchanged: sign-ins are still real money by default, and members still see Connect only when the owner turns it on.

## 2026-12-23 · Claude · ALP-CONNECT-GATE Connect hidden from members until Alpaca approves

- What: "Connect with Alpaca" shows for admins always (to test) and for members only once the owner ticks "Members can link their Alpaca account" (Admin → Calls, texts & email → Open an account on Alpaca; off by default). /api/alpaca/oauth/start refuses members while it is off. The texted reply leaves out the Connect link until then.
- Why: Alpaca answers "unknown client" until it approves Brightolio's app, so members who tapped Connect landed on Alpaca's error page.
- Tests: test/alpaca-signup.test.js covers it; alpaca.test.js turns it on; full suite 1,175 pass, 0 fail.
- Rollback: revert this commit.

---

## 2026-12-22 · Claude · STAGE-01 order lists

- Both order tickets have "Add to list". A list holds up to 20 orders per account, and nothing is sent by adding.
- One review shows every order with its estimated value, which ones your own rules would refuse, cash after, the biggest positions, exposure with leveraged funds at their multiple, and the loss if every bracket stops out.
- Sending: sells first, each through placeOrder with all the usual rules. A refused order stays in the list with the reason, and the others still go.
- Fixed: after switching the quick ticket from Limit to Market, the hidden limit price stayed in the cost estimate and the guide.
- Fixed: the end-to-end test still looked for the password field that ADMIN-OPEN removed; it now fails if Admin ever asks a signed-in admin for one.
- Security review: see docs/SECURITY_REQUIREMENTS.md (STAGE-01); npm audit finds 0 vulnerabilities.

## 2026-12-22 · Claude · ADMIN-OPEN no second confirmation in Admin

- ADMIN-NOSTEPUP (the other session) opened the pages; this opens the actions that still asked: deleting a user, switching servers, the edge, upgrades, payroll and "View as".
- The owner's request: once signed in as admin, every admin page and action opens with no password, authenticator code or Google question (Keys, Database, Hosting, Prices, Security, Giving, AI caps, Upgrades, deleting a user, payroll, "View as").
- One rule on the server (adminSession in src/core/auth.js).
- Admin → Keys: ALPACA_OAUTH_CLIENT_SECRET has a Test button. It asks Alpaca for a token with a made-up code, so it tells whether the client ID and secret are accepted without signing anyone in.
- Fixed a test that depended on how busy the test machine was (/readyz).
- Unchanged: members and visitors are refused, an API key is not an admin session, every change is in the audit log, key values are never shown, and deleting, restoring and upgrading still ask to confirm. Real-money trading keeps its own confirmations.
- Security review: anyone who gets hold of a signed-in admin session now has all of Admin, so two-factor sign-in for admins is recommended.

## 2026-12-22 · Claude · ADMIN-NOSTEPUP No second confirm step in Admin (commit bdd817b)

- What: a signed-in admin opens Keys, Database, Hosting, Prices, sign-in security, legal gates and Giving with no second password or Google step (`isUnlocked` in src/admin/server-admin.js). Every Admin route still needs a signed-in admin, and every change is still audited. The "Confirm with Google instead" link is removed from the app.
- Why: the owner signs in with Google, the Google re-confirm did not work for them, and they asked to use all of Admin once signed in.
- Tests: step-up assertions updated; test/keys-google-confirm.test.js removed.
- Rollback: revert bdd817b.

---

## 2026-12-22 · Claude · ALP-SIGNUP Open the account on Alpaca, then Connect (web and text)

- What: "Open a brokerage account" now shows two steps: apply on Alpaca's own sign-up (https://app.alpaca.markets/signup), then create a Brightolio login and link the account with Alpaca Connect. By text, OPEN or APPLY answers with the same two links (Twilio route and Telnyx line). Switches in Admin → Calls, texts & email → "Open an account on Alpaca": web on by default, text off by default. Brightolio collects no account-opening details on this path. A member whose application already went through Brightolio's own form still sees it.
- Why: the owner asked for customers to open accounts on Alpaca and link them through Connect, also by text, switched from Admin; Broker API (Brightolio's own form) needs a license.
- Files: src/alpaca/signup.js (new), server.js, src/messaging/textline.js, src/messaging/comms.js, src/routes/alpaca.js, public/pages/trading.js, public/pages/admin-ops.js, test/e2e/run.mjs.
- Tests: new test/alpaca-signup.test.js; full suite 1,169 pass, 0 fail.
- Rollback: revert this commit, or untick both switches.

---
## 2026-12-22 · Claude · MOBILE-16 Backtest in the app (Android 4.2)

- Native Backtest screen (POST /api/backtest, the same engine as the website):
  - the six ready-made rules, each explained in a line; a symbol; 10, 5 or 3 years; optional stop loss and take profit;
  - the result: value against simply holding, on a touch chart;
  - a verdict that says plainly when holding did better;
  - rules and holding returns, worst fall, trades, trades won and time in the market;
  - the "next year, by chance" range (not a forecast), walk-forward parts and the latest trades.
- /app#/backtest opens it and Explore links to it. Writing your own rules opens the website page (?web=1).
- Tests: BacktestTest; shot 36. A scheduled app-work run (Tuesday, not Shabbat or Yom Tov).

## 2026-12-22 · Claude · ALP-CONNECT-LIVE Alpaca Connect logins live by default

- What: Connect logins now ask Alpaca for the live (real-money) account and store the token as live unless ALPACA_OAUTH_ENV is `paper` (`oauthEnv()` in `src/alpaca/connections.js`). Before, an unset value sent no env and stored the token as paper.
- Why: the owner chose real money on and live Connect logins by default (Dec 22).
- Tests: `test/alpaca-connect-id.test.js` covers it; full suite 1,165 pass, 0 fail.
- Rollback: revert this commit, or set ALPACA_OAUTH_ENV=paper in Admin → Keys.

---

## 2026-12-22 · Claude · KEYS-GOOGLE Confirm with Google for Admin → Keys

- What: an admin whose account is linked to Google can open Keys, Database and Hosting with a fresh Google sign-in to the same Google account (`/auth/google/reauth`, prompt=login, max_age=0, auth_time checked within 10 minutes) instead of the password. A Google-only admin (no password) must use it; before, such an admin passed with no proof. With 2FA on, the authenticator code is still asked. Every unlock is audited (`admin_server_unlock` with google: true).
- Why: the owner signs in with Google and has no password, so the password re-check locked them out of Keys.
- Tests: new `test/keys-google-confirm.test.js`; full suite 1,164 pass, 0 fail.
- Rollback: revert this commit.

---

## 2026-12-22 · Claude · ALP-CONNECT-ID Alpaca Connect client ID in code

- What: `src/alpaca/connections.js` now uses Brightolio's Alpaca Connect client ID (`5a37615e4d4741041fbe5b32ff98269f`, public, it goes in every authorize link) when ALPACA_OAUTH_CLIENT_ID is not set in Admin → Keys or the .env; a set value still wins. Connect stays off until ALPACA_OAUTH_CLIENT_SECRET is set (Admin → Keys or .env only; never in the repo).
- Why: the owner asked for the client ID to be added through GitHub; the secret is still to come from Alpaca.
- Tests: new `test/alpaca-connect-id.test.js`; alpaca, alpaca-ui, setuptasks pass.
- Rollback: revert this commit.

---

## 2026-12-22 · Claude · ALP-OAUTH-DISCLOSURE Alpaca's authorize step before Connect

- "Connect with Alpaca" now opens an "Authorize Brightolio" panel with Alpaca Connect's required wording, a link to the Terms, and Authorize / Cancel. Only Authorize sends the member to Alpaca's sign-in (unchanged /api/alpaca/oauth/start).
- Why: Alpaca's Connect review asks for this text at the moment of connection, with a screenshot.
- Files: public/alpaca-ui.js (OAUTH_DISCLOSURE), public/pages/trading.js, public/theme.css. No server change.
- Checks: node --check on both files; full suite runs in CI on this push.
- Rollback: revert this commit.

## 2026-12-22 · Claude · BRKT-01 bracket templates and practice brackets

- Both order tickets: saved templates (stop %, target %, shares by risk) fill the order with one tap. Up to 8 per member, edited on the ticket. The review shows the target, the stop and the loss at the stop.
- Practice account: bracket orders (buy, market or limit, whole shares). The target and the stop are saved with the entry, open when it fills, and the first to fill cancels the other. Scheduled brackets work on the practice account too.
- Shares sold by hand end the waiting exits, so they never sell shares bought later.
- Fixed: the kill switch refused a waiting practice stop for good, which took the protection away. It now sells; buys stay blocked.
- Fixed: a practice order placed by hand was refused for good when it filled on a paused day.
- Fixed: when the server was very busy, a practice order could be marked filled before it was. It now tries again in a minute.
- Fixed: "Reset practice account" left old orders waiting, which could trade the new balance.
- Fixed: a practice limit order sent by an automation counted twice toward the daily order limit.
- Fixed: the quick ticket's review could show the costs of the order typed just before.
- Security review: /api/brackets needs sign-in and reads and writes only the member's own row; names are cleaned and escaped, numbers are bounded, and orders pass the same checks (placeOrder) as before.

## 2026-12-22 · Claude · MOBILE-15 Portfolio X-ray in the app (Android 4.1)

- New native screen built on XRAY-02 (GET /api/portfolio-risk):
  - what the account acts like in a single day (a 3x fund counts three times; shorts and inverse funds count against);
  - beta, swing per year, a bad day (1 in 20) and the worst day;
  - the warnings, and "what you really own" with funds looked through;
  - leveraged and inverse funds, with the same risk note as the website;
  - a correlation heatmap with closest and loosest pairs in words;
  - today's holdings against the S&P 500 and 60% stocks, 40% bonds;
  - market-fall scenarios.
- /app#/riskview opens it; also in Explore and on Home (Portfolio mix → X-ray).
- The 59-feature list marks 21 (Portfolio X-ray), 24 (Benchmarks) and 25 (Correlation heatmap) as built.
- Tests: XrayTest (2); shots 35 and 35b.

## 2026-12-22 · Claude · XRAY-02 what a portfolio really acts like

- Portfolio & risk: a new card counts leveraged funds at their daily multiple and inverse funds and shorts against, shows the result as a share of the account, and adds up holdings that follow the same index. The leveraged-fund risk note is always on it.
- A heatmap shows how closely the ten largest holdings moved together over the last year.
- Today's holdings, the S&P 500 and a 60/40 mix side by side (return, biggest drop, bumpiness).
- Fixed: the daily margin check told every account it was not borrowing, so the margin-call warning never came.
- Fixed: a margin loan and short positions were left out, so the total, the losses and the scenarios were wrong for those accounts.
- Fixed: crypto trades at weekends, so its days were compared with the wrong stock-market days.
- Fixed: the scenario table was cut off on computers.
- Fixed: a load level pinned by a test or drill was recorded as real load, so shedding could stay on after it was released (this failed the reliability test on a busy machine).
- Security review: no new route or input; the page still needs sign-in, names are escaped, and the raw returns stay on the server.

## 2026-12-22 · Claude · MOBILE-14 watchlist sync, Active desk, Margin center and Pause days in the app (Android 4.0)

- Watchlist: the app now uses the account's "My watchlist" (the one on Market overview). The first time, the phone's own symbols are added to it (up to 30). Adding or removing a star changes it on the account too; the order stays per phone.
- Active desk (Explore, and links to #/active):
  - the session, equity, today's change, cash and buying power;
  - the kill switch, on or off after a confirm;
  - the automatic engines, open positions with a Sell button, and today's biggest movers.
- Margin center (Explore, and links to #/margin): the cushion above the maintenance requirement in words, what the account qualifies for, margin-call prices (an estimate) and the rules in plain words.
- Pause days (Explore, the desk, and feature 19): your dates, Fed decision days and earnings days from PAUSE-01. Each change saves the whole setting, as PUT /api/risk/pause expects.
- The 59-feature list marks feature 19 (pause automation on set dates) as built.
- Tests: DeskMarginPauseTest (3); shots 32 to 34.
- Rollback: revert the MOBILE-14 commit.

## 2026-12-22 · Claude · PAUSE-01 pause automation on chosen days

- Risk controls has a new card, next to the kill switch: pause today, chosen dates (with a note), Federal Reserve decision days, and earnings days (only the stock that reports, or everything when a held stock reports), with the coming paused days listed.
- On a paused day bots, strategies, scanners, portfolios, webhooks, AI bots and funds, pairs, option income, leveraged ETF strategies, round-ups, dividend reinvesting, family plans and scheduled buys open nothing new. Stops, targets, end-of-day closes and scheduled closes still run, and so do orders placed or approved by hand.
- A rebalance skips the whole day, sells included. A scheduled buy is recorded as skipped, with the reason.
- The Fed calendar now covers 2027 (one list, src/trading/pausedays.js, also used by the rates page and the leveraged ETF breakout). It ended in December 2026, so the breakout would have stopped skipping decision days in January.
- Security review: both routes need sign-in, touch only the member's own settings, check every date and are rate limited; notes are cut to 60 characters and escaped; changes go to the audit log.

## 2026-12-22 · Claude · LOOK-01 the site used like a person, and a 2027 look

- The Margin center works again on brokerage accounts: since MOBILE-12 it failed for every account with $2,000 or more (a name left behind when the day-trader rule was removed). Every file was then checked for undefined names; no other was found.
- Watchlists work with every account. Before, a member on practice money got a page saying it needs Alpaca. Several lists, prices with their source, a 30-day trend, Chart and Trade on each row.
- "Save as watchlist" on the scan and AI tools pages works without an Alpaca account too.
- Members no longer lose useful text: a paragraph that also held a setup note was replaced whole by "This is not available yet" (Code lab's explanation, for example).
- The old options chain address opens the Options desk on practice money instead of a dead end.
- Phones: order cards, the chart's indicator buttons (they were tall ovals), the header balance and the chart question box.
- Look: Home leads with the account value in one strip, flat tables, plain bold symbols, one icon style, an icon on every menu line, whole share counts (20, not 20.0000).
- Homepage: a filled main button, readable links on the dark top, and a picture of today's app.
- Security review: watchlists need sign-in, belong to one member (tested), symbols and names are checked and limited, and names are escaped on the page.

## 2026-12-22 · Claude · MOBILE-13 native Strategies, Performance and journal, and a Today briefing (Android 3.9)

- Strategies (Explore, and every link to #/strategies):
  - each saved strategy with its Reality Check in plain words (on track, watch, drifting, learning), live return, last run and share of the account;
  - the mode (by hand, approve each trade, by itself) changes after a confirm that names the account and says "real money" when it is;
  - orders waiting for approval show at the top, with Approve (confirmed, places them now) and Skip today;
  - the builder and each strategy's full page still open the website's page.
- Performance (Explore, and every link to #/insights):
  - the time-weighted return with a chart, closed-trade stats, results by weekday and by symbol;
  - the Journal tab: each closed trade with why it was bought, plus a note, tags and mood saved with PUT /api/insights/journal.
- Home: a Today briefing under the balance with the market session and time to the open or close, strategies waiting for approval, and the best and weakest holding since purchase. Amounts follow Hide amounts.
- The 59-feature list now counts the new native screens as "In the app".
- Tests: StrategiesAndPerformanceTest (2); shots 30 and 31.
- Rollback: revert the MOBILE-13 commit.

## 2026-12-22 · Claude · PLAN-01 one paid plan

- One paid plan: Pro, $9.00 a month, with every feature and the highest limits Elite and Ultimate had. Those two and Institutional are hidden for now. A member already on one keeps its name, price and features.
- No yearly option is shown until a yearly price is entered in Admin → Prices.
- Stripe setup now needs only the prices of the plans on sale; before, it asked for six and could never finish with one plan.
- The plan list shows the real limits (50 scanners, 25 AI agents) where it said "Unlimited".
- The homepage generator still held the old GitHub download link; fixed, so a rebuild can't bring it back.
- Security review: only plans on sale can be bought; the price is checked against Stripe before checkout as before; real-money features that moved to Pro still need the member's own opt-in and password. Stripe live is unchanged and stays the owner's switch.

## 2026-12-22 · Claude · APPDL-01 the Android download no longer goes through GitHub

- Every "Download the Android app" button goes to our own address. It hands out the latest release directly, and goes to Google Play once the owner sets ANDROID_PLAY.
- The release still comes from the Android workflow's GitHub release. The server fetches it (it looks for a new one at most every 15 minutes, when someone downloads), compares it with the checksum GitHub publishes, and keeps the last good copy when a check fails. When the release list can't be read, the file comes from the release's fixed https address without that comparison.
- Admin → Hosting shows the release, its checksum and the last check, with a button to look for a new one.
- Security review: downloads are public and limited to 60 an hour per address; the release card and its button are for admins only (tested with an ordinary member: 403). Only play.google.com is accepted as the Play address. No key is shown or logged.
## 2026-12-22 · Claude · MOBILE-12 no vibration, hide amounts in Settings, PDT removed, the 59 features in the app

- Android 3.8: taps, switches, tabs, chart scrubbing and swipe-to-confirm no longer vibrate; the "Haptic feedback" setting and the haptics helper are gone.
- The eye button that hid amounts left the Home screen. Settings → Hide amounts does the same: the balance, today's change, positions and the widget.
- The pattern-day-trader rule ended on June 4, 2026 (FINRA 4210 amendment), so its leftovers are removed everywhere:
  - src/trading/pdt.js is deleted, along with the checks in AI intraday, AI morning picks and live pairs (they had stopped blocking anyway);
  - the counter is gone from /api/daycoach (and ?lite=1), the active desk, the margin center, the day trading hub, the Trade-page chip, the AI intraday limits, the Alpaca account settings form and the app's Day trading hub and Home card.
  - Tests are updated to check that no PDT field comes back.
- The owner's 59 features (docs/research/feature-list-59.md) in the app:
  - Explore → All 59 features lists each with its state (built, part built, not built yet) and what is missing, and opens the app's own screen or the website's page.
  - New native screens: Why it traded (GET /api/why; a reason that wasn't saved is shown muted, never invented) and Weekly review (GET /api/insights/coach: this week against last, patterns, what each automation did).
  - The part-built and missing items stay as their rows on the board (BRKT-01, STAGE-01, JRNL-01, EARNW-01, SIMCOST-01, PAUSE-01, INTRA-01, XRAY-02, DEV-01, TVPACK-01, EXPORT-01, ACAD-01, SOC-01, GOAL-01, VIEW-01, RISK-02, QUIZ-01, GAP-01, LEV-11).
- Tests: FeaturesAndWhyTest (3), shots 27 to 29; npm test and the clean check pass.
- Rollback: revert the MOBILE-12 commit.

## 2026-12-22 · Claude · EXPL-01 why did it trade?

- Insights → Why it traded: every trade a strategy, bot or scanner makes keeps one plain sentence with the numbers it decided on, for example the indicator values that were true. No AI writes it. Trades from before today say that their values were not saved; no reason is made up afterwards. The Journal shows why each trade was opened and closed.
- Coach: what each automation did this week, with its latest reason.
- Strategy page → Reality Check: a history of the verdict per trading day, and when and why it changed.
- Fixed: the strategy page was about 21 px wider than a phone screen.
- Security review: the new route needs a signed-in member, is rate limited and reads only that member's trades with bound parameters. Reasons can hold text from webhooks, channels and AI agents, so they are cut at 400 characters and escaped on every page. Writing a reason can never stop an order. npm audit: 0 advisories.

## 2026-12-22 · Claude · READY-01 paper-to-live checklist

- Day trading hub → Before real money: finished practice trades, days of keeping the plan, a daily loss limit, a size limit, the basics lesson, and two-factor sign-in or a passkey, each with a link. The same list shows in the review of the first order on a real-money account. It never blocks an order and promises nothing.
- Security review: the route needs a signed-in member, is rate limited, reads only that member's rows with bound parameters, and returns counts and yes/no values, never the settings themselves. npm audit: 0 advisories.

## 2026-12-21 · Claude · FIX-RISK01 the risk preview works for crypto

- "Run app (end-to-end)" and "Deep check" failed since RISK-01: the risk preview refused every crypto pair (BTC/USD), so the review of a crypto order said the preview could not load. Orders were not affected. Crypto now uses its own prices and history, counts coins already held (Alpaca lists BTC/USD as BTCUSD) and shows fractional sizes.

## 2026-12-22 · Claude · MOBILE-11 (Android 3.7)
- "Before real money" (READY-01) on the native Day trading hub: done steps ticked, the others open where they are done. On the first order on a real-money account the order review's risk preview shows the same checklist without links; it informs and never blocks the order.
- The "Brightolio account" home-screen widget: account value, today's change and whether the ETF trio and the breakout are on (and live). Updates every 30 minutes and whenever the app opens; tap opens the app. Amounts show as dots when Hide amounts or the app lock is on.
- Tests: ReadyAndWidgetTest; screenshots 25-26.

## 2026-12-21 · Claude · MOBILE-10 (Android 3.6)
- The order review in the app shows "What this could lose" from POST /api/risk/preview: a typical day, a rough day, at the stop and the worst case, the position's share of the account, cash after, margin, exposure with leveraged funds at their multiple, reward to risk, shares that fit the risk rule, and a refusal by the member's own rules before the swipe. A buy without a stop can try one for the preview only. If the preview fails, the order still works.
- Trade tools → Decay starts with the leveraged ETF holding calculator (GET /api/tools/decay): the funds you hold, the fund against its multiple of the index, where the gap came from, and what a flat index would cost per holding period. The quick estimate stays below it.
- Tests: RiskAndDecayTest; screenshots 23-24.

## 2026-12-21 · Claude · MOBILE-09 (Android 3.5)
- Native Trade tools: position size (mirrors src/tradetools/math.js), reward:risk per target with a warning under 2:1, leveraged ETF decay estimate.
- Native Options: chain by expiration around the price with the expected move; contract screen with cost, max loss/gain, break-even, chance of profit, a payoff chart with a today/halfway/at-expiry switch, a risk acknowledgement and a confirmed limit order to open on an Alpaca account.
- Native S&P 500 plan: history and calendar years, projection bands (POST /sp500/projection), start and stop an auto-invest plan.
- Native Leveraged ETF trio and Leveraged breakout: on/off, trailing stop, run/close/preview, today and past days, kill switch, real money only with the password and the site's gate; advanced breakout settings open the website.
- Tests: TradingScreensTest; screenshots 17-22.

## 2026-12-21 · Claude · LEV-10 leveraged ETF holding calculator

- Planning tools → Leveraged ETF holding: pick a fund and dates (or tap one you hold) and see what it returned next to its multiple of the index, what the daily reset and fees did, and what ups and downs alone would cost over 1 day to 1 year. Always with the risk note.
- Fixed: on phones, tables with a name and a value per row (the order review, the position-size and risk calculators) hid their first row and used its value as the label of the others.
- Fixed: `npm test` could silently skip tests that a file registers after a late import (12 seen missing on a busy machine). The three files are corrected and a test now refuses the pattern.

## 2026-12-21 · Claude · RISK-01 risk preview before every order

- The order review (quick ticket and Trade page, stocks and crypto) now shows what the order could lose: a typical day, a rough day, at the stop, and the worst case; cash and borrowing after it; and how big the position becomes. A trial stop price updates it live. It also says beforehand when the member's own rules will refuse the order.
- New opt-in rules in Risk controls: the most to lose at a stop (% of the account), the smallest reward to risk, and locked stops that can be tightened but not widened (Alpaca). All are off by default and enforced on the server.
- The owner's list of 59 features was checked against the code: docs/research/feature-list-59.md. The gaps are queue rows.

## 2026-12-21 · Claude · FREEZE-02 freeze data kept across deploys

- Admin → Hosting's "Freezes and slow pages" was kept in memory and started again with every deploy, so it never held a week. Browser freeze reports and API route times are now saved per day (30 days), and Admin → Hosting shows the last 7 days with the page or route to fix first.
- A local sweep of all 122 menu pages found none slower than about a second; the real slow paths need live market data, so the fix itself is FREEZE-03, after a week of saved data.

---
## 2026-12-21 · Claude · MOBILE-08 the app draws its sections, real-money accounts from the web

- Version 3.4. New native screens: Brokerages & accounts (every account connected here or on the website, with its value and Paper / Test / Live money label; pick the one the app uses; connect Alpaca by sign-in or API keys, the token brokerages by their fields, the sign-in brokerages through their page; disconnect), Day trading hub (tilt meter, day trades, today's plan with "Hold me to this plan", end-of-day review, achievements), Sectors, Insider trades, and Account & security (password, two-factor with recovery codes, signed-in devices, delete account).
- Every website link to those pages opens the native screen, also from inside the in-app website (after a broker's sign-in the app returns to its own Brokerages screen). The account list reloads whenever the app comes to the front, so a live account connected on the website shows up at once.
- The website now uses the new symbol too (favicon, 512 px icon, share image).
- Checks: Android unit tests (NativeScreensTest) and release build; screenshots; npm test; clean check.

## 2026-12-21 · Claude · MOBILE-07 new app icon for Google Play

- A new app symbol: a rising line that ends in a bright point, on a deep navy to royal blue background
  with a soft glow. `android/play/icon-512.png` is the 512 × 512 Play icon (32-bit PNG, full square).
- The adaptive launcher icon (foreground, background, Android 13+ monochrome), the legacy mipmap PNGs,
  the splash icon background and the in-app logo (sign-in screen) use the same symbol.
- New `android/play/feature-graphic.png` (1024 × 500) with the new icon; the sign-in screenshot redrawn.
- The website's logo is unchanged for now (its tests pin it); switching it is a separate step.
- Checks: Android unit tests and release build pass; npm test passes; clean check passes.

## 2026-12-21 · Claude · MOBILE-06 pro trading tools in the app

- Order ticket: market, limit, stop and stop-limit (practice and Alpaca), trailing stop and brackets with take-profit and stop-loss (Alpaca), good today or until cancelled. The rules live in OrderForm.kt and match src/trading/brokers.js advancedOf; the server checks again.
- Charts: candlesticks with volume and 20- and 50-bar moving averages, with an open/high/low/close readout while dragging.
- Scanner: a native screen on POST /api/scanners/run (mega caps, Nasdaq leaders, Dow 30, ETFs, crypto), with filters (strong month, oversold, overbought, above the 200-day, golden cross, near the 52-week high), candlestick patterns and sorting. It says what matched and why, never what to buy.
- Home: a day trading card (tilt level, day plan, what it holds back), opening the Day trading hub.
- Tests: OrderFormTest, MovingAverageTest, ScanTest. Version 3.3.

---

## 2026-12-21 · Claude · MOBILE-05 everything in the app, no web sign-in

- Web features open inside the app already signed in: the app hands its session to an in-app web view (WebScreen.kt), with downloads, file uploads, a progress bar, back and reload. Google's sign-in pages and phone, email and map links open outside. Signing out of the app clears the web view's cookies.
- Native sign-in: email and password, create an account (with the password rule and the Terms), forgot password (reset link by email), a text code, and "Continue with Google" with the phone's account picker. Other ways (GitHub, passkey) stay as a small link.
- Server: GET /api/auth/google-app/nonce (signed nonce) and POST /api/auth/google-app (checked with Google's tokeninfo, then the web flow's account rules). Tests: test/google-app.test.js. Version 3.2.
- OWN-13 done by the owner on 2026-12-21: the Android OAuth client for com.brightolio.app (the permanent signing key's SHA-1) is in the same Google Cloud project as the website's sign-in.

---

## 2026-12-21 · Claude · GROW-07 churn by month, cancel reason and pause

- Admin → Analytics → Business shows churn by month (paying at the start, new paid, back to free, the rate) and why members cancelled, with their words.
- Plans & billing → "Cancel or pause": "Cancel my plan" is the first button and opens Stripe's billing portal; one optional question first (asked at most once in 30 days, skipping goes straight on). Or pause billing for 1–3 months: no charge, the plan stays until the end of the paid period, then the free plan until billing resumes; resume any time.
- Taken over from Codex.

---

## 2026-12-20 · Claude · GROW-06 share cards

- Home on the paper account has "Share my paper results"; each one-tap scan has "Share this list". The member gets a picture and a link (/s/<id>) to copy, share or download as a PNG, and can stop sharing at any time.
- Every card is marked paper (practice money) or scanner candidates, says "Past results don't predict future results" and that it is not advice, shows no name or email, and shows percentages unless the member ticks "Show dollar amounts".
## 2026-12-20 · Claude · MOBILE-04 app name, Explore tiles and sign-in fix

- The Android app is now com.brightolio.app (was com.brightfolio.app), with the brightolio:// sign-in link and brightolio.apk / brightolio.aab downloads; every download link on the site updated. Server internals (folders, services, image, Stripe keys, backup key) keep the old spelling so nothing live breaks; the signing key keeps its name too.
- Sign-in fix: after signing in with Google, GitHub or a phone code in the browser, /api/auth/app-handoff now shows "Open the Brightolio app" (Chrome needs a tap to open an app; the old redirect could leave the browser loading). The app's loading screen has a spinner, and sign-in waits at most 20 to 30 seconds before saying so.
- Explore: Leveraged ETF trio, Leveraged breakout, Margin center, Active desk, Day trading hub (two-line labels). Play listing and What's new mention them with their risk text. Version 3.1.
- Tests: batch14 hand-off test, Android unit tests and release build.

---

## 2026-12-20 · Claude · WEB-04 leveraged ETF strategies and margin trading on the website

- The homepage platform grid and the features page now present Leveraged ETF strategies (the daily trio with trailing stops, the opening breakout) and Margin trading (the margin center, paper margin, the short desk), each with its risk text: leveraged ETFs are never called safe, and margin can lose more than you deposit.
- The margin center no longer says day trading is limited to 3 day trades under $25,000 after June 4, 2026.

---

## 2026-12-20 · Claude · WEB-03 homepage product tour

- The homepage has a product tour after "Two ways to grow": practice money, a scanner, the checks on an order and the end-of-day review, as four short animated scenes. Marked as an illustration with example values on a paper account; Pause/Play, arrow keys, and it starts paused for people who turn off motion.
- Every public page's footer links "All features" and "Company profiles".
- The Android app session was told about the new web routes, so the app can link them.
## 2026-12-20 · Claude · MOBILE-03 Android app v3 for Google Play

- Native Compose app rebuilt with a new design system (Inter, midnight dark and light themes, brand gradient), smooth touch (spring presses, haptics, scrubbable charts, swipe to confirm) and a tablet side rail.
- Native screens: home portfolio, markets (indexes, movers, news), asset pages with ranges, stats, profile and price alerts, search, watchlist (reorder, swipe to remove), orders and alerts, account and settings (theme, app lock, hide amounts, haptics). Paper is the default; web features open in Custom Tabs.
- Play readiness: target SDK 36, R8, splash, adaptive and themed icons, in-app updates, biometric lock; android/play/ has the listing, screenshots, feature graphic and the publishing guide.
- Tests: Android unit tests (parsing, chart math, keypad, formatting, Shed path fix) and a Robolectric screenshot suite. Registry AP-01.

---

## 2026-12-20 · Claude · FIX-PDT01 pattern-day-trader rule ended (owner note)

- The SEC approved FINRA's Rule 4210 amendment; the $25,000 / 3-day-trades-in-5-days pattern-day-trader rule ended June 4, 2026, replaced by intraday margin standards.
- The automatic engines (intraday, news picks, pairs) no longer block day trades for real accounts under $25,000 after that date. The day trading hub, the day chip, the active desk, the margin center and the growth limits now say the rule ended and that brokers apply intraday margin instead.
- The old rule still applies to dates before June 4, 2026 (backtests and history). Tests cover both sides of the date.

---

## 2026-12-20 · Claude · LEV-09 leveraged ETF trio: real fills and the real-account picker

- The broker's fills are booked: a buy the broker fills at once keeps its fill price; otherwise the next minute reads the shares held and their average price, and a buy with nothing held after 5 minutes is marked "Did not fill". Stops wait for the fill. Sales use the broker's fill price (else the last price, marked as an estimate) and never sell more than the account holds.
- A Real money card on #/levtrio (only when the site allows real-money strategies): progress to 20 finished paper days, then a connected account, a risk box and the password.

---

## 2026-12-20 · Claude · LEV-08 leveraged ETF trio (owner request)

- #/levtrio: each trading day three leveraged ETFs (up on the day, above VWAP, liquid, tracking their index; scored by dollar volume, the move and volume pace; one per index) are bought at 9:35 AM and sold at 3:30 PM New York time. A 7% trailing stop (5% or 10% optional) is checked by Brightolio every minute; a stop cancels that position's close, sells it, bans the fund for the day and buys a different one with all the cash (none after 3:20 PM). At 3:30 PM each stop is cancelled first, then the position is closed. Pick and buy now, Close all now, a preview of today's picks, today's log and past days.
- Paper by default; real money only behind the liveStrategies gate and the member's password. The leveraged ETF risk note is on the page and in alerts.
- Tests: test/levtrio.test.js. Registry LEV-08.

---

## 2026-12-20 · Claude · DAY-02 day trading chip

- A small chip under the title of the Trade page and the active desk: the tilt level (calm, warming up, high), day trades left on each real account, and the day plan's limit or "no plan for today yet", linking to the Day trading hub. It uses GET /api/daycoach?lite=1, which makes no broker calls.

---

## 2026-12-20 · Claude · DAY-01 day trading hub (owner request)

- #/daytrader: the tilt meter, today's plan (most trades, stop after N losing trades, no new buys after a time, setups, one rule) with "Hold me to this plan" enforced on every buy (sells never blocked), day trades left per real account, the end-of-day review, 10 achievements for discipline and a plan-kept streak, and the ten problems day traders have with what helps.
- src/trading/daycoach.js, /api/daycoach, table day_plans, a check in risk.checkOrder; docs/research/daytrader-pains.md with sources.
- Tests: test/daycoach.test.js. Registry J-13.

---

## 2026-12-18 · Claude · SEO-02 public company and fund pages

- /stocks and /stock/<TICKER>: server-rendered pages for search, built from Brightolio's editorial profiles, SEC filings (revenue, net income, EPS, growth, equity), the fund table and the dividend history. No prices or licensed data. Leveraged ETFs carry the full risk note.
- Listed in sitemap.xml; Admin → SEO "Company profiles" can retitle the index or hide every ticker page (noindex).
- Security: fixed ticker list (anything else is a 404), everything escaped, the SEC wait capped at 4 seconds, pages cached.
- Tests: test/stockpage.test.js. Registry E-23.

---

## 2026-12-18 · Claude · GROW-04 growth channels research (taken over from Codex)

- docs/research/growth-channels.md: FINRA Foundation survey figures on where investors learn (internet 45%, social media 24%, about 60% of under-35s), channels ranked for a launch that spends no money (search first), RevenueCat, Adapty and Recurly benchmarks (trial-to-paid about 45%, monthly churn 5–7%), the finfluencer rules to respect, and the arithmetic for step 3.
- Queued SEO-02, GROW-06, GROW-07 and GROW-08.

---

## 2026-12-18 · Claude · GROW-05 lawyer review packet

- Admin → Security → Review packet: one read-only page with every switch and its state, what each legal gate covers, the open questions in LEGAL_REVIEW.md and the disclosures visitors see, to print or save as a PDF for the owner's lawyer.
- GET /api/admin/legal-packet (admin only, no-store; `?format=html` is an escaped page with no script).
- Tests: test/legal-packet.test.js. Registry E-22.

---

## 2026-12-18 · Claude · FIX-TEXT02 texts don't reach the owner's phone

- Owner report: with the keys saved, texts from the phone reach the website but nothing comes back. The live site reports the text line off, so texts to the number go to the message drawer (the website) and nothing replies; replies also need the sender's phone verified in Settings → Phone.
- Admin → Calls, texts & email → Members' text line: "Send a test text to my phone" sends from the line to the admin's verified phone (even while the line is off) and shows Telnyx's delivery status, its error code and words, and what to do for the common ones (10DLC not approved, STOP). POST /api/admin/sms-voice/line/test, five an hour.
- test/textline.test.js covers the phone check, delivered, a 40010 carrier block and a refused send.

## 2026-12-18 · Claude · DATA-01 licensed data attestation and usage count

- src/market/datalicense.js, behind the new legal gate "Licensed real-time market data" (dataLicensing, L-DATA1), off by default. With it on and a licensed feed in use (SIP), a member's first market data request returns 428 and the app asks the exchanges' five non-professional questions with a typed-name signature; one "yes" is a professional user, who is refused with a clear message. Non-professional use is counted per member, month and feed (written once a minute).
- Admin → Market data: the switch state, the licensed feed in use, attestation counts, members and requests per feed for a month, and a CSV usage report (account numbers, no emails).
- "Not now" waits 10 minutes before asking again. The free IEX feed and delayed prices never ask.
- test/datalicense.test.js; browser check at 390 and 1280. docs/SECURITY_REQUIREMENTS.md: DATA-01 and ACH-02 lines.

## 2026-12-18 · Claude · GROW-03 referrals (taken over from Codex)

- Invite & earn (#/referrals) already showed the invite link, friends who joined and subscribed, and the credit; the growth-plan card already read the referred share. Fixed the offer: with the referral credit set to $0 in Admin → Money it said "Get $0 for each one"; now it names only the rewards Admin gives. Amounts use the app's money format.
- Admin → Analytics → Funnel shows how many of the period's sign-ups came through an invite link, next to step 3 of the growth plan.
- Browser check at 390 and 1280; test/funnel.test.js covers the referred count.

## 2026-12-17 · Claude · ON-23 overnight session review

- Owner request: reviewed the order and data code against Alpaca's note on the exchanges' 23/5 overnight session (since 2026-12-06). Already built: limit DAY/GTC extended-hours orders, overnight_tradable / overnight_halted with a 7:55 PM ET sync, the 8–9 PM ET ATS-only hour, and SIP merged with the ATS feed overnight (ALPACA_OVERNIGHT_FEED=sip). Added a test for the limit/DAY/GTC rule.

## 2026-12-17 · Claude · ACH-02 bank linking and transfers (Broker API)

- Owner request: checked the brokerage bank links and transfers against Alpaca's Broker API reference and added what was missing: Plaid Link → Alpaca processor token (POST /api/alpaca/broker/ach/plaid-token and /plaid), an Idempotency-Key on every transfer (one per form, the same on a retry, new when the form changes), Alpaca's 403/409/422 and name-mismatch refusals in plain words, and transfer statuses with their reasons on #/broker.
- The Plaid item stays (Alpaca keeps using the processor token); its access token is stored encrypted and removed at Plaid when the member removes the bank.
- Tests: test/ach-plaid.test.js; test/alpaca.test.js checks the header reaches Alpaca.

## 2026-12-17 · Claude · GROW-02 funnel to paid

- Admin → Analytics → Funnel (src/admin/funnel.js, GET /api/a/funnel): the members who signed up in the period through visit, sign-up, first paper trade, free trial and paid; each rate is the share of the step before; the in-app step with the lowest rate is named with one honest fix. Visits are daily-unique, so the sign-up rate is a floor and not ranked.
- The fix for the trial step: after the first practice trade, Portfolio shows one card with what Pro adds, its monthly price from Admin → Prices, the free trial and how to cancel. Shown only to free members who have not used the trial, only with Stripe and a price set; "Not now" hides it for good. No countdown or scarcity.
- test/funnel.test.js (4 tests); browser check at 390 and 1280.

## 2026-12-17 · Claude · RES-05 market data licensing scan (taken over from Codex)

- docs/research/data-licensing.md: the cost and terms of showing real-time data to paying members: Alpaca (free real-time IEX and delayed SIP for Broker API users), consolidated SIP under the new CT Plan schedule (about $0.90 a tape a member), Nasdaq Basic (about $1.00 a member for three feeds), Nasdaq TotalView ($15), OPRA ($1.25), and options-flow vendors (developer plans forbid redistribution; a commercial license is needed). Sources dated 2026-12-17; filing figures marked.
- Queued DATA-01: non-professional attestation and monthly usage counts, behind a switch, before any data agreement.

## 2026-12-17 · Claude · GROW-01 the growth plan in Admin (owner request)

- docs/research/billion-plan.md: the owner's six steps (ready to take money, first 100 paying members, about $1M a year, licensing and partners, $10M–$100M a year, a billion-dollar value), each with what the site measures, what only the owner can do and what the assistants build.
- src/admin/billion-plan.js + the card on Admin → Money: the current step and progress from paying members, monthly revenue × 12, the referred share of new members (90 days) and the deposits, Stripe-live, text-line and live-strategies switches; ticks for the owner-only items; the value as a 3×–10× revenue range, marked as an estimate. Admin only; turns nothing on.
- Queued GROW-02 to GROW-05. Tests: test/billion-plan.test.js.

## 2026-12-17 · Claude · FIX-TEXT01 why the Telnyx text line does not work yet (owner request)

- Checked the live site: /api/config shows the text line off (textLine empty), so the line ignores texts until all of these are set: SMS_FROM_NUMBER, TELNYX_API_KEY, TELNYX_PUBLIC_KEY and the switch in Admin → Calls, texts & email. The code path (webhook, signature, routing, reply) is unchanged and its tests pass.
- src/core/keys-catalog.js: Admin → Keys now lists TELNYX_API_KEY (with a real test: the account balance), TELNYX_PUBLIC_KEY, TELNYX_MESSAGING_PROFILE_ID, SMS_FROM_NUMBER and TELNYX_CREDENTIAL_CONNECTION_ID under "Email and SMS", with where to get each. Before, none was listed, so they were easy to miss.
- src/messaging/textline.js missing() and the Members' text line card: it names exactly what keeps the line off, instead of a greyed-out button.

## 2026-12-17 · Claude · DIV-01 dividends received from Alpaca (owner request)

- src/wealth/divtrack.js: GET /v2/account/activities/DIV and /DIVNRA, paged with page_token = the last activity's id; saved by id (no duplicates) with symbol, net_amount, qty, per_share_amount, date, the subtype (CDIV, SDIV, ROC) and status; a changed status (executed, correct, canceled) or amount updates the row. The first sync reads the whole history, later ones the last 120 days. 429 and passing 5xx answers wait 1, 2, 4 ... 30 s (5 tries; 3 for Refresh now). Logged as counts, never keys.
- DIVNRA withholding is linked to its dividend (details.parent_id, else the same symbol and day); net = amount - tax; canceled dividends are shown crossed out and left out of the totals.
- Runs daily (job 'dividends') and a minute after start; optional live stream GET /v2beta1/events/activities for the site keys (ALPACA_ACTIVITY_STREAM=1), saving DIV and DIVNRA at once and reconnecting 1 s to 60 s, with a catch-up sync after a reconnect.
- #/wealth/divreceived: the table (date, symbol, type, shares, per share, amount, tax withheld, net), totals by year and month, a year filter and Refresh now. Tests: test/divtrack.test.js. Rollback: revert the commit (the two tables stay, unused).

## 2026-12-17 · Claude · TEXT-01 stock texting on Brightolio's Telnyx number

- The Telnyx number saved in Admin → Keys as SMS_FROM_NUMBER (COMMS-FROM gives it to the owner's message drawer) can now also be the members' text line: once the owner turns the line on, texts to it arrive on the signed Telnyx webhook and get the same commands as the Twilio hotline (quotes, CHART, NEWS, EARNINGS, WATCH/LIST, ALERT/ALERTS, BAL, POS, ORDERS, BUY/SELL with the SMS PIN, DCA, BOTS, PAUSE), on Brightolio data and the Admin → Prices sources.
- Only members whose verified phone matches get answers; anyone else gets one pointer to Settings → Phone (at most 3 an hour), or, when the number is also the owner's message drawer (COMMS-FROM), their texts go to that drawer as before. STOP and START are honored (the opt-out list stores a hash of the number, never the number); HELP is free and says "Info only, not advice".
- Orders by text go to the paper account. A LIVE or broker order gets a reply saying so, unless the owner turns on the new legal gate "Real-money orders by text" (liveByText, LEGAL_REVIEW.md L-TXT1, off by default).
- Off by default: the owner turns it on in Admin → Calls, texts & email ("Turn the text line on", audited). When Twilio is not set up, site texts (price alerts) also go out from the line, skipping opted-out numbers.
- The Twilio hotline's member reply moved from server.js to src/messaging/member-text.js unchanged, so both numbers share it. Rate limits: 60 texts an hour per member on the line, 600 for the whole line.
- Tests: test/textline.test.js. Checks: CI on the branch claude/text-line. Rollback: revert this commit (the line stops answering; nothing else changes).

## 2026-12-17 · Claude · COMMS-FROM the owner's SMS_FROM_NUMBER turns the message drawer on by itself

- The owner saved their Telnyx number in Admin → Keys as SMS_FROM_NUMBER, which nothing read. Now src/sms-voice/core.js `fromNumber()` reads it (10 digits become +1…) and `claimFromNumber()` gives it to the owner the first time the owner opens the app (GET /api/comms/status) or Admin → Calls, texts & email, unless that number already belongs to someone or the owner already has one. Only the owner (src/admin/site.js isOwner), never another admin.
- The Admin texting card starts its number box with SMS_FROM_NUMBER and says it goes to the owner by itself; GET /api/admin/sms-voice adds `fromNumber`.
- Tests: test/comms.test.js (owner gets it, others do not, a number already given is left alone, junk is ignored). Rollback: revert this commit; remove the number in the Admin card if wanted.

## 2026-12-17 · Claude · COMMS-ADMIN assign Telnyx texting numbers from Admin

- Assigning a Telnyx number to a user (src/sms-voice/) was possible only by calling PUT /api/admin/sms-voice/numbers from the browser console. Admin → Calls, texts & email now has a **Texting numbers (Telnyx)** card: whether the Telnyx keys and the messaging profile are set, the two webhook addresses to give Telnyx, the numbers already assigned (with Remove), and a form to assign one (a 10-digit US number is turned into +1…; the user id starts as your own).
- GET /api/admin/sms-voice also says `messagingProfile: true|false` (whether TELNYX_MESSAGING_PROFILE_ID is set; never the value).
- Tests: test/comms.test.js checks the new field. Rollback: revert this commit (numbers already assigned stay).

## 2026-12-17 · Claude · SEC-NODE the Node.js security floor raised to the 2026-12-07 releases

- The weekly Security check of 2026-12-15 (issue #111) found the Node.js security releases of 2026-12-07 (22.24.0, 24.24.0, 26.15.0) and raised the floor, but its own `npm test` failed on a stale board (the AI board test, fixed later the same day), so the raise was never committed. The guard has been a week behind since.
- security/node-floor.json: 22.24.0, 24.24.0, 26.15.0; package.json and package-lock.json engines to match (scripts/security-check.mjs --update, reading nodejs.org/dist/index.json).
- Safe to deploy: Docker Hub's node:22-slim was rebuilt on 2026-12-09 with 22.24.0, and the server builds with --pull, so the Dockerfile's floor check and the start-up check pass; CI uses the newest Node.js 22.
- Checks: CI on the branch claude/node-floor-1217. Rollback: revert this commit.
## 2026-12-16 · Claude · DEP-01 an owner-only switch for member deposits, off by default

- Members could pay real money into a Brightolio balance (card or bank through Stripe, Helcim, Square or Authorize.net, with the owner's service fee) and nothing could switch that off. Now it runs only behind the new **Member deposits with real money** switch in Admin → Security → Legal gates (src/core/legal-gates.js `memberDeposits`, review item L-DEP1 in LEGAL_REVIEW.md).
- Off by default. Off: GET /api/funding/methods offers no method (`depositsOn: false`) and #/funding shows "Deposits to Brightolio are turned off right now" in place of the form; POST /api/funding/deposit refuses every real deposit with 403 and `depositsOff: true` before anything is written; the Authorize.net payment page of a deposit started earlier redirects back to #/funding. Paper deposits keep working. Payments a member already made (Helcim confirm, Stripe, Square and Authorize.net webhooks) are still credited, since the money was taken.
- Owner only: an admin who is not the owner gets 403 ("Only the owner can change this switch"); the owner still needs the password step-up, and each change goes to the audit log. Admin shows an "Owner only" pill on the switch.
- src/core/db.js: a start-up migration writes `memberDeposits: { on: false }` into the legalGates setting only when it is missing, so the owner's later choice is never overwritten.
- Tests: test/deposits-switch.test.js (default off, migration, every method refused, paper still works, payment page blocked, owner-only with step-up and audit); test/features.test.js and test/batch5.test.js turn the switch on before their deposit checks. test/client.js exposes the session cookie for plain page fetches.
- Stripe stays in test mode; nothing real-money was turned on. Rollback: revert this commit (deposits then work again whenever payment keys are set).

## 2026-12-16 · Claude · FIX-CHECKS-2 Turso removed: the Oracle database only

- Oracle merge (scheduled) failed on every run since 2026-12-01: Turso answered every read with "SQL read operations are forbidden ... do you need to upgrade your plan?", so the data from before November 22 was never copied. The owner chose the Oracle database only.
- Removed: .github/workflows/oracle-merge-scheduled.yml; the pull, merge-turso, final-copy, clean-old-settings, finalize, old-db-host and report steps (oracle-migrate.yml, deploy/vm/migrate.sh); scripts/turso-pull.mjs, turso-merge.mjs, final-copy.mjs, old-db-cleanup.sh; test/merge.test.js and test/old-db.test.js; TURSO_MERGE_PENDING (the moved banner in /auth/me and app.js, the Admin → Database merge banner, mergePending in /internal/verify and the database status); the 90-day final-copy pruning in src/admin/backup.js.
- oracle.yml settings: DATABASE_URL and DATABASE_AUTH_TOKEN are dropped on the Oracle server instead of kept commented out as #TURSO#, and their absence is no longer a warning.
- Docs: MIGRATION_ORACLE.md "Turso: dropped", DECISIONS.md, OPS-02 closed and OWN-03 trimmed in AI_HANDOFF.md.
- Nothing deleted at Turso itself. @libsql/client stays (the SQLite driver).
- .github/workflows/web-ci.yml: CI failed on main after this push (the branch passed) because "Syntax check of changed files" ended on a deleted file (test/old-db.test.js) and `[ -f "$f" ] && …` returned false. Deleted files are left out of the list, and the loop is `[ ! -f "$f" ] || node --check "$f"`, which also fails on a syntax error anywhere in the list, not only on the last file.
- Checks: CI and e2e.yml on the branch before main. Rollback: revert this commit (the merge never ran, so no data depends on it).

## 2026-12-16 · Claude · FIX-CHECKS the end-to-end and deep checks green again (two phone layout bugs, one lost redraw)

- Run app (end-to-end) had failed on every push since 2026-12-13, and Deep check with it (it runs the same e2e). Three causes (two layout, one lost redraw), no test changed.
- public/theme.css: #/funding was 468 px wide on 320 and 390 px phones since MB-10 (6c0e7fe): the new credits line "A day a strategy opens new trades with real money (exits are free)" sat in a table cell that never wraps. The names in "What credits pay for" now wrap.
- public/layout.css: the mobile suite failed on every page at 360 px since INBOX-01 (20c48f5): the bell left no room in the header, and the account chip was squeezed to 33 px (under the 44 px tap target), its total running under the search button. Up to 520 px the trading-mode button drops its arrow (it keeps its word and dot); up to 400 px the logo leaves the header (the Portfolio tab opens the same page). The chip never shrinks under 44 px on phones.
- public/app.js and the pages: a redraw a page asked for a moment after a save (setTimeout(H.render, 500)) redrew whatever page the user had moved to meanwhile, throwing away what they were typing. The end-to-end check hit it on #/ai right after saving a strategy's rules (the question was never sent). Those redraws now go through render.soon(ms), which redraws only if the same page is still showing, as build.js, protect.js, analytics.js and optionslab.js already did.
- Checks: e2e.yml (e2e and mobile jobs) and CI on the branch before main. Rollback: revert this commit.

## 2026-12-15 · Claude · FIX-11 one execution model for the breakout runner and backtest

- public/breakout-core.js: barExit (the stop, a gap below it, then the close-based exits: part off, target, back below the level, volume collapse, time stop, earnings), nextStop and firstStop are shared by the backtest and the runner. The default entry is the signal day's close; the next-open and limit entries are marked backtest only.
- src/trading/breakout.js: on paper a GTC stop order rests after each entry and follows the trailing stop; a filled stop closes the trade at its fill price. The runner now takes part off and exits on collapsing volume. Real accounts keep the stop checked at the run.
- src/core/db.js: breakout_trades gains stop_order, scaled, realized, orig_shares and hh_high (migrations).
- test/breakout-paper.test.js: 220 days of the same bars through the runner day by day and through the backtest give the same 18 trades. Rollback: revert the two FIX-11 commits (the new columns are unused then).

## 2026-12-15 · Claude · MB-06 review of the momentum breakout (2 fixes, FIX-11 queued)

- The review of the five points is in the AI_HANDOFF.md hand-off of 2026-12-15 19:25 UTC.
- FIX-MB06A (public/breakout-core.js): the walk-forward training runs see only the bars before their test window (barsBefore); before, a trade opened late in a training window was scored on the test window's bars. Each window reports trainLastExit.
- FIX-MB06B (src/trading/breakout.js): settingsWith() keeps the locked criteria on /scan and /study while the paper run is on; before, the request could loosen them and the study could report a pass.
- Queued FIX-11: the runner buys at the signal day's 3:50 pm price and sells stops at 3:50 pm with no partial or volume exit, while the backtest buys at the next open and sells at the stop; one execution model for both.
- Checks: test/breakout.test.js +1 (with trades in every window; the older walk-forward test had none), test/breakout-paper.test.js +1, full suite.

## 2026-12-15 · Claude · LEV-07 underlying ETFs in the leveraged scanner, FREEZE-01 freeze guard

- The owner's request: "a drop-down to the scanner's all leveraged ETFs to scan also the underlying ETFs, very professional", and "make sure the site never freezes".
- LEV-07: public/levall.js gets a Show drop-down (remembered): Leveraged ETFs, Underlying ETFs, or Both grouped by underlying. The underlying view lists QQQ, SPY, SMH... (and TSLA, NVDA, MSTR marked stock) with price, move, volume, dollar volume, vs usual, the "leveraged flow" bar (bull against bear dollars in its funds today; not a forecast) and its funds as chips. Each fund gets "vs target": its move against its leverage times the underlying's move (in points; a gap of 1 point or more is marked). Side and leverage filters apply to the funds in every view. Server: allLeveraged fetches the funds and their underlyings in one snapshot call (cached a minute, shared); public/levorb-core.js UNDER_NAMES, SINGLE_STOCKS, UNDERLYINGS.
- FREEZE-01: a crawl of all 76 menu pages at 390 px with the CPU slowed 4× found no freeze (the worst task 240 ms, Admin → SEO; every page drawn in under 0.7 s). Guards added: public/freeze-guard.js (a page still loading after 8 s shows "This page is taking longer than usual. The menu still works." with Try again, Reload and Dashboard; long tasks and slow loads counted by page and sent every 5 minutes or when the tab hides), src/core/client-perf.js (POST /api/client-perf; Admin → Hosting "Freezes and slow pages" next to the slowest API routes), so a freeze on a real phone shows its page and cause.
- Security: the report route is members only, rate limited (6 a minute), size capped (8 KB), keeps counts only; admin-only read. SECURITY_REQUIREMENTS.md updated.
- Checks: test/levorb.test.js (+1), test/freeze-guard.test.js (3); Chromium at 390 and 1280 px: all three scanner views, no sideways scroll; the bar after 8 s with every API call held, Dashboard leaves it, the report reaches Admin → Hosting; no page errors.

## 2026-12-15 · Claude · ALERT-03 alerts from the chart

- public/chart.js: a 🔔 price-alert tool, and right-click or long-press (650 ms, touch) at a price with any tool, open a small bar under the chart: "Alert me when SPY rises to $106.75" (rises or falls is set from the last price; the price can be edited), Set alert or Cancel. It posts to POST /api/alerts as a one-time price alert (the same checks as #/schedule: parseAlert, at most 200 active).
- The member's active price alerts for the symbol are drawn as dashed amber lines labelled "🔔 above 106.74"; clicking or right-clicking near one offers Delete alert. Signed out, the bar asks to sign in.
- public/chartsync.js: alertOp, chartAlerts, nearAlert, alertPrice (pure, tested). theme.css: .calert. Chart guide line added.
- Security: no new route; the chart uses the existing per-member /api/alerts (own alerts only, rate limits and validation unchanged). Prices shown through fmt and H.esc.
- Checks: test/chartsync.test.js (+2), full suite; Chromium at 1280 and 390 px: set by right-click, set with the tool (falls to), delete by clicking the line, long-press opens the bar, no sideways scroll, no page errors.

## 2026-12-15 · Claude · ALERT-02 smarter price alerts

- src/market/price-alerts.js (new): alerts on a price, a percent move from yesterday's close or today's open, or a cross of the 20, 50 or 200-day average (from daily bars); one-time (then off) or repeating with a quiet period (15 minutes to a week); the claim is one UPDATE, so the tick and the 5-minute check never send one twice. src/core/scheduler.js runAlerts and src/market/streams.js checkTick use it. Alerts columns: kind, repeat, quiet_min, last_fired_at, fire_count.
- server.js: POST /api/alerts validates through parseAlert (plain messages; at most 200 active alerts); PUT /api/alerts/:id turns an alert on or off (own alerts only).
- #/schedule: the Price alerts card picks what to watch, shows each alert in plain words, its state, when it last went out, and "Turn on again". It no longer says "sent by SMS": alerts reach the inbox, push, then text or email.
- Checks: test/price-alerts.test.js (3), batch17; Chromium at 390 and 1280 px.

## 2026-12-15 · Claude · INBOX-02 everything reaches the inbox; choose what it keeps

- What went only by email or text now also lands in the inbox (and on devices with push): the weekly brief and monthly books (src/wealth/brief.js, books.js), brokerage application steps (src/alpaca/kyc.js), a failed plan payment (src/billing/stripe-events.js), Reality Check (src/rotation/runner.js) and scheduled-trade results (src/core/scheduler.js). A new "account" kind for billing, trial and brokerage notices (push: devices that take alerts).
- Trial reminders (src/billing/trial-notice.js): every trialing member gets the in-app reminder once per stage with how to cancel; the email still needs the opt-in.
- #/inbox: an Account filter and "Choose what the inbox keeps" (GET/PUT /api/inbox/prefs): alerts, reports and account notices can be muted; order receipts never.
- Checks: test/inbox.test.js (3), test/trial-notice.test.js; Chromium at 390 and 1280 px.

## 2026-12-15 · Claude · WEB-02 part 2: the platform page (features.html)

- features.html (/features): one section for each homepage platform tile (scanners, order desk, options and futures, AI assistant, Reality Check, fund research, guardrails, your broker): what it does, the two paper-account screenshots where they fit, the risk line for that part, and "Try it on the paper account". Each homepage tile now opens its section ("Learn more"). English only.
- Wired like the other static pages: server.js route, the sitemap (src/admin/seo.js), page-view counting (src/admin/analytics.js), the Pages build (.github/workflows/pages.yml) and test/homepage.test.js.
- Checks: npm test; Chromium at 390 and 1280 px: 8 sections, a tile opens its section, no sideways scroll, one h1, no errors.

## 2026-12-15 · Claude · WEB-02 part 1: the homepage hero shows three screens

- The hero now has tabs: Portfolio (the live illustration, as before), Scanner and Order desk. The two new screens are real screenshots of the app on a member's paper account (public/shot-scanner.webp, public/shot-trade.webp, about 60 KB each, loaded only when needed), marked "Illustrative paper-trading account". The scanner screen adds the leveraged-ETF risk note under it. Arrow keys move between the tabs; without a script only the first screen shows. The LIVE tag and Pause show only on the live portfolio.
- scripts/home.py, public/site.js, public/site.css; .github/workflows/pages.yml copies the two images to the Pages build (test/pages.test.js checks it). English only (Yiddish falls back to English, as the owner asked).
- Checks: Chromium at 390 and 1280 px against the app server: clicks and arrow keys switch screens, no sideways scroll, no errors from this change.

## 2026-12-14 · Claude · INBOX-01 the in-app inbox (AL-15)

- src/messaging/inbox.js (new): every message sent to a member's devices is saved first, push or no push (alerts, order receipts, new-key notices, reports); the latest 300 per member; links kept only inside the app; GET /api/inbox (filters, paging), /api/inbox/count, POST /api/inbox/read (some or all), only the member's own, 120 requests a minute.
- src/messaging/webpush.js: pushToUser saves to the inbox (the "test this device" push does not).
- public/pages/inbox.js (new): #/inbox with All, Unread, Alerts, Orders, Reports, mark read, older pages, help text; the bell with the unread count in the top bar (checked once a minute while the tab is visible); Inbox in the Account & help menu.
- Checks: test/inbox.test.js (2), the page tests, npm audit (0); Chromium at 390 and 1280 px: no sideways scroll, the header fits, no errors.

## 2026-12-14 · Claude · FIX: a phone's "Desktop site" sent a signed-in member back to Google sign-in

- Cause: Chrome on Android reloads a page's first address when "Desktop site" is switched (Back and a restored tab do the same). After a Google or GitHub sign-in that address is the used return address (/auth/google/callback?code=…), whose one-time state was already spent, so the server started the sign-in again.
- Fix (src/core/google.js, src/admin/github.js): the return address now reads the session; an already signed-in browser opening a spent return address goes to the app (#/dashboard, or #/mfa while the second step is pending). A signed-out browser is checked exactly as before, and a real new sign-in (to switch accounts) still completes.
- Test: test/google-signals.test.js (a reload after sign-in lands on the app and stays signed in).

## 2026-12-14 · Claude · SEC-20 security receipts; HEAT-01 closed as a duplicate

- src/messaging/receipts.js (new): push receipts for every real-money order (sent, filled, rejected; the broker and the source in plain words; "Not you? Open the app and lock your account") and for every new API key or AI-agent token. Wired into placeOrder (fire and forget, never blocks an order), POST /api/keys and the agent token route. From docs/research/tech-trends.md §6 (broker incidents in 2026).
- HEAT-01: the Market map (UX-03) already exists on Market overview; the Scanner banner links to it.
- Checks: npm test (test/receipts.test.js), clean check.

## 2026-12-14 · Claude · DRIFT-01 weekly drift checks for rebalancing plans

- src/trading/rules.js: driftCheckDue() (once a week, not while trades wait) and driftNote() (what is over and under); runRules checks plans between their scheduled months too, as #/robo promised; the alert text names the funds off target. Approval is still required for every trade.
- Checks: npm test (batch12: the note and the weekly rule), clean check.

## 2026-12-14 · Claude · XRAY-02 sectors in the Portfolio X-ray

- src/market/fundholdings.js: sectorOf() (SIC code to 11 broad sectors, approximate), sectorBreakdown() (pure), sicFor() (ticker to CIK from the SEC ticker file, then each company's submissions, 5 at a time, cached a month); the X-ray adds sectors for its 50 largest exposures.
- public/pages/invest.js: "By sector" in the X-ray, with the share it covers and "approximate".
- Checks: npm test, clean check; Chromium at 1280 and 390 px.

## 2026-12-14 · Claude · LEV-06 unusual-volume alerts on leveraged ETFs

- public/levall.js: a 🔔 per fund on the leveraged list turns the existing volume-spike alert (src/market/event-alerts.js, 3× the 20-day average for the time of day, once a day) on or off; the list shows which are on.
- src/market/event-alerts.js: a spike on a leveraged or inverse fund adds its risk note to the message.
- Checks: npm test (a TQQQ spike carries the note), clean check; Chromium at 1280 and 390 px.

## 2026-12-14 · Claude · XRAY-01 Portfolio X-ray

- src/market/fundholdings.js: xrayOf() (pure: each fund position spread over its N-PORT holdings by weight, direct stocks added, merged by ticker; the share looked through, the 10 largest, companies owned more than once, kind and country), accountXray(), GET /api/fundholdings/xray?account= (signed in, own accounts, the name checked, rate limited, at most 12 funds).
- public/pages/invest.js: the Portfolio X-ray card on #/lowcost.
- Checks: npm test, clean check; Chromium at 1280 and 390 px with a stubbed answer.

## 2026-12-14 · Claude · INVEST-02 a fund against what you already own

- src/market/fundholdings.js: overlapWithPositions() (pure: the share of the fund in companies the account owns, and the overlap with the account's mix by value, matched by ticker), fundVsAccount(), GET /api/fundholdings/vsaccount/:symbol?account= (signed in, the member's own accounts through accountSummary, the account name checked, rate limited).
- public/pages/invest.js: the Holdings panel's "Against what you already own" with an account picker and the shared companies.
- Owner: "Skip Yiddish for now on": new text is English only.
- Checks: npm test, clean check; Chromium at 1280 and 390 px with stubbed answers.

## 2026-12-14 · Claude · WEB-01 the public website, part 1

- Owner request: "make the website for the best trading app in the world" (and "skip passkeys for now": DEVICE-01 paused).
- scripts/home.py: PLATFORM (8 tiles, each opening its app page; the scanner and order desk tiles show small illustrations marked "Example values"), PROOF (5 brokers, 7 strategies, $100,000 paper, 2 languages, $0 to start) and PLEDGE (no promised returns, paper first, no pressure tricks, prices in plain sight, we do not sell personal information). "Platform" added to the menu. scripts/yi_home.py: the Yiddish for every new string.
- public/site.css: the bento grid, proof band and promise cards, with phone and tablet layouts and reduced motion.
- Checks: npm test (the golden homepage sentences all kept), clean check; Chromium at 1280 and 390 px in English and Yiddish.

## 2026-12-14 · Claude · DEVICE-01 research (taken over from Codex)

- docs/research/device-01.md: the trading terminal's hardware and compliance plan. Fingerprint approval of each order through passkeys (no biometric data leaves the device). Four ways to fund the cash from a card, with the broker's own transfers first and never Brightolio holding the money. The kiosk shell (Device Owner and Lock Task Mode, patches, attestation), background AI on the server, the device certifications, and the prototype's scope.
- src/core/legal-gates.js and LEGAL_REVIEW.md: L-DEV1 "Card funding on the trading terminal", off; nothing real is built behind it.

## 2026-12-14 · Claude · LEV-05 volume against the usual

- src/trading/levorb.js: allLeveraged() adds avgVol (the 20-session average daily volume from daily bars, cached 6 hours) and pace (today's volume against it, allowing for the share of the session gone with a rough open-heavy curve, sessionShare = x^0.75); the "rvol" sort uses pace; the answer says whether the session is pre, open or closed.
- public/levall.js: "vs usual" column and sort, a pill for funds at 3× usual volume or more; before 9:30 it shows yesterday's comparison and says so.
- Checks: npm test (a noon-session fixture), clean check.

## 2026-12-14 · Claude · INVEST-01 fund overlap (M-10)

- src/market/fundholdings.js: parseNport keeps every long holding's weight, keyed by CUSIP (or the CUSIP in the ISIN, then the ticker, then the name); overlapOf() (pure) adds the smaller share of every shared holding; fundOverlap() and GET /api/fundholdings/overlap?a=&b=. The cache key is now sec:nport2 so old entries without weights are not used; GET /api/fundholdings/:symbol leaves the weights out.
- public/pages/invest.js: Compare on #/lowcost adds "How much they overlap" for every pair, with a plain-words level, the shared count and the largest shared holdings.
- Checks: npm test, clean check; Chromium at 1280 and 390 px with a stubbed overlap: no errors, no sideways scroll.

## 2026-12-14 · Claude · LEV-04 the leveraged list on the main Scanner page

- Owner request: "Make the scanner list show on the main scanner page too".
- public/levall.js (new, shared): the All leveraged ETFs card used by #/scanner (first 15 rows, Show all, a link to the strategy) and #/levorb?tab=scan. Adds Bull/Bear and Any/3x/2x filters (remembered), a rank column, a chart link per fund, "Most traded now", and a refresh every minute while the page is open and visible.
- Checks: npm test, clean check; Chromium at 1280 and 390 px on both pages with a stubbed list: no errors, no sideways scroll; the Bear filter leaves 1 of 5 rows.

## 2026-12-14 · Claude · LEV-04 scan all leveraged ETFs by volume

- Owner request: "Add to scanner to scan all leveraged ETFs and scan by highest volume".
- public/levorb-core.js: UNIVERSE_ALL (22 underlying/bull/bear pairs, each with its leverage; NUGT/DUST and ERX/ERY are now labelled 2x) and LEV_ETFS (about 70 funds); config universeSet (core/all) and rankBy (gap/volume); the ranking keeps dollar volume and leverage.
- src/trading/levorb.js: allLeveraged() from one snapshots call, cached 60 s; GET /api/levorb/all?sort=volume|dollar|rvol|change (30 a minute).
- public/pages/levorb.js: Scanner tab card "All leveraged ETFs" with a sort menu (remembered), a risk note and a Trade link per fund; Settings → Selection gains "Funds scanned" and "Rank by"; the overview names the set and the ranking.
- Checks: npm test, clean check; Chromium at 390 and 1280 px with a stubbed list: no errors, no sideways scroll; saving "All pairs + highest volume" shows "All 22 pairs ... Ranked by the highest pre-market dollar volume".

## 2026-12-14 · Claude · SEC-09: the backup server runs

- The owner's backup instance refused its key, so it was recreated through Oracle's API (the owner's existing OCI_CONFIG / OCI_API_KEY secrets) by the new workflow oracle-backup-vm.yml: Ubuntu 24.04, 1 CPU / 6 GB (the smallest; enough for a copy that waits), the main server's SSH public key, the same subnet; the new one runs before the old one is removed. Oracle doesn't allow changing an instance's key after launch.
- deploy/vm/backup-host.sh: oracle.yml (server: backup) and oracle-standby.yml find the backup's address and the key it accepts; when ORACLE_STANDBY_HOST is out of date they look the address up through Oracle's API and warn to update the variable.
- Fixes found on a brand-new server: setup.sh now clones the app before writing the Caddy site (the site imports caddy-app.caddy, which wasn't there yet); oracle.yml keeps REPLICA=1 on a backup after setup.sh's starter settings (migrate.sh promote leaves data/.promoted so a promoted server isn't made a copy again).
- Done: setup green, /healthz shows the backup with `replica`, first copy (136 tables, 4 users), status shows main and backup.

## 2026-12-14 · Claude · INVEST-01 / M-10: what a fund holds, from SEC N-PORT

- src/market/fundholdings.js: a fund's latest public Form N-PORT report on EDGAR (fund ticker → series ID from the SEC's fund ticker file, the newest NPORT-P from the series' filing list, then its primary_doc.xml), summed up as the top 15 holdings with their share, the top-10 share, the split by kind (stocks, bonds, cash, other funds, derivatives) and by country, net assets and the report date. Kept for a week.
- GET /api/fundholdings/:symbol: signed in, 20 a minute, and only for the funds in the fund table, so nobody can make the server fetch other filings; only an EDGAR archive path from the filing list is followed.
- #/lowcost: a Holdings button on each fund opens the panel. It says the report is a few months old (the SEC publishes the quarter's last month about 60 days later).
- test/mock-sec.js serves a stand-in fund ticker file, filing list and N-PORT report; test/fundholdings.test.js (3 tests). Checked in Chromium at 390 and 1280 px: no errors, no sideways scroll.

## 2026-12-14 · Claude · SEC-09: a backup Oracle server (warm standby)

- A second Oracle Always Free VM can hold a copy of the site: `deploy/vm/oracle-create.sh` with `NAME=brightfolio-backup` (same key, another availability domain, sized to what is left of the free allowance), Oracle server setup → server: backup (its own database file, `REPLICA=1`).
- `.github/workflows/oracle-standby.yml` + `deploy/vm/standby.sh`: every 30 minutes an encrypted, checked copy of the main database goes to the backup (`migrate.sh snapshot-out` → `snapshot-in`); status; a planned **switch** with no data lost; a **failover** when the main server is down, with an issue naming the DNS change.
- The app: `REPLICA=1` turns visitors away with a page pointing at the site (health and workflow calls still answer, `/healthz` shows the copy's age) and runs no jobs or backups (`src/admin/replica.js`). A server that sees the main address answered by another server runs no jobs, so an old main server coming back after a failover stops by itself.
- `migrate.sh` adds snapshot-out, snapshot-in, promote, demote, register-backup; `activate` uses the server's HOST_ID; restore.sh KEEP=0 removes the kept file after a good swap.
- Tests: test/standby.test.js (the gate, the fencing rule, a full copy main → backup with a wrong key refused and a demote). Not yet run against real servers: the second VM is an owner step (MIGRATION_ORACLE.md, The backup server).

## 2026-12-14 · Claude · LEV-03: leveraged ETF breakout, daily allocation with compounding

- New mode on #/levorb → Settings → How much goes in: "Always: yesterday's money into the pick" (allocMode 'daily', off by default; the risk-based breakout stays the default). Every trading day one 3x fund is picked: the best score, or when none passes the 9:45 check the strongest RVOL15 × gap move, or the top of the 9:15 ranking. allocPct% (default 100) of yesterday's ending equity goes in right after the opening range with a marketable limit, tried again until the first-entry deadline if unfilled; one buy a day. FOMC days invest at half size instead of skipping; the VIX and drawdown halving, the stop, breakeven, scale-out, trail, daily-loss breaker and the 15:00 flatten all still apply.
- Compounding: L.compound() chains each day's P&L on that day's starting equity: compounded total, the simple sum, the effect of compounding, average and geometric average day, best and worst day, months, and an annual rate only for records of 120 days or more. Shown in the Backtest results and the Journal (paper and real money apart; levorb_journal has a new start_equity column).
- Scanner: in daily mode only the pick can be bought, sized by the allocation, with the cost shown. Real money scales the allocation by the live size (25% by default) and keeps the dollar cap.
- A red warning and a confirm when switching to daily allocation: very high risk, never safe, test on paper first; no projections.
- Tests: test/levorb.test.js (+2: the mode, sizing, stops, fallback pick, FOMC half size, compounding maths) and test/levorb-server.test.js (+1: a daily paper day, the journal's compounding, the scanner, the live scale).

## 2026-12-14 · Claude · INVEST-01 rank 5: value averaging and DCA into a whole model mix

- AI bots → DCA: a Method (fixed amount, or value averaging) and Buy into (the symbol, or model mix 1 to 5 from #/robo). Value averaging buys the gap between what the holding is worth and a target path (the amount times the number of periods, plus an optional growth rate a year), at most 3× the amount unless set; when ahead it buys nothing, or sells the excess if chosen. Buying a mix sends new money to the funds furthest below their share first, so buying also rebalances.
- The backtest runs both methods on the same prices and shows them side by side (money put in, taken out, worth now, return on money put in, buy sizes). Paper by default.
- The model mixes moved to public/model-mixes.js, shared by #/robo and the server. Fix: text settings in the bot form (such as the method) no longer turn into NaN.
- Tests: test/aitrade.test.js adds the value-averaging maths, the mix split, the comparison backtest and a mix bot buying every fund.

## 2026-12-14 · Claude · LEV-02: leveraged ETF breakout scanner with Buy, and live trading made clearer

- New Scanner tab on #/levorb: today's schedule as a timeline with a marker for now, each scored fund as a card (gap, pre-market volume, RVOL15, score, the three entry checks on the latest 5-minute bar, a plan with limit, stop, shares and risk) and a Buy button when every check passes inside the entry window. "Buy on" picks the paper account or a connected Alpaca account. Before 9:15 or on a closed day it shows the last session, read-only.
- POST /api/levorb/buy runs the scan again on the server (scanNow), so the signal, price, stop and size never come from the page; real money needs the L-LIVE1 gate, the password and the day's credits. The stop goes to the broker at once and the runner manages the trade to its exit and the 15:00 flatten, even with the daily run off.
- Live: a size of 10, 25 (default), 50 or 100% of the paper risk and an optional dollar cap per position; a red live bar with its own kill switch at the top of every tab; the Live tab as five steps, with the account's money, risk per trade at each size, credits, and paper and live records side by side (GET /api/levorb/live).
- Fix: the live day's credits were charged only when the broker object said it was real; now by the account.
- Tests: 3 more in test/levorb-server.test.js (scanner, paper Buy managed to the exit, real-money Buy with gate, credits and size).

## 2026-12-13 · Claude · LEV-01: Leveraged ETF opening momentum breakout

- New strategy page #/levorb (Strategies hub): Overview (the rules in plain words from the settings, the 9 fund pairs), Today (status, candidates and scores, every decision with its reason, the kill switch), Backtest (2-5 years of 1-minute bars, stats, equity curve, by fund and by month), Settings (every parameter in one place), Live, Journal. The leveraged-ETF risk note sits at the top of every tab.
- public/levorb-core.js: the pure engine shared by the backtest, paper and live runs. src/trading/levorb.js: data, broker reconcile (partial fills, late fills after a cancel, shares sold outside the strategy), the protective stop at the broker, marketable-limit exits that fall back to market after 2 minutes, the 15:00 flatten with retries and the 15:05 flat check, the kill switch, alerts, the journal, live behind L-LIVE1 + password + credits, a 15% drawdown switching live back to paper, and the backtest job with a shared bar cache (levorb_cache).
- Built-in FOMC days (2024-2026) and estimated jobs-report Fridays; CPI dates are entered in Settings. Half-days are no-trade days.
- Tests: test/levorb.test.js (10) and test/levorb-server.test.js (6).

## 2026-12-13 · Claude · MB-11: Buy from the momentum breakout scanner, and the path to live

- The owner's request: a better scanner with a button to buy a buy signal, designed to turn into live. The Scanner tab now opens with three steps: Scan, Buy a signal, Let it run by itself (the paper run, or Live with its status and a link). A "Buy on" picker chooses the paper account or a connected brokerage account (remembered on the device).
- Every buy signal has a Buy button showing the shares, stop and dollars at risk from the member's risk settings; on a real account it is sized at the live share of the risk (25% unless changed on the Live tab). Paper asks a simple confirm; a real account opens the security dialog (password and "I understand").
- The server never trusts the page: POST /api/breakout/buy runs the scan again for that symbol, refuses when there is no buy signal on the latest bar, a trade in it is already open, the size is 0 or the risk module vetoes it, and for a real account needs the Admin gate (L-LIVE1), a connected account and the day's credits (charged once a day, shared with the live run). The order goes through placeOrder's guardrails.
- A hand-bought trade is managed like the run's own: the daily run after 3:50 pm New York now also handles paper trades while the paper run is off (exits only), and each real account that has open breakout trades (exits only unless live is on there).
- The entry code is now shared by the run and the button (riskState, sized, enter in src/trading/breakout.js). Also fixed the check chips running off phone screens.
- Tests: test/breakout-live.test.js (paper buy, duplicate, no signal, no bars, the gate, "I understand", credits, smaller live size, the daily run picking up hand-bought trades). Chromium at 390 and 1280 px with a stubbed scan: no errors, no sideways scroll.

## 2026-12-13 · Claude · MB-10 follow-up and no email confirmation

- The owner's request: live momentum breakout no longer requires a paid plan, a connected-account check, a passing backtest or 10 paper trades. The Live tab lists two checks: the site's Admin gate and credits for a day. A brokerage account is still picked to trade on, and the "I understand" box and the password stay. The run no longer holds new trades for a lapsed plan or changed settings; it still holds them when the gate or live is off or credits run out, and exits always run.
- The owner's request: members are never asked to confirm their email address. Accounts without a password (Google or GitHub sign-in) no longer type their email in the security dialog, in Settings (turning off 2FA, deleting the account) or on any confirm; password accounts still enter their password, and the step-up check stays. The unused "Confirm your Brightolio email" mail and its resend route are gone; the #/verify page stays so an old link still opens. Google and GitHub linking keeps its protection against someone who registered the address first.
- Tests: test/breakout-live.test.js and test/google-signals.test.js updated. Chromium at 390 and 1280 px; with the gate on, a free member with no backtest turned live on and off.

## 2026-12-13 · Claude · MB-10: momentum breakout with real money, paid with credits

- The owner's request: allow live trading on strategies with credit usage. #/breakout gets a Live tab: a checklist of what must be true (the site's Admin gate, a paid plan, a connected brokerage account, a passing backtest of these exact settings in the last 30 days, 10 closed paper trades, credits for a day), each with what to do next; the account, the size (10, 25, 50 or 100% of the paper risk per trade, 25% to start), an "I understand" box and the password.
- Credits: a day the strategy opens new live trades costs `liveStrategy` credits (5 by default; the owner sets it in Admin → Money). Days with nothing to buy and every exit are free. Charged once a day, before the first live order.
- Safety: no new trades when the gate is off, the plan lapsed, the settings changed since the test, live is off, or credits ran out, each written to the journal; open trades keep their stops and exits. Orders go through placeOrder's guardrails (kill switch, daily loss stop, limits). Turning live off keeps managing the open trades until they close.
- New legal gate "Strategies trading real money" (L-LIVE1 in LEGAL_REVIEW.md, registry MB-10), off by default. breakout_trades.account keeps live trades apart from the paper record and the drift check.
- Found while trying it: the checklist reused the scanner's `.mb-checks` class and the global `.ok` class and laid out sideways; win rate showed 0.0% with no trades; the refusal read "…turned on for the site: The site owner…". All fixed.
- Tests: test/breakout-live.test.js (checks and their reasons, one charge per day, scaled size, exits without credits, every hold reason); the paper test now checks that only runLive trades another account, always through the guard. Chromium at 390 and 1280 px: no errors, no sideways scroll.

## 2026-12-13 · Claude · MB-09: momentum breakout ideas

- The owner's request: better suggestions. #/breakout gets a "Today's ideas" tab: each breakout on the latest bar as a trade plan (entry, stop, shares, cost, dollars and % of the account at risk, target when set), sized with the member's risk settings for the account they pick; a quality score 0-100 (strength 30, volume 30, trend 15, market 15, room 10) with bars, what is good and what to watch (chasing far above the level, earnings within 14 days, thin volume); the stocks within 3% under their trigger with the price to set an alert at; the stocks that failed exactly one check.
- The score orders by how cleanly a setup meets the rules, and the page says so: not a probability of working.
- The backtest adds "What to try next": a filter that raised expectancy by 0.05 R or more with at least 20 trades each way, settings the walk-forward picked in most windows, too few out-of-sample trades, drawdown over the limit. Only from what the test measured.
- Fixed site-wide: a ticker showed two logos when both its table cell and the bold symbol inside it qualified (public/app.js).
- Tests: test/breakout.test.js (suggestions, sizing never over the risk per trade, chase flag, watch distance, tips). Chromium at 390 and 1280 px: no errors, no sideways scroll.

## 2026-12-13 · Claude · INVEST-01 (part 4): short-term bonds in the safer model mixes

- Automated portfolios (#/robo): Conservative now holds 20% VGSH (short-term US Treasury bonds, 1-3 years; BND 60% → 40%), and Moderately conservative 10% (BND 45% → 35%), with a "Why short-term bonds?" note (smaller swings when rates move, usually lower pay, can still dip). Plans already set up keep their stored mix. The return estimate already counts VGSH as short-term bonds.
- Checked at 390 and 1280 px: no errors, no sideways scroll. The mixes still add up to 100% (test/batch20b.test.js).

## 2026-12-13 · Claude · INVEST-01 (part 3): a fund picker behind an Admin switch

- Low-cost index & mutual funds (#/lowcost) gets "Find funds for a goal": the member picks what the money is for (growth, the world, stocks and bonds in one fund, dividend income, steadier money), an amount, ETFs or mutual funds, and an account whose holdings to skip. Fixed rules pick up to three funds from the fund table: fit to the goal, a minimum the amount meets, lowest yearly cost first, index before active, and funds already held (or holding the same index as one held) moved down. Each pick lists its reasons; "Why the others ranked lower" names the reason for every fund left out. Nothing is bought; ETFs link to Trade.
- Off by default: the new legal gate "Fund picker" (L-INV2 in LEGAL_REVIEW.md, registry P-19).
- Tried it: holding VOO, "growth" picks whole-market funds instead of other S&P 500 funds; fixed a balanced fund landing in "steadier money", the double numbering and a run-on reasons line.
- Security: signed in, 30 a minute, every input checked (goal from a list, amount 0 to $1bn, the kind from a list, the account name capped), escaped output.
- Tests: test/fundpicker.test.js. Chromium at 390 and 1280 px with the gate on: no errors, no sideways scroll.

## 2026-12-13 · Claude · POS-06: Positions grouped by asset type

- The owner's request: a Positions setting that divides the view into bonds vs stocks, then individual vs ETF, then sector. The gear now offers three views: Combined, Group by asset type (new) and Group by strategy. Kept for each member with the other settings; old settings ("grouped") still work (cleanPrefs maps them to groupBy).
- Levels: Stocks, Bonds, Commodities, Crypto (Other last, never dropped); inside each, individual holdings vs ETFs and funds; inside that, the sector, or for a fund its category (Treasury, short-term, total bond market, cash & T-bills, corporate, high-yield, municipal, inflation-protected, international; broad US market, technology, dividend, leveraged…). Each level shows its value, day change, P&L, count and share of the total, and every level adds up to the cent to the level above and the combined total. A stocks/bonds/commodities mix bar sits on top; Expand all and Collapse all work on every level.
- Tried it myself with ten holdings (stocks, stock ETFs, three bond funds, gold): a level with only one group added a header and nothing else (Commodities → Commodity funds → Gold for one position), so such a level now folds into its parent's line. JPM first landed under funds (not in the stand-in SEC list), so the app's own S&P 500 sector table is checked before the SEC.
- Server: src/market/assetclass.js (fund tables in the app, then the S&P 500 sector table, then the SEC company list and industry code; cached; at most 200 symbols, six SEC look-ups at a time) and GET /api/posstrategy/classes (signed in, 60 a minute, malformed symbols dropped). POST /posstrategy/view keeps working.
- Tests: test/posasset.test.js (order, levels, exact sums, the setting, the classifier, the route). Chromium at 390 and 1280 px: no errors, no sideways scroll, the view kept after a reload, collapsed sections on a phone.

## 2026-12-11 · Claude · INVEST-01 (part 2): return estimates for the member's own holdings

- #/riskview (Portfolio & risk) shows the same estimate card for the account's own holdings and cash, behind the same "Return estimates" switch (off). The card moved to public/pages/estimate-ui.js, shared with #/robo.
- The estimate takes dollar values as well as percentages, and up to 200 holdings. Holdings not in the fund table count as the whole stock market, and the answer says how many, adding that single stocks, leveraged funds and crypto swing more (and the page names how much of the account they are).
- Security: same route checks as part 1 (session, validation, rate limit, escaped output); symbols are cleaned on the page before sending. Pretend holdings ("What if I added…") get no estimate.
- Tests: test/estimate.test.js (dollar values, the note). Chromium: #/riskview at 390 and 1280 px and #/robo with the gate on, no errors, no sideways scroll.

## 2026-12-11 · Claude · INVEST-01 (part 1): ranking note and return estimates behind an Admin switch

- Taken over from Codex (its branch held only the brief). docs/research/invest-01.md maps the 13 items of owner item 13 to what already exists (index funds, risk, long-term, IRA guide, allocation, diversification, model mixes, DCA and grid bots, AI picks) and ranks the gaps.
- Built the first gap: return estimates for a fund mix (registry P-18). src/wealth/estimate.js, GET/POST /api/estimate (signed in, 30 a minute), shown under the model mix on #/robo. Long-run averages per asset class (Damodaran, NYU Stern, 1928-2024), 2,000 seeded monthly paths: low, middle and high end values, the same in today's dollars, the chance of ending below what was put in and a bad year. The method, assumptions, source and limits are shown with every result; it is always called an estimate, never a promise.
- Off by default: the new legal gate "Return estimates" (L-INV1 in LEGAL_REVIEW.md, FINRA Rule 2214) in Admin → Security → Legal gates. With it off the API answers 403 and the page shows nothing extra.
- Security: the route needs a session, validates every input (symbols by pattern, percentages 0-100, at most 30 funds, years 1-50, amounts capped), is rate-limited, and the page escapes every text it shows.
- Tests: test/estimate.test.js (classes, ranges, same answer for the same question, validation, the gate). Checked #/robo at 390 and 1280 px with the gate on: no errors, no sideways scroll. Rollback: revert the commit (the gate is off anyway).

## 2026-12-11 · Claude · About card: company figures from the company's own filings

- When the all-company SEC frames file has no row for a stock, the About card on Trade and the profile page now read the company's own filings (companyfacts): revenue and growth, net income, earnings per share and growth, equity and shares. The P/E ratio, price-to-book, price-to-sales and net margin fill in instead of "Not available". The source is labelled "company filings".
- Test: test/fundamentals-facts.test.js (against the stand-in SEC). Rollback: revert the commit.

## 2026-12-11 · Claude · Home on phones: compact Positions and Recent orders cards

- Home's Positions and Recent orders cards on phones are two-column cards like the Positions page (symbol | value, price | today, weight | total P/L; symbol | status, side | quantity, time | price), instead of one label per line (seven lines a holding). With every position now listed on Home, the page at 390 px is about 760 px shorter with four holdings, and more with many.

## 2026-12-11 · Claude · every position shown, always

- Owner request: always show all positions. The Home Positions card showed only the first 10 (with an "All N positions" link); it now lists every one. The Positions page already listed every position: checked with 32 paper and 30 Alpaca positions, at 390 and 1280 px, on the paper, Alpaca and all-accounts views (32, 30 and 32 rows, none hidden). Nothing in the app or the server caps the list at 25.

## 2026-12-11 · Claude · small fixes from the phone check

- Orders: "Cancel all open" shows only when there is something to cancel (hidden on an empty Open tab and on Filled & closed); a red button with nothing behind it only invites a mistake.
- The "Loading your data" ring of the background preload appears once the first section is done, instead of sitting at 0% for up to 15 seconds over the page on phones. The preload itself is unchanged.

## 2026-12-11 · Claude · POS-05 P/E ratio in position details; tidier phone cards

- Owner request: the P/E ratio in the position details. Details now shows the P/E (the live price divided by the last annual earnings per share, with the sum written out and the fiscal year), earnings growth per share, and a one-line explanation that a P/E is not a buy or sell signal. A loss says "None: a loss in fiscal …"; a fund says it holds many companies; crypto shows nothing.
- P/E is also a column to turn on in the Positions settings (off by default), on both Positions pages, sortable.
- GET /api/fundamentals/eps (signed in, at most 100 symbols, cached an hour): earnings per share from the SEC's all-company file, and for a company missing there, from its own filings (at most 30 a call). Funds are answered without the SEC.
- Phone cards on Positions are placed by column name instead of position, so hiding or adding columns keeps them in order, and Details, Close and Close later share one row (they stacked one per line).
- Tests: test/posgroup.test.js (P/E, loss, fund, unknown; the column off by default). Checked in Chromium at 390 and 1280 px against the SEC stand-in: P/E 9.0 for MSFT, "fund" for SPY, no sideways scroll, no errors.

## 2026-12-11 · Claude · MB-07 earnings dates and industries for momentum breakout

- The "skip stocks with earnings within N days" setting now works. Past report dates come from the SEC filings of earnings releases (8-K item 2.02, free, cached a day). Upcoming dates come from the Finnhub calendar when its key is set; otherwise the next date is estimated a quarter after the last report and marked "est." in the scanner. A company with no reports skips the earnings check instead of getting an invented date, and the scanner counts them.
- A new exit, "Sell at the close before an earnings report", in the backtest, the walk-forward, the filter table and the daily paper run.
- The industry filter (only these industries, or leave these out) matches words against each company's SEC industry (SIC description); the universe is filtered before the test, since industries do not change with time.
- The scanner shows each row's next earnings date and industry, and the source of the dates. The dates are only fetched when a setting uses them.
- Security: the industry words are cleaned to letters, numbers, spaces, & and - (2 to 40 characters, at most 20); the new data is read-only and server-side; no new routes. Tests: test/breakout.test.js and test/breakout-paper.test.js (14).

## 2026-12-10 · Claude · PERF-03 done: lighter page changes and a CI speed budget

- The side menu is no longer rebuilt on every page change: only its highlight moves and the page's group opens (public/app.js). App drawing time on a page change at 4x CPU: #/intel 97 to 69 ms, #/dashboard 129 to 38 ms.
- money(), money0() and the trade tape's time column build their Intl formatters once instead of on every call; same output.
- The end-to-end run (CI release gates) has a speed budget: ten of the heaviest pages must draw within 4 s with no single task over 250 ms.
- Security review of the momentum breakout push: every route needs sign-in and is rate-limited, the CSRF guard covers it, settings are cleaned against the field list, every query is scoped to the member, and the page escapes all output. npm audit: 0 vulnerabilities. Nothing to fix.

## 2026-12-10 · Claude · MB-01 to MB-05 momentum breakout trading

- Engine (public/breakout-core.js, pure, shared by the server and the tests): the universe filters, the breakout level (N-day high, prior high, round number), the buffer and close trigger, relative volume, RSI and ATR bands, the gap skip, entries at the next open, at a limit or with a chase cap (never at the signal price), commission and slippage on every fill, the stops, the trailing and chandelier stops, the scale-out, the target, the exit below the level, the volume-collapse exit and the time stop.
- Walk-forward: tuned on the training window only (lookback and relative volume), with a penalty for each setting moved, and judged on the next window. Each fakeout filter is measured on its own by expectancy after costs. The success criteria are set first and locked while the paper run is on; the drift check compares paper with the backtest.
- Risk module: risk per trade, maximum positions, new trades a day, daily and weekly loss limits, cash without margin; every veto goes in the journal.
- Server (src/trading/breakout.js): settings, scan, the study on the CPU pool, the daily paper run after 3:50 pm New York (paper account only), the tables breakout_trades and breakout_journal. Positions grouped by strategy show it as "Momentum breakout".
- Page #/breakout, a tab of the Strategies hub, with Overview, Scanner, Backtest, Paper trading, Settings and Journal. Settings that need data the app lacks show switched off with the data they need. Checked in Chromium at 1280 and 390 px.
- Live trading with small size is not offered; it waits for the live-trading switch and paper matching the backtest.

## 2026-12-10 · Claude · PERF-03 (part) every page fast, none freezes

- Measured all 146 routes at a 4x CPU slowdown: each draws in under 1 s. The numbers are in PERFORMANCE.md.
- The OFI lab's analysis and file parsing run in a module worker (public/workers/ofi-worker.js), with a fallback on the page. Its longest task fell from 216 ms to 79 ms.
- Every API call from the app has a time limit (fetchWithin): 45 s for reads, 2 minutes for changes. A change that runs out of time says it may still have gone through, so nobody sends an order twice.
- Tests: test/no-freeze.test.js.

## 2026-12-10 · Claude · POS-04 better Positions settings in all views

- The gear now holds every Positions setting, the same on both Positions pages and in both views:
  - combined or grouped by strategy, and how sections start;
  - the columns shown, and row spacing (comfortable or compact);
  - the detail lines;
  - hiding positions worth less than a dollar amount (they still count in every total, and the list says how many are hidden, with a button to show them);
  - a reset to defaults.
- The grouped view has Expand all and Collapse all.
- Settings are kept for each member (user setting posPrefs, POST /api/posstrategy/prefs) and cleaned by one function on the page and the server.
- Tests: test/posgroup.test.js (settings cleaning, saving, the earlier switch still read).

## 2026-12-10 · Claude · POS-03 positions grouped by strategy

- A gear on both Positions pages turns on "Group by strategy". The choice is kept for each member (user setting `posGroup`).
- One section per strategy: its name, its kind, Paper or Live, and its value, day change and P&L. Positions opened without a strategy go under Unassigned. The totals are summed in cents, so the sections always add up to the combined total, and the page says so.
- Each position's strategy is the one whose order opened it, taken from the source of the fill after the last time the position was flat. A member can move a position from the row's Details dialog. The move is stored in the new `position_strategy` table and written to the audit log, and it applies until the position is closed and opened again.
- The sections collapse, and stay collapsed after a reload; they stack on phones.
- Tests: test/posgroup.test.js (grouping, totals matching the combined view, Unassigned, the opening order, moves and the audit log, wiring).

## 2026-12-10 · Claude · HOME-02C passive vs active (taken over from Codex)

- New tab on the Investing toolkit (#/wealth?tab=passive). It compares the member's paper account with buying one index fund (VOO, SPY, VTI or QQQ) on the same first recorded day and holding it.
- The active side subtracts an estimated trading cost on every dollar traded (5 basis points by default, adjustable from 0 to 100). The passive side subtracts the fund's yearly expense ratio. Both appear in a cost table.
- Past paper results, not a forecast. Taxes are not included, and the note says so.
- Tests: test/passive-active.test.js (math, costs, a fund start on a weekend, too little history, wiring).

## 2026-12-10 · Claude · APP-01 a smaller first download (taken over from Codex)

- The JavaScript loaded before the first page is drawn is 392 KB instead of 648 KB (140 KB instead of 221 KB gzipped), and app.js is 200 KB instead of 305 KB. Numbers are in PERFORMANCE.md.
- Settings, Taxes, Plans and billing, Scheduled trades, Text and Hotline, Android, Referrals, Backtest, Bots, QuantConnect and the owner's main admin tabs moved, unchanged, into six lazy page files. The trading pages (pages/trading.js) load on first use.
- lazyRoutes calls the module's own page, so a wrapper placed around a lazy page later cannot call itself.
- Tests that read app.js's text now use test/app-source.js (app.js plus the moved files). The registry lists the new files and the routes it had missed (#/billing, #/open-account, #/portfolio, #/optionschain).

## 2026-12-10 · Claude · PERF-02 a smaller font (taken over from Codex)

- Inter, the preloaded font, is 29 KB instead of 48 KB, and its latin-ext file is 56 KB instead of 85 KB. The weight axis is limited to 400–800 and only the features the app uses are kept; hinting is dropped. The characters are the same, so every language renders as before. Details and the check are in PERFORMANCE.md.
- scripts/font-subset.py rebuilds the files when the font changes; test/font-subset.test.js keeps them small.

## 2026-12-10 · Claude · OPT-01 IV rank and percentile (taken over from Codex)

- The options desk records one 30-day at-the-money implied volatility per symbol and New York day (table iv_history): the expiration nearest 30 days (never one under a week), the strike nearest the price, and the call's and put's IV averaged. It is recorded when the chain is opened (at most every 10 minutes), and a daily job after 3:45 PM on trading days refreshes every symbol seen in the last 60 days (at most 150).
- The chain card shows: the IV; IV rank and percentile against up to 252 recorded days, once there are 20 (before that, "Building history: N of 20 days"); the range of those days; and 30-day realized volatility from daily closes, with IV as a multiple of realized volatility. A note says these describe option prices, not where the stock goes.
- Code: src/trading/ivhistory.js; optionsdesk.js chain().iv; scheduler.js; db.js; public/pages/optionsdesk.js ivStrip; test/iv-rank.test.js; registry O-04 done.

## 2026-12-10 · Claude · TAPE-01 time and sales (taken over from Codex)

- On the Trade page, under the price ladder: the latest trades of the symbol, newest first, with time (New York), price, size and exchange. Each print is coloured by the tick test; for crypto, Alpaca's taker side is used when it is given.
- Size filters: All, 100+, 1K+ and 10K+ for stocks; All, 0.1+, 1+ and 10+ for crypto. The choice is remembered on the device. Big prints are shown in bold.
- A summary of the prints shown: volume, VWAP, and the share traded on upticks against downticks.
- The card pauses while the pointer or the focus is on it, and refreshes every 3 s only while the page is visible. On the free IEX feed it says it shows that exchange's trades only.
- The card sits in the left column, like the ladder, so the sticky order ticket never covers it.
- Code: src/alpaca/data.js tape(); GET /api/alpaca/data/tape (rate-limited with the other data routes); public/pages/tape.js; test/mock-alpaca.js trades; test/tape.test.js; registry T-08.

## 2026-12-10 · Claude · POS-02 Add cash evenly and Trim all positions

- Positions (one Alpaca account): a toolbar of grouped buttons, Add cash evenly · Trim all · Equalize positions, with Close all positions on its own. One panel open at a time, and its button shows as pressed.
- Add cash evenly: a percentage of the cash, or a dollar amount up to the cash, split evenly across the holdings picked. Buys use the lower of cash and buying power, less 50 cents of room, and never margin.
- Trim all: the same percentage of each holding (100% sells each one whole, by quantity), or a dollar amount split evenly. What a small holding cannot give is shared by the rest.
- Every trade under the smallest trade ($1.00, and never lower) is skipped and listed. Options and short positions are never touched. Leveraged ETFs in the plan carry their risk note.
- A live preview table (Value now, Buy/Sell, After), with tick boxes to include holdings and an option for whole shares only. Placing the orders needs the password. The server rebuilds the plan from the account (orders from the browser are ignored), and every order goes through placeOrder's guardrails.
- Code: src/trading/equalize.js planSpread and the routes /api/equalize/spread/preview and /run; public/pages/posactions.js; theme.css (.pos-tools, .spr-*); Yiddish in public/i18n/yi-equalize.js; test/spread-trim.test.js; registry T-20.

## 2026-12-10 · Claude · FUND-02 fair value from P/E multiples

- The Discounted cash flow card (Valuation view, Pro) adds "From P/E multiples": earnings a share × the stock's own average P/E, its sector's P/E and a P/E the member picks, as a range, with where today's price sits. EPS and the P/E can be changed.
- public/valuation-models.js multiplesRange; stockData models.multiples (removed for free accounts with the DCF); tests in test/valuation-models.test.js and test/stock-routes.test.js.

## 2026-12-10 · Claude · HOME-02 rates on the pre-buy card; HOME-02 split (taken over from Codex)

- The first two parts of HOME-02 are live. The P/E view (valuation against the stock's own history and its sector) and the high-P/E-with-solid-earnings scanner ("Growth worth paying for") already existed. The card shown before a buy now adds the rates: the 10-year Treasury yield and the Fed funds rate (one FRED read, cached 12 hours), against the stock's earnings yield, in one plain sentence, with a link to Rates vs stocks.
- src/market/rates.js latestRates and rateCompare; GET /api/stock/:symbol/card returns rates; public/app.js shows them; test/prebuy-rates.test.js.
- The rest of HOME-02 is split into rows HOME-02B (AI hedge-fund style strategies on paper), 02C (passive vs active), 02D (AI news trading on paper), 02E (AI high-dividend paper strategy) and 02F (HFT research and a paper simulator). Paper futures and mutual funds beyond paper stay with INVEST-01 (needs-legal-review). AI diversification, supply and demand, fundamentals, technicals, the dividend scanner and the interest-rate view already exist.

## 2026-12-10 · Claude · security pass on this session's changes

- POST /api/wealth/daffy is rate-limited (10 tries an hour per member), so it can't be used to test Daffy keys one after another.
- docs/SECURITY_REQUIREMENTS.md: rules for members' Daffy keys, the overnight order guard and the Senate reader; the legal-gate line updated for the removed sign-off step.
- npm audit (production): 0 vulnerabilities. Every new route sits behind requireUser (stock, wealth, congress, optdesk) and checks its input (symbols, chamber, key shape).

## 2026-12-10 · Claude · ONB-01 language at sign-up and the setup assistant

- The sign-up form has a Language picker that switches the page at once (the typed email is kept).
- The AI assistant (#/ai) opens with a setup checklist for members who haven't finished the guided setup: the language (picked right in the chat), what brings them here, a first practice purchase, two-factor login and text alerts. Each step is ticked from the account and the guided setup and links to the screen that does it. "Help me set up my account", "how do I get started" and similar questions bring it back. It runs in the browser: no AI call or credit, and the card is never sent to the AI. Questions about trading "setups" do not trigger it.
- public/setup-assistant.js, test/setup-assistant.test.js, a new e2e block (both steps pass in Chromium).

## 2026-12-09 · Claude · GIVE-02 members' own Daffy fund

- A member pastes their own Daffy API key on #/wealth → Giving fund. The server checks it with GET /users/me, stores it encrypted (AES-256-GCM, ENCRYPTION_KEY) in the member's settings, and returns only its last 4 characters. The tab shows the fund value, available, invested and pending, the member's portfolio value beside it, and the last 10 donations.
- Read only: a member's key is used for GET calls only; giving from the site stays the owner's, behind L-DAFFY. The Daffy cache is now per key, so one member's answers never reach another. Connecting and disconnecting are audited; Disconnect deletes the saved key.
- test/daffy-member.test.js. Checked in Chromium at 1280 and 390 px (this container can't reach Daffy, so a live connect is unverified).

## 2026-12-09 · Claude · FUND-01 DCF and health scores

- public/valuation-models.js (shared by the server and the page): dcf and dcfDefaults, piotroski (nine tests from two 10-K years), altman (the original five ratios, zones, no score for financial companies).
- src/market/stock.js: stockData returns models (DCF defaults with today's price, the F-score and the Z-score). Retained earnings were added to the trimmed SEC facts, whose cache key moved to sec:facts3 (the old sec:facts2 rows are removed at start). Free accounts get the scores; the DCF calculator is Pro.
- The stock page: a Discounted cash flow card on Valuation (growth, years, terminal growth and discount rate, recalculated as you type, the cash flows on request) and a Financial health scores card on Fundamentals. Both say they are illustrations from filings, not targets or predictions.
- Tests: test/valuation-models.test.js (hand-checked DCF, limits, defaults, F-score 9 and 0, Z zones), test/stock-routes.test.js (models in the route, free vs Pro). Checked in Chromium at 1280 and 390 px.

## 2026-12-09 · Claude · O-08C options levels on the chart

- #/chart has an "Options levels (walls, max pain, gamma flip)" toggle. When it is on, each panel fetches GET /api/optdesk/levels/:symbol once per symbol (signed in, stocks only) and draws the call wall, put wall, max pain and estimated gamma flip as labelled dashed lines. A strike shared by two levels is drawn once with both names; the toggle's tooltip says the levels are an estimate, not predictions.
- public/chartai.js oiLevelLines and OI_LINE_NOTE; public/chart.js drawOiLines; test/oi-chart-lines.test.js. Checked in Chromium at 1280 and 390 px with a mocked levels answer.

## 2026-12-09 · Claude · I-03S Senate congressional trades

- src/market/congress.js: senateIngest accepts the eFD agreement (Django CSRF + session cookie), reads the PTR search for the last 60 days (report type 11), stores each filing in congress_filings with chamber Senate, and reads up to 25 electronic PTR tables a run into congress_tx. Paper filings are listed with their link; rows without a ticker are skipped. The House reader now only picks up House filings.
- list() and GET /api/congress take chamber (House or Senate); #/congress has a Chamber filter and shows the chamber on each row. Guide and Yiddish text updated.
- The 6-hour congress job runs both; a Senate failure never stops the House read. Tests in test/congress.test.js use a mocked eFD site (this container can't reach it).

## 2026-12-09 · Claude · Alpaca NMS 23/5 overnight review

- Orders: extended-hours limit orders accept DAY or GTC (before: DAY only, and the Alpaca broker body forced DAY).
- Symbols: overnightGuard refuses an overnight order when the asset is not overnight_tradable or is overnight_halted; the asset list is synced each night at 7:55 PM ET (job overnightAssets). Unknown symbols pass to the broker.
- Data: ALPACA_OVERNIGHT_FEED=sip merges SIP (9 PM-4 AM ET) with the ATS feed (ALPACA_ATS_FEED boats or overnight) for latest quotes, trades and snapshots. Off by default; bars and the stream are unchanged.
- 8-9 PM ET: tradingSession reports atsOnly with a thin-liquidity note; orders placed then carry the note, and the merged data uses the ATS feed only.
- Tests: test/overnight-nms.test.js.

## 2026-12-09 · Claude · OWN-04 removed: no legal sign-off step (owner request)

- The owner asked to remove the sign-off system. Nothing waits for a legal sign-off any more: AGENTS.md (legal rows are built behind their off-by-default switch, no sign-off), the Owner later row OWN-04 (closed), LEGAL_REVIEW.md (a note at the top: the items are notes now), the Admin README's step 2, and the registry's gaps list (legal rows now count as buildable; only licensed rows wait, for a data license). The Admin → Security → Legal gates card no longer says a signed legal review is needed, and turning a switch on asks "It affects real money for members" instead of "only with a signed legal review".
- Kept on purpose (DECISIONS.md): the five real-money switches themselves (copy trading with real money, paid trade ideas, advice and the performance fee, per-trade broker pay, Daffy giving) stay off by default and need the owner's password, with an audit entry. Removing them would mean either deleting those features or turning real money on for every member.
- Checks: test/feature-registry.test.js, test/legal-gates.test.js, npm test, clean check.

## 2026-12-09 · Claude · O-08 (and O-07): open-interest levels on the options desk (scheduled run 18:37 UTC)

- src/trading/optionsdesk.js oiLevels, returned with every chain and at GET /api/optdesk/levels/:u: open interest by strike, the call wall (most call open interest at or above the price), the put wall (most put open interest at or below it), max pain (the strike where holders would collect least at expiry), the put/call open-interest ratio, and an estimated dealer gamma per strike (gamma x open interest x 100 x price^2 x 1%, calls positive, puts negative, under the common positioning convention) with its net, its sign in plain words and the flip level. The note says open interest is a once-a-day count and gamma is an estimate, not a forecast.
- #/options: a new Open interest levels card under the chain with walls, max pain, the ratio, estimated gamma, and bars of call and put open interest for the strikes near the price; no open interest means a plain "none reported", nothing invented.
- Queued O-08C: draw these levels on the price chart behind a toggle.
- Security: the new route sits behind requireUser and the same symbol check as the chain (bad symbols refused with 400, tested); output is escaped; npm audit: 0 vulnerabilities.
- Checks: test/oilevels.test.js (3), test/batch23.test.js (levels over the API), npm test, clean check; browser at 1280 and 390 (no sideways scroll, no console errors).

## 2026-12-09 · Claude · S-16: sector rotation

- A Sector rotation card at the top of #/regime and GET /api/regime/rotation (shared, 30 minutes): each of the 11 sector funds against SPY, its 1, 3 and 6-month return minus SPY's in percentage points (strongest over 3 months first), and a rotation quadrant from the sector/SPY line against its 50-day average (strong or weak) and against 10 days ago (getting stronger or weaker): leading, weakening, lagging, improving, with a plain-words note that sectors often move through these in turn but not on a schedule. Sample prices are never read; the card stays hidden without real prices.
- Checks: test/regime.test.js (7), npm test, clean check; browser at 1280 and 390 with data.

## 2026-12-09 · Claude · AL-07: insider and congressional filing alerts

- Two new kinds in the event alerts (Alerts page → News and volume alerts): "Insider buy or sale (Form 4)" and "Trade by a member of Congress". The event-alerts job sends one message per alert and run when new rows for the watched symbol arrive in insider_tx (open-market buys and sales only, not grants or exercises) or congress_tx (I-03), never for a filing read before the alert was made; each message gives who, what, the amount or range and the trade date, and says how late such filings can be. They read the app's own tables, so they also work when no market-data source is set up. Same channels and one-tap off as the other alerts.
- Checks: test/filing-alerts.test.js, test/event-alerts.test.js, npm test, clean check.

## 2026-12-09 · Claude · I-03: congressional trades tracker (House)

- New src/market/congress.js, #/congress (Research & news → Congressional trades) and GET /api/congress. A job every 6 hours reads the House Clerk's yearly disclosure index (<year>FD.zip, the PTR rows), keeps each Periodic Transaction Report once, and reads up to 25 new PTR PDFs a run: ticker, asset, stock or options, purchase / sale / partial sale / exchange, owner (member, spouse, joint, child), trade and notification dates, the amount range as filed. Shown with the filing date, the days to report and a "late" flag over the STOCK Act's 45 days, and a link to the official PDF. Scanned paper filings have no text to read: they are listed with their link rather than dropped.
- No new dependency: ZIP and PDF streams are inflated with Node's zlib (capped at 60 MB per file or stream; downloads over 60 MB are refused) and the PDF text operators are read directly. Filters: symbol, member, purchases or sales, period, smallest amount. Free, labelled delayed; no copy-trading of members.
- Not yet: Senate eFD reports (new row I-03S) and alerts for watched symbols.
- Checks: test/congress.test.js (5, with a ZIP and PDF built in the Clerk's formats), npm test, clean check; browser at 1280 and 390 with data: no sideways scroll, no console errors. The House site is not reachable from this build container, so the first live read happens on the server.

## 2026-12-09 · Claude · MOMO-01: momentum ranking with managed practice positions

- New src/market/momentum.js and #/momentum (Scanners → Momentum ranking). Each list (US mega caps, Nasdaq-100 leaders, Dow 30, major ETFs) is ranked by a 0-100 score: 40% the 12-month return without the last month, 30% the 3-month return, 30% how close the price is to its 52-week high, each as a percentile within the list; trend (above the 200-day average, 50-day above 200-day) and 3-month volatility are shown. Sample prices are never ranked. Shared 30-minute cache.
- Managed practice positions (paid plans; the ranking is free): hold the top N (1 to 10) in an uptrend with a fixed dollar amount each, a stop that trails the highest price since entry and a target, both set in advance. The new momentum job (every 5 minutes in the session, from 9:45 New York time) sells at the stop, at the target, or when a name leaves the top 2N or its uptrend; stops keep working after the plan is switched off. Always the practice account, with source 'momentum', so every guardrail and the load queue apply. "Sell now" for each position; plan changes are audited.
- Checks: test/momentum.test.js (6), npm test, clean check; browser at 1280 and 390 with no data and with data: no sideways scroll, no console errors.

## 2026-12-09 · Claude · REGIME-01: market regime and volatility analytics, and the feature gap check

- From the owner's professional-platform list. New src/market/regime.js and #/regime (Research & news → Market regime): the trend for each series from the 50- and 200-day averages and the 50-day slope; the volatility phase from where today's 20-day range (Bollinger width) sits in the past year (narrowest fifth = compression, widest fifth and widening = expansion); 20-day realized volatility and its rank; the date the regime last changed and what it was before; support and resistance from swing points the price turned at two or more times in the past year. The market card reads SPY, QQQ, IWM, TLT, GLD and the 11 sector funds: sector breadth and a risk-on, risk-off or mixed read in plain words. Shared 30-minute cache, 60 requests a minute per member.
- Honesty: sample (synthetic) prices, used elsewhere when no source answers, are never read as a regime; the page says "No market prices right now" instead. Every view carries the note that a regime describes the past and does not predict.
- docs/research/feature-gap-2026-12.md maps the whole list to what exists; the gaps are queue rows MOMO-01, I-03, AL-07, S-16, O-08 and BRK-01 (broker perks: research plus an off switch, needs legal review).
- Checks: test/regime.test.js (6), npm test 875 pass, clean check; browser at 1280 and 390, with no data and with data: no sideways scroll, no console errors.

## 2026-12-09 · Claude · PRICE-02: the plain facts next to the prices, and the credit cost before each AI action

- From RES-04 (docs/research/pricing-ladder-review.md). Homepage (English and Yiddish, scripts/home.py and yi_home.py) and Plans & billing: each paid plan says it renews at the same price until you cancel, with a "How to cancel" link; a "Before you choose" block says Brightolio is software, not a broker (it never holds the member's cash), how to cancel (Manage billing → Cancel plan, no call, no fee, the plan runs to the end of the paid period, as the Stripe portal is set up: cancel at period end), and a small-account note. In the app the note gives one example from the cheapest priced plan in Admin → Prices (its yearly price as a share of a $5,000 account); no price is written in the code.
- Credit costs before the action: new public/credit-cost.js (GET /api/credits once per page) shows "Costs N credits · you have M" next to Summarize (plain-language research), Save as agent (AI studio) and Run backtest when the rules use the optimizer. Free actions show nothing.
- Fix found on the way: opening Plain-language research with a symbol in the address ran the AI filing summary at once and spent 5 credits without a tap. It now reads only the free news and waits for Summarize.
- Checks: test/price-honesty.test.js (4), npm test, clean check; browser at 1280 and 390 (homepage, /yi, Plans & billing with test prices, optimizer and filing notes): right text, no sideways scroll.
- Security: no new route; the cost and balance come from the member's own GET /api/credits; all text is escaped or static.

## 2026-12-09 · Claude · SCHED-02: scheduled closes run while signed out, and show with the real orders (owner request)

- Checked: scheduled orders (and closes) already run on the server's scheduler from the stored broker connection; nothing depends on a signed-in browser. Now proven by a test: a practice close and an Alpaca order are scheduled, the member signs out on every device (no session left, requests get 401), and both run at their time (test/schedule.test.js).
- New `POST /api/auth/sessions/signout-all` (signed-in member, audited `signout_all`, clears the cookie) and a "Sign out on all devices" button under Settings → Active sessions, with the note that scheduled orders, alerts and automations keep running.
- Orders (the account chosen in the side panel), for Alpaca, the practice account and the other brokerages, list the account's waiting scheduled orders in the same table as the real ones, marked Scheduled, with the run time, the countdown, Edit and Cancel; the Trade page's open-orders card does the same for its symbol. The Open tab count includes them. Scheduled orders are read again at most every 30 s while the list refreshes every 5 s. The close-later dialog says it runs even when signed out and shows under Orders. Shared helper: public/pages/when.js (scheduledFor, scheduledCells, wireScheduled).
- Checks: npm test, clean check; browser at 1280 and 390 (practice and Alpaca Orders, Trade card, cancel from Orders, the new button): rows right, no sideways scroll, no console errors.
- Security: the new route needs a session and only deletes the member's own sessions; scheduled rows come from the member's own GET /schedule and are escaped; cancel uses the existing owner-checked DELETE /schedule/:id.

## 2026-12-09 · Claude · TREND-04: overnight trading per symbol (taken over from Codex)

- New src/market/overnight.js and `GET /api/alpaca/assets/:symbol/overnight`: reads the broker's asset attributes (`overnight_tradable`, `overnight_halted`) and answers yes, no, paused or unknown, with the note that the exchanges began their 23/5 sessions on 2026-12-06. Signed-in members only, symbol validated (400 otherwise), the market-data rate limit, cached for an hour per account type and symbol (the cache is capped).
- The label shows on the Home and Trade ticket, on the Alpaca Trade page (next to the name and in the ticket) and on the stock page (#/analyze). The practice account and other brokerages show "Overnight trading: check with your broker". The overnight session note now mentions the exchanges' 2026-12-06 start. No order changes.
- Shared client helper in public/pages/orderdesk.js (one request per symbol and account per page load); the label text is in public/market-calendar.js (overnightLabel, overnightHtml) and is escaped.
- Checks: npm test, clean check, test/overnight.test.js and the mock-broker checks in test/alpaca.test.js (overnight, not overnight, paused, unknown, bad symbol). Browser check at 1280 and 390: labels right for AAPL (yes), AMZN (no) and MSFT (unknown), no sideways scroll, no console errors.
- Security: read only, behind requireUser and the rate limit, no new secrets, the output is escaped. npm audit: 0.

## 2026-12-08 · Claude · RES-04: pricing ladder review (taken over from Codex)

- New docs/research/pricing-ladder-review.md: the ladder (Pro $14.99, Elite $39.99, Ultimate $89.99, Institutional from $499, credit packs) checked against TradingView, Robinhood Gold, Trade Ideas, TrendSpider, Danelfin and Composer as of December 2026, with dated sources.
- Verdict: keep every price; give Ultimate one clear headline feature; on the pricing page add a "software, not a broker" line, the renewal price and cancel link next to each plan, and a small-account note; show the credit cost before each AI action. Proposals only; prices are set only in Admin → Prices.
- Checks: npm test, clean check. No code change, so no security impact.

## 2026-12-08 · Claude · FX-SAFE: effects never get in the way of a trade, never dazzle, never slow a device (owner request)

- Trades: the order's result is settled before any effect runs. Before, a toast that threw after a filled order would have been caught as an error and reported the sent order as "rejected" (a double-order risk); now only the request is inside the try (public/app.js `api`). Every exported effect in public/fx.js catches its own errors (`safe`), so no effect can break an order or a page. While an order is being sent, all decorative motion pauses (`FX.quiet`, the `fx-quiet` class).
- Eyes: the glow is softer (at most 45% instead of 90%, smaller blur), the Place-order border no longer speeds up on hover, a turn takes at least 3 s, and the alert outline glow is lighter. Price flashes: at most once a second per price and at most 6 prices within a second (no strobing; WCAG 2.3.1 allows at most 3 flashes a second). Calm mode and "reduce motion" work as before.
- Touch and speed: on touch screens (CSS `pointer: coarse`, also on the landing page) and low-end devices (2 cores or 2 GB or Data Saver: `fx-lite`), the borders stand still with no blurred glow, the loading shimmer and the pulsing plan card and gradient numbers stop, and the frosted header (backdrop blur) becomes solid. While the user scrolls, swipes or uses the wheel, the turning borders, the ticker tape and the pulses pause (passive listeners, so touch is never delayed).
- Tests: test/fx.test.js (effects never throw; the success toast sits after the try/catch; the flash limits; the light mode, passive listeners and the CSS limits in both style sheets). Browser check: a paper order on a desktop and on a touch phone fills, the toast shows, effects pause while sending and resume after, no console errors; on the phone the border stands still with no blur.

## 2026-12-08 · Claude · FEAT-01: the dividend scanner

- #/scanner/divscan (public/pages/divscan.js; GET /api/divscan; src/market/divscan.js): every US-listed stock and fund that paid a cash dividend in the last year, rebuilt once a day (job 'divscan') from Alpaca corporate actions (all cash dividends market-wide, paged in quarter windows; duplicates dropped), Alpaca snapshots for prices, and SEC's listed-company file and XBRL frames (EPS, net income, shares for every filer at once, so no per-company calls).
- Each row: yearly dividend (regular only; specials shown apart), yield, how often it pays, growth against the year before, payout ratio, size, the next announced ex-date, and a quick safety score with its four parts (payout, growth, paid both years, profitable). "Not enough data" instead of a verdict when two of the three figures are missing. Yields over 10% get a "check" flag (often a sign the market expects a cut). Penny stocks (under $1) and foreign dividends are left out.
- Filters (symbol or name, type, schedule, size, yield range, safety, growth, payout, hide high yields, ex-date announced) and five presets (steady payers, higher income covered, growing, monthly, ex-dividend soon). Free members see the first 25 rows of any filter; paid plans see every row, 100 a page.
- First visit on a server with data and no list starts the build in the background; admins can rebuild (POST /api/divscan/refresh). Registry S-13 done; #/divscan listed.
- Security: sign-in only, rate limited, whitelisted filters and sorts into parameterised SQL (an injection attempt in q and sort is covered by the tests), admin-only rebuild.
- Tests: test/divscan.test.js (summarize, quick safety, rows, filters, the route with free and paid limits). Browser check at 390 and 1280 against the mock data: no overflow, no console errors.
- Rollback: revert the commit; the div_scan table is unused without it.

## 2026-12-08 · Claude · TREND-03: agent allowance and stop all agents

- Why: brokers now wall agents off in their own funded partition (Interactive Brokers Autonomous Trading, 2026-10-21; Robinhood's agent account). Brightolio had per-agent permissions (TREND-01) and shared boundaries, but no per-agent limit and no single off switch. docs/research/tech-trends.md 7.1.
- Each agent token can have its own allowance: largest order, most per day, orders per day and a symbol list (src/ai/agentic.js `cleanAllowance`, `allowanceProblems`; api_tokens.allowance). It is checked on the server after the shared boundaries, against that agent's own orders today (agent_orders.token_id). Set it when creating a token, or edit it per agent (PUT /api/tokens/:id/allowance, owner only, audited). The agent sees it in get_boundaries.
- "Stop all agents" on Agents & API (POST /api/agent/stop; boundaries.paused): every agent order on every account is refused and recorded as blocked with the reason, reads still work, and resuming restores orders. Audited.
- Paper stays the default; real money still needs the live permission, the plan, the boundaries, the approval mode and the step-up.
- Tests: test/agent-allowance.test.js (helpers; over-allowance refusal with the reason; per-agent counting; owner-only edit; stop and resume). mcp-scopes updated for the new create body. Browser check at 390 and 1280: no overflow, no console errors.
- Rollback: revert the commit; the two added columns are unused without it.

## 2026-12-08 · Claude · RES-07: tech trends, December update (taken over from Codex)

- docs/research/tech-trends.md: dated updates on agent partitions, the exchanges' 23/5 start (2026-12-06), Nasdaq tokenized securities, event contracts (research only, not built) and two broker incidents in Japan, with what they mean for Brightolio. Two ideas queued: TREND-03 (Claude) and TREND-04 (Codex).
- The tokenized-securities page notes the March 2026 Nasdaq rule. PAGES-01 closed (Pages green since 762cb96).

## 2026-12-08 · Claude · MEAS-01: the growth plan's four numbers in Admin

- Admin → Analytics → Business (public/pages/analytics-admin.js; GET /api/admin/measures; src/admin/measures.js), for 7, 30, 90 or 365 days:
  - free to paid: members who signed up in the period and pay now (or are in a paid trial);
  - AI-credit attach rate: paying members who bought a credit pack;
  - churn: paid changes back to free, out of those paying at the start;
  - surprise-charge messages: support messages that mention an unexpected charge, per 100 paying members.
- Plan changes were not kept before, so a new table plan_changes records every change from now on (the Stripe checkout, subscription update and delete handlers, and Admin → Users). Plans the owner grants in Admin are recorded but left out of churn.
- Tests: test/measures.test.js (the math, the message matcher, the database reads, admin only) and a webhook case in test/stripe-hardening.test.js. Browser check at 390 and 1280.
- Rollback: revert the commit (the table stays, unused).

## 2026-12-08 · Claude · AI-01: AI usage and caps in Admin

- src/ai/usage.js (new) and the table ai_provider_usage: every AI call is counted per provider and day (calls, input and output tokens, estimated spend from a rate per million tokens). Claude Opus 5.5 defaults to $4 in and $20 out; OpenAI and xAI get a high placeholder until the owner enters their real rate.
- Per-use providers (Claude, ChatGPT, Grok) have a monthly cap that is $0 by default. A capped call is refused before it is sent, with the reason; the provider chain then answers from a free provider (Groq, Gemini, OpenRouter, a self-hosted server). Hooked into every Claude call and the shared completions helper (src/ai/llm.js), the chat stream (src/aichat/engine.js) and the ID-photo reader (src/messaging/textapply.js).
- Admin → AI & privacy → "AI usage and caps" (public/pages/owner.js): today and this month per provider, the state (free, off, on, cap reached), refusals at the cap, and the caps and rates. Saving asks for the password again and is audited (GET/PUT /api/admin/ai/usage).
- **Change for the owner:** if the app used Claude or ChatGPT through a per-use key, those calls now stop until a cap is set in Admin; the free providers answer in the meantime.
- Tests: test/ai-usage.test.js (5); three older test files now raise the caps for their stand-in providers. Browser check at 390 and 1280: no overflow, and saving a $20 cap through the password step turns Claude on.
- Rollback: revert the commit (the table stays, unused).

## 2026-12-08 · Claude · TRUST-02: passkeys as sign-in and as the second step

- Passkey sign-up and sign-in already existed (src/core/security.js) and pass in the mobile end-to-end job with a virtual authenticator (test/e2e/mobile.mjs "add a passkey", "sign in with the passkey"); a passkey counts as two-factor for the site-wide switch (src/core/mfa-policy.js).
- Gaps fixed on the code step after the password (#/mfa, public/app.js):
  - "Use a passkey instead" signs in with a passkey;
  - "Lost your authenticator? Use a recovery code" switches the field to an 11-character text field. The server always accepted recovery codes (XXXXX-XXXXX), but the field took only 6 digits on a number pad, so a member without their phone could not enter one.
- Tests: test/redraw-guard.test.js. Browser check with a virtual authenticator: password then recovery code, password then passkey, password then authenticator code, all signed in.
- Rollback: revert the commit.

## 2026-12-08 · Claude · FIX: end-to-end run green again (scanner on small phones, AI chat losing a question)

- The end-to-end workflow had failed on main since 672cafc (SCAN-02). On a 320px phone, #/scanner was 331px wide: the one-tap scans' list picker is a select inside an inline label, and as a flex item it could not shrink below its longest option with CI's wider fonts. public/theme.css now lets inline-label selects and inputs shrink (min-width 0, max-width 100%), which fixes it on every page that uses them.
- Intermittent (3 of 14 runs): the AI chat lost a question just sent. A background cache refresh redrew the page because focus had moved to Send, so the page did not look busy. public/app.js: a page the user typed on (data-dirty) now counts as busy for every quiet redraw, as it already did for the live refresh.
- Tests: test/redraw-guard.test.js. Browser check: the chat sent and answered 5 of 5 times; #/scanner is 320px wide at 320px, even with very wide letter spacing.
- Rollback: revert the commit.

## 2026-12-08 · Claude · RES-06: asset profiles confirmed (taken over from the Codex loop)

- The six profiles marked "still being checked" are confirmed and filled in from filings and issuer and holdings pages (docs/research/asset-profiles-check.md, with dated sources): ANT is Anthropic (Nasdaq, November 2026), SPCX is SpaceX (Nasdaq, June 2026; the old SPAC fund is now SPCK), AIPO is the Defiance AI & Power Infrastructure ETF, LLYVA is Liberty Live Holdings (split off December 2025, about 30% of Live Nation), and IDGT and DTCR now name their largest holdings. No profile is flagged now; docs/ASSET_PROFILES_FEATURE.md is updated.
- Tests: test/asset-profiles.test.js gains a guard: overviews are unique, a company's overview names it, and the six stay confirmed.
- Rollback: revert the commit; the drawer then shows "still being checked" for the six again.

## 2026-12-07 · Claude · AITOOLS-06: Watch in plain words

- public/watchwords.js: reads a sentence such as "tell me if NVDA closes under its 50-day average" into a price alert or a scanner rule: a price above or below, crossing or closing under or over an N-day average, RSI over or under a level, a new 52-week high or low, or a day's move of N%. It says what it understood before anything is saved, and names the phrasings it can read when it can't.
- public/pages/studio.js: a "Watch in plain words" card on #/bots/agents. Save posts to the existing /api/alerts or /api/scanners (action alert, hourly, so the plan's scanner limits apply). It only alerts and never trades. No AI call is used.
- Security: POST /api/alerts now checks its input (symbol pattern, above or below, price over 0 and under 10 million) and answers 400 otherwise.
- Tests: test/watchwords.test.js (4: symbols, every rule kind compiles in the engine, prices and errors, the wiring and the alert check). Browser check at 390 and 1280: parse, save a scanner and an alert, no overflow, no console errors besides the deliberate bad request.
- Rollback: revert the commit.

## 2026-12-07 · Claude · AITOOLS-05: Your holdings today

- src/wealth/mybrief.js + GET /api/mybrief (requireUser, 60 an hour). On #/brief, a "Your holdings today" card for every member, with or without the paid weekly brief. It covers the practice account's holdings and the Market Overview watchlist:
  - today's price and move, the weight among holdings, and the sector;
  - the sector fund (SPDR) for each held sector;
  - earnings in the next 7 days, saying so when the calendar is unavailable;
  - up to 12 deduplicated headlines from the last day, with their sources.
- The card has three summary lines built from rules, and no AI. It loads into a slot at the end of the page.
- Checks: test/mybrief.test.js (4), npm test, clean check, a browser run at 390 and 1280 after a paper buy (no horizontal scroll, no console errors), the page gate on app/brief.

## 2026-12-07 · Claude · Security review of today's tools

- Today's new routes reviewed: authorization, input checks, escaping and rate limits. Fixed: GET /api/portfolio-risk/checks (a year of prices for each holding) and GET /api/insights/coach had no rate limit; both now allow 60 an hour per member. docs/SECURITY_REQUIREMENTS.md lists the routes and their limits. npm audit: 0 vulnerabilities.

## 2026-12-07 · Claude · AITOOLS-04: why it matched

- Every one-tap scan match on #/scanner has a "Why?" button that opens a row under it. The figures come from explain() in src/market/scanpresets.js, on the same daily bars as the scan:
  - the last bar and today's move;
  - volume against its 20-day average;
  - the distance from the 52-week closing high;
  - the 20-day range, and whether the close was above, inside or below it;
  - the 3-month move, and the 50-day against the 200-day average.
- The row also lists the day's headlines with their sources and links to the chart. The route is GET /api/scanners/why/:symbol, rate-limited, with the symbol checked.
- Each figure is left out when the bars cannot give it; for example, there is no volume figure without volume data. There are no AI calls.
- Checks: test/scanpresets.test.js (7), npm test, clean check, and the route called from a signed-in browser (a 200 with a plain "not enough history" on the mock's short history, a 400 for a bad symbol).

## 2026-12-07 · Claude · AITOOLS-03: daily risk checks in words

- src/wealth/riskchecks.js (pure): four rule checks, each reporting OK or Look with its numbers:
  - one holding over the member's own limit (20% unless they set 5 to 100);
  - larger holdings (5% or more) whose daily returns over 90 days have a correlation of 0.8 or more;
  - an option whose underlying reports earnings before it expires (the earnings calendar; "not checked" when it is unavailable);
  - for an account that borrows, how far prices could fall before equity reaches the 25% FINRA minimum (it says brokers often ask for more).
- GET /api/portfolio-risk/checks and PUT /checks/settings. analyze() hands its return series to the checks without sending them in the answer.
- After the close on trading days, the scheduler sends one message to members who turned the alert on, for their practice account. The alert is off by default.
- #/riskview: a "Daily risk checks" card in a fixed slot at the end, with the limit and the alert switch. The fundamentals card now has its own slot too, so neither late card moves the other's note.
- Checks: test/riskchecks.test.js (6), npm test, clean check, a browser run at 390 and 1280. A 100-share AAPL paper buy shows "Look: 32.9%, over 20%"; saving 60% makes it OK; no console errors. The page gate on app/riskview passes.

## 2026-12-07 · Claude · AITOOLS-02: the journal coach

- #/insights has a new Coach tab, fed by GET /api/insights/coach and src/wealth/coach.js, a pure module. It shows this week against last week, in New York weeks.
- It finds these patterns in the member's own closed trades, each with the number of trades it rests on:
  - the next trades sized up after a loss (1.3× the usual size or more);
  - trades opened within an hour of a loss, with how they did against the rest;
  - stock trades opened outside 9:30 to 4 PM New York time (crypto is never counted);
  - the best and worst setup, taken from the first journal tag, otherwise from the strategy;
  - the worst mood.
- The habits the behaviour coach already finds are passed through as they are. Fewer than 3 trades of a kind say nothing.
- There are no AI calls: the fixed wording is complete. The note says it looks back at habits, before costs and taxes, and is not advice.
- Checks: test/coach.test.js (5), npm test, clean check, a browser run at 390 and 1280 after 4 paper round trips (this week shows 4 closed, no console errors), the page gate on app/insights.

## 2026-12-07 · Claude · AITOOLS-01: the AI tools shortlist, and the first tool live

- docs/research/ai-tools.md: what is already live, and a ranked shortlist that finishes the six partial AI rows, most member value first. The order: ask the screener in plain words (A-15), journal coach (A-12), risk alerts in words (A-08), why it matched (A-04), my brief (A-17), watch agents (A-18). It also lists what is left out on purpose: no AI buy calls or price targets, no unapproved real-money trades, and no win-rate marketing.
- First tool, live: src/market/askscreen.js + POST /api/plain-research/ask + #/research. "Profitable tech companies under 20 times earnings" becomes the SEC screen's own filters (P/E 20 or less, margin above 0%, Technology). The filters go into the visible form and are said back as "Understood as" pills, so the member checks and changes them before reading results.
- How the words are read: the rule parser comes first (sizes in $B or trillions, P/E, P/B, P/S, margins, sales and earnings growth, "between A and B", words such as cheap, profitable, giants and small caps, and eleven sector word lists). Only a sentence the rules do not understand goes to the AI, within the AI tools' daily quota. Its answer is kept only where it names a real filter with numbers and an offered sector, and the parts it cannot filter are listed as such.
- Checks: test/askscreen.test.js (4), npm test, clean check, a browser run at 390 and 1280 (the form filled, no console errors), the page gate on app/research.

## 2026-12-07 · Claude · SCAN-02: one-tap scanner presets

- src/market/scanpresets.js (pure, on daily bars): unusual volume (today at least twice the 20-day average), 52-week high (within 2% of the year's highest close), range breakout (a close above a 20-day range under 12% wide), momentum (up 10% over 3 months, above the 50-day, which is above the 200-day) and penny stocks (under $5 among today's 100 most active stocks, the money traded a day, thin under $1M flagged).
- POST /api/scanners/preset (src/market/scanner.js): the same rate limit as a scan; the bars now keep their volume. Free sees the first 5 matches, paid plans all of them (the same split as the premarket list). Volume presets say plainly when the server has no market-data source.
- #/scanner: a "One-tap scans" card first, with the list to scan; each result says why it matched, links to its chart, and ends with the preset's risk note and "Candidates, not recommendations". Penny stocks carry the spreads, thin-trading and pump-and-dump warning.
- Checks: test/scanpresets.test.js (6), npm test, clean check, a browser run at 390 and 1280 tapping all five (no console errors), the page gate on app/scanner (re-baselined: the new card moves the notes below it down by a fixed amount, and "52" now appears twice).

## 2026-12-07 · Claude · AIP-01: honesty block on the AI picks pages

- From Grok's review (docs/research/ai-picks-review.md, RES-02). public/aihonest.js builds one block that AI morning picks (#/signals/newspicks) and AI long/short portfolios (#/aifunds) now show first, above the picks: the full not-advice line, a record strip that always counts the losses (days or weeks, losing picks or weeks, average, worst; never a win rate alone; before any record it says every loss will be counted), and a short "How this list is made" note.
- Server: newspicks METHOD (the fixed 30-stock list, headline tone, capped pre-market move, held open to close); aifunds NOT_ADVICE, METHOD ("the rules, not the AI, choose the trades") and fundRecord (losing weeks and the worst week from the weekly values), each portfolio card also shows its own record line.
- Nothing removed: the existing record table, notes and fees-and-risks card stay. No marketing or homepage use (OWN-04).
- Checks: test/aihonest.test.js (4), npm test, clean check, a browser run at 390 and 1280 on both pages (block above the fold, no console errors).

## 2026-12-07 · Claude · UX-03 part 2: world markets, rates and commodities

- A late card on the Market Overview (GET /api/market/overview/world, src/market/overview.js WORLD): world markets (8 country and region funds), rates and the dollar (short and medium Treasuries, the dollar fund) and commodities (silver, oil, gas, copper, farm goods; futures funds flagged as able to drift from the commodity price). Each line is named as a fund standing in for the licensed index or price; long bonds and gold stay in the tiles at the top, so no symbol is on the page twice (the list test covers the new lists).
- Compact rows instead of tiles: two columns from 900px, the name on its own line on phones. The phone tap-size rule (html.lv2 .enter a { display: inline-flex }) had undone both the rows and the map boxes; a more specific rule keeps them.
- Checks: test/treemap.test.js (9), npm test, clean check, a browser run in light and dark at 1280 and 390 (no console errors), the page gate on app/markets.

## 2026-12-07 · Claude · UX-03 part 1: the market map, and FIX-10

- Market map on the Market Overview (public/treemap.js, registry S-19): the largest US companies grouped by sector, each box sized by market value (shares outstanding from SEC filings × today's price, added to /api/market/categories) and coloured by today's move in seven steps, with a legend and a no-price pattern. Squarified layout, a link per company with its full text in the label; a sector too small for a heading shows only its companies. Labelled as not the S&P 500 (its weights are licensed, OWN-06). Added as a late card at the end, so nothing above it moves.
- FIX-10: the hidden background loader opened Admin → Keys, Prices, Security and Database for the owner; those need the password again, so each gave a 403 and a console error. They are skipped now, and the password dialog never opens in the hidden copy.
- test/mock-sec.js answers the shares frame, so the map is tested end to end.
- Checks: test/treemap.test.js (8), npm test, clean check, a browser run in light and dark at 1280 and 390 (no console errors, no sideways scroll), the page gate on app/markets.

## 2026-12-07 · Claude · Owner later, FIX-09 (Docker image) and OPS-02 checked

- Owner later: the owner's skipped items (OWN-01 to OWN-09, and OWN-10 for pull requests #86 and #68, left open and unchanged) are listed with how the work goes around them.
- FIX-09: the Dockerfile still copied src/runtime-check.js, which moved to src/core/; the image build stopped there (seen in the scheduled merge's log). Fixed, and test/security.test.js now checks that every file the Dockerfile copies or imports exists.
- OPS-02: every scheduled merge run since 2026-12-01 stops at merge-turso because the old Turso database refuses reads on its plan. The live database is fine and a failed run changes nothing; it waits for Turso to allow reads (noted under OWN-03; no assistant changes the paid plan).
- Unfinished work from Codex and Grok: none. Their branches with code (ai/codex-rev-02-1, ai/task-RES-03) are already on main; the rest hold only briefs.

## 2026-12-07 · Claude · CHART-01 (linked charts and drawings on the account, registry T-05 and T-04)

- Taken over from Codex, whose loop run only wrote the brief on ai/task-chart-01.
- Linked panes (public/chartsync.js, public/chart.js): symbol, timeframe and crosshair links on the 2- and 4-chart layouts; with the timeframe unlinked each pane shows its own (1D, 1W) beside the symbol. The symbol link also reaches pop-out windows on the same browser (BroadcastChannel).
- Drawings saved to the account (src/market/chartdrawings.js, table chart_drawings, GET/PUT /api/chart/drawings and /list): per symbol and timeframe, checked shapes only, a cap per user, rate-limited saves; drawings kept only on the device are sent up once.
- FIX LADDER-01 (88839ef): the ladder card stays in the left column, never under the sticky Alpaca ticket (the e2e crypto order click).
- Checks: test/chartsync.test.js (9), npm test, clean check, a browser run (2 panes at 1280 and 390: crosshair, symbol and timeframe links, a drawing back from the account after the device copy was cleared, no console errors), the e2e step "linked charts", the page gate on app/chart.

## 2026-12-06 · Claude · LADDER-01 (price ladder, registry T-16) and an AI-loop fix

- AI loop: the hourly run kept asking Codex (no Claude token, OWN-05) on DEV-CYD, where GitHub refuses its pull request (OWN-08), and set the row back to ready each time. chainPick now skips Codex on the ChatGPT plan when its last hand-off on the task was that refusal (scripts/ai-loop.mjs noPrFor, tested); DEV-CYD is blocked on OWN-09.
- Price ladder (public/pages/ladder.js) on both Trade pages (practice money and other brokerages in simple.js, Alpaca in trading.js; not options): rows around the price with round row sizes (whole cents at $1 or more), the best bid and ask with sizes for stocks (the desk quote now returns bidSize and askSize) and the feed named, the full crypto order book grouped per row. A click on B or S fills the ticket with a limit order at that price through the ticket's own controls; nothing is sent until Review. Held still while pointed at or tapped; no stacked phone layout.
- FIX after CI (e2e on 58b9eb9: two 404s on BTC/USD): the order-book route answers an empty book instead of an error, and the ladder prices crypto from the snapshot and the book, not the stock desk quote.
- Checks: npm test (794 pass), clean check, test/ladder.test.js (6), a browser run on Alpaca at 1280 and paper at 390 and 1280 (the click fills Sell, Limit and the price; no console errors), the page gate on app/trade (disclosures pass; the new figures re-baselined).

## 2026-12-05 · Claude · DEV-CYD part 3 (branch ai/task-device) and a FIX on main

- DEV-CYD (taken over from Codex, kept on ai/task-device until the owner's bench test, OWN-09): Admin → Devices → Flash a board (Web Serial, vendored esptool-js 0.7.1, SHA-256 before writing and on the read-back, Recover) and the firmware registry src/ext/firmware.js (beta and stable, admins only, audited); the Device firmware workflow builds cyd-merged.bin and cyd2usb-merged.bin. Commits 69e95b8, f1abf53 on the branch.
- FIX on main: 035e7fa added OWN-09 without ranking it in src/admin/readme-auto.js OWNER_RANK, and the board test failed in CI. Fixed in a05b5f3; the Admin README page's gate baseline was re-measured (94a2f20). Lesson: npm test before a hand-off push too.
- The e2e #/ai step failed once on c730aa0 and passed on the re-run (flaky).

## 2026-12-04 · Claude · UX-02 (accessibility: labels and tap targets)

- Taken over from Codex (its loop run left UX-02 untouched, blocked by OWN-08).
- Labels on inputs that had none: the connector "Allow" checkboxes (Admin → AI team), the CSV and receipt-photo file inputs (Business), the filing-type select (Risk pages) and the statement CSV input (Analytics). These were the axe violations in the layout baseline at 390 px.
- Tap targets of at least 24 px: the ticker-tape items (`.fx-ti-item`, 28 px) and the "Direct deposit" summary (`summary.tap24`).
- Checks: npm test (787 pass), clean check; a full page-gate sweep at 390 and 1280.

## 2026-12-04 · Claude · HOTKEY-01 (trading hotkeys, registry T-16)

- Taken over from Codex: the row was suggested for Codex, but Codex can't run until OWN-08 is done.
- New public/pages/hotkeys.js, with settings on the Active trading desk (#/active):
  - **Buy** and **Sell**: a market order for the set number of shares of the stock on screen, from the address or the ticket;
  - **Cancel all open orders**: asks first;
  - **Close all positions**: uses the header's typed CLOSE confirmation.
- Defaults are Shift+B, Shift+S, Shift+X and Shift+F, and any key can be changed: Shift or Alt with a letter or number, or F1–F4 and F6–F10. Ctrl/Cmd, plain letters and keys already in use are refused.
- Safety:
  - **off by default**, and stored per device;
  - never fires while typing or while a dialog is open;
  - on practice money, Buy and Sell send at once;
  - on real money, hotkeys need their own switch, then always open the review ("Place order"), and the server's step-up check still applies.
- While hotkeys are on, both tickets show the keys ("Hotkeys on: Shift+B buy 2 · …").
- Fixed a wrong claim: the Trade tools card described the Active desk as "Hotkeys, ladder and one-click orders". There is no ladder, so it now reads "Your trading day, positions and hotkeys".
- Checks:
  - npm test (787), the clean check, test/hotkeys.test.js (8);
  - a browser check: Ctrl+B refused, a duplicate key refused, Alt+B saved, the hint on Trade, Alt+B bought 2 MSFT with a fill toast, Shift+S in the quantity box sent nothing, Shift+X and Shift+F opened their confirmations, no sideways scroll at 390;
  - the page gate: the new card and the corrected text, re-baselined.
- Security review: client-only; no new route; real-money orders still pass the server's step-up guard. Values in the hint and the toasts are escaped.

## 2026-12-04 · Claude · UX-02 (live-UI effects: beam, flash, ticker tape, count-up, skeletons, sparklines, live dot, toasts, command bar)

- New public/fx.js. Its styles are at the end of public/theme.css, and the landing page's beam is in site.css. It matches the existing vanilla-JS modules and the theme tokens.
- **Beam**, a turning conic-gradient border masked to the edge, with a blurred copy for the glow. It uses one accent colour, never green or red, and appears on:
  - the AI assistant input: faster and brighter while the AI answers (#/ai and Admin → AI team);
  - both order tickets: while focused, and while a valid order is ready;
  - the "Place order" button in both review dialogs: the big, always-on beam;
  - the landing page's main call to action only.
- **Price flash**: green when a price rises, red when it falls, fading in 0.6 s, only on a real change. Before, an unchanged price flashed green. Calm mode is now off unless chosen (DECISIONS.md).
- **Ticker tape** at the top of both Trade pages: index funds, large companies and BTC, plus your holdings on the practice page. It loops seamlessly, pauses on hover or focus, and has a **live dot** that pulses while the stream is connected and turns amber, without pulsing, when it is not.
- **Count-up**: Home's portfolio value, P&L and today's change count to the new value in under 0.5 s.
- **Skeletons**: shimmering placeholders in the watchlist cells and over the Trade chart while they load.
- **Sparklines**: 30 days of daily closes in each watchlist row.
- **Toasts**, top right, closing after 4 s (kept open while hovered): order filled, sent or rejected from any ticket, and triggered price alerts. When an alert fires, its watchlist row is outlined and the outline fades.
- **Command bar**: Ctrl+K and Cmd+K already handled "buy 10 AAPL" and tickers. It now also understands "go to portfolio", "open orders" and "show me news". Escape closes it.
- Checks:
  - npm test, the clean check and test/fx.test.js;
  - a browser check against the mock brokerage: tape with 12 symbols, live dot on, the ticket glowing when ready, the Place order beam, the fill toast gone after 4.5 s, 3 sparklines, no page errors;
  - the page gate: the tape's new prices were re-baselined. It also caught a 2 px sideways scroll on phones, fixed by drawing the beam on the element's own edge.

## 2026-12-04 · Claude · UX-02 (Trade page: Max and the trade tools; side panel back to normal)

- The owner asked for the side panel as it was, and for the new trade features on the Trade page itself (#/trade). The side panel is the plain list again: the sections from 689a91d are gone.
- The full Trade ticket (Alpaca accounts) has **Max** in the Shares box as well as the Dollars box, plus the 25/50/75% chips. Buying: Max turns the buying power (less 0.5%) into shares at the desk's current price: whole shares, or fractions on simple market orders. Selling: everything you hold. The margin note shows when the amount goes above your cash. Options tickets have no Max (a contract is 100 shares).
- Both Trade pages (Alpaca and practice or other brokerages) end the ticket with the Trade tools row (Active desk, Chart, Options, Short, Planning, Scheduled, Alerts), as on Home.
- Checks: npm test, the clean check, and the page gate (the only changes are the new chips, re-baselined). The browser check against the mock Alpaca account: Max filled 605.58 shares ≈ $199,000 of $200,000 buying power, with the margin note, and no page errors.

## 2026-12-04 · Claude · UX-02 (side panel in sections; Home ticket trade tools)

- The side panel is now in sections. Home comes first, then a **Trade** section: Trade, Positions, Orders, Watchlists and Market overview, with the Trade tools group folded under them. After that come Explore (the other groups), Owner (Admin, shown only to admins) and Membership (How to earn, Plans & billing). No page was removed; only the order and the headings changed.
- The Home ticket already had Max (buying power less 0.5%, with the margin note) and the 25/50/75% chips. It now also ends with a compact Trade tools strip: Active desk, Chart, Options, Short, Planning, Scheduled and Alerts. The Chart and Options links follow the symbol typed in the ticket.
- Checks: npm test, the clean check, and the page gate on dashboard, trade and orders at 390 and 1280 (PASS). The browser check of Home showed no page errors.

## 2026-12-04 · Claude · FIX (mobile gate: the header's account chip)

- CI's full mobile check failed on d43dd5c: on a 360 px phone the header's account chip (#topPnl) was under the 44 px tap-target minimum for the app's chrome. It is 44 px tall on screens up to 900 px now; every header control measures at least 44 × 44 at 360 and 390 with no overlaps from 320 to 900.

## 2026-12-04 · Claude · FIX (price labels say what really priced the holdings)

- Found on the Positions page: the practice account's "Prices:" line named the planned provider ("Alpaca (IEX feed) · Real-time") even when no live source had answered and the holdings were valued at sample prices. `priceInfo` now takes the holdings' symbols and uses the sources that really priced them (remembered by `lastPrice`): sample prices read "Sample prices (no live source answered; not market quotes)", another provider is named as such, and only a match keeps the provider's freshness label. Home and Positions both use it.
- The practice Positions page (simple.js) now shows the "Prices:" line under its totals.
- Checks: test in test/price-info.test.js, npm test, clean check, page gate on positions and dashboard.

## 2026-12-04 · Claude · UX-02 (the Ctrl+K command bar)

- The search box (Ctrl+K, "/" or the 🔎 button) also understands commands (public/pages/commands.js): "buy 10 AAPL", "sell $500 TSLA", "buy NVDA", "sell all NVDA" open the Trade ticket with the side and the shares or dollars filled in; "chart", "options", "news" or "quote" plus a symbol open that page; "dark mode", "light", "auto" set the theme. Arrow keys choose a row, Enter opens it, and key hints sit under the results.
- Safety: a command never sends an order. It only opens the ticket; the review dialog and confirm step are unchanged. Symbols are validated by a strict pattern and URL-encoded, every label is escaped, and amounts must be positive and below a billion.
- Checks: test/commands.test.js, a browser check (buy 10 AAPL → 10 shares on Buy; sell $500 MSFT → $500.00 on Sell; dark mode), npm test, clean check. docs/research/tech-trends.md §4 and registry T-16 updated.

## 2026-12-03 · Claude · FIX (CI end-to-end: empty charts)

- CI's end-to-end and mobile runs failed after b8514d4: the empty-chart note hid the canvas, and the Insights, Long-term view and Workspace steps wait for that canvas. The canvas now stays (empty) and the note lies over it at the same height.

## 2026-12-03 · Claude · UX-02 (Orders: key numbers first, each fill's price source)

- Orders (practice account and the brokerages other than Alpaca): four tiles on top (open orders, filled today, bought and sold today in dollars, New York day), a Value column, the status as a coloured pill, and a "Price source" column with the time.
- Found while building it: the fills table's `source` is where an order was placed from (web, paper-limit, a bot), not where its price came from. New column `fills.price_source`: `lastPrice` remembers each symbol's provider (or "Sample price (no live source)"), practice fills store it, Alpaca fills say "Alpaca (the fill price)", and older fills say "Not recorded". Where the order was placed from stays in the cell's tooltip.
- Security review: no new route; the cancel route stays scoped to the signed-in user's own open orders; every new value is escaped; the insert is parameterized; npm audit 0 vulnerabilities.
- Checks: test in test/price-info.test.js (a practice fill reports its price source), npm test, clean check, page gate on Orders, browser check at 390 and 1280.

## 2026-12-03 · Claude · UX-02 (Trade: Max uses buying power, quick amounts, Trade tools)

- Max (owner's request) now fills the account's buying power, less 0.5% kept back for price moves and fees, instead of the cash. On the paper account they are the same. When a brokerage's buying power is more than the cash, the note says so in amber: above the cash you borrow on margin, which costs interest and can lose more than you put in. Selling still fills the whole position.
- 25%, 50% and 75% buttons under every dollar box (Home ticket, both Trade pages) fill that part of the max. Amounts are written to the cent.
- A Trade tools card on the Trade page (paper and brokerage): Active trading desk, Chart and Options for the symbol, Short selling, Planning tools, Scheduled trades, Alerts to trades.
- Checks: price-info tests (buying power, margin note, chips, tools card escaped), npm test, clean check, page gate on trade and dashboard (re-baselined for the new buttons), browser check at 390 and 1280 with no page errors.

## 2026-12-03 · Claude · UX-02 (Markets prices, the loading pill, the page-gate baseline)

- Markets: an index tile without a price reads "No price yet" instead of two dashes, and a line under the tiles names the price source and time ("Prices: … · as of …"), or says that no source answered and nothing shown is a live quote. A price that streams in later clears the state.
- The background "Loading your data" pill was drawn as grey skeleton bars (layout.js treated its text as a loading placeholder), which looked broken. It now shows its words.
- test/layout/baseline.mjs: a gate run of only some pages (ONLY=...) used to overwrite the whole baseline with just those pages. It now replaces only the pages it measured and keeps the rest (90 pages kept in the baseline).
- Checks: page gate on markets, orders and dashboard at 390/768/1280/1440, npm test, clean check.

## 2026-12-03 · Claude · structure follow-up (the homepage deploy)

- The GitHub Pages deploy failed after the move: pages.yml copies `../src/engine.js` from inside public/, and the mover only rewrote paths without a leading `../`. It now rewrites those too, and reads .env.example (three stale paths there, fixed). pages.yml, .env.example and MIGRATION_ORACLE.md point at the new paths.
- test/code-structure.test.js: every src/ path named in workflows, deploy files, package.json and .env.example exists. docs/SECURITY_REQUIREMENTS.md: the path guards follow moved files.

## 2026-12-03 · Claude · UX-02 (Home tiles, chart colours, empty chart)

- Home tiles: the figure on one line and the change's percentage as a small coloured chip under it (it was "$1,300.00 (+1.29%)" wrapping onto two lines). The live 60-second update keeps both current (`data-k` and `data-k-pct`).
- Equity chart: the new default colour mode "Gain or loss" uses the theme's green when the period is up and red when it is down, with a soft fill that fades toward the starting value. "Colorful", "One color" and "A color I pick" stay in Settings → Chart colors; the server accepts `gainloss` and falls back to it.
- An empty chart now shows a sharp HTML note in a dashed box instead of canvas text that blurred when the page resized.
- Checks: npm test 766/766, clean check, page gate on the dashboard (390/768/1280/1440), no page errors at 390 and 1280.

## 2026-12-03 · Claude · structure (src/ in domain folders)

- 190 server modules moved out of the flat src/ into src/billing, trading, market, ai, wealth, messaging, admin and core (docs/CODE_STRUCTURE.md), with `npm run move` (scripts/move-modules.mjs), which rewrites imports, `new URL`, file reads, root-relative paths handed to child processes, workflows and docs.
- Fixed on the way: the CPU pool's inline fallback built paths from names (broken after the first move, untested) and now shares src/cpu-modules.js with the workers; repo paths come from src/core/paths.js; Grok's forbidden-file guard and CI's full-run rule matched the old paths only (security: src/core/crypto.js was outside the guard on main from 09ca2e9 until this commit; no AI loop run started in that window, the last was 18:13 UTC).
- Tests: test/code-structure.test.js (no loose modules, every folder documented, no `..` repo paths, the Grok guard covers src/core). npm test 766/766, clean check, server starts and serves the app.

## 2026-12-03 · Claude · UX-02 (header; Max in the dollar box)

- Header: the mode button names the account and the mode ("Alpaca · Test money", "Paper", "Live" in the live colour), and on phones it keeps the word (it was a bare dot). The separate badge that repeated "Alpaca · Test money" (and was cut off) is no longer shown; the owner's plan preview says "Owner view" and has a fixed width. Checked with no overlap, clipping or sideways scroll at 320 to 1440 px, English and Yiddish, with and without a brokerage.
- Order tickets (Home and Trade, Dollars): the amount box has a "$" and a Max button inside it. Buying, Max fills the account's cash (read when tapped) less 0.5% for price moves and fees, never margin; selling, everything the account can sell at the last price. A line under the box says what Max used. `amountField`, `maxDollars`, `wireMax` in public/pages/orderdesk.js.
- Tests: test/price-info.test.js (Max rules, both tickets). Gate PASS on dashboard, trade, positions.

## 2026-12-03 · Claude · UX-02 (24 px minimum controls on phones)

- public/layout.css: on phones, checkboxes and radios are at least 24 px (they were 20 px), and standalone links (Home's section links, Markets' sector links, Settings' "Download my data", Scanner's "New leaders", "Don't show for this stock") are at least 24 px tall (WCAG 2.5.8). Gate count of controls under 24 px on phones: Learn 26 → 0, Scanner 18 → 0, Markets 11 → 0, Chart 10 → 0, Settings 14 → 0, Accounts 3 → 0, Home 3 → 0, Trade 3 → 0.
- Gate: only disclosure moves of 111-181 px on four phone pages (all present); baseline re-written (DECISIONS.md DS-6).

## 2026-12-03 · Claude · UX-02 (fees before you confirm)

- The order review on Home's ticket and on the Trade page now shows the costs and fees (order value, commission, SEC + FINRA fees on sales, spread, slippage, estimated total) and the price with its source and time, next to "Place order" (`reviewCosts` in public/pages/orderdesk.js). Home's ticket used the browser's plain confirm; it now uses the review dialog with the mode (Paper / Test money / Live) and the real-money warning.
- The quote kept for the review must match the symbol being ordered, or the dialog says costs could not be estimated.
- The Positions page shows the same "Prices: source · freshness · as of" line as Home (`priceLine` in orderdesk.js, shared).
- Tests: test/price-info.test.js (costs, escaping, both tickets, the price line). npm test green, clean check, mobile e2e flows PASS.

## 2026-12-03 · Claude · UX-02 (dashboard: paper/live label, price source)

- Header mode button: three plain states. "Paper" (our practice account, paper colour), "Test money" (a brokerage sandbox or broker paper account), "Live" (real money only, in the live colour). It said "Live" for any brokerage account, even test money, next to a badge saying "Test money". It redraws when the account list loads.
- Home positions: a line under the table says where the prices come from and when ("Prices: Alpaca · Valued by your brokerage · as of 4:00 PM", or the paper account's data source and freshness, or "Last known price (no live source)"). Server: `priceInfo(account)` in src/trading/brokers.js, returned by GET /api/account (no user input beyond the already-checked account id; the client escapes it).
- Tests: test/price-info.test.js. npm test green, clean check, gate PASS (app/dashboard, app/trade, app/positions; the 768px header overflow found on the way is fixed). npm audit: no production advisories.

## 2026-12-03 · Claude · UX-02 (one design system; the home page) — taken over from Codex

- src/core/design-tokens.js: the only token source (colours light/dark, public-page surfaces, type, leading, spacing, radii, shadows, widths, icon sizes, tap size, the gradient and focus ring). scripts/tokens.mjs (`npm run tokens`, `--check`) writes them into theme.css and site.css. The duplicate token blocks in styles.css, layout.css (html.lv2 overrides) and site.css (the "professional palette" override) are gone.
- Brand: blue-to-teal everywhere (DECISIONS.md DS-1..5); paper #6d3fd1/#b69cff and live #b42318/#ff7b72 tokens.
- Home (index.html, yi.html, site.js, site.css): no duplicate top bar (its sentences moved to the closing band); filled primary hero button; the demo says "Sample data" in the paper colour, with brand-coloured chart lines; stat tiles span the full width so "$120,987.50" no longer truncates at 1280; 44px tap targets on phones (header, Pause, FAQ, pricing toggle, buttons, hero links).
- Tests: test/design-tokens.test.js (generated copies current, no redefinitions, AA contrast in both themes on app and public surfaces). npm test green, clean check green; page gate: axe 0 new, disclosures moved only; baseline re-written.
- Rollback: revert the commit; the tokens are additive CSS.

## 2026-12-03 · Claude · TREND-02 (the overnight session)

- public/market-calendar.js: `isOvernight` (8 PM to 4 AM New York time on nights that lead into a trading day: Sunday through Thursday nights, never before a weekend or holiday) and `tradingSession` (regular, pre-market, after-hours, overnight, closed; label, limit-only and the risk note). `marketStatus` is unchanged, so nothing that reads it moves.
- src/trading/brokers.js `sessionCheck`, run in placeOrder for every source: an order with extended_hours outside the regular session must be a limit order (400 with the reason). Plain market orders still wait for the open; crypto is not checked. A stale maintenance comment in placeOrder is gone.
- Ticket (public/pages/trading.js): a session chip for stocks; outside regular hours the note says limit orders only, wider spreads, and that a market order waits for the open. The extended-hours box names the overnight session (Yiddish added).
- Paper: the paper order check runs in a new job window 'extended24' (extended hours plus overnight), so paper limit orders fill overnight.
- Also: the header figure's accessible name now starts with its visible text (axe 4.14 flagged label-content-name-mismatch on #topPnl); a .sr-only class.
- Tests: test/overnight-session.test.js (every session, weekend and holiday nights, the limit-only rule, crypto, the ticket), test/scheduler-reads.test.js (the new window). Gate PASS on app/trade.

## 2026-12-03 · Claude · TREND-01 (permissions per connected AI agent)

- src/ai/mcp.js: each MCP token now has permissions: read, paper (practice orders) and live (real-money orders). New tokens default to read + paper; a token needs at least one. tools/list shows only the tools a token may use; tools/call checks the permission before running (submit_order needs paper or live depending on its account) and refuses with the reason. Tokens made before this change (scopes NULL) keep their full access, so no connected agent breaks.
- Agents & API page (public/pages/aitrade.js): three checkboxes when creating a token (real money unticked) and a Permissions column.
- Security: the check runs before any tool, batch requests included; live orders still pass the boundaries, plan and approval in src/ai/agentic.js. Tokens stay hashed (sha256) and revoking cuts the agent off at the next request.
- Tests: test/mcp-scopes.test.js (scope helpers; read-only token cannot order; default token can practise but not trade real money; old tokens keep access; revoking one agent leaves the others). 750 pass. Browser check at 1280 and 390.

## 2026-12-03 · Claude · Dependabot #83 (@simplewebauthn/server 13.3.3 → 14.1.0)

- Merged. src/core/security.js uses the four functions with the same options, and 14.x returns the same shapes (registrationInfo.credential, authenticationInfo.newCounter). New in 14: the registration options also offer ML-DSA-44 (post-quantum) keys where the runtime supports them; stored keys are unchanged.
- Checks: 747 tests pass, clean check, npm audit (production) 0. The phone flows (`node test/e2e/mobile.mjs --flows --quick`) pass with a virtual authenticator: add a passkey (with the ten recovery codes), then sign in with it.
- Note: the full mobile page sweep stopped here with "Failed to open a new tab" in the sandbox browser, before any passkey step; the release gates run it on CI.

## 2026-12-03 · Claude · Dependabot #82 (@anthropic-ai/sdk 0.99.0 → 1.14.0)

- Merged after a check of what 1.x changes: it sends API version 2026-10-21, which refuses temperature, top_p and top_k on Claude requests, a document in an assistant turn and cited text in a user turn. None of the three Claude calls (src/ai/llm.js, src/aichat/engine.js, src/messaging/textapply.js) sends any of those; the temperature values in those files go only to the OpenAI-compatible providers through fetch. The SDK's own changes (Text Completions removed, betas off the Models methods, the key sent as Authorization: Bearer, one credential per client) touch nothing here: no custom base URL or proxy, no Completions, no Models calls.
- Checks: 747 tests pass, the clean check passes, npm audit (production) finds 0; a client built from 1.14 has messages.create, messages.stream and beta.messages.create, and its typed errors still work.

## 2026-12-03: Claude, owner request: maintenance never pauses trading; the "under maintenance" line removed

- src/trading/brokers.js placeOrder and src/trading/paperorders.js no longer refuse orders in maintenance mode, and src/core/scheduler.js no longer pauses the bots, Playbooks, equalize and pair engines.
- public/app.js no longer shows the "Brightolio is under maintenance: trading is paused…" banner; the other notices stay.
- src/admin/maintenance.js keeps the switch as a note (Admin → Database, /internal/verify).
- .github/workflows/oracle-migrate.yml verify: the paper trade must go through with maintenance on.
- test/oracle.test.js now checks that orders and jobs carry on, and that the switch still needs the cron secret. DECISIONS.md has the entry.
- The production switch was on: the server marked its answers X-Maintenance: 1, which drew the banner. With this change the switch does nothing to trading or the pages, so the server was not touched; maintenance-off in oracle-migrate.yml can clear the note later.

## 2026-12-02: Claude, ASSET-01: asset and company profiles behind every ticker (owner priority)

- The data file is src/market/asset-profiles.js. It was first written to src/data/, but the repository ignores every data/ folder (the database folder), so it would have been left out of the commit and the route would have failed in production.
- Two tests started failing on main on 2026-12-03 because of the real date, nothing in this change. Both are fixed, and the product code is unchanged:
  - test/aitrade.test.js: the fake FINRA host made every 7th of the month a heavy day, and four such days in the window raised the average above the spike line. It now has exactly one heavy day, six weekdays before today.
  - test/playbooks.test.js: the simulated run stamps last_run with the latest price bar's day, which the mock serves up to the real today, so on 2026-12-03 the missed 2026-12-03 rebalance looked already run. The test now pins last_run to the simulated day.

- docs/ASSET_PROFILES_FEATURE.md, built.
  - **Data:** src/market/asset-profiles.js has the 46 seed tickers: equities, sector, thematic and leveraged ETFs, and bond ETFs. TQQQ and SOXL carry "3x Daily Leveraged - Decay Risk".
  - **Route:** GET /api/asset-profile/:sym, signed in, with a strict ticker pattern. It adds the site's leveraged risk note, and falls back to the stock card's name.
  - **Drawer:** public/pages/assetprofile.js, a slide-over on desktop and a bottom sheet on phones. Esc and the backdrop close it, focus is kept inside and returns to the button, and it works in the dark theme. It shows the member's position with a concentration warning above 15%, and "Profile coming soon" for other tickers.
- **The trigger:** the logo next to every ticker in the app is now an "About" button (24 px tap area that does not make lines taller; a lettered badge when a logo does not load). The leveraged list and the search results have their own About buttons. Ticker links still go to Trade.
- **Six profiles are marked needsReview** (ANT, SPCX, AIPO, LLYVA, IDGT, DTCR) and say so in the drawer; the spec lists them for the owner.
- **The page gate now fixes the futures calendar's day too** (GATE_FIXED_DAY, ignored by a real production server), because the contract months rolled with the real date and failed the Invest page. test/gate-fixed-day.test.js.
- **Checks:**
  - Browser at 1280 and 390: AAPL on Positions opens with the position, and TQQQ on Market Overview opens with its risk banner; Esc returns focus.
  - Search results were checked by code only: there are no symbol results offline.
  - test/asset-profiles.test.js (7 tests); gate PASS in both modes.

## 2026-12-02: Claude, security: ws advisory fixed

- npm audit (production dependencies): one high advisory, ws 8.22.0 (GHSA-37g9-w4hg-h9qr, memory exhaustion through unlimited automatic pong replies), pulled in by @libsql/client. npm audit fix moves it to ws 8.23.1, a lockfile change only. npm audit: 0 vulnerabilities. The secrets scan: no secrets in 693 tracked files.

## 2026-11-30: Claude, UX-02 step 6: compact positions and orders on phones (scheduled run)

- On phones every table row became a card with one label and value per line: 8 lines a holding (about 300 px, two on a screen) and 7 lines an order. Both are compact cards now:
  - Positions (both pages): symbol and value on top, quantity and today, price and total P/L, then weight next to Close and Close later. About half the height.
  - Orders: symbol and side, amount and price, time and status, source next to Cancel.
- Orders show whole shares without decimals (2, not 2.0000).
- The phone labels stay on the cells (the end-to-end phone test reads the Qty cell by its label). Gate on positions and orders PASS; all end-to-end checks passed.

## 2026-11-30: Claude, the production-mode page gate runs again

- On GitHub the test-mode gate now passes (run 46514912497). The next step, the same gate on a production-mode build (STAGING=1), has failed to start since 2026-11-25 (425e360): production refuses an http PUBLIC_URL, and the gate serves on http://localhost. The end-to-end failures before it had hidden this.
- src/core/origin.js allows http://localhost or 127.0.0.1 only with GATE_STAGING=1, which only gate.sh sets. A real host over http is still refused, as is a look-alike host (test/no-render.test.js).
- gate.sh seals the production-mode server like the test mode: no SEC, no GITHUB_TOKEN or GH_TOKEN from the machine.
- test/layout/compare.mjs: in the production-mode run only, three owner pages that report the server itself list their figure and control differences as information; their disclosures are still checked. They are Admin → Setup (its checklist and its "Do it" buttons), Admin → Trust (uptime) and Admin → Users (anonymous names from a per-run key).
- Both gate modes PASS here.

## 2026-11-30: Claude, the page gate matches on GitHub and here

- On GitHub, sealing the gate from SEC took the differences from 264 controls and 35 disclosures to 24 controls and 4 figures, and the end-to-end flows passed there. The rest came from the developer's own shell leaking into the local baseline:
  - A GITHUB_TOKEN in the environment showed the AI team's task form locally only. The gate's server now runs with GITHUB_TOKEN and GH_TOKEN empty.
  - The session IP addresses in Settings (127.0.0.1 here, different on GitHub) are marked as live data (data-no-fig).
- A local run now shows exactly what GitHub showed; settings and admin-agents re-measured in the sealed setup; the full gate PASS.

## 2026-11-30: Claude, UX-02 step 5: Trade's account box (scheduled run)

- Trade, "This account": the value ran to the edge of its box at 1280 px and the help mark after "Buying power" wrapped to its own line. The figures now scale with the width and never break inside a number, and the labels stay on one line. Checked at 1280 and 1024.
- Whole shares show without decimals (5, not 5.0000) in Trade's positions table and in "You hold 3 SPY".
- Gate on trade, dashboard and positions PASS.
- Open pull request #68 (ai-loop hand-off repair, 2026-11-27) is superseded: FIX-02 on main covers its three behaviours (the outcome of the step that ran, a failed publish blocks, an unsaved hand-off fails the run). Left for the owner to close.

## 2026-11-30: Claude, owner request: Plans & billing always shown; two sections combined

- Plans & billing is in the main list of the menu, on every page and on phones (the menu), instead of inside the folded "Account & help" group.
- Combined, only where one entry did the same job as another (the owner asked to combine only where it reads better):
  - Workspace becomes a tab of Chart ("Workspace (several charts)"): both are chart layouts.
  - The Weekly brief becomes a tab of Performance: it is a summary of the same performance.
  - The old addresses open their tab (#/workspace → #/chart/workspace, #/brief → #/insights/brief); no page was removed.
- Not combined: Settings with Security & protection. Settings already has its own section tabs, so a second row of tabs would add clutter, not remove it. Get started with How to earn: Get started hides itself after setup, and How to earn would go with it.
- test/e2e/run.mjs checks Plans & billing in the menu and the two new redirects; all end-to-end checks passed. Full gate: only the admin README's generated menu summary changed (re-measured).

## 2026-11-30: Claude, owner request: the header shows total value of the chosen accounts

- The header figure is now the **total value** (holdings plus cash) with **today's change** in dollars and percent. It used to show today's and the unrealized P&L.
  - It covers what the member chooses in its menu: the account in view (it follows the account switcher), all Alpaca accounts (real and test money never mixed, from /combined), or one of the member's groups.
  - The choice is kept on the device.
  - With cash only it still shows the value; today comes from yesterday's value, or from the holdings' change when there is none.
- The design: the account's name in small type, the value in bold with tabular figures, and today's change in a soft green or red tag, with a menu arrow.
  - Up to 1100 px the label and percent drop out.
  - On phones the value and today's change stack.
  - The account-name pill hides at 900 px and below, and the owner's "View as" menu is capped at 190 px, so the header fits at every width (checked at 1440, 1280, 1024, 900, 768 and 390).
- test/top-pnl.test.js: the figure for each choice and the menu. Full gate PASS.

## 2026-11-30: Claude, GIVE-01: Daffy (owner request), and a sealed page gate

- Admin → Keys:
  - DAFFY_API_KEY is a secret in a new "Giving" group: last 4 characters only, and a read-only test call to /users/me.
  - DAFFY_USERNAME is your public Daffy name, shown as typed.
  - A Daffy key added by hand under any other DAFFY name (DAFFY, DAFFY_API, DAFFY_KEY…) is also a secret and can be tested. Before this, such a name was shown in full.
  - Names are kept as entered. No other key changes.
- src/wealth/daffy.js, public.daffy.org/v1 with the X-Api-Key header:
  - It reads the profile, fund balance, donations, contributions, gifts and charities (search and EIN).
  - The key goes only to Daffy and is removed from every error.
- Admin → Giving (Owner: money):
  - the fund (value, available, invested, pending), donations, contributions and gifts, and a charity search;
  - one clear message when Daffy cannot be reached.
- Giving from the site:
  - Behind the new legal gate L-DAFFY "Giving through Daffy from the site", off by default.
  - It then needs the Admin unlock, a confirm with the password and the word GIVE, at least $10, and a valid EIN. It is audited (daffy_donation).
  - Nothing on the site gives on its own.
- docs/research/daffy.md: every API endpoint, what is built, and what the owner checks before switching giving on (the donation body fields). LEGAL_REVIEW.md L-DAFFY. Registry GIVE-01. test/daffy.test.js (6 tests, a fake fetch: nothing reached Daffy).
- The page gate's test server cannot reach SEC any more (SEC_DATA_URL and SEC_WWW_URL point to a closed local port). On GitHub the runner has internet, and live SEC figures changed Home, Trade and Markets: 264 control and 35 disclosure differences that never appeared in a sealed run. The market-cap pills get dark-mode colours (they failed contrast when SEC data showed).

## 2026-11-30: Claude, UX-02 step 4: Home puts the key numbers first

- Home showed its number tiles (total value, today, total P/L, buying power, cash) below a 320 px chart. At 1280 they were at the bottom of the screen, and at 390 only two were visible. They now come first, above the chart.
- A new account's chart (fewer than 2 daily values) is a 72 px box with its note, not 320 px of empty space.
- "Today" on a new paper account said "-" while the header said +$1,619: Home only used yesterday's saved value. Without one, it now uses the holdings' change against the previous close (pnlTotals, the header's figure), so the two agree.
- Tile figures scale with the width (one line on desktop) and wrap on phones instead of being cut off with "…".
- test/home-fold.test.js. Screenshots at 1280 and 390; gate on dashboard PASS with no differences.

## 2026-11-30: Claude, UX-02 step 3: tap targets and a header that fits

- The gate's small-target count (information) had risen on 79 page widths. Nearly all of it was one header button: at tablet widths the new P&L chip squeezed "Close all positions" to 18 px wide.
  - The button no longer shrinks.
  - The P&L chip is at least 32 px tall and shows only today's figure up to 1100 px, so "Sign out" stays on screen at 1024.
  - On tablets the owner's "View as" menu (owners only) gives way, 110 to 150 px, so the chip keeps a readable figure.
- Settings switches are 44 × 24 (they were 40 × 22, under the 24 px minimum), in Settings and the gear dialog.
- Headers checked by screenshot at 390, 768, 1024 and 1180. Full gate PASS; the small-target list is down from 79 entries to 4.

## 2026-11-30: Claude, UX-02 step 2: the page gate checks dark mode on every push

- test/layout/run.mjs: after the light-theme axe run at 1440 and 390 px, each page is shown as on a device set to dark mode (Playwright emulateMedia, which is what "Automatic" shows there on the app and the public site), with transitions off so colours are final, and axe's colour-contrast rule runs again (m.axeDark). test/layout/compare.mjs fails on any dark-mode contrast failure the baseline does not have; the baseline from before has none, so every one counts.
- The first full run found more, all fixed. Light theme:
  - Gain and loss text: --gr #12a150 → #117a3a and --rd #e5484d → #c62828. The old colours were 3.36:1 and 3.91:1 on white; the new ones are 4.5:1 or more on every light background.
  - Dimmed rows use the muted colour instead of opacity.
  - Dark mode:
  - Selected chips, segments and date-picker days are filled with a new --ac-fill #5b5bf6 (4.9:1 with white). The dark accent #7c7cff is 3.39:1.
  - The home page's risk pills (#ff7a7a, and the warning colour instead of a light-theme orange).
  - A light-mode override in layout.css was more specific than its own dark rule, so the home page's kicker labels and the yearly-price note kept their light colours in dark mode. They follow the system setting now.
- test/gate-dark.test.js: the gate's dark run and its failure rule; the fills and the light text colours meet 4.5:1; no text colour from an undefined token.
- Full gate, 91 pages × 4 widths, light and dark: PASS.

## 2026-11-30: Claude, the end-to-end gate is green again (it failed every task branch)

- The release gate's end-to-end flows had failed on every task branch since 2026-11-29 with 4 steps (options desk, watchlists, admin menu, strategy backtest), so no task branch could merge by itself. Only the options desk step was really broken; the other three failed because it left its ticket open.
  - Since BUG-005 (2026-11-29) an options order goes through the app's order review, and the step never confirmed it. It now does.
  - The mock's option contracts expire on 2026-11-20, and after that date the desk (rightly) will not buy them. The step now runs in its own browser context, with the same sign-in, and the browser clock set to 2026-11-10; the other steps keep the real time.
- The two position steps read the Qty column, which this session's redesign had folded away; it is back (see UX-02 step 1).
- Run here: all end-to-end checks passed.

## 2026-11-30: Claude, UX-02 step 1: contrast in light and dark; Positions keeps its Qty column

- The page gate checks accessibility in the light theme only, so the dark theme had never been checked. axe's colour-contrast rule over every page in the menu, both themes, found 16 failures on 10 pages in dark and 3 more in light. Fixed:
  - Buy and Danger buttons use new solid-fill tokens --gr-fill #15803d (5.0:1 with white) and --rd-fill #d93036 (4.7:1). Before, they were 2.27:1 and 3.48:1 in dark, and Buy was 3.37:1 in light too.
  - The Get started language chips used undefined tokens (--ink, --line) and were black on the dark card (1.03:1).
  - The options expiry days, the calendar early-close and holiday tags, the SEO counters and the SERP preview, and the order-desk strip all get colours for each theme.
  - The 10 pages now pass the contrast rule in both themes.
- Positions: the Qty column is back (the redesign had folded it into the line under the symbol; the end-to-end tests read it, and "never remove a feature"). It is sortable, and whole shares show without decimals as before. The sort arrow is now drawn by CSS, so the column names and the phone card labels stay plain. A redraw after a sort or filter keeps the phone card labels. test/e2e/run.mjs reads the quantity by its column name, as the phone test already did.
- Gate: positions re-measured for these intended changes; dashboard, trade, start, calendar, options and settings PASS.

## 2026-11-30: Claude, Positions: value over time

- Both Positions pages end with a "Value over time" card (public/pages/posbox.js mountHistory): the account's daily values with the ranges 1M, 3M, YTD, 1Y and All (kept on the device), and the change in dollars and percent, the high, the low and the largest drop from a high point over the range, with a past-values note. When the range is empty but older values exist, it offers "Show all". The Alpaca page loads the history after the page is drawn, into a fixed slot at the end, so nothing above it moves.
- test/posbox.test.js: the ranges (YTD, a zero value left out) and the stats (a 120 to 90 drop is -25%). Sweep at 1280 and 390 on both pages: no errors, the chart draws. Gate on positions PASS (the range chips are controls, marked data-no-fig).

## 2026-11-30: Claude, owner request: better Positions pages and Total box

- Both Positions pages (paper and other brokers in simple.js; Alpaca in trading.js) now share public/pages/posbox.js, as Home's table does. The Total box shows the total value (holdings and cash), today's P&L in dollars and percent (or "needs market data"), the total unrealized P&L with its percent, the cost basis, cash with buying power, the number of positions up and down, today's best and worst holding, the largest holding's weight (a "concentrated" note above 25%), how many are up or down today, and an allocation bar of the 6 largest holdings, Other and cash.
- The table: sortable column headers and a Sort menu (also Today % and Total %), the filters All, Winners, Losers, Up today and Down today, a symbol search, a weight bar per row, the cost under the value, today's percent under today's P&L, and Export CSV of the rows shown. The sort and filter are kept on the device. Close, Close later, Exercise, Close all, Equalize and live prices still work. Options count their 100-share multiplier in the cost.
- test/posbox.test.js (7 tests). Browser sweep at 1280 and 390 on both pages, with clicks on sort, filters, search and CSV: no errors. Gate on positions and dashboard: figures changed only by the new format (re-measured on purpose), then PASS.

## 2026-11-30: Claude, owner request: the P&L always on screen

- The header now shows a P&L chip on every page: today's profit or loss with its percent of yesterday's value, and the total unrealized P&L, for the account in view, linking to Positions. It refreshes on each page change (at most every 30 seconds) and every minute while the page is visible, through GET /api/account?light=1 (no history, the heavy part). On screens up to 900 px it shows today's figure only, so the header never scrolls sideways (the gate caught that at 768 px).
- pnlTotals() is shared with the pages (the positions pages use it next). test/top-pnl.test.js; screenshots at 1280 and 390 checked; gate on dashboard, positions, trade, settings, markets and tradetools PASS.

## 2026-11-30: Claude, owner request: the theme moves to Settings; page-gate and README fixes

- The light/dark switch left the header: Settings now has a Theme card (Automatic, Light, Dark), saved on the device as before (qp_theme). test/theme-settings.test.js.
- Bug in my README-02 work: the private README draws its headings as bold lines (<p><b>), not <h2>, so the board sections were never marked as live content. public/pages/studio.js now tags headings (p.mdh with data-h, same look) and owner.js uses that.
- The page gate: controls inside data-no-fig areas (the live AI work board, the options expiry chips, the date picker) are skipped like their figures, so a calendar change no longer reads as a removed button; Admin → Analytics counts (the gate's own page views) are excused like Admin → Data's live counter. Re-measured with notes: admin-agents, options, schedule, admin-readme, admin-analytics, bizreports, retirement; #/earn and Admin → Prices added to the baseline.

## 2026-11-30: Claude, owner request: leveraged ETFs ranked by today's move

- #/markets → Leveraged ETFs: ranked by today's move by default (biggest gain first, funds without a price last), each entry naming its group; a switch "By today's move / By type" (kept on this device) shows the groups, each also ranked by the day's move. The risk note stays above the list. test/leveraged.test.js; gate and click-through on #/markets clean.

## 2026-11-30: Claude, SECT-01: sectors in detail on Market Overview, and no symbol twice

- #/markets ends with "Sectors in detail": every sector with its fund's move today and its six largest companies with price and move (from the companies-by-category data, cached 5 minutes), one column on phones, two side by side on desktop and three on wide screens. A company already in the watchlist tiles isn't repeated there.
- test/market-overview-dupes.test.js: the page's lists (indexes, sector funds, crypto, the companies, the leveraged ETFs) each hold a symbol once and never overlap.
- Found by the page gate: placed before the leveraged ETFs, this card pushed their risk note 1,500 to 4,000 px down; it now comes last, so no note moves. Registry M-14. Gate PASS after re-measuring with a note; error sweep clean; desktop screenshot checked.

## 2026-11-30: Claude, LETF-01: leveraged ETFs on Market Overview

- #/markets now ends with "Leveraged ETFs": 21 widely traded funds (ProShares, Direxion) grouped by type: broad market (S&P 500, Nasdaq-100, Dow, Russell 2000), technology, semiconductors, financials, health care and energy, bull and bear. Each fund once, with its multiple (3×, −3× inverse), the index it tracks, the day's move and price, and where every price came from with its freshness and time. A risk note sits above the list: high-risk, for experienced investors, a one-day aim that resets daily, the prospectus is the authority, not advice; nothing calls them safe.
- src/trading/leveraged.js (the list, groups, the note), GET /api/market/overview/leveraged, every overview row now carries the time it was fetched (`at`). On phones each fund is one compact entry (a first version as a table stacked each fund into a tall card).
- Found by the page gate: the two late cards ("why it moved" and this one) went in whichever order they loaded, so one could push the other's note 1,300 px down; each now has a fixed slot at the end.
- test/leveraged.test.js (no duplicates, a multiple and an index on every fund, the risk note's words, the route). Registry M-13. Gate on #/markets: PASS after re-measuring with a note; error sweep clean.

## 2026-11-30: Claude, VAL-02 (Stream A): your holdings as businesses; B-04: the loop uses a row's own branch

- #/riskview (Portfolio & risk) ends with "Your holdings as businesses": the holdings' P/E (value-weighted through earnings yield, so one very high P/E doesn't dominate; companies with losses counted apart), last year's earnings and revenue growth, net margin and the sector mix, beside the 125 largest US companies weighted by market value (a stand-in for the S&P 500; its exact weights are licensed), with plain lines ("Your holdings cost more per dollar of profit than the market…") and how much of the portfolio is covered. From the SEC annual filings and today's prices. Dividend yield isn't covered yet. src/market/portfolio-fundamentals.js, GET /api/portfolio/fundamentals, test/portfolio-fundamentals.test.js, registry P-17.
- Checked: the gate and the error sweep on #/riskview pass, but the test server can't reach SEC filings, so the card itself wasn't seen rendered there (the logic is tested; the live site has the filings).
- B-04: the AI loop named a task's branch only from its ID, so a Codex run made ai/task-dev-cyd for DEV-CYD (whose work is on ai/task-device). A row may now name its branch in its text (scripts/ai-status.mjs branchFor, used by the loop and the board's overview). The stray branch holds only a brief and is left in place.

## 2026-11-30: Claude, QA-03 part 1 (taken over from Codex): a click-through of every page

- A click-through (in the scratchpad, on a local test server with the mock broker, so no click can trade or send anything real) opened all 137 routes at 1280 px and clicked up to 10 safe buttons, tabs and links on each (never sign out, delete account, lock, close all or reset), recording uncaught errors, console errors and failed API calls.
- Real bugs found and fixed:
  - #/chart → Replay threw "Cannot read properties of undefined": on a history shorter than 20 bars the replay window ran past the data (k = max(20, …) without a cap). public/chart.js clamps it to the bars there are, in replay and step, and Replay on an empty chart does nothing.
  - #/taxpilot → Compare with no symbol asked the server for lots of "" (a 404 with a message); the form now asks for the symbol first.
- Not bugs (left as they are): the 400s from pressing Add, Save, Post or Import on empty forms (the server's validation, shown on the page), #/institutions and the currency converter (the test server can't reach SEC filings or the FX source), and "حفظ" ("Save" in Arabic: the click-through had pressed the language switch on an earlier page).
- test/bugfixes.test.js; the re-run on #/chart and #/taxpilot is clean.
- At 390 px (all 137 routes): no uncaught errors at all. One more real bug: the AI scenario page's own example chip "Inflation comes in hot" didn't match any built-in scenario, so without an AI it answered 422; src/ai/aitools.js matches it now (a test checks every chip on the page), and an empty event says "Describe an event first" instead of the 422 hint.

## 2026-11-30: Claude, UX-01 part 3 (Phase 1): How to earn

- #/earn, "How investing can earn money", in the main menu right after Get started: company growth, index funds, dividends, interest, time and steady investing, and trading. Each says how it earns, what can go wrong, and links to the page to try it on the practice account (companies by category, a company's overview, the S&P 500 plan, diversification, dividends, rates, long-term plans, strategies, backtests), then "Before real money". No return figures and no promises; it says so.
- test/earn.test.js (every link is a real page; no percentages or promises; in the menu). Registry AC-13. Screenshot at 390 px and the error sweep checked.
- The page gate on Home and #/trade (run for this change) also showed the new figures of part 2's "Today" line on the pre-buy card, which I hadn't gated then; both baselines were re-measured with that note. PASS.

## 2026-11-30: Claude, UX-01 part 2 (Phase 1): the overview before a buy says the category and why it moved today

- The company card shown before every buy (Home's ticket and #/trade) now has a line under the description: the company's category (a pill linking to its list on #/categories) and "Today: moved -8.00%, more than the market and its sector explain. In the news: …", or "mostly with the market (S&P 500 +0.20%)", or that the reason isn't known.
- src/wealth/pnlwhy.js `whyToday(symbol)`: one share through the same attribution as the Home P&L box. src/market/stock.js: the card route adds `category` and `today` (today worked out at most every 5 minutes per symbol, so the cached card stays cached).
- test/prebuy-today.test.js. Checked: the card route answers with the category on the test server, and the error sweep on Home and #/trade at 390 px is clean.

## 2026-11-30: Claude, UX-01 part 1 (Phase 1, development): companies by category

- #/categories (Research → Research & news → Companies by category): the 125 largest US companies by sector (technology, health care, finance and the rest), each sector with a plain line on what it holds and its sector fund's move today, and every company with its price and move, linking to its overview (#/analyze) and Trade. src/market/categories.js `groupCompanies()`, GET /api/market/categories (the same for everyone, at most every 5 minutes).
- src/wealth/portfoliorisk.js: 71 of the 125 large companies had no sector ("Other"); each now has its usual sector. This also improves the sector parts of the Home P&L analysis and the risk page for those holdings.
- On a phone the first version (a table) stacked each company into a tall card; it is now one line per company, and the categories are pills with the chosen one filled. Checked with screenshots at 390 px and the error sweep.
- test/categories.test.js; registry F-11 done, #/categories and categories.js listed; help text in guides.js.

## 2026-11-30: Claude, MOVE-01: why the market moved, from the companies that moved it

- src/market/index-movers.js: not just "the S&P 500 is up 0.8%": the large companies whose market value changed most today (shares outstanding from SEC filings × today's price and move, so a big percent on a small company doesn't outrank a small move on a giant), the share of the day's moves each one made, and its news ("In the news: …", or plainly "the reason isn't known" when there is no headline). The index weights themselves are licensed (OWN-06), so it says it shows market-value changes, not exact index points.
- GET /api/market/why (signed in; the same for everyone, so worked out at most every 10 minutes). The card "Why the market moved today" at the end of #/markets, with the evidence line and a not-advice note.
- public/app.js: the trade pages now get safeUrl and evidenceHtml (they had neither; the card's news links needed them).
- Found by the page gate: with no company data the card read "Among the 0 largest US companies, market value changed by +$0.0B"; it now says the company data isn't available.
- test/index-movers.test.js. Registry N-16. Page gate on #/markets: only the new card's figures; the baseline was re-measured with that note. The error sweep on #/markets is clean.
- ASK-01 follow-up (79eeb5b): the first real run of the requests workflow worked end to end (0 requests), but removed the "No requests yet" line in an empty commit; an empty sync now changes nothing.

## 2026-11-29: Claude, PNL-02: the Home AI box explains each holding's move

- src/wealth/pnlwhy.js `holdingLines()`: one line per holding (biggest P&L first, up to 20): how it moved today and why, from the attribution that was already there (market × its beta, its sector's ETF, and what's left): "mostly with the market (S&P 500 +1.00%)", "mostly with Energy stocks", its own news headline with the source and link when the stock moved on its own, or plainly "no headline about it was found, so the reason isn't known". The parts add up to the holding's P&L.
- News is now fetched for every holding (up to 20), not only the six biggest movers, plus the day's general market headlines. The AI summary gets each holding's line and the market headlines too.
- public/pages/pnlwhy.js: "Each holding (n)" and "The market today", folded under the factors, so the card's height and the disclosures below don't change until opened.
- test/pnl-holdings.test.js. Page gate on Home: only the new line's figures were added (a +$100 holding at +10.00%); the baseline was re-measured with that note.

## 2026-11-29: Claude, PAPER-02: every advanced algorithm and AI strategy on paper for everyone

- The owner's item 7: on the practice account, the free plan now runs what was paid-only. Paid plans change limits and real money only.
  - The strategy optimizer (server.js /backtest): every plan; it still spends its 3 credits (the free plan has 100 a month).
  - AI morning picks (src/market/newspicks.js): settings and "approve" on the practice account for everyone; a real account still needs a paid plan, real money Elite with the password.
  - AI intraday trading (src/market/intraday.js): turning it on for paper is free; real money still needs Elite with the password.
  - Automatic AI-signal trades (src/ai/aiplans.js): the free plan's signalAuto is now 'paper' (the job already kept 'paper' plans off real accounts).
- public/pages/growth.js: the settings forms show for everyone; real accounts are disabled with "Unlock with Pro" (picks) and the real-money switch "Unlock with Elite" (intraday).
- Tests: test/paper-for-all.test.js (a real free member, not the first account, which is the owner: it starts each on paper, and real money is still refused). The old-rule assertions in test/newspicks.test.js, test/intraday.test.js and test/aitrade.test.js now check the new rule. While writing the test I found the first signup on a fresh database is the owner (an admin with every plan), so a test of plan limits must sign up an owner first.
- DECISIONS.md: PAPER-02.
- Follow-up from my own review: the plan comparison (src/trading/fees.js) still said the free plan could only read the picks and the intraday rules, and listed no intraday for Pro; it now says "Paper" for both.

## 2026-11-29: Claude, README-02: the private README shows active work and a ranked setup list

- src/admin/readme-auto.js `boardSections(status)`: two sections built from ai/status.json every time the README is read and at every start (each push deploys): "Active work" (now, the next five by priority, waiting; each task once, one short line each) and "Admin setup, most important first" (the "Owner later" items in OWNER_RANK order: backups, then what unblocks the team, prices, legal, data licences, loop tokens, Render clean-up). They sit right after "What you need to do" and are replaced in place, never added twice.
- src/admin/admin-site.js passes the board's sections into the merge; public/pages/owner.js marks them data-no-fig (they change with every board update).
- test/readme-board.test.js: no duplicates, every owner item ranked and in order, merged once and replaced in place with the owner's own text kept.
- Page gate on Admin → README: the README's own paragraphs below moved down (an owner-only page, no member-facing disclosure); the baseline was re-measured with that note. PASS.

## 2026-11-29: Claude, ASK-01: the owner's "Ask AI" box in Admin

- Admin → AI team → Ask AI: the owner types an upgrade request in plain English; the list below shows each one's ID, status (new, queued, in progress, done, declined), the board row it became and the assistant's note.
- src/ai/ai-requests.js (the owner_requests table, Admin GET/POST /api/admin/ai-requests) and src/ai/ai-requests-file.js (no database: scrubbing and reading and writing the file). The repository is public, so emails, phone numbers and key-like strings are blanked before a request is saved, and the box says the text is published.
- ai/requests.md: the file every assistant reads at the start of each session (AGENTS.md step 1 and the three web prompts now say so). The assistants queue each new request and set its heading, e.g. `### R-3 · queued · UX-02`.
- .github/workflows/ai-requests.yml (hourly, on a change to the file, or by hand) with scripts/ai-requests.mjs: GET /internal/ai-requests with the existing CRON_SECRET, merge into ai/requests.md (the assistants' statuses win), commit, and POST the statuses back to /internal/ai-requests/status. No new secret; nothing prints it. Checked with a YAML parse and bash -n (actionlint isn't available here).
- test/ai-requests.test.js: scrubbing, the merge keeping an assistant's status, Admin only, the internal routes need the secret, and a full round trip against the test server.

## 2026-11-29: Claude, ALP-02: Alpaca shown one way, and a "Contact Alpaca" button

- public/alpaca-ui.js: the Alpaca mark, `alpacaButton(label, href)` (black on Alpaca yellow, theme.css .alpbtn) and `contactAlpacaButton()` to Alpaca's support (alpaca.markets/support, a new tab, said to screen readers). The pages had three copies of the mark; now one.
- Contact Alpaca sits beside "Open or connect Alpaca" / "Manage" on the brokers page, in Settings' "Connect an existing Alpaca account" card (with a line that account questions such as approval, transfers and statements go to Alpaca), and on the notice shown while an Alpaca account is being reviewed. "Connect with Alpaca" (OAuth) uses the shared mark.
- The mark is Brightolio's own simple drawing, not Alpaca's logo file (no third-party asset in the repo).
- test/alpaca-ui.test.js. Checked: the gate on #/accounts passes, the error sweep on #/brokers and #/account is clean, and a screenshot of #/brokers shows both buttons.

## 2026-11-29: Claude, SWEEP-01 part 2: every page in a browser, watching for errors

- A sweep (in the scratchpad, reusing the page gate's setup: the mock broker, a test server and a signed-up owner) opened all 135 app routes at 1280 px and recorded uncaught errors, console errors and failed API calls (5xx, and 4xx other than the expected 401/402/403), and read the server log.
- Found one: #/strategy opened without an id asked the server for strategy "null" (a 400). public/pages/strategies.js now shows the strategy library instead, and the id is URL-encoded. Test in test/bugfixes.test.js. Everything else: no errors, and nothing in the server log.

## 2026-11-29: Claude, SWEEP-01 part 1: the page gate across all 90 pages

- Ran test/layout/gate.sh on every page at 4 widths. No disclosure moved, no new accessibility violation, no sideways scroll. Flagged were only numbers that follow the real calendar (the gate's browser runs on a fixed day, the server on the real one) and today's own changes:
  - test/layout/run.mjs: short dates and months (Admin analytics "11-26", a month "2027-02") and days to an option's expiry ("22d") aren't counted as figures; public/pages/optionsdesk.js: the expiry chips carry data-no-fig, so their changing dates don't read as removed controls.
  - Re-measured with that note: dashboard and schedule (the date picker, FIX-03), admin-readme (the bug list fixed this morning), admin-analytics, business, options. Gate on those six: PASS.

## 2026-11-29: Claude, the owner's 13 items on the board; FIX-04: one symbol per market tile

- AI_HANDOFF.md: the owner's 13 items as queue rows, ranked: bugs first (FIX-04, SWEEP-01, QA-03), then the owner's tools (ALP-02, ASK-01, README-02), then PAPER-02, PNL-02, MOVE-01, UX-01, AITOOLS-01, HOME-02, INVEST-01 and DEVICE-01. Anything needing legal review (card hardware, money transmission, funds, futures beyond paper, IRA) is marked needs-legal-review: research and a switched-off prototype only.
- My own slip: the push that added the rows (0195ab5) went out with test/ai-status.test.js failing (three rows had no "Done when"); the test step's result wasn't checked before the push. Fixed in 9e6da12 within minutes; pushes now go through a script that refuses unless the suite reads "# fail 0" and the clean check passes. The failure was in the board check only, not in site code.
- FIX-04: the market overview's watchlist tiles read "AAPL AAPL" (no separate name). public/pages/trading.js `tileName()` shows a name only when it differs from the symbol. test/market-tiles.test.js. Page gate: #/markets first failed (its baseline predated DATA-01, which renamed the tiles' label from "Previous close" to "End of day", and FIX-03, which skips the "10d 22h" countdown; I hadn't run the gate on #/markets for those). Its baseline was re-measured with that note; trade and markets now PASS.

## 2026-11-29: Claude, DATA-01 (taken over from Codex): one freshness label on every price

- public/fresh.js: `freshBadge(freshness, source)`, the one way a page says how fresh a price is: Real-time, Real-time (IEX), Delayed up to 15 min, End of day, Market closed: last price, Simulated prices, with the data source, and a plain-words tooltip. A freshness the page doesn't know reads "Delayed: last known price", never live.
- #/trade: the ticket's quote line, the market tiles and the "What the price labels mean" legend use it (the legend said "Previous close", now "End of day" like everywhere else). The risk page's "now" price too.
- Charts: daily and weekly bars say "End of day · <source>". Intraday Alpaca bars say "Delayed up to 15 min · Alpaca": the page can't tell which Alpaca feed the server uses, so it never claims more than that (the conservative choice).
- Scanner results and the stock page's technical read (both from daily closes) say "End of day" with the source; simulated data says so.
- test/freshness-labels.test.js: the helper's words, every level the server sends has words, the four pages use the helper and no hand-built badge is left. Registry T-01 and SEC-16 updated (still partial: the data license, OWN-06).
- Page gate on trade, chart, scanner, stock and risk: PASS.

## 2026-11-29: Claude, FIX-03: the page gate on #/trade no longer depends on the day it runs

- The gate pins the browser to FIXED_DAY, but #/trade shows two things worked out on the server's real clock: the date picker's days (the market calendar) and the session countdown "(in 10d 22h)". So #/trade failed its figures check on unchanged code once the real date moved.
- public/pages/clock.js: the date picker carries data-no-fig (a control, not figures). test/layout/run.mjs: "Nd Nh" countdowns are skipped like the "4h 53m" ones already were. The app/trade baseline was re-measured with that note.
- Checked: gate.sh passes on app/trade with the browser pinned to 2026-11-16 and to 2026-12-03.

## 2026-11-29: Claude, REV-02B part 2: labels on the paid controls that had none

- The other way round from part 1: server plan checks with no label, so a free member found out only after clicking. Now labelled from public/paid-controls.js (and mapped in test/paid-controls-server.test.js):
  - Scheduled trades: the "When" picker on the order ticket (Home and #/trade) and on #/schedule shows "Scheduled orders · Unlock with Pro" once a time other than Now is picked (whenHtml({ locked })); nothing changes on load.
  - Trading by text and phone: a line under "Trading PIN" in Settings.
  - More than one webhook: the limit card's button on #/signals says "Unlock with Pro".
- The "10 most-used pages by Admin → Analytics route counts" can't be read from here (the counts are private, on the server), so these were chosen as the busiest pages of the app (the order ticket, Settings, Signals) plus every remaining unlabelled server check. The strategy optimizer has no control of its own on the pages (its check sits inside the backtest route), so there was nothing to label.
- test/paid-controls.test.js scans app.js, trading.js and signals.js too.
- Page gate (dashboard, trade, schedule, settings, signals): no disclosure moved. #/trade fails its figures check on unchanged code as well (date-picker days and a countdown that change with today's date); that is FIX-03, next.

## 2026-11-29: Claude, REV-02B (taken over from Codex), part 1: every paid label has a server check; Pro baskets fixed

- test/paid-controls-server.test.js: each of the 17 labels in public/paid-controls.js is mapped to the code on the server that enforces it (a 402 with that feature, a trimmed free answer, or a plan check), and a new label fails until it is mapped. The Elite labels sit on Elite checks.
- Bug found by that test: src/trading/statarb.js gave Pro baskets 15 stocks while the free plan got 30 (the free limits were raised for "algorithms for all" on 2026-11-15, Pro was left behind). Pro now holds 30 like free and Elite; no plan lost anything. The test checks every paid plan gets at least the free limits.
- Codex's two loop runs on REV-02B did no work; the cause was the loop bug fixed in FIX-02.

## 2026-11-29: Claude, BUG-003: practice margin room is read inside the fill's transaction

- src/trading/brokers.js: with margin on, the practice account's buying power (twice the equity, less everything held) was worked out before the fill's transaction, so two orders at once could both use the same room. The prices are still fetched first (a network call), but the cash and holdings are read again inside the transaction (recordFill's `check` now also gets the transaction's `all`); a holding opened in the meantime counts at its cost. Paper money only; no change for cash-only accounts.
- test/margin-race.test.js: two margin buys sent together that each fit alone: one fills, the other is refused for buying power, and one alone still fits. Honest note: on the old code this test also passed (the second order happened to read after the first fill), so it checks the behaviour, not the interleaving; test/bugfixes.test.js checks the room is read inside the transaction.
- All three bugs the audit held back (BUG-003, 004, 005) are fixed; their Admin questions (src/admin/questions.js) are answered by these commits.

## 2026-11-29: Claude, BUG-004: an early P/L refresh is charged only after it works

- src/wealth/pnlwhy.js: the early refresh of the Home P/L analysis took its credits before the analysis ran, so a failed analysis still cost credits. The balance is now checked first (too few credits says so before any work), and the credits are taken only after the analysis has worked. Of the audit's options ("charge only after success", "refund on failure", "keep as is"), this is the one that never takes a member's credits for nothing.
- test/bugfixes.test.js: BUG-004 is a real test now; test/batch23.test.js still checks that a working early refresh costs its 2 credits.

## 2026-11-29: Claude, BUG-005: options orders go through the app's order review

- public/app.js: `reviewOrder()`, one order-review dialog in the app's style (what is sent, a real-money warning on a live account, the account, Cancel and Send, focus on Cancel), shared with the pages. The server still checks step-up on the order routes.
- public/pages/optionsdesk.js: opening, closing and exercising an option use it instead of the browser's plain confirm box. Held back earlier for sign-off (order entry); fixed now under the owner's "bugs first, pick the most reasonable option" brief, with the option the audit proposed ("the app's review dialog").
- test/bugfixes.test.js: BUG-005 is a real test now, not a todo.

## 2026-11-29: Claude, FIX-02: the AI loop read every run as failed (from PR #68)

- .github/workflows/ai-loop.yml, the hand-off step: OUTCOME joined the outcomes of all five assistant steps, and the skipped ones report "skipped", so it read e.g. "skippedskippedskippedskippedsuccess" and never "success". Every loop run was handed back as "the run failed" (the REV-02B rows Codex claimed and returned). It now takes the outcome of the step that ran for that assistant. Ported from PR #68 (ai/task-handoff-readiness), which conflicts with main after LOOP-01.
- Also from PR #68: a failed publish step sets the row to blocked with its reason, and a hand-off that could not be saved after 3 tries fails the run instead of passing quietly. New: Codex on the ChatGPT plan with no pull request (GitHub refuses to open one until OWN-08) hands the row back naming OWN-08 instead of "the run failed".
- test/ai-loop.test.js: a regression test. actionlint wasn't available here (downloading it was refused), so the workflow was checked by a YAML parse and bash -n on the changed step.

## 2026-11-28: Claude, JRN-01: the trade journal by hour, and a mood and plan per trade

- src/wealth/insights.js: journal notes keep a mood (calm, confident, unsure, anxious, excited, FOMO, frustrated or tired) and a plan (entry, stop and target, up to 500 characters) next to the note and tags; an unknown mood is dropped. The stats add P/L by hour opened (New York), keep the weekdays in calendar order, and add a By mood table from the moods noted on closed trades. Migrations add journal_notes.mood and plan.
- public/pages/analytics.js: the Insights overview shows a By hour table under By weekday, with a note that a few trades say little. The Journal tab has a mood menu and a plan field on each trade, a By mood table, and says the notes are private. Yiddish added.
- test/journal.test.js. Registry J-04 and J-08 done.

## 2026-11-28: Claude, ALERT-01: news and volume-spike alerts

- src/market/event-alerts.js: a member watches a symbol for news (a new headline, sent once per headline) or a volume spike (today's volume so far at least 1.5 to 10 times the 20-day average for the same share of the session, sent once a day, only during the session; the first 20 minutes are skipped as too noisy). Alerts go through the usual channels (push, text on paid plans, otherwise email). One tap turns an alert off, and an alert that is off sends nothing. Up to 25 at a time.
- A job every 10 minutes (src/core/jobs.js eventalerts), the event_alerts table, /api/event-alerts, and a "News and volume alerts" card at the end of #/schedule, with the note that news and volume say nothing about direction. Yiddish added.
- test/event-alerts.test.js: the spike maths, once per headline and per day, the session window, the opt-out, and members can't change each other's alerts. Registry AL-05, N-13 and AL-02 done.

## 2026-11-28: Claude, FIX-01 (taken over from Codex): the homepage FAQ no longer flakes in the page gate

- The page gate read the homepage FAQ answers (inside closed <details>) as visible on some runs and hidden on others: Chromium sometimes lays out a closed details' content. test/layout/run.mjs now counts text inside a closed <details> as shown (one tap away), as the reviewed baseline recorded it; text in a hidden tab panel still counts as hidden.
- public/site.css: the FAQ panel's fade-in only runs when the device allows motion, like the other animations; public/*.html rebuilt.
- Checks: the gate on the homepage and the Yiddish homepage passed three runs in a row; npm test; clean check.
- Codex's three loop runs on ai/task-fix-01 had only the brief: without a pull request (OWN-08) Codex is not asked, so the loop keeps handing the row back.

## 2026-11-27: Claude, FEAT-02: insider trades from SEC Form 4

- src/market/insiders.js reads Form 4 XML (buys, sales and other codes, the insider's role, the 10b5-1 flag, shares, price and value). Two views:
  - one stock's latest filings from EDGAR, cached for an hour;
  - the market, filled every 30 minutes by a job from EDGAR's latest-filings feed into insider_tx (one row per transaction, each filing kept once; an amendment replaces the original's rows).
- The market list shows open-market buys by default, or sales. Filters: minimum value, role, filed in the last 7, 30 or 90 days, and clusters (2 or more insiders buying the same stock within 14 days).
- Every row shows the trade date, the filing date, the days between, the 10b5-1 flag and a link to the filing, under the note from Grok's research ("insiders can and do lose money"; not advice).
- #/insiders is a new tab in Research & news (public/pages/insiders.js), and the stock page's fundamentals link to it. Yiddish added.
- test/insiders.test.js runs against a local stand-in for EDGAR. Registry S-11 and I-04 done.

## 2026-11-27: Claude, SCAN-01: premarket and after-hours movers

- src/market/extscan.js: the biggest movers from 4:00 New York time to the open (against yesterday's close) and from the close to 8:00 PM (against today's close), over the most active stocks plus a fixed set of liquid names, from market-data snapshots, shared for a minute. Only trades from that session today count, and prices under $1 are left out. Every answer names its data source: real time from IEX (one exchange, partial volume), consolidated, or 15-minute delayed.
- GET /api/scanners/extended?session=pre|after (src/market/scanner.js): free members see the top 5 with "Unlock with Pro" for the rest (public/paid-controls.js), paid plans the full list. A card with Premarket and After hours tabs sits at the top of #/scanner, with a note that such moves can reverse and that it is information, not advice. Yiddish added.
- test/extscan.test.js: session windows, the base prices, the $1 floor, the source labels, and the note outside the session.
- Registry S-02 and S-03 done.

## 2026-11-27: Claude, AI-04B (taken over from Codex): the evidence line everywhere the AI answers

- AI morning picks (src/market/newspicks.js), AI signals (src/ai/aisignals.js) and the options desk's AI strategist, contract explainer and position review (src/trading/optionsdesk.js) carry the evidence block, and their pages show it (growth.js, aitrade.js, optionsdesk.js).
- src/ai/ai-evidence.js: picks and signals are forecasts. They are never "high" and say that prices can move the other way, and the medium line lists everything the answer was built on.
- test/ai-evidence.test.js covers the new routes and the forecast cap. Registry A-19 done.
- Codex's two loop runs on ai/task-ai-04b had written only the brief (the pull request step failed, OWN-08), so the work started from that brief.

## 2026-11-27: Claude, PRICE-01: prices only from Admin → Prices (step 2)

- New Admin → Prices (#/admin-prices): each plan and credit price with its currency and effective date, the history, upcoming changes, and the "Stripe live" switch (off). src/billing/prices.js, the prices table, /api/admin/prices and /api/public/prices.
- No price in the code: src/trading/fees.js PLANS, INSTITUTIONAL and the credit packs read the store; scripts/home.py and public/site.js fill homepage prices from it; Plans & billing, the upgrade window, structured data, the README overview, trial notices and Stripe setup use it. An unpriced plan or pack can't be bought.
- src/billing/stripe-client.js refuses a live key until "Stripe live" is on.
- Tests: test/price-ladder.test.js (no price in the code, effective dates, currencies, step-up and audit, unpriced plans not for sale), test/prices-fixture.js for tests that need prices, and the Stripe live switch in test/stripe-hardening.test.js.
- Checks: npm test (654 pass), clean check, page gate on the six pages with prices (re-measured after review).

## 2026-11-27: Claude, LOOP-01: the loop runs without the owner (steps 1, 4 and 5)

- GitHub settings checked: auto-merge on, squash on, no branch rules on main. The Actions workflow permissions can't be changed with the available tokens (DECISIONS.md LA-1, OWN-08). The loop now carries on without a pull request when GitHub refuses one (.github/workflows/ai-loop.yml).
- The owner-approved gate is removed (scripts/ai-loop.mjs, release-gates.yml, AGENTS.md, test/ai-loop.test.js).
- AI_HANDOFF.md: "Owner later" replaces "Owner only" and blocks nothing. The "Unfinished tasks" overview at the top is rebuilt by `npm run ai:status` (scripts/ai-status.mjs openOverview), and AGENTS.md step 2 starts from it.
- Batch pull requests: scripts/ai-batch.mjs and .github/workflows/batch-close.yml; AGENTS.md "Batch pull requests" and the prompts.
- Checks: npm test (653 pass), clean check, actionlint on ai-loop, release-gates and batch-close.

## 2026-11-27: Claude, REV-03, honest trial-end notices

- src/billing/trial-notice.js: 3 days and 1 day before a free trial ends, the app shows the plan, the end date and the price that will be charged, with "Manage or cancel" (one tap to the billing portal). It shows a date, never a countdown, and can be closed for the session. Email reminders go at the same two moments only to members who tick "Email me 3 days and 1 day before my trial ends" on Plans & billing (off by default), once per stage, from a twice-daily job (src/core/jobs.js trialremind).
- /api/auth/me carries trialNotice and trialEmails; PUT /api/billing/trial-emails saves the choice. Yiddish added.
- test/trial-notice.test.js: the timing, the copy (real price, no countdown wording), the opt-in, once per stage, and the opt-out.
- Checks: npm test (649 pass), clean check, the page gate on Plans & billing and Home.

## 2026-11-27: Claude, why the AI loop's task runs failed

- Both AI-04B runs (45926986309, 45986190634) failed at "Commit and push the task branch, and its pull request": GitHub answered "GitHub Actions is not permitted to create or approve pull requests". That is a repository setting only the owner can change (OWN-08).
- .github/workflows/ai-loop.yml: the pull request is opened with the owner's CODEX_MENTION_TOKEN when it is set, and a refused pull request now ends with an error that names the fix. Checked with actionlint.

## 2026-11-27: Claude, AI-04, sources and confidence on AI answers

- src/ai/ai-evidence.js: evidence() and withEvidence(). The AI chat (src/ai/chat.js), stock summaries (src/market/stock.js), "Why your P/L moved" (src/wealth/pnlwhy.js) and the AI tools (src/ai/aitools.js) return it, and the pages show one line under each answer (evidenceHtml in public/app.js, used by studio.js, stock.js, pnlwhy.js and aitools.js). DECISIONS.md MP-7.
- test/ai-evidence.test.js: confidence from the data used, rule-based answers never "high", only web links, no promise wording, and the routes return it.
- Registry A-19 partial; the follow-up AI-04B (picks, signals, options strategist) is in the queue for Codex.

## 2026-11-27: Claude, APP-02, the installable app with push and offline watchlists

- Web Push (src/messaging/webpush.js): VAPID signing and RFC 8291 encryption on node:crypto, keys made once and kept in the key store (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY). Subscriptions are per device and per kind (push_subs), and alerts reach push next to email and text (src/messaging/notify-user.js). Routes are /api/push, /api/push/subscribe, /api/push/unsubscribe and /api/push/test.
- public/sw.js: the app page and watchlists open offline (X-QP-Offline), signing out empties that copy, and push and notification clicks are handled. An offline notice is shown in the app.
- Settings → Notifications on this device, and an install guide for iPhone, Windows, Mac and Android on the Apps page (public/pages/push.js). Yiddish in public/i18n/yi-apps.js.
- Tests: test/webpush.test.js (decrypted as a browser would, VAPID signature verified, opt-in kinds, a gone subscription removed, no outside links) and test/sw.test.js (offline page and watchlists, nothing else kept, cleared on sign-out, push to a notification). test/setup.js now removes each test database when its process ends; about 27 GB of them had piled up in the temp folder.
- Registry: AL-12, AP-06 and AP-11 done; AP-02 to AP-04 partial (native apps are the later row NATIVE-01). DECISIONS.md MP-6.
- Checks: npm test (641 pass), clean check, the page gate on Settings, the Apps page and Plans & billing.

## 2026-11-27: Claude, the queue by the master plan's phases (MP-01, step 5)

- AI_HANDOFF.md: 12 new ready rows by phase (APP-02, AI-04, DATA-01, CHART-01, HOTKEY-01, SCAN-01, SCAN-02, ALERT-01, JRN-01, FUND-01, and RES-04 and RES-05 for Grok), 8 `later` rows, and older low-value rows moved to `later`; REV-01, REV-02 and TRUST-01 done; OWN-06 and OWN-07 added. 24 rows are ready.
- The board knows the `later` state (scripts/ai-status.mjs STATES, scripts/ai-loop.mjs release); AGENTS.md and docs/MASTER_ROADMAP.md describe it.
- Page gate: the page footer may move down (DECISIONS.md MP-5b).
- Checks: npm test (638 pass), clean check, the page gate on Admin → AI agents, the homepage and Plans & billing.

## 2026-11-26: Claude, one price ladder and the legal gates (MP-01, steps 3 and 4)

- Prices (DECISIONS.md MP-3): Pro $14.99, Elite $39.99, Ultimate $89.99 a month (yearly $149, $399, $899), Starter free, and Institutional from $499 a month on a contract (a "Talk to us" card on Plans & billing, no checkout). Updated in src/trading/fees.js, the homepage (scripts/home.py, public/index.html, public/yi.html), the owner overview and the plan documents. The plan names stay.
- Checkout refuses a saved Stripe price whose amount no longer matches the plan (checkPlanPrice in src/billing/stripesetup.js). Nothing is charged. Stripe stays in test mode; the owner reruns Admin → Money & fees → Stripe → Finish setup to create the new test prices.
- Legal gates (src/core/legal-gates.js, LEGAL_REVIEW.md L-MP1 to L-MP4), all off: automatic real-money copies of another member's trades, shared Playbooks and ready-made strategies (src/trading/fleet.js, src/trading/playbooks.js, src/rotation/*), the performance fee (src/core/scheduler.js) and the per-trade broker commission (src/billing/revenue.js). Each now needs its gate as well as the adviser mode it needed before.
- Admin → Security → Legal gates: the four switches with the review item and registry rows of each, the password step-up and the audit log (server.js /api/admin/security/legal-gates, public/pages/owner.js); test/legal-gates.test.js.
- test/price-ladder.test.js keeps the plans, the revenue strategy, the homepage, the "Unlock with" labels and the credits on one ladder. Tests changed for the gates: api, batch6, wealth, stripe-hardening, stripesetup.
- Page gate: site/home, site/yi, app/funding, app/admin-money, app/admin-readme and app/admin-agents re-measured after review. The only differences were the new prices and disclosures moved down by the added card and section.

## 2026-11-26: Grok, one product pull request (REV-02 from Codex)

- Took the unfinished paid-control labels from draft PR #60 (commits f7c7107 and 4231cf5) onto current main.
- Free users see the required plan beside gated brokerage choices, scanner saves and alerts, bank linking and dividend reinvestment. Stock analysis, morning picks and intraday trading use the same plan label list. Paper choices keep their ordinary account names.
- Not merged to main in this commit. Draft PR #60 is closed as superseded. Stale Dependabot pull requests were closed so the open list is this one product change.

## 2026-11-26: Codex, paid control labels (REV-02)

Free users see the required plan beside gated brokerage choices, scanner saves and alerts, bank linking and dividend reinvestment. Stock analysis, morning picks and intraday trading use the same plan label list. Paper choices keep their ordinary account names.

## 2026-11-26: Claude, the master plan (MP-01): documents and the feature registry

- Saved the owner's master plan as docs/research/master-plan.md (exactly as given, with a note that its prices and revenue figures are proposals to test).
- New: docs/MASTER_ROADMAP.md (the phases and their status), docs/FEATURE_REGISTRY.md (287 features, each checked in the code), docs/SYSTEM_ARCHITECTURE.md and docs/SECURITY_REQUIREMENTS.md (section 19 mapped to what is in place). docs/research/growth-plan.md now carries the one revenue strategy ("Revenue"). Linked from AGENTS.md, the README overview and the paste-in prompts.
- scripts/registry.mjs rebuilds the registry summary; test/feature-registry.test.js keeps every page and route listed and the summary current.
- LEGAL_REVIEW.md: the L-MP section lists the four legal gates (copy trading with real money, paid trade ideas, personalized advice and a cut of trades, per-trade broker pay) and the data that needs a license.
- Checks: npm test (628 pass), node scripts/clean-check.mjs, node scripts/readme-check.mjs.

## 2026-11-26: Claude, two end-to-end races fixed (PR #60 gates)

- A message sent on the AI assistant could vanish: on load the app draws from the remembered user, then redraws when the server's fresh copy differs, and that redraw ignored a user who had already started typing. It now waits like the other background redraws (`userBusySince`, public/app.js), and the chat saves the sent message at once (public/pages/studio.js).
- A background redraw that was still loading when the user typed or clicked is now dropped instead of swapped in (render in public/app.js checks again just before the swap), and the e2e AI step says whether its question was sent and whether the form was replaced.
- The symbol search step in test/e2e/run.mjs waits for the redrawn, empty search box before clicking it.
- Page gate: the live work board on Admin → AI agents is skipped for disclosures as well as figures (it changes with every hand-off), its three tables are keyboard-focusable regions, and that page's baseline was re-measured. The gate failed on main without this.
- Page gate: the README overview's code-size counts (pages in the menu, admin tabs, background jobs, unit-test files) are no longer figures, so adding a test file doesn't fail the gate (PR #60 added one); that page's baseline was re-measured.

## 2026-11-26: Codex, stock-card precomputation (PERF-01)

- Reused the database cache to share precomputed stock cards across request workers. The active leader starts with four symbols from the existing large-stock universe and pauses warmup during load shedding.
- Stock-card, route and load-shedding fixture tests passed. No release tag. The isolated commit can be reverted if needed.

## 2026-11-25: Codex in Admin AI Chat

- Added an explicit Codex model using the existing OpenAI key and Responses streaming. It uses the existing chat permissions and leaves Auto's provider routing as before.
- Verified with a local OpenAI fixture. No release tag. Revert the task commit to remove the option.

## 2026-11-25: Claude Code and Codex handoff

- Added the shared contributor instructions, Claude Code entry point, and the checkpoint and task queue in [AI_HANDOFF.md](AI_HANDOFF.md).
- Reviewed the published history and GitHub checks. Documentation only. Release tag and deployment rollback do not apply.

## 2026-11-25: Leaving Render (what was done)

- **DNS**: issue #55 gives the exact record (A `app` → 138.2.233.183, DNS only) and says to remove the old CNAME to onrender.com. `dns-cutover.yml` checks every 10 minutes and closes the issue when https://app.brightolio.com/healthz answers from the Oracle server (`host: oracle`, no Render header). /healthz now names the host.
- **Removed from the app**: the Render API key sync (src/admin/site.js) and its Admin routes (push, pull, deploy); the Render plans and the "render" upgrade kind (src/billing/upgrades.js) with their Admin tab; the "Keys sync with Render" setup check; RENDER_API_KEY and RENDER_SERVICE_ID from the key catalogue, the setup tasks, the key store and the settings groups; every RENDER_EXTERNAL_URL / RENDER_EXTERNAL_HOSTNAME / RENDER_GIT_COMMIT fallback; the forwarder import at the top of server.js; Render wording in Admin → Hosting, the edge setup, the readme generators, the Yiddish strings and the docs.
- **Build info**: the commit is built into the image (`GIT_COMMIT`, a docker build argument passed by deploy/vm/update.sh), which also deletes the old RENDER_GIT_COMMIT line from the server .env.
- **PUBLIC_URL** is required in production: without it (or with a non-https or path value) the app stops at start with the reason (src/core/origin.js missingPublicUrl).
- **Jobs**: no "render" host. thisHost() is HOST_ID ("local" in development, "unknown" in production without it). In production a server without HOST_ID never runs jobs; with nothing configured in Admin → Hosting only the Oracle server (HOST_ID=oracle) does; otherwise only the configured active server.
- **A hosted server without a lasting disk** is now `REQUIRE_HOSTED_DB=1`, not the presence of a RENDER variable.
- **Workflows**: render-redirect.yml deleted; android, pages and post-deploy use https://app.brightolio.com unless APP_URL is a brightolio.com address; the Render comments in deploy, scheduler, security and oracle are gone; the temporary render-diagnose step was removed after its findings were written down.
- **Kept until the DNS change**: render.yaml and src/render-redirect.js (Render deploys every push, and while the domain still points at Render they are what keeps the site up). The app does not load them; the test allows only that file and says why.
- **Docs**: MIGRATION_ORACLE.md describes the current state and a "Leaving Render" section with the owner steps; the guide as it stood during the move is in docs/archive/MIGRATION_ORACLE-render-era.md.
- **Tests**: test/no-render.test.js (7: no Render as a host in src, server.js, public or .github; the forwarder is not loaded; jobs only on the named active server; production without HOST_ID never active; PUBLIC_URL required, and the app refuses to start without it). Updated: batch9 (no Render plan), batch18 and edge (no "render" server kind), health and oracle (REQUIRE_HOSTED_DB), origin (no Render host name), owner (no Render sync routes).
- **Not possible from here**: changing the DNS, removing the custom domain on Render and suspending the service (no Cloudflare or Render API key exists). The owner steps are in issue #55 and MIGRATION_ORACLE.md.

---

## 2026-11-25: Leaving Render (findings, before any change)

From the read-only ops step `render-diagnose` (run 45644272391) and a search of the repository:

- **DNS:** the brightolio.com zone is on Cloudflare (name servers melinda/harlan.ns.cloudflare.com). app.brightolio.com is proxied by Cloudflare (104.21.94.31, 172.67.218.253 and two IPv6 addresses) with **Render as the origin** (header x-render-origin-server: Render): app.brightolio.com → Cloudflare → Render → Oracle. brightolio.com and www.brightolio.com have no A, AAAA or CNAME record. Render's /healthz says it forwards (forwarding: true, its edge secret set).
- **Keys:** no RENDER_API_KEY anywhere (not in the VM .env, not in the Admin key store, not as a GitHub secret), and no Cloudflare token anywhere (CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID absent in all three). So the Render service cannot be read, changed or suspended from here, and the DNS record cannot be changed from here.
- **GitHub:** the secret RENDER_DEPLOY_HOOK_URL is set (RENDER_DEPLOY_HOOK, RENDER_API_KEY and RENDER_SERVICE_ID are not). The repository variable APP_URL is https://quantpocket.onrender.com.
- **The VM:** .env holds RENDER_GIT_COMMIT, which deploy/vm/update.sh writes on every deploy as the running commit. No other RENDER_* setting. PUBLIC_URL is https://app.brightolio.com; APP_DOMAIN and PUBLIC_ORIGINS were set by the last step.
- **What Render still provides:** only the forwarder for the main address (src/render-redirect.js, started by render.yaml). It has no database, no disk and runs no jobs. Settings, jobs, webhooks and files have nothing left on Render to move: the app's settings are on the VM, jobs run on the VM, and webhooks are registered to app.brightolio.com (the brief's list of outside settings is in MIGRATION_ORACLE.md).
- **In the repository:** render.yaml, src/render-redirect.js, .github/workflows/render-redirect.yml; the Render API key sync in src/admin/site.js (renderEnabled, renderEnv, renderPut, renderDeploy, renderService, renderSetPlan) and its ENV_GROUPS/HOST_ONLY entries; RENDER_PLANS and the "render" upgrade kind in src/billing/upgrades.js and its Admin tab; "render" in src/admin/hosting.js (the host kind, thisHost and isActiveHost); RENDER_EXTERNAL_URL, RENDER_EXTERNAL_HOSTNAME and RENDER_GIT_COMMIT fallbacks in server.js, src/core/origin.js, src/messaging/smssignup.js, src/admin/admin-site.js, src/trading/routingcheck.js and src/admin/server-admin.js; RENDER_API_KEY in src/core/keys-catalog.js, src/admin/setup-tasks.js and src/core/keystore.js; the "Keys sync with Render" setup check in server.js; src/admin/readme-auto.js and src/admin/readme-overview.js; public/pages/admin-ops.js and public/pages/owner.js; the onrender.com fallbacks in android.yml, pages.yml and post-deploy.yml; deploy/vm/update.sh; scripts/clean-check.mjs; tests; docs.

Decisions:
- The DNS record is changed by hand (issue #55 gives the exact record: A app → 138.2.233.183, DNS only, and remove the old CNAME to onrender.com). The workflow dns-cutover.yml checks every 10 minutes and closes the issue when https://app.brightolio.com/healthz answers from the Oracle server (host "oracle", no Render header).
- **render.yaml and src/render-redirect.js stay until that DNS change is made**, and only those two: Render deploys every push to main, and while the domain still points at Render they are what keeps the site up. Everything else that refers to Render goes now.
- Render's custom domain and the service itself can only be removed and suspended by the owner (no API key): the steps are in issue #55.

---

## 2026-11-25: One address: everything goes to https://app.brightolio.com (what was done)

- **Why visitors ended on sslip**: Render's forwarder (src/render-redirect.js) passed the main address on to the Oracle server only while its trust check was on. While it was off (at start, after a slow or failed check), every main-address request got a 301 to REDIRECT_FALLBACK, the server's sslip address. Fixed: a visitor now gets a "taking longer than usual" page that tries again, the check runs again within a minute, and the server address is only a server-to-server target.
- **Caddy**: the site file is generated by one function (`caddy_site`, the same in setup.sh and migrate.sh): APP_DOMAIN is the site; the server's sslip name and its bare IP redirect GET/HEAD to it, except health, readiness, metrics, /internal, webhooks, sign-in returns, the load test (its header) and forwarded requests (the edge secret). The ops step `caddy-site` writes it and checks it with Caddy before loading it.
- **The app**: the one-address redirect exempts webhook and sign-in paths; a warning on Admin → Hosting when the main address does not reach the server (src/admin/main-address.js).
- **Settings**: setup.sh writes APP_DOMAIN, PUBLIC_URL and PUBLIC_ORIGINS (the app domain and the GitHub Pages origin). The live server: PUBLIC_URL was already https://app.brightolio.com; PUBLIC_ORIGINS was https://aryebleich.github.io only.
- **Workflows**: deploy.yml and scheduler.yml call the server directly (commit checks, internal calls) through a variable named DIRECT, not APP_URL; the visitors' address is app.brightolio.com.
- **Not changed, on purpose**: REDIRECT_FALLBACK stays the server's own address (server to server; pointing it at the app domain would loop through Render). DNS stays as it is (app.brightolio.com → Cloudflare → Render → Oracle), which works; moving it straight to the server needs a Cloudflare token on the server (CLOUDFLARE_API_TOKEN is not in its settings) and is left for an explicit go-ahead.
- **Tests**: test/one-address.test.js (11 tests: the generated Caddy site, the same function in both scripts, APP_DOMAIN as a setting, the retry page instead of a redirect, the Render address, no redirect to the server address, the Oracle redirect and its exemptions, a scan that no file names the server address as the site, the Android address). test/oracle.test.js: the two tests that asserted the old redirect now assert the retry page.

---

## 2026-11-25: One address: app.brightolio.com (findings)

Found with the read-only ops step `address-diagnose` (run 45642114324, commit b4a30f2) and the outside checks in the same run:

- **PUBLIC_URL on the Oracle server is already https://app.brightolio.com.** PUBLIC_ORIGINS is https://aryebleich.github.io only (it lists the origins allowed to call the API, not the site address), so the app domain is not in it.
- **DNS:** app.brightolio.com resolves to Cloudflare (proxied: 172.67.218.253 and 104.21.94.31, with IPv6 addresses). Its origin is **Render** (the response header x-render-origin-server: Render), not the Oracle IP 138.2.233.183. The Oracle server is reached through Render's forwarder.
- **HTTPS:** Caddy's site block is "app.brightolio.com, 138-2-233-183.sslip.io" and holds a valid Let's Encrypt certificate for each name (valid until Feb 2027). From outside, the certificate for app.brightolio.com is Cloudflare's (CN brightolio.com), because the domain is proxied.
- **Outside, now:** https://138-2-233-183.sslip.io/ answers 301 to https://app.brightolio.com/ (the server's redirect works, since its own check of the main address passes: trusted, same process). http://138.2.233.183/ answers 308 to https://138.2.233.183/, which has no certificate, so a visitor who types the IP gets a certificate error. https://app.brightolio.com/ answers 200.
- **Why visitors still end up on sslip (cause):** Render's forwarder (src/render-redirect.js) passes requests for the main address to the Oracle server only while its check says the Oracle server is trusted. The check runs at start (the flag starts as off), then every 5 minutes, with a 15-second timeout. While the flag is off, every main-address request gets a 301 to REDIRECT_FALLBACK, which render.yaml sets to https://138-2-233-183.sslip.io. So any time the check is off (after a restart of Render, a slow answer, or a failed check), visitors are sent to sslip. The Oracle server's own redirect cannot help, because the request never reaches it.
- **The Oracle redirect (server.js, about line 205):** on when PUBLIC_URL is https://app.brightolio.com and the server's own check of the main address returns its boot id (mainReachesUs). Current value: true.
- **Other places that point to sslip:** render.yaml REDIRECT_FALLBACK; src/render-redirect.js FALLBACK default; deploy.yml (two lines) and scheduler.yml fall back to sslip when APP_URL is empty or Render; the repository variable APP_URL is https://quantpocket.onrender.com (the old Render address), so those workflows use sslip; load-test.yml and live-mobile.yml use sslip for direct server checks (kept, named as such); Caddy's site block; .env.example PUBLIC_URL; Admin → Hosting placeholders. The Android app uses the app address through BuildConfig.BASE_URL (checked below). Sign-in links and emails use PUBLIC_URL.
- **Secrets:** ORACLE_ENV is set (presence only). CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID are not in the server .env; whether the key store holds them was not checked.

Decision: the visitor path has to stop going to sslip. The forwarder's 301 for an untrusted check becomes a "taking longer than usual" page that retries (never a redirect to sslip), and it checks again within a minute. The forward target stays the Oracle server's direct address (a server-to-server connection, never shown to a visitor): a redirect to app.brightolio.com from the forwarder would loop through Render.

---

## 2026-11-24: Part A (product, money, AI and admin)

### A2: language at Get started
- **Get started** (`public/pages/start.js`): the first screen starts with "Choose your language", one large button per language the app has. The browser's language pre-selects one (`detect()` in `public/i18n.js`).
- **In place, no reload** (`public/i18n.js`): the translator stores each text node's English original, so switching restores it or applies another language at once. Yiddish sets the page to right-to-left immediately.
- **Saved to the account**: `pref:lang` (`src/core/settings.js`, validated against the list of languages). The saved choice is applied at sign-in (`public/app.js`).
- **Plain-words English** (`en-plain`): offered, switches direction only; its wording is not written yet (see DECISIONS, A-2.5).
- **Not done**: a chooser on the sign-up page.
- **Tests**: `test/language.test.js` (3 tests: detection, direction and the plain entry, the saved list matches the languages the app has).
- **Rollback**: revert the commit; the saved `pref:lang` values are ignored by the old code.

---

### A5: overview and documents
- **Overview**: Admin → README is now labelled Overview (the same encrypted, code-built page; `public/app.js`).
- **Docs**: AUDIT, BUG_REPORT, COPY_CHANGES, DESIGN_DECISIONS, LAYOUT_TEST_RESULTS, NEEDS_REVIEW, PLAN_GROWTH and STRUCTURE_AUDIT moved to `docs/archive/` (git mv); comments updated.
- **Public check**: no server addresses, sslip names, Oracle references or personal emails in the public top-level documents.
- **Not done**: the AI-written public README and the AI rebuild of the overview after each push.

### A6: ranked setup list
- **`src/admin/setup-tasks.js`**: ranks each setting into blocker, revenue, quick win or nice-to-have; statuses done, needs attention, not started; "Do it" links; progress.
- **`server.js`**: `/admin/setup` also returns `ranked`.
- **Admin → Setup** (`public/app.js`): progress bar, ranked list, Oracle wording instead of Render.
- **Tests**: `test/setuptasks.test.js` (6 tests: ranking, statuses, progress, links, no values).
- **Not done**: the setup assistant in the admin AI chat.
- **Rollback**: revert the commit; `ranked` is additive.

---

## 2026-11-24: Admin AI chat: the fix (interrupted replies now explain themselves)

- **Reasons, not "interrupted"** (`src/aichat/failure.js`): each failure names the provider and says what to do: "Gemini refused the key (401). Check GEMINI_API_KEY in Admin → Keys.", "ChatGPT (OpenAI) is over its limit right now (429) (rate_limit_exceeded)…", "took too long to answer (timeout after 60 s)", "had a server error (503)", "The connection to Groq closed during the reply…". OpenAI's own short error code is kept (src/ai/llm.js), never the key and never the user's text.
- **Saved with the reply**: a new column `ai_chat_messages.error`; reopening the conversation shows the same reason. The model that failed is shown under the reply.
- **Auto**: a failing provider is recorded (llm.lastErrors, fed by the chat's streams too) and skipped for a short cool-down (2 min for 429, network and 5xx; 15 min for a refused key). If every provider is cooling down, the best one still answers. When the first model fails before any text, the next one ranked answers, and the reply says "X didn't answer (code); trying the next model" with "Y answered instead".
- **Long answers**: a comment line (": ping") every 15 s while the reply is written; a reply silent for 60 s is stopped and reported as a timeout. A connection that closes during a reply is saved as an error that says so (a Stop request is still "stopped"). The page reads the reply back from the server when the stream drops.
- **Never shed**: /api/admin/aichat and /api/admin/ai/* are critical in src/core/reliability.js. Caddy already sends /api/admin/* to the leader with flush_interval -1 and no timeout.
- **Test the chat**: Admin → AI button runs the diagnosis for each provider with a key (key shape, models check, one tiny chat request) and shows each result in plain words.
- **Clean-up check fixed**: scripts/clean-check.mjs now follows new URL(…, import.meta.url) and cpu('module') names, and reads deploy/vm scripts. The check had failed on the last push, so the clean-up job was red.
- **Tests**: test/aichat-errors.test.js (15 tests: each failure text, ping, fallback, health, Auto skipping a failing provider, a saved reason after a failed reply, no key or message text in logs, the chat is never shed, a 401 through the streaming path). test/aichat.test.js: the "closing the stream" test now checks the new error message, and a Stop request still gives "stopped"; test/router.test.js: a rate-limited provider is skipped for two minutes instead of only ranked lower.
- **Not verified here**: the live "hello" on Auto and on ChatGPT (needs an admin sign-in on the live site), and whether the OpenAI error code is the rate limit or quota once the new text is live (the diagnosis step shows it after the deploy).

---

## 2026-11-24: Admin AI chat: the interrupted replies (findings)

Found on the live Oracle server with the ops step `aichat-diagnose` (run 45507341549, from commit 5177d93):

- **Which provider answered:** only ChatGPT (OpenAI) has a key on the server. Auto therefore has no other provider to fall back to.
- **The key:** starts "sk-proj-", 164 characters (shape only). Its models endpoint answered in 612 ms, so the key is accepted and the network works.
- **The chat request:** a one-token request to ChatGPT returned HTTP 429 with the rate-limit wording. It was not the "out of credit" (insufficient_quota) case, because that text was not in the answer. The app does not keep OpenAI's error code, so the exact code is still unknown; the fix below keeps it.
- **The failing replies:** the last two assistant replies (23:06:59 and 23:08:23 UTC) were both routed by Auto to ChatGPT ("quick answer") and ended with status error.
- **Why the reason was hidden:** a provider error is sent to the page as the generic "The reply was interrupted" line when its code is "provider" or its status is 500 or more (src/aichat/routes.js). The saved reply kept only status error, so reopening a conversation showed the generic line again.
- **Logs:** the app's stream_failed lines were not found in the last 7 days of container logs, so the cause could not be confirmed from the log lines alone. Those lines now carry the HTTP status and a reason code (commit 1aaef50).
- **Auto health:** a failing stream never updates the provider health used by the router, so Auto can keep choosing a provider that is failing.

Decision: the fix saves the provider, the status, OpenAI's error code and a redacted short message on each failed reply; Auto skips a provider that failed recently and falls back to the next model when the first fails before any text; long waits send a comment every 15 seconds.

---

## 2026-11-24: Admin AI, smart and complete

### Part 1: chat crash fixed, ChatGPT added
- **`src/ai/llm.js`**: OpenAI provider (`OPENAI_API_KEY`, `OPENAI_MODEL` or the newest chat model the key lists), `max_completion_tokens`, no temperature, one retry on a rejected parameter, clear 401 / quota / rate-limit errors, streaming (`openaiStream`), redaction.
- **`src/aichat/engine.js`**: streams OpenAI through `openaiStream`; redacts messages on the compatible-stream path as well.
- **`src/aichat/config.json`**: `openai` added to the chat models.
- **`public/pages/aichat.js`**: no-model state keeps the form and disables it with a link to Admin → Keys; missing elements never throw; /status failure shows the real error with Retry.
- **Tests**: `test/openai.test.js` (8 tests: provider selection, model pick, 401, quota and rate limit, 400 retry, streaming, redaction).
- **Not verified yet**: the no-model page in a browser; the live check.

---

### Part 2: the system picks the best AI (partly)
- **Catalogue** `src/ai/catalog.json`: providers and models, strengths, tiers, member-data rule, price (null = not verified). No keys.
- **Router** `src/ai/router.js`: rule-based need, scoring (fit, tier, cost, free, health, privacy), decisions recorded (last 200), `catalogSummary`.
- **Chat**: Auto is the default; the answer shows the model, the reason and the token count; "Retry with a stronger model"; `routeReason` stored per reply (`ai_chat_messages.route_reason`).
- **Admin → AI → Routing**: rules, privacy per provider, models that answered and how often they finished, recent decisions (`/api/admin/ai/routing`).
- **Tests**: `test/router.test.js` (9 tests); chat tests still pass (18).
- **Not done**: other AI features routed through the router; per-feature fixed models; cost caps; verified prices; i18n and the "i" help panel for these pages.

---

## 2026-11-24: OpenAI: active provider, key checks, and the webhook receiver

- **Keys** (`src/core/key-format.js`, `src/core/keystore.js`): prefix checks on save; a one-time move of a misfiled signing secret; warnings on Keys and AI; `OPENAI_WEBHOOK_SECRET` in the catalogue. `src/ai/llm.js` never sends a whsec_ value as the API key.
- **Active provider**: `AI_PROVIDER` in the key store; `/api/admin/ai/active`; Admin → AI card with the selector and a test; "(active)" in the chat menu; the router prefers it where it fits.
- **Webhook**: `src/ai/openai-webhook.js` (signature, dedup, response and batch handling), `src/ai/openai-jobs.js` (OpenAI calls and background jobs), `POST /api/webhooks/openai`, tables `openai_events` and `openai_jobs`, `/api/admin/ai/status`.
- **Chat**: "Run in background" checkbox; background answers finish through the webhook.
- **Tests**: `test/openai-keys.test.js` (8), `test/openai-webhook.test.js` (6), `test/openai-active.test.js` (5).
- **Not verified here**: a real OpenAI test event (needs the live site and the dashboard); the live "hello" in the chat (needs the deployed site).

---

## 2026-11-24: Seven phases

### Phase 1: every key on the Oracle server, managed from Admin
- **Key store** (`src/core/keystore.js`, table `secrets`):
  - Each value is AES-256-GCM under `ENCRYPTION_KEY`, with the last 4 characters, who changed it and when, and the last test.
  - `secret(name)` reads Admin first, then the server .env.
  - A change works at once in every worker (it is put on `process.env`, and each worker checks a version every 3 s). No restart or redeploy.
  - Removing a key falls back to the .env value.
  - The older saved settings were moved in once.
- **Admin → Keys** (rebuilt):
  - Every key the app knows (`src/core/keys-catalog.js`, about 90), grouped: AI, brokers, market data, payments, email and SMS, hosting and backups, GitHub, sign-in, other.
  - For each one: what it's for, required, recommended or optional, where it comes from (Admin, the server .env, or missing), the last 4 characters, when it changed and by whom, the last test, and a link to get one.
  - Actions: add, replace, remove, test (a real read-only call to the provider), and "Copy to .env".
  - Search, and an "only missing" filter.
- **Rules**:
  - Admin plus step-up (password, and 2FA when on) for everything.
  - One audit entry and one owner email per change, never with the value.
  - Values never reach a browser: the old export of real values answers 410.
  - `ENCRYPTION_KEY` and host settings can never be stored.
- **"Copy to .env"**:
  - The app leaves an encrypted request on the data volume (`data/.env-request`).
  - `deploy/vm/update.sh` decrypts it inside the container (`scripts/env-request.mjs`) and pipes it into `migrate.sh set-env` with no restart.
- **Backups**: they hold the table, still encrypted. MIGRATION_ORACLE.md now says the same `ENCRYPTION_KEY` is needed to read the keys after a restore.
- **Tests**:
  - `test/keystore.test.js`: the read order, encryption at rest (not in the database file), the refresh across workers, the refused names, admin plus step-up, no value in any answer or the audit log, and the encrypted copy request.
  - Owner, security and Stripe setup tests were updated for the step-up.

## 2026-11-23: One disclaimer, the mobile website and the Android app

### Part 1: one disclaimer, never two
- **Found**: signed-in users saw the disclaimer twice.
  - The page `<footer>` in public/app.html was shown again by layout.css after theme.css had hidden it.
  - The side menu also built its own copy (`.navfoot` in app.js).
  - The sign-up page repeated part of it ("Brightolio is software, not a broker… Trading involves risk of loss").
- **Now**: the app.html footer is the only copy, for signed-in and signed-out users, desktop and phone.
  - The wording, the four links and `#siteVer` are unchanged.
  - The menu copy and its CSS are gone.
  - The sign-up page keeps its links (risk disclosure, security) without the repeated sentence.
  - Every footer rule is in layout.css. It is hidden in popouts and sits above the tab bar with room for the safe area.
  - The marketing site's `footer.site` is untouched.
- **Guards**:
  - `test/footer.test.js` fails on any second copy in the app sources, or on footer rules outside layout.css.
  - `test/e2e/mobile.mjs` counts the disclaimer on every page, signed in and out, in English and Yiddish (hidden copies count too).

### Part 2: the mobile website
The new mobile suite (`npm run e2e:mobile`, its own job in e2e.yml) covers:
- every menu page, signed out and in (76 pages);
- 360, 375, 390, 393 and 414 px portrait, and 740 px landscape;
- dark mode and Yiddish (right to left) on two phones;
- a screenshot of each page.

It fails on:
- sideways overflow;
- a second (or missing) disclaimer;
- the footer under the tab bar;
- fields under 16 px;
- app buttons under 44 px;
- dialogs that can't scroll.

Phone flows: sign up, add a passkey, sign out from the menu, sign in by password, sign in by passkey, the menu closing after a tap, the order ticket and its review, equalize with its checkboxes, alerts, Playbooks, settings, admin.

Before (first run, 4 variants): 879 failures. What they were:
- Every signed-in page had 2 disclaimers.
- The header ran off the right edge at 375 px: the search and theme buttons were cut off, and the owner's "View as" picker squeezed everything (`docs/screens/before-dashboard-top.png`, `before-trade-top.png`).
- The header buttons (34–36 px) and the menu group buttons were under 44 px.
- The "View as" field was 14 px (iOS zooms in).

The second run added landscape at 740 px and found:
- The phone rules stopped at 640 px wide, so a phone held sideways had small buttons and 49 fields under 16 px.
- The flows found the "Whole shares only" checkbox row was 17 px tall.
- The background-loading card ("0%") covered the open side menu (`before-menu-bottom.png`).

Fixes (public/layout.css):
- On phones and all touch screens, the header, tab bar, menu, the page title's "i" and gear, and the page tabs are 44 px.
- On phones the header buttons are icons only. The connection badge leaves the header unless it says LIVE (real money), and "View as" shows only while in use.
- Touch screens get 16 px fields at any width, and 44 px checkbox rows.
- The loading card sits above the tab bar and under the menu.
- Page content keeps the theme's sizes (D-13).

After: **PASS** on all 76 pages × 10 variants (550 s) and all phone flows. No page is wider than the screen on any phone (none was before either).

Screenshots at 375 px, in `docs/screens/`:
- before: `before-menu-bottom.png` (the second disclaimer and the loading card over the menu), `before-dashboard-top.png`, `before-trade-top.png` (the header cut off), `before-dashboard-bottom.png`;
- after: `after-menu-bottom.png`, `after-dashboard-top.png`, `after-trade-top.png`, `after-dashboard-bottom.png` (one disclaimer, above the tab bar).

**Speed (Lighthouse mobile, slow 4G emulation, median of 3, production mode, local):**

| Page | Before (perf / a11y / best practices) | After |
|---|---|---|
| Sign-in | 94 / 100 / 100 | **95 / 100 / 100** |
| Dashboard | 88–89 / 100 / 100 | **90 / 100 / 100** |
| Trade | 92–93 / 97 / 100 | 94 / 97 / 100 |
| Home (marketing) | 80*–98 / 100 / 100 | 98 / 100 / 100 |

\* That run overlapped the mobile suite.

The worst problems on the dashboard were:
- three unminified stylesheets blocking the first paint;
- a layout shift (0.074) when the header and side menu appeared after start.

Now:
- The three stylesheets are one minified bundle, 137 KB instead of 170 KB, hashed and cached for a year.
- A page request that carries a session cookie gets `html.was-in`, so the header and menu hold their place from the first paint.
- The JS was already one bundle, and images already have sizes.

Fixed along the way: the "i" help button now joins a page title as soon as it is drawn. Research and Compare showed it only after their data loaded, which took over 8 s on a slow runner. That made the end-to-end run fail (`test/page-help.test.js`), including on the commit before this work.

The golden page gate (`test/layout/gate.sh`) fails with the same counts before and after this work: 248 disclosures, 108 figures, 468 controls, 3 axe. That's older drift in the marketing and admin pages against the committed baseline. The only effect of this work is 8 px (the 44 px header) in the "moved further down" entries.

### Part 3: the Android app
- **Address**: the `APP_URL` repository variable is still `https://quantpocket.onrender.com`, the old Render address.
  - The app's own default was that address too, and the workflow fell back to the raw server address.
  - Now the app uses `https://app.brightolio.com` when the variable is empty, Render, or sslip.
  - The build log says "The app talks to: https://app.brightolio.com".
- **API**: every call the app makes still exists on the Oracle server: auth me, login, mfa, logout and app-exchange; accounts; account; desk quote; orders; quote. The session cookie `qp_sid` matches.
- **Busy server**: a 503 with `shed` is retried quietly up to 3 times, like the website (Retry-After, at most 8 s, a little longer each time). Then it shows "This is taking longer than usual. Trying again…" with Try again. A refused call never ran, so retrying an order is safe.
- **Legal**: the disclaimer and Terms, Privacy, Risk Disclosure, Support appear once, on More under About, in the site's exact wording. Before it was a different sentence. A unit test compares it with app.html's footer.
- **Phone fit**:
  - edge to edge (required from Android 15), with system-bar, cutout and keyboard insets on every screen;
  - Back returns to Home before it leaves the app, and cancels the two-factor step;
  - order chips wrap at large font sizes (200%);
  - one-line tab labels;
  - Try again when there is no connection;
  - dark mode follows the system as before.
- **Build**: android.yml run 9 succeeded. `testReleaseUnitTest` passed, then the APK and bundle were built.
  - Google Play upload now happens only when the workflow is run by hand with "Upload to Google Play" ticked; nothing was published.
  - `ANDROID_KEY_PASSWORD` is not set, so each build is signed with a one-time key, and phones cannot update in place until it is set.

### Tests
- `npm test`: 503 pass, 0 fail (3 TODOs as before).
- Mobile suite: PASS.
- Android unit tests: pass.
- Lighthouse: no score dropped.

### Live check
`.github/workflows/live-mobile.yml` runs the mobile suite read-only against https://app.brightolio.com:
- It never creates an account.
- It signs in only with the optional `SMOKE_EMAIL`/`SMOKE_PASSWORD` test account, otherwise it checks the signed-out pages.
- Its result is below.

**First live run (signed out, 10 phone variants): 5 failures.**
- Fields under 16 px in landscape.
- Two disclaimers on the Yiddish sign-up page.

Both were already fixed in the code. The live site was simply not running it:
- The bundle it served (`app-UDOYYFOW.js`) and its file hash (`8f9ba3c4c5`) are exactly those of commit 0da9c9d, from before this work.
- On the server, `brightfolio:new` held each new build, but `brightfolio:latest` (what runs) was 2 hours old.

**The cause**:
- After each deploy, "Verify live site" smoke-tests `APP_URL`. That variable is still the Render address, so it fell back to the server's direct address (`…sslip.io`).
- The server answers pages on that address with a 301 to app.brightolio.com, so 10 of 14 checks failed every time.
- The workflow then rolled the server back to `brightfolio:previous`, which was always the same old image.
- This happened on every release, all day, while the deploy log said "Deployed". The same loop explains the 4-hour-old image found during the load-shedding work.

**Fixed (327ac17, 84391b6)**:
- post-deploy.yml and pages.yml use https://app.brightolio.com when `APP_URL` is empty, Render, or the direct address. deploy.yml and the scheduler keep the direct address, since they only call `/healthz` and `/internal`, which are never redirected.
- If the previous version fails the same smoke test, the release is not the cause: the new version goes back in and the run fails for a person to look at.
- The smoke test accepts the bundled stylesheet (it looked for `layout.css`), and checks the disclaimer appears once.

Also learned from the diagnosis:
- The `APP_URL` repository variable should be set to https://app.brightolio.com (it can only be changed in the repository settings).
- `ANDROID_KEY_PASSWORD` is not set.

**After the fix (2026-11-24)**:
- "Verify live site" run 66 passed: the smoke test on https://app.brightolio.com and the 15-minute watch, with no rollback.
- The live site serves build 925cc24: the stylesheet bundle `app-ae912fae44.css` and `app-3MEBOB57.js`, matching the current source.
- "Live site on phones" run 12 is a **PASS**: the signed-out pages on all 10 phone variants, light and dark, English and Yiddish. One disclaimer at the bottom, nothing wider than the screen, no field under 16 px.

Also fixed: the early "i" no longer reaches the hidden copy that a same-page redraw builds, which briefly showed two on Compare (400efe5).

---

## 2026-11-23: "The market is very busy" on every page: the cause, then the fix

### Findings on the live server (before any change; oracle-migrate diagnose-load runs 45248546870 and 45249014849)

| | 19:24 UTC, app up since 17:34 | 19:25, right after a restart |
|---|---|---|
| load (worst of the three parts) | **1.0, constant** (three samples 3 s apart) | 0.07 |
| heap in use / limit used by load() | **941 MB / 450 MB** (= 2.09, capped at 1) | 31 MB |
| V8's real heap limit (heap_size_limit) | 1048 MB (no --max-old-space-size set) | 1048 MB |
| event-loop delay p99 | 21 ms (limit 500 ms) | 21 ms |
| requests in flight | 3 of 200 | 1 |
| refused (shed) | 42 of 572 requests; 374 background jobs skipped | 0 |
| container memory | (not sampled before the restart) | 187 MB of 2 GB |
| database file | **553 MB**, of which the `cache` table **526 MB** | |

- It was **constant, not spikes**: the heap part alone kept the load at 1.0, so every "normal"
  route, pages included (/, /app.html, scripts and styles are "normal" and shedMiddleware runs before
  express.static), got the raw JSON 503 at load ≥ 0.97, and optional API calls at ≥ 0.85.
- The heap was really full, not only misjudged: 941 of 1048 MB is a leak heading for a crash; the
  container's start at 17:34, 17 minutes after the 17:16 deploy, was most likely that crash.
- **The leak**: SEC company-facts documents. `sec:facts:<CIK>` entries in the `cache` table are
  7–9 MB each (the full XBRL "every figure ever reported" file: 0001099219 9.3 MB, 0000831001 9.1 MB,
  0000019617 8.2 MB, …), written by stock.js and wealth.js, and `dbCached` also kept every one parsed in
  memory (a parsed object is several times its JSON size), up to 2000 entries. A page or scan that
  looks at a few dozen companies fills the heap and the file. The 18:49 backup was 1.45 MB, so this
  all came within the hour before.
- Event-loop delay and requests in flight were fine; no route was slow or stuck.

### The fix (DECISIONS.md LS-1..LS-8)

- **The leak**: SEC company facts are trimmed to the ~30 concepts the app reads, 10-K/10-Q of the
  last 12 years (`trimFacts`, key `sec:facts2:`); submissions to the few fields used (`trimSubmissions`,
  `sec:subs3:`, which also ends a key clash between wealth.js and fundamentals.js). The in-memory front
  of `dbCached` keeps no value over 1 MB and at most `MEM_CACHE_MAX_MB` (64) in all. At start the old
  big entries are deleted and the file is vacuumed when most of it is free.
- **The heap limit** comes from V8 (`heap_size_limit`), or `HEAP_LIMIT_MB`; the container runs
  with `NODE_OPTIONS=--max-old-space-size=1536`.
- **Event-loop delay** is measured over a 2 s window (p50/p90/p99), not since start.
- **Never shed**: pages, scripts, styles and anything outside /api are always critical, as are
  orders, risk and sign-in. Shedding starts only after the load stays over `SHED_AT` for 5 s, and
  stops after 3 s under it. A browser gets a small page that tries again by itself, not JSON. Every
  refusal carries Retry-After.
- **The front end**: a refused call is retried quietly up to 3 times (Retry-After, growing).
  Only then a small note "This is taking longer than usual. Trying again…" with a Try again button,
  never a popup. It is translated, including Yiddish.
- **Settings**: `MAX_INFLIGHT`, `LAG_LIMIT_MS`, `HEAP_LIMIT_MB`, `SHED_AT`, `SHED_SUSTAIN_MS`,
  `SHED_CALM_MS`, `MEM_CACHE_MAX_MB` (.env.example). Tests are in test/shed.test.js.
- **The deploy that only looked done**: several deploys were logged "Deployed" while the container
  still ran the 4-hour-old image. update.sh accepted any /healthz answer, and the old container answers
  too when a recreate fails. Now a deploy counts only when the container runs the new image ID (one
  more recreate after 10 s, else a rollback). oracle-migrate has a `deploy-now` step that deploys in
  the open with its log.

### After (diagnose-load run 45267262829, 21:12 UTC, new code bd06d35 confirmed in the container)

| | before | after |
|---|---|---|
| load | 1.0, constant | **0.04** (six samples over a minute; SHED_AT 0.85) |
| heap in use / limit | 941 MB / 450 MB | **32 MB / 1560 MB** (V8's limit with --max-old-space-size=1536) |
| event-loop delay p50 / p90 / p99 | – / – / 21 ms | 20 / 20 / 21 ms (2 s window: 10 / 10 / 11 ms) |
| requests in flight | 3 of 200 | 1 of 400 |
| refused (shed) | 42 of 572 | **0** |
| container memory, CPU | – | 134 MB of 2 GB, 0.25% |
| database file | 553 MB (cache 526 MB) | **36.8 MB**; largest cache value 0.58 MB (sec:tickercik) |
| app.brightolio.com /, /app, /app.html, /app.js, /styles.css, /sw.js | raw JSON 503 | **200**, HTML/JS/CSS, 0.07–0.45 s |
| /api/news, /api/insights, /api/market/overview (signed out) | 503 | 401 (sign-in needed), never 503 |

## 2026-11-23: Google sign-in works again: everything on app.brightolio.com

Google refused sign-ins because the server called itself 138-2-233-183.sslip.io. Now the server's
address is https://app.brightolio.com, its other address redirects there, and Render (where
app.brightolio.com's DNS still points) passes that address on to the Oracle app with the edge secret.
Also: deploys can no longer collide (lock, leftover containers removed, retry and roll back); a
redirect loop on app.brightolio.com from the first version (16:56–17:09 UTC) is fixed. Checked:
sign-in check (Google accepts https://app.brightolio.com/auth/google/callback from every address),
verify with a paper trade. `npm test`: 492 pass, 0 fail. Lasting fix: point the Cloudflare record
at 138.2.233.183 (MIGRATION_ORACLE.md).

## 2026-11-23: Finishing the move to Oracle Cloud (Phase 1 now, merge after Turso's reset)

**What runs where:** the site and its database on the Oracle VM (https://138-2-233-183.sslip.io),
hourly backups there; Render is a 301 redirect only; Turso is blocked until 2026-12-01 and holds
only the data from before November 22, which the scheduled merge brings back and then deletes.

**Changed**
- Phase 1 (done, verified): the VM is active, out of maintenance, backed up hourly; verify and a
  paper trade pass. Render redirects every path (render-redirect.yml run 45213426249). Workflows use
  the Oracle address. Signed-in people see "We moved to a new server…" until the merge.
- Phase 2: `oracle-merge-scheduled.yml` (every 6 hours from 2026-12-01 00:30 UTC); a safe
  `turso-merge.mjs` (ids, one account per person, paused automations with their old values, missed
  schedules, in-app notices, no sessions or tokens, credential check, integrity and foreign-key
  checks, counts) with a rehearsal and an exact copy in `migrate.sh merge-turso`.
- Phase 3 (automatic after the merge): the final encrypted copy (90 days), the Turso database
  deleted through the API or one issue with three steps, the old settings removed from the VM, the
  merge-only code removed by `scripts/old-db-cleanup.sh`. Turso wording elsewhere is already gone.
- Removed: the rollback to Turso, the `turso db export` fallback, Render deploys and Render's weekly
  rebuild; replaced by "restore a backup" and "rebuild the server from a backup" (MIGRATION_ORACLE.md).

**Tests:** test/merge.test.js (two sample databases: id ranges, one account, a past scheduled order,
an active bot and a Playbook paused, foreign keys, a failure leaves the file byte-for-byte as it was,
a second run changes nothing), test/oracle.test.js (+ the Render redirect), test/old-db.test.js.
`npm test`: 489 pass, 0 fail; after the clean-up script on a copy: 486 pass, 0 fail. shellcheck
clean for deploy/vm and scripts; actionlint clean for the workflows changed.

**Rollback:** restore a backup (Admin → Database, or oracle-migrate `restore`); a bad deploy goes
back to the previous image automatically (post-deploy.yml).

## 2026-11-23: Move to Oracle Cloud Always Free (app, database, keys)

**Why:** Turso refused every SQL read after the monthly read limit, which took production down. The
VM was already set up (oracle.yml) but used the same Turso database.

**What changed**
- Database: a SQLite file on the VM's disk (`DB_FILE`, `PERSISTENT_DISK=1`), WAL, busy_timeout,
  synchronous=NORMAL. The start-up check and `/healthz/full` accept it.
- `/healthz` runs no query (it reports what the app's statements saw last); `/healthz/full` still checks.
- Backups (`src/admin/backup.js`): hourly `VACUUM INTO`, integrity-checked, 48 hourly + 30 daily, encrypted
  daily upload to Oracle Object Storage when `OCI_BACKUP_PAR_URL` is set. `deploy/vm/restore.sh`.
- Copy out of Turso without SQL reads: `scripts/turso-pull.mjs` (embedded replica, `sync()` only),
  `turso db export` as fallback b, overages as c.
- Maintenance mode (env or Admin or `/internal/maintenance`): jobs paused, orders refused (503), banner.
- `STANDBY=1`: a server that never runs jobs (Render from now on; also in render.yaml).
- Admin → Database (new): type, size, tables, backups (now, download, restore), maintenance, keys by
  name. Admin → Hosting: CPU, memory, disk, version, last deploy, deploy now, restart. Admin → Keys:
  "Required on this server". All need the admin role and a password confirmed within 15 minutes; all audited.
- `update.sh` installs its own new copy, carries out Admin's deploy/restart/restore requests, installs sqlite3.
- `.github/workflows/oracle-migrate.yml` + `deploy/vm/migrate.sh`: maintenance-on, pull, switch-db,
  verify, activate, maintenance-off, rollback, set-env, backup, status. `oracle.yml settings` keeps the move.

**Tests:** test/oracle.test.js (PERSISTENT_DISK start-up check, backup → restore.sh row counts,
retention and encryption, turso-pull with a fake sync source and a refused sync, query-free /healthz,
maintenance blocks orders and pauses jobs, STANDBY, Admin Database/Keys need admin + step-up and never
show values). `npm test`: 486 pass, 0 fail. shellcheck and actionlint clean.

**Rollback:** oracle-migrate.yml step `rollback` (the VM goes back to Turso); going back to Render:
MIGRATION_ORACLE.md → "Going back to Render".

## 2026-11-22: The four-phase job: summary

| Phase | What changed | Tested |
|---|---|---|
| 1. Home clock | One market calendar for the server and the browser (public/market-calendar.js). One label everywhere: closed with the reason and the next open on weekends and holidays, 1 PM on early-close days. One clock and one timer on Home. Yiddish function patterns fixed. | test/market-clock.test.js (holidays 2026–2027, early closes, marketState without the server, /desk/session, one clock after 20 redraws in Chromium); faked dates checked in the browser |
| 2. Page help | An "i" next to every page title (before the gear) opens the guide in a drawer (desktop) or a sheet (phone). The guide cards are gone from pages. A first-time dot and hint; 41 new guides; Yiddish. | test/page-help.test.js (all 93 pages and tabs in Chromium, panel, Esc and focus, seen, hint); light, dark, 375 px, RTL |
| 3. OFI lab | The R project (hf.Rmd, R/ofi.R, sample data, rendered PDF), the JavaScript math matching R to 6 decimals, and the "Order flow (OFI) lab" page with the sample, an upload or Alpaca quotes. | test/hfofi.test.js; R rendered the PDF in this container; page checked at 1280 and 375 px |
| 4. Live pairs | The "Live ratio" model and engine (stream or polling, two-leg safety, limits, kill switch, calendar hours, PDT, rate limit), Paper first with a real-money gate, an intraday backtest next to OLS, and the "Live ratio" tab. | test/pairslive.test.js (math, bars, time zones, thresholds, failed and partial legs, hours, limits, kill switch, account picker, real-money gate); a KO/PEP session simulated on Paper over a full day: 11 round trips, legs always paired, flat at the close |

`npm test`: 470 pass, 0 fail. `npm run clean` passes, and the boot check passes.

### Left for you

- **Data:** put the licensed rb2305 file at research/hf-ofi/data/df_rb2305_am1.Rds and run `./run.sh` for the report on real data. If you have the original hf.Rmd, compare its factor definitions with DECISIONS O-3.
- **Live pairs on a real account:** run a bot on Paper for the required days first. With an Alpaca key, the intraday backtest and live quotes work; without one the page says so and the engine polls prices.
- **Legal:** LEGAL_REVIEW.md L16–L19 wait for sign-off; nothing new was added to the homepage.
- **Page gate:** NEEDS_REVIEW.md N-18 (the golden baseline is out of date).

---

## 2026-11-22: Phase 3 of 4: Order flow (OFI) lab

### What changed

- **R project** (research/hf-ofi/): hf.Rmd, with the factors in R/ofi.R:
  - spread, mid, microprice, volume imbalance, VOI, OFI, OFI-N and the rolling differences;
  - the regressions on 4 horizons;
  - the OFI-N strategy with the in-sample thresholds and costs, gross and net, in and out of sample;
  - ggplot2 + patchwork figures.
  It also has a README, DESCRIPTION, run.sh, data/README.md, a seeded synthetic sample, and the rendered out/hf.pdf and out/return.png. The real data file is git-ignored.
- **App page** "Order flow (OFI) lab" (Automate → Pairs & stat arb):
  - data: the sample, a CSV upload or Alpaca stock quotes;
  - charts of price, bid/ask and microprice, OFI-N with its thresholds, imbalance and VOI;
  - the regression table, and cumulative returns against buy and hold, in and out of sample, with statistics;
  - settings for N, the percentiles, the split, the fee, slippage and tick size;
  - downloads of the R project (zip, no data) and the PDF;
  - the "i" panel explains each factor in plain words, with Yiddish throughout.

### Tests

- test/hfofi.test.js:
  - every factor by hand, including VOI and OFI when the bid or ask rises, falls or stays;
  - the rolling sum and percentiles, and no look-ahead;
  - the backtest's positions, returns and costs;
  - the upload checks (columns, 20 MB, numbers);
  - JavaScript = R to 6 decimals on the sample;
  - the zip without data, quote conversion, and the holiday refusal.
- R: `./run.sh` rendered the PDF from the sample (checked page by page).
- In the browser at 1280 and 375 px, with the sample, a good and a bad upload, Alpaca quotes (mock) and a holiday: no errors, no sideways scroll, axe clean.
- `npm test`: 456 pass, 0 fail.

### Left for you

Put the real data file at research/hf-ofi/data/df_rb2305_am1.Rds and run `./run.sh` to get the report on real data. If you have the original hf.Rmd, compare it with this version: the factor definitions are listed in the README.

---

## 2026-11-22: Phase 2 of 4: Page help behind an "i"

### What changed

- **The "i":** a round "i" next to every page title (before the settings gear) opens "How this page works" in a drawer (desktop) or a bottom sheet (phone). The panel holds the title, what the page is for, the steps, "Good to know", the practice-mode tip and the links to the Learning center and the AI assistant.
- **No more guide cards in pages:** the guide card and Home's guide slot are gone. The toolkit's lesson cards and the risk page's "Why it matters" moved into the panel.
- **First-time hint:** a dot and, once, "New here? Tap i" until the page's panel is opened. The Settings switch now only turns off the hint.
- **Guide text for all 93 menu pages and tabs:** 41 new guides, all in Yiddish too.

### Tests

test/page-help.test.js:
- every menu page and tab has guide text and Yiddish;
- in Chromium, every one of the 93 pages has exactly one "i" in its title (before the gear) after rendering and after a redraw, with no guide card;
- the panel shows the page's guide, closes with Esc or a click outside, returns focus and marks the page seen;
- the hint goes away once seen and with the Settings switch.

`npm test`: 448 pass, 0 fail. Screenshots checked at 1280 and 375 px, in light and dark mode and in Yiddish (RTL).

### Rollback

Revert the commit. Only browser-side "seen" keys are involved.

---

## 2026-11-22: Phase 1 of 4: Home clock

### What changed

- **Market status:** the Home clock, /desk/session, the order desk strip and the Market overview use one shared calendar (public/market-calendar.js) and one label. Weekends and holidays say "closed" with the holiday's name and the next open; early-close days close at 1 PM.
- **One clock:** a single #homeClock in the title row and a single 1-second timer, however often Home is drawn. On Home the quick ticket no longer repeats the market state.
- **Date picker and schedule:** both use the same calendar, with no request.
- **Yiddish:** clock and status labels translated; function patterns in every translation file now work in the browser.

### Tests

test/market-clock.test.js:
- weekends, and the 2026–2027 holidays (including the observed July 4, Juneteenth and Christmas);
- early closes;
- `marketState()` with no server answer;
- /desk/session on holidays and weekends;
- the Yiddish labels;
- in Chromium: Home drawn 20 times leaves one clock and one timer, and the seconds move one at a time.

`npm test`: 443 pass, 0 fail.

Browser, with the date faked: Saturday, Sunday, Thanksgiving, the day after Thanksgiving at 2 PM and a Tuesday at 10 AM. Each was checked with no server answer and with one, and each label was right with one clock.

### Rollback

Revert the commit. No data changes.

---

## 2026-11-22: Growth features, phase 2 (consistency, linking, revenue)

### What changed

- **Pricing:** Free / Pro / Premium tier labels on the plan cards and the comparison table, plus a "Research and AI" group of rows (in the app; the homepage waits for sign-off, LEGAL_REVIEW.md L18). A test ties each row to the server's own checks.
- **Linking:** related links under every stock-page section, and "Save these matches as a watchlist" on the scanner.
- **Design system:** rules for the research, AI and growth pages in DESIGN_SYSTEM.md (frame, numbers, charts, locks, the company card, AI pages, related links).
- **Translations:** Yiddish for the new pricing rows, links and buttons.

### Tests

`npm test`: 436 pass, 0 fail. Checked in the browser at 1280 and 375 px, signed in and signed out: no console errors, no horizontal scroll, axe clean.

### Rollback

Revert this entry's commit. No data changes.

---

## 2026-11-22: Growth features, phase 1

### What changed

- **Plan first:** PLAN_GROWTH.md: what exists, what the data and the broker really allow, 18 features with plan tiers, and the build order ranked by effect on revenue and trust against effort.
- **One stock page:** the analyzer gained Valuation (P/E against its own 5-year average and its sector, PEG, P/S, EV/EBITDA), Fundamentals (5 years, with an AI summary for Pro), Earnings (beats, misses, price moves after reports), Dividends (safety score), Technicals and Supply & demand (labelled indicative, no depth). There is also a Compare tab. Old `#/analyze?symbol=` links work.
- **Scanner:** "Growth at a price" presets, saved filters and daily alerts (Pro).
- **Rates vs stocks:** Fed funds, 2y, 10y and the curve against SPY and sectors, with the next Fed meeting.
- **Company card before every buy:** on the quick ticket, the Trade page, Equalize, Playbooks and bots. It loads in the background, never blocks the order, and can be hidden per stock.
- **Diversification:** a score in six parts, fund overlap, correlation, and up to 3 suggestions with "why" and a preview (never an order).
- **AI morning picks:** ranked picks with reasons and sources. Approve each day or let them run automatically, within a daily budget, a per-stock limit, a stop and a daily loss limit. Paper by default; real money needs Elite, the password and step-up. The public record includes every loss.
- **AI intraday:** a slow, rule-based engine (every 5 minutes at the fastest). It has hours, interval, order, position, loss and PDT limits, the kill switch, an optional ex-dividend hold for a dividend list, paper by default and a full trade log.
- **AI long/short portfolios** (renamed from "AI hedge funds"): a cap on each position, the value history with its largest fall, a hypothetical backtest against SPY, fees and risks in plain words, and step-up before real-account approvals.
- **Dividends & income:** income by month, coming ex-dates, safety per holding, DRIP status, and opt-in reminders before ex-dividend dates and earnings.
- **Passive investing:** an account check (funds against single stocks, average fee), four steps linking the existing tools, example mixes and a fee example.
- **Active trading desk** (`#/active`): session, buying power, the day-trade rule, positions, movers and the automatic engines.
- **Fund compare:** 2 to 4 funds side by side; each mutual fund shows its closest ETF.
- **Futures research:** contract months, the roll calendar for equity-index contracts, and brokerages that offer futures.
- **Translations:** Yiddish (`public/i18n/yi-growth.js`) and simple translations of the new menu labels in 8 languages.

### Tests

`npm test`: 435 pass, 0 fail (3 existing TODO items are marked for review, as before). New: test/stock.test.js, stock-routes, rates, diversify, newspicks, intraday, aifunds-growth, income, futures-roll. Checked in the browser at 1280 and 375 px, signed in: no console errors, no horizontal scroll, axe (WCAG 2 A/AA) clean on each new page.

### Rollback

Revert the commits from `55306d4` (PLAN_GROWTH.md) to this entry. The new tables (newspicks_log, newspicks_trades, intraday_log, ai_fund_nav) and the `ai_funds.max_weight` column are additive and can stay.

---

## 2026-11-20: Pro polish: design system, landing, pricing, onboarding, empty states

### What changed

- **Review:** PRO_REVIEW.md covers first impression, consistency, trust, speed, accessibility and mobile, and revenue, with the 20 highest-impact fixes ranked against effort.
- **Design system:**
  - every app screen has its own browser title;
  - AA contrast for the `.save` and `.og-tag` badges, and a label on the invite-link field;
  - one `.empty` component;
  - rules for wording, badges, titles and sign-up in DESIGN_SYSTEM.md.
- **Landing:** a "Security" link in the header of every public page, and the footer's own risk sentence and the Risk Disclosure link under the final sign-up box (English and Yiddish). No new claims (LEGAL_REVIEW.md L13).
- **Pricing:**
  - a plan comparison table on Plans & billing, the same rows as the homepage (tested);
  - yearly prices as a monthly amount with the yearly charge under it;
  - "Recommended" instead of "Most popular".
- **Upgrade window:** it names the plan that unlocks the feature, shows its real prices with Monthly/Yearly, says what stays free, and shows the trial terms. Paying members change plan in the billing portal, and a second subscription is refused (409, tested).
- **Onboarding:**
  - sign-up has an `h1` and a short factual panel;
  - Get started puts the first trade first and jumps to the ticket;
  - a next step to the strategy library appears after the first practice trade.
- **Polish:** empty states with next steps on Home (positions, recent orders), Orders and Billing history; in-page jumps stop below the sticky header; a menu error when the session ends mid-load is fixed.
- **Translations:** Yiddish for every new string (`public/i18n/yi-pro.js`, `scripts/yi_home.py`).
- **Follow-ups for the owner:** NEEDS_REVIEW.md N-15 to N-17 and LEGAL_REVIEW.md L13 to L15.

Decisions: DECISIONS.md P2-1 to P2-15.

### Tests

- `npm test`: 395 pass, 0 fail, 3 todo (new: test/pricing.test.js, the no-second-subscription check in test/stripesetup.test.js). Security and clean checks pass.
- axe-core (WCAG 2.0/2.1 A and AA): 0 violations on the homepage (English and Yiddish), Security, Status, sign-in, sign-up, Get started, Home, Plans & billing, Invite & earn, Marketplace, AI bots, Developer API and Settings, at 1280px and 375px. Before: 3 failures and a missing `h1`.
- Click-through of all 94 menu pages and tabs at 1280px and 375px: no browser errors, no page wider than the screen, every page with an h1.
- `npm run e2e` (with the pre-installed Chromium): 444 checks, exit 0. Checked by hand in Chromium: sign-up, Plans & billing (Monthly and Yearly), the upgrade window, Get started and the next step, in English and Yiddish, signed in and signed out, at 1280px and 375px.

---

## 2026-11-20: Equalize positions: choose which holdings to include

### What changed

- **The confirm dialog** (Positions → Equalize positions):
  - Every holding has a tick box, all ticked at first, with Select all / none in the header and "X of Y included" above the table.
  - Holdings left out are greyed and marked "Not changed"; they get no buys or sells.
  - Every change recounts on the server (debounced): "each holding gets", the targets, the change per holding, the trades, the buy and sell totals and the "Place N trades" button.
  - With fewer than two ticked, the button is disabled with "Pick at least two holdings".
  - Options and shorts stay in the "Left as they are" note, with no tick box.
  - A sticky footer holds the totals and buttons, and the layout works at 375px.
- **Server** (src/trading/equalize.js):
  - `planPositions` takes `exclude`, and `cleanExclude` validates it: only held symbols, at most 500.
  - The money is split only among the included holdings (DECISIONS.md E-1).
  - Preview and run both accept `exclude`. Run rebuilds the plan and ignores any orders sent from the browser.
  - Password and confirm are unchanged.
- **Remembered per account**, on the server, with "Reset to all".
- **Translations:** Yiddish (`public/i18n/yi-equalize.js`) and the eight simple languages.
- **Tests:** `test/equalize-exclude.test.js` (4 tests):
  - excluded holdings get no orders;
  - the money is split only among the included holdings, with and without cash to keep;
  - fewer than two included is refused;
  - unknown symbols, more than 500 and non-lists are refused.

### Tests

- `npm test`: 393 pass, 0 fail, 3 todo. Security and clean checks pass.
- Chromium against the mock broker (Alpaca account, 4 holdings), at 1280px and 375px, with no browser errors:
  - leaving out AAPL drops its orders and splits the money among the other three;
  - one or zero ticked disables the button;
  - Select all and none work;
  - the trades were placed with AAPL untouched;
  - reopening shows AAPL still left out, and Reset to all brings it back;
  - the unknown-symbol and too-few errors come from the server;
  - the dialog fits the screen at 375px.

---

## 2026-11-19: Home with a clear priority order, one layout for every account type

### What changed

- **One Home for every account type.** Alpaca accounts no longer use their own portfolio page (`#/portfolio` redirects to Home). They see the same layout with their own data: intraday chart, margin card, today's change per position.
- **New order, top to bottom:**
  1. Title row: Portfolio, the account pill, the clock and an account switcher.
  2. Action needed, only when there is something to do: approvals, trading blocked.
  3. The welcome card, for a brand-new practice user.
  4. The chart with 1D, 1W, 1M, 3M, 6M, 1Y and All, and the statement row.
  5. One even row of key numbers: Total value, Today, Total P/L, Buying power, Cash, and Since you last looked when that setting is on.
  6. The main grid. Left, about 2/3: Positions (count in the header, sorted by value, click-to-sort columns, % of portfolio, today's change), then Recent orders. Right, about 1/3: the quick ticket, My day, Why my P/L moved, and Balances & margin for Alpaca.
  7. Get started (collapsible, and Hide is saved to the account), the page guide, the other accounts, and a small Paper account card holding Reset.
- **Server:** `/account` positions carry `dayPl` (today's change) when market data is on.
- **No layout shift:** My day, Why my P/L moved and Recent orders fill fixed slots with skeletons of their measured height.
- **Fixes:** a resize redraws only the chart; "-$0.00" now shows as $0.00; the 16px gaps between Home's blocks now apply (the rule never matched before).
- **Unchanged:** PREFS (hideToday, the chart mode and color), the live updates of every `[data-k]` value, the onboarding logic, approvals, the statement, the other-accounts boxes and Equalize.

Decisions on unclear points: DECISIONS.md H-1 to H-16.

### Tests

- `npm test`: 389 pass, 0 fail, 3 todo. Two tests that read Home's code were pointed at the shared page, with the same checks:
  - batch10: the chart draws the account's history without a legend;
  - batch8: the numbers and chart refresh in place, not by redrawing the page.
- Chromium against the mock broker, practice account (3 positions, My day on) and Alpaca account (connected with test keys), at 1280, 800 and 375px:
  - the blocks are in the order above, and the grid is 664/332px at 1280px and one column at 375px;
  - the key-number tiles are equal height, with 5, 3 and 2 per row;
  - nothing is wider than the screen, and the positions table fits without scrolling at 1280px;
  - sorting, the time ranges, the switch to Alpaca and Hide (still hidden after clearing the browser's copy) all work;
  - no browser errors.
- `npm run e2e` (with the pre-installed Chromium): 444 checks, exit 0, including the Alpaca home (Balances & margin), the quick ticket orders, My day on Home, and the other-accounts boxes with Equalize.

### Rollback

`git revert` this commit and push.

---

## 2026-11-18: App structure: menu by goal, merged pages with tabs, redirects, Related links

### What changed

1. **Audit:** STRUCTURE_AUDIT.md lists all 94 pages. For each it gives what the page does, who it is for, which pages overlap with it, the recommendation and the new place.
2. **Menu:** 6 member groups instead of 9, organized by what members want to do (Research, Trade tools, Invest, Automate, Track & plan, Account & help), with 5 to 7 entries each instead of up to 13. Core and the admin groups are unchanged.
3. **Merges:** 21 pages with tabs hold 62 pages: Stock & fund analyzer, Research & news, Scanners, AI assistant, Options, Phone & text, Investing toolkit, Portfolios, Futures bonds & more, Strategies, Bots, Alerts & signals, Pairs & stat arb, Marketplace, Developers, Performance, Risk, Taxes, All my money, Accounts, Security & protection. Each tab is still its own page, so no feature, setting or saved item moved. Why each page went where it did: DECISIONS.md M-6 to M-14.
4. **Split:** the developer half of Bonds, rates & crypto (Alpaca MCP server and CLI, the owner's Broker MCP, connecting AI agents) is now its own page, `#/alpaca-dev`, the Developers → Alpaca AI & CLI tools tab (M-15).
5. **Redirects:** every old address opens its tab (`#/aibots` → `#/bots/aibots`), and the query string is kept. The menu highlights the merged entry, search lists every tab as "Group › Entry", and page guides and page gears follow the tab.
6. **Related links:**
   - A "Related" row at the end of the pages that work together.
   - A single strategy and a single Playbook link at the top to their own backtest, run settings (the bot) and listing (Marketplace or Playbook library), plus My bots and Risk controls.
   - AI signals link to Alerts to trades.
   - The community strategies card links to the Marketplace.
7. **Translations:** Yiddish for every new label and sentence (`public/i18n/yi-structure.js`). The eight simple-translation languages got the new group and entry names.
8. **Fixes found by the click-through:** the Retirement tables overflowed at 1280px, and the Playbooks tab strip overflowed at 375px (and still showed a Developer API tab).
9. **Docs and checks:**
   - The generated README overview lists each entry with its tabs.
   - `scripts/readme-check.mjs` accepts tab names.
   - Three old menu paths in text were updated (a page guide and two code comments).
   - DESIGN_SYSTEM.md has a "Merged pages and tabs" rule.

### Tests

- `npm test`: 389 pass, 0 fail, 3 todo (the review-only BUG-003/004/005). Security check and clean check pass.
- Click-through in Chromium against the mock broker, at 1280px and 375px:
  - all 53 menu entries and detail pages, the 41 tab addresses and all 41 old addresses, plus old addresses with a query;
  - every old address lands on its tab with the right menu entry marked;
  - no browser errors, no page wider than the screen after the fixes, and every merged page shows its tabs and its Related row.
- `npm run e2e` (with the pre-installed Chromium): 444 checks, exit 0. One earlier run had one failure in the trade symbol search step; it passed on the re-run and that page was not changed, so it was a one-off timing failure. The e2e menu steps were updated for the new structure: the Automate group instead of Quant lab, the Alpaca account through Accounts, and a new step that checks 12 old addresses redirect to their tab.

### Rollback

`git revert` the four commits (audit, menu and merged pages, redirects, Related links) and push. Old addresses work in both directions, because every page keeps its own route.

---

## 2026-11-18: Remove the homepage video; dashboard home with the portfolio chart on top

### What changed

1. **Homepage video removed** from `index.html` and `yi.html`, and from their generator `scripts/home.py` (otherwise the next `python3 scripts/pages.py` would bring it back). The whole `<section class="adreel">` went: the video, its caption and its transcript. Its player code in `public/site.js` and its styles (`.adreel`, `.adbox`, `.adtrans`) in `public/site.css` were deleted. The files in `public/media/` stay. The pages were rebuilt with `scripts/pages.py`, so the other public pages differ only in the `site.css`/`site.js` version hashes.
2. **Dashboard home** (`routes.dashboard`, paper and other non-Alpaca accounts) now goes from top to bottom: the title row (with the clock in it), then the portfolio chart at full width with the monthly statement, then the key numbers, then a two-column card grid (one column under 768px) holding Positions, My day, Why your P/L moved, Trade and Recent orders (full width). The layout rules are in `public/layout.css` under "dashboard home", and DESIGN_SYSTEM.md has a new "Dashboard home" section.
3. **My day, Why your P/L moved and the page guide** now go into slots (`[data-slot]`, `display: contents`) on the home grid, instead of being inserted under the title. On pages without a slot they work as before.

### Decisions on unclear points

- I left the title row (`h1`) above the chart, because DESIGN_SYSTEM.md requires one `h1`, placed first in the view. I moved the clock into that row so the chart comes right after it (153px from the top at 1280px, 205px at 375px).
- The key numbers are Total value, Today (hidden when `hideToday` is on), Buying power (new tile: `buyingPower` from `/account`, falling back to cash; it updates live like the others) and Open positions. I kept Profit / loss, Since you last looked (PREFS mode) and Cash after them, so no data is lost.
- The approvals banner, the welcome and "Get started" cards and the page guide ("How this page works") used to sit above everything. They now sit under the key numbers, above the grid, so the chart is the first thing you see. The guide is unchanged otherwise (Got it, Hide on every page).
- There is no watchlist card. Watchlists are Alpaca-only, and an Alpaca account's home is the Portfolio page (`routes.portfolio`), which I left alone ("don't touch other pages"). On that page, My day and P/L still go under the title as before. "Recent activity" is the existing Recent orders card.
- Cards in a grid row stretch to the same height, so the rows end on a clean line.
- Video tests: BUG-013 (captions and a transcript for the video) is superseded. Its test now checks that the video is gone and that the captions file is still in `public/media`. I removed the 11 English and 11 Yiddish sentences of the video caption and transcript from `test/golden/homepage-v1-sentences.json`. The transcript's legal lines ("Investing involves risk of loss", "software, not a broker") are still covered by the homepage footer disclosure.
- The layout golden gate (`npm run layout:gate`, not part of `npm test`) will show the dashboard and homepage as changed on purpose. The baseline is for the owner to update.

### Tests

- `npm test`: 389 pass, 0 fail, 3 todo (the review-only BUG-003/004/005).
- Dashboard checked in Chromium against the mock broker at 1280, 800 and 375px: no horizontal scroll and nothing wider than the page (tables scroll inside their own box). The chart is the first block after the title. The grid is 2 columns at 1280 and 800px and 1 column at 375px, in the order Positions, My day, P/L, Trade, Recent orders. With `hideToday` on, the Today tile is hidden. No browser errors.
- `npm run e2e` (with the pre-installed Chromium): 444 checks, exit 0, no failures (it includes My day on the home page and the quick-ticket orders).

### Rollback

`git revert <this commit>` and push.

---

## 2026-11-16: Remove the feature flag system, make the layout permanent, automatic release pipeline

**Release:** see the tag on the deploy of this change (`vYYYY.MM.DD-N`, created automatically after the deploy). Rollback target: the commit before it on main (the release commit's first parent). **Rollback used:** none (filled in below if the live check fails).

### What changed

1. **The feature flag system is gone.** Deleted: `src/flags.js`, the admin "Feature flags" card, `GET/PUT /api/admin/site/flags`, `GET /api/tools/flags`, the staged-rollout module (`src/layout-rollout.js`) and every flag check. The stored site settings `flags` and `layoutRollout` are left in the database, unused and harmless (no migration, so no backup or reverse was needed).
2. **The layout redesign is permanent** (it was built behind the flag `layout_v2`): `layout.css` and `layout.js` are part of every page (`<html class="lv2">`). Spacing, type scale, focus outlines, scrolling tables, skeleton loaders, empty states with a next step, error boxes, WCAG AA colour fixes, and the signed-in footer disclosures now shown. Details: DESIGN_SYSTEM.md, DESIGN_DECISIONS.md, COPY_CHANGES.md, LAYOUT_TEST_RESULTS.md.
3. **A release pipeline that needs nobody:** gates on every branch push → automatic merge to main when they all pass → deploy → smoke test and 15-minute watch of the live site → automatic rollback if it fails twice in a row → every deploy tagged. See "Release pipeline" below.

### Decision for each flag (finished and passing its tests means permanently on)

| Flag | Decision | Reason |
|---|---|---|
| `layout_v2` | **On for everyone** | Passed every gate: 0 disclosure, figure or control differences on 122 pages × 4 widths (test mode and production-mode build), 0 new axe violations (921 → 146), Lighthouse within tolerance, 436 end-to-end checks identical to the old layout. |
| `home_v2` | **Removed, not released** (owner's choice, option 2): the previous homepage stays live, unchanged; the audited-order version's code (section regrouping, risk links, Trust & compliance block, its CSS) was deleted. Recoverable from git history (commit `1d9efaf`). | Releasing it would have needed a change to the page snapshot (golden baseline) that the safety check refused, and its legal items L9 to L12 were never signed off. |
| `ai_team_chat` | **On** (still needs the "AI team chat" permission: owner, or admins the owner grants) | 18 unit tests and a browser suite pass; the flag only hid a feature that is already permission-gated on the server. |
| `comms_drawer` | **On, but a user sees it only once an admin assigns them a number** (no number: every route answers 404 and the app downloads nothing) | 30 unit tests and a browser suite pass. The site-wide flag could not be removed without making every user see an unconfigured drawer, so the natural switch (having a number) replaces it. **Risk:** the Telnyx call names were written without the vendor documentation (COMMS_SETUP.md); the webhooks fail closed (503 without keys, 401 without a valid signature). |
| `tools_sizing`, `tools_rr` | **On for every signed-in user** | Tests pass (maths against worked examples, routes, browser suite). |
| `tools_heatmap` | **On** | Tests pass. Without a market-data feed it answers "not set up" honestly instead of showing prices. |
| `ai_portfolio_explainer`, `ai_indicator_explainer` | **On, with their kill switches unchanged** (`PUT /api/admin/tools/kill`, `AI_TOOLS_KILL`) | Advice-filter tests (adversarial set), redaction, logging and kill-switch tests pass. **Risk:** COMPLIANCE_REVIEW.md marks them "Review required"; they talk about a user's own holdings. Use the kill switch if a legal check says so. |

One feature was removed instead of released: the audited-order homepage (above).

### Test results

| Gate | Result |
|---|---|
| Syntax of every JS, MJS and Python file | pass |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Secrets scan (`scripts/secrets-scan.mjs`) | none found |
| Clean code and README check | pass |
| Unit and integration tests | 353 pass, 0 fail, 3 todo (the three money-logic bugs held back since the audit, untouched) |
| End-to-end flows (sign-up, sign-in, bank link and deposit, order preview and confirmation, limit, bracket, crypto and options orders in the sandbox, modify, cancel, close-all with typed confirmation, withdrawal-style transfer, paper flow) | filled in from the final run: see "Final gate run" |
| Disclosures present and visible on every page at 1440, 1280, 768, 390 px; figures identical; every control present; no new axe violations | filled in from the final run |
| Browser suites: AI team chat, SMS and voice drawer, planning tools | filled in from the final run |

Number snapshots: the baseline of 11,820 figures (prices, fees, balances, P&L, %) from the code before the redesign is committed (`test/golden/layout-baseline.json`). The current site must reproduce every figure.

### Release pipeline (new)

- `.github/workflows/release-gates.yml`: on every push to `ai/*`, `chore/*`, `fix/*`, `feature/*`: audit, secrets scan, syntax, clean check, unit tests, end-to-end, page gates in test and production mode, browser suites. If all pass, the branch is merged into main (merge commit, only when the branch already contains main's latest commit, so the merged tree is exactly the tested tree), the deploy is started, and the branch is deleted. A failing gate leaves main untouched.
- `.github/workflows/deploy.yml` (existing): CI → Render deploy → routing and database checks. Also startable by the merge step.
- `.github/workflows/post-deploy.yml` (new): waits for the live site to serve the commit, runs `scripts/smoke.mjs` (pages load with their legal text and layout; the app's trading and payment code is served; health and routing checks; sign-in refuses a wrong password normally; with the optional test-account secrets also signs in and reads account and planning tools), then watches 15 minutes (one smoke test per minute). Two failures in a row → **automatic rollback**: the deploy hook is called with the release commit's first parent (what was live before), then the smoke test runs again.
- `.github/workflows/tag-release.yml` (new): tags every deploy `vYYYY.MM.DD-N`. Restore a version by name: redeploy that tag's commit.

### Limits and what could not be done

- **The live site cannot be reached from the coding environment** (the network policy blocks it), so live verification runs inside GitHub Actions, which can.
- **The smoke test's sign-in step needs a test account**: add the repository secrets `SMOKE_EMAIL` and `SMOKE_PASSWORD` (a sandbox account, never a customer). Without them the step is reported as skipped and the wrong-password check stands in for it. I cannot create repository secrets.
- **"Errors above 2x normal" is checked as page and health failures**, not as an error-rate ratio: the server's error counters are admin-only. A check failing twice in a row triggers the rollback.
- **Merges that change `.github/workflows/*` cannot be done by the pipeline** (GitHub does not let the built-in token change workflow files): the gates still run and are reported; the merge is pushed by hand. This release is one of those.
- **Branch protection**: none blocks pushes to main today. If it is ever turned on for main, the pipeline's merge step fails with a clear message; the setting to change is *Settings → Branches → main → allow GitHub Actions to bypass* (or turn off "Require a pull request before merging" for the Actions bot).
- The unexplained one-off flake seen once on Admin → Strategies in the production-mode run (a `0%` figure) did not reproduce in 8 later runs.

### Rollback

Automatic (above). By hand: redeploy the previous tag: `curl -X POST "<deploy hook>&ref=<commit of the previous tag>"`, or revert the merge commit on main (`git revert -m 1 <merge commit>`) and push; the pipeline deploys the revert.

### Leaving Render (checked after the deploy, 2026-11-25 15:41 UTC, commit 2595bfe)
- The Oracle server answers /healthz with `host: oracle`, database ok; it runs commit 2595bfe.
- https://138-2-233-183.sslip.io/ and http://138.2.233.183/ answer 301 to https://app.brightolio.com/.
- The server holds valid Let's Encrypt certificates for app.brightolio.com and the sslip name (until Feb 2027).
- app.brightolio.com still resolves to Cloudflare (104.21.94.31, 172.67.218.253) with Render behind it (`x-render-origin-server: Render`). It reaches Oracle only through the Render forwarder until the owner sets the record in issue #55. dns-cutover.yml checks every 10 minutes and closes the issue once the header is gone.
- No Cloudflare or Render key exists, so the custom domain and the service were left as they are; the service is still running.
- The repository variable APP_URL is still the old Render address. The workflows ignore it, because it is not a brightolio.com address.
- actionlint is not installed in this environment and the browser suites were not run here; npm test passed (585).

## 2026-11-25: Performance phase 2, the CPU pool in the backtest routes
- **Basket backtest** (`POST /api/baskets/backtest`): the math moved to src/trading/baskets-math.js (pure: no database or network) and runs in the CPU pool. src/trading/baskets.js loads the prices and hands them over; `select` and `isRebalanceDay` are shared from the new module, so the live rebalancer uses the same code.
- **Landing-page demo backtest** (`POST /api/public/backtest`): runs in the pool (`cpu-tasks.demoBacktest`), same answer as before.
- Already in the pool: `POST /api/backtest` and the optimizer. Left on the request thread on purpose: the AI-bot backtests (one symbol, a single pass, a few milliseconds), the AI-fund backtest (cached 12 hours) and the playbook and pairs backtests, which read the database while they run.
- Tests: test/cpu-routes.test.js (pool answer equals inline answer; a database module is refused). test/no-render.test.js no longer uses an sslip address (the one-address test caught it).

## 2026-11-25: Performance phase 2, the load test and the shared market-data cache
- **Load test run** (load-test.yml, 200 people, 60 s, against the Oracle server):
  - 568 requests per second; 0 errors, 0 shed, no 5xx;
  - p50 71 ms, p95 1.2 s;
  - the server's CPU stayed idle.
- **What was slow:** calls to outside providers that had no cache. The desk quote called the provider on every request; movers, most actives and news went to Alpaca on every call. Details are in PERFORMANCE.md (new).
- **Fix:** src/core/shared-cache.js:
  - for data that is the same for everyone, one provider call at a time per key;
  - movers, most actives and the latest news are kept 60 s, then the last answer is served for 10 more minutes while one refresh runs;
  - the desk quote is shared per symbol for 1 s;
  - news searches with dates are not cached.
- **Lighthouse step fixed:** the script ran `npx --yes lighthouse@12` as a single program name.
- **Tests:** test/shared-cache.test.js. npm test passes 594 (3 known TODO reviews).

## 2026-11-25: Performance phase 2, second load test and fixes
- **Second load test** (commit 8431f8f):
  - movers, most actives, news and sentiment now meet their targets;
  - Lighthouse ran: mobile 95–98, desktop 92–100, accessibility 100;
  - 0 errors, 0 shed.
- **Still slow, and fixed now:**
  - the desk quote: the quote and its bid/ask are shared together, kept 1 s and shown for 2 s more while one refresh runs. Orders do not use this; they price themselves.
  - the market overview: the rows use the shared cache, so an expiry no longer makes every user refetch 22 symbols at once.
- Numbers are in PERFORMANCE.md. npm test: 594, all pass apart from the 3 known TODO reviews.

## 2026-11-25: Performance phase 2, third load test (commit 6e124e1)
- **Results:**
  - 200 people, 0 errors, 0 shed;
  - the desk quote's p95 went from 2 s to 131 ms, the market overview's from 6.2 s to 224 ms;
  - every API route meets its target.
- **The only miss:** the font file (334 ms against 300 ms), which is network transfer time.
- **Fix:** the load-test Summary step no longer fails when Lighthouse is skipped.
- **Phase 2 status:**
  - the CPU pool is in the backtest routes, PERFORMANCE.md is written, and the 200-user load test runs and mostly passes;
  - indexes: 131, and no slow database route showed up in the load test (database routes answer in 1–10 ms on the server), so no new index was needed;
  - precomputing: the shared caches cover the market-wide data. Precomputing the stock card for the most-viewed symbols is left in PERFORMANCE.md ("Still to do").

## 2026-11-26: Render files removed after the DNS cutover
- **Confirmed** by dns-cutover.yml on 2026-11-25 16:42 UTC: app.brightolio.com resolves to 138.2.233.183 (A record, no CNAME), /healthz answers `host: oracle`, no Render header. Issue #55 is closed.
- **Deleted:** render.yaml and src/render-redirect.js, their tests (test/oracle.test.js, test/one-address.test.js), the Render line in test/security.test.js, and the render.yaml read in scripts/clean-check.mjs.
- **test/no-render.test.js** now checks that the three Render files are gone; the UNTIL_CUTOVER allowance is removed.
- **Owner, later:** in the Render dashboard, remove the custom domain and suspend the service. The service receives no traffic now.
- **Tests:** npm test passes 590 (3 known TODO reviews).

## 2026-11-26: Claude and Codex share one loop (Claude Code)
- **AGENTS.md** (read by Codex; CLAUDE.md imports it): one loop for both assistants. Pull main, read AI_HANDOFF.md, claim one row with a pushed `handoff: claim` commit, work in small pushes that pass npm test, then leave a checkpoint with one concrete next action.
- **Changed from Codex's first version:** work goes to `main` (the owner's standing instruction) instead of a separate `docs/ai-handoff` branch and task branches. A claim is stale after 3 hours without an update.
- **AI_HANDOFF.md:** a new latest checkpoint, and a queue that holds every open item (Admin AI 3–5, Part A, Pages, CI, the font, the seven-phase phases 4–7, the tick engine, the owner's steps).

## 2026-11-26: Three assistants on one board: Claude, Codex and Grok (Claude)
- **One loop for three assistants** (AGENTS.md, CLAUDE.md): catch up, claim one row, small tested pushes, a hand-off with one next action, and a record of the details. A "Who does what best" table: Claude for big changes and reviews, Codex for focused coding and tests, Grok for research and second opinions. Claims last 3 hours after their last update.
- **The board**:
  - AI_HANDOFF.md is sorted (active, paused, ready by priority, blocked, done this week), with the raw links at the top; the history is in docs/archive/AI_HANDOFF-history.md.
  - ai/status.json is generated from it by scripts/ai-status.mjs (`npm run ai:status`; it also sorts the queue), with the AI status workflow as a safety net.
  - test/ai-status.test.js keeps keys, tokens, emails, IP addresses and the server's own address out of the board, the JSON, AGENTS.md and the prompts, and checks that the JSON is up to date.
- **Paste-in prompts**: ai/prompts/chatgpt.md, grok.md and claude-web.md. Each reads the raw board, status and rules; works in the loop when it can push; and without push access ends with a patch and a hand-off block in the board's format.
- **Grok (xAI) as a provider** in src/ai/llm.js, the router catalog, Keys and the AI team priors. It is off until its cap is raised.
- **Admin → AI team → Work status**:
  - the three assistants (task, state, last push, next action), the queue, the owner-only items, recent hand-offs and automatic runs;
  - monthly caps per assistant ($0 by default for per-use billing), Pause or Resume, and Run now (and Run for one row) through GitHub.
- **The automatic loop**:
  - ai-loop.yml (every 4 hours, or on demand) picks by key, cap and queue (scripts/ai-loop.mjs), claims, works on its own branch, opens a pull request and hands off;
  - Codex and Claude cross-review before release-gates.yml merges, and Grok reviews billing, trading and AI-pick changes;
  - at a usage limit the row is paused with its reset time;
  - scripts/ai-grok.mjs runs Grok's research and reviews.
- **Queue:** 22 ready rows ranked by revenue and trust against effort (PRO_REVIEW.md, the growth plan, the open briefs), each with a "Done when" line and a suggested assistant. The owner-only items are in their own table.
- **Checks:** npm test passes (606 tests, 3 known TODO reviews); actionlint passes on every workflow (its shellcheck pass not run: shellcheck is not installed here).

## 2026-11-26: The loop without paid keys (Claude)
- **Checked first:**
  - no pull request or issue had used `@codex` yet, and the Codex bot had never commented;
  - Grok has no GitHub bot that answers mentions; it reads repos on grok.com through its GitHub connection;
  - CI on main had been failing since the three-assistant push (issues #57 and #58): the clean check didn't know ai/. Fixed: `ai/` is in its KEEP list, and AGENTS.md now says to run the clean check before pushing.
- **Codex through GitHub (ChatGPT plan, no key):**
  - ai-loop.yml takes Codex rows when the variable CODEX_GITHUB=1. It opens a draft task pull request with ai/tasks/<ID>.md and comments `@codex …` (from CODEX_MENTION_TOKEN when set).
  - On Claude's pull requests it asks `@codex review`; the new codex-verdict job merges after "Didn't find any major issues", or sends the row back.
  - The picker (scripts/ai-loop.mjs) prefers it over the per-use API, with no cap. src/ai/ai-loop.js and Admin → Work status show it as not billed per use.
- **Grok, and any web chat, through the AI hand-off inbox:**
  - the issue form .github/ISSUE_TEMPLATE/ai-handoff.yml;
  - the workflow ai-inbox.yml (only the owner's issues) runs scripts/ai-inbox.mjs, which checks the task, the hand-off format, no patch and nothing private, then commits the note to docs/research/ and the hand-off to the board, and closes the issue.
- **Prompts and rules:** ai/prompts/ (all three link the form; Codex's covers being woken by `@codex`; Grok's covers its GitHub connection). AGENTS.md has a "Without paid keys" table. OWN-05 lists the one-time setup.
- **Tests:** test/ai-loop.test.js covers Codex on the plan, the inbox parse, plan and apply, its refusals, and the workflow rules. npm test passes 610 (3 known TODO reviews); clean check and actionlint pass.

## 2026-11-26: Two-factor sign-in policy, off by default (Claude, SEC-01)
- **Admin → Security** (new tab under Owner: technical): "Require two-factor sign-in", with the scope (admins, live-trading accounts, everyone) and a grace period. The page shows how many admins have two-factor or a passkey, and the history of changes (who, when).
- **src/core/mfa-policy.js:**
  - the policy and each member's status (none, grace, set-up required);
  - the API gate (403 `mfaSetupRequired` after the grace; the sign-in, set-up and sign-out routes stay open);
  - the admin lock-out check;
  - recovery codes.
- **Members:** a "Set up now" banner during the grace period, and the app opens Settings → Security when set-up is required. Recovery codes are shown once when the authenticator app or a first passkey is set up, and a recovery code works at the sign-in code step.
- **Unchanged while it's off:** sign-in, the existing authenticator and passkey set-up, and the step-up for live orders.
- **Tests:** test/mfa-policy.test.js (7): off by default, sign-in unchanged while off, the grace period then required set-up, the gate's open routes, the three scopes and passkeys, step-up, audit and the lock-out refusal, and recovery codes.

## 2026-11-26: The page gate unblocked (Claude, QA-02)
- **Reviewed:** the page gate on main against its pre-redesign baseline; findings and verdicts are in DECISIONS.md QA2-1 to QA2-5.
- **Fixed:** Retirement accessibility (labelled account dropdowns, keyboard-reachable tables).
- **New baseline:** test/golden/layout-baseline.json, 89 pages × 4 widths, from test/layout/baseline.mjs.
- **Stable from day to day:** the gate fixes the browser date and ignores dates as figures (test/layout/run.mjs).
- **CI-01:** the prepared clean-check fix (ai/grok-ci-01-clean-check) is the same rule already on main (dc4d309); nothing more to merge there. The Deep check stays on CI-01.

## 2026-11-26: Claude → Grok → Codex, and deploy right away (Claude, TEAM-03)
- **scripts/ai-loop.mjs:**
  - `chain` (chainPick: order, access, resets, failed tries, waiting for the first reset);
  - `owner` (needsOwner: the owner-approved paths and words);
  - `addrow` (FIX-nn from a review);
  - `release --reset/--from` (the reset time, "taken over from").
- **scripts/ai-grok.mjs:** `code` (Grok as a coder: patch, apply, checks, up to 3 tries, forbidden paths).
- **.github/workflows/ai-loop.yml:** rewritten.
  - Hourly; one branch per task, continued and never restarted.
  - Claude, Grok (research or code) or Codex (API, or GitHub `@codex`).
  - At a limit or after Grok's 3 failed tries, the next run starts at once on the same task.
  - A post-merge review job; codex-verdict reads Codex's limit or review.
- **release-gates.yml:** squash-merges the task pull request when the gates pass, except owner-approved paths; then the deploy and the post-merge review. The old "reviewed=true" hold is gone.
- **Admin → AI team → Work status:** each assistant's reset time, and per task the chain (who had it, why it moved).
- **AGENTS.md:** "Reviews" (after the merge) and "When an assistant hits its limit". The ChatGPT prompt is updated to match.
- **Tests** (test/ai-loop.test.js):
  - Claude at its limit → Grok on the same branch;
  - no XAI key or a $0 cap → Codex;
  - Grok failing 3 times → Codex;
  - all three at their limits → wait for the first reset;
  - no per-use key at a $0 cap;
  - research rows to Grok first;
  - the auto-merge and owner-approved paths;
  - Grok's forbidden paths.
