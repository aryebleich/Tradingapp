// GIVE-02: a member connects their own Daffy key. It is stored encrypted, never returned (only the last 4
// characters), only GET calls are made with it, the cache never mixes keys, and disconnecting deletes it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const D = await import('../src/wealth/daffy.js');

const KEY_A = 'member_A_key_ABCDEFGHIJKLMNOP1234', KEY_B = 'member_B_key_QRSTUVWXYZabcdef5678';
const store = () => { const m = new Map(); return { getSetting: async (u, k, d) => (m.has(u + k) ? m.get(u + k) : d), setSetting: async (u, k, v) => { m.set(u + k, v); }, raw: m }; };
const fake = (calls, balances) => async (url, init) => {
  calls.push([init.method || 'GET', url, init.headers['X-Api-Key']]);
  const key = init.headers['X-Api-Key'], path = url.slice(D.BASE.length);
  if (!balances[key]) return { ok: false, status: 401, json: async () => ({ message: 'Unauthorized' }) };
  const body = { '/users/me': { username: key.slice(0, 8), name: 'Member ' + key[7] }, '/users/me/balance': { amount: balances[key], available_balance: balances[key] / 2 }, '/donations': { items: [{ id: 1, amount: 25, status: 'completed', created_at: '2026-12-01T00:00:00Z', non_profit: { ein: '261544963', name: 'Khan Academy' } }] } }[path];
  return { ok: true, status: 200, json: async () => body };
};

test('connect: the key is checked with Daffy, stored encrypted, and never sent back', async () => {
  D.clearCache();
  const s = store(), calls = [], fetchImpl = fake(calls, { [KEY_A]: 1000 });
  const d = await D.connectMember(1, '  ' + KEY_A + ' ', { ...s, fetchImpl });
  assert.equal(d.connected, true); assert.equal(d.last4, '1234'); assert.equal(d.balance.amount, 1000); assert.equal(d.donations[0].charity.name, 'Khan Academy');
  assert.doesNotMatch(JSON.stringify(d), new RegExp(KEY_A), 'the key is not in the answer');
  const saved = s.raw.get('1daffy:member');
  assert.ok(saved.enc && !JSON.stringify(saved).includes(KEY_A), 'stored encrypted');
  assert.equal(await D.memberKey(1, s), KEY_A);
  assert.ok(calls.every(c => c[0] === 'GET' && c[1].startsWith(D.BASE + '/')), 'only GET calls to Daffy');
  assert.match(d.note, /Read only/);
});

test('a key Daffy refuses, or one with the wrong shape, is not saved', async () => {
  const s = store();
  await assert.rejects(D.connectMember(2, KEY_B, { ...s, fetchImpl: fake([], {}) }), /did not accept/);
  await assert.rejects(D.connectMember(2, 'short', { ...s, fetchImpl: fake([], {}) }), /does not look like/);
  await assert.rejects(D.connectMember(2, KEY_B, { ...s, fetchImpl: async () => { throw new TypeError('fetch failed'); } }), /did not answer\. Try again/);
  assert.equal(s.raw.size, 0);
  assert.deepEqual(await D.memberSummary(2, s), { connected: false, note: D.MEMBER_NOTE });
});

test('two members never see each other\'s fund (the cache is per key); disconnect deletes the key', async () => {
  D.clearCache();
  const s = store(), fetchImpl = fake([], { [KEY_A]: 1000, [KEY_B]: 5 });
  await D.connectMember(1, KEY_A, { ...s, fetchImpl }); await D.connectMember(2, KEY_B, { ...s, fetchImpl });
  assert.equal((await D.memberSummary(1, { ...s, fetchImpl })).balance.amount, 1000);
  assert.equal((await D.memberSummary(2, { ...s, fetchImpl })).balance.amount, 5);
  await D.disconnectMember(2, s);
  assert.equal((await D.memberSummary(2, s)).connected, false); assert.equal(await D.memberKey(2, s), null);
  assert.equal((await D.memberSummary(1, { ...s, fetchImpl })).connected, true);
});

test('the routes and the page: read only, audited, the key field is a password field', () => {
  const w = fs.readFileSync(new URL('../src/wealth/wealth.js', import.meta.url), 'utf8'), p = fs.readFileSync(new URL('../public/pages/wealth.js', import.meta.url), 'utf8');
  for (const m of ['get', 'post', 'delete']) assert.match(w, new RegExp(`wealthRouter\\.${m}\\('/daffy'`));
  assert.match(w, /daffy_member_connected/); assert.match(w, /rateLimit\('daffy-connect:' \+ req\.user\.id, 10, 3600e3\)/); assert.match(w, /daffy_member_disconnected/);
  assert.doesNotMatch(w.slice(w.indexOf("'/daffy'"), w.indexOf("wealthRouter.get('/funds'")), /donate/, 'no giving with a member key');
  assert.match(p, /\['giving', 'Giving fund'\]/); assert.match(p, /name="key" type="password"/);
});
