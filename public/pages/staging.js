// The order list on both tickets (STAGE-01): "Add to list" keeps an order without sending it, and one review
// shows what all of them do to the account together. src/trading/staging.js checks and sends them.
import { cleanStaged } from '../staging-core.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = x => (x == null ? '–' : (x < 0 ? '-$' : '$') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pc = x => (x == null ? '–' : `${Math.round(x)}%`);

export const stageButton = () => '<button type="button" class="ghost" data-stageadd title="Keep this order and send several together with one review">Add to list</button>';
export const stageSlot = () => '<div class="stage" data-stage></div>';

// What the review shows for the whole list.
export function reviewHtml(c) {
  return `<ol class="stage-rv">${c.orders.map(o => `<li><span data-no-tr>${esc(o.text)}</span><b class="num">${o.value == null ? 'No price' : usd(o.value)}</b>${o.blocked ? `<span class="warn">Would be refused: ${esc(o.blocked)}</span>` : ''}</li>`).join('')}</ol>
    <div class="kv"><span>Buys</span><span class="num">${usd(c.buys)}</span><span>Sells</span><span class="num">${usd(c.sells)}</span>
      <span>Cash now, then after</span><span class="num">${usd(c.cash.before)} → ${usd(c.cash.after)}</span>
      ${c.atStop ? `<span>Lost if every bracket stops out</span><span class="num">${usd(c.atStop)}</span>` : ''}
      ${c.weights.length ? `<span>Biggest after</span><span class="num" data-no-tr>${c.weights.slice(0, 3).map(w => `${esc(w.symbol)} ${pc(w.after)}`).join(', ')}</span>` : ''}
      <span title="Leveraged funds counted at their multiple">Account exposure</span><span class="num">${pc(c.exposure.before)} → ${pc(c.exposure.after)}</span></div>
    ${c.warnings.length ? `<ul class="rp-warn">${c.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    <p class="mu small-print">Sells are sent first. If one order is refused, the others still go. Values are estimates at the limit price, or at the last price for market orders; the price you get can differ.</p>`;
}

// opts: { api, account(), order() → the ticket's fields (throws when incomplete), reviewOrder, onSent() }
export function wireStage(form, opts) {
  const slot = form.querySelector('[data-stage]'), addBtn = form.querySelector('[data-stageadd]'), { api } = opts;
  if (!slot || !addBtn) return;
  let results = null, busy = false;
  const say = (m, ok = false) => { const e = slot.querySelector('[data-msg]'); if (e) { e.className = ok ? 'ok' : 'err'; e.textContent = m; } };
  const guard = async fn => { if (busy) return; busy = true; slot.classList.add('busy'); addBtn.disabled = true;
    try { await fn(); } catch (e) { if (!slot.firstChild) slot.innerHTML = '<p data-msg role="status"></p>'; say(e.message); } finally { busy = false; slot.classList.remove('busy'); addBtn.disabled = false; } };
  const draw = d => {
    if (!slot.isConnected) return;
    const n = d.orders.length;
    if (!n && !results) { slot.innerHTML = ''; return; }
    slot.innerHTML = `<h3>Order list${n ? ` <span class="mu">${n} of ${d.max}</span>` : ''}</h3>
      ${results ? `<ul class="stage-res" role="status">${results.map(r => `<li class="${r.ok ? 'pos' : 'neg'}"><span data-no-tr>${esc(r.text)}</span>: ${r.ok ? `${r.status === 'filled' ? 'filled' : 'sent'}${r.price ? ' at ' + usd(r.price) : ''}` : esc(r.error)}${(r.notes || []).map(x => `<br><span class="mu">${esc(x)}</span>`).join('')}</li>`).join('')}</ul>` : ''}
      ${n ? `<ul class="stage-list">${d.orders.map(o => `<li><span><span data-no-tr>${esc(o.text)}</span>${o.error && !results ? `<br><span class="warn">${o.unsure ? '' : 'Refused last time: '}${esc(o.error)}</span>` : ''}</span><button type="button" class="ghost small" data-del="${o.id}" aria-label="Remove ${esc(o.text)}">Remove</button></li>`).join('')}</ul>
        <div class="row"><button type="button" data-all>${n === 1 ? 'Review it' : `Review all ${n}`}</button><button type="button" class="ghost" data-clear>Clear list</button></div>` : ''}
      <p data-msg role="status"></p>`;
    slot.querySelectorAll('[data-del]').forEach(b => (b.onclick = () => guard(async () => { await api('/staging/' + b.dataset.del, { method: 'DELETE' }).catch(e => { if (e.status !== 404) throw e; }); await load(); })));
    const c = slot.querySelector('[data-clear]'), a = slot.querySelector('[data-all]');
    if (c) c.onclick = () => guard(async () => { if (!confirm(`Remove ${n === 1 ? 'this order' : `these ${n} orders`} from the list? Nothing was sent.`)) return; await api('/staging?account=' + encodeURIComponent(opts.account()), { method: 'DELETE' }); results = null; await load(); });
    if (a) a.onclick = () => guard(async () => {
      const account = opts.account(), v = await api('/staging/check', { body: { account } }), k = v.orders.length;
      const html = (d.orders.some(o => o.unsure) ? '<p class="warn"><b>One of these may already be at your brokerage.</b> Check your open orders first.</p>' : '') + reviewHtml(v);
      if (!(await opts.reviewOrder({ account, title: k === 1 ? 'Review 1 order' : `Review ${k} orders`, rows: [['Mode', v.live ? 'Live: real money' : account === 'paper' ? 'Paper: practice money' : 'Test money at your brokerage']], html, okText: k === 1 ? 'Send the order' : `Send all ${k} orders` }))) return;
      const r = await api('/staging/send', { body: { account, confirmed: true, ids: v.orders.map(o => o.id) } });
      results = r.results; draw(r); say(`${r.sent} sent${r.refused ? `, ${r.refused} not sent and still in the list` : ''}.`, !r.refused);
      opts.onSent?.(r);
    });
  };
  const load = async () => draw(await api('/staging?account=' + encodeURIComponent(opts.account())));
  addBtn.onclick = () => guard(async () => {
    const order = await opts.order(); cleanStaged(order); // a plain message before anything is saved
    results = null; draw(await api('/staging', { body: { account: opts.account(), order } })); say('Added. Nothing has been sent yet.', true);
  });
  load().catch(() => {}); // the ticket works without the list
}
