// Scheduled orders, text and phone trading, the Android app and referrals (#/schedule, #/text, #/hotline, #/android, #/referrals).
// Moved out of public/app.js (APP-01) so the first page load is smaller: loaded the first time one of
// these pages opens (lazyRoutes in app.js). `h` is the app's page kit: ME, CFG and the theme are read
// through it (they change while the app runs), the rest are the app's own helpers.
let h, routes, $, $$, accountOptions, accounts, act, api, esc, form, isPaid, money, num, render, reviewAndSchedule, unlockLabel, whenHtml, wireWhen;
import { condText } from '../chart-core.js';
import { onSync, sayChanged } from '../sync.js';
let unsync = () => {};
// ALERT-02: an alert in plain words.
const alertText = a => {
  const k = a.kind || 'price', S = `<b>${esc(a.symbol)}</b>`;
  if (k === 'price') return `${S} ${a.op} ${money(a.price)}`;
  if (k === 'trend') return `${S} crosses ${a.op} a <a href="#/chart?symbol=${encodeURIComponent(a.symbol)}">trend line</a> you drew (${money(a.price)} when set)`;
  if (k === 'ind') { try { return `${S}: ${esc(condText(JSON.parse(a.line)))} (<a href="#/chart?symbol=${encodeURIComponent(a.symbol)}">chart</a>)`; } catch { return `${S}: an indicator alert`; } }
  if (k === 'sma') return `${S} crosses ${a.op} its ${+a.price}-day average`;
  return `${S} ${a.op === 'above' ? 'up' : 'down'} ${+a.price}% from ${k === 'pct_close' ? "yesterday's close" : "today's open"}`;
};
const quietText = m => (m >= 10080 ? '1 week' : m >= 1440 ? `${Math.round(m / 1440)} day${m >= 2880 ? 's' : ''}` : m >= 60 ? `${Math.round(m / 60)} h` : `${m} min`);
export function setup(kit) {
  if (h) return;
  h = kit; routes = kit.routes;
  ({ $, $$, accountOptions, accounts, act, api, esc, form, isPaid, money, num, render, reviewAndSchedule, unlockLabel, whenHtml, wireWhen } = kit);
}

export function registerSchedule(own, kit) {
  setup(kit);
  // ---------- scheduled trades + alerts ----------
  own.schedule = async view => {
    const [rows, alerts, accts] = await Promise.all([api('/schedule'), api('/alerts'), accounts()]);
    // A-10: an alert changed on another screen shows here at once, unless something is being typed.
    unsync(); let typed = false; view.oninput = () => (typed = true);
    unsync = onSync('alerts', d => { if (!view.isConnected || !/^#\/(schedule|signals)/.test(location.hash)) return unsync(); sayChanged(d, 'Alerts'); if (!typed && !document.querySelector('dialog[open]')) render(); });
    const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const when = o => {
      if (o.when_kind === 'close') return o.close_offset ? `${o.close_offset} min before the close` : `At the close${o.tif === 'cls' ? ' (closing auction)' : ''}`;
      if (o.when_kind === 'open') return `At the open${o.tif === 'opg' ? ' (opening auction)' : ''}`;
      if (o.when_kind === 'delay') return 'After a delay';
      const t = o.run_minutes != null ? `${String(Math.floor(o.run_minutes / 60)).padStart(2, '0')}:${String(o.run_minutes % 60).padStart(2, '0')} ET` : '';
      const rep = { once: 'Once', daily: 'Every trading day', weekly: o.weekdays ? o.weekdays.split(',').map(d => DAYS[+d]).join(', ') : 'Weekly', monthly: o.month_day ? `Monthly on the ${o.month_day}` : 'Monthly' }[o.repeat] || o.repeat;
      return `${rep}${t ? ' at ' + t : ''}`;
    };
    // Run history: the latest step, the rest folded away (newest first).
    const RUN = { created: 'Created', edited: 'Edited', paused: 'Paused', resumed: 'Resumed', cancelled: 'Cancelled', sent: 'Sent', done: 'Done', failed: 'Failed', expired: 'Expired', ended: 'Ended', skipped: 'Skipped' };
    const runLine = h => `<li><span class="mu">${new Date(h.at).toLocaleString([], { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} ET</span> <b>${RUN[h.status] || esc(h.status)}</b>${h.detail ? ' · ' + esc(h.detail) : ''}</li>`;
    const runsHtml = o => {
      const h = [...(o.runs || [])].reverse();
      if (!h.length) return esc(o.last_result || '-');
      return `<ul class="runs">${runLine(h[0])}</ul>${h.length > 1 ? `<details><summary>${h.length - 1} earlier</summary><ul class="runs">${h.slice(1).map(runLine).join('')}</ul></details>` : ''}`;
    };
    const cond = o => o.cond_op ? ` · only if ${o.cond_op} ${money(o.cond_price)}` : '';
    const typeTxt = o => ({ stop: ` · stop ${money(o.stop_price)}`, stop_limit: ` · stop ${money(o.stop_price)} limit ${money(o.limit_price)}`, trailing_stop: ` · trailing ${o.trail_percent ? o.trail_percent + '%' : money(o.trail_price)}` }[o.order_type] || '') + (o.bracket ? ` · bracket ${money(o.tp_price)} / ${money(o.sl_price)}` : '');
    const what = o => (o.close_mode ? `close ${o.close_mode === 'all' ? 'all of' : o.close_mode === 'steps' ? `in ${o.close_steps} steps (${o.steps_done || 0} done) every ${o.step_every_min} min,` : o.close_mode === 'pct' ? o.close_pct + '% of' : num(o.qty, 4) + ' of'} ${esc(o.symbol)}` : `${o.side} ${o.qty ? num(o.qty, 4) : money(o.notional)} ${esc(o.symbol)}${o.order_type === 'limit' ? ` · limit ${money(o.limit_price)}${o.extended ? ' · ext. hours' : ''}` : ''}`) + typeTxt(o) + cond(o);
    view.innerHTML = `<h1>Scheduled trades</h1>
    <form class="card" id="sch"><h2>New scheduled order</h2>
      <div class="row"><label>Account<select name="account">${accountOptions(accts, 'paper', isPaid(h.me()))}</select></label>
        <label>Side<select name="side"><option value="buy">Buy</option><option value="sell">Sell</option></select></label>
        <label>Symbol<input name="symbol" value="SPY" autocomplete="off"></label>
        <label>Shares<input name="qty" type="number" step="any"></label><label>or Dollars<input name="notional" type="number" step="any" value="100"></label></div>
      <div class="row"><label>Order type<select name="orderType"><option value="market">Market</option><option value="limit">Limit</option><option value="stop">Stop</option><option value="stop_limit">Stop limit</option><option value="trailing_stop">Trailing stop</option></select></label>
        <label id="spL" hidden>Stop price<input name="stopPrice" type="number" step="any"></label>
        <label id="lpL" hidden>Limit price<input name="limitPrice" type="number" step="any"></label>
        <label id="tpcL" hidden>Trail %<input name="trailPercent" type="number" step="any" min="0"></label>
        <label id="tpdL" hidden>or Trail $<input name="trailPrice" type="number" step="any" min="0"></label>
        <label class="chk" id="exL" hidden><input type="checkbox" name="extended"> Extended hours (4:00–9:30 and 16:00–20:00, Alpaca)</label></div>
      <div class="row"><label class="chk" id="brL"><input type="checkbox" name="bracket"> Bracket: attach a take-profit and a stop-loss (practice or Alpaca account, whole shares; both end at that day's close)</label>
        <label class="brk" hidden>Take-profit price<input name="takeProfit" type="number" step="any"></label>
        <label class="brk" hidden>Stop-loss price<input name="stopLoss" type="number" step="any"></label>
        <label class="brk" hidden>Stop-loss limit (optional)<input name="stopLossLimit" type="number" step="any"></label></div>
      <div class="row"><label>Price condition<select name="condOp"><option value="">None: always run</option><option value="above">Only if the price is above</option><option value="below">Only if the price is below</option></select></label>
        <label id="cpL" hidden>Price level<input name="condPrice" type="number" step="any" min="0"></label></div>
      ${whenHtml({ repeat: true, locked: isPaid(h.me()) ? '' : 'Scheduled orders · ' + unlockLabel('Scheduled trades'), kinds: [['at', 'At a date and time'], ['close', 'Before the close'], ['open', 'At the next open'], ['delay', 'After a delay']] })}
      <p class="mu" style="font-size:var(--t-xs);margin:4px 0 10px">Times are New York (exchange) time. Weekends and market holidays are skipped; on early-close days the market closes at 1:00 PM. An order that cannot be sent within its window is cancelled, never sent late.</p>
      <p class="mu" id="editing" hidden></p>
      <div class="row"><button id="schGo">Review</button><button type="button" class="ghost" id="schStop" hidden>Stop editing</button></div><div class="err"></div></form>
    <div class="card tablewrap"><table><tr><th>#</th><th>Order</th><th>Account</th><th>When</th><th>Next run</th><th>Run history</th><th></th></tr>
      ${rows.map(o => `<tr class="${o.active && !o.paused ? '' : 'mu'}"><td>${o.id}</td><td>${what(o)}</td>
        <td>${esc(o.account)}</td><td>${esc(when(o))}${o.end_at ? `<br><span class="mu">until ${new Date(o.end_at).toLocaleDateString([], { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' })}</span>` : ''}</td>
        <td>${o.active ? (o.paused ? '<span class="pill">Paused</span>' : new Date(o.next_run).toLocaleString([], { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET') : '-'}</td>
        <td>${runsHtml(o)}</td>
        <td class="nowrap">${o.active ? `<button class="small ghost" data-e="${o.id}">Edit</button> <button class="small ghost" data-p="${o.id}" data-v="${o.paused ? 0 : 1}">${o.paused ? 'Resume' : 'Pause'}</button> <button class="small ghost" data-c="${o.id}">Cancel</button>` : ''}</td></tr>`).join('')}
    </table></div>
    <form class="card" id="al"><h2>Price alerts</h2>
      <p class="mu" style="margin-top:0">A price, a percent move from yesterday's close or today's open, or a cross of a moving average. For a trend line, draw it on the <a href="#/chart">chart</a>, then right-click it or press and hold. Alerts arrive in your <a href="#/inbox">inbox</a>, as a push on devices that turned it on, and by text or email.</p>
      <div class="row al-row"><label>Symbol<input name="symbol" value="AAPL" autocapitalize="characters"></label>
        <label>Watch<select name="kind" id="alKind"><option value="price">Price</option><option value="pct_close">Move from yesterday's close</option><option value="pct_open">Move from today's open</option><option value="sma">Moving average</option></select></label>
        <label><span id="alOpL">When price is</span><select name="op" id="alOp"><option value="above">above</option><option value="below">below</option></select></label>
        <label><span id="alValL">Price</span><input name="price" id="alVal" type="number" step="any" min="0"><select id="alDays" hidden><option>20</option><option selected>50</option><option>200</option></select></label>
        <label class="ibox-kind"><input type="checkbox" name="repeat" id="alRep"> Repeat</label>
        <label id="alQuietL" hidden>Then wait<select name="quiet_min"><option value="15">15 minutes</option><option value="60">1 hour</option><option value="1440" selected>1 day</option><option value="10080">1 week</option></select></label>
        <button>Add alert</button></div><div class="err" role="alert" id="alErr"></div>
      ${alerts.length ? `<div class="tablewrap" tabindex="0" role="region" aria-label="Price alerts"><table class="slim"><thead><tr><th>Alert</th><th>State</th><th>Last sent</th><th></th></tr></thead><tbody>${alerts.map(a => `<tr class="${a.active ? '' : 'mu'}"><td>${alertText(a)}</td><td>${a.active ? (a.repeat ? `repeats, then waits ${quietText(a.quiet_min)}` : 'watching') : 'sent, now off'}</td><td>${a.last_fired_at ? new Date(a.last_fired_at).toLocaleString() : '—'}${a.fire_count > 1 ? ` (${a.fire_count}×)` : ''}</td><td class="row" style="gap:6px;flex-wrap:nowrap">${a.active ? '' : `<button class="small" data-aon="${a.id}">Turn on again</button>`}<button class="small ghost" data-a="${a.id}">Remove</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="mu">No price alerts yet.</p>'}</form>`;
    const sf = $('#sch', view);
    const order = () => { const f = form(sf); return { account: f.account, side: f.side, symbol: f.symbol.trim().toUpperCase(), qty: +f.qty || undefined, notional: +f.notional || undefined, orderType: f.orderType, limitPrice: +f.limitPrice || undefined, extended: !!sf.extended.checked, stopPrice: +f.stopPrice || undefined, trailPercent: +f.trailPercent || undefined, trailPrice: +f.trailPrice || undefined, ...(sf.bracket.checked ? { bracket: true, takeProfit: +f.takeProfit || undefined, stopLoss: +f.stopLoss || undefined, stopLossLimit: +f.stopLossLimit || undefined } : {}), ...(f.condOp ? { condition: { op: f.condOp, price: +f.condPrice } } : {}) }; };
    const W = wireWhen(sf, { api, order });
    W.setKind('at');
    const sync = () => {
      const t = sf.orderType.value, br = sf.bracket.checked;
      $('#lpL', view).hidden = !['limit', 'stop_limit'].includes(t); $('#exL', view).hidden = t !== 'limit' || br;
      $('#spL', view).hidden = !['stop', 'stop_limit'].includes(t); $('#tpcL', view).hidden = $('#tpdL', view).hidden = t !== 'trailing_stop';
      $('#brL', view).hidden = !['market', 'limit'].includes(t); if ($('#brL', view).hidden) sf.bracket.checked = false;
      $$('.brk', view).forEach(x => (x.hidden = !sf.bracket.checked)); W.refresh();
    };
    sf.bracket.onchange = sync;
    sf.condOp.onchange = () => { $('#cpL', view).hidden = !sf.condOp.value; W.refresh(); }; sf.condPrice.oninput = () => W.refresh();
    sf.orderType.onchange = sync; sf.account.onchange = sf.qty.oninput = sf.notional.oninput = sf.symbol.onchange = () => W.refresh(); sync();
    // Edit: the form takes the saved schedule; Review then saves the changes to the same schedule.
    let editing = null;
    const edit = o => {
      editing = o;
      for (const [k, v] of [['account', o.account], ['side', o.side], ['symbol', o.symbol], ['qty', o.qty ?? ''], ['notional', o.notional ?? ''], ['orderType', o.order_type || 'market'], ['limitPrice', o.limit_price ?? '']]) if (sf[k]) sf[k].value = v;
      sf.extended.checked = !!o.extended; sf.bracket.checked = !!o.bracket;
      for (const [k, v] of [['stopPrice', o.stop_price], ['trailPercent', o.trail_percent], ['trailPrice', o.trail_price], ['takeProfit', o.tp_price], ['stopLoss', o.sl_price], ['stopLossLimit', o.sl_limit]]) sf[k].value = v ?? '';
      sf.condOp.value = o.cond_op || ''; sf.condPrice.value = o.cond_price ?? ''; $('#cpL', view).hidden = !o.cond_op;
      W.load(o); sync();
      $('#editing', view).hidden = false; $('#editing', view).textContent = `Editing scheduled order #${o.id}. Review shows the changes before they are saved.`;
      $('#schGo', view).textContent = 'Review changes'; $('#schStop', view).hidden = false;
      sf.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    $('#schStop', view).onclick = () => render();
    act($('#schGo', view), async () => {
      const o = order(); if (!(o.qty > 0) && !(o.notional > 0) && !editing?.close_mode) throw new Error('Give a quantity or dollar amount');
      if (editing?.close_mode) Object.assign(o, { close: { mode: editing.close_mode, pct: editing.close_pct, steps: editing.close_steps, everyMin: editing.step_every_min }, notional: undefined });
      const acctRow = accts.find(x => x.id === o.account), was = editing && accts.find(x => x.id === editing.account);
      const ot = { market: 'market', limit: 'limit', stop: 'stop', stop_limit: 'stop limit', trailing_stop: 'trailing stop' }[o.orderType];
      const desc = `${ot}${o.stopPrice ? ' stop ' + o.stopPrice : ''}${o.limitPrice ? ' @ ' + o.limitPrice : ''}${o.trailPercent ? ' trail ' + o.trailPercent + '%' : o.trailPrice ? ' trail $' + o.trailPrice : ''}${o.bracket ? ` · bracket: take-profit ${o.takeProfit}, stop-loss ${o.stopLoss}` : ''}`;
      const msg = await reviewAndSchedule(api, W, o, { id: editing?.id, types: ['market', 'limit', 'stop', 'stop_limit', 'trailing_stop'], what: `${o.side.toUpperCase()} ${o.qty ? o.qty + ' shares of' : money(o.notional) + ' of'} ${o.symbol} · ${desc}`, live: !!acctRow?.live || !!was?.live });
      // Redraw this list only if the user is still on this page (a late redraw would wipe another page).
      if (msg) setTimeout(() => { if (location.hash.startsWith('#/schedule')) render(); }, 1500);
      return msg;
    });
    $$('[data-e]', view).forEach(b => (b.onclick = () => edit(rows.find(o => o.id === +b.dataset.e))));
    $$('[data-p]', view).forEach(b => (b.onclick = async () => { await api(`/schedule/${b.dataset.p}/pause`, { body: { paused: b.dataset.v === '1' } }); render(); }));
    // ALERT-02: the form follows what the alert watches (a price, a percent, or a 20/50/200-day average).
    const al = $('#al', view), kindSel = $('#alKind', al), days = $('#alDays', al), val = $('#alVal', al);
    const fit = () => {
      const k = kindSel.value, ops = k === 'price' ? ['above', 'below'] : k === 'sma' ? ['crosses above', 'crosses below'] : ['up by', 'down by'];
      $('#alOpL', al).textContent = k === 'price' ? 'When price is' : k === 'sma' ? 'When price' : 'When it is';
      [...$('#alOp', al).options].forEach((o, i) => (o.textContent = ops[i]));
      $('#alValL', al).textContent = k === 'price' ? 'Price' : k === 'sma' ? 'Average (days)' : 'Percent';
      val.hidden = k === 'sma'; days.hidden = k !== 'sma'; val.step = k === 'price' ? 'any' : '0.1'; val.placeholder = k === 'price' ? '' : '3';
    };
    kindSel.onchange = fit; fit();
    $('#alRep', al).onchange = e => { $('#alQuietL', al).hidden = !e.target.checked; };
    act($('.al-row > button', al), async () => {
      $('#alErr', al).textContent = '';
      const body = form(al); if (body.kind === 'sma') body.price = days.value;
      try { await api('/alerts', { body }); render(); } catch (err) { $('#alErr', al).textContent = err.message; }
    });
    $$('[data-aon]', view).forEach(b => (b.onclick = async e => { e.preventDefault(); await api('/alerts/' + b.dataset.aon, { method: 'PUT', body: { active: true } }); render(); }));
    $$('[data-c]', view).forEach(b => (b.onclick = async () => { await api('/schedule/' + b.dataset.c, { method: 'DELETE' }); render(); }));
    $$('[data-a]', view).forEach(b => (b.onclick = async e => { e.preventDefault(); await api('/alerts/' + b.dataset.a, { method: 'DELETE' }); render(); }));
    // News and volume alerts (src/market/event-alerts.js, ALERT-01), at the end of the page so nothing above moves.
    const ev = document.createElement('div'); ev.className = 'card'; ev.id = 'evAlerts'; view.append(ev);
    const drawEv = async () => {
      const d = await api('/event-alerts').catch(() => null); if (!d) { ev.remove(); return; }
      ev.innerHTML = `<h2>News and volume alerts</h2><p class="mu" style="margin-top:0">Get a message when a stock you follow is in the news or files with the SEC, trades unusually heavily for the time of day, or shows up in a new insider or congressional filing, or when a word you choose appears in a headline. They come the same way as your other alerts (notifications on devices where you turned them on, texts on paid plans, otherwise email).</p>
        <form class="row" id="evForm" style="align-items:flex-end"><label>Symbol or word<input name="symbol" required maxlength="40" placeholder="AAPL" autocomplete="off" spellcheck="false"></label>
          <label>Alert me on<select name="kind">${Object.entries(d.kinds).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
          <label>Spike at (× usual volume)<input name="factor" type="number" min="1.5" max="10" step="0.5" value="3"></label><button>Add alert</button></form><div class="err" role="alert"></div>
        ${d.alerts.length ? `<div class="tablewrap" tabindex="0" role="region" aria-label="News and volume alerts"><table class="slim"><thead><tr><th>Symbol</th><th>On</th><th>Last sent</th><th></th></tr></thead><tbody data-no-fig>${d.alerts.map(a => `<tr><td data-no-tr><b>${esc(a.symbol)}</b></td><td>${esc(d.kinds[a.kind] || a.kind)}${a.kind === 'volume' ? ` (${a.factor}×)` : ''}</td><td>${a.last_sent_at ? esc(new Date(a.last_sent_at).toLocaleString()) : '—'}</td><td><button type="button" class="small ghost" data-ev="${a.id}" data-on="${a.active ? 0 : 1}">${a.active ? 'Turn off' : 'Turn on'}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="mu">No news or volume alerts yet.</p>'}
        <p class="mu small-print">News and volume tell you something happened, not which way a price will go. Information, not advice.</p>`;
      $('#evForm', ev).onsubmit = async e => { e.preventDefault(); $('.err', ev).textContent = ''; try { await api('/event-alerts', { body: form($('#evForm', ev)) }); await drawEv(); } catch (err) { $('.err', ev).textContent = err.message; } };
      $$('[data-ev]', ev).forEach(b => (b.onclick = async () => { await api('/event-alerts/' + b.dataset.ev, { method: 'PUT', body: { active: b.dataset.on === '1' } }); await drawEv(); }));
    };
    drawEv();
  };
  // ---------- text & hotline ----------
  // Text commands and the Phone hotline: two pages (Automation menu) built from the same parts.
  own.hotline = view => routes.text(view, new URLSearchParams('mode=phone'));
  own.text = async (view, q) => {
    h.cfg() || h.setCfg(await api('/config'));
    const phone = q?.get('mode') === 'phone';
    const { help } = await api('/command/help');
    view.innerHTML = `<h1>${phone ? 'Phone hotline' : 'Text commands'}</h1><p class="mu" style="margin-top:-4px">${phone ? 'Call Brightolio from your verified phone: hear your account, positions and the market, and place or cancel trades with your PIN.' : 'Text Brightolio from your verified phone: look up stocks, get your account and positions, and trade with your PIN.'} <a href="#/${phone ? 'text' : 'hotline'}">${phone ? 'Text commands' : 'Phone hotline'} →</a></p>
    ${isPaid(h.me()) ? '' : `<div class="banner">${phone ? 'Calling Brightolio for your brokerage accounts is part of Pro.' : 'On every plan: prices, charts, news, your watchlist, price alerts and your own orders. With Pro: questions in your own words, recurring buys and bots.'} <a href="#/funding">See Pro</a></div>`}
    <div class="grid">
      <div class="card"><h2>Manage your account by SMS or phone</h2>
        ${h.cfg().hotline ? `<div class="hotline"><span class="mu">Brightolio's number</span><b dir="ltr">${esc(h.cfg().hotline)}</b><div class="row" style="gap:8px"><a href="sms:${esc(h.cfg().hotline)}"><button type="button">Text us</button></a><a href="tel:${esc(h.cfg().hotline)}"><button type="button" class="ghost">Call</button></a></div></div>
          <p>Text or call from your verified phone.</p>${h.cfg().assistant ? '<p>The AI assistant understands plain language: "how am I doing this month?", "put $200 into the S&amp;P every week", "what does RSI mean?". Trades always need your PIN.</p>' : ''}` : !phone && h.cfg().textLine ? `<div class="hotline"><span class="mu">Brightolio's texting number</span><b dir="ltr">${esc(h.cfg().textLine)}</b><div class="row" style="gap:8px"><a href="sms:${esc(h.cfg().textLine)}"><button type="button">Text us</button></a></div></div>
          <p>Text from your verified phone. ${h.cfg().textLineLive ? '' : 'Orders by text go to your practice account. '}Info only, not advice. Reply STOP to stop texts, HELP for help.</p>` : `<p class="warn">${phone ? 'The phone hotline is not open yet.' : 'Texting from your phone is not open yet. You can use the commands here in the app.'}</p>`}
        <p class="mu"><span>Phone:</span> ${h.me().phone ? `<span dir="ltr">${esc(h.me().phone)}</span>` : '<span>not set</span>'} ${h.me().phoneVerified ? '<span class="pill">verified</span>' : ''} · <span>PIN:</span> <span>${h.me().hasPin ? 'set' : 'not set'}</span> · <a href="#/settings">change in Settings</a></p>
        ${phone ? '' : `<pre>${esc(help)}</pre>`}
        <p class="mu" ${phone ? '' : 'hidden'}>On the phone line: press 1 for paper or 2 for live, then 1 account info, 2 positions, 3 market clock, 4 place a trade, 5 cancel orders, 6 close all, 9 switch account. Every change needs your PIN.</p></div>
      <div class="card" ${phone ? 'hidden' : ''}><h2>Look up any stock</h2>
        <p class="mu" style="margin-top:0">Text a ticker and a word. Try any stock!</p>
        <div class="lookups">${[['AAPL CHART', '1 week, 1 month and 1 year performance'], ['NVDA EARNINGS', 'Next earnings date, estimates and the last results'], ['TSLA NEWS', 'The latest headlines'], ['SPY', 'Price and this week\'s move']].map(([c, d]) => `<button type="button" class="lookup" data-cmd="${c}"><b data-no-tr>${c}</b><span>${d}</span></button>`).join('')}</div>
        <h3 style="margin:18px 0 6px">Try it here</h3>
        <div class="row"><input id="cmd" placeholder="${h.cfg().assistant ? 'AAPL CHART, or: how is my account doing?' : 'AAPL CHART'}" style="flex:1;margin:0"><button id="send">Send</button></div><div class="err"></div><pre id="reply" class="smsreply" hidden></pre></div>
    </div>`;
    act($('#send', view), async () => { const r = $('#reply', view); r.hidden = false; r.textContent = (await api('/command', { body: { text: $('#cmd', view).value } })).reply; });
    $$('.lookup', view).forEach(b => (b.onclick = () => { $('#cmd', view).value = b.dataset.cmd; $('#send', view).click(); }));
    $('#cmd', view).onkeydown = e => { if (e.key === 'Enter') $('#send', view).click(); };
  };
  // Android app: from Google Play when it is listed there (installs and updates like any app),
  // otherwise the signed file from our own server (src/core/androidapp.js) with step-by-step install help.
  own.android = async view => {
    const isAndroid = /Android/i.test(navigator.userAgent);
    h.cfg() || h.setCfg(await api('/config').catch(() => null));
    const play = h.cfg()?.androidPlay;
    view.innerHTML = `<h1>Android app</h1><div class="card androidcard"><div class="row" style="gap:18px;align-items:center;flex-wrap:wrap">
      <img src="/icon-512.png" width="72" height="72" alt="" style="border-radius:18px"><div style="flex:1;min-width:220px"><h2 style="margin:0">Brightolio for Android</h2>
      <p class="mu" style="margin:4px 0 0">A real Android app: your portfolio, quotes, buying and selling, orders and a watchlist on native screens, with everything else a tap away. Sign in with your email, or with Google, GitHub or a phone code.</p></div>
      ${play ? `<a href="${esc(play)}" target="_blank" rel="noopener" class="playbadge" aria-label="Get it on Google Play"><span>GET IT ON</span><b>Google Play</b></a>` : '<a href="/download/android"><button>Download the Android app</button></a>'}</div>
      ${play ? `<h3>Install</h3><ol class="installsteps"><li>${isAndroid ? 'Tap' : 'On your Android phone, open this page and tap'} <b>Get it on Google Play</b> (or search “Brightolio” in the Play Store).</li><li>Tap <b>Install</b>. The app appears with your other apps and updates itself from the Play Store.</li><li>Open Brightolio and sign in.</li></ol>
        <p class="mu small-print">Can't use Google Play? <a href="/download/brightolio.apk">Download the app file</a> instead.</p>`
      : `<h3>Install (about a minute)</h3><ol class="installsteps">
        <li>${isAndroid ? 'Tap' : 'On your Android phone, open this page and tap'} <b>Download the Android app</b>. If Chrome says the file might be harmful, tap <b>Download anyway</b>: it is the app signed by Brightolio.</li>
        <li>Tap <b>Open</b> when the download finishes (or find <b>brightolio.apk</b> in Downloads).</li>
        <li>The first time, Android asks to allow your browser to install apps: tap <b>Settings</b>, switch on <b>Allow from this source</b>, then go back.</li>
        <li>Tap <b>Install</b>. If Google Play Protect asks, tap <b>More details → Install anyway</b> (it asks about any app that is not from the Play Store yet).</li>
        <li>Tap <b>Open</b>. Brightolio is now with your other apps; new versions install over it and keep you signed in.</li></ol>
        <p class="mu small-print">Brightolio is on its way to Google Play; once it is listed there this page shows the Play Store button, and installing works like any other app.</p>`}
      <p class="mu small-print">On iPhone: open Brightolio in Safari, tap Share, then Add to Home Screen.</p></div>`;
  };
  // ---------- invite & earn ----------
  // GROW-03: the offer says only what Admin → Money settings give: no reward line when the credit is $0,
  // no free-trial line when there is no trial.
  const refHeadline = r => [r.friendDays > 0 ? `Give your friends ${r.friendDays} days free.` : 'Share Brightolio with your friends.', r.reward > 0 ? `Get ${money(r.reward)} for each one who subscribes.` : ''].filter(Boolean).join(' ');
  const refBody = r => ['Share your link.', r.friendDays > 0 ? `Friends who sign up with it get a ${r.friendDays}-day free trial.` : '', r.reward > 0 ? `When one starts a paid plan, ${money(r.reward)} is credited to your account and taken off your next bill.` : ''].filter(Boolean).join(' ');
  own.referrals = async view => {
    const r = await api('/referrals');
    view.innerHTML = `<h1>Invite & earn</h1>
    <div class="card" style="background:var(--grad);color:#fff;border:0"><h2 style="color:#fff;font-size:var(--t-h2)">${refHeadline(r)}</h2>
      <p style="margin:0;opacity:.9">${refBody(r)}</p></div>
    <div class="card"><h2>Your invite link</h2><div class="refbox"><input id="reflink" readonly value="${esc(r.link)}" aria-label="Your invite link"><button id="copy">Copy</button>${navigator.share ? '<button class="ghost" id="share">Share</button>' : ''}</div><div class="err"></div></div>
    <div class="card"><div class="stats">
      <div class="stat"><span>Friends who joined</span><b>${r.invited}</b></div>
      <div class="stat"><span>Friends who subscribed</span><b>${r.paying}</b></div>
      <div class="stat"><span>Credit earned</span><b class="pos">${money(r.credit)}</b></div></div></div>
    ${r.milestones?.length ? `<div class="card"><h2>Bonus milestones</h2>${r.next ? `<p class="mu">${r.next.at - r.paying} more subscribed ${r.next.at - r.paying === 1 ? 'friend' : 'friends'} to your next bonus of <b>${money(r.next.bonus)}</b>.</p><div class="ob-bar"><i style="width:${Math.round(r.paying / r.next.at * 100)}%"></i></div>` : '<p class="mu">You reached every bonus. Thank you!</p>'}
      <div class="milestones">${r.milestones.map(m => `<div class="milestone ${r.paying >= m.at ? 'done' : ''}"><b>${m.at}</b><span>friends</span><em>+${money(m.bonus)}</em></div>`).join('')}</div></div>` : ''}`;
    if (r.creators) view.insertAdjacentHTML('beforeend', '<div class="card"><h2>Do you make videos or posts?</h2><p>The creator program has its own rules for paid posts.</p><a href="#/creators"><button type="button" class="ghost">See the creator program</button></a></div>');
    act($('#copy', view), async () => { await navigator.clipboard.writeText(r.link).catch(() => { $('#reflink', view).select(); document.execCommand('copy'); }); return 'Link copied'; });
    if ($('#share', view)) $('#share', view).onclick = () => navigator.share({ title: 'Brightolio', text: 'Backtest and automate your trading ideas with Brightolio:', url: r.link }).catch(() => {});
  };
}
