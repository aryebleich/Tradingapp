// Backtest, Bots and QuantConnect (#/backtest, #/bots, #/quantconnect).
// Moved out of public/app.js (APP-01) so the first page load is smaller: loaded the first time one of
// these pages opens (lazyRoutes in app.js). `h` is the app's page kit: ME, CFG and the theme are read
// through it (they change while the app runs), the rest are the app's own helpers.
let h, routes, $, $$, accountOptions, accounts, act, api, cls, drawChart, esc, form, isPaid, num, pct, preBuyCard, render;
export function setup(kit) {
  if (h) return;
  h = kit; routes = kit.routes;
  ({ $, $$, accountOptions, accounts, act, api, cls, drawChart, esc, form, isPaid, num, pct, preBuyCard, render } = kit);
}
// Spread and slippage per side (SIMCOST-01); our own round numbers, not a broker's quote.
const COSTS = [['Low: big ETFs and stocks (0.03%)', 0.03], ['Normal (0.15%)', 0.15], ['Thin stock (0.5%)', 0.5]];
function resultHtml(r) {
  const m = r.m, p = r.projection, w = r.walkForward;
  return `<div class="card"><h2>${esc(r.symbol)} results ${r.source === 'synthetic' ? '<span class="pill warn">synthetic data</span>' : ''}</h2>
    <div class="stats">
      <div class="stat"><span>Total return</span><b class="${cls(m.ret)}">${pct(m.ret)}</b></div>
      <div class="stat"><span>Buy & hold</span><b class="${cls(m.bh)}">${pct(m.bh)}</b></div>
      <div class="stat"><span>CAGR</span><b class="${cls(m.cagr)}">${pct(m.cagr)}</b></div>
      <div class="stat"><span>Max drawdown</span><b class="${cls(-m.dd)}">-${num(m.dd, 1)}%</b></div>
      <div class="stat"><span>Sharpe / Sortino</span><b>${num(m.sharpe)} / ${num(m.sortino)}</b></div>
      <div class="stat"><span>Volatility</span><b>${num(m.vol, 1)}%</b></div>
      <div class="stat"><span>Trades / win rate</span><b>${m.trades} / ${num(m.win, 0)}%</b></div>
      <div class="stat"><span>Profit factor</span><b>${num(m.profitFactor)}</b></div>
      <div class="stat"><span>Time in market</span><b>${num(m.exposure, 0)}%</b></div>
    </div>
    <canvas id="btc"></canvas><p class="mu" style="font-size:var(--t-xs)">Colored line: strategy. Grey: buy & hold. Dashed: starting capital. ${r.holding ? 'Currently in a position.' : 'Currently flat.'}</p></div>
  <div class="grid">
    ${p ? `<div class="card"><h2>Projected next-year return</h2>
      <p class="mu" style="font-size:var(--t-sm)">2,000 simulated years built by resampling this strategy's own daily returns. A range of outcomes, not a promise.</p>
      <div class="stats">
        <div class="stat"><span>Bad year (5th pct)</span><b class="${cls(p.p5)}">${pct(p.p5)}</b></div>
        <div class="stat"><span>Typical (median)</span><b class="${cls(p.median)}">${pct(p.median)}</b></div>
        <div class="stat"><span>Good year (95th)</span><b class="${cls(p.p95)}">${pct(p.p95)}</b></div>
        <div class="stat"><span>Chance of a loss</span><b>${num(p.probLoss, 0)}%</b></div>
      </div>
      ${p.odds ? `<h3>Odds of a deep drop within the year</h3><table class="slim"><tr><th>Falls this far from its high</th><th class="num">Chance</th></tr>${[10, 20, 30, 50].map(x => `<tr><td>${x}%${x === 50 ? ' (half gone, "ruin")' : ''}</td><td class="num">${p.odds[x] > 0 && p.odds[x] < 1 ? 'under 1' : num(p.odds[x], 0)}%</td></tr>`).join('')}</table>
      <p class="mu" style="font-size:var(--t-sm)">The typical simulated year falls ${num(p.typicalDrop, 1)}% at its worst. A 50% loss needs a 100% gain to recover. The simulation only knows days that were in this test, so a worse market than those can do more damage.</p>` : ''}</div>` : ''}
    ${w ? `<div class="card"><h2>Walk-forward check</h2><p class="mu" style="font-size:var(--t-sm)">Beat buy & hold in ${num(w.beatRate, 0)}% of out-of-sample periods.</p>
      <div class="tablewrap"><table><tr><th>Period</th><th>Strategy</th><th>Buy & hold</th><th>Max DD</th></tr>
      ${w.folds.map(x => `<tr><td>${esc(x.from)} → ${esc(x.to)}</td><td class="${cls(x.ret)}">${pct(x.ret)}</td><td class="${cls(x.bh)}">${pct(x.bh)}</td><td>-${num(x.dd, 1)}%</td></tr>`).join('')}</table></div></div>` : ''}
  </div>
  <div class="card"><h2>Trades</h2><div class="tablewrap"><table><tr><th>Entry</th><th>Exit</th><th>Buy</th><th>Sell</th><th>P/L</th><th>Reason</th></tr>
    ${r.trades.slice().reverse().map(t => `<tr><td>${esc(t.entryDate)}</td><td>${esc(t.exitDate)}</td><td>${num(t.entry)}</td><td>${num(t.exit)}</td><td class="${cls(t.pnlPct)}">${pct(t.pnlPct)}</td><td>${esc(t.reason)}</td></tr>`).join('') || '<tr><td colspan="6" class="mu">No closed trades</td></tr>'}
  </table></div></div>`;
}
function optimizeHtml(o) {
  return `<div class="card"><h2>Optimizer (${o.runs} combinations)</h2><p class="mu">${esc(o.note)}</p><div class="tablewrap"><table>
    <tr><th>Entry</th><th>Exit</th><th>In-sample Sharpe</th><th>In-sample return</th><th>Out-of-sample Sharpe</th><th>Out-of-sample return</th></tr>
    ${o.best.map(b => `<tr><td><code>${esc(b.entry)}</code></td><td><code>${esc(b.exit)}</code></td><td>${num(b.inSharpe)}</td><td class="${cls(b.inRet)}">${pct(b.inRet)}</td><td>${num(b.oosSharpe)}</td><td class="${cls(b.oosRet)}">${pct(b.oosRet)}</td></tr>`).join('')}
  </table></div></div>`;
}

export function registerLabs(own, kit) {
  setup(kit);
  // ---------- backtest + AI builder ----------
  own.backtest = async (view, q) => {
    h.cfg() || h.setCfg(await api('/config'));
    const s = JSON.parse(sessionStorage.getItem('qp_strategy') || 'null') || { symbol: 'SPY', ...h.cfg().presets['SMA cross'], sl: 0, tp: 0, ts: 0, size: 100 };
    view.innerHTML = `
    <h1>Backtest</h1>
    ${h.cfg().marketData ? '' : '<div class="banner">No market-data key on the server: backtests use synthetic prices until you connect Alpaca in Settings.</div>'}
    <div class="card"><h2>Describe a strategy in plain English ${h.cfg().ai ? `<span class="pill">AI · ${esc(h.cfg().aiModel?.free ? 'free' : 'Claude')}</span>` : ''}</h2>
      <div class="row"><label style="flex:4">Idea<input id="idea" placeholder="Buy AAPL when RSI is under 30, stop at 8%"></label><button id="build">Build rules</button></div><div class="err"></div><p id="explain" class="mu"></p></div>
    <form class="card" id="bt">
      <div class="row">
        <label>Symbol<input name="symbol" value="${esc(s.symbol)}"></label>
        <label>Start<input name="start" type="date" value="${s.start || '2016-01-01'}"></label>
        <label>Capital<input name="capital" type="number" value="${s.capital || 10000}"></label>
        <label>Preset<select id="preset"><option value="">-</option>${Object.keys(h.cfg().presets).map(k => `<option>${esc(k)}</option>`).join('')}</select></label>
      </div>
      <div class="row">
        <label style="flex:1 1 300px">Entry rules (all must be true)<textarea name="entry">${esc(s.entry)}</textarea></label>
        <label style="flex:1 1 300px">Exit rules (any)<textarea name="exit">${esc(s.exit)}</textarea></label>
      </div>
      <div class="row">
        <label>Stop loss %<input name="sl" type="number" step="any" value="${s.sl || 0}"></label>
        <label>Take profit %<input name="tp" type="number" step="any" value="${s.tp || 0}"></label>
        <label>Trailing stop %<input name="ts" type="number" step="any" value="${s.ts || 0}"></label>
        <label>Position size %<input name="size" type="number" value="${s.size || 100}"></label>
        <label>Trading costs<select id="costSet"><option value="">My own number</option>${COSTS.map(([n, v]) => `<option value="${v}" ${+(s.cost ?? 0.15) === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Cost per side %<input name="cost" type="number" step="any" min="0" value="${esc(s.cost ?? 0.15)}"></label>
      </div>
      <p class="mu" style="font-size:var(--t-xs)">Indicators: Close, SMA(n), EMA(n), RSI(n), BBU(n,k), BBL(n,k), HIGH(n), LOW(n), ROC(n), MACD(f,s), MACDSIG(f,s,sig). Ops: &gt; &lt; &gt;= &lt;= crosses_above crosses_below.
      Optimizer: put choices in braces, e.g. <code>SMA({10,20,50}) crosses_above SMA({100,200})</code>.</p>
      <button>Run backtest</button> <button type="button" class="ghost" id="save">Save strategy</button> <span class="mu small-print" id="optCost" hidden></span><div class="err"></div>
    </form>
    <div id="result"></div>`;
    const f = $('#bt', view);
    // Rules with choices in braces run the optimizer, which costs credits (PRICE-02): the cost shows next to Run.
    const optNote = () => { const el = $('#optCost', view); if (!el) return; if (/\{/.test(f.entry.value + f.exit.value)) import('../credit-cost.js').then(CC => CC.showCost(el, api, 'optimize')).then(t => { if (t) el.textContent = 'Optimizer: ' + t.charAt(0).toLowerCase() + t.slice(1); }); else el.hidden = true; };
    f.entry.addEventListener('input', optNote); f.exit.addEventListener('input', optNote); optNote();
    $('#costSet', view).onchange = e => { if (e.target.value) { f.cost.value = e.target.value; f.cost.dispatchEvent(new Event('input', { bubbles: true })); } };
    f.cost.addEventListener('input', () => { $('#costSet', view).value = COSTS.some(c => c[1] === +f.cost.value) ? String(+f.cost.value) : ''; });
    $('#preset', view).onchange = e => { const p = h.cfg().presets[e.target.value]; if (p) { f.entry.value = p.entry; f.exit.value = p.exit; optNote(); } };
    act($('#build', view), async () => {
      const r = await api('/ai/strategy', { body: { prompt: $('#idea', view).value } });
      f.symbol.value = r.symbol; f.entry.value = r.entry; f.exit.value = r.exit; f.sl.value = r.stopLoss; f.tp.value = r.takeProfit; f.ts.value = r.trailingStop; optNote();
      $('#explain', view).textContent = `${r.name}: ${r.explanation}`;
      return 'Rules filled in below. Run the backtest to check them.';
    });
    act($('#save', view), async () => {
      const name = prompt('Name this strategy', f.symbol.value + ' strategy'); if (!name) return;
      await api('/strategies', { body: { ...form(f), name } }); return 'Saved. Deploy it from Strategies & Bots.';
    });
    act($('button', f), async () => {
      const body = form(f); sessionStorage.setItem('qp_strategy', JSON.stringify(body));
      const r = await api('/backtest', { body });
      $('#result', view).innerHTML = r.optimize ? optimizeHtml(r.optimize) : resultHtml(r);
      if (!r.optimize) drawChart($('#btc', view), r.curve.map(x => x.eq), { base: +body.capital, compare: r.curve.map(x => x.bh) });
    });
    // Edit while you look: after the first run, changing any input re-runs the backtest.
    let ran = false, tmr;
    f.addEventListener('submit', e => e.preventDefault());
    $('button', f).addEventListener('click', () => (ran = true));
    f.addEventListener('input', () => { if (!ran) return; clearTimeout(tmr); tmr = setTimeout(() => { if (f.isConnected && /^#\/(strategies\/)?backtest/.test(location.hash)) $('button', f).click(); }, 700); });
    if (q.get('run')) $('button', f).click();
  };
  // ---------- saved strategies / bots ----------
  own.bots = async view => {
    const [list, accts] = await Promise.all([api('/strategies'), accounts()]);
    h.cfg() || h.setCfg(await api('/config').catch(() => ({})));
    const freqName = { daily: 'daily', '1Hour': 'hourly', '15Min': 'every 15 min' };
    view.innerHTML = `<h1>Strategies & Bots</h1>
    <div class="banner">A deployed bot checks its rules once a day shortly before the 4 pm New York close, or every hour or 15 minutes, and buys or sells on the chosen account. Crypto bots (e.g. BTC/USD) run around the clock. Text BOTS to see them, PAUSE &lt;PIN&gt; to stop all, or use the kill switch on the Risk page.</div>
    <div class="card tablewrap"><table><tr><th>Name</th><th>Symbol</th><th>Entry</th><th>Exit</th><th>Running on</th><th>Last action</th><th></th></tr>
    ${list.map(s => `<tr data-id="${s.id}"><td>${esc(s.name)}${s.public ? ' <span class="pill">published</span>' : ''}</td><td>${esc(s.symbol)}</td><td><code>${esc(s.entry)}</code></td><td><code>${esc(s.exit)}</code></td>
      <td>${s.deployed ? `<span class="pill ${s.deployed === 'paper' ? '' : 'warn'}">${esc(s.deployed)} · ${freqName[s.freq || 'daily']}</span>` : '<span class="mu">off</span>'}</td><td>${esc(s.last_action || '')}</td>
      <td class="nowrap"><button class="small ghost" data-do="test">Backtest</button> ${s.deployed ? '<button class="small danger" data-do="stop">Stop</button>' : '<button class="small" data-do="run">Run…</button>'} <button class="small ghost" data-do="pub">${s.public ? 'Unpublish' : 'Publish'}</button> <button class="small ghost" data-do="del">Delete</button></td></tr>
      <tr class="runrow" data-for="${s.id}" hidden><td colspan="7"><form class="row"><label>Account<select name="account">${accountOptions(accts, 'paper', isPaid(h.me()))}</select></label>
        <label>Check<select name="freq"><option value="daily">Once a day, before the close</option><option value="1Hour" ${h.cfg().marketData ? '' : 'disabled'}>Every hour</option><option value="15Min" ${h.cfg().marketData ? '' : 'disabled'}>Every 15 minutes</option></select></label><button data-do="deploy">Start bot</button></form></td></tr>`).join('') || '<tr><td colspan="7" class="mu">Save a strategy from the Backtest page, the AI assistant or the Marketplace.</td></tr>'}
    </table><div class="err" id="botErr"></div></div>`;
    $$('button[data-do]', view).forEach(b => (b.onclick = async e => {
      e.preventDefault();
      const tr = b.closest('tr'), id = tr.dataset.id || tr.dataset.for, s = list.find(x => x.id == id), d = b.dataset.do;
      try {
        if (d === 'test') { sessionStorage.setItem('qp_strategy', JSON.stringify(s)); location.hash = '#/backtest?run=1'; return; }
        if (d === 'run') {
          const r = $(`tr[data-for="${id}"]`, view); r.hidden = !r.hidden;
          // The bot buys this symbol: its company card above the Start button (never holds it up).
          if (!r.hidden && !$('.botcard', r)) { const c = document.createElement('div'); c.className = 'botcard qcard'; $('td', r).prepend(c); preBuyCard(c, s.symbol, { compact: true }); }
          return;
        }
        if (d === 'del') { if (!confirm('Delete?')) return; await api('/strategies/' + id, { method: 'DELETE' }); }
        else if (d === 'pub') {
          const desc = s.public ? undefined : prompt('Describe this strategy for others (optional)', s.description || '');
          if (!s.public && desc === null) return;
          await api(`/market/strategies/${id}/publish`, { body: { public: !s.public, description: desc } });
        } else if (d === 'deploy') {
          const f = form(b.closest('form'));
          if (f.account !== 'paper' && !confirm('This bot will place orders on that account automatically. Continue?')) return;
          await api(`/strategies/${id}/deploy`, { body: f });
        } else await api(`/strategies/${id}/deploy`, { body: { account: null } });
        render();
      } catch (e) { $('#botErr', view).textContent = e.message; }
    }));
  };
  // ---------- QuantConnect ----------
  own.quantconnect = async view => {
    const integ = await api('/integrations');
    if (!integ.quantconnect.connected) {
      view.innerHTML = `<h1>Cloud algorithms</h1><div class="card"><p>Run full LEAN algorithms (Python or C#, multi-asset, universe selection, options, futures) in QuantConnect's cloud with institutional data.</p>
        <p class="mu">Connect your QuantConnect user id and API token in <a href="#/settings">Settings</a>. Find them at quantconnect.com → Account → API Access.</p></div>`;
      return;
    }
    const [projects, templates] = await Promise.all([api('/qc/projects'), api('/qc/templates')]);
    view.innerHTML = `<h1>Cloud algorithms</h1>
    <form class="card" id="newp"><h2>New cloud project</h2>
      <div class="row"><label>Template<select name="template">${templates.map(t => `<option>${esc(t)}</option>`).join('')}<option value="">Paste my own code…</option></select></label><label>Name<input name="name" placeholder="My algorithm"></label></div>
      <label>Python code (only when pasting your own)<textarea name="code" rows="8" placeholder="from AlgorithmImports import *"></textarea></label>
      <button>Create project</button><div class="err"></div></form>
    <div class="card"><h2>Your projects</h2><div class="tablewrap"><table><tr><th>Name</th><th>Language</th><th>Modified</th><th></th></tr>
      ${projects.map(p => `<tr data-id="${p.id}"><td>${esc(p.name)}</td><td>${esc(p.language)}</td><td>${esc(p.modified)}</td><td><button class="small" data-do="run">Backtest</button> <button class="small ghost" data-do="list">Results</button></td></tr>`).join('')}
    </table></div><div class="err" id="qcErr"></div></div><div id="qcOut"></div>`;
    act($('button', $('#newp', view)), async () => { const r = await api('/qc/projects', { body: form($('#newp', view)) }); render.soon(800); return 'Created project ' + r.id; });
    const out = $('#qcOut', view);
    const show = async (pid, bid) => {
      const b = await api(`/qc/projects/${pid}/backtests/${bid}`);
      out.innerHTML = `<div class="card"><h2>${esc(b.name)} ${b.completed ? '' : `<span class="pill">${num(b.progress * 100, 0)}%</span>`}</h2>${b.error ? `<pre class="err">${esc(b.error)}</pre>` : ''}
        <div class="stats">${Object.entries(b.statistics).map(([k, v]) => `<div class="stat"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div></div>`;
      if (!b.completed && !b.error) setTimeout(() => /^#\/(developers\/)?quantconnect$/.test(location.hash) && show(pid, bid), 4000);
    };
    $$('button[data-do]', view).forEach(btn => (btn.onclick = async () => {
      const pid = btn.closest('tr').dataset.id;
      btn.disabled = true; $('#qcErr', view).textContent = '';
      try {
        if (btn.dataset.do === 'run') { const r = await api(`/qc/projects/${pid}/backtest`, { body: {} }); await show(pid, r.backtestId); }
        else {
          const list = await api(`/qc/projects/${pid}/backtests`);
          out.innerHTML = `<div class="card"><h2>Backtests</h2>${list.map(b => `<p><a href="#" data-b="${esc(b.id)}">${esc(b.name)}</a> <span class="mu">${esc(b.created)}</span></p>`).join('') || '<p class="mu">None yet</p>'}</div>`;
          $$('a[data-b]', out).forEach(a => (a.onclick = e => { e.preventDefault(); show(pid, a.dataset.b); }));
        }
      } catch (e) { $('#qcErr', view).textContent = e.message; }
      btn.disabled = false;
    }));
  };
}
