// EXEC-01: how a member likes to send orders. Kept with the account (GET/PUT /api/prefs/orders); the page and the
// server clean it the same way. Notices never need a tick; a member can hide them, except that trading is halted.
export const NOTICES = { band: 'A limit price far from the market', spread: 'A wide spread', closed: 'The market is closed', stopside: 'A stop on the wrong side of the price', limitside: 'A limit on the wrong side of the stop', marketable: 'A limit that can fill right away', gap: 'A stop can fill past its price', nofill: 'A stop limit may not fill', trail: 'Where a trailing stop starts', tight: 'A very tight trailing stop', tick: 'A price that is rounded' };
export const TYPES = ['market', 'limit', 'stop', 'stop_limit', 'trailing_stop'], MAX_PRESETS = 12;
const num = (v, max) => { const n = Math.round(+v * 1e4) / 1e4; return n > 0 && n <= max ? n : null; };
const pctOf = (v, lo, hi) => { const n = Math.round(+v * 100) / 100; return n >= lo && n <= hi ? n : null; };
/** One saved order: how much and what kind. Prices are not kept: a saved price would be wrong the next day. E-18 and X-10: a buy can
 *  keep its stop and target as percentages (always both), and then its size as a percent of the account at risk instead of a number
 *  of shares; a limit order can walk its price (walk-core.js). */
export function cleanPreset(p) {
  const name = String(p?.name || '').replace(/[<>]/g, '').trim().slice(0, 24), type = TYPES.includes(p?.type) ? p.type : 'market', qty = num(p?.qty, 1e6), notional = !qty && type === 'market' ? num(p?.notional, 1e7) : null, trail = type === 'trailing_stop' ? num(p?.trail, 50) : null;
  const s = pctOf(p?.stopPct, 0.1, 50), g = pctOf(p?.targetPct, 0.1, 500), exits = s && g && p?.side !== 'sell' && ['market', 'limit'].includes(type) && !p?.walk ? { stopPct: s, targetPct: g } : null, riskPct = exits ? pctOf(p.riskPct, 0.05, 10) : null;
  if (p?.riskPct && !riskPct || (p?.stopPct || p?.targetPct) && !exits) return null; // never saved with less protection than was asked for
  if (!name || !(qty || notional || riskPct) || (exits && !riskPct && !Number.isInteger(qty)) || (type === 'trailing_stop' && !trail)) return null;
  return { name, side: p.side === 'sell' ? 'sell' : 'buy', type, ...(riskPct ? { riskPct } : qty ? { qty } : { notional }), ...(exits || {}), ...(p.walk === true && type === 'limit' ? { walk: true } : {}), ...(trail ? { trail } : {}), ...(type === 'market' && !exits ? {} : { tif: p.tif === 'gtc' ? 'gtc' : 'day' }) };
}
/** E-10: the size a ticket starts with for a symbol: { AAPL: { qty: 10 }, 'BTC/USD': { notional: 50 } }. */
export const MAX_SIZES = 100, SYMBOL = /^[A-Z][A-Z0-9.]{0,9}(\/[A-Z]{2,5})?$/;
export function cleanSize(z) { const qty = num(z?.qty, 1e6), notional = qty ? null : num(z?.notional, 1e7); return qty ? { qty } : notional ? { notional } : null; }
function cleanSizes(v) {
  const out = {}; for (const [k, z] of Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? v : {})) { const s = k.trim().toUpperCase(), x = cleanSize(z); if (x && SYMBOL.test(s) && Object.keys(out).length < MAX_SIZES) out[s] = x; }
  return out;
}
export const sizeText = z => (z.qty ? `${z.qty.toLocaleString('en-US', { maximumFractionDigits: 4 })} ${z.qty === 1 ? 'share' : 'shares'}` : '$' + z.notional.toLocaleString('en-US'));
export function cleanOrders(v) {
  const seen = new Set(), presets = [];
  for (const x of Array.isArray(v?.presets) ? v.presets : []) { const p = cleanPreset(x); if (p && !seen.has(p.name.toLowerCase()) && presets.length < MAX_PRESETS) { seen.add(p.name.toLowerCase()); presets.push(p); } }
  const sizes = cleanSizes(v?.sizes);
  return { ...(Object.keys(sizes).length ? { sizes } : {}), oneTap: v?.oneTap === true, mute: Object.keys(NOTICES).filter(k => Array.isArray(v?.mute) && v.mute.includes(k)), presets };
}
/** One tap sends without the review: only on practice or test money, and only when no serious notice shows. */
export const canTap = (p, acct, look = []) => !!(p?.oneTap && acct && acct.live === false && !acct.viewOnly && !acct.manual && !shown(p, look).some(w => w.level === 'stop'));
/** The notices left after the ones the member hid. */
export const shown = (p, look) => look.filter(w => !p?.mute?.includes(w.key));
export const presetText = p => `${p.side === 'sell' ? 'Sell' : 'Buy'} ${p.riskPct ? `with ${p.riskPct}% of the account at risk` : p.qty ? `${p.qty.toLocaleString('en-US')} ${p.qty === 1 ? 'share' : 'shares'}` : '$' + p.notional.toLocaleString('en-US')} · ${p.walk ? 'limit that walks' : p.type.replace('_', ' ')}${p.trail ? ` ${p.trail}%` : ''}${p.stopPct ? ` · stop ${p.stopPct}%, target ${p.targetPct}%` : ''}${p.tif === 'gtc' ? ' · until cancelled' : ''}`;
