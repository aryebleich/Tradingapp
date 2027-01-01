// SECT-01: the owner's switch for every section (Admin → Sections).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serve } from './client.js';
import { SECTIONS, PAGES, ALWAYS } from '../src/admin/sections.js';
import { isOff } from '../public/sections.js';

const srv = await serve(); after(() => srv.close());
const admin = srv.client(); await admin.signup('sections-owner@example.com'); // the first account is the owner
const member = srv.client(); await member.signup('sections-member@example.com');
const app = fs.readFileSync('public/app.js', 'utf8');
// The two pages with their own switches (BTOOL-01, test/brokertools.test.js) are left out here.
const hide = async c => (await c('/auth/me')).body.user.hide.filter(p => !['allbrokers', 'brightcash', 'debitcard', 'aimanager'].includes(p));

test('the switches are the same sections as the menu, tab by tab', () => {
  const grab = (name, end) => { const i = app.indexOf(`const ${name} = `); return new Function(`return ${app.slice(i + `const ${name} = `.length, app.indexOf(end, i) + end.length - 1)}`)(); };
  const CORE = grab('CORE', ']];'), BIZ = grab('BIZ_NAV', ']]];').slice(0, 2), NAV = grab('NAV', '\n];'), HUBS = grab('HUBS', '\n};');
  const want = [['Home', [...CORE, ['extras', 'My tools']]], ...NAV, BIZ].map(([g, items]) => [g, items.map(([k, t]) => (HUBS[k] ? [k, t, HUBS[k][1]] : [k, t]))]);
  assert.deepEqual(SECTIONS, want, 'a new menu entry or tab also needs its switch in src/admin/sections.js');
  assert.equal(new Set(PAGES).size, PAGES.length);
});

test('only admins read or change the switches', async () => {
  assert.equal((await srv.client()('/admin/sections')).status, 401);
  assert.equal((await member('/admin/sections')).status, 403);
  assert.equal((await member('/admin/sections', { preset: 'none' }, 'PUT')).status, 403);
  assert.deepEqual(await hide(member), [], 'nothing is off to begin with');
});

test('a switch turns one page off and on for members', async () => {
  const r = await admin('/admin/sections', { pages: ['levtrio', 'scanner'], on: false }, 'PUT');
  assert.equal(r.status, 200); assert.equal(r.body.offCount, 2);
  assert.deepEqual((await hide(member)).sort(), ['levtrio', 'scanner']);
  await admin('/admin/sections', { pages: ['levtrio'], on: true }, 'PUT');
  assert.deepEqual(await hide(member), ['scanner']);
  // Nothing but the page is hidden: the section's own data still answers.
  assert.equal((await member('/orders?account=paper')).status, 200);
});

test('the pages people need to cancel, lock or delete an account stay on', async () => {
  assert.deepEqual(Object.keys(ALWAYS), ['dashboard', 'funding', 'settings', 'security']);
  assert.equal((await admin('/admin/sections', { pages: ['funding'], on: false }, 'PUT')).status, 400);
  await admin('/admin/sections', { preset: 'none' }, 'PUT');
  const off = await hide(member);
  assert.equal(off.length, PAGES.length - 8); for (const k of Object.keys(ALWAYS)) assert.ok(!off.includes(k), k);
});

test('the video choice keeps the connect and order pages; all on clears it', async () => {
  await admin('/admin/sections', { preset: 'video' }, 'PUT');
  const off = await hide(member);
  for (const k of ['accounts', 'account', 'trade', 'orders', 'positions', 'chart', 'watchlists']) assert.ok(!off.includes(k), k);
  for (const k of ['levtrio', 'bots', 'marketplace', 'ai', 'options']) assert.ok(off.includes(k), k);
  await admin('/admin/sections', { preset: 'all' }, 'PUT');
  assert.deepEqual(await hide(member), []);
});

test('unknown sections and choices are refused', async () => {
  for (const b of [{ pages: ['nope'], on: false }, { pages: ['admin-sections'], on: false }, { pages: [], on: false }, { pages: ['ai'] }, { preset: 'x' }, {}]) assert.equal((await admin('/admin/sections', b, 'PUT')).status, 400, JSON.stringify(b));
});

test('detail pages follow the page they open from', () => {
  assert.equal(isOff(['strategies'], 'strategy'), true); assert.equal(isOff(['ofi'], 'speedlab'), true); assert.equal(isOff(['playbooks'], 'playbook'), true);
  assert.equal(isOff(['account'], 'open-account'), true); assert.equal(isOff([], 'ai'), false); assert.equal(isOff(undefined, 'ai'), false);
});

test('the files a member loads carry no setup wording for this', () => {
  for (const f of ['public/sections.js', 'public/pages/sections.js']) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /Alpaca|preset: 'video'|switch any section/i, f);
});
