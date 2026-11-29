// FIX-04: the market overview on #/trade shows each symbol once (watchlist tiles have no separate name).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('a market tile shows the symbol once when there is no separate name', () => {
  const s = fs.readFileSync('public/pages/trading.js', 'utf8');
  const m = s.match(/const tileName = r => (\(.*\));\n/);
  assert.ok(m, 'one function names the tiles');
  const H = { esc: x => String(x) };
  const tileName = new Function('H', 'return r => ' + m[1])(H);
  const count = (html, sym) => html.split(sym).length - 1;
  assert.equal(count(tileName({ symbol: 'AAPL' }), 'AAPL'), 1, 'watchlist tile: no name');
  assert.equal(count(tileName({ symbol: 'SPY', name: 'SPY' }), 'SPY'), 1, 'name equal to the symbol');
  assert.match(tileName({ symbol: 'SPY', name: 'S&P 500' }), /S&P 500 <b[^>]*>SPY<\/b>/, 'a real name keeps the symbol beside it');
  assert.doesNotMatch(s, /H\.esc\(r\.name \|\| r\.symbol\)\} <b class="mu" data-no-tr>\$\{H\.esc\(r\.symbol\)\}/);
});
