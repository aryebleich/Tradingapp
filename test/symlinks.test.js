// LINK-01: from any symbol page to the next step for the same symbol, and the open section's tools in the menu.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cleanSym, steps, tools, chartLink } from '../public/symlinks.js';

const app = fs.readFileSync('public/app.js', 'utf8');
const names = l => l.map(([, t]) => t), hrefs = l => l.map(([h]) => h);

test('a symbol is cleaned before it goes in a link', () => {
  assert.equal(cleanSym(' ko '), 'KO'); assert.equal(cleanSym('BRK.B'), 'BRK.B'); assert.equal(cleanSym('btc/usd'), 'BTC/USD');
  assert.equal(cleanSym('KO270115C00070000'), 'KO', 'an option contract gives its stock');
  for (const x of ['', null, '"><img src=x>', 'KO&tab=mine', 'A'.repeat(40), '../admin']) assert.equal(cleanSym(x), '', String(x));
});

test('every symbol page leads to the others, for the same symbol, and never to itself', () => {
  assert.deepEqual(names(steps('chart', 'KO')), ['Trade', 'Option chain', 'Strategy builder', 'Analyze', 'Orders', 'Positions']);
  assert.deepEqual(names(steps('trade', 'KO')), ['Chart', 'Option chain', 'Strategy builder', 'Analyze', 'Orders', 'Positions']);
  assert.deepEqual(names(steps('options', 'KO')), ['Chart', 'Trade', 'Strategy builder', 'Analyze', 'Orders', 'Positions']);
  assert.deepEqual(names(steps('optionslab', 'KO')), ['Chart', 'Trade', 'Option chain', 'Analyze', 'Orders', 'Positions']);
  for (const p of ['chart', 'trade', 'options', 'optionslab', 'analyze']) for (const h of hrefs(steps(p, 'KO')).slice(0, -2)) assert.match(h, /=KO(&|$)/, h);
  assert.deepEqual(steps('settings', 'KO'), []); assert.deepEqual(steps('chart', ''), []);
});

test('a coin has no option links, and a section switched off has no link', () => {
  assert.deepEqual(names(steps('chart', 'BTC/USD')), ['Trade', 'Orders', 'Positions']);
  assert.equal(steps('chart', 'BTC/USD')[0][0], 'trade?symbol=BTC%2FUSD');
  assert.ok(!names(steps('chart', 'KO', h => /^options/.test(h))).some(t => /Option|Strategy/.test(t)));
  assert.deepEqual(tools('chart', 'chart', null, h => h !== 'chart'), [], 'one tool left is no list');
});

test('the open section shows its tools under its menu entry, with one marked and the symbol kept', () => {
  const o = tools('options', 'options/optionslab', 'scan', undefined, 'KO');
  assert.equal(o.length, 6); assert.deepEqual(o.filter(x => x.on).map(x => x.t), ['Income scanner']);
  assert.equal(o[0].href, 'options?tab=chain&underlying=KO'); assert.equal(o[4].href, 'options/optionslab?tab=scan&symbol=KO');
  assert.deepEqual(tools('options', 'options', null).filter(x => x.on).map(x => x.t), ['Option chain'], 'without a tab, the first one');
  assert.deepEqual(tools('chart', 'chart/marketreplay', null).filter(x => x.on).map(x => x.t), ['Market replay']);
  assert.deepEqual(tools('dashboard', 'dashboard', null), []);
});

test('the pages draw them, and every address is a page of the app', () => {
  assert.match(app, /addSteps\(view, page/); assert.match(app, /drawTools\(\$\('#nav'\), entry, route/);
  const all = [...hrefs(steps('analyze', 'KO')), ...hrefs(steps('chart', 'KO')), ...tools('chart', 'chart').map(x => x.href), ...tools('options', 'options').map(x => x.href)];
  for (const h of all) assert.ok(app.includes(`['${h.split('?')[0].split('/').pop()}'`), h);
  assert.match(chartLink('KO270115C00070000'), /href="#\/chart\?symbol=KO" aria-label="Chart of KO"/); assert.equal(chartLink('"><img>'), '');
  for (const f of ['trading', 'simple']) assert.match(fs.readFileSync(`public/pages/${f}.js`, 'utf8'), /chartLink\(/, f);
});
