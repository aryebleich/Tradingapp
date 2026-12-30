// BROK-03: what to do at a broker before SnapTrade links it: facts, links, the Admin switch, and what a member's page gets.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { serve } from './client.js';
import { run } from '../src/core/db.js';
import { siteSet } from '../src/admin/site.js';
import { toolOn } from '../src/admin/brokertools.js';
import { fake, snapKeys, F } from './snapfake.js';
import { NOTES, noteFor, unmatched, setupFor, SAFETY, FALLBACK } from '../src/ext/snap-broker-notes.js';

process.env.SNAPTRADE_API_URL = `http://127.0.0.1:${fake.address().port}`;
const B = (slug, name, t, more = {}) => ({ slug, name, allows_trading: t, enabled: true, ...more });
F.more = [B('KRAKEN', 'Kraken', true, { is_degraded: true }), B('SOME-IB-SLUG', 'Interactive Brokers', false), B('DEGIRO', 'DEGIRO', false), B('NEWCO', 'NewCo', false, { url: 'https://newco.example/' }), B('ODD', 'Odd', false, { url: 'javascript:alert(1)' }), B('VANGUARD-UK', 'Vanguard UK', false), B('COINBASE', 'Coinbase', true)];
const srv = await serve(); after(() => { srv.close(); fake.close(); });
const admin = srv.client(); await admin.signup('sn-owner@example.com'); const jane = srv.client(); await jane.signup('sn-jane@example.com');
await run("UPDATE users SET plan = 'pro', plan_status = 'active' WHERE email = 'sn-jane@example.com'"); snapKeys(); await siteSet('legalGates', { snapTrade: { on: true } });
const get = async c => (await c('/broker-guide')).body;

test('every link is on the broker\'s own site or snaptrade.com, and every entry is complete', () => {
  for (const [k, n] of Object.entries(NOTES)) {
    assert.match(k, /^[A-Z0-9][A-Z0-9_-]*$/); assert.ok(['api_key', 'enable_first', 'credentials', 'oauth'].includes(n.auth), k); assert.match(n.checked, /^\d{4}-\d\d-\d\d$/); assert.ok(n.match.test(n.name), k);
    if (n.auth !== 'oauth') assert.ok(n.steps.length && n.links.length, k);
    for (const [label, u] of n.links) { const { protocol, hostname: h } = new URL(u); assert.ok(label); assert.equal(protocol, 'https:', u); assert.ok([n.site, 'snaptrade.com'].some(d => h === d || h.endsWith('.' + d)), u); }
    assert.equal(Object.values(NOTES).filter(o => o.match.test(n.name)).length, 1, `${k} matches one entry`);
  }
});
test('matching: the slug first, then the name; look-alikes stay out', () => {
  assert.equal(noteFor({ slug: 'kraken', name: 'x' }).name, 'Kraken'); assert.equal(noteFor({ slug: 'Z', name: 'Trading212' }).name, 'Trading 212'); assert.equal(noteFor({ slug: 'Z', name: 'Binance US' }), null); assert.equal(noteFor({ slug: 'BINANCEUS', name: 'Binance.US' }), null); assert.equal(noteFor({ slug: 'Z', name: 'Vanguard UK' }), null); assert.equal(noteFor({ slug: 'constructor', name: 'Nobody' }), null);
  assert.ok(!unmatched([{ slug: 'KRAKEN', name: 'Kraken' }]).includes('Kraken')); assert.ok(unmatched([]).includes('XTB'));
  const s = setupFor({ slug: 'KRAKEN', name: 'Kraken', trade: false }, 120, Date.parse('2027-12-30')); assert.equal(s.old, true); assert.deepEqual(s.trade, []); assert.equal(setupFor({ slug: 'KRAKEN', name: 'Kraken', trade: true }, 120, Date.parse('2027-01-10')).old, false);
});
test('on for members since the owner approved it; with the switch off only admins see the notes', async () => {
  assert.equal(toolOn('brokerNotes'), true); assert.equal(toolOn('oneScreen'), false); assert.ok((await get(jane)).more.find(b => b.name === 'Kraken').setup);
  assert.equal((await admin('/admin/broker-tools/brokerNotes', { on: false }, 'PUT')).status, 200); assert.equal(toolOn('brokerNotes'), false); const g = await get(jane); assert.ok(g.more.some(b => b.name === 'Kraken'));
  assert.doesNotMatch(JSON.stringify(g), /"setup"|May have|degraded/); assert.ok(!(await jane('/snaptrade')).body.brokers?.some(b => 'degraded' in b || 'url' in b));
  assert.ok((await get(admin)).more.find(b => b.name === 'Kraken').setup); assert.match(JSON.stringify(g.firms.find(f => f.id === 'ibkr').link), /open Reporting, then Flex Queries/); assert.equal(g.firms.find(f => f.id === 'vanguard').slug, 'VANGUARD');
});
test('with the switch on: steps, safety line, fallback and the degraded flag', async () => {
  await siteSet('broker_tools', { brokerNotes: true }); const g = await get(jane), m = n => g.more.find(b => b.name === n), f = i => g.firms.find(b => b.id === i);
  const k = m('Kraken').setup; assert.equal(k.auth, 'api_key'); assert.equal(k.slow, true); assert.equal(k.safety, SAFETY); assert.equal(k.trade.length, 1); assert.match(m('Kraken').link[2], /Paste there what you made at Kraken/);
  const ib = f('ibkr'); assert.equal(ib.setup.auth, 'api_key'); assert.equal(ib.link.length, 4); assert.doesNotMatch(ib.link.join(), /Flex/);
  assert.match(m('DEGIRO').setup.steps[0], /username and password at this broker/); assert.match(m('DEGIRO').setup.safety, /never asks/);
  assert.equal(m('NewCo').setup.fallback, FALLBACK); assert.deepEqual(m('NewCo').setup.links[0][1], 'https://newco.example/'); assert.ok(m('Odd').setup.links.every(l => l[1].startsWith('https://')));
  assert.equal(f('coinbase').setup.auth, 'oauth'); assert.deepEqual(f('coinbase').setup.steps, []); assert.equal(f('robinhood').setup, undefined); assert.equal(f('tradier').setup, undefined);
  assert.doesNotMatch(JSON.stringify(g), /SNAPTRADE_|Admin|Legal gate|\bowner\b/);
});
test('Admin names the notes that match no broker; Brightolio has no key field for a SnapTrade broker', async () => {
  const { snapAdmin } = await import('../src/ext/snaptrade.js'), row = (await snapAdmin({ test: true })).facts.find(x => /match no SnapTrade/.test(x[0])); assert.match(row[1], /Binance/); assert.doesNotMatch(row[1], /Kraken|Interactive/);
  const g = await get(jane); for (const b of [...g.more, ...g.firms.filter(f => f.how === 'snap')]) assert.ok(!b.connect && !JSON.stringify(b).includes('"fields"'), b.name);
  assert.equal((await jane('/snaptrade/start', { broker: 'KRAKEN', access: 'read', key: 'abc' })).status, 200); assert.doesNotMatch(JSON.stringify(F.calls.at(-1)[2]), /abc/);
  const form = readFileSync(new URL('../public/pages/addbroker.js', import.meta.url), 'utf8').match(/<form id="abSnap">.*?<\/form>/s)[0]; assert.doesNotMatch(form, /type="(password|text)"/);
});
