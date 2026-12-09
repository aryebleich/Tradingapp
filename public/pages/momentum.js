// Momentum ranking (#/momentum, MOMO-01): a list ranked by 12-1 month return, 3-month return and
// distance from the 52-week high, and an optional managed plan that holds the top N on the practice
// account with a stop and a target set in advance (src/market/momentum.js).
let H;
export function registerMomentum(routes, helpers) { H = helpers; Object.assign(routes, { momentum }); }

const pct = (v, d = 1) => (v == null ? '-' : `${v > 0 ? '+' : ''}${(+v).toFixed(d)}%`);
const money = v => (v == null ? '-' : '$' + (+v).toLocaleString('en-US', { maximumFractionDigits: 2 }));
const cls = v => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
const WHY = { stop: 'Stop', target: 'Target', rank: 'Left the top list', you: 'Sold by you' };

async function momentum(view, q) {
  const uni = q.get('list') || 'mega';
  view.innerHTML = `<div class="pagehead"><h1>Momentum ranking</h1><p class="mu" style="margin:4px 0 0">What has been rising most steadily, ranked. Optionally, hold the top names on your practice account with a stop and a target set in advance.</p></div>
    <div id="moPlan"></div><div id="moList"><div class="card"><div class="skel"><div class="h1"></div><div></div><div class="box"></div></div></div></div>`;
  plan(view, uni);
  let d;
  try { d = await H.api('/momentum?universe=' + encodeURIComponent(uni)); } catch (e) { H.$('#moList', view).innerHTML = `<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; return; }
  const out = H.$('#moList', view); if (!out) return;
  const ranked = d.rows.filter(r => r.rank != null), none = d.rows.filter(r => r.rank == null);
  out.innerHTML = `<div class="card tablewrap"><div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h2 style="margin:0">Ranking</h2>
      <div class="seg" role="tablist">${d.lists.map(l => `<a class="${l.id === d.universe ? 'on' : ''}" href="#/momentum?list=${l.id}" role="tab" aria-selected="${l.id === d.universe}">${H.esc(l.name)}</a>`).join('')}</div></div>
    ${ranked.length ? `<table><tr><th>#</th><th>Symbol</th><th class="num">Score</th><th class="num">12 months (skip last)</th><th class="num">3 months</th><th class="num">From 52-week high</th><th>Trend</th><th class="num">Volatility</th></tr>
      ${ranked.map(r => `<tr><td>${r.rank}</td><td data-no-tr><a href="#/analyze?symbol=${encodeURIComponent(r.symbol)}"><b>${H.esc(r.symbol)}</b></a></td><td class="num"><b>${r.score}</b></td>
        <td class="num ${cls(r.r12_1)}">${pct(r.r12_1)}</td><td class="num ${cls(r.r3)}">${pct(r.r3)}</td><td class="num">${pct(r.offHigh)}</td>
        <td>${r.uptrend ? '<span class="pill pos">Uptrend</span>' : '<span class="pill" title="Not above its 200-day average: never bought by the plan">No uptrend</span>'}</td><td class="num">${r.vol == null ? '-' : r.vol.toFixed(0) + '%'}</td></tr>`).join('')}</table>`
      : '<p class="mu">No market prices right now, so nothing is ranked. Sample prices are never ranked.</p>'}
    ${none.length && ranked.length ? `<p class="mu small-print">Not ranked: ${none.map(r => `${H.esc(r.symbol)} (${H.esc(r.why || '')})`).join(', ')}.</p>` : ''}
    <p class="mu small-print">Score 0 to 100: 40% the 12-month return without the last month, 30% the 3-month return, 30% how close the price is to its 52-week high, each compared with the rest of the list. Volatility is the yearly figure from the last 3 months of daily moves.</p></div>
    <p class="mu small-print">${H.esc(d.note)}</p>${H.evidenceHtml ? H.evidenceHtml(d.evidence) : ''}`;
}

async function plan(view, uni) {
  const box = H.$('#moPlan', view);
  let d; try { d = await H.api('/momentum/plan'); } catch (e) { box.innerHTML = `<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; return; }
  const p = d.plan, open = d.trades.filter(t => t.status === 'open'), done = d.trades.filter(t => t.status === 'closed').slice(0, 10);
  const opt = (v, list) => list.map(([k, t]) => `<option value="${k}" ${String(k) === String(v) ? 'selected' : ''}>${H.esc(t)}</option>`).join('');
  box.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Managed practice positions</h2><span class="pill ${p.enabled ? 'pos' : ''}">${p.enabled ? 'On' : 'Off'}</span></div>
    <p class="mu">Holds the top names from the list on your <b>practice account</b> (never real money). Each position has a stop that follows the highest price since you bought, and a target. A position is sold at the stop, at the target, or when it leaves the top ${p.topN * 2} or its uptrend. Checked every 5 minutes while the market is open.</p>
    ${d.paid ? '' : '<p class="mu small-print">The ranking is free. Managed positions are part of the paid plans.</p>'}
    <form id="moForm" class="grid2" style="gap:10px">
      <label>List<select name="universe">${opt(p.universe || uni, [['mega', 'US mega caps'], ['nasdaq', 'Nasdaq-100 leaders'], ['dow30', 'Dow 30'], ['etfs', 'Major ETFs']])}</select></label>
      <label>Hold the top<select name="topN">${opt(p.topN, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => [n, n + (n === 1 ? ' name' : ' names')]))}</select></label>
      <label>Dollars per position<input name="perUsd" type="number" min="100" max="50000" step="50" value="${p.perUsd}"></label>
      <label>Stop (% below the highest price)<input name="stopPct" type="number" min="2" max="30" step="0.5" value="${p.stopPct}"></label>
      <label>Target (% above the buy price)<input name="targetPct" type="number" min="5" max="100" step="1" value="${p.targetPct}"></label>
      <label class="row" style="align-items:center;gap:8px"><input type="checkbox" name="enabled" ${p.enabled ? 'checked' : ''} ${d.paid ? '' : 'disabled'}> Manage positions for me</label>
      <div><button>Save</button> <span id="moMsg" class="mu small-print" role="status"></span></div></form>
    ${open.length ? `<h3>Open (${open.length})</h3><div class="tablewrap"><table><tr><th>Symbol</th><th class="num">Shares</th><th class="num">Bought at</th><th class="num">Stop</th><th class="num">Target</th><th></th></tr>
      ${open.map(t => `<tr><td data-no-tr><b>${H.esc(t.symbol)}</b></td><td class="num">${t.qty}</td><td class="num">${money(t.entry)}</td><td class="num">${money(t.stop)}</td><td class="num">${money(t.target)}</td><td><button class="ghost sm" data-close="${t.id}">Sell now</button></td></tr>`).join('')}</table></div>` : ''}
    ${done.length ? `<h3>Recently sold</h3><div class="tablewrap"><table><tr><th>Symbol</th><th class="num">Bought</th><th class="num">Sold</th><th class="num">Result</th><th>Why</th></tr>
      ${done.map(t => { const r = t.exit_price && t.entry ? (t.exit_price / t.entry - 1) * 100 : null; return `<tr><td data-no-tr>${H.esc(t.symbol)}</td><td class="num">${money(t.entry)}</td><td class="num">${money(t.exit_price)}</td><td class="num ${cls(r)}">${pct(r)}</td><td>${H.esc(WHY[t.note] || t.note || '')}</td></tr>`; }).join('')}</table></div>` : ''}
  </div>`;
  H.$('#moForm', view).onsubmit = async e => {
    e.preventDefault();
    const f = e.target, msg = H.$('#moMsg', view);
    const body = { universe: f.universe.value, topN: +f.topN.value, perUsd: +f.perUsd.value, stopPct: +f.stopPct.value, targetPct: +f.targetPct.value, enabled: f.enabled.checked };
    try { await H.api('/momentum/plan', { body }); msg.textContent = 'Saved.'; plan(view, uni); } catch (err) { msg.textContent = err.message; }
  };
  for (const b of H.$$('[data-close]', box)) b.onclick = async () => {
    if (!confirm('Sell this practice position now?')) return;
    b.disabled = true;
    try { await H.api(`/momentum/trades/${b.dataset.close}/close`, { body: {} }); plan(view, uni); } catch (err) { b.disabled = false; alert(err.message); }
  };
}
