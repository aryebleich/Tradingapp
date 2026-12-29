// BTOOL-01: an order by text or Telegram on a real account. The first message only makes a review (the broker's own
// estimate in a linked account). "CONFIRM" with the PIN, from the same place and within four minutes, sends that order.
import { rateLimit } from '../core/auth.js';
import { getSetting, setSetting } from '../core/settings.js';
import { verifySecret } from '../core/crypto.js';
import { now } from '../core/db.js';
import { snapAccounts } from '../ext/snaptrade.js';
import { toolFor } from '../admin/brokertools.js';
import { lastPrice } from '../trading/brokers.js';
import { makePlan, sendPlan } from '../trading/orderplan.js';

const K = 'textOrder', TOOL = { text: 'textTrade', telegram: 'telegramTrade' }, usd = v => '$' + (+v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const confirmOn = (user, via) => !!TOOL[via] && toolFor(TOOL[via], user);
/** Words for the member's linked brokers: WEBULL, or WEBULL-1234 when there are two. { word: { id, name } | { many } } */
export async function brokerWords(user) {
  const out = {};
  for (const a of await snapAccounts(user.id)) {
    const w = a.name.split(' ')[0].toUpperCase().replace(/[^A-Z0-9]/g, ''), last = a.name.match(/…(\w+)$/)?.[1]; if (w.length < 3) continue;
    out[w] = out[w] ? { many: true } : { id: a.id, name: a.name };
    if (last) out[`${w}-${last.toUpperCase()}`] = { id: a.id, name: a.name };
  }
  return out;
}
export async function reviewByText(user, via, account, side, amt, symbol) {
  const dollars = amt.startsWith('$') ? +amt.slice(1) : null; let qty = dollars == null ? +amt : 0;
  if (dollars != null) { const px = await lastPrice(symbol, user.id); qty = dollars > 0 && px > 0 ? Math.floor(dollars / px) : 0; if (qty < 1) return `${amt} is less than one share of ${symbol}.`; }
  if (!(qty > 0)) return 'Write it like this: BUY 5 AAPL';
  const p = await makePlan(user.id, 'text', `${side === 'buy' ? 'Buy' : 'Sell'} ${symbol}`, [{ account, symbol, side, qty, why: `You sent this order by ${via === 'telegram' ? 'Telegram' : 'text'} and confirmed it.` }]), o = p.orders[0];
  if (!o.ok) return `Not possible: ${o.error}`;
  await setSetting(user.id, K, { id: p.id, via, exp: now() + p.minutes * 60e3 });
  return `Review, nothing is sent yet:\n${side.toUpperCase()} ${o.qty} ${symbol} at ${o.accountName}${o.live ? ' (real money)' : ' (test account)'}\nAbout ${usd(o.amount)}, fees ${o.fees == null ? 'not known' : usd(o.fees)}. Market order: the price can change.\nTo send it, reply CONFIRM and your PIN within ${p.minutes} minutes. To stop, do nothing.`;
}
export async function confirmByText(user, via, pin) {
  const w = await getSetting(user.id, K, null);
  if (!w?.id || w.exp < now() || w.via !== via) return 'There is no order waiting. Send it again, for example BUY 5 AAPL WEBULL.';
  if (!rateLimit('textconfirm:' + user.id, 10, 3600e3)) { await setSetting(user.id, K, null); return 'Too many tries. That order was dropped. Place it in the app, or wait an hour.'; }
  if (!user.pin_hash) return 'Set a trading PIN first, in Settings > Phone.';
  if (!pin || !await verifySecret(pin, user.pin_hash)) return 'That needs your PIN: CONFIRM 1234 (with your own PIN). Nothing was sent.';
  await setSetting(user.id, K, null);
  const r = (await sendPlan(user.id, w.id)).results[0];
  return r.ok ? `Sent: ${r.side.toUpperCase()} ${r.qty} ${r.symbol} at ${r.accountName}: ${r.status || 'accepted'}${r.price ? ` at ${usd(r.price)}` : ''}.` : `Not done: ${r.error}`;
}
