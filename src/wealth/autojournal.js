// BTOOL-01: the automatic journal. Trades made at a linked broker (SnapTrade), in the broker's own app too, are read
// once a day from the broker's transaction list and added to the member's journal (Insights → Journal and Coach).
// A review of the week follows on Sunday evening: the numbers and habits come from src/wealth/coach.js, and when AI is
// available it puts them in a few sentences. The AI gets counts and percentages, never dollar amounts or the account.
import express from 'express';
import crypto from 'node:crypto';
import { all, one, run, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { getSetting, setSetting } from '../core/settings.js';
import { nyTime } from '../core/time.js';
import { needTool, toolFor } from '../admin/brokertools.js';
import { snapAccounts, transactions } from '../ext/snaptrade.js';
import { isPaid } from '../trading/fees.js';
import { llmEnabled, jsonCall } from '../ai/llm.js';
import { roundTrips } from './insights.js';
import { weekSummary, coachFindings } from './coach.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status }), DAY = 864e5, K = 'autoJournal';
const iso = t => new Date(t).toISOString().slice(0, 10), usd = v => `${v < 0 ? '-' : ''}$${Math.abs(Math.round(v)).toLocaleString('en-US')}`;
const load = async id => (await getSetting(id, K, null)) || {};

/** One stable name per trade: the broker's own ID can be missing or change, so it is made from the trade itself. */
export function tradeKeys(account, rows) {
  const seen = {};
  return rows.map(r => { const k = [r.at, r.side, r.symbol, r.qty, r.price].join('|'), n = seen[k] = (seen[k] || 0) + 1; return { ...r, key: `${account}:${crypto.createHash('sha256').update(`${k}|${n}`).digest('hex').slice(0, 24)}` }; });
}
export async function importTrades(userId, account, from, to) {
  const rows = (await transactions(userId, account, from, to)).filter(x => ['BUY', 'SELL', 'REI'].includes(x.type) && x.symbol && x.price > 0 && x.qty).map(x => ({ at: x.at, side: x.type === 'SELL' ? 'sell' : 'buy', symbol: x.symbol, qty: Math.abs(x.qty), price: x.price, rei: x.type === 'REI' }));
  let added = 0;
  for (const r of tradeKeys(account, rows)) added += Number((await run('INSERT INTO fills (user_id, account, symbol, side, qty, price, source, broker_order_id, at) SELECT ?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM fills WHERE user_id = ? AND broker_order_id = ?)',
    userId, account, r.symbol, r.side, r.qty, r.price, r.rei ? 'reinvested dividend' : 'your broker', r.key, r.at, userId, r.key)).changes);
  return added;
}
export async function syncJournal(userId, t = now()) {
  const s = await load(userId), accts = await snapAccounts(userId), done = { ...(s.accounts || {}) }; let added = 0, failed = 0;
  for (const a of accts) { // two years the first time, then the last ten days again: brokers can add trades late
    try { added += await importTrades(userId, a.id, iso(done[a.id] ? done[a.id] - 10 * DAY : t - 730 * DAY), iso(t)); done[a.id] = t; } catch (e) { failed++; console.warn('journal import', e.message); }
  }
  await setSetting(userId, K, { ...(await load(userId)), accounts: done, syncedAt: t, failed });
  return { added, failed };
}
const SCHEMA = { type: 'object', additionalProperties: false, required: ['review'], properties: { review: { type: 'string' } } };
/** The week's review, or null in a week without closed trades. */
export async function weekReview(userId, t = now(), { ai = llmEnabled() ? jsonCall : null } = {}) {
  const mine = new Set((await snapAccounts(userId)).map(a => a.id)); // a broker linked again gets a new number, so old rows are left out
  const fills = (await all("SELECT * FROM fills WHERE user_id = ? AND account LIKE 'snap:%' ORDER BY at, id", userId)).filter(f => mine.has(f.account)), notes = new Map((await all('SELECT fill_id, tags, mood FROM journal_notes WHERE user_id = ?', userId)).map(n => [n.fill_id, n]));
  const trips = roundTrips(fills).map(x => ({ ...x, tags: notes.get(x.exitFill)?.tags || '', mood: notes.get(x.exitFill)?.mood || '' })), w = weekSummary(trips, t), found = coachFindings(trips).findings;
  if (!w.thisWeek.trades) return null;
  const base = `${w.thisWeek.trades} closed trade${w.thisWeek.trades === 1 ? '' : 's'}, ${w.thisWeek.wins} gained and ${w.thisWeek.losses} lost, ${usd(w.thisWeek.pnl)} in total before costs.`;
  let text = found.slice(0, 2).map(f => f.text).join(' ') || 'No habit stands out yet. Each one needs a few trades of its kind.', by = 'rules';
  if (ai) try {
    const facts = { closed: w.thisWeek.trades, gained: w.thisWeek.wins, lost: w.thisWeek.losses, weekBefore: { closed: w.lastWeek.trades, gained: w.lastWeek.wins, lost: w.lastWeek.losses }, habits: found.slice(0, 6).map(f => f.text.replace(/-?\$[\d,.]+/g, 'an amount')) };
    const r = await ai({ schema: SCHEMA, maxTokens: 1500, system: 'You review a week of one person\'s own closed trades from the counts and habits given. Write at most 70 words in plain, kind English, to "you". Say what stands out and one habit to look at next week. Use only the facts given. Never predict prices, name a stock to buy or sell, promise results or praise risk. If there are few trades, say that it is too early to tell.', user: JSON.stringify(facts) });
    const x = String(r?.review || '').replace(/[<>]/g, '').trim(); if (x.length > 20) { text = x.slice(0, 700); by = 'ai'; }
  } catch (e) { console.warn('journal review', e.message); }
  return { week: w.week, base, text, by, at: t };
}
/** After 5 PM New York: the day's trades. Sunday from 6 PM: the week's review, for members who switched the journal on. */
export async function runJournal(t = now(), { notify, ai } = {}) {
  const n = nyTime(t), dow = new Date(n.day + 'T12:00:00Z').getUTCDay(); if (n.minutes < 1020 || dow === 6 || dow === 5) return 0;
  notify ||= (await import('../messaging/notify-user.js')).notifyUser; let k = 0;
  for (const { user_id: id } of await all('SELECT user_id FROM user_settings WHERE k = ?', K)) {
    const s = await load(id); if (!s.on) continue;
    const u = await one('SELECT id, role, plan, plan_status FROM users WHERE id = ?', id); if (!u || !isPaid(u) || !toolFor('journal', u)) continue;
    if (t - (s.syncedAt || 0) > 20 * 3600e3) { await syncJournal(id, t); k++; }
    if (dow === 0 && n.minutes >= 1080 && s.weekly && t - (s.reviewAt || 0) > 5 * DAY) {
      const r = await weekReview(id, t, ai === undefined ? {} : { ai });
      await setSetting(id, K, { ...(await load(id)), reviewAt: t, ...(r ? { review: r } : {}) });
      if (r) await notify(id, `Your trading week: ${r.base} ${r.text} More under Insights, Coach.`).catch(() => {});
    }
  }
  return k;
}

export const journalRouter = (() => { // mounted under /api/auto-journal
  const r = express.Router(); r.use(requireUser);
  const view = async user => {
    if (!toolFor('journal', user)) return { on: false, available: false };
    const s = await load(user.id), accts = await snapAccounts(user.id);
    return { available: true, paid: isPaid(user), on: !!s.on, weekly: !!s.weekly, accounts: accts.map(a => ({ id: a.id, name: a.name })), syncedAt: s.syncedAt || null, failed: s.failed || 0, review: s.review || null };
  };
  r.get('/', async (req, res) => res.json(await view(req.user)));
  r.put('/', async (req, res) => {
    needTool('journal', req.user); if (!isPaid(req.user)) throw Object.assign(bad('The automatic journal is part of Pro.', 402), { upgrade: true, feature: 'The automatic journal' });
    const s = await load(req.user.id), on = req.body?.on === true; await setSetting(req.user.id, K, { ...s, on, weekly: on && req.body?.weekly !== false });
    let first = null; if (on && !s.syncedAt) first = await syncJournal(req.user.id);
    res.json({ ...(await view(req.user)), first });
  });
  r.post('/sync', async (req, res) => {
    needTool('journal', req.user); if (!(await load(req.user.id)).on) throw bad('Switch the automatic journal on first.', 409);
    if (!rateLimit('journalsync:' + req.user.id, 4, 3600e3)) throw bad('You just did this. Brokers update their trade list once a day.', 429);
    res.json({ ...(await syncJournal(req.user.id)), ...(await view(req.user)) });
  });
  return r;
})();
