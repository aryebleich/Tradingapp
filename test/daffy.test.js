// Daffy (src/wealth/daffy.js): the key is a secret in Admin → Keys under any DAFFY name (the username is not), it goes only in
// the X-Api-Key header to public.daffy.org and never into an error, reads are shaped for Admin → Giving, and a donation
// is checked, switched off by default and confirmed before anything is sent. A fake fetch: nothing reaches Daffy.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isSecret, describe as describeKey, CATALOG } from '../src/core/keys-catalog.js';

const KEY = 'dfy_test_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123';
process.env.DAFFY_API_KEY = KEY; process.env.DAFFY_USERNAME = 'brightolio-owner';
const D = await import('../src/wealth/daffy.js');

const fake = routes => async (url, init) => {
  assert.ok(url.startsWith('https://public.daffy.org/v1/'), 'only Daffy\'s API');
  assert.equal(init.headers['X-Api-Key'], KEY, 'the key in the X-Api-Key header');
  const path = url.slice('https://public.daffy.org/v1'.length), r = routes[(init.method || 'GET') + ' ' + path.split('?')[0]];
  if (!r) return { ok: false, status: 404, json: async () => ({ message: 'Not found' }) };
  return { ok: r.status ? r.status < 400 : true, status: r.status || 200, json: async () => r.body };
};

test('Admin → Keys: Daffy keys are secrets under any name, the username is shown as typed', () => {
  for (const k of ['DAFFY_API_KEY', 'DAFFY', 'DAFFY_API', 'DAFFY_KEY', 'DAFFY_TOKEN']) assert.equal(isSecret(k), true, k);
  for (const k of ['DAFFY_USERNAME', 'DAFFY_NAME']) assert.equal(isSecret(k), false, k);
  assert.equal(CATALOG.get('DAFFY_API_KEY').group, 'Giving'); assert.equal(describeKey('DAFFY').group, 'Giving');
  assert.equal(typeof describeKey('DAFFY').test, 'function', 'a hand-added Daffy key can be tested too');
  const t = CATALOG.get('DAFFY_API_KEY').test(KEY);
  assert.equal(t.url, 'https://public.daffy.org/v1/users/me'); assert.equal(t.headers['X-Api-Key'], KEY);
  assert.equal(isSecret('OPENAI_API_KEY'), true); assert.equal(isSecret('AI_MODEL'), false, 'other names unchanged');
});

test('the summary: profile, balance, donations, contributions and gifts', async () => {
  D.clearCache();
  const s = await D.summary({ fetchImpl: fake({
    'GET /users/me': { body: { id: 7, username: 'owner', name: 'The Owner', causes: [{ name: 'Education' }] } },
    'GET /users/me/balance': { body: { amount: 1200.5, available_balance: 900, pending_deposit_balance: 100, portfolio_balance: 200.5 } },
    'GET /donations': { body: { items: [{ id: 1, amount: 50, status: 'completed', created_at: '2026-11-01', non_profit: { ein: '261544963', name: 'Khan Academy' } }] } },
    'GET /contributions': { body: [{ id: 2, amount: 500, type: 'cash', status: 'completed' }] },
    'GET /gifts': { status: 500, body: { message: `boom ${KEY}` } },
  }) });
  assert.equal(s.configured, true); assert.equal(s.username, 'brightolio-owner', 'the saved username wins');
  assert.deepEqual(s.balance, { amount: 1200.5, available: 900, pending: 100, portfolio: 200.5 });
  assert.equal(s.donations[0].charity.name, 'Khan Academy'); assert.equal(s.contributions[0].amount, 500);
  assert.equal(s.gifts, null); assert.ok(s.errors.gifts);
  assert.ok(!JSON.stringify(s).includes(KEY), 'the key never comes back, not even inside an error');
});

test('charity search and lookup by EIN', async () => {
  D.clearCache();
  const f = fake({ 'GET /non_profits': { body: { items: [{ ein: '261544963', name: 'Khan Academy', city: 'Mountain View', state: 'CA' }] } }, 'GET /non_profits/261544963': { body: { ein: '261544963', name: 'Khan Academy' } } });
  assert.equal((await D.searchCharities('khan', { fetchImpl: f })).items[0].name, 'Khan Academy');
  assert.deepEqual(await D.searchCharities('k', { fetchImpl: f }), { ok: true, items: [] }, 'one letter is not a search');
  assert.equal((await D.charity('26-1544963', { fetchImpl: f })).charity.name, 'Khan Academy');
  assert.equal((await D.charity('123', { fetchImpl: f })).ok, false);
});

test('a donation is checked before anything is sent', () => {
  assert.throws(() => D.donationBody({ ein: '26-1544963', amount: 9.99 }), /smallest Daffy donation is \$10/);
  assert.throws(() => D.donationBody({ ein: 'abc', amount: 50 }), /EIN/);
  assert.throws(() => D.donationBody({ ein: '261544963', amount: 200000 }), /daffy\.org/);
  assert.deepEqual(D.donationBody({ ein: '26-1544963', amount: '25.005', note: 'Thanks' }), { ein: '261544963', amount: 25.01, note: 'Thanks', visibility: 'private' });
});

test('the donation route needs the switch (off by default), the Admin unlock and a confirm', async () => {
  const s = fs.readFileSync('server.js', 'utf8'), i = s.indexOf("api.post('/admin/daffy/donations'"), block = s.slice(i, i + 1400);
  const gate = block.indexOf("legalGate('daffyGiving')"), unlock = block.indexOf('isUnlocked(req)'), confirm = block.indexOf('confirm !== true'), send = block.indexOf('D.donate(');
  assert.ok(i > 0 && gate > 0 && unlock > gate && confirm > unlock && send > confirm, 'checked in that order, before sending');
  assert.match(block, /audit\(req\.user\.id, 'daffy_donation'/);
  const { GATES, legalGate } = await import('../src/core/legal-gates.js');
  assert.ok(GATES.daffyGiving); assert.equal(legalGate('daffyGiving'), false, 'off until the owner turns it on');
});

test('without a key it says where to add one, and calls nothing', async () => {
  const saved = process.env.DAFFY_API_KEY; delete process.env.DAFFY_API_KEY; D.clearCache();
  try {
    const r = await D.call('/users/me', { fetchImpl: () => { throw new Error('must not call'); } });
    assert.equal(r.ok, false); assert.match(r.error, /Admin → Keys/);
    assert.equal((await D.summary()).configured, false);
  } finally { process.env.DAFFY_API_KEY = saved; }
});
