// CARD-01: the test version of the Brightolio Visa debit card (#/accounts/debitcard). Pretend money only. Data:
// src/ext/debitcard.js. The card number is drawn by Stripe in its own frames; this page never sees it.
import { reviewPlan } from './orderplan.js';
let H;
export function registerDebitCard(routes, helpers) { H = helpers; routes.debitcard = page; }
const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const NOTE = '<p class="banner">This is a test. The card has pretend money and doesn\'t work in real shops.</p>', HEAD = '<div class="pagehead"><div><h1>Brightolio card <span class="pill">Test</span></h1><p class="mu" style="margin:4px 0 0">Try how a Visa debit card for your cash would work.</p></div></div>';
const WAIT = { waiting: d => (d.source === 'bank' ? 'Starting' : `Moves on ${day(d.ready)}, when the sale settles`), sending: () => 'Starting', moving: () => 'On its way', failed: () => 'Did not arrive' };
let lib;
const stripeJs = () => (lib ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://js.stripe.com/v3/'; s.onload = () => (window.Stripe ? ok(window.Stripe) : no(new Error())); s.onerror = no; document.head.append(s); }).catch(() => { lib = null; throw new Error('The card number can\'t be shown right now. Try again in a minute.'); }));

async function page(view) {
  const d = await H.api('/debit-card'); draw(view, d);
}
function draw(view, d) {
  const { esc } = H, m = c => H.money(c / 100), $ = s => H.$(s, view), again = x => draw(view, x);
  if (!d.on) { view.innerHTML = HEAD + `<div class="card"><p>${esc(d.text)}</p></div>`; return; }
  if (!d.open) {
    view.innerHTML = HEAD + NOTE + `<form class="card" id="dcOpen"><h2>Open a test card</h2><ul><li>A virtual Visa card with pretend money.</li><li>Every purchase is checked against your balance before it goes through.</li><li>Add money by a test bank transfer.</li></ul>
      <p class="mu">Your name, address and email are not sent for this test. A made-up person is used.</p><label class="check"><input type="checkbox" name="agree"> I understand this is a test and not a real card or bank account</label><button>Open the test card</button><div class="err" role="alert"></div></form>`;
    H.act($('#dcOpen button'), async () => { again(await H.api('/debit-card/open', { body: { agree: $('#dcOpen').agree.checked } })); return ''; }); return;
  }
  const b = d.balance, live = d.cards.filter(c => c.state === 'active');
  view.innerHTML = HEAD + NOTE + `<section class="card dctop"><div><span class="mu">You can spend</span><b class="dcbal">${m(b.available)}</b>${b.held ? `<span class="mu">${m(b.held)} more is held for open purchases</span>` : ''}</div></section>
    <section class="card"><div class="dchead"><h2>Cards</h2>${d.cards.length < d.max ? '<button type="button" class="ghost small" id="dcAdd">Add a card</button>' : ''}</div><div class="err" id="dcErr" role="alert"></div>
      <div class="dccards">${d.cards.map(c => `<div data-c="${esc(c.id)}"><div class="dccard ${c.state === 'active' ? '' : 'off'}"><span class="dcname">Brightolio</span><span class="dctest">TEST</span><span class="dcnum" data-num data-no-tr>•••• •••• •••• ${esc(c.last4)}</span><span class="dcexp" data-no-tr><span data-exp>${esc(c.exp)}</span><span data-cvc></span></span><span class="dcvisa">Visa</span></div>
        <div class="dcbtns">${d.publishable ? '<button type="button" class="ghost small" data-show>Show number</button>' : ''}<button type="button" class="ghost small" data-do="${c.state === 'active' ? 'lock' : 'unlock'}">${c.state === 'active' ? 'Lock' : 'Unlock'}</button><button type="button" class="ghost small" data-do="close">Close</button></div>${c.state === 'active' ? '' : '<p class="mu small-print">Locked. Purchases are declined.</p>'}</div>`).join('') || '<p class="mu">No open card. Add one to go on.</p>'}</div></section>
    <div class="dcgrid"><form class="card" id="dcBank"><h2>Add money by bank transfer</h2><p class="mu">From a test bank account. It can take a few minutes to arrive.</p><label>Amount ($)<input name="amount" type="number" min="1" max="2000" step="0.01" inputmode="decimal" required></label><button>Add test money</button><div class="err" role="alert"></div></form>${d.refill ? `
    <form class="card" id="dcFill"><h2>Refill from Bright Cash</h2><p class="mu">Sells practice positions in the order of your <a href="#/accounts/brightcash">Bright Cash list</a>. You review every sale first. Sold today, the money moves on ${day(d.settles)}. In this test your practice account keeps its cash too.</p><label>Amount ($)<input name="amount" type="number" min="1" max="2000" step="0.01" inputmode="decimal" required></label><button>Review the sales</button><div class="err" role="alert"></div></form>` : ''}</div>
    ${d.waiting.length ? `<section class="card"><h2>Money on its way</h2><ul class="ablist">${d.waiting.map(x => `<li><div><b>${x.source === 'bank' ? 'Bank transfer' : 'Bright Cash'}</b><span class="mu">${esc(WAIT[x.state]?.(x) || '')}</span></div><b class="num">${m(x.amount)}</b></li>`).join('')}</ul><button type="button" class="ghost small" id="dcRef">Check again</button></section>` : ''}
    ${live.length ? `<form class="card" id="dcTry"><h2>Try a purchase</h2><p class="mu">A pretend shop asks for the money, and the answer comes the way it would at a register.</p><div class="row"><label>Amount ($)<input name="amount" type="number" min="0.5" max="2000" step="0.01" inputmode="decimal" required></label>${live.length > 1 ? `<label>Card<select name="card">${live.map(c => `<option value="${esc(c.id)}">•••• ${esc(c.last4)}</option>`).join('')}</select></label>` : `<input type="hidden" name="card" value="${esc(live[0].id)}">`}</div><button>Pay</button><div class="err" role="status"></div></form>` : ''}
    <form class="card" id="dcSet"><h2>Limits</h2><div class="row"><label>Most to spend in a day ($)<input name="daily" type="number" min="1" max="5000" value="${d.daily / 100}"></label><label>Tell me when the card is under ($, 0 for never)<input name="low" type="number" min="0" max="10000" value="${d.low / 100}"></label></div><button>Save limits</button><div class="err" role="status"></div></form>
    <section class="card"><h2>Activity</h2>${d.activity.length ? `<ul class="ablist">${d.activity.map(x => `<li class="${x.kind === 'declined' ? 'off' : ''}"><div><b>${esc(x.text || '')}</b><span class="mu">${H.date(x.at)}${x.note ? ' · ' + esc(x.note) : ''}</span></div><b class="num">${x.kind === 'declined' ? `<s>${m(-x.amount)}</s>` : m(x.amount)}</b></li>`).join('')}</ul>` : '<p class="mu">Nothing yet.</p>'}</section>`;
  const err = $('#dcErr'), go = async (el, fn) => { el.disabled = true; err.textContent = ''; try { again(await fn()); } catch (e) { el.disabled = false; err.textContent = e.message; } };
  if ($('#dcAdd')) $('#dcAdd').onclick = e => go(e.target, () => H.api('/debit-card/cards', { body: {} }));
  if ($('#dcRef')) $('#dcRef').onclick = e => go(e.target, () => H.api('/debit-card'));
  H.$$('[data-c]', view).forEach(el => {
    const id = el.dataset.c, path = '/debit-card/cards/' + encodeURIComponent(id);
    H.$$('[data-do]', el).forEach(x => { x.onclick = () => { if (x.dataset.do === 'close' && !confirm('Close this card for good? Your balance stays.')) return; go(x, () => H.api(path, { method: 'PUT', body: { do: x.dataset.do } })); }; });
    const show = H.$('[data-show]', el);
    if (show) show.onclick = async () => {
      show.disabled = true; err.textContent = '';
      try {
        const st = (await stripeJs())(d.publishable), n = await st.createEphemeralKeyNonce({ issuingCard: id }); if (n.error) throw new Error('The card number can\'t be shown right now. Try again in a minute.');
        const { secret } = await H.api(path + '/reveal', { body: { nonce: n.nonce } }), els = st.elements(), opt = { issuingCard: id, nonce: n.nonce, ephemeralKeySecret: secret, style: { base: { color: '#ffffff', fontSize: '17px' } } };
        for (const [sel, type] of [['[data-num]', 'issuingCardNumberDisplay'], ['[data-exp]', 'issuingCardExpiryDisplay'], ['[data-cvc]', 'issuingCardCvcDisplay']]) { const box = H.$(sel, el); box.textContent = ''; els.create(type, opt).mount(box); }
        show.textContent = 'Hide number'; show.disabled = false; const t = setTimeout(() => el.isConnected && page(view).catch(() => {}), 60e3); show.onclick = () => { clearTimeout(t); draw(view, d); };
      } catch (e) { show.disabled = false; err.textContent = e.message; }
    };
  });
  H.act($('#dcBank button'), async () => { again(await H.api('/debit-card/transfer', { body: { amount: $('#dcBank').amount.value } })); return ''; });
  if (d.refill) H.act($('#dcFill button'), async () => { reviewPlan(H, await H.api('/debit-card/refill/review', { body: { amount: $('#dcFill').amount.value } }), { done: () => page(view) }); return ''; });
  H.act($('#dcSet button'), async () => { const f = $('#dcSet'); await H.api('/debit-card/settings', { method: 'PUT', body: { daily: f.daily.value, low: f.low.value } }); return 'Saved'; });
  if ($('#dcTry')) H.act($('#dcTry button'), async () => {
    const f = $('#dcTry'), r = await H.api('/debit-card/try', { body: { amount: f.amount.value, card: f.card.value } }); again(r.view);
    const o = H.$('#dcTry .err', view); if (o) { o.className = r.approved ? 'ok' : 'err'; o.textContent = r.approved ? 'Approved.' : `Declined. ${r.why}.`; } return '';
  });
}
