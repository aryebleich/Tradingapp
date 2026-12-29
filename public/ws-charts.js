// WS-01: draws every chart type of the Workspace on a canvas. draw(cv, d, view, o) → what the pointer is over.
// d: { sym, tf, bars, ohlc, others: [{ sym, bars }] }; view: { n, end } = the bars on screen; o: { kind, ind, log, vol, mouse, ext }.
import * as W from './ws-core.js';
import { compute } from './indicators.js';
const PAL = ['#2563eb', '#f97316', '#8b5cf6', '#14b8a6', '#e11d48', '#ca8a04'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FREE = new Set(['renko', 'linebreak', 'kagi', 'pnf']), WHOLE = new Set(['seasonality', 'calendar']), CLOSES = new Set(['line', 'dots', 'step', 'area', 'baseline', 'columns']);
export const px = v => (v == null ? '-' : v.toLocaleString('en-US', { minimumFractionDigits: Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 1 ? 2 : 4, maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 1 ? 2 : 4 }));
const pc = v => (v == null ? '-' : `${v > 0 ? '+' : ''}${v.toFixed(2)}%`), big = v => (v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : String(Math.round(v)));
const DAILY = new Set(['1Day', '1Week', '1Month']);
export const when = (t, tf, full) => { const d = new Date(t); return DAILY.has(tf) ? d.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', ...(tf === '1Month' && !full ? {} : { day: 'numeric' }), ...(full || tf !== '1Day' ? { year: full ? 'numeric' : '2-digit' } : {}) }) : d.toLocaleString('en-US', { ...(full ? { month: 'short', day: 'numeric' } : {}), hour: 'numeric', minute: '2-digit' }); };
/** The rows a chart type draws, before zooming: bars, bricks, columns or pairs. */
export function rowsOf(kind, d) {
  const b = d.bars;
  if (kind === 'heikin') return W.heikin(b); if (kind === 'renko') return W.renko(b); if (kind === 'linebreak') return W.lineBreak(b); if (kind === 'kagi') return W.kagi(b); if (kind === 'pnf') return W.pnf(b);
  if (kind === 'ratio') return d.others[0] ? W.align(b, d.others[0].bars).map(([x, y]) => ({ t: x.t, c: x.c / y.c })) : [];
  if (kind === 'scatter') return d.others[0] ? W.align(b, d.others[0].bars).map(([x, y]) => ({ t: x.t, c: x.c, d: y.c })) : [];
  if (kind === 'drawdown') { const s = W.drawdown(b.map(x => x.c)); return b.map((x, i) => ({ t: x.t, c: s[i] })); }
  if (kind === 'volatility') { const s = W.volatility(b.map(x => x.c), W.PER_YEAR[d.tf] || 252); return b.map((x, i) => ({ t: x.t, c: s[i] })).filter(x => x.c != null); }
  return b;
}
export function draw(cv, d, view, o) {
  const dpr = globalThis.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; if (w < 40 || h < 40) return null;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.font = '11px Inter, system-ui, sans-serif'; g.lineJoin = 'round';
  const css = getComputedStyle(document.documentElement), C = k => css.getPropertyValue(k).trim(), up = C('--gr'), dn = C('--rd'), ac = C('--ac'), mu = C('--mu'), bd = C('--bd'), tx = C('--tx');
  const say = s => { g.fillStyle = mu; g.textAlign = 'center'; const words = s.split(' '); let line = '', y = h / 2 - 6; for (const q of words) { if (g.measureText(line + q).width > w - 24 && line) { g.fillText(line, w / 2, y); y += 16; line = ''; } line += q + ' '; } g.fillText(line, w / 2, y); return { text: '' }; };
  const kind = o.kind, tint = (v, m) => { g.globalAlpha = 0.12 + 0.78 * Math.min(1, Math.abs(v) / m); g.fillStyle = v >= 0 ? up : dn; };
  if (kind === 'seasonality') {
    const M = W.months(d.bars); if (!M.years.length) return say('Not enough history for this chart.');
    const rows = [{ y: 'Avg', m: M.avg }, ...M.years].slice(0, Math.max(2, Math.floor((h - 22) / 18))), L = 38, cw = (w - L - 4) / 12, rh = Math.min(30, (h - 22) / rows.length); let over = '';
    g.textAlign = 'center'; g.fillStyle = mu; MONTHS.forEach((m, i) => g.fillText(cw < 26 ? m[0] : m, L + cw * (i + 0.5), 13));
    rows.forEach((r, k) => { const y = 20 + k * rh; g.textAlign = 'left'; g.fillStyle = k ? mu : tx; g.fillText(String(r.y), 4, y + rh / 2 + 4); r.m.forEach((v, i) => { if (v == null) return; const x = L + cw * i; tint(v, 10); g.fillRect(x + 1, y + 1, cw - 2, rh - 2); g.globalAlpha = 1; if (cw >= 34) { g.fillStyle = tx; g.textAlign = 'center'; g.fillText((v > 0 ? '+' : '') + v.toFixed(1), x + cw / 2, y + rh / 2 + 4); } if (o.mouse && o.mouse.x >= x && o.mouse.x < x + cw && o.mouse.y >= y && o.mouse.y < y + rh) over = `${MONTHS[i]} ${r.y === 'Avg' ? 'average' : r.y}  ${pc(v)}`; }); });
    return { text: over || `${M.years.length} years` };
  }
  if (kind === 'calendar') {
    const b = d.bars.slice(-253); if (b.length < 3) return say('Not enough history for this chart.');
    const wk = t => Math.floor((t / 864e5 + 3) / 7), first = wk(b[1].t), cols = wk(b.at(-1).t) - first + 1, cry = d.sym.includes('/'), n = cry ? 7 : 5, cs = (w - 34) / cols, rh = Math.min((h - 24) / n, Math.max(cs, 26)); let over = '', lm = -1;
    g.fillStyle = mu; g.textAlign = 'left'; (cry ? ['Mo', '', 'We', '', 'Fr', '', 'Su'] : ['Mo', 'Tu', 'We', 'Th', 'Fr']).forEach((t, i) => rh >= 9 && g.fillText(t, 4, 20 + rh * i + rh / 2 + 4));
    for (let i = 1; i < b.length; i++) { const D = new Date(b[i].t), r = (D.getUTCDay() + 6) % 7, c = wk(b[i].t) - first, v = (b[i].c / b[i - 1].c - 1) * 100, x = 28 + c * cs, y = 20 + r * rh; if (r >= n) continue; if (D.getUTCMonth() !== lm) { lm = D.getUTCMonth(); g.fillStyle = mu; if (cs * 4 >= 22) g.fillText(MONTHS[lm], x, 13); } tint(v, 3); g.fillRect(x + 0.5, y + 0.5, cs - 1, rh - 1); g.globalAlpha = 1; if (o.mouse && o.mouse.x >= x && o.mouse.x < x + cs && o.mouse.y >= y && o.mouse.y < y + rh) over = `${when(b[i].t, '1Day', true)}  ${pc(v)}`; }
    return { text: over || 'Change of each day' };
  }
  const all = o.rows; if (!all?.length) return say(W.KINDS[kind].cmp && !d.others.length ? 'Add a second symbol in the chart settings.' : 'Nothing to draw: the price did not move enough, or there is no data.');
  const end = Math.max(1, Math.min(all.length, view.end ?? all.length)), from = Math.max(0, end - Math.max(3, view.n)), vis = all.slice(from, end), n = vis.length;
  if (kind === 'histogram') {
    const H = W.histogram(W.returns(vis.map(x => x.c))); if (!H) return say('Not enough history for this chart.');
    const mx = Math.max(...H.v), bw = (w - 16) / H.v.length, Y = v => 22 + (1 - v / mx) * (h - 46); let over = '';
    H.v.forEach((v, i) => { const a = -H.m + i * H.step, x = 8 + i * bw; g.fillStyle = a + H.step / 2 >= 0 ? up : dn; g.globalAlpha = 0.75; g.fillRect(x + 1, Y(v), bw - 2, h - 24 - Y(v)); g.globalAlpha = 1; if (o.mouse && o.mouse.x >= x && o.mouse.x < x + bw) over = `${pc(a)} to ${pc(a + H.step)}: ${v} times`; });
    g.fillStyle = mu; g.textAlign = 'center'; for (const t of W.ticks(-H.m, H.m, Math.max(2, Math.floor(w / 90)))) g.fillText(t + '%', 8 + (t + H.m) / (2 * H.m) * (w - 16), h - 8);
    return { text: over || `Average ${pc(H.avg)} · up ${H.up.toFixed(0)}% of the time · worst ${pc(H.worst)} · best ${pc(H.best)}` };
  }
  if (kind === 'scatter') {
    const X = W.returns(vis.map(x => x.d)), Y = W.returns(vis.map(x => x.c)), F = W.fit(X, Y); if (!F) return say('Not enough bars at the same times.');
    const m = a => Math.max(0.1, ...a.map(Math.abs)) * 1.05, mx = m(X), my = m(Y), PX = v => 8 + (v + mx) / (2 * mx) * (w - 16), PY = v => 8 + (1 - (v + my) / (2 * my)) * (h - 32);
    g.strokeStyle = bd; g.beginPath(); g.moveTo(8, PY(0)); g.lineTo(w - 8, PY(0)); g.moveTo(PX(0), 8); g.lineTo(PX(0), h - 24); g.stroke(); g.fillStyle = ac; let near = null; X.forEach((v, i) => { const x = PX(v), y = PY(Y[i]); g.globalAlpha = 0.45; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); if (o.mouse) { const q = Math.hypot(o.mouse.x - x, o.mouse.y - y); if (q < 10 && (!near || q < near.q)) near = { q, i, x, y }; } }); g.globalAlpha = 1;
    g.save(); g.beginPath(); g.rect(8, 8, w - 16, h - 32); g.clip(); g.strokeStyle = PAL[1]; g.lineWidth = 1.6; g.beginPath(); g.moveTo(PX(-mx), PY(F.alpha - F.beta * mx)); g.lineTo(PX(mx), PY(F.alpha + F.beta * mx)); g.stroke(); g.restore(); g.lineWidth = 1;
    g.fillStyle = mu; g.textAlign = 'center'; g.fillText(`${d.others[0].sym} across, ${d.sym} up`, w / 2, h - 8); if (near) { g.strokeStyle = tx; g.beginPath(); g.arc(near.x, near.y, 5, 0, 7); g.stroke(); return { text: `${when(vis[near.i + 1].t, d.tf, true)}  ${d.sym} ${pc(Y[near.i])} · ${d.others[0].sym} ${pc(X[near.i])}` }; }
    return { text: `Correlation ${F.r.toFixed(2)} · for each 1% in ${d.others[0].sym}, ${d.sym} moved about ${F.beta.toFixed(2)}%` };
  }
  // ---------- charts with a price scale ----------
  const base = ['compare'].includes(kind), stat = ['ratio', 'drawdown', 'volatility'].includes(kind), pct = base || kind === 'drawdown' || kind === 'volatility', overlays = kind === 'candles' || (!base && !stat && !FREE.has(kind) && kind !== 'heikin');
  const inds = overlays ? o.ind.map(id => { try { return compute(id, d.bars); } catch { return null; } }).filter(Boolean) : [], subs = inds.filter(r => r.def.pane === 'sub').slice(0, h > 260 ? 3 : h > 180 ? 1 : 0), onPrice = inds.filter(r => r.def.pane === 'price');
  const AX = 54, sh = subs.length ? Math.min(74, (h - 100) / (subs.length + 1)) : 0, ph = h - 20 - subs.length * sh, plotW = w - AX, bw = plotW / n;
  let series = null; if (base) series = [{ sym: d.sym, bars: d.bars }, ...d.others].map(s => { const m = new Map(s.bars.map(x => [x.t, x.c])); let first = null, last = null; const c = vis.map(x => { const v = m.get(x.t) ?? last; if (v != null) { first ??= v; last = v; } return v == null ? null : (v / first - 1) * 100; }); return { sym: s.sym, c }; });
  const lows = base ? series.flatMap(s => s.c.filter(v => v != null)) : kind === 'kagi' ? vis.flatMap(x => [x.from, x.to]) : kind === 'pnf' ? vis.flatMap(x => [(x.lo - 1) * x.box, (x.hi + 1) * x.box]) : CLOSES.has(kind) || stat ? vis.map(x => x.c) : vis.flatMap(x => [x.l, x.h]);
  let lo = Math.min(...lows), hi = Math.max(...lows); if (!(hi > lo)) { const e = Math.abs(hi || 1) * 0.01; hi += e; lo -= e; } const pad = (hi - lo) * 0.06; if (kind === 'drawdown') hi = Math.max(hi, 0); else hi += pad; lo -= pad; const log = o.log && lo > 0 && !pct && kind !== 'ratio'; if (o.log && !log && !pct && lo <= 0) lo = Math.max(lo, 1e-6);
  const Lg = v => (log ? Math.log(Math.max(v, 1e-9)) : v), a = Lg(lo), z = Lg(hi), Y = v => 6 + (1 - (Lg(v) - a) / (z - a)) * (ph - 12), P = y => { const v = a + (1 - (y - 6) / (ph - 12)) * (z - a); return log ? Math.exp(v) : v; }, X = i => (i + 0.5) * bw, lab = v => (pct ? v.toFixed(Math.abs(hi - lo) < 3 ? 1 : 0) + '%' : px(v));
  g.strokeStyle = bd; g.fillStyle = mu; g.textAlign = 'left'; for (const t of W.ticks(lo, hi, Math.max(2, Math.floor(ph / 46)))) { const y = Y(t); if (y < 6 || y > ph - 4) continue; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(0, y); g.lineTo(plotW, y); g.stroke(); g.globalAlpha = 1; g.fillText(lab(t), plotW + 5, y + 4); }
  g.textAlign = 'center'; const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / 74)))); for (let i = Math.floor(every / 2); i < n; i += every) g.fillText(when(vis[i].t, d.tf), Math.min(plotW - 26, Math.max(26, X(i))), h - 6);
  g.save(); g.beginPath(); g.rect(0, 0, plotW, ph); g.clip();
  const path = (vals, col, lw = 1.6, step = false) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); let on = false, py = 0; vals.forEach((v, i) => { if (v == null || !Number.isFinite(v)) { on = false; return; } const y = Y(v); if (!on) g.moveTo(X(i), y); else { if (step) g.lineTo(X(i), py); g.lineTo(X(i), y); } py = y; on = true; }); g.stroke(); g.lineWidth = 1; };
  const fill = (top, bot, col, al) => { g.fillStyle = col; g.globalAlpha = al; g.beginPath(); top.forEach((v, i) => (i ? g.lineTo(X(i), v) : g.moveTo(X(i), v))); for (let i = n - 1; i >= 0; i--) g.lineTo(X(i), Array.isArray(bot) ? bot[i] : bot); g.fill(); g.globalAlpha = 1; };
  const vmax = Math.max(...vis.map(x => x.v || 0)), hasV = vmax > 0; if (o.vol !== false && hasV && !base && !stat && !FREE.has(kind) && kind !== 'volcandles') { g.globalAlpha = 0.2; vis.forEach((x, i) => { const hh = x.v / vmax * ph * 0.2; g.fillStyle = x.c >= x.o ? up : dn; g.fillRect(X(i) - bw * 0.35, ph - hh, Math.max(1, bw * 0.7), hh); }); g.globalAlpha = 1; }
  const c = vis.map(x => x.c), candle = (x, X0, W0, col, hollow) => { g.strokeStyle = g.fillStyle = col; g.beginPath(); const t = Y(Math.max(x.o, x.c)), b0 = Y(Math.min(x.o, x.c)); g.moveTo(X0, Y(x.h)); g.lineTo(X0, t); g.moveTo(X0, b0); g.lineTo(X0, Y(x.l)); g.stroke(); if (hollow && W0 > 3) g.strokeRect(X0 - W0 / 2, t, W0, Math.max(1, b0 - t)); else g.fillRect(X0 - W0 / 2, t, W0, Math.max(1, b0 - t)); }, body = Math.max(1, bw * 0.68);
  let legend = null, atI = i => X(i), volX = null;
  if (base) { g.strokeStyle = mu; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(0, Y(0)); g.lineTo(plotW, Y(0)); g.stroke(); g.setLineDash([]); series.forEach((s, i) => path(s.c, PAL[i % PAL.length], i ? 1.6 : 2.2)); legend = series; }
  else if (kind === 'candles' || kind === 'heikin' || kind === 'profile') vis.forEach((x, i) => candle(x, X(i), body, x.c >= x.o ? up : dn));
  else if (kind === 'hollow') vis.forEach((x, i) => { const p = all[from + i - 1]; candle(x, X(i), body, x.c >= (p ? p.c : x.o) ? up : dn, x.c >= x.o); });
  else if (kind === 'volcandles') { const wt = x => (hasV ? Math.max(x.v || 0, vmax * 0.04) : 1), tot = vis.reduce((s, x) => s + wt(x), 0); let at = 0; volX = vis.map(x => { const ww = wt(x) / tot * plotW, r = [at, ww]; at += ww; return r; }); atI = i => volX[i][0] + volX[i][1] / 2; vis.forEach((x, i) => candle(x, atI(i), Math.max(1, volX[i][1] * 0.82), x.c >= x.o ? up : dn)); }
  else if (kind === 'bars' || kind === 'hilo') vis.forEach((x, i) => { g.strokeStyle = x.c >= x.o ? up : dn; g.lineWidth = kind === 'hilo' ? Math.max(1, bw * 0.5) : Math.max(1, Math.min(2, bw * 0.2)); g.beginPath(); g.moveTo(X(i), Y(x.h)); g.lineTo(X(i), Y(x.l) + (x.h === x.l ? 1 : 0)); if (kind === 'bars') { g.moveTo(X(i) - bw * 0.36, Y(x.o)); g.lineTo(X(i), Y(x.o)); g.moveTo(X(i), Y(x.c)); g.lineTo(X(i) + bw * 0.36, Y(x.c)); } g.stroke(); g.lineWidth = 1; });
  else if (kind === 'line' || kind === 'dots' || kind === 'ratio' || kind === 'volatility') { path(c, ac, 2); if (kind === 'dots') { g.fillStyle = ac; vis.forEach((x, i) => { g.beginPath(); g.arc(X(i), Y(x.c), Math.min(3.2, Math.max(1.4, bw * 0.3)), 0, 7); g.fill(); }); } }
  else if (kind === 'step') path(c, ac, 2, true);
  else if (kind === 'area') { fill(c.map(Y), ph, ac, 0.16); path(c, ac, 2); }
  else if (kind === 'drawdown') { fill(c.map(Y), Y(0), dn, 0.22); path(c, dn, 1.6); }
  else if (kind === 'hlcarea') { fill(vis.map(x => Y(x.h)), vis.map(x => Y(x.l)), ac, 0.16); path(vis.map(x => x.h), up, 1); path(vis.map(x => x.l), dn, 1); path(c, ac, 2); }
  else if (kind === 'baseline') { const y0 = Y(c[0]); for (const [col, top, hh] of [[up, 0, y0], [dn, y0, ph - y0]]) { g.save(); g.beginPath(); g.rect(0, top, plotW, Math.max(0, hh)); g.clip(); fill(c.map(Y), y0, col, 0.18); path(c, col, 2); g.restore(); } g.strokeStyle = mu; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(0, y0); g.lineTo(plotW, y0); g.stroke(); g.setLineDash([]); }
  else if (kind === 'columns') vis.forEach((x, i) => { const p = all[from + i - 1]; g.fillStyle = !p || x.c >= p.c ? up : dn; g.fillRect(X(i) - body / 2, Y(x.c), body, ph - Y(x.c)); });
  else if (kind === 'renko' || kind === 'linebreak') vis.forEach((x, i) => { g.fillStyle = x.up ? up : dn; const t = Y(x.h), b0 = Y(x.l); g.fillRect(X(i) - bw * 0.46, t, Math.max(1, bw * 0.92), Math.max(1, b0 - t - 0.5)); });
  else if (kind === 'kagi') { vis.forEach((k, i) => { const seg = (y1, y2, th) => { g.strokeStyle = th ? up : dn; g.lineWidth = th ? 3 : 1.4; g.beginPath(); g.moveTo(X(i), Y(y1)); g.lineTo(X(i), Y(y2)); g.stroke(); }; if (k.at != null) { seg(k.from, k.at, k.was); seg(k.at, k.to, k.thick); } else seg(k.from, k.to, k.thick); if (i < n - 1) { g.strokeStyle = k.thick ? up : dn; g.lineWidth = k.thick ? 3 : 1.4; g.beginPath(); g.moveTo(X(i), Y(k.to)); g.lineTo(X(i + 1), Y(k.to)); g.stroke(); } }); g.lineWidth = 1; }
  else if (kind === 'pnf') { const r = Math.max(1.5, Math.min(bw * 0.4, Math.abs(Y(vis[0].box * 2 + lo) - Y(vis[0].box + lo)) * 0.42)); g.lineWidth = 1.4; vis.forEach((k, i) => { g.strokeStyle = k.up ? up : dn; for (let q = k.lo; q <= k.hi; q++) { const x = X(i), y = Y(q * k.box); g.beginPath(); if (k.up) { g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); } else g.ellipse(x, y, r, r, 0, 0, 7); g.stroke(); } }); g.lineWidth = 1; }
  let vp = null; if (kind === 'profile' && (vp = W.volumeProfile(vis, Math.max(12, Math.min(60, Math.floor(ph / 8)))))) { vp.v.forEach((v, i) => { const y1 = Y(vp.lo + (i + 1) * vp.step), y2 = Y(vp.lo + i * vp.step); g.fillStyle = i === vp.poc ? PAL[1] : ac; g.globalAlpha = i === vp.poc ? 0.6 : i >= vp.from && i <= vp.to ? 0.32 : 0.14; const ww = v / vp.max * plotW * 0.36; g.fillRect(plotW - ww, y1, ww, Math.max(1, y2 - y1 - 1)); }); g.globalAlpha = 1; }
  if (!volX) onPrice.forEach((r, k) => { const col = PAL[(k + 1) % PAL.length]; r.lines.forEach((l, j) => { const v = l.values.slice(from, end); if (r.def.dots) { g.fillStyle = col; v.forEach((q, i) => { if (q != null) { g.beginPath(); g.arc(X(i), Y(q), 1.7, 0, 7); g.fill(); } }); } else { g.globalAlpha = j ? 0.75 : 1; path(v, r.lines.length > 2 && !r.def.fill ? PAL[(k + j + 1) % PAL.length] : col, 1.3); g.globalAlpha = 1; } }); });
  g.restore();
  subs.forEach((r, k) => { const y0 = ph + k * sh, vals = r.lines.map(l => l.values.slice(from, end)), fl = [...vals.flat().filter(v => v != null && Number.isFinite(v)), ...(r.def.levels || [])]; g.strokeStyle = bd; g.beginPath(); g.moveTo(0, y0); g.lineTo(w, y0); g.stroke(); if (!fl.length) return; let [l0, h0] = r.def.range || [Math.min(...fl), Math.max(...fl)]; if (!(h0 > l0)) { h0 += 1; l0 -= 1; } const YS = v => y0 + 14 + (1 - (v - l0) / (h0 - l0)) * (sh - 18);
    g.setLineDash([3, 3]); for (const lv of r.def.levels || []) { g.beginPath(); g.moveTo(0, YS(lv)); g.lineTo(plotW, YS(lv)); g.stroke(); } g.setLineDash([]); g.save(); g.beginPath(); g.rect(0, y0, plotW, sh); g.clip(); vals.forEach((v, j) => { g.strokeStyle = PAL[(k + j + 1) % PAL.length]; g.lineWidth = 1.3; g.beginPath(); let on = false; v.forEach((q, i) => { if (q == null || !Number.isFinite(q)) { on = false; return; } on ? g.lineTo(X(i), YS(q)) : g.moveTo(X(i), YS(q)); on = true; }); g.stroke(); }); g.restore(); g.lineWidth = 1;
    g.fillStyle = mu; g.textAlign = 'left'; const last = vals[0].findLast(v => v != null); g.fillText(`${r.def.name.replace(/ \(.*/, '')} ${last == null ? '' : Math.abs(last) >= 1e4 ? big(last) : last.toFixed(2)}`, 4, y0 + 11); });
  // the last value on the scale
  if (!base && kind !== 'kagi' && kind !== 'pnf') { const v = all.at(-1).c, y = Y(v); if (end === all.length && y > 0 && y < ph) { g.fillStyle = stat ? ac : (all.at(-1).c >= (all.at(-1).o ?? all.at(-2)?.c ?? v) ? C('--gr-fill') : C('--rd-fill')); g.fillRect(plotW, y - 8, AX, 16); g.fillStyle = stat ? C('--card') : '#fff'; g.textAlign = 'left'; g.fillText(lab(v), plotW + 5, y + 4); } }
  if (legend) { g.textAlign = 'left'; let x = 6; for (const [i, s] of legend.entries()) { const t = `${s.sym} ${pc(s.c.findLast(v => v != null))}`, tw = g.measureText(t).width; if (x + tw > plotW) break; g.fillStyle = C('--card'); g.globalAlpha = 0.8; g.fillRect(x - 3, 3, tw + 6, 16); g.globalAlpha = 1; g.fillStyle = PAL[i % PAL.length]; g.fillText(t, x, 15); x += tw + 14; } }
  // crosshair: this panel's pointer, or the time under the pointer in a linked chart
  let i = -1, y = null; if (o.mouse && o.mouse.x < plotW) { i = volX ? volX.findIndex(([q, ww]) => o.mouse.x < q + ww) : Math.min(n - 1, Math.max(0, Math.floor(o.mouse.x / bw))); y = o.mouse.y; } else if (o.ext != null && o.ext >= vis[0].t) i = vis.findLastIndex(x => x.t <= o.ext);
  const last = all.at(-1), prev = all.at(-2);
  if (i < 0) return { text: base ? '' : kind === 'kagi' ? px(last.to) : kind === 'pnf' ? `Box ${px(last.box)}` : stat ? lab(last.c) : `${px(last.c)}  ${prev ? pc((last.c / prev.c - 1) * 100) : ''}${kind === 'renko' ? `  Brick ${px(Math.abs(last.c - last.o))}` : ''}` };
  const x0 = vis[i]; g.strokeStyle = mu; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(atI(i), 0); g.lineTo(atI(i), h - 18); if (y != null && y < ph) { g.moveTo(0, y); g.lineTo(plotW, y); } g.stroke(); g.setLineDash([]);
  if (y != null && y < ph) { g.fillStyle = tx; g.fillRect(plotW, y - 8, AX, 16); g.fillStyle = C('--card'); g.textAlign = 'left'; g.fillText(lab(P(y)), plotW + 5, y + 4); }
  const T = when(x0.t, d.tf, true), text = base ? `${T}  ${series.map(s => `${s.sym} ${pc(s.c[i])}`).join(' · ')}` : kind === 'kagi' ? `${T}  ${px(x0.from)} to ${px(x0.to)}` : kind === 'pnf' ? `${T}  ${x0.up ? 'X' : 'O'} ${px(x0.lo * x0.box)} to ${px(x0.hi * x0.box)}` : stat ? `${T}  ${kind === 'ratio' ? px(x0.c) : x0.c.toFixed(2) + '%'}` : CLOSES.has(kind) || !d.ohlc ? `${T}  ${px(x0.c)}${x0.v ? '  V ' + big(x0.v) : ''}` : `${T}  O ${px(x0.o)} H ${px(x0.h)} L ${px(x0.l)} C ${px(x0.c)}${x0.v ? ' V ' + big(x0.v) : ''}`;
  return { text, t: o.mouse ? x0.t : null };
}
export const zoomable = kind => !WHOLE.has(kind);
