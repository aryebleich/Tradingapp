// The positions pages' shared parts (owner request): a fuller Total box and a positions table that can be
// sorted, filtered and exported, used by both Positions pages (paper and other brokers in simple.js, Alpaca in
// trading.js), like the table on Home. Everything here is pure except mountPositions, which draws into the page.
//
// A row: { symbol, qty, avg, price, value, day, pl, side, kind }, where day is today's P&L in dollars (null when
// unknown) and pl the total unrealized P&L.

export const POS_SORTS = [['symbol', 'Symbol'], ['qty', 'Quantity'], ['price', 'Price'], ['value', 'Value'], ['weight', 'Weight'], ['pe', 'P/E'], ['day', 'Today'], ['dayPct', 'Today %'], ['pl', 'Total P/L'], ['plPct', 'Total %']];

// Adds what every view needs: cost, the P&L percents and the weight (share of the holdings plus cash).
export function enrich(rows, cash = 0) {
  const gross = rows.reduce((s, p) => s + Math.abs(+p.value || 0), 0) + Math.max(0, +cash || 0);
  return rows.map(p => {
    const cost = Math.abs((+p.avg || 0) * (+p.qty || 0) * (+p.mult || 1)), prev = (+p.value || 0) - (p.day ?? 0);
    return { ...p, cost, plPct: cost ? (+p.pl || 0) / cost * 100 : null, dayPct: p.day == null || !prev ? null : p.day / Math.abs(prev) * 100, weight: gross ? Math.abs(+p.value || 0) / gross * 100 : null };
  });
}

// The Total box's numbers.
export function summarize(rows, { cash = null, equity = null } = {}) {
  const list = enrich(rows, cash || 0);
  const sum = k => list.reduce((s, p) => s + (+p[k] || 0), 0);
  const value = sum('value'), cost = sum('cost'), pl = sum('pl');
  const known = list.filter(p => p.day != null), day = known.length ? known.reduce((s, p) => s + p.day, 0) : null;
  const total = equity ?? (cash == null ? value : value + cash), start = day == null ? null : total - day;
  const byDay = known.filter(p => p.dayPct != null).sort((a, b) => b.dayPct - a.dayPct);
  const top = [...list].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  return {
    count: list.length, value, cost, pl, plPct: cost ? pl / cost * 100 : null, day, dayPct: start ? day / Math.abs(start) * 100 : null, total, cash,
    up: list.filter(p => p.pl > 0).length, down: list.filter(p => p.pl < 0).length,
    upToday: known.filter(p => p.day > 0).length, downToday: known.filter(p => p.day < 0).length,
    best: byDay[0] || null, worst: byDay.length > 1 ? byDay[byDay.length - 1] : null, largest: top[0] || null,
    // The allocation bar: the 6 largest holdings, then "Other", then cash.
    alloc: [...top.slice(0, 6).map(p => ({ label: p.symbol, pct: p.weight || 0 })),
      ...(top.length > 6 ? [{ label: 'Other', pct: top.slice(6).reduce((s, p) => s + (p.weight || 0), 0) }] : []),
      ...(cash > 0 && (value + cash) ? [{ label: 'Cash', pct: cash / (Math.abs(value) + cash) * 100, cash: true }] : [])].filter(x => x.pct > 0.05),
  };
}

// Sorting and the filter chips (all, winners, losers, up today, down today) plus a symbol search.
export function view(rows, { k = 'value', dir = 'desc', show = 'all', q = '' } = {}, cash = 0) {
  const d = dir === 'asc' ? 1 : -1, s = String(q || '').trim().toUpperCase();
  const keep = { all: () => true, win: p => p.pl > 0, lose: p => p.pl < 0, upday: p => p.day > 0, downday: p => p.day < 0 }[show] || (() => true);
  return enrich(rows, cash).filter(p => keep(p) && (!s || p.symbol.toUpperCase().includes(s)))
    .sort((x, y) => (k === 'symbol' ? x.symbol.localeCompare(y.symbol) : (x[k] ?? -Infinity) - (y[k] ?? -Infinity)) * d || Math.abs(y.value) - Math.abs(x.value));
}

// A CSV of the rows as shown (numbers unformatted, for a spreadsheet).
export function toCsv(rows) {
  const r2 = x => (x == null || !isFinite(x) ? '' : String(Math.round(x * 100) / 100));
  const q = x => (/[",\n]/.test(x) ? `"${String(x).replace(/"/g, '""')}"` : String(x));
  const head = ['Symbol', 'Side', 'Quantity', 'Average price', 'Price', 'Value', 'Cost', 'Weight %', 'Today $', 'Today %', 'Total P/L $', 'Total P/L %'];
  return [head, ...rows.map(p => [q(p.symbol), p.side || (p.qty < 0 ? 'short' : 'long'), p.qty, r2(p.avg), r2(p.price), r2(p.value), r2(p.cost), r2(p.weight), r2(p.day), r2(p.dayPct), r2(p.pl), r2(p.plPct)])].map(r => r.join(',')).join('\n') + '\n';
}

// Whole shares without decimals (10), fractions with up to 4 (0.1234).
export const qtyTxt = (H, q) => (Number.isInteger(+q) ? (+q).toLocaleString('en-US') : H.num(+q, 4));
const pctTxt = (H, x, d = 2) => (x == null || !isFinite(x) ? '' : H.pct(x, d));

// The Total box (HTML).
export function totalBox(H, t, { bp = null } = {}) {
  const st = (label, val, c = '', sub = '', title = '') => `<div class="stat"${title ? ` title="${H.esc(title)}"` : ''}><span>${label}</span><b class="${c}">${val}</b>${sub ? `<small class="mu pb-sub">${sub}</small>` : ''}</div>`;
  const mover = p => (p ? `<a href="#/trade?symbol=${encodeURIComponent(p.symbol)}" data-no-tr>${H.esc(p.symbol)}</a> <span class="${H.cls(p.dayPct)}">${pctTxt(H, p.dayPct)}</span>` : '-');
  const bar = t.alloc.length ? `<div class="pb-alloc" role="img" aria-label="Allocation: ${H.esc(t.alloc.map(a => `${a.label} ${a.pct.toFixed(1)}%`).join(', '))}">${t.alloc.map((a, i) => `<span class="pb-seg${a.cash ? ' cash' : ''}" data-i="${i}" style="flex-basis:${a.pct.toFixed(2)}%" title="${H.esc(a.label)} ${a.pct.toFixed(1)}%"></span>`).join('')}</div>
    <ul class="pb-legend">${t.alloc.map((a, i) => `<li><i class="pb-dot${a.cash ? ' cash' : ''}" data-i="${i}"></i>${H.esc(a.label)} <span class="mu">${a.pct.toFixed(1)}%</span></li>`).join('')}</ul>` : '';
  return `<section class="card posbox" aria-label="Totals">
    <div class="stats">
      ${st('Total value', H.money(t.total), '', t.cash == null ? 'holdings' : `holdings ${H.money(t.value)}`)}
      ${st('Today', t.day == null ? '-' : H.money(t.day), H.cls(t.day), t.day == null ? 'needs market data' : pctTxt(H, t.dayPct), "Today's change of the holdings, against the previous close")}
      ${st('Total P/L', H.money(t.pl), H.cls(t.pl), pctTxt(H, t.plPct), 'Unrealized: price now against the average price paid')}
      ${st('Cost basis', H.money(t.cost), '', 'what the holdings cost')}
      ${t.cash == null ? '' : st('Cash', H.money(t.cash), '', bp == null ? '' : `buying power ${H.money(bp)}`)}
      ${st('Positions', String(t.count), '', `<span class="pos">${t.up} up</span> · <span class="neg">${t.down} down</span>`, 'Up or down since bought')}
    </div>
    ${t.count ? `<div class="pb-facts mu">
      <span>Best today: ${mover(t.best)}</span><span>Worst today: ${mover(t.worst)}</span>
      ${t.largest ? `<span>Largest: <a href="#/trade?symbol=${encodeURIComponent(t.largest.symbol)}" data-no-tr>${H.esc(t.largest.symbol)}</a> ${(t.largest.weight || 0).toFixed(1)}%${t.largest.weight > 25 ? ' <span class="pill warn" title="One holding is more than a quarter of the account">concentrated</span>' : ''}</span>` : ''}
      ${t.day == null ? '' : `<span>Today: <span class="pos">${t.upToday} up</span> · <span class="neg">${t.downToday} down</span></span>`}
    </div>${bar}` : ''}
  </section>`;
}

// Draws the controls and the table into el, and redraws them on a sort or filter without reloading the page.
// opts: { key (the localStorage name), cash, actions(p) → HTML for the last column, sub(p) → extra text under the
// symbol, rowAttr(p) → extra attributes, priceAttr (attribute on the price cell, for live prices), bind(el) after
// each draw, empty (HTML), file (the CSV's name) }.
export function mountPositions(H, el, rows, opts = {}) {
  const key = opts.key || 'qp_pos_view';
  let st = { k: 'value', dir: 'desc', show: 'all', q: '' };
  try { st = { ...st, ...JSON.parse(localStorage.getItem(key) || '{}'), q: '' }; } catch {}
  if (opts.prefs?.sort && opts.prefs.sort !== 'last') [st.k, st.dir] = opts.prefs.sort.split('|'); // POS-07: the order chosen in the settings
  const save = () => { try { localStorage.setItem(key, JSON.stringify({ k: st.k, dir: st.dir, show: st.show })); } catch {} };
  const shows = [['all', 'All'], ['win', 'Winners'], ['lose', 'Losers'], ['upday', 'Up today'], ['downday', 'Down today']];
  const cols = [['symbol', 'Symbol'], ['qty', 'Qty'], ['price', 'Price'], ['value', 'Value'], ['weight', 'Weight'], ['pe', 'P/E'], ['day', 'Today'], ['pl', 'Total P/L']];
  el.innerHTML = `<div class="row pb-tools"${opts.tools === false ? ' hidden' : ''}>
      <input type="search" class="pb-q" placeholder="Find a symbol" aria-label="Find a symbol in your positions">
      <div class="chips" role="group" aria-label="Show">${shows.map(([k, t]) => `<button type="button" data-show="${k}" aria-pressed="${st.show === k}" class="${st.show === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <label class="pb-sort">Sort <select aria-label="Sort by">${POS_SORTS.map(([k, t]) => `<option value="${k}"${k === st.k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <button type="button" class="small ghost pb-dir" aria-label="Reverse the order">${st.dir === 'asc' ? '▲' : '▼'}</button>
      <button type="button" class="small ghost pb-csv" ${rows.length ? '' : 'disabled'}>Export CSV</button>
    </div><div class="tablewrap"><table class="postable pb-table"></table></div><p class="mu small-print pb-count" aria-live="polite"></p>`;
  const table = H.$('.pb-table', el);
  // The Positions settings (posgroup.js): columns, row spacing, detail lines, small positions hidden.
  // P/E is shown only when chosen in the settings (it needs the SEC figures, loaded after the list).
  const pr = opts.prefs || {}, vcols = cols.filter(([c]) => c === 'symbol' || (pr.cols ? pr.cols.includes(c) : c !== 'pe'));
  table.classList.toggle('pb-compact', pr.density === 'compact'); table.classList.toggle('pb-nosub', pr.sub === false);
  const gain = (usd, pct) => (usd == null ? '-' : pr.pnl === 'pct' ? (pct == null ? '-' : H.pct(pct, 2)) : H.money(usd) + (pct == null || pr.pnl === 'usd' ? '' : `<small class="mu pos-sub">${H.pct(pct, 2)}</small>`)); // dollars, percent or both (POS-07)
  let showSmall = false;
  const draw = () => {
    const all = view(rows, st, opts.cash || 0), nc = c => (c === 'symbol' ? '' : ' class="num"');
    const small = !showSmall && pr.hideUnder > 0 ? all.filter(p => Math.abs(+p.value || 0) < pr.hideUnder) : [];
    const list = small.length ? all.filter(p => !small.includes(p)) : all;
    const head = vcols.map(([c, t]) => { const on = c === st.k || (c === 'day' && st.k === 'dayPct') || (c === 'pl' && st.k === 'plPct'); return `<th${nc(c)} aria-sort="${on ? (st.dir === 'asc' ? 'ascending' : 'descending') : 'none'}"><button type="button" class="sortbtn${on ? ' on' : ''}" data-sort="${c}" data-arrow="${on ? (st.dir === 'asc' ? '▲' : '▼') : ''}">${t}</button></th>`; }).join('') + (opts.actions ? '<th><span class="sr-only">Actions</span></th>' : '');
    const cell = (c, p) => ({
      symbol: `<td><a href="#/trade?symbol=${encodeURIComponent(p.symbol)}" data-no-tr><b>${H.esc(p.symbol)}</b></a><small class="mu pos-sub">avg ${H.money(p.avg)}${opts.sub ? opts.sub(p) : ''}</small></td>`,
      qty: `<td class="num">${qtyTxt(H, p.qty)}</td>`,
      price: `<td class="num"${opts.priceAttr ? ' ' + opts.priceAttr : ''}>${H.money(p.price)}</td>`,
      value: `<td class="num">${H.money(p.value)}<small class="mu pos-sub">cost ${H.money(p.cost)}</small></td>`,
      weight: `<td class="num">${p.weight == null ? '-' : p.weight.toFixed(1) + '%'}<span class="pb-wbar" aria-hidden="true"><i style="width:${Math.min(100, p.weight || 0).toFixed(1)}%"></i></span></td>`,
      pe: `<td class="num" title="Price divided by the last annual earnings per share">${p.pe == null ? `<span class="mu">${p.peNote || '-'}</span>` : p.pe.toFixed(1)}</td>`,
      day: `<td class="num ${H.cls(p.day)}">${gain(p.day, p.dayPct)}</td>`,
      pl: `<td class="num ${H.cls(p.pl)}">${gain(p.pl, p.plPct)}</td>`,
    }[c]);
    const body = list.map(p => `<tr data-sym="${H.esc(p.symbol)}"${opts.rowAttr ? ' ' + opts.rowAttr(p) : ''}>${vcols.map(([c]) => cell(c, p).replace('<td', `<td data-c="${c}"`)).join('')}${opts.actions ? `<td class="pb-act">${opts.actions(p)}</td>` : ''}</tr>`).join('');
    const span = vcols.length + (opts.actions ? 1 : 0);
    delete table.dataset.labeled;
    table.innerHTML = `<tr>${head}</tr>${body || `<tr><td colspan="${span}" class="mu">${rows.length ? 'No positions match. <button type="button" class="small ghost" data-clear>Show all</button>' : opts.empty || 'No positions yet. <a href="#/trade">Place a trade</a> and it shows up here.'}</td></tr>`}`;
    const cnt = H.$('.pb-count', el);
    cnt.textContent = rows.length && list.length !== rows.length ? `Showing ${list.length} of ${rows.length} positions.` : '';
    if (small.length) { cnt.insertAdjacentHTML('beforeend', ` ${small.length} worth less than ${H.esc(H.money(pr.hideUnder))} hidden (still in the totals). <button type="button" class="small ghost" data-small>Show them</button>`); H.$('[data-small]', cnt).onclick = () => { showSmall = true; draw(); }; }
    H.$$('[data-sort]', table).forEach(b => (b.onclick = () => { const c = b.dataset.sort; st.dir = st.k === c ? (st.dir === 'asc' ? 'desc' : 'asc') : c === 'symbol' ? 'asc' : 'desc'; st.k = c; sync(); }));
    if (H.$('[data-clear]', table)) H.$('[data-clear]', table).onclick = () => { st.show = 'all'; st.q = ''; H.$('.pb-q', el).value = ''; sync(); };
    opts.bind?.(el, list);
  };
  const sync = () => {
    save();
    H.$$('[data-show]', el).forEach(b => { const on = b.dataset.show === st.show; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    H.$('.pb-sort select', el).value = st.k; H.$('.pb-dir', el).textContent = st.dir === 'asc' ? '▲' : '▼';
    draw();
  };
  H.$('.pb-q', el).oninput = e => { st.q = e.target.value; draw(); };
  H.$$('[data-show]', el).forEach(b => (b.onclick = () => { st.show = b.dataset.show; sync(); }));
  H.$('.pb-sort select', el).onchange = e => { st.k = e.target.value; st.dir = st.k === 'symbol' ? 'asc' : 'desc'; sync(); };
  H.$('.pb-dir', el).onclick = () => { st.dir = st.dir === 'asc' ? 'desc' : 'asc'; sync(); };
  H.$('.pb-csv', el).onclick = () => {
    const blob = new Blob([toCsv(view(rows, st, opts.cash || 0))], { type: 'text/csv' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `${opts.file || 'positions'}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  draw();
  // POS-08: a position that was closed leaves the table; the search, the sort and the filter stay as they are.
  table.drop = syms => { rows = rows.filter(r => !syms.includes(r.symbol)); draw(); };
}

// The value-over-time card (both Positions pages): daily account values [{ day: 'YYYY-MM-DD', equity }].
export const RANGES = [['1m', '1M', 31], ['3m', '3M', 92], ['ytd', 'YTD', null], ['1y', '1Y', 366], ['all', 'All', Infinity]];
export function rangeOf(history, key, today = new Date().toISOString().slice(0, 10)) {
  const list = (history || []).filter(x => x && x.day && +x.equity > 0).sort((a, b) => (a.day < b.day ? -1 : 1));
  const r = RANGES.find(x => x[0] === key) || RANGES[3];
  const from = r[0] === 'ytd' ? today.slice(0, 4) + '-01-01' : r[2] === Infinity ? '' : new Date(Date.parse(today) - r[2] * 864e5).toISOString().slice(0, 10);
  return list.filter(x => x.day >= from);
}
// Change, high, low and the largest drop from a peak over the range (drawdown, as a negative percent).
export function rangeStats(list) {
  if (!list.length) return null;
  const first = +list[0].equity, last = +list[list.length - 1].equity;
  let peak = first, dd = 0, high = first, low = first;
  for (const x of list) { const v = +x.equity; peak = Math.max(peak, v); high = Math.max(high, v); low = Math.min(low, v); dd = Math.min(dd, peak ? (v / peak - 1) * 100 : 0); }
  return { first, last, change: last - first, changePct: first ? (last / first - 1) * 100 : null, high, low, drawdown: dd, days: list.length };
}
export function mountHistory(H, el, history, { key = 'qp_pos_range' } = {}) {
  let range = '3m'; try { range = localStorage.getItem(key) || '3m'; } catch {}
  const draw = () => {
    const list = rangeOf(history, range), s = rangeStats(list);
    el.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h2 style="margin:0">Value over time</h2>
      <div class="chips" role="group" aria-label="Time range" data-no-fig>${RANGES.map(([k, t]) => `<button type="button" data-rg="${k}" aria-pressed="${k === range}" class="${k === range ? 'on' : ''}">${t}</button>`).join('')}</div></div>
      ${s && s.days > 1 ? `<canvas class="pb-hist" aria-label="Account value over the range"></canvas>
      <div class="pb-facts mu"><span>Change: <b class="${H.cls(s.change)}">${H.money(s.change)}</b> <span class="${H.cls(s.changePct)}">${s.changePct == null ? '' : H.pct(s.changePct, 2)}</span></span>
        <span>High: ${H.money(s.high)}</span><span>Low: ${H.money(s.low)}</span>
        <span title="The largest drop from a high point during the range">Largest drop: <span class="${s.drawdown < 0 ? 'neg' : ''}">${s.drawdown.toFixed(2)}%</span></span><span>${s.days} days</span></div>
      <p class="mu small-print" style="margin:6px 0 0">Past values; they do not predict future results.</p>`
      : rangeOf(history, 'all').length > 1 ? `<p class="mu" style="margin-bottom:0">No values in this range. <button type="button" class="small ghost" data-rg="all">Show all ${rangeOf(history, 'all').length} days</button></p>`
      : '<p class="mu" style="margin-bottom:0">Not enough history yet. A value is saved each day, so the chart fills in over time.</p>'}`;
    H.$$('[data-rg]', el).forEach(b => (b.onclick = () => { range = b.dataset.rg; try { localStorage.setItem(key, range); } catch {} draw(); }));
    const cv = H.$('.pb-hist', el);
    if (cv) H.drawChart(cv, list.map(x => +x.equity), { base: +list[0].equity, dates: list.map(x => x.day), legend: false });
  };
  draw();
}
