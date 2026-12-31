// Brackets on the order tickets (BRKT-01): a target and a stop sent with the entry, and saved templates that
// fill both (and the shares) with one tap. Nothing is sent from here: the ticket's review still comes first.
import { planOf, outcome, MAX_TEMPLATES } from '../bracket-core.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = x => (+x).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: Math.abs(x) < 1 ? 4 : 2 });
export const supported = account => account === 'paper' || /^alpaca/.test(account || '');
let cache = null; // the member's templates, loaded once per visit
const load = api => (cache ||= api('/brackets').catch(e => { cache = null; throw e; }));

// opts: { api, context: () => ({ entry, side, equity, money }), onPick(plan, template) }
// Draws the template chips and the editor into `el`.
export function templateRow(el, opts) {
  const draw = d => {
    if (!el.isConnected) return;
    el.innerHTML = `<div class="amtfracs brkchips" role="group" aria-label="Bracket templates">${d.templates.map((t, i) => `<button type="button" class="chip" data-tpl="${i}" title="Stop ${t.stopPct}%, target ${t.targetPct}%${t.riskPct ? `, size by ${t.riskPct}% risk` : ''}">${esc(t.name)}</button>`).join('')}<button type="button" class="chip" data-edit>Edit templates</button></div><p class="mu small-print" data-note aria-live="polite">${d.examples ? 'These two are examples of how a template works, not suggestions. Edit them to your own numbers.' : ''}</p>`;
    const note = el.querySelector('[data-note]');
    el.querySelectorAll('[data-tpl]').forEach(b => (b.onclick = () => {
      const t = d.templates[+b.dataset.tpl], c = opts.context(), p = planOf(t, c);
      if (!p) { note.textContent = 'Waiting for a price. Try again in a moment, or enter the limit price first.'; return; }
      opts.onPick(p, t);
      const live = el.querySelector('[data-note]'); if (!live) return;
      live.textContent = `${t.name}: stop ${t.stopPct}% and target ${t.targetPct}% from ${usd(c.entry)}.${t.riskPct ? (p.qty === 0 ? ' There is not enough money for one share at this risk.' : p.qty == null ? ' Enter the number of shares.' : p.capped ? ` ${p.qty} shares: all your money allows, less than ${t.riskPct}% at risk.` : ` ${p.qty} shares: about ${t.riskPct}% of the account at risk.`) : ' Enter the number of shares.'}`;
    }));
    el.querySelector('[data-edit]').onclick = () => edit(d);
  };
  const row = (t = {}) => `<div class="brkrow"><label>Name<input data-f="name" maxlength="24" value="${esc(t.name || '')}"></label><label>Stop %<input data-f="stopPct" type="number" step="any" min="0.1" max="50" value="${t.stopPct ?? ''}"></label><label>Target %<input data-f="targetPct" type="number" step="any" min="0.1" value="${t.targetPct ?? ''}"></label><label>Risk %<input data-f="riskPct" type="number" step="any" min="0" max="10" placeholder="off" value="${t.riskPct || ''}"></label><button type="button" class="small ghost" data-del aria-label="Remove this template">Remove</button></div>`;
  const edit = d => {
    el.innerHTML = `<div class="brkedit">${(d.templates.length ? d.templates : [{}]).map(row).join('')}<p class="mu small-print">Risk % is how much of the account the order loses at the stop; the shares are worked out from it. Leave it empty to type the shares yourself.</p><div class="row"><button type="button" class="small" data-save>Save templates</button><button type="button" class="small ghost" data-add>Add one</button><button type="button" class="small ghost" data-back>Cancel</button></div><p class="err" data-err role="alert"></p></div>`;
    const box = el.querySelector('.brkedit'), err = el.querySelector('[data-err]');
    box.oninput = e => e.stopPropagation(); // typing here is not typing in the order
    box.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); el.querySelector('[data-save]').click(); } };
    box.onclick = e => { if (e.target.closest('[data-del]')) e.target.closest('.brkrow').remove(); };
    el.querySelector('[data-add]').onclick = () => { const all = box.querySelectorAll('.brkrow'); if (all.length >= MAX_TEMPLATES) { err.textContent = `Up to ${MAX_TEMPLATES} templates.`; return; } (all[all.length - 1] || err).insertAdjacentHTML(all.length ? 'afterend' : 'beforebegin', row()); };
    el.querySelector('[data-back]').onclick = () => draw(d);
    el.querySelector('[data-save]').onclick = async e => {
      const templates = [...box.querySelectorAll('.brkrow')].map(r => Object.fromEntries([...r.querySelectorAll('[data-f]')].map(i => [i.dataset.f, i.value.trim()])));
      e.target.disabled = true;
      try { const r = await opts.api('/brackets', { method: 'PUT', body: { templates } }); cache = Promise.resolve(r); draw(r); }
      catch (x) { err.textContent = x.message; e.target.disabled = false; }
    };
  };
  load(opts.api).then(draw, () => { el.innerHTML = '<p class="mu small-print">Your templates could not load. You can still type the target and the stop.</p>'; });
}
// What the bracket risks and could make, in one line, or what is missing.
export function outcomeLine({ entry, side, stop, target, qty }) {
  if (!(stop > 0) || !(target > 0)) return 'Enter both prices, or tap a template.';
  if (!(entry > 0)) return '';
  const o = outcome({ entry, side, stop, target, qty: qty > 0 ? qty : 1 });
  if (!o) return side === 'sell' ? 'For a short sale the target belongs below the entry price and the stop above it.' : 'The target belongs above the entry price and the stop below it.';
  return `${qty > 0 ? 'About' : 'Per share: about'} ${usd(o.loss)} lost at the stop, ${usd(o.gain)} made at the target (${o.rr.toFixed(1)} to 1), before costs. After a gap a stop can fill at a worse price.`;
}

// The quick ticket's part: a check box that opens the target, the stop and how long they stay.
export const bracketHtml = () => `<div class="qbrk" hidden><label class="check"><input type="checkbox" name="brk_on"> Add a target and a stop (bracket)</label>
  <div class="qbrkbody" hidden><div class="qbrktpl"></div>
    <div class="row"><label>Target price<input name="brk_tp" type="number" step="any" min="0"></label><label>Stop price<input name="brk_sl" type="number" step="any" min="0"></label></div>
    <label>Good for<select name="brk_tif"><option value="gtc">Until cancelled (GTC)</option><option value="day">Today only (Day)</option></select></label>
    <p class="mu small-print qbrkline" aria-live="polite"></p>
    <p class="mu small-print">When one side fills, the other is cancelled. With "Today only", the target and the stop end at the close and you keep the shares.</p></div></div>`;
// opts: { api, account, side, type, price, equity, money, onFill(), onLayout() }
export function wireBracket(t, opts) {
  const box = t.querySelector('.qbrk'), body = t.querySelector('.qbrkbody'); let wired = false;
  const allowed = () => supported(opts.account()) && opts.side() === 'buy' && ['market', 'limit'].includes(opts.type());
  const on = () => allowed() && t.brk_on.checked;
  const entry = () => (opts.type() === 'limit' ? +t.limit_price.value || null : opts.price());
  const refresh = () => {
    box.hidden = !allowed(); body.hidden = !on();
    if (on() && !wired) { wired = true; templateRow(t.querySelector('.qbrktpl'), { api: opts.api, context: () => ({ entry: entry(), side: 'buy', equity: opts.equity(), money: opts.money() }), onPick: p => { t.brk_tp.value = p.target; t.brk_sl.value = p.stop; if (p.qty) { t.qty.value = p.qty; t.notional.value = ''; } refresh(); opts.onFill(); } }); }
    if (on()) t.querySelector('.qbrkline').textContent = outcomeLine({ entry: entry(), side: 'buy', stop: +t.brk_sl.value, target: +t.brk_tp.value, qty: +t.qty.value });
  };
  t.brk_on.onchange = () => { refresh(); opts.onLayout?.(); };
  return { on, refresh, allowed,
    /** The stop and the target as percentages of the entry price, for a saved order (E-18). Null when there is no bracket. */
    percents() { const e = entry(); return on() && e > 0 ? { stopPct: +((1 - t.brk_sl.value / e) * 100).toFixed(2), targetPct: +((t.brk_tp.value / e - 1) * 100).toFixed(2) } : null; },
    /** Fills the bracket from a saved order's percentages, and the shares when it is sized by risk. Returns the plan, or null without a price. */
    use(p) {
      const plan = planOf({ stopPct: p.stopPct, targetPct: p.targetPct, riskPct: p.riskPct || 0 }, { entry: entry(), side: 'buy', equity: opts.equity(), money: opts.money() }); if (!plan) return null;
      t.brk_tp.value = plan.target; t.brk_sl.value = plan.stop; if (p.riskPct) t.qty.value = plan.qty || ''; refresh(); return plan;
    },
    // The order's bracket fields, checked before the review.
    fields() {
      const tp = +t.brk_tp.value, sl = +t.brk_sl.value, qty = +t.qty.value, px = entry();
      if (!Number.isInteger(qty) || !(qty > 0)) throw new Error('A bracket needs a whole number of shares');
      if (!(tp > 0) || !(sl > 0)) throw new Error('Enter the target and the stop, or tap a template');
      if (px > 0 && !outcome({ entry: px, stop: sl, target: tp, qty })) throw new Error('The target belongs above the entry price and the stop below it');
      return { order_class: 'bracket', take_profit: { limit_price: tp }, stop_loss: { stop_price: sl }, time_in_force: t.brk_tif.value };
    } };
}
