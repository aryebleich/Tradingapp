// The header's P&L chip (owner request): today's and the total P&L of the account in view on every page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync('public/app.js', 'utf8');
const pnlTotals = new Function(app.match(/function pnlTotals\([\s\S]*?\n\}\n/)[0] + 'return pnlTotals;')();

test('totals: today with its percent of yesterday\'s value, and the total unrealized P&L against the cost', () => {
  const t = pnlTotals([{ dayPl: 100, pnl: 300, avgPrice: 10, qty: 100 }, { dayPl: -40, pnl: -50, avgPrice: 50, qty: 10 }], 10060);
  assert.equal(t.today, 60); assert.ok(Math.abs(t.todayPct - 0.6) < 1e-9, 'of yesterday\'s 10,000');
  assert.equal(t.total, 250); assert.ok(Math.abs(t.totalPct - 250 / 1500 * 100) < 1e-9);
  assert.equal(pnlTotals([{ dayPl: null, pnl: 5, avgPrice: 1, qty: 1 }], 100).today, null, 'no day figure without market data');
});

test('the chip is in the header, refreshed on page changes and every minute, light on the server', () => {
  assert.match(fs.readFileSync('public/app.html', 'utf8'), /<a id="topPnl" class="toppnl" href="#\/positions" hidden data-no-fig aria-live="polite"/, "live, so not a figure on every page");
  assert.match(app, /updateBadge\(\); refreshTopPnl\(\);/);
  assert.match(app, /setInterval\(\(\) => \{ if \(document\.visibilityState === 'visible'\) refreshTopPnl\(true\); \}, 60e3\);/);
  assert.match(app, /api\('\/account\?light=1&account='/);
  assert.match(fs.readFileSync('server.js', 'utf8'), /history: req\.query\.light \? \[\] :/);
});
