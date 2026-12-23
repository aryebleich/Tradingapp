// Brightolio Assist on the website (ASSIST-01): the helper panel. Alpaca opens in its own window, so the member says
// which step they are on, copies each answer and asks what a word means. In an Android app that supports it
// (docs/ASSIST.md) the same page hands over to the built-in browser, which can type for them.
import { STEPS, JUMPS, LABELS, valuesOf, forStep, TERMS, lookUp, scrub } from './assist-core.js';
import { copyText, openBeside, loadDetails, saveDetails } from './alpaca-open.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const inApp = (ua = navigator.userAgent) => /\bBrightolioAssist\/1\b/.test(ua);
const cap = s => s[0].toUpperCase() + s.slice(1);

export function registerAssist(routes, H) { routes.assist = view => assistPage(view, H); }
async function assistPage(view, H) {
  const s = await H.api('/open-assistant').catch(e => (e.status === 404 || /not open/i.test(e.message) ? null : Promise.reject(e)));
  if (!s) { location.hash = '#/open-account'; return; }
  view.innerHTML = `<div class="pagehead"><div><h1>Brightolio Assist</h1><p class="mu">Walks you through Alpaca's own pages, step by step. You always hold the keys: only you type private details and press the final buttons.</p></div></div><div id="asPanel"></div>`;
  await mountAssist(view.querySelector('#asPanel'), H, { fill: s.fill, amount: s.fund?.amount });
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
      <div class="as-ask"><b>What does it mean?</b><div class="chips as-terms">${st.terms.map(t => `<button type="button" data-t="${esc(t)}" class="${answer?.term === t ? 'on' : ''}">${esc(cap(t))}</button>`).join('')}</div>
        ${answer ? `<div class="as-ans" role="status"><b>${esc(cap(answer.term || 'Answer'))}</b><p>${esc(answer.text)}</p>${answer.ai ? '<p class="mu small-print">Written by AI. Alpaca\'s own page has the final word.</p>' : ''}</div>` : ''}
        <form class="as-q"><label class="sr-only" for="asQ">Ask about this step</label><input id="asQ" maxlength="200" placeholder="Ask about this step" autocomplete="off" value="${esc(said)}"><button class="ghost">Ask</button></form><div class="err"></div><p class="mu small-print">Don't type private numbers here.</p></div>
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
    el.querySelectorAll('[data-t]').forEach(b => (b.onclick = () => { answer = answer?.term === b.dataset.t ? null : { term: b.dataset.t, text: TERMS[b.dataset.t] }; draw(); $(`[data-t="${b.dataset.t}"]`)?.focus({ preventScroll: true }); }));
    $('.as-q').onsubmit = e => e.preventDefault();
    H.act($('.as-q button'), async () => {
      said = scrub($('#asQ').value); if (!said) throw new Error('Type a question first');
      answer = lookUp(said) || await H.api('/open-assistant/explain', { body: { q: said, step: STEPS[at].id } }); draw(); return '';
    }, $('.err'));
  };
  draw();
}
