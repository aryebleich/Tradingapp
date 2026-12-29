// The live news feed (PRO-10, M-01 and M-02): #/news, the News panel on a Workspace board and the News card on Home. New items
// come over the stream this screen already has (public/sync.js); nothing here asks again and again. src/market/newsfeed.js.
import * as C from '../events-core.js';
import { onNews } from '../sync.js';

let H, esc; const setup = h => { H = h; esc = h.esc; };
const NY = { timeZone: 'America/New_York' }, dayOf = t => new Date(t).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }), clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
/** One item: the headline opens a short summary and the way to the original. */
const row = (x, fresh) => `<li class="nf-i${fresh ? ' new' : ''}" data-id="${esc(x.id)}"><details><summary><time datetime="${new Date(x.at).toISOString()}" title="${esc(new Date(x.at).toLocaleString([], NY))} New York">${esc(clock(x.at))}</time><span class="nf-t">${esc(x.title)}</span><span class="nf-m"><span>${esc(x.source)}</span>${(x.symbols || []).slice(0, 4).map(s => `<b data-no-tr>${esc(s)}</b>`).join('')}</span></summary>
  <div class="nf-b">${x.summary ? `<p>${esc(x.summary)}</p>` : '<p class="mu">There is no summary for this one.</p>'}<p class="nf-l">${/^https?:/.test(x.url || '') ? `<a href="${esc(H.safeUrl(x.url))}" target="_blank" rel="noopener noreferrer">Read the original at ${esc(x.source === 'SEC filing' ? 'the SEC' : x.source)}</a>` : ''}${(x.symbols || []).slice(0, 6).map(s => `<a href="#/chart?symbol=${encodeURIComponent(s)}"><span data-no-tr>${esc(s)}</span> chart</a>`).join('')}</p></div></details></li>`;
const beep = (() => { let ctx; return () => { try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.frequency.setValueAtTime(660, t); o.frequency.setValueAtTime(880, t + 0.09); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.3); } catch { /* no sound on this device */ } }; })();

/**
 * A list that fills itself and takes new items as they arrive. get() → { scope, symbols, kinds, q }. Returns { load, stop }.
 * full: day headings, older items and the line about the sources.
 */
export function newsList(h, el, get, { full = false, limit = 30, prefs = () => null, onState = () => {} } = {}) {
  setup(h); let items = [], more = false, set = null, waiting = [], paused = false, gen = 0, at = 0, timer = 0, gone = false, off = null, down = null; const isOpen = () => !!el.querySelector('details[open]');
  const draw = (fresh = new Set()) => {
    const open = [...el.querySelectorAll('details[open]')].map(d => d.closest('[data-id]').dataset.id); let day = '', html = '';
    for (const x of items.slice(0, full ? 400 : limit)) { const d = dayOf(x.at); if (full && d !== day) { html += `${day ? '</ul>' : ''}<h3>${esc(d === dayOf(Date.now()) ? 'Today' : d)}</h3><ul class="nf">`; day = d; } html += row(x, fresh.has(x.id)); }
    el.innerHTML = `${down ? `<p class="mu small-print">${esc(down)}</p>` : ''}${items.length ? (full ? html + '</ul>' : `<ul class="nf">${html}</ul>`) : `<div class="empty"><b>Nothing yet.</b> <span class="mu">${set && !set.size ? 'There are no symbols in this list.' : 'New items show here as they arrive.'}</span></div>`}${full && more ? '<button type="button" class="ghost" data-old>Older news</button>' : ''}`;
    for (const id of open) { const li = [...el.querySelectorAll('[data-id]')].find(n => n.dataset.id === id); if (li) li.firstElementChild.open = true; }
    const b = el.querySelector('[data-old]'); if (b) b.onclick = async () => { b.disabled = true; try { const r = await ask(items.at(-1).at); add(r.items); more = r.more; draw(); } catch (e) { b.disabled = false; b.textContent = e.message; } };
  };
  const ask = before => { const g = get(); return H.api(`/newsfeed?scope=${encodeURIComponent(g.scope)}&symbols=${encodeURIComponent(g.symbols || '')}&kinds=${(g.kinds || []).join(',')}&q=${encodeURIComponent(g.q || '')}${before ? `&before=${before}` : ''}`); };
  const add = l => { const m = new Map(items.map(x => [x.id, x])); const fresh = l.filter(x => !m.has(x.id)); fresh.forEach(x => m.set(x.id, x)); items = [...m.values()].sort((a, b) => b.at - a.at); return fresh; };
  async function load(quiet) {
    const my = ++gen; at = Date.now(); if (!quiet) { items = []; waiting = []; }
    try { const r = await ask(); if (my !== gen || gone) return; const had = items.length; set = r.symbols ? new Set(r.symbols) : null; const fresh = add(r.items); if (!quiet) more = r.more; down = r.headlines === 'down' ? 'Headlines are not answering right now; company filings still arrive.' : r.headlines === 'off' ? 'Headlines are not available right now. Company filings and official releases are.' : null; off = r;
      if (!quiet) draw(); else if (fresh.length) take(fresh, had > 0); onState({ ...r, waiting: waiting.length, paused });
    } catch (e) { if (my === gen && !gone && !quiet) { el.innerHTML = `<p class="err">${esc(e.message)}</p>`; } }
  }
  // Nothing moves while a summary is open or the list is paused: new items wait behind a button.
  function take(fresh, ring = true) { const p = prefs(); if (ring && p && fresh.some(x => C.rings(p, x))) beep(); if (paused || isOpen()) waiting.push(...fresh); else draw(new Set(fresh.map(x => x.id))); onState({ ...off, waiting: waiting.length, paused, fresh: fresh.length }); }
  const show = () => { const n = new Set(waiting.map(x => x.id)); waiting = []; el.querySelectorAll('details[open]').forEach(d => (d.open = false)); draw(n); onState({ ...off, waiting: 0, paused }); };
  const stop = onNews(l => {
    if (gone) return; if (!el.isConnected) { stopAll(); return; } const g = get(), word = (g.q || '').toLowerCase(), fresh = add(l.filter(x => (g.kinds || []).includes(x.kind) && C.inView(x, set) && (!word || x.title.toLowerCase().includes(word)))); if (fresh.length) take(fresh);
    // Headlines without a stream: read again with the filings that arrive, at most once a minute (the answer is shared).
    if ((g.kinds || []).includes('news') && !off?.live && !timer && !document.hidden) timer = setTimeout(() => { timer = 0; if (!gone && el.isConnected && !document.hidden) load(true); }, Math.max(1500, 60e3 - (Date.now() - at)));
  }), back = () => { if (!document.hidden && Date.now() - at > 60e3) load(true); }; document.addEventListener('visibilitychange', back);
  const stopAll = () => { gone = true; stop(); clearTimeout(timer); document.removeEventListener('visibilitychange', back); };
  return { load, show, stop: stopAll, pause: v => { paused = v; if (!v && waiting.length) show(); else onState({ ...off, waiting: waiting.length, paused }); } };
}

/** #/news: the live feed. */
export async function newsPage(h, view, q, tabs) {
  setup(h); const { $, $$ } = H, [st, lists] = await Promise.all([H.api('/prefs/news').then(r => C.cleanNews(r.value)).catch(() => C.cleanNews()), H.api('/watchlists').catch(() => [])]); let p = st;
  const own = lists.filter(l => l.own), pick = { scope: q.get('scope') || (q.get('symbol') ? 'sym' : 'mine'), symbols: (q.get('symbol') || '').toUpperCase(), q: '' };
  view.innerHTML = `<div class="pagehead"><div><h1>News</h1><p class="mu" style="margin:4px 0 0">Company filings, Fed and SEC releases and headlines, newest first. Tap one for a short summary.</p></div></div>${tabs('feed')}
    <div class="card nf-card"><div class="nf-bar"><label>Show<select id="nfScope"><option value="mine">My holdings and watchlists</option><option value="held">My holdings</option><option value="lists">All my watchlists</option>${own.filter(l => own.length > 1).map(l => `<option value="list:${esc(l.id)}">${esc(l.name)}</option>`).join('')}<option value="all">The whole market</option><option value="sym">Symbols I type</option></select></label>
      <label id="nfSymL" hidden>Symbols<input id="nfSym" value="${esc(pick.symbols)}" placeholder="AAPL, MSFT" autocomplete="off" spellcheck="false" autocapitalize="characters" data-no-tr></label><label>Search<input id="nfQ" type="search" placeholder="A word in the title" maxlength="60"></label>
      <div class="nf-k" role="group" aria-label="Kinds of news">${Object.entries(C.NEWS_KINDS).map(([k, v]) => `<label class="chk"><input type="checkbox" value="${k}" ${p.kinds.includes(k) ? 'checked' : ''}> ${esc(v)}</label>`).join('')}</div></div>
      <div class="nf-top"><span class="nf-live" id="nfLive" aria-live="polite"></span><span class="row"><button type="button" class="small" id="nfNew" hidden></button><button type="button" class="ghost small" id="nfPause" aria-pressed="false">Pause</button><button type="button" class="ghost small" id="nfSnd">Sound and alerts</button></span></div>
      <div id="nfList"><div class="skel" role="status" aria-label="Loading"><div class="box"></div><div class="box"></div></div></div>
      <p class="mu small-print">Filings are read from the SEC every two minutes and explained by their official category, not by AI. Times are your local time. Information, not advice.</p></div>`;
  const scope = $('#nfScope', view); scope.value = pick.scope; if (!scope.value) scope.value = pick.scope = 'mine'; const symL = $('#nfSymL', view); symL.hidden = pick.scope !== 'sym';
  const list = newsList(H, $('#nfList', view), () => ({ ...pick, kinds: p.kinds }), { full: true, prefs: () => p, onState: s => {
    const n = $('#nfNew', view); if (!n) return; n.hidden = !s.waiting; n.textContent = `Show ${s.waiting} new`; $('#nfLive', view).textContent = s.paused ? 'Paused' : s.fresh ? `${s.fresh} new ${s.fresh === 1 ? 'item' : 'items'}` : s.readAt ? `Listening for new items. The last one came at ${clock(s.readAt)}.` : 'Listening for new items.';
  } });
  H.onLeave(list.stop); const save = () => H.api('/prefs/news', { method: 'PUT', body: { value: p } }).then(r => { p = r.value; });
  let t; const later = f => { clearTimeout(t); t = setTimeout(f, 350); };
  scope.onchange = () => { pick.scope = scope.value; symL.hidden = pick.scope !== 'sym'; if (pick.scope === 'sym') { $('#nfSym', view).focus(); if (!pick.symbols) return; } list.load(); };
  $('#nfSym', view).oninput = e => later(() => { pick.symbols = e.target.value; list.load(); }); $('#nfQ', view).oninput = e => later(() => { pick.q = e.target.value.trim(); list.load(); });
  $$('.nf-k input', view).forEach(c => (c.onchange = () => { const k = $$('.nf-k input:checked', view).map(x => x.value); if (!k.length) { c.checked = true; return; } p = { ...p, kinds: k }; save().catch(() => {}); list.load(); }));
  $('#nfNew', view).onclick = () => list.show(); $('#nfPause', view).onclick = e => { const on = e.target.getAttribute('aria-pressed') !== 'true'; e.target.setAttribute('aria-pressed', String(on)); e.target.textContent = on ? 'Go on' : 'Pause'; list.pause(on); };
  $('#nfSnd', view).onclick = () => sound(p, async v => { p = { ...p, ...v }; await save(); }); list.load();
}
/** The sound on this page, and the alerts that also reach a member with the app closed. */
async function sound(p, save) {
  const d = document.createElement('dialog'); d.className = 'modal nf-dlg'; const back = document.activeElement;
  d.innerHTML = `<div class="top nf-dt"><h2>Sound and alerts</h2><button type="button" class="ghost small" data-x aria-label="Close">×</button></div><div class="body"><form id="nfS"><h3>On this page</h3><label class="chk"><input type="checkbox" name="sound" ${p.sound ? 'checked' : ''}> Play a short sound when something new arrives</label>
      <label>Only for these symbols<input name="soundFor" value="${esc(p.soundFor.join(', '))}" placeholder="Leave empty for every item" autocomplete="off" spellcheck="false" data-no-tr></label><label>Or with these words in the title<input name="words" value="${esc(p.words.join(', '))}" placeholder="merger, tariff" maxlength="300"></label><button>Save</button> <button type="button" class="ghost" data-try>Try the sound</button></form><div class="err" role="alert"></div>
    <h3>When Brightolio is closed</h3><p class="mu">A message the way your other alerts come: a notification on devices where you turned them on, a text on paid plans, otherwise email. Checked every ten minutes.</p><form id="nfA" class="row"><label>Symbol or word<input name="symbol" required maxlength="40" placeholder="AAPL or merger" autocomplete="off"></label><label>What it is<select name="kind"><option value="news">A symbol</option><option value="keyword">A word or name</option></select></label><button>Add alert</button></form><div class="err" role="alert"></div><ul class="nf-al"></ul></div>`;
  document.body.append(d); const [e1, e2] = d.querySelectorAll('.err'), end = () => { d.close(); d.remove(); back?.focus?.(); }; d.querySelector('[data-x]').onclick = end; d.oncancel = e => { e.preventDefault(); end(); };
  d.querySelector('[data-try]').onclick = beep; d.querySelector('#nfS').onsubmit = async e => { e.preventDefault(); const f = e.target; try { await save({ sound: f.sound.checked, soundFor: C.symbolsIn(f.soundFor.value), words: f.words.value.split(',') }); if (f.sound.checked) beep(); e1.className = 'ok'; e1.textContent = 'Saved.'; } catch (x) { e1.className = 'err'; e1.textContent = x.message; } };
  const draw = async () => { const a = (await H.api('/event-alerts')).alerts.filter(x => x.active && (x.kind === 'news' || x.kind === 'keyword')); d.querySelector('.nf-al').innerHTML = a.map(x => `<li><span data-no-tr>${esc(x.symbol)}</span><button type="button" class="ghost small" data-off="${x.id}" aria-label="Turn off the alert for ${esc(x.symbol)}">Turn off</button></li>`).join('') || '<li class="mu">No news alerts yet.</li>'; d.querySelectorAll('[data-off]').forEach(b => (b.onclick = async () => { try { await H.api('/event-alerts/' + b.dataset.off, { method: 'PUT', body: { active: false } }); await draw(); } catch (x) { e2.textContent = x.message; } })); };
  d.querySelector('#nfA').onsubmit = async e => { e.preventDefault(); const f = e.target; e2.textContent = ''; try { await H.api('/event-alerts', { body: { symbol: f.symbol.value, kind: f.kind.value } }); f.symbol.value = ''; await draw(); } catch (x) { e2.textContent = x.message; } };
  d.showModal(); draw().catch(() => {});
}
