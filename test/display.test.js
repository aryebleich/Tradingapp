// PRO-03 (docs/PRO_SPEC.md): one design scale (U-01), one menu (U-02), search (U-04), the order checks (U-06)
// and the display settings (U-09).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { serve } from './client.js';
import { HIGH, CONTRAST, contrast, tokensCss, TEXT_SCALE, SPACE_SCALE } from '../src/core/design-tokens.js';
import * as DP from '../public/display.js';
import { shortBy, plainOrderError } from '../src/trading/ordererrors.js';
import { previewOf, checksOf } from '../src/trading/riskpreview.js';
import { checksHtml } from '../public/riskpreview.js';

globalThis.addEventListener ??= () => {}; // the glossary listens for clicks when it loads
const { rank, hits } = await import('../public/pages/search.js');
const srv = await serve(); after(() => srv.close());
const read = f => fs.readFileSync(f, 'utf8'), app = read('public/app.js');

test('U-01: font sizes come from the type scale, in the stylesheets and the pages', () => {
  const files = ['styles', 'theme', 'layout', 'aichat', 'comms'].map(f => `public/${f}.css`).concat(fs.readdirSync('public/pages').filter(f => f.endsWith('.js')).map(f => 'public/pages/' + f), 'public/app.js');
  const raw = files.flatMap(f => [...read(f).matchAll(/font-size: ?([\d.]+)px/g)].filter(m => +m[1] >= 10).map(m => `${f} ${m[0]}`));
  assert.deepEqual(raw, [], 'use a --t- token (DESIGN_SYSTEM.md)');
  assert.match(tokensCss('app'), /--lh-body: 1\.55;/); assert.doesNotMatch(tokensCss('site'), /--fs/);
});

test('U-01: green and red are for gains and losses; done and connected are teal', () => {
  const css = read('public/theme.css');
  for (const sel of ['.pill.ok {', '.dot.on {', '.switch input:checked + i {', '.result.done {']) { const i = css.indexOf(sel); assert.ok(i > 0, sel); const rule = css.slice(i, css.indexOf('}', i)); assert.match(rule, /var\(--ok/, sel); assert.doesNotMatch(rule, /var\(--gr/, sel); }
});

test('U-09: high contrast reaches 7:1 in light and dark; every choice has its rule', () => {
  for (const t of ['light', 'dark']) for (const [fg, bg] of CONTRAST) assert.ok(contrast(HIGH[t][fg], HIGH[t][bg]) >= 7, `${t} --${fg} on --${bg}: ${contrast(HIGH[t][fg], HIGH[t][bg]).toFixed(2)}`);
  const css = tokensCss('app');
  for (const [id, , v] of DP.CHOICES.text) if (id !== 'm') { assert.equal(TEXT_SCALE[id], v); assert.ok(css.includes(`[data-text="${id}"] { --fs: ${v}; }`)); }
  for (const [id] of DP.CHOICES.space) if (id !== 'normal') assert.ok(css.includes(`[data-space="${id}"] { --sp: ${SPACE_SCALE[id]}; }`));
  assert.match(css, /--t-in: max\(16px/, 'a form field never makes a phone zoom in');
  assert.match(read('public/theme.css'), /html\[data-motion="reduce"\]/);
});

test('U-09: only known choices are kept, here and on the account', async () => {
  assert.deepEqual(DP.clean({ text: 'xl', space: '"><script>', contrast: 'high' }), { ...DP.DEFAULTS, text: 'xl', contrast: 'high' });
  assert.deepEqual(DP.clean(null), DP.DEFAULTS);
  const c = srv.client(); await c.signup('display@example.com');
  assert.deepEqual((await c('/prefs/display', { value: { text: 'l', motion: 'reduce', junk: 1 } }, 'PUT')).body.value, { ...DP.DEFAULTS, text: 'l', motion: 'reduce' });
  assert.equal((await c('/prefs/display')).body.value.text, 'l');
  assert.equal((await srv.client()('/prefs/display')).status, 401);
});

test('U-02: every tool is in one menu group only', () => {
  const grab = name => { const i = app.indexOf(`const ${name} = `), j = app.indexOf('=', i) + 1; let d = 0, k = j; for (; k < app.length; k++) { if ('[{'.includes(app[k])) d++; else if (']}'.includes(app[k]) && !--d) break; } return Function(`return (${app.slice(j, k + 1)})`)(); };
  const NAV = grab('NAV'), CORE = grab('CORE'), HUBS = grab('HUBS'), all = [...CORE, ...NAV.flatMap(g => g[1])].flatMap(([k]) => (HUBS[k] ? HUBS[k][1].map(t => t[0]) : [k]));
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(NAV.map(g => g[0]), ['Trade', 'Charts', 'Scan', 'Options', 'Research', 'Automate', 'Invest', 'Account']);
  for (const k of ['trade', 'positions', 'orders', 'retirement', 'watchlists', 'settings']) assert.ok(all.includes(k), k);
  // MB-08: Home (only when a member picks the earlier bar), Watchlist, Charts, Trade, Positions, Orders and Menu.
  assert.equal(read('public/app.html').match(/<nav id="tabs"[\s\S]*?<\/nav>/)[0].match(/<a /g).length, 7);
});

test('U-04: a name match comes before a related word, and short words match word starts only', () => {
  assert.ok(hits('relative strength index (rsi)', ['rsi'])); assert.ok(!hits('diversification', ['rsi'])); assert.ok(hits('diversification', ['versif']));
  assert.ok(rank('Options', ['options']) < rank('Options lab', ['options'])); assert.ok(rank('Options lab', ['options']) < rank('Futures and options', ['options'])); assert.equal(rank('Theme', ['dark']), 4);
  const js = read('public/pages/search.js'); for (const s of ['Recent', 'Tools', 'Settings', 'Indicators', 'Help', 'Glossary']) assert.ok(js.includes(`sec('${s}'`), s);
  assert.match(js, /addEventListener\('qp:signout', forget\)/, 'signing out forgets the recent list');
});

test('U-06: errors say what to change', () => {
  assert.equal(shortBy(1312, 1000), 'You need $312 more buying power. This order costs about $1,312 and the account has $1,000.');
  assert.match(shortBy(1000.4, 1000), /^You need \$1 more/); assert.equal(shortBy(1000, 1000), null); assert.match(shortBy(10, -5), /has \$0\.$/);
  assert.match(plainOrderError('insufficient buying power', { buying_power: '1000', cost_basis: '1312' }), /^You need \$312 more/);
  assert.match(plainOrderError('insufficient buying power'), /Not enough buying power/);
  assert.match(plainOrderError('insufficient qty available for order (requested: 10, available: 4)', { available: '4', held_for_orders: '6' }), /Only 4 can be sold.*6 are held for open orders/);
  assert.match(plainOrderError('asset "BRK.A" is not fractionable'), /whole shares/);
  assert.equal(plainOrderError('something new'), 'something new');
});

test('U-06: buying power and the checks before the button', async () => {
  const acct = { equity: 10000, cash: 1000, positions: [{ symbol: 'SPY', qty: 10, value: 1000 }] };
  const p = previewOf({ symbol: 'XYZ', qty: 13.12, entry: 100, stop: 95, acct, power: 1000 }); p.rules = { blocked: null, notes: [] };
  assert.equal(p.power.after, -312); let k = Object.fromEntries(checksOf(p).map(c => [c.key, c]));
  assert.equal(k.power.state, 'stop'); assert.match(k.power.text, /You need \$312 more/); assert.equal(k.limits.state, 'ok'); assert.match(k.stop.text, /\$65\.60, 0\.66% of the account/);
  p.checks = checksOf(p); const h = checksHtml(p); assert.match(h, /✕/); assert.match(h, /In the way: /); assert.match(h, /✓/);
  const s = previewOf({ symbol: 'SPY', side: 'sell', qty: 10, entry: 100, acct, power: 0 }); s.rules = { blocked: null, notes: [] };
  k = Object.fromEntries(checksOf(s).map(c => [c.key, c])); assert.equal(k.power.state, 'ok'); assert.equal(k.stop, undefined, 'a sale that closes needs no stop');
  assert.equal(previewOf({ symbol: 'XYZ', qty: 1, entry: 100, acct }).power, null, 'an account that does not say is not guessed');
  // The route, on the practice account; with margin on it can hold twice its equity.
  const c = srv.client(); await c.signup('checks@example.com');
  const body = { account: 'paper', symbol: 'SPY', side: 'buy', notional: 150000 };
  let r = (await c('/risk/preview', body)).body; assert.match(r.checks[0].text, /You need \$50,000 more/);
  assert.match((await c('/orders', { ...body })).body.error, /You need \$[\d,]+ more buying power/);
  await c('/shortdesk/margin', { account: 'paper', on: true }, 'PUT');
  r = (await c('/risk/preview', body)).body; assert.equal(r.checks[0].state, 'ok'); assert.equal(r.power.after, 50000);
});

test('U-06: every ticket that sends a plain order shows the checks', () => {
  assert.match(app, /liveChecks\(\$\('#qChecks', t\)/); assert.match(read('public/pages/trading.js'), /liveChecks\(H\.\$\('#tkChecks', box\)/);
  assert.match(read('public/pages/workspace.js'), /risk: v\.account === 'smart' \? null/); assert.match(read('public/pages/hotkeys.js'), /risk: \{ symbol, side: act/);
});
