// AIM-01: the AI Portfolio Manager over simulated days: purchases, fills, stops, splits, records, STOP, and the closed switch.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
process.env.ALPACA_KEY_ID = 'PKTEST'; process.env.ALPACA_SECRET = 'x'; process.env.ALPACA_DATA_URL = 'http://127.0.0.1:9';
const { serve } = await import('./client.js');
const E = await import('../src/aim/engine.js'), { all, one, run } = await import('../src/core/db.js'), { legalGate } = await import('../src/core/legal-gates.js'), Q = await import('../src/aim/research.js');
let srv, admin, user, uid, aid; const P = { VTI: 300, SCHB: 30, VXUS: 70, BND: 74, AGG: 99, SGOV: 100, SPY: 600, CAT: 100 }, state = { rows: [], ca: {}, missing: null, ai: { explain: 'It makes parts.', against: 'Orders may slow.', veto: false, confidence: 'high', overFund: 'It is cheaper than the market.' } };
const ny = (day, hm) => Date.parse(`${day}T${hm}:00-05:00`);
let clock = 0;
Object.assign(E.deps, {
  quotes: async s => Object.fromEntries(s.filter(x => P[x] && x !== state.missing).map(x => [x, { price: P[x], at: clock, prev: P[x], changePct: 0, close: P[x] }])),
  common: async () => ({ core: { funds: { VTI: { sectors: { 'Information Technology': 32, Industrials: 10 }, unknown: 0 }, VXUS: { sectors: { Industrials: 15 }, unknown: 0 }, BND: { sectors: {}, unknown: 0 }, SGOV: { sectors: {}, unknown: 0 } }, vol: { VTI: 1e9, SCHB: 1e8, VXUS: 3e8, BND: 5e8, AGG: 7e8, SGOV: 9e8 }, missing: [] }, market: { weak: false }, big: null }),
  actions: async () => state.ca, rows: async () => structuredClone(state.rows), research: async (s, day) => { const r = state.rows.find(x => x.symbol === s); return r ? { ...structuredClone(r), f: { ...r.f, day } } : null; }, ai: async () => state.ai, rates: async () => ({ inflation: 2.7 }) });
const good = { symbol: 'CAT', at: 1, peerPe: 20, peers: [], against: [], facts: [], f: { name: 'CAT Inc', sector: 'Industrials', cls: 'value', day: '2027-01-04', shares: 1e9, marketCap: 1e11, epsMid: 8, eps: 8, pe: 12.5, ownPe: 19, fcf: 1e10, fcfAfterStock: 9e9, dcfStart: {}, roic: 30, fcfMargin: 25, netMargin: 22, marginChange: 3, coverage: 20, revenueGrowth: 12, epsGrowth: 12, fcfGrowth: 12, upYears: 5, years: 6, dilution: -1, stockPay: 1, debtToEbitda: 0.4, fcfYears: 1, dividendYield: 1, quarters: 20, common: true, foreign: false, fresh: true, event: null, nextEarnings: '2027-03-20', earningsEstimated: true, sources: [] }, p: { price: 100, sma50: 98, sma200: 90, rel12: 15, fromHigh: -5, vol: 18, worstFall: -15, dailyVol: 1.1, weekly: [], dollarVolume: 1e9 } };
const at = async (day, hm) => { clock = ny(day, hm); return E.tick(clock); }, mine = () => E.current(uid);
const dayOf = async (day, ...times) => { for (const t of [...times, '16:20']) await at(day, t); };
before(async () => {
  srv = await serve(); admin = srv.client(); user = srv.client(); await admin.signup('a@aim.test'); await user.signup('u@aim.test'); aid = (await one("SELECT id FROM users WHERE email = 'a@aim.test'")).id; uid = (await one("SELECT id FROM users WHERE email = 'u@aim.test'")).id;
  const r = { symbol: 'CAT', ...good }; r.w = Q.worth(r.f, { price: 100, peerPe: 20 }); r.s = Q.score(r.f, r.p, r.w, 20); state.good = r; await run('INSERT INTO aim_research (symbol, json, at) VALUES (?,?,1)', 'CAT', JSON.stringify(r));
});
after(() => srv.close?.());

test('closed to members until the Admin switch is on; an admin can try it', async () => {
  assert.equal(legalGate('aiManager'), false); const r = await user('/aimanager'); assert.equal(r.status, 403); assert.doesNotMatch(JSON.stringify(r.body), /admin|switch|gate/i); assert.equal((await user('/aimanager/start', {})).status, 403);
  assert.ok((await user('/auth/me')).body.user.hide.includes('aimanager')); assert.equal((await admin('/aimanager')).status, 200); assert.ok(!((await admin('/auth/me')).body.user.hide || []).includes('aimanager'));
  assert.equal((await srv.client()('/aimanager')).status, 401);
});
test('only live.js can reach a broker', () => {
  for (const f of fs.readdirSync('src/aim').filter(x => x !== 'live.js')) { const s = fs.readFileSync('src/aim/' + f, 'utf8'); assert.doesNotMatch(s, /^import .*(brokers|alpaca\/(?!data)|snaptrade|broker-)/m, f); assert.doesNotMatch(s, /import\([^)]*(brokers|snaptrade|trading\/orders)/, f); }
});
test('the first days: funds first, filled a look later, then it is complete', async () => {
  await (await import('../src/core/legal-gates.js')).setLegalGate({ id: aid, role: 'admin' }, 'aiManager', true);
  assert.equal(legalGate('aiManager'), true);
  assert.equal((await user('/aimanager/start', { mode: 'live' })).status, 400); const s = await user('/aimanager/start', { amount: 10000 }); assert.equal(s.status, 200); assert.equal(s.body.on, true); assert.equal((await user('/aimanager/start', {})).status, 409);
  await at('2027-01-04', '09:40'); assert.equal((await all('SELECT 1 FROM aim_orders')).length, 0, 'not in the first 15 minutes');
  await at('2027-01-04', '10:05'); let o = await all('SELECT * FROM aim_orders'); assert.deepEqual(o.map(x => x.symbol).sort(), ['BND', 'SGOV', 'VTI', 'VXUS']); assert.ok(o.every(x => x.status === 'open')); assert.deepEqual((await mine()).book.hold, {});
  await at('2027-01-04', '10:10'); assert.ok((await all('SELECT * FROM aim_orders')).every(x => x.status === 'filled' && x.price <= x.limit_price)); const m = await mine(); assert.equal(Object.keys(m.book.hold).length, 4); assert.ok(m.book.cash / 10000 >= 0.05);
  await at('2027-01-04', '10:15'); assert.equal((await all('SELECT 1 FROM aim_orders')).length, 4, 'one decision a day'); await at('2027-01-04', '16:20'); await at('2027-01-04', '16:25');
  const v = (await user('/aimanager')).body; assert.equal(v.days.length, 1); assert.equal(v.reports.filter(r => r.kind === 'daily').length, 1); assert.ok(v.decisions.every(d => d.detail.passed !== true || d.detail.checks.every(c => c.ok)));
  const d = v.decisions.find(x => x.symbol === 'VTI').detail; for (const k of ['type', 'amount', 'pct', 'limit', 'reason', 'against', 'sources', 'passed']) assert.ok(d[k] !== undefined && d[k] !== null, k);
});
test('a stock that qualifies is bought in steps, and only with the AI\'s reading', async () => {
  state.rows = [state.good]; const ai = state.ai; state.ai = null; await dayOf('2027-01-05', '10:05', '10:10'); assert.equal((await mine()).book.hold.CAT, undefined); assert.ok(await one("SELECT 1 x FROM aim_decisions WHERE symbol = 'CAT' AND action = 'NO TRADE'"));
  state.ai = ai; await dayOf('2027-01-06', '10:05', '10:10'); let h = (await mine()).book.hold.CAT; assert.ok(h, JSON.stringify((await one("SELECT detail FROM aim_decisions WHERE symbol = 'CAT' ORDER BY id DESC LIMIT 1")))); assert.equal(h.stage, 1); assert.ok(h.exit < 100 && h.qty * 100 < 200);
  await dayOf('2027-01-07', '10:05', '10:10'); assert.equal((await mine()).book.hold.CAT.stage, 1, 'not the next day'); await dayOf('2027-01-13', '10:05', '10:10'); assert.equal((await mine()).book.hold.CAT.stage, 2);
});
test('a split changes shares, exit and records together', async () => {
  const b = (await mine()).book.hold.CAT; state.ca = { forward_splits: [{ symbol: 'CAT', ex_date: '2027-01-14', old_rate: 1, new_rate: 2 }], cash_dividends: [{ symbol: 'SPY', ex_date: '2027-01-14', rate: 1.8 }, { symbol: 'BND', ex_date: '2027-01-14', rate: 0.25 }] }; const was = (await mine()).book; P.CAT = 50; state.rows = []; await dayOf('2027-01-14', '09:50'); state.ca = {};
  const m = await mine(), h = m.book.hold.CAT; assert.ok(Math.abs(m.book.cash - was.cash - was.hold.BND.qty * 0.25) < 0.01, 'a dividend goes to cash'); assert.ok(m.book.bench.SPY.qty > was.bench.SPY.qty, 'the S&P 500 puts its dividends back in'); assert.ok(Math.abs(h.target - b.target * 2) < 1e-6); assert.ok(Math.abs(h.qty - b.qty * 2) < 1e-6 && Math.abs(h.exit - b.exit / 2) < 1e-6 && Math.abs(h.lots.reduce((a, l) => a + l.qty, 0) - h.qty) < 1e-6); assert.equal(m.status, 'on');
});
test('the exit price sells the same day, even after the day\'s decision', async () => {
  await at('2027-01-15', '10:05'); P.CAT = 40; await at('2027-01-15', '11:00'); assert.ok(await one("SELECT 1 x FROM aim_orders WHERE symbol = 'CAT' AND side = 'sell' AND status = 'open'")); await at('2027-01-15', '11:05'); const m = await mine(); assert.equal(m.book.hold.CAT, undefined); assert.ok(m.book.washes.CAT > '2027-02-01'); await at('2027-01-15', '16:20');
  const w = (await user('/aimanager')).body.reports.find(r => r.kind === 'weekly' && r.day === '2027-01-15'); assert.ok(w.detail.losses.some(x => x.symbol === 'CAT'), 'a loss is reported plainly');
});
test('a missing price means no trade; STOP cancels and holds; Resume goes on', async () => {
  state.missing = 'VTI'; const n = (await all('SELECT 1 FROM aim_orders')).length; await at('2027-01-19', '15:10'); assert.equal((await all('SELECT 1 FROM aim_orders')).length, n); assert.match((await one('SELECT detail FROM aim_decisions ORDER BY id DESC LIMIT 1')).detail, /VTI/); state.missing = null;
  await run("INSERT INTO aim_orders (id, manager_id, user_id, day, symbol, side, qty, limit_price, at) VALUES ('t1', ?, ?, '2027-01-19', 'VTI', 'buy', 0.1, 400, ?)", (await mine()).id, uid, ny('2027-01-19', '15:11'));
  assert.equal((await user('/aimanager/stop', {})).body.status, 'stopped'); assert.equal((await one("SELECT status FROM aim_orders WHERE id = 't1'")).status, 'canceled'); await at('2027-01-20', '10:05'); assert.equal((await all("SELECT 1 FROM aim_orders WHERE day = '2027-01-20'")).length, 0); assert.equal((await user('/aimanager/resume', {})).body.status, 'on');
});
test('a 3% day stops buying, a 15% fall stops everything, and it waits for the member', async () => {
  const was = { ...P }; for (const s of ['VTI', 'VXUS', 'BND', 'SGOV']) P[s] *= 0.81; await at('2027-01-21', '10:05'); const m = await mine(); assert.equal(m.status, 'halted'); assert.match(m.reason, /fell 1[5-9]|fell 2/);
  await at('2027-01-21', '10:10'); assert.equal((await mine()).status, 'halted'); assert.equal((await user('/aimanager/resume', {})).body.status, 'on'); await at('2027-01-21', '10:15'); assert.equal((await mine()).status, 'on', 'a fresh start line after the member approved'); Object.assign(P, was); await at('2027-01-21', '16:20');
});
test('records that do not match stop it, and it can\'t be resumed', async () => {
  const m = await mine(); m.book.cash += 500; await run('UPDATE aim_managers SET book = ? WHERE id = ?', JSON.stringify(m.book), m.id); await at('2027-01-22', '10:05'); const x = await mine(); assert.equal(x.status, 'halted'); assert.match(x.reason, /records/); assert.equal((await user('/aimanager/resume', {})).status, 409);
  const r = await user('/aimanager/restart', { amount: 25000, risk: 'low' }); assert.equal(r.status, 200); assert.equal(r.body.value, 25000); assert.equal(r.body.orders.length, 0);
});
test('settings change inside the limits only; one member never sees another', async () => {
  assert.equal((await user('/aimanager', { amount: 5000 }, 'PUT')).status, 400); assert.equal((await user('/aimanager', { mode: 'live' }, 'PUT')).status, 400); assert.equal((await user('/aimanager', { risk: 'high', excludeSymbols: 'XOM' }, 'PUT')).body.settings.risk, 'high');
  assert.equal((await admin('/aimanager')).body.on, false); assert.equal((await admin('/aimanager/stop', {})).status, 404);
});
test('a suggestion changes nothing until the member says yes', async () => {
  const m = await mine(), days = Array.from({ length: 70 }, (_, i) => ({ day: String(i), equity: i === 40 ? 8900 : 10000, spy: 10000 })), p = E.proposal(m, m.book, days); assert.deepEqual(p.change, { risk: 'medium' }); assert.equal(E.proposal(m, m.book, days.slice(0, 50)), null);
  await run("INSERT INTO aim_reports (manager_id, user_id, kind, day, detail, at) VALUES (?,?,'proposal','2027-01-29',?,1)", m.id, uid, JSON.stringify(p)); const id = (await one("SELECT id FROM aim_reports WHERE kind = 'proposal'")).id; assert.equal((await mine()).settings.risk, 'high');
  assert.equal((await user('/aimanager/answer', { id, yes: true })).body.settings.risk, 'medium'); assert.equal((await user('/aimanager/answer', { id, yes: true })).status, 404);
});
test('the AI can stop a purchase but a broken or boastful answer never helps one', async () => {
  const r = { symbol: 'CAT', ...state.good }, a = { explain: 'x', advantage: 'wide', against: 'y', concerns: [], relies: 'z', overFund: 'Cheaper.', veto: false, why: '', confidence: 'high' };
  assert.equal((await Q.aiRead(r, { call: async () => a })).veto, false); assert.equal((await Q.aiRead(r, { call: async () => ({ ...a, explain: 'Guaranteed gains' }) })).veto, true); assert.equal((await Q.aiRead(r, { call: async () => ({ ...a, overFund: 'No clear reason' }) })).veto, true);
  const odd = await Q.aiRead(r, { call: async () => ({}) }); assert.ok(odd.veto && odd.confidence === 'low'); assert.equal(await Q.aiRead(r, { call: async () => { throw new Error('down'); } }), null);
});
