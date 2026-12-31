// Trading hotkeys (HOTKEY-01, registry T-16): Buy, Sell, Cancel all open orders and Close all
// positions from the keyboard. Off by default and set up on the Active trading desk (#/active).
//  • Practice money and test money: Buy and Sell send a market order for the set number of shares at
//    once. Cancel all and Close all always ask first.
//  • Real money: off unless "Also on real-money accounts" is on. Even then, every hotkey opens the
//    same review as the ticket ("Place order"), and the server's step-up check still applies.
//  • Close and Reverse (X-01) act on the stock on screen, always ask first, and Reverse is for practice and test money only.
//  • ? shows every key.
//  • A key never fires while you type in a box or while a dialog is open.
// The settings stay on this device (localStorage), like the other per-device trading settings.
import * as FX from '../fx.js';

const KEY = 'qp_hotkeys';
export const ACTIONS = [['buy', 'Buy'], ['sell', 'Sell'], ['cancel', 'Cancel all open orders'], ['close', 'Close the stock on screen'], ['reverse', 'Reverse the stock on screen'], ['flatten', 'Close all positions'], ['more', 'Double the shares per order'], ['less', 'Halve the shares per order'], ['ticket', 'Open a quick ticket']];
export const DEFAULTS = { on: false, live: false, qty: 1, keys: { buy: 'Shift+B', sell: 'Shift+S', cancel: 'Shift+X', close: 'Shift+C', reverse: 'Shift+R', more: 'Shift+U', less: 'Shift+D', flatten: 'Shift+F', ticket: 'Shift+T' } };
const MAX_QTY = 100000;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// The saved settings, checked: unknown fields dropped, a sane quantity, keys that are allowed.
export function clean(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const qty = +r.qty > 0 && +r.qty <= MAX_QTY ? Math.round(+r.qty * 1e4) / 1e4 : DEFAULTS.qty;
  const keys = { ...DEFAULTS.keys };
  const own = a => typeof r.keys?.[a] === 'string' && allowed(r.keys[a]);
  for (const [a] of ACTIONS) if (own(a)) keys[a] = r.keys[a];
  // A key the member already gave to one action never also starts another one: the newer action has no key until it gets one.
  for (const [a] of ACTIONS) if (!own(a) && ACTIONS.some(([b]) => b !== a && own(b) && keys[b] === keys[a])) keys[a] = '';
  return { on: r.on === true, live: r.live === true, qty, keys };
}
export function load() { try { return clean(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { return clean(null); } }
export function save(cfg) { const c = clean(cfg); try { localStorage.setItem(KEY, JSON.stringify(c)); } catch {} return c; }

// "Shift+B", "Alt+Shift+1", "F2" from a key event; '' for a lone modifier.
export function keyName(e) {
  const k = e.key;
  if (!k || ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Dead', 'Unidentified'].includes(k)) return '';
  const base = /^Key[A-Z]$/.test(e.code || '') ? e.code.slice(3) : /^Digit\d$/.test(e.code || '') ? e.code.slice(5) : k.length === 1 ? k.toUpperCase() : k;
  return [e.ctrlKey && 'Ctrl', e.metaKey && 'Meta', e.altKey && 'Alt', e.shiftKey && 'Shift', base].filter(Boolean).join('+');
}
// Shift or Alt with a letter or digit, or F1–F4 and F6–F10. Never Ctrl or Cmd (the browser's own
// shortcuts: close tab, reload…), and never a plain letter, which is too easy to hit by accident.
export function allowed(name) {
  const parts = String(name || '').split('+'), base = parts.pop(), mods = parts;
  if (/^F([1-46-9]|10)$/.test(base) && !mods.length) return true;
  if (!/^[A-Z0-9]$/.test(base) || !mods.length) return false;
  return mods.every(m => m === 'Shift' || m === 'Alt') && new Set(mods).size === mods.length;
}
export const actionFor = (cfg, name) => (name && ACTIONS.find(([a]) => cfg.keys[a] === name) || [])[0] || null;
/** The next size up or down; doubles and halves, never under one share. */
export const stepQty = (qty, up) => (up ? Math.min(MAX_QTY, qty * 2) : qty <= 1 ? qty : Math.max(1, Math.floor(qty / 2)));

// The symbol on screen: the address (?symbol=), else the order ticket's symbol box.
export function currentSymbol(doc = document, hash = location.hash) {
  const q = new URLSearchParams(hash.split('?')[1] || '').get('symbol');
  const t = doc.querySelector('#ticket [name=symbol]')?.value;
  const s = String(q || t || '').trim().toUpperCase();
  return /^[A-Z][A-Z0-9.]{0,9}(\/[A-Z]{2,5})?$/.test(s) ? s : '';
}

// The short line on the tickets while hotkeys are on.
export function hintHtml(cfg = load()) {
  if (!cfg.on) return '';
  return `<p class="mu small-print hk-hint" data-hk>Hotkeys on: ${['buy', 'sell', 'close', 'cancel'].filter(a => cfg.keys[a]).map(a => `<kbd>${esc(cfg.keys[a])}</kbd> ${a === 'buy' || a === 'sell' ? `${a} ${cfg.qty}` : a === 'cancel' ? 'cancel all' : 'close this stock'}`).join(' · ')} · <kbd>?</kbd> all keys. <a href="#/active">Change</a></p>`;
}

let H = null, busy = false;
export function startHotkeys(helpers) {
  H = helpers;
  addEventListener('keydown', onKey);
}
async function onKey(e) {
  if (e.repeat || busy || !H?.me?.()) return;
  const cfg = load(); if (!cfg.on) return;
  const t = e.target;
  if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
  if (document.querySelector('dialog[open]')) return;
  if (e.key === '?' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); return void showKeys(cfg); }
  const act = actionFor(cfg, keyName(e)); if (!act) return;
  e.preventDefault();
  busy = true;
  try { await run(act, cfg); } catch (err) { FX.toast({ kind: 'reject', title: 'Hotkey not done', body: err.message }); } finally { busy = false; }
}
// For the tests: one hotkey action with the given helpers.
export const runHotkey = (act, cfg, helpers) => { H = helpers; return run(act, clean(cfg)); };
/** Every key in one small window; Escape or Close leaves it. */
function showKeys(cfg) {
  const d = document.createElement('dialog'); d.className = 'secure hk-keys'; d.setAttribute('aria-labelledby', 'hkKeysT');
  d.innerHTML = `<h2 id="hkKeysT">Your hotkeys</h2><table class="slim nostack"><tr><th>Key</th><th>What it does</th></tr>${ACTIONS.map(([a, n]) => `<tr><td>${cfg.keys[a] ? `<kbd>${esc(cfg.keys[a])}</kbd>` : 'No key'}</td><td>${n}${a === 'buy' || a === 'sell' ? ` ${cfg.qty}` : ''}</td></tr>`).join('')}<tr><td><kbd>?</kbd></td><td>This list</td></tr></table><div class="row"><a href="#/active">Change the keys</a><button type="button" class="ghost" data-x>Close</button></div>`;
  document.body.append(d); d.onclose = () => d.remove(); d.querySelector('[data-x]').onclick = () => d.close(); d.querySelector('a').onclick = () => d.close(); d.showModal();
}
const heldIn = async (account, symbol) => { const p = ((await H.api('/account?account=' + encodeURIComponent(account), { fresh: true })).positions || []).find(x => String(x.symbol).replace('/', '') === symbol.replace('/', '')); return +p?.qty || 0; };
const wait = ms => new Promise(r => setTimeout(r, ms));
/** Closes the stock on screen; reverse: then opens the same size the other way, once the close has filled. */
async function closeOne(account, acct, symbol, reverse, tries = 12) {
  if (reverse && acct.live !== false) return FX.toast({ kind: 'info', title: 'Reverse is for practice and test money', body: 'With real money, close the position first and then use the ticket.' });
  const held = await heldIn(account, symbol), n = Math.abs(held), after = held > 0 ? 'sell' : 'buy';
  if (!held) return FX.toast({ kind: 'info', title: `You hold no ${symbol} here`, body: 'There is nothing to close in this account.' });
  if (reverse && held > 0) { // everything a short needs is checked before anything is closed
    if (symbol.includes('/')) return FX.toast({ kind: 'info', title: 'Not reversed', body: 'Crypto cannot be sold short. Nothing was sent.' });
    if (account !== 'paper' && !Number.isInteger(n)) return FX.toast({ kind: 'info', title: 'Not reversed', body: 'Only whole shares can be sold short. Nothing was sent.' });
    if ((await H.api('/shortdesk/margin?account=' + encodeURIComponent(account), { fresh: true }).catch(() => null))?.status !== 'on') return FX.toast({ kind: 'info', title: 'Reverse needs margin', body: 'Selling short works only with margin switched on. Nothing was sent.', href: '#/margin' });
  }
  const rows = [['Close', `${after === 'sell' ? 'Sell' : 'Buy back'} all ${n} ${symbol} · Market`], ...(reverse ? [['Then', after === 'sell' ? `Sell short ${n} ${symbol} · Market. A short loses money when the price rises, and the loss has no limit.` : `Buy ${n} ${symbol} · Market`]] : []), ['Also', `Open ${symbol} orders are cancelled`], ['Mode', acct.live ? 'Live: real money' : account === 'paper' ? 'Paper: practice money' : 'Test money at your brokerage']];
  if (!(await H.reviewOrder({ account, title: reverse ? `Reverse ${symbol}?` : `Close ${symbol}?`, rows, okText: reverse ? 'Close and reverse' : 'Close position' }))) return;
  const x = await H.api('/positions/close-symbol', { body: { account, symbol } });
  // The second order is exactly what was shown in the review; if the close was for another size, it is not sent.
  if (reverse && (x?.closed === false || +x?.qty !== n || x.side !== after)) FX.toast({ kind: 'info', title: 'Not reversed', body: `Your ${symbol} position changed in the meantime. It was closed and the second order was not sent.`, href: '#/positions' });
  else if (reverse) {
    let left = await heldIn(account, symbol); for (let i = 0; left && i < tries; i++) { await wait(700); left = await heldIn(account, symbol); }
    if (left) FX.toast({ kind: 'info', title: 'Not reversed', body: `The order that closes ${symbol} was sent but has not filled yet, so the second order was not sent.`, href: '#/orders' });
    else try { await H.api('/orders', { body: { account, symbol, side: after, qty: n, type: 'market', ...(after === 'sell' ? { allowShort: true } : {}) } }); }
    catch (e) { setTimeout(() => H.render({ quiet: true }), 900); throw new Error(`Your ${symbol} position was closed, but the second order was refused: ${e.message}`); }
  }
  setTimeout(() => H.render({ quiet: true }), 900);
}
async function run(act, cfg) {
  if (act === 'more' || act === 'less') { const c = save({ ...cfg, qty: stepQty(cfg.qty, act === 'more') }); for (const t of document.querySelectorAll?.('[data-hk]') || []) t.outerHTML = hintHtml(c); const q = document.querySelector('#hkCard [name=qty]'); if (q) q.value = c.qty; return FX.toast({ kind: 'info', title: `Hotkeys now trade ${c.qty} ${c.qty === 1 ? 'share' : 'shares'}` }); }
  const account = H.state.account;
  const acct = (await H.accounts(false, true)).find(a => a.id === account) || { id: account };
  if (act === 'ticket') { const s = currentSymbol(); return s ? H.quickOrder(s) : FX.toast({ kind: 'info', title: 'Open a stock first', body: 'The quick ticket opens for the stock on screen.' }); } // sends nothing by itself
  if (acct.live && !cfg.live) { FX.toast({ kind: 'info', title: 'Hotkeys are for practice money', body: 'Turn on "Also on real-money accounts" on the Active trading desk to use them here.', href: '#/active' }); return; }
  if (act === 'flatten') { document.getElementById('closeAllBtn')?.click(); return; } // the header's own typed confirmation
  if (act === 'cancel') return cancelAll(account, acct);
  const symbol = currentSymbol();
  if (!symbol) { FX.toast({ kind: 'info', title: 'Open a stock first', body: 'Hotkeys trade the stock on the Trade page or in the ticket.' }); return; }
  if (act === 'close' || act === 'reverse') return closeOne(account, acct, symbol, act === 'reverse');
  const body = { account, symbol, side: act, qty: cfg.qty, type: 'market' };
  if (acct.live && !(await H.reviewOrder({ account, title: 'Hotkey order', rows: [['Order', `${act.toUpperCase()} ${cfg.qty} shares of ${symbol} · Market`], ['Mode', 'Live: real money']], risk: { symbol, side: act, qty: +cfg.qty }, okText: 'Place order' }))) return;
  await H.api('/orders', { body }); // the toast comes from the order call itself (public/fx.js)
  setTimeout(() => H.render({ quiet: true }), 900);
}
async function cancelAll(account, acct) {
  const ok = await H.reviewOrder({ account, title: 'Cancel all open orders?', rows: [['Action', 'Cancel every open order'], ['Mode', acct.live ? 'Live: real money' : account === 'paper' ? 'Paper: practice money' : 'Test money at your brokerage']], okText: 'Cancel all orders' });
  if (!ok) return;
  let n = 0;
  if (account === 'paper') {
    const list = await H.api('/orders?account=paper');
    for (const o of list.filter(o => o.orderId && /open|new|accepted|pending|waiting/i.test(o.status || ''))) { await H.api('/paper/orders/' + encodeURIComponent(o.orderId), { method: 'DELETE' }); n++; }
  } else if (/^alpaca/.test(account)) { const r = await H.api('/alpaca/orders', { method: 'DELETE' }); n = Array.isArray(r) ? r.length : 0; }
  else { FX.toast({ kind: 'info', title: 'Not available for this brokerage', body: 'Cancel the orders on the Orders page.', href: '#/orders' }); return; }
  FX.toast({ kind: 'info', title: n ? `${n} order${n === 1 ? '' : 's'} cancelled` : 'No open orders', href: '#/orders' });
  setTimeout(() => H.render({ quiet: true }), 600);
}

// ---------- the settings card (Active trading desk) ----------
export function settingsCard(cfg = load()) {
  return `<div class="card hk" id="hkCard"><h2>Hotkeys</h2>
    <p class="mu" style="margin-top:0">Trade the stock on screen from the keyboard. Off until you turn them on. On practice money Buy and Sell send at once; closing, reversing and cancelling always ask first. Press ? to see every key.</p>
    <label class="chk"><input type="checkbox" name="on" ${cfg.on ? 'checked' : ''}> Hotkeys on (this device)</label>
    <label class="chk"><input type="checkbox" name="live" ${cfg.live ? 'checked' : ''}> Also on real-money accounts: each order opens the review first, the same as the ticket</label>
    <label>Shares per Buy or Sell<input name="qty" type="number" min="0.0001" max="${MAX_QTY}" step="any" value="${cfg.qty}" style="max-width:160px"></label>
    <div class="tablewrap"><table class="slim"><tr><th>Action</th><th>Key</th></tr>${ACTIONS.map(([a, n]) => `<tr><td>${n}</td><td><input class="hk-key" data-act="${a}" value="${esc(cfg.keys[a])}" placeholder="No key" readonly aria-label="Key for ${n}: press the new key" style="max-width:150px"></td></tr>`).join('')}</table></div>
    <p class="mu small-print" id="hkMsg" aria-live="polite">Click a key box and press the new key: Shift or Alt with a letter or number, or F1–F4, F6–F10.</p></div>`;
}
export function wireSettings(root) {
  const card = root.querySelector('#hkCard'); if (!card) return;
  const msg = card.querySelector('#hkMsg');
  const store = patch => { const c = save({ ...load(), ...patch }); for (const t of document.querySelectorAll('[data-hk]')) t.outerHTML = hintHtml(c); return c; };
  card.querySelector('[name=on]').onchange = e => { store({ on: e.target.checked }); msg.textContent = e.target.checked ? 'Hotkeys are on.' : 'Hotkeys are off.'; };
  card.querySelector('[name=live]').onchange = e => { store({ live: e.target.checked }); };
  card.querySelector('[name=qty]').onchange = e => { const c = store({ qty: +e.target.value }); e.target.value = c.qty; };
  for (const inp of card.querySelectorAll('.hk-key')) inp.onkeydown = e => {
    if (e.key === 'Tab') return;
    e.preventDefault();
    const name = keyName(e); if (!name) return;
    if (!allowed(name)) { msg.textContent = `${name} can't be used. Use Shift or Alt with a letter or number, or F1–F4, F6–F10.`; return; }
    const cfg = load(), other = actionFor(cfg, name);
    if (other && other !== inp.dataset.act) { msg.textContent = `${name} is already used for ${ACTIONS.find(([a]) => a === other)[1]}.`; return; }
    store({ keys: { ...cfg.keys, [inp.dataset.act]: name } }); inp.value = name; msg.textContent = `Saved: ${name}.`;
  };
}
