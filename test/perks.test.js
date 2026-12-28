// BRK-01: what brokers offer. Off until the owner turns it on, only checked terms, never an old rate.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPerk, yearly, perkRows, mine } from '../src/ext/perks.js';
import { serve } from './client.js';
const srv = await serve(); after(() => srv.close());
const OK = { apy: '3.5', from: '10000', url: 'https://www.interactivebrokers.com/en/rates', checked: '2026-12-01' }, D = '2026-12-20';

test('only the broker\'s own https page, real numbers and a past date', () => {
  assert.equal(cleanPerk('ibkr', OK, D).apy, 3.5); assert.equal(cleanPerk('ibkr', {}, D), null, 'an emptied row is removed');
  for (const [k, v] of [['url', 'http://interactivebrokers.com/'], ['url', 'https://interactivebrokers.com.evil.com/'], ['url', 'https://evilinteractivebrokers.com/'], ['url', 'javascript:alert(1)'], ['url', 'https://a@interactivebrokers.com/'], ['apy', '-1'], ['apy', '99'], ['apy', 'x'], ['checked', '2027-01-01'], ['checked', ''], ['checked', '2026-13-45']]) assert.throws(() => cleanPerk('ibkr', { ...OK, [k]: v }, D), e => e.status === 400, k + v);
  assert.throws(() => cleanPerk('constructor', OK, D), /Unknown/);
});
test('interest on the part that earns; an old rate is hidden; accounts are matched by broker', () => {
  const p = cleanPerk('ibkr', OK, D); assert.equal(yearly(20000, p), 350); assert.equal(yearly(5000, p), 0); assert.equal(yearly(0, p), null);
  const list = { ibkr: p, alpaca: { ...p, checked: '2026-10-01' } }, r = perkRows(list, D); assert.deepEqual(r.map(x => [x.name, x.apy, x.old]), [['Alpaca', null, true], ['Interactive Brokers', 3.5, false]]);
  const acc = (id, name) => ({ id, name, cash: 20000, counted: true }); assert.deepEqual(mine([acc('snap:1', 'IBKR Individual'), acc('alpaca', 'My account'), acc('x', 'Other')], r).map(m => [m.broker, m.yearly]), [['Interactive Brokers', 350], ['Alpaca', null], [null, null]]);
});
test('off for members until switched on; only admins fill it in', async () => {
  const a = srv.client(), m = srv.client(); await a.signup('perk-owner@example.com'); await m.signup('perk-member@example.com');
  assert.equal((await m('/broker-tools/perks')).status, 403); assert.equal((await a('/broker-tools/perks')).status, 200); assert.equal((await m('/admin/broker-perks')).status, 403); assert.equal((await m('/admin/broker-perks/ibkr', OK, 'PUT')).status, 403);
  assert.equal((await a('/admin/broker-tools/brokerPerks', { on: true }, 'PUT')).status, 200); assert.deepEqual((await m('/broker-tools/perks')).body.rows, [], 'nothing until it is checked');
  const day = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10), s = await a('/admin/broker-perks/ibkr', { ...OK, checked: day, needs: '<img src=x>' }, 'PUT'); assert.equal(s.status, 200, s.body.error); assert.equal(s.body.rows.find(r => r.id === 'ibkr').state, 'Shown');
  const d = (await m('/broker-tools/perks')).body; assert.equal(d.rows.length, 1); assert.match(d.note, /not a promise/); assert.equal((await m('/broker-tools/all')).status, 200);
});
