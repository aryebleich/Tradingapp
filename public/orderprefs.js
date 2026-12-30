// EXEC-01: how a member likes to send orders. Kept with the account (GET/PUT /api/prefs/orders); the page and the
// server clean it the same way. Notices never need a tick; a member can hide them, except that trading is halted.
export const NOTICES = { band: 'A limit price far from the market', spread: 'A wide spread', closed: 'The market is closed', stopside: 'A stop on the wrong side of the price', limitside: 'A limit on the wrong side of the stop', marketable: 'A limit that can fill right away', gap: 'A stop can fill past its price', nofill: 'A stop limit may not fill', trail: 'Where a trailing stop starts', tight: 'A very tight trailing stop', tick: 'A price that is rounded' };
export const TYPES = ['market', 'limit', 'stop', 'stop_limit', 'trailing_stop'], MAX_PRESETS = 12;
const num = (v, max) => { const n = Math.round(+v * 1e4) / 1e4; return n > 0 && n <= max ? n : null; };
/** One saved order: how much and what kind. Prices are not kept: a saved price would be wrong the next day. */
export function cleanPreset(p) {
  const name = String(p?.name || '').replace(/[<>]/g, '').trim().slice(0, 24), type = TYPES.includes(p?.type) ? p.type : 'market', qty = num(p?.qty, 1e6), notional = !qty && type === 'market' ? num(p?.notional, 1e7) : null, trail = type === 'trailing_stop' ? num(p?.trail, 50) : null;
  if (!name || !(qty || notional) || (type === 'trailing_stop' && !trail)) return null;
  return { name, side: p.side === 'sell' ? 'sell' : 'buy', type, ...(qty ? { qty } : { notional }), ...(trail ? { trail } : {}), ...(type === 'market' ? {} : { tif: p.tif === 'gtc' ? 'gtc' : 'day' }) };
}
export function cleanOrders(v) {
  const seen = new Set(), presets = [];
  for (const x of Array.isArray(v?.presets) ? v.presets : []) { const p = cleanPreset(x); if (p && !seen.has(p.name.toLowerCase()) && presets.length < MAX_PRESETS) { seen.add(p.name.toLowerCase()); presets.push(p); } }
  return { oneTap: v?.oneTap === true, mute: Object.keys(NOTICES).filter(k => Array.isArray(v?.mute) && v.mute.includes(k)), presets };
}
/** One tap sends without the review: only on practice or test money, and only when no serious notice shows. */
export const canTap = (p, acct, look = []) => !!(p?.oneTap && acct && acct.live === false && !acct.viewOnly && !acct.manual && !shown(p, look).some(w => w.level === 'stop'));
/** The notices left after the ones the member hid. */
export const shown = (p, look) => look.filter(w => !p?.mute?.includes(w.key));
export const presetText = p => `${p.side === 'sell' ? 'Sell' : 'Buy'} ${p.qty ? `${p.qty.toLocaleString('en-US')} ${p.qty === 1 ? 'share' : 'shares'}` : '$' + p.notional.toLocaleString('en-US')} · ${p.type.replace('_', ' ')}${p.trail ? ` ${p.trail}%` : ''}${p.tif === 'gtc' ? ' · until cancelled' : ''}`;
