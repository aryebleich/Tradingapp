// UX-03 (registry S-19): the market treemap on the Market Overview. The largest US companies grouped by
// sector, each box sized by the company's market value and coloured by today's move, so the whole market
// reads in one look. Market value = shares outstanding (SEC filings) × today's price, the same public facts
// as "Why the market moved"; the exact index weights are licensed (OWN-06), so this is not the index itself.
// No DOM work here except building the HTML string; the page measures the box and calls treemapHtml.

// Squarified treemap (Bruls, Huizing and van Wijk): boxes as close to square as the values allow.
// items: [{ value, ... }] (value > 0); returns [{ ...item, x, y, w, h }] filling the rectangle.
export function squarify(items, x, y, w, h) {
  const list = items.filter(i => i.value > 0).sort((a, b) => b.value - a.value);
  const total = list.reduce((a, i) => a + i.value, 0);
  if (!list.length || !(w > 0) || !(h > 0) || !(total > 0)) return [];
  const scale = (w * h) / total, out = [];
  let rest = list.map(i => ({ item: i, area: i.value * scale })), bx = x, by = y, bw = w, bh = h;
  const worst = (row, side) => {
    const s = row.reduce((a, r) => a + r.area, 0), mx = Math.max(...row.map(r => r.area)), mn = Math.min(...row.map(r => r.area));
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  while (rest.length) {
    const side = Math.min(bw, bh), row = [rest[0]];
    let k = 1;
    while (k < rest.length && worst([...row, rest[k]], side) <= worst(row, side)) row.push(rest[k++]);
    rest = rest.slice(k);
    const s = row.reduce((a, r) => a + r.area, 0);
    if (bw >= bh) { // a column on the left
      const cw = s / bh; let cy = by;
      for (const r of row) { const rh = r.area / cw; out.push({ ...r.item, x: bx, y: cy, w: cw, h: rh }); cy += rh; }
      bx += cw; bw -= cw;
    } else { // a row on top
      const rh = s / bw; let cx = bx;
      for (const r of row) { const rw = r.area / rh; out.push({ ...r.item, x: cx, y: by, w: rw, h: rh }); cx += rw; }
      by += rh; bh -= rh;
    }
  }
  return out;
}

// Today's move as one of seven colour steps (the legend under the map uses the same steps).
export const STEPS = [[-3, 'd3'], [-1.5, 'd2'], [-0.5, 'd1'], [0.5, 'z'], [1.5, 'u1'], [3, 'u2']];
export function tone(changePct) {
  if (changePct == null || !Number.isFinite(+changePct)) return 'na';
  for (const [lim, k] of STEPS) if (changePct < lim) return k;
  return 'u3';
}

export const money = v => (v >= 1e12 ? `$${(v / 1e12).toFixed(2)}T` : v >= 1e9 ? `$${(v / 1e9).toFixed(0)}B` : `$${Math.round(v / 1e6)}M`);
const pc = x => (x == null ? 'no move yet' : `${x >= 0 ? '+' : ''}${(+x).toFixed(2)}%`);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// The companies with a market value, by sector: [{ name, cap, changePct (value-weighted), companies }].
export function sectorsFor(categories) {
  return (categories || []).map(c => {
    const cos = (c.companies || []).filter(x => x.marketCap > 0);
    const cap = cos.reduce((a, x) => a + x.marketCap, 0), moved = cos.filter(x => x.changePct != null), mcap = moved.reduce((a, x) => a + x.marketCap, 0);
    return { name: c.name, cap, changePct: mcap ? Math.round(moved.reduce((a, x) => a + x.changePct * x.marketCap, 0) / mcap * 100) / 100 : null, companies: cos };
  }).filter(s => s.cap > 0);
}

// The map as HTML for a box of w × h pixels: one labelled group per sector, one link per company.
// Labels show only where they fit; every box has its full text in its aria-label and title.
export function treemapHtml(categories, w, h) {
  const secs = sectorsFor(categories);
  if (!secs.length) return '';
  const P = v => `${(v * 100).toFixed(3)}%`;
  return squarify(secs.map(s => ({ ...s, value: s.cap })), 0, 0, w, h).map(s => {
    // A sector box too small for its heading shows only its companies (the heading text stays in its label).
    const HEAD = s.h >= 48 && s.w >= 60 ? 18 : 0, inner = Math.max(0, s.h - HEAD), tiles = squarify(s.companies.map(c => ({ ...c, value: c.marketCap })), 0, 0, s.w, inner);
    const label = `${s.name}: ${money(s.cap)}, ${pc(s.changePct)} today`;
    return `<section class="tm-sec${HEAD ? '' : ' nohead'}" style="left:${P(s.x / w)};top:${P(s.y / h)};width:${P(s.w / w)};height:${P(s.h / h)}" aria-label="${esc(label)}">
      ${HEAD ? `<h3 class="tm-head" title="${esc(label)}">${esc(s.name)}${s.w > 150 ? ` <span class="tm-hp">${pc(s.changePct)}</span>` : ''}</h3>` : ''}
      <div class="tm-body">${tiles.map(t => {
        const big = t.w >= 46 && t.h >= 30, txt = `${t.name && t.name !== t.symbol ? t.name + ' (' + t.symbol + ')' : t.symbol}: ${pc(t.changePct)} today, market value ${money(t.marketCap)}`;
        return `<a class="tm-t tm-${tone(t.changePct)}" href="#/trade?symbol=${encodeURIComponent(t.symbol)}" style="left:${P(t.x / s.w)};top:${P(inner ? t.y / inner : 0)};width:${P(t.w / s.w)};height:${P(inner ? t.h / inner : 0)}" aria-label="${esc(txt)}" title="${esc(txt)}">${big ? `<b data-no-tr>${esc(t.symbol)}</b>${t.h >= 44 ? `<span>${pc(t.changePct)}</span>` : ''}` : ''}</a>`;
      }).join('')}</div></section>`;
  }).join('');
}

export function legendHtml() {
  const lab = ['−3% or less', '−1.5%', '−0.5%', 'flat', '+0.5%', '+1.5%', '+3% or more'];
  return `<div class="tm-legend" aria-label="Colours: today's move">${['d3', 'd2', 'd1', 'z', 'u1', 'u2', 'u3'].map((k, i) => `<span><i class="tm-${k}"></i>${lab[i]}</span>`).join('')}<span><i class="tm-na"></i>no price</span></div>`;
}
