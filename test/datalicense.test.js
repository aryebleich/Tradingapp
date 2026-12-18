// DATA-01: the exchanges' non-professional attestation and the monthly usage count, behind the dataLicensing gate.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './client.js';

const L = await import('../src/market/datalicense.js');
const S = await import('../src/admin/site.js');
const { one } = await import('../src/core/db.js');
let srv;
before(async () => { srv = await serve(); });
after(() => { delete process.env.ALPACA_STOCK_FEED; srv?.close(); });
const no = Object.fromEntries(L.QUESTIONS.map(([k]) => [k, false]));

test('classify: all "no" is non-professional, one "yes" is professional, a missing answer is nothing', () => {
  assert.equal(L.classify(no), 'nonpro');
  assert.equal(L.classify({ ...no, adviser: true }), 'pro');
  assert.equal(L.classify({ ...no, business: undefined }), null);
  assert.equal(L.classify({ ...no, business: 'no' }), null, 'only true or false count');
  assert.equal(L.classify(null), null);
});

test('gate off (the default) or a free feed: data requests need nothing and nothing is counted', async () => {
  await S.siteSet('legalGates', {});
  process.env.ALPACA_STOCK_FEED = 'sip';
  const c = srv.client(); const me = await c.signup('dl-off@example.com');
  await L.checkData(me); // off: no throw
  await S.siteSet('legalGates', { dataLicensing: { on: true } });
  process.env.ALPACA_STOCK_FEED = 'iex';
  await L.checkData(me); // on, but the free IEX feed: no throw
  await L.flush();
  assert.equal((await one('SELECT COUNT(*) n FROM data_usage WHERE user_id = ?', me.id)).n, 0);
  await S.siteSet('legalGates', {});
});

test('gate on with SIP: 428 until the member signs, professionals refused, non-professional use counted', async () => {
  await S.siteSet('legalGates', { dataLicensing: { on: true } });
  process.env.ALPACA_STOCK_FEED = 'sip';
  const c = srv.client(); const me = await c.signup('dl-on@example.com');
  const r = await c('/alpaca/data/latest?symbols=AAPL');
  assert.equal(r.status, 428); assert.equal(r.body.attest, true);
  const st = (await c('/datalicense/me')).body;
  assert.equal(st.needed, true); assert.equal(st.questions.length, L.QUESTIONS.length); assert.equal(st.attestation, null);
  assert.equal((await c('/datalicense/attest', { answers: { business: false } , name: 'Jo Doe' })).status, 400, 'every question');
  assert.equal((await c('/datalicense/attest', { answers: no, name: 'J' })).status, 400, 'a signature');
  assert.equal((await c('/datalicense/attest', { answers: { ...no, employed: true }, name: 'Jo Doe' })).body.kind, 'pro');
  const pro = await c('/alpaca/data/latest?symbols=AAPL');
  assert.equal(pro.status, 403); assert.equal(pro.body.dataPro, true);
  assert.equal((await c('/datalicense/attest', { answers: no, name: 'Jo Doe' })).body.kind, 'nonpro');
  await L.checkData(me); await L.checkData(me);
  await L.flush();
  const row = await one('SELECT n, feed FROM data_usage WHERE user_id = ? AND month = ?', me.id, L.month());
  assert.equal(row.feed, 'sip'); assert.ok(row.n >= 2);
  assert.equal((await one('SELECT kind, name FROM data_attestations WHERE user_id = ?', me.id)).name, 'Jo Doe');
  await S.siteSet('legalGates', {});
  delete process.env.ALPACA_STOCK_FEED;
});

test('the usage report is admin only, with counts per feed and a CSV of account numbers (no emails)', async () => {
  const admin = srv.client(); await admin.signup('dl-admin@example.com'); // not the first user: no admin role
  assert.equal((await admin('/datalicense/admin')).status, 403);
  const rep = await L.report();
  assert.ok(rep.byFeed.sip.members >= 1);
  const text = L.csv(rep);
  assert.match(text.split('\n')[0], /^month,user_id,feed,requests/);
  assert.doesNotMatch(text, /@/);
});
