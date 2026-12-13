// Positions grouped by strategy (POS-03). Each open position belongs to at most one strategy: the
// automation whose order opened it (from the fill's source), or the one the member moved it to.
// Positions opened by hand, or outside the app, are "Unassigned". A move is kept until the position
// is closed and opened again, and every move is written to the audit log.
import express from 'express';
import { all, run, audit, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { getSetting, setSetting } from '../core/settings.js';
import { cleanPrefs } from '../../public/pages/posgroup.js';

// Order sources that belong to no strategy: hand trades and the portfolio tools.
const GENERIC = { ai: 'AI trader', 'ai-live': 'AI trader', aibot: 'AI bots', aifund: 'AI funds', aisignal: 'AI signals', agent: 'AI agent', webhook: 'Webhook signals', drip: 'Dividend reinvesting', roundup: 'Round-ups', taxpilot: 'Tax-saving autopilot', breakout: 'Momentum breakout', levorb: 'Leveraged ETF breakout' };
const ONE_KEY = { 'ai-live': 'ai' };
const KINDS = { strategy: 'Strategy', rule: 'Rule', basket: 'Basket', pair: 'Pairs bot', livepair: 'Live pairs', agent: 'ML agent', fleet: 'Signal channel' };

// The strategy key of an order source ('' = none): 'strategy:12:stop' -> 'strategy:12', 'ai-live' -> 'ai'.
export function keyOf(source) {
  const s = String(source || '');
  const m = s.match(/^(strategy|rule|basket|pair|livepair|agent|fleet):([A-Za-z0-9_-]{1,64})/);
  if (m) return `${m[1]}:${m[2]}`;
  return GENERIC[s] ? (ONE_KEY[s] || s) : '';
}

// The fill that opened the position held now: the first after the last time it was flat (or flipped
// from long to short). fills: [{ side, qty, source, at }] oldest first. Returns { source, at } or null.
export function openingFill(fills) {
  let q = 0, open = null;
  for (const f of fills || []) {
    const before = q;
    q = +(q + (f.side === 'buy' ? 1 : -1) * Math.abs(+f.qty || 0)).toFixed(6);
    if (Math.abs(q) < 1e-9) open = null;
    else if (Math.abs(before) < 1e-9 || Math.sign(before) !== Math.sign(q)) open = { source: f.source, at: f.at };
  }
  return open;
}

// The member's strategies, newest kinds first: [{ key, name, kind }].
export async function catalogue(userId) {
  const q = (sql, kind) => all(sql, userId).then(rows => rows.map(x => ({ key: `${kind}:${x.id}`, name: String(x.name || `${KINDS[kind]} ${x.id}`).slice(0, 80), kind: KINDS[kind] })), () => []);
  const lists = await Promise.all([
    q('SELECT id, name FROM user_strategies WHERE user_id = ? ORDER BY id', 'strategy'),
    q('SELECT id, name FROM rules WHERE user_id = ? ORDER BY id', 'rule'),
    q('SELECT id, name FROM baskets WHERE user_id = ? ORDER BY id', 'basket'),
    q("SELECT id, a || ' / ' || b AS name FROM pair_bots WHERE user_id = ? ORDER BY id", 'pair'),
    q("SELECT id, a || ' / ' || b AS name FROM live_pairs WHERE user_id = ? ORDER BY id", 'livepair'),
    q('SELECT id, name FROM agents WHERE user_id = ? ORDER BY id', 'agent'),
  ]);
  const seen = new Set();
  return [...lists.flat(), ...Object.entries(GENERIC).filter(([k]) => !ONE_KEY[k]).map(([k, name]) => ({ key: k, name, kind: 'Automation' }))]
    .filter(x => !seen.has(x.key) && seen.add(x.key));
}

// { symbol: { key, by: 'auto'|'you', at } } for the open positions of one account.
export async function assignments(userId, account, symbols) {
  const syms = [...new Set((symbols || []).map(s => String(s).toUpperCase()).filter(Boolean))].slice(0, 500);
  if (!syms.length) return {};
  const marks = syms.map(() => '?').join(',');
  const [fills, kept] = await Promise.all([
    all(`SELECT symbol, side, qty, source, at FROM fills WHERE user_id = ? AND account = ? AND symbol IN (${marks}) ORDER BY at, id`, userId, account, ...syms),
    all(`SELECT symbol, strategy_key, at FROM position_strategy WHERE user_id = ? AND account = ? AND symbol IN (${marks})`, userId, account, ...syms),
  ]);
  const by = new Map(); for (const f of fills) (by.get(f.symbol) || by.set(f.symbol, []).get(f.symbol)).push(f);
  const keptBy = new Map(kept.map(k => [k.symbol, k]));
  const out = {};
  for (const s of syms) {
    const open = openingFill(by.get(s));
    const k = keptBy.get(s);
    // A move is kept for the position it was made on; a position opened after it starts fresh.
    if (k && !(open && open.at > k.at)) out[s] = { key: k.strategy_key, by: 'you', at: k.at };
    else out[s] = { key: open ? keyOf(open.source) : '', by: 'auto', at: open?.at ?? null };
  }
  return out;
}

// Move one position to a strategy ('' = Unassigned). Writes the audit log.
export async function move(userId, { account, symbol, key }, ip) {
  const sym = String(symbol || '').trim().toUpperCase();
  if (!/^[A-Z0-9./:-]{1,40}$/.test(sym)) throw Object.assign(new Error('Pick a position'), { status: 400 });
  const acct = String(account || '');
  if (!/^[a-z][a-z0-9:_-]{0,40}$/.test(acct)) throw Object.assign(new Error('Unknown account'), { status: 400 });
  const k = String(key ?? '');
  const list = await catalogue(userId), names = Object.fromEntries(list.map(x => [x.key, x.name]));
  if (k && !names[k]) throw Object.assign(new Error('Pick one of your strategies'), { status: 400 });
  const before = (await assignments(userId, acct, [sym]))[sym]?.key || '';
  const at = now();
  await run('INSERT INTO position_strategy (user_id, account, symbol, strategy_key, at) VALUES (?,?,?,?,?) ON CONFLICT(user_id, account, symbol) DO UPDATE SET strategy_key = excluded.strategy_key, at = excluded.at', userId, acct, sym, k, at);
  await audit(userId, 'position.strategy', { account: acct, symbol: sym, from: before, fromName: before ? names[before] || before : 'Unassigned', to: k, toName: k ? names[k] : 'Unassigned' }, ip);
  return { symbol: sym, key: k, by: 'you', at, from: before };
}

// The member's Positions settings; the earlier one-switch setting (posGroup) is read when nothing newer is saved.
export async function prefsFor(userId) {
  const [p, old] = await Promise.all([getSetting(userId, 'posPrefs', null), getSetting(userId, 'posGroup', null)]);
  return cleanPrefs(p || (old == null ? {} : { grouped: !!old }));
}

export const posStrategyRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  const wrap = fn => (req, res) => fn(req, res).catch(e => res.status(e.status || 500).json({ error: e.status ? e.message : 'Could not load strategies' }));
  r.get('/', wrap(async (req, res) => {
    const account = String(req.query.account || 'alpaca'), symbols = String(req.query.symbols || '').split(',');
    const [strategies, assign, prefs] = await Promise.all([catalogue(req.user.id), assignments(req.user.id, account, symbols), prefsFor(req.user.id)]);
    res.json({ grouped: prefs.grouped, prefs, strategies, assign });
  }));
  // What each held symbol is (POS-06: the "Group by asset type" view): asset, single company or fund, sector.
  r.get('/classes', wrap(async (req, res) => {
    if (!rateLimit('posclasses:' + req.user.id, 60, 60e3)) return res.status(429).json({ error: 'Too many requests. Wait a minute and try again.' });
    const { classes } = await import('../market/assetclass.js');
    res.set('Cache-Control', 'private, max-age=3600');
    res.json({ classes: await classes(String(req.query.symbols || '').split(',').slice(0, 200)) });
  }));
  // Writes: at most 120 a minute for each member.
  r.use((req, res, next) => (req.method !== 'POST' || rateLimit('posstrategy:' + req.user.id, 120, 60e3) ? next() : res.status(429).json({ error: 'Too many changes. Wait a minute and try again.' })));
  // The whole settings object (the gear); /view keeps working for the one switch.
  r.post('/prefs', wrap(async (req, res) => res.json(await setSetting(req.user.id, 'posPrefs', cleanPrefs(req.body || {})))));
  r.post('/view', wrap(async (req, res) => res.json({ grouped: (await setSetting(req.user.id, 'posPrefs', cleanPrefs({ ...(await prefsFor(req.user.id)), groupBy: req.body?.grouped ? 'strategy' : 'none' }))).grouped })));
  r.post('/move', wrap(async (req, res) => res.json(await move(req.user.id, req.body || {}, req.ip))));
  return r;
})();

