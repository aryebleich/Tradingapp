// Search everything (Ctrl+K, "/" or the 🔎 button; U-04): the app's pages, settings, indicators, help
// articles, glossary terms, stocks, ETFs, mutual funds and futures, and the user's own strategies, bots,
// rules, notes and more. With nothing typed it shows what was opened last (on this device, per account). Admin pages,
// the homepage and the private README are not searched.
import { TERMS } from './glossary.js';
import { parseCommand } from './commands.js';
import { addButton, quickAdd } from '../quickadd.js';
let H, pages = [], INDS = null, GUIDES = null;
// Indicators and help articles come with the first search, so opening the app stays light.
const loadMore = () => Promise.all([import('../indicators.js').then(m => (INDS = m.INDICATORS.map(x => ({ id: x.id, name: x.name, group: x.group, words: `${x.name} ${x.id} ${x.group} indicator`.toLowerCase() })))), import('./guides.js').then(m => (GUIDES = m.guideList().map(([k, t, about]) => ({ k, t, about, words: `${t} ${about} help guide how`.toLowerCase() }))))]).catch(() => {});
const RKEY = 'qp_recent', MAXR = 8;
export const recent = uid => { try { const r = JSON.parse(localStorage.getItem(RKEY)); return r?.u === String(uid) && Array.isArray(r.l) ? r.l.filter(x => /^#\//.test(x?.url || '')).slice(0, MAXR) : []; } catch { return []; } };
export const remember = (uid, x) => { if (!uid || !/^#\//.test(x.url)) return; try { localStorage.setItem(RKEY, JSON.stringify({ u: String(uid), l: [x, ...recent(uid).filter(y => y.url !== x.url)].slice(0, MAXR) })); } catch {} };
const forget = () => { try { localStorage.removeItem(RKEY); } catch {} };
if (typeof document !== 'undefined') document.addEventListener('qp:signout', forget);
// How well a name answers the words: its start first, then a word's start, then anywhere.
export const rank = (name, words) => { const n = name.toLowerCase(), q = words.join(' '); return n === q ? 0 : n.startsWith(q) ? 1 : words.every(w => n.split(/[^a-z0-9]+/).some(x => x.startsWith(w))) ? 2 : words.every(w => n.includes(w)) ? 3 : 4; };
// Short words match the start of a word only ("rsi" is not in "diversification").
export const hits = (text, words) => words.every(w => (w.length < 4 ? ` ${text.replace(/[^a-z0-9$&%-]+/g, ' ')}`.includes(' ' + w) : text.includes(w)));
const best = (list, words, name, n) => list.filter(x => hits(x.words, words)).map((x, i) => [rank(name(x), words), i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, n).map(x => x[2]);
// Words people type that should find a page even when its title differs.
const ALIASES = { aimanager: 'autonomous ai portfolio manager robot invest for me automatic investing paper simulated', speedlab: 'high-frequency trading hft market maker latency speed simulator', highdiv: 'high dividend strategy income yield portfolio monthly dividend stocks paper results', retirement: 'ira roth traditional 401k rmd retire pension contribution limit catch-up', riskview: 'risk allocation concentration diversification what if crash scenario beta drawdown practice', research: 'screener filings 10-k 10-q sec summary news criteria p/e', tokenized: 'tokens blockchain tokenized stocks rwa xstocks onchain', protection: 'fraud scam guarantee brokercheck disclosure privacy regulator', dashboard: 'home portfolio balance equity', trade: 'buy sell order ticket market limit stop', orders: 'open orders cancel', positions: 'holdings shares sell all', chart: 'candles indicators technical bull bear market cap', scanner: 'screen growth value stocks', statarb: 'pairs basket cointegration arbitrage scan', invest: 'futures mutual funds savings t-bills treasury hysa', 'alpaca-tools': 'bonds treasury rates mortgage fed', tax: 'taxes 8949 schedule d harvesting', taxpilot: 'tax loss harvesting wash sale lots', money: 'net worth all my money bank crypto wallet cash flow', luach: 'zmanim shabbos yom tov hebrew date tzedakah', settings: 'tax rates state phone language add-ons theme', funding: 'plans billing upgrade pro subscription credits', text: 'sms hotline phone', ai: 'assistant chat ask question', brief: 'weekly summary ai report', rules: 'rebalance 60/40 allocation', security: 'passkey 2fa password lock', learn: 'lessons education beginner glossary calculators tutorials', traders: 'copy trading social leaderboard follow profiles top performers', robo: 'robo advisor automated portfolio risk profile rebalancing index funds', currencies: 'fx forex exchange rate convert multi-currency', analyze: 'fundamental technical analysis pe ratio p/e valuation eps rsi macd moving average', lowcost: 'index fund mutual fund etf expense ratio low cost vanguard fidelity schwab', earnings: 'earnings estimates expectations beat miss surprise eps', leaders: 'new leaders relative strength new highs breakout scanner', short: 'short selling inverse etf bet against puts bear market', margin: 'margin buying power maintenance initial reg t margin call bid ask spread market maker', aifunds: 'ai hedge fund long short market neutral automatic portfolio' };
// Words people type for a setting that its name doesn't have.
const SETWORDS = { Theme: 'dark light night mode appearance', 'Text size, spacing and contrast': 'font bigger smaller large zoom compact roomy density high contrast accessibility reduced motion animation', 'Two-factor authentication': '2fa mfa code authenticator login', Password: 'change login', Language: 'translate spanish yiddish', 'Active sessions': 'devices signed in log out', 'Your data': 'delete account export download privacy', 'Phone for SMS & hotline': 'text message number', 'Portfolio numbers': 'balance live since', 'Chart colors': 'green red', 'News pop-ups': 'notifications headlines', 'When the app opens': 'start page home last', Taxes: 'bracket state filing' };
export function initSearch(helpers, nav) {
  H = helpers;
  pages = nav.flatMap(([g, items]) => items.map(([k, t]) => ({ k, t, g, words: `${t} ${g} ${ALIASES[k.split('/').pop()] || ''}`.toLowerCase() }))); // a tab of a merged page (bots/aibots) keeps its words
  const top = document.getElementById('top'), btn = document.createElement('button');
  btn.id = 'searchBtn'; btn.className = 'ghost hdrbtn'; btn.type = 'button'; btn.setAttribute('aria-label', 'Search'); btn.title = 'Search (Ctrl+K)';
  btn.innerHTML = '<svg class="hic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20.500 20.500 16.200 16.200"/></svg><span class="long"> Search</span>';
  top.insertBefore(btn, document.getElementById('viewAs'));
  btn.onclick = open;
  addEventListener('keydown', e => {
    if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName))) { if (!H.me()) return; e.preventDefault(); open(); }
  });
}
function open() {
  document.querySelector('dialog.search')?.remove();
  const d = document.createElement('dialog'); d.className = 'search';
  d.innerHTML = `<form method="dialog"><input id="sq" type="search" placeholder="Search, or type: buy 10 AAPL" autocomplete="off" aria-label="Search stocks, tools, indicators, settings and help" role="combobox" aria-expanded="true" aria-controls="sres" aria-autocomplete="list"><div id="sres" role="listbox"></div><p class="mu small-print skeys"><kbd>↑</kbd><kbd>↓</kbd> choose · <kbd>Enter</kbd> open · <kbd>Esc</kbd> close · A trade command only opens the ticket; you review it before anything is sent.</p></form>`;
  document.body.append(d); d.showModal();
  const inp = d.querySelector('#sq'), res = d.querySelector('#sres');
  let tmr = null, seq = 0, first = null, sel = 0;
  // Arrow keys move through the results; Enter opens the chosen one.
  const items = () => [...res.querySelectorAll('a.sitem')];
  const mark = () => items().forEach((a, i) => { a.classList.toggle('on', i === sel); a.id = `sr${i}`; a.setAttribute('aria-selected', String(i === sel)); if (i === sel) { inp.setAttribute('aria-activedescendant', a.id); a.scrollIntoView?.({ block: 'nearest' }); } });
  const go = a => {
    const url = a.getAttribute('href'), t = a.querySelector('b')?.textContent.trim() || '';
    if (!a.classList.contains('scmd')) remember(H.uid?.(), { url, t: t.slice(0, 60), s: (a.querySelector('.mu')?.textContent || '').slice(0, 60), ...(a.dataset.guide ? { g: 1 } : {}) });
    d.close(); d.remove(); location.hash = url;
    // A help article opens its page with the explanation on top.
    if (a.dataset.guide) { let n = 0; const tm = setInterval(() => { const b = document.querySelector('#view h1 .pinfo'); if (b && ('#' + location.hash.slice(1).split('?')[0]) === url) { clearInterval(tm); b.click(); } else if (++n > 40) clearInterval(tm); }, 200); }
  };
  let shown = null;
  const render = (q, server) => {
    shown = server;
    // "go to portfolio", "open orders", "show me news": the page words count, the verb does not.
    const ql = q.toLowerCase(), words = ql.replace(/^(go\s*to|goto|open|show(\s+me)?|take me to)\s+(the\s+|my\s+)?/, '').split(/\s+/).filter(Boolean);
    const on = !q || !words.length ? [] : pages.filter(p => !H.hrefOff?.(p.k)), pg = best(on, words, p => p.t, 8);
    const some = q.length > 1 && words.length, sets = some ? best((H.settings?.() || []).map(x => ({ ...x, words: `${x.name} ${SETWORDS[x.name] || ''} setting settings`.toLowerCase() })), words, x => x.name, 5) : [];
    const inds = some && !H.hrefOff?.('chart') ? best(INDS || [], words, x => x.name, 6) : [], helps = some ? best((GUIDES || []).filter(x => !H.hrefOff?.(x.k)), words, x => x.t, 4) : [];
    const last = q ? [] : recent(H.uid?.());
    const terms = q.length < 2 ? [] : Object.entries(TERMS).filter(([k]) => hits(k.toLowerCase(), [ql])).slice(0, 4);
    // Tools found only by a related word come after a setting, indicator or article with that very name.
    const tools = sec => sec('Tools', pg.map(p => row('#/' + p.k, H.esc(p.t), H.esc(p.g)))), late = pg.length && rank(pg[0].t, words) === 4 && [...sets, ...inds.map(x => ({ name: x.name })), ...helps.map(x => ({ name: x.t }))].some(x => rank(x.name, words) < 4);
    const sec = (title, all, rows = all.filter(Boolean)) => (rows.length ? `<h4>${title}</h4>${rows.join('')}` : '');
    const row = (url, main, sub, attr = '') => H.hrefOff?.(url) ? '' : `<a href="${H.esc(url)}" class="sitem" role="option"${attr}><b>${main}</b>${sub ? `<span class="mu">${sub}</span>` : ''}</a>`;
    const cmds = parseCommand(q);
    res.innerHTML = sec('Do', cmds.map(c => (c.kind === 'theme' ? `<a href="#" class="sitem scmd" role="option" data-theme-set="${H.esc(c.theme)}"><b>${H.esc(c.label)}</b><span class="mu">${H.esc(c.sub)}</span></a>` : c.kind === 'watch' ? `<a href="#" class="sitem scmd" role="option" data-wl="${H.esc(c.symbol)}"><b>${H.esc(c.label)}</b><span class="mu">${H.esc(c.sub)}</span></a>` : row(c.url, `<span class="scmd-ic" aria-hidden="true">${c.kind === 'trade' ? '⇄' : '→'}</span>${H.esc(c.label)}`, H.esc(c.sub)).replace('class="sitem"', 'class="sitem scmd"'))))
      + sec('Recent', last.map(x => row(x.url, H.esc(x.t), H.esc(x.s || ''), x.g ? ' data-guide="1"' : ''))) + (last.length ? '<button type="button" class="link small" id="sforget">Clear recent</button>' : '')
      + (late ? '' : tools(sec))
      + sec('Stocks, funds & futures', (server?.symbols || []).map(s => row(s.url, `<img class="tlogo" alt="" width="18" height="18" loading="lazy" src="/logo/${encodeURIComponent(String(s.symbol).replace('/', '-'))}"><span data-no-tr>${H.esc(s.symbol)}</span>`, `${H.esc(s.name)} · ${H.esc(s.kind)}`).replace('</a>', `</a><button type="button" class="small ghost sabout" data-profile="${H.esc(s.symbol)}" aria-label="About ${H.esc(s.symbol)}">About</button>${addButton(H.esc, s.symbol, '')}`)))
      + sec('Settings', sets.map(x => row(x.url, H.esc(x.name), H.esc(x.where))))
      + sec('Indicators', inds.map(x => row(`#/chart?add=${encodeURIComponent(x.id)}`, H.esc(x.name), `${H.esc(x.group)} · adds it to the chart`)))
      + sec('Help', helps.map(x => row(`#/${x.k}`, H.esc(x.t), H.esc(String(x.about).slice(0, 110)), ' data-guide="1"')))
      + (late ? tools(sec) : '')
      + sec('Yours', (server?.mine || []).map(m => row(m.url, H.esc(m.title), H.esc(m.kind))))
      + sec('Glossary', terms.map(([k, v]) => `<div class="sitem term"><b>${H.esc(k)}</b><span class="mu">${H.esc(String(v).slice(0, 160))}</span></div>`))
      || (q ? `<p class="mu">${server ? 'Nothing found.' : 'Searching…'}</p>` : '<p class="mu">Try a command: <b>buy 10 AAPL</b>, <b>sell $500 TSLA</b>, <b>chart NVDA</b>, <b>go to portfolio</b>, <b>dark mode</b>. Or search tools, stocks, funds, indicators, settings, help and your strategies.</p>');
    first = res.querySelector('a.sitem'); sel = 0; mark();
    res.querySelectorAll('a.sitem').forEach(a => (a.onclick = e => { e.preventDefault(); if (a.dataset.themeSet) { H.setTheme?.(a.dataset.themeSet); d.close(); return; } if (a.dataset.wl) { d.close(); quickAdd(H, a.dataset.wl); return; } go(a); }));
    res.querySelector('#sforget')?.addEventListener('click', () => { forget(); render('', null); inp.focus(); });
    res.querySelectorAll('.sabout, .wlb').forEach(b => b.addEventListener('click', () => { d.close(); d.remove(); }, { capture: true })); // ASSET-01: the profile drawer opens after the search closes
  };
  inp.oninput = () => {
    const q = inp.value.trim(); render(q, null); clearTimeout(tmr);
    if (!q) return;
    const my = ++seq; tmr = setTimeout(async () => { const r = await H.api('/search?q=' + encodeURIComponent(q)).catch(() => ({ symbols: [], mine: [] })); if (my === seq) render(q, r); }, 220);
  };
  d.querySelector('form').onsubmit = e => { e.preventDefault(); const a = items()[sel] || first; if (a) a.click(); };
  // Escape closes at once (in a search box it would first only clear the text).
  inp.onkeydown = e => {
    if (e.key === 'Escape') { e.preventDefault(); d.close(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const n = items().length; if (!n) return; e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; mark(); }
  };
  d.addEventListener('close', () => d.remove());
  render('', null); inp.focus();
  if (!INDS) loadMore().then(() => { if (d.isConnected && inp.value.trim()) render(inp.value.trim(), shown); });
}
