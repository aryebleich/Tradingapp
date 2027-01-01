// AIM-02: the AI Portfolio Manager with real money, against a broker that fills, half fills, refuses and loses answers.
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
const B = { orders: [], equity: 50000, cash: 50000, held: {}, mode: 'fill', cancels: 0, posts: 0, number: '900001' };
const broker = http.createServer((q, s) => {
  let raw = ''; q.on('data', c => (raw += c)); q.on('end', () => {
    const u = new URL(q.url, 'http://x'), send = (c, v) => { s.writeHead(c, { 'Content-Type': 'application/json' }); s.end(v === undefined ? '' : JSON.stringify(v)); }, p = u.pathname; let m;
    if (p === '/v2/account') return B.down ? send(500, { message: 'down' }) : send(200, { account_number: B.number, status: 'ACTIVE', equity: String(B.equity), last_equity: String(B.equity), cash: String(B.cash), non_marginable_buying_power: String(B.cash), buying_power: String(B.cash * 2), trading_blocked: !!B.blocked });
    if (p === '/v2/positions') return send(200, Object.entries(B.held).map(([symbol, qty]) => ({ symbol, qty: String(qty), qty_available: String(qty), side: 'long', avg_entry_price: '1', current_price: '1', market_value: String(qty) })));
    if (p === '/v2/orders:by_client_order_id') { const o = B.orders.find(x => x.client_order_id === u.searchParams.get('client_order_id')); return o ? send(200, o) : send(404, { message: 'not found' }); }
    if (p === '/v2/orders' && q.method === 'POST') {
      B.posts++; const b = JSON.parse(raw); if (B.mode === 'refuse') return send(422, { message: 'refused' }); if (B.mode === 'lost-before') return q.socket.destroy();
      const o = { id: 'b' + B.orders.length, status: 'new', filled_qty: '0', filled_avg_price: null, ...b }; B.orders.push(o); if (B.mode === 'fill') fillAt(o); if (B.onPost) B.onPost(o); if (B.mode === 'lost-after') return q.socket.destroy(); return send(200, o);
    }
    if (p === '/v2/orders') return send(200, B.orders.filter(o => u.searchParams.get('status') !== 'open' || o.status === 'new'));
    if ((m = /^\/v2\/orders\/(\w+)$/.exec(p))) { const o = B.orders.find(x => x.id === m[1]); if (q.method === 'DELETE') { B.cancels++; if (B.noCancel) return send(500, { message: 'down' }); if (o.status !== 'new') return send(422, { message: 'done' }); o.status = 'canceled'; return send(204); } return send(200, o); }
    if ((m = /^\/v2\/positions\/(\w+)$/.exec(p))) return B.held[m[1]] ? send(200, { symbol: m[1], qty: String(B.held[m[1]]), qty_available: String(B.held[m[1]]) }) : send(404, { message: 'none' });
    send(404, { message: 'no ' + p });
  });
});
const fillAt = (o, part = 1) => { const n = +(o.qty * part).toFixed(6), px = P[o.symbol], sg = o.side === 'buy' ? 1 : -1; Object.assign(o, { status: part === 1 ? 'filled' : 'canceled', filled_qty: String(n), filled_avg_price: String(px), filled_at: new Date(clock).toISOString() }); B.held[o.symbol] = (B.held[o.symbol] || 0) + sg * n; B.cash -= sg * n * px; };
await new Promise(r => broker.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${broker.address().port}`;
Object.assign(process.env, { ALPACA_KEY_ID: 'PKTEST', ALPACA_SECRET: 'x', ALPACA_DATA_URL: 'http://127.0.0.1:9', ALPACA_LIVE_URL: url, ALPACA_TRADING_URL: url });
const { serve } = await import('./client.js');
const E = await import('../src/aim/engine.js'), V = await import('../src/aim/live.js'), K = await import('../src/ai/memberkeys.js'), { all, one, run } = await import('../src/core/db.js'), G = await import('../src/core/legal-gates.js'), { encrypt } = await import('../src/core/crypto.js'), SITE = await import('../src/admin/site.js');
let srv, admin, user, uid, aid, clock = 0; const P = { VTI: 300, SCHB: 30, VXUS: 70, BND: 74, AGG: 99, SGOV: 100, SPY: 600, CAT: 100 }, state = { rows: [], asked: [], ownFails: false, ai: { explain: 'It makes parts.', against: 'Orders may slow.', veto: false, confidence: 'high', overFund: 'It is cheaper than the market.' } };
Object.assign(E.deps, {
  quotes: async s => Object.fromEntries(s.filter(x => P[x]).map(x => [x, { price: P[x], at: clock, prev: P[x], changePct: 0, close: P[x] }])),
  common: async () => ({ core: { funds: { VTI: { sectors: { 'Information Technology': 32 }, unknown: 0 }, VXUS: { sectors: { Industrials: 15 }, unknown: 0 }, BND: { sectors: {}, unknown: 0 }, SGOV: { sectors: {}, unknown: 0 } }, vol: { VTI: 1e9, SCHB: 1e8, VXUS: 3e8, BND: 5e8, AGG: 7e8, SGOV: 9e8 }, missing: [] }, market: { weak: false }, big: null }),
  actions: async () => ({}), rows: async () => structuredClone(state.rows), research: async (s, day) => { const r = state.rows.find(x => x.symbol === s); return r ? { ...structuredClone(r), f: { ...r.f, day } } : null; }, ai: async (r, o) => { state.asked.push(o?.own?.apiKey || 'site'); return o?.own && state.ownFails ? null : state.ai; }, rates: async () => null });
const at = async (day, hm) => { clock = Date.parse(`${day}T${hm}:00-05:00`); return E.tick(clock); }, D = '2027-01-04', agree = V.AGREEMENT.map(() => true), ASK = { account: 'alpaca', pct: 10, years: 10, risk: 'medium', agree, version: V.AGREE_V }, on = (o = {}) => E.startLive({ id: uid }, { ...ASK, ...o }).then(() => ({ status: 200 }), e => ({ status: e.status, body: { error: e.message } })); // the route itself allows five tries a minute
const gates = async v => { await SITE.siteSet('legalGates', { aiManager: { on: true }, aiManagerLive: { on: v } }); }, orders = () => all('SELECT o.* FROM aim_orders o JOIN aim_managers m ON m.id = o.manager_id WHERE m.account IS NOT NULL ORDER BY o.at'), mine = () => E.current(uid, 'alpaca');
before(async () => {
  process.env.ADMIN_EMAIL = 'a@aim.test'; srv = await serve(); admin = srv.client(); user = srv.client(); await admin.signup('a@aim.test'); await user.signup('u@aim.test'); aid = (await one("SELECT id FROM users WHERE email = 'a@aim.test'")).id; uid = (await one("SELECT id FROM users WHERE email = 'u@aim.test'")).id;
  await run('INSERT INTO credentials (user_id, provider, blob) VALUES (?,?,?)', uid, 'alpaca', encrypt({ k: 'AKLIVE', s: 'secret', live: true }));
});
const calm = async () => (await import('../src/core/reliability.js')).breaker('alpaca').success(); // the site pauses a broker that failed five times
beforeEach(async () => { await calm(); await run('DELETE FROM aim_managers WHERE account IS NOT NULL'); Object.assign(B, { orders: [], equity: 50000, cash: 50000, held: {}, mode: 'fill', cancels: 0, posts: 0, down: false, blocked: false, noCancel: false, onPost: null }); P.VTI = 300; await SITE.siteSet('aimLive', { cap: 10, stopped: false }); await gates(true); });
after(() => { srv.close?.(); broker.close(); broker.closeAllConnections?.(); });

test('off for everyone: no switch, no agreement, no account or too much of it means nothing starts', async () => {
  assert.equal(G.GATES.aiManagerLive.ownerOnly, true); await gates(false); const v = await user('/aimanager'); assert.equal(v.status, 200); assert.equal(v.body.real, null); assert.equal((await on()).status, 403); await gates(true);
  for (const [b, re] of [[{ agree: undefined }, /Read and tick/], [{ agree: [true, true] }, /Read and tick/], [{ agree: agree.map((x, i) => i > 0) }, /Read and tick/], [{ version: 99 }, /Read and tick/], [{ pct: 11 }, /10%/], [{ pct: 0 }, /10%/], [{ pct: 'x' }, /10%/], [{ account: 'paper' }, /Alpaca/], [{ account: 'snap:1' }, /Alpaca/], [{ account: 'alpaca:99' }, /linked/]]) { const r = await on(b); assert.ok(r.status >= 400, JSON.stringify(b)); assert.match(r.body.error, re, JSON.stringify(b)); }
  B.cash = 100; assert.match((await on()).body.error, /at least \$250/); B.cash = 50000; B.blocked = true; assert.match((await on()).body.error, /restricted/); assert.equal(await mine(), undefined); assert.equal(B.posts, 0);
  assert.equal((await srv.client()('/aimanager/live/start', {})).status, 401);
});
test('it buys inside 10% of the account, once, with limit orders that carry their own ID, and books the real fills', async () => {
  const s = await user('/aimanager/live/start', ASK); assert.equal(s.status, 200, JSON.stringify(s.body)); assert.equal(s.body.start, 5000); assert.match(s.body.note, /Real money/); assert.equal((await on()).status, 409); assert.equal((await user('/aimanager')).body.on, false, 'the simulated one is separate');
  await at(D, '09:40'); assert.equal(B.posts, 0); await at(D, '10:05'); const o = await orders(); assert.ok(o.length >= 3, JSON.stringify(await all("SELECT symbol, action, detail FROM aim_decisions"))); assert.equal(B.posts, o.length);
  for (const x of B.orders) { assert.match(x.client_order_id, /^aim-[0-9a-f-]{36}$/); assert.equal(x.type, 'limit'); assert.equal(x.time_in_force, 'day'); assert.match(x.limit_price, /^\d+(\.\d{1,2})?$/); } assert.equal(new Set(B.orders.map(x => x.client_order_id)).size, B.orders.length);
  await at(D, '10:10'); assert.ok((await orders()).every(x => x.status === 'filled' && x.fee === 0)); const m = await mine(), held = Object.values(m.book.hold).reduce((a, h) => a + h.qty * h.px, 0); assert.ok(held > 4000 && held <= 5000, String(held)); assert.ok(m.book.cash / 5000 >= 0.049);
  const n = B.posts; await at(D, '10:15'); assert.equal(B.posts, n, 'one decision a day'); const d = (await user('/aimanager?account=alpaca')).body.decisions.find(x => x.symbol === 'VTI').detail; for (const r of ['cap', '130', '16, 98']) assert.ok(d.checks.some(c => c.rule === r && c.ok), r);
  await at(D, '16:20'); assert.equal((await user('/aimanager?account=alpaca')).body.reports.filter(r => r.kind === 'daily').length, 1);
});
test('a lost answer is never sent twice: it asks the broker by the order\'s ID', async () => {
  await on(); B.mode = 'lost-after'; await at(D, '10:05'); const n = B.posts; assert.ok(n); assert.ok((await orders()).every(o => o.status === 'open')); for (const o of B.orders) fillAt(o); await at(D, '10:10'); assert.equal(B.posts, n); assert.ok((await orders()).every(o => o.status === 'filled'));
  await run('DELETE FROM aim_managers WHERE account IS NOT NULL'); Object.assign(B, { orders: [], held: {}, cash: 50000, mode: 'lost-before', posts: 0 }); await calm(); await on(); await at(D, '10:05'); const k = B.posts; assert.ok(k); await at(D, '10:10'); assert.equal(B.posts, k); assert.ok((await orders()).every(o => o.status === 'canceled' && /did not reach/.test(o.detail)));
});
test('a partial fill is booked as it was, and a refused order is written down', async () => {
  await on(); B.mode = 'wait'; await at(D, '10:05'); fillAt(B.orders[0], 0.5); await at(D, '10:10'); const o = (await orders()).find(x => 'aim-' + x.id === B.orders[0].client_order_id); assert.equal(o.status, 'filled'); assert.ok(Math.abs(o.qty - B.orders[0].qty / 2) < 1e-5); assert.ok(Math.abs((await mine()).book.hold[o.symbol].qty - o.qty) < 1e-9);
  await run('DELETE FROM aim_managers WHERE account IS NOT NULL'); B.mode = 'refuse'; await on(); await at(D, '10:05'); assert.ok((await orders()).every(x => x.status === 'rejected')); assert.ok((await user('/aimanager?account=alpaca')).body.decisions.some(x => x.action === 'NOT SENT'));
});
test('STOP cancels at the broker, says so when the broker is silent, and wins over an order on its way', async () => {
  await on(); B.mode = 'wait'; await at(D, '10:05'); const n = B.orders.length; B.noCancel = true; const r = await user('/aimanager/stop', { account: 'alpaca' }); assert.equal(r.status, 502); assert.match(r.body.error, /stopped and sends nothing more/); assert.equal((await mine()).status, 'stopped');
  B.noCancel = false; await at(D, '10:10'); assert.ok(B.orders.every(o => o.status === 'canceled')); await at(D, '10:15'); assert.ok((await orders()).every(o => o.status === 'canceled')); await at('2027-01-05', '10:05'); assert.equal(B.orders.length, n);
  await run('DELETE FROM aim_managers WHERE account IS NOT NULL'); Object.assign(B, { orders: [], onPost: async () => { B.onPost = null; await run("UPDATE aim_managers SET status = 'stopped' WHERE account IS NOT NULL"); } }); await on(); const slow = V.send; assert.ok(slow); await at(D, '10:05'); await at(D, '10:10'); assert.ok(B.orders.length < n, 'the rest was not sent'); assert.ok(B.orders.every(o => o.status === 'canceled'));
});
test('the owner stops everything: nothing goes out, open orders are canceled, and only the owner lets it go on', async () => {
  await on(); B.mode = 'wait'; await at(D, '10:05'); const n = B.posts; assert.equal((await user('/admin/aim/stop', {})).status, 403); const r = await admin('/admin/aim/stop', {}); assert.equal(r.status, 200); assert.equal(r.body.stopped, true); assert.equal(r.body.failed, 0); assert.ok(B.orders.every(o => o.status === 'canceled'));
  await at(D, '10:10'); await at('2027-01-05', '10:05'); assert.equal(B.posts, n); assert.match((await on()).body.error, /paused/); const m = await mine(); assert.equal(await V.send(m, { id: 'x' }), 'canceled');
  assert.equal((await user('/admin/aim/go', {})).status, 403); assert.equal((await user('/admin/aim/cap', { cap: 50 }, 'PUT')).status, 403); await assert.rejects(V.setCap(51)); await assert.rejects(V.setCap('x')); assert.equal((await V.setCap(5)).cap, 5); await V.setStopped(false); assert.equal(V.settings().cap, 5, 'the limit stays');
  for (const bad of [{ cap: 500 }, { cap: 'x' }, { cap: -1 }, null]) { await SITE.siteSet('aimLive', bad); assert.equal(V.settings().cap, 10); }
});
test('above its part of the account it sells down and buys nothing; a smaller account counts at once', async () => {
  await on(); await at(D, '10:05'); await at(D, '10:10'); B.equity = 30000; const n = B.orders.length; await at('2027-01-05', '10:05'); const later = B.orders.slice(n); assert.ok(later.length); assert.ok(later.every(o => o.side === 'sell')); await at('2027-01-05', '10:10'); assert.equal((await mine()).status, 'on');
});
test('shares sold by hand, a restricted account, no agreement or a switch turned off stop it', async () => {
  await on(); await at(D, '10:05'); await at(D, '10:10'); B.held.VTI = 0; await at('2027-01-05', '10:05'); let m = await mine(); assert.equal(m.status, 'halted'); assert.match(m.reason, /fewer shares of VTI/);
  for (const break_ of [async () => { B.blocked = true; }, () => gates(false), () => run("UPDATE aim_managers SET agreed = NULL WHERE account IS NOT NULL"), async () => { B.down = true; }]) { await run('DELETE FROM aim_managers WHERE account IS NOT NULL'); Object.assign(B, { orders: [], held: {}, cash: 50000, equity: 50000, blocked: false, down: false, posts: 0 }); await gates(true); await on(); await break_(); await at(D, '10:05'); assert.equal(B.posts, 0, String(break_)); }
});
test('with the switch turned off, orders that are still waiting are canceled', async () => {
  await on(); B.mode = 'wait'; await at(D, '10:05'); const n = B.posts; assert.ok(n); await gates(false); await at(D, '10:10'); assert.ok(B.orders.every(o => o.status === 'canceled')); assert.equal(B.posts, n);
});
test('the member\'s own limits hold too', async () => {
  await user('/risk', { maxOrderUsd: 100 }, 'PUT'); await on(); await at(D, '10:05'); assert.equal(B.posts, 0); assert.ok((await orders()).every(o => o.status === 'rejected')); await user('/risk', { maxOrderUsd: 0 }, 'PUT');
});
test('turning it off leaves the shares and ends it; other members see nothing of it', async () => {
  await on(); await at(D, '10:05'); await at(D, '10:10'); const held = { ...B.held }, n = B.posts; const r = await user('/aimanager/live/off', { account: 'alpaca' }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(await mine(), undefined); assert.deepEqual(B.held, held); assert.equal(B.posts, n);
  const o = srv.client(); await o.signup('o@aim.test'); assert.equal((await o('/aimanager?account=alpaca')).body.on, false); assert.equal((await o('/aimanager/stop', { account: 'alpaca' })).status, 404);
});

const good = { symbol: 'CAT', at: 1, peerPe: 20, peers: [], against: [], facts: [], f: { name: 'CAT Inc', sector: 'Industrials', cls: 'value', day: '2027-01-04', shares: 1e9, marketCap: 1e11, epsMid: 8, eps: 8, pe: 12.5, ownPe: 19, fcf: 1e10, fcfAfterStock: 9e9, dcfStart: {}, roic: 30, fcfMargin: 25, netMargin: 22, marginChange: 3, coverage: 20, revenueGrowth: 12, epsGrowth: 12, fcfGrowth: 12, upYears: 5, years: 6, dilution: -1, stockPay: 1, debtToEbitda: 0.4, fcfYears: 1, dividendYield: 1, quarters: 20, common: true, foreign: false, fresh: true, event: null, nextEarnings: '2027-03-20', earningsEstimated: true, sources: [] }, p: { price: 100, sma50: 98, sma200: 90, rel12: 15, fromHigh: -5, vol: 18, worstFall: -15, dailyVol: 1.1, weekly: [], dollarVolume: 1e9 } };
test('a single stock: in steps, inside the same limits, read by the member\'s own AI, and sold at its exit price', async () => {
  const Q = await import('../src/aim/research.js'), r = structuredClone(good); r.w = Q.worth(r.f, { price: 100, peerPe: 20 }); r.s = Q.score(r.f, r.p, r.w, 20); const own = E.deps.ownAi;
  try {
    await on({ stocks: true }); await at(D, '10:05'); await at(D, '10:10'); state.rows = [r]; E.deps.ownAi = async u => (u === uid ? { id: 'openai', name: 'ChatGPT', apiKey: 'MINE' } : null);
    await at('2027-01-05', '10:05'); assert.deepEqual(state.asked, ['MINE']); const o = B.orders.find(x => x.symbol === 'CAT'); assert.ok(o, JSON.stringify((await one("SELECT detail FROM aim_decisions WHERE symbol = 'CAT' ORDER BY id DESC LIMIT 1")))); assert.ok(+o.qty * 100 <= 5000 * 0.05 / 3 + 1); await at('2027-01-05', '10:10');
    const h = (await mine()).book.hold.CAT; assert.ok(h.exit < 100); P.CAT = h.exit - 1; await at('2027-01-05', '11:00'); const sale = B.orders.at(-1); assert.equal(sale.side, 'sell'); assert.equal(sale.symbol, 'CAT'); await at('2027-01-05', '11:05'); assert.equal((await mine()).book.hold.CAT, undefined); assert.ok(Math.abs(B.held.CAT) < 1e-6);
    state.ownFails = true; state.asked = []; P.CAT = 100; await at('2027-03-09', '10:05'); assert.deepEqual(state.asked.slice(0, 2), ['MINE', 'site'], 'when it fails, the site\'s AI reads');
  } finally { E.deps.ownAi = own; state.rows = []; P.CAT = 100; }
});

// ---------- the member's own AI ----------
const KEY = 'sk-ant-' + 'a'.repeat(40);
test('an AI key is checked, kept encrypted, never shown, used only for its member, and deleted', async () => {
  const seen = []; K.deps.fetch = async (u, o) => { seen.push([u, o]); return new Response('{}', { status: u.includes('openai') ? 401 : 200 }); };
  assert.equal((await user('/ai-keys', { provider: 'anthropic', key: 'hello' })).status, 400); assert.equal((await user('/ai-keys', { provider: '__proto__', key: KEY })).status, 400); assert.equal(seen.length, 0);
  assert.match((await user('/ai-keys', { provider: 'openai', key: 'sk-' + 'b'.repeat(40) })).body.error, /refused/); assert.equal((await all('SELECT 1 FROM member_ai_keys')).length, 0);
  const r = await user('/ai-keys', { provider: 'anthropic', key: ` ${KEY} ` }); assert.equal(r.status, 200); assert.ok(!JSON.stringify(r.body).includes(KEY)); assert.equal(r.body.keys[0].hint, 'aaaa'); assert.ok(seen.every(([u]) => /^https:\/\/api\.(anthropic|openai)\.com\//.test(u)));
  const row = await one('SELECT * FROM member_ai_keys'); assert.ok(!JSON.stringify(row).includes(KEY)); for (const p of ['/aimanager', '/ai-keys']) assert.ok(!JSON.stringify((await user(p)).body).includes(KEY)); assert.ok(!JSON.stringify(await all("SELECT * FROM audit_log WHERE event LIKE 'ai_key%'")).includes('sk-ant'));
  const p = await K.providerOf(uid); assert.equal(p.apiKey, KEY); assert.equal(await K.providerOf(aid), null); K.deps.json = async () => { throw Object.assign(new Error('bad key ' + KEY), { status: 401 }); }; await assert.rejects(K.ownJson({}, p, uid), e => !e.message.includes('sk-ant')); assert.match((await user('/ai-keys')).body.keys[0].error, /refused the key/);
  const d = await user('/ai-keys/anthropic', undefined, 'DELETE'); assert.equal(d.status, 200); assert.equal(d.body.keys.length, 0); assert.equal(await K.providerOf(uid), null); assert.equal((await srv.client()('/ai-keys')).status, 401);
});
test('signing in with OpenRouter: only the member who started it, once, with the code proof', async () => {
  const u = new URL((await user('/ai-keys/openrouter/signin', {})).body.url); assert.equal(u.origin, 'https://openrouter.ai'); assert.equal(u.searchParams.get('code_challenge_method'), 'S256'); const path = new URL(u.searchParams.get('callback_url')).pathname; let sent;
  K.deps.fetch = async (x, o) => { sent = [x, JSON.parse(o.body)]; return Response.json({ key: 'sk-or-v1-' + 'c'.repeat(40) }); };
  const go = (c, q) => fetch(srv.base.replace(/\/api$/, '') + path + q, { redirect: 'manual', headers: { cookie: c } }).then(r => r.headers.get('location'));
  assert.match(await go('', '?code=abc'), /signin=signin/); assert.match(await go(admin.cookie(), '?code=abc'), /signin=other/); assert.equal(sent, undefined);
  assert.match(await go(user.cookie(), '?code=abc'), /signin=ok/); assert.equal(sent[0], 'https://openrouter.ai/api/v1/auth/keys'); const { createHash } = await import('node:crypto'); assert.equal(createHash('sha256').update(sent[1].code_verifier).digest('base64url'), u.searchParams.get('code_challenge')); assert.ok(sent[1].code_verifier.length >= 43);
  assert.match(await go(user.cookie(), '?code=abc'), /signin=expired/); const k = (await user('/ai-keys')).body.keys[0]; assert.equal(k.signedIn, true); assert.equal(k.id, 'openrouter');
});
