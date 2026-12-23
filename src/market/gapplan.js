// Gap list and opening-range plan (GAP-01). The list: how far each active stock opened, or trades before the open,
// from the last close. The plan: the high and low of the first 5, 15 or 30 minutes, and once the price is above that
// high, a bracket (stop at the range low, target a chosen number of times the risk) for the member to review.
// Long side only. It never sends an order. Pure functions first, so they are tested without the network.
import { nyTime, nyAt } from '../core/time.js';
import { sessionOf } from './market-calendar.js';
import { feedLabel, LIQUID } from './extscan.js';
import { shared } from '../core/shared-cache.js';

const bad = m => Object.assign(new Error(m), { status: 400 }), r2 = x => Math.round(x * 100) / 100, px = x => (x < 1 ? Math.round(x * 1e4) / 1e4 : r2(x));
const dayOf = t => nyTime(typeof t === 'number' ? t : Date.parse(t)).day;
export const RANGES = [5, 15, 30];

// The close the gap is measured from. Before today's first bar exists, "dailyBar" is still yesterday's.
export const lastClose = (s, today) => (s?.dailyBar?.t && dayOf(s.dailyBar.t) < today ? +s.dailyBar.c : +s?.prevDailyBar?.c) || 0;
export function gapRows(snaps, now = Date.now(), { limit = 25, min = 1 } = {}) {
  const n = nyTime(now), rows = [];
  for (const [symbol, s] of Object.entries(snaps || {})) {
    const base = lastClose(s, n.day), last = +s?.latestTrade?.p, fresh = s?.latestTrade?.t && dayOf(s.latestTrade.t) === n.day;
    if (!(base > 0) || !(last >= 1) || !fresh) continue;
    const opened = n.minutes >= 570 && s.dailyBar?.t && dayOf(s.dailyBar.t) === n.day && +s.dailyBar.o > 0, from = opened ? +s.dailyBar.o : last, gapPct = r2((from / base - 1) * 100);
    if (Math.abs(gapPct) >= min) rows.push({ symbol, base: px(base), open: opened ? px(from) : null, last: px(last), gapPct, sincePct: opened ? r2((last / from - 1) * 100) : null });
  }
  return rows.sort((a, b) => Math.abs(b.gapPct) - Math.abs(a.gapPct)).slice(0, limit);
}

export function planFrom(bars, { open, range, last, risk, reward = 2, stretch = 2, now }) {
  const at = b => Date.parse(b.t), day = (bars || []).filter(b => at(b) >= open && at(b) < now), first = day.filter(b => at(b) < open + range * 60e3), ready = open + range * 60e3;
  if (now < ready) return { state: 'forming', readyAt: ready };
  if (!first.length) return { state: 'none', why: 'There were no trades in the opening range on this price feed.' };
  const high = Math.max(...first.map(b => +b.h)), low = Math.min(...first.map(b => +b.l));
  const vol = day.reduce((a, b) => a + (+b.v || 0), 0), vwap = vol > 0 ? day.reduce((a, b) => a + (+b.h + +b.l + +b.c) / 3 * (+b.v || 0), 0) / vol : null, offPct = vwap ? r2((last / vwap - 1) * 100) : null;
  const out = { high: px(high), low: px(low), last: px(last), vwap: vwap && px(vwap), offVwapPct: offPct, stretched: offPct != null && offPct > stretch, rangePct: r2((high / low - 1) * 100) };
  if (last <= low) return { ...out, state: 'below' };
  if (last <= high) return { ...out, state: 'inside' };
  const stop = px(low), per = px(last) - stop, qty = Math.floor(risk / per + 1e-9);
  return { ...out, state: 'broke', stop, target: px(px(last) + per * reward), perShare: r2(per), qty, loss: r2(qty * per), gain: r2(qty * per * reward), cost: r2(qty * px(last)) };
}

export async function gapList({ now = Date.now(), data } = {}) {
  return shared('gaplist', 60e3, 300e3, async () => {
    const D = data || await import('../alpaca/data.js'); if (D.dataEnabled && !D.dataEnabled()) return { available: false, reason: 'Live prices are not available right now.', rows: [] };
    const active = await D.mostActives('volume', 50).catch(() => null), symbols = [...new Set([...(active?.most_actives || []).map(x => x.symbol), ...LIQUID])].filter(s => /^[A-Z.]{1,6}$/.test(s)).slice(0, 80);
    const n = nyTime(now), s = sessionOf(n.day), phase = !s ? 'closed' : n.minutes < 240 ? 'early' : n.minutes < s.open ? 'pre' : n.minutes < s.close ? 'open' : 'over';
    return { available: true, phase, data: feedLabel(), asOf: now, rows: gapRows(await D.snapshots(symbols), now) };
  });
}
export async function gapPlan(q, { now = Date.now(), data } = {}) {
  const symbol = String(q.symbol || '').trim().toUpperCase(), range = +q.range || 15, num = (v, d, lo, hi, name) => { const x = v == null || v === '' ? d : +v; if (!(x >= lo && x <= hi)) throw bad(`${name} must be from ${lo} to ${hi}`); return x; };
  if (!/^[A-Z][A-Z.]{0,5}$/.test(symbol)) throw bad('Enter a US stock symbol'); if (!RANGES.includes(range)) throw bad('Choose 5, 15 or 30 minutes');
  const risk = num(q.risk, 50, 1, 1e6, 'The most to lose'), reward = num(q.reward, 2, 0.5, 10, 'Reward to risk'), stretch = num(q.stretch, 2, 0.1, 50, 'The VWAP limit');
  const n = nyTime(now), s = sessionOf(n.day), note = { symbol, range, risk, reward, stretch, data: feedLabel() };
  if (!s || n.minutes >= s.close) return { ...note, state: 'closed' };
  const open = nyAt(n.day, s.open); if (now < open + range * 60e3) return { ...note, state: 'forming', readyAt: open + range * 60e3 };
  const D = data || await import('../alpaca/data.js');
  const [b, snap] = await Promise.all([D.bars(symbol, { timeframe: '1Min', start: new Date(open).toISOString(), end: new Date(now).toISOString(), limit: 1000 }), D.snapshots(symbol)]), last = +snap?.[symbol]?.latestTrade?.p;
  if (!(last > 0) || !snap[symbol].latestTrade.t || Date.parse(snap[symbol].latestTrade.t) < open) return { ...note, state: 'none', why: 'No trade today on this price feed yet.' };
  return { ...note, ...planFrom(b?.[symbol], { open, range, last, risk, reward, stretch, now }), asOf: snap[symbol].latestTrade.t };
}
