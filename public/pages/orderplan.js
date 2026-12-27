// BTOOL-01: the review of a list of orders. The member sees every order with its cost, confirms once, and then sees
// what happened to each one. Used by Bright Cash and the other tools that work across brokers.
export async function reviewPlan(H, plan, { done } = {}) {
  const { esc, money } = H, ok = plan.orders.filter(o => o.ok), n = ok.length, m = plan.meta || {};
  const d = document.createElement('dialog'); d.className = 'secure planreview';
  const row = o => `<li class="${o.ok ? '' : 'off'}"><div><b>${o.side === 'sell' ? 'Sell' : 'Buy'} ${esc(String(o.qty))} <span data-no-tr>${esc(o.symbol)}</span></b><span class="mu">${esc(o.accountName)}${o.note ? ' · ' + esc(o.note) : ''}</span>${o.error ? `<span class="neg">Left out: ${esc(o.error)}</span>` : ''}${o.warn ? `<span class="mu">${esc(o.warn)}</span>` : ''}</div>${o.ok ? `<div class="num"><b>${money(o.amount)}</b><span class="mu">${o.fees == null ? 'Fees not known' : 'Fees ' + money(o.fees)}</span></div>` : ''}</li>`;
  const facts = [plan.sells ? ['Estimated sales', money(plan.sells)] : null, plan.buys ? ['Estimated purchases', money(plan.buys)] : null, ['Estimated fees', plan.feesKnown ? money(plan.fees) : `${money(plan.fees)}, plus fees your broker did not tell us`], ...(m.facts || [])].filter(Boolean);
  d.innerHTML = `<form method="dialog"><h2>${esc(plan.title)}</h2><p class="mu">${plan.live ? '<b class="warn">Real money</b> · ' : 'Practice account · '}Nothing is sent until you confirm.</p>
    <ul class="planrows">${plan.orders.map(row).join('')}</ul>
    <dl>${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    ${m.note ? `<p class="mu small-print">${esc(m.note)}</p>` : ''}<p class="mu small-print">Market orders for today, at estimated prices: each can fill higher or lower. This review is good for ${plan.minutes} minutes.</p>
    <div class="err" role="alert"></div>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="ghost" value="no">Cancel</button>${n ? `<button type="button" data-go>Confirm ${n === 1 ? 'this order' : `these ${n} orders`}</button>` : ''}</div></form>`;
  document.body.append(d); d.onclose = () => { d.remove(); }; d.showModal();
  const go = d.querySelector('[data-go]'); if (!go) return;
  go.onclick = async () => {
    const no = d.querySelector('[value=no]'); go.disabled = no.disabled = true; go.textContent = 'Sending…'; d.oncancel = e => e.preventDefault();
    let r; try { r = await H.api(`/order-plans/${encodeURIComponent(plan.id)}/send`, { body: { confirmed: true } }); }
    catch (e) { d.oncancel = null; no.disabled = false; no.textContent = 'Close'; go.remove(); d.querySelector('.err').textContent = e.status >= 400 && e.status < 500 ? e.message : 'We did not get an answer. Look at your orders before you try again.'; return; }
    d.oncancel = null;
    d.innerHTML = `<form method="dialog"><h2>${r.refused ? (r.sent ? 'Some orders were sent' : 'No order was sent') : r.sent === 1 ? 'Your order was sent' : 'Your orders were sent'}</h2><ul class="planrows">${resultRows(H, r.results)}</ul>
      <div class="row" style="justify-content:flex-end;gap:8px"><button value="ok">Done</button></div></form>`;
    d.onclose = () => { d.remove(); done?.(r); };
  };
}
export const resultRows = ({ esc, money }, list) => list.map(o => `<li class="${o.ok ? '' : 'off'}"><div><b>${o.side === 'sell' ? 'Sell' : 'Buy'} ${esc(String(o.qty))} <span data-no-tr>${esc(o.symbol)}</span></b><span class="mu">${esc(o.accountName)}</span>${o.ok ? '' : `<span class="neg">${esc(o.error)}</span>`}</div><div class="num">${o.ok ? `<b>${esc(o.status || 'sent')}</b>${o.price ? `<span class="mu">at ${money(o.price)}</span>` : ''}` : '<b>Not sent</b>'}</div></li>`).join('').replaceAll('<b>Not sent</b>', '<b class="neg">Not done</b>');
