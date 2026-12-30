// Options lab: tap a strategy template to build it from the live chain (or enter legs by hand),
// see the payoff at expiry and on any date with implied-volatility what-if sliders, send all legs
// as one order, scan for income trades, and run income bots (covered calls, cash-secured puts, the
// wheel) with built-in risk controls.
import { buildTab } from './optbuild.js';
import { optionCheck, checkHtml } from '../option-check.js';
let H;
// Re-render after a short delay, unless the user has moved to another page by then.
const later = ms => { const h = location.hash; setTimeout(() => location.hash === h && H.render(), ms); };
export function registerOptionsLab(routes, helpers) {
  H = helpers;
  routes.optionslab = lab;
}
const STRAT = { covered_call: 'Covered call', cash_secured_put: 'Cash-secured put', bull_put: 'Bull put spread', bear_call: 'Bear call spread', iron_condor: 'Iron condor' };
// The symbol goes along to the other tabs (LINK-01).
const wireTabs = view => H.$$('[data-tab]', view).forEach(b => (b.onclick = () => { const s = H.$('#und', view)?.value.trim().toUpperCase() || new URLSearchParams(location.hash.split('?')[1] || '').get('symbol') || ''; location.hash = `#/optionslab?tab=${b.dataset.tab}${s ? '&symbol=' + encodeURIComponent(s) : ''}`; }));
async function lab(view, q) {
  const tab = q.get('tab') || 'build';
  const tabs = `<div class="seg pagetabs">${[['build', 'Strategy builder'], ['scan', 'Income scanner'], ['bots', 'Income bots']].map(([k, t]) => `<button type="button" data-tab="${k}" class="${k === tab ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  const head = `<div class="pagehead"><h1>Options lab</h1><p class="mu">Build multi-leg strategies in one tap, see exactly what you can make or lose, scan for income trades, and let an income bot run covered calls and cash-secured puts for you.</p></div>${tabs}`;
  const from = String(q.get('symbol') || '').toUpperCase(), sym = /^[A-Z][A-Z0-9.]{0,7}$/.test(from) ? from : '';
  if (tab === 'scan') return scan(view, head, sym);
  if (tab === 'bots') return bots(view, head, sym);
  await buildTab(view, head, q, H, send);
  wireTabs(view);
}
/** One order for all option legs, after the earnings check and a review of what it can lose. */
async function send({ legs, qty, limit, body, rows, warn }) {
  const check = await optionCheck(H.api, legs.map(l => ({ symbol: l.symbol, side: l.side, qty: l.qty * qty })));
  if (!(await H.reviewOrder({ account: 'alpaca', html: warn.map(w => `<div class="banner ${w.level}"><b>${H.esc(w.title)}</b><p>${H.esc(w.text)}</p></div>`).join('') + checkHtml(check), title: legs.length > 1 ? `Review ${legs.length}-leg order` : 'Review order', rows: [...legs.map(l => [l.side === 'buy' ? 'Buy' : 'Sell', `${l.qty * qty} × ${l.strike} ${l.kind}, ${new Date(l.expiration + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}`]), ['Limit', `${Math.abs(limit).toFixed(2)} a share ${limit >= 0 ? '(you pay)' : '(you receive)'}`], ...rows, ['Time in force', 'Day order']], note: 'One contract is 100 shares. Options can lose their full value, and some strategies more than that.' }))) return '';
  const r = await H.api('/alpaca/orders', { body }); return `Order ${r.status}`;
}

async function scan(view, head, sym) {
  view.innerHTML = `${head}<form class="card" id="sc"><div class="row"><label style="flex:3">Underlyings<input name="underlyings" value="${H.esc(sym || 'SPY, QQQ, AAPL, MSFT, AMD')}" data-no-tr></label><label>Days to expiry<input name="dteMin" type="number" value="20" style="width:80px"> to <input name="dteMax" type="number" value="50" style="width:80px"></label><button>Find income trades</button></div><div class="err"></div></form><div id="scOut"></div>`;
  wireTabs(view);
  const f = H.$('#sc', view);
  H.act(H.$('button', f), async () => {
    const rows = await H.api('/options/scan', { body: H.form(f) });
    H.$('#scOut', view).innerHTML = `<div class="card"><div class="tablewrap"><table><tr><th>Underlying</th><th>Strategy</th><th>Expiration</th><th>Strikes</th><th>Credit</th><th>Capital at risk</th><th>Return</th><th>Per year</th><th>Chance of profit</th><th></th></tr>
      ${rows.map((r, i) => r.error ? `<tr><td>${H.esc(r.underlying)}</td><td colspan="9" class="mu">${H.esc(r.error)}</td></tr>` : `<tr><td>${H.esc(r.underlying)}</td><td>${H.esc(STRAT[r.strategy] || r.strategy)}</td><td>${H.esc(r.expiration)} (${r.dte}d)</td><td>${r.legs.map(l => `${l.side === 'sell' ? '-' : '+'}${l.strike}${l.kind[0].toUpperCase()}`).join(' ')}</td>
        <td>${H.money(r.credit)}</td><td>${H.money(r.capital)}</td><td>${r.returnPct}%</td><td><b>${r.annualizedPct}%</b></td><td>${r.popPct}%</td><td><button class="small ghost" data-load="${i}">Open</button></td></tr>`).join('') || '<tr><td colspan="10" class="mu">Nothing found</td></tr>'}</table></div>
      <p class="mu small-print">Chance of profit is a rough estimate from option delta. Income strategies can lose much more than they collect when the market moves sharply.</p></div>`;
    H.$$('[data-load]', view).forEach(b => (b.onclick = () => { const r = rows[+b.dataset.load]; sessionStorage.setItem('qp_opt', JSON.stringify({ underlying: r.underlying, spot: r.spot, legs: r.legs })); location.hash = '#/optionslab?tab=build&symbol=' + encodeURIComponent(r.underlying); }));
  });
}

async function bots(view, head, sym) {
  const list = await H.api('/options/bots');
  view.innerHTML = `${head}<div class="card"><h2>My income bots</h2><div class="tablewrap"><table><tr><th>Underlying</th><th>Strategy</th><th>Rules</th><th>Status</th><th>Last action</th><th></th></tr>
    ${list.map(b => `<tr data-id="${b.id}"><td><b>${H.esc(b.underlying)}</b></td><td>${H.esc({ wheel: 'The wheel', ...STRAT }[b.kind] || b.kind)}</td><td class="mu small-print">delta ${b.config.targetDelta}, ${b.config.dteMin}-${b.config.dteMax} days, take profit ${b.config.takeProfitPct}%, stop at ${b.config.stopMultiple}× credit, close ${b.config.closeDte} days before expiry, ${b.config.contracts} contract(s)</td>
      <td>${b.active ? '<span class="pill ok">running</span>' : '<span class="pill">paused</span>'}${b.state.open ? `<div class="small-print">open: ${H.esc(b.state.open.symbol)}</div>` : ''}</td><td class="small-print">${H.esc(b.last_action || '-')}</td>
      <td class="nowrap"><button class="small ghost" data-a="${b.active ? 'pause' : 'resume'}">${b.active ? 'Pause' : 'Resume'}</button> <button class="small ghost" data-a="del">Delete</button></td></tr>`).join('') || '<tr><td colspan="6" class="mu">No income bots yet</td></tr>'}</table></div></div>
  <form class="card" id="nb"><h2>New income bot</h2><div class="row">
    <label>Underlying<input name="underlying" value="${H.esc(sym || 'SPY')}" data-no-tr></label><label>Strategy<select name="kind"><option value="cash_secured_put">Cash-secured puts</option><option value="covered_call">Covered calls (on shares you own)</option><option value="wheel">The wheel (puts, then calls if assigned)</option></select></label>
    <label>Target delta<input name="targetDelta" type="number" step="0.05" min="0.05" max="0.5" value="0.25"></label><label>Contracts<input name="contracts" type="number" min="1" max="10" value="1"></label></div>
    <div class="row"><label>Days to expiry from<input name="dteMin" type="number" value="25"></label><label>to<input name="dteMax" type="number" value="45"></label><label>Take profit at % of credit<input name="takeProfitPct" type="number" value="50"></label><label>Stop when loss is × credit<input name="stopMultiple" type="number" step="0.5" value="2"></label><label>Close days before expiry<input name="closeDte" type="number" value="7"></label></div>
    <button>Start bot</button><div class="err"></div>
    <p class="mu small-print">Income bots trade options on your Alpaca account (every plan; options approval needed). They check after 10:30 New York time each trading day, open one position at a time, and respect your risk limits and kill switch.</p></form>`;
  wireTabs(view);
  H.$$('[data-a]', view).forEach(b => (b.onclick = async () => {
    const id = b.closest('tr').dataset.id;
    if (b.dataset.a === 'del') { if (!confirm('Delete this bot? An open position stays in your account.')) return; await H.api('/options/bots/' + id, { method: 'DELETE' }); }
    else await H.api('/options/bots/' + id, { method: 'PATCH', body: { active: b.dataset.a === 'resume' } });
    H.render();
  }));
  const f = H.$('#nb', view);
  H.act(H.$('button', f), async () => { if (!confirm('This bot will sell options on your Alpaca account automatically. Continue?')) return; await H.api('/options/bots', { body: H.form(f) }); later(500); return 'Bot started'; });
}
