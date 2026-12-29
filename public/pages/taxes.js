// Taxes (#/tax): the year's tax picture, QuickBooks, and the tax lots.
// Moved out of public/app.js (APP-01) so the first page load is smaller: loaded the first time one of
// these pages opens (lazyRoutes in app.js). `h` is the app's page kit: ME, CFG and the theme are read
// through it (they change while the app runs), the rest are the app's own helpers.
let h, routes, $, act, api, cls, esc, form, money, num, render, state;
export function setup(kit) {
  if (h) return;
  h = kit; routes = kit.routes;
  ({ $, act, api, cls, esc, form, money, num, render, state } = kit);
}
// ---------- tax ----------
// QuickBooks Online on the tax page: connect, map accounts once, send a month of bookkeeping or
// the tax year as a journal entry.
async function qboCard(view, year, q) {
  const s = await api('/quickbooks').catch(() => null);
  if (!s || !document.body.contains(view)) return;
  const el = document.createElement('div'); el.className = 'card'; el.id = 'qbo';
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).filter(m => m <= new Date().toISOString().slice(0, 7));
  const sentNote = k => (s.sent[`${state.account}:${k}`] ? ` <span class="pill">sent ${new Date(s.sent[`${state.account}:${k}`].at).toLocaleDateString()}</span>` : '');
  if (!s.connected) {
    el.innerHTML = `<h2>QuickBooks</h2><p class="mu" style="margin-top:0">Send your monthly books and your tax year to QuickBooks Online as journal entries: gains and losses, dividends, interest and broker fees, balanced against your brokerage account.</p>
      ${s.ready ? '<button id="qboGo">Connect QuickBooks</button>' : '<p class="mu">QuickBooks is not set up on this server yet.</p>'}<div class="err"></div>`;
    { const bk = $('#books', view); if (bk) bk.after(el); else view.append(el); }
    if ($('#qboGo', el)) act($('#qboGo', el), async () => { location.href = (await api('/quickbooks/connect')).url; return ''; });
    return;
  }
  const accts = await api('/quickbooks/accounts').catch(e => ({ error: e.message }));
  const opts = k => `<select name="${k}"><option value="">Choose…</option>${(accts.error ? [] : accts).map(a => `<option value="${esc(a.id)}" ${s.map[k] === a.id ? 'selected' : ''}>${esc(a.name)} (${esc(a.type)})</option>`).join('')}</select>`;
  el.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">QuickBooks</h2><button class="small ghost" id="qboOff" type="button">Disconnect</button></div>
    <p class="mu">Connected${s.sandbox ? ' (sandbox)' : ''} · company ${esc(s.realm)}. Entries go to the account shown in the menu at the top: ${esc(state.account)}.</p>
    ${accts.error ? `<p class="err">${esc(accts.error)}</p>` : `<form id="qboMap"><h3>Your QuickBooks accounts</h3><div class="row" style="flex-wrap:wrap">${Object.entries(s.mapKeys).map(([k, t]) => `<label>${esc(t)}${opts(k)}</label>`).join('')}</div><button class="small">Save accounts</button><div class="err"></div></form>`}
    <h3>Send</h3><div class="row" style="align-items:flex-end;gap:8px"><label>Month<select id="qboMonth">${months.map(m => `<option value="${m}">${new Date(m + '-15').toLocaleString(undefined, { month: 'long', year: 'numeric' })}</option>`).join('')}</select></label>
      <button id="qboSendM" type="button">Send month (bookkeeping)</button><button id="qboSendY" type="button" class="ghost">Send ${year} (tax year)${sentNote(String(year))}</button></div><div class="err" id="qboErr"></div>
    <p class="mu small-print">A month or a year is sent once; to send it again, delete the entry in QuickBooks first. Your accountant should review entries before closing the books.</p>`;
  { const bk = $('#books', view); if (bk) bk.after(el); else view.append(el); }
  act($('#qboOff', el), async () => { if (!confirm('Disconnect QuickBooks?')) return ''; await api('/quickbooks/disconnect', { body: {} }); render(); return ''; });
  if ($('#qboMap', el)) act($('#qboMap button', el), async () => { await api('/quickbooks/map', { method: 'PUT', body: form($('#qboMap', el)) }); return 'Saved'; });
  const send = async period => { const r = await api('/quickbooks/send', { body: { account: state.account, period } }); return `Sent: QuickBooks journal entry ${r.id}`; };
  act($('#qboSendM', el), () => send($('#qboMonth', el).value), $('#qboErr', el));
  act($('#qboSendY', el), () => send(String(year)), $('#qboErr', el));
}

// Weekly or monthly files kept in the app (EXPORT-01, src/wealth/exports.js).
async function exportsCard(view) {
  const el = document.createElement('section'); el.className = 'card'; el.id = 'exp'; view.append(el);
  const draw = d => {
    const periods = [...new Map(d.files.map(f => [f.from_day + f.to_day, f])).values()].slice(0, 12), day = x => new Date(x + 'T12:00').toLocaleDateString();
    el.innerHTML = `<h2>Scheduled exports</h2><p class="mu">Your trades, profit and loss, and open tax lots from every account, as files for a spreadsheet or your accountant. Weekly files come on Saturday, monthly files on the 1st. We keep the last 24.</p>
      <div class="row"><label>Make them<select name="every">${[['off', 'Never'], ['weekly', 'Every week'], ['monthly', 'Every month']].map(([k, n]) => `<option value="${k}" ${k === d.every ? 'selected' : ''}>${n}</option>`).join('')}</select></label><button type="button" class="ghost" data-now="weekly">Export last week now</button><button type="button" class="ghost" data-now="monthly">Export last month now</button></div><div class="err"></div>
      ${periods.length ? `<div class="tablewrap"><table><tr><th>Period</th><th>Files</th></tr>${periods.map(p => `<tr><td>${day(p.from_day)} to ${day(p.to_day)}</td><td>${d.files.filter(f => f.from_day === p.from_day && f.to_day === p.to_day).map(f => `<a href="/api/exports/${f.id}">${esc(d.kinds[f.kind])}</a>`).join(' · ')}</td></tr>`).join('')}</table></div>` : '<p class="mu">No files yet.</p>'}
      <p class="mu small-print">For your records. Your broker's own forms are the official ones; lots here don't include wash-sale adjustments.</p>`;
    const err = $('.err', el), go = async fn => { err.textContent = ''; try { draw(await fn()); } catch (e) { err.textContent = e.message; } };
    $('[name=every]', el).onchange = e => go(() => api('/exports', { method: 'PUT', body: { every: e.target.value } }));
    el.querySelectorAll('[data-now]').forEach(b => (b.onclick = () => { b.disabled = true; go(() => api('/exports/now', { body: { every: b.dataset.now } })).finally(() => (b.disabled = false)); }));
  };
  try { draw(await api('/exports')); } catch (e) { el.innerHTML = `<h2>Scheduled exports</h2><p class="err">${esc(e.message)}</p>`; }
}

export function registerTaxes(own, kit) {
  setup(kit);
  own.tax = async (view, q) => {
    const year = +(q.get('year') || new Date().getFullYear());
    const [t, bk] = await Promise.all([api(`/tax?account=${state.account}&year=${year}`), api(`/tax/books?account=${state.account}&year=${year}`).catch(() => null)]);
    view.innerHTML = `<div class="row" style="justify-content:space-between"><h1>Tax information</h1></div>
    ${q.get('qbo') ? `<div class="banner${q.get('qbo') === 'connected' ? '' : ' err'}">${q.get('qbo') === 'connected' ? 'QuickBooks is connected. Choose your accounts below, then send.' : esc(q.get('qbo'))}</div>` : ''}
    ${t.ira ? `<div class="banner">This account is marked as a <b>${esc(t.ira.name)}</b>. ${esc(t.ira.note)} <a href="#/retirement">Retirement &amp; IRAs</a></div>` : ''}
    <div class="banner">Estimates for planning only (US federal + flat state rate, FIFO lots). Your broker's 1099-B is the official record; check with a tax professional.</div>
    <div class="card"><div class="row"><label>Year<select id="yr">${[0, 1, 2, 3].map(i => new Date().getFullYear() - i).map(y => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
      <a href="/api/tax?account=${state.account}&year=${year}&format=csv"><button type="button" class="ghost">Download Form 8949 CSV</button></a>
      <a href="/api/tax?account=${state.account}&year=${year}&format=scheduled"><button type="button" class="ghost">Download Schedule D CSV</button></a></div>
      <div class="stats" style="margin-top:12px">
        <div class="stat"><span>Short-term gains</span><b class="${cls(t.shortTerm)}">${money(t.shortTerm)}</b></div>
        <div class="stat"><span>Long-term gains</span><b class="${cls(t.longTerm)}">${money(t.longTerm)}</b></div>
        <div class="stat"><span>Wash-sale disallowed</span><b>${money(t.washSaleDisallowed)}</b></div>
        <div class="stat"><span>Net</span><b class="${cls(t.net)}">${money(t.net)}</b></div>
        <div class="stat"><span>Estimated tax</span><b>${money(t.estimatedTax)}</b></div>
        <div class="stat"><span>Loss carryforward</span><b>${money(t.carryforward)}</b></div>
      </div>
      <p class="mu" style="font-size:var(--t-sm)">Rates used: ordinary ${num(t.bracket * 100, 0)}%, long-term ${num(t.ltRate * 100, 0)}%, state ${num(t.stateRate * 100, 1)}%. Change them in Settings.</p></div>
    ${bk ? `<div class="card" id="books"><div class="row" style="justify-content:space-between;align-items:center"><h2>Monthly bookkeeping</h2>
      <a href="/api/tax/books?account=${state.account}&year=${year}&format=csv"><button type="button" class="ghost">Download books CSV</button></a></div>
      <p class="mu" style="margin-top:0">Every month's trades, gains, dividends, interest and deposits, with how much to set aside for taxes so far this year.</p>
      <div class="tablewrap"><table><tr><th>Month</th><th>Trades</th><th>Short-term</th><th>Long-term</th><th>Dividends</th><th>Interest</th><th>Deposits</th><th>Realized this year</th><th>Set aside so far</th></tr>
      ${bk.months.filter(m => m.trades || m.dividends || m.interest || m.deposits || m.withdrawals).map(m => `<tr><td>${new Date(m.month + '-15').toLocaleString(undefined, { month: 'long' })}</td><td>${m.trades}</td><td class="${cls(m.shortTerm)}">${money(m.shortTerm)}</td><td class="${cls(m.longTerm)}">${money(m.longTerm)}</td><td>${money(m.dividends)}</td><td>${money(m.interest)}</td><td>${money(m.deposits)}</td><td class="${cls(m.ytdRealized)}">${money(m.ytdRealized)}</td><td>${money(m.ytdSetAside)}</td></tr>`).join('') || '<tr><td colspan="9" class="mu">Nothing recorded this year yet</td></tr>'}</table></div>
      <h3 style="margin:16px 0 6px">Estimated tax payments (Form 1040-ES)</h3>
      <div class="stats">${bk.quarters.map(x => `<div class="stat"><span>Q${x.q} · due ${new Date(x.due + 'T12:00').toLocaleDateString()}</span><b>${money(x.estimatedTax)}</b></div>`).join('')}</div>
      <label class="chk" style="margin-top:12px"><input type="checkbox" id="booksMail" ${bk.email ? 'checked' : ''}> Email me last month's books on the 1st of every month</label>
      <p class="mu" style="font-size:var(--t-xs)">Set-aside amounts use your rates above and count dividends and interest as ordinary income. You may owe no estimated tax if your withholding covers it; check with a tax professional.</p><div class="err"></div></div>` : ''}
    ${t.scheduleD ? `<div class="card"><h2>Schedule D summary</h2><div class="tablewrap"><table><tr><th>Line</th><th>Lots</th><th>Proceeds</th><th>Cost</th><th>Wash-sale adjustments</th><th>Gain or loss</th></tr>
      <tr><td>1b / 7: Short-term (Form 8949 box A)</td><td>${t.scheduleD.line1b_shortTerm.lots}</td><td>${money(t.scheduleD.line1b_shortTerm.proceeds)}</td><td>${money(t.scheduleD.line1b_shortTerm.cost)}</td><td>${money(t.scheduleD.line1b_shortTerm.adjustments)}</td><td class="${cls(t.scheduleD.line7_netShortTerm)}">${money(t.scheduleD.line7_netShortTerm)}</td></tr>
      <tr><td>8b / 15: Long-term (Form 8949 box D)</td><td>${t.scheduleD.line8b_longTerm.lots}</td><td>${money(t.scheduleD.line8b_longTerm.proceeds)}</td><td>${money(t.scheduleD.line8b_longTerm.cost)}</td><td>${money(t.scheduleD.line8b_longTerm.adjustments)}</td><td class="${cls(t.scheduleD.line15_netLongTerm)}">${money(t.scheduleD.line15_netLongTerm)}</td></tr>
      <tr><td><b>16: Total</b></td><td></td><td></td><td></td><td></td><td class="${cls(t.scheduleD.line16_total)}"><b>${money(t.scheduleD.line16_total)}</b></td></tr>
      ${t.scheduleD.line21_allowedLoss != null ? `<tr><td>21: Loss you can deduct this year</td><td></td><td></td><td></td><td></td><td class="neg">${money(t.scheduleD.line21_allowedLoss)}</td></tr>` : ''}</table></div></div>` : ''}
    ${t.markToMarket ? `<div class="card"><h2>Trader mark-to-market (Section 475(f))</h2><label class="chk"><input type="checkbox" id="mtm" ${t.mtmElection ? 'checked' : ''}> I made the mark-to-market election</label>
      <p class="mu" style="font-size:var(--t-sm)">With the election, gains and losses are ordinary income, open positions are treated as sold at year end, wash-sale rules don't apply and the $3,000 loss limit is lifted. It must be filed with the IRS by the tax deadline for the year before it applies.</p>
      ${t.mtmElection ? `<div class="stats"><div class="stat"><span>Realized</span><b class="${cls(t.markToMarket.realized)}">${money(t.markToMarket.realized)}</b></div><div class="stat"><span>Open positions marked</span><b class="${cls(t.markToMarket.markedToMarket)}">${money(t.markToMarket.markedToMarket)}</b></div><div class="stat"><span>Ordinary income</span><b class="${cls(t.markToMarket.ordinaryIncome)}">${money(t.markToMarket.ordinaryIncome)}</b></div><div class="stat"><span>Estimated tax</span><b>${money(t.markToMarket.estimatedTax)}</b></div></div><p class="mu" style="font-size:var(--t-xs)">${esc(t.markToMarket.note)}</p>` : ''}<div class="err"></div></div>` : ''}
    ${t.harvest.length ? `<div class="card"><h2>Tax-loss harvesting ideas</h2>${t.harvest.map(h => `<p><b>${esc(h.symbol)}</b> <span class="neg">${money(h.unrealized)}</span> <span class="mu">${esc(h.note)}</span></p>`).join('')}</div>` : ''}
    <div class="card tablewrap"><h2>Realized sales</h2><table><tr><th>Symbol</th><th>Qty</th><th>Acquired</th><th>Sold</th><th>Proceeds</th><th>Cost</th><th>Gain</th><th>Term</th><th></th></tr>
      ${t.rows.map(r => `<tr><td>${esc(r.symbol)}</td><td>${num(r.qty, 4)}</td><td>${new Date(r.acquired).toLocaleDateString()}</td><td>${new Date(r.sold).toLocaleDateString()}</td><td>${money(r.proceeds)}</td><td>${money(r.cost)}</td><td class="${cls(r.gain)}">${money(r.gain)}</td><td>${r.longTerm ? 'Long' : 'Short'}</td><td>${r.washSale ? '<span class="pill warn">wash sale</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="9" class="mu">No sales this year</td></tr>'}
    </table></div>`;
    $('#yr', view).onchange = e => (location.hash = '#/tax?year=' + e.target.value);
    exportsCard(view);
    qboCard(view, year, q);
    if ($('#booksMail', view)) $('#booksMail', view).onchange = async e => {
      try { await api('/tax/books/email', { method: 'PUT', body: { on: e.target.checked } }); }
      catch (x) { e.target.checked = !e.target.checked; $('#books .err', view).textContent = x.message; }
    };
    if ($('#mtm', view)) $('#mtm', view).onchange = async e => {
      try { await api('/tax/settings', { body: { bracket: t.bracket, stateTax: t.stateRate, mtm: e.target.checked } }); render(); }
      catch (x) { e.target.closest('.card').querySelector('.err').textContent = x.message; }
    };
  };
}
