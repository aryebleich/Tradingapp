// SCAN-02 (registry S-04, S-05, S-06, S-07): one-tap scanner presets. Pure functions over daily bars
// ({ c, h, l, v } per bar, oldest first); the route in src/market/scanner.js loads the bars and runs them.
// Each preset finds candidates and says why; none says what to buy. Penny stocks carry liquidity and risk notes.
const r2 = (x, d = 2) => (x == null || !Number.isFinite(x) ? null : +x.toFixed(d));
const avg = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const sma = (c, n) => (c.length >= n ? avg(c.slice(-n)) : null);

export const PENNY_MAX = 5, THIN_DOLLARS = 1e6;
export const PRESETS = {
  unusual: { name: 'Unusual volume', about: "Today's volume at least twice its 20-day average.", needsVolume: true,
    note: 'Heavy volume shows strong interest, not its direction: it comes with falls as often as with rises.' },
  high52: { name: '52-week high', about: 'Closing at or within 2% of its highest close of the past year.',
    note: 'Stocks at a high can keep rising or turn back; a breakout is not a promise of more.' },
  range: { name: 'Range breakout', about: 'Closing above the top of a tight 20-day range (the range under 12% wide).',
    note: 'Many breakouts fail and fall back into the range. A stop below the range limits the loss.' },
  momentum: { name: 'Momentum', about: 'Up at least 10% over 3 months, above its 50-day average, which is above its 200-day.',
    note: 'Momentum can reverse quickly, often after the strongest runs.' },
  penny: { name: 'Penny stocks', about: `Active stocks under $${PENNY_MAX}, with how much trades each day.`, needsVolume: true, list: 'actives',
    note: `Penny stocks are risky: prices jump on little news, spreads are wide, some trade too thinly to sell quickly (thin: under $${THIN_DOLLARS / 1e6}M a day), and some are targets of pump-and-dump schemes. Paper trading first is wise.` },
};

// One symbol against one preset: { match, ...the figures shown, why } or { match: false, reason }.
export function check(id, bars) {
  const P = PRESETS[id]; if (!P) throw Object.assign(new Error('Unknown preset'), { status: 400 });
  if (!bars?.length || bars.length < 21) return { match: false, reason: 'not enough data' };
  const c = bars.map(b => b.c), v = bars.map(b => b.v), n = c.length - 1, px = c[n], prev = c[n - 1];
  const base = { price: r2(px), changePct: prev ? r2((px / prev - 1) * 100) : null };
  const hasVol = v.every(x => Number.isFinite(x));
  if (P.needsVolume && !hasVol) return { ...base, match: false, reason: 'needs volume data' };
  const avgVol = hasVol ? avg(v.slice(n - 20, n)) : null, relVol = avgVol ? r2(v[n] / avgVol, 1) : null;
  if (id === 'unusual') return { ...base, relVol, match: relVol != null && relVol >= 2, why: relVol != null ? `volume ${relVol}× its 20-day average` : '' };
  if (id === 'high52') {
    const yr = c.slice(Math.max(0, n - 251), n), hi = Math.max(...yr), off = r2((px / hi - 1) * 100);
    return { ...base, high: r2(hi), offHighPct: off, match: c.length >= 120 && px >= hi * 0.98, why: px >= hi ? 'a new 52-week closing high' : `${Math.abs(off)}% under its 52-week high` };
  }
  if (id === 'range') {
    const win = bars.slice(n - 20, n), top = Math.max(...win.map(b => b.h ?? b.c)), low = Math.min(...win.map(b => b.l ?? b.c)), width = r2((top / low - 1) * 100, 1);
    return { ...base, rangeTop: r2(top), rangePct: width, match: width <= 12 && px > top, why: `closed above its 20-day range (${width}% wide) at ${r2(top)}` };
  }
  if (id === 'momentum') {
    const roc3 = c.length > 63 ? r2((px / c[n - 63] - 1) * 100, 1) : null, s50 = sma(c, 50), s200 = sma(c, 200);
    return { ...base, roc3m: roc3, match: roc3 != null && roc3 >= 10 && s50 != null && s200 != null && px > s50 && s50 > s200, why: roc3 != null ? `up ${roc3}% over 3 months` : '' };
  }
  // penny
  const dollars = avgVol != null ? Math.round(avgVol * avg(c.slice(n - 20, n))) : null, thin = dollars == null || dollars < THIN_DOLLARS;
  return { ...base, dollarVolume: dollars, thin, match: px > 0 && px < PENNY_MAX, why: `${thin ? 'thinly traded' : 'trades'} about $${dollars == null ? '?' : (dollars / 1e6).toFixed(1)}M a day` };
}

// Every symbol: the matches first (by the preset's own measure), then the rest with their reason.
export function runPreset(id, barsBySymbol) {
  const key = { unusual: 'relVol', high52: 'offHighPct', range: 'changePct', momentum: 'roc3m', penny: 'dollarVolume' }[id];
  const rows = Object.entries(barsBySymbol || {}).map(([symbol, b]) => ({ symbol, ...check(id, b) }));
  return rows.sort((a, b) => (b.match - a.match) || ((b[key] ?? -1e15) - (a[key] ?? -1e15)));
}

// AITOOLS-04 (registry A-04): why a symbol matched, as the figures every preset uses, from the same bars.
// bars: [{ c, h, l, v, t }] oldest first. Each figure is null when the bars cannot give it.
export function explain(bars) {
  if (!bars?.length || bars.length < 21) return null;
  const c = bars.map(b => b.c), n = c.length - 1, last = bars[n], px = c[n];
  const v = bars.map(b => b.v), hasVol = v.every(x => Number.isFinite(x)), avgVol = hasVol ? avg(v.slice(n - 20, n)) : null;
  const yr = c.slice(Math.max(0, n - 251), n), hi = yr.length ? Math.max(...yr) : null;
  const win = bars.slice(n - 20, n), top = Math.max(...win.map(b => b.h ?? b.c)), low = Math.min(...win.map(b => b.l ?? b.c));
  const s50 = sma(c, 50), s200 = sma(c, 200);
  return {
    bar: { t: last.t || null, open: r2(last.o), high: r2(last.h), low: r2(last.l), close: r2(px), volume: hasVol ? last.v : null },
    changePct: c[n - 1] ? r2((px / c[n - 1] - 1) * 100) : null,
    relVol: avgVol ? r2(last.v / avgVol, 1) : null, avgVolume: avgVol ? Math.round(avgVol) : null,
    high52: hi != null && c.length >= 120 ? r2(hi) : null, offHighPct: hi != null && c.length >= 120 ? r2((px / hi - 1) * 100) : null,
    range20: { top: r2(top), low: r2(low), widthPct: r2((top / low - 1) * 100, 1) },
    roc3m: c.length > 63 ? r2((px / c[n - 63] - 1) * 100, 1) : null, sma50: r2(s50), sma200: r2(s200),
    lines: [
      avgVol ? `Volume ${r2(last.v / avgVol, 1)}× its 20-day average.` : null,
      hi != null && c.length >= 120 ? (px >= hi ? 'A new 52-week closing high.' : `${Math.abs(r2((px / hi - 1) * 100))}% under its 52-week closing high of ${r2(hi)}.`) : null,
      `The 20-day range was ${r2(low)} to ${r2(top)} (${r2((top / low - 1) * 100, 1)}% wide); it closed ${px > top ? 'above' : px < low ? 'below' : 'inside'} it.`,
      c.length > 63 ? `${r2((px / c[n - 63] - 1) * 100, 1) >= 0 ? 'Up' : 'Down'} ${Math.abs(r2((px / c[n - 63] - 1) * 100, 1))}% over 3 months.` : null,
      s50 != null && s200 != null ? `Price ${px > s50 ? 'above' : 'below'} its 50-day average (${r2(s50)}), which is ${s50 > s200 ? 'above' : 'below'} its 200-day (${r2(s200)}).` : null,
    ].filter(Boolean),
  };
}
