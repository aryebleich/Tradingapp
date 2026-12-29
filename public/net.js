// MB-06 (docs/PRO_SPEC.md): is the connection weak right now? Then live prices come every 2 seconds instead of twice a second
// and a chart asks for less history first. Android tells us (navigator.connection); an iPhone doesn't, so the time
// the last answers took decides there. A member who turned on "save data" in the browser gets the light version too.
const SLOW_MS = 1800, took = [], subs = new Set();
let was = false;
const conn = () => globalThis.navigator?.connection || null;
/** Pure: c = navigator.connection (or null), ms = how long the last answers took, oldest first. */
export function isWeak(c, ms = []) {
  if (c?.saveData) return true;
  const type = c?.effectiveType || '';
  if (type === '2g' || type === 'slow-2g' || (type === '3g' && c.downlink < 0.7)) return true;
  const l = ms.slice(-5).sort((a, b) => a - b);
  return l.length >= 3 && l[Math.floor(l.length / 2)] > SLOW_MS;
}
export const weak = () => isWeak(conn(), took);
const check = () => { const w = weak(); if (w === was) return; was = w; for (const f of subs) f(w); };
/** A small request took this long. */
export function timed(ms) { took.push(ms); if (took.length > 5) took.shift(); check(); }
export function onWeak(f) { subs.add(f); return () => subs.delete(f); }
conn()?.addEventListener?.('change', check);
was = weak();
