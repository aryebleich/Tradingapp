// The parts every order ticket and order list share (PRO-05): price buttons at the bid, middle and ask, size from risk,
// the second look before sending, following an order after it left, its steps, changing it, and closing a position.
import * as OC from './order-core.js';
import * as OP from './orderprefs.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const { usd } = OC, n4 = x => (+(+x).toFixed(4)).toLocaleString('en-US', { maximumFractionDigits: 4 });
const clock = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });

// ---------- a dialog ----------
// Resolves with the form's fields, or null.
export function ask({ title, html = '', ok = 'OK', cancel = 'Cancel', danger = false, onOpen = null, focusNo = false, enter = false }) {
  return new Promise(resolve => {
    const d = document.createElement('dialog'); d.className = 'secure okdlg'; d.setAttribute('aria-labelledby', 'okH');
    d.innerHTML = `<form method="dialog"><h2 id="okH">${esc(title)}</h2>${html}<div class="row okbtns"><button class="ghost" value="no" formnovalidate>${esc(cancel)}</button>${ok ? `<button value="yes" class="${danger ? 'danger' : ''}">${esc(ok)}</button>` : ''}</div></form>`;
    document.body.append(d);
    d.onclose = () => { const f = Object.fromEntries(new FormData(d.querySelector('form'))); resolve(d.returnValue === 'yes' ? f : null); d.remove(); };
    // enter: Enter in a field saves (the browser would press the first button, Cancel). Settings only, never a dialog that changes an order.
    if (enter) d.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.repeat && !e.isComposing && e.target.matches('input:not([type=checkbox]):not([type=radio])')) { e.preventDefault(); d.querySelector('button[value=yes]').click(); } });
    d.showModal(); if (focusNo) d.querySelector('button[value=no]').focus(); onOpen?.(d);
  });
}

// ---------- the second look ----------
const MARK = { stop: '!', look: '!', info: 'i' };
// EXEC-01: the member's order settings, read once and kept here; every ticket and review uses them.
let MINE = OP.cleanOrders(null), asked = null;
export const mine = () => MINE;
export const loadMine = (api, again = false) => (asked = !again && asked || api('/prefs/orders').then(r => { MINE = OP.cleanOrders(r?.value); }, () => { asked = null; }).then(() => MINE));
export const saveMine = async (api, patch) => { MINE = OP.cleanOrders((await api('/prefs/orders', { method: 'PUT', body: { value: { ...MINE, ...patch } } })).value); asked = Promise.resolve(MINE); document.dispatchEvent(new CustomEvent('qp:orderprefs')); return MINE; };
export const forgetMine = () => { MINE = OP.cleanOrders(null); asked = null; };
const CAN_HIDE = list => list.filter(w => OP.NOTICES[w.key]);
const muteBox = list => (list.length ? `<label class="check okmute"><input type="checkbox" name="mute" value="${list.map(w => w.key).join(' ')}"> Don't show ${list.length > 1 ? 'these notices' : 'this'} again</label>` : '');
/** After a review: hides the notices the member asked to hide. Never holds up or stops the order. */
export const keepMute = (api, v) => { if (v && api) saveMine(api, { mute: [...MINE.mute, ...String(v).split(' ')] }).catch(() => {}); };
// The notices are information: none of them has to be ticked. offer: the "Don't show this again" box (in the review).
export function lookHtml(all, { offer = false } = {}) {
  const list = OP.shown(MINE, all); if (!list.length) return '';
  return `<div class="oklook" role="group" aria-label="Before you send">${list.map(w => `<p class="okw ${w.level}"><i aria-hidden="true">${MARK[w.level]}</i><span>${esc(w.text)}</span></p>`).join('')}${offer ? muteBox(CAN_HIDE(list)) : ''}</div>`;
}
// The order a ticket describes, and what the desk knows, in the shape order-core reads.
export const lookOf = (f, desk, { account } = {}) => (desk ? OC.warningsOf({ symbol: f.symbol, side: f.side, type: f.type, limit: +f.limit_price || null, stop: +f.stop_price || null, trailPct: +f.trail_percent || null, trailAmt: +f.trail_price || null }, { price: desk.price, bid: desk.bid, ask: desk.ask, open: desk.session?.open, halted: desk.halted, guard: desk.guard, paper: account === 'paper' }) : []);
// Under the ticket while it is filled in, with one tap to a limit order when a market order looks costly.
export function drawLook(el, list, { type, desk, onLimit } = {}) {
  if (!el) return; list = OP.shown(MINE, list); const offer = type === 'market' && desk?.price > 0 && list.some(w => ['spread', 'closed', 'halt'].includes(w.key)), mid = offer && OC.toTick(desk.bid && desk.ask ? (desk.bid + desk.ask) / 2 : desk.price, desk.symbol || desk.sym);
  const html = lookHtml(list) + (offer && onLimit ? `<button type="button" class="ghost small" data-uselimit>Use a limit order at ${esc(usd(mid))}</button>` : '');
  if (el.dataset.k === html) return; el.dataset.k = html; el.innerHTML = html;
  const b = el.querySelector('[data-uselimit]'); if (b) b.onclick = () => onLimit(mid);
}
// The review showed a price far through the market (or the member hid that notice): the server need not ask again.
export const ticked = list => (list.some(w => w.key === 'band') ? { confirmPrice: true } : {});
// The server asked again because the limit is far through the market.
export async function confirmPrice(api, text) {
  if ((await loadMine(api)).mute.includes('band')) return true;
  const f = await ask({ title: 'Check the price', html: `<p>${esc(text)}</p>${muteBox([{ key: 'band' }])}`, ok: 'Send it at this price', focusNo: true }); if (f) keepMute(api, f.mute); return !!f;
}

// ---------- order settings and saved orders (EXEC-01) ----------
export async function settings(api) {
  const p = await loadMine(api, true), row = (k, t) => `<label class="check"><input type="checkbox" name="show" value="${k}"${p.mute.includes(k) ? '' : ' checked'}> ${esc(t)}</label>`;
  const save = f => saveMine(api, { oneTap: !!f.querySelector('[name=oneTap]').checked, mute: [...f.querySelectorAll('[name=show]:not(:checked)')].map(x => x.value), presets: p.presets.filter((_, i) => f.querySelector(`[data-pre="${i}"]`)), sizes: Object.fromEntries(Object.entries(p.sizes || {}).filter(([s]) => f.querySelector(`[data-size="${s}"]`))) });
  let done = false;
  await ask({ title: 'Order settings', ok: 'Save', html: `<fieldset><legend>Sending</legend><label class="check"><input type="checkbox" name="oneTap"${p.oneTap ? ' checked' : ''}> One-tap orders on practice and test money</label><p class="mu small-print">The order is sent without the review, unless a serious notice shows. Real-money orders always open the review. There, Ctrl or ⌘ with Enter sends the order.</p></fieldset>
    <fieldset><legend>Notices to show</legend><div class="okset">${Object.entries(OP.NOTICES).map(([k, t]) => row(k, t)).join('')}</div><p class="mu small-print">Notices never stop an order. A halt in trading always shows.</p></fieldset>
    <fieldset><legend>Saved orders</legend>${p.presets.length ? `<ul class="okpresets">${p.presets.map((x, i) => `<li data-pre="${i}"><span><b data-no-tr>${esc(x.name)}</b><small class="mu">${esc(OP.presetText(x))}</small></span><button type="button" class="ghost small" data-rmpre aria-label="Remove ${esc(x.name)}">Remove</button></li>`).join('')}</ul>` : '<p class="mu small-print">None yet. Fill in a ticket and choose "Save this order".</p>'}</fieldset>${p.sizes ? `
    <fieldset><legend>Starting sizes</legend><ul class="okpresets">${Object.entries(p.sizes).map(([s, z]) => `<li data-size="${esc(s)}"><span><b data-no-tr>${esc(s)}</b><small class="mu">${esc(OP.sizeText(z))}</small></span><button type="button" class="ghost small" data-rmpre aria-label="Remove the size for ${esc(s)}">Remove</button></li>`).join('')}</ul></fieldset>` : ''}<p class="mu small-print"><a href="#/active">Keyboard shortcuts</a> are on the Active trading desk.</p><p class="err" role="alert"></p>`,
    onOpen: d => { const f = d.querySelector('form'); d.querySelectorAll('[data-rmpre]').forEach(b => (b.onclick = () => b.closest('li').remove())); d.querySelectorAll('a').forEach(a => a.addEventListener('click', () => d.close('no')));
      f.onsubmit = async e => { if (e.submitter?.value !== 'yes') return; e.preventDefault(); if (f.oneTap.checked && !p.oneTap && !(await ask({ title: 'Turn on one-tap orders?', ok: 'Turn on', focusNo: true, html: '<p>On practice and test money, one tap on the Buy or Sell button sends the order at once, with no review. Your risk limits still apply, and a serious notice still opens the review.</p><p>Real-money orders always open the review.</p>' }))) return; try { await save(f); done = true; d.close('yes'); } catch (x) { f.querySelector('.err').textContent = x.message; } }; } });
  return done;
}
/** The row under a ticket's side buttons: saved orders, "Save this order", settings. get(): the ticket as a preset (no name); use(preset) fills it. */
export const presetSlot = () => '<div class="okpre" role="group" aria-label="Saved orders"></div>';
/** E-10: the size this member starts a symbol with, or null. */
export const sizeFor = s => MINE.sizes?.[String(s || '').trim().toUpperCase()] || null;
async function askSize(api, s, now) {
  const has = sizeFor(s), v = has || OP.cleanSize(now) || {};
  const f = await ask({ title: `Starting size for ${s}`, ok: 'Save', enter: true, html: `<p class="mu">The ticket fills this in each time you open it for ${esc(s)}. You can still change it before you send.</p><div class="row"><label>Shares<input name="qty" type="number" step="any" min="0" value="${v.qty || ''}"></label><label>or Dollars<input name="notional" type="number" step="any" min="0" value="${v.notional || ''}"></label></div>${has ? '<label class="check"><input type="checkbox" name="off"> No starting size for this symbol</label>' : ''}` }); if (!f) return;
  const { [s]: _, ...rest } = MINE.sizes || {}, z = f.off ? null : OP.cleanSize(f); if (!z && !f.off) return ask({ title: 'Nothing saved', html: '<p>Enter shares or dollars.</p>', ok: '', cancel: 'Close' });
  if (z && Object.keys(rest).length >= OP.MAX_SIZES) return ask({ title: `You have ${OP.MAX_SIZES} starting sizes`, html: '<p>Remove one in Order settings first.</p>', ok: '', cancel: 'Close' });
  try { await saveMine(api, { sizes: z ? { ...rest, [s]: z } : rest }); } catch (e) { ask({ title: 'Not saved', html: `<p>${esc(e.message)}</p>`, ok: '', cancel: 'Close' }); }
}
export function wirePresets(el, api, get, use, symbol = null) {
  if (!el) return; const draw = () => {
    if (!el.isConnected) return document.removeEventListener('qp:orderprefs', draw);
    el.innerHTML = `${MINE.presets.map((p, i) => `<button type="button" class="ghost small" data-use="${i}" title="${esc(OP.presetText(p))}" data-no-tr>${esc(p.name)}</button>`).join('')}<button type="button" class="ghost small" data-savepre>Save this order</button>${symbol ? '<button type="button" class="ghost small" data-startsize>Starting size</button>' : ''}<button type="button" class="ghost small" data-oset>Order settings</button>`;
    el.querySelectorAll('[data-use]').forEach(b => (b.onclick = () => use(MINE.presets[+b.dataset.use])));
    el.querySelector('[data-oset]').onclick = () => settings(api);
    const sz = el.querySelector('[data-startsize]'); if (sz) sz.onclick = () => { const s = String(symbol() || '').trim().toUpperCase(); if (OP.SYMBOL.test(s)) askSize(api, s, get()); };
    el.querySelector('[data-savepre]').onclick = async () => {
      const p = { ...get(), name: 'x' }, ok = OP.cleanPreset(p); if (!ok) return ask({ title: 'Nothing to save yet', html: `<p>${p.stopPct || p.targetPct ? 'Enter a whole number of shares, and a target above and a stop below the price.' : 'Enter how many shares or dollars first.'}</p>`, ok: '', cancel: 'Close' });
      const more = ok.stopPct ? `<label>Size by risk, % of the account (optional)<input name="riskPct" type="number" step="any" min="0.05" max="10" inputmode="decimal" placeholder="1"></label><p class="mu small-print">With a percent, the shares are worked out each time from the distance to the stop, never more than your cash allows. After a gap a stop can fill at a worse price, so the loss can be larger.</p>`
        : ok.type === 'limit' && p.canWalk ? '<label class="check"><input type="checkbox" name="walk"> Walk the price: start in the middle and move in small steps until it fills (practice account)</label>' : '';
      const f = await ask({ title: 'Save this order', ok: 'Save', enter: true, html: `<p class="mu">${esc(OP.presetText(ok))}</p><label>Name<input name="name" maxlength="24" required autocomplete="off" placeholder="Small buy"></label>${more}<p class="mu small-print">Works for any symbol. The price is not kept: a limit starts at the middle of the bid and ask. A name you already use is replaced.</p>` }); if (!f?.name?.trim()) return;
      const name = f.name.trim(), rest = MINE.presets.filter(x => x.name.toLowerCase() !== name.toLowerCase()); if (rest.length >= OP.MAX_PRESETS) return ask({ title: `You have ${OP.MAX_PRESETS} saved orders`, html: '<p>Remove one in Order settings first.</p>', ok: '', cancel: 'Close' });
      try { await saveMine(api, { presets: [...rest, OP.cleanPreset({ ...p, name, riskPct: +f.riskPct || undefined, walk: !!f.walk }) || { ...ok, name }] }); } catch (e) { ask({ title: 'Not saved', html: `<p>${esc(e.message)}</p>`, ok: '', cancel: 'Close' }); }
    };
  };
  loadMine(api).then(draw); document.addEventListener('qp:orderprefs', draw);
}
/** Opens the quick ticket for a symbol from any list; an option contract has none. */
export const quickBtn = (symbol, text = 'Trade', side = 'buy') => (/^[A-Z][A-Z0-9.]{0,9}(\/[A-Z]{2,5})?$/.test(symbol) ? `<button type="button" class="small ghost" data-qo="${esc(symbol)}" data-qs="${side}" aria-label="${esc(text)} ${esc(symbol)}">${esc(text)}</button>` : '');
/** Enter held down never sends an order; Ctrl or Cmd with Enter sends it from anywhere in the review. */
export function reviewKeys(d) { d.addEventListener('keydown', e => { if (e.key !== 'Enter') return; if (e.repeat) return e.preventDefault(); if ((e.ctrlKey || e.metaKey) && !e.isComposing) { e.preventDefault(); d.querySelector('button[value=yes]')?.click(); } }); }

// ---------- prices ----------
export const priceChips = () => '<span class="okpx" role="group" aria-label="Fill in a price"></span>';
// Bid, middle and ask as buttons under the limit price.
export function drawPriceChips(el, desk, onPick) {
  if (!el || !desk) return; const s = desk.symbol || desk.sym, two = desk.bid > 0 && desk.ask > 0;
  const list = two ? [['Bid', OC.toTick(desk.bid, s)], ['Middle', OC.toTick((desk.bid + desk.ask) / 2, s)], ['Ask', OC.toTick(desk.ask, s)]] : [['Last', OC.toTick(desk.price, s)]];
  const k = JSON.stringify(list); if (el.dataset.k === k) return; el.dataset.k = k;
  el.innerHTML = list.map(([n, p]) => `<button type="button" class="ghost small" data-p="${p}"><small>${n}</small> ${usd(p)}</button>`).join('');
  el.querySelectorAll('[data-p]').forEach(b => (b.onclick = () => onPick(+b.dataset.p)));
}
export const startPrice = desk => (desk?.price > 0 ? OC.toTick(desk.bid > 0 && desk.ask > 0 ? (desk.bid + desk.ask) / 2 : desk.price, desk.symbol || desk.sym) : null);

// ---------- size from risk (X-02) ----------
export const sizeHtml = () => `<details class="oksize"><summary>Size it by risk</summary><div class="oksz"><div class="row"><label>I can lose<span class="okrisk"><input data-z="risk" type="number" inputmode="decimal" min="0" step="any" value="1"><select data-z="unit" aria-label="Unit"><option value="pct">% of account</option><option value="usd">dollars</option></select></span></label><label>Stop price<input data-z="stop" type="number" inputmode="decimal" min="0" step="any" placeholder="Where you get out"></label></div><p class="mu small-print" data-z="out" aria-live="polite"></p><button type="button" class="ghost small" data-z="use" disabled>Use this size</button></div></details>`;
// get(): { side, entry, stop, equity, power, guard, held, step, mult, unit }. onUse(qty, stop) fills the ticket.
export function wireSize(root, get, onUse) {
  const box = root.querySelector('.oksize'); if (!box) return () => {};
  const z = k => box.querySelector(`[data-z=${k}]`); let touched = false, last = null;
  try { const s = JSON.parse(localStorage.getItem('qp_risksize') || 'null'); if (s?.risk > 0) { z('risk').value = s.risk; z('unit').value = s.unit === 'usd' ? 'usd' : 'pct'; } } catch {}
  const run = () => {
    if (!box.open) return; const g = get(); if (!touched && g.stop > 0) z('stop').value = g.stop;
    const v = +z('risk').value, r = last = OC.sizeByRisk({ ...g, stop: +z('stop').value, ...(z('unit').value === 'usd' ? { risk: v } : { riskPct: v }), maxOrderUsd: g.guard?.maxOrderUsd, maxPositionPct: g.guard?.maxPositionPct });
    const one = g.unit || 'share', many = n => `${n4(n)} ${one}${n === 1 ? '' : 's'}`;
    z('out').textContent = r.error || (r.qty > 0 ? `${usd(r.riskUsd)} ÷ ${usd(r.perShare)} a ${one} = ${many(r.byRisk)}.${r.cappedBy ? ` Lowered to ${many(r.qty)} by ${r.cappedBy}.` : ''} Costs about ${usd(r.value)} and loses about ${usd(r.loss)} at the stop. A gap can lose more.` : r.byRisk > 0 ? `${many(r.byRisk)} would fit your risk, but ${r.cappedBy} leaves no room.` : `Not even one ${one} fits this risk. Use a closer stop or a larger risk.`);
    z('use').disabled = !(r.qty > 0);
  };
  box.addEventListener('toggle', run);
  box.addEventListener('input', e => { e.stopPropagation(); if (e.target === z('stop')) touched = true; try { localStorage.setItem('qp_risksize', JSON.stringify({ risk: +z('risk').value, unit: z('unit').value })); } catch {} run(); });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); if (!z('use').disabled) z('use').click(); } });
  z('use').onclick = () => { if (last?.qty > 0) onUse(last.qty, +z('stop').value); };
  return run;
}

// ---------- state ----------
export const pill = (raw, filled = 0, qty = 0) => { const k = OC.stateKey(raw, filled), [name, , tone] = OC.STATES[k]; return `<span class="pill okst ${tone}">${esc(name)}${k === 'partial' && qty > 0 ? ` ${n4(filled)} of ${n4(qty)}` : ''}</span>`; };
export const stepsHtml = o => `<ol class="oksteps">${(o.timeline || []).map(s => `<li class="${OC.STATES[s.state]?.[2] || ''}"><b>${esc(OC.stateName(s.state))}</b>${s.at ? `<time datetime="${new Date(s.at).toISOString()}">${esc(clock(s.at))}</time>` : ''}${s.note ? `<span>${esc(s.note)}</span>` : ''}</li>`).join('')}</ol>`;
export async function showSteps(api, account, id) {
  let o; try { o = await api(`/orders/one?account=${encodeURIComponent(account)}&id=${encodeURIComponent(id)}`); } catch (e) { return ask({ title: 'This order could not load', html: `<p>${esc(e.message)}</p>`, ok: '', cancel: 'Close' }); }
  const kv = [['Status', pill(o.state === 'working' ? 'open' : o.state, o.filled, o.qty)], ['Filled', o.qty ? `${n4(o.filled || 0)} of ${n4(o.qty)}` : '-'], ...(o.avgPrice ? [['Average price', usd(o.avgPrice)]] : []), ...(o.reason ? [['Reason', esc(o.reason)]] : []), ['Order number', `<span class="okid" data-no-tr>${esc(o.id)}</span>`]];
  return ask({ title: `${o.side === 'sell' ? 'Sell' : 'Buy'} ${o.symbol}`, html: `<div class="kv">${kv.map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join('')}</div><h3>What happened</h3>${stepsHtml(o)}`, ok: '', cancel: 'Close' });
}
// Follows an order that left until it fills, ends or simply waits for its price. onState gets each new state.
export async function follow(api, account, id, onState, { tries = [600, 900, 1500, 2500, 4000, 6000, 9000, 15000, 20000] } = {}) {
  let last = ''; for (const ms of tries) {
    await new Promise(r => setTimeout(r, ms));
    const o = await api(`/orders/one?account=${encodeURIComponent(account)}&id=${encodeURIComponent(id)}`).catch(() => null); if (!o) continue;
    const k = `${o.state}:${o.filled}`; if (k !== last) { last = k; onState(o); } if (o.final) return o;
  }
  return null;
}

// ---------- changing an order ----------
const pathOf = (account, id) => (account === 'paper' ? '/paper/orders/' + encodeURIComponent(String(id).replace(/^po/, '')) : `/alpaca/orders/${encodeURIComponent(id)}${account && account !== 'alpaca' ? '?acct=' + encodeURIComponent(account) : ''}`);
export const canEdit = account => account === 'paper' || /^alpaca/.test(account);
export const changeOrder = (api, account, id, body) => api(pathOf(account, id), { method: 'PATCH', body });
export const cancelOrder = (api, account, id) => api(pathOf(account, id), { method: 'DELETE' });
// o: { id, symbol, side, type, qty, limitPrice, stopPrice, trailPct, trailPrice, tif, role }. Resolves true when it changed.
export async function editOrder(api, account, o) {
  const num = (name, label, v) => `<label>${label}<input name="${name}" type="number" inputmode="decimal" step="any" min="0" value="${v ?? ''}" required></label>`, trail = o.trailPct || o.trailPrice, exit = o.role === 'target' || o.role === 'stop', was = { qty: o.qty, limit_price: o.limitPrice, stop_price: o.type === 'trailing_stop' ? null : o.stopPrice, trail, time_in_force: String(o.tif || '').toLowerCase() };
  let done = false;
  await ask({ title: `Change this ${o.side} order`, ok: 'Save the change', cancel: 'Keep it as it is',
    html: `<p class="mu"><span data-no-tr>${esc(o.symbol)}</span> · ${esc(OC.orderText(o))}</p><div class="row">${exit ? '' : num('qty', o.symbol.length > 15 ? 'Contracts' : 'Shares', o.qty)}${/limit/.test(o.type) ? num('limit_price', 'Limit price', o.limitPrice) : ''}${['stop', 'stop_limit'].includes(o.type) ? num('stop_price', 'Stop price', o.stopPrice) : ''}${o.type === 'trailing_stop' ? num('trail', o.trailPct ? 'Trail %' : 'Trail $', trail) : ''}</div>
      ${was.time_in_force && !exit ? `<label>Good for<select name="time_in_force"><option value="day"${was.time_in_force === 'day' ? ' selected' : ''}>Today (Day)</option><option value="gtc"${was.time_in_force === 'gtc' ? ' selected' : ''}>Until cancelled (GTC)</option></select></label>` : ''}
      ${o.role === 'entry' ? '<p class="mu small-print">A new limit moves the target and the stop by the same amount.</p>' : ''}<p class="mu small-print">The order is changed in place. If it fills first, nothing changes.</p><p class="err" role="alert"></p>`,
    onOpen: d => {
      const f = d.querySelector('form'), btn = f.querySelector('button[value=yes]'), err = f.querySelector('.err');
      f.onsubmit = async e => {
        if (e.submitter?.value !== 'yes') return; e.preventDefault(); if (btn.disabled) return; const body = {};
        for (const [k, v] of new FormData(f)) if (k in was && String(v) !== '' && (k === 'time_in_force' ? v !== was[k] : +v !== +was[k])) body[k] = v;
        if (!Object.keys(body).length) return d.close('no');
        btn.disabled = true; err.textContent = 'Sending the change…'; err.className = 'mu';
        try { await changeOrder(api, account, o.id, body); done = true; d.close('yes'); } catch (x) { err.className = 'err'; err.textContent = x.message; btn.disabled = false; }
      };
    } });
  return done;
}

// ---------- closing ----------
// Shows what would be sold and for about how much, then closes one symbol and cancels its orders (X-09).
export async function closeSymbol(api, account, p, { live = false, name = '' } = {}) {
  const long = p.qty > 0, abs = Math.abs(p.qty), mult = p.mult || 1, value = p.price > 0 ? abs * p.price * mult : null, unit = mult > 1 ? 'contract' : /\/|USD$/.test(p.symbol) ? '' : 'share';
  const ok = await ask({ title: `Close ${p.symbol}?`, ok: long ? 'Sell all of it' : 'Buy it all back', danger: true, focusNo: true,
    html: `${live ? '<p class="warn"><b>This is a real-money account.</b></p>' : ''}<div class="kv"><span>${long ? 'Sells' : 'Buys back'}</span><span><b>${n4(abs)} ${unit}${unit && abs !== 1 ? 's' : ''} ${esc(p.symbol)}</b></span><span>At about</span><span>${p.price > 0 ? usd(p.price) : 'the market price'}</span>${value ? `<span>Worth about</span><span>${usd(value)}</span>` : ''}${p.pnl != null ? `<span>Gain or loss so far</span><span class="${p.pnl >= 0 ? 'pos' : 'neg'}">${usd(p.pnl)}</span>` : ''}${name ? `<span>Account</span><span>${esc(name)}</span>` : ''}</div><p class="mu small-print">A market order: the price can move before it fills. Open orders for ${esc(p.symbol)} are cancelled first.</p>` });
  return ok ? api('/positions/close-symbol', { body: { account, symbol: p.symbol } }) : null;
}
// What "Close all positions" would sell, for its confirmation.
export async function closeAllList(api, account) {
  const a = await api(`/account?account=${encodeURIComponent(account)}&light=1`).catch(() => null); if (!a?.positions) return '<p class="mu">The list of positions could not load. Closing still works.</p>';
  const ps = a.positions.filter(p => +p.qty), sum = ps.reduce((t, p) => t + Math.abs(+p.value || 0), 0); if (!ps.length) return '<p>There are no positions in this account. Open orders are still cancelled.</p>';
  return `<div class="tablewrap okall"><table class="slim"><tr><th>Symbol</th><th class="num">Quantity</th><th class="num">Last price</th><th class="num">About</th></tr>${ps.slice(0, 50).map(p => `<tr><td data-no-tr>${esc(p.symbol)}</td><td class="num">${p.qty < 0 ? 'Buy back ' : ''}${n4(Math.abs(p.qty))}</td><td class="num">${usd(p.price)}</td><td class="num">${usd(Math.abs(p.value))}</td></tr>`).join('')}</table></div><p><b>${ps.length} position${ps.length === 1 ? '' : 's'}, about ${usd(sum)}</b> at the last prices.${ps.length > 50 ? ' The 50 first are listed.' : ''}</p>`;
}

// ---------- every fill (E-17) ----------
export async function fillsView(el, api, account) {
  const st = { symbol: '', side: '', from: '', to: '' }; let rows = [], next = null, seq = 0;
  const qs = extra => new URLSearchParams(Object.entries({ account, ...st, ...extra }).filter(([, v]) => v)).toString();
  el.innerHTML = `<form class="okfilt row"><label>Symbol<input name="symbol" autocomplete="off" dir="ltr" placeholder="Any"></label><label>Side<select name="side"><option value="">Both</option><option value="buy">Buys</option><option value="sell">Sells</option></select></label><label>From<input name="from" type="date"></label><label>To<input name="to" type="date"></label><a class="okcsv" download><button type="button" class="ghost small">Download CSV</button></a></form><div class="oklist" aria-live="polite"><p class="mu">Loading…</p></div>`;
  const f = el.querySelector('form'), list = el.querySelector('.oklist'); let t = null;
  const draw = practice => {
    el.querySelector('.okcsv').href = `/api/orders/fills?${qs({ format: 'csv' })}`;
    list.innerHTML = rows.length ? `<div class="tablewrap"><table class="ordtable okfills"><tr><th>Time</th><th>Symbol</th><th>Side</th><th class="num">Quantity</th><th class="num">Price</th><th class="num">Value</th><th class="num">Fees</th><th>Order number</th><th></th></tr>${rows.map(r => `<tr title="${esc([r.why, r.priceSource && 'Price: ' + r.priceSource].filter(Boolean).join(' · '))}"><td>${esc(clock(r.at))}</td><td><a href="#/trade?symbol=${encodeURIComponent(r.symbol)}" data-no-tr>${esc(r.symbol)}</a></td><td class="${r.side === 'sell' ? 'neg' : 'pos'}">${r.side === 'sell' ? 'Sell' : 'Buy'}</td><td class="num">${n4(r.qty)}</td><td class="num">${usd(r.price)}</td><td class="num">${usd(r.value)}</td><td class="num">${r.fees == null ? '-' : usd(r.fees, 2)}</td><td><span class="okid" data-no-tr title="${esc(r.orderId || '')}">${esc(r.orderId ? String(r.orderId).slice(0, 13) : `fill ${r.id}`)}</span></td><td>${/\d{6}[CP]\d{8}$/.test(r.symbol) ? '' : `<a class="small" href="#/chart?symbol=${encodeURIComponent(r.symbol)}&at=${r.at}">Chart</a>`}</td></tr>`).join('')}</table></div>${next ? '<button type="button" class="ghost small okmore">Show older fills</button>' : ''}<p class="mu small-print">Fees are an estimate of the regulators' charges on stock sales${practice ? '; the practice account does not charge them' : '; your brokerage statement has the exact amounts'}.</p>` : '<p class="mu">No fills match.</p>';
    const m = list.querySelector('.okmore'); if (m) m.onclick = () => { m.disabled = true; load(true); };
  };
  const load = async more => { const my = ++seq; try { const d = await api(`/orders/fills?${qs(more ? { before: next } : {})}`); if (my !== seq || !el.isConnected) return; rows = more ? [...rows, ...d.fills] : d.fills; next = d.next; draw(d.practice); } catch (e) { if (my === seq) list.innerHTML = `<p class="err">${esc(e.message)}</p>`; } };
  f.onsubmit = e => e.preventDefault(); f.oninput = () => { clearTimeout(t); t = setTimeout(() => { for (const k of Object.keys(st)) st[k] = f[k].value.trim().toUpperCase(); st.side = st.side.toLowerCase(); load(); }, 350); };
  await load();
}
