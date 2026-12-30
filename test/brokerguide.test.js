// BROK-02: finding a broker, its opening and linking steps, the three questions, and "tell me when I can link it".
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';
import { one, run } from '../src/core/db.js';
import { siteSet } from '../src/admin/site.js';
import { fake, snapKeys } from './snapfake.js';
import { FIRMS, tellWaiting, waitingCounts } from '../src/ext/brokerguide.js';
import { fit, KINDS } from '../public/pages/broker-fit.js';

process.env.SNAPTRADE_API_URL = `http://127.0.0.1:${fake.address().port}`;
const srv = await serve(); after(() => { srv.close(); fake.close(); });
const admin = srv.client(); await admin.signup('bg-owner@example.com'); const jane = srv.client(); await jane.signup('bg-jane@example.com');
const J = (await one("SELECT id FROM users WHERE email = 'bg-jane@example.com'")).id, firm = async id => (await jane('/broker-guide')).body.firms.find(f => f.id === id);

test('the facts: every broker has steps, sources on its own site, and is in alphabetical order', () => {
  const names = FIRMS.map(f => f.name.replace('Charles ', '')); assert.deepEqual(FIRMS.map(f => f.id), [...FIRMS].sort((a, b) => a.id.localeCompare(b.id)).map(f => f.id)); assert.ok(names.includes('Fidelity'));
  for (const f of FIRMS) {
    assert.ok(f.steps.length >= 3 && f.need.length && f.min && f.src.length, f.id); assert.ok([...f.offers].every(k => KINDS[k]), f.id);
    for (const u of [f.open, ...f.src.map(s => s[1])].filter(Boolean)) { const h = new URL(u); assert.equal(h.protocol, 'https:'); assert.ok(h.hostname === f.site || h.hostname.endsWith('.' + f.site) || (f.id === 'ibkr' && h.hostname === 'www.ibkrguides.com'), u); }
  }
});
test('signed out is refused; a member sees no setup words; what is not open says so', async () => {
  assert.equal((await srv.client()('/broker-guide')).status, 401); const r = await jane('/broker-guide'); assert.equal(r.status, 200);
  assert.doesNotMatch(JSON.stringify(r.body), /server|SCHWAB_|SNAPTRADE_|Admin|Legal gate|\bowner\b/);
  assert.equal((await firm('fidelity')).state, 'soon'); assert.equal((await firm('fidelity')).can, null); assert.equal((await firm('tradier')).state, 'ready'); assert.equal((await firm('tradier')).can, 'trade'); assert.equal((await firm('schwab')).state, 'soon'); assert.deepEqual(r.body.more, []);
});
test('tell me when: saved once, told once, and only when it can be linked', async () => {
  const told = [], tell = async (u, m) => told.push([u, m]);
  assert.equal((await jane('/broker-guide/wait', { broker: 'nope', on: true }, 'PUT')).status, 400);
  await jane('/broker-guide/wait', { broker: 'fidelity', on: true }, 'PUT'); await jane('/broker-guide/wait', { broker: 'fidelity', on: true }, 'PUT'); await jane('/broker-guide/wait', { broker: 'webull', on: true }, 'PUT'); await jane('/broker-guide/wait', { broker: 'webull', on: false }, 'PUT');
  assert.equal((await firm('fidelity')).waiting, true); assert.equal((await firm('webull')).waiting, false); assert.deepEqual((await waitingCounts()).map(w => [w.broker, w.n]), [['fidelity', 1]]);
  assert.equal(await tellWaiting(tell), 0);
  snapKeys(); await siteSet('legalGates', { snapTrade: { on: true } });
  assert.equal((await firm('fidelity')).state, 'pro'); assert.equal(await tellWaiting(tell), 1); assert.equal(await tellWaiting(tell), 0); assert.equal(told[0][0], J); assert.match(told[0][1], /You can now link Fidelity in Brightolio with Pro/); assert.equal((await firm('fidelity')).waiting, false);
});
test('with Pro: Fidelity to view, Webull to trade, others in the list are found too', async () => {
  await run("UPDATE users SET plan = 'pro', plan_status = 'active' WHERE id = ?", J); const f = await firm('fidelity'), w = await firm('webull');
  assert.deepEqual([f.state, f.can, f.slug], ['ready', 'view', 'FIDELITY']); assert.deepEqual([w.state, w.can], ['ready', 'trade']); assert.equal(f.link.length, 4); assert.match(f.link[2], /own sign-in page/); assert.equal((await firm('robinhood')).state, 'soon');
  const r = await jane('/snaptrade/start', { broker: f.slug, access: 'trade' }); assert.equal(r.status, 400); assert.match(r.body.error, /viewed here, not traded/);
  assert.equal((await jane('/snaptrade/start', { broker: f.slug, access: 'read' })).status, 200);
});
test('the three questions: all of it or not listed, linkable first, then the alphabet', () => {
  const F = (id, offers, state, can) => ({ id, name: id, offers: [...offers], state, can }), l = [F('d', 'so', 'soon', null), F('c', 'so', 'ready', 'trade'), F('b', 'so', 'ready', 'view'), F('a', 's', 'ready', 'trade'), F('e', 'so', 'pro', 'trade')];
  const t = fit(l, { want: ['s', 'o'], use: 'trade' }); assert.deepEqual(t.map(r => r.f.id), ['c', 'e', 'b', 'd']); assert.match(t[2].but, /View only/); assert.match(t[3].but, /not open yet/); assert.deepEqual(fit(l, { want: ['s', 'o'], use: 'see' }).map(r => r.f.id), ['b', 'c', 'e', 'd']); assert.equal(fit(l, { want: ['c'] }).length, 0);
});
