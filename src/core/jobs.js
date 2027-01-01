// Scheduled work for the newer automations. Each job claims its time slot first (claimOnce),
// so the in-process timer and the external cron never run it twice.
import { accountSummary, placeOrder, lastPrice } from '../trading/brokers.js';
import { drain } from '../trading/orderqueue.js';
import { jobAllowed, setVolatility } from './reliability.js';
import { snapshotMargins } from '../trading/margin.js';
import { runGuardian } from '../trading/risk.js';
import { notifyUser } from '../messaging/notify-user.js';
import { runAgents } from '../ai/ml.js';
import { runScanners, runIntradayBots } from '../market/scanner.js';
import { runBaskets } from '../trading/baskets.js';
import { runIncomeBots } from '../trading/options.js';
import { runRoundups } from '../wealth/roundup.js';
import { runDrip, rebalanceReminders } from '../wealth/wealth.js';
import { monthlyBooksEmail } from '../wealth/books.js';

const slot = (t, min) => Math.floor(t / (min * 60e3));
// When a job may run, from the shared market calendar (no database): 'session' = the regular session
// of a trading day, 'extended' = 4:00-20:00 on a trading day, 'extended24' = that plus the overnight
// session (8 PM-4 AM before a trading day, TREND-02), 'tradingDay' = any time on a trading day.
// Jobs without one run every day (crypto, housekeeping, reminders).
import { marketStatus, isTradingDay, isOvernight, PRE_MIN, AFTER_END_MIN } from '../market/market-calendar.js';
export function jobWindowOpen(when, t) {
  if (!when) return true;
  const m = marketStatus(t);
  if (when === 'session') return m.open;
  if (when === 'extended24' && isOvernight(t)) return true;
  if (!isTradingDay(m.day)) return false;
  if (when === 'extended' || when === 'extended24') return m.minutes >= PRE_MIN && m.minutes < AFTER_END_MIN;
  return true; // 'tradingDay'
}
export const JOBS = [
  // Brokerage applications by text left unfinished for 7 days are deleted.
  ['textApplyPurge', 360, async () => (await import('../messaging/textapply.js')).purgeOld()],
  // The public status page's checks.
  // Opt-in reminders before Shabbos and Yom Tov (the luach).
  ['luach', 30, async t => (await import('../wealth/luach.js')).runLuachReminders(t)],
  // Add-ons: K-1 reminders, the weekly brief, tax autopilot.
  ['k1remind', 1440, async t => (await import('../trading/altlive.js')).k1Reminders(t)],
  ['brief', 60, async t => (await import('../wealth/brief.js')).weeklyBriefs(t)],
  ['taxpilot', 60, async t => (await import('../wealth/taxpilot.js')).weeklyScan(t)],
  // Market data sources: measure each one hourly so "fastest first" stays current.
  ['databench', 60, async () => (await import('../market/datasources.js')).benchmark('SPY')],
  // Paper limit / stop orders: fill the ones that reached their price.
  ['conditional', 1, async t => (await import('../trading/conditional.js')).runConditional(t)], // E-08: decides itself by session (crypto never closes)
  ['paperorders', 1, async t => (await import('../trading/paperorders.js')).runPaperOrders(t), 'extended24'],
  // Tax rates on automatic move to the new year's tables in January.
  ['taxyear', 1440, async t => (await import('../wealth/taxrates.js')).yearlyUpdate(t)],
  ['status', 5, async t => (await import('../admin/trust.js')).checkAll(t)],
  // Rules across accounts: check due rules on weekdays after 10:30 New York (approval needed).
  ['rules', 30, async t => (await import('../trading/rules.js')).runRules(t), 'tradingDay'],
  // Script alerts after the close (weekdays from 4:15 pm New York).
  ['scriptalerts', 30, async t => (await import('../trading/scripts.js')).runScriptAlerts(t), 'tradingDay'],
  // Business: recurring invoices go out, once a day.
  ['aifunds', 30, async t => (await import('../ai/aifunds.js')).runAiFunds(t), 'tradingDay'],
  ['business', 1440, async t => (await import('../business/routes.js')).runBusiness(t)],
  ['booksactions', 1440, async () => (await import('../business/invest-records.js')).tellActions(), 'tradingDay'], // BOOKS-05: a split or merger the books don't have
  ['qbosync', 30, async t => (await import('../business/qbosync.js')).runQboSync(t)], // QBO-02: once a day after 5 PM New York, when the owner turned it on
  ['bankbooks', 1440, async () => (await import('../business/bankbooks.js')).runBankBooks()], // BOOKS-02: bank rows and recurring bills
  // Equalize accounts at the market open (9:30 to 10:00 New York), for users who turned it on.
  ['equalize', 5, async t => (await import('../trading/equalize.js')).runEqualize(t), 'session'],
  // Optional features: family allowances on their schedule, and the monthly statement on the 1st.
  ['family', 15, async t => (await import('./extras.js')).runFamily(t)],
  ['statements', 60, async t => (await import('./extras.js')).runStatements(t)],
  // One app for all your money: bank balances, transactions and crypto wallets, every 6 hours.
  ['money', 360, async () => {
    const { all, run, now } = await import('./db.js'); const M = await import('../wealth/money.js');
    let n = 0;
    for (const u of await all('SELECT DISTINCT user_id FROM money_items')) { await M.refreshAll(u.user_id); n++; }
    const A = await import('../wealth/akoya.js'); for (const u of await A.akoyaUsers()) { await A.refreshAkoya(u); n++; } // AKO-01
    for (const w of await all('SELECT * FROM crypto_wallets')) { const a = await M.walletAmount(w.chain, w.address).catch(() => null); if (a != null) { await run('UPDATE crypto_wallets SET amount = ?, checked_at = ? WHERE id = ?', a, now(), w.id); n++; } }
    return n;
  }],
  // SNAP-01: broken links, sign-ins nobody finished, and links that end with Pro.
  ['snaporders', 10, async () => (await import('../ext/snaptrade.js')).watchOrders()], // SNAP-02
  ['brokerwaits', 60, async () => (await import('../ext/brokerguide.js')).tellWaiting((await import('../messaging/notify-user.js')).notifyUser)], // BROK-02
  ['snaptrade', 30, async t => (await import('../ext/snaptrade.js')).snapUpkeep(t)],
  // Guardian: stop-loss / take-profit on whole accounts, every 5 minutes.
  ['guard', 5, async () => {
    const r = await runGuardian({ summarize: accountSummary, place: placeOrder });
    for (const x of r) await notifyUser(x.userId, `Risk guardian (${x.account}): ${x.result}`);
    return r.length;
  }],
  // AI agents: once a day (stocks in the last half hour of the session, crypto at any time).
  ['agents', 5, t => runAgents(t)],
  // AI bots check every minute whether their own interval has come round; AI signals are worked
  // out after the close (claimed every 30 minutes until done), signal trades are managed every 5
  // minutes in the session, and whale wallets are read every 6 hours.
  ['aibots', 1, async t => (await import('../ai/aibots.js')).runAiBots(t)],
  ['aisignals', 30, async t => (await import('../ai/aisignals.js')).runSignals(t)],
  // Overnight (NMS 23/5): the asset list's overnight_tradable / overnight_halted, synced at 7:55 PM ET.
  ['overnightAssets', 5, async t => (await import('../market/overnight.js')).overnightSyncTick(t)],
  ['signaltrades', 5, async t => (await import('../ai/aisignals.js')).runSignalTrades(t), 'session'],
  // Managed momentum positions (MOMO-01, practice account): stops, targets, rank exits and the top N.
  ['momentum', 5, async t => (await import('../market/momentum.js')).runMomentum(t), 'session'],
  ['whales', 360, async t => (await import('../market/intel.js')).checkWhales(t)],
  // Scanners and intraday bots check every minute whether their own interval has come round.
  ['scanners', 1, t => runScanners(t)],
  // PRO-07: scans saved with conditions (their own schedule, enter and leave alerts), and the whole-market list behind them.
  ['savedscans', 1, async t => (await import('../market/savedscans.js')).startSaved(t)],
  ['marketscan', 10, async t => (await import('../market/marketscan.js')).runMarketScan(t)],
  // Saved growth-at-a-price filters with alerts: new matches, once a day.
  ['valueAlerts', 1440, async () => (await import('../market/stock.js')).runValueAlerts()],
  ['panelalerts', 5, async t => (await import('../market/panels.js')).runPanelAlerts(t), 'session'], // TREND-06
  ['brokertools', 60, async t => (await import('../ext/brokertools.js')).runBrokerTools(t)], // BTOOL-01
  ['autojournal', 30, async t => (await import('../wealth/autojournal.js')).runJournal(t)],
  ['verified', 30, async t => (await import('../trading/verified.js')).runVerified(t)],
  ['accountwatch', 15, async t => (await import('../wealth/accountwatch.js')).runWatch(t), 'tradingDay'], // WATCH-01
  ['playbilling', 15, async t => (await import('../billing/play.js')).runPlay(t)], // OWN-23
  ['debitcard', 30, async t => (await import('../ext/debitcard.js')).runCards(t)], // CARD-01, test mode only
  ['reminders', 15, async t => (await import('../wealth/income.js')).runReminders(t)],
  // AI morning news picks: picks at 9:00, members at 9:35, stops and the close (New York time).
  ['newspicks', 5, async t => (await import('../market/newspicks.js')).tick(t), 'tradingDay'],
  // (Named ruleIntraday: it used to share the name 'intraday' with the intraday bots below, so the two
  // could take each other's time slots.)
  ['ruleIntraday', 5, async t => (await import('../market/intraday.js')).tick(t), 'session'],
  ['livePairs', 1, async t => (await import('../trading/pairslive.js')).tick(t), 'session'],
  ['intraday', 1, t => runIntradayBots(t)],
  // Rule-based portfolios: contributions and scheduled rebalances, from 10:00 New York time.
  ['baskets', 15, t => runBaskets(t), 'tradingDay'],
  // Option income bots: once a day from 10:30 New York time.
  ['income', 15, t => runIncomeBots(t), 'tradingDay'],
  // Card purchases sync every few hours; the week's buys go out on Monday during the session.
  ['roundups', 180, t => runRoundups(t)],
  // Queued automated orders (broker outage or load surge), every minute; the in-process timer drains faster.
  ['orderqueue', 1, () => drain(placeOrder)],
  // Volatility watch for the capacity planner: a jump in the VIX futures ETF counts as a spike.
  ['volwatch', 5, async () => {
    const sym = process.env.VOL_PROXY || 'VIXY', px = await lastPrice(sym).catch(() => null);
    if (!px) return 0;
    const prev = globalThis.__volPrev; globalThis.__volPrev = px;
    if (prev) setVolatility({ spike: px / prev - 1 > +(process.env.VOL_SPIKE_PCT || 8) / 100, value: `${sym} ${px}` });
    return 1;
  }, 'session'],
  // Margin and buying-power snapshots for the liquidity forecast, once a day.
  ['margin', 1440, () => snapshotMargins()],
  // Dividends paid in the last week are bought back into the same stock (opt-in), every 6 hours.
  ['drip', 360, () => runDrip()],
  // The dividend scanner's market-wide list, once a day (FEAT-01).
  ['divscan', 1440, async t => (await import('../market/divscan.js')).runDivScan(t)],
  // The high-dividend paper strategy (HOME-02E): rebuilt on the month's first trading day, valued after each close.
  ['highdiv', 30, async t => (await import('../trading/highdiv.js')).tick(t), 'tradingDay'],
  // The AI Portfolio Manager (AIM-01): research, the day's simulated orders, and the summary after the close.
  ['aimanager', 5, async t => (await import('../aim/engine.js')).tick(t), 'tradingDay'],
  // Dividends received (DIV-01): every connected Alpaca account's DIV and DIVNRA activities, once a day.
  ['dividends', 1440, async () => (await import('../wealth/divtrack.js')).syncAll()],
  // Scheduled exports (EXPORT-01): weekly on Saturday, monthly on the 1st, from 7:00 New York time.
  ['exports', 60, async t => (await import('../wealth/exports.js')).runExports(t)],
  // Longest-hold reminder for leveraged ETFs (LEV-11), opt-in.
  ['levhold', 60, async t => (await import('../trading/levhold.js')).runHoldReminders(t), 'session'],
  // Opt-in reminder to rebalance, on January 15 and July 15.
  ['rebalremind', 1440, t => rebalanceReminders(t)],
  // Last month's books by email (opt-in), on the 1st.
  ['books', 1440, t => monthlyBooksEmail(t)],
  // News and volume-spike alerts on watched symbols (src/market/event-alerts.js), every 10 minutes.
  ['eventalerts', 10, async t => (process.env.FREE_DATA === 'off' ? 0 : (await import('../market/event-alerts.js')).runEventAlerts(t))],
  // The news feed (PRO-10): new company filings every 2 minutes, agency releases every 10 (src/market/newsfeed.js).
  ['newsfeed', 2, async t => (process.env.FREE_DATA === 'off' ? 0 : (await import('../market/newsfeed.js')).ingest(t))],
  // The reminder the day before earnings and ex-dividend days, opt-in (src/market/mydates.js).
  ['eventremind', 60, async t => (process.env.FREE_DATA === 'off' ? 0 : (await import('../market/mydates.js')).runReminders(t)), 'tradingDay'],
  // Email (MAIL-01, src/messaging/email.js): portfolio summaries after the close, news to members who asked for it, and the daily tidy-up.
  ['emaildigest', 15, async t => (await import('../messaging/email.js')).runDigests(t), 'tradingDay'],
  ['emailnews', 2, async t => (await import('../messaging/email.js')).runNews(t)],
  ['emailtidy', 1440, async t => (await import('../messaging/email.js')).tidy(t)],
  // Insider Form 4 filings from SEC EDGAR's latest-filings feed (src/market/insiders.js), every 30 minutes.
  ['insiders', 30, async () => (process.env.FREE_DATA === 'off' ? 0 : (await import('../market/insiders.js')).ingest())],
  // Congressional trades (I-03): the House Clerk's PTR index and PDFs plus the Senate eFD PTRs (I-03S), every 6 hours (src/market/congress.js).
  ['congress', 360, async t => (process.env.FREE_DATA === 'off' ? 0 : (await import('../market/congress.js')).ingest(t))],
  // Trial-end reminders by email, 3 days and 1 day before (opt-in; src/billing/trial-notice.js), twice a day.
  ['trialremind', 720, t => import('../billing/trial-notice.js').then(T => T.trialEmails(t))],
];
export async function runExtraJobs(t, claimOnce) {
  const out = {};
  for (const [name, every, fn, when] of JOBS) {
    if (!jobWindowOpen(when, t)) continue; // the market calendar says no: no claim, no query
    if (!jobAllowed(name)) continue; // paused while the server sheds load
    if (!(await claimOnce(`${name}:${slot(t, every)}`))) continue;
    out[name] = await fn(t).catch(e => (console.error(name, e), 'error'));
  }
  return out;
}
