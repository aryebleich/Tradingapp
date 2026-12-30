// C-18, CH-02, CH-03 (docs/PRO_SPEC.md): the drawings of the chart: their shapes on screen, what is under the pointer, moving
// a point or the whole shape, and undo. A drawing keeps prices and times, never pixels. S is the chart's scale:
// { x(t), y(p), t(x), p(y), left, right, top, bottom, first, last, at(line, t) }.
export const TOOLS = {
  trend: ['Trend line', 2], ray: ['Ray (goes on to the right)', 2], ext: ['Extended line (both ways)', 2], hline: ['Horizontal line', 1], vline: ['Vertical line', 1],
  channel: ['Parallel channel: two points, then its width', 3], rect: ['Box', 2], arrow: ['Arrow', 2], text: ['Text note', 1], vpr: ['Volume by price of a range you mark', 2], fib: ['Fibonacci retracement', 2], fibx: ['Fibonacci extension: start and end of the move, then where the pullback ended', 3],
};
export const SLOPED = new Set(['trend', 'ray', 'ext', 'channel']), WIDTHS = [1, 2, 3, 4], COLORS = ['#2563eb', '#0f766e', '#7c3aed', '#c2410c', '#be123c', '#a16207', '#475569'];
export const FIBS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1], FIBX = [0.618, 1, 1.618, 2.618], MAX_LEVELS = 12;
// C-15, C-16: each drawing can have its own levels (`lv`). A retracement counts back from its second point, an extension goes on from its third.
export const isFib = t => t === 'fib' || t === 'fibx';
export const levelsOf = d => (d.lv?.length ? d.lv : d.type === 'fibx' ? FIBX : FIBS);
export const cleanLevels = l => { const v = [...new Set((Array.isArray(l) ? l : []).map(Number).filter(x => Number.isFinite(x) && x >= -10 && x <= 20).map(x => Math.round(x * 1e4) / 1e4))].sort((a, b) => a - b).slice(0, MAX_LEVELS); return v.length ? v : null; };
/** The price of a level, or null while its points are still being placed. */
export const levelPrice = (d, r) => (d.type === 'fibx' ? (d.c ? d.c.p + (d.b.p - d.a.p) * r : null) : d.b.p + (d.a.p - d.b.p) * r);

/** The two ends of a sloped line in pixels. An end before the loaded bars is put on the first bar, at the price the line has there. */
function ends(d, S) {
  let { a, b } = d; const line = a.t <= b.t ? { a, b } : { a: b, b: a };
  const inside = q => { if (S.first == null || q.t >= S.first || a.t === b.t) return q; const p = S.at?.(line, S.first); return p == null ? q : { t: S.first, p }; };
  if (S.first != null && a.t < S.first && b.t < S.first) {
    if (d.type === 'vpr') return null; if (!['ray', 'ext', 'fib', 'fibx'].includes(d.type)) return null; // it ended before the first bar shown
    const p1 = S.at?.(line, S.first), p2 = S.at?.(line, S.last); if (p1 == null || p2 == null) return null;
    return a.t <= b.t ? [S.x(S.first), S.y(p1), S.x(S.last), S.y(p2)] : [S.x(S.last), S.y(p2), S.x(S.first), S.y(p1)];
  }
  a = inside(a); b = inside(b); return [S.x(a.t), S.y(a.p), S.x(b.t), S.y(b.p)];
}
/** The straight pieces of a shape: [x1, y1, x2, y2][]. */
export function pieces(d, S) {
  if (d.type === 'hline') { const y = S.y(d.a.p); return [[S.left, y, S.right, y]]; }
  if (d.type === 'vline') { const x = S.x(d.a.t); return [[x, S.top, x, S.bottom]]; }
  if (d.type === 'text') return [];
  const e = ends(d, S); if (!e) return []; const [x1, y1, x2, y2] = e;
  if (d.type === 'vpr') return [[x1, S.top, x1, S.bottom], [x2, S.top, x2, S.bottom]];
  if (d.type === 'rect') return [[x1, y1, x2, y1], [x2, y1, x2, y2], [x2, y2, x1, y2], [x1, y2, x1, y1]];
  if (d.type === 'fib') return levelsOf(d).map(r => { const y = S.y(levelPrice(d, r)); return [Math.min(x1, x2), y, S.right, y]; });
  if (d.type === 'fibx') { if (!d.c) return [e]; const cx = S.x(d.c.t), x0 = Math.min(Math.max(S.left, cx), S.right - 90); return [...levelsOf(d).map(r => { const y = S.y(levelPrice(d, r)); return [x0, y, S.right, y]; }), e, [x2, y2, cx, S.y(d.c.p)]]; }
  const go = ([X1, Y1, X2, Y2], back, on) => { const m = X2 === X1 ? null : (Y2 - Y1) / (X2 - X1); if (m == null) return [X1, Y1, X2, Y2]; const far = X2 > X1 ? S.right : S.left, near = X2 > X1 ? S.left : S.right; return [back ? near : X1, back ? Y1 + m * (near - X1) : Y1, on ? far : X2, on ? Y1 + m * (far - X1) : Y2]; };
  const main = go(e, d.type === 'ext', d.type === 'ray' || d.type === 'ext');
  if (d.type !== 'channel') return [main]; if (!d.c) return [main];
  const cx = S.x(d.c.t), dy = S.y(d.c.p) - (x2 === x1 ? y1 : y1 + (y2 - y1) / (x2 - x1) * (cx - x1));
  return [main, [x1, y1 + dy, x2, y2 + dy], [x1, y1 + dy / 2, x2, y2 + dy / 2]];
}
const dist = (x, y, [x1, y1, x2, y2]) => { const dx = x2 - x1, dy = y2 - y1, k = dx || dy ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy))) : 0; return Math.hypot(x - x1 - k * dx, y - y1 - k * dy); };
/** The points that can be dragged: { k: 'a' | 'b' | 'c', x, y }. */
export const handles = (d, S) => ['a', 'b', 'c'].filter(k => d[k] && !(d.type === 'hline' && k !== 'a')).map(k => ({ k, x: d.type === 'hline' ? (S.left + S.right) / 2 : S.x(d[k].t), y: d.type === 'vline' ? (S.top + S.bottom) / 2 : S.y(d[k].p) }));
export const textBox = (d, S) => { const x = S.x(d.a.t), y = S.y(d.a.p); return { x, y: y - 16, w: Math.min(260, 14 + (d.txt || '').length * 7), h: 24 }; };
export function onShape(d, x, y, S, px = 6) {
  if (d.type === 'text') { const b = textBox(d, S); return x >= b.x - px && x <= b.x + b.w + px && y >= b.y - px && y <= b.y + b.h + px; }
  if (d.type === 'rect') { const e = ends(d, S); if (e && x > Math.min(e[0], e[2]) && x < Math.max(e[0], e[2]) && y > Math.min(e[1], e[3]) && y < Math.max(e[1], e[3])) return true; }
  return pieces(d, S).some(s => dist(x, y, s) <= px);
}
/** What is under the pointer: { d, k } (k = a point) or null. The newest drawing first; the points of the selected one first of all. */
export function under(list, x, y, S, { sel = null, px = 6, grip = 0 } = {}) {
  const s = list.find(d => d.id === sel); if (s && !s.lock) { const h = handles(s, S).find(q => Math.hypot(q.x - x, q.y - y) <= Math.max(grip, px + 5)); if (h) return { d: s, k: h.k }; }
  for (let i = list.length - 1; i >= 0; i--) if (onShape(list[i], x, y, S, px)) return { d: list[i], k: null }; return null;
}
/** The shape after a point (or, with k null, all of it) moved by dx, dy pixels from where it was. */
export function moved(d, k, dx, dy, S) { const o = { ...d }; for (const q of k ? [k] : ['a', 'b', 'c']) if (d[q]) o[q] = { t: d.type === 'hline' ? d[q].t : S.t(S.x(d[q].t) + dx), p: d.type === 'vline' ? d[q].p : S.p(S.y(d[q].p) + dy) }; return o; }
/** The nearest open, high, low or close of the bar, when it is within px pixels. */
export function snap(bar, p, S, px = 12, only = null) { if (!bar) return p; const y = S.y(p); let best = p, dd = px; for (const v of only || [bar.o, bar.h, bar.l, bar.c]) { const q = Math.abs(S.y(v) - y); if (q < dd) { dd = q; best = v; } } return best; }
/** What a price alert on this drawing watches: { price } for a level, { line } for a slope, null for the rest. near: the pointer's price. */
export function alertOf(d, near) {
  if (d.type === 'hline') return { price: d.a.p };
  if (['trend', 'ray', 'ext'].includes(d.type)) return { line: { a: d.a, b: d.b } };
  if (d.type === 'channel') { const k = d.c && d.b.t !== d.a.t ? d.c.p - (d.a.p + (d.b.p - d.a.p) * (d.c.t - d.a.t) / (d.b.t - d.a.t)) : 0, up = { a: { t: d.a.t, p: d.a.p + k }, b: { t: d.b.t, p: d.b.p + k } }, mid = q => (q.a.p + q.b.p) / 2, me = { a: d.a, b: d.b }; return { line: near != null && Math.abs(mid(up) - near) < Math.abs(mid(me) - near) ? up : me }; }
  if (d.type === 'rect') return { price: near != null && Math.abs(d.a.p - near) < Math.abs(d.b.p - near) ? d.a.p : d.b.p };
  if (isFib(d.type)) { const L = levelsOf(d).map(r => levelPrice(d, r)).filter(v => v > 0); return !L.length ? null : { price: L.reduce((m, v) => (Math.abs(v - near) < Math.abs(m - near) ? v : m), L[0]) }; }
  return null;
}
export function drawShape(g, S, d, { color, font = 11, fmt, card = '#fff', sel = false, grip = 5 }) {
  const col = d.col || color, P = pieces(d, S); g.save(); g.strokeStyle = g.fillStyle = col; g.lineWidth = d.w || 1.5; if (d.dash) g.setLineDash([6, 4]);
  const stroke = s => { g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(s[2], s[3]); g.stroke(); };
  if (d.type === 'text') { const b = textBox(d, S); g.setLineDash([]); g.font = `${font + 1}px Inter, system-ui, sans-serif`; b.w = Math.min(260, g.measureText(d.txt || '').width + 14); g.fillStyle = card; g.globalAlpha = 0.92; g.beginPath(); g.roundRect(b.x, b.y, b.w, b.h, 5); g.fill(); g.globalAlpha = 1; g.lineWidth = 1; g.stroke(); g.fillStyle = col; g.textAlign = 'left'; g.fillText(d.txt || '', b.x + 7, b.y + 16, 246); }
  else if (isFib(d.type)) {
    const V = levelsOf(d); g.textAlign = 'left';
    P.forEach((s, i) => { const r = d.type === 'fibx' && !d.c ? undefined : V[i]; if (r === undefined) { g.globalAlpha = 0.7; g.setLineDash([3, 4]); stroke(s); g.setLineDash(d.dash ? [6, 4] : []); return; } g.globalAlpha = r === 0 || r === 1 ? 1 : 0.6; stroke(s); g.globalAlpha = 1; g.fillText(`${+(r * 100).toFixed(2)}%  ${fmt(levelPrice(d, r))}`, s[0] + 4, s[1] - 3); }); g.globalAlpha = 1;
  }
  else {
    if ((d.type === 'rect' || (d.type === 'channel' && P[1])) && P.length) { const q = d.type === 'rect' ? [P[0][0], P[0][1], P[1][0], P[0][1], P[1][2], P[1][3], P[2][2], P[2][3]] : [P[0][0], P[0][1], P[0][2], P[0][3], P[1][2], P[1][3], P[1][0], P[1][1]]; g.globalAlpha = 0.1; g.beginPath(); for (let i = 0; i < 8; i += 2) i ? g.lineTo(q[i], q[i + 1]) : g.moveTo(q[i], q[i + 1]); g.fill(); g.globalAlpha = 1; }
    P.forEach((s, i) => { if (d.type === 'channel' && i === 2) { g.setLineDash([3, 4]); g.lineWidth = 1; g.globalAlpha = 0.7; } stroke(s); }); g.globalAlpha = 1; g.setLineDash([]);
    if (d.type === 'arrow' && P[0]) { const [x1, y1, x2, y2] = P[0], r = Math.atan2(y2 - y1, x2 - x1), L = 8 + (d.w || 1.5) * 2; g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - L * Math.cos(r - 0.45), y2 - L * Math.sin(r - 0.45)); g.lineTo(x2 - L * Math.cos(r + 0.45), y2 - L * Math.sin(r + 0.45)); g.fill(); }
    if (d.type === 'hline') { g.textAlign = 'left'; g.fillText(fmt(d.a.p), S.left + 4, P[0][1] - 4); }
  }
  if (sel) { g.setLineDash([]); g.lineWidth = 2; for (const h of handles(d, S)) { g.beginPath(); g.arc(h.x, h.y, grip, 0, 7); g.fillStyle = d.lock ? col : card; g.fill(); g.strokeStyle = col; g.stroke(); } }
  g.restore();
}

// ---------- undo, and two places drawing at once (CH-02) ----------
/** Steps back and forward over whole lists. */
export function steps(max = 100) {
  let back = [], fwd = [];
  return { mark(l) { back.push(l); if (back.length > max) back.shift(); fwd = []; }, undo(now) { if (!back.length) return null; fwd.push(now); return back.pop(); }, redo(now) { if (!fwd.length) return null; back.push(now); return fwd.pop(); }, get canUndo() { return back.length > 0; }, get canRedo() { return fwd.length > 0; } };
}
/** Three-way merge by id: what was changed here since `base` goes on top of what the account has now, so nothing drawn elsewhere is lost. */
export function merge3(base, mine, theirs) {
  const B = new Map(base.map(d => [d.id, JSON.stringify(d)])), M = new Map(mine.map(d => [d.id, d])), out = [];
  for (const d of theirs) { if (!M.has(d.id)) { if (!B.has(d.id)) out.push(d); continue; } const m = M.get(d.id); out.push(JSON.stringify(m) !== B.get(d.id) ? m : d); M.delete(d.id); }
  for (const m of M.values()) if (!B.has(m.id) || JSON.stringify(m) !== B.get(m.id)) out.push(m); return out;
}
