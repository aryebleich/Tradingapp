// What happened to each practice order, step by step (X-06): accepted, changed, triggered, filled, cancelled, expired
// or refused, with the time and the reason. A brokerage keeps its own times; those come from its order (fromAlpaca).
import { all, run, now } from '../core/db.js';
export async function logEvent(userId, orderId, state, { note = null, qty = null, price = null, at = now() } = {}) {
  await run('INSERT INTO order_events (user_id, account, order_id, state, note, qty, price, at) VALUES (?,?,?,?,?,?,?,?)', userId, 'paper', String(orderId), state, note ? String(note).slice(0, 240) : null, qty, price, at)
    .catch(e => console.warn('order event', e.message)); // the order itself never depends on its history
}
export const eventsOf = async (userId, orderId) => (await all("SELECT state, note, qty, price, at FROM order_events WHERE user_id = ? AND account = 'paper' AND order_id = ? ORDER BY id LIMIT 200", userId, String(orderId)));
