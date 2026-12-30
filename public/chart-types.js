// C-03, C-04, C-05 (docs/PRO_SPEC.md): chart types that are not one mark per bar of time. Everything is worked out from the
// real bars, so changing a brick or a box never loads prices again. Heikin-Ashi keeps the bars and only draws averages;
// Renko and point and figure make their own rows: { t, t0, o, h, l, c, v, up } (t0 to t = the dates the row covers).
export { heikin } from './ws-core.js';
import { boxSize } from './ws-core.js';
export const BRICKS = new Set(['renko', 'pnf', 'range']), MAX_ROWS = 4000;

/** Average true range of the last bars (Wilder's smoothing). */
export function atr(b, n = 14) {
  let a = null, sum = 0;
  for (let i = 1; i < b.length; i++) { const x = b[i], p = b[i - 1].c, tr = Math.max(x.h - x.l, Math.abs(x.h - p), Math.abs(x.l - p)); if (i <= n) { sum += tr; a = sum / i; } else a = (a * (n - 1) + tr) / n; }
  return a;
}
/** The steps of price: by points or ATR every box is the same amount, by percent the same percent. small: the box asked for was too small to draw. */
export function ladder(b, { boxBy = 'atr', boxPts = null, boxPct = 1, boxAtr = 14 } = {}) {
  let hi = -Infinity, lo = Infinity; for (const x of b) { if (x.h > hi) hi = x.h; if (x.l < lo) lo = x.l; }
  if (boxBy === 'pct') { const want = boxPct / 100, least = lo > 0 ? Math.exp(Math.log(hi / lo) / 800) - 1 : 0, pct = Math.max(want, least), k = Math.log(1 + pct); return { by: 'pct', pct: pct * 100, small: least > want, at: i => Math.exp(i * k), of: p => Math.log(Math.max(p, 1e-9)) / k }; }
  const a = atr(b, boxAtr), want = boxBy === 'pts' && boxPts > 0 ? boxPts : a > 0 ? +a.toPrecision(2) : boxSize(b), least = (hi - lo) / 800, box = Math.max(want, least);
  return { by: boxBy === 'pts' && boxPts > 0 ? 'pts' : 'atr', box, small: least > want, at: i => i * box, of: p => p / box };
}
export const boxText = (L, fmt = String) => (L.by === 'pct' ? `${+L.pct.toFixed(2)}%` : fmt(L.box));
// The prices of a bar that count: its close, or its low and high in the order they most likely came.
const path = (x, hl) => (!hl ? [x.c] : x.c >= x.o ? [x.l, x.h] : [x.h, x.l]);
const up = p => Math.floor(p + 1e-7), down = p => Math.ceil(p - 1e-7);

/** Renko: a brick when price has moved one box past the last one; a turn needs two boxes. */
export function renko(b, look = {}) {
  if (!b.length) return { rows: [], L: null }; const L = ladder(b, look), hl = look.boxFrom === 'hl', rows = []; let top = Math.round(L.of(b[0].c)), bot = top, t0 = b[0].t, vol = 0;
  for (const x of b) {
    vol += x.v || 0; let first = rows.length; const add = (o, c) => rows.push({ t: x.t + (rows.length - first), t0, o: L.at(o), c: L.at(c), l: L.at(Math.min(o, c)), h: L.at(Math.max(o, c)), v: 0, up: c > o });
    for (const p of path(x, hl)) { const f = L.of(p); while (f >= top + 1 - 1e-7) { add(top, top + 1); bot = top; top++; } while (f <= bot - 1 + 1e-7) { add(bot, bot - 1); top = bot; bot--; } }
    if (rows.length > first) { const n = rows.length - first; for (let i = first; i < rows.length; i++) rows[i].v = vol / n; vol = 0; t0 = x.t; }
  }
  return { rows: rows.slice(-MAX_ROWS), L };
}
/** Point and figure: a column of X while price rises by boxes, of O while it falls; a turn needs `rev` boxes. */
export function pnf(b, look = {}) {
  if (!b.length) return { rows: [], L: null }; const L = ladder(b, look), rev = look.rev || 3, hl = look.boxFrom === 'hl', cols = [], start = Math.round(L.of(b[0].c)); let cur = null, month = null;
  for (const x of b) {
    const h = up(L.of(hl ? x.h : x.c)), l = down(L.of(hl ? x.l : x.c)), m = new Date(x.t).getUTCMonth(); let box = null;
    const make = (isUp, lo, hi) => { cols.push(cur = { up: isUp, lo, hi, t0: x.t, t: x.t, end: x.t, v: 0, marks: [] }); box = isUp ? lo : hi; };
    if (!cur) { if (h > start) make(true, start + 1, h); else if (l < start) make(false, l, start - 1); }
    else if (cur.up) { if (h > cur.hi) { box = cur.hi + 1; cur.hi = h; } else if (l <= cur.hi - rev) make(false, l, cur.hi - 1); }
    else if (l < cur.lo) { box = cur.lo - 1; cur.lo = l; } else if (h >= cur.lo + rev) make(true, cur.lo + 1, h);
    if (!cur) continue; cur.v += x.v || 0; if (box != null) { cur.end = x.t; if (month !== m) { if (month != null) cur.marks.push({ k: box, m }); month = m; } }
  }
  cols.forEach((c, i) => { const p = cols[i - 2]; c.o = L.at(c.up ? c.lo : c.hi); c.c = L.at(c.up ? c.hi : c.lo); c.l = L.at(c.lo); c.h = L.at(c.hi); if (p && c.up && c.hi > p.hi) c.sig = p.hi + 1; if (p && !c.up && c.lo < p.lo) c.sig = p.lo - 1; });
  return { rows: cols.slice(-MAX_ROWS), L };
}
/** CH-09: range bars: each bar covers the same distance from low to high, however long it takes. The way price went inside a
 *  bar of time is not known, so it is taken as open, the nearer end, the other end, close; a gap is filled with bars. */
export function range(b, look = {}) {
  if (!b.length) return { rows: [], L: null }; const L = ladder(b, look), size = L.by === 'pct' ? b.at(-1).c * L.pct / 100 : L.box, rows = [], fresh = (p, t) => ({ o: p, h: p, l: p, c: p, t, t0: t, v: 0 }); let cur = fresh(b[0].o, b[0].t);
  for (const x of b) {
    const from = rows.length;
    for (const p of [x.o, ...(x.c >= x.o ? [x.l, x.h] : [x.h, x.l]), x.c]) for (;;) {
      const top = cur.l + size, bot = cur.h - size, end = p >= top - 1e-9 ? top : p <= bot + 1e-9 ? bot : null; if (end == null) { cur.h = Math.max(cur.h, p); cur.l = Math.min(cur.l, p); cur.c = p; break; }
      cur.c = end; if (end === top) cur.h = top; else cur.l = bot; cur.t = x.t + (rows.length - from); cur.end = x.t; cur.up = cur.c >= cur.o; rows.push(cur); cur = fresh(end, x.t);
    }
    const n = rows.length - from + 1; for (let i = from; i < rows.length; i++) rows[i].v += (x.v || 0) / n; cur.v += (x.v || 0) / n;
  }
  if (cur.h > cur.l) rows.push({ ...cur, t: Math.max(b.at(-1).t, (rows.at(-1)?.t || 0) + 1), end: b.at(-1).t, up: cur.c >= cur.o, open: true });
  return { rows: rows.slice(-MAX_ROWS), L: { ...L, size } };
}
export const MONTH_MARK = '123456789ABC';
export const shape = (type, bars, look) => (type === 'renko' ? renko(bars, look) : type === 'range' ? range(bars, look) : pnf(bars, look));
/** What the chart says about itself, always on the chart, so an averaged price is never taken for a trade. */
export function typeNote(type, L, look, fmt) {
  if (type === 'heikin') return 'Heikin-Ashi: averaged prices, not trades';
  if (!L) return ''; const by = L.by === 'atr' ? ` (ATR ${look.boxAtr})` : '', small = L.small ? ', the smallest that fits' : '', from = look.boxFrom === 'hl' ? 'highs and lows' : 'closes';
  if (type === 'range') return `Range bars of ${boxText(L, fmt)}${by}${small}, estimated from the bars of the timeframe`;
  return type === 'renko' ? `Renko from ${from}: brick ${boxText(L, fmt)}${by}${small}` : `Point and figure from ${from}: box ${boxText(L, fmt)}${by}${small}, turn ${look.rev}`;
}
