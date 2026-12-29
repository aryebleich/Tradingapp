// A user's copy of a library strategy: walkdown with live data, placing the orders (by hand or
// automatically each trading day), trailing stops, and the daily model return that Reality Check uses.
import { pausedFor, pausedError } from '../trading/pausedays.js';
import { one, all, run, now } from '../core/db.js';
import { placeOrder, accountSummary, lastPrice, validSymbol } from '../trading/brokers.js';
import { TEMPLATES, template } from './templates.js';
import { isDesign, materialize, missingSlots } from './blueprints.js';
import { Market, decide, tickersOf, sizeOrders, stopsFor, isRebalanceDay, keyOf } from './engine.js';
import { FNS } from './indicators.js';
import { realityFor } from './reality.js';
import { strategyWhy, usdWhy } from '../trading/why.js';
import { sendSms, sendEmail } from '../messaging/notify.js';
import { notifyUser as notifyAccount } from '../messaging/notify-user.js';
import { realCopyAllowed } from '../core/legal-gates.js';
import { isSnap } from '../ext/snaptrade.js';
const own = () => import('./ownbroker.js'); // a member's own broker: every order waits for their confirm (BTOOL-01)

export { ACCOUNT_IDS as ACCOUNTS } from '../trading/brokers.js';
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const J = s => { try { return JSON.parse(s || 'null'); } catch { return null; } };

// `design` is what the user edits (ticker slots and lists for strategies made from a blueprint);
// `spec` is the concrete rules the engine runs, ready once every slot has a ticker.
export const parse = row => {
  if (!row) return row;
  const design = J(row.spec);
  let spec = design, ready = true, missing = [];
  if (isDesign(design)) { missing = missingSlots(design); ready = !missing.length; if (ready) spec = materialize(design); }
  return {
    id: row.id, userId: row.user_id, templateId: row.template_id, name: row.name, design, spec, ready, missing, account: row.account, allocation: row.allocation, cashBuffer: row.cash_buffer,
    mode: row.mode, wholeShares: !!row.whole_shares, stopPct: row.stop_pct, runAt: row.run_at, state: J(row.state) || {}, lastRun: row.last_run, lastResult: J(row.last_result), createdAt: row.created_at,
    leverage: row.leverage || 1, public: !!row.public, publishedAt: row.published_at || null, notes: row.notes || '',
  };
};
const needTickers = s => bad(`Choose the tickers first: ${s.missing.join(', ')}`, 409);
export async function mine(id, userId) {
  const r = await one('SELECT * FROM user_strategies WHERE id = ? AND user_id = ?', +id, userId);
  if (!r) throw bad('Strategy not found', 404);
  return parse(r);
}

// ---------- validation: everything is editable, but only into something the engine can run ----------

const num = (v, lo, hi, what) => { const n = +v; if (!Number.isFinite(n) || n < lo || n > hi) throw bad(`${what} must be between ${lo} and ${hi}`); return n; };
function metric(m, where) {
  if (typeof m === 'number' && Number.isFinite(m)) return m;
  if (!Array.isArray(m) || m.length !== 3) throw bad(`${where}: an indicator looks like ["rsi", "SPY", 10]`);
  const [fn, t, n] = m;
  if (!FNS.includes(fn)) throw bad(`${where}: unknown indicator "${fn}"`);
  const T = String(t).toUpperCase();
  if (!validSymbol(T)) throw bad(`${where}: "${t}" is not a valid ticker`);
  return [fn, T, fn === 'close' ? 0 : Math.round(num(n, 1, 400, `${where} length`))];
}
export function validateSpec(spec, base) {
  if (!spec || typeof spec !== 'object') throw bad('Missing strategy settings');
  const out = { ...base, ...spec, id: base.id, kind: base.kind };
  if (out.kind === 'tree') {
    if (!Array.isArray(spec.sleeves) || !spec.sleeves.length || spec.sleeves.length > 8) throw bad('A tree strategy needs 1 to 8 sleeves');
    out.sleeves = spec.sleeves.map((sl, k) => {
      if (!Array.isArray(sl.steps) || !sl.steps.length || sl.steps.length > 200) throw bad(`Sleeve ${k + 1} needs 1 to 200 steps`);
      const ids = new Set(sl.steps.map(s => String(s.id)));
      if (ids.size !== sl.steps.length) throw bad(`Sleeve ${k + 1} has two steps with the same id`);
      const target = (to, where) => {
        if (to == null || to === '') return null;
        to = String(to);
        if (to.startsWith('@')) { const T = to.slice(1).toUpperCase(); if (!validSymbol(T)) throw bad(`${where}: "${to.slice(1)}" is not a valid ticker`); return '@' + T; }
        if (!ids.has(to)) throw bad(`${where}: there is no step "${to}"`);
        return to;
      };
      const steps = sl.steps.map(s => {
        const w = `Step ${s.id}`, o = { id: String(s.id), t: s.t, ...(s.label ? { label: String(s.label).slice(0, 80) } : {}), ...(s.rebuilt ? { rebuilt: true } : {}) };
        if (s.t === 'cmp') Object.assign(o, { a: metric(s.a, w), op: ['>', '<', '>=', '<='].includes(s.op) ? s.op : bad(`${w}: compare with >, <, >= or <=`), b: metric(s.b, w), yes: target(s.yes, w), no: target(s.no, w) });
        else if (s.t === 'band') Object.assign(o, { a: metric(s.a, w), hi: s.hi === null || s.hi === '' ? null : num(s.hi, -1e6, 1e6, `${w} upper level`), hiTo: target(s.hiTo, w), lo: s.lo === null || s.lo === '' ? null : num(s.lo, -1e6, 1e6, `${w} lower level`), loTo: target(s.loTo, w), mid: target(s.mid, w) });
        else if (s.t === 'higher') Object.assign(o, { a: metric(s.a, w), b: metric(s.b, w), aTo: target(s.aTo, w), bTo: target(s.bTo, w) });
        else if (s.t === 'vote') Object.assign(o, { conds: (s.conds || []).slice(0, 10).map(c => ({ a: metric(c.a, w), op: ['>', '<', '>=', '<='].includes(c.op) ? c.op : '>', b: metric(c.b, w) })), need: Math.round(num(s.need, 1, 10, `${w} votes needed`)), yes: target(s.yes, w), no: target(s.no, w) });
        else if (s.t === 'missing') Object.assign(o, { ...(s.a ? { a: metric(s.a, w) } : {}), ...(s.b ? { b: metric(s.b, w) } : {}) });
        else throw bad(`${w}: unknown step type "${s.t}"`);
        if (o.t === 'band' && o.hi == null && o.lo == null) throw bad(`${w}: give an upper or a lower level`);
        if (['cmp', 'vote'].includes(o.t) && (!o.yes || !o.no)) throw bad(`${w}: both outcomes need a target`);
        return o;
      });
      return { name: String(sl.name || `Sleeve ${k + 1}`).slice(0, 60), weight: num(sl.weight, 0, 1, `Sleeve ${k + 1} weight`), steps };
    });
    const tot = out.sleeves.reduce((a, s) => a + s.weight, 0);
    if (tot > 1.0001) throw bad('Sleeve weights add up to more than 100%');
  } else {
    const p = { ...base.params, ...(spec.params || {}) };
    const list = v => [...new Set((Array.isArray(v) ? v : String(v).split(/[\s,]+/)).map(x => String(x).trim().toUpperCase()).filter(Boolean))];
    if (out.kind === 'momentum') Object.assign(p, { universe: list(p.universe), lookback: Math.round(num(p.lookback, 5, 400, 'Lookback')), top: Math.round(num(p.top, 1, 10, 'Stocks to hold')), stopPct: p.stopPct === '' || p.stopPct == null ? null : num(p.stopPct, 1, 50, 'Stop') });
    if (out.kind === 'pullback') Object.assign(p, { universe: list(p.universe), bbLen: Math.round(num(p.bbLen, 5, 100, 'Band length')), bbMult: num(p.bbMult, 0.5, 4, 'Band multiplier'), rsiLen: Math.round(num(p.rsiLen, 2, 50, 'RSI length')), rsiEntry: num(p.rsiEntry, 5, 95, 'RSI entry level'), minPullback: num(p.minPullback, 0, 50, 'Minimum pullback'), highLen: Math.round(num(p.highLen, 5, 250, 'High lookback')), maxPositions: Math.round(num(p.maxPositions, 1, 30, 'Max positions')), maxHoldDays: Math.round(num(p.maxHoldDays, 1, 120, 'Max holding days')) });
    if (out.kind === 'macro') {
      Object.assign(p, { assets: list(p.assets), btc: p.btc ? String(p.btc).toUpperCase() : null, btcCap: num(p.btcCap, 0, 100, 'Bitcoin cap'), maxTotal: num(p.maxTotal, 10, 100, 'Total weight'), source: p.source === 'auto' ? 'auto' : 'manual', proxyDays: Math.round(num(p.proxyDays, 5, 252, 'Proxy lookback')) });
      p.predictions = Object.fromEntries(p.assets.map(t => [t, p.predictions?.[t] === '' || p.predictions?.[t] == null ? null : num(p.predictions[t], -100, 100, `${t} prediction`)]));
    }
    if (p.universe && (p.universe.length < 1 || p.universe.length > 100)) throw bad('The list needs 1 to 100 tickers');
    if (p.assets && (p.assets.length < 1 || p.assets.length > 12)) throw bad('Use 1 to 12 assets');
    const wrong = [...(p.universe || []), ...(p.assets || [])].find(t => !validSymbol(t));
    if (wrong) throw bad(`"${wrong}" is not a valid ticker`);
    out.params = p;
  }
  if (out.rebalance === 'weekly') out.weekday = Math.round(num(out.weekday ?? 3, 1, 5, 'Weekday'));
  return out;
}

// ---------- margin ----------
// How much margin the account allows for positions held overnight: none on the practice
// account or a cash account, up to 2x on a margin account (Reg T), and none under $2,000 equity.
export async function marginMultiple(userId, account) {
  if (account === 'paper') return { max: 1, margin: false, why: 'The practice account has no margin.' };
  if (account === 'alpaca' || /^alpaca/.test(account)) {
    const { tradingForAccount } = await import('../alpaca/connections.js');
    const t = await tradingForAccount(userId, account).catch(() => null);
    const a = t ? await t.account().catch(() => null) : null;
    if (!a) return { max: 1, margin: false, why: 'Connect the account to read its margin.' };
    const mult = +a.multiplier || 1, eq = +a.equity || 0;
    if (mult <= 1) return { max: 1, margin: false, why: 'This is a cash account (no margin).' };
    if (eq < 2000) return { max: 1, margin: true, why: 'Margin needs at least $2,000 in the account (FINRA rule).' };
    return { max: Math.min(2, mult), margin: true, why: `Margin account (${mult}x buying power${mult > 2 ? ' during the day' : ''}); strategies hold overnight, so up to 2x.` };
  }
  return { max: 1, margin: false, why: 'Margin is used only on Alpaca accounts for now.' };
}

// ---------- walkdown + orders ----------

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());

export async function capitalFor(s, userId) {
  const a = await accountSummary(userId, s.account);
  // Reality Check auto-throttle: less money (or none) while live results drift from the backtest.
  const throttle = s.state.throttle ? s.state.reality?.multiplier ?? 1 : 1;
  // Margin: up to the multiple the user chose, never more than the account allows today.
  const leverage = Math.min(s.leverage || 1, await marginMultiple(userId, s.account).then(m => m.max).catch(() => 1));
  const investable = a.equity * (s.allocation / 100) * (1 - s.cashBuffer / 100) * throttle * leverage;
  return { equity: a.equity, cash: a.cash, investable, throttle, leverage, positions: a.positions };
}

// The full picture for the strategy page: today's walk, target weights, sized orders, stops.
export async function walkdown(s, userId, { overrides, spec } = {}) {
  if (!spec && !s.ready) throw needTickers(s);
  spec = spec || s.spec;
  const mkt = await new Market(userId).load(tickersOf(spec));
  const day = today();
  const d = decide(spec, mkt, { overrides, state: s.state, today: day });
  let cap = null, orders = [];
  try {
    cap = await capitalFor(s, userId);
    const priceCache = {};
    for (const t of new Set([...Object.keys(d.weights), ...Object.keys(s.state.holdings || {})]))
      priceCache[t] = await lastPrice(t, userId).catch(() => mkt.price(t));
    orders = sizeOrders(d.weights, cap.investable, t => priceCache[t], { whole: s.wholeShares, holdings: s.state.holdings || {} });
  } catch (e) { cap = { error: e.message }; }
  const failed = Object.fromEntries(mkt.failed);
  return {
    day, rebalanceDay: isRebalanceDay(spec, day), ...d, orders, capital: cap,
    stops: stopsFor(Object.keys(d.weights), mkt), failed, source: [...new Set([...mkt.bars.values()].map(b => b.source))],
  };
}

// Places the orders that move this strategy's holdings to today's targets: sells first, then buys.
export async function execute(s, userId, { overrides, kind = 'manual' } = {}) {
  if (isSnap(s.account)) throw bad('Review these orders first.', 409);
  // A paused day (PAUSE-01) stops the whole rebalance, not only its buys, so the plan is never left half done.
  if (kind === 'auto') { const p = await pausedFor(userId); if (p) throw pausedError(p); }
  const w = await walkdown(s, userId, { overrides });
  if (w.capital?.error) throw bad(w.capital.error, 409);
  if (s.spec.kind === 'tree' && !w.complete) throw bad('Not every step could be decided today: ' + (w.sleeves.find(x => !x.ticker)?.error || 'a step needs a rule'));
  const holdings = { ...(s.state.holdings || {}) }, results = [];
  const todo = w.orders.filter(o => o.delta !== 0).sort((a, b) => a.delta - b.delta);
  for (const o of todo) {
    const side = o.delta > 0 ? 'buy' : 'sell', qty = Math.abs(o.delta);
    try {
      const r = await placeOrder(userId, s.account, { symbol: o.ticker, side, qty, why: strategyWhy(s, w, o.ticker, side, { overrides }), byHand: kind !== 'auto' }, `strategy:${s.id}`);
      holdings[o.ticker] = +((holdings[o.ticker] || 0) + (side === 'buy' ? qty : -qty)).toFixed(4);
      results.push({ ticker: o.ticker, side, qty, ok: true, price: r.price ?? null, status: r.status });
    } catch (e) {
      // A position sold by hand outside the strategy: forget it instead of failing every day.
      if (side === 'sell' && /hold|position|insufficient/i.test(`${e.message} ${e.raw || ''}`)) holdings[o.ticker] = 0;
      results.push({ ticker: o.ticker, side, qty, ok: false, error: e.message });
    }
  }
  for (const [t, q] of Object.entries(holdings)) if (!(q > 0)) delete holdings[t];
  const state = { ...s.state, holdings, highs: Object.fromEntries(Object.keys(holdings).map(t => [t, Math.max(s.state.highs?.[t] || 0, w.orders.find(o => o.ticker === t)?.price || 0)])) };
  if (s.spec.kind === 'pullback') state.held = Object.fromEntries(Object.keys(w.weights).map(t => [t, s.state.held?.[t] || w.day]));
  const summary = todo.length ? results.map(r => `${r.ok ? '' : '✗ '}${r.side.toUpperCase()} ${r.qty} ${r.ticker}`).join(', ') : 'No change: holdings already match the targets';
  await run('UPDATE user_strategies SET state = ?, last_run = ?, last_result = ? WHERE id = ?', JSON.stringify(state), w.day, JSON.stringify({ weights: w.weights, summary, at: now() }), s.id);
  await run('INSERT INTO strategy_runs (strategy_id, user_id, kind, summary, detail, at) VALUES (?,?,?,?,?,?)', s.id, userId, kind, summary, JSON.stringify({ weights: w.weights, results, ...(w.trace ? { trace: w.trace } : {}) }), now());
  return { ...w, results, summary };
}

// ---------- automation (called by the scheduler) ----------

const nyNow = (t = now()) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, minutes: (+p.hour % 24) * 60 + +p.minute, weekend: ['Sat', 'Sun'].includes(p.weekday) };
};

// Auto strategies trade once on each rebalance day, at their run time (default 15:45 New York,
// close to the close the signals are read from).
export { nyNow };
export async function runAuto(t = now(), claim) {
  const n = nyNow(t);
  if (n.weekend) return 0;
  // Playbooks have their own run before the close (src/trading/playbooks.js runPlaybooks).
  const rows = (await all("SELECT * FROM user_strategies WHERE mode IN ('auto', 'approve') AND COALESCE(template_id, '') != 'playbook'")).map(parse);
  let ran = 0;
  for (const s of rows) {
    if (!s.ready || n.minutes < s.runAt || n.minutes > 960 || !(isRebalanceDay(s.spec, n.day) || s.state.unfinished)) continue;
    if (!await claim(`strategy:${s.id}:${n.day}`)) continue;
    // Ready-made strategies trade real accounts by themselves only in registered-adviser mode.
    // Otherwise (and in "approve" mode) the orders are prepared and the user approves them.
    const approve = isSnap(s.account) || s.mode === 'approve' || (s.account !== 'paper' && s.templateId && !realCopyAllowed());
    try { if (approve) await prepare(s, n.day); else await execute(s, s.userId, { kind: 'auto' }); ran++; }
    catch (e) { await run('INSERT INTO strategy_runs (strategy_id, user_id, kind, summary, at) SELECT id, user_id, ?, ?, ? FROM user_strategies WHERE id = ?', e.paused ? 'skipped' : 'error', e.message.slice(0, 300), now(), s.id); }
  }
  return ran;
}

// "Approve each trade": today's orders are worked out at the run time and wait for the user, who
// approves them with one tap (the orders are then placed by the user, at that moment's prices) or
// skips them. They expire at the close. This is how the ready-made strategies follow real accounts
// in software-only mode: the user decides every trade.
export async function prepare(s, day) {
  if (isSnap(s.account)) await (await own()).needOwn(s.userId, s.account);
  const w = await walkdown(s, s.userId);
  if (w.capital?.error) throw bad(w.capital.error, 409);
  const orders = w.orders.filter(o => o.delta !== 0).map(o => ({ ticker: o.ticker, side: o.delta > 0 ? 'buy' : 'sell', qty: Math.abs(o.delta), price: o.price ?? null }));
  const summary = orders.length ? orders.map(o => `${o.side.toUpperCase()} ${o.qty} ${o.ticker}`).join(', ') : 'No change: holdings already match the targets';
  await run('UPDATE user_strategies SET state = ? WHERE id = ?', JSON.stringify({ ...s.state, pending: orders.length ? { day, orders, at: now() } : undefined, ...(orders.length ? {} : { unfinished: undefined }) }), s.id);
  await run('INSERT INTO strategy_runs (strategy_id, user_id, kind, summary, at) VALUES (?,?,?,?,?)', s.id, s.userId, orders.length ? 'ready' : 'no change', orders.length ? `Ready for your approval: ${summary}` : summary, now());
  if (orders.length) await notifyAccount(s.userId, `Brightolio: "${s.name}" is ready to rebalance: ${summary}. Approve or skip it in the app before the close today (Strategies).`).catch(() => {});
  return { orders, summary };
}
export async function decidePending(s, userId, approve, today) {
  const p = s.state.pending;
  if (!p) throw bad('Nothing is waiting for approval', 404);
  const rest = { ...s.state }; delete rest.pending;
  if (p.day !== today) { await run('UPDATE user_strategies SET state = ? WHERE id = ?', JSON.stringify(rest), s.id); throw bad('These orders expired at the close. New ones are prepared on the next rebalance day.', 410); }
  if (!approve) {
    await run('UPDATE user_strategies SET state = ? WHERE id = ?', JSON.stringify(rest), s.id);
    await run('INSERT INTO strategy_runs (strategy_id, user_id, kind, summary, at) VALUES (?,?,?,?,?)', s.id, userId, 'skipped', 'You skipped today\'s orders', now());
    return { skipped: true };
  }
  return execute({ ...s, state: rest }, userId, { kind: 'approved' });
}

// Trailing stops on what each strategy holds, checked during market hours.
export async function checkStops(t = now()) {
  const n = nyNow(t);
  if (n.weekend || n.minutes < 570 || n.minutes >= 960) return 0;
  const rows = await all("SELECT * FROM user_strategies WHERE stop_pct IS NOT NULL AND state LIKE '%holdings%'");
  let hits = 0;
  for (const raw of rows) {
    const s = parse(raw), holdings = { ...(s.state.holdings || {}) }, highs = { ...(s.state.highs || {}) };
    let changed = false;
    for (const [tk, q] of Object.entries(holdings)) {
      const px = await lastPrice(tk, raw.user_id).catch(() => null);
      if (!px) continue;
      if (px > (highs[tk] || 0)) { highs[tk] = px; changed = true; }
      if (px <= highs[tk] * (1 - s.stopPct / 100) && isSnap(s.account)) {
        if ((await own()).stopWaits(s, tk, q, px, n.day)) { changed = true; hits++; await notifyAccount(raw.user_id, `Brightolio: ${tk} in "${s.name}" fell ${s.stopPct}% from its high, to about $${px.toFixed(2)}. Nothing is sold until you confirm: open the strategy and tap Review the orders.`).catch(() => {}); }
      } else if (px <= highs[tk] * (1 - s.stopPct / 100)) {
        try {
          await placeOrder(raw.user_id, s.account, { symbol: tk, side: 'sell', qty: q, why: `"${s.name}" trailing stop: ${tk} was at ${usdWhy(px)}, ${s.stopPct}% or more below its high of ${usdWhy(highs[tk])}.` }, `strategy:${s.id}:stop`);
          delete holdings[tk]; delete highs[tk]; changed = true; hits++;
          await run('INSERT INTO strategy_runs (strategy_id, user_id, kind, summary, at) VALUES (?,?,?,?,?)', s.id, raw.user_id, 'stop', `Trailing stop: SELL ${q} ${tk} at about $${px.toFixed(2)} (${s.stopPct}% below its high)`, now());
        } catch (e) { console.warn('strategy stop', s.id, e.message); }
      }
    }
    if (changed) await run('UPDATE user_strategies SET state = ? WHERE id = ?', JSON.stringify({ ...s.state, holdings, highs }), s.id);
  }
  return hits;
}

// After the close: the model's return for the day from yesterday's target weights. This is the
// live, out-of-sample record that Reality Check compares with the backtest.
export async function recordDaily(t = now()) {
  const n = nyNow(t);
  if (n.weekend) return 0;
  const rows = (await all("SELECT * FROM user_strategies WHERE mode = 'auto' OR last_result IS NOT NULL")).map(parse);
  let done = 0;
  for (const s of rows) {
    if (!s.ready) continue;
    try {
      const mkt = await new Market(s.userId).load(tickersOf(s.spec));
      const cal = mkt.calendar('SPY');
      const i = cal.length - 1;
      if (cal[i] !== n.day) continue; // no bar for today yet (holiday, or data not updated)
      const prev = await one('SELECT weights FROM strategy_days WHERE strategy_id = ? AND day < ? ORDER BY day DESC LIMIT 1', s.id, n.day);
      const w = J(prev?.weights) || s.lastResult?.weights || {};
      let r = 0;
      for (const [tk, wt] of Object.entries(w)) { const a = mkt.price(tk, cal[i - 1]), b = mkt.price(tk, cal[i]); if (a > 0 && b > 0) r += wt * (b / a - 1); }
      const d = decide(s.spec, mkt, { state: s.state, today: n.day });
      const nw = s.spec.kind === 'tree' && !d.complete ? w : isRebalanceDay(s.spec, n.day) ? d.weights : w;
      await run('INSERT INTO strategy_days (strategy_id, day, ret, weights) VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET ret = excluded.ret, weights = excluded.weights', s.id, n.day, r, JSON.stringify(nw));
      // Reality Check verdict; tell the owner when it gets worse.
      const rc = await realityFor(s), before = s.state.reality?.status;
      await run('UPDATE user_strategies SET state = ? WHERE id = ?', JSON.stringify({ ...s.state, reality: { status: rc.status, multiplier: rc.multiplier, at: n.day } }), s.id);
      if (before && before !== rc.status && ['watch', 'drifting'].includes(rc.status))
        await notifyUser(s.userId, `Reality Check: "${s.name}" is now ${rc.status.toUpperCase()}. ${rc.why}${s.state.throttle ? ` Auto-throttle now trades ${rc.multiplier * 100}% of its money.` : ''}`);
      done++;
    } catch (e) { console.warn('strategy daily', s.id, e.message); }
  }
  return done;
}

async function notifyUser(userId, msg) {
  await import('../messaging/webpush.js').then(W => W.pushToUser(userId, { title: 'Reality Check', body: msg, url: '/app#/strategies', kind: 'alerts' })).catch(() => {});
  const u = await one('SELECT email, phone, phone_verified FROM users WHERE id = ?', userId);
  if (u?.phone && u.phone_verified) await sendSms(u.phone, msg).catch(e => console.warn('sms', e.message));
  else if (u?.email) await sendEmail(u.email, 'Brightolio Reality Check', msg, { kind: 'alerts', userId }).catch(e => console.warn('email', e.message));
}

export const templatesList = () => TEMPLATES.map(t => ({ id: t.id, name: t.name, tagline: t.tagline, kind: t.kind, rebalance: t.rebalance, risk: t.risk, qc: t.qc, about: t.about, note: t.note || null }));
export { template, keyOf };
