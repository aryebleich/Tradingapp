// Background jobs: scheduled orders, auto-trading bots, price alerts, equity snapshots, monthly fees.
import { pausedFor } from '../trading/pausedays.js';
import { ruleValues } from '../trading/why.js';
import { one, all, run, now } from './db.js';
import { nyTime, nextNyRun, extendedSession, stockSession, nextOpenAt, nextCloseAt } from './time.js';
import { DEFAULT_GRACE_MIN, CLS_CUTOFF_BEFORE_CLOSE_MIN, OPG_CUTOFF_BEFORE_OPEN_MIN } from '../trading/schedule-plan.js';
import { runExtraJobs } from './jobs.js';
import { shabbosBlock } from '../wealth/values.js';
import { placeOrder, getBars, lastPrice, snapshotEquity, accountSummary, syncAlpacaFills } from '../trading/brokers.js';
import { latestSignal } from '../trading/engine.js';
import { sendSms, sendEmail } from '../messaging/notify.js';
import { notifyUser } from '../messaging/notify-user.js';
import { assessFee, isPaid } from '../trading/fees.js';
import { tradingFor } from '../alpaca/connections.js';
import { getAccount, brokerEnabled, FINAL_STATUSES } from '../alpaca/broker.js';
import { applyStatus } from '../alpaca/kyc.js';
import { runAuto, checkStops, recordDaily } from '../rotation/runner.js';
import { runPairBots } from '../trading/pairs.js';
import { isTradingDay, sessionOf } from '../market/market-calendar.js';
import { performanceFeeAllowed } from './legal-gates.js';

const DAY = 86400e3;

// Next run time, skipping weekends so orders land on trading days.
export function nextRunAfter(t, repeat) {
  const d = new Date(t);
  if (repeat === 'daily') d.setUTCDate(d.getUTCDate() + 1);
  else if (repeat === 'weekly') d.setUTCDate(d.getUTCDate() + 7);
  else if (repeat === 'monthly') d.setUTCMonth(d.getUTCMonth() + 1);
  else return null;
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  return d.getTime();
}

// Regular session from the market calendar: weekends, holidays and early closes included.
export const marketOpen = (t = now()) => stockSession(t);

// Text message when the user has a verified phone, otherwise email.
async function notify(userId, msg) {
  await import('../messaging/webpush.js').then(W => W.pushToUser(userId, { title: 'Scheduled trade', body: msg, url: '/app#/schedule', kind: 'orders' })).catch(() => {});
  const u = await one('SELECT email, phone, phone_verified FROM users WHERE id = ?', userId);
  if (u?.phone && u.phone_verified) await sendSms(u.phone, msg).catch(e => console.warn('sms', e.message));
  else if (u?.email) await sendEmail(u.email, 'Brightolio: ' + msg.slice(0, 60), msg, { kind: 'alerts', userId }).catch(e => console.warn('email', e.message));
}

// Each job is claimed with a conditional UPDATE before it runs, so the in-process timer and the
// GitHub Actions cron calling /internal/tick at the same moment can never execute it twice.
// The next run of a scheduled order: at its New York time when it has one (newer orders), otherwise
// the same clock time a day, week or month later (older orders).
export const nextRunOf = (o, after) => (o.run_minutes != null
  ? nextNyRun(after, { repeat: o.repeat, minutes: o.run_minutes, weekdays: String(o.weekdays || '').split(',').filter(Boolean).map(Number), monthDay: o.month_day || 1 })
  : nextRunAfter(after, o.repeat));
// Market orders run in the regular session (9:30-16:00 New York). Limit orders marked "extended
// hours" on an Alpaca account may also run pre-market (from 4:00) and after hours (to 20:00).
const canRunNow = (o, t) => marketOpen(t) || (o.extended && o.order_type === 'limit' && o.account !== 'paper' && extendedSession(t));
const MIN = 60e3;
// When a job's run window starts: its time, or the next open when the market is closed then. Auction
// orders (Alpaca 'opg' / 'cls') are sent at their own time, before the broker's cut-off.
export function windowStart(o, at = o.next_run) {
  if (o.tif === 'opg' || o.tif === 'cls') return at;
  return canRunNow(o, at) ? at : nextOpenAt(at);
}
// The latest moment a job may still be sent: its window start plus its grace window, and never past
// the broker's auction cut-off.
export function latestSend(o, start = windowStart(o)) {
  let last = start + (o.grace_min ?? DEFAULT_GRACE_MIN) * MIN;
  if (o.tif === 'cls') { const c = nextCloseAt(start); last = Math.min(last, c - CLS_CUTOFF_BEFORE_CLOSE_MIN * MIN); }
  if (o.tif === 'opg') last = Math.min(last, nextOpenAt(start) - OPG_CUTOFF_BEFORE_OPEN_MIN * MIN);
  return last;
}
export function orderOf(o) {
  const order = { symbol: o.symbol, side: o.side, qty: o.qty, notional: o.notional };
  if (o.order_type === 'limit' && o.limit_price > 0) Object.assign(order, { type: 'limit', limit_price: o.limit_price, time_in_force: 'day', ...(o.extended && !o.bracket ? { extended_hours: true } : {}) });
  if (['stop', 'stop_limit', 'trailing_stop'].includes(o.order_type)) Object.assign(order, { type: o.order_type, stop_price: o.stop_price, limit_price: o.limit_price, trail_percent: o.trail_percent, trail_price: o.trail_price, time_in_force: 'day' });
  if (o.bracket) Object.assign(order, { order_class: 'bracket', type: order.type || 'market', time_in_force: 'day', take_profit: { limit_price: o.tp_price }, stop_loss: { stop_price: o.sl_price, ...(o.sl_limit ? { limit_price: o.sl_limit } : {}) } });
  if (o.tif === 'opg' || o.tif === 'cls') order.time_in_force = o.tif;
  return order;
}

// A scheduled close never sells more than the position holds at run time (rule 3). Returns the order to
// send, or a note when there is nothing left to close.
export async function closeOrderOf(o) {
  // No answer is not "nothing held": the close is tried again (runScheduledOrders).
  const sum = await accountSummary(o.user_id, o.account).catch(e => { throw Object.assign(new Error(`your broker did not answer (${e.message.replace(/\.$/, '')}), so nothing was sent and the position is still open`), { unread: true }); });
  const held = sum.positions.find(p => p.symbol === o.symbol);
  const size = Math.abs(+held?.qty || 0);
  if (!(size > 0)) return { note: `done: no ${o.symbol} position left to close` };
  // Scale out: an equal part of what is left per remaining step; the last step closes the rest.
  const left = Math.max(1, (+o.close_steps || 1) - (+o.steps_done || 0));
  let qty = o.close_mode === 'all' ? size : o.close_mode === 'steps' ? size / left : o.close_mode === 'pct' ? size * Math.min(100, Math.max(0, +o.close_pct || 0)) / 100 : Math.min(+o.qty || 0, size);
  if (qty !== size) qty = +qty.toFixed(6); // closing everything sends exactly what is held, so no crumb of a share stays behind
  if (o.tif === 'opg' || o.tif === 'cls') qty = Math.floor(qty); // auction orders take whole shares
  if (!(qty > 0)) return { note: `done: nothing to close (${o.symbol} position is ${size})` };
  return { order: { ...orderOf(o), symbol: o.symbol, side: +held.qty > 0 ? 'sell' : 'buy', qty, notional: null }, capped: o.close_mode === 'qty' && +o.qty > size };
}

// The run history of a schedule (replaces the single last_result, which is kept as the latest line).
export async function recordRun(id, status, detail = '', t = now()) {
  const row = await one('SELECT history FROM scheduled_orders WHERE id = ?', id);
  let h = []; try { h = JSON.parse(row?.history || '[]'); } catch { h = []; }
  h.push({ at: t, status, detail: String(detail).slice(0, 300) }); h = h.slice(-50);
  await run('UPDATE scheduled_orders SET history = ?, last_result = ? WHERE id = ?', JSON.stringify(h), detail ? `${status}: ${detail}` : status, id);
}
const label = o => o.close_mode ? `scheduled close of ${o.symbol}` : `scheduled ${o.side} ${o.symbol}`;

export async function runScheduledOrders(t = now()) {
  const due = await all('SELECT * FROM scheduled_orders WHERE active = 1 AND COALESCE(paused, 0) = 0 AND next_run <= ?', t);
  let ran = 0;
  for (const o of due) {
    // Past its end date: the schedule ends without running.
    if (o.end_at && o.next_run > o.end_at) {
      const c = await run('UPDATE scheduled_orders SET active = 0 WHERE id = ? AND next_run = ? AND active = 1', o.id, o.next_run);
      if (c.changes) { await recordRun(o.id, 'ended', 'end date reached', t); await notifyUser(o.user_id, `Your ${label(o)} reached its end date and has stopped.`); }
      continue;
    }
    const start = windowStart(o);
    if (t < start) continue; // waits for the session to open
    const missed = t > latestSend(o, start);
    if (!missed && o.tif !== 'opg' && !canRunNow(o, t)) continue;
    // Shabbos and Yom Tov (Values investing): the order waits and runs when it is over.
    if (!missed && await shabbosBlock(o.user_id, t)) continue;
    // A repeating order moves to its next time (runs missed while the app was asleep are skipped);
    // a run after the end date is not scheduled.
    let next = nextRunOf(o, o.next_run);
    while (next && next <= t) next = nextRunOf(o, next);
    const ends = !!(next && o.end_at && next > o.end_at);
    if (ends) next = null;
    // Scale out: the next part runs step_every_min after this one, until every part has run.
    const step = o.close_mode === 'steps' ? (+o.steps_done || 0) + 1 : 0;
    if (step && step < (+o.close_steps || 1)) next = t + Math.max(1, +o.step_every_min || 0) * MIN;
    // Claimed with a conditional UPDATE: the in-process timer, the cron tick and a restart can never run it twice.
    const claim = await run('UPDATE scheduled_orders SET next_run = ?, active = ?, steps_done = COALESCE(steps_done, 0) + ? WHERE id = ? AND next_run = ? AND active = 1 AND COALESCE(paused, 0) = 0', next ?? o.next_run, next ? 1 : 0, step ? 1 : 0, o.id, o.next_run);
    if (!claim.changes) continue;
    const tail = next ? ' The next run is still scheduled.' : ends ? ' This was its last run before the end date.' : '';
    if (missed) {
      // Never sent late: the window was missed (the app was asleep or the broker's cut-off passed).
      const late = Math.round((t - start) / MIN), win = o.grace_min ?? DEFAULT_GRACE_MIN;
      if (/^waiting/.test(o.last_result || '')) {
        await recordRun(o.id, 'failed', 'the broker did not answer in time, so nothing was sent', t);
        await notifyUser(o.user_id, `Your ${label(o)} was not sent: your broker did not answer for ${win} minutes. The position is still open.${tail}`); continue;
      }
      await recordRun(o.id, 'expired', `not sent, ${late} min after its time (window ${win} min)`, t);
      await notifyUser(o.user_id, `Your ${label(o)} was not sent: its time passed ${late} min ago, more than its ${win}-minute window.${tail}`);
      continue;
    }
    ran++;
    const part = step ? `part ${step} of ${o.close_steps}: ` : '';
    try {
      // Price condition, checked at run time: not met, nothing is sent (a repeating order tries again next time).
      if (o.cond_op && o.cond_price > 0) {
        const px = await lastPrice(o.symbol, o.user_id).catch(() => null);
        if (!(px > 0)) throw new Error(`no price for ${o.symbol} to check the condition, so nothing was sent`);
        const met = o.cond_op === 'above' ? px > o.cond_price : px < o.cond_price;
        if (!met) {
          const why = `${o.symbol} was ${px.toFixed(2)}, not ${o.cond_op} ${o.cond_price.toFixed(2)}`;
          await recordRun(o.id, 'skipped', `${part}${why}`, t); await notifyUser(o.user_id, `Your ${label(o)} was not sent: ${why}.${tail}`);
          continue;
        }
      }
      let order = orderOf(o), capped = false;
      if (o.close_mode) {
        const c = await closeOrderOf(o);
        if (c.note) {
          if (step) await run('UPDATE scheduled_orders SET active = 0 WHERE id = ?', o.id); // nothing left for the later parts
          await recordRun(o.id, 'done', part + c.note.replace(/^done: /, ''), t); await notifyUser(o.user_id, `Your ${label(o)}: ${c.note.replace(/^done: /, '')}.${step ? '' : tail}`); continue;
        }
        order = c.order; capped = c.capped;
      }
      const r = await placeOrder(o.user_id, o.account, { ...order, why: `Your ${label(o)} came due${o.cond_op ? ` and ${o.symbol} was ${o.cond_op} ${o.cond_price}` : ''}.` }, 'schedule');
      const detail = `${part}${r.status}${r.price ? ' @ ' + r.price.toFixed(2) : ''}${step ? ` (${order.qty} shares)` : ''}${capped ? ` (capped at the ${order.qty} held)` : ''}`;
      await recordRun(o.id, 'sent', detail, t);
      await notifyUser(o.user_id, `Your ${label(o)} ran: ${detail}.${tail}`);
    } catch (e) {
      // The broker didn't say what is held, so nothing was sent: the same run is tried again each minute until its window ends.
      if (e.unread) {
        const back = await run('UPDATE scheduled_orders SET next_run = ?, active = 1, steps_done = ? WHERE id = ? AND next_run = ? AND active = ?', o.next_run, o.steps_done ?? 0, o.id, next ?? o.next_run, next ? 1 : 0);
        if (back.changes && !/^waiting/.test(o.last_result || '')) await recordRun(o.id, 'waiting', part + e.message, t);
        if (back.changes) { ran--; continue; }
      }
      // Recorded and notified, never retried blindly. A day the member paused is a skip, not a failure.
      await recordRun(o.id, e.paused ? 'skipped' : 'failed', part + e.message, t);
      await notifyUser(o.user_id, `Your ${label(o)} ${e.paused ? 'was not sent' : 'failed'}: ${e.message.replace(/\.$/, '')}.${tail}`);
    }
  }
  return ran;
}


// Bots evaluate their rules once per trading day, in the last half hour before the 4 pm close.
export async function runBots(t = now()) {
  const n = nyTime(t);
  // The calendar first (weekends, holidays, outside 15:30-16:00): no database read at all then.
  if (!isTradingDay(n.day) || n.minutes < 930 || n.minutes >= 960) return 0;
  const bots = await all('SELECT s.*, u.plan, u.role, u.plan_status FROM strategies s JOIN users u ON u.id = s.user_id WHERE s.deployed IS NOT NULL AND (s.freq IS NULL OR s.freq = ?) AND (s.last_run IS NULL OR s.last_run != ?)', 'daily', n.day);
  let ran = 0;
  for (const b of bots) {
    const claim = await run('UPDATE strategies SET last_run = ? WHERE id = ? AND (last_run IS NULL OR last_run != ?)', n.day, b.id, n.day);
    if (!claim.changes) continue;
    ran++;
    let action = 'hold';
    try {
      if (b.deployed === 'alpaca' && !isPaid(b)) {
        await run('UPDATE strategies SET deployed = NULL WHERE id = ?', b.id);
        throw new Error('stopped: live bots need the Pro plan');
      }
      const bars = await getBars(b.symbol, new Date(t - 3 * 365 * DAY).toISOString().slice(0, 10), b.user_id);
      const sig = latestSignal(bars.closes, b);
      const s = await accountSummary(b.user_id, b.deployed);
      const pos = s.positions.find(p => p.symbol === b.symbol);
      if (pos && sig.exit) { await placeOrder(b.user_id, b.deployed, { symbol: b.symbol, side: 'sell', qty: pos.qty, why: `Rule bot "${b.name}": ${ruleValues(b.exit, bars.closes)}.`, autoId: `bot:${b.id}` }, 'bot'); action = 'sold'; }
      else if (!pos && sig.enter) {
        const notional = +(s.cash * Math.min(b.size, 100) / 100 * 0.98).toFixed(2);
        if (notional >= 1) { await placeOrder(b.user_id, b.deployed, { symbol: b.symbol, side: 'buy', notional, why: `Rule bot "${b.name}": ${ruleValues(b.entry, bars.closes)}.`, autoId: `bot:${b.id}` }, 'bot'); action = `bought $${notional}`; }
      }
    } catch (e) { action = e.paused ? 'hold: ' + e.message : 'error: ' + e.message; }
    await run('UPDATE strategies SET last_action = ? WHERE id = ?', action, b.id);
    if (!action.startsWith('hold')) await notify(b.user_id, `Bot "${b.name}" ${b.symbol}: ${action}`);
  }
  return ran;
}

// Price, percent-move and moving-average alerts (src/market/price-alerts.js, ALERT-02).
export async function runAlerts(t = now(), closed = false) {
  const P = await import('../market/price-alerts.js'), { dailyBars } = await import('../trading/scripts.js'), { tfBars } = await import('../market/ind-alerts.js');
  return P.runPriceAlerts({ lastPrice, dailyBars, tfBars, notify: (u, m) => notify(u, m), t, closed });
}

export async function snapshotAll() {
  for (const u of await all('SELECT id FROM users')) await snapshotEquity(u.id).catch(() => {});
}

// Monthly: assess performance fees on every account with a high-water mark.
export async function assessAllFees() {
  const out = [];
  // Software-only mode charges no performance fee (that needs a registered investment adviser).
  // It also needs the owner's switch (Admin → Security → Legal gates, adviceAndCut).
  if (!performanceFeeAllowed()) return out;
  for (const s of await all('SELECT user_id, account FROM fee_state')) {
    try {
      if (s.account === 'alpaca' && !(await tradingFor(s.user_id))) continue;
      const sum = await accountSummary(s.user_id, s.account);
      out.push({ userId: s.user_id, account: s.account, ...(await assessFee(s.user_id, s.account, sum.equity)) });
    } catch (e) { out.push({ userId: s.user_id, account: s.account, error: e.message }); }
  }
  return out;
}

// Once-per-period jobs are claimed in the database, so restarts (common on free hosts) and the
// cron endpoint running alongside the in-process timer never repeat them.
// A key this process already tried is not tried again (it is either ours or another process's), so a
// 30-second timer asks the database once per slot, not twice a minute.
const tried = new Map();
export async function claimOnce(key) {
  if (tried.has(key)) return false;
  if (tried.size > 5000) tried.clear();
  tried.set(key, 1);
  return (await run('INSERT OR IGNORE INTO job_runs (k, at) VALUES (?, ?)', key, now())).changes > 0;
}
let lastAlerts = 0, lastStops = 0, lastAuto = 0;

export async function runDueJobs(t = now()) {
  // Maintenance never pauses trading or the automations (owner, 2026-12-03); the switch is only a note in Admin.
  const n = nyTime(t), trading = isTradingDay(n.day), out = { orders: await runScheduledOrders(t), bots: await runBots(t) };
  // With the market closed only indicator alerts that can still finish a bar are checked (crypto, and a stock's daily close).
  if (t - lastAlerts > 5 * 60e3) { lastAlerts = t; await runAlerts(t, !marketOpen(t)); }
  // Library strategies: automatic rebalances (checked every 5 minutes in the session on trading days;
  // each runs once a day after its time), trailing stops, and the after-close record for Reality Check.
  if (trading && n.minutes >= 570 && n.minutes <= 975 && t - lastAuto >= 5 * 60e3) { lastAuto = t; out.strategies = await runAuto(t, claimOnce).catch(e => (console.error('strategies', e), 0)); }
  out.playbooks = await (await import('../trading/playbooks.js')).runPlaybooks(t, claimOnce).catch(e => (console.error('playbooks', e), 0));
  out.pairs = await runPairBots(t, claimOnce).catch(e => (console.error('pairs', e), 0));
  if (marketOpen(t) && t - lastStops > 5 * 60e3) { lastStops = t; await checkStops(t).catch(e => console.error('strategy stops', e)); }
  if (n.minutes >= 975 && trading && await claimOnce('strategydays:' + n.day)) await recordDaily(t).catch(e => console.error('strategy days', e));
  if (n.minutes >= 965 && trading && await claimOnce('snapshot:' + n.day)) await snapshotAll();
  // IV history (OPT-01): one 30-day at-the-money IV a day for every symbol looked at on the options desk lately.
  // Momentum Breakout paper runs (MB-01): after 3:50 pm, once a day for each member who turned it on.
  if (n.minutes >= 950 && n.minutes <= 1020 && trading) out.breakout = await import('../trading/breakout.js').then(m => m.runDaily(t, claimOnce)).catch(e => (console.error('breakout', e), 0));
  // Leveraged ETF opening breakout (LEV-01): every minute from 9:15 to 15:15 on trading days.
  if (n.minutes >= 555 && n.minutes <= 915 && trading) out.levorb = await import('../trading/levorb.js').then(m => m.runTicks(t, claimOnce)).catch(e => (console.error('levorb', e), 0));
  // The leveraged ETF trio (LEV-08): every minute from 9:35 to 15:35 on trading days (buy 9:35, trailing stops, close 15:30).
  if (n.minutes >= 575 && n.minutes <= 935 && trading) out.levtrio = await import('../trading/levtrio.js').then(m => m.runTicks(t, claimOnce)).catch(e => (console.error('levtrio', e), 0));
  if (n.minutes >= 575 && n.minutes <= 958 && trading && await claimOnce(`levtrioown:${n.day}:${n.minutes}`)) out.levtrioOwn = await import('../trading/levtrio-own.js').then(m => m.tickOwn(t)).catch(e => (console.error('levtrio own', e.message), 0));
  if (n.minutes >= 945 && trading && await claimOnce('ivhistory:' + n.day)) out.ivHistory = await import('../trading/ivhistory.js').then(m => m.recordDaily(t)).catch(e => (console.error('iv history', e), 0));
  // Monthly fees on the 1st (days 2-3 cover an app that was asleep), never mid-month after a deploy.
  if (+n.day.slice(8) <= 3 && n.minutes >= 600 && await claimOnce('fees:' + n.day.slice(0, 7))) out.fees = (await assessAllFees()).length;
  if (await claimOnce('hourly:' + new Date(t).toISOString().slice(0, 13))) await hourly();
  // Risk checks in words (AITOOLS-03): after the close, only for members who turned the alert on.
  if (n.minutes >= 990 && trading && await claimOnce('riskalerts:' + n.day)) out.riskAlerts = await import('../wealth/portfoliorisk.js').then(m => m.dailyRiskAlerts()).catch(e => (console.error('risk alerts', e), 0));
  out.extra = await runExtraJobs(t, claimOnce);
  return out;
}

// KYC: follow brokerage applications until they are final. The Alpaca event feed normally reports
// changes first; this hourly read is the safety net and records through the same path.
export async function refreshKyc() {
  if (!brokerEnabled()) return 0;
  const pending = await all(`SELECT * FROM broker_accounts WHERE status NOT IN (${FINAL_STATUSES.map(() => '?').join(',')})`, ...FINAL_STATUSES);
  for (const b of pending) {
    try {
      const a = await getAccount(b.account_id);
      await applyStatus(b.account_id, { to: a.status, source: 'poll', accountNumber: a.account_number, cryptoStatus: a.crypto_status });
    } catch (e) { console.warn('kyc refresh', b.user_id, e.message); }
  }
  return pending.length;
}

// Housekeeping: drop expired sessions and import Alpaca fills placed outside the app.
async function hourly() {
  await run('DELETE FROM sessions WHERE expires_at < ?', now());
  // Claims are only needed for their own slot; the monthly fee claim is the longest (a month), so 35 days.
  await run('DELETE FROM job_runs WHERE at < ?', now() - 35 * DAY);
  const users = await all("SELECT user_id FROM credentials WHERE provider IN ('alpaca', 'alpaca_oauth') UNION SELECT user_id FROM broker_accounts");
  for (const c of users) await syncAlpacaFills(c.user_id).catch(e => console.warn('alpaca sync', c.user_id, e.message));
  for (const c of await all("SELECT user_id, provider FROM credentials WHERE provider LIKE 'alpaca:%'")) await syncAlpacaFills(c.user_id, c.provider).catch(e => console.warn('alpaca sync', c.user_id, c.provider, e.message));
  await refreshKyc();
  await import('../alpaca/assistant.js').then(m => m.assistantHourly()).catch(e => console.warn('open assistant', e.message)); // ACCT-03
}

// active(): false on a standby server (Admin → Hosting), which then runs no jobs at all.
export function startScheduler(active = () => true) {
  let busy = false;
  return setInterval(async () => {
    if (busy || !active()) return; // a slow tick (many users) must not overlap with the next one
    busy = true;
    try { await runDueJobs(); } catch (e) { console.error('scheduler', e); }
    busy = false;
  }, 30e3);
}
