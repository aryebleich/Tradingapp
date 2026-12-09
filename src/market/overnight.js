// Overnight trading per symbol (TREND-04). The broker's asset record says whether a stock trades
// in its overnight session: Alpaca lists `overnight_tradable` (and `overnight_halted` when that
// session is paused for the stock) in the asset's attributes. Without that data the answer is
// "unknown", and the page says to check with the broker. This only informs: no order changes.
export const OVERNIGHT_NOTE = 'The exchanges began their own overnight (23/5) sessions on Sunday 2026-12-06, 9 PM to 4 AM ET, Sunday to Thursday nights. Brokers decide which stocks they offer overnight.';

export function overnightInfo(asset, symbol = asset?.symbol) {
  const sym = String(symbol || '').toUpperCase();
  if (!asset || typeof asset !== 'object') return { symbol: sym, overnight: null, halted: false, source: 'unknown' };
  if (asset.class && asset.class !== 'us_equity') return { symbol: sym, overnight: null, halted: false, source: 'not-a-stock' };
  const attrs = Array.isArray(asset.attributes) ? asset.attributes.map(String) : null;
  if (!attrs) return { symbol: sym, overnight: null, halted: false, source: 'unknown' };
  const halted = attrs.includes('overnight_halted');
  return { symbol: sym, overnight: attrs.includes('overnight_tradable') && asset.tradable !== false, halted, source: 'broker' };
}
