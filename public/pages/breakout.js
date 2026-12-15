// Momentum Breakout (MB-01 to MB-05): overview, scanner, backtest (walk-forward, fakeout filters,
// success criteria), paper trading, settings and journal. Paper only. The engine is breakout-core.js.
import * as B from '../breakout-core.js';

let H;
export function registerBreakout(routes, helpers) { H = helpers; routes.breakout = page; }

const TABS = [['overview', 'Overview'], ['ideas', "Today's ideas"], ['scan', 'Scanner'], ['test', 'Backtest'], ['paper', 'Paper trading'], ['live', 'Live'], ['settings', 'Settings'], ['journal', 'Journal']];
const pct = (x, d = 1) => (x == null || !Number.isFinite(+x) ? '-' : `${(+x).toFixed(d)}%`);
const num = (x, d = 2) => (x == null || !Number.isFinite(+x) ? '-' : (+x).toFixed(d));
const sgn = x => (x > 0 ? 'pos' : x < 0 ? 'neg' : '');
const label = k => B.FIELDS.find(f => f.k === k)?.label || k;
const CHECK = { price: 'Price range', liquidity: 'Liquidity', breakout: 'Breakout', volume: 'Volume', rsi: 'RSI', atr: 'ATR', closeAbove: 'Close above', gap: 'Gap', overhead: 'No overhead supply', relStrength: 'Beats SPY', market: 'Market trend', history: 'History', earnings: 'No earnings soon' };

// The rules in plain words, from the settings.
export function rulesText(s) {
  const lvl = { nday: `the highest high of the last ${s.lookback} days`, prior: "the prior day's high", round: `the next round number above the ${s.lookback}-day high` }[s.level];
  const stop = { atr: `${s.stopAtr} ATR below the entry`, pct: `${s.stopPct}% below the entry`, level: 'just below the breakout level' }[s.stopType];
  const trail = { none: 'no trailing stop', atr: `a trailing stop ${s.trailAtr} ATR under the highest close`, pct: `a trailing stop ${s.trailPct}% under the highest close`, chandelier: `a chandelier stop ${s.trailAtr} ATR under the highest high` }[s.trail];
  return [
    `Look at ${s.universe === 'watchlist' && s.symbols.length ? `your ${s.symbols.length} symbols` : 'about 80 liquid US large caps'} priced $${s.minPrice} to $${s.maxPrice}, trading at least ${(s.minAvgVol / 1e6).toFixed(1)} million shares a day${s.excludeEtfs ? ', ETFs left out' : ''}${s.sectorMode !== 'off' && s.sectors.length ? `, ${s.sectorMode === 'include' ? 'only' : 'leaving out'} industries matching ${s.sectors.join(', ')}` : ''}${s.earningsDays > 0 ? `, skipping any with earnings in the next ${s.earningsDays} days` : ''}.`,
    `A breakout is ${s.trigger === 'close' || s.fClose ? 'a close' : 'a trade'} more than ${s.bufferPct}% above ${lvl}, on at least ${s.relVol}× the ${s.volLookback}-day average volume${s.volBars > 1 || s.fSustainedVol ? ` for ${Math.max(s.volBars, 2)} days in a row` : ''}.`,
    `Buy ${s.retest ? `after a retest within ${s.retestTolPct}% of the level that holds (up to ${s.retestBars} days), ` : ''}${{ close: 'near the close of the signal day (the daily run buys then)', open: "at the next day's open (in the backtest; the daily run buys near the close)", limit: 'with a limit at the trigger level (in the backtest; the daily run buys near the close)', chase: `with a limit at most ${s.maxChasePct}% above the level (in the backtest; the daily run buys near the close)` }[s.entry]}.`,
    `Exit with a stop ${stop}, ${trail}${s.targetR ? `, a target at ${s.targetR} R` : ''}${s.scaleOutPct ? `, ${s.scaleOutPct}% taken off at ${s.scaleOutR} R` : ''}${s.exitBelowLevel ? ', on a close back below the level' : ''}${s.exitBeforeEarnings ? ', at the close before an earnings report' : ''}${s.timeStopBars ? `, or after ${s.timeStopBars} days without half an R` : ''}.`,
    `Risk ${s.riskPct}% of equity per trade, at most ${s.maxPositions} positions and ${s.maxTradesDay} new trades a day; no new trades after a ${s.dailyLossPct}% day or a ${s.weeklyDdPct}% week. No margin.`,
  ];
}

async function page(view, q) {
  const tab = TABS.some(t => t[0] === q.get('tab')) ? q.get('tab') : 'overview';
  let d; try { d = await H.api('/breakout'); } catch (e) { view.innerHTML = `<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; return; }
  const s = d.settings, open = d.paper.open.length;
  view.innerHTML = `<div class="mb-head"><div><p class="mb-eyebrow">Strategy · daily bars · long only</p><h1>Momentum breakout</h1>
      <p class="mu" style="margin:4px 0 0">Rules a computer can follow with no judgment calls, tested after costs and proved on paper first.</p></div>
      <div class="mb-badges">${d.live?.on ? `<span class="pill warn" title="Real money on your brokerage account">Live on ${H.esc(d.live.account)} · ${d.live.scalePct}% size</span>` : '<span class="pill">Paper only</span>'}${s.paperOn ? `<span class="pill pos" title="Runs every trading day after 3:50 pm New York">Paper run on${d.lock ? ` since ${H.esc(d.lock.since)}` : ''}</span>` : '<span class="pill">Paper run off</span>'}</div></div>
    <div class="mb-kpis">
      <div class="stat"><span>Open paper trades</span><b>${open}</b></div>
      <div class="stat"><span>Closed paper trades</span><b>${d.paper.stats.trades}</b></div>
      <div class="stat"><span>Paper expectancy</span><b class="${sgn(d.paper.stats.expectancyR)}">${d.paper.stats.trades ? num(d.paper.stats.expectancyR) + ' R' : '-'}</b></div>
      <div class="stat"><span>Paper P&amp;L</span><b class="${sgn(d.paper.stats.pnl)}">${d.paper.stats.trades ? H.money(d.paper.stats.pnl) : '-'}</b></div></div>
    <nav class="chips mb-tabs" aria-label="Momentum breakout">${TABS.map(([k, t]) => `<a href="#/breakout?tab=${k}" class="${k === tab ? 'on' : ''}"${k === tab ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
    <div id="mbBody"></div>
    <p class="mu small-print mb-note">${H.esc(d.note)}</p>`;
  const body = H.$('#mbBody', view);
  await ({ overview, ideas, scan, test: study, paper, live, settings, journal }[tab])(body, d);
}

function overview(el, d) {
  const s = d.settings, steps = [
    ['Data', 'Daily bars with high, low and volume, adjusted, for the universe and SPY.', true],
    ['Scanner', 'Every stock checked against every rule each day, ranked by breakout strength times relative volume.', true],
    ['Backtester', "Commissions and slippage on every fill, entries at the next bar's open, stops checked bar by bar.", true],
    ['Walk-forward', `Tuned on ${s.wfTrain} days, judged on the next ${s.wfTest}, rolled forward. Never tuned on the whole history.`, true],
    ['Fakeout filters', 'Each filter measured on its own by expectancy after costs, not by win rate.', true],
    ['Risk module', 'Sizes every trade and can veto any order: positions, trades a day, loss limits, cash without margin.', true],
    ['Paper trading', s.paperOn ? `Running since ${d.lock?.since || 'today'}; run it for 2 to 3 months and compare with the backtest.` : 'Off. Turn it on in Settings once the backtest passes the criteria.', s.paperOn],
    ['Live with small size', d.live?.on ? `On since ${d.live.since || 'today'} on ${d.live.account}, at ${d.live.scalePct}% of the paper risk per trade. Each day it opens trades costs credits; exits always run.` : 'Off. Turn it on in the Live tab: pick your brokerage account and a size; each day it opens trades costs credits.', !!d.live?.on],
  ];
  el.innerHTML = `<div class="grid mb-grid"><div class="card"><h2>The rules now</h2><ol class="mb-rules">${rulesText(s).map(t => `<li>${H.esc(t)}</li>`).join('')}</ol>
      <a href="#/breakout?tab=settings"><button type="button" class="small ghost">Change the settings</button></a></div>
    <div class="card"><h2>Build order</h2><ol class="mb-steps">${steps.map(([t, x, ok], i) => `<li class="${ok ? 'done' : ''}"><span class="mb-dot" aria-hidden="true">${ok ? '✓' : i + 1}</span><div><b>${t}</b><p class="mu small-print">${H.esc(x)}</p></div></li>`).join('')}</ol></div></div>
    <div class="card"><h2>Before any real money</h2><p class="mu">The criteria below are set before testing and locked while paper trading runs. If the strategy fails them, revise it or drop it; don't loosen them.</p>
      <ul class="mb-crit">${[['Expectancy after costs, out of sample, above', `${s.cExpectancy} R`], ['Profit factor at least', s.cProfitFactor], ['Largest drawdown at most', `${s.cMaxDd}%`], ['Out-of-sample trades at least', s.minTrades], ['Paper within this distance of the backtest', `${s.cDrift}%`]].map(([a, b]) => `<li><span>${a}</span><b>${H.esc(String(b))}</b></li>`).join('')}</ul>
      <a href="#/breakout?tab=test"><button type="button">Run the backtest</button></a></div>`;
}

// Today's ideas (MB-09): the breakouts as trade plans sized for an account, ordered by how cleanly they
// meet the rules; stocks close to a breakout with the price to watch; breakouts one check short.
const CHK_NAME = k => CHECK[k] || k;
async function ideas(el, d) {
  const accts = await H.accounts().catch(() => []);
  const acc = d.live?.on && d.live.account ? d.live.account : 'paper';
  el.innerHTML = `<div class="card"><div class="row mb-bar"><div><h2 style="margin:0">Today's ideas</h2><p class="mu small-print" style="margin:2px 0 0">Today's breakouts as ready trade plans, and the stocks closest to one. Sized with your risk settings.</p></div>
      <label class="mb-acct">Size for<select id="mbIdAcct">${H.accountOptions(accts, acc)}</select></label><button type="button" id="mbIdGo">Find ideas</button></div><div id="mbIdOut"><p class="mu">Press Find ideas. It takes a few seconds.</p></div></div>`;
  const out = H.$('#mbIdOut', el), btn = H.$('#mbIdGo', el);
  const go = async () => {
    btn.disabled = true; out.innerHTML = '<div class="skel" role="status" aria-label="Scanning"><div class="h1"></div><div class="box"></div></div>';
    try {
      const r = await H.api('/breakout/scan', { body: { account: H.$('#mbIdAcct', el).value } }), g = r.suggestions;
      const bar = (k, v) => `<span class="mb-qp" title="${k}"><i style="width:${Math.round(v * 100)}%"></i></span>`;
      const setup = x => `<article class="mb-idea"><header><div><b data-no-tr class="mb-sym">${H.esc(x.symbol)}</b> <span class="mu small-print">${H.money(x.close)} · level ${H.money(x.level)}</span></div>
          <div class="mb-score" aria-label="Quality ${x.score} of 100"><b>${x.score}</b><small class="mu">/100</small></div></header>
          <div class="mb-qparts small-print">${[['Strength', x.parts.strength], ['Volume', x.parts.volume], ['Trend', x.parts.trend], ['Market', x.parts.market], ['Room', x.parts.room]].map(([k, v]) => `<span>${k}${bar(k, v)}</span>`).join('')}</div>
          <dl class="mb-plan"><dt>Entry</dt><dd>about ${H.money(x.plan.entry)} <small class="mu">(${H.esc(B.cleanSettings(d.settings).entry === 'close' ? 'near the close' : B.cleanSettings(d.settings).entry === 'open' ? 'next open' : 'limit')})</small></dd><dt>Stop</dt><dd>${H.money(x.plan.stop)} <small class="mu">−${x.plan.stopPct}%</small></dd>
            <dt>Shares</dt><dd>${x.plan.shares || '-'}${x.plan.shares ? ` <small class="mu">${H.money(x.plan.cost)}</small>` : ''}</dd><dt>At risk</dt><dd>${x.plan.shares ? `${H.money(x.plan.riskUsd)} <small class="mu">${x.plan.riskPctOfEquity}% of the account</small>` : '-'}</dd>${x.plan.target ? `<dt>Target</dt><dd>${H.money(x.plan.target)}</dd>` : ''}</dl>
          ${x.good.length ? `<ul class="mb-good small-print">${x.good.map(t => `<li>${H.esc(t)}</li>`).join('')}</ul>` : ''}${x.care.length ? `<ul class="mb-care small-print">${x.care.map(t => `<li>${H.esc(t)}</li>`).join('')}</ul>` : ''}
          <a class="btn-link" href="#/trade?symbol=${encodeURIComponent(x.symbol)}">Open the ticket</a></article>`;
      out.innerHTML = `<p class="mu small-print">${H.esc(g.day || '-')} · ${g.setups.length} breakout${g.setups.length === 1 ? '' : 's'} · ${g.sizedFor ? `sized for ${H.money(g.sizedFor.equity)} (${H.esc(g.account)})` : 'connect the account to size the plans'}</p>
        <h3>Breakouts today</h3>${g.setups.length ? `<div class="mb-ideas">${g.setups.map(setup).join('')}</div>` : '<p class="mu">No stock broke out under your rules on the latest bar. That is normal on most days; the list below shows the closest.</p>'}
        <h3>Close to a breakout</h3>${g.watch.length ? `<div class="tablewrap"><table class="mb-table"><thead><tr><th>Symbol</th><th class="num">Close</th><th class="num">Watch above</th><th class="num">Away</th><th class="num">Volume now</th><th>Needs</th></tr></thead><tbody>
          ${g.watch.map(w => `<tr><td data-no-tr><b>${H.esc(w.symbol)}</b>${w.nextEarnings ? ` <small class="mu">earnings ${H.esc(w.nextEarnings)}</small>` : ''}</td><td class="num">${H.money(w.close)}</td><td class="num">${H.money(w.trigger)}</td><td class="num">${w.awayPct}%</td><td class="num">${w.relVol}×</td><td class="small-print">${H.esc(w.needs)}</td></tr>`).join('')}</tbody></table></div>
          <p class="mu small-print">Set a price alert at the "watch above" price to hear when one breaks out (Alerts).</p>` : '<p class="mu">None within 3% of its breakout level.</p>'}
        ${g.almost.length ? `<h3>One check short</h3><p class="small-print">${g.almost.map(a => `<span class="mb-chk no" data-no-tr>${H.esc(a.symbol)}: ${H.esc(CHK_NAME(a.failed))}</span>`).join(' ')}</p>` : ''}
        <p class="mu small-print">${H.esc(g.note)}</p>`;
    } catch (e) { out.innerHTML = `<p class="err">${H.esc(e.message)}</p>`; }
    btn.disabled = false;
  };
  btn.onclick = go; H.$('#mbIdAcct', el).onchange = go;
}

const checksHtml = r => `<span class="mb-livechecks">${Object.entries(r.reasons || {}).map(([k, ok]) => `<span class="mb-chk ${ok ? 'ok' : 'no'}" title="${H.esc(CHECK[k] || k)}: ${ok ? 'passed' : 'failed'}">${ok ? '✓' : '✕'} ${H.esc(CHECK[k] || k)}</span>`).join('')}</span>`;

// The scanner (MB-11): every stock against every rule, a Buy button on each buy signal (sized by the risk
// settings for the account picked; the server checks the signal again before any order), and the path from
// a signal to a strategy that runs by itself: scan, buy by hand, then the paper run or live.
async function scan(el, d) {
  let L = null; try { L = await H.api('/breakout/live'); } catch { /* the scanner works without it */ }
  const accts = [{ id: 'paper', name: 'Paper account', live: false }, ...(L?.accounts || [])];
  let acc = 'paper'; try { const v = localStorage.getItem('qp_mb_buyon'); if (accts.some(a => a.id === v)) acc = v; } catch { /* private mode */ }
  const liveOn = !!L?.live?.on, paperOn = !!d.settings.paperOn, gateOn = !!L?.checks?.find(c => c.k === 'gate')?.ok;
  const step = (n, t, x, state, link) => `<li class="mb-path-${state}"><span class="mb-path-n" aria-hidden="true">${state === 'done' ? '✓' : n}</span><div><b>${t}</b><small class="mu">${x}</small>${link || ''}</div></li>`;
  el.innerHTML = `<div class="card mb-path"><h2 class="sr-only">From a signal to live</h2><ol>
      ${step(1, 'Scan', 'Find today’s breakouts against your rules.', 'done')}
      ${step(2, 'Buy a signal', 'One button buys it with your stop and size. Paper first, or your own account.', 'now')}
      ${step(3, 'Let it run by itself', liveOn ? `Live is on: new signals are bought on <b>${H.esc(L.live.account)}</b> after 3:50 pm New York, at ${L.live.scalePct}% size.` : paperOn ? 'The paper run buys every signal for you after 3:50 pm New York.' : 'The paper run buys every signal for you on paper; Live does it on your account.',
        liveOn ? 'done' : 'next', liveOn ? '<a class="btn-link" href="#/breakout?tab=live">Live settings</a>' : `<span class="mb-path-links">${paperOn ? '' : '<a class="btn-link" href="#/breakout?tab=settings">Turn on the paper run</a>'}<a class="btn-link" href="#/breakout?tab=live">Go live${gateOn ? '' : ' (off for the site)'}</a></span>`)}
    </ol></div>
    <div class="card"><div class="row mb-bar"><div><h2 style="margin:0">Today's scan</h2><p class="mu small-print" style="margin:2px 0 0">Every stock in the universe against every rule, on the latest daily bar.</p></div>
      <div class="mb-scanctl"><label class="mb-acct">Buy on<select id="mbBuyOn">${accts.map(a => `<option value="${H.esc(a.id)}"${a.id === acc ? ' selected' : ''}>${H.esc(a.name)}${a.id === 'paper' ? '' : a.live ? ' (real money)' : ' (broker paper)'}</option>`).join('')}</select></label><button type="button" id="mbScan">Scan now</button></div></div>
      <div id="mbScanMsg" role="status"></div><div id="mbScanOut"><p class="mu">Press Scan now. It takes a few seconds.</p></div></div>`;
  const out = H.$('#mbScanOut', el), btn = H.$('#mbScan', el), sel = H.$('#mbBuyOn', el), msg = H.$('#mbScanMsg', el);
  const say = (t, ok) => { msg.className = ok ? 'ok mb-scanmsg' : 'err mb-scanmsg'; msg.innerHTML = t; };
  let last = null;
  const go = async () => {
    btn.disabled = true; out.innerHTML = '<div class="skel" role="status" aria-label="Scanning"><div class="h1"></div><div class="box"></div></div>';
    try {
      const r = last = await H.api('/breakout/scan', { body: { account: sel.value } });
      const plan = Object.fromEntries((r.suggestions?.setups || []).map(x => [x.symbol, x]));
      const real = sel.value !== 'paper';
      const buyCell = x => {
        if (!x.ok) return '<span class="mu">-</span>';
        const p = plan[x.symbol]?.plan;
        if (!p?.shares) return `<span class="mu small-print" title="With your risk settings and this account the size comes to 0 shares">Too small</span>`;
        return `<button type="button" class="small mb-buy${real ? ' real' : ''}" data-buy="${H.esc(x.symbol)}">Buy ${p.shares}</button><small class="mu mb-buyplan">stop ${H.money(p.stop)} · risk ${H.money(p.riskUsd)}</small>`;
      };
      out.innerHTML = `<p class="mu small-print">${r.hits} buy signal${r.hits === 1 ? '' : 's'} among ${r.count} stocks on ${H.esc(r.day || '-')}${r.suggestions?.scaled ? ` · sized at your live share of the risk (${r.suggestions.scaled}% a trade)` : ''}.${r.missing.length ? ` No full daily bars for ${r.missing.length}: ${H.esc(r.missing.slice(0, 8).join(', '))}${r.missing.length > 8 ? '…' : ''}.` : ''}${r.index ? '' : ' SPY bars were not available, so the market filters could not run.'}${r.events ? ` Earnings dates: ${H.esc(r.events.source)}${r.events.without ? `; none found for ${r.events.without}, so the earnings checks skip them` : ''}.${r.events.sectorDropped ? ` ${r.events.sectorDropped} left out by the industry filter.` : ''}` : ''}</p>
        <div class="tablewrap"><table class="mb-table mb-scantable"><thead><tr><th>Symbol</th><th>Trade</th><th class="num">Close</th><th class="num">Level</th><th class="num">Strength</th><th class="num">Rel. volume</th><th class="num">ATR</th><th>Next earnings</th><th>Checks</th></tr></thead><tbody>
        ${r.rows.map(x => `<tr class="${x.ok ? 'mb-hit' : ''}"><td data-no-tr><b>${H.esc(x.symbol)}</b>${x.ok ? ' <span class="pill pos">Buy signal</span>' : ''}</td><td>${buyCell(x)}</td><td class="num">${H.money(x.close)}</td><td class="num">${x.level ? H.money(x.level) : '-'}</td><td class="num ${sgn(x.strength)}">${pct(x.strength, 2)}</td><td class="num">${x.relVol ? num(x.relVol, 1) + '×' : '-'}</td><td class="num">${x.atr && x.close ? pct(x.atr / x.close * 100) : '-'}</td><td>${x.nextEarnings ? H.esc(x.nextEarnings) + (r.events?.estimated?.includes(x.symbol) ? ' <small class="mu" title="About 91 days after the last report; no announced date">est.</small>' : '') : '<span class="mu">-</span>'}${r.events?.industry?.[x.symbol] ? `<br><small class="mu">${H.esc(r.events.industry[x.symbol])}</small>` : ''}</td><td>${checksHtml(x)}</td></tr>`).join('')}</tbody></table></div>
        <p class="mu small-print">A buy signal is a candidate, not a recommendation: most breakouts fail, and the stop is what limits the loss. Buy sends a market order; the stop, trailing stop and exits are then managed every trading day after 3:50 pm New York, and the position shows under "Momentum breakout" on Positions.</p>`;
    } catch (e) { out.innerHTML = `<p class="err">${H.esc(e.message)}</p>`; }
    btn.disabled = false;
  };
  btn.onclick = go;
  sel.onchange = () => { try { localStorage.setItem('qp_mb_buyon', sel.value); } catch { /* private mode */ } if (last) go(); };
  out.addEventListener('click', async e => {
    const b = e.target.closest('[data-buy]'); if (!b) return;
    const sym = b.dataset.buy, account = sel.value, real = account !== 'paper', p = (last?.suggestions?.setups || []).find(x => x.symbol === sym)?.plan;
    const what = `${p?.shares || ''} ${sym} at about ${H.money(p?.entry)}, stop ${H.money(p?.stop)} (${H.money(p?.riskUsd)} at risk)`;
    let body = { symbol: sym, account };
    if (real) {
      const name = H.esc(accts.find(a => a.id === account)?.name || account);
      const isLive = !!accts.find(a => a.id === account)?.live;
      const c = await H.secureConfirm({ title: isLive ? `Buy ${sym} with real money?` : `Buy ${sym} on ${accts.find(a => a.id === account)?.name || account} (the broker's paper account)?`, okText: `Buy ${sym}`, html: `<p>${H.esc(what)} on <b>${name}</b>, as a market order.</p><p class="mu small-print">The first real-money breakout trade of a day costs ${L?.cost ?? 5} credits. The stop and exits are then managed for you. Past signals do not predict this one.</p>` });
      if (!c) return;
      body = { ...body, understood: true, password: c.password, confirm: c.confirm };
    } else if (!confirm(`Buy ${what} on the paper account?`)) return;
    b.disabled = true; b.textContent = 'Buying…';
    try {
      const r = await H.api('/breakout/buy', { body });
      b.textContent = 'Bought'; b.classList.add('done');
      say(`Bought ${r.trade.shares} ${H.esc(r.trade.symbol)} at ${H.money(r.trade.price)} on ${H.esc(real ? (accts.find(a => a.id === account)?.name || account) : 'the paper account')}. Stop ${H.money(r.trade.stop)}. <a href="#/breakout?tab=${real ? 'live' : 'paper'}">See the trade</a>`, true);
    } catch (err) { b.disabled = false; b.textContent = `Buy ${p?.shares || ''}`.trim(); say(H.esc(err.message)); }
  });
}

// An SVG line of one or two equity curves.
function curveSvg(series, { h = 180 } = {}) {
  const all = series.flatMap(x => x.pts.map(p => p.equity)); if (all.length < 2) return '<p class="mu">Not enough points to draw.</p>';
  const lo = Math.min(...all), hi = Math.max(...all), W = 640, sp = hi - lo || 1;
  const line = pts => pts.map((p, i) => `${(i / Math.max(1, pts.length - 1) * W).toFixed(1)},${(h - (p.equity - lo) / sp * (h - 8) - 4).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" class="mb-curve" role="img" aria-label="${H.esc(series.map(x => x.name).join(' and '))}">${series.map((x, i) => `<polyline fill="none" class="mb-l${i}" stroke-width="2" vector-effect="non-scaling-stroke" points="${line(x.pts)}"/>`).join('')}</svg>
    <p class="small-print mb-legend">${series.map((x, i) => `<span><i class="mb-k${i}"></i>${H.esc(x.name)}</span>`).join('')}<span class="mu">${H.money(lo)} to ${H.money(hi)}</span></p>`;
}
const kpi = (t, v, cls = '', sub = '') => `<div class="stat"><span>${t}</span><b class="${cls}">${v}</b>${sub ? `<small class="mu">${sub}</small>` : ''}</div>`;

async function study(el) {
  el.innerHTML = `<div class="card"><div class="row mb-bar"><div><h2 style="margin:0">Backtest, walk-forward and fakeout filters</h2><p class="mu small-print" style="margin:2px 0 0">Costs on every fill, entries at the next open, tuned only on past windows. About 10 to 30 seconds.</p></div><button type="button" id="mbRun">Run the backtest</button></div></div><div id="mbOut"></div>`;
  const out = H.$('#mbOut', el), btn = H.$('#mbRun', el);
  btn.onclick = async () => {
    btn.disabled = true; out.innerHTML = '<div class="card"><div class="skel" role="status" aria-label="Testing"><div class="h1"></div><div class="box"></div><div class="box"></div></div><p class="mu small-print">Testing the universe over the history…</p></div>';
    try { draw(await H.api('/breakout/study', { body: {}, timeoutMs: 180e3 })); } catch (e) { out.innerHTML = `<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; }
    btn.disabled = false;
  };
  function draw(r) {
    const o = r.walkForward.stats, f = r.full.stats, c = r.criteria;
    out.innerHTML = `<div class="card mb-verdict ${c.pass ? 'ok' : 'no'}"><h2 style="margin:0">${c.pass ? 'Passes the criteria you set, so far' : 'Does not pass the criteria you set'}</h2>
        <p class="mu small-print" style="margin:4px 0 10px">${c.pass ? 'A pass is a reason to paper trade, not to expect the same live. Past results are not a forecast.' : 'Revise the rules or drop the strategy; loosening the thresholds after seeing the results defeats the test.'}</p>
        <ul class="mb-crit">${c.rows.map(x => `<li class="${x.ok ? 'ok' : 'no'}"><span>${x.ok ? '✓' : '✕'} ${H.esc(x.label)}${x.note ? ` <small class="mu">(${H.esc(x.note)})</small>` : ''}</span><b>${x.value == null ? '-' : H.esc(String(x.value))}</b></li>`).join('')}</ul></div>
      ${r.tips?.length ? `<div class="card"><h2>What to try next</h2><ul class="mb-tips">${r.tips.map(t => `<li>${H.esc(t.text)}</li>`).join('')}</ul><p class="mu small-print">From this test's own numbers. Change one thing at a time and test again; a change that only helps the whole history is likely luck.</p></div>` : ''}
      <div class="card"><h2>Out of sample (walk-forward)</h2><div class="stats mb-kpis">${kpi('Trades', o.trades, '', o.enough ? '' : `under the ${r.settings.minTrades} needed`)}${kpi('Expectancy', num(o.expectancyR) + ' R', sgn(o.expectancyR), H.money(o.expectancy) + ' a trade')}${kpi('Profit factor', num(o.profitFactor))}${kpi('Win rate', pct(o.winRate))}${kpi('Largest drawdown', pct(o.maxDrawdownPct), 'neg')}${kpi('Avg win / loss', `${num(o.avgWinR)} / ${num(o.avgLossR)} R`)}</div>
        ${curveSvg([{ name: 'Out-of-sample trades, compounded at the risk per trade', pts: r.walkForward.curve }])}</div>
      <div class="card"><h2>Whole history, the settings as they are</h2><p class="mu small-print">In sample: this includes the periods the walk-forward tuned on, so it flatters the rules. Judge by the out-of-sample numbers above.</p>
        <div class="stats mb-kpis">${kpi('Trades', f.trades)}${kpi('Expectancy', num(f.expectancyR) + ' R', sgn(f.expectancyR))}${kpi('Profit factor', num(f.profitFactor))}${kpi('Total return', pct(f.totalReturnPct), sgn(f.totalReturnPct))}${kpi('Largest drawdown', pct(f.maxDrawdownPct), 'neg')}${kpi('Time in the market', pct(f.exposurePct))}</div>
        ${curveSvg([{ name: 'Equity, whole history', pts: r.full.curve }])}
        <p class="mu small-print">${r.symbols} stocks tested${r.missing.length ? `, ${r.missing.length} without full bars left out` : ''}. The risk module vetoed ${r.full.vetoCount} orders.</p></div>
      <div class="card"><h2>Walk-forward windows</h2><div class="tablewrap"><table class="mb-table"><thead><tr><th>Test window</th><th class="num">Chosen lookback</th><th class="num">Chosen rel. volume</th><th class="num">Training expectancy</th><th class="num">Test trades</th><th class="num">Test expectancy</th></tr></thead><tbody>
        ${r.walkForward.windows.map(w => `<tr><td>${H.esc(w.from)} to ${H.esc(w.to || 'now')}</td><td class="num">${w.lookback}</td><td class="num">${w.relVol}×</td><td class="num">${num(w.trainExpectancyR)} R</td><td class="num">${w.testTrades}</td><td class="num ${sgn(w.testExpectancyR)}">${num(w.testExpectancyR)} R</td></tr>`).join('')}</tbody></table></div>
        <p class="mu small-print">Each window tries ${B.GRID.lookback.length * B.GRID.relVol.length} combinations on the training days only, with a ${B.PENALTY_R} R penalty for each setting moved away from yours.</p></div>
      <div class="card"><h2>Fakeout filters, one at a time</h2><div class="tablewrap"><table class="mb-table"><thead><tr><th>Filter</th><th>Now</th><th class="num">Trades on / off</th><th class="num">Expectancy on / off</th><th class="num">Profit factor on / off</th><th>After costs</th></tr></thead><tbody>
        ${r.filters.rows.map(x => `<tr><td>${H.esc(x.label)}</td><td>${x.enabled ? '<span class="pill">On</span>' : '<span class="pill">Off</span>'}</td><td class="num">${x.on.trades} / ${x.off.trades}</td><td class="num">${num(x.on.expectancyR)} / ${num(x.off.expectancyR)} R</td><td class="num">${num(x.on.profitFactor)} / ${num(x.off.profitFactor)}</td><td>${x.on.trades ? (x.helps ? '<span class="pos">Helps</span>' : '<span class="neg">Does not help</span>') : '<span class="mu">No trades with it on</span>'}</td></tr>`).join('')}</tbody></table></div>
        <p class="mu small-print">Measured on the whole history, so treat small differences as noise.</p></div>
      <div class="card"><h2>Recent trades in the test</h2><div class="tablewrap"><table class="mb-table"><thead><tr><th>Symbol</th><th>Entry</th><th>Exit</th><th class="num">Entry price</th><th class="num">Exit price</th><th class="num">R</th><th class="num">P&amp;L</th><th>Why it closed</th></tr></thead><tbody>
        ${r.full.trades.slice(-40).reverse().map(t => `<tr><td data-no-tr><b>${H.esc(t.symbol)}</b></td><td>${H.esc(t.entryDay)}</td><td>${H.esc(t.exitDay)}</td><td class="num">${H.money(t.entry)}</td><td class="num">${H.money(t.exit)}</td><td class="num ${sgn(t.r)}">${num(t.r)}</td><td class="num ${sgn(t.pnl)}">${H.money(t.pnl)}</td><td>${H.esc(t.why)}</td></tr>`).join('') || '<tr><td colspan="8" class="mu">No trades with these settings.</td></tr>'}</tbody></table></div></div>`;
  }
}

async function paper(el, d) {
  const s = d.settings, st = d.paper.stats;
  el.innerHTML = `<div class="card"><div class="row mb-bar"><div><h2 style="margin:0">Paper trading</h2><p class="mu small-print" style="margin:2px 0 0">${s.paperOn ? `On since ${H.esc(d.lock?.since || '-')}. It runs every trading day after 3:50 pm New York on your paper account, and the criteria are locked.` : 'Off. Turn it on in Settings; it trades only the paper account.'}</p></div>
      ${s.paperOn ? '<button type="button" id="mbPaperRun">Run now</button>' : '<a href="#/breakout?tab=settings"><button type="button">Open the settings</button></a>'}</div><div id="mbPaperMsg" role="status"></div></div>
    <div class="card"><h2>Open trades</h2><div class="tablewrap"><table class="mb-table"><thead><tr><th>Symbol</th><th>Since</th><th class="num">Shares</th><th class="num">Entry</th><th class="num">Stop</th><th class="num">Level</th><th class="num">Target</th></tr></thead><tbody>
      ${d.paper.open.map(t => `<tr><td data-no-tr><b>${H.esc(t.symbol)}</b></td><td>${H.esc(t.entry_day)}</td><td class="num">${t.shares}</td><td class="num">${H.money(t.entry)}</td><td class="num">${H.money(t.stop)}</td><td class="num">${H.money(t.level)}</td><td class="num">${t.target ? H.money(t.target) : '-'}</td></tr>`).join('') || '<tr><td colspan="7" class="mu">No open paper trades.</td></tr>'}</tbody></table></div>
      <p class="mu small-print">These positions show under "Momentum breakout" on the Positions page when it is grouped by strategy.</p></div>
    <div class="card"><h2>Closed trades</h2><div class="stats mb-kpis">${kpi('Trades', st.trades)}${kpi('Win rate', pct(st.winRate))}${kpi('Expectancy', st.trades ? num(st.expectancyR) + ' R' : '-', sgn(st.expectancyR))}${kpi('P&amp;L', H.money(st.pnl), sgn(st.pnl))}</div>
      <div class="tablewrap"><table class="mb-table"><thead><tr><th>Symbol</th><th>Entry</th><th>Exit</th><th class="num">R</th><th class="num">P&amp;L</th><th>Why</th></tr></thead><tbody>
      ${d.paper.closed.map(t => `<tr><td data-no-tr><b>${H.esc(t.symbol)}</b></td><td>${H.esc(t.entry_day)}</td><td>${H.esc(t.exit_day || '-')}</td><td class="num ${sgn(t.r)}">${num(t.r)}</td><td class="num ${sgn(t.pnl)}">${H.money(t.pnl)}</td><td>${H.esc(t.why || '')}</td></tr>`).join('') || '<tr><td colspan="6" class="mu">None yet.</td></tr>'}</tbody></table></div>
      <p class="mu small-print">The drift check against the backtest needs at least 10 closed paper trades; it shows on the Backtest tab.</p></div>`;
  const b = H.$('#mbPaperRun', el);
  if (b) b.onclick = async () => {
    b.disabled = true; const m = H.$('#mbPaperMsg', el); m.textContent = 'Running…';
    try { const r = await H.api('/breakout/paper/run', { body: {}, timeoutMs: 180e3 }); m.className = 'ok'; m.textContent = `${r.entries.length} bought, ${r.exits.length} closed, ${r.vetoes.length} vetoed by the risk module.`; setTimeout(() => H.render(), 1500); }
    catch (e) { m.className = 'err'; m.textContent = e.message; }
    b.disabled = false;
  };
}

// Live (MB-10): the member's own brokerage account, at a fraction of the paper risk per trade, after every
// check passes. Each day it opens new trades costs credits (the price is set in Admin); exits always run.
async function live(el, d) {
  let L; try { L = await H.api('/breakout/live'); } catch (e) { el.innerHTML = `<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; return; }
  const on = L.live.on, rec = L.record, st = rec.stats;
  const checks = `<ul class="mb-livechecks">${L.checks.map(c => `<li class="${c.ok ? 'mb-ck-ok' : 'mb-ck-no'}"><span aria-hidden="true">${c.ok ? '✓' : '○'}</span><div><b>${H.esc(c.label)}</b>${c.ok || !c.note ? '' : `<small class="mu">${H.esc(c.note)}</small>`}</div><span class="sr-only">${c.ok ? 'done' : 'not yet'}</span></li>`).join('')}</ul>`;
  el.innerHTML = `<div class="card"><div class="row mb-bar"><div><h2 style="margin:0">Live with real money</h2>
      <p class="mu small-print" style="margin:2px 0 0">${on ? `On since ${H.esc(L.live.since || '-')} on <b>${H.esc(L.live.account)}</b> at ${L.live.scalePct}% of the paper risk per trade. It runs every trading day after 3:50 pm New York.` : 'Off. Every check below must pass first.'}</p></div>
      ${on ? '<button type="button" class="ghost" id="mbLiveOff">Turn live off</button>' : ''}</div>
      <div class="mb-livegrid"><div><h3>Before it can start</h3>${checks}</div>
      <div><h3>What it costs</h3><p><b>${L.cost}</b> credit${L.cost === 1 ? '' : 's'} for each trading day it opens new trades. Days with nothing to buy, and every exit, are free. You have <b>${L.credits}</b>.</p>
        <p class="mu small-print">Without enough credits it opens nothing new that day and says so in the journal; open trades keep their stops and exits. <a href="#/billing">Credits and plans</a></p>
        ${on ? '' : `<form id="mbLiveForm" class="mb-liveform">
          <label>Account<select name="account" ${L.accounts.length ? '' : 'disabled'}>${L.accounts.length ? L.accounts.map(a => `<option value="${H.esc(a.id)}"${a.id === L.live.account ? ' selected' : ''}>${H.esc(a.name)}${a.live ? ' (real money)' : ' (the broker\'s paper account)'}</option>`).join('') : '<option>Connect a brokerage account first</option>'}</select></label>
          <label>Size<select name="scalePct">${L.scales.map(p => `<option value="${p}"${p === L.live.scalePct ? ' selected' : ''}>${p}% of the paper risk per trade${p === 25 ? ' (start here)' : ''}</option>`).join('')}</select></label>
          <label class="check"><input type="checkbox" name="understood"> I understand this places real orders on my account, can lose money, and that a backtest or paper result does not predict live results.</label>
          <button type="submit" ${L.ready ? '' : 'disabled'}>Turn on live</button>${L.ready ? '' : '<small class="mu">Available when every check passes.</small>'}</form>`}
        <div id="mbLiveMsg" role="status"></div></div></div></div>
    <div class="card"><h2>Live trades</h2><div class="stats mb-kpis">${kpi('Closed', st.trades)}${kpi('Win rate', st.trades ? pct(st.winRate) : '-')}${kpi('Expectancy', st.trades ? num(st.expectancyR) + ' R' : '-', sgn(st.expectancyR))}${kpi('P&amp;L', st.trades ? H.money(st.pnl) : '-', sgn(st.pnl))}</div>
      ${rec.open.length || rec.closed.length ? `<div class="tablewrap"><table class="mb-table"><thead><tr><th>Symbol</th><th>Account</th><th>Entry day</th><th class="num">Shares</th><th class="num">Entry</th><th class="num">Stop</th><th>Status</th><th class="num">R</th></tr></thead><tbody>
        ${[...rec.open, ...rec.closed].map(t => `<tr><td data-no-tr><b>${H.esc(t.symbol)}</b></td><td>${H.esc(t.account)}</td><td>${H.esc(t.entry_day)}</td><td class="num">${t.shares}</td><td class="num">${H.money(t.entry)}</td><td class="num">${t.status === 'open' ? H.money(t.stop) : '-'}</td><td>${t.status === 'open' ? 'open' : H.esc(t.why || 'closed')}</td><td class="num ${sgn(t.r)}">${t.status === 'open' ? '-' : num(t.r)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mu">No live trades yet.</p>'}
      <p class="mu small-print">Orders go through the same guardrails as every other order: the kill switch, the daily loss stop and your limits (Risk controls). Turning live off stops new trades; open ones keep their stops until they close, or sell them on Positions.</p></div>`;
  const msg = (t, ok) => { const m = H.$('#mbLiveMsg', el); m.className = ok ? 'ok' : 'err'; m.textContent = t; };
  const f = H.$('#mbLiveForm', el);
  if (f) f.onsubmit = async e => {
    e.preventDefault();
    if (!f.understood.checked) return msg('Tick the box to confirm you understand the risk.');
    const c = await H.secureConfirm({ title: 'Trade momentum breakout with real money?', okText: 'Turn on live', html: `<p>It will buy and sell on <b>${H.esc(f.account.value)}</b> at ${H.esc(f.scalePct.value)}% of your paper risk per trade, costing ${L.cost} credits on each day it opens trades.</p>` });
    if (!c) return;
    try { await H.api('/breakout/live/on', { body: { account: f.account.value, scalePct: +f.scalePct.value, understood: true, password: c.password, confirm: c.confirm } }); H.render(); }
    catch (err) { msg(err.message); }
  };
  const off = H.$('#mbLiveOff', el);
  if (off) off.onclick = async () => {
    if (!confirm('Turn live off? No new trades; open live trades keep their stops until they close.')) return;
    try { await H.api('/breakout/live/off', { body: {} }); H.render(); } catch (err) { msg(err.message); }
  };
}

function fieldHtml(f, v, locked) {
  const dis = f.needs || f.locked || locked, id = 'mb_' + f.k;
  const note = f.needs ? `<span class="pill mb-needs">Needs ${H.esc(f.needs)}</span>` : f.locked ? `<span class="mu small-print">${H.esc(f.locked)}</span>` : locked ? '<span class="mu small-print">Locked during the paper run</span>' : '';
  if (f.type === 'bool') return `<label class="mb-f mb-bool${dis ? ' off' : ''}" for="${id}"><input type="checkbox" id="${id}" name="${f.k}"${v ? ' checked' : ''}${dis ? ' disabled' : ''}><span>${H.esc(f.label)}</span>${note}</label>`;
  if (f.type === 'pick') return `<label class="mb-f${dis ? ' off' : ''}" for="${id}"><span>${H.esc(f.label)}</span><select id="${id}" name="${f.k}"${dis ? ' disabled' : ''}>${f.options.map(([k, t]) => `<option value="${H.esc(String(k))}"${String(k) === String(v) ? ' selected' : ''}>${H.esc(t)}</option>`).join('')}</select>${note}</label>`;
  if (f.type === 'list' || f.type === 'words') return `<label class="mb-f${dis ? ' off' : ''}" for="${id}"><span>${H.esc(f.label)}</span><input id="${id}" name="${f.k}" value="${H.esc((v || []).join(', '))}" autocomplete="off" spellcheck="false"${dis ? ' disabled' : ''} placeholder="${H.esc(f.placeholder || 'AAPL, MSFT')}">${note}</label>`;
  return `<label class="mb-f${dis ? ' off' : ''}" for="${id}"><span>${H.esc(f.label)}</span><input type="number" id="${id}" name="${f.k}" value="${dis && f.needs ? '' : v}" min="${f.min ?? ''}" max="${f.max ?? ''}" step="${f.step ?? 'any'}" inputmode="decimal"${dis ? ' disabled' : ''}>${note}</label>`;
}

function settings(el, d) {
  const s = d.settings, lockKeys = new Set(d.lock ? Object.keys(d.lock.criteria) : []);
  el.innerHTML = `<form id="mbSet" class="mb-set" novalidate><p class="mu small-print">Every value is a starting point to test, not a recommendation. Settings that need data this app does not have yet are shown switched off.</p>
    <div class="mb-groups">${B.GROUPS.map((g, i) => `<details class="card mb-group"${i < 3 ? ' open' : ''}><summary><h2>${H.esc(g.title)}</h2></summary><div class="mb-fields">${g.fields.map(f => fieldHtml(f, s[f.k], lockKeys.has(f.k))).join('')}</div></details>`).join('')}</div>
    <div class="mb-save"><span class="mu small-print" id="mbSetMsg" role="status"></span><button type="button" class="ghost" id="mbDefaults">Defaults</button><button>Save settings</button></div></form>`;
  const f = H.$('#mbSet', el), msg = H.$('#mbSetMsg', el);
  f.oninput = () => { msg.textContent = 'Unsaved changes'; };
  H.$('#mbDefaults', el).onclick = () => { for (const fl of B.FIELDS) { const i = f.elements[fl.k]; if (!i || i.disabled) continue; if (fl.type === 'bool') i.checked = !!fl.d; else if (fl.type === 'list' || fl.type === 'words') i.value = (fl.d || []).join(', '); else i.value = fl.d; } msg.textContent = 'Defaults filled in; not saved yet'; };
  f.onsubmit = async e => {
    e.preventDefault();
    const v = {}; for (const fl of B.FIELDS) { const i = f.elements[fl.k]; if (!i) continue; v[fl.k] = fl.type === 'bool' ? i.checked : i.value; }
    if (v.paperOn && !s.paperOn && !confirm('Turn on the daily paper run? It places orders on your paper account only, and the success criteria stay locked until you turn it off.')) return;
    try { await H.api('/breakout/settings', { method: 'PUT', body: { settings: v } }); msg.className = 'ok small-print'; msg.textContent = 'Saved.'; setTimeout(() => H.render(), 600); }
    catch (x) { msg.className = 'err small-print'; msg.textContent = x.message; }
  };
}

function journal(el, d) {
  const what = { signal: 'Signal', veto: 'Vetoed', order: 'Order', exit: 'Exit', run: 'Daily run', error: 'Problem' };
  const line = x => {
    const t = x.detail || {};
    if (x.kind === 'signal') return `close ${H.money(t.close)} above ${H.money(t.level)}, ${num(t.relVol, 1)}× volume, ${pct(t.strength, 2)} strength`;
    if (x.kind === 'veto') return (t.why || []).join('; ');
    if (x.kind === 'order') return `bought ${t.shares} at ${H.money(t.price)}, stop ${H.money(t.stop)}`;
    if (x.kind === 'exit') return `${t.why}, ${H.money(t.price)}, ${num(t.r)} R`;
    if (x.kind === 'run') return `${t.entries} bought, ${t.exits} closed, ${t.vetoes} vetoed, ${t.candidates} candidates`;
    return t.error || '';
  };
  el.innerHTML = `<div class="card"><h2>Journal</h2><p class="mu small-print">Every signal, order, veto and exit of the paper run, newest first.</p>
    <ul class="mb-journal">${d.journal.map(x => `<li class="k-${H.esc(x.kind)}"><span class="pill">${what[x.kind] || H.esc(x.kind)}</span><b data-no-tr>${H.esc(x.symbol || '')}</b><span>${H.esc(line(x))}</span><time class="mu small-print">${new Date(x.at).toLocaleString()}</time></li>`).join('') || '<li class="mu">Nothing yet. The journal fills once paper trading runs.</li>'}</ul></div>`;
}
