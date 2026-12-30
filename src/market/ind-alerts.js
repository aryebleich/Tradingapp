// C-11 to C-14 (docs/PRO_SPEC.md): alerts on indicators: a price crossing an average, two averages crossing, RSI or MACD
// crossing a level, a Bollinger Band, an RSI divergence. The condition is checked on FINISHED bars only, with the same
// math as the chart (public/indicators.js), so an alert never fires on a bar that later changes. The scheduler asks every
// five minutes (src/market/price-alerts.js); alerts on the same symbol and timeframe share one request for prices.
import { compute, crossings } from '../../public/indicators.js';
import { patterns } from '../../public/chartai.js';
import { detect } from '../../public/patterns.js';
import { tfInfo, forming } from '../../public/chart-core.js';
import { nyParts, isTradingDay } from '../../public/market-calendar.js';

/** When a bar was finished: its end, or for a daily, weekly or monthly bar the moment it is no longer being made. */
const done = (b, info, sym, t) => !forming(b, info, sym, t);
/** The newest finished bar on which the condition came true and that was not reported before, or null. */
export function firedAt(a, c, bars, t = Date.now()) {
  const info = tfInfo(c.tf), b = (bars || []).filter((x, i, l) => i < l.length - 1 || done(x, info, a.symbol, t)); if (!info || b.length < 3) return null;
  const line = s => (s.price ? b.map(x => x.c) : 'v' in s ? s.v : compute(s.id, b, s.params).lines[s.line]?.values), n = b.length;
  let hits;
  if (c.pat) hits = patterns(b.slice(-260)).filter(p => p.key === c.pat).map(p => p.seen + Math.max(0, n - 260)).sort((x, y) => x - y); // the bar on which it could first be known
  else if (c.candle) hits = detect(b, n - 60).filter(p => p.name === c.candle).map(p => p.i);
  else if (c.div) hits = (compute('rsi', b, { ...c.a.params, divergence: 1 }).marks || []).filter(m => m.up === (c.div === 'bull')).map(m => m.seen);
  else { const x = line(c.a), y = line(c.b); if (!x || y === undefined) return null; hits = crossings(x, y).filter(m => m.up === (c.op === 'up')).map(m => m.i); }
  // Minutes and hours: bars finished in the last 20 minutes, so a late check misses nothing. Longer bars: only the newest.
  for (const i of hits.reverse()) {
    if (info.intraday ? b[i].t + info.ms < t - 20 * 60e3 : i !== n - 1) break;
    // Already reported, or already finished when the member set the alert.
    if (b[i].t <= (c.seen || 0) || (b[i].t <= a.created_at && !forming(b[i], info, a.symbol, a.created_at))) break;
    return b[i];
  }
  return null;
}
/** Outside market hours: crypto goes on, and stocks until 8 PM, so a daily close is reported the same evening. */
export function openFor(symbol, t = Date.now()) { if (symbol.includes('/')) return true; const p = nyParts(t); return isTradingDay(p.day) && p.minutes >= 570 && p.minutes < 1200; }
/** The bars an alert is checked on. Daily bars come from any price source; the rest need the market-data source. */
export async function tfBars(symbol, tf, userId) {
  if (tf === '1Day') return (await import('../trading/scripts.js')).dailyBars(symbol, 500, userId);
  const D = await import('../alpaca/data.js'), info = tfInfo(tf); if (!info || !D.dataEnabled()) return [];
  const start = new Date(Date.now() - Math.max(info.days, 14) * 864e5).toISOString().slice(0, 16) + ':00Z', r = (await D.barsKept(symbol, { timeframe: tf, start, limit: 10000 }))[symbol] || [];
  return r.map(x => ({ t: Date.parse(x.t), o: x.o, h: x.h, l: x.l, c: x.c, v: x.v || 0 }));
}
