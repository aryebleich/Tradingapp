// WS-03: the Workspace panels drawn from the member's own positions: the market map (tile size = market value, color =
// today's move), what the account holds, gain and loss by position, and the biggest moves of a list.
// Strings of HTML only; public/pages/workspace.js loads the numbers and puts them on the board.
import { squarify, tone } from './treemap.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const SLICES = ['#2563eb', '#f97316', '#8b5cf6', '#14b8a6', '#e11d48', '#ca8a04'];
const pc = (v, d = 2) => (v == null ? '-' : `${v > 0 ? '+' : ''}${v.toFixed(d)}%`), cls = v => (v > 0 ? 'pos' : v < 0 ? 'neg' : ''), usd = v => `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2 })}`;
const money = v => `${v > 0 ? '+' : ''}${usd(v)}`;

/** One position with what the panels need: size = market value without its sign, move = today's change of the price in %. */
export function holding(p) {
  const value = Number(p.value) || 0, short = value < 0 || Number(p.qty) < 0, day = p.dayPl == null ? null : Number(p.dayPl), now = Number(p.qty) * Number(p.price), before = now - day;
  return { s: String(p.symbol), value: Math.abs(value), short, day, pnl: p.pnl == null ? null : Number(p.pnl), move: day == null || !Number.isFinite(before) || Math.abs(before) < 1e-9 ? null : day / Math.abs(before) * 100 * (short ? -1 : 1) };
}
/** Today's change of all positions together: { day, pct } over the positions with a known move, or null. */
export function today(list) {
  const k = list.filter(x => x.day != null); if (!k.length) return null; const day = k.reduce((s, x) => s + x.day, 0), was = k.reduce((s, x) => s + x.value - (x.short ? -x.day : x.day), 0);
  return { day, pct: was > 0 ? day / was * 100 : null, missing: list.length - k.length };
}
export function mapHtml(list, w, h) {
  const total = list.reduce((s, x) => s + x.value, 0), P = v => `${(v * 100).toFixed(3)}%`;
  return squarify(list, 0, 0, w, h).map(t => {
    const share = t.value / total * 100, say = `${t.s}${t.short ? ' (sold short)' : ''}: ${usd(t.value)}, ${share.toFixed(1)}% of your positions, ${t.move == null ? 'no price move yet' : `price ${pc(t.move)} today`}${t.day == null ? '' : `, ${money(t.day)} for you`}`;
    const size = Math.max(10, Math.min(26, Math.sqrt(t.w * t.h) / 6)), fits = t.w >= Math.max(34, t.s.length * size * 0.74 + 4) && t.h >= size + 6;
    return `<button type="button" class="tm-t tm-${tone(t.move)}" draggable="true" data-pick="${esc(t.s)}" style="left:${P(t.x / w)};top:${P(t.y / h)};width:${P(t.w / w)};height:${P(t.h / h)}" title="${esc(say)}" aria-label="${esc(say)}">${fits ? `<b data-no-tr style="font-size:${size.toFixed(1)}px">${esc(t.s)}</b>${t.h >= size + 24 && t.w >= 50 ? `<span>${t.move == null ? '-' : pc(t.move)}</span>` : ''}${t.h >= size + 44 && t.w >= 76 ? `<span class="tm-v">${usd(t.value)}</span>` : ''}` : ''}</button>`;
  }).join('');
}
export const mapKey = () => `<div class="wm-key" aria-hidden="true"><span>-3%</span>${['d3', 'd2', 'd1', 'z', 'u1', 'u2', 'u3'].map(k => `<i class="tm-${k}"></i>`).join('')}<span>+3%</span></div>`;

/** The slices of the ring: the six largest positions, the rest together, and cash. */
export function shares(list, cash = 0) {
  const s = [...list].filter(x => x.value > 0).sort((a, b) => b.value - a.value), out = s.slice(0, SLICES.length).map((x, i) => ({ name: x.s, sym: x.s, value: x.value, color: SLICES[i] })), rest = s.slice(SLICES.length);
  if (rest.length === 1) out.push({ name: rest[0].s, sym: rest[0].s, value: rest[0].value, color: 'var(--mu)' }); else if (rest.length) out.push({ name: `${rest.length} others`, value: rest.reduce((a, x) => a + x.value, 0), color: 'var(--mu)' });
  if (cash > 0) out.push({ name: 'Cash', value: cash, color: 'color-mix(in srgb, var(--mu) 30%, var(--card))' });
  const total = out.reduce((a, x) => a + x.value, 0); return out.map(x => ({ ...x, pct: total ? x.value / total * 100 : 0 }));
}
export function ringHtml(sl) {
  const R = 40, L = 2 * Math.PI * R, total = sl.reduce((a, x) => a + x.value, 0); let at = 0;
  const arcs = sl.map(x => { const len = x.pct / 100 * L, gap = sl.length > 1 ? Math.min(1.4, len * 0.4) : 0, a = `<circle cx="50" cy="50" r="${R}" fill="none" stroke="${x.color}" stroke-width="13" stroke-dasharray="${(len - gap).toFixed(2)} ${(L - len + gap).toFixed(2)}" stroke-dashoffset="${(-at).toFixed(2)}"><title>${esc(x.name)}: ${usd(x.value)}, ${x.pct.toFixed(1)}%</title></circle>`; at += len; return a; }).join('');
  return `<div class="wr"><svg viewBox="0 0 100 100" role="img" aria-label="Share of each position; the list has the numbers"><g transform="rotate(-90 50 50)">${arcs}</g><text x="50" y="49" text-anchor="middle" class="wr-n">${esc(usd(Math.round(total)))}</text><text x="50" y="59" text-anchor="middle" class="wr-l">in total</text></svg>
    <ul class="wr-k">${sl.map(x => `<li><i style="background:${x.color}"></i>${x.sym ? `<button type="button" class="wp-sym" draggable="true" data-pick="${esc(x.sym)}" data-no-tr>${esc(x.name)}</button>` : `<span>${esc(x.name)}</span>`}<span class="num">${usd(x.value)}</span><b class="num">${x.pct.toFixed(1)}%</b></li>`).join('')}</ul></div>`;
}
/** Bars left and right of zero: rows of { s, v, text }. The largest gain is first. */
export function barsHtml(rows) {
  const r = rows.filter(x => x.v != null).sort((a, b) => b.v - a.v), m = Math.max(1e-9, ...r.map(x => Math.abs(x.v)));
  return `<ul class="wb">${r.map(x => `<li><button type="button" class="wp-sym" draggable="true" data-pick="${esc(x.s)}" data-no-tr>${esc(x.s)}</button><span class="wb-t" aria-hidden="true"><i class="${x.v < 0 ? 'd' : 'u'}" style="width:${(Math.abs(x.v) / m * 50).toFixed(2)}%"></i></span><span class="num ${cls(x.v)}">${esc(x.text)}</span></li>`).join('')}</ul>`;
}
export const gainRows = (list, mode) => list.map(x => ({ s: x.s, v: mode === 'day' ? x.day : x.pnl })).map(x => ({ ...x, text: x.v == null ? '-' : money(x.v) }));
export const moveRows = (q, n = 16) => { const k = q.filter(x => x.c != null).sort((a, b) => Math.abs(b.c) - Math.abs(a.c)).slice(0, n); return k.map(x => ({ s: x.s, v: x.c, text: pc(x.c) })); };

// ---------- the pictures in the "Add panel" picker ----------
const I = (...d) => `<svg viewBox="0 0 48 30" aria-hidden="true">${d.join('')}</svg>`, r = (x, y, w, h, c = 'a') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" class="${c}"/>`;
export const PICTURES = {
  posmap: I(r(2, 2, 22, 26, 'g'), r(26, 2, 20, 14, 'd'), r(26, 18, 11, 10, 'g'), r(39, 18, 7, 10, 'm')), alloc: I('<circle cx="24" cy="15" r="9.5" fill="none" stroke-width="5" class="sm"/><circle cx="24" cy="15" r="9.5" fill="none" stroke-width="5" class="sa" stroke-dasharray="26 60"/>'),
  posbars: I(r(24, 3, 18, 5, 'g'), r(24, 10, 9, 5, 'g'), r(17, 17, 7, 5, 'd'), r(8, 24, 16, 5, 'd')), equity: I('<path d="M3 25 12 18 20 21 30 10 38 13 45 5" fill="none" stroke-width="2.4" class="sa"/>'),
  positions: I(...[4, 12, 20].flatMap(y => [r(4, y, 12, 4, 'a'), r(22, y, 10, 4, 'm'), r(36, y, 8, 4, 'g')])), orders: I(...[4, 12, 20].flatMap(y => [r(4, y, 4, 4, 'a'), r(12, y, 32, 4, 'm')])), risk: I('<path d="M24 3 36 7v8c0 7-6 11-12 13-6-2-12-6-12-13V7z" fill="none" stroke-width="2.2" class="sa"/>'),
  watch: I(...[4, 12, 20].flatMap((y, i) => [r(4, y, 14, 4, 'a'), r(34, y, 10, 4, i === 1 ? 'd' : 'g')])), heat: I(...[0, 1, 2, 3, 4, 5, 6, 7].map(i => r(3 + i % 4 * 11, 4 + (i > 3 ? 12 : 0), 9, 10, 'gdgmggdm'[i]))), movers: I(r(4, 4, 36, 5, 'g'), r(4, 12, 24, 5, 'd'), r(4, 20, 14, 5, 'g')),
  saved: I(r(4, 3, 40, 6, 'a'), ...[13, 19, 25].flatMap(y => [r(4, y, 12, 3, 'm'), r(24, y, 8, 3, 'm'), r(36, y, 8, 3, 'g')])),
  scan: I('<circle cx="20" cy="13" r="9" fill="none" stroke-width="2.4" class="sa"/><path d="M27 20l9 8" fill="none" stroke-width="2.600" class="sa"/>', r(15, 9, 10, 2.5, 'g'), r(15, 14, 7, 2.5, 'm')), ladder: I(...[2, 8, 14, 20].flatMap((y, i) => [r(i < 2 ? 34 : 4, y, 10, 4, i < 2 ? 'd' : 'g'), r(18, y, 12, 4, 'm')])),
  news: I(r(4, 4, 14, 12, 'a'), r(22, 4, 22, 3, 'm'), r(22, 10, 18, 3, 'm'), r(4, 20, 40, 3, 'm'), r(4, 25, 30, 3, 'm')), ticket: I(r(8, 3, 15, 7, 'g'), r(25, 3, 15, 7, 'm'), r(8, 13, 32, 5, 'm'), r(8, 21, 32, 7, 'a')), notes: I(r(8, 4, 32, 3, 'm'), r(8, 11, 26, 3, 'm'), r(8, 18, 30, 3, 'm'), r(8, 25, 16, 3, 'a')),
};
