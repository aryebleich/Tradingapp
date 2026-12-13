// Leveraged ETF Opening Momentum Breakout (LEV-01): overview, today (live decisions and the kill switch),
// backtest on 1-minute bars, settings, live and journal. Paper by default. The engine is levorb-core.js,
// the runner src/trading/levorb.js. Leveraged and inverse ETFs always carry their risk note here.
import * as L from '../levorb-core.js';

let H;
export function registerLevorb(routes, helpers) { H = helpers; routes.levorb = page; }

const TABS = [['overview', 'Overview'], ['today', 'Today'], ['test', 'Backtest'], ['settings', 'Settings'], ['live', 'Live'], ['journal', 'Journal']];
const num = (x, d = 2) => (x == null || !Number.isFinite(+x) ? '-' : (+x).toFixed(d));
const pct = (x, d = 1) => (x == null || !Number.isFinite(+x) ? '-' : `${(+x).toFixed(d)}%`);
const sgn = x => (x > 0 ? 'pos' : x < 0 ? 'neg' : '');
const t2 = m => L.hhmm(m);
let poll = null;

// The rules in plain words, from the member's settings.
export function rulesText(c) {
  const T = c.t;
  return [
    `At ${t2(T.premarket)}: skip the day on ${Object.entries(c.eventRule).filter(([, v]) => v === 'skip').map(([k]) => k).join(', ') || 'no'} days; half size on ${Object.entries(c.eventRule).filter(([, v]) => v === 'half').map(([k]) => k).join(', ') || 'no'} days and when the VIX closed above ${c.vixHalf}. Rank the ${c.universe.length} index funds by |gap from the prior close| × pre-market volume against its ${c.avgDays}-day average; keep the top ${c.topN}. A gap up picks the 3x bull fund, a gap down the 3x bear fund.`,
    `At ${t2(T.select)}: score = RVOL (the first 15 minutes' volume against its ${c.avgDays}-day average) × |gap%| × 1 when the price is above VWAP and the 15-minute bar closed green (else 0). RVOL below ${c.rvolMin} scores 0. Trade only the best one; no score, no trade.`,
    `${t2(T.entryStart)} to ${t2(T.entryEnd)}: buy when a 5-minute bar closes above the opening-range high (${t2(T.open)}-${t2(T.select)}) on ${c.barVolMult}× the day's average 5-minute volume and above VWAP. A limit ${c.limitSlipPct}% above the signal, never a market order, cancelled after ${c.cancelAfterMin} minutes. ${c.maxReentries} re-entr${c.maxReentries === 1 ? 'y' : 'ies'} at most, none after ${t2(T.noNewAfter)}.`,
    `Stop at the middle of the opening range, or its low when that is within ${c.stopNearPct}% of the entry. Shares = equity × ${c.riskPct}% ÷ (entry − stop), at most ${c.cashCapPct}% of cash${c.margin ? ' (margin on)' : ', no margin'}.`,
    `The stop goes to the broker right after the fill. At +${c.beAtR}R it moves to breakeven; at +${c.scaleAtR}R ${Math.round(c.scaleFrac * 100)}% is sold; after +${c.beAtR}R a 5-minute close below the higher of the ${c.emaLen}-period EMA and VWAP sells the rest.`,
    `At ${t2(T.flatten)} every order is cancelled and everything is sold; at ${t2(T.verifyFlat)} it checks it is flat and alerts you if not. Never overnight. Half-days are no-trade days.`,
    `Stop for the day at −${c.dailyLossPct}% or after ${c.maxConsecLosses} losses in a row. A ${c.ddHalvePct}% drawdown from the peak halves the risk; ${c.ddDisablePct}% switches live back to paper.`,
  ];
}

async function page(view, q) {
  if (poll) { clearTimeout(poll); poll = null; }
  const tab = TABS.some(t => t[0] === q.get('tab')) ? q.get('tab') : 'overview';
  let d; try { d = await H.api('/levorb'); } catch (e) { view.innerHTML = `<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; return; }
  const c = d.config, st = d.stats, live = c.mode === 'live' && c.liveConfirmed;
  view.innerHTML = `<div class="mb-head"><div><p class="mb-eyebrow">Strategy · intraday · long only · 3x ETFs</p><h1>Leveraged ETF opening breakout</h1>
      <p class="mu" style="margin:4px 0 0">One trade a day at most, on the index fund that gapped hardest, sold by 3:00 pm.</p></div>
      <div class="mb-badges">${live ? `<span class="pill warn" title="Real money">Live on ${H.esc(c.account)}</span>` : '<span class="pill">Paper</span>'}${c.enabled ? '<span class="pill ok">Running</span>' : '<span class="pill">Off</span>'}</div></div>
    <div class="card lev-risk" role="note"><b>High risk.</b> ${H.esc(d.riskNote)}</div>
    <div class="mb-kpis">
      <div class="stat"><span>Trades</span><b>${st.trades}</b></div>
      <div class="stat"><span>Win rate</span><b>${st.trades ? pct(st.winRate) : '-'}</b></div>
      <div class="stat"><span>Expectancy</span><b class="${sgn(st.expectancyR)}">${st.trades ? num(st.expectancyR) + ' R' : '-'}</b></div>
      <div class="stat"><span>P&amp;L</span><b class="${sgn(st.pnl)}">${st.trades ? H.money(st.pnl) : '-'}</b></div></div>
    <nav class="chips mb-tabs" aria-label="Leveraged ETF breakout">${TABS.map(([k, t]) => `<a href="#/levorb?tab=${k}" class="${k === tab ? 'on' : ''}"${k === tab ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
    <div id="levBody"></div>
    <p class="mu small-print mb-note">${H.esc(d.note)}</p>`;
  const body = H.$('#levBody', view);
  await ({ overview, today, test, settings, live: liveTab, journal }[tab])(body, d);
}

function overview(el, d) {
  const c = d.config;
  el.innerHTML = `<div class="grid mb-grid"><div class="card"><h2>The rules now</h2><ol class="mb-rules">${rulesText(c).map(t => `<li>${H.esc(t)}</li>`).join('')}</ol>
      <a href="#/levorb?tab=settings"><button type="button" class="small ghost">Change the settings</button></a></div>
    <div class="card"><h2>The funds</h2><p class="mu small-print">Each index with its 3x bull and 3x bear fund. Only buys: a gap down buys the bear fund.</p>
      <div class="tablewrap"><table class="mb-table"><thead><tr><th>Index</th><th>Bull (3x)</th><th>Bear (−3x)</th></tr></thead><tbody>${c.universe.map(p => `<tr><td>${H.esc(p.u)}</td><td>${H.esc(p.bull)}</td><td>${H.esc(p.bear)}</td></tr>`).join('')}</tbody></table></div>
      <h2 style="margin-top:16px">Before you turn it on</h2>
      <ol class="mb-rules"><li>Run the backtest (2 years of 1-minute bars) and read the losing months, not only the total.</li><li>Turn it on in Settings: it trades your paper account every minute from 9:15.</li><li>Live on an Alpaca account only after weeks of paper that look like the backtest.</li></ol></div></div>`;
}

const phaseText = { wait: 'Waiting for 9:15', ranked: 'Ranked; waiting for the opening 15 minutes', selected: 'Watching for the breakout', done: 'Done for the day' };
function today(el, d) {
  const T = d.today, S = T.state, c = d.config;
  const row = (k, v) => `<li><span>${k}</span><b>${v}</b></li>`;
  el.innerHTML = `<div class="grid mb-grid"><div class="card"><h2>${H.esc(T.day)}</h2>
      ${!T.tradingDay ? '<p class="mu">Markets are closed today.</p>' : T.halfDay ? '<p class="mu">Half-day session: no trading today.</p>' : !S ? `<p class="mu">${c.enabled ? `Starts at ${t2(c.t.premarket)} New York time.` : 'Off. Turn it on in Settings to run it on paper.'}</p>` : `
      <ul class="mb-crit">${row('Status', H.esc(S.halted ? `Stopped: ${S.halted}` : phaseText[S.phase] || S.phase))}${row('Account', H.esc(T.account === 'paper' ? 'Paper' : T.account))}${row('Size', S.mult < 1 ? `×${S.mult} (half size)` : 'Full')}
      ${S.sel ? row('Fund', `${H.esc(S.sel.etf)} · score ${num(S.sel.score)} · RVOL ${num(S.sel.rvol15)}`) : ''}${S.or ? row('Opening range', `${num(S.or.l)} to ${num(S.or.h)}`) : ''}
      ${S.pos ? row('Position', `${S.pos.qty} ${H.esc(S.pos.symbol)} at ${num(S.pos.entry)}, stop ${num(S.pos.stop)}${S.pos.be ? ' (breakeven)' : ''}`) : ''}${S.pending ? row('Order', `Buy ${S.pending.qty} ${H.esc(S.pending.symbol)} limit ${num(S.pending.limit)}`) : ''}
      ${S.trades.map(t => row(`Exit (${H.esc(t.reason)})`, `<span class="${sgn(t.pnl)}">${num(t.R)} R · ${H.money(t.pnl)}</span>`)).join('')}</ul>`}
      <div class="lev-kill"><button type="button" class="danger" id="levKill">Kill switch</button><span class="mu small-print">Cancels every order, sells the position at market and turns the strategy off.</span></div>
      <p class="small-print" id="levKillMsg" role="status"></p></div>
    <div class="card"><h2>Candidates</h2>${S?.cands?.length ? `<div class="tablewrap"><table class="mb-table"><thead><tr><th>Index</th><th>Gap</th><th>Volume</th><th>Fund</th>${S.scored ? '<th>RVOL15</th><th>Score</th>' : ''}</tr></thead><tbody>${S.cands.map(x => { const s = S.scored?.find(y => y.etf === x.etf); return `<tr${S.sel?.etf === x.etf ? ' class="mb-hit"' : ''}><td>${H.esc(x.u)}</td><td class="${sgn(x.gapPct)}">${pct(x.gapPct, 2)}</td><td>${num(x.volRatio)}×</td><td>${H.esc(x.etf)}</td>${S.scored ? `<td>${num(s?.rvol15)}</td><td title="${H.esc(s?.why || '')}">${num(s?.score)}</td>` : ''}</tr>`; }).join('')}</tbody></table></div>` : '<p class="mu">Listed at 9:15.</p>'}
      <h2 style="margin-top:16px">Decisions</h2>${S?.log?.length ? `<ul class="lev-log">${S.log.slice().reverse().map(l => `<li class="k-${H.esc(l.kind)}"><time>${t2(l.m)}</time><span>${H.esc(l.msg)}</span></li>`).join('')}</ul>` : '<p class="mu">Each decision appears here with its reason.</p>'}</div></div>`;
  H.$('#levKill', el).onclick = async () => {
    if (!confirm('Use the kill switch? Every order is cancelled, the position is sold at market and the strategy is turned off.')) return;
    const m = H.$('#levKillMsg', el);
    try { const r = await H.api('/levorb/kill', { body: {} }); m.className = 'ok small-print'; m.textContent = r.flat ? 'Done: flat and off.' : 'Sell sent; check Positions.'; setTimeout(() => H.render(), 900); }
    catch (e) { m.className = 'err small-print'; m.textContent = e.message; }
  };
  if (T.tradingDay && S && S.phase !== 'done') poll = setTimeout(() => { if (location.hash.startsWith('#/levorb') && /tab=today/.test(location.hash)) H.render(); }, 30000);
}

// A small equity curve, drawn as SVG.
function curve(points, start) {
  if (points.length < 2) return '';
  const ys = [start, ...points.map(p => p.equity)], lo = Math.min(...ys), hi = Math.max(...ys), w = 600, h = 140;
  const xy = ys.map((y, i) => `${(i / (ys.length - 1) * w).toFixed(1)},${(h - (hi > lo ? (y - lo) / (hi - lo) : 0.5) * (h - 8) - 4).toFixed(1)}`).join(' ');
  return `<svg class="lev-curve" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Equity curve from ${H.money(start)} to ${H.money(ys.at(-1))}"><polyline points="${xy}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
async function test(el, d) {
  el.innerHTML = `<div class="card"><h2>Backtest</h2><p class="mu small-print">The same rules on 1-minute bars, with ${d.config.slipPct}% slippage a side and your commission. Hypothetical: it does not promise future results, and fills in real markets can be worse, mostly on fast opens.</p>
    <div class="mb-scanctl"><label class="mb-f">Years<select id="levYears">${[2, 3, 4, 5].map(y => `<option>${y}</option>`).join('')}</select></label><label class="mb-f">Start equity<input id="levEq" type="number" min="1000" step="1000" value="${d.startEquity}"></label><button type="button" id="levRun">Run backtest</button></div>
    <p class="small-print" id="levBtMsg" role="status"></p></div><div id="levBtOut"></div>`;
  const msg = H.$('#levBtMsg', el), out = H.$('#levBtOut', el);
  const show = async () => {
    const r = await H.api('/levorb/backtest');
    if (r.running) { msg.className = 'mu small-print'; msg.textContent = `${r.progress.step}: ${r.progress.done} of ${r.progress.of}…`; poll = setTimeout(() => { if (location.hash.includes('tab=test')) show().catch(() => {}); }, 2000); }
    else if (r.error) { msg.className = 'err small-print'; msg.textContent = r.error; }
    if (r.result) out.innerHTML = results(r.result);
  };
  H.$('#levRun', el).onclick = async () => {
    try { await H.api('/levorb/backtest', { body: { years: +H.$('#levYears', el).value, startEquity: +H.$('#levEq', el).value } }); await show(); }
    catch (e) { msg.className = 'err small-print'; msg.textContent = e.message; }
  };
  await show().catch(e => { msg.className = 'err small-print'; msg.textContent = e.message; });
}
function results(r) {
  const s = r.stats, tbl = (rows, k) => `<div class="tablewrap"><table class="mb-table"><thead><tr><th>${k}</th><th>Trades</th><th>Win rate</th><th>Expectancy</th><th>P&amp;L</th></tr></thead><tbody>${rows.map(x => `<tr><td>${H.esc(x.key)}</td><td>${x.trades}</td><td>${pct(x.winRate)}</td><td class="${sgn(x.expectancyR)}">${num(x.expectancyR)} R</td><td class="${sgn(x.pnl)}">${H.money(x.pnl)}</td></tr>`).join('')}</tbody></table></div>`;
  const noTrade = r.journal.filter(j => !j.trades).length;
  return `<div class="card"><h2>${H.esc(r.from)} to ${H.esc(r.to)}</h2><p class="mu small-print">${r.days} trading days, ${noTrade} without a trade. Run ${new Date(r.at).toLocaleString()}.${r.vixDays < r.days ? ` The VIX was not available for ${r.days - r.vixDays} days (half size on those).` : ''}</p>
    <div class="mb-kpis"><div class="stat"><span>Trades</span><b>${s.trades}</b></div><div class="stat"><span>Win rate</span><b>${pct(s.winRate)}</b></div><div class="stat"><span>Average win</span><b>${num(s.avgWinR)} R</b></div><div class="stat"><span>Average loss</span><b>${num(s.avgLossR)} R</b></div>
      <div class="stat"><span>Expectancy</span><b class="${sgn(s.expectancyR)}">${num(s.expectancyR, 3)} R</b></div><div class="stat"><span>Profit factor</span><b>${s.profitFactor == null ? '-' : num(s.profitFactor)}</b></div><div class="stat"><span>Max drawdown</span><b>${pct(s.maxDrawdownPct)}</b></div><div class="stat"><span>P&amp;L</span><b class="${sgn(s.pnl)}">${H.money(s.pnl)}</b></div></div>
    ${curve(s.curve, r.startEquity)}</div>
    <div class="grid mb-grid"><div class="card"><h2>By fund</h2>${tbl(r.byEtf, 'Fund')}</div><div class="card"><h2>By month</h2>${tbl(r.byMonth, 'Month')}</div></div>
    <div class="card"><h2>Trades</h2><div class="tablewrap"><table class="mb-table"><thead><tr><th>Day</th><th>Fund</th><th>Entry</th><th>Stop</th><th>Exit</th><th>Why</th><th>R</th><th>P&amp;L</th></tr></thead><tbody>${r.trades.slice(-100).reverse().map(t => `<tr><td>${H.esc(t.day)}</td><td>${H.esc(t.symbol)}</td><td>${num(t.entry)}</td><td>${num(t.stop)}</td><td>${num(t.exit)}</td><td>${H.esc(t.reason)}</td><td class="${sgn(t.R)}">${num(t.R)}</td><td class="${sgn(t.pnl)}">${H.money(t.pnl)}</td></tr>`).join('')}</tbody></table></div></div>`;
}

// The settings, grouped. Times are New York exchange times.
const GROUPS = [
  ['Times (New York)', [['t.premarket', 'Pre-market check', 'time'], ['t.select', 'Pick the fund', 'time'], ['t.entryEnd', 'First entry by', 'time'], ['t.noNewAfter', 'No new entries after', 'time'], ['t.flatten', 'Flatten everything', 'time'], ['t.verifyFlat', 'Check flat', 'time']]],
  ['Selection', [['topN', 'Candidates kept', 1], ['avgDays', 'Average over days', 1], ['rvolMin', 'Minimum RVOL15', 0.1]]],
  ['Entry', [['barVolMult', '5-min volume × average', 0.1], ['limitSlipPct', 'Limit above signal %', 0.01], ['cancelAfterMin', 'Cancel unfilled after (min)', 1], ['maxReentries', 'Re-entries', 1]]],
  ['Stop and size', [['stopNearPct', 'Use the OR low within %', 0.1], ['riskPct', 'Risk per trade %', 0.05], ['cashCapPct', 'At most % of cash', 1], ['margin', 'Use margin', 'bool']]],
  ['Management', [['beAtR', 'Breakeven at R', 0.25], ['scaleAtR', 'Sell part at R', 0.25], ['scaleFrac', 'Part sold (0-0.9)', 0.05], ['emaLen', 'Trailing EMA length', 1]]],
  ['Circuit breakers', [['dailyLossPct', 'Stop the day at −%', 0.1], ['maxConsecLosses', 'Losses in a row', 1], ['ddHalvePct', 'Halve risk at drawdown %', 1], ['ddDisablePct', 'Live off at drawdown %', 1]]],
  ['Market filters', [['vixHalf', 'Half size above VIX', 1], ['vixUnknown', 'VIX not available', ['half', 'full']], ['eventRule.FOMC', 'FOMC days', ['skip', 'half', 'full']], ['eventRule.CPI', 'CPI days', ['skip', 'half', 'full']], ['eventRule.NFP', 'Jobs report days', ['skip', 'half', 'full']], ['autoEvents', 'Built-in FOMC and jobs-report days', 'bool']]],
  ['Backtest costs', [['commissionPerShare', 'Commission per share $', 0.001], ['commissionMin', 'Minimum commission $', 0.01], ['slipPct', 'Slippage per side %', 0.01], ['startEquity', 'Start equity $', 1000]]],
];
const getK = (o, k) => k.split('.').reduce((a, x) => a?.[x], o);
function settings(el, d) {
  const c = d.config, val = k => (k === 'autoEvents' ? d.autoEvents : k === 'startEquity' ? d.startEquity : getK(c, k));
  const field = ([k, lab, kind]) => {
    const v = val(k), id = `lev_${k.replace('.', '_')}`;
    if (kind === 'bool') return `<label class="mb-f mb-bool"><input type="checkbox" name="${k}" id="${id}"${v ? ' checked' : ''}><span>${H.esc(lab)}</span></label>`;
    if (kind === 'time') return `<label class="mb-f" for="${id}"><span>${H.esc(lab)}</span><input type="time" name="${k}" id="${id}" value="${t2(v)}"></label>`;
    if (Array.isArray(kind)) return `<label class="mb-f" for="${id}"><span>${H.esc(lab)}</span><select name="${k}" id="${id}">${kind.map(o => `<option${o === v ? ' selected' : ''}>${o}</option>`).join('')}</select></label>`;
    return `<label class="mb-f" for="${id}"><span>${H.esc(lab)}</span><input type="number" step="${kind}" name="${k}" id="${id}" value="${+v}"></label>`;
  };
  el.innerHTML = `<form id="levSet" class="mb-set" novalidate>
    <div class="card"><label class="mb-f mb-bool"><input type="checkbox" name="enabled"${c.enabled ? ' checked' : ''}><span>Run it every trading day (${c.mode === 'live' && c.liveConfirmed ? `live on ${H.esc(c.account)}` : 'paper account'})</span></label>
      <p class="mu small-print">Every value is a starting point to test, not a recommendation. Live has its own tab.</p></div>
    <div class="mb-groups">${GROUPS.map(([g, fs], i) => `<details class="card mb-group"${i < 4 ? ' open' : ''}><summary><h2>${H.esc(g)}</h2></summary><div class="mb-fields">${fs.map(field).join('')}</div></details>`).join('')}
      <details class="card mb-group"><summary><h2>Event days</h2></summary><p class="mu small-print">One per line: date and type (FOMC, CPI or NFP), for example <code>2026-12-10 CPI</code>. CPI dates are not built in.</p>
        <textarea name="events" rows="6" spellcheck="false">${H.esc(c.events.map(e => `${e.date} ${e.type}`).join('\n'))}</textarea></details></div>
    <div class="mb-save"><span class="mu small-print" id="levSetMsg" role="status"></span><button type="button" class="ghost" id="levDefaults">Defaults</button><button>Save settings</button></div></form>`;
  const f = H.$('#levSet', el), msg = H.$('#levSetMsg', el);
  f.oninput = () => { msg.className = 'mu small-print'; msg.textContent = 'Unsaved changes'; };
  const read = () => {
    const v = { t: {}, eventRule: {} };
    for (const i of f.elements) {
      if (!i.name || i.name === 'events') continue;
      const x = i.type === 'checkbox' ? i.checked : i.type === 'time' ? i.value : i.tagName === 'SELECT' ? i.value : +i.value;
      if (i.name.includes('.')) { const [a, b] = i.name.split('.'); v[a][b] = x; } else v[i.name] = x;
    }
    v.events = f.elements.events.value.split('\n').map(l => l.trim().split(/\s+/)).filter(p => p[0]).map(([date, type]) => ({ date, type: String(type || '').toUpperCase() }));
    return v;
  };
  H.$('#levDefaults', el).onclick = () => {
    const D = d.defaults;
    for (const [, fs] of GROUPS) for (const [k, , kind] of fs) { const i = f.elements[k]; if (!i) continue; const v = k === 'autoEvents' ? true : k === 'startEquity' ? 100000 : getK(D, k); if (kind === 'bool') i.checked = !!v; else if (kind === 'time') i.value = t2(v); else i.value = v; }
    msg.textContent = 'Defaults filled in; press Save to keep them.';
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const v = read();
    if (v.enabled && !c.enabled && !confirm('Turn it on? From 9:15 New York time on each trading day it decides and places orders on your paper account (or live, if you turned that on).')) return;
    try { await H.api('/levorb/config', { method: 'PUT', body: { config: v } }); msg.className = 'ok small-print'; msg.textContent = 'Saved.'; setTimeout(() => H.render(), 600); }
    catch (x) { msg.className = 'err small-print'; msg.textContent = x.message; }
  };
}

async function liveTab(el, d) {
  const L2 = d.live, on = L2.mode === 'live' && L2.confirmed;
  const accts = (await H.accounts().catch(() => [])).filter(a => /^alpaca/.test(a.id) && a.connected);
  el.innerHTML = `<div class="grid mb-grid"><div class="card"><h2>Live</h2>
      ${on ? `<p>Live is <b>on</b> for <b>${H.esc(L2.account)}</b>. A trading day that has not started yet runs there; today's day keeps the account it started on.</p><button type="button" class="ghost" id="levLiveOff">Back to paper</button>`
    : `<ul class="mb-livechecks"><li class="${L2.gate ? 'mb-ck-ok' : ''}">${L2.gate ? '✓ Real-money strategies are turned on for the site' : '· Real-money strategies are turned off for the site (the site owner turns them on in Admin)'}</li>
        <li class="${accts.length ? 'mb-ck-ok' : ''}">${accts.length ? '✓' : '·'} A connected Alpaca account (it needs a stop order at the broker)</li>
        <li>· ${L2.cost} credits for each live day that opens a trade (exits are free)</li></ul>
      ${accts.length && L2.gate ? `<form id="levLiveForm" class="mb-liveform"><label class="mb-f">Account<select name="account">${accts.map(a => `<option value="${H.esc(a.id)}">${H.esc(a.name)}${a.live ? ' (real money)' : " (the broker's paper)"}</option>`).join('')}</select></label>
        <label class="mb-f mb-bool"><input type="checkbox" name="understood"><span>I understand this trades 3x leveraged and inverse ETFs with real money, that I can lose more in a day than a normal fund would, and that a stop can fill far below its price.</span></label>
        <button>Turn on live</button></form>` : ''}`}
      <p class="small-print" id="levLiveMsg" role="status"></p></div>
    <div class="card"><h2>What stays on</h2><ul class="mb-rules"><li>Paper is the default. Live needs this switch, your password and the site's switch.</li><li>The protective stop sits at the broker, so it works even if this site is down.</li><li>The kill switch on the Today tab cancels, sells and turns it off.</li><li>A ${d.config.ddDisablePct}% drawdown from the peak switches live back to paper and alerts you.</li></ul></div></div>`;
  const msg = t => { const m = H.$('#levLiveMsg', el); m.className = 'err small-print'; m.textContent = t; };
  const f = H.$('#levLiveForm', el);
  if (f) f.onsubmit = async e => {
    e.preventDefault();
    if (!f.understood.checked) return msg('Tick the box to confirm you understand the risk.');
    const c = await H.secureConfirm({ title: 'Trade the leveraged ETF breakout with real money?', okText: 'Turn on live', html: `<p>It will buy and sell 3x ETFs on <b>${H.esc(f.account.value)}</b> from the next trading day, costing ${L2.cost} credits on each day it opens a trade.</p>` });
    if (!c) return;
    try { await H.api('/levorb/live/on', { body: { account: f.account.value, understood: true, password: c.password, confirm: c.confirm } }); H.render(); } catch (err) { msg(err.message); }
  };
  const off = H.$('#levLiveOff', el);
  if (off) off.onclick = async () => { try { await H.api('/levorb/live/off', { body: {} }); H.render(); } catch (err) { msg(err.message); } };
}

function journal(el, d) {
  const s = d.stats;
  el.innerHTML = `<div class="card"><h2>Journal</h2><p class="mu small-print">One row per trade, and one per day without a trade with the reason. ${s.trades ? `Profit factor ${s.profitFactor == null ? '-' : num(s.profitFactor)}, average win ${num(s.avgWinR)} R, average loss ${num(s.avgLossR)} R, max drawdown ${pct(s.maxDrawdownPct)}.` : ''}</p>
    ${d.journal.length ? `<div class="tablewrap"><table class="mb-table"><thead><tr><th>Day</th><th>Account</th><th>Fund</th><th>RVOL15</th><th>Score</th><th>Entry</th><th>Stop</th><th>Exit</th><th>Why</th><th>R</th><th>P&amp;L</th></tr></thead><tbody>${d.journal.map(j => `<tr><td>${H.esc(j.day)}</td><td>${H.esc(j.account)}</td><td>${H.esc(j.etf || '-')}</td><td>${num(j.rvol15)}</td><td>${num(j.score)}</td><td>${num(j.entry)}</td><td>${num(j.stop)}</td><td>${num(j.exit)}</td><td>${H.esc(j.exit_reason || j.why || '')}</td><td class="${sgn(j.r)}">${num(j.r)}</td><td class="${sgn(j.pnl)}">${j.pnl == null ? '-' : H.money(j.pnl)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mu">Nothing yet.</p>'}</div>`;
}
