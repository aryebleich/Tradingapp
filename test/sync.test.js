// PRO-09: watchlists with folders, columns, flags and notes (A-08), Home layouts (MB-07), and changes that reach the
// member's other screens with a way back (A-10).
import test from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import * as W from '../public/watch-core.js';
import * as HC from '../public/home-core.js';
import { topicOf, deviceOf } from '../src/core/sync.js';
const srv = await serve();
test.after(() => srv.close());
/** One browser window of a signed-in member: the same session, its own screen id. */
const screens = async (email, ids) => {
  let cookie = ''; const call = id => async (p, body, method, more = {}) => { const r = await fetch(srv.base + '/api' + p, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp', 'X-BO-Screen': id, 'User-Agent': id.startsWith('phone') ? 'Mozilla/5.0 (iPhone) Safari/604.1' : 'Mozilla/5.0 (Windows NT 10.0) Chrome/140', cookie, ...more }, body: body ? JSON.stringify(body) : undefined }); const c = r.headers.getSetCookie?.() || []; if (c.length) cookie = c.map(x => x.split(';')[0]).join('; '); return { status: r.status, body: await r.json().catch(() => null), sync: r.headers.get('x-bo-sync') }; };
  const s = ids.map(call); assert.equal((await s[0]('/auth/register', { email, password: 'Str0ngPassword1', agree: true })).status, 200); return [...s, () => cookie];
};

test('a watchlist keeps its folder, columns, sorting, flags and notes', async () => {
  const [c] = await screens('sync1@example.com', ['desk0001']), w = (await c('/watchlists', { name: 'Tech', symbols: ['AAPL', 'MSFT', 'NVDA'], folder: 'Ideas' })).body;
  assert.equal(w.folder, 'Ideas'); assert.deepEqual(w.cols, W.DEFAULT_COLS);
  let r = (await c('/watchlists/' + w.id, { cols: ['px', 'rsi', 'nonsense', 'earn'], sort: { k: 'rsi', dir: 'up' }, order: ['NVDA', 'ZZZZ'], flags: { NVDA: 2, TSLA: 1 }, notes: { MSFT: ' Wait for the report ' } }, 'PATCH')).body;
  assert.deepEqual([r.cols, r.sort, r.assets.map(a => a.symbol), r.flags, r.notes], [['px', 'rsi', 'earn'], { k: 'rsi', dir: 'up' }, ['NVDA', 'AAPL', 'MSFT'], { NVDA: 2 }, { MSFT: 'Wait for the report' }]);
  r = (await c('/watchlists/' + w.id, { flags: { AAPL: 3 }, sort: null }, 'PATCH')).body; assert.deepEqual([r.flags, r.sort], [{ NVDA: 2, AAPL: 3 }, null], 'flags are merged');
  await c(`/watchlists/${w.id}/assets/NVDA`, null, 'DELETE'); r = (await c('/watchlists/' + w.id)).body; assert.deepEqual(r.flags, { AAPL: 3 }, 'the flag goes with the symbol');
  r = (await c(`/watchlists/${w.id}/assets`, { symbol: 'NVDA', at: 0, flag: 2 })).body; assert.deepEqual([r.assets[0].symbol, r.flags.NVDA], ['NVDA', 2], 'Undo puts it back where it was');
  const f = await c(`/watchlists/${w.id}/figures?cols=rsi,sma50`); assert.equal(f.status, 200); assert.ok(f.body.rows && 'sample' in f.body);
  assert.equal((await c('/watchlists/folder', { from: 'Ideas', to: 'Long ideas' }, 'PUT')).status, 200); assert.equal((await c('/watchlists/' + w.id)).body.folder, 'Long ideas');
  assert.equal((await c('/watchlists/folder', { from: 'Nope', to: 'x' }, 'PUT')).status, 404);
  const b = (await c('/watchlists', { name: 'Banks' })).body; await c('/watchlists/order', { ids: [b.id] }, 'PUT'); assert.deepEqual((await c('/watchlists')).body.map(x => x.name), ['My watchlist', 'Banks', 'Tech']);
  assert.deepEqual((await c('/watchlists/main', { cols: ['px'], notes: { AAPL: 'Core' } }, 'PATCH')).body.notes, { AAPL: 'Core' }); assert.equal((await c('/watchlists')).body[0].cols[0], 'px');
});

test('two quick changes never undo each other', async () => {
  const [c] = await screens('sync2@example.com', ['desk0002']), names = ['TSLA', 'AMD', 'INTC', 'QQQ', 'SPY', 'DIA'];
  await Promise.all(names.map(symbol => c('/watchlists/main/assets', { symbol }))); assert.deepEqual((await c('/watchlists/main')).body.assets.map(a => a.symbol).sort(), ['AAPL', 'MSFT', 'NVDA', ...names].sort());
});

test('another screen hears about a change, and only what changed', async () => {
  const [a, b, cookie] = await screens('sync3@example.com', ['desk0003', 'phone003']), other = await screens('sync4@example.com', ['desk0004']);
  assert.equal((await fetch(srv.base + '/api/sync/stream')).status, 401, 'signed out');
  const got = [], ctl = new AbortController(), read = async id => { const r = await fetch(`${srv.base}/api/sync/stream?screen=${id}`, { headers: { cookie: cookie(), 'X-Requested-With': 'qp' }, signal: ctl.signal }); (async () => { try { for await (const x of r.body) for (const m of Buffer.from(x).toString().matchAll(/event: changed\ndata: (.+)\n/g)) got.push([id, JSON.parse(m[1])]); } catch { /* closed below */ } })(); };
  await read('desk0003'); await read('phone003');
  const saved = await b('/watchlists/main/assets', { symbol: 'TSLA' }); assert.match(saved.sync, /^watchlists \d+$/); await other[0]('/watchlists/main/assets', { symbol: 'AMD' }); await b('/watchlists/main/assets', { symbol: '<b>' });
  await new Promise(r => setTimeout(r, 200)); ctl.abort();
  assert.deepEqual(got.map(([id, m]) => [id, m.topic, m.device]), [['desk0003', 'watchlists', 'Safari on iPhone']], 'not the screen that changed it, not another member, not a refused change');
  assert.ok(!JSON.stringify(got).includes('TSLA'), 'nothing of the content is on the stream');
  assert.equal((await a('/sync/state')).body.marks.watchlists, +saved.sync.split(' ')[1]);
});

test('the latest change wins and the replaced one can be brought back', async () => {
  const [a, b] = await screens('sync5@example.com', ['desk0005', 'phone005']), other = await screens('sync6@example.com', ['desk0006']), put = (c, name, base) => c('/prefs/boards', { value: { boards: [{ id: 'b1', name, panels: [] }] }, base }, 'PUT');
  await put(a, 'First', 0); const at = (await a('/prefs/boards')).body.at; assert.ok(at > 0); assert.equal((await put(b, 'Phone', at)).body.replaced, undefined, 'the phone had seen the latest one');
  const r = (await put(a, 'Desk', at)).body; assert.equal(r.value.boards[0].name, 'Desk', 'the latest change wins'); assert.equal(r.replaced.device, 'Safari on iPhone');
  assert.equal((await other[0]('/sync/restore/' + r.replaced.id, {})).status, 404, "another member's version is not found");
  assert.equal((await a('/sync/restore/' + r.replaced.id, {})).status, 200); assert.equal((await a('/prefs/boards')).body.value.boards[0].name, 'Phone');
  const h = (await a('/sync/history')).body.versions; assert.equal(h[0].name, 'Workspace boards'); assert.equal(h[0].size, '1 board'); assert.equal((await a('/sync/restore/' + h[0].id, {})).status, 200); assert.equal((await a('/prefs/boards')).body.value.boards[0].name, 'Desk', 'bringing back can be undone');
  for (let i = 0; i < 24; i++) await put(i % 2 ? a : b, 'N' + i, 0); assert.ok((await a('/sync/history')).body.versions.length <= 10, 'ten versions are kept');
});

test('Home layouts: known cards only, new cards come hidden, nothing changes without a layout', async () => {
  assert.equal(HC.current(HC.cleanHome(null)), null); const m = HC.fromTemplate('morning'); assert.deepEqual(HC.shown(m).slice(0, 4), ['kpis', 'movers', 'watch', 'news']);
  assert.deepEqual(HC.shown(HC.fromTemplate('standard')), HC.ALL.filter(c => !HC.EXTRA.includes(c)));
  const old = HC.cleanLayout({ name: 'Old', order: ['ticket', 'evil', 'kpis'], hide: [] }); assert.equal(old.order[0] === 'ticket' || old.order.includes('ticket'), true); assert.ok(HC.EXTRA.every(c => old.hide.includes(c))); assert.ok(!old.order.includes('evil')); assert.equal(old.order.length, HC.ALL.length);
  const [c] = await screens('sync7@example.com', ['desk0007']); const v = (await c('/prefs/home', { value: { on: 'x', layouts: [{ id: 'l1', name: '<i>Day</i>', order: ['ticket'], fold: ['kpis', 'zz'] }] } }, 'PUT')).body.value; assert.deepEqual([v.on, v.layouts[0].fold], ['l1', ['kpis']]);
});

test('small rules: sorting, topics, device names, swipes', () => {
  const val = (s, k) => ({ A: { rsi: 30 }, B: { rsi: null }, C: { rsi: 70 } })[s][k]; assert.deepEqual(W.sorted(['A', 'B', 'C'], { k: 'rsi', dir: 'down' }, val), ['C', 'A', 'B']); assert.deepEqual(W.sorted(['A', 'B', 'C'], { k: 'rsi', dir: 'up' }, val), ['A', 'C', 'B'], 'no value is always last');
  assert.deepEqual(W.byFolder([{ id: 1 }, { id: 2, folder: 'X' }, { id: 3 }]).map(([f, l]) => [f, l.length]), [['', 2], ['X', 1]]); assert.equal(W.cleanSort({ k: 'spark' }), null); assert.ok(W.colOk('rsi') && !W.colOk('price') && !W.colOk('__proto__'));
  assert.equal(topicOf('/api/scanners/market/saved/4').topic, 'scans'); assert.equal(topicOf('/api/prefs/display'), null); assert.equal(topicOf('/api/orders'), null); assert.equal(deviceOf('BrightolioAndroid/1 Android'), 'The app on Android');
  assert.equal(W.pull({ x0: 200, y0: 0, x1: 195, y1: 0 }, 360), null); assert.deepEqual(W.pull({ x0: 100, y0: 0, x1: 220, y1: 10 }, 360), { dx: 120, side: 'r', on: true }); assert.equal(W.pull({ x0: 100, y0: 0, x1: 130, y1: 60 }, 360), null, 'scrolling is not a swipe');
});
