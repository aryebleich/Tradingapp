// "How this page works": a short plain-language guide for every page, for people new to investing.
// Each guide says what the page is for, how to use it in a few steps, and what to watch out for,
// with a link to practice safely first. It sits behind the round "i" next to the page title (and
// its gear): addInfo() draws the button, and the button opens the guide in a panel (a drawer on the
// right on desktop, a sheet from the bottom on a phone). A page that has not been opened yet shows a
// small dot on its "i" and, once, "New here? Tap i"; the Settings switch turns those hints off, never
// the "i" itself. A page can add its own beginner text with <template data-info> (shown in the panel).
import { MORE } from './guides-more.js';

const G = {
  dashboard: ['Your home base', 'Home shows what your account is worth, how it changed today and since you started, and the shares you own.',
    ['Start in the practice account (paper): it has $100,000 of pretend money and nothing real is at risk.', 'Use the Trade box to buy a small amount of a broad fund such as SPY to see how an order works.', 'Come back over the next days: the chart fills in as your account changes.'],
    'Prices move every day. A drop on one day is normal; judge results over months and years, not hours.'],
  trade: ['Placing an order', 'An order is an instruction to buy or sell. A market order buys right away at the current price; a limit order only buys at your price or better.',
    ['Type a symbol (for example AAPL for Apple, or SPY for a fund of the 500 largest US companies).', 'Pick Buy, then enter how many shares or how many dollars.', 'Press Review order: you always see a summary before anything is sent.'],
    'Check which account is selected at the top. Practice (paper) uses pretend money; a live account uses real money.'],
  positions: ['What you own', 'A position is a holding: how many shares you have, what you paid on average, what they are worth now and your profit or loss.',
    ['Average price is what you paid per share, across all your buys.', 'P/L (profit or loss) is the current value minus what you paid.', 'Tap a symbol to see its chart or to trade it.'],
    'A loss on screen is not final until you sell. Selling to stop a loss is a choice, not an obligation.'],
  orders: ['Your orders', 'Every order you sent and what happened to it: filled (done), open (waiting for its price), or cancelled.',
    ['An open limit order waits until the price reaches your limit.', 'You can cancel an open order at any time before it fills.'],
    'A Day order that is not filled by the 4 PM New York close is cancelled automatically.'],
  options: ['The options chain', 'An option is a contract giving the right to buy (a call) or sell (a put) 100 shares at a set price (the strike) until a set date (the expiration). The price you pay is the premium.',
    ['Pick a stock, then an expiration date.', 'Calls are listed for each strike next to puts. Bid is what buyers offer, ask is what sellers want.', 'Delta (the "?" next to it explains) is a rough chance the option ends up worth something.'],
    'Options can lose all their value by expiration, and selling options can lose more than you received. Try them in the practice account first.'],
  optionslab: ['Options lab', 'Builds option strategies from ready templates and draws what you would make or lose at different stock prices on the expiration date.',
    ['Pick a template, such as a covered call (earn income on shares you own).', 'Look at the payoff chart: above the line is profit, below is loss.', 'Change the strike or date and watch the break-even price move.'],
    'The chart is a what-if, not a forecast. Losses on some strategies can be large; the lab shows the maximum loss where there is one.'],
  marketreplay: ['Market replay', 'Pick a stock and a past day. The chart plays forward bar by bar and you decide when to buy and sell, with pretend money. At the end you see how you did against simply holding. In the journal, Replay shows one of your own trades on its chart.', 
    ['Pick a symbol and a day, or press Surprise me.', 'Press Play, or go one bar at a time.', 'Buy and sell when you think it is right, then look at the result.'], 'Nothing here places an order or touches your accounts.'],
  chart: ['Reading a chart', 'Each bar or candle shows a period: where the price opened, its high, its low and where it closed.',
    ['Choose the time range at the top (one day, a month, a year...).', 'Add an indicator such as a moving average: the average price over the last days, which smooths out the noise.', 'Volume under the chart shows how many shares changed hands.', 'To be told when the price gets somewhere, right-click or long-press that price (or pick the 🔔 tool): your alert shows as a dashed line.', 'The gear on an indicator changes its length and colors, and sets alerts on it.'],
    'Patterns on a chart describe the past. They do not guarantee where the price goes next.'],
  scanner: ['The scanner', 'Searches the market for stocks that match rules you choose, such as "up more than 3% today" or "price above its 50-day average".',
    ['Start from a ready-made scan.', 'Open a result to see its chart and details before doing anything.', 'Save a scan to get an alert when a new stock matches.'],
    'A stock appearing in a scan is not a recommendation to buy it.'],
  leaders: ['New leaders', 'Finds stocks that recently started doing better than the market, with rising prices and growing trading volume.',
    ['Look at the strength score and the trend.', 'Read the company research before deciding anything.'],
    'Fast risers can fall just as fast. Keep any one stock a small part of your money.'],
  short: ['Short selling', 'Shorting means selling shares you borrow, hoping to buy them back later for less. You profit if the price falls and lose if it rises.',
    ['Practice first: the practice account lets you short with no minimum balance.', 'Tick "Sell short" on a sell order, or use an inverse fund, which rises when the market falls, with no borrowing.', 'Set a stop (a price where you buy back automatically) to limit the loss.'],
    'A short has no limit on how much it can lose, because a price can keep rising. A real account needs margin approval and at least $2,000.'],
  margin: ['Margin', 'Margin is a loan from your brokerage that lets you buy more than your cash covers, with your holdings as security.',
    ['Initial margin is how much of a purchase you must pay yourself (usually 50%).', 'Maintenance margin is the minimum equity you must keep; below it you get a margin call.', 'This page shows how far prices could fall before a margin call.'],
    'Borrowing makes gains and losses larger, and interest is charged on the loan. The brokerage can sell your holdings to cover a margin call.'],
  execution: ['Execution & routing', 'Shows how well your orders were filled: the price you expected against the price you got (slippage), and which brokerage handled them.',
    ['Smart routing picks the connected brokerage that fills best.', 'The record of every order is kept and cannot be changed afterwards.'],
    'Small differences between expected and actual price are normal in fast markets.'],
  strategies: ['The strategy library', 'A strategy is a set of rules for when to buy and sell, for example "buy when the price crosses above its 50-day average". The library has ready-made ones.',
    ['Open a strategy to read its rules in plain words.', 'Press Backtest to see how it would have done in past years.', 'Run it in the practice account before any real money.'],
    'Past results, even good ones, do not promise future returns.'],
  backtest: ['Backtesting', 'A backtest replays a strategy over past prices to show what would have happened: the return, the worst fall (max drawdown) and how bumpy the ride was.',
    ['Pick a strategy and a symbol, then the years to test.', 'Compare it with simply buying and holding the same stock.', 'Look at the max drawdown: could you have sat through that loss?'],
    'Backtests are hypothetical. They leave out some real-world costs, and a rule that fit the past may not fit the future.'],
  breakout: ['Momentum breakout', 'A breakout is when a stock closes above a recent high on unusually heavy volume. This page turns that idea into fixed rules, tests them on past prices after costs, and runs them on the practice account.',
    ['Read the rules on Overview, then change them in Settings.', 'Run the backtest: judge it by the out-of-sample numbers and the criteria you set, not the whole-history curve.', 'Only if it passes, turn on the daily paper run and compare it with the backtest for 2 to 3 months.'],
    'Most breakouts fail, and a test on past prices does not promise future returns. This strategy trades the practice account only.'],
  divreceived: ['Dividends received', 'Every dividend Alpaca paid into your account, the tax withheld on it and what you kept, with totals by month and by year.', ['It updates by itself once a day; press Refresh now to check Alpaca right away.', 'Pick a year to see only that year.', 'Canceled dividends are crossed out and left out of the totals.'], 'For taxes, your broker\'s 1099 is the record.'],
  allbrokers: ['Every broker', 'All the accounts you linked, with one total, what you hold everywhere, and the dates that matter for it.', ['Read the total first, then each account.', 'Set one alert for anything you hold that moves a lot in a day.', 'Look at the next 30 days before you trade.'], 'Balances come from your brokers and can be a little behind. The free plan shows one broker; Pro shows all of them.'],
  aimanager: ['AI Portfolio Manager', 'Runs a simulated portfolio for you by 130 fixed rules: mostly broad funds, a few single stocks, and always some cash. It decides once a day and writes down why.', ['Fill in the amount, the years, the risk level and what to leave out, then start it.', 'Read each decision, the reasons against it included, and the checks it passed.', 'Press STOP at any time. It trades again only when you press Resume.'], 'The money is simulated and it can\'t trade real money. Simulated results are not advice, and real results would differ.'],
  debitcard: ['Test card', 'A test version of a Visa debit card for your cash. It uses pretend money and doesn\'t work in real shops.', ['Open the test card.', 'Add test money by bank transfer.', 'Try a purchase and see if it goes through.', 'Lock the card at any time; purchases are then declined.'], 'This is a test, not a bank account.'],
  brightcash: ['Bright Cash', 'Turns part of your stocks into cash, from a list you put in order yourself.', ['Add the positions that may be sold, and put the first to go on top.', 'Enter how much cash you need and read the sales it would make.', 'Confirm, and the orders go to your own broker.'], 'Selling can mean tax, and a price can fall before the sale. The cash settles on the next trading day after the sale and stays at your broker.'],
  highdiv: ['High dividend strategy', 'A paper book of up to 15 dividend stocks, chosen by fixed rules that put the safety of the dividend first, rebuilt once a month and measured against the S&P 500 and a dividend fund.', ['Read the results by month, the losing months included.', 'See why each stock is held, and why others were sold.', 'Copy the list to your practice account if you want to follow it with your own paper money.'], 'It runs on paper money. Dividends can be cut, and a stock can fall by more than it pays.'],
  levorb: ['Leveraged ETF opening breakout', 'An intraday rule set for 3x index funds: at 9:15 it ranks the indexes that gapped on heavy pre-market volume, at 9:45 it picks the one fund with the strongest opening, and it buys only a breakout above the first 15 minutes\' range. Everything is sold by 3:00 pm.',
    ['Read the rules on Overview and the reasons behind each decision on Today.', 'Run the backtest on 2 years of 1-minute bars and look at the bad months and the drawdown.', 'Turn it on in Settings: it trades the paper account. Live needs an Alpaca account, your password and the site\'s switch.', 'The Scanner shows each candidate\'s entry checks right now; when all pass, Buy places the same limit order the rules would, with the stop at the broker.', 'The kill switch on Today cancels every order, sells and turns it off.'],
    'Leveraged and inverse ETFs are high risk: they aim for 3 times one day\'s move, reset daily and can lose much of their value fast. A backtest does not promise future results. Not investment advice.'],
  inbox: ['Inbox', 'Every message we sent you in one place: price, news and volume alerts, receipts for real-money orders, notices about new API keys and AI agents, and reports. They are kept here even when notifications are off.',
    ['The bell in the top bar shows how many are unread.', 'Tap a message to open the page it is about; it is marked read.', 'Filter by Unread, Alerts, Orders or Reports, or mark everything as read.'],
    'A receipt for an order or a new key you do not recognize: open Security & protection and lock your account. We keep your latest 300 messages.'],
  bots: ['Bots', 'A bot follows a strategy for you, checking its rules once a day near the close and placing the orders it calls for.',
    ['Start a bot on the practice account and watch it for a few weeks.', 'Every action it takes is listed, with the reason.', 'You can pause or stop it at any time.'],
    'A bot does exactly what its rules say, also in unusual markets. Risk controls (Account → Risk → Risk controls) set limits it cannot cross.'],
  schedule: ['Scheduled trades', 'Places an order automatically at a time you choose, once or on a repeat, for example $100 of an index fund every Monday (dollar-cost averaging).',
    ['Pick the symbol, the amount and when.', 'Choose market (at the price then) or limit (only at your price or better).'],
    'A scheduled order uses the account you pick. Make sure there is enough cash in it.'],
  rules: ['Rules across accounts', 'Automatic rules that watch all your accounts, such as "if any account falls 5% in a day, send me a text" or "keep at least $1,000 cash".',
    ['Pick a ready rule and adjust its numbers.', 'Choose whether it only alerts you or also acts.'],
    'Start with alert-only rules until you trust what they do.'],
  signals: ['Alerts to trades', 'Turns an alert (for example from a chart service) into an order, automatically or after you approve it.',
    ['Copy the alert address shown here into the service that sends alerts.', 'Choose "review" to approve each trade yourself at first.'],
    'Anyone with the address can send alerts, so keep it private.'],
  fleet: ['Signal fleet', 'Sends the same trade signal to several accounts at once, each sized to its own balance.',
    ['Add the accounts, then a signal channel.', 'Choose automatic or review for each account.'],
    'A wrong signal reaches every account in the fleet. Test with practice accounts first.'],
  portfolios: ['Portfolios', 'A ready set of investments with target weights (for example 60% stocks, 40% bonds). Rebalancing brings it back to the targets after prices move.',
    ['Pick a portfolio and the amount to invest.', 'Review the trades it would place before confirming.'],
    'Even a diversified portfolio can fall in value.'],
  aifunds: ['AI long/short portfolios', 'An AI builds a portfolio that owns some stocks (long) and bets against others (short), aiming to depend less on whether the whole market rises or falls.',
    ['Read the reasons it gives for each holding.', 'Nothing is traded until you approve it.', 'Try it in the practice account first.'],
    'The short side can lose without limit and AI picks can be wrong. This is software, not personal investment advice.'],
  pairs: ['Pairs trading', 'Finds two stocks that usually move together. When the gap between them gets unusually wide, it buys the cheaper one and shorts the dearer one, expecting the gap to close.',
    ['The z-score says how unusual the gap is: above 2 or below -2 is unusual.', 'Correlation shows how closely the two have moved together in the past.'],
    'Relationships between stocks can break for good, for example after big company news.'],
  statarb: ['Statistical arbitrage', 'Like pairs trading across many stocks at once: small bets on prices returning to their usual relationships.',
    ['Run it on the practice account first.', 'Watch the total exposure and the worst day.'],
    'Many small edges can still add up to a large loss in a stressed market.'],
  riskview: ['Portfolio & risk', 'Shows how risky your holdings are together: how much they swing, how much they move with the market (beta), and what a crash like 2008 would do.',
    ['Check how concentrated you are: large single holdings add risk.', 'Run a stress test to see a bad-day example in dollars.'],
    'Risk numbers come from the past and can understate a new kind of crisis.'],
  risk: ['Risk controls', 'Limits that protect you from big mistakes: the largest order, the most you can lose in a day before trading pauses, and a kill switch that stops all automated trading.',
    ['Set a daily loss limit you would be comfortable with.', 'Turn on the stop-loss guardian to protect positions automatically.', 'Under Rules for each trade, set the most to lose at a stop and the smallest reward to risk.'],
    'Limits apply to orders placed through Brightolio.'],
  insights: ['Insights & journal', 'Explains your results: which holdings and strategies made or lost money, and a journal of your trades with notes.',
    ['Time-weighted return measures your choices, without the effect of deposits.', 'Add a note to a trade: why you made it. It helps you learn from it later.'],
    null],
  tax: ['Taxes', 'Estimates the tax on gains you realized this year: short-term (held a year or less, taxed like income) and long-term (taxed less).',
    ['Gains only count when you sell (or cover a short).', 'A wash sale is a loss that does not count because you bought the same stock again within 30 days.', 'Download the Form 8949 list for your tax preparer.'],
    'These are estimates. Your brokerage sends the official 1099-B, and a tax professional can advise you.'],
  taxpilot: ['Tax autopilot', 'Watches for losses you could sell to lower your tax bill (tax-loss harvesting), and blocks buying them back too soon (a wash sale).',
    ['Review each suggestion before acting on it.'],
    'Selling changes your holdings. Talk to a tax professional about your situation.'],
  analyze: ['Stock & fund analyzer', 'One page on a company or fund: its price trend, its value compared with its profits (P/E ratio), its growth, dividends and plain-language scores.',
    ['Type a symbol.', 'The P/E ratio is the price divided by a year of profit per share; lower can mean cheaper, but compare within the same industry.', 'For funds, look at the expense ratio: the yearly cost, as a percentage.'],
    'Scores sum up the numbers; they are not a recommendation to buy or sell.'],
  lowcost: ['Low-cost index funds', 'Index funds own a whole market (for example the 500 largest US companies) for a very small yearly fee. Many long-term investors build on them.',
    ['Compare expense ratios: 0.03% a year costs $3 for every $10,000 invested.', 'A fund that holds thousands of companies spreads your risk.'],
    'Index funds still fall when the market falls.'],
  earnings: ['Earnings vs expectations', 'Each quarter companies report their profit. This page compares it with what analysts expected; a "beat" or a "miss" often moves the price.',
    ['EPS is earnings (profit) per share.', 'Surprise is how far the result was from the forecast, in percent.'],
    'Prices can swing sharply on earnings days, in either direction.'],
  sp500: ['The S&P 500 plan', 'A simple long-term plan: invest a set amount regularly in a fund that owns the 500 largest US companies.',
    ['Choose an amount and how often.', 'The projection shows a range of outcomes, not a promise.'],
    'The S&P 500 has had years with losses of 30% and more.'],
  invest: ['Futures, funds & savings', 'Other kinds of investments in one place: futures (contracts on a future price), funds, and savings options.',
    ['Start with the tab that matches your goal.', 'Read the "how it works" line under each product.'],
    'Futures use borrowed money (leverage) and can lose more than you put in.'],
  robo: ['Automated portfolios', 'Answer a few questions about your goal and comfort with risk, and get a matching mix of funds that is rebalanced for you.',
    ['Answer honestly: a mix you can stick with in a bad year is the right one.'],
    'Software suggestions, not personal investment advice.'],
  retirement: ['Retirement & IRAs', 'Plans saving for retirement: how much you might have, and the tax-advantaged accounts (Traditional and Roth IRA) that can help.',
    ['A Traditional IRA can lower tax now; a Roth IRA can mean no tax later.', 'Try different monthly amounts and see the effect over the years.'],
    'Projections use assumed returns. Real returns vary.'],
  agents: ['Forecasts & AI agents', 'Models that estimate where a price might go, trained on past data, which you can test and run as bots.',
    ['Look at how accurate a model was on data it did not train on.', 'Run it on practice money first.'],
    'Forecasts are often wrong. Treat them as one input, not an answer.'],
  ai: ['The AI assistant', 'Ask questions in plain words: "what is an ETF?", "how did my account do this month?", "show me Apple\'s earnings". It can also prepare a practice order for you to confirm.',
    ['Ask it to explain anything on the site you do not understand.', 'It never places a real order by itself; you confirm every order.'],
    'AI answers can contain mistakes. Check important numbers.'],
  institutions: ['Institutional portfolios', 'Large investment firms report their US stock holdings every quarter (form 13F). This page shows what they own and what they changed.',
    ['The data is up to 45 days old when it is published.'],
    'A famous investor owning a stock is not a reason by itself to buy it.'],
  earn: ['How to earn', 'The honest ways money is made with investments: growth, index funds, dividends, interest, time and trading, with what can go wrong with each.',
    ['Read one way at a time; each has a link to try it.', 'Try it on the practice account first.', 'Nothing here promises a return.']],
  categories: ['Companies by category', 'The largest US companies grouped by what they do: technology, health care, finance and the rest, with each sector\'s fund and every company\'s move today.',
    ['Pick a category to see its companies.', 'Open a company for its overview, earnings and news before you buy.', 'A sector fund (XLK, XLV and so on) holds the whole sector at once.']],
  insiders: ['Insider trades', 'Company officers, directors and large owners must report their trades in the company\'s stock on Form 4, usually within two business days. This page lists those reports.',
    ['Buys with their own money are the ones people watch; grants and option exercises are not buys.', 'A 10b5-1 plan means the trade was scheduled in advance, not a fresh decision.', 'Clusters show several insiders buying the same stock within two weeks.'],
    'Insiders can be wrong too, and they sell for many reasons (taxes, a house, spreading their money). It is information, not a reason to buy.'],
  tokenized: ['Tokenized securities', 'Shares and funds recorded on a blockchain, which can trade at more hours of the day.',
    ['Check who issues the token and what backs it.'],
    'Rules and protections can differ from regular shares.'],
  money: ['Net Worth', 'Brings your accounts together: cash, investments and debts, so you see your whole picture in one place.', ['Connect the accounts you want to include.'], null],
  accounts: ['All accounts', 'Every account you connected, side by side, with totals.', ['Use "Equalize" to spread money evenly between accounts.'], null],
  private: ['Private markets', 'Investments that do not trade on a stock exchange, such as private companies and private funds.',
    ['Check the minimum investment and how long your money is locked up.'],
    'Private investments can be hard to sell and are usually for experienced investors.'],
  'alpaca-tools': ['Bonds, rates & crypto', 'Bonds (loans to governments or companies that pay interest), current interest rates, and cryptocurrencies.',
    ['A bond\'s yield is its yearly interest as a percentage of its price.', 'Crypto trades every day of the week, around the clock.'],
    'Crypto prices can swing by 10% or more in a day.'],
  calendar: ['Calendar & events', 'Upcoming events that can move prices: earnings reports, dividends, stock splits, new listings (IPOs) and market holidays.', ['Add events for stocks you own to your alerts.'], null],
  longterm: ['The long-term view', 'Your results over years instead of days, to help you stay calm through daily ups and downs.', ['Compare your path with a simple index fund.'], null],
  values: ['Values investing', 'Invest in line with your values: screens for companies that fit your principles, and features such as no trading on Shabbos and Yom Tov.', ['Pick the values that matter to you; the screens follow them.'], null],
  agenthub: ['Agents & API', 'Connect an AI agent (Claude, ChatGPT, Cursor, Codex or your own) to your accounts. It can look at prices, news and order books and suggest or place orders, but only within the limits you set here.',
    ['Create a token and paste it into your agent with the address shown.', 'Set each account to Off, Ask me first, or Automatic. Start with the practice account.', 'Set the largest order and the most per day. Orders waiting for you appear at the top of this page.'],
    'An AI agent can misread a situation. Keep real accounts on "Ask me first" until you trust what it does.'],
  aibots: ['AI bots', 'Bots that trade for you by simple rules: buy a set amount regularly (DCA), buy low and sell high in a price range (grid), catch quick dips (scalping), or follow rules you write in plain English.',
    ['Try a ready-made bot or describe one in a sentence.', 'Press Backtest to see how the rules did in past years.', 'Start it on the practice account, then watch "Last" to see what it did.'],
    'A bot follows its rules in every market, including bad ones. Grid bots can keep buying while a price keeps falling.'],
  aisignals: ['AI signals', 'Every night the engine checks a dozen trading setups across years of price history and picks today\'s best ones, each with an entry, a stop loss (where to give up) and a target (where to take profit).',
    ['"Won before" is how often the same setup made money in the past.', 'You can let signals trade automatically on the practice account first.', 'Stops move up on their own once a trade is in profit.'],
    'A setup that worked in the past can fail next time. Even a 60% win rate means 4 losses in 10.'],
  intel: ['Market intelligence', 'Research tools professionals use: summaries of long earnings calls, unusual options trading, dark-pool volume, and large crypto wallets.',
    ['Paste an earnings call transcript to get the key numbers and guidance in a minute.', 'Unusual options flow shows contracts trading far more than usual, a sign of big bets.', 'Ask in plain words at the top, for example "dark pool activity in AAPL".'],
    'Big trades and dark-pool volume show activity, not direction: you cannot tell who is buying and who is selling.'],
  research: ['Plain-language research', 'Company filings and reports summarized in everyday words: what the company does, how it makes money and its main risks.', ['Read the risks section before the highlights.'], 'Summaries can leave out details; the original filing is linked.'],
  // English only for now (the owner's order, 2026-12): Yiddish follows in its own row.
  daytrader: ['Day trading hub', 'Plan your trading day, see warning signs of tilt (trading again right after a loss, bigger size, many more trades than usual), see how much margin room is left, and review the day.', ['Write today\'s plan before the open: most trades, when to stop, your setups and one rule.', 'Turn on "Hold me to this plan" if you want new buys blocked once you reach your limits. Selling always works.', 'After the close, rate how well you followed the plan and write one lesson. Achievements and the streak reward these habits, never profit or the number of trades.'], 'Most people who day trade lose money. The tilt meter looks only at your own trades; it does not predict the market.'],
  levtrio: ['Leveraged ETF trio', 'A rules-based day strategy: three leveraged ETFs bought at 9:35 AM and sold at 3:30 PM New York time, each with a trailing stop that Brightolio watches every minute.', ['Start on the paper account: press "Preview today\'s picks" to see what it would buy and why.', 'Turn on "Run it automatically" to let it run every trading day, or press "Pick and buy now" during market hours.', 'When a stop sells a fund, it buys a different one with all the cash; the stopped fund is out for the day.'], 'Leveraged ETFs reset daily and can lose a lot of value in one day. A gap down can sell well below the stop. Most people who day trade lose money.'],
  news: ['News & sentiment', 'News about the markets and your holdings, with a score of whether the tone is positive or negative.', ['Use it to understand why a price moved.'], 'Headlines can be wrong or quickly out of date.'],
};

const key = r => 'qp_guide_' + r;
const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
for (const [k, v] of Object.entries(MORE)) if (!G[k]) G[k] = v;
export const GUIDE_PAGES = Object.keys(G);
export const guideFor = route => G[route] || null;
// Every guide as [page, its title, what the page is for]: the help articles in the search (U-04).
export const guideList = () => Object.entries(G).map(([k, g]) => [k, g[0], g[1]]);
export const hasGuide = route => !!G[route];
// The Settings switch: off hides the first-time hints (the dot and "New here? Tap i"); the "i" always stays.
export const guidesOff = () => get('qp_guides') === 'off' || get('qp_help') === 'off';
export const seenGuide = route => get(key(route)) === 'seen';
export const setGuides = on => put('qp_guides', on ? null : 'off');
// Kept for older callers: the guide is no longer drawn into the page (it lives behind the "i").
export function pageGuide() {}

const INFO_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.6" r=".6" fill="currentColor"/></svg>';
// The round "i" in the title row: title, then "i", then the gear. One per page, also after a redraw.
export function addInfo(view, route, { practice = true } = {}) {
  const g = G[route]; if (!g || !view) return null;
  const h1 = view.querySelector('.pagehead h1') || view.querySelector('h1'); if (!h1) return null;
  view.querySelectorAll('.pinfo, .pinfo-hint').forEach(x => { if (!h1.contains(x)) x.remove(); });
  let b = h1.querySelector('.pinfo');
  if (!b) {
    b = document.createElement('button'); b.type = 'button'; b.className = 'ghost pinfo'; b.title = 'How this page works'; b.setAttribute('aria-label', 'How this page works'); b.setAttribute('aria-haspopup', 'dialog'); b.innerHTML = INFO_SVG;
    const gear = h1.querySelector('.pgear'); gear ? gear.before(b) : h1.append(b);
  }
  b.dataset.route = route;
  const fresh = !seenGuide(route) && !guidesOff();
  b.classList.toggle('new', fresh);
  // "New here? Tap i" once per page, the first time it is opened.
  if (fresh && !get(key(route) + '_hinted')) {
    put(key(route) + '_hinted', '1');
    const tip = document.createElement('span'); tip.className = 'pinfo-hint'; tip.setAttribute('role', 'status'); tip.textContent = 'New here? Tap i';
    b.after(tip); setTimeout(() => tip.remove(), 6000);
  }
  b.onclick = () => openInfo(view, route, b, { practice });
  return b;
}
// The panel: everything the old guide card had, plus the page's own beginner notes.
export function openInfo(view, route, btn, { practice = true } = {}) {
  const g = G[route]; if (!g) return null;
  const [title, what, steps, caution, extra] = g;
  document.querySelectorAll('#infoDlg').forEach(d => d.remove());
  const own = [...(view?.querySelectorAll('template[data-info]') || [])].map(t => t.innerHTML).join('');
  const dlg = document.createElement('dialog'); dlg.id = 'infoDlg'; dlg.className = 'infodlg'; dlg.setAttribute('aria-labelledby', 'infoDlgH');
  dlg.innerHTML = `<div class="info-in"><div class="info-head"><div><span class="kicker">How this page works</span><h2 id="infoDlgH">${title}</h2></div><button type="button" class="ghost small" data-x aria-label="Close">✕</button></div>
    <div class="info-body"><p>${what}</p>
      ${steps?.length ? `<ol>${steps.map(x => `<li>${x}</li>`).join('')}</ol>` : ''}
      ${extra ? `<p>${extra}</p>` : ''}${own ? `<div class="info-own">${own}</div>` : ''}
      ${caution ? `<p class="pg-warn"><b>Good to know:</b> ${caution}</p>` : ''}
      ${practice ? '' : '<p class="pg-tip">Tip: switch the Trading mode in the menu to Practice to try this with pretend money.</p>'}
      <p class="info-links"><a class="pg-link" href="#/learn">Learning center</a><a class="pg-link" href="#/ai">Ask the AI assistant</a></p></div></div>`;
  document.body.append(dlg);
  const close = () => dlg.close();
  dlg.querySelector('[data-x]').onclick = close;
  dlg.querySelectorAll('a').forEach(a => a.addEventListener('click', close));
  // A click on the backdrop (outside the panel) closes it.
  dlg.addEventListener('click', e => { if (e.target === dlg) close(); }); // the panel has no padding of its own, so only the backdrop is the dialog itself
  dlg.addEventListener('close', () => { dlg.remove(); if (btn?.isConnected) btn.focus(); });
  dlg.showModal();
  // Opening the panel marks the page as seen: no more dot or hint for it.
  put(key(route), 'seen'); btn?.classList.remove('new'); document.querySelectorAll('.pinfo-hint').forEach(x => x.remove());
  return dlg;
}
