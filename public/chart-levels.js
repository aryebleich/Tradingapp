// C-17, C-19 (docs/PRO_SPEC.md): volume by price, and support and resistance found from three things: turns of the price,
// prices where much was traded, and round numbers. Each level is scored by how often the price respected it. Pure functions.
import { pivots } from './chartai.js';
import { atr } from './chart-types.js';

/** Volume at each price. Each bar's volume is spread over its range. area: the share of volume in the value area (70%). */
export function profile(bars, { rows = 40, area = 70, from = 0, to = bars.length } = {}) {
  let lo = Infinity, hi = -Infinity; for (let i = from; i < to; i++) { const x = bars[i]; if (x.l < lo) lo = x.l; if (x.h > hi) hi = x.h; }
  const step = (hi - lo) / rows; if (!(step > 0)) return null; const v = Array(rows).fill(0), up = Array(rows).fill(0), at = p => Math.max(0, Math.min(rows - 1, Math.floor((p - lo) / step)));
  for (let i = from; i < to; i++) { const x = bars[i], vol = x.v || 0; if (!vol) continue; const a = at(x.l), z = at(x.h), each = vol / (z - a + 1); for (let k = a; k <= z; k++) { v[k] += each; if (x.c >= x.o) up[k] += each; } }
  const total = v.reduce((s, x) => s + x, 0); if (!(total > 0)) return null; const max = Math.max(...v), poc = v.indexOf(max); let a = poc, z = poc, got = v[poc];
  while (got < total * area / 100 && (a > 0 || z < rows - 1)) { const dn = a > 0 ? v[a - 1] : -1, u = z < rows - 1 ? v[z + 1] : -1; if (u >= dn) got += v[++z]; else got += v[--a]; }
  // Busy and thin prices: a row that stands out from the two on each side.
  const avg = total / rows, high = [], low = [], near = k => [k - 2, k - 1, k + 1, k + 2].filter(j => j >= 0 && j < rows).map(j => v[j]);
  for (let k = 0; k < rows; k++) { if (v[k] >= avg * 1.3 && near(k).every(n => v[k] >= n)) high.push(k); else if (k > 1 && k < rows - 2 && v[k] <= avg * 0.6 && near(k).every(n => v[k] <= n)) low.push(k); }
  return { lo, hi, step, rows, v, up, max, total, poc, from: a, to: z, area, high, low, price: k => lo + (k + 0.5) * step, row: at };
}

/** The distance between round numbers people watch at this price: 50 at 480, 5 at 48, 0.5 at 4.80. */
export const roundStep = p => { const m = 10 ** Math.floor(Math.log10(p)); return p / m >= 5 ? m : m / 2; };
/**
 * Support and resistance: [{ lo, hi, p, kind, score, held, tests, why, from }], nearest first. tests: how often the price came
 * to the level from one side; held: how often it turned back. The score says how well a level held before, not that it will.
 */
export function levels(bars, { max = 8, back = 500 } = {}) {
  const off = Math.max(0, bars.length - back), b = off ? bars.slice(off) : bars, last = b.at(-1)?.c; if (b.length < 30 || !(last > 0)) return [];
  const tol = Math.max((atr(b) || 0) * 0.5, last * 0.003), seeds = pivots(b).map(p => ({ p: p.p, i: p.i, swing: 1 })), vp = profile(b, { rows: 60 });
  if (vp) for (const k of vp.high) seeds.push({ p: vp.price(k), vol: vp.v[k] / vp.max });
  const step = roundStep(last), reach = step * 4; for (let r = Math.ceil((last - reach) / step) * step; r <= last + reach; r += step) if (r > 0) seeds.push({ p: +r.toFixed(6), round: +r.toPrecision(6) });
  seeds.sort((x, y) => x.p - y.p); const groups = [];
  for (const s of seeds) { const g = groups.at(-1); if (g && s.p - g.lo <= tol * 1.6) { g.hi = s.p; g.l.push(s); } else groups.push({ lo: s.p, hi: s.p, l: [s] }); }
  const out = [];
  for (const g of groups) {
    const mid = (g.lo + g.hi) / 2, half = Math.max((g.hi - g.lo) / 2, tol * 0.35), lo = mid - half, hi = mid + half, swings = g.l.filter(s => s.swing), vol = Math.max(0, ...g.l.map(s => s.vol || 0)), round = g.l.find(s => s.round)?.round;
    // Each visit: the price comes into the zone from one side, and leaves on that side (held) or on the other (broke).
    let side = 0, inside = false, held = 0, broke = 0;
    for (const x of b) { if (x.h >= lo && x.l <= hi && side) inside = true; const now = x.c > hi + tol * 2 ? 1 : x.c < lo - tol * 2 ? -1 : 0; /* a full usual bar away, so noise at the edge doesn't count */ if (!now) continue; if (inside && side) now === side ? held++ : broke++; else if (side && now !== side) broke++; side = now; inside = false; }
    const tests = held + broke; if (held < 2 || (!swings.length && !vol)) continue;
    const score = Math.round(100 * (0.5 * (held / tests) * Math.min(1, held / 5) + 0.2 * Math.min(1, swings.length / 4) + 0.2 * vol + (round ? 0.1 : 0)));
    const why = [swings.length ? `${swings.length} turn${swings.length === 1 ? '' : 's'}` : '', vol ? 'much volume' : '', round ? `round number ${round}` : ''].filter(Boolean);
    out.push({ type: 'zone', lo: +lo.toPrecision(7), hi: +hi.toPrecision(7), p: +mid.toPrecision(7), kind: mid < last ? 'support' : 'resistance', score, held, tests, why, from: off + (swings.length ? Math.min(...swings.map(s => s.i)) : 0) });
  }
  return out.sort((x, y) => y.score - x.score).filter((z, i, l) => !l.slice(0, i).some(q => Math.abs(q.p - z.p) < tol * 2)).slice(0, max).sort((x, y) => Math.abs(x.p - last) - Math.abs(y.p - last));
}
export const levelText = (z, fmt) => `${z.kind === 'support' ? 'Support' : 'Resistance'} ${fmt(z.lo)} to ${fmt(z.hi)}. Score ${z.score} of 100: the price turned back ${z.held} of ${z.tests} times (${z.why.join(', ')})`;
