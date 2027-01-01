// X-05: safeguards for orders nobody presses a button for: strategies, bots, scanners, webhooks, conditional and scheduled
// orders. Limits for all of them together and for one automation, and a dry run that writes down what would have been sent.
// checkAuto runs inside checkOrder (src/trading/risk.js), after every other rule; countAuto runs just before the order
// leaves, in one statement, so a burst of signals can't pass a daily limit. An order that closes a position is never held back.
import { optionWorth } from './option-worth.js';
import { one, all, run, now } from '../core/db.js';
import { getSetting, setSetting } from '../core/settings.js';
import { nyTime } from '../core/time.js';
import { byPerson } from './pausedays.js';

export const DEFAULTS = { perDay: 0, each: 0, maxUsd: 0, dry: false, one: {} };
export const MAX_ONE = 100;
// Not an automation: the member's own Close all button, a resting order the member left, the server's self-check.
const NOT_AUTO = /^(paper-|close-all$|check$)/;
// These sell what they drop and then buy what they add. In a dry run neither is sent, or the plan would end up in cash.
const REBALANCE = /^(strategy|basket|rule):\d+$/;
export const isAuto = (order, source) => !byPerson(order, source) && !NOT_AUTO.test(String(source || ''));
/** One automation: "strategy:4" also for its stop and its close; bots that share a source name themselves (order.autoId). */
export const autoKey = (order, source) => String(order?.autoId || source || 'automation').replace(/:(stop|close)$/, '').slice(0, 60);

const num = (v, max, whole) => { const n = +v; return Number.isFinite(n) && n > 0 ? Math.min(whole ? Math.floor(n) : +n.toFixed(2), max) : 0; };
export function cleanAuto(b) {
  const each = {};
  for (const [k, v] of Object.entries(b?.one && typeof b.one === 'object' && !Array.isArray(b.one) ? b.one : {})) {
    if (!/^[a-z][a-z-]{1,20}(:[A-Za-z0-9_-]{1,40})?$/.test(k) || !v || typeof v !== 'object') continue;
    const x = { perDay: num(v.perDay, 10000, true), maxUsd: num(v.maxUsd, 1e8), dry: v.dry === true };
    if (x.perDay || x.maxUsd || x.dry) each[k] = x;
    if (Object.keys(each).length >= MAX_ONE) break;
  }
  return { perDay: num(b?.perDay, 10000, true), each: num(b?.each, 10000, true), maxUsd: num(b?.maxUsd, 1e8), dry: b?.dry === true, one: each };
}
export const autoOf = async userId => cleanAuto(await getSetting(userId, 'autosafe', DEFAULTS));
export async function saveAuto(userId, body) { const s = cleanAuto(body); await setSetting(userId, 'autosafe', s); return s; }
/** What applies to one automation: its own number of orders if it has one, the smaller of the two sizes, dry when either says so. */
export function limitsFor(s, key) {
  const o = s.one[key] || {}, sizes = [s.maxUsd, o.maxUsd].filter(Boolean);
  return { all: s.perDay, each: o.perDay || s.each, maxUsd: sizes.length ? Math.min(...sizes) : 0, dry: s.dry || !!o.dry };
}

const stop = (msg, rule) => Object.assign(new Error(msg), { status: 409, risk: true, rule });
const COUNT = "SELECT COUNT(*) n FROM risk_log WHERE user_id = ? AND day = ? AND kind = 'auto'", ONE = " AND json_extract(detail, '$.key') = ?";
const overAll = n => stop(`Your limit of ${n} automatic order${n === 1 ? '' : 's'} a day is reached. No automation buys more until tomorrow.`, 'auto');
const overOne = n => stop(`This automation reached its ${n} order${n === 1 ? '' : 's'} for today.`, 'auto');

/** Throws when an automatic order may not go. Returns the automation's name to count, or null for an order that is not counted. */
export async function checkAuto(userId, account, order, source, { summarize, price }, t = now()) {
  if (!isAuto(order, source)) return null;
  const s = await autoOf(userId), key = autoKey(order, source), L = limitsFor(s, key);
  if (!L.all && !L.each && !L.maxUsd && !L.dry) return order.side === 'sell' ? null : key;
  const symbol = String(order.symbol || '').toUpperCase(), qty = +order.qty || 0;
  // When the positions can't be read a sell counts as closing and a buy as opening, as on paused days.
  const held = await summarize(userId, account).then(a => +a.positions.find(x => x.symbol === symbol)?.qty || 0, () => null);
  const closing = order.side === 'sell' ? held === null || held > 0 : held < 0 && qty > 0 && qty <= -held + 1e-6;
  if (closing && !(L.dry && REBALANCE.test(String(source)))) return null;
  const px = +order.notional > 0 ? null : +order.limitPrice || +order.limit_price || (L.maxUsd || L.dry ? await price(symbol).catch(() => null) : null);
  const worth = optionWorth({ ...order, limitPrice: order.limitPrice || order.limit_price }), value = worth !== undefined ? worth : +order.notional > 0 ? +order.notional : px ? qty * px : null;
  if (!closing) {
    if (L.maxUsd && worth === null) throw stop('Automatic options orders need a limit price, so your limit for one order can be checked.', 'auto');
    if (L.maxUsd && value > L.maxUsd + 1e-6) throw stop(`This automatic order of $${value.toFixed(2)} is over your limit of $${L.maxUsd} for one automatic order.`, 'auto');
    const day = nyTime(t).day;
    if (!order.counted && L.each && (await one(COUNT + ONE, userId, day, key)).n >= L.each) throw overOne(L.each);
    if (!order.counted && L.all && (await one(COUNT, userId, day)).n >= L.all) throw overAll(L.all);
  }
  if (L.dry) {
    const day = nyTime(t).day, side = order.side === 'sell' ? 'sell' : 'buy';
    // Once a day per automation, symbol and side: a bot that looks every minute would otherwise fill the list.
    await run(`INSERT INTO risk_log (user_id, day, kind, detail, at) SELECT ?, ?, 'dry', ?, ? WHERE NOT EXISTS (SELECT 1 FROM risk_log WHERE user_id = ? AND day = ? AND kind = 'dry' AND json_extract(detail, '$.key') = ? AND json_extract(detail, '$.symbol') = ? AND json_extract(detail, '$.side') = ?)`,
      userId, day, JSON.stringify({ key, account, symbol, side, qty: qty || null, value: value == null ? null : +value.toFixed(2), why: String(order.why || '').slice(0, 300) }), t, userId, day, key, symbol, side);
    // The words matter: a strategy reads "position" in an error as "sold elsewhere" and forgets it (src/rotation/runner.js).
    throw Object.assign(stop('Dry run: written down in Risk controls, nothing was sent.', 'dry'), { paused: true, dryRun: true });
  }
  return key;
}

/** Counts an automatic order as it leaves. An order the broker refuses also counts, so an automation that repeats itself is stopped too. */
export async function countAuto(userId, key, { account, symbol, side }, t = now()) {
  const s = await autoOf(userId), L = limitsFor(s, key), day = nyTime(t).day, detail = JSON.stringify({ key, account, symbol, side });
  const conds = [], more = [];
  if (L.all) { conds.push(`(${COUNT}) < ?`); more.push(userId, day, L.all); }
  if (L.each) { conds.push(`(${COUNT}${ONE}) < ?`); more.push(userId, day, key, L.each); }
  const r = await run(`INSERT INTO risk_log (user_id, day, kind, detail, at) SELECT ?, ?, 'auto', ?, ?${conds.length ? ' WHERE ' + conds.join(' AND ') : ''}`, userId, day, detail, t, ...more);
  if (!r.changes) throw L.each && (await one(COUNT + ONE, userId, day, key)).n >= L.each ? overOne(L.each) : overAll(L.all);
}

/** For Risk controls: the settings, today's count, the automations of the last 30 days and the dry-run list. */
export async function autoView(userId, t = now()) {
  const s = await autoOf(userId), day = nyTime(t).day, since = nyTime(t - 30 * 864e5).day;
  const [seen, dry, { catalogue }, { namer }, bots, rules, hooks] = await Promise.all([
    all("SELECT json_extract(detail, '$.key') k, MAX(at) at FROM risk_log WHERE user_id = ? AND day >= ? AND kind IN ('auto', 'dry') GROUP BY k", userId, since),
    all("SELECT detail, at FROM risk_log WHERE user_id = ? AND kind = 'dry' ORDER BY id DESC LIMIT 30", userId),
    import('./posstrategy.js'), import('./why.js'),
    all('SELECT id, name FROM ai_bots WHERE user_id = ? ORDER BY id', userId), all('SELECT id, name FROM strategies WHERE user_id = ? AND deployed IS NOT NULL ORDER BY id', userId),
    all('SELECT id, name FROM signal_hooks WHERE user_id = ? ORDER BY id', userId),
  ]);
  const own = Object.fromEntries([...bots.map(b => ['aibot:' + b.id, b.name]), ...rules.map(b => ['bot:' + b.id, b.name]), ...hooks.map(b => ['webhook:' + b.id, b.name])]);
  for (const x of await catalogue(userId)) if (/:/.test(x.key)) own[x.key] = x.name;
  const nameOf = await namer(userId), name = k => String(own[k] || { conditional: 'Conditional orders', webhook: 'Webhooks' }[k] || nameOf(k)).slice(0, 80);
  const today = Object.fromEntries((await all("SELECT json_extract(detail, '$.key') k, COUNT(*) n FROM risk_log WHERE user_id = ? AND day = ? AND kind = 'auto' GROUP BY k", userId, day)).map(r => [r.k, r.n]));
  const keys = [...new Set([...Object.keys(s.one), ...seen.sort((a, b) => b.at - a.at).map(r => r.k), ...Object.keys(own)])].slice(0, 200);
  return { settings: s, today: Object.values(today).reduce((a, n) => a + n, 0), list: keys.map(k => ({ key: k, name: name(k), today: today[k] || 0 })),
    dry: dry.map(r => { const d = JSON.parse(r.detail); return { at: r.at, name: name(d.key), account: d.account, symbol: d.symbol, side: d.side, qty: d.qty, value: d.value, why: d.why }; }) };
}
