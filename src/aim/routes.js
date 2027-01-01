// AIM-01: the routes of the AI Portfolio Manager page (#/aimanager). Closed to members while the Admin switch is off.
import express from 'express';
import { all, one, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { marketStatus } from '../market/market-calendar.js';
import { aimFor } from './gate.js';
import * as E from './engine.js';
import * as R from './rules.js';
import { RULEBOOK } from './rulebook.js';
import { LIST } from './research.js';
import * as V from './live.js';
import { legalGate } from '../core/legal-gates.js';
import { listKeys } from '../ai/memberkeys.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s }), { r2 } = R, J = (x, k = 'detail') => ({ ...x, [k]: JSON.parse(x[k]) });
const CHOICES = { risks: R.RISKS, sectors: R.SECTORS, years: [1, 40], amount: [1000, 1e6] };
// What a member may see of real money: nothing while the owner's switch is off. An admin can try it with an Alpaca paper account.
async function realView(user) {
  const gate = legalGate('aiManagerLive'), admin = user.role === 'admin', rows = await all('SELECT account, status, settings FROM aim_managers WHERE user_id = ? AND account IS NOT NULL AND closed_at IS NULL', user.id); if (!gate && !admin && !rows.length) return null;
  const list = (await V.accounts(user.id)).filter(a => gate || !a.live), c = V.settings(), started = new Map(rows.map(r => [r.account, r]));
  return { cap: c.cap, paused: c.stopped, min: V.MIN_START, agreement: V.AGREEMENT, version: V.AGREE_V, accounts: [...list.map(a => ({ ...a, state: started.get(a.id)?.status || null, pct: started.has(a.id) ? JSON.parse(started.get(a.id).settings).pct : null })), ...rows.filter(r => !list.some(a => a.id === r.account)).map(r => ({ id: r.account, name: 'An account that is not available now', live: true, state: r.status, pct: JSON.parse(r.settings).pct, gone: true }))] };
}
export async function view(user, account = null) {
  const m = await E.current(user.id, account), live = !!account, real = await realView(user), ai = await listKeys(user.id), base = { account: account || null, real, ai, note: live ? E.LIVE_NOTE : E.NOTE, choices: CHOICES, defaults: R.DEFAULTS, limits: R.LIMITS, rules: RULEBOOK, follows: LIST.length };
  if (!m) return { ...base, on: false };
  const b = m.book, eq = R.equityOf(b), plan = R.plan(m.settings), day = marketStatus().day, [days, orders, decisions, reports, read] = await Promise.all([
    all('SELECT day, equity, cash, spy FROM aim_days WHERE manager_id = ? ORDER BY day', m.id), all('SELECT id, day, symbol, side, qty, limit_price, status, detail, price, fee, pl, at, done_at FROM aim_orders WHERE manager_id = ? ORDER BY at DESC LIMIT 100', m.id),
    all('SELECT id, day, symbol, action, detail, at FROM aim_decisions WHERE manager_id = ? ORDER BY id DESC LIMIT 60', m.id), all('SELECT id, kind, day, detail, at FROM aim_reports WHERE manager_id = ? ORDER BY day DESC, id DESC LIMIT 60', m.id), one("SELECT COUNT(*) n, MAX(at) at FROM aim_research WHERE json LIKE '%\"s\":%'")]);
  const step = Math.max(1, Math.ceil(days.length / 400)), pct = v => r2(v / eq * 100, 1), spy = b.bench.SPY ? b.bench.SPY.qty * b.bench.SPY.px : null, last = days.at(-1);
  return { ...base, on: true, id: m.id, status: m.status, reason: m.reason, settings: m.settings, plan, startedAt: m.created_at, researched: read.n,
    value: r2(eq), start: b.start, cash: r2(b.cash), cashPct: pct(b.cash), settled: r2(R.settledCash(b, day)), since: r2((eq / b.start - 1) * 100), spySince: spy ? r2((spy / b.start - 1) * 100) : null, today: last?.day === day ? null : r2((eq / b.prev - 1) * 100), fall: r2((eq / b.peak - 1) * 100), fees: r2(b.fees), asOf: m.updated_at,
    holdings: Object.entries(b.hold).map(([symbol, h]) => ({ symbol, name: R.CORE_INFO[symbol]?.[0] || h.name || symbol, kind: h.kind, cls: h.cls || null, sector: h.sector || null, qty: r2(h.qty, 4), price: r2(h.px), value: r2(h.qty * h.px), pct: pct(h.qty * h.px), pl: r2(h.qty * (h.px - h.cost) + (h.divs || 0)), plPct: r2((h.px / h.cost - 1) * 100, 1), exit: r2(h.exit), fair: r2(h.fair), stage: h.stage || null, since: h.since, thesis: h.thesis || null })).sort((x, y) => y.value - x.value),
    days: days.filter((x, i) => i % step === 0 || i === days.length - 1).map(x => ({ day: x.day, equity: r2(x.equity), spy: r2(x.spy) })), orders: orders.map(o => ({ ...J(o), qty: r2(o.qty, 4), pl: r2(o.pl), fee: r2(o.fee) })), decisions: decisions.map(x => J(x)), reports: reports.map(x => J(x)) };
}
export const aimRouter = (() => {
  const r = express.Router(); r.use(requireUser); r.use((req, res, next) => (aimFor(req.user) ? next() : res.status(403).json({ error: 'This is not available yet.' })));
  const limit = (req, k, n, ms) => { if (!rateLimit(`aim:${k}:${req.user.id}`, n, ms)) throw bad('Too many requests. Try again in a minute.', 429); };
  // Which portfolio: none = the simulated one, else one of the member's own accounts.
  const acc = req => { const a = req.body?.account ?? req.query.account; if (a == null || a === '' || a === 'paper') return null; if (typeof a !== 'string' || !/^alpaca(:\d{1,3})?$/.test(a)) throw bad('Choose one of your Alpaca accounts.'); return a; };
  const act = (path, n, f, event) => r.post(path, async (req, res) => { limit(req, path, n, 60e3); await f(req); if (event) await audit(req.user.id, event, acc(req) ? { account: acc(req) } : {}, req.ip); res.json(await view(req.user, path === '/live/off' ? null : acc(req))); });
  r.get('/', async (req, res) => { limit(req, 'view', 60, 60e3); res.json(await view(req.user, acc(req))); });
  act('/live/start', 5, q => E.startLive(q.user, q.body || {}), 'aim_real_on'); act('/live/off', 10, q => { if (!acc(q)) throw bad('Choose the account.'); return E.endLive(q.user, acc(q)); }, 'aim_real_off');
  r.get('/live/account', async (req, res) => { limit(req, 'acct', 30, 60e3); const a = await V.accountNow(req.user.id, acc(req) || ''); if (a.live && !legalGate('aiManagerLive')) throw bad('This is not available yet.', 403); res.json({ equity: r2(a.equity), cash: r2(a.cash), blocked: a.blocked, live: a.live }); });
  act('/start', 5, q => E.start(q.user, q.body || {}), 'aim_started'); act('/stop', 20, q => E.stop(q.user, acc(q)), 'aim_stopped'); act('/resume', 10, q => E.resume(q.user, acc(q)), 'aim_resumed'); act('/restart', 5, q => E.restart(q.user, q.body || {}), 'aim_restarted'); act('/answer', 10, q => E.answer(q.user, q.body?.id, q.body?.yes, acc(q)));
  r.post('/plan', (req, res) => { limit(req, 'plan', 60, 60e3); res.json(R.plan(R.cleanSettings(req.body || {}))); });
  r.put('/', async (req, res) => { limit(req, 'put', 20, 60e3); const { account, ...b } = req.body || {}; await E.change(req.user, b, acc(req)); res.json(await view(req.user, acc(req))); });
  return r;
})();

/** The owner's controls: /api/admin/aim (signed-in admins only). Any admin can stop everything; only the owner changes the limit or lets it go on. */
export const aimAdminRouter = (() => {
  const r = express.Router(), owner = async req => { const { isUnlocked } = await import('../admin/server-admin.js'), { isOwner } = await import('../admin/site.js'), { canonicalEmail } = await import('../core/auth.js'); if (!isOwner(canonicalEmail(req.user?.email || ''))) throw bad('Only the owner can change this.', 403); if (!isUnlocked(req)) throw Object.assign(bad('Confirm your password first.', 403), { adminUnlock: true }); };
  r.get('/', async (req, res) => res.json(await V.adminView()));
  r.put('/cap', async (req, res) => { await owner(req); const v = await V.setCap(req.body?.cap); await audit(req.user.id, 'aim_cap_set', { cap: v.cap }, req.ip); res.json(v); });
  r.post('/stop', async (req, res) => { const v = await V.setStopped(true); await audit(req.user.id, 'aim_all_stopped', { failed: v.failed }, req.ip); res.json(v); });
  r.post('/go', async (req, res) => { await owner(req); const v = await V.setStopped(false); await audit(req.user.id, 'aim_all_resumed', {}, req.ip); res.json(v); });
  return r;
})();
