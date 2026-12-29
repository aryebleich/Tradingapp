// Positions grouped by strategy (POS-03): grouping, the section totals matching the combined view,
// Unassigned, the strategy that opened a position, moving a position (kept and audited), and the
// view setting kept for each member.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { groupByStrategy, combined, UNASSIGNED, cleanPrefs, PREF_DEFAULTS } from '../public/pages/posgroup.js';
import { keyOf, openingFill, assignments, move, catalogue, prefsFor } from '../src/trading/posstrategy.js';
import { setSetting } from '../src/core/settings.js';
import { run, one, all } from '../src/core/db.js';

const rows = [
  { symbol: 'AAPL', value: 1000.10, day: 5.01, pl: 50.05 },
  { symbol: 'MSFT', value: 2000.20, day: -3.3, pl: -10.1 },
  { symbol: 'SPY', value: 500.33, day: null, pl: 0.07 },
  { symbol: 'NVDA', value: 333.33, day: 1.11, pl: 33.33 },
  { symbol: 'TSLA', value: 0.01, day: 0.01, pl: 0.01 },
];
const assign = { AAPL: { key: 'strategy:1' }, MSFT: { key: 'strategy:1' }, NVDA: { key: 'rule:4' }, TSLA: { key: 'strategy:99' } };
const names = { 'strategy:1': 'Momentum', 'rule:4': 'Stop rule' };

test('grouping: one section per strategy, largest first, positions with no strategy under Unassigned (last)', () => {
  const g = groupByStrategy(rows, assign, names);
  assert.deepEqual(g.map(s => s.name), ['Momentum', 'Stop rule', 'Strategy no longer found', UNASSIGNED]);
  assert.deepEqual(g[0].rows.map(r => r.symbol), ['AAPL', 'MSFT']);
  assert.deepEqual(g.at(-1).rows.map(r => r.symbol), ['SPY']);
  assert.equal(g.at(-1).key, '');
  assert.equal(g[0].count, 2);
  // A position belongs to one section only.
  assert.equal(g.reduce((n, s) => n + s.count, 0), rows.length);
  assert.equal(new Set(g.flatMap(s => s.rows.map(r => r.symbol))).size, rows.length);
});

test('the section totals add up exactly to the combined view (value, day change and P&L)', () => {
  const g = groupByStrategy(rows, assign, names), c = combined(rows);
  const sum = k => g.reduce((a, s) => a + Math.round((s[k] || 0) * 100), 0) / 100;
  assert.equal(sum('value'), c.value); assert.equal(sum('day'), c.day); assert.equal(sum('pl'), c.pl);
  assert.equal(c.value, 3833.97);
  assert.equal(g[0].value, 3000.3); assert.equal(g[0].day, 1.71);
  // A section with no day change known shows none, rather than zero.
  assert.equal(g.at(-1).day, null);
  // Everything unassigned: one section equal to the whole.
  const u = groupByStrategy(rows, {}, {});
  assert.equal(u.length, 1); assert.equal(u[0].name, UNASSIGNED); assert.equal(u[0].value, c.value);
  assert.deepEqual(groupByStrategy([], assign, names), []);
});

test('the strategy that opened a position: the order source after the last time it was flat', () => {
  assert.equal(keyOf('strategy:12:stop'), 'strategy:12'); assert.equal(keyOf('rule:3'), 'rule:3'); assert.equal(keyOf('livepair:7'), 'livepair:7');
  assert.equal(keyOf('ai-live'), 'ai'); assert.equal(keyOf('drip'), 'drip');
  for (const s of ['manual', 'alpaca', 'equalize', 'spread', '', null, 'paper-limit']) assert.equal(keyOf(s), '', String(s));
  const f = (side, qty, source, at) => ({ side, qty, source, at });
  assert.equal(openingFill([f('buy', 10, 'rule:1', 1), f('buy', 5, 'manual', 2)]).source, 'rule:1');
  assert.equal(openingFill([f('buy', 10, 'rule:1', 1), f('sell', 10, 'manual', 2), f('buy', 3, 'strategy:2', 3)]).source, 'strategy:2');
  assert.equal(openingFill([f('buy', 10, 'rule:1', 1), f('sell', 10, 'manual', 2)]), null);
  // Flipping from long to short starts a new position.
  assert.equal(openingFill([f('buy', 10, 'rule:1', 1), f('sell', 15, 'basket:4', 2)]).source, 'basket:4');
});

test('moving a position between strategies: kept, audited, checked, and dropped when the position opens again', async () => {
  const uid = Number((await run('INSERT INTO users (email, pass_hash, created_at) VALUES (?, ?, ?)', 'pg@example.com', 'x', Date.now())).lastInsertRowid);
  const s1 = Number((await run("INSERT INTO user_strategies (user_id, name, spec, account, created_at) VALUES (?, 'Momentum', '{}', 'paper', ?)", uid, Date.now())).lastInsertRowid);
  const s2 = Number((await run("INSERT INTO user_strategies (user_id, name, spec, account, created_at) VALUES (?, 'Dividends', '{}', 'paper', ?)", uid, Date.now())).lastInsertRowid);
  const t0 = Date.now() - 60e3;
  await run("INSERT INTO fills (user_id, account, symbol, side, qty, price, source, at) VALUES (?, 'paper', 'AAPL', 'buy', 5, 100, ?, ?)", uid, `strategy:${s1}`, t0);
  await run("INSERT INTO fills (user_id, account, symbol, side, qty, price, source, at) VALUES (?, 'paper', 'MSFT', 'buy', 2, 300, 'manual', ?)", uid, t0);
  const cat = await catalogue(uid);
  assert.ok(cat.some(c => c.key === `strategy:${s1}` && c.name === 'Momentum'));
  let a = await assignments(uid, 'paper', ['AAPL', 'MSFT', 'NONE']);
  assert.deepEqual([a.AAPL.key, a.AAPL.by, a.MSFT.key, a.NONE.key], [`strategy:${s1}`, 'auto', '', '']);
  // Move AAPL to the other strategy, then MSFT from Unassigned into one.
  const r = await move(uid, { account: 'paper', symbol: 'aapl', key: `strategy:${s2}` }, '127.0.0.1');
  assert.deepEqual([r.symbol, r.key, r.from], ['AAPL', `strategy:${s2}`, `strategy:${s1}`]);
  await move(uid, { account: 'paper', symbol: 'MSFT', key: `strategy:${s1}` });
  a = await assignments(uid, 'paper', ['AAPL', 'MSFT']);
  assert.deepEqual([a.AAPL.key, a.AAPL.by, a.MSFT.key], [`strategy:${s2}`, 'you', `strategy:${s1}`]);
  const log = await all("SELECT detail FROM audit_log WHERE user_id = ? AND event = 'position.strategy' ORDER BY id", uid);
  assert.equal(log.length, 2);
  assert.deepEqual(JSON.parse(log[0].detail), { account: 'paper', symbol: 'AAPL', from: `strategy:${s1}`, fromName: 'Momentum', to: `strategy:${s2}`, toName: 'Dividends' });
  assert.equal(JSON.parse(log[1].detail).fromName, 'Unassigned');
  // Back to Unassigned.
  await move(uid, { account: 'paper', symbol: 'MSFT', key: '' });
  assert.equal((await assignments(uid, 'paper', ['MSFT'])).MSFT.key, '');
  // Only the member's own strategies, a known account and a real symbol.
  await assert.rejects(move(uid, { account: 'paper', symbol: 'AAPL', key: 'strategy:999999' }), /your strategies/);
  await assert.rejects(move(uid, { account: '../x', symbol: 'AAPL', key: '' }), /account/);
  await assert.rejects(move(uid, { account: 'paper', symbol: '<x>', key: '' }), /position/);
  // Closed and opened again later: the move no longer applies; the new opening order decides.
  const later = Date.now() + 60e3;
  await run("INSERT INTO fills (user_id, account, symbol, side, qty, price, source, at) VALUES (?, 'paper', 'AAPL', 'sell', 5, 110, 'manual', ?)", uid, later);
  await run("INSERT INTO fills (user_id, account, symbol, side, qty, price, source, at) VALUES (?, 'paper', 'AAPL', 'buy', 1, 111, 'rule:5', ?)", uid, later + 1);
  a = await assignments(uid, 'paper', ['AAPL']);
  assert.deepEqual([a.AAPL.key, a.AAPL.by], ['rule:5', 'auto']);
  assert.ok(await one('SELECT 1 FROM position_strategy WHERE user_id = ?', uid));
});

test('wiring: the gear, the grouped view, the detail view and the routes', () => {
  const page = fs.readFileSync('public/pages/trading.js', 'utf8');
  for (const f of ['public/pages/trading.js', 'public/pages/simple.js']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.match(src, /gearHtml/, f); assert.match(src, /detailBtn\(H, p\.symbol\)/, f); assert.match(src, /mountWithStrategies\(/, f);
  }
  assert.ok(page.length);
  assert.match(fs.readFileSync('server.js', 'utf8'), /api\.use\('\/posstrategy'/);
  const pg = fs.readFileSync('public/pages/posgroup.js', 'utf8');
  assert.match(pg, /<details class="pg-sec"/); assert.match(pg, /\/posstrategy\/move/); assert.match(pg, /id="posGear"/); assert.match(pg, /\/posstrategy\/prefs/);
  assert.match(fs.readFileSync('src/trading/posstrategy.js', 'utf8'), /setSetting\(req\.user\.id, 'posPrefs'/);
  assert.match(fs.readFileSync('public/theme.css', 'utf8'), /@media \(max-width: 640px\) \{\n {2}\.pg-tot/);
});

test('the Positions settings: cleaned the same way on the page and the server, kept per member', async () => {
  assert.deepEqual(cleanPrefs({}), { ...PREF_DEFAULTS, cols: [...PREF_DEFAULTS.cols] });
  const p = cleanPrefs({ grouped: 1, cols: ['pl', 'qty', 'bogus', '<x>'], density: 'tiny', sub: 0, hideUnder: '12.345', sections: 'weird' });
  assert.deepEqual(p, { grouped: true, groupBy: 'strategy', cols: ['qty', 'pl'], density: 'comfortable', sub: false, hideUnder: 12.35, sections: 'remember', sort: 'last', pnl: 'both', start: 'one' });
  assert.deepEqual(cleanPrefs({ cols: [] }).cols, ['value']);
  assert.equal(cleanPrefs({ hideUnder: -5 }).hideUnder, 0); assert.equal(cleanPrefs({ hideUnder: 1e12 }).hideUnder, 1e6);
  assert.equal(cleanPrefs({ density: 'compact', sections: 'closed' }).density, 'compact');
  const uid = Number((await run('INSERT INTO users (email, pass_hash, created_at) VALUES (?, ?, ?)', 'pgprefs@example.com', 'x', Date.now())).lastInsertRowid);
  assert.equal((await prefsFor(uid)).grouped, false);
  await setSetting(uid, 'posGroup', true); // the earlier one-switch setting still counts
  assert.equal((await prefsFor(uid)).grouped, true);
  await setSetting(uid, 'posPrefs', cleanPrefs({ grouped: false, cols: ['value'], density: 'compact' }));
  assert.deepEqual([(await prefsFor(uid)).grouped, (await prefsFor(uid)).density, (await prefsFor(uid)).cols], [false, 'compact', ['value']]);
  const box = fs.readFileSync('public/pages/posbox.js', 'utf8');
  assert.match(box, /pr\.hideUnder > 0/); assert.match(box, /pb-compact/); assert.match(box, /still in the totals/);
  assert.match(fs.readFileSync('src/trading/posstrategy.js', 'utf8'), /r\.post\('\/prefs'/);
});

test('POS-05: the P/E in Details and as a column: price over annual earnings per share; a loss or a fund has none', async () => {
  const { peOf, addPe, PREF_COLS } = await import('../public/pages/posgroup.js');
  assert.deepEqual(peOf(200, { kind: 'stock', eps: 8 }), { pe: 25, note: '' });
  assert.deepEqual(peOf(200, { kind: 'stock', eps: -1 }), { pe: null, note: 'loss' });
  assert.deepEqual(peOf(400, { kind: 'etf' }), { pe: null, note: 'fund' });
  assert.deepEqual(peOf(10, null), { pe: null, note: '-' });
  const rows = addPe([{ symbol: 'AAA', price: 30 }, { symbol: 'SPY', price: 500 }, { symbol: 'ZZZ', price: 5 }], { eps: { AAA: { kind: 'stock', eps: 2.5 }, SPY: { kind: 'etf' } } });
  assert.deepEqual(rows.map(r => [r.pe, r.peNote]), [[12, ''], [null, 'fund'], [null, '-']]);
  // A column to choose in the settings, off by default so the list stays as it was.
  assert.ok(PREF_COLS.some(c => c[0] === 'pe')); assert.equal(PREF_DEFAULTS.cols.includes('pe'), false);
  assert.deepEqual(cleanPrefs({ cols: ['pe', 'value'] }).cols, ['value', 'pe']);
});
