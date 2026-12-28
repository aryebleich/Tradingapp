// FREEZE-04: a market-data provider that stops answering must not hold up every page.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

let mode = 'ok', calls = 0; const held = new Set();
const srv = http.createServer((q, r) => { calls++; if (mode === 'hang') { held.add(r); return; } if (mode === 'refuse') return r.writeHead(422, { 'Content-Type': 'application/json' }).end('{"message":"bad symbol"}'); r.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ trades: { AAPL: { p: 5 } }, quotes: {}, news: [] })); }).listen(0);
await new Promise(r => srv.once('listening', r));
Object.assign(process.env, { ALPACA_KEY_ID: 'k', ALPACA_SECRET: 's', ALPACA_DATA_URL: 'http://127.0.0.1:' + srv.address().port, DATA_TIMEOUT_MS: '200' });
const { gated, dataGates } = await import('../src/core/gate.js'), { request, URLS } = await import('../src/alpaca/http.js');
after(() => { for (const r of held) r.destroy(); srv.close(); });
const ask = kind => gated(kind, () => request(URLS.data(), '/x', { auth: { keys: ['k', 's'] }, timeout: 200 }));

test('a wait that ran out is not waited for a second time', async () => {
  mode = 'hang'; calls = 0; const t = Date.now(); await assert.rejects(ask('one'), /Could not reach/); assert.equal(calls, 1); assert.ok(Date.now() - t < 450);
});
test('after two waits that ran out, requests fail at once, one probe checks, and an answer opens everything again', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  mode = 'hang'; for (let i = 0; i < 2; i++) await assert.rejects(ask('v2/stocks'));
  calls = 0; await assert.rejects(ask('v2/stocks'), e => e.dataDown && e.status === 503); assert.equal(calls, 0); assert.equal(dataGates().find(g => g.name === 'v2/stocks').open, true);
  mode = 'ok'; await ask('v1beta1/news'); // another kind of data is not affected
  t.mock.timers.tick(10_001); calls = 0; const r = await Promise.allSettled([ask('v2/stocks'), ask('v2/stocks'), ask('v2/stocks')]); assert.equal(calls, 1, 'one probe at a time'); assert.equal(r[0].status, 'fulfilled');
  await Promise.all([ask('v2/stocks'), ask('v2/stocks')]); assert.equal(dataGates().find(g => g.name === 'v2/stocks').open, false);
});
test('a refusal is an answer, never an outage', async () => {
  mode = 'refuse'; for (let i = 0; i < 6; i++) await assert.rejects(ask('r'), /bad symbol/); assert.equal(dataGates().find(g => g.name === 'r').open, false);
});
test('while the SEC list is down a company is never called a fund, and the answer is not kept for hours', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  let up = false; const sec = http.createServer((q, r) => { if (!up) return r.writeHead(503).end(); r.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(q.url.includes('company_tickers') ? {} : {})); }).listen(0); await new Promise(r => sec.once('listening', r));
  process.env.SEC_WWW_URL = process.env.SEC_DATA_URL = 'http://127.0.0.1:' + sec.address().port; mode = 'refuse';
  const { stockData, cardFor } = await import('../src/market/stock.js');
  const a = await stockData('ZTST', 1); assert.equal(a.partial, true); assert.match(a.note, /right now/); assert.equal((await cardFor('ZTST', 1)).partial, true);
  up = true; t.mock.timers.tick(61_000); const b = await stockData('ZTST', 1); assert.match(b.note, /No SEC company filings/, 'asked again after a minute');
  sec.close(); sec.closeAllConnections();
});
