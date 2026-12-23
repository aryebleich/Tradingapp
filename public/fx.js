// Small live-UI effects shared by the app (styles at the end of theme.css; the landing page beam in site.css):
//  • beam: a slowly turning gradient border with a soft glow (AI input, order ticket, Place order,
//    the landing page's main button). One colour (the accent), never green or red: those mean gains
//    and losses.
//  • flash: a price turns green when it rises, red when it falls, and fades back in about 600 ms.
//  • countTo: a number counts to its new value in under half a second.
//  • toast: short notes in the top-right corner (fills, rejections, alerts) that close after ~4 s.
//  • sparkline, ticker tape, live dot.
// Everything respects "reduce motion" and the Calm mode setting (no price flashes).
// Safety rules (owner, 2026-12-08: effects must never get in the way of a trade, never dazzle, and
// never slow down touch or the device):
//  • every exported effect catches its own errors, so an effect can never break an order or a page;
//  • while an order is being sent (quiet), all decorative motion pauses;
//  • while the user scrolls or swipes, the turning borders pause (passive listeners: never delay touch);
//  • on touch screens and low-end devices (fx-lite) the borders stand still, without blur;
//  • a price flashes at most once a second, and only a few at once (no strobing, WCAG 2.3.1).
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const calm = () => typeof document !== 'undefined' && document.body?.classList.contains('calm');
const safe = fn => function (...a) { try { return fn.apply(this, a); } catch { return undefined; } };
const root = () => (typeof document !== 'undefined' ? document.documentElement : null);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- price flash ----------
// Only when the value really changed: same price, no flash.
// At most one flash a second per price, and at most FLASH_MAX prices flashing within a second.
export const FLASH_GAP = 1000, FLASH_MAX = 6;
let flashWin = 0, flashCount = 0;
export const flash = safe(function flash(el, next, prev, t = Date.now()) {
  if (!el || calm()) return false;
  const a = +next, b = +prev;
  if (!isFinite(a) || !isFinite(b) || !b || a === b) return false;
  if (el._fxLast && t - el._fxLast < FLASH_GAP) return false;
  if (t - flashWin >= 1000) { flashWin = t; flashCount = 0; }
  if (flashCount >= FLASH_MAX) return false;
  flashCount++; el._fxLast = t;
  el.classList.remove('flash-up', 'flash-dn'); void el.offsetWidth; // restart the animation
  el.classList.add(a > b ? 'flash-up' : 'flash-dn');
  clearTimeout(el._fxFlash); el._fxFlash = setTimeout(() => el.classList.remove('flash-up', 'flash-dn'), 650);
  return true;
});

// ---------- count-up ----------
// The first number in a formatted text ("$1,234.56", "+$12.30 (1.2%)"): its value, decimals and place.
export function numberIn(text) {
  const m = /\d[\d,]*(?:\.\d+)?/.exec(String(text || ''));
  if (!m) return null;
  return { value: +m[0].replace(/,/g, ''), decimals: (m[0].split('.')[1] || '').length, commas: m[0].includes(','), at: m.index, len: m[0].length };
}
const fmtLike = (v, n) => Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: n.decimals, maximumFractionDigits: n.decimals, useGrouping: n.commas || Math.abs(v) >= 1000 });
// Sets el's text to `text`, counting the number in it up or down from the old one (max 450 ms).
export const countTo = safe(function countTo(el, text, ms = 450) {
  if (!el || el.textContent === text) return;
  const from = numberIn(el.textContent), to = numberIn(text);
  cancelAnimationFrame(el._fxCount);
  const head = to ? text.slice(0, to.at) : '';
  // Counts only when the sign and currency in front stay the same ("+$" to "+$"), never across zero.
  if (!from || !to || from.value === to.value || el.textContent.slice(0, from.at) !== head || reduced() || typeof requestAnimationFrame !== 'function') { el.textContent = text; return; }
  const tail = text.slice(to.at + to.len), t0 = performance.now(), d = Math.min(ms, 480);
  const step = now => {
    const p = Math.min(1, (now - t0) / d), e = 1 - Math.pow(1 - p, 3);
    el.textContent = p >= 1 ? text : head + fmtLike(from.value + (to.value - from.value) * e, to) + tail;
    if (p < 1) el._fxCount = requestAnimationFrame(step);
  };
  el._fxCount = requestAnimationFrame(step);
});

// ---------- toasts ----------
const ICON = { fill: '✓', reject: '!', alert: '🔔', info: 'i' };
export const toast = safe(function toast({ kind = 'info', title, body = '', href = '', ms = 4000 } = {}) {
  if (typeof document === 'undefined' || !title) return null;
  let box = document.getElementById('fxToasts');
  if (!box) { box = Object.assign(document.createElement('div'), { id: 'fxToasts', className: 'fx-toasts' }); box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.append(box); }
  while (box.children.length >= 4) box.firstElementChild.remove();
  const t = document.createElement('div');
  t.className = `fx-toast ${kind}`;
  t.innerHTML = `<span class="fx-ti" aria-hidden="true">${ICON[kind] || 'i'}</span><div class="fx-tb"><b>${esc(title)}</b>${body ? `<span>${esc(body)}</span>` : ''}${href ? `<a href="${esc(href)}">View</a>` : ''}</div><button type="button" class="fx-tx" aria-label="Close">×</button>`;
  box.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  let timer;
  const close = () => { clearTimeout(timer); t.classList.remove('in'); setTimeout(() => t.remove(), 250); };
  const arm = () => { clearTimeout(timer); timer = setTimeout(close, ms); };
  t.querySelector('.fx-tx').onclick = close;
  t.addEventListener('mouseenter', () => clearTimeout(timer)); t.addEventListener('mouseleave', arm); // reading it keeps it open
  arm();
  return t;
});
// After an order is sent: filled, waiting or rejected (the result of POST /orders and friends).
const FINAL_BAD = /reject|cancel|expired|fail/i;
export const orderToast = safe(function orderToast(res, body = {}, err = null) {
  const sym = String(body.symbol || res?.symbol || '').toUpperCase(), side = String(body.side || res?.side || '').toLowerCase();
  const what = `${side === 'sell' ? 'Sell' : 'Buy'} ${body.qty ? `${+body.qty} ` : body.notional ? `$${(+body.notional).toLocaleString('en-US', { maximumFractionDigits: 2 })} of ` : ''}${sym}`.trim();
  if (err) { if (!/not sent/i.test(err.message || '')) toast({ kind: 'reject', title: 'Order rejected', body: `${what}: ${err.message || 'the brokerage refused it'}`, href: '#/orders' }); return; }
  const st = String(res?.status || '');
  const px = +(res?.price ?? res?.filled_avg_price ?? res?.filledAvgPrice);
  if (/^filled$/i.test(st)) toast({ kind: 'fill', title: 'Order filled', body: `${what}${px > 0 ? ` at $${px.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}` : ''}`, href: '#/orders' });
  else if (FINAL_BAD.test(st)) toast({ kind: 'reject', title: 'Order rejected', body: `${what}: ${st}`, href: '#/orders' });
  else toast({ kind: 'info', title: 'Order sent', body: `${what}: ${st.replace(/_/g, ' ') || 'waiting'}`, href: '#/orders' });
});

// ---------- price alerts ----------
// Watches the user's price alerts; when one fires: a toast, and its watchlist row on screen is
// outlined for a moment. Returns a stop function.
export function watchAlerts(api, { every = 30000, enabled = () => true } = {}) {
  let known = null, stopped = false;
  const tick = async () => {
    if (stopped || document.hidden || !enabled()) { if (!enabled()) known = null; return; }
    const list = await api('/alerts').catch(() => null); if (!Array.isArray(list)) return;
    const now = new Map(list.map(a => [a.id, a]));
    if (known) for (const [id, a] of now) if (known.get(id)?.active && !a.active) alertFired(a);
    known = now;
  };
  tick(); const t = setInterval(tick, every);
  return () => { stopped = true; clearInterval(t); };
}
export const alertFired = safe(function alertFired(a) {
  toast({ kind: 'alert', title: `Alert: ${a.symbol}`, body: (a.kind || 'price') === 'price' ? `${a.op === 'below' ? 'Fell to' : 'Rose to'} ${a.price}` : a.kind === 'trend' ? `Crossed ${a.op === 'below' ? 'below' : 'above'} your trend line` : 'Your alert was reached', href: `#/trade?symbol=${encodeURIComponent(a.symbol)}` });
  outlineRows(a.symbol);
});
export const outlineRows = safe(function outlineRows(symbol, root = document) {
  for (const r of root.querySelectorAll(`[data-s="${CSS.escape(String(symbol))}"]`)) {
    r.classList.remove('fx-alert'); void r.offsetWidth; r.classList.add('fx-alert');
    setTimeout(() => r.classList.remove('fx-alert'), 2600);
  }
});

// ---------- beam ----------
// The order ticket glows while it has the focus (CSS :focus-within) and while a valid order is ready.
export const wireTicket = safe(function wireTicket(form, ready) {
  if (!form) return;
  form.classList.add('fx-beam', 'fx-focus');
  const upd = () => form.classList.toggle('fx-on', !!ready(form));
  form.addEventListener('input', upd); form.addEventListener('change', upd); form.addEventListener('click', () => setTimeout(upd, 0));
  upd();
});
// A filled-in order: a symbol and an amount (shares or dollars) above zero, every field valid.
export const orderReady = form => {
  const f = form.tagName === 'FORM' ? form : form.querySelector('form'); if (!f) return false;
  const qty = +f.querySelector('[name=qty]')?.value || 0, usd = +f.querySelector('[name=notional]')?.value || 0;
  return (qty > 0 || usd > 0) && [...f.querySelectorAll('input,select')].every(i => i.checkValidity());
};
// The "Place order" button in a review dialog: the big always-on beam.
export const placeButton = b => { try { b?.classList.add('fx-beam', 'fx-big', 'fx-on'); } catch {} return b; };

// ---------- calm while trading, still while scrolling, light on small devices ----------
// quiet(true) while an order request is in flight (counted, so overlapping orders work).
let quietN = 0;
export const quiet = safe(on => { quietN = Math.max(0, quietN + (on ? 1 : -1)); root()?.classList.toggle('fx-quiet', quietN > 0); return quietN > 0; });
// Touch screens, few cores, little memory or Data Saver: the light version of the effects.
export const liteDevice = (nav = typeof navigator !== 'undefined' ? navigator : {}, mm = typeof matchMedia === 'function' ? matchMedia : null) =>
  !!(mm?.('(pointer: coarse)').matches || (nav.hardwareConcurrency && nav.hardwareConcurrency <= 2) || (nav.deviceMemory && nav.deviceMemory <= 2) || nav.connection?.saveData);
export const initFx = safe(() => {
  const r = root(); if (!r || r.dataset.fx) return; r.dataset.fx = '1';
  if (liteDevice()) r.classList.add('fx-lite');
  let t;
  const moving = () => { if (!r.classList.contains('fx-scrolling')) r.classList.add('fx-scrolling'); clearTimeout(t); t = setTimeout(() => r.classList.remove('fx-scrolling'), 180); };
  for (const ev of ['scroll', 'wheel', 'touchmove']) addEventListener(ev, moving, { passive: true, capture: true });
});
if (typeof document !== 'undefined' && typeof addEventListener === 'function') initFx();

// ---------- sparkline ----------
export function sparkline(values, { w = 84, h = 26, label = 'Recent trend' } = {}) {
  const v = (values || []).map(Number).filter(isFinite);
  if (v.length < 2) return '';
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = v.map((x, i) => `${(i / (v.length - 1) * (w - 2) + 1).toFixed(1)},${(h - 2 - (x - lo) / span * (h - 4)).toFixed(1)}`).join(' ');
  const up = v[v.length - 1] >= v[0];
  return `<svg class="fx-spark ${up ? 'up' : 'dn'}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}: ${up ? 'up' : 'down'} ${Math.abs((v[v.length - 1] / v[0] - 1) * 100).toFixed(1)}%"><polyline points="${pts}"/></svg>`;
}

// ---------- live dot ----------
export const liveDot = (label = 'Live') => `<span class="fx-live" data-state="wait"><i aria-hidden="true"></i><span class="fx-ll">${esc(label)}</span></span>`;
export const setLive = safe(function setLive(el, on, label) {
  if (!el) return;
  el.dataset.state = on ? 'on' : 'off';
  const l = el.querySelector('.fx-ll'); if (l && label) l.textContent = label;
  el.title = on ? 'Live data connected' : 'Live data disconnected: prices may be delayed';
});

// ---------- ticker tape ----------
// What the tape shows on the Trade screen: the main index funds and the most traded large companies.
export const TAPE = ['SPY', 'QQQ', 'DIA', 'IWM', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'BTC/USD'];
export const tapeHtml = () => `<div class="fx-tape" aria-label="Ticker tape" role="region">${liveDot('Live')}<div class="fx-tview"><div class="fx-track"><span class="fx-sk" style="width:60%"></span></div></div></div>`;
const pc = x => (x >= 0 ? '+' : '') + x.toFixed(2) + '%';
const px = x => (+x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Fills the tape: GET snapshots for the symbols, two copies of the row for a seamless loop, live
// updates through `live(symbols, onUpdate, onState)` when given. Hides itself if there is no data.
export async function wireTape(el, { api, symbols, live }) {
  if (!el) return;
  const list = [...new Set(symbols.filter(Boolean))].slice(0, 16);
  const snap = await api('/alpaca/data/snapshots?symbols=' + encodeURIComponent(list.join(','))).catch(() => null);
  const rows = list.map(s => { const v = snap?.[s]; const p = v?.price ?? v?.latestTrade?.p, prev = v?.prevDailyBar?.c; return p > 0 ? { s, p, prev, ch: v.changePct ?? (prev ? (p / prev - 1) * 100 : null) } : null; }).filter(Boolean);
  if (!rows.length) { el.hidden = true; return; }
  const item = r => `<a class="fx-ti-item" href="#/trade?symbol=${encodeURIComponent(r.s)}" data-t="${esc(r.s)}"><b>${esc(r.s)}</b><span class="fx-tp num">${px(r.p)}</span><span class="fx-tc num ${r.ch == null ? '' : r.ch >= 0 ? 'pos' : 'neg'}">${r.ch == null ? '' : pc(r.ch)}</span></a>`;
  const track = el.querySelector('.fx-track');
  const one = rows.map(item).join('');
  track.innerHTML = `<div class="fx-run">${one}</div><div class="fx-run" aria-hidden="true">${one}</div>`;
  for (const a of track.querySelectorAll('.fx-run[aria-hidden] a')) a.tabIndex = -1;
  track.style.setProperty('--fx-dur', Math.max(20, rows.length * 4) + 's');
  const dot = el.querySelector('.fx-live');
  const prev = Object.fromEntries(rows.map(r => [r.s, r.prev]));
  const last = Object.fromEntries(rows.map(r => [r.s, r.p]));
  if (!live) { setLive(dot, false, 'Delayed'); return; }
  live(rows.map(r => r.s), u => {
    if (u.price == null || !(u.symbol in last)) return;
    const old = last[u.symbol]; last[u.symbol] = u.price;
    for (const a of track.querySelectorAll(`[data-t="${CSS.escape(u.symbol)}"]`)) {
      const p = a.querySelector('.fx-tp'); p.textContent = px(u.price); flash(p, u.price, old);
      if (prev[u.symbol]) { const c = a.querySelector('.fx-tc'), ch = (u.price / prev[u.symbol] - 1) * 100; c.textContent = pc(ch); c.className = 'fx-tc num ' + (ch >= 0 ? 'pos' : 'neg'); }
    }
  }, on => setLive(dot, on, on ? 'Live' : 'Reconnecting'));
}
// Live prices over the app's stream (Server-Sent Events) for pages without their own: closed by `leave`.
export function stream(symbols, onUpdate, onState = () => {}, leave = () => {}) {
  const list = [...new Set(symbols)].filter(Boolean).slice(0, 30);
  if (!list.length || typeof EventSource !== 'function') return onState(false);
  const es = new EventSource('/api/alpaca/stream?symbols=' + encodeURIComponent(list.join(',')));
  es.onmessage = e => { onState(true); try { JSON.parse(e.data).forEach(onUpdate); } catch {} };
  es.onerror = () => onState(false);
  es.addEventListener('hello', e => { try { const on = !!JSON.parse(e.data).live; onState(on); if (!on) es.close(); } catch {} });
  leave(() => es.close());
}
