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
  assert.match(fs.readFileSync('public/app.html', 'utf8'), /<button type="button" id="topPnl" class="toppnl" hidden data-no-fig aria-live="polite" aria-haspopup="menu"/, "live, so not a figure on every page; a button with its menu");
  assert.match(app, /updateBadge\(\); refreshTopPnl\(\);/);
  assert.match(app, /setInterval\(\(\) => \{ if \(document\.visibilityState === 'visible'\) refreshTopPnl\(true\); \}, 60e3\);/);
  assert.match(app, /api\('\/account\?light=1&account='/);
  assert.match(fs.readFileSync('server.js', 'utf8'), /history: req\.query\.light \? \[\] :/);
});

// The owner's request: the header shows the total value (holdings plus cash) of what the member chose, with today's change.
const hdrFigure = new Function('pnlTotals', app.match(/function hdrFigure\([\s\S]*?\n\}\n/)[0] + 'return hdrFigure;')(pnlTotals);

test('the header figure: total value and today for the account in view, all accounts or a group', () => {
  const v = hdrFigure('view', { equity: 10500, lastEquity: 10000, positions: [] }, 'Alpaca');
  assert.deepEqual(v, { label: 'Alpaca', value: 10500, today: 500, todayPct: 5 }, 'value includes cash; today against yesterday');
  const paper = hdrFigure('view', { equity: 100000, positions: [{ dayPl: 200, pnl: 0, avgPrice: 10, qty: 10 }] }, 'Paper account');
  assert.equal(paper.value, 100000); assert.equal(paper.today, 200, "without yesterday's value: the holdings' change");
  const cashOnly = hdrFigure('view', { equity: 5000, positions: [] }, 'Paper account');
  assert.equal(cashOnly.value, 5000, 'shown with cash only'); assert.equal(cashOnly.today, null);
  const all = hdrFigure('all', { totals: { equity: 20200, dayPl: 200 } }, 'All accounts');
  assert.equal(all.value, 20200); assert.ok(Math.abs(all.todayPct - 1) < 1e-9);
});

test('the menu offers the account in view, all accounts and each group, kept on the device', () => {
  assert.match(app, /opt\('view', 'The account in view'/); assert.match(app, /opt\('all', 'All accounts'/);
  assert.match(app, /\(hdrGroups \|\| \[\]\)\.map\(g => opt\('g:' \+ g\.id, g\.name/);
  assert.match(app, /localStorage\.setItem\('qp_hdr_scope', x\.dataset\.scope\)/);
  assert.match(app, /api\('\/combined\?view=' \+ encodeURIComponent\(scope\) \+ '&history=0'\)/);
});
