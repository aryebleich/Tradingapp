// MB-06 (docs/PRO_SPEC.md): price bars in a smaller form for the network, used by the server (GET /api/alpaca/data/bars?compact=1)
// and unpacked in the browser. Each column holds whole-number differences: the time from the bar before (in seconds), the
// open from the close before, the close from the open, and how far the high and low stick out. Nothing is rounded: when a
// price can't be kept exactly the rows are sent as they are.
const decimals = x => { const s = String(x); if (s.includes('e')) return 99; const i = s.indexOf('.'); return i < 0 ? 0 : s.length - i - 1; };
export function pack(rows) {
  if (!Array.isArray(rows) || rows.length < 2) return rows;
  let k = 0, top = 0;
  for (const r of rows) for (const x of [r.o, r.h, r.l, r.c]) { if (typeof x !== 'number') return rows; k = Math.max(k, decimals(x)); top = Math.max(top, Math.abs(x)); }
  if (k > 9 || top * 10 ** k > 2 ** 50) return rows;
  const m = 10 ** k, I = x => Math.round(x * m), out = { k, t: [], o: [], h: [], l: [], c: [], v: [] };
  let t0 = 0, c0 = 0;
  for (const r of rows) {
    const t = Date.parse(r.t) / 1000, o = I(r.o), c = I(r.c);
    if (!Number.isInteger(t)) return rows;
    out.t.push(t - t0); out.o.push(o - c0); out.c.push(c - o); out.h.push(I(r.h) - Math.max(o, c)); out.l.push(Math.min(o, c) - I(r.l)); out.v.push(r.v || 0);
    t0 = t; c0 = c;
  }
  return out;
}
/** Rows { t (ms), o, h, l, c, v } from a packed or a plain answer. */
export function unpack(p) {
  if (Array.isArray(p)) return p.map(r => ({ t: Date.parse(r.t), o: +r.o, h: +r.h, l: +r.l, c: +r.c, v: +r.v || 0 }));
  if (!p?.t) return [];
  const m = 10 ** p.k, out = [];
  let t = 0, c = 0;
  for (let i = 0; i < p.t.length; i++) {
    t += p.t[i]; const o = c + p.o[i]; c = o + p.c[i];
    out.push({ t: t * 1000, o: o / m, h: (Math.max(o, c) + p.h[i]) / m, l: (Math.min(o, c) - p.l[i]) / m, c: c / m, v: p.v[i] });
  }
  return out;
}
