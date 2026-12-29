// CHART-01 (registry T-04, T-05): linked chart panes and drawings saved to the account.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const CS = await import('../public/chartsync.js');

test('drawings: only known shapes with real points are kept, at most 200', () => {
  const t = 1.7e12;
  const out = CS.cleanDrawings([
    { type: 'trend', a: { t, p: 10 }, b: { t: t + 864e5, p: 12 }, extra: '<script>' },
    { type: 'hline', a: { t, p: '101.5' }, b: { t: 'x', p: 1 } },
    { type: 'fib', a: { t, p: 1 } }, // no second point
    { type: 'svg', a: { t, p: 1 }, b: { t, p: 2 } },
    { type: 'rect', a: { t: -5, p: 1 }, b: { t, p: 2 } },
    { type: 'rect', a: { t, p: Infinity }, b: { t, p: 2 } },
    null, 'x',
  ]);
  assert.deepEqual(out, [{ type: 'trend', a: { t, p: 10 }, b: { t: t + 864e5, p: 12 } }, { type: 'hline', a: { t, p: 101.5 } }]);
  assert.deepEqual(CS.cleanDrawings('nope'), []);
  assert.equal(CS.cleanDrawings(Array.from({ length: 300 }, () => ({ type: 'hline', a: { t, p: 1 } }))).length, CS.MAX_DRAWINGS);
});

test('symbols and timeframes are checked', () => {
  for (const s of ['AAPL', 'BRK.B', 'BTC/USD', 'SPY']) assert.ok(CS.symOk(s), s);
  for (const s of ['', 'aapl', '../etc', 'A'.repeat(16), 'X Y', '<b>']) assert.ok(!CS.symOk(s), s);
  assert.ok(CS.tfOk('1Day') && !CS.tfOk('1Year'));
});

test('linked timeframe sets every pane; unlinked, each pane keeps its own and the buttons set the active one', () => {
  const cfg = { tf: '1Day', layout: 2, symbols: ['SPY', 'QQQ'] };
  assert.deepEqual(CS.setTf(cfg, 1, '1Hour'), [0, 1]); assert.equal(CS.paneTf(cfg, 0), '1Hour');
  assert.deepEqual(CS.toggleLink(cfg, 'tf', 1), []); assert.equal(cfg.link.tf, false);
  assert.deepEqual(CS.setTf(cfg, 1, '5Min'), [1]);
  assert.equal(CS.paneTf(cfg, 0), '1Hour'); assert.equal(CS.paneTf(cfg, 1), '5Min');
  assert.deepEqual(CS.setTf(cfg, 0, 'bogus'), []);
  // Linking again: every pane takes the active pane's timeframe.
  assert.deepEqual(CS.toggleLink(cfg, 'tf', 1), [0, 1]); assert.equal(cfg.tf, '5Min'); assert.equal(CS.paneTf(cfg, 0), '5Min');
});

test('linked symbol: one symbol in every pane shown; unlinked, only the pane typed in', () => {
  const cfg = { tf: '1Day', layout: 4, symbols: ['SPY', 'QQQ', 'AAPL', 'BTC/USD'] };
  assert.deepEqual(CS.setSymbol(cfg, 2, 'MSFT'), [2]); assert.deepEqual(cfg.symbols, ['SPY', 'QQQ', 'MSFT', 'BTC/USD']);
  assert.deepEqual(CS.toggleLink(cfg, 'symbol', 1), [0, 1, 2, 3]); assert.deepEqual(cfg.symbols, ['QQQ', 'QQQ', 'QQQ', 'QQQ']);
  assert.deepEqual(CS.setSymbol(cfg, 0, 'NVDA'), [0, 1, 2, 3]);
  assert.deepEqual(CS.setSymbol(cfg, 0, 'bad sym'), []); assert.equal(cfg.symbols[0], 'NVDA');
  // A 2-chart layout leaves the hidden panes alone.
  const two = { tf: '1Day', layout: 2, symbols: ['A', 'B', 'C', 'D'], link: { symbol: true } };
  CS.setSymbol(two, 1, 'TSLA'); assert.deepEqual(two.symbols, ['TSLA', 'TSLA', 'C', 'D']);
  assert.deepEqual(CS.links({}), CS.LINK_DEFAULT);
});

test('the linked crosshair finds the bar that holds a time, across timeframes', () => {
  const D = 864e5, day = [0, 1, 2, 3].map(k => ({ t: 1e12 + k * D }));
  assert.equal(CS.barAt(day, 1e12 + 2 * D + 5 * 3600e3), 2, 'an hour inside day 3 is day 3');
  assert.equal(CS.barAt(day, 1e12), 0);
  assert.equal(CS.barAt(day, 1e12 - 1), -1, 'before the first bar');
  assert.equal(CS.barAt(day, 1e12 + 3.5 * D), 3);
  assert.equal(CS.barAt(day, 1e12 + 5 * D), -1, 'long after the last bar');
  assert.equal(CS.barAt([], 5), -1); assert.equal(CS.barAt(day, NaN), -1);
});

test('opening a chart: the account drawings win; drawings only on this device are sent up once', () => {
  const a = [{ type: 'hline', a: { t: 1e12, p: 5 } }], b = [{ type: 'hline', a: { t: 1e12, p: 9 } }];
  assert.deepEqual(CS.pickDrawings(a, b), { drawings: a, upload: false });
  assert.deepEqual(CS.pickDrawings([], b), { drawings: b, upload: true });
  assert.deepEqual(CS.pickDrawings(null, []), { drawings: [], upload: false });
});

test('the route: the user\'s own rows, checked input, a rate limit, mounted behind the API guards', () => {
  const src = fs.readFileSync('src/market/chartdrawings.js', 'utf8');
  assert.match(src, /r\.use\(requireUser\)/);
  assert.ok((src.match(/WHERE user_id = \?/g) || []).length >= 4, 'every query is scoped to the signed-in user');
  assert.match(src, /cleanDrawings\(/); assert.match(src, /symOk\(symbol\)/); assert.match(src, /tfOk\(tf\)/);
  assert.match(src, /rateLimit\('draw:' \+ req\.user\.id/);
  assert.match(src, /MAX_SETS/);
  const server = fs.readFileSync('server.js', 'utf8');
  assert.ok(server.indexOf("api.use('/chart/drawings', chartDrawingsRouter)") > server.indexOf('api.use(auth.csrfGuard)'), 'after the CSRF guard');
  assert.match(fs.readFileSync('src/core/db.js', 'utf8'), /chart_drawings \(user_id INTEGER NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/);
});

test('the chart page uses the links and saves drawings to the account', () => {
  const c = fs.readFileSync('public/chart.js', 'utf8');
  assert.match(c, /get tf\(\) \{ return CS\.paneTf\(this\.cfg, this\.i\); \}/);
  assert.match(c, /data-link="\$\{k\}"/); assert.match(c, /aria-pressed/);
  const st = fs.readFileSync('public/chart-store.js', 'utf8');
  assert.match(st, /this\.api\('\/chart\/drawings', \{ method: 'PUT', body: \{ symbol: this\.sym, tf: this\.tf, drawings: sent, base: this\.at \} \}/);
  assert.match(c, /storeOf\(sym, tf\)/); assert.doesNotMatch(c, /localStorage\.setItem\('qp_draw:/);
  assert.match(c, /CS\.barAt\(b, this\.ext\)/);
});

test('saved per user, symbol and timeframe; another user never sees them; an empty list removes the row', async () => {
  await import('../server.js'); // creates the tables
  const { one, run } = await import('../src/core/db.js');
  const DR = await import('../src/market/chartdrawings.js');
  const mk = async e => Number((await run('INSERT INTO users (email, pass_hash, created_at) VALUES (?, ?, ?)', e, 'x', Date.now())).lastInsertRowid);
  const u1 = await mk(`draw1-${Date.now()}@example.com`), u2 = await mk(`draw2-${Date.now()}@example.com`);
  const line = [{ type: 'trend', a: { t: 1e12, p: 1 }, b: { t: 1e12 + 864e5, p: 2 } }, { type: 'bogus' }];
  const saved = await DR.saveDrawings(u1, 'AAPL', '1Day', line);
  assert.equal(saved.drawings.length, 1, 'the bad shape is dropped before it is stored');
  assert.equal((await DR.getDrawings(u1, 'AAPL', '1Day')).drawings.length, 1);
  assert.equal((await DR.getDrawings(u1, 'AAPL', '1Hour')).drawings.length, 1, 'on every timeframe (CH-03)');
  await DR.saveDrawings(u1, 'AAPL', '1Day', [{ ...line[0], only: true }]);
  assert.equal((await DR.getDrawings(u1, 'AAPL', '1Hour')).drawings.length, 0, 'kept on one timeframe when the member asks');
  assert.equal((await DR.getDrawings(u2, 'AAPL', '1Day')).drawings.length, 0, 'never another user\'s');
  await DR.saveDrawings(u1, 'AAPL', '1Day', []);
  assert.equal(await one('SELECT 1 x FROM chart_drawings WHERE user_id = ?', u1), undefined);
  // The cap on charts with drawings.
  for (let k = 0; k < DR.MAX_SETS; k++) await run('INSERT INTO chart_drawings (user_id, symbol, tf, data, updated_at) VALUES (?,?,?,?,?)', u2, 'S' + k, '1Day', '[]', 1);
  await assert.rejects(DR.saveDrawings(u2, 'NEW', '1Day', line), e => e.status === 409);
  await DR.saveDrawings(u2, 'S1', '1Day', line); // an existing chart can still change
});

// ALERT-03: price alerts set from the chart and drawn on it.
test('chart alerts: side, filter, hit and rounding', () => {
  assert.equal(CS.alertOp(110, 100), 'above');
  assert.equal(CS.alertOp(90, 100), 'below');
  const list = [
    { id: 1, symbol: 'AAPL', kind: 'price', op: 'above', price: 200, active: 1 },
    { id: 2, symbol: 'AAPL', kind: 'pct_close', op: 'above', price: 3, active: 1 },
    { id: 3, symbol: 'AAPL', kind: null, op: 'below', price: 150, active: 1 },
    { id: 4, symbol: 'AAPL', kind: 'price', op: 'below', price: 140, active: 0 },
    { id: 5, symbol: 'MSFT', kind: 'price', op: 'above', price: 500, active: 1 }
  ];
  assert.deepEqual(CS.chartAlerts(list, 'AAPL'), [{ id: 1, op: 'above', price: 200 }, { id: 3, op: 'below', price: 150 }]);
  assert.deepEqual(CS.chartAlerts(null, 'AAPL'), []);
  const Y = p => 1000 - p * 2; // 200 → 600, 150 → 700
  assert.equal(CS.nearAlert(CS.chartAlerts(list, 'AAPL'), 605, Y).id, 1);
  assert.equal(CS.nearAlert(CS.chartAlerts(list, 'AAPL'), 650, Y), null);
  assert.equal(CS.alertPrice(123.4567), 123.46);
  assert.equal(CS.alertPrice(0.0123456), 0.01235);
});

test('chart: the alert tool, right-click and long-press are wired', () => {
  const src = fs.readFileSync(new URL('../public/chart.js', import.meta.url), 'utf8');
  for (const s of ["data-tool=\"${k}\"", "['alert', '<path", "addEventListener('contextmenu'", 'this.loadAlerts()', "H.api('/alerts', { method: 'POST'", 'drawAlert(g, G, a)']) assert.ok(src.includes(s), s);
});
