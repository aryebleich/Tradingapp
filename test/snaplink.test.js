// SNAP-03: coming back from the broker's sign-in (E*TRADE) must always end with the accounts, or a plain reason.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { one, all, run, now } from '../src/core/db.js';
import { siteSet } from '../src/admin/site.js';
import { id, F, fake, snapKeys } from './snapfake.js';
import * as S from '../src/ext/snaptrade.js';

process.env.SNAPTRADE_API_URL = `http://127.0.0.1:${fake.address().port}`; snapKeys();
F.more = [{ slug: 'ETRADE', name: 'E*TRADE', display_name: 'E*TRADE from Morgan Stanley', allows_trading: true, enabled: true }];
await siteSet('legalGates', { snapTrade: { on: true } });
const srv = await serve(); after(() => { srv.close(); fake.close(); });
const user = async mail => { const c = srv.client(); await c.signup(mail); await run("UPDATE users SET plan = 'pro', plan_status = 'active', role = 'user' WHERE email = ?", mail); return [c, (await one('SELECT id FROM users WHERE email = ?', mail)).id]; };
const start = async c => { const r = await c('/snaptrade/start', { broker: 'ETRADE', access: 'trade' }); assert.equal(r.status, 200, JSON.stringify(r.body)); return new URL(F.calls.at(-1)[2].customRedirect).searchParams.get('snap'); };
const uid = async u => (await one('SELECT uid FROM snap_users WHERE user_id = ?', u)).uid;
const conn = n => ({ id: id(n), type: 'trade', disabled: false, brokerage: { slug: 'ETRADE', name: 'E*TRADE' } });
const acc = (n, c, kind = 'investment') => ({ kind, id: id(n), connection_id: id(c), display_name: 'Individual Brokerage', masked_account_number: '****8443', is_paper: false, sync_status: { holdings: { initial_sync_completed: false } } });
const finish = (c, state, n) => c('/snaptrade/finish', { state, status: 'SUCCESS', connection: id(n) });
const manual = async c => (await c('/accounts?all=1')).body.filter(a => a.manual).map(a => a.name);

test('a second try, where SnapTrade gives back the first connection, is not deleted while it is being finished', async () => {
  const [c, u] = await user('again@example.com'); await start(c); const x = await uid(u); F.conns[x] = [conn(1)]; F.accounts[x] = [acc(11, 1)];
  await S.sync(u); await run('UPDATE snap_conns SET created_at = ? WHERE id = ?', now() - 40 * 60e3, id(1)); // the first try never came back
  const state = await start(c), r = await finish(c, state, 1); assert.equal(r.body.ok, true, JSON.stringify(r.body));
  assert.deepEqual(F.conns[x].map(k => k.id), [id(1)]); assert.deepEqual(await manual(c), ['E*TRADE …8443']);
});
test('accounts that are not listed yet: said so, read again by the page and by the job', async () => {
  const [c, u] = await user('slow@example.com'), state = await start(c), x = await uid(u); F.conns[x] = [conn(2)]; F.noAccounts = true;
  const r = await finish(c, state, 2); assert.equal(r.status, 200); assert.equal(r.body.accounts, 0);
  const v = (await c('/snaptrade')).body.links[0]; assert.equal(v.loading, true); assert.deepEqual(await manual(c), []);
  F.noAccounts = false; F.accounts[x] = [acc(12, 2)];
  await S.snapUpkeep(now() + 31 * 60e3); assert.deepEqual(await manual(c), ['E*TRADE …8443'], 'the next job run, not six hours later');
});
test('the list of all accounts lags: the list of this connection is read', async () => {
  const [c, u] = await user('lag@example.com'), state = await start(c), x = await uid(u); F.conns[x] = [conn(3)]; F.accounts[x] = []; F.perConn = { [id(3)]: [acc(13, 3)] };
  const r = await finish(c, state, 3); assert.equal(r.body.accounts, 1); assert.deepEqual(await manual(c), ['E*TRADE …8443']); F.perConn = {};
});
test('only bank accounts there: the page says that instead of waiting', async () => {
  const [c, u] = await user('bank@example.com'), state = await start(c), x = await uid(u); F.conns[x] = [conn(4)]; F.accounts[x] = [acc(14, 4, 'deposit')];
  await finish(c, state, 4); const l = (await c('/snaptrade/refresh', {})).body.links[0]; assert.equal(l.loading, false); assert.equal(l.other, 1);
});
test('another Brightolio login in that browser is told so at once, and the owner can still finish', async () => {
  const [c, u] = await user('mine@example.com'), [d] = await user('theirs@example.com'), state = await start(c), x = await uid(u); F.conns[x] = [conn(5)]; F.accounts[x] = [acc(15, 5)];
  const r = await finish(d, state, 5); assert.equal(r.status, 409); assert.match(r.body.error, /different Brightolio login/); assert.deepEqual(await manual(d), []);
  assert.equal((await finish(c, state, 5)).body.ok, true);
  assert.ok((await all("SELECT detail FROM audit_log WHERE event = 'brokerage_link_unfinished'")).some(a => /other/.test(a.detail)));
});
test('SnapTrade not answering, or a slow sign-in, does not lose the link', async () => {
  const [c, u] = await user('down@example.com'), state = await start(c), x = await uid(u); F.conns[x] = [conn(6)]; F.accounts[x] = [acc(16, 6)];
  F.down = true; assert.equal((await finish(c, state, 6)).body.wait, true); F.down = false;
  await run('UPDATE connect_states SET created_at = ? WHERE user_id = ?', now() - 20 * 60e3, u); // a code by text takes time
  assert.equal((await finish(c, state, 6)).body.accounts, 1);
});
test('from the Android app the return says so, so the browser tab can hand it back', async () => {
  const [c] = await user('phone@example.com');
  const go = ua => fetch(srv.base + '/api/snaptrade/start', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp', cookie: c.cookie(), 'User-Agent': ua }, body: JSON.stringify({ broker: 'ETRADE', access: 'read' }) }).then(() => new URL(F.calls.at(-1)[2].customRedirect).search);
  assert.match(await go('Mozilla BrightolioApp/4.46'), /^\?snap=[^&]+&from=app$/); assert.doesNotMatch(await go('Mozilla'), /from=/);
});
