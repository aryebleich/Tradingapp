import { periodHtml } from '../period-check.js';
import { accountPlanSuffix, unlockLabel } from '../paid-controls.js';
import { freshBadge } from '../fresh.js';
import { levAllCard } from '../levall.js';
// Build & share: the 24/7 scanner, rule-based portfolios (backtest, deploy with scheduled
// contributions, community), the signal fleet (channels, mirroring into many accounts) and the
// strategy marketplace.
let H;
// Re-render after a short delay, unless the user has moved to another page by then.
const later = ms => { const h = location.hash; setTimeout(() => location.hash === h && H.render(), ms); };
export function registerBuild(routes, helpers) {
  H = helpers;
  Object.assign(routes, { scanner, portfolios, fleet, marketplace: (v, q) => marketplace(v, q),
    aimarket: (v, q) => marketplace(v, q, 'ai'), sharedstrategies: (v, q) => marketplace(v, q, 'strategies'), sharedportfolios: (v, q) => marketplace(v, q, 'portfolios'), signalchannels: (v, q) => marketplace(v, q, 'channels') });
}
const pc = (v, d = 1) => (v == null || !Number.isFinite(+v) ? '-' : `${v > 0 ? '+' : ''}${(+v).toFixed(d)}%`);
const tabsHtml = (list, on) => `<div class="seg pagetabs">${list.map(([k, t]) => `<button type="button" data-tab="${k}" class="${k === on ? 'on' : ''}">${t}</button>`).join('')}</div>`;
const wireTabs = (view, route) => H.$$('[data-tab]', view).forEach(b => (b.onclick = () => (location.hash = `#/${route}?tab=${b.dataset.tab}`)));
const ago = t => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : H.date(t); };

// ---------- premarket and after-hours movers (src/market/extscan.js, SCAN-01) ----------
async function extendedCard(view, session) {
  // Wait for the scanner page itself to be drawn (it replaces the view's content once its data is in).
  for (let i = 0; i < 100 && !H.$('.pagehead', view); i++) await new Promise(r => setTimeout(r, 100));
  if (!view.isConnected || !H.$('.pagehead', view)) return;
  // At the end of the page, so nothing above it moves when it loads.
  let el = H.$('#extScan', view);
  if (!el) { el = document.createElement('div'); el.className = 'card'; el.id = 'extScan'; view.append(el); }
  const st = (await import('../market-calendar.js')).marketStatus();
  const ses = session || (st.status === 'after-hours' || (st.status === 'closed' && st.minutes >= 960) ? 'after' : 'pre');
  el.innerHTML = '<p class="mu">Loading premarket and after-hours movers…</p>';
  const d = await H.api('/scanners/extended?session=' + ses).catch(e => ({ error: e.message }));
  const pct = x => `${x > 0 ? '+' : ''}${x.toFixed(2)}%`, time = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
  el.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Premarket and after-hours movers</h2>
    <div class="seg" role="group" aria-label="Session"><button type="button" data-ses="pre" class="${ses === 'pre' ? 'on' : ''}">Premarket</button><button type="button" data-ses="after" class="${ses === 'after' ? 'on' : ''}">After hours</button></div></div>
    ${d.error || d.available === false ? `<p class="mu">${H.esc(d.reason || d.error)}</p>` : `
    <p class="mu small-print" data-no-fig>${H.esc(d.status || '')}. Prices: ${H.esc(d.data?.label || '')}.${d.note ? ' ' + H.esc(d.note) : ''}</p>
    ${d.rows.length ? `<div class="tablewrap" tabindex="0" role="region" aria-label="Movers"><table class="slim"><thead><tr><th>Symbol</th><th class="num">Last</th><th class="num">${ses === 'pre' ? 'vs yesterday\'s close' : 'vs today\'s close'}</th><th class="num">Last trade (New York)</th></tr></thead><tbody data-no-fig>${d.rows.map(r => `<tr><td><a href="#/chart?symbol=${encodeURIComponent(r.symbol)}" data-no-tr><b>${H.esc(r.symbol)}</b></a></td><td class="num">${H.money(r.last)}</td><td class="num ${r.gapPct >= 0 ? 'pos' : 'neg'}">${pct(r.gapPct)}</td><td class="num">${time(r.lastTradeAt)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="mu">No ${ses === 'pre' ? 'premarket' : 'after-hours'} trades yet today in the list.</p>`}
    ${d.more ? `<p class="small-print">${d.more} more on the full list. <a href="#/funding">${H.esc(unlockLabel('Full premarket and after-hours lists'))}</a></p>` : ''}
    <p class="mu small-print">A move outside the regular session can reverse at the open, and thin trading makes prices jump. Information, not advice.</p>`}`;
  H.$$('[data-ses]', el).forEach(b => (b.onclick = () => extendedCard(view, b.dataset.ses)));
}
// ---------- scanner ----------
// One-tap scans (SCAN-02, src/market/scanpresets.js): the button labels; the server sends each one's rule and risk note.
const PRESET_BTNS = [['unusual', 'Unusual volume'], ['high52', '52-week high'], ['range', 'Range breakout'], ['momentum', 'Momentum'], ['penny', 'Penny stocks']];
const presetCell = (k, r) => (k === 'unusual' ? `${r.relVol}×` : k === 'high52' ? `${r.offHighPct > 0 ? '+' : ''}${r.offHighPct}%` : k === 'range' ? `${r.rangePct}% range` : k === 'momentum' ? `+${r.roc3m}%` : `$${r.dollarVolume == null ? '?' : (r.dollarVolume / 1e6).toFixed(1)}M/day${r.thin ? ' <span class="pill neg">Thin</span>' : ''}`);
const PRESET_COL = { unusual: 'Volume vs 20-day', high52: 'From the high', range: 'Range width', momentum: '3 months', penny: 'Traded a day' };
async function runPresetScan(view, k) {
  const o = H.$('#psOut', view); o.innerHTML = '<div class="skel" role="status" aria-label="Scanning"><div></div><div class="w60"></div></div>';
  H.$$('#psTab button', view).forEach(b => b.classList.toggle('on', b.dataset.ps === k));
  try {
    const d = await H.api('/scanners/preset', { body: { preset: k, universe: H.$('#psUni', view).value } });
    const head = `<p class="small-print"><b>${H.esc(d.name)}:</b> ${H.esc(d.about)}</p>`, note = `<p class="mu small-print">${H.esc(d.note)} Candidates, not recommendations.</p>`;
    if (d.unavailable) { o.innerHTML = head + `<p class="mu">${H.esc(d.message)}</p>` + note; return; }
    o.innerHTML = head + (d.matches.length ? `<div class="tablewrap" tabindex="0" role="region" aria-label="${H.esc(d.name)} matches"><table class="slim"><tr><th>Symbol</th><th class="num">Price</th><th class="num">Today</th><th class="num">${PRESET_COL[k]}</th><th>Why</th></tr>
      ${d.matches.map(r => `<tr><td><a href="#/chart?symbol=${encodeURIComponent(r.symbol)}" data-no-tr><b>${H.esc(r.symbol)}</b></a></td><td class="num">${H.money(r.price)}</td><td class="num ${r.changePct > 0 ? 'pos' : r.changePct < 0 ? 'neg' : ''}">${r.changePct == null ? '-' : (r.changePct > 0 ? '+' : '') + r.changePct + '%'}</td><td class="num">${presetCell(k, r)}</td><td class="mu small-print">${H.esc(r.why || '')} <button type="button" class="small ghost" data-why="${H.esc(r.symbol)}" aria-expanded="false">Why?</button></td></tr>`).join('')}</table></div>`
      : `<div class="empty"><b>No matches right now.</b><span>${d.scanned} stocks checked.</span></div>`)
      + (d.matches.length ? '<div class="sharerow"></div>' : '')
      + (d.more ? `<p class="small-print">${d.more} more match${d.more === 1 ? '' : 'es'} on the full list. <a href="#/funding">${H.esc(unlockLabel('Full scanner results'))}</a></p>` : '') + (d.matches.length ? `<p class="mu small-print">${d.scanned} stocks checked on daily bars.</p>` : '') + note;
    // Share this list (GROW-06): the symbols and why each matched, no prices.
    const sr = H.$('.sharerow', o);
    if (sr) import('../sharecard.js').then(m => sr.append(m.shareButton(H, 'Share this list', { kind: 'scan', title: d.name, items: d.matches.map(r => ({ symbol: r.symbol, why: r.why || '' })), scanned: d.scanned })));
    // Why it matched (AITOOLS-04): opens a row under the match with the figures and that day's headlines.
    H.$$('[data-why]', o).forEach(b => (b.onclick = async () => {
      const tr = b.closest('tr'), next = tr.nextElementSibling;
      if (next?.classList.contains('whyrow')) { next.remove(); b.setAttribute('aria-expanded', 'false'); return; }
      b.setAttribute('aria-expanded', 'true');
      const row = document.createElement('tr'); row.className = 'whyrow'; row.innerHTML = `<td colspan="5"><span class="mu small-print">Loading…</span></td>`; tr.after(row);
      try {
        const w = await H.api('/scanners/why/' + encodeURIComponent(b.dataset.why));
        row.firstElementChild.innerHTML = w.unavailable ? `<p class="mu small-print">${H.esc(w.message)}</p>` : `<ul class="plain small-print">${w.lines.map(l => `<li>${H.esc(l)}</li>`).join('')}</ul>
          ${w.headlines.length ? `<p class="small-print"><b>That day's news:</b> ${w.headlines.map(n => `<a href="${H.esc(H.safeUrl(n.url))}" target="_blank" rel="noopener">${H.esc(n.title)}</a>${n.source ? ` <span class="mu">(${H.esc(n.source)})</span>` : ''}`).join(' · ')}</p>` : '<p class="mu small-print">No headlines found for that day.</p>'}
          <p class="mu small-print">${H.esc(w.note)} <a href="#/chart?symbol=${encodeURIComponent(w.symbol)}">Open the chart</a></p>`;
      } catch (e) { row.firstElementChild.innerHTML = `<p class="err">${H.esc(e.message)}</p>`; }
    }));
  } catch (e) { o.innerHTML = `<p class="err">${H.esc(e.message)}</p>`; }
}
async function scanner(view) {
  const [meta, saved, accts] = await Promise.all([H.api('/scanners/meta'), H.api('/scanners'), H.accounts()]);
  setTimeout(() => extendedCard(view).catch(() => {}), 0);
  setTimeout(() => import('../panels.js').then(m => { const el = H.$('#myPanels', view); if (el) return m.panelsCard(el, H); }).catch(() => {}), 0);
  view.innerHTML = `<div class="pagehead"><h1>Scanner</h1><p class="mu">Check a list of stocks or crypto against your rules and candlestick patterns. Saved scanners run around the clock: stocks during market hours, crypto any time, and alert you or buy.</p></div>
    <div class="banner">New: <a href="#/leaders"><b>New leaders</b></a>: stocks whose relative strength just jumped into the top fifth, at or near a 52-week high. See the whole market at a glance on the <a href="#/markets"><b>Market map</b></a>.</div>
  <div class="card" id="myPanels"></div>
  <div class="card" id="presets"><h2>One-tap scans</h2>
    <div class="seg wrap" id="psTab" role="group" aria-label="Scan presets">${PRESET_BTNS.map(([k, t]) => `<button type="button" data-ps="${k}">${t}</button>`).join('')}</div>
    <label class="inline small-print" style="margin-top:8px">List <select id="psUni">${Object.entries(meta.universes).filter(([k]) => k !== 'crypto').map(([k, u]) => `<option value="${k}" ${k === 'mega' ? 'selected' : ''}>${H.esc(u.name)} (${u.count})</option>`).join('')}</select></label><p class="mu small-print" style="margin:4px 0 0">Penny stocks use today's most active stocks instead of the list.</p>
    <div id="psOut" aria-live="polite"><p class="mu small-print">Pick a scan. Each one finds candidates and says why; none of them says what to buy.</p></div></div>
  <div class="card" id="levAll"></div>
  <div class="card" id="gv"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Growth and value stocks</h2><div class="seg" id="gvTab"><button type="button" data-g="growth" class="on">Growth</button><button type="button" data-g="value">Value</button></div></div>
    <p class="mu" style="margin:6px 0 10px"><b>Growth</b>: sales and earnings rising fast (the market pays up for them). <b>Value</b>: priced low compared with earnings and assets (P/E and price-to-book). From each company's SEC filings and today's prices, across 130 large US companies.</p>
    <div id="gvOut"><button type="button" id="gvRun">Scan the market</button></div></div>
  <form class="card" id="scan">
    <div class="row">
      <label>Universe<select name="universe">${Object.entries(meta.universes).map(([k, u]) => `<option value="${k}">${H.esc(u.name)} (${u.count})</option>`).join('')}<option value="custom">My symbols...</option></select></label>
      <label id="symsL" hidden>Symbols<input name="symbols" placeholder="AAPL, MSFT, BTC/USD" data-no-tr></label>
      <label>Bars<select name="timeframe">${meta.timeframes.map(t => `<option value="${t}" ${!meta.intraday && t !== '1Day' ? 'disabled' : ''}>${{ '1Day': 'Daily', '1Hour': 'Hourly', '15Min': '15 minutes' }[t]}</option>`).join('')}</select></label>
    </div>
    <label>Rules (every line must be true on the latest bar)<textarea name="rules" rows="3" placeholder="RSI(14) < 35&#10;Close > SMA(200)" data-no-tr></textarea></label>
    <div class="mu small-print">Candlestick patterns (any of the ticked ones must appear on the latest bar; needs open/high/low data):</div>
    <div class="chips pats">${Object.entries(meta.patterns).map(([k, t]) => `<label class="chk"><input type="checkbox" value="${k}">${H.esc(t)}</label>`).join('')}</div>
    <div class="row"><button id="runScan">Scan now</button></div><div class="err"></div>
  </form>
  <div id="scanOut"></div>
  <form class="card" id="saveScan"><h2>Run it automatically</h2>
    <div class="row">
      <label>Name<input name="name" value="My scanner"></label>
      <label>Check every<select name="everyMin">${[5, 15, 30, 60, 240, 1440].map(m => `<option value="${m}" ${m === 60 ? 'selected' : ''}>${m < 60 ? m + ' minutes' : m === 1440 ? 'day' : m / 60 + ' hours'}${m < 60 && !H.paid() ? ' · ' + unlockLabel('Sub-hourly scanners') : ''}</option>`).join('')}</select></label>
      <label>When it finds a match<select name="action"><option value="alert">Alert me</option><option value="buy">Buy</option></select></label>
      <label class="buyOnly" hidden>Account<select name="account">${H.accountOptions(accts, 'paper', H.paid())}</select></label>
      <label class="buyOnly" hidden>Amount per buy ($)<input name="notional" type="number" value="100" min="1"></label>
    </div>
    <button>Save scanner${saved.scanners.length >= 2 && !H.paid() ? ' · ' + unlockLabel('More scanners') : ''}</button><div class="err"></div>
    <p class="mu small-print">The free plan has 2 scanners checked hourly. Pro checks as often as every 5 minutes and can buy on real accounts. Each symbol triggers at most once a day per scanner. Risk limits from the Risk page apply to every buy.</p>
  </form>
  <div class="card"><h2>My scanners</h2><div class="tablewrap"><table><tr><th>Name</th><th>Universe</th><th>Rules</th><th>Every</th><th>Action</th><th>Last run</th><th></th></tr>
    ${saved.scanners.map(s => `<tr data-id="${s.id}"><td>${H.esc(s.name)}</td><td>${H.esc(meta.universes[s.universe]?.name || s.universe)}</td><td><code>${H.esc(s.rules || '-')}</code>${s.config.patterns?.length ? `<div class="mu small-print">${s.config.patterns.map(p => H.esc(meta.patterns[p])).join(', ')}</div>` : ''}</td>
      <td>${s.every_min} min</td><td>${s.action === 'buy' ? `buy $${s.notional} · ${H.esc(s.account)}` : 'alert'}</td><td>${s.last_run_at ? ago(s.last_run_at) : '-'}</td>
      <td class="nowrap"><button class="small ghost" data-act="${s.active ? 'pause' : 'resume'}">${s.active ? 'Pause' : 'Resume'}</button> <button class="small ghost" data-act="del">Delete</button></td></tr>`).join('') || '<tr><td colspan="7" class="mu">No saved scanners yet</td></tr>'}
  </table></div>
  <h2 style="margin-top:18px">Recent matches</h2><div class="tablewrap"><table><tr><th>When</th><th>Symbol</th><th>Price</th><th>Result</th></tr>
    ${saved.hits.slice(0, 30).map(h => `<tr><td>${ago(h.at)}</td><td><a href="#/chart?symbol=${encodeURIComponent(h.symbol)}">${H.esc(h.symbol)}</a></td><td>${H.money(h.price)}</td><td>${H.esc(h.result)}</td></tr>`).join('') || '<tr><td colspan="4" class="mu">Nothing yet</td></tr>'}
  </table></div></div>`;
  // Growth and value screen.
  let gvData = null, gvTab = 'growth';
  const gvDraw = () => {
    if (gvData.unavailable) { H.$('#gvOut', view).innerHTML = `<p class="mu">${H.esc(gvData.message)}</p><button type="button" id="gvRun">Try again</button>`; H.$('#gvRun', view).onclick = run; return; }
    const rows = gvData[gvTab], big = v => (v >= 1e12 ? `$${(v / 1e12).toFixed(2)}T` : v >= 1e9 ? `$${(v / 1e9).toFixed(0)}B` : '-');
    H.$('#gvOut', view).innerHTML = `<div class="tablewrap"><table class="slim"><tr><th>Stock</th><th>Size</th><th>${gvTab === 'growth' ? 'Sales growth' : 'P/E'}</th><th>${gvTab === 'growth' ? 'Earnings growth' : 'Price / book'}</th><th>Margin</th><th>Score</th><th></th></tr>
      ${rows.map(r => `<tr><td><b data-no-tr>${H.esc(r.symbol)}</b> <span class="mu" style="font-size:var(--t-xs)">${H.esc(r.name)}</span>${r.blueChip ? ' <span class="pill blue">Blue chip</span>' : ''}</td><td>${r.capClass ? `<span class="pill cap-${r.capClass.id}">${H.esc(r.capClass.name)}</span> ${big(r.marketCap)}` : '-'}</td>
        <td>${gvTab === 'growth' ? (r.revenueGrowth == null ? '-' : r.revenueGrowth + '%') : r.pe}</td><td>${gvTab === 'growth' ? (r.epsGrowth == null ? '-' : r.epsGrowth + '%') : r.pb ?? '-'}</td><td>${r.netMargin == null ? '-' : r.netMargin + '%'}</td><td><b>${r.score}</b></td><td><a href="#/trade?symbol=${encodeURIComponent(r.symbol)}">Trade</a> · <a href="#/chart?symbol=${encodeURIComponent(r.symbol)}">Chart</a></td></tr>`).join('') || '<tr><td class="mu">Nothing matched.</td></tr>'}</table></div>
      <p class="mu small-print">${gvData.scanned} companies scanned · financials for ${gvData.year} · score 0–100 ranks them against each other. Information, not a recommendation.</p>`;
  };
  H.$$('#gvTab button', view).forEach(b => (b.onclick = () => { gvTab = b.dataset.g; H.$$('#gvTab button', view).forEach(x => x.classList.toggle('on', x === b)); if (gvData) gvDraw(); }));
  const run = async e => { e.target.disabled = true; e.target.textContent = 'Scanning about 130 companies…'; try { gvData = await H.api('/fundamentals/screen'); gvDraw(); } catch (x) { H.$('#gvOut', view).innerHTML = `<p class="err">${H.esc(x.message)}</p>`; } };
  H.$('#gvRun', view).onclick = run;
  H.$$('#psTab button', view).forEach(b => (b.onclick = () => runPresetScan(view, b.dataset.ps)));
  levAllCard(H.$('#levAll', view), H, { max: 15, link: true });

  const f = H.$('#scan', view), sf = H.$('#saveScan', view);
  f.universe.onchange = () => (H.$('#symsL', view).hidden = f.universe.value !== 'custom');
  sf.action.onchange = () => H.$$('.buyOnly', sf).forEach(x => (x.hidden = sf.action.value !== 'buy'));
  const spec = () => ({ universe: f.universe.value === 'custom' ? f.symbols.value : f.universe.value, timeframe: f.timeframe.value, rules: f.rules.value, patterns: H.$$('.pats input:checked', f).map(i => i.value) });
  H.act(H.$('#runScan', view), async () => {
    const rows = await H.api('/scanners/run', { body: spec() }), hits = rows.filter(r => r.match).length;
    H.$('#scanOut', view).innerHTML = `<div class="card"><h2>${hits} of ${rows.length} match</h2><div class="tablewrap"><table><tr><th>Symbol</th><th>Match</th><th>Price</th><th>RSI</th><th>1 month</th><th>From 52w high</th><th>Above 200-day</th><th>Patterns</th></tr>
      ${rows.map(r => `<tr class="${r.match ? 'hit' : ''}"><td><a href="#/chart?symbol=${encodeURIComponent(r.symbol)}">${H.esc(r.symbol)}</a></td><td>${r.match ? '<span class="pill ok">match</span>' : `<span class="mu">${H.esc(r.reason || 'no')}</span>`}</td>
        <td>${r.price != null ? H.money(r.price) : '-'}</td><td>${r.rsi14 ?? '-'}</td><td class="${H.cls(r.roc1m)}">${pc(r.roc1m)}</td><td>${pc(r.fromHighPct)}</td><td>${r.aboveSma200 == null ? '-' : r.aboveSma200 ? 'yes' : 'no'}</td><td>${(r.patterns || []).map(p => H.esc(meta.patterns[p])).join(', ')}</td></tr>`).join('')}
      </table></div>${rows.some(r => r.dataSource === 'synthetic') ? '<p class="mu small-print">Simulated prices: no market data source is set on the server.</p>' : `<p class="mu small-print">Prices: ${freshBadge('close', [...new Set(rows.map(r => r.dataSource).filter(Boolean))].join(', '))}</p>`}</div>`;
  });
  H.act(H.$('button', sf), async () => {
    await H.api('/scanners', { body: { ...spec(), ...H.form(sf) } });
    later(600); return 'Saved. It runs on its schedule from now on.';
  });
  H.$$('[data-act]', view).forEach(b => (b.onclick = async () => {
    const id = b.closest('tr').dataset.id;
    if (b.dataset.act === 'del') { if (!confirm('Delete this scanner?')) return; await H.api('/scanners/' + id, { method: 'DELETE' }); }
    else await H.api('/scanners/' + id, { method: 'PATCH', body: { active: b.dataset.act === 'resume' } });
    H.render();
  }));
}

// ---------- rule-based portfolios ----------
const parseWeights = s => Object.fromEntries(String(s || '').split(/[\n,]+/).map(x => x.trim().match(/^([A-Za-z0-9.\/-]+)\s*[:= ]\s*([\d.]+)%?$/)).filter(Boolean).map(m => [m[1].toUpperCase(), +m[2]]));
async function portfolios(view, q) {
  const tab = q.get('tab') || 'build';
  const [meta, mine, accts] = await Promise.all([H.api('/baskets/meta'), H.api('/baskets'), H.accounts()]);
  let pre = null; try { pre = JSON.parse(sessionStorage.getItem('qp_basket') || 'null'); sessionStorage.removeItem('qp_basket'); } catch {}
  const s = pre || { universe: 'mega', filters: 'Close > SMA(200)', rankBy: 'momentum6m', topN: 5, weighting: 'equal', rebalance: 'monthly', cashPct: 0 };
  const opts = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${H.esc(t)}</option>`).join('');
  const custom = !meta.universes[s.universe];
  const head = `<div class="pagehead"><h1>Portfolios</h1><p class="mu">Build a portfolio from rules: pick a universe, filter it, rank it, hold the top names with the weighting you choose, and rebalance on a schedule. Backtest it, run it with monthly contributions, or follow one from the community.</p></div>
    ${tabsHtml([['build', 'Build'], ['mine', `My portfolios (${mine.length})`], ['community', 'Community']], tab)}`;
  if (tab === 'mine') { await myBaskets(view, head, mine, accts, meta); return wireTabs(view, 'portfolios'); }
  if (tab === 'community') { await community(view, head); return wireTabs(view, 'portfolios'); }
  view.innerHTML = `${head}
  <form class="card" id="bk">${pre?.name ? `<div class="banner">Loaded "${H.esc(pre.name)}". Backtest it, then save.</div>` : ''}
    <div class="row">
      <label>Universe<select name="universe">${opts(meta.universes, s.universe)}<option value="custom" ${custom ? 'selected' : ''}>My symbols...</option></select></label>
      <label id="bkSyms" ${custom ? '' : 'hidden'} style="flex:2">Symbols<input name="symbols" value="${custom ? H.esc(s.universe) : ''}" placeholder="AAPL, MSFT, GLD, TLT" data-no-tr></label>
    </div>
    <label>Only hold symbols where (every line true)<textarea name="filters" rows="2" data-no-tr>${H.esc(s.filters || '')}</textarea></label>
    <div class="row">
      <label>Rank by<select name="rankBy">${opts(meta.ranks, s.rankBy)}</select></label>
      <label>Hold the top<input name="topN" type="number" min="1" max="30" value="${s.topN}"></label>
      <label>Weighting<select name="weighting">${opts(meta.weights, s.weighting)}</select></label>
      <label>Rebalance<select name="rebalance">${opts(meta.rebalance, s.rebalance)}</select></label>
      <label>Keep in cash %<input name="cashPct" type="number" min="0" max="90" value="${s.cashPct || 0}"></label>
      <label>Years to test<input name="years" type="number" min="2" max="15" value="6"></label>
    </div>
    <label id="bkW" ${s.weighting === 'manual' ? '' : 'hidden'}>Weights (symbol and %, one per line)<textarea name="weightsText" rows="4" data-no-tr>${H.esc(Object.entries(s.weights || {}).map(([k, v]) => `${k} ${+(+v).toFixed(2)}`).join('\n'))}</textarea></label>
    <div class="row"><button id="bkTest">Backtest</button></div><div class="err"></div>
  </form>
  <div id="bkOut"></div>
  <form class="card" id="bkSave"><h2>Save</h2><div class="row"><label>Name<input name="name" value="${H.esc(pre?.name || 'My portfolio')}"></label><label style="flex:2">Description<input name="description" value="${H.esc(pre?.description || '')}"></label></div>
    <label class="chk"><input type="checkbox" name="public"> Share with the community (others see the rules and results, never your money or trades)</label>
    <button>Save portfolio</button><div class="err"></div></form>`;
  wireTabs(view, 'portfolios');
  const f = H.$('#bk', view);
  f.universe.onchange = () => (H.$('#bkSyms', view).hidden = f.universe.value !== 'custom');
  f.weighting.onchange = () => (H.$('#bkW', view).hidden = f.weighting.value !== 'manual');
  const spec = () => { const x = H.form(f); return { ...x, universe: x.universe === 'custom' ? x.symbols : x.universe, weights: parseWeights(x.weightsText) }; };
  H.act(H.$('#bkTest', view), async () => {
    const r = await H.api('/baskets/backtest', { body: spec() }), st = r.stats;
    H.$('#bkOut', view).innerHTML = `<div class="card"><h2>Backtest ${H.esc(r.from)} to ${H.esc(r.to)} ${r.dataSource === 'synthetic' ? '<span class="pill warn">simulated prices</span>' : ''}</h2>
      <div class="stats"><div class="stat"><span>Total return</span><b class="${H.cls(st.totalReturn)}">${pc(st.totalReturn)}</b></div><div class="stat"><span>Per year</span><b class="${H.cls(st.cagr)}">${pc(st.cagr)}</b></div>
        <div class="stat"><span>S&P 500 per year</span><b>${pc(st.spyCagr)}</b></div><div class="stat"><span>Max drawdown</span><b class="neg">-${(+st.maxDrawdown).toFixed(1)}%</b></div>
        <div class="stat"><span>Sharpe</span><b>${st.sharpe ?? '-'}</b></div><div class="stat"><span>Rebalances / turnover</span><b>${st.rebalances} / ${st.avgTurnover}%</b></div></div>
      <canvas class="chart" id="bkCh"></canvas><p class="mu small-print">Colored line: this portfolio, growth of $1. Grey: S&P 500 (SPY). ${r.symbolsUsed} symbols had data. Past results do not predict future returns.</p>
      ${periodHtml(r.curve.map(c => c.eq), { bench: r.curve.map(c => c.spy), dates: r.curve.map(c => c.d), benchName: 'S&P 500' })}
      <h3>If you started today it would hold</h3><div class="tablewrap"><table><tr><th>Symbol</th><th>Weight</th></tr>${Object.entries(r.today).map(([k, w]) => `<tr><td>${H.esc(k)}</td><td>${(w * 100).toFixed(1)}%</td></tr>`).join('') || '<tr><td colspan="2" class="mu">Nothing passes the filters today (all cash)</td></tr>'}</table></div></div>`;
    H.drawChart(H.$('#bkCh', view), r.curve.map(c => c.eq), { base: 1, compare: r.curve.every(c => c.spy != null) ? r.curve.map(c => c.spy) : undefined });
  });
  const sv = H.$('#bkSave', view);
  H.act(H.$('button', sv), async () => { await H.api('/baskets', { body: { ...spec(), ...H.form(sv) } }); location.hash = '#/portfolios?tab=mine'; });
}
async function myBaskets(view, head, list, accts, meta) {
  const st = await H.api('/alpaca/status').catch(() => null);
  const ach = st?.active?.type === 'broker' ? await H.api('/alpaca/broker/ach').catch(() => []) : [];
  view.innerHTML = `${head}${list.map(b => `<div class="card" data-id="${b.id}">
    <div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">${H.esc(b.name)} ${b.deployed ? `<span class="pill ok">running · ${H.esc(b.account)}</span>` : '<span class="pill">not running</span>'} ${b.public ? '<span class="pill">shared</span>' : ''} ${b.source_id ? `<span class="pill">following${b.follow_updates ? ' with updates' : ''}</span>` : ''}</h2>
      <span class="row" style="gap:6px">${b.deployed ? '<button class="small ghost" data-a="rebal">Rebalance now</button><button class="small danger" data-a="stop">Stop</button>' : ''}${b.source_id ? '' : `<button class="small ghost" data-a="share">${b.public ? 'Stop sharing' : 'Share'}</button>`}<button class="small ghost" data-a="del">Delete</button></span></div>
    <p class="mu">${H.esc(meta.universes[b.spec.universe] || b.spec.universe)} · ${H.esc(meta.ranks[b.spec.rankBy])} · top ${b.spec.topN} · ${H.esc(meta.weights[b.spec.weighting])} · ${H.esc(meta.rebalance[b.spec.rebalance])}${b.spec.filters ? ` · <code>${H.esc(b.spec.filters)}</code>` : ''}</p>
    ${b.stats ? `<div class="stats"><div class="stat"><span>Backtest per year</span><b class="${H.cls(b.stats.cagr)}">${pc(b.stats.cagr)}</b></div><div class="stat"><span>Max drawdown</span><b>-${b.stats.maxDrawdown}%</b></div><div class="stat"><span>Sharpe</span><b>${b.stats.sharpe ?? '-'}</b></div>${b.deployed ? `<div class="stat"><span>Invested</span><b>${H.money(b.amount)}</b></div>` : ''}</div>` : ''}
    ${Object.keys(b.holdings).length ? `<p class="mu small-print">Holding: ${Object.entries(b.holdings).map(([k, v]) => `${H.esc(k)} ${(+v).toFixed(3)}`).join(', ')}${b.last_rebalance ? ` · last rebalance ${H.esc(b.last_rebalance)}` : ''}</p>` : ''}
    ${b.deployed ? '' : `<form class="row dep"><label>Account<select name="account">${H.accountOptions(accts, 'paper', H.paid())}</select></label><label>Starting amount ($)<input name="amount" type="number" min="10" value="1000"></label>
      <label>Add every month ($)<input name="contribution" type="number" min="0" value="0"></label><label>On day<input name="contribDay" type="number" min="1" max="28" value="1"></label>
      ${ach.length ? `<label>Pull from bank (ACH)<select name="achRelationship"><option value="">No, use account cash</option>${ach.map(a => `<option value="${H.esc(a.id)}">${H.esc(a.nickname || a.bank_account_type || 'Bank')} ${H.esc(a.bank_account_number ? '••' + String(a.bank_account_number).slice(-4) : '')}</option>`).join('')}</select></label>` : ''}
      <button data-a="deploy">Start</button></form>`}<div class="err"></div><div class="out mu"></div></div>`).join('') || `<div class="card mu">No portfolios yet. Build one, or follow one from the community.</div>`}
    <p class="mu small-print">Portfolios rebalance after 10:00 New York time on trading days. Monthly contributions buy on their day; with a linked bank on an Alpaca brokerage account the money is pulled by ACH first (deposits take 1 to 3 business days to settle).</p>`;
  H.$$('[data-a]', view).forEach(b => (b.onclick = async e => {
    e.preventDefault();
    const card = b.closest('[data-id]'), id = card.dataset.id, bk = list.find(x => x.id == id), err = H.$('.err', card), a = b.dataset.a;
    err.textContent = ''; b.disabled = true;
    try {
      if (a === 'del') { if (!confirm('Delete this portfolio? Positions already bought stay in the account.')) return; await H.api('/baskets/' + id, { method: 'DELETE' }); }
      else if (a === 'stop') await H.api(`/baskets/${id}/deploy`, { body: { on: false } });
      else if (a === 'deploy') { const f = H.form(H.$('form.dep', card)); if (f.account !== 'paper' && !confirm('This portfolio will place real orders on that account. Continue?')) return; await H.api(`/baskets/${id}/deploy`, { body: f }); }
      else if (a === 'share') await H.api('/baskets/' + id, { method: 'PUT', body: { ...bk.spec, name: bk.name, description: bk.description, public: !bk.public } });
      else if (a === 'rebal') { const r = await H.api(`/baskets/${id}/rebalance`, { body: {} }); H.$('.out', card).textContent = r.log.join('; ') || 'Already on target.'; return; }
      H.render();
    } catch (x) { err.textContent = x.message; } finally { b.disabled = false; }
  }));
}
async function community(view, head) {
  const list = await H.api('/baskets/community');
  view.innerHTML = `${head}<div class="cards">${list.map(b => `<div class="card" data-id="${b.id}"><h2>${H.esc(b.name)}</h2><p class="mu">${H.esc(b.description || '')}</p>
    <div class="stats"><div class="stat"><span>Backtest per year</span><b class="${H.cls(b.stats?.cagr)}">${pc(b.stats?.cagr)}</b></div><div class="stat"><span>Max drawdown</span><b>${b.stats ? '-' + b.stats.maxDrawdown + '%' : '-'}</b></div><div class="stat"><span>Followers</span><b>${b.followers}</b></div></div>
    <p class="mu small-print">By ${H.esc(b.creator)}${b.creatorEmail ? ` <span data-no-tr dir="ltr">· ${H.esc(b.creatorEmail)}</span>` : ''} · top ${b.spec.topN} by ${H.esc(b.spec.rankBy)} · rebalanced ${H.esc(b.spec.rebalance)}</p>
    <label class="chk"><input type="checkbox" checked> Keep receiving the creator's rule changes</label><button class="small">Follow</button><div class="err"></div></div>`).join('') || '<div class="card mu">Nobody has shared a portfolio yet. Share yours from My portfolios.</div>'}</div>
    <p class="mu small-print">Community portfolios are shared by other members and are not recommendations. Following copies the rules; you choose whether and where to run them.</p>`;
  H.$$('[data-id] button', view).forEach(b => H.act(b, async () => { const c = b.closest('[data-id]'); await H.api(`/baskets/${c.dataset.id}/follow`, { body: { followUpdates: H.$('input', c).checked } }); location.hash = '#/portfolios?tab=mine'; }));
}

// ---------- signal fleet ----------
async function fleet(view) {
  const [d, accts] = await Promise.all([H.api('/fleet'), H.accounts()]);
  const pend = d.inbox.filter(p => p.status === 'pending' && !p.expired);
  const hookUrl = p => location.origin + p;
  view.innerHTML = `<div class="pagehead"><h1>Signal fleet</h1><p class="mu">Send buy and sell signals to every account that follows you, from here or from TradingView and other tools by webhook. Follow a channel to mirror its signals into one or many of your accounts, automatically or after you approve each one.</p></div>
  ${pend.length ? `<div class="card"><h2>Waiting for your approval (${pend.length})</h2><div class="tablewrap"><table><tr><th>Channel</th><th>Signal</th><th>Account</th><th>Sent</th><th></th></tr>
    ${pend.map(p => `<tr data-p="${p.id}"><td>${H.esc(p.channel)}</td><td><b>${p.side.toUpperCase()}</b> ${H.esc(p.symbol)}${p.price ? ' @ ' + H.money(p.price) : ''}${p.note ? `<div class="mu small-print">${H.esc(p.note)}</div>` : ''}</td><td>${H.esc(p.account)}</td><td>${ago(p.signal_at)}</td>
      <td class="nowrap"><button class="small" data-ok="1">Approve</button> <button class="small ghost" data-ok="0">Decline</button></td></tr>`).join('')}</table></div><p class="mu small-print">Signals expire 30 minutes after they are sent.</p><div class="err" id="inErr"></div></div>` : ''}
  <div class="grid">
  <div class="card"><h2>My channels</h2>
    ${d.channels.map(c => `<div class="chan" data-c="${c.id}"><div class="row" style="justify-content:space-between;align-items:center"><b>${H.esc(c.name)}</b><span class="mu">${c.followers} following${c.public ? '' : ' · private'}</span></div>
      <form class="row sig"><label>Symbol<input name="symbol" placeholder="AAPL" data-no-tr></label><label>Side<select name="side"><option value="buy">Buy</option><option value="sell">Sell</option></select></label><label>Sell %<input name="sizePct" type="number" min="1" max="100" placeholder="100"></label><label style="flex:2">Note<input name="note"></label><button>Send signal</button></form>
      <div class="row" style="gap:6px"><button class="small ghost" data-c-act="token">New webhook link</button><button class="small ghost" data-c-act="del">Delete</button></div><div class="err"></div><div class="hook"></div></div>`).join('') || '<p class="mu">You have no channel yet.</p>'}
    <form class="row" id="newChan"><label>Name<input name="name" value="My signals"></label><label style="flex:2">Description<input name="description"></label><label class="chk"><input type="checkbox" name="public" checked> Public</label><button>Create channel</button></form><div class="err"></div><div id="newHook"></div>
  </div>
  <div class="card"><h2>Following</h2><div class="tablewrap"><table><tr><th>Channel</th><th>Account</th><th>Size</th><th>Mode</th><th></th></tr>
    ${d.subscriptions.filter(s => s.active).map(s => `<tr><td>${H.esc(s.channel)}</td><td>${H.esc(s.account)}</td><td>${s.sizing === 'pct' ? s.amount + '% of cash' : H.money(s.amount)}</td><td>${s.mode === 'auto' ? 'automatic' : 'I approve each'}</td><td><button class="small ghost" data-unsub="${s.id}">Stop</button></td></tr>`).join('') || '<tr><td colspan="5" class="mu">Not following any channel</td></tr>'}</table></div>
    <h3 style="margin-top:16px">Recent results</h3><div class="tablewrap"><table><tr><th>When</th><th>Signal</th><th>Result</th></tr>${d.inbox.filter(p => p.status !== 'pending' || p.expired).slice(0, 15).map(p => `<tr><td>${ago(p.signal_at)}</td><td>${p.side} ${H.esc(p.symbol)} · ${H.esc(p.account)}</td><td>${H.esc(p.result || (p.expired ? 'expired' : p.status))}</td></tr>`).join('') || '<tr><td colspan="3" class="mu">Nothing yet</td></tr>'}</table></div></div>
  </div>
  <div class="card"><h2>Public channels</h2><div class="tablewrap"><table><tr><th>Channel</th><th>By</th><th>Followers</th><th>Signals</th><th></th></tr>
    ${d.public.map(c => `<tr data-pub="${c.id}"><td><b>${H.esc(c.name)}</b><div class="mu small-print">${H.esc(c.description || '')}</div></td><td>${H.esc(c.creator)}${c.creatorEmail ? ` <span data-no-tr dir="ltr">· ${H.esc(c.creatorEmail)}</span>` : ''}</td><td>${c.followers}</td><td>${c.signals}</td><td><button class="small">Follow</button></td></tr>`).join('') || '<tr><td colspan="5" class="mu">No public channels yet</td></tr>'}</table></div>
    <form class="card sub" id="subForm" hidden><h2>Follow <span id="subName"></span></h2>
      <div class="mu small-print">Mirror into these accounts:</div><div class="chips">${accts.filter(a => a.connected).map(a => `<label class="chk"><input type="checkbox" name="acc" value="${a.id}" ${a.id === 'paper' ? 'checked' : ''}>${H.esc(H.acctLabel(a))}${accountPlanSuffix(a.id, H.paid())}</label>`).join('')}</div>
      <div class="row"><label>Size each buy by<select name="sizing"><option value="fixed">Fixed dollars</option><option value="pct">% of account cash</option></select></label><label>Amount<input name="amount" type="number" value="100" min="1"></label>
        <label>Mode<select name="mode"><option value="review">I approve each signal</option><option value="auto">Trade automatically</option></select></label></div>
      <button>Follow</button><div class="err"></div></form>
    <p class="mu small-print">Signals come from other members, not from Brightolio, and are not advice. Your risk limits and kill switch apply to every mirrored order.</p></div>`;
  H.$$('[data-p] button', view).forEach(b => (b.onclick = async () => { try { await H.api('/fleet/inbox/' + b.closest('tr').dataset.p, { body: { approve: b.dataset.ok === '1' } }); H.render(); } catch (e) { H.$('#inErr', view).textContent = e.message; } }));
  H.$$('[data-c]', view).forEach(c => {
    const id = c.dataset.c, err = H.$('.err', c);
    H.act(H.$('form.sig button', c), async () => { const r = await H.api(`/fleet/channels/${id}/signals`, { body: H.form(H.$('form.sig', c)) }); return `Sent to ${r.delivered} follower accounts`; }, err);
    H.$$('[data-c-act]', c).forEach(b => (b.onclick = async () => {
      try {
        if (b.dataset.cAct === 'del') { if (!confirm('Delete this channel? Followers stop receiving signals.')) return; await H.api('/fleet/channels/' + id, { method: 'DELETE' }); return H.render(); }
        if (!confirm('The old webhook link stops working. Continue?')) return;
        const r = await H.api(`/fleet/channels/${id}/token`, { body: {} }); showHook(H.$('.hook', c), hookUrl(r.webhookPath));
      } catch (e) { err.textContent = e.message; }
    }));
  });
  const nc = H.$('#newChan', view);
  H.act(H.$('button', nc), async () => { const r = await H.api('/fleet/channels', { body: H.form(nc) }); try { sessionStorage.setItem('qp_hook', r.webhookPath); } catch {} H.render(); });
  // A new channel's webhook link is shown once, right after it is created.
  let fresh = null; try { fresh = sessionStorage.getItem('qp_hook'); sessionStorage.removeItem('qp_hook'); } catch {}
  if (fresh) showHook(H.$('#newHook', view), hookUrl(fresh));
  H.$$('[data-unsub]', view).forEach(b => (b.onclick = async () => { await H.api('/fleet/subscriptions/' + b.dataset.unsub, { method: 'DELETE' }); H.render(); }));
  const sf = H.$('#subForm', view); let subId = null;
  H.$$('[data-pub] button', view).forEach(b => (b.onclick = () => { const tr = b.closest('tr'); subId = tr.dataset.pub; H.$('#subName', view).textContent = H.$('b', tr).textContent; sf.hidden = false; sf.scrollIntoView({ behavior: 'smooth', block: 'center' }); }));
  H.act(H.$('button', sf), async () => {
    const f = H.form(sf), acc = H.$$('[name=acc]:checked', sf).map(i => i.value);
    if (f.mode === 'auto' && acc.some(a => a !== 'paper') && !confirm('Signals from this channel will place real orders automatically. Continue?')) return;
    await H.api(`/fleet/channels/${subId}/subscribe`, { body: { accounts: acc, sizing: f.sizing, amount: f.amount, mode: f.mode } }); later(500); return 'Following';
  });
}
function showHook(box, url) {
  box.innerHTML = `<div class="banner"><b>Webhook link (shown once, keep it secret):</b><div class="refbox"><input readonly value="${H.esc(url)}" data-no-tr></div>
  <p class="mu small-print">POST JSON like <code>{"symbol":"AAPL","side":"buy"}</code> to this link, e.g. from a TradingView alert, to send a signal to every follower.</p></div>`;
  const input = box.querySelector('input');
  input.addEventListener('click', () => input.select());
}

// ---------- marketplace ----------
// One section for everything members share: an overview, Top traders (copy trading, its own page
// in social.js), AI bots (from the AI bots page), strategies, portfolios and signal channels.
// Each part has its own menu entry; the tabs on top (H.marketTabs) move between them.
const MK_KINDS = { dca: 'Dollar-cost averaging', grid: 'Grid', scalp: 'Scalping', rule: 'Plain-English rules' };
async function marketplace(view, q, fixed) {
  const tab = fixed || ({ strategies: 'strategies', portfolios: 'portfolios', channels: 'channels', ai: 'ai' })[q.get('tab')] || 'home';
  const key = { home: 'marketplace', ai: 'aimarket', strategies: 'sharedstrategies', portfolios: 'sharedportfolios', channels: 'signalchannels' }[tab];
  const [d, ai, top] = await Promise.all([
    H.api('/market'),
    tab === 'home' || tab === 'ai' ? H.api('/aibots/market').catch(() => ({ items: [], canCopy: false })) : null,
    tab === 'home' ? H.api('/profiles/top?period=m3').catch(() => ({ traders: [] })) : null,
  ]);
  const stat = (k, v, c) => `<div class="stat"><span>${k}</span><b class="${c || ''}">${v}</b></div>`;
  const by = (name, email) => `By ${H.esc(name)}${email ? ` <span data-no-tr dir="ltr">· ${H.esc(email)}</span>` : ''}`;
  const empty = t => `<div class="card mu">${t}</div>`;
  const body = {
    home: () => {
      const hub = (href, title, count, unit, desc, list, cta) => `<div class="card"><div class="row" style="justify-content:space-between;align-items:baseline"><h2 style="margin:0">${title}</h2><span class="mk-count">${count}</span></div>
        <p class="mu" style="margin:4px 0 0">${desc}</p>
        <ul class="mk-top">${list.length ? list.slice(0, 3).map(([n, v]) => `<li><span>${n}</span><span class="mu">${v}</span></li>`).join('') : `<li class="mu">No ${unit} shared yet</li>`}</ul>
        <a href="${href}"><button type="button" class="ghost small">${cta} →</button></a></div>`;
      return `<div class="mk-hub">
        ${hub('#/traders', 'Top traders', top.traders.length, 'traders', 'Members ranked by return (percentages only). Copy a portfolio or follow its trades.', top.traders.map(t => [`<a href="#/traders?h=${encodeURIComponent(t.handle)}">${H.esc(t.name)}</a>`, `${pc(t.perf?.m3?.ret)} (3 months)`]), 'See the ranking')}
        ${hub('#/aimarket', 'AI bots', ai.items.length, 'bots', 'DCA, grid, scalping and plain-English bots members shared. A copy starts paused on practice money.', ai.items.map(x => [H.esc(x.name), `${x.copies} cop${x.copies === 1 ? 'y' : 'ies'}`]), 'Browse AI bots')}
        ${hub('#/sharedstrategies', 'Strategies', d.strategies.length, 'strategies', 'Entry and exit rules with their backtest. Copy one to your strategies and run it as a bot.', d.strategies.map(s => [H.esc(s.name), s.stats ? `${pc(s.stats.ret)} backtest` : `${s.copies} copies`]), 'Browse strategies')}
        ${hub('#/sharedportfolios', 'Portfolios', d.baskets.length, 'portfolios', 'Ready-made baskets of stocks and funds, with their backtest. Follow one to get its changes.', d.baskets.map(b => [H.esc(b.name), `${b.followers} follower${b.followers === 1 ? '' : 's'}`]), 'Browse portfolios')}
        ${hub('#/signalchannels', 'Signal channels', d.channels.length, 'channels', 'Trade alerts from other members, mirrored to your accounts automatically or after your review.', d.channels.map(c => [H.esc(c.name), `${c.followers} follower${c.followers === 1 ? '' : 's'}`]), 'Browse channels')}
        <div class="card"><h2 style="margin:0">Share your own</h2><p class="mu" style="margin:4px 0 0">Only percentages and rules are shared, never your name, email, amounts or account.</p>
          <ul class="mk-top"><li><a href="#/traders">Show my profile in Top traders</a></li><li><a href="#/aibots?tab=mine">Share an AI bot</a></li><li><a href="#/portfolios?tab=mine">Publish a portfolio</a></li><li><a href="#/fleet">Open a signal channel</a></li></ul></div>
      </div>`;
    },
    ai: () => `<div class="card"><h2>AI strategy marketplace</h2><p class="mu" style="margin-top:0">Bots other traders shared: their rules and settings, never their accounts or money. A copy starts paused on your practice account, so you can backtest it first. To share yours, open <a href="#/aibots?tab=mine">AI bots → My bots</a>.</p>
      <div class="tablewrap"><table><tr><th>Bot</th><th>By</th><th class="num">Copies</th><th></th></tr>${ai.items.map(x => `<tr><td><b>${H.esc(x.name)}</b><div class="mu">${H.esc(MK_KINDS[x.kind] || x.kind)} · <span data-no-tr>${H.esc(x.symbol)}</span>${x.config?.summary ? ' · ' + H.esc(x.config.summary) : ''}</div>${x.description ? `<div>${H.esc(x.description)}</div>` : ''}</td><td>${H.esc(x.author)}</td><td class="num">${x.copies}</td><td><button class="small" data-copy="${x.id}" ${ai.canCopy && !x.mine ? '' : 'disabled'} ${ai.canCopy ? '' : 'title="Pro"'}>${x.mine ? 'Yours' : 'Copy'}</button></td></tr>`).join('') || '<tr><td colspan="4" class="mu">Nothing shared yet. Share one of your bots from AI bots → My bots.</td></tr>'}</table></div>${ai.canCopy ? '' : '<p class="banner">Copying bots from the marketplace is part of Pro. <a href="#/funding">See plans</a></p>'}</div>`,
    strategies: () => `<div class="cards">${d.strategies.map(s => `<div class="card" data-s="${s.id}"><h2>${H.esc(s.name)} <span class="pill">${H.esc(s.symbol)}</span></h2><p class="mu">${H.esc(s.description || '')}</p>
      <div class="kv"><span>Enter when</span><span><code>${H.esc(s.entry)}</code></span><span>Exit when</span><span><code>${H.esc(s.exit)}</code></span></div>
      ${s.stats ? `<div class="stats">${stat('Backtest return', pc(s.stats.ret), H.cls(s.stats.ret))}${stat('Buy & hold', pc(s.stats.bh))}${stat('Max drawdown', '-' + (+s.stats.dd).toFixed(1) + '%')}${stat('Sharpe', (+s.stats.sharpe).toFixed(2))}</div><p class="mu small-print">Backtest ${H.esc(s.stats.from)} to ${H.esc(s.stats.to)}${s.stats.dataSource === 'synthetic' ? ' on simulated prices' : ''}. Past results do not promise future results.</p>` : ''}
      <p class="mu small-print">${by(s.creator, s.creatorEmail)} · copied ${s.copies} times</p><button class="small">Copy to my strategies</button><div class="err"></div></div>`).join('') || empty('No shared strategies yet.')}</div>`,
    portfolios: () => `<div class="cards">${d.baskets.map(b => `<div class="card"><h2>${H.esc(b.name)}</h2><p class="mu">${H.esc(b.description || '')}</p><div class="stats">${stat('Backtest per year', pc(b.stats?.cagr), H.cls(b.stats?.cagr))}${stat('Followers', b.followers)}</div><p class="mu small-print">${by(b.creator, b.creatorEmail)}</p><a href="#/portfolios?tab=community"><button type="button" class="small ghost">Follow in Portfolios</button></a></div>`).join('') || empty('No shared portfolios yet.')}</div>`,
    channels: () => `<div class="cards">${d.channels.map(c => `<div class="card"><h2>${H.esc(c.name)}</h2><p class="mu">${H.esc(c.description || '')}</p><div class="stats">${stat('Followers', c.followers)}${stat('Signals sent', c.signals)}</div><p class="mu small-print">${by(c.creator, c.creatorEmail)}</p><a href="#/fleet"><button type="button" class="small ghost">Subscribe in Signal fleet</button></a></div>`).join('') || empty('No public signal channels yet.')}</div>`,
  };
  const intro = { home: 'Everything members share in one place: top traders to copy, AI bots, strategies, portfolios and signal channels. Copy one, test it on practice money, and decide for yourself.', ai: 'AI bots other members built and shared.', strategies: 'Trading strategies other members shared, with their backtest.', portfolios: 'Baskets of stocks and funds other members shared.', channels: 'Trade alerts other members send, mirrored to your accounts.' }[tab];
  view.innerHTML = `<div class="pagehead"><h1>Marketplace</h1><p class="mu">${intro} Nothing here is a recommendation.</p></div>
    ${H.marketTabs(key)}${body[tab]()}`;
  H.$$('[data-s] button', view).forEach(b => H.act(b, async () => { await H.api(`/market/strategies/${b.closest('[data-s]').dataset.s}/copy`, { body: {} }); return 'Copied. Find it on the Bots page.'; }));
  H.$$('[data-copy]', view).forEach(b => H.act(b, async () => { await H.api(`/aibots/market/${b.dataset.copy}/copy`, { body: {} }); location.hash = '#/aibots?tab=mine'; return 'Copied'; }));
}
export { wireTabs };
