// Pricing: the plan comparison in the app (/config compare, src/trading/fees.js COMPARE) is the same table as
// the homepage's (scripts/home.py MATRIX), and no plan is called "most popular" without data behind it.
import '../server.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { COMPARE, PLANS } from '../src/trading/fees.js';

test('the app and the homepage compare the plans with the same rows', () => {
  const py = fs.readFileSync('scripts/home.py', 'utf8');
  const block = py.slice(py.indexOf('MATRIX = ['), py.indexOf('\n]\n', py.indexOf('MATRIX = [')));
  const rows = [...block.matchAll(/^ \((.+)\),?$/gm)].map(m => JSON.parse('[' + m[1].replace(/'/g, '"').replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false') + ']').map(v => (typeof v === 'string' ? v.replace(/&amp;/g, '&') : v)));
  assert.equal(rows.length, COMPARE.length);
  assert.deepEqual(rows.map(r => [r[0], r[1], r[4]]), COMPARE, 'Starter, and Pro with the top column');
});

test('plans are labelled "Recommended", never "Most popular"', () => {
  for (const f of ['public/app.js', 'scripts/home.py', 'public/index.html', 'public/yi.html']) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /Most popular/, f);
});

test('Free / Pro / Premium labels and the research & AI rows match the server checks', async () => {
  const { TIERS, GROWTH_COMPARE } = await import('../src/trading/fees.js');
  assert.deepEqual(TIERS, { free: 'Free', pro: 'Pro', elite: 'Premium', ultimate: 'Premium' });
  for (const r of GROWTH_COMPARE) assert.equal(r.length, 3, r[0]);
  const row = name => GROWTH_COMPARE.find(r => r[0] === name).slice(1);
  assert.equal(row('AI intraday trading')[0], 'Paper'); assert.match(row('AI intraday trading')[1], /real money/); // paper for everyone, real money Elite (PAPER-02, src/market/intraday.js)
  assert.match(row('AI morning picks')[0], /Paper/); assert.match(row('AI morning picks')[1], /Paper/); // paper for everyone (PAPER-02, src/market/newspicks.js)
  assert.equal(row('Diversification suggestions with previews')[0], '1'); // free gets one (src/wealth/diversify.js)
  assert.ok(!GROWTH_COMPARE.flat().some(x => typeof x === 'string' && /guarantee|risk-free/i.test(x)));
});

test('one paid plan (owner, 2026-12-22): Pro has everything, the homepage lists the same, older plans keep working', async () => {
  const { shownPlans } = await import('../src/trading/fees.js'), { ON_SALE, tierOf } = await import('../src/billing/sale.js');
  const { STRATEGY_LIMITS, planOf } = await import('../src/rotation/routes.js'), { HOOK_LIMITS } = await import('../src/trading/signals.js');
  assert.deepEqual(ON_SALE, ['pro']);
  assert.deepEqual([tierOf('free'), tierOf('pro'), tierOf('elite')], ['free', 'ultimate', 'ultimate']);
  // What the plan says is what the server gives.
  const l = STRATEGY_LIMITS[planOf({ plan: 'pro', plan_status: 'active' })], text = PLANS.pro.features.join('; ');
  assert.ok(l.aiLiveOrders); assert.match(text, new RegExp(`${l.auto} automatic strategies & ${HOOK_LIMITS[tierOf('pro')]} webhooks`));
  assert.equal(planOf({ plan: 'pro', plan_status: 'canceled' }), 'free', 'a lapsed plan has no paid features');
  const home = fs.readFileSync('public/index.html', 'utf8').replace(/&amp;/g, '&');
  for (const f of PLANS.pro.features) assert.ok(home.includes(`<li>${f}</li>`), f);
  assert.deepEqual(Object.keys(shownPlans(PLANS, 'free')), ['free', 'pro']);
  const own = shownPlans(PLANS, 'elite'); assert.equal(own.elite.legacy, true); assert.equal(own.elite.name, 'Elite'); assert.ok(!own.ultimate);
});

test('the owner\'s price order is entered once and never overrides Admin → Prices', async () => {
  const P = await import('../src/billing/prices.js'), { run, one } = await import('../src/core/db.js');
  await run('DELETE FROM prices'); await P.loadPrices(true);
  assert.equal(await P.applyOwnerOrder(), true); assert.deepEqual([PLANS.pro.monthly, PLANS.pro.yearly, PLANS.pro.currency], [9, null, 'USD']);
  assert.equal((await one("SELECT COUNT(*) n FROM audit_log WHERE event = 'price_set'")).n, 1);
  await P.setPrice({ email: 'o@example.com' }, { item: 'plan:pro:month', amount: 12, currency: 'USD' });
  assert.equal(await P.applyOwnerOrder(), false); assert.equal(PLANS.pro.monthly, 12);
  await run('DELETE FROM prices'); await P.loadPrices(true);
});
