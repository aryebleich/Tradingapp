// The leveraged ETF trio (#/levtrio, LEV-08): three leveraged ETFs a day, bought at 9:35 and sold at 15:30 ET,
// each with a 7% trailing stop that Brightolio runs; a stopped fund is replaced with a different one. Paper by
// default. Data: /api/levtrio (src/trading/levtrio.js).
import { reviewPlan } from './orderplan.js';
let H;
export function registerLevTrio(routes, helpers) { H = helpers; Object.assign(routes, { levtrio }); }

const STATUS = { open: ['Open', ''], stopped: ['Stopped out', 'neg'], closed: ['Closed 15:30', ''], unfilled: ['Did not fill', 'neg'] };

async function levtrio(view) {
  const esc = H.esc, money = v => (v == null ? '—' : H.money ? H.money(v) : `$${(+v).toFixed(2)}`);
  view.innerHTML = `<div class="pagehead"><div><h1>Leveraged ETF trio</h1><p class="mu" style="margin:4px 0 0">Three leveraged ETFs a day, picked by volume, today's move and trend checks. Bought at 9:35 AM, sold at 3:30 PM New York time, each with a trailing stop.</p></div></div>
    <div id="ltOut"><div class="card"><div class="skel"><div class="h1"></div><div></div><div class="box"></div></div></div></div>`;
  let d; try { d = await H.api('/levtrio'); } catch (e) { H.$('#ltOut', view).innerHTML = `<div class="card"><p class="err">${esc(e.message)}</p></div>`; return; }
  const out = H.$('#ltOut', view); if (!out) return;
  const c = d.config, S = d.today, ru = d.rules;
  const posRow = p => { const [w, tone] = STATUS[p.status] || [p.status, '']; return `<tr><td data-no-tr><b>${esc(p.symbol)}</b> <small class="mu">${p.lev}×</small></td><td>${p.qty}</td><td>${money(p.entry)}${p.pending ? ' <small class="mu">(waiting for the fill)</small>' : ''}</td><td>${p.status === 'open' ? `${money(p.last ?? p.entry)}` : `${money(p.exit)}${p.exitEstimated ? ' <small class="mu">(est.)</small>' : ''}`}</td><td>${p.status === 'open' ? `${money(p.stop)} <small class="mu">(high ${money(p.peak)})</small>` : '—'}</td><td class="${tone}">${w}${p.pnl != null ? ` · ${p.pnl >= 0 ? '+' : '−'}${money(Math.abs(p.pnl))}` : ''}</td></tr>`; };
  out.innerHTML = `<div class="banner warn lt-risk" role="note"><b>High risk.</b> ${esc(d.risk)}</div>
  <section class="card"><h2>How it works</h2>
    <ol class="lt-rules">
      <li>At ${ru.buyAt} AM it picks ${ru.picks} leveraged ETFs: up on the day, above the day's VWAP, at least $2 million traded, tracking their index, scored by dollar volume, today's move and volume pace. At most one fund per index.</li>
      <li>Each position gets a ${ru.trailPct}% trailing stop that Brightolio watches every minute: it sells when the price falls ${ru.trailPct}% from the highest price since the buy.</li>
      <li>If a stop is hit, that position's 3:30 close is cancelled, it is sold, the fund is out for the rest of the day, and a different leveraged ETF is bought with all the cash available (no margin). No replacements after ${ru.lastBuy}.</li>
      <li>At ${ru.sellAt} (3:30 PM) each position's stop is cancelled first, then the position is closed.</li>
    </ol>
    <p class="mu small">Rules, not predictions. A gap down can sell well below the stop. Results shown are before fees and taxes.</p>
  </section>
  <section class="card"><h2>Settings</h2>
    <form id="ltSet" class="grid2" style="gap:10px">
      <label class="chk2" style="grid-column:1/-1"><input type="checkbox" name="enabled" ${c.enabled ? 'checked' : ''}> Run it automatically every trading day</label>
      <label>Trailing stop<select name="trailPct">${[5, 7, 10].map(v => `<option value="${v}" ${c.trailPct === v ? 'selected' : ''}>${v}%</option>`).join('')}</select></label>
      <div><p style="margin:0">Account: <b>${d.account === 'paper' ? 'Paper (practice money)' : esc(d.account)}</b></p><p class="mu small" style="margin:2px 0 0">${d.account === 'paper' ? (d.gate ? 'Real accounts can be turned on with your password.' : 'Real-money strategies are off for the site.') : 'Real money.'}</p></div>
      <div><button>Save</button> <span id="ltMsg" class="mu" role="status"></span></div>
    </form>
    ${d.account !== 'paper' ? '<p><button type="button" id="ltPaper" class="ghost small">Switch back to paper</button></p>' : ''}
  </section>
  ${d.gate && d.account === 'paper' ? `<section class="card"><h2>Real money</h2>
    <p>Real accounts open after ${d.paperNeeded} finished paper days, so you see how the rules behave first. <b>${d.paperDays} of ${d.paperNeeded}</b> done.</p>
    <div class="lt-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${d.paperNeeded}" aria-valuenow="${Math.min(d.paperDays, d.paperNeeded)}"><span style="width:${Math.min(100, Math.round(d.paperDays / d.paperNeeded * 100))}%"></span></div>
    ${d.paperDays >= d.paperNeeded ? (d.accounts.length ? `<form id="ltLive" class="grid2" style="gap:10px;margin-top:10px">
      <label>Account<select name="account">${d.accounts.map(a => `<option value="${esc(a.id)}">${esc(a.name)}${a.live ? '' : ' (broker paper)'}</option>`).join('')}</select></label>
      <label class="chk2" style="grid-column:1/-1"><input type="checkbox" name="understood"> I understand leveraged ETFs can lose a lot in one day, a gap can sell below the stop, and real money is at risk.</label>
      <div><button>Use this account</button> <span id="ltLiveMsg" class="err" role="status"></span></div></form>` : '<p class="mu">Connect a brokerage account under Accounts first.</p>') : ''}
  </section>` : ''}
  ${d.own ? `<section class="card"><h2>With your own broker</h2>
    <p class="mu">You review and confirm the buys and the sales. We send a notice when a fund falls ${ru.trailPct}% from its high and again at 3:30 PM; nothing is sold until you confirm, so a price can fall further first.</p>
    ${d.own.positions.length ? `<ul class="ablist">${d.own.positions.map(p => `<li><div><b data-no-tr>${esc(p.symbol)}</b><span class="mu">${p.qty} shares, bought at about ${money(p.entry)}</span></div><div class="num"><b>Stop ${money(p.high * (1 - p.trail / 100))}</b></div></li>`).join('')}</ul><button type="button" id="ltOwnSell">Review the sale</button><div class="err" role="status"></div>` : ''}
    ${d.paperDays < d.paperNeeded ? `<p>Opens after ${d.paperNeeded} finished paper days, so you see how the rules behave first. <b>${d.paperDays} of ${d.paperNeeded}</b> done.</p>` : d.own.accounts.length && d.own.positions.length < 3 ? `<form id="ltOwn" class="grid2" style="gap:10px;margin-top:10px"><label>Account<select name="account">${d.own.accounts.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}</select></label><label>Amount in dollars<input name="dollars" type="number" min="50" step="1" inputmode="decimal" required></label>
      <label class="chk2" style="grid-column:1/-1"><input type="checkbox" name="understood"> I understand leveraged ETFs can lose a lot in one day, and that I have to confirm each sale myself.</label><div style="grid-column:1/-1"><button>Review today's buys</button><div class="err" role="status"></div></div></form>` : ''}</section>` : ''}
  <section class="card"><h2>Today</h2>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">
      <button type="button" id="ltRun" ${S && S.phase !== 'idle' ? 'disabled' : ''}>Pick and buy now</button>
      <button type="button" id="ltClose" class="ghost" ${S?.phase === 'bought' ? '' : 'disabled'}>Close all now</button>
      <button type="button" id="ltPrev" class="ghost">Preview today's picks</button>
    </div>
    <div id="ltPrevOut"></div>
    ${S ? `<p class="mu">${S.phase === 'bought' ? 'Running' : S.phase === 'closed' ? 'Finished for today' : 'Waiting for 9:35'} on the ${S.account === 'paper' ? 'paper' : 'real'} account${S.banned.length ? ` · out for today: <span data-no-tr>${S.banned.map(esc).join(', ')}</span>` : ''}.</p>
      ${S.positions.length ? `<div class="tablewrap"><table class="lt-table"><thead><tr><th>Fund</th><th>Shares</th><th>Bought</th><th>Now / sold</th><th>Stop</th><th>Status</th></tr></thead><tbody>${S.positions.map(posRow).join('')}</tbody></table></div>` : ''}
      ${S.log.length ? `<details><summary>What it did (${S.log.length})</summary><ul class="lt-log">${S.log.slice().reverse().map(x => `<li><span class="mu">${new Date(x.at).toLocaleTimeString([], { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' })} ET</span> ${esc(x.msg)}</li>`).join('')}</ul></details>` : ''}`
      : '<p class="mu">Nothing yet today.</p>'}
  </section>
  ${d.past.length ? `<section class="card"><h2>Past days</h2><div class="tablewrap"><table class="lt-table"><thead><tr><th>Day</th><th>Account</th><th>Funds</th><th>Result</th></tr></thead><tbody>${d.past.map(x => `<tr><td>${esc(x.day)}</td><td>${x.account === 'paper' ? 'Paper' : esc(x.account)}</td><td data-no-tr>${x.picks.map(p => `${esc(p.symbol)}${p.status === 'stopped' ? ' (stop)' : ''}`).join(', ')}</td><td class="${x.pnl >= 0 ? 'pos' : 'neg'}">${x.pnl >= 0 ? '+' : '−'}${money(Math.abs(x.pnl))}</td></tr>`).join('')}</tbody></table></div><p class="mu small">Before fees and taxes. Past results don't predict future results.</p></section>` : ''}`;
  const msg = (t, err) => { const el = H.$('#ltMsg', view); if (el) { el.textContent = t; el.className = err ? 'err' : 'mu'; } };
  H.$('#ltSet', view).onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target);
    try { await H.api('/levtrio', { method: 'PUT', body: { enabled: f.get('enabled') === 'on', trailPct: +f.get('trailPct') } }); msg('Saved.'); } catch (err) { msg(err.message, true); }
  };
  const act = (id, path, confirmText) => { const b = H.$(id, view); if (b) b.onclick = async () => {
    if (confirmText && !confirm(confirmText)) return;
    b.disabled = true; try { await H.api(path, { body: {} }); levtrio(view); } catch (err) { b.disabled = false; alert(err.message); }
  }; };
  act('#ltRun', '/levtrio/run', `Buy three leveraged ETFs now on the ${d.account === 'paper' ? 'paper' : 'REAL-MONEY'} account? They close at 3:30 PM or at their trailing stop.`);
  act('#ltClose', '/levtrio/close', 'Close every position from today\'s run now?');
  const go = async (path, body) => { reviewPlan(H, await H.api('/levtrio-own/' + path, { body }), { done: () => levtrio(view) }); return ''; };
  if (H.$('#ltOwnSell', view)) H.act(H.$('#ltOwnSell', view), () => go('sell', {}));
  if (H.$('#ltOwn', view)) H.act(H.$('#ltOwn button', view), () => { const f = H.$('#ltOwn', view); return go('buy', { account: f.account.value, dollars: +f.dollars.value, understood: f.understood.checked }); });
  const lf = H.$('#ltLive', view);
  if (lf) lf.onsubmit = async e => {
    e.preventDefault(); const m = H.$('#ltLiveMsg', view);
    if (!lf.understood.checked) { m.textContent = 'Tick the box to confirm you understand the risk.'; return; }
    const name = lf.account.selectedOptions[0]?.textContent || lf.account.value;
    const c = await H.secureConfirm({ title: 'Run the trio with real money?', okText: 'Use real money', html: `<p>From the next trading day it buys three leveraged ETFs on <b>${esc(name)}</b> at 9:35 AM with all the cash and sells them by 3:30 PM. You can switch back to paper at any time.</p>` });
    if (!c) return;
    try { await H.api('/levtrio/live', { body: { account: lf.account.value, password: c.password, confirm: c.confirm } }); levtrio(view); } catch (err) { m.textContent = err.message; }
  };
  const pb = H.$('#ltPaper', view); if (pb) pb.onclick = async () => { await H.api('/levtrio', { method: 'PUT', body: { account: 'paper' } }); levtrio(view); };
  H.$('#ltPrev', view).onclick = async () => {
    const o = H.$('#ltPrevOut', view); o.innerHTML = '<p class="mu">Scoring the leveraged ETFs…</p>';
    try { const p = await H.api('/levtrio/preview'); o.innerHTML = p.picks.length ? `<ul class="lt-prev">${p.picks.map(x => `<li><b data-no-tr>${esc(x.symbol)}</b> <small class="mu">${x.lev}× ${esc(x.u)}</small> · ${esc(x.why)}</li>`).join('')}</ul><p class="mu small">${p.session === 'open' ? 'From the market right now.' : 'The market is not open: from the last session.'}</p>` : '<p class="mu">No fund passes the checks right now.</p>'; }
    catch (err) { o.innerHTML = `<p class="err">${esc(err.message)}</p>`; }
  };
}
