// TREND-02: the overnight session (8 PM to 4 AM New York time on nights that lead into a trading
// day), the one session helper the ticket and the server share, and the limit-only rule outside
// the regular session. December 2026 is Eastern Standard Time (UTC-5).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tradingSession, isOvernight } from '../public/market-calendar.js';
import { sessionCheck } from '../src/trading/brokers.js';

const at = iso => Date.parse(iso);
const S = iso => tradingSession(at(iso)).session;

test('each session of a trading week', () => {
  assert.equal(S('2026-12-01T15:00:00Z'), 'regular', 'Tuesday 10 AM');
  assert.equal(S('2026-12-01T12:00:00Z'), 'pre-market', 'Tuesday 7 AM');
  assert.equal(S('2026-12-01T23:00:00Z'), 'after-hours', 'Tuesday 6 PM');
  assert.equal(S('2026-12-02T02:00:00Z'), 'overnight', 'Tuesday 9 PM, Wednesday trades');
  assert.equal(S('2026-12-02T07:00:00Z'), 'overnight', 'Wednesday 2 AM');
  assert.equal(S('2026-12-02T09:00:00Z'), 'pre-market', 'Wednesday 4 AM: pre-market begins');
  assert.equal(S('2026-12-02T01:00:00Z'), 'overnight', 'Tuesday 8 PM sharp');
});

test('no overnight session before a weekend or a holiday; Sunday night opens the week', () => {
  assert.equal(S('2026-12-05T02:00:00Z'), 'closed', 'Friday 9 PM, Saturday has no trading');
  assert.equal(S('2026-12-05T17:00:00Z'), 'closed', 'Saturday noon');
  assert.equal(S('2026-12-07T02:00:00Z'), 'overnight', 'Sunday 9 PM, Monday trades');
  assert.equal(S('2026-11-26T02:00:00Z'), 'closed', 'Wednesday 9 PM before Thanksgiving');
  assert.equal(S('2026-12-25T02:00:00Z'), 'closed', 'Christmas Eve 9 PM');
  assert.equal(S('2026-12-24T23:00:00Z'), 'closed', 'Christmas Eve 6 PM: the early close ends after hours at 5 PM');
  assert.equal(isOvernight(at('2026-12-02T02:00:00Z')), true);
  assert.equal(isOvernight(at('2026-12-01T15:00:00Z')), false);
});

test('the session answer: label, limit-only and the risk note', () => {
  const o = tradingSession(at('2026-12-02T02:00:00Z'));
  assert.equal(o.limitOnly, true); assert.match(o.label, /^Overnight session · opens/); assert.match(o.note, /limit orders only/); assert.match(o.note, /wide spreads/);
  const r = tradingSession(at('2026-12-01T15:00:00Z'));
  assert.equal(r.limitOnly, false); assert.equal(r.note, ''); assert.match(r.label, /^Market open/);
  assert.equal(tradingSession(at('2026-12-05T17:00:00Z')).limitOnly, false, 'closed: orders wait, nothing trades');
  for (const t of ['2026-12-01T12:00:00Z', '2026-12-01T23:00:00Z']) { const s = tradingSession(at(t)); assert.equal(s.limitOnly, true); assert.match(s.note, /limit orders only/); }
});

test('outside the regular session an order that asks to trade there must be a limit order', () => {
  const night = at('2026-12-02T02:00:00Z'), day = at('2026-12-01T15:00:00Z'), pre = at('2026-12-01T12:00:00Z');
  assert.throws(() => sessionCheck({ symbol: 'AAPL', type: 'market', extended_hours: true }, night), e => e.status === 400 && /Overnight trading takes limit orders only/.test(e.message));
  assert.throws(() => sessionCheck({ symbol: 'AAPL', extended_hours: true }, pre), /Pre-market trading takes limit orders only/);
  assert.equal(sessionCheck({ symbol: 'AAPL', type: 'limit', limit_price: 200, extended_hours: true }, night).session, 'overnight');
  assert.equal(sessionCheck({ symbol: 'AAPL', type: 'market' }, night), null, 'a plain market order still waits for the open');
  assert.equal(sessionCheck({ symbol: 'BTC/USD', type: 'market', extended_hours: true }, night), null, 'crypto trades around the clock');
  assert.equal(sessionCheck({ symbol: 'AAPL', type: 'market', extended_hours: true }, day).session, 'regular');
  // Every order goes through the check (by hand, automations and AI agents alike).
  const src = fs.readFileSync('src/trading/brokers.js', 'utf8'), i = src.indexOf('export async function placeOrder');
  assert.ok(src.slice(i, i + 1200).includes('sessionCheck({ ...order, symbol });'));
});

test('the ticket shows the session for stocks, and the header figure has no mismatched aria-label', () => {
  const page = fs.readFileSync('public/pages/trading.js', 'utf8');
  assert.match(page, /import \{ tradingSession \} from '\.\.\/market-calendar\.js';/);
  assert.match(page, /<div id="tkDesk"><\/div>\$\{kind === 'stock' \? sessionHtml\(t\) : ''\}/);
  assert.match(page, /A market order waits for the next regular open; to trade now, pick Limit\./);
  assert.match(page, /Trade outside regular hours: pre-market, after hours and overnight \(Day orders\)/);
  const app = fs.readFileSync('public/app.js', 'utf8');
  assert.match(app, /<span class="sr-only">: total value/);
  assert.match(app, /el\.removeAttribute\('aria-label'\);/);
});
