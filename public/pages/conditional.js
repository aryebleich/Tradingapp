// Conditional orders on the practice account (E-08): the dialog on the Orders page, and the list with each order's checks.
import { KINDS, STUDIES, MAX_CONDS, cleanConds } from '../cond-core.js';

const STATUS = { waiting: 'Waiting', sending: 'Sending', sent: 'Sent', failed: 'Not sent', cancelled: 'Cancelled', expired: 'Ended' };
const opt = (o, on) => Object.entries(o).map(([v, t]) => `<option value="${v}"${v === on ? ' selected' : ''}>${t}</option>`).join('');
const DIR = `<label>Is<select name="dir"><option value="above">Above</option><option value="below">Below</option></select></label>`;
const symF = v => `<label>Symbol<input name="symbol" required maxlength="15" autocapitalize="characters" autocomplete="off" data-no-tr value="${v}"></label>`;
const FIELDS = {
  price: s => `${symF(s)}${DIR}<label>Price $<input name="value" type="number" step="any" min="0" required inputmode="decimal"></label>`,
  move: () => `${symF('SPY')}${DIR}<label>Move today %<input name="value" type="number" step="any" required value="1"></label>`,
  indicator: s => `${symF(s)}<label>Indicator<select name="study">${opt(STUDIES, 'rsi')}</select></label>${DIR}<label>Days<input name="n" type="number" min="2" max="200" required value="14"></label><label data-lvl>RSI level<input name="value" type="number" min="1" max="99" step="any" value="30"></label>`,
  time: () => '<label>New York time, or later<input name="at" type="time" min="09:30" max="15:55" required value="10:30"></label>',
};

/** Opens the dialog; resolves true when an order was set. */
export function conditionalOrder(H, { symbol = '' } = {}) {
  const { esc } = H, d = document.createElement('dialog'); d.className = 'secure okdlg lkd cnd'; d.setAttribute('aria-labelledby', 'cdH');
  d.innerHTML = `<form><h2 id="cdH">Order on a condition</h2><p class="mu">Your order is sent when every condition is true at the same time. We check every minute while the market is open. Practice money.</p>
    <div data-edit><fieldset><legend>Order</legend><div class="row"><label>Symbol<input name="osym" value="${esc(symbol)}" required maxlength="15" autocapitalize="characters" autocomplete="off" data-no-tr></label><label>Side<select name="side"><option value="buy">Buy</option><option value="sell">Sell</option></select></label><label>Shares<input name="qty" type="number" step="any" min="0" required inputmode="decimal"></label><label>Type<select name="type"><option value="market">Market</option><option value="limit">Limit</option></select></label><label data-lim hidden>Limit price $<input name="limit_price" type="number" step="any" min="0" inputmode="decimal"></label></div></fieldset>
      <div data-conds></div><button type="button" class="ghost small" data-add>Add a condition</button>
      <label class="cnd-days">Give up after<select name="days">${opt({ 1: '1 day', 7: '7 days', 30: '30 days', 90: '90 days' }, '30')}</select></label></div>
    <div data-read hidden></div><div class="err" role="alert"></div>
    <div class="row okbtns"><button type="button" class="ghost" data-back>Cancel</button><button data-go>Review</button></div></form>`;
  document.body.append(d);
  const f = d.querySelector('form'), $ = s => d.querySelector(s), box = $('[data-conds]'), err = $('.err'); let step = 0, done = false;
  const sets = () => [...box.children];
  const renum = () => { sets().forEach((x, i) => { x.querySelector('legend').textContent = i ? `And when (condition ${i + 1})` : 'When'; x.querySelector('[data-rm]').hidden = sets().length < 2; }); $('[data-add]').hidden = sets().length >= MAX_CONDS; };
  const add = (kind = 'price') => {
    const x = document.createElement('fieldset'); x.innerHTML = `<legend></legend><div class="row"><label class="wide">What<select name="kind">${opt(KINDS, kind)}</select></label></div><div class="row" data-f></div><button type="button" class="ghost small" data-rm>Remove this condition</button>`;
    const k = x.querySelector('[name=kind]'), fill = () => { x.querySelector('[data-f]').innerHTML = FIELDS[k.value](esc(f.osym.value.trim().toUpperCase())); const st = x.querySelector('[name=study]'); if (st) st.onchange = () => { x.querySelector('[data-lvl]').hidden = st.value !== 'rsi'; x.querySelector('[name=n]').value = st.value === 'rsi' ? 14 : 50; }; };
    k.onchange = fill; x.querySelector('[data-rm]').onclick = () => { x.remove(); renum(); $('[data-add]').focus(); }; fill(); box.append(x); renum(); return x;
  };
  add(); $('[data-add]').onclick = () => add('move').querySelector('select').focus();
  f.type.onchange = () => { $('[data-lim]').hidden = f.type.value !== 'limit'; f.limit_price.required = f.type.value === 'limit'; };
  // The order's symbol is what most conditions are about, so an empty one follows it.
  f.osym.onchange = () => { for (const x of sets()) { const s = x.querySelector('[name=symbol]'); if (s && !s.value) s.value = f.osym.value.trim().toUpperCase(); } };
  const val = () => ({ order: { symbol: f.osym.value.trim().toUpperCase(), side: f.side.value, qty: +f.qty.value, type: f.type.value, ...(f.type.value === 'limit' ? { limit_price: +f.limit_price.value } : {}) }, days: +f.days.value, conds: sets().map(x => Object.fromEntries([...x.querySelectorAll('[name]')].map(e => [e.name, e.value]))) });
  const show = s => { step = s; $('[data-edit]').hidden = !!s; $('[data-read]').hidden = !s; $('[data-back]').textContent = s ? 'Back' : 'Cancel'; $('[data-go]').textContent = s ? 'Set the order' : 'Review'; err.textContent = ''; };
  $('[data-back]').onclick = () => (step ? show(0) : d.close());
  f.onsubmit = async e => {
    e.preventDefault(); const b = $('[data-go]'), v = val(); err.textContent = ''; b.disabled = true;
    try {
      if (!step) {
        cleanConds(v.conds, v.order.symbol.includes('/')); const p = await H.api('/paper/conditional/preview', { body: v });
        $('[data-read]').innerHTML = `<h3>${esc(p.orderText)}</h3><p>Sent when ${p.rows.length > 1 ? 'all of these are' : 'this is'} true:</p><ul class="lkl">${p.rows.map(r => `<li>${esc(r.text)} <span class="mu">(now: ${esc(r.now)}, ${r.met ? 'true' : 'not yet'})</span></li>`).join('')}</ul>
          ${p.readyNow ? '<p class="warnbox">This is true right now, so the order goes out at the next check while the market is open.</p>' : p.from > new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) ? `<p class="mu">Checks start on ${esc(p.from)}, because that time has passed today.</p>` : ''}
          <p class="mu small-print">Your limits, pause days and kill switch are checked again when it is sent. ${v.order.type === 'limit' ? 'The limit order then waits for its price until the close.' : 'A market order fills at the price of that moment, which can differ from the one that met the condition.'} A price can jump past your level between two checks. If nothing happens in ${p.days} day${p.days === 1 ? '' : 's'}, it ends.</p>`;
        show(1);
      } else { await H.api('/paper/conditional', { body: v }); done = true; d.close(); }
    } catch (x) { show(0); err.textContent = x.message; }
    b.disabled = false;
  };
  return new Promise(r => { d.onclose = () => { d.remove(); r(done); }; d.showModal(); });
}
/** The member's conditional orders, waiting ones first. Nothing is drawn when there are none. */
export async function conditionalList(slot, H, tab) {
  const { esc } = H, when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  let got; try { got = (await H.api('/paper/conditional')).orders; } catch (e) { slot.innerHTML = `<section class="card"><h2>Orders on a condition</h2><p class="err" role="alert">${esc(e.message)}</p></section>`; return; }
  const l = got.filter(o => tab === 'all' || (o.status === 'waiting' || o.status === 'sending') === (tab === 'open')); if (!l.length) { slot.replaceChildren(); return; }
  slot.innerHTML = `<section class="card"><h2>Orders on a condition</h2><ul class="cndl">${l.map(o => `<li data-id="${o.id}"><div class="row"><b>${esc(o.orderText)}</b><span class="pill ${o.status === 'sent' ? 'pos' : o.status === 'failed' ? 'warn' : ''}">${STATUS[o.status] || esc(o.status)}</span></div>
      <p>When ${o.conds.map(esc).join('<br>and ')}</p>
      <p class="mu small-print">${o.status === 'waiting' ? `${o.last ? `Last check ${when(o.checkedAt)}: ${o.last.map(x => `${esc(x.text)} (${x.met ? 'true' : 'not yet'})`).join('; ')}` : 'Not checked yet'}. Ends ${when(o.expiresAt)}.` : `${o.doneAt ? when(o.doneAt) + '. ' : ''}${esc(o.note || '')}`}</p>
      <div class="row"><button type="button" class="ghost small" data-log aria-expanded="false">Show the checks</button>${o.status === 'waiting' ? '<button type="button" class="ghost small" data-stop>Cancel</button>' : ''}</div><div class="err"></div><div class="cnd-log" data-out hidden tabindex="0" role="region" aria-label="Checks"></div></li>`).join('')}</ul></section>`;
  for (const li of H.$$('[data-id]', slot)) {
    const id = li.dataset.id, out = H.$('[data-out]', li), b = H.$('[data-log]', li), stop = H.$('[data-stop]', li);
    b.onclick = async () => {
      const open = out.hidden; out.hidden = !open; b.setAttribute('aria-expanded', String(open)); b.textContent = open ? 'Hide the checks' : 'Show the checks'; if (!open) return;
      out.innerHTML = '<p class="mu">Loading…</p>';
      try { const c = (await H.api('/paper/conditional/' + id)).checks; out.innerHTML = c.length ? `<ol reversed>${c.map(x => `<li><span class="mu">${when(x.at)}</span> ${x.seen.map(s => `${esc(s.text)} (${s.met ? 'true' : 'not yet'})`).join('; ')}</li>`).join('')}</ol>` : '<p class="mu">No checks yet. They start when the market is open.</p>'; } catch (e) { out.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
    };
    if (stop) H.act(stop, async () => { await H.api('/paper/conditional/' + id, { method: 'DELETE' }); await conditionalList(slot, H, tab); return ''; });
  }
}
