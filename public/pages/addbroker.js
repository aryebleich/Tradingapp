// BROK-02: adding a broker. The finder on top of Brokers, the three questions that narrow the list, and one page for each
// broker: what to prepare, how to open the account, how to link it, how to end the access. Data: src/ext/brokerguide.js.
import { logo } from './brokerbar.js';
import { alpacaButton, contactAlpacaButton } from '../alpaca-ui.js';
import { fit, KINDS, canLink } from './broker-fit.js';
const KEY = 'qp_addbroker';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }, save = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private window */ } };
const STATE = { linked: ['pos', 'Linked'], again: ['warn', 'Sign in again'], ready: ['', 'Ready to link'], pro: ['', 'Links with Pro'], soon: ['', 'Linking not open yet'], busy: ['', 'Linking is busy'] };
const pill = f => `<span class="pill ${STATE[f.state][0]}">${STATE[f.state][1]}</span>`;
const can = f => (f.can === 'trade' ? 'View and trade' : f.can === 'view' ? 'View only' : '');
// BROK-03: how a SnapTrade broker connects. Nothing for the ones that open their own sign-in page.
const AUTH = { api_key: 'Needs an API key', enable_first: 'Turn on first', credentials: 'Broker sign-in' };
const tags = f => (f.setup && f.state !== 'soon' ? [AUTH[f.setup.auth], f.setup.slow && 'May have problems'].filter(Boolean) : []);
const url = id => '#/brokers?add=' + encodeURIComponent(id);
const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** The finder, first on Brokers. */
export function finder(el, g, H) {
  const { esc } = H, all = [...g.firms.map(f => ({ ...f, key: f.id })), ...g.more.map(f => ({ ...f, id: f.name, key: 'more:' + f.slug }))], at = read(), last = g.firms.find(f => f.id === at.last && !['linked'].includes(f.state));
  const tile = f => `<a class="ab-tile" href="${esc(url(f.key))}" data-n="${esc(f.name.toLowerCase())}"${g.more.some(m => f.key === 'more:' + m.slug) ? ' hidden data-more' : ''}>${logo(f.id, esc)}<span><b data-no-tr>${esc(f.name)}</b><small>${STATE[f.state][1]}${can(f) && canLink(f) && f.state !== 'linked' ? ' · ' + can(f) : ''}</small>${tags(f).map(t => `<small class="ab-tag">${t}</small>`).join('')}</span></a>`;
  el.innerHTML = `<section class="card ab-find" aria-labelledby="abH"><div class="bk-top"><div><h2 id="abH">Add a broker</h2><p class="mu">Link an account you have, or open a new one. We show each step.</p></div><a href="#/brokers?choose=1"><button type="button" class="ghost">Help me choose</button></a></div>
    ${last ? `<a class="ab-resume" href="${esc(url(last.id))}">${logo(last.id, esc)}<span><b>Continue with <span data-no-tr>${esc(last.name)}</span></b><small>You started this on this device.</small></span></a>` : ''}
    <label class="ab-q">Find your broker<input type="search" id="abQ" placeholder="Fidelity, Schwab, Robinhood…" autocomplete="off"></label>
    ${[['Link one now', all.filter(canLink)], ['Open an account now, link it later', all.filter(f => !canLink(f))]].filter(([, l]) => l.length).map(([t, l]) => `<div class="ab-set"><h3>${t}</h3><div class="ab-grid">${l.map(tile).join('')}</div></div>`).join('')}<p class="mu" id="abNo" role="status"></p>
    <p class="mu small-print">Each list is in alphabetical order, not a ranking. Banks, cards and crypto wallets are added in <a href="#/money">Net Worth</a>.</p></section>`;
  const q = H.$('#abQ', el), tiles = H.$$('.ab-tile', el);
  q.oninput = () => { const t = q.value.trim().toLowerCase().replace(/^charles\s+/, ''); let n = 0; for (const x of tiles) { const on = t ? x.dataset.n.replace('*', '').includes(t.replace('*', '')) : !x.hasAttribute('data-more'); x.hidden = !on; n += on; } for (const s of H.$$('.ab-set', el)) s.hidden = !H.$('.ab-tile:not([hidden])', s); H.$('#abNo', el).textContent = n ? (t ? `${n} found` : '') : 'We don\'t have that broker yet. You can keep using its own site, and practice here with the paper account.'; };
}

/** Three questions, then the brokers that have all of it. */
export async function choosePage(view, H) {
  const { esc } = H, g = await H.api('/broker-guide'); let pick = read().pick || { want: ['s'], use: 'trade' };
  view.innerHTML = `<p class="bk-back"><a href="#/brokers">Back to Brokers</a></p><div class="pagehead"><div><h1>Choose a broker</h1><p class="mu" style="margin:4px 0 0">Three questions. You see only the brokers that have everything you pick.</p></div></div>
  <form class="card ab-ask"><fieldset><legend>1. What do you want to buy?</legend><div class="ab-opts">${['s', 'o', 'c', 'f'].map(k => `<label><input type="checkbox" name="want" value="${k}" ${pick.want.includes(k) ? 'checked' : ''}> ${KINDS[k]}</label>`).join('')}</div></fieldset>
    <fieldset><legend>2. What kind of account?</legend><div class="ab-opts"><label><input type="radio" name="ira" value="" ${pick.want.includes('i') ? '' : 'checked'}> Regular: take money out any time</label><label><input type="radio" name="ira" value="i" ${pick.want.includes('i') ? 'checked' : ''}> Retirement (IRA): tax benefits, with rules on taking money out</label></div></fieldset>
    <fieldset><legend>3. What should it do in Brightolio?</legend><div class="ab-opts"><label><input type="radio" name="use" value="trade" ${pick.use === 'trade' ? 'checked' : ''}> Let me place orders from here</label><label><input type="radio" name="use" value="see" ${pick.use === 'see' ? 'checked' : ''}> Only show my balance and holdings</label></div></fieldset></form>
  <h2 class="bk-h" id="abN" role="status"></h2><div class="ab-res"></div>
  <p class="mu small-print">A broker is listed by what it offers, in alphabetical order, with the ones you can link first. This is information, not a recommendation. Check prices and rules on the broker's own site.</p>`;
  const f = H.$('.ab-ask', view), draw = () => {
    const v = n => [...f.querySelectorAll(`[name=${n}]:checked`)].map(x => x.value).filter(Boolean);
    pick = { want: [...v('want'), ...v('ira')], use: v('use')[0] }; save({ ...read(), pick });
    const rows = fit(g.firms, pick), ok = rows.filter(r => r.ok).length;
    H.$('#abN', view).textContent = !rows.length ? 'No broker here has all of that' : `${rows.length} broker${rows.length === 1 ? ' has' : 's have'} it${ok < rows.length ? `, ${ok || 'none'} can be ${pick.use === 'trade' ? 'traded from' : 'seen'} here today` : ''}`;
    H.$('.ab-res', view).innerHTML = rows.length ? rows.map(({ f: b, why, but }) => `<article class="card ab-row">${logo(b.id, esc)}<div><h3 data-no-tr>${esc(b.name)}</h3><ul class="ab-why">${why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>${but ? `<p class="ab-but">${esc(but)}</p>` : ''}${b.notes.length ? `<p class="mu">${esc(b.notes[0])}</p>` : ''}<p class="mu">Minimum to open: ${esc(b.min)}</p></div><a href="${esc(url(b.id))}"><button type="button" class="${but ? 'ghost' : ''}">See the steps</button></a></article>`).join('') : '<p class="card">Take one choice away. Many people use two brokers, for example one for funds and one for crypto.</p>';
  };
  f.onchange = draw; f.onsubmit = e => e.preventDefault(); draw();
}

/** The connect controls of a direct broker, also used by the cards of brokers already linked. */
export const connectHtml = (b, on, esc) => (b.kind === 'token'
  ? `<form class="bk-connect">${b.fields.map(f => f.type === 'checkbox' ? `<label class="chk2"><input type="checkbox" name="${f.k}"> ${esc(f.label)}</label>` : `<label>${esc(f.label)}<input name="${f.k}" type="${f.secret ? 'password' : 'text'}" autocomplete="off"></label>`).join('')}<button>Connect</button><div class="err" role="alert"></div></form>`
  : `${b.id === 'tradestation' ? '<label class="chk2"><input type="checkbox" data-sim> Use the TradeStation simulator</label>' : ''}<div class="row bk-row"><button type="button" data-oauth>${on ? 'Sign in again' : `Sign in with ${esc(b.name)}`}</button></div><div class="err" role="alert"></div>`);
export function wireConnect(el, id, H, done) {
  const f = H.$('.bk-connect', el), oa = H.$('[data-oauth]', el);
  if (f) H.act(H.$('button', f), async () => { const r = await H.api(`/brokerages/${id}/connect`, { body: H.form(f) }); await H.accounts(true); done(); return `Connected (${r.live ? 'real' : 'test'} account)`; });
  if (oa) H.act(oa, async () => { location.href = (await H.api(`/brokerages/${id}/start`, { body: { sim: !!H.$('[data-sim]', el)?.checked } })).url; return 'Opening sign-in…'; }, oa.parentElement.nextElementSibling);
}

/** One broker: open the account, link it, and end the access later. */
export async function brokerPage(view, key, H) {
  const { esc } = H, g = await H.api('/broker-guide'), extra = g.more.find(m => 'more:' + m.slug === key);
  const f = g.firms.find(x => x.id === key) || (extra && { ...extra, id: extra.name, key, how: 'snap', link: extra.link || g.moreLink, offers: [], notes: [], src: [], steps: null, need: [] });
  if (!f) { view.innerHTML = '<div class="card"><h1>Broker not found</h1><p>It is not on the list right now.</p><a href="#/brokers"><button type="button">Back to Brokers</button></a></div>'; return; }
  const at = read(), mine = at[f.id] || {}, name = `<span data-no-tr>${esc(f.name)}</span>`; let have = mine.have ?? !f.steps, done = new Set(mine.done || []);
  const keep = () => save({ ...read(), last: f.steps ? f.id : read().last, [f.id]: { have, done: [...done] } });
  const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`, list = (l, p) => `<ol class="ab-steps">${l.map((t, i) => `<li><label><input type="checkbox" data-s="${p}${i}" ${done.has(p + i) ? 'checked' : ''}><span>${esc(t)}</span></label></li>`).join('')}</ol>`;
  const linkBox = () => {
    const seen = f.state === 'linked' ? '<p class="ok">This broker is linked.</p><a href="#/brokers"><button type="button">See it on Brokers</button></a>' : '';
    if (seen && f.how !== 'snap') return seen;
    if (f.how === 'alpaca') return `<div class="row bk-row">${alpacaButton('Open or connect Alpaca', '#/account')}${contactAlpacaButton()}</div>`;
    if (f.state === 'soon' || f.state === 'busy') return `<p class="warn-box">${f.state === 'busy' ? 'New links are not available right now. Try again in a few minutes.' : `You can't link ${name} to Brightolio yet. You can open the account now and link it when this opens.`}</p>${f.state === 'soon' && f.steps ? `<button type="button" class="ghost" id="abWait" aria-pressed="${f.waiting}">${f.waiting ? 'We will tell you. Tap to stop' : 'Tell me when I can link it'}</button><div class="err" role="status"></div>` : ''}`;
    if (f.state === 'pro') return `<p>Linking ${name} is part of Pro.</p><a href="#/funding"><button type="button">See Pro</button></a>`;
    if (f.how === 'direct') return connectHtml({ ...f.connect, id: f.id, name: f.name }, f.state === 'again', esc);
    return `${seen}<form id="abSnap">${seen ? '<h3>Link another account there</h3>' : ''}<fieldset class="snapacc"><legend>What Brightolio may do</legend><label class="check"><input type="radio" name="access" value="read" checked> View only: balances, holdings and orders</label>${f.can === 'trade' ? '<label class="check"><input type="radio" name="access" value="trade"> View and trade: you confirm each order before it is sent</label>' : `<p class="mu small-print">${name} can be viewed here, not traded.</p>`}</fieldset><button>Continue</button><div class="err" role="alert"></div></form>`;
  };
  const p = f.setup, out = l => l.map(([t, u]) => `<a href="${esc(H.safeUrl(u))}" target="_blank" rel="noopener noreferrer">${esc(t)}<span class="sr-only"> (opens a new tab)</span></a>`);
  const before = () => (!p ? '' : `${p.slow ? `<p class="warn-box">SnapTrade says links to ${name} may have problems right now. You can try, or come back later.</p>` : ''}${p.steps.length ? `<div class="ab-before" role="group" aria-labelledby="abB"><h3 id="abB">Before you connect</h3>${list(p.steps, 'b')}
    ${p.trade.length ? `<h4>To trade from here too</h4>${list(p.trade, 't')}` : ''}${p.notes.length ? `<ul class="ab-notes">${p.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
    <p>${out(p.links.slice(0, 1)).join('')}</p><p class="ab-safe">${esc(p.safety)}</p><p class="mu small-print">${p.old ? 'These facts are a few months old, so check them at the broker. ' : ''}Gathered ${day(p.checked)}.</p></div>` : ''}${p.fallback ? `<p class="mu">${esc(p.fallback)}</p>` : ''}`);
  const showLink = f.state !== 'soon';
  const draw = () => {
    view.innerHTML = `<p class="bk-back"><a href="#/brokers">Back to Brokers</a></p>
    <div class="pagehead ab-head">${logo(f.id, esc)}<div><h1 data-no-tr>${esc(f.name)}</h1><p class="ab-pills">${pill(f)}${can(f) && canLink(f) ? ` <span class="pill">${can(f)} here</span>` : ''}${tags(f).map(t => ` <span class="pill${t === 'May have problems' ? ' warn' : ''}">${t}</span>`).join('')}</p></div></div>
    ${f.steps ? `<div class="chips ab-have" role="group" aria-label="Do you have an account?"><button type="button" data-have="1" class="${have ? 'on' : ''}" aria-pressed="${have}">I have an account</button><button type="button" data-have="0" class="${have ? '' : 'on'}" aria-pressed="${!have}">I need to open one</button></div>` : ''}
    ${f.steps && !have ? `<section class="card"><h2>About ${name}</h2><dl class="ab-facts">${row('What you can hold', esc(f.offers.map(k => KINDS[k]).join(', ')))}${row('Minimum to open', esc(f.min))}</dl>${f.notes.length ? `<ul class="ab-notes">${f.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}</section>
    <section class="card"><h2>1. Get these ready</h2><ul class="ab-need">${f.need.map(n => `<li>${esc(n)}</li>`).join('')}</ul><p class="mu">You give these only to ${name}, on its own site. Brightolio never asks for them here.</p></section>
    <section class="card"><h2>2. Open the account</h2>${list(f.steps, 'o')}<p class="mu small-print">Buttons on the broker's site can have slightly different names.</p>
      ${f.open ? `<a href="${esc(H.safeUrl(f.open))}" target="_blank" rel="noopener noreferrer"><button type="button">Go to ${name}<span class="sr-only"> (opens a new tab)</span></button></a><p class="mu small-print">Before you type anything, check that the address ends in <b data-no-tr>${esc(f.site)}</b>.</p>` : ''}</section>` : ''}
    <section class="card" id="abLink"><h2>${f.steps && !have ? '3. ' : ''}Link it to Brightolio</h2>${before()}${showLink && f.state !== 'linked' && f.link.length ? list(f.link, 'l') : ''}${linkBox()}
      ${f.worth && !['linked', 'ready'].includes(f.state) ? `<p>You can already see its balance in <a href="#/money">Net Worth</a>.</p>` : ''}
      ${f.state === 'linked' ? '' : `<p class="mu small-print">${p?.auth === 'credentials' ? 'Brightolio never asks for your broker password. Type it only on SnapTrade\'s page, which opens when you tap Continue.' : 'Brightolio never asks for your broker password. If a page or a person does, stop.'}</p>`}</section>
    ${p ? `<details class="card ab-more"><summary>Having trouble?</summary><ul class="ab-notes">${out(p.links).map(a => `<li>${a}</li>`).join('')}</ul><p class="mu">Still stuck? <a href="/contact">Ask us</a>. Leave keys, passwords and codes out of the message.</p></details>` : ''}
    <details class="card ab-more"><summary>Ending the access later</summary><p>Here: open Brokers and choose Disconnect or Remove. ${esc(f.end || 'Then remove it in your broker\'s security settings too.')}</p><p class="mu">Your account and what is in it stay at the broker.</p></details>
    ${f.src.length ? `<p class="mu small-print">${g.old ? 'These facts are a few months old, so check them at the broker. ' : ''}Gathered ${day(g.checked)}. Check the latest on ${name}'s pages: ${f.src.map(([t, u]) => `<a href="${esc(H.safeUrl(u))}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`).join(', ')}. This is information, not a recommendation.</p>` : ''}`;
    H.$$('[data-have]', view).forEach(b => (b.onclick = () => { have = b.dataset.have === '1'; keep(); draw(); H.$(`[data-have="${have ? 1 : 0}"]`, view).focus(); }));
    H.$$('[data-s]', view).forEach(b => (b.onchange = () => { b.checked ? done.add(b.dataset.s) : done.delete(b.dataset.s); keep(); }));
    const s = H.$('#abSnap', view), w = H.$('#abWait', view);
    if (s) H.act(H.$('button', s), async () => { keep(); location.href = (await H.api('/snaptrade/start', { body: { broker: f.slug, access: s.querySelector('[name=access]:checked').value } })).url; return 'Opening the sign-in…'; });
    if (w) H.act(w, async () => { const r = await H.api('/broker-guide/wait', { method: 'PUT', body: { broker: f.id, on: !f.waiting } }); f.waiting = r.waiting; w.textContent = r.waiting ? 'We will tell you. Tap to stop' : 'Tell me when I can link it'; w.setAttribute('aria-pressed', r.waiting); return r.waiting ? 'Saved.' : 'You will not get a message.'; });
    if (f.how === 'direct') wireConnect(H.$('#abLink', view), f.id, H, () => { save({ ...read(), last: null }); setTimeout(() => { location.hash = '#/brokers?connected=' + f.id; }, 600); });
  };
  draw();
}
