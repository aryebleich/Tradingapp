// Brightolio Assist on the website (ASSIST-01): the helper panel. Alpaca opens in its own window, so the member says
// which step they are on, copies each answer and asks what a word means. In an Android app that supports it
// (docs/ASSIST.md) the same page hands over to the built-in browser, which can type for them.
import { STEPS, JUMPS, LABELS, valuesOf, forStep, TERMS, lookUp, scrub } from './assist-core.js';
import { GUIDES, GROUPS, guide, taxTime } from './assist-guides.js';
import { copyText, openBeside, loadDetails, saveDetails } from './alpaca-open.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const inApp = (ua = navigator.userAgent) => /\bBrightolioAssist\/1\b/.test(ua);
const cap = s => s[0].toUpperCase() + s.slice(1);

export function registerAssist(routes, H) { routes.assist = (view, q) => assistPage(view, H, q); }
const NOTE = '<p class="mu small-print as-note">Brokers change their pages. If a page looks different, follow the broker\'s own page. General information, not investment or tax advice.</p>';
async function assistPage(view, H, q) {
  const s = await H.api('/open-assistant').catch(e => (e.status === 404 || /not open/i.test(e.message) ? null : Promise.reject(e)));
  if (!s) { location.hash = '#/open-account'; return; }
  const id = q?.get('g'), g = guide(id);
  if (!g && id !== 'open') return hub(view, s);
  const name = g ? g.name : 'Open an Alpaca account', about = g ? g.about : "Alpaca's application, one page at a time. Only you type private details and press the final buttons.";
  view.innerHTML = `<div class="as-wrap"><a class="as-back" href="#/assist">All guides</a><div class="pagehead"><div><h1>${esc(name)}</h1><p class="mu">${esc(about)}</p></div></div><div id="asTool"></div><div id="asPanel"></div>${NOTE}</div>`;
  const tool = view.querySelector('#asTool'), panel = view.querySelector('#asPanel');
  if (!g) return mountAssist(panel, H, { fill: s.fill, amount: s.fund?.amount });
  if (g.steps) await mountGuide(panel, H, g);
  if (g.tool) await (await import('./assist-tools.js')).TOOLS[g.tool](tool, H, g);
}

// The front page: every guide by group, with a search and, in tax season, a pointer to the tax forms.
const readAt = () => { try { return JSON.parse(localStorage.getItem('bo_guides') || '{}') || {}; } catch { return {}; } };
const writeAt = (id, n) => { try { localStorage.setItem('bo_guides', JSON.stringify({ ...readAt(), [id]: n })); } catch { /* private mode */ } };
function hub(view, s) {
  const at = readAt(), done = new Set(s.done), started = done.size > 0 && !s.linked;
  const card = g => { const n = at[g.id], of = g.steps?.length || 0; return `<a class="card as-card" href="#/assist?g=${g.id}" data-find="${esc(`${g.name} ${g.about}`.toLowerCase())}"><b>${esc(g.name)}</b><span class="mu">${esc(g.about)}</span><small>${n >= of && of ? 'Done' : n > 0 ? `Step ${n + 1} of ${of}` : esc(g.time)}</small></a>`; };
  view.innerHTML = `<div class="as-wrap wide"><div class="pagehead"><div><h1>Brightolio Assist</h1><p class="mu">Step-by-step help with your broker. You always hold the keys: passwords, codes and private details go to your broker, never to us.</p></div></div>
    ${s.linked ? '' : `<section class="card as-first"><div><h2>${started ? 'Continue your Alpaca application' : 'Open an Alpaca account'}</h2><p class="mu">${started ? 'You go back to the step where you stopped.' : 'About 5 minutes, guided from the first screen to your first trade.'}</p></div><div class="as-go"><a href="#/open-account"><button type="button">${started ? 'Continue' : 'Get started'}</button></a><a href="#/assist?g=open"><button type="button" class="ghost">See every step</button></a></div></section>`}
    ${taxTime() ? '<a class="banner as-tax" href="#/assist?g=tax"><b>Tax season.</b> Find your 1099 and see what each form means.</a>' : ''}
    <label class="as-find"><span class="sr-only">Search the guides</span><input type="search" id="asFind" placeholder="Search the guides" autocomplete="off"></label>
    ${GROUPS.map(n => `<section class="as-group"><h2>${esc(n)}</h2><div class="as-grid">${GUIDES.filter(g => g.group === n).map(card).join('')}</div></section>`).join('')}
    <p class="mu" id="asNone" hidden>No guide matches. Try another word.</p>${NOTE}</div>`;
  view.querySelector('#asFind').oninput = e => {
    const f = e.target.value.trim().toLowerCase(); let any = false;
    view.querySelectorAll('.as-group').forEach(x => { let n = 0; x.querySelectorAll('[data-find]').forEach(c => { const ok = !f || f.split(/\s+/).every(w => c.dataset.find.includes(w)); c.hidden = !ok; n += ok; }); x.hidden = !n; any ||= n > 0; });
    view.querySelector('#asNone').hidden = any;
  };
}

// "What does it mean?": the step's words, then the ask box. Shared by the application panel and the guides.
const askHtml = (terms, answer, said) => `<div class="as-ask">${terms.length || answer ? '<b>What does it mean?</b>' : '<b>Any question?</b>'}<div class="chips as-terms">${terms.map(t => `<button type="button" data-t="${esc(t)}" class="${answer?.term === t ? 'on' : ''}" aria-pressed="${answer?.term === t}">${esc(cap(t))}</button>`).join('')}</div>
        ${answer ? `<div class="as-ans" role="status"><b>${esc(cap(answer.term || 'Answer'))}</b><p>${esc(answer.text)}</p>${answer.ai ? '<p class="mu small-print">Written by AI. Your broker\'s own page has the final word.</p>' : ''}</div>` : ''}
        <form class="as-q"><label class="sr-only" for="asQ">Ask about this step</label><input id="asQ" maxlength="200" placeholder="Ask about this step" autocomplete="off" value="${esc(said)}"><button class="ghost">Ask</button></form><div class="err"></div><p class="mu small-print">Don't type private numbers here.</p></div>`;
function wireAsk(el, H, step, get, set) {
  const $ = q => el.querySelector(q);
  el.querySelectorAll('[data-t]').forEach(b => (b.onclick = () => { set(get()?.term === b.dataset.t ? null : { term: b.dataset.t, text: TERMS[b.dataset.t] }, ''); $(`[data-t="${b.dataset.t}"]`)?.focus({ preventScroll: true }); }));
  $('.as-q').onsubmit = e => e.preventDefault();
  H.act($('.as-q button'), async () => {
    const said = scrub($('#asQ').value); if (!said) throw new Error('Type a question first');
    set(lookUp(said) || await H.api('/open-assistant/explain', { body: { q: said, step } }), said); return '';
  }, $('.err'));
}

async function mountGuide(el, H, g) {
  const of = g.steps.length; let at = Math.min(readAt()[g.id] || 0, of - 1), answer = null, said = '';
  // Schwab and TradeStation: say so when linking them to Brightolio isn't open yet.
  const open = g.broker ? await H.api('/brokerages').then(l => !!l.find(b => b.id === g.broker)?.available).catch(() => true) : true;
  const draw = () => {
    const st = g.steps[at], [label, to] = st.open || [], own = to?.startsWith('#'), shut = st.link && !open, last = at === of - 1;
    el.innerHTML = `<section class="card as"><div class="as-top"><progress max="${of}" value="${at + 1}" aria-label="Step ${at + 1} of ${of}"></progress><label class="as-where"><span class="mu">Step</span><select id="asAt">${g.steps.map((x, i) => `<option value="${i}" ${i === at ? 'selected' : ''}>${i + 1}. ${esc(x.name)}</option>`).join('')}</select></label></div>
      <h2>${esc(st.name)}</h2><p>${esc(st.about)}</p>
      ${shut ? '<p class="banner">Linking this broker to Brightolio is not open yet. Your account there works as normal.</p>' : st.do?.length ? `<ol class="as-do">${st.do.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
      ${st.yours?.length && !shut ? `<div class="as-you"><b>Only you</b><ul>${st.yours.map(y => `<li>${esc(y)}</li>`).join('')}</ul></div>` : ''}
      ${st.tip ? `<p class="as-tip">${esc(st.tip)}</p>` : ''}
      ${label && !shut ? `<div class="ao-foot">${own ? `<a href="${esc(to)}"><button type="button">${esc(label)}</button></a>` : `<button type="button" id="asOpen">${esc(label)}</button>`}</div>${own ? '' : `<p class="mu" data-blocked hidden>Your browser blocked the window. <a href="${esc(to)}" target="_blank" rel="noopener">${esc(label)}</a>.</p>`}` : ''}
      ${askHtml(st.terms || [], answer, said)}
      <div class="as-nav"><button type="button" class="ghost" id="asBack" ${at ? '' : 'disabled'}>Back</button><button type="button" class="${label && !shut ? 'ghost' : ''}" id="asNext">${last ? 'Finish' : 'Next step'}</button></div></section>`;
    const $ = q => el.querySelector(q), move = n => { at = n; answer = null; said = ''; writeAt(g.id, n); draw(); el.scrollIntoView({ block: 'start' }); };
    $('#asAt').onchange = e => move(+e.target.value); $('#asBack').onclick = () => move(at - 1);
    $('#asNext').onclick = () => { if (last) { writeAt(g.id, of); location.hash = '#/assist'; } else move(at + 1); };
    if ($('#asOpen')) $('#asOpen').onclick = () => { $('[data-blocked]').hidden = openBeside(to); };
    wireAsk(el, H, g.id, () => answer, (a, q) => { answer = a; said = q; draw(); });
  };
  draw();
}

export async function mountAssist(el, H, { fill = false, amount = null, start = null } = {}) {
  let v = await loadDetails() || {}; const values = valuesOf(v, amount);
  let at = Math.max(0, STEPS.findIndex(x => x.id === (start || v.assistAt))), answer = null, said = '';
  const copied = new Set(v.assistDone || []), app = inApp() && fill;
  const save = async () => { v = { ...(await loadDetails() || v), assistAt: STEPS[at].id, assistDone: [...copied] }; if (v.givenName) await saveDetails(v); };
  const draw = () => {
    const st = STEPS[at], list = forStep(st.id, values), jump = JUMPS.find(j => j.id === (st.id === 'deposit' || st.id === 'connect' ? st.id : 'signup'));
    el.innerHTML = `<section class="card as"><div class="as-top"><progress max="${STEPS.length}" value="${at + 1}" aria-label="Step ${at + 1} of ${STEPS.length}"></progress><label class="as-where"><span class="mu">You're at</span><select id="asAt">${STEPS.map((x, i) => `<option value="${i}" ${i === at ? 'selected' : ''}>${i + 1}. ${esc(x.name)}</option>`).join('')}</select></label></div>
      <h2>${esc(st.name)}</h2><p>${esc(st.about)}</p>
      ${app ? `<div class="as-app"><b>Let Assist type for you</b><p class="mu">It opens Alpaca inside the app and fills in what you allow: ${esc(Object.keys(values).map(k => LABELS[k].toLowerCase()).join(', ')) || '<a href="#/open-account">nothing yet, add your details first</a>'}. It never touches private fields and never presses a button.</p><button type="button" id="asApp">Allow and open Alpaca</button></div>`
        : `<div class="ao-foot"><button type="button" id="asOpen">${esc(jump.route ? 'Go to Connect' : 'Open Alpaca here')}</button></div><p class="mu" data-blocked hidden>Your browser blocked the window. <a href="${esc(jump.url || '#')}" target="_blank" rel="noopener">Open Alpaca</a>.</p>`}
      ${list.length ? `<ul class="ao-list">${list.map(a => `<li><button type="button" class="ghost ${copied.has(a.k) ? 'done' : ''}" data-k="${a.k}"><span>${esc(a.label)}</span><b data-no-tr>${esc(a.value)}</b><i>${copied.has(a.k) ? 'Done' : a.pick ? 'Pick the closest' : 'Copy'}</i></button></li>`).join('')}</ul>` : STEPS[at].mine.length && st.id !== 'deposit' ? '<p class="mu">Want answers ready to copy here? <a href="#/open-account">Fill in your details</a> first.</p>' : ''}
      ${st.yours.length ? `<div class="as-you"><b>Only you</b><ul>${st.yours.map(y => `<li>${esc(y)}</li>`).join('')}</ul></div>` : ''}
      ${askHtml(st.terms, answer, said)}
      <div class="as-nav"><button type="button" class="ghost" id="asBack" ${at ? '' : 'disabled'}>Back</button><button type="button" id="asNext" ${at === STEPS.length - 1 ? 'disabled' : ''}>Next step</button></div></section>
      <nav class="as-jumps" aria-label="Jump to a page">${JUMPS.map(j => `<button type="button" class="ghost" data-j="${j.id}"><b>${esc(j.name)}</b><span class="mu">${esc(j.about)}</span></button>`).join('')}</nav>`;
    const $ = q => el.querySelector(q), move = n => { at = n; answer = null; said = ''; save(); draw(); el.scrollIntoView({ block: 'start' }); };
    const open = j => { if (j.route) { location.hash = j.route; return; } const ok = openBeside(j.url), b = $('[data-blocked]'); if (b) { b.hidden = ok; b.querySelector('a').href = j.url; } };
    $('#asAt').onchange = e => move(+e.target.value); $('#asBack').onclick = () => move(at - 1); $('#asNext').onclick = () => move(at + 1);
    if ($('#asOpen')) $('#asOpen').onclick = () => open(jump);
    // One hand-over, on this tap, kept in memory: the app reads it once and clears it.
    if ($('#asApp')) $('#asApp').onclick = () => { window.brightolioAssist = { v: 1, go: jump.id, values }; location.href = 'brightolio-assist://open?go=' + jump.id; setTimeout(() => { delete window.brightolioAssist; }, 15000); };
    el.querySelectorAll('[data-j]').forEach(b => (b.onclick = () => { const j = JUMPS.find(x => x.id === b.dataset.j); at = Math.max(0, STEPS.findIndex(x => x.id === j.id)); answer = null; save(); draw(); open(j); }));
    el.querySelectorAll('[data-k]').forEach(b => (b.onclick = async () => { const a = list.find(x => x.k === b.dataset.k); if (!a.pick && !(await copyText(a.value))) { $('.err').textContent = 'Could not copy. Select the text and copy it yourself.'; return; } copied.add(a.k); save(); draw(); $(`[data-k="${a.k}"]`)?.focus({ preventScroll: true }); }));
    wireAsk(el, H, STEPS[at].id, () => answer, (a, q) => { answer = a; said = q; draw(); });
  };
  draw();
}
