// CH-08, C-10 (docs/PRO_SPEC.md): an indicator made without code. A spec holds lines (a sum of parts, worked out from left to
// right) and conditions; toScript() turns it into Brightolio Script, so there is one engine for the chart, the alerts and the
// scripts, and "Open as a script" shows exactly what runs. Used by the builder (indicator-builder.js) and the server.
//   part: { k: 'p', s } a price or volume | { k: 'n', v } a number | { k: 'l', i } one of the lines | { k: 'i', id, p, l } line l of an indicator
//         x: times this number, ago: that many bars earlier
import { byId, cleanParams } from './indicators.js';
import { lineNames } from './chart-core.js';

export const PRICES = { close: 'Close', open: 'Open', high: 'High', low: 'Low', hl2: 'Middle (H+L)/2', hlc3: 'Typical (H+L+C)/3', ohlc4: 'Average (O+H+L+C)/4', volume: 'Volume' };
export const MATH = { '+': '+ plus', '-': '− minus', '*': '× times', '/': '÷ divided by' };
export const TESTS = { '>': 'is above', '<': 'is below', up: 'crosses above', down: 'crosses below' };
export const MAX = { lines: 4, terms: 5, conds: 6 };
const num = (v, lo, hi) => (v !== '' && v != null && Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +(+v).toPrecision(8))) : null);
export const cleanName = (v, or = '') => String(v ?? '').replace(/[\u0000-\u001f<>"'`\\]/g, '').trim().slice(0, 40) || or;

function part(x, lines) {
  let o = null;
  if (x?.k === 'p' && Object.hasOwn(PRICES, String(x.s))) o = { k: 'p', s: x.s };
  else if (x?.k === 'n' && num(x.v, -1e12, 1e12) != null) return { k: 'n', v: num(x.v, -1e12, 1e12) };
  else if (x?.k === 'l' && Number.isInteger(x.i) && x.i >= 0 && x.i < lines) o = { k: 'l', i: x.i };
  else if (x?.k === 'i' && byId(x.id)) { const p = cleanParams(x.id, x.p), n = lineNames(x.id, p).length; o = { k: 'i', id: x.id, p, l: Math.max(0, Math.min(Math.max(0, n - 1), Math.round(+x.l || 0))) }; }
  if (!o) return null;
  const t = num(x.x, -1e6, 1e6), ago = num(x.ago, 0, 500); if (t != null && t !== 1) o.x = t; if (ago) o.ago = Math.round(ago); return o;
}
/** A spec, checked. Parts that can't be read are left out; a line only uses lines above it. */
export function cleanSpec(v) {
  const o = { name: cleanName(v?.name, 'My indicator'), pane: v?.pane === 'price' ? 'price' : 'sub', lines: [], conds: [], join: v?.join === 'or' ? 'or' : 'and' };
  for (const l of (Array.isArray(v?.lines) ? v.lines : []).slice(0, MAX.lines)) {
    const t = []; for (const x of (Array.isArray(l?.t) ? l.t : []).slice(0, MAX.terms)) { const p = part(x, o.lines.length); if (p) t.push(t.length ? { ...p, op: Object.hasOwn(MATH, String(x.op)) ? x.op : '+' } : p); }
    if (t.length) o.lines.push({ n: l.auto ? autoName(t) : cleanName(l.n, `Line ${o.lines.length + 1}`), t, ...(l.auto ? { auto: true } : {}) });
  }
  for (const c of (Array.isArray(v?.conds) ? v.conds : []).slice(0, MAX.conds)) { const a = part(c?.a, o.lines.length), b = part(c?.b, o.lines.length); if (a && b && Object.hasOwn(TESTS, String(c.op))) o.conds.push({ a, op: c.op, b }); }
  return o;
}

// ---------- to a script ----------
const EASY = { sma: 'sma', ema: 'ema', wma: 'wma', smma: 'rma' };
function code(x) {
  let s;
  if (x.k === 'n') return x.v < 0 ? `(${x.v})` : String(x.v);
  if (x.k === 'p') s = x.s; else if (x.k === 'l') s = `line${x.i + 1}`;
  else if (EASY[x.id]) s = `ta.${EASY[x.id]}(${x.p.source}, ${x.p.length})`; else if (x.id === 'rsi' && x.l === 0) s = `ta.rsi(${x.p.source}, ${x.p.length})`; else if (x.id === 'atr') s = `ta.atr(${x.p.length})`;
  else { const d = byId(x.id), own = Object.entries(x.p).filter(([k, v]) => v !== d.params[k]).map(([k, v]) => `, ${k}=${typeof v === 'string' ? `"${v}"` : v}`).join(''), n = lineNames(x.id, x.p)[x.l]; s = `ind("${x.id}"${x.l && n ? `, "${n}"` : ''}${own})`; }
  if (x.ago) s += `[${x.ago}]`; return x.x != null ? `(${x.x} * ${s})` : s;
}
const COLORS = ['blue', 'orange', 'purple', 'teal'];
export function toScript(v) {
  const S = cleanSpec(v), out = ['//@version=1', '// Made with the indicator builder', `indicator("${S.name}", overlay=${S.pane === 'price'})`];
  S.lines.forEach((l, i) => { out.push(`line${i + 1} = ${l.t.reduce((s, x, j) => (j ? `${j > 1 ? `(${s})` : s} ${x.op} ${code(x)}` : code(x)), '')}`); out.push(`plot(line${i + 1}, "${l.n}", color=color.${COLORS[i]})`); });
  if (S.conds.length) {
    S.conds.forEach((c, i) => out.push(`when${i + 1} = ${c.op === 'up' ? `ta.crossover(${code(c.a)}, ${code(c.b)})` : c.op === 'down' ? `ta.crossunder(${code(c.a)}, ${code(c.b)})` : `${code(c.a)} ${c.op} ${code(c.b)}`}`));
    out.push(`all = ${S.conds.map((_, i) => `when${i + 1}`).join(` ${S.join} `)}`, '// Only the bar on which it becomes true', 'signal = all and not all[1]', `plotshape(signal, "${S.name}")`, `alertcondition(signal, "${S.name}")`);
  }
  return out.join('\n');
}

// ---------- in words ----------
export function partText(x) {
  const n = x.k === 'n' ? String(x.v) : x.k === 'p' ? PRICES[x.s] : x.k === 'l' ? `Line ${x.i + 1}` : (() => { const d = byId(x.id), ab = /\(([A-Z]{2,5})\)$/.exec(d.name)?.[1] || d.name.replace(/ \(.*/, ''), nums = Object.entries(x.p).filter(([k]) => ['length', 'fast', 'slow', 'signal', 'k', 'd'].includes(k)).map(e => e[1]).join(', '), ln = lineNames(x.id, x.p); return `${ab}${nums ? ` ${nums}` : ''}${x.p.source && x.p.source !== 'close' ? ` of ${PRICES[x.p.source].toLowerCase()}` : ''}${ln.length > 1 ? `: ${ln[x.l]}` : ''}`; })();
  return `${x.x != null ? `${x.x} × ` : ''}${n}${x.ago ? `, ${x.ago} bar${x.ago === 1 ? '' : 's'} ago` : ''}`;
}
/** The name of a line the member has not named: what it is made of. */
const SIGN = { '+': 'plus', '-': 'minus', '*': 'x', '/': '/' }, autoName = t => cleanName(t.map((x, i) => (i ? ` ${SIGN[x.op]} ` : '') + partText(x).replace(/×/g, 'x')).join(''), 'Line');
export const condsText = S => S.conds.map(c => `${partText(c.a)} ${TESTS[c.op]} ${partText(c.b)}`).join(S.join === 'or' ? ', or ' : ', and ');

const I = (id, p = {}, l = 0, more = {}) => ({ k: 'i', id, p, l, ...more }), P = s => ({ k: 'p', s }), N = v => ({ k: 'n', v });
/** Places to start from. */
export const STARTS = {
  trend: ['Trend with volume', { name: 'Trend with volume', pane: 'price', lines: [{ n: 'EMA 9', t: [I('ema', { length: 9 })] }, { n: 'EMA 21', t: [I('ema', { length: 21 })] }], conds: [{ a: { k: 'l', i: 0 }, op: '>', b: { k: 'l', i: 1 } }, { a: P('volume'), op: '>', b: I('volma', { length: 20 }, 1, { x: 2 }) }] }],
  far: ['Distance from an average', { name: 'Percent from the 50-bar average', pane: 'sub', lines: [{ n: 'Percent', t: [P('close'), { ...I('sma', { length: 50 }), op: '/' }, { ...N(1), op: '-' }, { ...N(100), op: '*' }] }], conds: [{ a: { k: 'l', i: 0 }, op: 'up', b: N(5) }] }],
  dip: ['A dip in a rising trend', { name: 'Dip in a rising trend', pane: 'sub', lines: [{ n: 'RSI', t: [I('rsi', { length: 14 })] }], conds: [{ a: P('close'), op: '>', b: I('sma', { length: 200 }) }, { a: { k: 'l', i: 0 }, op: 'up', b: N(30) }] }],
  empty: ['An empty page', { name: 'My indicator', pane: 'sub', lines: [], conds: [] }],
};
export const newPart = kind => (kind === 'p' ? P('close') : kind === 'n' ? N(0) : kind.startsWith('l:') ? { k: 'l', i: +kind.slice(2) } : I(kind, cleanParams(kind, {})));
/** Takes line i away; what used it becomes the close, so nothing points at a line that is gone. */
export function dropLine(S, i) { const fix = x => (x.k !== 'l' ? x : x.i === i ? { ...x, k: 'p', s: 'close', i: undefined } : x.i > i ? { ...x, i: x.i - 1 } : x); return { ...S, lines: S.lines.filter((_, j) => j !== i).map(l => ({ ...l, t: l.t.map(fix) })), conds: S.conds.map(c => ({ ...c, a: fix(c.a), b: fix(c.b) })) }; }
/** Moves an item of a list; lines keep pointing at the same line, and a line that would use a later one can't move past it (null). */
export function move(S, list, from, to) {
  if (from === to || to < 0 || to >= S[list].length) return null; const order = S[list].map((_, i) => i); order.splice(to, 0, order.splice(from, 1)[0]); const next = { ...S, [list]: order.map(i => S[list][i]) }; if (list !== 'lines') return next;
  const at = i => order.indexOf(i), fix = x => (x.k === 'l' ? { ...x, i: at(x.i) } : x); next.lines = next.lines.map(l => ({ ...l, t: l.t.map(fix) })); next.conds = next.conds.map(c => ({ ...c, a: fix(c.a), b: fix(c.b) }));
  return next.lines.every((l, i) => l.t.every(x => x.k !== 'l' || x.i < i)) ? next : null;
}
