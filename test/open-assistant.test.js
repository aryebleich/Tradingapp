// ACCT-03: the account-opening assistant. Off by default; the server learns steps and a deposit amount, nothing
// personal; one reminder, once; a deposit is announced once and only when Alpaca has booked it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startMock } from './mock-alpaca.js';

const mock = await startMock();
Object.assign(process.env, { ALPACA_TRADING_URL: mock.url, ALPACA_LIVE_URL: mock.liveUrl, ALPACA_OAUTH_CLIENT_ID: 'cid', ALPACA_OAUTH_CLIENT_SECRET: 'csecret' });
const { serve } = await import('./client.js');
const A = await import('../src/alpaca/assistant.js');
const { saveSettings } = await import('../src/alpaca/signup.js');
const { saveCred } = await import('../src/alpaca/connections.js');
const { one, all, run } = await import('../src/core/db.js');
const { photoCheck } = await import('../public/photo-check.js');
const { screenFor, QUESTIONS } = await import('../public/open-assistant.js');
let srv, c, id, realFetch = globalThis.fetch, csd = [];
before(async () => {
  srv = await serve(); await srv.client().signup('oa-first@example.com'); /* the first login is the admin */ c = srv.client(); await c.signup('oa@example.com'); id = (await one("SELECT id FROM users WHERE email = 'oa@example.com'")).id;
  globalThis.fetch = (u, o) => (/activities\/CSD/.test(String(u)) ? Promise.resolve(new Response(JSON.stringify(csd), { headers: { 'content-type': 'application/json' } })) : realFetch(u, o));
});
after(() => { globalThis.fetch = realFetch; srv.close(); mock.close(); });

test('off by default: members get nothing and nothing is sent', async () => {
  assert.equal((await c('/open-assistant')).status, 404); assert.equal((await srv.client()('/open-assistant')).status, 401);
  assert.equal((await c('/config')).body.openAssistant, false);
  assert.deepEqual(await A.assistantHourly(), { reminded: 0, landed: 0 });
  await saveSettings({ assistant: true }); assert.equal((await c('/open-assistant')).status, 200);
});

test('the server keeps steps and times only, whatever is sent', async () => {
  for (const step of ['start', 'details', 'questions', 'ssn', 'submitted']) assert.equal((await c('/open-assistant/step', { step, ssn: '123-45-6789', name: 'Ann Lee', income: '$50k' })).status, 200);
  for (const step of ['linked', 'fund', 'x', '']) assert.equal((await c('/open-assistant/step', { step })).status, 400, step);
  assert.doesNotMatch(JSON.stringify(await one('SELECT * FROM open_flow WHERE user_id = ?', id)), /123-45|Ann|50k/);
  assert.equal((await c('/open-assistant/profile', {})).body.email, 'oa@example.com');
  const src = fs.readFileSync('public/open-assistant.js', 'utf8') + fs.readFileSync('public/photo-check.js', 'utf8');
  for (const m of src.matchAll(/H\.api\('([^']+)'(?:, \{ body: (\{[^}]*\}))?/g)) assert.match(m[2] || '{}', /^\{( step: (n|'\w+') | amount: n | on: e\.target\.checked )?\}$/, m[0]);
  assert.doesNotMatch(src, /\bfetch\(|FormData\(\)|sendBeacon|\bAdmin\b|client secret|unknown client/);
});

test('one reminder after a day, never twice, never once approved or for old applications', async () => {
  const day = 864e5, t = Date.now();
  assert.equal((await A.assistantHourly(t)).reminded, 0, 'not before a day');
  assert.equal((await A.assistantHourly(t + day + 1e4)).reminded, 1); assert.equal((await A.assistantHourly(t + day + 2e4)).reminded, 0);
  await run('UPDATE open_flow SET reminded_at = NULL WHERE user_id = ?', id); assert.equal((await A.assistantHourly(t + 8 * day)).reminded, 0);
  await c('/open-assistant/step', { step: 'approved' }); assert.equal((await A.assistantHourly(t + day + 3e4)).reminded, 0);
});

test('funding needs a live link; the deposit counts once Alpaca booked it, and is announced once', async () => {
  assert.equal((await c('/open-assistant/fund', { amount: 500 })).status, 409);
  await saveCred(id, 'alpaca_oauth', { token: 'oauth-token-123', live: true, last4: '1950', at: 1 });
  let s = (await c('/open-assistant')).body; assert.equal(s.linked.last4, '1950'); assert.ok(s.done.includes('linked')); assert.doesNotMatch(JSON.stringify(s), /oauth-token/);
  assert.equal((await c('/open-assistant/fund', { amount: 0 })).status, 400); for (const amount of ['x', 50001]) assert.equal((await c('/open-assistant/fund', { amount })).status, 400);
  assert.equal((await c('/open-assistant/fund', { amount: 500 })).body.amount, 500);
  csd = [{ id: '1', activity_type: 'CSD', date: '2020-01-01', net_amount: '900' }]; assert.equal((await A.assistantHourly()).landed, 0, 'an old deposit is not this one');
  csd.push({ id: '2', activity_type: 'CSD', date: new Date().toISOString().slice(0, 10), net_amount: '500' });
  assert.equal((await A.assistantHourly()).landed, 1); assert.equal((await A.assistantHourly()).landed, 0);
  s = (await c('/open-assistant')).body; assert.equal(s.fund.landed, 500);
});

test('Admin sees counts, without names and without the admins themselves', async () => {
  const f = await A.funnel(); assert.equal(f[0].n, 1); assert.equal(f.find(x => x.step === 'fund').n, 1); assert.doesNotMatch(JSON.stringify(f), /example/);
  await run("UPDATE users SET role = 'admin' WHERE id = ?", id); assert.equal((await A.funnel())[0].n, 0); await run("UPDATE users SET role = 'user' WHERE id = ?", id);
});

test('the assistant opens where the member left off', () => {
  assert.equal(screenFor({ done: [] }, {}), 0); assert.equal(screenFor({ done: ['start'] }, {}), 1); assert.equal(screenFor({ done: ['start'] }, { givenName: 'A' }), 2);
  assert.equal(screenFor({ done: ['start'] }, { givenName: 'A', qok: true }), 3); assert.equal(screenFor({ done: ['submitted'] }, {}), 4); assert.equal(screenFor({ done: ['approved'] }, {}), 5);
  assert.equal(screenFor({ done: [], linked: { live: true } }, {}), 6); assert.equal(screenFor({ done: [], linked: { live: false } }, {}), 7); assert.deepEqual(QUESTIONS.map(q => q[1]), ['Employment', 'Yearly income', 'Net worth', 'Liquid assets', 'Funding source'], "the ones Alpaca asks");
});

test('photo check: sharp, blurry, dark, glare', () => {
  const img = fn => { const w = 400, h = 260, d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.fill(fn(x, y), (y * w + x) * 4, (y * w + x) * 4 + 4); return { data: d, width: w, height: h }; };
  assert.equal(photoCheck(img((x, y) => (x % 8 < 4 ? 60 : 200))).ok, true);
  assert.match(photoCheck(img((x) => 128 + 60 * Math.sin(x / 40))).why, /Blurry/); assert.match(photoCheck(img(() => 20)).why, /dark/); assert.match(photoCheck(img(x => (x % 8 < 5 ? 255 : 100))).why, /glare/);
  assert.equal(photoCheck({ data: [], width: 10, height: 10 }).ok, false);
});
