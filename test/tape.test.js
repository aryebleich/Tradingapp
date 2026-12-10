// Time and sales (TAPE-01): the tick test, the size filter, the summary, the data function against the
// mock Alpaca, and the card on the Trade page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tapeRows, sizeLabel, STOCK_SIZES, CRYPTO_SIZES } from '../public/pages/tape.js';

// Newest first, as the API returns them.
const trades = [
  { t: '2026-12-10T15:00:05Z', price: 100.02, size: 5 },
  { t: '2026-12-10T15:00:04Z', price: 100.03, size: 1200 },
  { t: '2026-12-10T15:00:03Z', price: 100.03, size: 100 },
  { t: '2026-12-10T15:00:02Z', price: 100.01, size: 300 },
  { t: '2026-12-10T15:00:01Z', price: 100.00, size: 50 },
];

test('the tick test: up, down, and the same price keeps the last direction', () => {
  const { rows } = tapeRows(trades);
  assert.deepEqual(rows.map(r => r.dir), ['down', 'up', 'up', 'up', 'same']);
  assert.equal(rows[0].t, trades[0].t, 'newest first');
});

test('the size filter keeps the true tick of a big print', () => {
  const { rows, summary } = tapeRows(trades, { minSize: 1000 });
  assert.equal(rows.length, 1); assert.equal(rows[0].size, 1200); assert.equal(rows[0].dir, 'up');
  assert.equal(summary.volume, 1200); assert.equal(summary.upPct, 100);
});

test('the summary: volume, VWAP and uptick share', () => {
  const { summary } = tapeRows(trades);
  assert.equal(summary.volume, 1655); assert.equal(summary.count, 5);
  const vwap = (100.02 * 5 + 100.03 * 1200 + 100.03 * 100 + 100.01 * 300 + 100 * 50) / 1655;
  assert.ok(Math.abs(summary.vwap - vwap) < 1e-9);
  assert.equal(summary.upPct, Math.round(1600 / 1605 * 100));
  assert.deepEqual(tapeRows([]).summary, { count: 0, volume: 0, vwap: null, upPct: null });
});

test('crypto: the taker side wins over the tick test; bad prints are dropped', () => {
  const { rows } = tapeRows([{ t: 'b', price: 10, size: 1, side: 'sell' }, { t: 'a', price: 9, size: 1, side: 'buy' }, { t: 'z', price: 0, size: 1 }, { t: 'y', price: 1, size: 0 }]);
  assert.deepEqual(rows.map(r => r.dir), ['down', 'up']);
});

test('size labels', () => {
  assert.deepEqual(STOCK_SIZES.map(sizeLabel), ['All', '100+', '1K+', '10K+']);
  assert.deepEqual(CRYPTO_SIZES.map(sizeLabel), ['All', '0.1+', '1+', '10+']);
});

test('the data function reads the mock: newest first, stocks and crypto', async () => {
  const { startMock } = await import('./mock-alpaca.js');
  const mock = await startMock();
  const keep = { ...process.env };
  Object.assign(process.env, { ALPACA_KEY_ID: 'K', ALPACA_SECRET: 'S', ALPACA_DATA_URL: mock.url });
  try {
    const D = await import('../src/alpaca/data.js');
    const s = await D.tape('aapl', { limit: 20 });
    assert.equal(s.symbol, 'AAPL'); assert.equal(s.trades.length, 20);
    assert.ok(Date.parse(s.trades[0].t) >= Date.parse(s.trades[1].t), 'newest first');
    assert.ok(s.trades.every(t => t.price > 0 && t.size > 0));
    const c = await D.tape('BTC/USD', { limit: 8 });
    assert.equal(c.trades.length, 8); assert.ok(c.trades.every(t => t.side === 'buy' || t.side === 'sell'));
  } finally { process.env = keep; mock.close?.(); }
});

test('the Trade page shows the card and the route exists', () => {
  const page = fs.readFileSync(new URL('../public/pages/trading.js', import.meta.url), 'utf8');
  assert.match(page, /TP\.tapeCard\(symbol\)/); assert.match(page, /TP\.wireTape\(/);
  const routes = fs.readFileSync(new URL('../src/routes/alpaca.js', import.meta.url), 'utf8');
  assert.match(routes, /router\.get\('\/data\/tape'/);
});
