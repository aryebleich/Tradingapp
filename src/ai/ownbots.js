// SNAP-02: AI bots on a broker account the member linked (SnapTrade). The bot works out its trades as always, but nothing
// is sent by itself: the member gets one notice a day, opens the review, and confirms. The bot remembers a trade only
// after it was really sent, so one the member skipped or the broker refused is worked out again next time.
import { one, all, run, now } from '../core/db.js';
import { nyTime } from '../core/time.js';
import { makePlan, onSent, ownAccounts } from '../trading/orderplan.js';
import { stepBot } from './aibots.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status }), parse = s => { try { return JSON.parse(s || '{}'); } catch { return {}; } };
const NOT_NOW = 'this broker account can\'t run bots right now';
export const canRun = async (userId, account) => (await ownAccounts(userId, 'ownBots')).some(a => a.id === account);
/** Checked when a bot is made or started. */
export async function checkOwn(userId, account, kind, config = {}) {
  if (!(await canRun(userId, account))) throw bad('This broker account can\'t run bots. Check it under Other brokerages.', 409);
  if (kind === 'scalp') throw bad('Scalping needs orders within seconds, and you confirm every order in this account yourself. Pick another bot type.');
  if (kind === 'grid' && !(Number.isInteger(+config.qtyPerLevel) && +config.qtyPerLevel > 0)) throw bad('This account takes whole shares only: set a whole number of shares for each level.');
}
/** What the bot would do now, with nothing sent and nothing remembered. */
export async function propose(b, deps, t = now()) {
  const { ask, askDay, ...before } = parse(b.state), orders = [], px = new Map(), lastPrice = async (s, u) => { if (!px.has(s)) px.set(s, await deps.lastPrice(s, u)); return px.get(s); };
  const r = await stepBot({ ...b, state: JSON.stringify(before) }, { lastPrice, placeOrder: async (u, account, o) => { orders.push({ account, symbol: o.symbol, side: o.side, qty: o.qty, price: await lastPrice(o.symbol, u), why: o.why }); return { status: 'proposed' }; } }, t, { save: false });
  return typeof r === 'string' ? { before, after: null, orders: [], note: r, askDay } : { before, after: r.st, orders, note: r.note, askDay };
}
const say = list => list.map(o => `${o.side} ${o.qty} ${o.symbol}`).join(', ');
/** One turn of the bot on a linked account. */
export async function stepOwn(b, deps, t = now(), { notify } = {}) {
  if (!(await canRun(b.user_id, b.account))) return 'paused: ' + NOT_NOW;
  const p = await propose(b, deps, t), day = nyTime(t).day, keep = p.askDay ? { askDay: p.askDay } : {};
  // Only over the state it started from: a confirm that lands at the same moment wins.
  const save = st => run('UPDATE ai_bots SET state = ? WHERE id = ? AND state IS ?', JSON.stringify(st), b.id, b.state);
  if (!p.orders.length) { await save({ ...(p.after || p.before), ...keep }); return p.note; }
  const put = await save({ ...p.before, askDay: day, ask: { at: t, orders: p.orders.map(({ symbol, side, qty, price }) => ({ symbol, side, qty, price })) } });
  if (put.changes && p.askDay !== day) {
    notify ||= (await import('../messaging/webpush.js')).pushToUser;
    await notify(b.user_id, { title: `"${b.name}" has a trade to review`, body: `It would ${say(p.orders)}. Nothing is sent until you confirm.`, url: '/app#/aibots?tab=mine', kind: 'orders' }).catch(() => {});
  }
  return 'waiting for your review: ' + say(p.orders);
}
/** The review: worked out again at today's price, so an old notice can't bring an old order. */
export async function reviewBot(b, userId, deps, t = now()) {
  if (!b.active) throw bad('Start the bot first.', 409);
  if (!(await canRun(userId, b.account))) throw bad('This broker account can\'t run bots right now. Check it under Other brokerages.', 409);
  const p = await propose(b, deps, t);
  if (!p.orders.length) { await run('UPDATE ai_bots SET state = ? WHERE id = ? AND state IS ?', JSON.stringify({ ...p.before, ...(p.askDay ? { askDay: p.askDay } : {}) }), b.id, b.state); throw bad(`Nothing to trade right now (${p.note}).`, 409); }
  // One open review per bot: an earlier one can't be confirmed as well.
  await run("UPDATE order_plans SET state = 'old' WHERE user_id = ? AND kind = 'bot' AND state = 'ready' AND meta LIKE ?", userId, `{"botId":${+b.id},%`);
  return makePlan(userId, 'bot', b.name, p.orders, { botId: b.id, before: p.before, after: p.after, orders: p.orders.map(o => `${o.symbol}|${o.side}`), note: '' });
}
/** What the bot remembers once some or all of its orders were sent. failed: "SYMBOL|side" of those that were not. */
export function settle(kind, before, after, failed) {
  if (!failed.length) return after;
  const st = structuredClone(after);
  if (kind === 'grid') {
    const was = before.open || [], is = after.open || [];
    if (failed.some(f => f.endsWith('|sell'))) st.open = [...new Set([...st.open, ...was.filter(l => !is.includes(l))])];
    if (failed.some(f => f.endsWith('|buy'))) st.open = st.open.filter(l => was.includes(l));
    return st;
  }
  if (st.u) for (const f of failed) { const s = f.split('|')[0]; st.u[s] = before.u?.[s] || 0; }
  return st;
}
onSent('bot', async (userId, meta, results) => {
  const b = await one('SELECT * FROM ai_bots WHERE id = ? AND user_id = ?', meta.botId, userId); if (!b) return;
  const good = results.filter(r => r.ok || (r.unsure && r.side === 'buy')), sent = new Set(good.map(r => `${r.symbol}|${r.side}`)), day = parse(b.state).askDay; // unsure: counted, so it is not bought twice
  const text = good.length ? 'you confirmed: ' + say(good) : 'no order was sent';
  await run('UPDATE ai_bots SET state = ?, last_result = ? WHERE id = ?', JSON.stringify({ ...(good.length ? settle(b.kind, meta.before, meta.after, meta.orders.filter(o => !sent.has(o))) : meta.before), ...(day ? { askDay: day } : {}) }), `${new Date(now()).toISOString().slice(0, 16).replace('T', ' ')} UTC · ${text}`, b.id);
});
