// AITOOLS-05 (registry A-17): "Your holdings today" on #/brief.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const M = await import('../src/wealth/mybrief.js');
const sectorOf = s => ({ AAPL: 'Technology', JPM: 'Financials', MSFT: 'Technology' })[s] || 'Other';

test('holdings and watchlist, each with today\'s move, weight and sector', () => {
  const b = M.buildMyBrief({ positions: [{ symbol: 'AAPL', value: 7500 }, { symbol: 'JPM', value: 2500 }, { symbol: 'BTC/USD', value: 900 }, { symbol: 'OLD', value: 0 }], watch: ['MSFT', 'AAPL'],
    snaps: { AAPL: { price: 190.123, changePct: 1.234 }, JPM: { price: 200, changePct: -2.5 }, MSFT: { price: 400, changePct: 0.2 }, XLK: { changePct: 0.8 }, XLF: { changePct: -1.1 } }, sectorOf });
  assert.deepEqual(b.rows.map(r => [r.symbol, r.held, r.weightPct, r.changePct, r.sector]), [['AAPL', true, 75, 1.23, 'Technology'], ['JPM', true, 25, -2.5, 'Financials'], ['MSFT', false, null, 0.2, 'Technology']]);
  assert.deepEqual(b.sectors, [{ name: 'Technology', fund: 'XLK', changePct: 0.8 }, { name: 'Financials', fund: 'XLF', changePct: -1.1 }], 'sectors of held names only');
  assert.match(b.lines[0], /^Biggest moves today: JPM -2\.5%, AAPL \+1\.23%, MSFT \+0\.2%\.$/);
  assert.equal(b.held, 2, 'crypto and empty positions are left out');
});

test('earnings for these names only, sorted; headlines deduplicated, newest first, at most 12', () => {
  const earnings = [{ symbol: 'JPM', date: '2026-12-11', when: 'before the open' }, { symbol: 'AAPL', date: '2026-12-09' }, { symbol: 'TSLA', date: '2026-12-08' }];
  const news = [
    { headline: 'Old AAPL story', source: 'Wire', url: 'https://x/1', symbols: ['AAPL'], created_at: '2026-12-07T10:00:00Z' },
    { headline: 'New AAPL story', source: 'Wire', url: 'https://x/2', symbols: ['AAPL', 'MSFT'], created_at: '2026-12-07T15:00:00Z' },
    { headline: 'New AAPL story', source: 'Other', url: 'https://x/3', symbols: ['AAPL'], created_at: '2026-12-07T14:00:00Z' },
    { headline: 'TSLA story', source: 'Wire', url: 'https://x/4', symbols: ['TSLA'], created_at: '2026-12-07T16:00:00Z' },
  ];
  const b = M.buildMyBrief({ positions: [{ symbol: 'AAPL', value: 1 }, { symbol: 'JPM', value: 1 }], earnings, news, sectorOf });
  assert.deepEqual(b.earnings.map(e => [e.symbol, e.date]), [['AAPL', '2026-12-09'], ['JPM', '2026-12-11']]);
  assert.deepEqual(b.headlines.map(h => h.title), ['New AAPL story', 'Old AAPL story']);
  assert.match(b.lines.join(' '), /Earnings in the next 7 days: AAPL on 2026-12-09, JPM on 2026-12-11 \(before the open\)\./);
  const many = Array.from({ length: 20 }, (_, i) => ({ headline: 'h' + i, symbols: ['AAPL'], created_at: String(i) }));
  assert.equal(M.buildMyBrief({ positions: [{ symbol: 'AAPL', value: 1 }], news: many }).headlines.length, 12);
});

test('nothing held and no watchlist: empty, nothing invented; the note says it is not advice', () => {
  const b = M.buildMyBrief({});
  assert.equal(b.empty, true); assert.deepEqual(b.rows, []); assert.deepEqual(b.lines, []);
  assert.match(M.NOTE, /Not advice/);
});

test('the route is mounted, rate-limited, and the card is on #/brief with or without the add-on', () => {
  assert.match(fs.readFileSync('server.js', 'utf8'), /api\.use\('\/mybrief', myBriefRouter\)/);
  const src = fs.readFileSync('src/wealth/mybrief.js', 'utf8');
  assert.match(src, /r\.use\(requireUser\)/); assert.match(src, /rateLimit\('mybrief:' \+ req\.user\.id, 60, 3600e3\)/);
  const pg = fs.readFileSync('public/pages/addons.js', 'utf8');
  assert.match(pg, /view\.innerHTML = o; myBriefCard\(view\); return;/); assert.match(pg, /H\.\$\('#mail', view\)\.onchange[^\n]*\n {2}myBriefCard\(view\);/);
  assert.match(pg, /H\.safeUrl\(n\.url\)/);
});
