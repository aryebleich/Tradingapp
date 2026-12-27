// Search everything (Ctrl+K, "/" or the 🔎 button): the app's pages, glossary terms, stocks, ETFs,
// mutual funds and futures, and the user's own strategies, bots, rules, notes and more. Admin pages,
// the homepage and the private README are not searched.
import { TERMS } from './glossary.js';
import { parseCommand } from './commands.js';
let H, pages = [];
// Words people type that should find a page even when its title differs.
const ALIASES = { speedlab: 'high-frequency trading hft market maker latency speed simulator', highdiv: 'high dividend strategy income yield portfolio monthly dividend stocks paper results', retirement: 'ira roth traditional 401k rmd retire pension contribution limit catch-up', riskview: 'risk allocation concentration diversification what if crash scenario beta drawdown practice', research: 'screener filings 10-k 10-q sec summary news criteria p/e', tokenized: 'tokens blockchain tokenized stocks rwa xstocks onchain', protection: 'fraud scam guarantee brokercheck disclosure privacy regulator', dashboard: 'home portfolio balance equity', trade: 'buy sell order ticket market limit stop', orders: 'open orders cancel', positions: 'holdings shares sell all', chart: 'candles indicators technical bull bear market cap', scanner: 'screen growth value stocks', statarb: 'pairs basket cointegration arbitrage scan', invest: 'futures mutual funds savings t-bills treasury hysa', 'alpaca-tools': 'bonds treasury rates mortgage fed', tax: 'taxes 8949 schedule d harvesting', taxpilot: 'tax loss harvesting wash sale lots', money: 'net worth bank crypto wallet cash flow', luach: 'zmanim shabbos yom tov hebrew date tzedakah', settings: 'tax rates state phone language add-ons theme', funding: 'plans billing upgrade pro subscription credits', text: 'sms hotline phone', ai: 'assistant chat ask question', brief: 'weekly summary ai report', rules: 'rebalance 60/40 allocation', security: 'passkey 2fa password lock', learn: 'lessons education beginner glossary calculators tutorials', traders: 'copy trading social leaderboard follow profiles top performers', robo: 'robo advisor automated portfolio risk profile rebalancing index funds', currencies: 'fx forex exchange rate convert multi-currency', analyze: 'fundamental technical analysis pe ratio p/e valuation eps rsi macd moving average', lowcost: 'index fund mutual fund etf expense ratio low cost vanguard fidelity schwab', earnings: 'earnings estimates expectations beat miss surprise eps', leaders: 'new leaders relative strength new highs breakout scanner', short: 'short selling inverse etf bet against puts bear market', margin: 'margin buying power maintenance initial reg t margin call bid ask spread market maker', aifunds: 'ai hedge fund long short market neutral automatic portfolio' };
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
  d.innerHTML = `<form method="dialog"><input id="sq" type="search" placeholder="Search, or type: buy 10 AAPL" autocomplete="off" aria-label="Search"><div id="sres" role="listbox"></div><p class="mu small-print skeys"><kbd>↑</kbd><kbd>↓</kbd> choose · <kbd>Enter</kbd> open · <kbd>Esc</kbd> close · A trade command only opens the ticket; you review it before anything is sent.</p></form>`;
  document.body.append(d); d.showModal();
  const inp = d.querySelector('#sq'), res = d.querySelector('#sres');
  let tmr = null, seq = 0, first = null, sel = 0;
  // Arrow keys move through the results; Enter opens the chosen one.
  const items = () => [...res.querySelectorAll('a.sitem')];
  const mark = () => items().forEach((a, i) => { a.classList.toggle('on', i === sel); a.setAttribute('aria-selected', String(i === sel)); if (i === sel) a.scrollIntoView?.({ block: 'nearest' }); });
  const go = url => { d.close(); d.remove(); location.hash = url; };
  const render = (q, server) => {
    // "go to portfolio", "open orders", "show me news": the page words count, the verb does not.
    const ql = q.toLowerCase(), words = ql.replace(/^(go\s*to|goto|open|show(\s+me)?|take me to)\s+(the\s+|my\s+)?/, '').split(/\s+/).filter(Boolean);
    const pg = !q ? [] : pages.filter(p => !H.hrefOff?.(p.k) && words.every(w => p.words.includes(w))).slice(0, 8);
    const terms = q.length < 2 ? [] : Object.entries(TERMS).filter(([k]) => k.toLowerCase().includes(ql)).slice(0, 4);
    const sec = (title, all, rows = all.filter(Boolean)) => (rows.length ? `<h4>${title}</h4>${rows.join('')}` : '');
    const row = (url, main, sub) => H.hrefOff?.(url) ? '' : `<a href="${H.esc(url)}" class="sitem" role="option"><b>${main}</b>${sub ? `<span class="mu">${sub}</span>` : ''}</a>`;
    const cmds = parseCommand(q);
    res.innerHTML = sec('Do', cmds.map(c => (c.kind === 'theme' ? `<a href="#" class="sitem scmd" role="option" data-theme-set="${H.esc(c.theme)}"><b>${H.esc(c.label)}</b><span class="mu">${H.esc(c.sub)}</span></a>` : row(c.url, `<span class="scmd-ic" aria-hidden="true">${c.kind === 'trade' ? '⇄' : '→'}</span>${H.esc(c.label)}`, H.esc(c.sub)).replace('class="sitem"', 'class="sitem scmd"'))))
      + sec('Pages', pg.map(p => row('#/' + p.k, H.esc(p.t), H.esc(p.g))))
      + sec('Stocks, funds & futures', (server?.symbols || []).map(s => row(s.url, `<img class="tlogo" alt="" width="18" height="18" loading="lazy" src="/logo/${encodeURIComponent(String(s.symbol).replace('/', '-'))}"><span data-no-tr>${H.esc(s.symbol)}</span>`, `${H.esc(s.name)} · ${H.esc(s.kind)}`).replace('</a>', `</a><button type="button" class="small ghost sabout" data-profile="${H.esc(s.symbol)}" aria-label="About ${H.esc(s.symbol)}">About</button>`)))
      + sec('Yours', (server?.mine || []).map(m => row(m.url, H.esc(m.title), H.esc(m.kind))))
      + sec('Glossary', terms.map(([k, v]) => `<div class="sitem term"><b>${H.esc(k)}</b><span class="mu">${H.esc(String(v).slice(0, 160))}</span></div>`))
      || (q ? `<p class="mu">${server ? 'Nothing found.' : 'Searching…'}</p>` : '<p class="mu">Try a command: <b>buy 10 AAPL</b>, <b>sell $500 TSLA</b>, <b>chart NVDA</b>, <b>go to portfolio</b>, <b>dark mode</b>. Or search pages, stocks, funds and your strategies.</p>');
    first = res.querySelector('a.sitem'); sel = 0; mark();
    res.querySelectorAll('a.sitem').forEach(a => (a.onclick = e => { e.preventDefault(); if (a.dataset.themeSet) { H.setTheme?.(a.dataset.themeSet); d.close(); return; } go(a.getAttribute('href')); }));
    res.querySelectorAll('.sabout').forEach(b => b.addEventListener('click', () => { d.close(); d.remove(); }, { capture: true })); // ASSET-01: the profile drawer opens after the search closes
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
}
