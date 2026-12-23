// The account-opening assistant (ACCT-03): start, details, questions, private steps, submitted, link, fund, ready.
// Alpaca's application is Alpaca's own page and no website can type into it, so each answer has a Copy button.
// Details and answers stay encrypted in this browser (alpaca-open.js). The server hears only "step done".
import { FIELDS, answers, problem, copyText, openBeside, loadDetails, saveDetails, clearDetails } from './alpaca-open.js';
import { connectPanel, wireConnect } from './alpaca-ui.js';
import { checkFile } from './photo-check.js';

const DEPOSIT = 'https://app.alpaca.markets/brokerage/funding/deposit/ach'; // works for a signed-in member; Alpaca takes no amount in the link
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = n => Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export const QUESTIONS = [
  ['job', 'Employment', 'Are you employed?', ['Employed', 'Self-employed', 'Student', 'Retired', 'Not employed']],
  ['income', 'Yearly income', "Roughly what's your yearly income?", ['Under $25k', '$25k to $50k', '$50k to $100k', '$100k to $200k', 'Over $200k']],
  ['worth', 'Net worth', 'About how much is everything you own worth, minus what you owe?', ['Under $25k', '$25k to $100k', '$100k to $500k', '$500k to $1M', 'Over $1M']],
  ['liquid', 'Liquid assets', 'How much of that is cash or easy to sell, like savings and stocks?', ['Under $25k', '$25k to $100k', '$100k to $500k', 'Over $500k']],
  ['source', 'Funding source', 'Where will the money you invest come from?', ['Job income', 'Savings', 'Investments', 'Business income', 'Family or inheritance']],
];
const NAMES = ['Start', 'Details', 'Questions', 'Private steps', 'Submitted', 'Link', 'Fund', 'Ready'];
// The screen to open on: the furthest one the member has reached.
export function screenFor(s, v) {
  const d = new Set(s.done);
  if (s.linked) return !s.linked.live || s.fund || d.has('ready') ? 7 : 6;
  if (d.has('approved')) return 5; if (d.has('submitted')) return 4;
  if (!d.has('start')) return 0;
  return v?.qok ? 3 : v?.givenName ? 2 : 1;
}

export async function openAssistant(view, H, { url, status }) {
  let s = await H.api('/open-assistant'), v = await loadDetails() || {}, urls = [];
  const keep = async more => { v = { ...v, ...more }; await saveDetails(v); };
  const step = n => H.api('/open-assistant/step', { body: { step: n } }).catch(() => {});
  const freeUrls = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; }; H.onLeave?.(freeUrls);
  let at = screenFor(s, v), started = false;
  const frame = html => {
    freeUrls();
    view.innerHTML = `<div class="oas"><div class="oas-top"><progress max="${NAMES.length - 1}" value="${at}" aria-label="Progress"></progress><span class="mu">${NAMES[at]} · ${at + 1} of ${NAMES.length}</span></div><section class="card oas-card" aria-live="polite">${html}</section>
      <p class="mu small-print">Alpaca Securities LLC, member FINRA/SIPC, holds and approves the account. Investing involves risk, including loss of principal.</p></div>`;
    if (started) scrollTo(0, 0); started = true;
  };
  const $ = q => view.querySelector(q), $$ = q => [...view.querySelectorAll(q)];
  const go = n => { at = n; draw(); };
  const act = (sel, fn) => { const b = $(sel); if (b) H.act(b, fn, $('.err') || undefined); };
  const openAlpaca = (u = url) => { const ok = openBeside(u), b = $('[data-blocked]'); if (b) b.hidden = ok; return ok; };
  const blocked = u => `<p class="mu" data-blocked hidden>Your browser blocked the window. <a href="${u}" target="_blank" rel="noopener">Open Alpaca here</a>.</p>`;
  const back = n => `<button type="button" class="ghost" data-go="${n}">Back</button>`;

  const screens = [
    () => {
      frame(`<h1>Open your brokerage account with Alpaca</h1><p class="mu">About 5 minutes, and Brightolio's assistant helps the whole way.</p>
        <ul class="alpc-points"><li>Your answers are encrypted in this browser and never reach Brightolio.</li><li>Have your Social Security number (or ITIN) and a photo ID ready.</li><li>You finish and submit on Alpaca's own site.</li></ul>
        ${s.canText ? `<label class="check"><input type="checkbox" id="oasText" ${s.textOk ? 'checked' : ''}> Text me once tomorrow if I stop partway. Message rates may apply. Reply STOP to opt out.</label>` : ''}<div class="ao-foot"><button type="button" id="oasGo">Get started</button><button type="button" class="ghost" id="oasHave">I already have an Alpaca account</button></div><div class="err"></div>`);
      if ($('#oasText')) $('#oasText').onchange = async e => { const r = await H.api('/open-assistant/text-ok', { body: { on: e.target.checked } }).catch(() => null); s.textOk = !!r?.on; e.target.checked = s.textOk; };
      act('#oasGo', async () => { await step('start'); go(1); }); $('#oasHave').onclick = () => go(5);
    },
    () => {
      frame(`<h1>Quick details</h1>${v.asked ? '' : `<div class="oas-ask"><p><b>Can I use your Brightolio profile to fill in the basics?</b><br><span class="mu">Your email and phone. Brightolio doesn't keep your legal name or address, so add those once here.</span></p><div class="ao-foot"><button type="button" id="oasUse">Yes, fill them in</button><button type="button" class="ghost" id="oasNo">No, I'll type</button></div></div>`}
        <p class="ao-lock"><b>Encrypted in this browser only.</b> Deleted after 7 days, at sign-out, or once your account is linked.</p>
        <form class="ao-form" novalidate>${FIELDS.map(([k, l, a]) => `<label>${l}<input name="${k}" ${a} value="${esc(v[k])}"></label>`).join('')}<div class="ao-foot"><button>Continue</button>${back(0)}</div><div class="err" role="alert"></div></form>`);
      const f = $('form'), read = () => Object.fromEntries([...new FormData(f)].map(([k, x]) => [k, String(x).trim()]));
      if ($('#oasUse')) {
        H.act($('#oasUse'), async () => { const p = await H.api('/open-assistant/profile', { body: {} }), d = read(); await keep({ ...d, email: d.email || p.email, phone: d.phone || p.phone, asked: true }); draw(); $('[name=givenName]').focus(); }, $('.err'));
        $('#oasNo').onclick = async () => { await keep({ ...read(), asked: true }); draw(); $('[name=givenName]').focus(); };
      }
      f.onsubmit = async e => { e.preventDefault(); const d = read(), why = problem(d); $('.err').textContent = why; if (why) return; await keep(d); step('details'); go(2); };
    },
    () => {
      const q = v.q || {}, i = QUESTIONS.findIndex(([k]) => !q[k]);
      const said = QUESTIONS.slice(0, i < 0 ? QUESTIONS.length : i).map(([k, , ask]) => `<p class="oas-bot">${ask}</p><p class="oas-me">${esc(q[k])}</p>`).join('');
      frame(i >= 0 ? `<h1>A few questions</h1><div class="oas-chat">${said}<p class="oas-bot">${QUESTIONS[i][2]}</p><div class="chips oas-pick">${QUESTIONS[i][3].map(t => `<button type="button" data-a="${esc(t)}">${esc(t)}</button>`).join('')}</div></div><div class="ao-foot">${back(1)}</div>`
        : `<h1>Is this right?</h1><dl class="oas-sum">${QUESTIONS.map(([k, l]) => `<div><dt>${l}</dt><dd>${esc(q[k])}</dd><button type="button" class="small ghost" data-fix="${k}" aria-label="Change ${l}">Change</button></div>`).join('')}</dl><p class="mu">These are your answers for Alpaca's form. Brightolio doesn't save them.</p><div class="ao-foot"><button type="button" id="oasOk">Looks right</button>${back(1)}</div>`);
      $$('[data-a]').forEach(b => (b.onclick = async () => { await keep({ q: { ...v.q, [QUESTIONS[i][0]]: b.dataset.a } }); draw(); $('[data-a], #oasOk')?.focus({ preventScroll: true }); }));
      $$('[data-fix]').forEach(b => (b.onclick = async () => { const n = { ...q }; delete n[b.dataset.fix]; await keep({ q: n, qok: false }); draw(); }));
      if ($('#oasOk')) $('#oasOk').onclick = async () => { await keep({ qok: true }); step('questions'); go(3); };
    },
    () => {
      const list = [...answers(v), ...QUESTIONS.filter(([k]) => v.q?.[k]).map(([k, l]) => ({ k: 'q-' + k, label: l, value: v.q[k], pick: true }))];
      const got = new Set(v.done || []), next = list.find(a => !got.has(a.k)), p = v.priv || {}, n = ['ssn', 'id', 'agreements'].filter(k => p[k]).length;
      const item = (k, t, body) => `<li class="${p[k] ? 'done' : ''}"><div><b>${t}</b>${p[k] ? '' : body}</div>${p[k] ? '<span class="pill pos">Done</span>' : `<button type="button" class="small" data-priv="${k}">Done</button>`}</li>`;
      frame(`<h1>Finish at Alpaca</h1><p class="mu">Alpaca opens beside this page. Copy each answer and paste it there. For the ones you pick from a list, choose the closest match.</p>
        <p class="mu">Stuck on a question? <a href="#/assist?g=open">Open Brightolio Assist</a>: every step and every word, explained.</p>
        <details class="oas-order"><summary>What Alpaca asks, in order</summary><ol class="mu"><li>Your email, a new password and your country of tax residence. This makes a free practice account.</li><li>A sign-in code from your phone or an app, to protect the account.</li><li>The account type: choose individual for yourself.</li><li>Your address and tax ID, then the agreements.</li><li>Employment, income, net worth and where the money comes from.</li><li>Disclosures, for example whether you work for a broker.</li><li>An identity check with a selfie.</li></ol></details>
        <div class="ao-foot"><button type="button" id="oasOpen" class="${v.opened ? 'ghost' : ''}">${v.opened ? "Open Alpaca's application again" : "Open Alpaca's application"}</button></div>${blocked(url)}
        <div class="ao-next">${next ? `<div><span class="mu">Next: ${esc(next.label)}${next.pick ? ' (pick the closest)' : ''}</span><b data-no-tr>${esc(next.value)}</b></div><button type="button" data-copy="${next.k}">${next.pick ? 'Picked' : 'Copy'}</button>` : '<div><b>All answers handed over</b><span class="mu">Now your private steps.</span></div>'}</div>
        <details data-all><summary>All my answers</summary><ul class="ao-list">${list.map(a => `<li><button type="button" class="ghost ${got.has(a.k) ? 'done' : ''}" data-copy="${a.k}"><span>${esc(a.label)}</span><b data-no-tr>${esc(a.value)}</b><i>${got.has(a.k) ? 'Done' : a.pick ? 'Pick' : 'Copy'}</i></button></li>`).join('')}</ul></details>
        <h2>Your private steps</h2><p class="mu">These three are just for you. Brightolio never sees them.</p><p class="oas-priv"><progress max="3" value="${n}" aria-label="Private steps done"></progress> <span class="mu">${n} of 3 done</span></p>
        <ol class="oas-steps">${item('ssn', 'Type your Social Security number', '<p class="mu">Or your ITIN. Only into Alpaca\'s own page. Check that the address starts with app.alpaca.markets.</p>')}
        ${item('id', "Do Alpaca's identity check", `<p class="mu">Alpaca asks for your consent, then takes a live selfie. Use good light and take off sunglasses.</p><details class="oas-id"><summary>Alpaca asked for an ID photo too?</summary><p class="mu">Take it here to check that it is sharp, then save it and choose it at Alpaca. The photos stay on this device.</p><div class="oas-photos">${['Front', 'Back'].map(t => `<div data-side="${t}"><label class="oas-shoot"><input type="file" accept="image/*" capture="environment"><span>${t} of ID</span></label><p class="mu" role="status"></p></div>`).join('')}</div></details>`)}
        ${item('agreements', "Answer the disclosures and tick Alpaca's agreements", '<p class="mu">Alpaca asks if you or your family work for a broker, run or own 10% of a public company, or hold a senior political office. Pick what is true for you, and read each agreement before you tick it.</p>')}</ol>
        <div class="ao-foot"><button type="button" id="oasSent" ${n < 3 ? 'disabled' : ''}>I submitted my application</button>${back(2)}</div><div class="err"></div><p class="sr-only" role="status" data-say></p>`);
      $('#oasOpen').onclick = async () => { const ok = openAlpaca(); await keep({ opened: true }); if (ok) draw(); };
      $$('[data-copy]').forEach(b => (b.onclick = async () => {
        const a = list.find(x => x.k === b.dataset.copy), big = !!b.closest('.ao-next'), open = $('[data-all]').open;
        if (!a.pick && !(await copyText(a.value))) { $('.err').textContent = 'Could not copy. Select the text and copy it yourself.'; return; }
        await keep({ done: [...new Set([...(v.done || []), a.k])] }); const y = scrollY; draw(); scrollTo(0, y); $('[data-all]').open = open;
        $('[data-say]').textContent = `${a.label} ${a.pick ? 'done' : 'copied'}`; (big ? $('.ao-next button') : $(`li [data-copy="${a.k}"]`))?.focus({ preventScroll: true });
      }));
      $$('[data-priv]').forEach(b => (b.onclick = async () => { const k = b.dataset.priv, y = scrollY; await keep({ priv: { ...v.priv, [k]: true } }); step(k); draw(); scrollTo(0, y); }));
      $$('[data-side] input').forEach(inp => (inp.onchange = async () => {
        const file = inp.files[0], out = inp.closest('[data-side]').querySelector('p'); if (!file) return;
        out.textContent = 'Checking…';
        try {
          const r = await checkFile(file), u = URL.createObjectURL(file); urls.push(u);
          out.innerHTML = `<span class="pill ${r.ok ? 'pos' : 'warn'}">${r.ok ? 'Sharp' : 'Take it again'}</span> ${esc(r.why)} ${r.ok ? `<a href="${u}" download="id-${inp.closest('[data-side]').dataset.side.toLowerCase()}.jpg">Save photo</a>` : ''}`;
        } catch { out.textContent = 'This photo could not be read. Try again.'; }
      }));
      H.act($('#oasSent'), async () => { await H.api('/open-assistant/step', { body: { step: 'submitted' } }); go(4); }, $('.err'));
    },
    () => {
      frame(`<h1>Application submitted</h1><p>Alpaca is reviewing your application and emails you its decision.</p><p class="mu">Only Alpaca can see the decision for now, so tap the button when their email says you're approved. We'll remind you once, after a day.</p>
        <div class="ao-foot"><button type="button" id="oasYes">I'm approved</button><a href="#/trade"><button type="button" class="ghost">Practice trading while I wait</button></a></div><p class="mu small-print">Not finished yet? <a href="#" data-go="3">Back to my answers</a></p><div class="err"></div>`);
      act('#oasYes', async () => { await H.api('/open-assistant/step', { body: { step: 'approved' } }); go(5); });
    },
    () => {
      frame(`<h1>Link it to Brightolio</h1><div id="oasLink">${connectPanel(status?.oauth, { date: H.date, title: 'One tap at Alpaca' })}</div>${status?.oauth?.enabled ? '<p class="mu">On Alpaca\'s page, tick the account you want to use here, then tap Allow.</p>' : ''}<div class="ao-foot">${back(s.done.includes('submitted') ? 4 : 0)}</div>`);
      wireConnect(view, H); // Alpaca sends the member back to the account page, which returns them here
      $('#oauthGo')?.addEventListener('click', () => { try { sessionStorage.setItem('oas', '1'); } catch { /* stays on the account page */ } }, true);
    },
    () => {
      clearDetails();
      frame(`<h1>Add money to start trading</h1><p class="mu">Alpaca moves the money, on its own site, from a bank account in your name. Bank transfers (ACH) are free and usually take 1 to 3 business days. Cards aren't accepted.</p>
        <label>Amount in dollars<input id="oasAmt" inputmode="decimal" autocomplete="off" placeholder="500" value="${s.fund ? esc(s.fund.amount) : ''}"></label>
        <ol class="mu oas-how"><li>We copy the amount and open Alpaca's deposit page.</li><li>Choose your bank. The first time, Alpaca links it for you through Plaid.</li><li>Paste the amount, check it and confirm.</li></ol>
        <p class="mu small-print">Up to $50,000 per transfer. Alpaca may let you trade part of it right away; money you deposit can't be withdrawn for about 6 to 7 business days.</p>
        <div class="ao-foot"><button type="button" id="oasFund">Copy the amount and open Alpaca</button><button type="button" class="ghost" id="oasLater">Later</button></div>${blocked(DEPOSIT)}<div class="err"></div>`);
      H.act($('#oasFund'), async () => {
        const n = +$('#oasAmt').value.replace(/[$,\s]/g, ''); if (!(n >= 1 && n <= 50000)) throw new Error('Enter an amount from $1 to $50,000');
        copyText(String(n)); const ok = openAlpaca(DEPOSIT); // before any wait: the browser allows both only right after the tap
        await H.api('/open-assistant/fund', { body: { amount: n } });
        s = await H.api('/open-assistant'); if (ok) go(7); else { $('#oasLater').textContent = 'Continue'; }
      }, $('.err'));
      $('#oasLater').onclick = () => go(7);
    },
    () => {
      const l = s.linked, f = s.fund; clearDetails(); if (!s.done.includes('ready')) step('ready');
      frame(`<h1>You're ready</h1><div class="oas-acct"><div><b>Alpaca account${l.last4 ? ` ending ${esc(l.last4)}` : ''}</b><span class="mu">${l.balance == null ? 'Balance loads on the home page' : `Balance ${usd(l.balance)}`}</span></div><span class="pill ${l.live ? 'warn' : ''}">${l.live ? 'LIVE MONEY' : 'Paper'}</span></div>
        ${f ? `<p>${f.landed != null ? `Your deposit of ${usd(f.landed)} arrived.` : `${usd(f.amount)} planned. Once you confirm it at Alpaca, we tell you when it arrives.`}</p>` : l.live ? '<p class="mu">No deposit yet. <a href="#" data-go="6">Add money</a></p>' : ''}
        <div class="ao-foot"><a href="#/trade"><button type="button">Make your first trade</button></a><a href="#/account"><button type="button" class="ghost">Account settings</button></a></div>`);
    },
  ];
  const draw = () => { screens[at](); $$('[data-go]').forEach(b => (b.onclick = e => { e.preventDefault(); go(+b.dataset.go); })); };
  draw();
}
