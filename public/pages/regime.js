// Market regime and volatility (#/regime, REGIME-01): the market's trend and volatility
// phase (compression or expansion), sector breadth, a risk-on / risk-off read, and for any symbol its
// regime, when it last changed and its support and resistance levels. Built on the server from
// daily prices (src/market/regime.js); analytics, not predictions.
let H;
export function registerRegime(routes, helpers) { H = helpers; Object.assign(routes, { regime }); }

const n = (v, d = 2) => (v == null || !isFinite(v) ? '-' : (+v).toLocaleString('en-US', { maximumFractionDigits: d }));
const pct = (v, d = 1) => (v == null ? '-' : `${v > 0 ? '+' : ''}${(+v).toFixed(d)}%`);
const TONE = { uptrend: 'pos', downtrend: 'neg', sideways: '', unknown: '' };
const PHASE = { compression: ['Compression', 'warn', 'A narrow range: often comes before a bigger move, in either direction'], expansion: ['Expansion', 'neg', 'Wide and widening swings: bigger moves, more risk'], normal: ['Normal', '', 'Swings in their usual range'], unknown: ['-', '', ''] };
const RISK = { 'risk-on': ['Risk-on', 'pos'], 'risk-off': ['Risk-off', 'neg'], mixed: ['Mixed', 'warn'], unknown: ['Unknown', ''] };
export const phasePill = p => { const [t, c, why] = PHASE[p] || PHASE.unknown; return `<span class="pill ${c}" title="${H ? H.esc(why) : why}">${t}</span>`; };

function rowHtml(r) {
  if (!r.enough) return `<tr><td data-no-tr><b>${H.esc(r.symbol)}</b>${r.name ? `<div class="mu small-print">${H.esc(r.name)}</div>` : ''}</td><td colspan="5" class="mu">${H.esc(r.label === 'No market data' ? 'No market prices right now' : 'Not enough price history')}</td></tr>`;
  return `<tr><td data-no-tr><a href="#/regime?symbol=${encodeURIComponent(r.symbol)}"><b>${H.esc(r.symbol)}</b></a>${r.name ? `<div class="mu small-print">${H.esc(r.name)}</div>` : ''}</td>
    <td><span class="${TONE[r.trend]}">${H.esc(r.label)}</span>${r.since ? `<div class="mu small-print">since ${H.esc(r.since)}</div>` : ''}</td>
    <td>${phasePill(r.phase)}</td><td class="num">${n(r.realizedVol, 1)}%<div class="mu small-print">${r.realizedVolRank != null ? `higher than ${r.realizedVolRank}% of the year` : ''}</div></td>
    <td class="num">${pct(r.drawdown)}</td><td class="num">${r.sma50 ? pct((r.price / r.sma50 - 1) * 100) : '-'}</td></tr>`;
}
const levelsHtml = (L, price) => {
  const li = (x, kind) => `<li><b>${n(x.price)}</b> <span class="mu">${pct(x.distPct)} · held ${x.touches} times</span></li>`;
  return `<div class="grid2 rglevels"><div><h3>Resistance above</h3>${L.resistance.length ? `<ul class="plain">${L.resistance.map(x => li(x)).join('')}</ul>` : '<p class="mu">None in the past year: price is near its highs.</p>'}</div>
    <div><h3>Support below</h3>${L.support.length ? `<ul class="plain">${L.support.map(x => li(x)).join('')}</ul>` : '<p class="mu">None in the past year: price is near its lows.</p>'}</div></div>
    <p class="mu small-print">Levels where the price turned at least twice in the past year (swing highs and lows within 1.5% of each other). Price is ${n(price)}. Levels can break; they are not stops or targets on their own.</p>`;
};

async function regime(view, q) {
  const sym = String(q.get('symbol') || '').trim().toUpperCase();
  view.innerHTML = `<div class="pagehead"><h1>Market regime</h1><p class="mu" style="margin:4px 0 0">Is the market trending or stuck, calm or volatile? The trend, the volatility phase and sector breadth, from daily prices, and support and resistance for any symbol.</p></div>
    <form class="card row" id="rgf" style="align-items:flex-end"><label style="flex:1">Symbol<input name="s" value="${H.esc(sym)}" placeholder="Any stock or ETF, e.g. AAPL" data-no-tr autocomplete="off" dir="ltr"></label><button>Check</button></form>
    <div id="rgSym"></div><div id="rgMkt"><div class="card"><div class="skel"><div class="h1"></div><div></div><div class="box"></div></div></div></div>`;
  H.$('#rgf', view).onsubmit = e => { e.preventDefault(); const s = H.$('[name=s]', view).value.trim().toUpperCase(); location.hash = '#/regime' + (s ? '?symbol=' + encodeURIComponent(s) : ''); };
  if (sym) H.api('/regime/' + encodeURIComponent(sym)).then(r => {
    const out = H.$('#rgSym', view); if (!out) return;
    out.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0" data-no-tr>${H.esc(sym)}: <span class="${TONE[r.trend]}">${H.esc(r.label)}</span></h2>${phasePill(r.phase)}</div>
      <p>${H.esc(r.explain)}${r.since ? ` It became a ${H.esc(r.label.toLowerCase())} on ${H.esc(r.since)}${r.from ? ` (before: ${H.esc(r.from.toLowerCase())})` : ''}.` : ''}</p>
      <div class="stats"><div class="stat"><span>Price</span><b>${n(r.price)}</b></div><div class="stat"><span>vs 50-day average</span><b>${r.sma50 ? pct((r.price / r.sma50 - 1) * 100) : '-'}</b></div><div class="stat"><span>vs 200-day average</span><b>${r.sma200 ? pct((r.price / r.sma200 - 1) * 100) : '-'}</b></div>
        <div class="stat"><span>Realized volatility (20 days)</span><b>${n(r.realizedVol, 1)}%</b><small class="mu">${r.realizedVolRank != null ? `higher than ${r.realizedVolRank}% of the year` : ''}</small></div><div class="stat"><span>From the 1-year high</span><b>${pct(r.drawdown)}</b></div></div>
      ${levelsHtml(r.levels, r.price)}
      <p class="mu small-print"><a href="#/chart?symbol=${encodeURIComponent(sym)}">Open the chart →</a> · <a href="#/analyze?symbol=${encodeURIComponent(sym)}">Stock page →</a></p>${H.evidenceHtml ? H.evidenceHtml(r.evidence) : ''}</div>`;
  }).catch(e => { const out = H.$('#rgSym', view); if (out) out.innerHTML = `<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; });
  let d;
  try { d = await H.api('/regime'); } catch (e) { H.$('#rgMkt', view).innerHTML = `<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; return; }
  const out = H.$('#rgMkt', view); if (!out) return;
  const [rt, rc] = RISK[d.market.risk] || RISK.unknown, spy = d.rows.find(r => r.symbol === 'SPY');
  const idx = d.rows.filter(r => !r.name), sec = d.rows.filter(r => r.name).sort((a, b) => (b.sma50 && a.sma50 ? (b.price / b.sma50) - (a.price / a.sma50) : 0));
  const head = '<tr><th>Symbol</th><th>Regime</th><th>Volatility phase</th><th class="num">Realized vol.</th><th class="num">From 1-yr high</th><th class="num">vs 50-day</th></tr>';
  out.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">The market now</h2><span class="pill ${rc}">${rt}</span></div>
      <p>${H.esc(d.market.words)}${spy?.enough ? ` The S&amp;P 500 (SPY) is in a <b>${H.esc(spy.label.toLowerCase())}</b>${spy.since ? ` since ${H.esc(spy.since)}` : ''}.` : ''}</p>
      <div class="stats"><div class="stat"><span>Sector breadth</span><b>${d.market.breadth == null ? '-' : d.market.breadth + '%'}</b><small class="mu">${d.market.sectorsAbove} of ${d.market.sectors} sectors above their 50-day average</small></div>
        <div class="stat"><span>SPY volatility phase</span><b>${spy?.enough ? phasePill(spy.phase) : '-'}</b></div><div class="stat"><span>SPY realized volatility</span><b>${spy?.enough ? n(spy.realizedVol, 1) + '%' : '-'}</b></div></div></div>
    <div class="card tablewrap"><h2>Indexes, bonds and gold</h2><table>${head}${idx.map(rowHtml).join('')}</table></div>
    <div class="card tablewrap"><h2>Sectors, strongest first</h2><table>${head}${sec.map(rowHtml).join('')}</table></div>
    <p class="mu small-print">${H.esc(d.note)} Compression means the 20-day price range is in its narrowest fifth of the past year; expansion, in its widest fifth and widening.</p>${H.evidenceHtml ? H.evidenceHtml(d.evidence) : ''}`;
}
