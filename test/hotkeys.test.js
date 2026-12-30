// HOTKEY-01 (registry T-16): trading hotkeys. Off by default; on practice money Buy and Sell send at
// once; real money needs its own switch and then always opens the review; keys are checked.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const HK = await import('../public/pages/hotkeys.js');
const ev = (key, code, mods = {}) => ({ key, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });

test('settings: off by default, quantity and keys checked', () => {
  const d = HK.clean(null);
  assert.equal(d.on, false); assert.equal(d.live, false); assert.equal(d.qty, 1);
  assert.deepEqual(d.keys, { buy: 'Shift+B', sell: 'Shift+S', cancel: 'Shift+X', flatten: 'Shift+F', ticket: 'Shift+T' });
  assert.equal(HK.clean({ qty: -5 }).qty, 1); assert.equal(HK.clean({ qty: 1e9 }).qty, 1); assert.equal(HK.clean({ qty: 2.5 }).qty, 2.5);
  assert.equal(HK.clean({ on: 'yes' }).on, false, 'only true turns them on');
  assert.equal(HK.clean({ keys: { buy: 'Ctrl+W' } }).keys.buy, 'Shift+B', 'a refused key falls back');
});

test('keys: Shift or Alt with a letter or number, or F-keys; never Ctrl/Cmd or a plain letter', () => {
  assert.equal(HK.keyName(ev('B', 'KeyB', { shiftKey: true })), 'Shift+B');
  assert.equal(HK.keyName(ev('!', 'Digit1', { shiftKey: true, altKey: true })), 'Alt+Shift+1');
  assert.equal(HK.keyName(ev('Shift', 'ShiftLeft', { shiftKey: true })), '');
  for (const k of ['Shift+B', 'Alt+7', 'Alt+Shift+Q', 'F2', 'F10']) assert.ok(HK.allowed(k), k);
  for (const k of ['B', 'Ctrl+B', 'Meta+K', 'Ctrl+Shift+B', 'F5', 'F11', 'F12', 'Shift+Enter', 'Shift+Shift+B', '']) assert.ok(!HK.allowed(k), k);
  const cfg = HK.clean({});
  assert.equal(HK.actionFor(cfg, 'Shift+S'), 'sell'); assert.equal(HK.actionFor(cfg, 'Shift+Q'), null);
});

test('the symbol on screen: the address first, then the ticket; never a made-up one', () => {
  const doc = v => ({ querySelector: () => (v == null ? null : { value: v }) });
  assert.equal(HK.currentSymbol(doc(null), '#/trade?symbol=aapl'), 'AAPL');
  assert.equal(HK.currentSymbol(doc('msft'), '#/dashboard'), 'MSFT');
  assert.equal(HK.currentSymbol(doc('BTC/USD'), '#/dashboard'), 'BTC/USD');
  assert.equal(HK.currentSymbol(doc(null), '#/dashboard'), '');
  assert.equal(HK.currentSymbol(doc('<img>'), '#/x'), '');
});

test('the hint shows only while on, escaped', () => {
  assert.equal(HK.hintHtml(HK.clean({})), '');
  const h = HK.hintHtml(HK.clean({ on: true, qty: 5 }));
  assert.match(h, /Hotkeys on: <kbd>Shift\+B<\/kbd> buy 5/); assert.match(h, /href="#\/active"/);
});

// A fake app: which calls the hotkey made.
const fake = (acct, { review = true } = {}) => {
  const calls = [];
  globalThis.location = { hash: '#/trade?symbol=AAPL' };
  const node = () => ({ children: [], className: '', innerHTML: '', classList: { add() {}, remove() {} }, setAttribute() {}, append(c) { this.children.push(c); }, addEventListener() {}, querySelector: () => ({}), remove() {} });
  const toasts = [];
  globalThis.document = { querySelector: () => null, getElementById: () => null, createElement: () => node(), body: { classList: { contains: () => false }, append: t => toasts.push(t) } };
  globalThis.requestAnimationFrame = () => 0;
  return { calls, H: { state: { account: acct.id }, accounts: async () => [acct], api: async (p, o) => { calls.push(['api', p, o?.body || o?.method || null]); return []; }, reviewOrder: async x => { calls.push(['review', x.okText]); return review; }, render: () => {} } };
};
const done = () => { delete globalThis.location; delete globalThis.document; delete globalThis.requestAnimationFrame; };

test('practice money: Buy sends a market order for the set shares at once, no review', async () => {
  const { calls, H } = fake({ id: 'paper', connected: true });
  try { await HK.runHotkey('buy', { on: true, qty: 3 }, H); } finally { done(); }
  assert.deepEqual(calls, [['api', '/orders', { account: 'paper', symbol: 'AAPL', side: 'buy', qty: 3, type: 'market' }]]);
});

test('real money: nothing without its own switch; with it, the review comes first and Cancel stops it', async () => {
  const live = { id: 'tradier', connected: true, live: true };
  let f = fake(live);
  try { await HK.runHotkey('sell', { on: true, live: false }, f.H); } finally { done(); }
  assert.equal(f.calls.filter(c => c[0] === 'api').length, 0, 'no order without the real-money switch');
  f = fake(live, { review: false });
  try { await HK.runHotkey('sell', { on: true, live: true }, f.H); } finally { done(); }
  assert.deepEqual(f.calls, [['review', 'Place order']], 'the review opened and nothing was sent');
  f = fake(live, { review: true });
  try { await HK.runHotkey('buy', { on: true, live: true, qty: 2 }, f.H); } finally { done(); }
  assert.deepEqual(f.calls.map(c => c[0]), ['review', 'api']);
});

test('Cancel all asks first, even on practice money', async () => {
  const f = fake({ id: 'paper', connected: true }, { review: false });
  try { await HK.runHotkey('cancel', { on: true }, f.H); } finally { done(); }
  assert.deepEqual(f.calls, [['review', 'Cancel all orders']]);
});

test('wired in: the app starts them, both tickets show the hint, the Active desk has the settings', () => {
  const app = fs.readFileSync('public/app.js', 'utf8');
  assert.match(app, /HK\.startHotkeys\(shared\)/); assert.match(app, /\$\{HK\.hintHtml\(\)\}/);
  assert.match(fs.readFileSync('public/pages/trading.js', 'utf8'), /\$\{hotkeyHint\(\)\}/);
  const g = fs.readFileSync('public/pages/growth.js', 'utf8');
  assert.match(g, /HK\.settingsCard\(\)/); assert.match(g, /HK\.wireSettings\(out\)/);
  const hk = fs.readFileSync('public/pages/hotkeys.js', 'utf8');
  assert.match(hk, /dialog\[open\]/); assert.match(hk, /INPUT\|TEXTAREA\|SELECT/); // never while typing or in a dialog
  assert.match(hk, /closeAllBtn/); // Close all uses the header's typed confirmation
});
