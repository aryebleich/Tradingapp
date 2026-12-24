// ERR-01: crash and error reports from the Android app (src/core/clienterrors.js, POST /api/client-errors).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const C = await import('../src/core/clienterrors.js');
const { app } = await import('../server.js');
const { run } = await import('../src/core/db.js');
let server, base;
before(() => new Promise(r => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
after(() => server.close());
const client = () => {
  let cookie = '';
  return async (path, body, method) => {
    const r = await fetch(base + '/api' + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp', cookie }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    return { status: r.status, body: await r.json().catch(() => null) };
  };
};

test('nothing personal is kept: emails, numbers, tokens and link details are removed', () => {
  const s = C.scrub('Failed for jane.doe+x@example.com acct 123456789012 at https://app.example.com/api/x?token=abc#frag key=sk_live_123 ' + 'a'.repeat(40));
  assert.ok(!s.includes('jane'), s); assert.ok(s.includes('[email]'));
  assert.ok(!s.includes('123456789012')); assert.ok(!s.includes('?token')); assert.ok(!s.includes('sk_live_123')); assert.ok(s.includes('[token]'));
  assert.ok(C.isNoise('ResizeObserver loop limit exceeded')); assert.ok(C.isNoise('Script error.')); assert.ok(!C.isNoise('IllegalStateException: boom'));
  assert.equal(C.groupKey('android', 'Index 5 out of bounds'), C.groupKey('android', 'Index 7 out of bounds'));
});

test('a huge message costs nothing: it is cut before it is cleaned', () => {
  const t0 = performance.now(), big = 'a'.repeat(190_000);
  assert.ok(C.scrub(big).length <= 400); C.scrubStack(Array(12).fill(big).join('\n'));
  assert.ok(performance.now() - t0 < 500, 'took ' + Math.round(performance.now() - t0) + ' ms');
});

test('reports group by message, count members without keeping who they are, and drop unknown sources', async () => {
  await C.clearClientErrors();
  assert.equal(await C.noteClientError({ source: 'android', message: 'Index 5 out of bounds', fatal: true, version: '4.17.1' }, { user: 1 }), true);
  await C.noteClientError({ source: 'android', message: 'Index 9 out of bounds' }, { user: 2 });
  await C.noteClientError({ source: 'android', message: 'Index 9 out of bounds' }, { user: 2 });
  assert.equal(await C.noteClientError({ source: 'desktop', message: 'x' }), false);
  const [g] = await C.listClientErrors();
  assert.equal(g.count, 3); assert.equal(g.users, 2); assert.equal(g.fatal, true); assert.equal(g.userIds, undefined);
});

test('an error members keep hitting outlives a flood of made-up ones, and old kinds go after 30 days', async () => {
  await C.clearClientErrors();
  const t = Date.now(), day = 86400e3, words = n => [...String(n)].map(c => 'abcdefghij'[+c]).join('');
  await C.noteClientError({ source: 'web', message: 'TypeError: real' }, { now: t - 2 * day }); await C.noteClientError({ source: 'web', message: 'TypeError: real' }, { now: t - 2 * day });
  await C.noteClientError({ source: 'web', message: 'TypeError: ancient' }, { now: t - 31 * day });
  for (let i = 0; i < 130; i++) await C.noteClientError({ source: 'web', message: 'made up ' + words(i) }, { now: t });
  const list = await C.listClientErrors();
  assert.equal(list.length, 100); assert.ok(list.some(g => g.message === 'TypeError: real')); assert.ok(!list.some(g => g.message === 'TypeError: ancient'));
  await C.clearClientErrors();
});

test('reports sent at the same moment are all counted', async () => {
  await Promise.all(Array.from({ length: 20 }, (_, i) => C.noteClientError({ source: 'web', message: 'TypeError: together' }, { user: i % 4 })));
  const [g] = await C.listClientErrors(); assert.equal(g.count, 20); assert.equal(g.users, 4); await C.clearClientErrors();
});

test('the browser reports code mistakes once, with the page name but not the symbol, and nothing for server answers', async () => {
  const B = await import('../public/error-report.js');
  assert.equal(B.pageOf({ hash: '#/stock/AAPL?tab=news', pathname: '/app' }), '#/stock'); assert.equal(B.pageOf({ hash: '', pathname: '/about' }), '/about');
  assert.equal(B.browserOf('Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/141.0.0.0 Mobile Safari/537.36'), 'Chrome 141 on Android');
  assert.equal(B.browserOf('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Mobile/15E148 Safari/604.1'), 'Safari 19 on iOS');
  assert.equal(B.browserOf('Mozilla/5.0 (Windows NT 10.0) Chrome/141.0 Safari/537.36 Edg/141.0'), 'Edge 141 on Windows');
  assert.equal(B.shortStack('at f (https://x.example/app.js?v=ab12:10:5)'), 'at f (/app.js:10:5)');
  assert.equal(B.reportFor(Object.assign(new Error('Buying power is too low'), { status: 400 })), null);
  assert.equal(B.reportFor(new Error('Not confirmed.')), null); assert.equal(B.reportFor(new TypeError('Failed to fetch')), null);
  const on = {}, sent = [], win = { location: { hash: '#/stock/AAPL', pathname: '/app' }, navigator: { userAgent: '' }, document: { getElementById: () => ({ textContent: 'Brightolio 1.2' }) }, addEventListener: (k, f) => { on[k] = f; } };
  B.install(win, r => sent.push(r));
  const err = new TypeError('x is undefined'); on.error({ error: err }); on.error({ error: err }); on.unhandledrejection({ reason: err });
  assert.equal(sent.length, 1); assert.equal(sent[0].where, '#/stock'); assert.equal(sent[0].version, 'Brightolio 1.2'); assert.ok(!JSON.stringify(sent[0]).includes('AAPL'));
  for (let i = 0; i < 30; i++) on.error({ error: new TypeError('e' + i) });
  assert.equal(sent.length, 8, 'at most 8 from one visit');
});

test('the app can report without signing in; only admins read the list', async () => {
  const anon = client();
  assert.equal((await anon('/client-errors', { source: 'android', message: 'NullPointerException: on start', fatal: true })).body.kept, true);
  const owner = client(); await owner('/auth/register', { email: 'crash-owner@example.com', password: 'Str0ngPassword1' });
  await run("UPDATE users SET role = 'admin' WHERE email = 'crash-owner@example.com'");
  const member = client(); await member('/auth/register', { email: 'crash-member@example.com', password: 'Str0ngPassword1' });
  await run("UPDATE users SET role = 'user' WHERE email = 'crash-member@example.com'");
  assert.equal((await member('/admin/client-errors')).status, 403);
  const list = (await owner('/admin/client-errors')).body.errors;
  assert.ok(list.some(e => e.message === 'NullPointerException: on start' && e.fatal));
  assert.equal((await owner('/admin/client-errors', null, 'DELETE')).body.ok, true);
  assert.deepEqual((await owner('/admin/client-errors')).body.errors, []);
});
