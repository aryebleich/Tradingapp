// REPLAY-01 (registry T-17 and J-11): a past day bar by bar, to practice on, or the member's own closed trade drawn on
// the chart of its time. Practice buys and sells are counted in the browser only: nothing here places or stores an order.
import express from 'express';
import { all } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { nyTime, addDays, isCryptoSymbol, sessionTimes } from '../core/time.js';
import { roundTrips } from '../wealth/insights.js';
import * as D from '../alpaca/data.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status }), DAY = 864e5;
const SYM = /^[A-Z][A-Z0-9.]{0,6}$/, MAX_DAYS = 730;
// Large, heavily traded stocks and funds for "Surprise me": their price history has no empty stretches.
export const POOL = ['SPY', 'QQQ', 'IWM', 'DIA', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'AMD', 'NFLX', 'JPM', 'BAC', 'XOM', 'DIS', 'INTC', 'BA', 'WMT', 'COST', 'CRM', 'UBER', 'PLTR'];
const slim = b => (b || []).map(r => ({ t: Date.parse(r.t), o: r.o, h: r.h, l: r.l, c: r.c, v: r.v })).filter(r => r.t && r.c > 0);
const cache = new Map();
const keep = (k, v) => { cache.set(k, v); if (cache.size > 200) cache.delete(cache.keys().next().value); return v; };
const need = () => { if (!D.dataEnabled()) throw bad('Price history isn\'t available right now.', 503); };
const read = p => p.catch(e => { console.warn('replay', e.message); throw bad('Price history isn\'t available right now. Try again in a minute.', 503); });

export async function dayBars(symbol, day) {
  const k = `${symbol}|${day}`, hit = cache.get(k); if (hit) return hit;
  need();
  const s = sessionTimes(day); if (!s) throw bad('The market was closed that day. Pick another one.');
  const [five, daily] = await read(Promise.all([
    D.bars([symbol], { timeframe: '5Min', start: new Date(s.open).toISOString(), end: new Date(s.close - 1).toISOString(), limit: 200 }),
    D.bars([symbol], { timeframe: '1Day', start: addDays(day, -10), end: addDays(day, -1), limit: 10 }).catch(() => ({})),
  ]));
  const bars = slim(five?.[symbol]).filter(b => b.t >= s.open && b.t < s.close);
  if (bars.length < 12) throw bad(`There isn't enough price history for ${symbol} on that day.`, 404);
  return keep(k, { symbol, day, minutes: 5, prevClose: slim(daily?.[symbol]).at(-1)?.c ?? null, bars });
}
export function checkDay(day, t = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day + 'T12:00:00Z'))) throw bad('Pick a day.');
  const today = nyTime(t).day;
  if (day >= today) throw bad('Pick a day before today.');
  if (day < addDays(today, -MAX_DAYS)) throw bad('Pick a day in the last two years.');
  return day;
}
export async function surprise(t = Date.now(), rnd = Math.random) {
  need(); const today = nyTime(t).day; let last;
  for (let i = 0; i < 4; i++) {
    let day = addDays(today, -(5 + Math.floor(rnd() * 360))); while (!sessionTimes(day)) day = addDays(day, -1);
    try { return { ...(await dayBars(POOL[Math.floor(rnd() * POOL.length)], day)), mystery: true }; } catch (e) { last = e; if (e.status !== 404) break; }
  }
  throw last;
}
/** Every closing piece of one sell is one trade here: the first buy, the average price, the sell. */
export async function tradeReplay(userId, fillId, t = Date.now()) {
  const fills = await all('SELECT f.* FROM fills f JOIN fills x ON x.id = ? AND x.user_id = f.user_id AND x.account = f.account AND x.symbol = f.symbol WHERE f.user_id = ? ORDER BY f.at, f.id', fillId, userId);
  const parts = roundTrips(fills).filter(x => x.exitFill === fillId); if (!parts.length) throw bad('That trade isn\'t in your journal.', 404);
  const symbol = parts[0].symbol, crypto = isCryptoSymbol(symbol); if (!crypto && !SYM.test(symbol)) throw bad('Replay works for stocks, funds and crypto, not for options yet.');
  const qty = parts.reduce((s, x) => s + x.qty, 0), openedAt = Math.min(...parts.map(x => x.openedAt)), closedAt = parts[0].closedAt;
  const trade = { symbol, qty: +qty.toFixed(6), entry: parts.reduce((s, x) => s + x.entry * x.qty, 0) / qty, exit: parts[0].exit, pnl: +parts.reduce((s, x) => s + x.pnl, 0).toFixed(2), openedAt, closedAt };
  need();
  const held = closedAt - openedAt, intraday = held <= 2 * DAY, tf = intraday ? '5Min' : '1Day';
  const from = intraday ? openedAt - (crypto ? 3 : 2) * 3600e3 : openedAt - 45 * DAY, to = Math.min(t, intraday ? closedAt + 2 * 3600e3 : closedAt + 30 * DAY);
  const got = await read(D.bars([symbol], { timeframe: tf, start: new Date(from).toISOString(), end: new Date(to).toISOString(), limit: 1500 }));
  const bars = slim(got?.[symbol]); if (bars.length < 3) throw bad('There isn\'t enough price history for this trade.', 404);
  // Daily bars carry the start of their day, so the bar of a fill is the last one that started before it.
  const at = x => { let i = 0; while (i + 1 < bars.length && bars[i + 1].t <= x) i++; return i; };
  const entryBar = at(openedAt), exitBar = Math.max(entryBar, at(closedAt)), during = bars.slice(entryBar, exitBar + 1);
  // Prices are adjusted for splits and dividends; the member's fills are not.
  const b = bars[entryBar], adjusted = trade.entry > b.h * 1.03 || trade.entry < b.l * 0.97;
  const best = Math.max(trade.exit, ...during.map(x => x.h)), worst = Math.min(trade.exit, ...during.map(x => x.l));
  return { symbol, minutes: intraday ? 5 : 1440, bars, trade: { ...trade, entry: +trade.entry.toFixed(4) }, entryBar, exitBar, adjusted, during: adjusted ? null : { best, worst, bestPnl: +((best - trade.entry) * qty).toFixed(2), worstPnl: +((worst - trade.entry) * qty).toFixed(2) } };
}

export const replayRouter = (() => { // mounted under /api/market-replay
  const r = express.Router(); r.use(requireUser);
  r.use((req, res, next) => (rateLimit('replay:' + req.user.id, 60, 3600e3) ? next() : res.status(429).json({ error: 'That is a lot of replays for one hour. Try again a little later.' })));
  r.get('/', async (req, res) => {
    const symbol = String(req.query.symbol || '').trim().toUpperCase(); if (!SYM.test(symbol)) throw bad('Enter a stock or fund symbol, like AAPL.');
    res.json(await dayBars(symbol, checkDay(String(req.query.day || ''))));
  });
  r.get('/surprise', async (req, res) => res.json(await surprise()));
  r.get('/trade/:id', async (req, res) => { const id = Number(req.params.id); if (!Number.isInteger(id) || id < 1) throw bad('That trade isn\'t in your journal.', 404); res.json(await tradeReplay(req.user.id, id)); });
  return r;
})();
