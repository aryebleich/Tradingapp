// EARNW-01: before an options order, the member sees an earnings report that falls before expiry, the move the
// options are priced for against past moves, the days left and the daily time decay in dollars.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';

const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), occ = (d, t, k, u = 'AAPL') => u + d.slice(2).replace(/-/g, '') + t + String(k * 1000).padStart(8, '0');
const E1 = day(9), E2 = day(23), REPORT = day(16), TODAY = day(0); let broken = false;
const snap = (iv, theta) => ({ latestQuote: { bp: 4.9, ap: 5.1 }, impliedVolatility: iv, greeks: { delta: 0.5, gamma: 0.03, theta, vega: 0.1 } });
const OPTS = { [occ(E1, 'C', 110)]: snap(0.3, -0.05), [occ(E1, 'P', 110)]: snap(0.3, -0.05), [occ(E2, 'C', 110)]: snap(0.5, -0.08), [occ(E2, 'P', 110)]: snap(0.5, -0.07), [occ(TODAY, 'C', 110)]: snap(0.5, -0.4) };
const mock = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); res.setHeader('content-type', 'application/json'); const send = o => res.end(JSON.stringify(o));
  if (u.pathname === '/calendar/earnings') return send({ earningsCalendar: u.searchParams.get('symbol') === 'AAPL' ? [{ date: REPORT, hour: 'amc', symbol: 'AAPL', quarter: 1, year: 2027 }] : [] });
  if (u.pathname === '/stock/earnings') return send([]);
  if (broken) { res.statusCode = 500; return send({ message: 'down' }); }
  if (u.pathname.startsWith('/v1beta1/options/snapshots/')) { const e = u.searchParams.get('expiration_date'); return send({ snapshots: Object.fromEntries(Object.entries(OPTS).filter(([k]) => !e || k.slice(4, 10) === e.slice(2).replace(/-/g, ''))) }); }
  if (u.pathname === '/v2/stocks/snapshots') return send(Object.fromEntries(u.searchParams.get('symbols').split(',').map(s => [s, { latestTrade: { p: 110 }, prevDailyBar: { c: 109 }, dailyBar: { c: 110 } }])));
  res.statusCode = 404; send({ message: 'no' });
});
await new Promise(r => mock.listen(0, r)); const at = `http://127.0.0.1:${mock.address().port}`;
Object.assign(process.env, { ALPACA_KEY_ID: 'k', ALPACA_SECRET: 's', ALPACA_DATA_URL: at, FINNHUB_API_KEY: 'f', FINNHUB_API_URL: at });
const { serve } = await import('./client.js');
const O = await import('../src/trading/optioncheck.js');
const { greeks } = await import('../src/trading/optionsdesk.js');
const UI = await import('../public/option-check.js');
let srv, c; before(async () => { srv = await serve(); await srv.client().signup('oc-first@example.com'); c = srv.client(); await c.signup('oc@example.com'); }); after(() => { srv.close(); mock.close(); });
const check = (...legs) => c('/optdesk/precheck', { legs });

test('an option that expires after earnings shows the warning, with the decay in dollars, before it can be sent', async () => {
  const r = (await check({ symbol: occ(E2, 'C', 110), side: 'buy', qty: 2 })).body, w = r.warnings.find(x => x.id === 'earnings');
  assert.equal(w.level, 'warn'); assert.match(w.text, /AAPL reports .*after the close, before this expires/); assert.match(w.text, /can lose value even when the price moves your way/);
  assert.match(w.text, /priced for a move of about [\d.]+% on the report/); assert.equal(r.implied.kind, 'report');
  assert.equal(r.decayPerDay, -16); assert.match(r.decayText, /Costs you about \$16\.00 a day/); assert.match(UI.checkHtml(r), /Earnings before expiration/);
  const early = (await check({ symbol: occ(E1, 'C', 110), side: 'buy', qty: 1 })).body; assert.equal(early.warnings.length, 0); assert.equal(early.earnings.beforeExpiry, false);
  const spread = (await check({ symbol: occ(E2, 'C', 110), side: 'buy', qty: 1 }, { symbol: occ(E2, 'P', 110), side: 'sell', qty: 1 })).body; assert.equal(spread.decayPerDay, -1); assert.match(spread.warnings[0].text, /sold option/);
});

test('last days, unknown dates and a failed source are said plainly', async () => {
  // The contract stops trading at 20:00 UTC on its date: pin the clock to that morning, so the test holds at any hour.
  const realNow = Date.now; Date.now = () => Date.parse(TODAY + 'T14:00:00Z');
  try { assert.equal((await check({ symbol: occ(TODAY, 'C', 110), side: 'buy', qty: 1 })).body.warnings.at(-1).title, 'Expires today'); } finally { Date.now = realNow; }
  broken = true; const r = await check({ symbol: occ(day(37), 'C', 120, 'ZZZQ'), side: 'buy', qty: 1 }); broken = false;
  assert.equal(r.status, 200); assert.equal(r.body.decayText, null); assert.equal(r.body.warnings[0].title, 'Earnings date not found');
  assert.equal(await UI.optionCheck(async () => { throw new Error('x'); }, [{ symbol: 'A', side: 'buy' }]), null); assert.match(UI.checkHtml(null), /could not check/);
  assert.doesNotMatch(UI.checkHtml({ warnings: [{ id: 'x', level: 'warn', title: '<img>', text: '<b>' }], daysLeft: 1 }), /<img>|<b><b>/);
});

test('bad requests are refused', async () => {
  assert.equal((await srv.client()('/optdesk/precheck', { legs: [] })).status, 401);
  for (const legs of [[], ['x'], [{ symbol: 'AAPL' }], Array(5).fill({ symbol: occ(E2, 'C', 110) }), [{ symbol: occ(E2, 'C', 110) }, { symbol: occ(E2, 'C', 110, 'MSFT') }]]) assert.equal((await c('/optdesk/precheck', { legs })).status, 400, JSON.stringify(legs));
});

test('the numbers: which report counts, the implied and the usual move', () => {
  const e = { date: '2027-01-15', when: 'after the close' };
  assert.equal(O.beforeExpiry(e, '2027-01-15'), false, 'after the bell on expiration day'); assert.equal(O.beforeExpiry({ ...e, when: 'before the open' }, '2027-01-15'), true); assert.equal(O.beforeExpiry(null, '2027-01-15'), false);
  // 30% a year before the report, 50% over the 23 days that hold it: sqrt(23/365 * (0.25 - 0.09)) * 0.798 = 8.0%
  assert.deepEqual(O.impliedMove([{ expiration: '2027-01-08', days: 9, iv: 0.3 }, { expiration: '2027-01-22', days: 23, iv: 0.5 }], e), { pct: 8, kind: 'report' });
  assert.equal(O.impliedMove([{ expiration: '2027-01-08', days: 9, iv: 0.5 }, { expiration: '2027-01-22', days: 23, iv: 0.4 }], e), null);
  assert.equal(O.impliedMove([{ expiration: '2027-01-22', days: 23, iv: 0.5 }], e).kind, 'expiry'); assert.equal(O.impliedMove([{ expiration: '2027-02-19', days: 51, iv: 0.5 }], e), null, 'too far from the report to say');
  assert.deepEqual(O.usualMove([{ move: 2 }, { move: -6 }, { move: null }, { move: 4 }]), { pct: 4, max: 6, n: 3 }); assert.equal(O.usualMove([{ move: 2 }]), null);
});

test('the what-if sliders use the same prices as the server', () => {
  for (const [S, K, d, iv, t] of [[110, 110, 23, 0.5, 'call'], [90, 100, 60, 0.3, 'put'], [100, 90, 0, 0.3, 'call']]) assert.ok(Math.abs(UI.optionValue(S, K, d, iv, t) - greeks(S, K, d / 365, iv, t).price) < 1e-9);
  const k = { strike: 110, type: 'call', dte: 23, iv: 50, mid: 5 }; assert.ok(Math.abs(UI.whatIf(k, 110).pnl) < 1e-9);
  assert.ok(UI.whatIf(k, 110, { move: 5 }).pnl > 0); assert.ok(UI.whatIf(k, 110, { days: 10 }).pnl < 0); assert.ok(UI.whatIf(k, 110, { days: 10, side: 'sell' }).pnl > 0); assert.ok(UI.whatIf(k, 110, { move: -30, days: 23 }).pnl >= -500.001, 'never more than the premium');
});

test('every page that sends an options order shows the check in its review', () => {
  for (const f of ['optionsdesk', 'optionslab', 'trading']) { const s = fs.readFileSync(`public/pages/${f}.js`, 'utf8'); assert.match(s, /checkHtml\(check\)/, f); assert.match(s, /optionCheck\(H\.api/, f); }
});
