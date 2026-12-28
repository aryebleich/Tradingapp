// GROW-08: the creator program stays off for members until the owner turns its legal gate on.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, webUrl, RULES_VERSION } from '../src/billing/creators.js';
import { siteSet } from '../src/admin/site.js';
import { one, run } from '../src/core/db.js';
import { serve } from './client.js';
const srv = await serve(); after(() => srv.close());
const a = srv.client(), m = srv.client(), o = srv.client(); await a.signup('cr-owner@example.com'); await m.signup('cr-member@example.com'); await o.signup('cr-other@example.com');
const id = async e => (await one('SELECT id FROM users WHERE email = ?', e)).id, CH = 'https://video.example.com/@me';

test('the draft check wants the label first and no promises', () => {
  assert.deepEqual(checkDraft('Paid partnership with Brightolio. I tried the paper account. Trading can lose money.'), []);
  assert.equal(checkDraft('Look at this app').length, 2);
  for (const t of ['Guaranteed wins', 'It is risk-free', "You can’t lose", 'Easy money', 'I made $4,000 last week', 'up 40% this month', 'buy TSLA now', 'last chance']) assert.equal(checkDraft('Paid partnership with Brightolio. Trading can lose money. ' + t).length, 1, t);
  assert.match(checkDraft('x '.repeat(50) + 'paid partnership, risk')[0], /Move/); assert.throws(() => checkDraft(' '), e => e.status === 400);
  for (const u of ['javascript:alert(1)', 'http://a.com', 'https://a@b.com', 'https://localhost', '']) assert.throws(() => webUrl(u), e => e.status === 400, u);
});
test('off: members are refused, an admin can test it', async () => {
  for (const [p, b] of [['/creators'], ['/creators/apply', { channel: CH, agree: true }], ['/creators/check', { text: 'x' }], ['/creators/posts', { url: CH }]]) assert.equal((await m(p, b)).status, 403, p);
  assert.equal((await a('/creators')).status, 200); assert.equal((await m('/admin/creators')).status, 403); assert.equal((await srv.client()('/creators')).status, 401);
});
test('apply, approve, link, posts, and rules that change', async () => {
  await siteSet('legalGates', { creatorProgram: { on: true } }); const M = await id('cr-member@example.com');
  assert.equal((await m('/creators/apply', { channel: CH })).status, 400); let d = (await m('/creators/apply', { channel: CH, agree: true })).body; assert.equal(d.status, 'waiting'); assert.equal(d.link, null);
  assert.equal((await m('/creators/posts', { url: CH })).status, 403); assert.equal((await m('/admin/creators/creator/' + M, { state: 'approved' }, 'PUT')).status, 403);
  assert.equal((await a('/admin/creators/creator/' + M, { state: 'approved' }, 'PUT')).status, 200); d = (await m('/creators')).body; assert.match(d.link, /\/\?ref=[a-z0-9]{8}$/);
  assert.equal(d.link.split('=')[1], (await m('/referrals')).body.code, 'the same link as Invite & earn');
  d = (await m('/creators/posts', { url: CH + '/1' })).body; await m('/creators/posts', { url: CH + '/1' }); assert.equal(d.posts.length, 1); assert.deepEqual((await o('/creators')).body.posts, [], 'only your own');
  assert.equal((await a('/admin/creators/post/' + d.posts[0].id, { state: 'fix' }, 'PUT')).status, 400); assert.equal((await a('/admin/creators/post/' + d.posts[0].id, { state: 'fix', note: 'Label first' }, 'PUT')).body.posts[0].note, 'Label first');
  assert.equal((await a('/admin/creators/creator/999999', { state: 'approved' }, 'PUT')).status, 404); assert.equal((await a('/admin/creators/constructor/1', { state: 'ok' }, 'PUT')).status, 400);
  await run("UPDATE creators SET rules_v = 'old' WHERE user_id = ?", M); d = (await m('/creators')).body; assert.equal(d.link, null); assert.equal(d.again, true);
  d = (await m('/creators/apply', { channel: CH, agree: true })).body; assert.equal(d.status, 'approved'); assert.ok(d.link); assert.equal((await one('SELECT rules_v v FROM creators WHERE user_id = ?', M)).v, RULES_VERSION);
  assert.equal((await m('/creators/apply', { channel: CH + 'x', agree: true })).body.status, 'waiting', 'a new channel is looked at again');
  await a('/admin/creators/creator/' + M, { state: 'stopped' }, 'PUT'); assert.equal((await m('/creators/apply', { channel: CH, agree: true })).status, 403);
});
