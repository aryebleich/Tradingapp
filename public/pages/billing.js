// Plans and billing (#/billing, #/funding).
// Moved out of public/app.js (APP-01) so the first page load is smaller: loaded the first time one of
// these pages opens (lazyRoutes in app.js). `h` is the app's page kit: ME, CFG and the theme are read
// through it (they change while the app runs), the rest are the app's own helpers.
import { openPay, manageCard, cardDone } from '../payform.js';
let h, routes, $, $$, accounts, act, api, date, esc, form, isPaid, money, money0, render, subscribed;
export function setup(kit) {
  if (h) return;
  h = kit; routes = kit.routes;
  ({ $, $$, accounts, act, api, date, esc, form, isPaid, money, money0, render, subscribed } = kit);
}
// ---------- funding & plans ----------
// The plain facts next to the prices (PRICE-02, docs/research/pricing-ladder-review.md): software, not
// a broker; how to cancel, with no fee and no call; and the plan's cost against a small account. The
// example uses the cheapest priced plan's cost for a year from Admin → Prices; without one it is left out.
function honestHtml(plans = {}) {
  const priced = Object.values(plans).filter(p => p && p.monthly > 0).map(p => ({ ...p, yearly: p.yearly > 0 ? p.yearly : p.monthly * 12 })).sort((a, b) => a.yearly - b.yearly)[0];
  const ex = priced ? ` For example, ${esc(priced.name)} at ${money0(priced.yearly, priced.currency)} a year is ${(priced.yearly / 5000 * 100).toFixed(1)}% of a $5,000 account, every year.` : '';
  return `<div class="card honest" id="cancelHow"><h2>Before you choose</h2>
    <p><b>Brightolio is software, not a broker.</b> Your money and your trades stay at your own brokerage (or in the practice account); Brightolio never holds your cash.</p>
    <p><b>Cancel anytime, without a call or a fee:</b> Plans &amp; billing → Manage billing → Cancel plan. You keep the plan until the end of the period you paid for, and it does not renew.</p>
    <p><b>A small account?</b> Starter and Pro cover what most small accounts need. A subscription is a cost against your returns, so weigh its yearly price against the size of your account.${ex}</p></div>`;
}
// Helcim's secure payment window (HelcimPay.js); the result is verified on the server.
function helcimPay(checkoutToken, ledgerId) {
  return new Promise((resolve, reject) => {
    const open = () => window.appendHelcimPayIframe(checkoutToken);
    const onMsg = async e => {
      if (e.data?.eventName !== 'helcim-pay-js-' + checkoutToken) return;
      if (e.data.eventStatus === 'ABORTED') { window.removeEventListener('message', onMsg); window.removeHelcimPayIframe?.(); reject(new Error('Payment cancelled')); }
      if (e.data.eventStatus === 'SUCCESS') {
        window.removeEventListener('message', onMsg); window.removeHelcimPayIframe?.();
        const m = typeof e.data.eventMessage === 'string' ? JSON.parse(e.data.eventMessage) : e.data.eventMessage;
        try { await api('/funding/helcim/confirm', { body: { ledgerId, data: m?.data?.data ?? m?.data, hash: m?.data?.hash ?? m?.hash } }); resolve(); } catch (err) { reject(err); }
      }
    };
    window.addEventListener('message', onMsg);
    if (window.appendHelcimPayIframe) return open();
    const s = document.createElement('script'); s.src = 'https://secure.helcim.app/helcim-pay/services/start.js'; s.onload = open; s.onerror = () => reject(new Error('Could not load the payment window'));
    document.head.append(s);
  });
}

// PAY-01: back from Stripe. The server asks Stripe whether the payment went through; a few tries, then a plain message.
let turning = false;
async function turnOn(view) {
  if (turning) return;
  turning = true;
  try {
    for (const wait of [0, 2000, 3000, 5000, 8000]) {
      await new Promise(r => setTimeout(r, wait));
      if (!view.isConnected || !$('#planOn', view)) return;
      const r = await api('/billing/confirm', { body: {} }).catch(() => null);
      if (r?.pending) { await h.refreshMe(); if ($('#planOn', view)) render(); return; } // PAY-03: a bank payment
      if (r?.on) { await h.refreshMe(); h.setCfg(null); if ($('#planOn', view)) render(); return; }
    }
    const b = $('#planOn', view); if (b) b.textContent = 'Your payment is still being confirmed. Your plan turns on by itself as soon as it is; you don\'t need to pay again.';
  } finally { turning = false; }
}

export function registerBilling(own, kit) {
  setup(kit);
  own.funding = own.billing = async (view, q) => {
    h.cfg() || h.setCfg(await api('/config'));
    const [pt, ledger, fees, pay, accts, cr, aip] = await Promise.all([api('/billing/texts').catch(() => null), api('/ledger'), api('/fees'), api('/funding/methods').catch(() => ({ methods: [], fee: {} })), accounts(), api('/credits').catch(() => null), api('/aiplans').catch(() => null)]);
    let yearly = q.get('interval') === 'year';
    const days = h.cfg().trialDays || 14, trial = !h.me().trialUsed, paid = isPaid(h.me());
    const status = h.me().planStatus === 'trialing' ? `Free trial · renews ${h.me().planRenews ? new Date(h.me().planRenews).toLocaleDateString() : ''}` : h.me().planStatus === 'past_due' ? 'Payment failed: check your card or bank account' : h.me().planRenews ? `Renews ${new Date(h.me().planRenews).toLocaleDateString()}` : '';
    // The plans on sale (a member's own older plan comes along marked legacy); yearly shows only when a yearly price is set.
    const plans = Object.fromEntries(Object.entries(h.cfg().plans).filter(([, p]) => !p.legacy)), hasYearly = Object.entries(plans).some(([k, p]) => k !== 'free' && p.yearly > 0);
    if (!hasYearly) yearly = false;
    const did = new Set(), once = k => q.get(k) && !did.has(k) && did.add(k); // a link's request is done once, not on every redraw
    const draw = () => {
      view.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center"><h1>Plans & billing</h1>${h.me().plan !== 'free' ? '<div class="row"><button class="ghost" id="cancelPause">Cancel or pause</button><button class="ghost" id="portal">Manage billing</button></div>' : ''}</div>
      <div id="payNote" role="status"></div><div id="paySlot"></div>
      ${h.me().planStatus === 'paused' ? '<div class="banner" role="status">Your plan is paused: no charge, and the account uses the free plan until billing resumes. <a href="#" id="pausedOpen">Resume or see the date</a></div>' : ''}
      ${h.me().pendingPlan?.state === 'processing' ? `<div class="banner" role="status"><b>Your bank payment is on its way.</b> It can take up to 4 business days. Your plan turns on by itself when it clears; please don't pay again.</div>` : h.me().pendingPlan?.state === 'failed' && !paid ? '<div class="banner warn" role="alert"><b>Your bank payment didn\'t go through.</b> Your plan was not turned on and nothing more will be taken. You can try again below with a card or another bank account.</div>' : ''}
      ${q.get('plan') && !h.me().pendingPlan ? `<div class="banner" id="planOn" role="status">${paid && h.me().plan !== 'free' ? 'Thank you! Your plan is on.' : 'Thank you! Turning your plan on…'}</div>` : ''}
      ${q.get('ok') ? '<div class="banner">Thank you! Your payment is being processed. It shows in your billing history below.</div>' : ''}
      ${q.get('credits') ? '<div class="banner">Thank you! Your credits are being added. It can take a few seconds to show here. If you paid from your bank account, they are added when the payment clears, which can take up to 4 business days.</div>' : ''}
      ${h.me().plan !== 'free' ? `<div class="banner">You are on <b>${esc(h.cfg().plans[h.me().plan]?.name || h.me().plan)}</b>${h.me().planInterval === 'year' ? ' (yearly)' : ''}. ${esc(status)}</div>` : trial ? `<div class="banner">Every paid plan starts with a <b>${days}-day free trial</b>. You won't be charged until it ends, and you can cancel anytime.</div>` : ''}
      ${pt?.show ? `<label class="chk"><input type="checkbox" id="payTexts" ${pt.on ? 'checked' : ''} ${pt.phone || pt.on ? '' : 'disabled'}> <span>Text me about my payments (started, receipt, or a problem). Msg & data rates may apply. Reply STOP to stop.${pt.phone ? '' : ' <a href="#/settings">Add your phone first</a>.'}</span></label>` : ''}
      ${h.me().planStatus === 'trialing' ? `<label class="chk"><input type="checkbox" id="trialEmails" ${h.me().trialEmails ? 'checked' : ''}> Email me 3 days and 1 day before my trial ends</label>` : ''}
      <div id="manageBox"></div>
      <div class="billing-toggle" ${hasYearly ? '' : 'hidden'}><div class="seg" id="interval"><button data-i="month" class="${yearly ? '' : 'on'}">Monthly</button><button data-i="year" class="${yearly ? 'on' : ''}">Yearly <span class="save">2 months free</span></button></div></div>
      <div class="plans ${Object.keys(plans).length < 3 ? 'two' : ''}">${Object.entries(plans).map(([k, p]) => {
        // Prices come only from Admin → Prices (src/billing/prices.js), in their own currency. Free is Starter; a paid
        // plan without a price shows that and can't be chosen.
        const cur = h.me().plan === k, free = k === 'free', priced = free || p.monthly > 0;
        const m = n => money0(n, p.currency);
        // Yearly: the monthly amount large (what people compare), the yearly charge right under it.
        return `<div class="card plan ${p.popular ? 'best' : ''}">${p.popular ? '<div class="ribbon">Recommended</div>' : ''}
          <h2 style="margin:0">${esc(p.name)}${h.cfg().tiers?.[k] && h.cfg().tiers[k] !== p.name ? ` <small class="tier">${esc(h.cfg().tiers[k])}</small>` : ""} ${cur ? '<span class="pill">Current</span>' : ''}</h2><div class="mu" style="font-size:var(--t-base)">${esc(p.tagline || '')}</div>
          ${free ? '<div class="price">Free<small> forever</small></div><div style="height:19px"></div>' : !priced ? '<div class="price mu" style="font-size:var(--t-lg)">Price not set yet</div><div style="height:19px"></div>'
            : `<div class="price">${m(yearly ? p.yearly / 12 : p.monthly)}<small>/month</small></div>${yearly ? `<div class="mu" style="font-size:var(--t-sm)">${m(p.yearly / 12)}/month, billed ${m(p.yearly)} yearly</div>` : p.yearly > 0 ? `<div class="mu" style="font-size:var(--t-sm)">or ${m(p.yearly / 12)}/month billed yearly</div>` : ''}<p class="renew">Renews at ${yearly ? m(p.yearly) + ' a year' : m(p.monthly) + ' a month'} until you cancel. <a href="#cancelHow" data-go="#cancelHow">How to cancel</a></p>`}
          <ul>${p.features.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
          ${!free && priced && !cur ? `<button data-plan="${k}" class="${p.popular ? '' : 'ghost'}">${trial && !subscribed() ? `Start ${days}-day free trial` : subscribed() ? `Switch to ${esc(p.name)}` : `Choose ${esc(p.name)}`}</button>` : cur ? '<button class="ghost" disabled>Your plan</button>' : ''}</div>`;
      }).join('')}</div>
      ${h.cfg().institutional ? `<div class="card plan inst"><h2 style="margin:0">${esc(h.cfg().institutional.name)}</h2><div class="mu" style="font-size:var(--t-base)">${esc(h.cfg().institutional.tagline)}</div>
        <div class="price">${h.cfg().institutional.from > 0 ? `From ${money0(h.cfg().institutional.from, h.cfg().institutional.currency)}<small>/month</small>` : '<span class="mu" style="font-size:var(--t-lg)">Price on request</span>'}</div><div class="mu" style="font-size:var(--t-sm)">On an annual contract; no card is taken here.</div>
        <ul>${h.cfg().institutional.features.map(f => `<li>${esc(f)}</li>`).join('')}</ul><button type="button" class="ghost" id="instContact">Talk to us</button></div>` : ''}
      ${honestHtml(plans)}
      <div class="err" id="planErr"></div><p class="mu small-print">You pay here, in Stripe's secure form. On a phone, if the card numbers you type don't show, turn off your browser's dark theme for websites (Chrome: Settings → Theme; Samsung Internet: dark mode off) or use another browser.</p>
      <p class="mu" style="text-align:center;font-size:var(--t-sm)">Payments by Stripe. Cancel anytime from "Manage billing". Prices in USD.</p>
      ${h.cfg().compare ? `<details class="card compare" ${h.me().plan === 'free' ? 'open' : ''}><summary><b>Compare plans</b></summary><div class="tablewrap" tabindex="0" role="region" aria-label="Compare plans"><table class="cmp"><thead><tr><th scope="col">Feature</th>${Object.entries(plans).map(([k, p]) => `<th scope="col" class="${k === h.me().plan ? 'cur' : ''}${p.popular ? ' rec' : ''}">${esc(p.name)}${h.cfg().tiers?.[k] && h.cfg().tiers[k] !== p.name ? `<br><small class="tier">${esc(h.cfg().tiers[k])}</small>` : ''}${k === h.me().plan ? ' <span class="pill">Your plan</span>' : ''}</th>`).join('')}</tr></thead>
        <tbody>${h.cfg().compare.map(([label, ...v]) => `<tr><th scope="row">${esc(label)}</th>${v.map((x, i) => `<td class="${Object.keys(plans)[i] === h.me().plan ? 'cur' : ''}">${x === true ? '<span class="yes" aria-label="Included">✓</span>' : x === false ? '<span class="no" aria-label="Not included">–</span>' : esc(x)}</td>`).join('')}</tr>`).join('')}
        ${h.cfg().growthCompare ? `<tr class="cmp-group"><th scope="rowgroup" colspan="${1 + Object.keys(plans).length}">Research and AI</th></tr>${h.cfg().growthCompare.map(([label, ...v]) => `<tr><th scope="row">${esc(label)}</th>${v.map((x, i) => `<td class="${Object.keys(plans)[i] === h.me().plan ? 'cur' : ''}">${x === true ? '<span class="yes" aria-label="Included">✓</span>' : x === false ? '<span class="no" aria-label="Not included">–</span>' : esc(x)}</td>`).join('')}</tr>`).join('')}` : ''}</tbody></table></div>
        <p class="mu small-print">AI picks, scores and forecasts are not investment advice, and every record shows its losses.</p></details>` : ''}
      ${aip ? `<details class="card aiplans"><summary><b>Intelligence and AI in each plan</b> <span class="mu">agents and API, AI bots, signals, market intelligence, chart co-pilot</span></summary><div class="tablewrap"><table><tr><th></th>${Object.values(aip.plans).map(n => `<th>${esc(n)}</th>`).join('')}</tr>${aip.rows.map(([n, ...v]) => `<tr><th scope="row">${esc(n)}</th>${v.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</table></div></details>` : ''}
      ${cr ? `<div class="card" id="credits"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Credits</h2><b class="credbal">${cr.balance.total.toLocaleString()} <span class="mu" style="font-weight:500;font-size:var(--t-base)">credits</span></b></div>
        <div class="credbar" title="Monthly credits left"><i style="width:${cr.balance.allowance ? Math.min(100, cr.balance.monthly / cr.balance.allowance * 100) : 0}%"></i></div>
        <p class="mu" style="margin:6px 0 14px;font-size:var(--t-sm)">${cr.balance.monthly.toLocaleString()} of ${cr.balance.allowance.toLocaleString()} monthly credits left (they refill on the 1st)${cr.balance.bought ? ` · ${cr.balance.bought.toLocaleString()} bought credits (never expire)` : ''}.</p>
        <div${cr.packs.some(p => p.price > 0) ? ' class="grid2"' : ''}><div><h3 style="margin:0 0 6px">What credits pay for</h3><table class="slim">${Object.entries(cr.costs).filter(([, c]) => c > 0).map(([k, c]) => `<tr><td>${esc(cr.labels[k] || k)}</td><td style="text-align:end"><b>${c}</b></td></tr>`).join('')}</table></div>
          ${cr.packs.some(p => p.price > 0) ? `<div><h3 style="margin:0 0 6px">Buy credits</h3><div class="packs">${cr.packs.filter(p => p.price > 0).map(p => `<button type="button" class="pack ghost" data-pack="${esc(p.id)}"><b>${p.credits.toLocaleString()}</b><span>credits</span><em>${money0(p.price, p.currency)}</em></button>`).join('')}</div>
            <p class="mu" style="font-size:var(--t-xs)">Bought credits never expire and are used after your monthly ones.</p><div class="err" id="credErr"></div></div>` : ''}</div>
        ${cr.history.length ? `<details style="margin-top:10px"><summary class="mu">Recent credit use</summary><table class="slim">${cr.history.map(h => `<tr><td>${date(h.at)}</td><td>${esc(cr.labels[h.kind] || (h.kind === 'purchase' ? 'Credits bought' : h.kind))}${h.memo ? ` <span class="mu" data-no-tr>${esc(h.memo)}</span>` : ''}</td><td style="text-align:end" class="${h.delta > 0 ? 'pos' : ''}">${h.delta > 0 ? '+' : ''}${h.delta}</td></tr>`).join('')}</table></details>` : ''}</div>` : ''}
      <div class="grid">
        <form class="card" id="dep"><h2>Add paper money</h2>
          <div class="row"><label>Amount (USD)<input name="amount" type="number" min="10" max="10000" value="10000"></label><input type="hidden" name="account" value="paper"></div>
          <button>Add to paper account</button><div class="err"></div>
          <p class="mu" style="font-size:var(--t-sm)">Real money goes to your brokerage account by bank transfer on the <a href="#/account">Brokerage account</a> page.</p></form>
        <form class="card" id="realDep"><h2>Deposit to your brokerage</h2>
          ${pay.methods.length ? `<label>Amount (USD)<input name="amount" type="number" min="10" max="10000" value="500"></label>
          <div class="methods">${pay.methods.map((m, i) => `<label class="method"><input type="radio" name="method" value="${m.id}" ${i ? '' : 'checked'}><span><b>${esc(m.name)}</b> <span class="mu">via ${esc(m.via)}</span><br><span class="mu" style="font-size:var(--t-sm)">${esc(m.note)}</span></span></label>`).join('')}</div>
          <p class="mu" id="feeLine" style="font-size:var(--t-sm)"></p>
          <input type="hidden" name="account" value="${esc(accts.find(a => a.connected && a.id !== 'paper')?.id || 'alpaca')}">
          <button>Continue to payment</button><div class="err"></div>` : pay.depositsOn === false ? '<p class="mu" id="depOff">Deposits to Brightolio are turned off right now. You can fund your brokerage account directly on the <a href="#/account">Brokerage account</a> page.</p>' : '<p class="mu">Card and bank deposits are not set up on this server yet. You can fund your brokerage account by bank transfer on the <a href="#/account">Alpaca account</a> page.</p>'}</form>
        ${fees.adviser ? `<div class="card"><h2>Performance fee</h2><p>Your rate: <b>${fees.rate * 100}%</b> of new profit. You only pay when an account is above its previous peak, after deposits and withdrawals.</p>
          ${fees.accounts.map(a => `<p class="mu">${esc(a.account)}: high-water mark ${money(a.high_water)}</p>`).join('')}</div>` : ''}
      </div>
      <div class="card tablewrap"><h2>Billing history</h2><table><tr><th>Date</th><th>Type</th><th>Amount</th><th>Status</th><th>Note</th></tr>
        ${ledger.map(l => `<tr><td>${date(l.at)}</td><td>${esc(l.kind.replace(/_/g, ' '))}</td><td>${money(l.amount)}</td><td>${esc(l.status)}</td><td>${esc(l.memo || '')}</td></tr>`).join('') || '<tr><td colspan="5"><div class="empty"><b>Nothing billed yet.</b><span>Charges, refunds and credit purchases show here.</span></div></td></tr>'}</table></div>`;
      // PAY-05: every payment opens in the slot at the top of this page. go(): this page again with the thank-you note.
      const slot = $('#paySlot', view), go = x => { const to = '#/funding?' + x; if (location.hash === to) render(); else location.hash = to; };
      const buyPlan = (plan, interval) => openPay({ esc, slot, title: `${trial ? `Start your ${days}-day free trial of` : 'Get'} ${h.cfg().plans[plan]?.name || 'Pro'}`, note: trial ? `Nothing is charged until the trial ends. Then ${money0(h.cfg().plans[plan][interval === 'year' ? 'yearly' : 'monthly'], h.cfg().plans[plan].currency)} a ${interval} until you cancel.` : `${money0(h.cfg().plans[plan][interval === 'year' ? 'yearly' : 'monthly'], h.cfg().plans[plan].currency)} a ${interval} until you cancel.`, start: onPage => api('/billing/checkout', { body: { plan, interval, onPage } }), done: async () => go('plan=1') });
      // PAY-06: the card, switching, invoices, cancel and keep, without leaving the page.
      const mb = $('#manageBox', view), note = t => { const n = $('#payNote', view); if (n) n.innerHTML = t ? `<div class="banner">${esc(t)}</div>` : ''; }, again = async t => { await h.refreshMe().catch(() => {}); if (!view.isConnected || !mb.isConnected) return; draw(); $('#payNote', view).innerHTML = t ? `<div class="banner">${esc(t)}</div>` : ''; view.scrollIntoView(); };
      const showManage = () => mb.firstElementChild?.scrollIntoView({ block: 'start' });
      manageCard(h, mb, slot, again).then(() => { if (once('manage')) showManage(); }).catch(() => {});
      if (once('card') && /^cs_\w+$/.test(q.get('card'))) cardDone(h, q.get('card'), again); // back from a bank's own page
      if (once('pay') && plans[q.get('pay')] && q.get('pay') !== 'free' && !subscribed()) buyPlan(q.get('pay'), q.get('interval') === 'year' ? 'year' : 'month').catch(e => { $('#planErr', view).textContent = e.message; note(e.message); });
      if (q.get('plan') && !(paid && h.me().plan !== 'free')) turnOn(view);
      $$('#interval button', view).forEach(b => (b.onclick = () => { yearly = b.dataset.i === 'year'; draw(); }));
      // Members who already pay switch in the billing portal (one subscription, prorated), never a second checkout.
      const ic = $('#instContact', view); if (ic) ic.onclick = () => { location.href = '/contact'; };
      const ptx = $('#payTexts', view); if (ptx) ptx.onchange = async () => { await api('/billing/texts', { method: 'PUT', body: { on: ptx.checked } }).then(r => { pt.on = r.on; }).catch(() => { ptx.checked = !ptx.checked; }); }; // PAY-04
      const te = $('#trialEmails', view); if (te) te.onchange = async () => { await api('/billing/trial-emails', { method: 'PUT', body: { on: te.checked } }).catch(() => { te.checked = !te.checked; }); h.me().trialEmails = te.checked; };
      $$('[data-plan]', view).forEach(b => act(b, async () => (subscribed() ? showManage() : buyPlan(b.dataset.plan, yearly ? 'year' : 'month')), $('#planErr', view)));
      $$('[data-pack]', view).forEach(b => act(b, async () => { const k = cr.packs.find(x => x.id === b.dataset.pack); return openPay({ esc, slot, title: `Buy ${k.credits.toLocaleString()} credits`, note: `${money0(k.price, k.currency)}, once. Bought credits never expire.`, start: onPage => api('/credits/buy', { body: { pack: k.id, onPage } }), done: async () => go('credits=1') }); }, $('#credErr', view)));
      if ($('#portal', view)) $('#portal', view).onclick = showManage;
      // GROW-07: cancel (with one optional question) or pause, in a dialog; cancelling is never blocked.
      for (const id of ['#cancelPause', '#pausedOpen']) { const b = $(id, view); if (b) b.onclick = e => { e.preventDefault(); import('../cancelplan.js').then(m => m.openCancel(h, again)); }; }
      act($('button', $('#dep', view)), async () => { await api('/funding/deposit', { body: form($('#dep', view)) }); render.soon(500); return 'Paper money added.'; });
      const rd = $('#realDep', view);
      if (rd && pay.methods.length) {
        const feeOf = a => +(a * (pay.fee.percent || 0) / 100 + (pay.fee.percent || pay.fee.fixed ? pay.fee.fixed || 0 : 0)).toFixed(2);
        const show = () => { const a = +rd.amount.value || 0, f = feeOf(a); $('#feeLine', rd).textContent = f ? `You pay ${money(a + f)}: ${money(a)} deposit + ${money(f)} service fee. ${money(a)} goes to your account.` : `You pay ${money(a)}. No service fee.`; };
        rd.amount.oninput = show; show();
        act($('button', rd), async () => {
          let r = await api('/funding/deposit', { body: { ...form(rd), onPage: true } });
          if (r.embed) { const first = r; await openPay({ esc, slot, title: `Deposit ${money(+rd.amount.value)}`, note: r.fee ? `Plus a ${money(r.fee)} service fee.` : '', start: onPage => (onPage ? Promise.resolve(first) : api('/funding/deposit', { body: form(rd) })), done: async () => go('ok=1') }); return ''; }
          if (r.url) { location.href = r.url; return 'Opening secure checkout…'; }
          if (r.helcim) { await helcimPay(r.helcim.checkoutToken, r.ledgerId); render.soon(800); return 'Payment received. Thank you!'; }
        });
      }
    };
    draw();
  };
}
