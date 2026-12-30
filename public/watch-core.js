// A-08 (docs/PRO_SPEC.md): what a watchlist can hold besides its symbols: a folder, the columns the member picked, how it is
// sorted, a color flag and a note per symbol. The page (public/pages/watchlists.js), the server (src/market/watchlists.js)
// and the tests use the same checks. No DOM and no network here.
import { FIELDS, show as showField } from './scan-core.js';

export const MAX_LISTS = 1000, MAX_SYMBOLS = 200, MAX_MAIN = 30, MAX_COLS = 14, MAX_NOTE = 500; // the first number only keeps one request a sane size; Market overview shows My watchlist whole, up to 30
// The flags have a name as well as a color, so nobody has to tell two colors apart.
export const FLAGS = ['No flag', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple'];
// The columns every list can show, then every figure of the scanner (scan-core.js).
export const BASE = {
  px: ['Last', 'The latest price, with its source and how fresh it is in "Price source".'], chg: ['Today', 'The price against the previous close.'],
  spark: ['30 days', 'The closes of the last 30 trading days.'], src: ['Price source', 'Where the price came from, and whether it is real-time, delayed or the last close.'],
  earn: ['Next earnings', 'The next earnings date in the calendar for the coming three months. Dates can move.'], note: ['Note', 'Your own note.'],
};
export const DEFAULT_COLS = ['px', 'chg', 'spark', 'src'];
const HIDE = new Set(['price', 'change']); // the same as Last and Today
export const COL_GROUPS = (() => {
  const g = { Basics: Object.keys(BASE) };
  for (const f of Object.values(FIELDS)) if (!HIDE.has(f.id)) (g[f.group] ||= []).push(f.id);
  return Object.entries(g);
})();
export const colOk = c => Object.hasOwn(BASE, c) || (Object.hasOwn(FIELDS, c) && !HIDE.has(c));
export const colName = c => BASE[c]?.[0] || FIELDS[c]?.name || c;
export const colAbout = c => BASE[c]?.[1] || FIELDS[c]?.calc || '';
export const colText = (c, v) => showField(c, v);
export const isFigure = c => !Object.hasOwn(BASE, c);
/** The columns that need the figures of the scanner or the earnings calendar. */
export const needs = cols => ({ figures: cols.filter(isFigure), earn: cols.includes('earn') });

export function cleanCols(v) {
  const l = [...new Set((Array.isArray(v) ? v : []).map(String).filter(colOk))].slice(0, MAX_COLS);
  return l.length ? l : [...DEFAULT_COLS];
}
export function cleanSort(v) {
  const k = String(v?.k || ''); return k && (k === 'symbol' || k === 'flag' || colOk(k)) && k !== 'spark' && k !== 'src' ? { k, dir: v.dir === 'up' ? 'up' : 'down' } : null;
}
export const cleanFolder = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
export const cleanNote = v => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, MAX_NOTE);
/** Flags and notes belong to the symbols of the list; those of a removed symbol go with it. */
export function cleanMarks(w, symbols) {
  const has = new Set(symbols), flags = {}, notes = {};
  for (const [s, n] of Object.entries(w?.flags || {})) if (has.has(s) && Number.isInteger(n) && n > 0 && n < FLAGS.length) flags[s] = n;
  for (const [s, t] of Object.entries(w?.notes || {})) { const x = cleanNote(t); if (has.has(s) && x) notes[s] = x; }
  return { flags, notes };
}
/** The member's order: the symbols named first in that order, then the ones the page did not know about yet. */
export const reorder = (symbols, order) => { const has = new Set(symbols), first = [...new Set(order)].filter(s => has.has(s)), f = new Set(first); return [...first, ...symbols.filter(s => !f.has(s))]; };
export const move = (list, from, to) => { const l = [...list]; if (from < 0 || from >= l.length || to < 0 || to >= l.length) return l; l.splice(to, 0, l.splice(from, 1)[0]); return l; };
/** Sorted symbols. val(symbol, column) gives a number, a text or null; a symbol without a value is always last. */
export function sorted(symbols, sort, val) {
  if (!sort) return [...symbols];
  const k = sort.dir === 'up' ? 1 : -1, at = new Map(symbols.map((s, i) => [s, i])), v = new Map(symbols.map(s => [s, sort.k === 'symbol' ? s : val(s, sort.k)]));
  return [...symbols].sort((a, b) => { const x = v.get(a), y = v.get(b), nx = x == null || x === '', ny = y == null || y === ''; if (nx || ny) return nx - ny || at.get(a) - at.get(b); return (typeof x === 'string' ? x.localeCompare(y) : x - y) * k || at.get(a) - at.get(b); });
}
/** Lists by folder, in the order they are kept: [[folder, lists]], the ones without a folder first. */
export function byFolder(lists) {
  const g = new Map([['', []]]); for (const w of lists) { const f = w.folder || ''; if (!g.has(f)) g.set(f, []); g.get(f).push(w); }
  return [...g].filter(([, l]) => l.length);
}

// ---------- MB-09: what a swipe on a row does ----------
export const SWIPES = { trade: 'Trade', alert: 'Set an alert', chart: 'Open the chart', flag: 'Next color flag', off: 'Nothing' };
/** How far a row has been pulled: null while it is not a sideways pull, else { dx, side, on }: side 'r' = pulled to the right. */
export function pull({ x0, y0, x1, y1 }, width) {
  const dx = x1 - x0, dy = Math.abs(y1 - y0); if (Math.abs(dx) < 12 || dy > Math.abs(dx) * 0.6) return null;
  return { dx, side: dx > 0 ? 'r' : 'l', on: Math.abs(dx) >= Math.min(110, width * 0.28) };
}
