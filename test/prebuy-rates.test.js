// HOME-02: the card shown before a buy carries the rates (the 10-year Treasury yield against the stock's earnings yield).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const R = await import('../src/market/rates.js');

test('the latest rates come from one small FRED read; none when FRED is not reachable', async () => {
  const r = await R.latestRates({ fred: async ids => { assert.deepEqual(ids, ['DGS10', 'DFF']); return { DGS10: [['2026-12-08', 4.1], ['2026-12-09', 4.2]], DFF: [['2026-12-09', 3.6]] }; } });
  assert.deepEqual(r, { tenYear: 4.2, fed: 3.6, asOf: '2026-12-09' });
  assert.equal(await R.latestRates({ fred: async () => null }), null);
});

test('earnings yield against the 10-year, in plain words', () => {
  const r = { tenYear: 4.2, fed: 3.6, asOf: '2026-12-09' };
  assert.match(R.rateCompare(40, r).text, /2\.5%\) is below the 10-year Treasury \(4\.2%\): the price counts on profits growing/);
  assert.match(R.rateCompare(10, r).text, /10%\) is above/);
  assert.match(R.rateCompare(null, r).text, /No earnings/);
  assert.equal(R.rateCompare(20, null), null);
});

test('the card route adds them and the ticket shows them with a link to Rates vs stocks', () => {
  const s = fs.readFileSync(new URL('../src/market/stock.js', import.meta.url), 'utf8'), a = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(s, /RT\.rateCompare\(card\.pe, await RT\.latestRates\(\)/);
  assert.match(a, /class="pc-rates"[^\n]*esc\(c\.rates\.text\)[^\n]*#\/research\/rates/);
});
