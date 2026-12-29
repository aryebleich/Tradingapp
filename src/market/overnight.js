// Overnight trading per symbol (TREND-04). The broker's asset record says whether a stock trades
// in its overnight session: Alpaca lists `overnight_tradable` (and `overnight_halted` when that
// session is paused for the stock) in the asset's attributes. Without that data the answer is
// "unknown", and the page says to check with the broker. overnightGuard (below) uses the same answer
// to refuse an overnight order for a stock that is not tradable or is halted tonight.
import { nyTime } from '../core/time.js';
import { tradingSession, isOvernight } from './market-calendar.js';
export const OVERNIGHT_NOTE = 'The exchanges began their own overnight (23/5) sessions on Sunday 2026-12-06, 9 PM to 4 AM ET, Sunday to Thursday nights. Brokers decide which stocks they offer overnight.';

export function overnightInfo(asset, symbol = asset?.symbol) {
  const sym = String(symbol || '').toUpperCase();
  if (!asset || typeof asset !== 'object') return { symbol: sym, overnight: null, halted: false, source: 'unknown' };
  if (asset.class && asset.class !== 'us_equity') return { symbol: sym, overnight: null, halted: false, source: 'not-a-stock' };
  const attrs = Array.isArray(asset.attributes) ? asset.attributes.map(String) : null;
  // The fields can come as entries of `attributes` or as booleans on the asset itself.
  const flag = k => (typeof asset[k] === 'boolean' ? asset[k] : attrs ? attrs.includes(k) : null);
  const tradable = flag('overnight_tradable');
  if (tradable == null) return { symbol: sym, overnight: null, halted: false, source: 'unknown' };
  return { symbol: sym, overnight: tradable && asset.tradable !== false, halted: flag('overnight_halted') === true, source: 'broker' };
}

// ---------- the asset list for the overnight session (NMS 23/5, 2026-12-06) ----------
// Alpaca refreshes overnight_tradable / overnight_halted before each night, so the list is synced at
// 7:55 PM ET (the overnight job below), and any answer read before tonight's sync point is read again.
export const SYNC_MIN = 1195; // 7:55 PM New York time
const cache = new Map(); // symbol -> { at, info }
let synced = { at: 0, count: 0 };
// The latest 7:55 PM ET at or before t (as a timestamp).
export function syncPoint(t = Date.now()) {
  const { minutes } = nyTime(t), back = (minutes >= SYNC_MIN ? minutes - SYNC_MIN : minutes + 1440 - SYNC_MIN) * 60e3;
  return Math.floor((t - back) / 60e3) * 60e3;
}
const fresh = (at, t) => at >= syncPoint(t) && t - at < 24 * 3600e3;
// One symbol: from the synced list when it is current, otherwise from fetchAsset(symbol) (cached).
export async function overnightFor(symbol, fetchAsset, t = Date.now()) {
  const sym = String(symbol || '').toUpperCase(), hit = cache.get(sym);
  if (hit && fresh(hit.at, t)) return hit.info;
  if (fresh(synced.at, t) && synced.count) return { symbol: sym, overnight: false, halted: false, source: 'broker' }; // not in tonight's list
  const info = overnightInfo(await fetchAsset(sym).catch(() => null), sym);
  if (cache.size > 20000) cache.clear();
  if (info.source === 'broker') cache.set(sym, { at: t, info });
  return info;
}
// The whole list (listAssets returns active US equities). Called by the job at 7:55 PM ET.
export async function syncOvernightAssets(listAssets, t = Date.now()) {
  const list = await listAssets();
  let n = 0;
  for (const a of Array.isArray(list) ? list : []) {
    const info = overnightInfo(a, a.symbol);
    if (info.source !== 'broker') continue;
    cache.set(info.symbol, { at: t, info }); if (info.overnight) n++;
  }
  synced = { at: t, count: n };
  return n;
}
export const syncStatus = () => ({ ...synced });
// The job: once a night, at or after 7:55 PM ET, before a night that has an overnight session.
export async function overnightSyncTick(t = Date.now(), listAssets) {
  const { minutes } = nyTime(t);
  if (minutes < SYNC_MIN || fresh(synced.at, t)) return 0;
  if (!isOvernight(t + (1200 - minutes) * 60e3)) return 0; // tonight has no session (weekend or holiday ahead)
  if (!listAssets) listAssets = await platformAssetLister();
  return listAssets ? syncOvernightAssets(listAssets, t) : 0;
}
// The platform's own keys: a Trading API key (ALPACA_KEY_ID / ALPACA_SECRET) or the Broker API.
export async function platformAssetLister() {
  const { URLS, request } = await import('../alpaca/http.js');
  const query = { status: 'active', asset_class: 'us_equity' };
  if (process.env.ALPACA_KEY_ID && process.env.ALPACA_SECRET) return () => request(URLS.trading(false), '/v2/assets', { auth: { keys: [process.env.ALPACA_KEY_ID, process.env.ALPACA_SECRET] }, query, timeout: 60000 });
  const B = await import('../alpaca/broker.js');
  return B.brokerEnabled() ? () => request(URLS.broker(), '/v1/assets', { auth: B.brokerAuth(), query, timeout: 60000 }) : null;
}
// Before an Alpaca stock order that asks to trade overnight (extended_hours during the overnight
// session): refuse it when the broker says the stock is not overnight-tradable or is halted tonight.
// Unknown stays allowed: Alpaca itself decides, and rejects what it can't route.
export async function overnightGuard(body, fetchAsset, t = Date.now()) {
  if (!body?.extended_hours || !body.symbol || String(body.symbol).includes('/') || /\d{6}[CP]\d{8}$/.test(body.symbol)) return null;
  if (tradingSession(t).session !== 'overnight') return null;
  const info = await overnightFor(body.symbol, fetchAsset, t);
  if (info.overnight === false) throw Object.assign(new Error(`${info.symbol} is not offered in the overnight session at your broker. It can trade again from 4:00 AM ET (pre-market).`), { status: 400, overnight: info });
  if (info.halted) throw Object.assign(new Error(`Overnight trading in ${info.symbol} is halted tonight at your broker. It can trade again from 4:00 AM ET (pre-market).`), { status: 400, overnight: info });
  return info;
}
