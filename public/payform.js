// PAY-05 and PAY-06: Stripe's payment form inside a Brightolio page, and the Manage billing card.
// The form is Stripe's own frame: what a member types there never reaches Brightolio's page or server.
let lib, live;
const stripeJs = () => (lib ||= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = 'https://js.stripe.com/v3/';
  s.onload = () => (window.Stripe ? ok(window.Stripe) : no(new Error('no Stripe'))); s.onerror = no; document.head.append(s);
}).catch(() => { lib = null; throw Object.assign(new Error('The payment form did not load. Check your connection or ad blocker, or use the secure page.'), { form: true }); }));
const drop = () => { try { live?.destroy(); } catch {} live = null; };

/** Shows the form in `box`. `embed` is { id, secret, key } from the server. `done(id)` runs once it is finished. */
export async function mountForm(box, embed, done) {
  drop();
  const S = await stripeJs(), s = S(embed.key), make = s.createEmbeddedCheckoutPage || s.initEmbeddedCheckout;
  live = await make.call(s, { fetchClientSecret: async () => embed.secret, onComplete: () => { drop(); done(embed.id); } });
  if (!box.isConnected) return drop(); // the member went to another page while it loaded
  live.mount(box);
}

/**
 * Opens a payment in the page. start(onPage) asks the server and answers { embed } or { url }.
 * With no public key on the server the answer is a url, and Stripe's page opens as before.
 */
export async function openPay({ esc, slot, title, note, start, done, closed }) {
  const r = await start(true);
  if (!r.embed) { location.href = r.url; return; }
  slot.innerHTML = `<section class="card paybox" aria-labelledby="payTitle"><div class="paytop"><div><h2 id="payTitle" tabindex="-1">${esc(title)}</h2>${note ? `<p class="mu">${esc(note)}</p>` : ''}</div><button type="button" class="ghost small" data-x>Close</button></div>
    <div class="payform"><p class="mu" role="status">Loading the secure form…</p></div><div class="err" role="alert"></div><p class="mu small-print">Stripe handles the payment. Brightolio never sees your card or bank details.</p></section>`;
  const $ = q => slot.querySelector(q), box = $('.payform');
  $('[data-x]').onclick = () => { drop(); slot.innerHTML = ''; closed?.(); };
  slot.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); $('#payTitle').focus({ preventScroll: true });
  try { const wait = box.firstElementChild, inner = document.createElement('div'); box.append(inner); await mountForm(inner, r.embed, async id => { slot.innerHTML = '<div class="banner" role="status">Thank you. Finishing up…</div>'; await done(id); }); wait.remove(); }
  catch (e) {
    box.innerHTML = '<button type="button" class="ghost">Open the secure page instead</button>'; $('.err').textContent = e.form ? e.message : 'The payment form could not open. Nothing was charged.';
    box.firstElementChild.onclick = async ev => { ev.target.disabled = true; try { location.href = (await start(false)).url; } catch (x) { $('.err').textContent = x.message; ev.target.disabled = false; } };
  }
}

// ---------- Manage billing ----------
const day = t => new Date(t).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const cash = (n, c = 'USD') => new Intl.NumberFormat('en-US', { style: 'currency', currency: c }).format(n);
const per = i => (i === 'year' ? 'a year' : 'a month');

/** One question with the facts and two buttons. Answers true only on the button that says yes. */
export function sure({ esc, title, text, yes, no = 'Go back' }) {
  return new Promise(ok => {
    const d = document.createElement('dialog'); d.className = 'upgrade canceldlg'; let said = false;
    d.innerHTML = `<div class="top"><h2>${esc(title)}</h2></div><div class="body">${text.map(t => `<p>${esc(t)}</p>`).join('')}<div class="row cx-acts"><button type="button" data-yes>${esc(yes)}</button><button type="button" class="ghost" data-no>${esc(no)}</button></div></div>`;
    d.querySelector('[data-yes]').onclick = () => { said = true; d.close(); }; d.querySelector('[data-no]').onclick = () => d.close();
    d.onclose = () => { d.remove(); ok(said); }; document.body.append(d); d.showModal(); d.querySelector('[data-no]').focus();
  });
}

/** The card on Plans & billing. h: the page kit; slot: where the payment form opens; again(): draws the page anew. */
export async function manageCard(h, box, slot, again) {
  const { api, esc, act } = h;
  let m; try { m = await api('/billing/manage'); } catch (e) { box.innerHTML = `<section class="card" id="manage"><h2>Manage billing</h2><p class="mu">${esc(e.message)}</p><button type="button" class="ghost" data-portal>Open billing on Stripe</button><div class="err" role="alert"></div></section>`; wirePortal(); return; }
  function wirePortal() { const b = box.querySelector('[data-portal]'); if (b) act(b, async () => { location.href = (await api('/billing/portal', { body: {} })).url; }, box.querySelector('.err')); }
  if (m.play) { box.innerHTML = `<section class="card" id="manage"><h2>Manage billing</h2><p><b>${esc(m.play.name)}</b> <span class="mu">${m.play.interval === 'year' ? 'yearly' : 'monthly'}</span></p><p>You pay through Google Play. It ${m.play.renews ? 'renews' : 'ends'} on ${day(m.play.until)}.</p><a href="https://play.google.com/store/account/subscriptions" target="_blank" rel="noopener noreferrer"><button type="button">Change or cancel in Google Play<span class="sr-only"> (opens a new tab)</span></button></a></section>`; document.getElementById('cancelPause')?.remove(); return; }
  if (!m.customer) { box.innerHTML = ''; return; }
  const p = m.plan, w = m.method, state = !p ? 'You have no paid plan right now.' : p.paused ? 'Billing is paused.' : p.ending ? `Ends on ${day(p.renews)}. It does not renew.` : p.status === 'trialing' ? `Free trial until ${day(p.renews)}, then it renews.` : ['past_due', 'unpaid'].includes(p.status) ? 'The last payment did not go through.' : `Renews on ${day(p.renews)}.`;
  box.innerHTML = `<section class="card managebill" id="manage"><h2>Manage billing</h2>
    ${m.due ? `<div class="banner warn" role="alert"><b>${esc(cash(m.due.amount, m.due.currency))} is waiting to be paid.</b> Change the card if you need to, then pay. <button type="button" class="small" data-again>Pay now</button></div>` : ''}
    <dl class="mbrows"><div><dt>Plan</dt><dd><b>${esc(p ? p.name : 'Free')}</b>${p ? ` <span class="mu">${p.interval === 'year' ? 'yearly' : 'monthly'}</span>` : ''}<br><span class="mu">${esc(state)}</span></dd><dd class="mbact">${p?.ending ? '<button type="button" class="small" data-keep>Keep my plan</button>' : p ? '<button type="button" class="ghost small" data-cancel>Cancel or pause</button>' : ''}</dd></div>
    <div><dt>Paid with</dt><dd>${w ? `<b>${esc(w.name)}</b>${w.last4 ? ` <span data-no-tr>•••• ${esc(w.last4)}</span>` : ''}${w.exp ? `<br><span class="${w.expired ? 'neg' : 'mu'}">${w.expired ? 'Expired' : 'Expires'} ${esc(w.exp)}</span>` : ''}` : '<span class="mu">Nothing saved</span>'}</dd><dd class="mbact"><button type="button" class="ghost small" data-card>${w ? 'Change' : 'Add a card'}</button></dd></div>
    ${m.switches.length ? `<div><dt>Switch to</dt><dd class="mbsw">${m.switches.map((s, i) => `<button type="button" class="ghost small" data-sw="${i}">${esc(s.name)} ${s.interval === 'year' ? 'yearly' : 'monthly'}, ${esc(cash(s.price, s.currency))} ${per(s.interval)}</button>`).join('')}</dd><dd class="mbact"></dd></div>` : ''}</dl>
    <div class="err" role="alert"></div>
    <h3>Invoices</h3>${m.invoices.length ? `<div class="tablewrap" tabindex="0" role="region" aria-label="Invoices"><table><thead><tr><th scope="col">Date</th><th scope="col">For</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col">PDF</th></tr></thead><tbody>${m.invoices.map(i => `<tr><td>${esc(day(i.at))}</td><td>${esc(i.what)}</td><td class="num">${esc(cash(i.total, i.currency))}</td><td>${esc(i.status)}</td><td>${i.pdf ? `<a href="/api/billing/manage/invoice/${encodeURIComponent(i.id)}" download aria-label="Download the invoice of ${esc(day(i.at))}">Download</a>` : '–'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mu">No invoices yet.</p>'}
    <p class="mu small-print">Something you can't do here? <a href="#" data-portal>Open billing on Stripe</a></p></section>`;
  const $ = q => box.querySelector(q), err = $('.err'), on = (q, fn) => { const b = $(q); if (b) act(b, fn, err); };
  const link = $('a[data-portal]'); link.onclick = async e => { e.preventDefault(); try { location.href = (await api('/billing/portal', { body: {} })).url; } catch (x) { err.textContent = x.message; } };
  on('[data-card]', () => openPay({ esc, slot, title: w ? 'Change how you pay' : 'Add a card', note: 'Nothing is charged now.', start: onPage => api('/billing/manage/card', { body: { onPage } }), done: id => cardDone(h, id, again) }));
  const c = $('[data-cancel]'); if (c) c.onclick = () => import('./cancelplan.js').then(x => x.openCancel(h, again));
  on('[data-keep]', async () => { await api('/billing/manage/cancel', { body: { on: false } }); again('Your plan stays on and renews as usual.'); });
  on('[data-again]', async () => {
    if (!await sure({ esc, title: `Pay ${cash(m.due.amount, m.due.currency)} now?`, text: [`This charges ${w ? `${w.name}${w.last4 ? ' ending in ' + w.last4 : ''}` : 'your saved card'}.`], yes: 'Pay now' })) return;
    const r = await api('/billing/manage/pay', { body: { confirm: true, amount: m.due.amount } }); again(r.paid ? 'Thank you. The payment went through.' : 'The payment is being processed.');
  });
  box.querySelectorAll('[data-sw]').forEach(b => act(b, async () => {
    const t = m.switches[+b.dataset.sw], q = await api('/billing/manage/switch/preview', { body: { plan: t.plan, interval: t.interval } });
    const what = `${q.name} ${q.interval === 'year' ? 'yearly' : 'monthly'}`, amount = cash(q.amount, q.currency);
    const text = [q.today ? `You pay ${amount} today. What is left of the period you already paid for is taken off.` : q.trial ? `Nothing is charged today. Your trial goes on, and the first payment is ${amount} on ${day(q.when)}.` : `Nothing is charged today. Your next invoice is ${amount} on ${day(q.when)}.`, `After that it renews at ${cash(q.price, q.currency)} ${per(q.interval)} until you cancel.`];
    if (!await sure({ esc, title: `Switch to ${what}?`, text, yes: q.today ? `Switch and pay ${amount}` : 'Switch' })) return;
    await api('/billing/manage/switch', { body: { plan: q.plan, interval: q.interval, at: q.at, confirm: true } }); await h.refreshMe(); again(`You are on ${what} now.`);
  }, err));
}
/** The new card starts paying the plan; the server checks with Stripe that the form was finished. */
export async function cardDone(h, id, again) {
  const r = await h.api('/billing/manage/card/done', { body: { id } }).catch(() => ({}));
  again(r.saved ? 'Saved. Your plan is paid with it from now on.' : 'Your bank account still has to be verified. We use it as soon as that is done.');
}
