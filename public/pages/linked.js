// Two linked orders on the practice account (E-07): the first to fill cancels the other. One dialog: pick what the pair
// is for, fill in both orders, read them back, then place them (POST /api/paper/orders/pair). Nothing is sent before that.
import { toTick } from '../order-core.js';

const TYPES = { limit: 'Limit', stop: 'Stop', stop_limit: 'Stop limit', trailing_stop: 'Trailing stop' };
// What members use a pair for. at: how far from the price each one starts, in percent.
export const PLANS = {
  exits: { name: 'Take a profit or stop a loss', hint: 'For shares you own: sell higher at your target, or lower at your stop.', legs: [['sell', 'limit', 5], ['sell', 'stop', -3]] },
  range: { name: 'Buy the breakout or sell the breakdown', hint: 'Buy if the price breaks above a level, or sell the shares you own if it breaks below one.', legs: [['buy', 'stop', 2], ['sell', 'stop', -2]] },
  entries: { name: 'Buy the dip or the breakout', hint: 'Buy lower if the price comes down to you, or higher if it breaks out first.', legs: [['buy', 'limit', -3], ['buy', 'stop', 3]] },
};
const n = v => (v === '' || v == null ? null : +v);
/** The dialog's fields as the request the server takes. */
export const pairOf = f => ({ symbol: String(f.symbol || '').trim().toUpperCase(), time_in_force: f.tif === 'day' ? 'day' : 'gtc', ...Object.fromEntries(['a', 'b'].map(k => [k, { side: f[k + '_side'], type: f[k + '_type'], qty: n(f[k + '_qty']), limit_price: f[k + '_type'].includes('limit') ? n(f[k + '_limit']) : null, stop_price: ['stop', 'stop_limit'].includes(f[k + '_type']) ? n(f[k + '_stop']) : null, trail_percent: f[k + '_type'] === 'trailing_stop' ? n(f[k + '_trail']) : null }])) });
/** One order in words. */
export const legText = (o, money) => `${o.side === 'sell' ? 'Sell' : 'Buy'} ${o.qty} at ${o.type === 'limit' ? `${money(o.limit_price)} or better` : o.type === 'stop' ? `the market price once it reaches ${money(o.stop_price)}` : o.type === 'stop_limit' ? `${money(o.limit_price)} or better once it reaches ${money(o.stop_price)}` : `the market price once it turns ${o.trail_percent}% from its best`}`;

/** Opens the dialog; resolves true when a pair was placed. */
export function linkedOrders(H, { symbol = '' } = {}) {
  const { esc, money } = H, d = document.createElement('dialog'); d.className = 'secure okdlg lkd'; d.setAttribute('aria-labelledby', 'lkH');
  const leg = (k, i) => `<fieldset data-leg="${k}"><legend>Order ${i}</legend><div class="row"><label>Side<select name="${k}_side"><option value="buy">Buy</option><option value="sell">Sell</option></select></label><label>Type<select name="${k}_type">${Object.entries(TYPES).map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label><label>Shares<input name="${k}_qty" type="number" step="any" min="0" required inputmode="decimal"></label></div>
    <div class="row"><label data-f="stop">Stop price<input name="${k}_stop" type="number" step="any" min="0" inputmode="decimal"></label><label data-f="limit">Limit price<input name="${k}_limit" type="number" step="any" min="0" inputmode="decimal"></label><label data-f="trail">Trail %<input name="${k}_trail" type="number" step="any" min="0" max="49" value="5" inputmode="decimal"></label></div></fieldset>`;
  d.innerHTML = `<form><h2 id="lkH">Two linked orders</h2><p class="mu">Both wait for their price. When one fills, the other is cancelled. Practice money.</p>
    <div data-edit><div class="row"><label>Symbol<input name="symbol" value="${esc(symbol)}" required maxlength="15" autocapitalize="characters" autocomplete="off" data-no-tr></label><label>What for<select name="plan">${Object.entries(PLANS).map(([k, p]) => `<option value="${k}">${p.name}</option>`).join('')}</select></label><label>Good for<select name="tif"><option value="gtc">Until cancelled (GTC)</option><option value="day">Today (Day)</option></select></label></div>
      <p class="mu small-print" data-hint aria-live="polite"></p>${leg('a', 1)}${leg('b', 2)}</div>
    <div data-read hidden></div><div class="err" role="alert"></div>
    <div class="row okbtns"><button type="button" class="ghost" data-back>Cancel</button><button data-go>Review both orders</button></div></form>`;
  document.body.append(d);
  const f = d.querySelector('form'), $ = s => d.querySelector(s), err = $('.err'); let desk = null, step = 0, done = false, ask = 0;
  const fields = () => { for (const k of ['a', 'b']) { const t = f[k + '_type'].value, on = { stop: t === 'stop' || t === 'stop_limit', limit: t.includes('limit'), trail: t === 'trailing_stop' }; d.querySelectorAll(`[data-leg=${k}] [data-f]`).forEach(l => { l.hidden = !on[l.dataset.f]; l.querySelector('input').required = on[l.dataset.f]; }); } };
  const fill = () => { const p = PLANS[f.plan.value], px = desk?.price, held = desk?.holding?.available ?? 0;
    $('[data-hint]').textContent = p.hint + (px ? ` ${desk.symbol} is at ${money(px)}${held > 0 ? `; you own ${+held.toFixed(6)} free to sell` : ''}.` : '');
    p.legs.forEach(([side, type, at], i) => { const k = 'ab'[i], v = px ? toTick(px * (1 + at / 100), desk.symbol) : ''; f[k + '_side'].value = side; f[k + '_type'].value = type; f[k + '_stop'].value = type.includes('stop') ? v : ''; f[k + '_limit'].value = type.includes('limit') ? v : ''; if (side === 'sell' && held > 0) f[k + '_qty'].value = +held.toFixed(6); }); fields(); };
  const look = async () => { const s = f.symbol.value.trim().toUpperCase(), my = ++ask; if (!s) return fill(); const x = await H.api(`/desk/quote/${encodeURIComponent(s)}?account=paper`).catch(() => null); if (my !== ask || !d.isConnected) return; desk = x?.price ? { ...x, symbol: s } : null; if (!step) fill(); };
  const show = s => { step = s; $('[data-edit]').hidden = !!s; $('[data-read]').hidden = !s; $('[data-back]').textContent = s ? 'Back' : 'Cancel'; $('[data-go]').textContent = s ? 'Place both orders' : 'Review both orders'; err.textContent = ''; };
  f.plan.onchange = fill; f.a_type.onchange = f.b_type.onchange = fields; f.symbol.onchange = look; fill(); if (symbol) look();
  $('[data-back]').onclick = () => (step ? show(0) : d.close());
  f.onsubmit = async e => { e.preventDefault(); const o = pairOf(Object.fromEntries(new FormData(f)));
    if (!step) { $('[data-read]').innerHTML = `<h3 data-no-tr>${esc(o.symbol)}</h3><ol class="lkl">${[o.a, o.b].map(x => `<li>${esc(legText(x, money))}</li>`).join('')}</ol><p class="mu">${o.time_in_force === 'day' ? 'Both end at today’s close.' : 'Both wait up to 90 days.'} The first to fill cancels the other, and cancelling one cancels both. A stop can fill at a worse price than its level when the price jumps.</p>`; show(1); return $('[data-go]').focus(); }
    const b = $('[data-go]'); b.disabled = true; err.textContent = '';
    try { await H.api('/paper/orders/pair', { body: o }); done = true; d.close(); } catch (x) { show(0); err.textContent = x.message; } b.disabled = false; };
  return new Promise(r => { d.onclose = () => { d.remove(); r(done); }; d.showModal(); });
}
