// The drawings of the options pages (PRO-08): a line chart with a crosshair, open interest by strike, and the risk graph
// with strikes that can be dragged. Plain SVG, sized to its box, with a text description; every value is also in a table.
import { expectedMove, curve, rangeOf, isOpt, expirations } from './options-core.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f1 = v => +v.toFixed(1), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** Round numbers for an axis. */
export function ticks(lo, hi, n = 5) { const s = (hi - lo) / n; if (!(s > 0)) return [lo]; const p = 10 ** Math.floor(Math.log10(s)), k = s / p, st = (k > 5 ? 10 : k > 2 ? 5 : k > 1 ? 2 : 1) * p, out = []; for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) out.push(+v.toFixed(10)); return out; }
/** Draws again when the box changes width; stops when it leaves the page. */
function sized(box, draw) {
  box._ro?.disconnect(); let w = 0;
  const go = () => { const n = Math.round(box.clientWidth); if (n && n !== w) { w = n; draw(n); } };
  const ro = box._ro = new ResizeObserver(() => (box.isConnected ? requestAnimationFrame(go) : ro.disconnect())); ro.observe(box); go();
}
const pathOf = pts => { let d = '', up = true; for (const [x, y] of pts) { if (y == null) { up = true; continue; } d += `${up ? 'M' : 'L'}${f1(x)} ${f1(y)}`; up = false; } return d; };

/** series: [{ name, cls, pts: [[x, y|null]…] }]; marks: vertical lines [{ x, label }]. fx, fy: words for a value. */
export function lines(box, { series, marks = [], fx = String, fy = String, h = 220, label, dates = false }) {
  const all = series.flatMap(s => s.pts).filter(p => p[1] != null); if (!all.length) { box.innerHTML = '<p class="mu">Nothing to draw yet.</p>'; return; }
  const xs = all.map(p => p[0]), ys = all.map(p => p[1]); let lo = Math.min(...ys), hi = Math.max(...ys); const pad = (hi - lo || hi || 1) * 0.1; lo = Math.max(0, lo - pad); hi += pad; const x0 = Math.min(...xs), x1 = Math.max(...xs) > x0 ? Math.max(...xs) : x0 + 1;
  const legend = series.length > 1 ? `<div class="oc-legend">${series.map(s => `<span class="${s.cls}"><i></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  sized(box, w => {
    const L = 46, R = 10, T = 14, B = 24, X = v => L + (v - x0) / (x1 - x0) * (w - L - R), Y = v => T + (hi - v) / (hi - lo) * (h - T - B);
    box.innerHTML = `${legend}<div class="oc-in"><svg width="${w}" height="${h}" role="img" aria-label="${esc(label)}">${ticks(lo, hi, 4).map(v => `<line class="oc-grid" x1="${L}" x2="${w - R}" y1="${f1(Y(v))}" y2="${f1(Y(v))}"/><text class="oc-t" x="${L - 6}" y="${f1(Y(v) + 4)}" text-anchor="end">${esc(fy(v))}</text>`).join('')}
      ${(dates ? Array.from({ length: w > 520 ? 5 : 3 }, (_, i, a) => x0 + (x1 - x0) * i / ((w > 520 ? 5 : 3) - 1)) : ticks(x0, x1, w > 520 ? 7 : 4)).map((v, i, a) => `<text class="oc-t" x="${f1(X(v))}" y="${h - 6}" text-anchor="${dates && !i ? 'start' : dates && i === a.length - 1 ? 'end' : 'middle'}">${esc(fx(v))}</text>`).join('')}
      ${marks.filter(m => m.x >= x0 && m.x <= x1).map(m => `<line class="oc-mark" x1="${f1(X(m.x))}" x2="${f1(X(m.x))}" y1="${T}" y2="${h - B}"/><text class="oc-t" x="${f1(X(m.x) + 4)}" y="${T + 8}">${esc(m.label)}</text>`).join('')}
      ${series.map(s => `<path class="oc-line ${s.cls}" d="${pathOf(s.pts.map(p => [X(p[0]), p[1] == null ? null : Y(p[1])]))}"/>${s.dots ? s.pts.filter(p => p[1] != null).map(p => `<circle class="oc-dot ${s.cls}" r="4" cx="${f1(X(p[0]))}" cy="${f1(Y(p[1]))}"/>`).join('') : ''}`).join('')}
      <line class="oc-cross" y1="${T}" y2="${h - B}" hidden/></svg><div class="oc-tip" hidden></div></div>`;
    const at = [...new Set(xs)].sort((a, b) => a - b), svg = box.querySelector('svg'), tip = box.querySelector('.oc-tip'), cr = box.querySelector('.oc-cross');
    const show = e => { const px = e.clientX - svg.getBoundingClientRect().left, v = x0 + (px - L) / (w - L - R) * (x1 - x0), k = at.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)); cr.removeAttribute('hidden'); cr.setAttribute('x1', X(k)); cr.setAttribute('x2', X(k)); tip.hidden = false; tip.innerHTML = `<b>${esc(fx(k))}</b>${series.map(s => { const p = s.pts.find(q => q[0] === k); return p && p[1] != null ? `<span class="${s.cls}"><i></i>${esc(s.name)} <b>${esc(fy(p[1]))}</b></span>` : ''; }).join('')}`; const tw = tip.offsetWidth; tip.style.left = clamp(X(k) + 12 + tw > w ? X(k) - tw - 12 : X(k) + 12, 0, Math.max(0, w - tw)) + 'px'; };
    svg.onpointermove = svg.onpointerdown = show; svg.onpointerleave = () => { tip.hidden = true; cr.setAttribute('hidden', ''); };
  });
}

/** Calls to the right, puts to the left, one bar a strike. rows: [{ k, c, p }], highest strike first. */
export function strikes(box, { rows, marks = {}, what = 'Open interest' }) {
  if (!rows.some(r => r.c || r.p)) { box.innerHTML = `<p class="mu">No ${what.toLowerCase()} reported for this date yet.</p>`; return; }
  const top = Math.max(...rows.map(r => Math.max(r.c, r.p))), n = v => v.toLocaleString('en-US'), w = v => (v ? Math.max(1, v / top * 100) : 0);
  box.innerHTML = `<div class="oc-legend"><span class="s2"><i></i>Puts</span><span class="s1"><i></i>Calls</span></div><div class="oc-bars" role="table" aria-label="${esc(what)} by strike"><div class="oc-row oc-h" role="row"><span role="columnheader">Puts</span><span role="columnheader">Strike</span><span role="columnheader">Calls</span></div>${rows.map(r => `<div class="oc-row${marks[r.k] ? ' on' : ''}" role="row"><span role="cell"><em>${n(r.p)}</em><i class="s2" style="width:${w(r.p)}%"></i></span><b role="cell">${n(r.k)}${marks[r.k] ? `<small>${esc(marks[r.k])}</small>` : ''}</b><span role="cell"><i class="s1" style="width:${w(r.c)}%"></i><em>${n(r.c)}</em></span></div>`).join('')}</div>`;
}

/**
 * The risk graph. o: { legs, S, t, at, shift, fee, be, iv, price, stops(kind, expiration) → strikes, onMove(i, strike), money }.
 * Each option leg has a handle under the graph: drag it, or use the arrow keys, to move its strike.
 */
export function risk(box, o) {
  if (!box._risk) { box.innerHTML = '<div class="oc-legend"></div><div class="oc-in"><svg role="img"></svg><div class="oc-tip" hidden></div><div class="oc-rail"></div></div>'; box._risk = {}; }
  const st = box._risk; st.o = o; if (st.hold) { draw(); return; } st.range = rangeOf(o.legs, o.S, { be: o.be, move: o.iv ? expectedMove(o.S, o.iv, Math.max(0, (Math.min(...expirations(o.legs).map(e => Date.parse(e + 'T20:00:00Z'))) - o.t) / 864e5)) : 0 });
  function draw(w = box.clientWidth) {
    const { legs, S, t, at, shift, fee, be, iv, price, stops, onMove, money } = st.o, { lo, hi } = st.range, h = w > 560 ? 300 : 240, L = w > 560 ? 62 : 50, R = 8, T = 18, B = 22; if (!w) return;
    const c = curve(legs, S, { t, at, shift, fee, lo, hi }), ys = [...c.day, ...c.end, 0]; let a = Math.min(...ys), z = Math.max(...ys); const pad = (z - a || 1) * 0.08; a -= pad; z += pad;
    const X = v => L + (v - lo) / (hi - lo) * (w - L - R), Y = v => T + (z - v) / (z - a) * (h - T - B), y0 = clamp(Y(0), T, h - B), pts = l => c.xs.map((x, i) => [X(x), Y(l[i])]), area = pathOf(pts(c.end)) + `L${f1(X(hi))} ${f1(y0)}L${f1(X(lo))} ${f1(y0)}Z`;
    const mv = iv ? expectedMove(S, iv, Math.max(0, (c.endAt - t) / 864e5)) : 0, id = box.id || 'rg', late = c.endAt - at > 864e5, dt = x => new Date(x).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    box.querySelector('.oc-legend').innerHTML = `<span class="s1"><i></i>${at - t < 432e5 ? 'Today' : dt(at)}</span>${late ? `<span class="s3"><i></i>${dt(c.midAt)}</span>` : ''}<span class="sx"><i></i>At expiration, ${dt(c.endAt)}</span>${mv ? '<span class="sm"><i></i>Expected move</span>' : ''}`;
    const svg = box.querySelector('svg'); svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('aria-label', `Risk graph. ${be.length ? `Breaks even at ${be.join(' and ')}.` : ''} The price is ${S.toFixed(2)}.`);
    svg.innerHTML = `<defs><clipPath id="${id}u"><rect x="${L}" y="0" width="${w}" height="${f1(y0)}"/></clipPath><clipPath id="${id}d"><rect x="${L}" y="${f1(y0)}" width="${w}" height="${h}"/></clipPath></defs>
      ${mv ? `<rect class="oc-move" x="${f1(X(Math.max(lo, S - mv)))}" width="${f1(X(Math.min(hi, S + mv)) - X(Math.max(lo, S - mv)))}" y="${T}" height="${h - T - B}"/>` : ''}
      ${ticks(a, z, 4).map(v => `<line class="oc-grid${v ? '' : ' zero'}" x1="${L}" x2="${w - R}" y1="${f1(Y(v))}" y2="${f1(Y(v))}"/><text class="oc-t" x="${L - 6}" y="${f1(Y(v) + 4)}" text-anchor="end">${esc(money(v))}</text>`).join('')}
      ${ticks(lo, hi, w > 560 ? 8 : 4).map(v => `<text class="oc-t" x="${f1(X(v))}" y="${h - 6}" text-anchor="middle">${v}</text>`).join('')}
      <path class="oc-area up" clip-path="url(#${id}u)" d="${area}"/><path class="oc-area down" clip-path="url(#${id}d)" d="${area}"/>
      ${late ? `<path class="oc-line s3" d="${pathOf(pts(c.mid))}"/>` : ''}<path class="oc-line s1" d="${pathOf(pts(c.day))}"/><path class="oc-line up" clip-path="url(#${id}u)" d="${pathOf(pts(c.end))}"/><path class="oc-line down" clip-path="url(#${id}d)" d="${pathOf(pts(c.end))}"/>
      <line class="oc-mark" x1="${f1(X(S))}" x2="${f1(X(S))}" y1="${T}" y2="${h - B}"/><text class="oc-t strong" x="${f1(clamp(X(S), L + 30, w - 40))}" y="12" text-anchor="middle">${S.toFixed(2)}</text>
      ${price && Math.abs(price - S) > 0.005 && price > lo && price < hi ? `<line class="oc-pick" x1="${f1(X(price))}" x2="${f1(X(price))}" y1="${T}" y2="${h - B}"/>` : ''}
      ${be.filter(b => b > lo && b < hi).map(b => `<circle class="oc-be" r="4.5" cx="${f1(X(b))}" cy="${f1(y0)}"/>`).join('')}<line class="oc-cross" y1="${T}" y2="${h - B}" hidden/>`;
    const tip = box.querySelector('.oc-tip'), cr = svg.querySelector('.oc-cross');
    const show = e => { const px = clamp(e.clientX - svg.getBoundingClientRect().left, L, w - R), v = lo + (px - L) / (w - L - R) * (hi - lo), i = c.xs.reduce((m, x, k) => (Math.abs(x - v) < Math.abs(c.xs[m] - v) ? k : m), 0); cr.removeAttribute('hidden'); cr.setAttribute('x1', X(c.xs[i])); cr.setAttribute('x2', X(c.xs[i])); tip.hidden = false; tip.innerHTML = `<b>${c.xs[i].toFixed(2)} <small>${((c.xs[i] / S - 1) * 100).toFixed(1)}%</small></b><span class="s1"><i></i>${at - t < 432e5 ? 'Today' : dt(at)} <b>${esc(money(c.day[i]))}</b></span><span class="sx"><i></i>At expiration <b>${esc(money(c.end[i]))}</b></span>`; const tw = tip.offsetWidth; tip.style.left = clamp(X(c.xs[i]) + 12 + tw > w ? X(c.xs[i]) - tw - 12 : X(c.xs[i]) + 12, 0, Math.max(0, w - tw)) + 'px'; };
    svg.onpointermove = svg.onpointerdown = show; svg.onpointerleave = () => { tip.hidden = true; cr.setAttribute('hidden', ''); };
    // The handles: kept while one is being dragged, so the finger never loses it.
    const rail = box.querySelector('.oc-rail'), opt = legs.map((l, i) => ({ l, i })).filter(x => isOpt(x.l)), put = (el, k) => { el.style.left = clamp(X(k), L, w - R) + 'px'; }, name = l => `${l.side === 'sell' ? 'Sold' : 'Bought'} ${l.strike} ${l.kind}`;
    if (st.hold && rail.children.length === opt.length) { opt.forEach((x, j) => put(rail.children[j], x.i === st.hold.i ? st.hold.x : x.l.strike)); const b = rail.querySelector('.held b'); if (b) b.textContent = legs[st.hold.i].strike; return; }
    const lanes = []; const laneOf = x => { let k = 0; while (lanes[k]?.some(v => Math.abs(v - x) < 62)) k++; (lanes[k] ||= []).push(x); return k; };
    const focus = rail.contains(document.activeElement) ? document.activeElement.dataset.leg : null;
    rail.innerHTML = opt.map(({ l, i }) => `<button type="button" class="oc-h ${l.side} ${l.kind}" data-leg="${i}" role="slider" aria-label="${esc(name(l))}. Arrow keys move the strike." aria-valuenow="${l.strike}" aria-valuetext="${esc(name(l))}" style="top:${laneOf(clamp(X(l.strike), L, w - R)) * 46}px"><span>${l.side === 'sell' ? '−' : '+'}${l.qty > 1 ? l.qty : ''}${l.kind === 'call' ? 'C' : 'P'}</span><b>${l.strike}</b></button>`).join(''); rail.style.height = Math.max(1, lanes.length) * 46 + 'px';
    opt.forEach(({ l, i }, j) => {
      const el = rail.children[j]; put(el, l.strike); const list = stops ? stops(l.kind, l.expiration) : [];
      const to = v => { if (!list.length) return null; return list.reduce((m, k) => (Math.abs(k - v) < Math.abs(m - v) ? k : m)); };
      el.onpointerdown = e => { if (!list.length) return; e.preventDefault(); el.focus({ preventScroll: true }); el.setPointerCapture(e.pointerId); st.hold = { i, x: l.strike, dx: e.clientX - (rail.getBoundingClientRect().left + X(l.strike)) }; el.classList.add('held'); };
      el.onpointermove = e => { if (st.hold?.i !== i) return; const v = lo + (e.clientX - st.hold.dx - rail.getBoundingClientRect().left - L) / (w - L - R) * (hi - lo), k = to(clamp(v, lo, hi)); st.hold.x = clamp(v, lo, hi); if (k !== st.o.legs[i].strike) onMove(i, k); else put(el, st.hold.x); };
      el.onpointerup = el.onpointercancel = () => { if (!st.hold) return; st.hold = null; onMove(i, st.o.legs[i].strike, true); };
      el.onkeydown = e => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!d || !list.length) return; e.preventDefault(); const k = list[list.indexOf(to(st.o.legs[i].strike)) + d]; if (k != null) onMove(i, k, true); };
      if (focus === String(i)) el.focus({ preventScroll: true });
    });
  }
  if (!st.sized) { st.sized = true; let w = 0; const ro = new ResizeObserver(() => { if (!box.isConnected) return ro.disconnect(); if (Math.round(box.clientWidth) !== w) { w = Math.round(box.clientWidth); requestAnimationFrame(() => draw()); } }); ro.observe(box); }
  draw();
}
