// The risk preview inside an order review (RISK-01, src/trading/riskpreview.js): what the order could lose,
// what it does to cash and margin, and how the position fits the account. It loads on its own next to the
// order and never holds up the "Place order" button; if it can't load, it says so and the order still works.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const usd = x => (x == null ? '–' : (x < 0 ? '-$' : '$') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pc = x => (x == null ? '' : `${x < 0.1 && x > 0 ? '<0.1' : x < 10 ? +x.toFixed(1) : Math.round(x)}%`);

// The paper-to-live checklist (READY-01, src/trading/readiness.js). In a dialog the items are not links, so a tap can't
// change the page behind an open order.
export function readyHtml(r, { links = false } = {}) {
  return `<p><b>${r.done} of ${r.total} done</b></p><ul class="rdy">${r.items.map(i => `<li class="${i.ok ? 'on' : ''}"><span class="rdy-i" aria-hidden="true">${i.ok ? '✓' : ''}</span><span>${links && !i.ok ? `<a href="${esc(i.href)}">${esc(i.name)}</a>` : esc(i.name)}<span class="sr-only">${i.ok ? ' (done)' : ' (not done yet)'}</span><small class="mu">${esc(i.note)}</small></span></li>`).join('')}</ul><p class="mu small-print">${esc(r.note)}</p>`;
}
const first = p => (p.ready ? `<details class="rdy-box" ${p.ready.done < p.ready.total ? 'open' : ''}><summary>Your first real-money order here: a checklist</summary>${readyHtml(p.ready)}</details>` : '');
// The checks before the button (U-06): a mark and a word for each, never colour alone.
const MARK = { ok: ['✓', 'Passed'], look: ['!', 'Look at this'], stop: ['✕', 'In the way'] };
export const checksHtml = p => (p.checks?.length ? `<ul class="ockl" aria-label="Checks before this order">${p.checks.map(c => `<li class="oc-${c.state}"><span class="oc-i" aria-hidden="true">${MARK[c.state][0]}</span><span><span class="sr-only">${MARK[c.state][1]}: </span>${esc(c.text)}</span></li>`).join('')}</ul>` : '');
export function riskHtml(p) { return checksHtml(p) + numbers(p) + first(p); }
function numbers(p) {
  if (p.kind === 'close') return `<p class="rp-ok">This order makes your ${esc(p.symbol)} position smaller, from ${pc(p.weight.before) || '0%'} to ${pc(p.weight.after) || '0%'} of the account. Cash after it fills: <b>${usd(p.cash.after)}</b>.</p>${notes(p)}`;
  const bars = [['A typical day', p.typicalDay, 'its usual daily move, last 20 days'], ['A rough day', p.roughDay, 'twice the usual move'],
    p.atStop && ['At the stop', p.atStop, `${p.atStop.from === 'guard' ? 'your automatic stop-loss, ' : ''}${usd(p.atStop.price)}; a gap can lose more`],
    p.worst ? ['Worst case', p.worst, 'the price goes to zero'] : ['Worst case', null, 'a short sale has no limit']].filter(Boolean);
  const top = Math.max(...bars.map(b => b[1]?.usd || 0), 0.01);
  const bar = ([name, a, why]) => { const none = !a && name === 'Worst case' && !p.worst, w = none ? 100 : a ? Math.max(1.5, a.usd / top * 100) : 0;
    return a || none ? `<div class="rp-row"><span class="rp-n">${name}<small class="mu">${esc(why)}</small></span><span class="rp-bar" aria-hidden="true"><i class="${name === 'Worst case' ? 'max' : ''}" style="width:${w.toFixed(1)}%"></i></span><span class="rp-v num">${none ? 'No limit' : `-${usd(a.usd)}`}<small class="mu">${none ? '' : `${pc(a.pct)} of account`}</small></span></div>` : ''; };
  const b = Math.min(100, p.weight.before || 0), a = Math.min(100, p.weight.after || 0);
  return `<div class="rp-bars">${bars.map(bar).join('')}</div>
    <div class="rp-fit"><div class="rp-fitbar" role="img" aria-label="${esc(p.symbol)} goes from ${pc(p.weight.before) || '0%'} to ${pc(p.weight.after)} of the account"><i class="was" style="width:${Math.min(a, b)}%"></i><i class="add" style="width:${Math.max(0, a - b)}%"></i></div>
      <p class="small-print">${esc(p.symbol)}: <b>${pc(p.weight.before) || '0%'}</b> of the account now, <b>${pc(p.weight.after)}</b> after.</p></div>
    <div class="kv rp-kv">${p.power ? `<span>Buying power after</span><span class="num">${usd(Math.max(0, p.power.after))}</span>` : ''}<span>Cash after</span><span class="num">${usd(p.cash.after)}</span>
      <span>Borrowed on margin</span><span class="num">${p.cash.borrowed > 0 ? usd(p.cash.borrowed) : 'None'}</span>
      <span title="Leveraged funds counted at their multiple">Account exposure</span><span class="num">${pc(p.exposure.before) || '0%'} → ${pc(p.exposure.after)}</span>
      ${p.rewardRisk ? `<span>Reward to risk</span><span class="num">${p.rewardRisk.toFixed(2)} : 1</span>` : ''}
      ${p.fits ? `<span>Most that fits your ${p.fits.riskPct}% rule</span><span class="num">${p.fits.shares}</span>` : ''}</div>${notes(p)}`;
}
const notes = p => `${p.rules?.blocked && !p.checks ? `<p class="warn rp-block"><b>Your own rules will refuse this order:</b> ${esc(p.rules.blocked)}</p>` : ''}
  ${(p.rules?.notes || []).map(n => `<p class="warn">${esc(n)}</p>`).join('')}
  ${p.warnings.length ? `<ul class="rp-warn">${p.warnings.map(w => `<li>${esc(w.text)}</li>`).join('')}</ul>` : ''}`;

// The same money, risk and checks inside a ticket, above its button, while the member types (U-06). order():
// the fields now, or null when there is nothing to check yet. One request, after a short pause, per change.
export function liveChecks(el, api, order) {
  let t = null, n = 0, last = '';
  const run = async () => {
    if (!el.isConnected) return;
    const o = order(), key = JSON.stringify(o); if (!o) { n++; last = ''; el.innerHTML = ''; return; } if (key === last) return;
    last = key; const my = ++n; el.setAttribute('aria-busy', 'true');
    try { const p = await api('/risk/preview', { body: o }); if (my !== n) return;
      el.innerHTML = `<div class="oc-box"><div class="kv"><span>${p.side === 'buy' ? 'Estimated cost' : 'Estimated proceeds'}</span><span class="num">${usd(p.value)}</span>${p.power && p.kind !== 'close' ? `<span>Buying power after</span><span class="num">${usd(Math.max(0, p.power.after))}</span>` : ''}${p.atStop ? `<span>Loss at the stop</span><span class="num">-${usd(p.atStop.usd)}${p.atStop.pct == null ? '' : ` (${p.atStop.pct}%)`}</span>` : ''}</div>${checksHtml(p)}</div>`;
    } catch { if (my === n) { last = ''; el.innerHTML = ''; } } // the review step says it when the checks can't load
    finally { if (my === n) el.removeAttribute('aria-busy'); }
  };
  const soon = () => { clearTimeout(t); t = setTimeout(run, 600); };
  soon(); return soon;
}

// Returns the block's HTML for a review dialog and fills it once the dialog is on the page.
let seq = 0;
export function riskSlot(api, order) {
  const id = `rp${++seq}`;
  const load = async stop => {
    let html;
    try { html = riskHtml(await api('/risk/preview', { body: { ...order, ...(stop > 0 ? { stop } : {}) } })); }
    catch (e) { html = `<p class="mu">The risk preview could not load (${esc(e.message)}). You can still review and send the order.</p>`; }
    return html;
  };
  const first = load(+order.stop);
  setTimeout(async () => {
    const el = document.getElementById(id); if (!el) return;
    const body = el.querySelector('.rp-body'), inp = el.querySelector('input'); let t = null, n = 0;
    if (inp) {
      inp.onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); }; // Enter must not close the review
      inp.oninput = () => { clearTimeout(t); t = setTimeout(async () => { const my = ++n, h = await load(+inp.value); if (my === n && body.isConnected) body.innerHTML = h; }, 350); };
    }
    const h = await first; if (!n && body.isConnected) body.innerHTML = h;
  }, 0);
  return `<section class="riskprev" id="${id}" aria-label="Risk preview"><h3 class="rv-h">What this could lose</h3><div class="rp-body" aria-live="polite"><p class="mu">Working out the risk…</p></div>
    ${order.side !== 'sell' && !(+order.stop > 0) ? '<label class="rp-stop">Try a stop price<input type="number" inputmode="decimal" step="any" min="0" placeholder="Optional"><small class="mu">Only for this preview. It is not sent with the order.</small></label>' : ''}
    <p class="mu small-print">Estimates from past prices. Real losses can be larger. Not investment advice.</p></section>`;
}
