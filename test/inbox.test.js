// INBOX-01: every message sent to a member's devices is kept in their in-app inbox, only for them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';

let srv, a, b, ua, ub;
before(async () => { srv = await serve(); a = srv.client(); b = srv.client(); ua = await a.signup('inbox-a@example.com'); ub = await b.signup('inbox-b@example.com'); });
after(() => srv?.close());

test('a push is saved even with no device; read, unread, filters and only the member\'s own', async () => {
  const W = await import('../src/messaging/webpush.js');
  assert.deepEqual(await W.pushToUser(ua.id, { title: 'Price alert', body: 'AAPL crossed $200', url: '/app#/chart?s=AAPL', kind: 'alerts' }), { sent: 0 });
  await W.pushToUser(ua.id, { title: 'Real-money order filled', body: 'BUY 1 VTI at Alpaca: filled.', url: '/app#/orders', kind: 'orders' });
  await W.pushToUser(ua.id, { body: 'Notifications work on this device.', save: false });
  await W.pushToUser(ua.id, { body: 'Bad link', url: 'https://evil.example/x' });
  await W.pushToUser(ub.id, { body: 'For b only' });

  let r = await a('/inbox');
  assert.equal(r.status, 200);
  assert.equal(r.body.unread, 3);
  assert.deepEqual(r.body.messages.map(m => m.body), ['Bad link', 'BUY 1 VTI at Alpaca: filled.', 'AAPL crossed $200']);
  assert.equal(r.body.messages[0].link, '#/dashboard', 'a link to another site is never kept');
  assert.equal(r.body.messages[2].link, '#/chart?s=AAPL');
  assert.deepEqual((await a('/inbox?kind=orders')).body.messages.map(m => m.kind), ['orders']);

  // b cannot read or mark a's messages.
  const aId = r.body.messages[1].id;
  assert.deepEqual((await b('/inbox')).body.messages.map(m => m.body), ['For b only']);
  assert.equal((await b('/inbox/read', { ids: [aId] })).body.unread, 1);
  assert.equal((await a('/inbox/count')).body.unread, 3);

  assert.equal((await a('/inbox/read', { ids: [aId, 'x', -1] })).body.unread, 2);
  assert.deepEqual((await a('/inbox?unread=1')).body.messages.map(m => m.id).includes(aId), false);
  assert.equal((await a('/inbox/read', { all: true })).body.unread, 0);
  assert.equal((await srv.client()('/inbox')).status, 401, 'signed out: nothing');
});

test('INBOX-02: account notices, muting a kind, and order receipts that can never be muted', async () => {
  const c = srv.client(), u = await c.signup('inbox-c@example.com'), I = await import('../src/messaging/inbox.js');
  assert.deepEqual((await c('/inbox/prefs')).body, { mute: [], mutable: ['alerts', 'reports', 'account'] });
  assert.deepEqual((await c('/inbox/prefs', { mute: ['reports', 'orders', 'nonsense', 'reports'] }, 'PUT')).body.mute, ['reports']);
  await I.saveMessage(u.id, { body: 'Weekly brief', kind: 'reports' });
  await I.saveMessage(u.id, { body: 'Trial ends soon', kind: 'account' });
  await I.saveMessage(u.id, { body: 'BUY 1 VTI: filled', kind: 'orders' });
  assert.deepEqual((await c('/inbox')).body.messages.map(m => `${m.kind}:${m.body}`), ['orders:BUY 1 VTI: filled', 'account:Trial ends soon']);
  assert.deepEqual((await c('/inbox?kind=account')).body.messages.map(m => m.kind), ['account']);
  assert.equal((await srv.client()('/inbox/prefs', { mute: [] }, 'PUT')).status, 401);
});

test('paging, the size limits and the 300 kept per member', async () => {
  const I = await import('../src/messaging/inbox.js');
  for (let i = 0; i < 35; i++) await I.saveMessage(ub.id, { body: 'm' + i, title: 'x'.repeat(200) });
  const p1 = (await b('/inbox?limit=30')).body;
  assert.equal(p1.messages.length, 30); assert.equal(p1.more, true); assert.equal(p1.messages[0].title.length, 80);
  const p2 = (await b('/inbox?limit=30&before=' + p1.messages.at(-1).id)).body;
  assert.equal(p2.messages.length, 6); assert.equal(p2.more, false);
  assert.equal(I.safeLink('javascript:alert(1)'), '#/dashboard'); assert.equal(I.safeLink('//evil.example'), '#/dashboard'); assert.equal(I.safeLink('/app'), '#/dashboard');
  for (let i = 0; i < I.KEEP; i++) await I.saveMessage(ub.id, { body: 'n' + i });
  const { n } = await (await import('../src/core/db.js')).one('SELECT COUNT(*) AS n FROM inbox WHERE user_id = ?', ub.id);
  assert.equal(Number(n), I.KEEP);
});
