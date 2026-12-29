// Positions grouped by strategy (POS-03): one section per strategy with its own value, day change
// and P&L, positions with no strategy under "Unassigned", a settings gear to switch the view (kept
// for each member on the server) and a detail dialog to move a position to another strategy.
export const UNASSIGNED = 'Unassigned';
const cents = x => Math.round((+x || 0) * 100);

// Pure. rows: [{ symbol, value, day, pl }]; assign: { SYMBOL: { key } }; names: { key: name }.
// Sections are sorted by value, Unassigned last; sums are in whole cents, so the sections add up
// exactly to the combined total of the same rows.
export function groupByStrategy(rows, assign = {}, names = {}) {
  const map = new Map();
  for (const r of rows || []) {
    const k = assign[r.symbol]?.key || '';
    if (!map.has(k)) map.set(k, { key: k, name: k ? names[k] || 'Strategy no longer found' : UNASSIGNED, rows: [] });
    map.get(k).rows.push(r);
  }
  const out = [...map.values()].map(s => {
    const days = s.rows.filter(r => r.day != null);
    return { ...s, count: s.rows.length, value: s.rows.reduce((a, r) => a + cents(r.value), 0) / 100, day: days.length ? days.reduce((a, r) => a + cents(r.day), 0) / 100 : null, pl: s.rows.reduce((a, r) => a + cents(r.pl), 0) / 100 };
  });
  return out.sort((a, b) => (!a.key) - (!b.key) || b.value - a.value || a.name.localeCompare(b.name));
}

// Pure. The combined totals of the same rows, summed the same way.
export function combined(rows) {
  const days = (rows || []).filter(r => r.day != null);
  return { value: (rows || []).reduce((a, r) => a + cents(r.value), 0) / 100, day: days.length ? days.reduce((a, r) => a + cents(r.day), 0) / 100 : null, pl: (rows || []).reduce((a, r) => a + cents(r.pl), 0) / 100 };
}

const CLOSED = 'qp_pos_grp_closed';
const readClosed = () => { try { return new Set(JSON.parse(localStorage.getItem(CLOSED) || '[]')); } catch { return new Set(); } };
const saveClosed = s => { try { localStorage.setItem(CLOSED, JSON.stringify([...s].slice(-100))); } catch {} };

// The grouped view. opts: the posbox.mountPositions options, plus { mount, grp, live, key }.
export function mountGrouped(H, el, rows, opts) {
  const names = Object.fromEntries((opts.grp?.strategies || []).map(s => [s.key, s.name]));
  const kinds = Object.fromEntries((opts.grp?.strategies || []).map(s => [s.key, s.kind]));
  const secs = groupByStrategy(rows, opts.grp?.assign || {}, names), all = combined(rows), closed = readClosed();
  const status = opts.live ? '<span class="pill warn">Live</span>' : '<span class="pill">Paper</span>';
  const share = v => (all.value ? ` · ${((v / all.value) * 100).toFixed(1)}%` : '');
  const sum = secs.reduce((a, s) => a + cents(s.value), 0) / 100;
  el.innerHTML = secs.length ? `${secs.map((s, i) => `<details class="pg-sec" data-sec="${H.esc(s.key)}"${(opts.prefs?.sections === 'closed' ? false : opts.prefs?.sections === 'open' ? true : !closed.has(s.key || '-')) ? ' open' : ''}>
      <summary><span class="pg-name"><b>${H.esc(s.name)}</b><span class="mu small-print">${s.key ? H.esc(kinds[s.key] || 'Strategy') : 'Opened by hand or outside the app'} · ${s.count} position${s.count === 1 ? '' : 's'}${share(s.value)}</span></span>
        ${s.key ? status : ''}<span class="pg-tot"><span><small class="mu">Value</small>${H.money(s.value)}</span><span class="${H.cls(s.day)}"><small class="mu">Today</small>${s.day == null ? '-' : H.money(s.day)}</span><span class="${H.cls(s.pl)}"><small class="mu">P&amp;L</small>${H.money(s.pl)}</span></span></summary>
      <div class="pg-body" id="pgBody${i}"></div></details>`).join('')}
    <p class="mu small-print pg-check">All sections together: ${H.money(sum)} in ${rows.length} positions${cents(sum) === cents(all.value) ? ', the same as the combined total.' : '.'}</p>`
    : `<p class="mu">${opts.empty || 'No open positions.'}</p>`;
  secs.forEach((s, i) => opts.mount(H, H.$('#pgBody' + i, el), s.rows, { ...opts, key: (opts.key || 'qp_pos_view') + ':grp' }));
  if (secs.length > 1) el.insertAdjacentHTML('afterbegin', '<div class="row pg-bar"><button type="button" class="small ghost" data-pg-all="1">Expand all</button><button type="button" class="small ghost" data-pg-all="0">Collapse all</button></div>');
  H.$$('[data-pg-all]', el).forEach(b => (b.onclick = () => H.$$('details.pg-sec', el).forEach(d => (d.open = b.dataset.pgAll === '1'))));
  H.$$('details.pg-sec', el).forEach(d => d.addEventListener('toggle', () => { const k = d.dataset.sec || '-'; d.open ? closed.delete(k) : closed.add(k); saveClosed(closed); }));
}

// Group by asset type (POS-06): stocks vs bonds (then commodities, crypto), then single companies vs funds,
// then sector, or for a fund its category. classes: { SYMBOL: { asset, vehicle: 'single'|'fund', sector } }
// from GET /api/posstrategy/classes. Pure; every level adds up exactly (whole cents) to the level above.
export const ASSET_ORDER = ['Stocks', 'Bonds', 'Commodities', 'Crypto', 'Other'];
const VEHICLE = { Stocks: ['Individual stocks', 'Stock ETFs & funds'], Bonds: ['Individual bonds', 'Bond ETFs & funds'], Commodities: ['Commodities', 'Commodity funds'], Crypto: ['Coins', 'Crypto funds'], Other: ['Single holdings', 'Funds'] };
const sums = rows => ({ count: rows.length, ...combined(rows) });
export function groupByAsset(rows, classes = {}) {
  const tree = new Map();
  for (const r of rows || []) {
    const c = classes[String(r.symbol).toUpperCase()] || {};
    const asset = ASSET_ORDER.includes(c.asset) ? c.asset : 'Other', veh = c.vehicle === 'fund' ? 1 : 0, sector = c.sector || 'Other';
    if (!tree.has(asset)) tree.set(asset, new Map());
    const v = tree.get(asset); if (!v.has(veh)) v.set(veh, new Map());
    const sec = v.get(veh); if (!sec.has(sector)) sec.set(sector, []);
    sec.get(sector).push(r);
  }
  const byValue = (a, b) => (a.name === 'Other') - (b.name === 'Other') || b.value - a.value || a.name.localeCompare(b.name);
  return [...tree.entries()].sort((a, b) => ASSET_ORDER.indexOf(a[0]) - ASSET_ORDER.indexOf(b[0])).map(([asset, vs]) => {
    const kids = [...vs.entries()].sort((a, b) => a[0] - b[0]).map(([veh, secs]) => {
      const leaves = [...secs.entries()].map(([sector, rs]) => ({ key: `${asset}/${veh}/${sector}`, name: sector, rows: rs, ...sums(rs) })).sort(byValue);
      const rs = leaves.flatMap(l => l.rows);
      return { key: `${asset}/${veh}`, name: VEHICLE[asset][veh], rows: rs, children: leaves, ...sums(rs) };
    });
    const rs = kids.flatMap(k => k.rows);
    return { key: asset, name: asset, rows: rs, children: kids, ...sums(rs) };
  });
}

const CLASSES = new Map();
export async function loadClasses(H, symbols) {
  const need = [...new Set(symbols.map(s => String(s).toUpperCase()))].filter(s => !CLASSES.has(s));
  for (let i = 0; i < need.length; i += 200) {
    const d = await H.api('/posstrategy/classes?symbols=' + encodeURIComponent(need.slice(i, i + 200).join(','))).catch(() => null);
    if (!d?.classes) return null;
    for (const [k, v] of Object.entries(d.classes)) CLASSES.set(k, v);
  }
  return Object.fromEntries(symbols.map(s => [String(s).toUpperCase(), CLASSES.get(String(s).toUpperCase())]).filter(([, v]) => v));
}

// The nested view: one section per asset, inside it single companies vs funds, inside that each sector.
export function mountAssets(H, el, rows, classes, opts) {
  const tree = groupByAsset(rows, classes), all = combined(rows), closed = readClosed();
  const share = v => (all.value ? ((v / all.value) * 100).toFixed(1) + '%' : '');
  const isOpen = k => (opts.prefs?.sections === 'closed' ? false : opts.prefs?.sections === 'open' ? true : !closed.has('a:' + k));
  const leaves = [];
  // A level with only one group adds a header and no information, so it folds into its parent's line
  // ("Bonds · all Bond ETFs & funds · Total bond market").
  const sec = (n, depth) => {
    let body = n; const path = [];
    while (body.children?.length === 1) { body = body.children[0]; path.push(body.name); }
    const leaf = !body.children, id = leaf ? `pgA${leaves.push(body) - 1}` : '';
    return `<details class="pg-sec pg-l${depth}" data-sec="a:${H.esc(n.key)}"${isOpen(n.key) ? ' open' : ''}>
      <summary><span class="pg-name"><b>${H.esc(n.name)}</b><span class="mu small-print">${path.length ? `${path.map(H.esc).join(' · ')} · ` : ''}${n.count} position${n.count === 1 ? '' : 's'} · ${share(n.value)} of the total</span></span>
        <span class="pg-tot"><span><small class="mu">Value</small>${H.money(n.value)}</span><span class="${H.cls(n.day)}"><small class="mu">Today</small>${n.day == null ? '-' : H.money(n.day)}</span><span class="${H.cls(n.pl)}"><small class="mu">P&amp;L</small>${H.money(n.pl)}</span></span></summary>
      <div class="pg-body"${id ? ` id="${id}"` : ''}>${leaf ? '' : body.children.map(c => sec(c, depth + 1)).join('')}</div></details>`;
  };
  const bar = tree.length ? `<div class="pg-mix" role="img" aria-label="${H.esc(tree.map(t => `${t.name} ${share(t.value)}`).join(', '))}">${tree.map(t => `<i class="pg-mix-${H.esc(t.name.toLowerCase())}" style="width:${all.value ? Math.max(0, (t.value / all.value) * 100).toFixed(2) : 0}%" title="${H.esc(t.name)} ${share(t.value)}"></i>`).join('')}</div>
    <p class="pg-mixkey small-print">${tree.map(t => `<span><i class="pg-mix-${H.esc(t.name.toLowerCase())}" aria-hidden="true"></i>${H.esc(t.name)} <b>${share(t.value)}</b></span>`).join('')}</p>` : '';
  el.innerHTML = tree.length ? `<div class="row pg-bar"><button type="button" class="small ghost" data-pg-all="1">Expand all</button><button type="button" class="small ghost" data-pg-all="0">Collapse all</button></div>${bar}
    ${tree.map(t => sec(t, 1)).join('')}
    <p class="mu small-print pg-check">All sections together: ${H.money(tree.reduce((a, t) => a + cents(t.value), 0) / 100)} in ${rows.length} positions, the same as the combined total. Grouped by what each holding is: the fund lists in the app, and the SEC's company list and industry code for single companies.</p>`
    : `<p class="mu">${opts.empty || 'No open positions.'}</p>`;
  leaves.forEach((n, i) => opts.mount(H, H.$('#pgA' + i, el), n.rows, { ...opts, tools: false, key: (opts.key || 'qp_pos_view') + ':asset' }));
  H.$$('[data-pg-all]', el).forEach(b => (b.onclick = () => H.$$('details.pg-sec', el).forEach(d => (d.open = b.dataset.pgAll === '1'))));
  H.$$('details.pg-sec', el).forEach(d => d.addEventListener('toggle', e => { if (e.target !== d) return; const k = d.dataset.sec; d.open ? closed.delete(k) : closed.add(k); saveClosed(closed); }));
}

// The Positions settings (the gear), the same on both Positions pages and in both views. Kept for each
// member on the server (user setting posPrefs); cleanPrefs is used by the page and the server alike.
export const PREF_COLS = [['qty', 'Quantity'], ['price', 'Price'], ['value', 'Value'], ['weight', 'Weight'], ['pe', 'P/E ratio'], ['day', 'Today'], ['pl', 'Total P/L']];
export const GROUP_BY = ['none', 'strategy', 'asset'];
export const PREF_DEFAULTS = Object.freeze({ grouped: false, groupBy: 'none', cols: PREF_COLS.map(c => c[0]).filter(c => c !== 'pe'), density: 'comfortable', sub: true, hideUnder: 0, sections: 'remember', sort: 'last', pnl: 'both', start: 'one' });
export const SORT_DEFAULTS = [['last', 'As I left it on this device'], ['value|desc', 'Largest value first'], ['day|desc', 'Best today first'], ['day|asc', 'Worst today first'], ['pl|desc', 'Largest profit first'], ['pl|asc', 'Largest loss first'], ['symbol|asc', 'Symbol, A to Z']];
export function cleanPrefs(p = {}) {
  const d = PREF_DEFAULTS, ok = new Set(PREF_COLS.map(c => c[0]));
  const cols = Array.isArray(p.cols) ? PREF_COLS.map(c => c[0]).filter(c => p.cols.includes(c)) : d.cols;
  const hu = +p.hideUnder;
  // groupBy (POS-06) replaces the old on/off "grouped" (by strategy); grouped stays for older pages and the server.
  const groupBy = GROUP_BY.includes(p.groupBy) ? p.groupBy : p.grouped ? 'strategy' : d.groupBy;
  return {
    grouped: groupBy === 'strategy',
    groupBy,
    // At least the value column stays, so a row always shows what it is worth.
    cols: cols.length ? cols.filter(c => ok.has(c)) : ['value'],
    density: p.density === 'compact' ? 'compact' : 'comfortable',
    sub: p.sub == null ? d.sub : !!p.sub,
    hideUnder: Number.isFinite(hu) && hu > 0 ? Math.min(1e6, Math.round(hu * 100) / 100) : 0,
    sections: ['remember', 'open', 'closed'].includes(p.sections) ? p.sections : d.sections,
    sort: SORT_DEFAULTS.some(x => x[0] === p.sort) ? p.sort : d.sort, // POS-07
    pnl: ['both', 'usd', 'pct'].includes(p.pnl) ? p.pnl : d.pnl,
    start: p.start === 'all' ? 'all' : 'one',
  };
}

// Resolves with the new settings, or null when cancelled.
export function settingsDialog(H, prefs) {
  const p = cleanPrefs(prefs), chk = on => (on ? ' checked' : '');
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.className = 'pg-dlg pg-set';
    d.setAttribute('aria-labelledby', 'pgSetT');
    const sel = (name, list, v) => `<select name="${name}">${list.map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`, hint = t => `<span class="mu small-print">${t}</span>`;
    const pick = (v, t, about) => `<label class="switch-row"><input type="radio" name="groupBy" value="${v}"${chk(p.groupBy === v)}> <span><b>${t}</b><br>${hint(about)}</span></label>`;
    const line = (t, field, about = '') => `<label class="pg-line"><span><b>${t}</b>${about ? hint(about) : ''}</span>${field}</label>`;
    d.innerHTML = `<form method="dialog"><h2 id="pgSetT">Positions settings</h2>
      <fieldset><legend>Grouping and sorting</legend>
        ${pick('none', 'Single list', 'Every position in one list.')}
        ${pick('asset', 'Group by asset type', 'Stocks, bonds and the rest, then companies or funds, then sector.')}
        ${pick('strategy', 'Group by strategy', 'A section for each strategy. Positions you opened yourself go under Unassigned.')}
        ${line('Sections open', sel('sections', [['remember', 'As I left them'], ['open', 'All open'], ['closed', 'All closed']], p.sections), 'When the list is grouped.')}
        ${line('Sort by', sel('sort', SORT_DEFAULTS, p.sort), 'You can still sort by any column on the page.')}
      </fieldset>
      <fieldset><legend>Columns</legend><div class="pg-cols">${PREF_COLS.map(([k, t]) => `<label class="pg-chk"><input type="checkbox" name="col" value="${k}"${chk(p.cols.includes(k))}> ${t}</label>`).join('')}</div>
        <p class="mu small-print">The symbol always shows. With every column off, Value stays.</p></fieldset>
      <fieldset><legend>Profit and loss</legend>
        ${line('Show as', sel('pnl', [['both', 'Dollars and percent'], ['usd', 'Dollars only'], ['pct', 'Percent only']], p.pnl), 'Today is measured from the last close, Total P/L from your average price.')}
      </fieldset>
      <fieldset><legend>Display</legend>
        ${line('Row spacing', sel('density', [['comfortable', 'Comfortable'], ['compact', 'Compact']], p.density))}
        <label class="pg-line"><span><b>Detail lines</b>${hint('Average price and cost under the main numbers.')}</span><input type="checkbox" name="sub"${chk(p.sub)}></label>
        ${line('Hide positions under', `<span class="pg-usd">$<input name="hideUnder" type="number" min="0" max="1000000" step="0.01" inputmode="decimal" value="${p.hideUnder || ''}" placeholder="0"></span>`, 'They still count in every total, and the list says how many are hidden.')}</fieldset>
      <fieldset><legend>Brokers</legend>
        ${line('Open Positions with', sel('start', [['one', 'The account in use'], ['all', 'All brokers together']], p.start), 'With two or more brokers connected.')}</fieldset>
      <div class="row pg-set-btns"><button type="button" class="ghost" data-reset>Reset to defaults</button><span style="flex:1"></span><button class="ghost" value="no" formnovalidate>Cancel</button><button value="yes">Save</button></div></form>`;
    document.body.append(d);
    H.$('[data-reset]', d).onclick = () => { d.returnValue = 'reset'; d.close('reset'); };
    d.onclose = () => {
      const v = d.returnValue;
      resolve(v === 'reset' ? cleanPrefs(PREF_DEFAULTS) : v === 'yes' ? cleanPrefs({
        groupBy: H.$('[name=groupBy]:checked', d)?.value || 'none', sections: H.$('[name=sections]', d).value,
        cols: H.$$('[name=col]:checked', d).map(x => x.value), density: H.$('[name=density]', d).value,
        sub: H.$('[name=sub]', d).checked, hideUnder: H.$('[name=hideUnder]', d).value,
        sort: H.$('[name=sort]', d).value, pnl: H.$('[name=pnl]', d).value, start: H.$('[name=start]', d).value,
      }) : null);
      d.remove();
    };
    d.showModal();
  });
}

// The position's detail view: its numbers and the strategy it belongs to, which can be changed.
// Resolves true after a move.
// P/E (POS-05): the live price divided by the last annual earnings per share from SEC filings. A loss, a
// fund or a missing filing has no P/E, and says which.
export function peOf(price, info) {
  if (!info) return { pe: null, note: '-' };
  if (info.kind === 'etf') return { pe: null, note: 'fund' };
  if (!(info.eps > 0)) return { pe: null, note: 'loss' };
  return price > 0 ? { pe: Math.round(price / info.eps * 10) / 10, note: '' } : { pe: null, note: '-' };
}
const EPS = { at: 0, year: null, map: {} };
export async function loadEps(H, symbols) {
  const want = [...new Set(symbols.filter(x => x && !x.includes('/')))];
  const fresh = Date.now() - EPS.at < 3600e3, miss = fresh ? want.filter(x => !(x in EPS.map)) : want;
  if (miss.length) {
    const r = await H.api('/fundamentals/eps?symbols=' + encodeURIComponent(miss.slice(0, 100).join(','))).catch(() => null);
    if (!r || r.unavailable) return null;
    if (!fresh) EPS.map = {};
    EPS.at = Date.now(); EPS.year = r.year;
    for (const x of miss) EPS.map[x] = r.eps[x] || null;
  }
  return { year: EPS.year, eps: EPS.map };
}
export function addPe(rows, m) {
  for (const r of rows) { const info = m.eps[r.symbol]; const { pe, note } = peOf(+r.price, info); r.pe = pe; r.peNote = note; r.epsInfo = info || null; }
  return rows;
}
const peLines = (H, p, year) => {
  const i = p.epsInfo, y = i?.year || year, fy = y ? `fiscal ${y}` : 'the last fiscal year';
  if (p.epsInfo === undefined) return '<dt>P/E ratio</dt><dd class="mu" data-pe>Loading…</dd>';
  const val = i?.kind === 'etf' ? '<span class="mu">None: a fund holds many companies</span>' : !i ? '<span class="mu">Not available</span>'
    : !(i.eps > 0) ? `<span class="mu">None: a loss in ${fy}</span>` : `${p.pe.toFixed(1)} <small class="mu">(${H.money(p.price)} ÷ ${H.money(i.eps)} earnings per share, ${fy})</small>`;
  return `<dt>P/E ratio</dt><dd data-pe>${val}</dd>${i?.kind === 'stock' && i.epsGrowth != null ? `<dt>Earnings growth</dt><dd class="${H.cls(i.epsGrowth)}">${H.pct(i.epsGrowth, 1)} <small class="mu">per share, year over year</small></dd>` : ''}`;
};

export function detailDialog(H, p, { grp, account, acctName }) {
  const cur = grp?.assign?.[p.symbol] || { key: '', by: 'auto' };
  const list = grp?.strategies || [];
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.className = 'pg-dlg';
    d.innerHTML = `<form method="dialog"><h2 data-no-tr>${H.esc(p.symbol)}</h2><p class="mu">${H.esc(acctName || account)}</p>
      <dl class="pg-dl"><dt>Quantity</dt><dd>${H.num(+p.qty, 4)}</dd><dt>Average cost</dt><dd>${H.money(p.avg)}</dd><dt>Price</dt><dd>${H.money(p.price)}</dd><dt>Value</dt><dd>${H.money(p.value)}</dd>
        <dt>Today</dt><dd class="${H.cls(p.day)}">${p.day == null ? '-' : H.money(p.day)}</dd><dt>Total P&amp;L</dt><dd class="${H.cls(p.pl)}">${H.money(p.pl)}</dd>${p.symbol.includes('/') ? '' : `<div class="pg-pe">${peLines(H, p, EPS.year)}</div>`}</dl>
      ${p.symbol.includes('/') ? '' : '<p class="mu small-print pg-penote">P/E is the price divided by a year of earnings per share, from the company\'s annual SEC filing. A high P/E means the market expects growth; it is not a buy or sell signal.</p>'}
      <label>Strategy<select name="key"><option value="">${UNASSIGNED}</option>${list.map(s => `<option value="${H.esc(s.key)}"${s.key === cur.key ? ' selected' : ''}>${H.esc(s.name)} (${H.esc(s.kind)})</option>`).join('')}</select></label>
      <p class="mu small-print">${cur.by === 'you' ? 'You moved this position here.' : cur.key ? 'Set by the strategy that opened it.' : 'Opened by hand or outside the app.'} A position belongs to one strategy at a time. Moving it changes only this view and its totals, not any order, and the move is saved in your activity log.</p>
      <p class="err" role="alert"></p>
      <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="ghost" value="no" formnovalidate>Close</button><button type="button" data-move>Move</button></div></form>`;
    document.body.append(d);
    if (p.epsInfo === undefined && !p.symbol.includes('/')) loadEps(H, [p.symbol]).then(m => { const box = H.$('.pg-pe', d); if (!box) return; if (m) addPe([p], m); else p.epsInfo = null; box.innerHTML = peLines(H, p, m?.year); });
    let moved = false;
    H.$('[data-move]', d).onclick = async () => {
      const key = H.$('[name=key]', d).value, err = H.$('.err', d);
      if (key === (cur.key || '')) { d.close(); return; }
      try { const r = await H.api('/posstrategy/move', { method: 'POST', body: { account, symbol: p.symbol, key } }); grp.assign[p.symbol] = { key: r.key, by: 'you', at: r.at }; moved = true; d.close(); } catch (e) { err.textContent = e.message; }
    };
    d.onclose = () => { resolve(moved); d.remove(); };
    d.showModal();
  });
}

// Both Positions pages: draw the list (grouped or combined), bind Details on every redraw, and wire
// the gear. grp: the /posstrategy answer (null when it failed: the combined list, as before).
export function mountWithStrategies(H, view, { rows, mopts, mount, grp, account, acctName, live, totals }) {
  const g = grp || null;
  let prefs = cleanPrefs(g?.prefs || {}), classes = null; if (g) keepStart(prefs);
  const draw = () => {
    const el = H.$('#posList', view); if (!el) return;
    const o = { ...opts, prefs };
    if (prefs.groupBy === 'strategy' && g && rows.length) mountGrouped(H, el, rows, { ...o, tools: false, mount, grp: g, live });
    else if (prefs.groupBy === 'asset' && rows.length) {
      if (classes) mountAssets(H, el, rows, classes, { ...o, mount });
      else {
        if (!H.$('.pb-table', el)) mount(H, el, rows, o); // the combined list until the types arrive
        const want = prefs;
        loadClasses(H, rows.map(r => r.symbol)).then(c => { if (!c) return; classes = c; if (prefs === want && view.isConnected) draw(); });
      }
    } else mount(H, el, rows, o);
  };
  const opts = { ...mopts, bind: (el, list) => {
    mopts.bind?.(el, list);
    H.$$('[data-pdet]', el).forEach(b => (b.onclick = async () => {
      const p = rows.find(x => x.symbol === b.dataset.pdet);
      if (p && await detailDialog(H, p, { grp: g || { strategies: [], assign: {} }, account, acctName })) draw();
    }));
  } };
  draw();
  // P/E for every row, after the list is on screen (one cached request); drawn again only when shown.
  loadEps(H, rows.map(r => r.symbol)).then(m => { if (!m) return; addPe(rows, m); if (prefs.cols.includes('pe')) draw(); });
  // POS-08: a closed position leaves at once, in every view. `totals` reads the account again for the Total box.
  H.watchPositions?.(H.$('#posList', view), [account], { shown: () => rows, onGone: gone => {
    const list = H.$('#posList', view), syms = gone.map(r => r.symbol), tables = H.$$('.pb-table', list); rows = rows.filter(r => !syms.includes(r.symbol));
    if (rows.length && tables.length === 1 && tables[0].drop && !H.$('.pg-sec', list)) tables[0].drop(syms); else draw();
    totals?.(rows);
  } });
  const gear = H.$('#posGear', view);
  if (gear) gear.onclick = async () => {
    const next = await settingsDialog(H, prefs);
    if (!next || JSON.stringify(next) === JSON.stringify(prefs)) return;
    if (next.groupBy === 'strategy' && !g) alert('Strategies could not be loaded, so the positions stay in a single list for now. Your settings are saved.');
    prefs = next; if (g) g.prefs = next; keepStart(next); draw();
    H.api('/posstrategy/prefs', { method: 'POST', body: next }).catch(e => alert(e.message));
  };
}
// Which list Positions opens with (POS-07), remembered on the device so the page knows before it loads.
const START = 'qp_pos_start';
export const keepStart = p => { try { localStorage.setItem(START, p.start); } catch { /* private window */ } };
export async function startsWithAll(H) {
  let v = null; try { v = localStorage.getItem(START); } catch { /* private window */ }
  if (!v) { const r = await H.api('/posstrategy?account=paper&symbols=').catch(() => null); if (!r) return false; const p = cleanPrefs(r.prefs); keepStart(p); v = p.start; }
  return v === 'all';
}
/** The same settings from the page with all brokers. */
export async function openSettings(H) {
  const r = await H.api('/posstrategy?account=paper&symbols='), next = await settingsDialog(H, r.prefs); if (!next) return false;
  await H.api('/posstrategy/prefs', { method: 'POST', body: next }); keepStart(next); return true;
}
export const gearHtml = '<button type="button" class="small ghost pg-gear" id="posGear" aria-haspopup="dialog" title="Positions settings" aria-label="Positions settings"><span aria-hidden="true">⚙</span></button>';
export const detailBtn = (H, sym) => `<button class="small ghost" data-pdet="${H.esc(sym)}">Details</button>`;
export const loadStrategies = (H, account, rows) => H.api(`/posstrategy?account=${encodeURIComponent(account)}&symbols=${encodeURIComponent(rows.map(p => p.symbol).join(','))}`).catch(() => null);
