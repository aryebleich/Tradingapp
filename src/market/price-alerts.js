// ALERT-02: smarter price alerts. Besides "above / below a price" an alert can watch a percent move
// from the previous close or from today's open, or a cross of a moving average of daily closes. An
// alert fires once (then turns off), or repeats with a quiet period so it never fires again within
// that time. Every alert reaches the member through notify (inbox, push, then text or email).
import { all, run, now } from '../core/db.js';
import { nyTime } from '../core/time.js';

export const KINDS = { price: 'Price', pct_close: 'Move from the previous close', pct_open: 'Move from today\'s open', sma: 'Moving average' };
export const SMA_DAYS = [20, 50, 200];
export const QUIET_MIN = { min: 15, max: 7 * 1440, dflt: 1440 };

// Checks and normalizes a new alert from the request body; throws a 400 with a plain message.
export function parseAlert(b = {}) {
  const bad = m => Object.assign(new Error(m), { status: 400 });
  const symbol = String(b.symbol || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.]{0,9}(\/[A-Z]{3,4})?$/.test(symbol)) throw bad('Enter a ticker, for example AAPL.');
  const kind = Object.hasOwn(KINDS, b.kind || 'price') ? (b.kind || 'price') : null;
  if (!kind) throw bad('Pick what the alert watches.');
  if (!['above', 'below'].includes(b.op)) throw bad('Pick above or below (up or down).');
  const v = +(kind === 'sma' ? (b.price || b.days) : b.price);
  if (kind === 'price' && !(v > 0 && v < 1e7)) throw bad('Enter a price above 0.');
  if (kind.startsWith('pct') && !(v >= 0.1 && v <= 100)) throw bad('Enter a move between 0.1% and 100%.');
  if (kind === 'sma' && !SMA_DAYS.includes(v)) throw bad(`Pick a ${SMA_DAYS.join(', ')}-day average.`);
  const repeat = b.repeat === true || b.repeat === 'on' || b.repeat === '1' ? 1 : 0;
  const q = Math.round(+b.quiet_min || QUIET_MIN.dflt);
  return { symbol, kind, op: b.op, price: v, repeat, quiet_min: repeat ? Math.min(Math.max(q, QUIET_MIN.min), QUIET_MIN.max) : null };
}

const f2 = x => (+x).toFixed(2);
// Whether an alert's condition holds now, and the message. ctx: { px, prevClose, open, sma: { 20: .. } }.
export function evaluate(a, ctx) {
  const { px } = ctx, kind = a.kind || 'price';
  if (!(px > 0)) return null;
  if (kind === 'price') return (a.op === 'above' ? px >= a.price : px <= a.price) ? `${a.symbol} is ${f2(px)} (${a.op} ${a.price})` : null;
  if (kind === 'pct_close' || kind === 'pct_open') {
    const base = kind === 'pct_close' ? ctx.prevClose : ctx.open;
    if (!(base > 0)) return null;
    const ch = (px / base - 1) * 100, from = kind === 'pct_close' ? 'yesterday\'s close' : 'today\'s open';
    const hit = a.op === 'above' ? ch >= a.price : ch <= -a.price;
    return hit ? `${a.symbol} is ${ch >= 0 ? 'up' : 'down'} ${Math.abs(ch).toFixed(2)}% from ${from} (${f2(px)}; your alert: ${a.op === 'above' ? 'up' : 'down'} ${a.price}%)` : null;
  }
  if (kind === 'sma') {
    const m = ctx.sma?.[a.price];
    if (!(m > 0)) return null;
    return (a.op === 'above' ? px > m : px < m) ? `${a.symbol} is ${f2(px)}, ${a.op} its ${a.price}-day average (${f2(m)})` : null;
  }
  return null;
}

// Yesterday's close, today's open and the moving averages from daily bars (oldest first, t in ms).
export function contextFrom(bars, px, t = now()) {
  const today = nyTime(t).day, done = bars.filter(b => nyTime(b.t).day < today), cur = bars.find(b => nyTime(b.t).day === today);
  const closes = done.map(b => b.c), sma = {};
  for (const n of SMA_DAYS) if (closes.length >= n) sma[n] = closes.slice(-n).reduce((s, x) => s + x, 0) / n;
  return { px, prevClose: closes.at(-1) ?? null, open: cur?.o ?? null, sma };
}

// A one-time alert turns off; a repeating one waits out its quiet period. The UPDATE is the claim,
// so two servers (or the tick and the 5-minute check) never send the same alert twice.
export async function claim(a, t = now()) {
  if (!a.repeat) return (await run('UPDATE alerts SET active = 0, last_fired_at = ?, fire_count = COALESCE(fire_count, 0) + 1 WHERE id = ? AND active = 1', t, a.id)).changes > 0;
  const since = t - (a.quiet_min || QUIET_MIN.dflt) * 60e3;
  return (await run('UPDATE alerts SET last_fired_at = ?, fire_count = COALESCE(fire_count, 0) + 1 WHERE id = ? AND active = 1 AND (last_fired_at IS NULL OR last_fired_at <= ?)', t, a.id, since)).changes > 0;
}
export const quiet = (a, t = now()) => !!(a.repeat && a.last_fired_at && t - a.last_fired_at < (a.quiet_min || QUIET_MIN.dflt) * 60e3);

// The 5-minute check during market hours (src/core/scheduler.js). deps make it testable.
export async function runPriceAlerts({ lastPrice, dailyBars, notify, t = now() }) {
  const list = (await all('SELECT * FROM alerts WHERE active = 1')).filter(a => !quiet(a, t));
  const ctxs = new Map(); let fired = 0;
  for (const a of list) {
    const key = a.symbol + ':' + (a.user_id);
    if (!ctxs.has(key)) {
      const px = await lastPrice(a.symbol, a.user_id).catch(() => null);
      const needBars = list.some(x => x.symbol === a.symbol && (x.kind || 'price') !== 'price');
      const bars = needBars && px ? await dailyBars(a.symbol, 320, a.user_id).catch(() => []) : [];
      ctxs.set(key, px ? contextFrom(bars, px, t) : null);
    }
    const ctx = ctxs.get(key); if (!ctx) continue;
    const msg = evaluate(a, ctx); if (!msg) continue;
    if (!(await claim(a, t))) continue;
    fired++;
    await notify(a.user_id, `Alert: ${msg}${a.repeat ? '' : '. This alert is now off.'}`).catch(() => {});
  }
  return fired;
}
