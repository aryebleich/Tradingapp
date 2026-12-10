// Positions → "Add cash evenly" and "Trim all positions" (POS-02). One panel for both: the amount as a
// percentage or in dollars, the holdings to include, the smallest trade ($1.00 or more) and whole
// shares. The plan is worked out on the server (POST /api/equalize/spread/preview) and shown live as
// the member types. Placing it needs the password, and the server builds the plan again from the
// account (orders from the browser are never used). Trades under the minimum are skipped and listed.
// Buys use cash only, never margin. Options and short positions are never touched.
let H;
const usd = x => (x == null || !isFinite(x) ? '-' : H.money(x));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// The words for each side, kept in one place so the page reads the same everywhere.
export const SPREAD_TEXT = {
  buy: { title: 'Add cash evenly', verb: 'Buy', lead: 'Split your cash evenly across the holdings you pick. Margin is never used.', pctLabel: '% of cash', chips: [25, 50, 75, 100], place: 'buy' },
  sell: { title: 'Trim all positions', verb: 'Sell', lead: 'Sell the same percentage of every holding you pick, or a dollar amount split evenly across them.', pctLabel: '% of each holding', chips: [10, 25, 50, 100], place: 'sell' },
};

// Pure: the rows of the plan table (included holdings first, by value), with the trade and what is left after.
export function spreadRows(p) {
  const bySym = Object.fromEntries((p.orders || []).map(o => [o.symbol, o]));
  const skip = Object.fromEntries((p.skipped || []).map(s => [s.symbol, s]));
  return (p.holdings || []).map(h => {
    const o = bySym[h.symbol], s = skip[h.symbol];
    const delta = o ? (p.side === 'sell' ? -o.dollars : o.dollars) : 0;
    return { symbol: h.symbol, included: h.included, value: h.value, trade: o ? o.dollars : null, all: !!o?.all, qty: o?.qty ?? null, after: +(h.value + delta).toFixed(2), skipped: s ? s.why : null };
  });
}

// Pure: the one-line summary under the table.
export function spreadSummary(p) {
  const n = (p.orders || []).length, k = (p.skipped || []).length;
  const verb = p.side === 'sell' ? 'to sell' : 'to buy';
  return `${plural(n, 'trade')} · ${usd(p.sum)} ${verb}${k ? ` · ${k} skipped (under ${usd(p.minTrade)} or less than a share)` : ''}`;
}

function rowsHtml(p) {
  return spreadRows(p).map(r => `<tr class="${r.included ? '' : 'mu'}${r.skipped ? ' spr-skip' : ''}" data-sym="${H.esc(r.symbol)}">
    <td class="eqp-c"><input type="checkbox" data-inc="${H.esc(r.symbol)}" ${r.included ? 'checked' : ''} aria-label="Include ${H.esc(r.symbol)}"></td>
    <td><b data-no-tr>${H.esc(r.symbol)}</b></td>
    <td class="num spr-v">${usd(r.value)}</td>
    <td class="num ${r.trade == null ? 'mu' : p.side === 'sell' ? 'neg' : 'pos'}">${!r.included ? 'Left out' : r.skipped ? `Skipped <span class="small-print">(${H.esc(r.skipped)})</span>` : r.trade == null ? '-' : `${p.side === 'sell' ? '−' : '+'}${usd(r.trade)}${r.all ? ' <span class="pill">all</span>' : r.qty ? ` <span class="small-print mu">${r.qty} sh</span>` : ''}`}</td>
    <td class="num">${r.included && r.trade != null ? usd(r.after) : '<span class="mu">-</span>'}</td></tr>`).join('');
}

// Opens the panel for one side in `box`. acct: the Alpaca account id; name: its label; done(): called after placing.
export function openSpread(helpers, box, { side, acct, name, done }) {
  H = H || helpers;
  const T = SPREAD_TEXT[side === 'sell' ? 'sell' : 'buy'];
  const st = { mode: 'pct', amount: side === 'sell' ? 25 : 100, minTrade: 1, wholeShares: false, exclude: [] };
  let plan = null, seq = 0, tmr = null;
  box.innerHTML = `<form class="card spr" id="sprF" data-side="${side}" novalidate>
    <div class="spr-head"><div><h2>${T.title}</h2><p class="mu">${T.lead} <span class="nowrap">Account: <b>${H.esc(name)}</b></span></p></div>
      <button type="button" class="ghost small" id="sprX" aria-label="Close">✕</button></div>
    <div class="spr-grid">
      <div class="spr-field"><span class="spr-lbl">Amount as</span><div class="seg" role="radiogroup" aria-label="Amount as">
        <button type="button" role="radio" data-mode="pct" class="on" aria-checked="true">${T.pctLabel}</button><button type="button" role="radio" data-mode="usd" aria-checked="false">Dollar amount</button></div></div>
      <label class="spr-field"><span class="spr-lbl" id="sprAmtL">Percentage</span><span class="spr-amt"><span class="spr-pre" id="sprPre" hidden>$</span><input name="amount" id="sprAmt" type="number" inputmode="decimal" min="0" step="any" value="${st.amount}"><span class="spr-suf" id="sprSuf">%</span></span></label>
      <div class="spr-field spr-chips" id="sprChips">${T.chips.map(c => `<button type="button" class="chip" data-chip="${c}">${c}%</button>`).join('')}</div>
      <label class="spr-field"><span class="spr-lbl">Smallest trade</span><span class="spr-amt"><span class="spr-pre">$</span><input name="minTrade" type="number" min="1" step="0.01" value="1.00"></span></label>
      <label class="chk spr-field"><input type="checkbox" name="wholeShares"> Whole shares only</label>
    </div>
    <div class="spr-stats" id="sprStats" aria-live="polite"></div>
    <div class="tablewrap"><table class="slim spr-t nostack"><thead><tr><th class="eqp-c"><input type="checkbox" id="sprAll" checked aria-label="Include all / none"></th><th>Holding</th><th class="num spr-v">Value now</th><th class="num">${T.verb}</th><th class="num">After</th></tr></thead><tbody id="sprRows"><tr><td colspan="5" class="mu">Working it out…</td></tr></tbody></table></div>
    <div id="sprNotes"></div>
    <div class="spr-foot"><span id="sprSum" class="spr-sum" aria-live="polite"></span>
      <div class="row" style="gap:8px"><button type="button" class="ghost" id="sprCancel">Cancel</button><button id="sprGo" class="${side === 'sell' ? 'danger' : ''}" disabled>Review</button></div></div>
    <p class="mu small-print" style="margin:8px 0 0">Market orders at the latest prices; each fills at the market price, which can differ. Options and short positions are not touched. Not investment advice.</p>
    <div id="sprOut"></div></form>`;
  const f = H.$('#sprF', box), $ = s => H.$(s, f);
  const close = () => { clearTimeout(tmr); seq++; box.innerHTML = ''; box.dispatchEvent(new CustomEvent('spr-close', { bubbles: true })); };
  $('#sprX').onclick = close; $('#sprCancel').onclick = close;
  const setMode = m => {
    st.mode = m;
    H.$$('[data-mode]', f).forEach(b => { const on = b.dataset.mode === m; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    $('#sprPre').hidden = m !== 'usd'; $('#sprSuf').hidden = m === 'usd'; $('#sprChips').hidden = m === 'usd';
    $('#sprAmtL').textContent = m === 'usd' ? (side === 'sell' ? 'Total to sell' : 'Total to invest') : 'Percentage';
    const a = $('#sprAmt'); a.max = m === 'pct' ? '100' : ''; a.step = m === 'pct' ? 'any' : '0.01';
    if (m === 'usd' && plan) a.value = side === 'sell' ? '' : Math.floor(plan.usable * 100) / 100 || ''; else if (m === 'pct') a.value = side === 'sell' ? 25 : 100;
    st.amount = a.value; refresh();
  };
  H.$$('[data-mode]', f).forEach(b => (b.onclick = () => setMode(b.dataset.mode)));
  H.$$('[data-chip]', f).forEach(b => (b.onclick = () => { $('#sprAmt').value = b.dataset.chip; st.amount = b.dataset.chip; refresh(); }));
  const draw = (note = '') => {
    if (!plan) return;
    const inc = plan.holdings.filter(h => h.included).length, all = $('#sprAll');
    all.checked = inc === plan.holdings.length; all.indeterminate = inc > 0 && inc < plan.holdings.length;
    $('#sprStats').innerHTML = `<span>Cash you can use <b>${usd(plan.usable)}</b></span><span>Holdings <b>${inc} of ${plan.holdings.length}</b></span>${plan.each != null ? `<span>Each about <b>${usd(plan.each)}</b></span>` : ''}<span>Total <b>${usd(plan.total)}</b></span>`;
    $('#sprRows').innerHTML = rowsHtml(plan);
    const notes = [];
    if (side === 'sell' && st.mode === 'pct' && +st.amount >= 100) notes.push('<p class="warn-box">100% closes every holding you included.</p>');
    if (plan.leveragedNote) notes.push(`<p class="warn-box"><b>Leveraged ETFs in this plan (${plan.leveraged.map(H.esc).join(', ')}).</b> ${H.esc(plan.leveragedNote)}</p>`);
    if (plan.untouched?.length) notes.push(`<p class="mu small-print">Not touched (options and short positions): <span data-no-tr>${plan.untouched.map(H.esc).join(', ')}</span></p>`);
    $('#sprNotes').innerHTML = notes.join('');
    $('#sprSum').textContent = note || spreadSummary(plan);
    const go = $('#sprGo'); go.disabled = !!note || !plan.orders.length;
    go.textContent = plan.orders.length && !note ? `Review ${plural(plan.orders.length, T.place === 'sell' ? 'sell' : 'buy')}` : 'Review';
  };
  const fail = msg => { $('#sprSum').innerHTML = `<span class="err">${H.esc(msg)}</span>`; $('#sprGo').disabled = true; if (!plan) $('#sprRows').innerHTML = '<tr><td colspan="5" class="mu">-</td></tr>'; };
  const body = () => ({ account: acct, side, mode: st.mode, amount: st.amount, minTrade: st.minTrade, wholeShares: st.wholeShares, exclude: st.exclude });
  function refresh() {
    clearTimeout(tmr); if (plan) draw('Updating…');
    tmr = setTimeout(async () => {
      const my = ++seq;
      if (!(+st.amount > 0)) return fail(st.mode === 'pct' ? 'Type a percentage above 0.' : 'Type a dollar amount above 0.');
      try { const p = await H.api('/equalize/spread/preview', { body: body() }); if (my === seq && f.isConnected) { plan = p; draw(); } }
      catch (e) { if (my === seq && f.isConnected) fail(e.message); }
    }, 300);
  }
  f.addEventListener('input', e => {
    const t = e.target;
    if (t.name === 'amount') st.amount = t.value; else if (t.name === 'minTrade') st.minTrade = Math.max(1, +t.value || 1); else return;
    refresh();
  });
  f.addEventListener('change', e => {
    const t = e.target;
    if (t.name === 'wholeShares') { st.wholeShares = t.checked; return refresh(); }
    if (t.id === 'sprAll' && plan) { st.exclude = t.checked ? [] : plan.holdings.map(h => h.symbol); return refresh(); }
    if (t.dataset?.inc) { const s = t.dataset.inc; st.exclude = t.checked ? st.exclude.filter(x => x !== s) : [...new Set([...st.exclude, s])]; refresh(); }
  });
  f.onsubmit = async e => {
    e.preventDefault();
    if (!plan || !plan.orders.length || $('#sprGo').disabled) return;
    const lines = plan.orders.map(o => `<li><b data-no-tr>${H.esc(o.symbol)}</b> ${T.verb.toLowerCase()} ${o.all ? 'all' : o.qty ? `${o.qty} sh (about ${usd(o.dollars)})` : usd(o.dollars)}</li>`).join('');
    const c = await H.secureConfirm({ title: `${T.verb} in ${plural(plan.orders.length, 'holding')}?`, okText: `Place ${plural(plan.orders.length, 'order')}`,
      html: `<p>${spreadSummary(plan)} in <b>${H.esc(name)}</b>.</p><ul class="plain spr-list">${lines}</ul>${plan.leveragedNote ? `<p class="warn-box">${H.esc(plan.leveragedNote)}</p>` : ''}<p class="mu small-print">The plan is worked out again with this moment's prices when you confirm.</p>` });
    if (!c) return;
    const out = $('#sprOut'), go = $('#sprGo'); go.disabled = true; out.innerHTML = '<p class="mu">Placing the orders…</p>';
    try {
      const r = await H.api('/equalize/spread/run', { body: { ...body(), password: c.password, confirm: c.confirm } });
      out.innerHTML = r.message ? `<p class="ok">${H.esc(r.message)}</p>` : `<ul class="plain spr-res">${r.results.map(x => `<li>${x.ok ? '<span class="pos">✓</span>' : '<span class="neg">✗</span>'} ${x.side === 'sell' ? 'Sell' : 'Buy'} <b data-no-tr>${H.esc(x.symbol)}</b> ${x.all ? 'all' : usd(x.dollars)}${x.ok ? '' : ` <span class="err">${H.esc(x.error)}</span>`}</li>`).join('')}</ul>`;
      if (r.results?.some(x => x.ok)) done?.();
    } catch (e2) { out.innerHTML = `<p class="err">${H.esc(e2.message)}</p>`; go.disabled = false; }
  };
  refresh();
}
