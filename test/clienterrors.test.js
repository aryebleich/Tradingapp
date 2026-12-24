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
  assert.equal(C.noteClientError({ source: 'android', message: 'Index 5 out of bounds', fatal: true, version: '4.17.1' }, { user: 1 }), true);
  C.noteClientError({ source: 'android', message: 'Index 9 out of bounds' }, { user: 2 });
  C.noteClientError({ source: 'android', message: 'Index 9 out of bounds' }, { user: 2 });
  assert.equal(C.noteClientError({ source: 'desktop', message: 'x' }), false);
  const [g] = C.listClientErrors();
  assert.equal(g.count, 3); assert.equal(g.users, 2); assert.equal(g.fatal, true); assert.equal(g.userIds, undefined);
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
