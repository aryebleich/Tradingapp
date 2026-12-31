// POSCL-01: an order was sent or filled, so what an account holds may just have changed. Every process forgets its short copy of
// that account at once and reads it again every few seconds for a minute (the fill can come a moment after the order), and the
// member's open screens look right away. Without this a helper process kept its own copy for up to half a minute after a close
// that ran in the leader (src/core/bus.js), so the closed position stayed in the list.
import { now } from '../core/db.js';
import { publish, on } from '../core/bus.js';

const HOT_MS = 60e3, hot = new Map(), fns = [];
const key = (userId, account) => `${userId}|${account}`;
/** True for a minute after something happened in this account: copies of it may then be only a few seconds old. */
export const isHot = (userId, account) => now() - (hot.get(key(userId, account)) ?? -Infinity) < HOT_MS;
/** fn(userId, account): forget what is kept of this account. */
export const onHoldings = fn => { fns.push(fn); };
function forget({ userId, account }) {
  if (hot.size > 2000) hot.clear();
  hot.set(key(userId, account), now());
  for (const f of fns) try { f(userId, account); } catch (e) { console.warn('holdings', e.message); }
}
on('holdings', forget);
/** Never throws: an order that went through must not look failed because of this. */
export function holdingsChanged(userId, account) {
  try {
    const m = { userId, account }; forget(m); publish('holdings', m);
    import('../core/sync.js').then(s => s.nudge(userId, 'holdings')).catch(() => {});
  } catch (e) { console.warn('holdings', e.message); }
}
