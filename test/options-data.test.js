// PRO-08: the fast chain, prices of the rows on screen, volatility and holdings, over the API (OPTX in test/mock-alpaca.js).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startMock } from './mock-alpaca.js';
import { serve } from './client.js';

const mock = await startMock(); Object.assign(process.env, { ALPACA_TRADING_URL: mock.url, ALPACA_LIVE_URL: mock.liveUrl, ALPACA_DATA_URL: mock.url, ALPACA_DATA_SANDBOX_URL: mock.url, ALPACA_KEY_ID: 'DKEY', ALPACA_SECRET: 'DSECRET' });
const srv = await serve(), c = srv.client(); await c.signup('options-data@example.com'); after(() => { srv.close(); mock.close(); });
const chainCalls = () => mock.log.filter(r => r.path === '/v1beta1/options/snapshots/OPTX').length;

test('signed out: nothing', async () => { const x = srv.client(); for (const p of ['part/OPTX', 'quotes?symbols=OPTX270115C00110000', 'volatility/OPTX', 'holding/OPTX']) assert.equal((await x('/optdesk/' + p)).status, 401, p); });

test('one expiration: near strikes first, then all; every date with its kind; open interest; honest label', async () => {
  const n = (await c('/optdesk/part/OPTX?near=0.12')).body, f = (await c('/optdesk/part/OPTX?expiration=' + n.expiration)).body; assert.ok(n.contracts.length && n.contracts.length < f.contracts.length); assert.equal(f.contracts.length, 50); assert.ok(n.contracts.every(x => Math.abs(x.strike / 110 - 1) < 0.14));
  assert.ok(f.expirations.at(-1).dte > 300, 'dates beyond 75 days'); assert.deepEqual([...new Set(f.expirations.map(e => e.kind))].sort(), ['leaps', 'monthly', 'weekly']); assert.ok(f.contracts.every(x => x.expiration === f.expiration && x.openInterest >= 0 && x.rho != null)); assert.ok(f.levels.enough); assert.equal(f.feed.level, 'delayed'); assert.match(f.feed.note, /15 minutes/);
});

test('members share one answer: ten at once ask the market once', async () => {
  const { forget } = await import('../src/trading/optiondata.js'); forget(); const was = chainCalls(), e = (await c('/optdesk/part/OPTX')).body.expirations[2].date, mid = chainCalls(); await Promise.all(Array.from({ length: 10 }, () => c('/optdesk/part/OPTX?expiration=' + e))); assert.equal(chainCalls() - mid, 1); assert.ok(mid - was <= 2);
});

test('rows on screen: fresh prices by symbol, bad symbols refused, no second request within 5 seconds', async () => {
  const l = (await c('/optdesk/part/OPTX')).body.contracts.slice(0, 5).map(x => x.symbol), calls = () => mock.log.filter(r => r.path === '/v1beta1/options/snapshots').length, r = (await c('/optdesk/quotes?symbols=' + l.join(','))).body; assert.equal(r.quotes.length, 5); assert.equal(r.spots.OPTX, 110); assert.ok(!('openInterest' in r.quotes[0]), 'does not wipe the open interest on the page'); const n = calls(); await c('/optdesk/quotes?symbols=' + l.join(',')); assert.equal(calls(), n);
  for (const s of ['', '<b>', 'AAPL', 'OPTX270115C00110000,../x']) assert.equal((await c('/optdesk/quotes?symbols=' + encodeURIComponent(s))).status, 400, s); assert.equal((await c('/optdesk/part/' + encodeURIComponent('../x'))).status, 400);
});

test('volatility: by expiration, expected moves, realized windows', async () => {
  const v = (await c('/optdesk/volatility/OPTX')).body; assert.ok(v.term.length > 10 && v.term[0].iv > v.term.at(-1).iv); assert.ok(v.term.every((x, i) => !i || x.move > v.term[i - 1].move)); assert.deepEqual(Object.keys(v.hv), ['10', '20', '30', '60']); assert.equal(v.hv[10].length, v.days.length); assert.equal(v.ivDays.length, v.days.length); assert.ok(v.now.iv > 0.2 && v.now.iv < 0.5);
});

test('holdings: the built-in account answers; no brokerage says so without an error', async () => {
  const p = await c('/optdesk/holding/OPTX?account=paper'); assert.deepEqual([p.status, p.body.shares, p.body.sold], [200, 0, 0]); assert.ok(p.body.cash > 0); const a = await c('/optdesk/holding/OPTX?account=alpaca'); assert.deepEqual([a.status, a.body.shares], [200, null]); assert.equal((await c('/optdesk/holding/OPTX?account=someone-else')).body.account, 'paper', 'an unknown account name falls back to the member\'s own paper account');
});

test('pages: orders go through the review and the earnings check, nothing is called live', () => {
  const lab = fs.readFileSync('public/pages/optionslab.js', 'utf8'), b = fs.readFileSync('public/pages/optbuild.js', 'utf8'), ch = fs.readFileSync('public/pages/optchain.js', 'utf8'); assert.match(lab, /H\.reviewOrder/); assert.ok(!/\/orders'/.test(b), 'the builder sends only through the lab\'s review'); for (const s of [b, ch, fs.readFileSync('public/pages/optionsdesk.js', 'utf8')]) assert.ok(!/>Live ·|Live · updates/.test(s));
});
