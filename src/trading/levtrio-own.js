// BTOOL-01: the leveraged ETF trio on a member's own broker (SnapTrade). Brightolio picks the funds and watches the
// trailing stop and the 3:30 close, but it can't trade there by itself: the member reviews and confirms the buys, and
// gets a notice when it is time to sell. Needs the same finished paper days as the automatic version.
import express from 'express';
import { all, now } from '../core/db.js';
import { getSetting, setSetting } from '../core/settings.js';
import { rateLimit, requireUser } from '../core/auth.js';
import { toolOn } from '../admin/brokertools.js';
import { nyTime } from '../core/time.js';
import { isTradingDay } from '../market/market-calendar.js';
import { notifyUser } from '../messaging/notify-user.js';
import { accountSummary, lastPrice } from './brokers.js';
import { makePlan, onSent, ownAccounts, fitCash } from './orderplan.js';
import { RISK_NOTE } from './leveraged.js';
import { pickTrio, depsFor, paperDays, configFor, PAPER_DAYS, PICKS, LAST_BUY, SELL_AT } from './levtrio.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status }), r2 = x => Math.round(x * 100) / 100, K = 'levtrio_own';
const EMPTY = { day: null, positions: [], out: [] };
const load = async userId => ({ ...structuredClone(EMPTY), ...structuredClone(await getSetting(userId, K, null) || {}) });
const save = (userId, v) => setSetting(userId, K, v);

export async function ownView(userId) {
  const accounts = (await ownAccounts(userId, 'ownStrategies')).map(a => ({ id: a.id, name: a.name })), st = await load(userId);
  return accounts.length || st.positions.length ? { accounts, positions: st.positions, minutes: nyTime().minutes } : null;
}
/** One minute of watching: a notice when a fund falls to its stop, and at 3:30 PM for whatever is still open. Never sells. */
export async function tickOwn(t = now(), { price = lastPrice, notify = notifyUser } = {}) {
  if (!toolOn('ownStrategies')) return 0;
  const n = nyTime(t); let k = 0;
  for (const r of await all("SELECT user_id FROM user_settings WHERE k = ? AND v LIKE '%\"qty\"%'", K)) {
    const st = await load(r.user_id); let changed = false; const tell = [];
    for (const p of st.positions) {
      const px = await price(p.symbol, r.user_id).catch(() => 0); if (!(px > 0)) continue;
      if (px > p.high) { p.high = px; changed = true; }
      if (px <= p.high * (1 - p.trail / 100) && p.told !== n.day) { p.told = n.day; changed = true; tell.push(`${p.symbol} fell ${p.trail}% from its high, to about $${r2(px)}.`); }
    }
    if (n.minutes >= SELL_AT && st.positions.length && st.closeTold !== n.day) { st.closeTold = n.day; changed = true; tell.push(`It is 3:30 PM New York time: the plan sells ${st.positions.map(p => p.symbol).join(', ')} now.`); }
    if (changed) await save(r.user_id, st);
    if (tell.length) { k++; await notify(r.user_id, `Leveraged ETF trio: ${tell.join(' ')} Nothing is sold until you confirm it: open Leveraged ETF trio and tap Review the sale.`).catch(() => {}); }
  }
  return k;
}
onSent('trio-buy', async (userId, meta, results) => {
  const st = await load(userId), day = nyTime().day; if (st.day !== day) st.out = [];
  for (const r of results.filter(x => (x.ok || x.unsure) && x.side === 'buy')) { const px = r.price || meta.prices[r.symbol]; st.positions.push({ account: r.account, symbol: r.symbol, qty: r.qty, entry: px, high: px, trail: meta.trail, at: now() }); }
  await save(userId, { ...st, day });
});
onSent('trio-sell', async (userId, meta, results) => {
  const st = await load(userId), sold = results.filter(x => x.ok);
  st.positions = st.positions.filter(p => !sold.some(r => r.symbol === p.symbol && r.account === p.account)); st.out = [...new Set([...st.out, ...sold.map(r => r.symbol)])];
  await save(userId, st);
});

export const trioOwnRouter = (() => { // mounted under /api/levtrio-own
  const r = express.Router(); r.use(requireUser);
  r.post('/buy', async (req, res) => {
    const u = req.user.id, dollars = Number(req.body?.dollars), account = String(req.body?.account || ''), t = nyTime();
    if (!rateLimit('trioown:' + u, 10, 600e3)) throw bad('Too many tries. Wait a few minutes.', 429);
    if (!(await ownAccounts(u, 'ownStrategies')).some(a => a.id === account)) throw bad('Pick one of your linked broker accounts', 409);
    if (req.body?.understood !== true) throw bad('Tick the box to confirm you understand the risk.');
    if (!Number.isFinite(dollars) || dollars < 50 || dollars > 1e6) throw bad('Enter an amount of $50 or more');
    const done = await paperDays(u); if (done < PAPER_DAYS) throw bad(`Run it on paper first: ${done} of ${PAPER_DAYS} finished paper days.`, 409);
    if (!isTradingDay(t.day) || t.minutes < 575 || t.minutes >= LAST_BUY) throw bad('The trio buys from 9:35 AM to 3:20 PM New York time on trading days.', 409);
    const st = await load(u), n = PICKS - st.positions.length; if (n < 1) throw bad('Three funds are open already. Sell one first.', 409);
    const cash = (await accountSummary(u, account)).cash; if (cash < dollars) throw bad('This account does not have that much free cash.', 409);
    const picks = pickTrio((await depsFor(u, 'paper').scan(Date.now())).rows || [], { exclude: st.day === t.day ? st.out : [], held: st.positions.map(p => p.symbol), n });
    if (!picks.length) throw bad('No fund passes the checks right now, so the plan holds cash.', 409);
    const each = dollars / picks.length, { orders } = fitCash(picks.map(p => ({ account, symbol: p.symbol, side: 'buy', qty: Math.floor(each / p.price), price: p.price, why: `Leveraged ETF trio: ${p.why}.` })).filter(o => o.qty > 0), { [account]: cash });
    if (!orders.length) throw bad('That amount buys less than one share of these funds.', 409);
    res.json(await makePlan(u, 'trio-buy', 'Leveraged ETF trio', orders, { trail: (await configFor(u)).trailPct, prices: Object.fromEntries(orders.map(o => [o.symbol, o.price])), note: `${RISK_NOTE} You sell these yourself: we send a notice at the trailing stop and at 3:30 PM, and a price can fall further before you confirm.` }));
  });
  r.post('/sell', async (req, res) => {
    const u = req.user.id, st = await load(u); if (!st.positions.length) throw bad('Nothing is open.', 409);
    const own = new Set((await ownAccounts(u, 'ownStrategies')).map(a => a.id)), keep = [], orders = [];
    for (const p of st.positions) {
      if (!own.has(p.account)) { keep.push(p); continue; }
      const have = Math.floor(+(await accountSummary(u, p.account)).positions.find(x => x.symbol === p.symbol)?.qty || 0);
      if (!have && now() - p.at > 864e5) continue; // sold somewhere else
      keep.push(p); orders.push({ account: p.account, symbol: p.symbol, side: 'sell', qty: have ? Math.min(have, p.qty) : p.qty, why: 'Leveraged ETF trio: you closed today\'s position.' });
    }
    if (keep.length !== st.positions.length) await save(u, { ...st, positions: keep });
    if (!orders.length) throw bad('These funds are not in your linked accounts any more.', 409);
    res.json(await makePlan(u, 'trio-sell', 'Sell the trio', orders));
  });
  return r;
})();
