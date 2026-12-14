// Leveraged ETF Opening Momentum Breakout (LEV-01): overview, today (live decisions and the kill switch),
// backtest on 1-minute bars, settings, live and journal. Paper by default. The engine is levorb-core.js,
// the runner src/trading/levorb.js. Leveraged and inverse ETFs always carry their risk note here.
import * as L from '../levorb-core.js';

let H;
export function registerLevorb(routes, helpers) { H = helpers; routes.levorb = page; }

const TABS = [['overview', 'Overview'], ['scan', 'Scanner'], ['today', 'Today'], ['test', 'Backtest'], ['settings', 'Settings'], ['live', 'Live'], ['journal', 'Journal']];
const num = (x, d = 2) => (x == null || !Number.isFinite(+x) ? '-' : (+x).toFixed(d));
const pct = (x, d = 1) => (x == null || !Number.isFinite(+x) ? '-' : `${(+x).toFixed(d)}%`);
const sgn = x => (x > 0 ? 'pos' : x < 0 ? 'neg' : '');
const t2 = m => L.hhmm(m);
const accName = id => (id === 'alpaca' ? 'Alpaca' : /^alpaca/.test(id || '') ? `Alpaca · ${id.slice(7) || id}` : id);
let poll = null;

// The rules in plain words, from the member's settings.
export function rulesText(c) {
  const T = c.t;
  return [
    `At ${t2(T.premarket)}: skip the day on ${Object.entries(c.eventRule).filter(([, v]) => v === 'skip').map(([k]) => k).join(', ') || 'no'} days; half size on ${Object.entries(c.eventRule).filter(([, v]) => v === 'half').map(([k]) => k).join(', ') || 'no'} days and when the VIX closed above ${c.vixHalf}. Rank the ${c.universe.length} index funds by |gap from the prior close| × pre-market volume against its ${c.avgDays}-day average; keep the top ${c.topN}. A gap up picks the 3x bull fund, a gap down the 3x bear fund.`,
    `At ${t2(T.select)}: score = RVOL (the first 15 minutes' volume against its ${c.avgDays}-day average) × |gap%| × 1 when the price is above VWAP and the 15-minute bar closed green (else 0). RVOL below ${c.rvolMin} scores 0. Trade only the best one; no score, no trade.`,
    ...(c.allocMode === 'daily' ? [`Daily allocation is on: every trading day ${c.allocPct}% of yesterday's ending equity goes into the day's pick at ${t2(T.entryStart)}, right after the opening range, even with no breakout. When no fund passes the ${t2(T.select)} check, the strongest move is taken. FOMC days invest at half size instead of skipping. A limit ${c.limitSlipPct}% above the price, tried again until ${t2(T.entryEnd)} if unfilled; one buy a day. Gains and losses compound from day to day. The stop, the management and the ${t2(T.flatten)} flatten below still apply.`] : []),
    `${t2(T.entryStart)} to ${t2(T.entryEnd)}: ${c.allocMode === 'daily' ? '(risk mode only) ' : ''}buy when a 5-minute bar closes above the opening-range high (${t2(T.open)}-${t2(T.select)}) on ${c.barVolMult}× the day's average 5-minute volume and above VWAP. A limit ${c.limitSlipPct}% above the signal, never a market order, cancelled after ${c.cancelAfterMin} minutes. ${c.maxReentries} re-entr${c.maxReentries === 1 ? 'y' : 'ies'} at most, none after ${t2(T.noNewAfter)}.`,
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
      <div class="mb-badges">${live ? `<span class="pill warn" title="Real money">Live on ${H.esc(accName(c.account))}</span>` : '<span class="pill">Paper</span>'}${c.enabled ? '<span class="pill ok">Running</span>' : '<span class="pill">Off</span>'}</div></div>
    ${live ? `<div class="lev-livebar" role="status"><span class="lev-dot" aria-hidden="true"></span><span><b>Live</b> · real money on ${H.esc(accName(c.account))} · ${d.live.scalePct}% of the paper risk${d.live.capUsd ? ` · at most ${H.money(d.live.capUsd)} a position` : ''}</span><button type="button" class="small danger" id="levBarKill">Kill switch</button></div>` : ''}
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
  const bk = H.$('#levBarKill', view); if (bk) bk.onclick = () => killSwitch(H.$('#levBody', view));
  await ({ overview, scan, today, test, settings, live: liveTab, journal }[tab])(body, d);
}

function overview(el, d) {
  const c = d.config;
  el.innerHTML = `<div class="grid mb-grid"><div class="card"><h2>The rules now</h2><ol class="mb-rules">${rulesText(c).map(t => `<li>${H.esc(t)}</li>`).join('')}</ol>
      <a href="#/levorb?tab=settings"><button type="button" class="small ghost">Change the settings</button></a></div>
    <div class="card"><h2>The funds</h2><p class="mu small-print">${c.universeSet === 'all' ? `All ${c.universe.length} pairs` : 'The nine core pairs'} (Settings → Selection): each underlying with its bull and bear fund. Only buys: a gap down buys the bear fund. Ranked by ${c.rankBy === 'volume' ? 'the highest pre-market dollar volume' : 'gap × pre-market volume'}.</p>
      <div class="tablewrap"><table class="mb-table"><thead><tr><th>Underlying</th><th>Bull</th><th>Bear</th><th>Leverage</th></tr></thead><tbody>${c.universe.map(p => `<tr><td>${H.esc(p.u)}</td><td>${H.esc(p.bull)}</td><td>${H.esc(p.bear)}</td><td>${p.lev || 3}x</td></tr>`).join('')}</tbody></table></div>
      <h2 style="margin-top:16px">Before you turn it on</h2>
      <ol class="mb-rules"><li>Run the backtest (2 years of 1-minute bars) and read the losing months, not only the total.</li><li>Turn it on in Settings: it trades your paper account every minute from 9:15.</li><li>Live on an Alpaca account only after weeks of paper that look like the backtest.</li></ol></div></div>`;
}

async function killSwitch(el) {
  if (!confirm('Use the kill switch? Every order is cancelled, the position is sold at market and the strategy is turned off (live goes back to paper).')) return;
  const m = H.$('#levKillMsg', el) || H.$('#levScanMsg', el) || H.$('#levLiveMsg', el);
  const say = (cls, t) => { if (m) { m.className = cls + ' small-print'; m.textContent = t; } else alert(t); };
  try { const r = await H.api('/levorb/kill', { body: {} }); say('ok', r.flat ? 'Done: flat and off.' : 'Sell sent; check Positions.'); setTimeout(() => H.render(), 900); }
  catch (e) { say('err', e.message); }
}

// ---------- the scanner ----------
// The day as a line from 9:00 to 15:15 with the rule times and a marker for now.
function timeline(s) {
  const T = s.times, a = 540, b = 915, at = m => `${Math.max(0, Math.min(100, (m - a) / (b - a) * 100)).toFixed(2)}%`;
  const marks = [[T.premarket, 'Rank'], [T.select, 'Pick'], [T.entryEnd, 'First entry by'], [T.noNewAfter, 'Last entry'], [T.flatten, 'Flat']];
  const win = `left:${at(T.entryStart)};width:calc(${at(T.noNewAfter)} - ${at(T.entryStart)})`;
  return `<div class="lev-tl" aria-label="Today's schedule, New York time"><div class="lev-tl-bar"><span class="lev-tl-win" style="${win}"></span>${s.today && s.nowM >= a && s.nowM <= b ? `<span class="lev-tl-now" style="left:${at(s.nowM)}" title="Now ${t2(s.nowM)}"></span>` : ''}</div>
    <ol class="lev-tl-marks">${marks.map(([m, l]) => `<li style="left:${at(m)}"><b>${t2(m)}</b><span>${l}</span></li>`).join('')}</ol></div>`;
}
const BUYON = 'qp_lev_buyon';
async function scan(el, d) {
  const accts = (await H.accounts().catch(() => [])).filter(a => a.id === 'paper' || (/^alpaca/.test(a.id) && a.connected));
  if (!accts.some(a => a.id === 'paper')) accts.unshift({ id: 'paper', name: 'Paper account' });
  let acc = 'paper'; try { const v = localStorage.getItem(BUYON); if (accts.some(a => a.id === v)) acc = v; } catch { /* private mode */ }
  el.innerHTML = `<div class="card lev-scanhead"><div class="lev-scanctl"><label class="mb-f">Buy on<select id="levBuyOn">${accts.map(a => `<option value="${H.esc(a.id)}"${a.id === acc ? ' selected' : ''}>${H.esc(a.name)}${a.id === 'paper' ? '' : a.live ? ' · real money' : " · broker's paper"}</option>`).join('')}</select></label>
      <button type="button" class="ghost" id="levScanGo">Refresh</button><span class="mu small-print" id="levScanAt"></span></div><div id="levTl"></div></div>
    <p class="small-print" id="levScanMsg" role="status"></p><div id="levScanOut"><p class="mu">Checking the rules…</p></div>
    <div class="card" id="levAll"><div class="lev-scanctl"><h2>All leveraged ETFs</h2><label class="mb-f">Sort by<select id="levAllSort"><option value="volume">Highest volume</option><option value="dollar">Highest dollar volume</option><option value="rvol">Volume vs yesterday</option><option value="change">Biggest move</option></select></label></div>
      <p class="mu small-print">Every leveraged and inverse fund the app knows, with today's volume. Leveraged funds reset daily: over several days they can lose money even when the index ends higher. High risk; never a safe holding.</p><div id="levAllOut"><p class="mu">Loading…</p></div></div>`;
  const out = H.$('#levScanOut', el), msg = H.$('#levScanMsg', el), sel = H.$('#levBuyOn', el);
  const say = (cls, t) => { msg.className = cls + ' small-print'; msg.textContent = t; };
  const load = async () => {
    if (poll) { clearTimeout(poll); poll = null; }
    let s; try { s = await H.api('/levorb/scan?account=' + encodeURIComponent(sel.value)); } catch (e) { out.innerHTML = `<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; return; }
    H.$('#levTl', el).innerHTML = timeline(s);
    H.$('#levScanAt', el).textContent = s.open ? `Updated ${new Date().toLocaleTimeString()} · every 30 s` : '';
    out.innerHTML = scanView(s, sel.value !== 'paper' && accts.find(a => a.id === sel.value));
    out.querySelectorAll('[data-buy]').forEach(b => { b.onclick = () => buy(b.dataset.buy, s, accts.find(a => a.id === sel.value)); });
    if (s.open) poll = setTimeout(() => { if (/tab=scan/.test(location.hash)) load(); }, 30000);
  };
  const buy = async (etf, s, a) => {
    const c = s.cands.find(x => x.etf === etf), p = c.plan, real = a.id !== 'paper';
    const what = `Buy ${p.shares} ${etf} with a limit of ${H.money(p.limit)} (cost about ${H.money(p.costUsd)}), protective stop ${H.money(p.stop)} at the broker, risking about ${H.money(p.riskUsd)}`;
    let body = { etf, account: a.id };
    if (real) {
      const k = await H.secureConfirm({ title: a.live ? `Buy ${etf} with real money?` : `Buy ${etf} on the broker's paper account?`, okText: `Buy ${p.shares} ${etf}`,
        html: `<p>${H.esc(what)} on <b>${H.esc(a.name)}</b>.</p><p class="small-print"><b>${etf} is a ${c.lev || 3}x leveraged fund.</b> It can move ${c.lev || 3} times the index in minutes, and a stop can fill well below its price on a fast drop. It is sold by 3:00 pm at the latest.</p><p class="mu small-print">The first real-money trade of a day costs ${d.live.cost} credits. Past signals do not predict this one.</p>` });
      if (!k) return; body = { ...body, understood: true, password: k.password, confirm: k.confirm };
    } else if (!confirm(`${what} on the paper account?`)) return;
    say('mu', 'Placing the order…');
    try {
      const r = await H.api('/levorb/buy', { body });
      say('ok', r.filled ? `Bought ${r.shares} ${r.etf} at ${num(r.price)}; stop ${num(r.stop)} is at the broker. It is managed until it is sold (Today shows each step).` : `Buy order for ${r.shares} ${r.etf} at ${num(r.limit)} sent; cancelled if not filled in 2 minutes.`);
      await load();
    } catch (e) { say('err', e.message); }
  };
  sel.onchange = () => { try { localStorage.setItem(BUYON, sel.value); } catch { /* private mode */ } load(); };
  H.$('#levScanGo', el).onclick = () => { load(); loadAll(); };
  const sortSel = H.$('#levAllSort', el), allOut = H.$('#levAllOut', el);
  try { const v = localStorage.getItem('qp_lev_allsort'); if (v) sortSel.value = v; } catch { /* private mode */ }
  const loadAll = async () => {
    let a; try { a = await H.api('/levorb/all?sort=' + encodeURIComponent(sortSel.value)); } catch (e) { allOut.innerHTML = `<p class="err">${H.esc(e.message)}</p>`; return; }
    allOut.innerHTML = allTable(a);
  };
  sortSel.onchange = () => { try { localStorage.setItem('qp_lev_allsort', sortSel.value); } catch { /* private mode */ } loadAll(); };
  loadAll();
  await load();
}
function scanView(s, realAcct) {
  const f = s.filter || { reasons: [], mult: 1 };
  const head = `<div class="lev-scanstatus">
      <span class="pill${s.open ? ' ok' : ''}">${s.open ? 'Market open' : s.today ? 'Outside the trading window' : `Last session · ${H.esc(s.day)}`}</span>
      <span class="pill">VIX ${s.vix == null ? 'n/a' : num(s.vix, 1)}</span>
      ${s.daily ? `<span class="pill warn">Daily allocation · ${s.daily.allocPct}% of yesterday's equity</span>` : ''}
      ${f.mult < 1 ? `<span class="pill warn" title="${H.esc(f.reasons.join('; '))}">Half size</span>` : ''}
      ${s.account !== 'paper' ? `<span class="pill warn">Real money · ${s.scalePct}% size${s.capUsd ? ` · max ${H.money(s.capUsd)}` : ''}</span>` : ''}
      ${s.acct ? `<span class="pill">Cash ${H.money(s.acct.cash)}</span>` : ''}
      ${s.run?.pos ? `<span class="pill ok">In ${H.esc(s.run.pos.symbol)}: ${s.run.pos.qty} at ${num(s.run.pos.entry)}, stop ${num(s.run.pos.stop)}</span>` : ''}</div>
    ${s.why ? `<p class="mu">${H.esc(s.why)}</p>` : ''}${s.pickWhy ? `<p class="mu">${H.esc(s.pickWhy)}</p>` : ''}${f.reasons.length ? `<p class="mu small-print">${H.esc(f.reasons.join(' · '))}</p>` : ''}`;
  if (!s.cands.length) return `<div class="card">${head}${s.ranked?.length ? rankedTable(s.ranked) : ''}</div>`;
  const chip = (ok, t) => `<span class="lev-chk ${ok ? 'ok' : 'no'}">${ok ? '✓' : '✕'} ${t}</span>`;
  return `<div class="card">${head}</div><div class="lev-cands">${s.cands.map(c => `<article class="card lev-cand${c.best ? ' best' : ''}${c.canBuy ? ' go' : ''}">
      <header><div><h2>${H.esc(c.etf)}</h2><span class="mu small-print">${c.lev || 3}x ${c.side === 'bull' ? 'bull' : 'bear'} on ${H.esc(c.u)}</span></div>${c.best ? '<span class="pill ok">Rules\' pick</span>' : c.score > 0 ? '<span class="pill">Passes</span>' : ''}</header>
      <dl class="lev-metrics"><div><dt>Gap</dt><dd class="${sgn(c.gapPct)}">${pct(c.gapPct, 2)}</dd></div><div><dt>Pre-market volume</dt><dd>${num(c.volRatio)}×</dd></div><div><dt>RVOL15</dt><dd>${num(c.rvol15)}</dd></div><div><dt>Score</dt><dd>${num(c.score)}</dd></div></dl>
      ${c.checks ? `<div class="lev-chks">${chip(c.checks.aboveOr, `Above ${num(c.or.h)}`)}${chip(c.checks.volume, 'Volume')}${chip(c.checks.aboveVwap, `Above VWAP ${num(c.vwap)}`)}</div>` : ''}
      ${c.plan ? `<dl class="lev-plan"><div><dt>Limit</dt><dd>${H.money(c.plan.limit)}</dd></div><div><dt>Stop</dt><dd>${H.money(c.plan.stop)}</dd></div><div><dt>Shares</dt><dd>${c.plan.shares}</dd></div><div><dt>${c.plan.alloc ? 'Cost' : 'Risk'}</dt><dd>${H.money(c.plan.alloc ? c.plan.costUsd : c.plan.riskUsd)}</dd></div></dl>` : ''}
      ${c.canBuy ? `<button type="button" class="lev-buy${realAcct?.live ? ' danger' : ''}" data-buy="${H.esc(c.etf)}">Buy ${c.plan.shares} ${H.esc(c.etf)}${realAcct?.live ? ' · real money' : ''}</button>` : `<p class="mu small-print lev-why">${H.esc(c.why || '')}</p>`}
    </article>`).join('')}</div>`;
}
// The list scan: every leveraged and inverse fund, sorted on the server.
const big = v => (v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'K' : String(Math.round(v || 0)));
function allTable(a) {
  if (!a.rows.length) return '<p class="mu">No market data for these funds right now.</p>';
  return `<div class="tablewrap"><table class="mb-table lev-all"><thead><tr><th>Fund</th><th class="num">Price</th><th class="num">Today</th><th class="num">Volume</th><th class="num">$ volume</th><th class="num">vs yesterday</th><th></th></tr></thead><tbody>${a.rows.map(r => `<tr>
    <td><b data-no-tr>${H.esc(r.symbol)}</b><br><small class="mu">${r.lev > 0 ? '' : '−'}${Math.abs(r.lev)}x ${H.esc(r.u)}</small></td>
    <td class="num">${r.price ? num(r.price) : '—'}</td><td class="num ${sgn(r.changePct || 0)}">${r.changePct == null ? '—' : pct(r.changePct, 2)}</td>
    <td class="num">${big(r.vol)}</td><td class="num">$${big(r.dollarVol)}</td><td class="num">${r.rvol == null ? '—' : num(r.rvol) + '×'}</td>
    <td><a href="#/trade?symbol=${encodeURIComponent(r.symbol)}"><button type="button" class="small ghost">Trade</button></a></td></tr>`).join('')}</tbody></table></div>
    <p class="mu small-print">${a.rows.length} funds · updated ${new Date(a.at).toLocaleTimeString()}${a.missing ? ` · ${a.missing} with no data` : ''}. Today's volume so far; before 9:30 it is pre-market only.</p>`;
}
const rankedTable = rows => `<div class="tablewrap"><table class="mb-table"><thead><tr><th>Index</th><th>Gap</th><th>Volume</th><th>Fund</th></tr></thead><tbody>${rows.map(x => `<tr><td>${H.esc(x.u)}</td><td class="${sgn(x.gapPct)}">${pct(x.gapPct, 2)}</td><td>${num(x.volRatio)}×</td><td>${H.esc(x.etf)}</td></tr>`).join('')}</tbody></table></div>`;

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
  H.$('#levKill', el).onclick = () => killSwitch(el);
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
// Compounding: each day's P&L on the equity it started with, chained.
function compoundCard(c, title, note = '') {
  if (!c) return '';
  const p2 = x => (x == null ? '-' : `${x > 0 ? '+' : ''}${(+x).toFixed(2)}%`);
  const st = (k, v, cls = '') => `<div class="stat"><span>${k}</span><b class="${cls}">${v}</b></div>`;
  return `<div class="card"><h2>${H.esc(title)}</h2><div class="mb-kpis">
      ${st('Compounded return', p2(c.totalPct), sgn(c.totalPct))}${st('Simple sum of days', p2(c.simplePct), sgn(c.simplePct))}${st('Effect of compounding', p2(c.compoundingPct), sgn(c.compoundingPct))}
      ${st('Average day', p2(c.avgDailyPct), sgn(c.avgDailyPct))}${st('Geometric average day', p2(c.geoDailyPct), sgn(c.geoDailyPct))}${c.annualPct == null ? '' : st('Annual rate of this record', p2(c.annualPct), sgn(c.annualPct))}
      ${st('Best day', `${p2(c.best.pct)} <small class="mu">${H.esc(c.best.day)}</small>`, sgn(c.best.pct))}${st('Worst day', `${p2(c.worst.pct)} <small class="mu">${H.esc(c.worst.day)}</small>`, sgn(c.worst.pct))}
      ${st('Days', `${c.days} <small class="mu">${c.tradedDays} traded</small>`)}${st('Equity', `${H.money(c.startEquity)} → ${H.money(c.endEquity)}`, sgn(c.endEquity - c.startEquity))}</div>
    ${c.months.length > 1 ? `<div class="tablewrap"><table class="mb-table"><thead><tr><th>Month</th><th>Compounded</th></tr></thead><tbody>${c.months.slice(-24).reverse().map(m => `<tr><td>${H.esc(m.month)}</td><td class="${sgn(m.pct)}">${p2(m.pct)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <p class="mu small-print">Each day's P&amp;L divided by the equity it started with, chained: (1 + day 1) × (1 + day 2) × … − 1. A loss compounds just like a gain: −50% needs +100% to get back. ${note}Past and hypothetical results don't promise future returns.</p></div>`;
}

function results(r) {
  const s = r.stats, tbl = (rows, k) => `<div class="tablewrap"><table class="mb-table"><thead><tr><th>${k}</th><th>Trades</th><th>Win rate</th><th>Expectancy</th><th>P&amp;L</th></tr></thead><tbody>${rows.map(x => `<tr><td>${H.esc(x.key)}</td><td>${x.trades}</td><td>${pct(x.winRate)}</td><td class="${sgn(x.expectancyR)}">${num(x.expectancyR)} R</td><td class="${sgn(x.pnl)}">${H.money(x.pnl)}</td></tr>`).join('')}</tbody></table></div>`;
  const noTrade = r.journal.filter(j => !j.trades).length;
  return `<div class="card"><h2>${H.esc(r.from)} to ${H.esc(r.to)}</h2><p class="mu small-print">${r.days} trading days, ${noTrade} without a trade. Run ${new Date(r.at).toLocaleString()}.${r.vixDays < r.days ? ` The VIX was not available for ${r.days - r.vixDays} days (half size on those).` : ''}</p>
    <div class="mb-kpis"><div class="stat"><span>Trades</span><b>${s.trades}</b></div><div class="stat"><span>Win rate</span><b>${pct(s.winRate)}</b></div><div class="stat"><span>Average win</span><b>${num(s.avgWinR)} R</b></div><div class="stat"><span>Average loss</span><b>${num(s.avgLossR)} R</b></div>
      <div class="stat"><span>Expectancy</span><b class="${sgn(s.expectancyR)}">${num(s.expectancyR, 3)} R</b></div><div class="stat"><span>Profit factor</span><b>${s.profitFactor == null ? '-' : num(s.profitFactor)}</b></div><div class="stat"><span>Max drawdown</span><b>${pct(s.maxDrawdownPct)}</b></div><div class="stat"><span>P&amp;L</span><b class="${sgn(s.pnl)}">${H.money(s.pnl)}</b></div></div>
    ${curve(s.curve, r.startEquity)}</div>
    ${compoundCard(r.compound, r.config?.allocMode === 'daily' ? `Compounding: ${r.config.allocPct}% of yesterday's equity every day` : 'Compounding, day by day', 'A backtest. ')}
    <div class="grid mb-grid"><div class="card"><h2>By fund</h2>${tbl(r.byEtf, 'Fund')}</div><div class="card"><h2>By month</h2>${tbl(r.byMonth, 'Month')}</div></div>
    <div class="card"><h2>Trades</h2><div class="tablewrap"><table class="mb-table"><thead><tr><th>Day</th><th>Fund</th><th>Entry</th><th>Stop</th><th>Exit</th><th>Why</th><th>R</th><th>P&amp;L</th></tr></thead><tbody>${r.trades.slice(-100).reverse().map(t => `<tr><td>${H.esc(t.day)}</td><td>${H.esc(t.symbol)}</td><td>${num(t.entry)}</td><td>${num(t.stop)}</td><td>${num(t.exit)}</td><td>${H.esc(t.reason)}</td><td class="${sgn(t.R)}">${num(t.R)}</td><td class="${sgn(t.pnl)}">${H.money(t.pnl)}</td></tr>`).join('')}</tbody></table></div></div>`;
}

// The settings, grouped. Times are New York exchange times.
const GROUPS = [
  ['How much goes in', [['allocMode', 'Each day', [['risk', 'Only on a breakout, sized by risk'], ['daily', "Always: yesterday's money into the pick"]]], ['allocPct', "Daily: % of yesterday's equity", 1]]],
  ['Times (New York)', [['t.premarket', 'Pre-market check', 'time'], ['t.select', 'Pick the fund', 'time'], ['t.entryEnd', 'First entry by', 'time'], ['t.noNewAfter', 'No new entries after', 'time'], ['t.flatten', 'Flatten everything', 'time'], ['t.verifyFlat', 'Check flat', 'time']]],
  ['Selection', [['universeSet', 'Funds scanned', [['core', 'The nine core pairs'], ['all', 'All leveraged ETF pairs']]], ['rankBy', 'Rank by', [['gap', 'Gap × pre-market volume'], ['volume', 'Highest pre-market volume']]], ['topN', 'Candidates kept', 1], ['avgDays', 'Average over days', 1], ['rvolMin', 'Minimum RVOL15', 0.1]]],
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
    if (Array.isArray(kind)) return `<label class="mb-f" for="${id}"><span>${H.esc(lab)}</span><select name="${k}" id="${id}">${kind.map(o => { const [ov, ol] = Array.isArray(o) ? o : [o, o]; return `<option value="${ov}"${ov === v ? ' selected' : ''}>${H.esc(ol)}</option>`; }).join('')}</select></label>`;
    return `<label class="mb-f" for="${id}"><span>${H.esc(lab)}</span><input type="number" step="${kind}" name="${k}" id="${id}" value="${+v}"></label>`;
  };
  el.innerHTML = `<form id="levSet" class="mb-set" novalidate>
    <div class="card"><label class="mb-f mb-bool"><input type="checkbox" name="enabled"${c.enabled ? ' checked' : ''}><span>Run it every trading day (${c.mode === 'live' && c.liveConfirmed ? `live on ${H.esc(c.account)}` : 'paper account'})</span></label>
      <p class="mu small-print">Every value is a starting point to test, not a recommendation. Live has its own tab.</p>
      <p class="lev-warn" id="levAllocWarn"${c.allocMode === 'daily' ? '' : ' hidden'}><b>Daily allocation is very high risk.</b> It puts up to <span id="levAllocPct">${c.allocPct}</span>% of the account into one 3x leveraged ETF every trading day, also on days without a breakout. These funds can move 10% or more in a day, and a loss compounds just like a gain. The stop limits the loss, not a gap past it. Never safe; test it on paper first.</p></div>
    <div class="mb-groups">${GROUPS.map(([g, fs], i) => `<details class="card mb-group"${i < 4 ? ' open' : ''}><summary><h2>${H.esc(g)}</h2></summary><div class="mb-fields">${fs.map(field).join('')}</div></details>`).join('')}
      <details class="card mb-group"><summary><h2>Event days</h2></summary><p class="mu small-print">One per line: date and type (FOMC, CPI or NFP), for example <code>2026-12-10 CPI</code>. CPI dates are not built in.</p>
        <textarea name="events" rows="6" spellcheck="false">${H.esc(c.events.map(e => `${e.date} ${e.type}`).join('\n'))}</textarea></details></div>
    <div class="mb-save"><span class="mu small-print" id="levSetMsg" role="status"></span><button type="button" class="ghost" id="levDefaults">Defaults</button><button>Save settings</button></div></form>`;
  const f = H.$('#levSet', el), msg = H.$('#levSetMsg', el);
  f.oninput = () => { msg.className = 'mu small-print'; msg.textContent = 'Unsaved changes'; H.$('#levAllocWarn', el).hidden = f.elements.allocMode.value !== 'daily'; H.$('#levAllocPct', el).textContent = f.elements.allocPct.value; };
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
    if (v.allocMode === 'daily' && c.allocMode !== 'daily' && !confirm(`Switch to daily allocation? Every trading day up to ${v.allocPct}% of the account goes into one 3x leveraged ETF, even without a breakout. This is very high risk.`)) return;
    if (v.enabled && !c.enabled && !confirm('Turn it on? From 9:15 New York time on each trading day it decides and places orders on your paper account (or live, if you turned that on).')) return;
    try { await H.api('/levorb/config', { method: 'PUT', body: { config: v } }); msg.className = 'ok small-print'; msg.textContent = 'Saved.'; setTimeout(() => H.render(), 600); }
    catch (x) { msg.className = 'err small-print'; msg.textContent = x.message; }
  };
}

async function liveTab(el, d) {
  let L2; try { L2 = await H.api('/levorb/live'); } catch (e) { el.innerHTML = `<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; return; }
  const on = L2.on, eq = L2.acct?.equity || 0, riskAt = sc => (eq ? H.money(eq * L2.riskPct / 100 * sc / 100) : `${num(L2.riskPct * sc / 100)}%`);
  const step = (n, ok, title, body) => `<li class="lev-step ${ok ? 'done' : ''}"><span class="lev-stepn" aria-hidden="true">${ok ? '✓' : n}</span><div><h3>${title}</h3>${body}</div></li>`;
  const rec = (k, x) => `<tr><th scope="row">${k}</th><td>${x.trades}</td><td>${x.trades ? pct(x.winRate) : '-'}</td><td class="${sgn(x.expectancyR)}">${x.trades ? num(x.expectancyR) + ' R' : '-'}</td><td class="${sgn(x.pnl)}">${x.trades ? H.money(x.pnl) : '-'}</td></tr>`;
  el.innerHTML = `<div class="card lev-hero ${on ? 'on' : ''}"><span class="lev-dot${on ? '' : ' off'}" aria-hidden="true"></span><div>
      <h2>${on ? `Live on ${H.esc(L2.accounts.find(a => a.id === L2.account)?.name || L2.account)}` : 'Live is off: you are on paper'}</h2>
      <p class="mu">${on ? `Each trading day that has not started runs there at ${L2.scalePct}% of the paper risk (${riskAt(L2.scalePct)} a trade)${L2.capUsd ? `, at most ${H.money(L2.capUsd)} a position` : ''}. ${L2.paidToday ? 'Today is paid.' : `${L2.cost} credits on a day it buys.`}` : 'Paper is the default. Real money takes the steps below, your password and the site\'s switch.'}</p>
      ${L2.today ? `<p class="small-print">Today: ${H.esc(L2.today.account === 'paper' ? 'paper' : accName(L2.today.account))} · ${L2.today.pos ? `in ${L2.today.pos.qty} ${H.esc(L2.today.pos.symbol)} at ${num(L2.today.pos.entry)}, stop ${num(L2.today.pos.stop)}` : L2.today.halted ? `stopped: ${H.esc(L2.today.halted)}` : `${L2.today.trades} trade(s)`}</p>` : ''}</div>
      ${on ? '<div class="lev-heroact"><button type="button" class="ghost" id="levLiveOff">Back to paper</button><button type="button" class="danger" id="levLiveKill">Kill switch</button></div>' : ''}</div>
    <div class="grid mb-grid"><form class="card" id="levLiveForm" novalidate><h2>${on ? 'Change live' : 'Turn on live'}</h2><ol class="lev-steps">
      ${step(1, L2.gate, 'The site allows real money', L2.gate ? '<p class="mu small-print">On.</p>' : '<p class="mu small-print">Off. The site owner turns it on in Admin; until then everything runs on paper.</p>')}
      ${step(2, !!L2.accounts.length, 'An Alpaca account', L2.accounts.length ? `<label class="mb-f"><span class="sr-only">Account</span><select name="account">${L2.accounts.map(a => `<option value="${H.esc(a.id)}"${a.id === L2.pick ? ' selected' : ''}>${H.esc(a.name)}${a.live ? ' · real money' : " · broker's paper"}</option>`).join('')}</select></label>${L2.acct ? `<p class="mu small-print">Equity ${H.money(L2.acct.equity)} · cash ${H.money(L2.acct.cash)}</p>` : ''}` : '<p class="mu small-print">Connect one under Accounts. The stop order has to sit at the broker.</p>')}
      ${step(3, true, 'Size', `<div class="lev-sizes" role="radiogroup" aria-label="Size">${L2.scales.map(sc => `<label class="lev-size"><input type="radio" name="scalePct" value="${sc}"${sc === L2.scalePct ? ' checked' : ''}><b>${sc}%</b><span>${riskAt(sc)} a trade</span></label>`).join('')}</div>
        <label class="mb-f">At most this much in one position (0 = no cap)<input type="number" name="capUsd" min="0" step="100" value="${L2.capUsd || 0}"></label>`)}
      ${step(4, L2.credits >= L2.cost, 'Credits', `<p class="mu small-print">${L2.cost} credits on each live day that buys (exits are free). You have ${L2.credits}.</p>`)}
      ${step(5, on, 'Confirm', `<label class="mb-f mb-bool"><input type="checkbox" name="understood"><span>I understand this trades 3x leveraged and inverse ETFs with real money, that I can lose more in a day than a normal fund would, and that a stop can fill far below its price.</span></label>`)}
      </ol><button${L2.gate && L2.accounts.length ? '' : ' disabled'}>${on ? 'Save live settings' : 'Turn on live'}</button><p class="small-print" id="levLiveMsg" role="status"></p></form>
    <div class="card"><h2>Paper and live, side by side</h2><div class="tablewrap"><table class="mb-table"><thead><tr><th></th><th>Trades</th><th>Win rate</th><th>Expectancy</th><th>P&amp;L</th></tr></thead><tbody>${rec('Paper', L2.record.paper)}${rec('Live', L2.record.live)}</tbody></table></div>
      <p class="mu small-print">Live fills are usually a little worse than paper on fast opens. If live trails paper by a lot, go back to paper.</p>
      <h2 style="margin-top:16px">Safety that stays on</h2><ul class="mb-rules"><li>The protective stop sits at the broker, so it works even if this site is down.</li><li>Everything is sold by ${t2(d.config.t.flatten)}; at ${t2(d.config.t.verifyFlat)} you are alerted if anything is still open.</li><li>−${d.config.dailyLossPct}% on the day or ${d.config.maxConsecLosses} losses in a row stop the day.</li><li>A ${L2.ddDisablePct}% drawdown from the peak switches live back to paper and alerts you.</li></ul></div></div>`;
  const msg = t => { const m = H.$('#levLiveMsg', el); m.className = 'err small-print'; m.textContent = t; };
  const f = H.$('#levLiveForm', el);
  f.onsubmit = async e => {
    e.preventDefault();
    if (!f.understood.checked) return msg('Tick the box to confirm you understand the risk.');
    const sc = +(f.querySelector('[name=scalePct]:checked')?.value || 25), cap = +f.capUsd.value || 0;
    const c = await H.secureConfirm({ title: 'Trade the leveraged ETF breakout with real money?', okText: on ? 'Save' : 'Turn on live', html: `<p>It will buy and sell 3x ETFs on <b>${H.esc(f.account.selectedOptions[0]?.textContent || f.account.value)}</b> from the next trading day, at ${sc}% of the paper risk (${riskAt(sc)} a trade)${cap ? `, at most ${H.money(cap)} a position` : ''}, costing ${L2.cost} credits on each day it buys.</p>` });
    if (!c) return;
    try { await H.api('/levorb/live/on', { body: { account: f.account.value, scalePct: sc, capUsd: cap, understood: true, password: c.password, confirm: c.confirm } }); H.render(); } catch (err) { msg(err.message); }
  };
  const off = H.$('#levLiveOff', el);
  if (off) off.onclick = async () => { try { await H.api('/levorb/live/off', { body: {} }); H.render(); } catch (err) { msg(err.message); } };
  const k = H.$('#levLiveKill', el); if (k) k.onclick = () => killSwitch(el);
}

function journal(el, d) {
  const s = d.stats;
  el.innerHTML = `<div class="card"><h2>Journal</h2><p class="mu small-print">One row per trade, and one per day without a trade with the reason. ${s.trades ? `Profit factor ${s.profitFactor == null ? '-' : num(s.profitFactor)}, average win ${num(s.avgWinR)} R, average loss ${num(s.avgLossR)} R, max drawdown ${pct(s.maxDrawdownPct)}.` : ''}</p>
    </div>${compoundCard(d.compound?.paper, 'Compounding on paper')}${compoundCard(d.compound?.live, 'Compounding with real money')}<div class="card">
    ${d.journal.length ? `<div class="tablewrap"><table class="mb-table"><thead><tr><th>Day</th><th>Account</th><th>Fund</th><th>RVOL15</th><th>Score</th><th>Entry</th><th>Stop</th><th>Exit</th><th>Why</th><th>R</th><th>P&amp;L</th></tr></thead><tbody>${d.journal.map(j => `<tr><td>${H.esc(j.day)}</td><td>${H.esc(j.account)}</td><td>${H.esc(j.etf || '-')}</td><td>${num(j.rvol15)}</td><td>${num(j.score)}</td><td>${num(j.entry)}</td><td>${num(j.stop)}</td><td>${num(j.exit)}</td><td>${H.esc(j.exit_reason || j.why || '')}</td><td class="${sgn(j.r)}">${num(j.r)}</td><td class="${sgn(j.pnl)}">${j.pnl == null ? '-' : H.money(j.pnl)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mu">Nothing yet.</p>'}</div>`;
}
