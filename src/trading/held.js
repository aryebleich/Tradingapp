// What each account still holds, and nothing else (POS-08). The positions lists on the site and in the app ask this every
// few seconds while they are on screen, so a position that was closed anywhere (a button, a stop, a bot, a schedule, a
// text, the broker's own app) leaves the list at once. No prices and no history, so it is a small, quick read.
//  GET /api/positions/held?accounts=paper,alpaca  →  { accounts: { paper: { held: { AAPL: 5 } }, alpaca: { error: true } }, every }
// An account that did not answer has `error` and no `held`: a list never drops a row because of a missing answer.
import express from 'express';
import { all, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { accountSummary } from './brokers.js';
import { requireTradingFor } from '../alpaca/connections.js';
import { isHot, onHoldings } from './holdings-changed.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status });
const isAlpaca = a => /^alpaca(:\d{1,3})?$/.test(a), okId = a => isAlpaca(a) || /^[a-z]{3,20}$/.test(a) || /^snap:[\w-]{1,60}$/.test(a);
export const MAX_ACCOUNTS = 12;
// How often to ask, in milliseconds. Practice money is our own database, Alpaca allows 200 calls a minute, and the other
// brokers allow far fewer: their answer is kept for EXT_KEEP, however many tabs ask.
export const EVERY = { paper: 3000, alpaca: 4000, other: 15000 }, EXT_KEEP = 14e3, HOT_KEEP = 3e3, HOT_EVERY = 4000;
const kindOf = a => (a === 'paper' ? 'paper' : isAlpaca(a) ? 'alpaca' : 'other');

const kept = new Map(); onHoldings((u, a) => kept.delete(u + '|' + a));
async function extHeld(userId, account) {
  const key = userId + '|' + account, h = kept.get(key); if (h && now() - h.at < (isHot(userId, account) ? HOT_KEEP : EXT_KEEP)) return h.p;
  if (kept.size > 2000) kept.clear();
  const p = accountSummary(userId, account).then(s => s.positions); kept.set(key, { at: now(), p }); p.catch(() => kept.delete(key)); return p;
}
const timed = (p, ms = 10e3) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(bad('No answer yet', 504)), ms); })]).finally(() => clearTimeout(t)); };

/** { SYMBOL: quantity } for one account. Throws when the account did not answer with a list. */
export async function heldIn(userId, account) {
  const rows = account === 'paper' ? await all("SELECT symbol, qty FROM positions WHERE user_id = ? AND account = 'paper' AND qty != 0", userId)
    : isAlpaca(account) ? await (await requireTradingFor(userId, account)).positions() : await extHeld(userId, account);
  if (!Array.isArray(rows)) throw bad('No list of positions', 502);
  const held = {}; for (const p of rows) if (p?.symbol && +p.qty) held[p.symbol] = +((held[p.symbol] || 0) + +p.qty).toFixed(9);
  return held;
}
export async function heldFor(userId, ids) {
  const got = await Promise.all(ids.map(async id => { try { return [id, { held: await timed(heldIn(userId, id)) }]; } catch { return [id, { error: true }]; } }));
  return { accounts: Object.fromEntries(got), every: Math.min(...ids.map(id => (isHot(userId, id) ? Math.min(HOT_EVERY, EVERY[kindOf(id)]) : EVERY[kindOf(id)]))), at: now() };
}
export const heldRouter = (() => { // mounted under /api/positions, before the pages' own routes
  const r = express.Router();
  r.get('/held', requireUser, async (req, res) => {
    const ids = [...new Set(String(req.query.accounts || 'paper').split(',').map(s => s.trim()).filter(Boolean))];
    if (!ids.length || ids.length > MAX_ACCOUNTS || !ids.every(okId)) throw bad('Which account?');
    // Several open tabs, each asking faster for a moment after an order, stay well under this.
    if (!rateLimit('held:' + req.user.id, 1200, 10 * 60e3)) throw bad('Too many requests. Wait a few minutes.', 429);
    res.set('Cache-Control', 'no-store').json(await heldFor(req.user.id, ids));
  });
  return r;
})();
