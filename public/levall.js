// The list of every leveraged and inverse ETF (GET /api/levorb/all), shared by the Scanner page
// (#/scanner) and the leveraged breakout's Scanner tab (#/levorb?tab=scan). Sorted on the server;
// filtered by side and leverage here. Always shown with the daily-reset risk note.
const SORT_KEY = 'qp_lev_allsort', FILT_KEY = 'qp_lev_allfilt';
const SORTS = [['volume', 'Highest volume'], ['dollar', 'Highest dollar volume'], ['rvol', 'Volume vs usual'], ['change', 'Biggest move']];
const SIDES = [['all', 'All'], ['bull', 'Bull'], ['bear', 'Bear']];
const LEVS = [['all', 'Any'], ['3', '3x'], ['2', '2x']];
export const VIEWS = [['funds', 'Leveraged ETFs'], ['under', 'Underlying ETFs'], ['both', 'Both, grouped by underlying']];
const VIEW_KEY = 'qp_lev_allview';
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* private mode */ } return null; };
const num = (x, d = 2) => (x == null || !Number.isFinite(+x) ? '—' : (+x).toFixed(d));
const sgn = x => (x > 0 ? 'pos' : x < 0 ? 'neg' : '');
export const bigNum = v => (v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'K' : String(Math.round(v || 0)));

// Pure: which rows pass the side and leverage filters.
export function filterRows(rows, f = {}) {
  return rows.filter(r => (f.side === 'bull' ? r.lev > 0 : f.side === 'bear' ? r.lev < 0 : true)
    && (f.lev === '3' ? Math.abs(r.lev) >= 3 : f.lev === '2' ? Math.abs(r.lev) < 3 : true));
}

// Cells shared by the three views.
const pctCell = x => `<td class="num ${sgn(x || 0)}">${x == null ? '—' : `${x > 0 ? '+' : ''}${num(x)}%`}</td>`;
const usualCell = r => `<td class="num${r.pace >= 2 ? ' pos' : ''}">${r.pace != null ? num(r.pace) + '×' : r.rvol == null ? '—' : num(r.rvol) + '× <small class="mu">vs yesterday</small>'}</td>`;
// vs target: the fund's move today against its leverage times the underlying's move, in percentage points.
const gapCell = r => `<td class="num${r.gap != null && Math.abs(r.gap) >= 1 ? ' warn-t' : ''}" title="${r.target == null ? 'No price for the underlying' : `Target ${r.target > 0 ? '+' : ''}${num(r.target)}% (${r.lev}× the underlying)`}">${r.gap == null ? '—' : `${r.gap > 0 ? '+' : ''}${num(r.gap)} pts`}</td>`;
const actionsCell = (H, sym, f) => `<td class="nowrap"><button type="button" class="small ghost" data-lev-alert="${H.esc(sym)}" aria-pressed="${f.alerts?.has(sym) ? 'true' : 'false'}" title="Tell me when it trades at 3× its usual volume for the time of day (once a day)">${f.alerts?.has(sym) ? '🔔 On' : '🔔 Alert'}</button> <a href="#/trade?symbol=${encodeURIComponent(sym)}"><button type="button" class="small ghost">Trade</button></a></td>`;
const symCell = (H, sym, sub) => `<td><a href="#/chart?symbol=${encodeURIComponent(sym)}"><b data-no-tr>${H.esc(sym)}</b></a><br><small class="mu">${sub}</small></td>`;
const fundSub = (H, r) => `${r.lev > 0 ? 'Bull' : 'Bear'} ${Math.abs(r.lev)}x ${H.esc(r.u)}`;
const GAP_NOTE = '"vs target" compares the fund\'s move today with its leverage times the underlying\'s move; fees, swaps and the time of the last trade make small gaps normal, and over several days the gap grows (daily reset).';

export function rowsHtml(H, a, f = {}, max = 0) {
  if (!a.rows.length) return '<p class="mu">No market data for these funds right now.</p>';
  const all = filterRows(a.rows, f), rows = max && !f.more ? all.slice(0, max) : all;
  if (!rows.length) return '<p class="mu">No fund matches these filters.</p>';
  const lead = all[0];
  const hot = all.filter(r => r.pace >= 3).length;
  return `${hot ? `<p class="small-print"><span class="pill warn">${hot} trading at 3× usual volume or more</span></p>` : ''}${a.sort === 'volume' && lead ? `<p class="small-print">Most traded now: <b data-no-tr>${H.esc(lead.symbol)}</b> (${lead.lev > 0 ? '' : '−'}${Math.abs(lead.lev)}x ${H.esc(lead.u)}), ${bigNum(lead.vol)} shares.</p>` : ''}
  <div class="tablewrap"><table class="mb-table lev-all"><thead><tr><th>#</th><th>Fund</th><th class="num">Price</th><th class="num">Today</th><th class="num" title="The fund's move today against its leverage times the underlying's move">vs target</th><th class="num">Volume</th><th class="num">$ volume</th><th class="num" title="Today's volume against the 20-day average, allowing for how much of the session has passed">vs usual</th><th></th></tr></thead><tbody>${rows.map((r, i) => `<tr>
    <td class="mu">${i + 1}</td>${symCell(H, r.symbol, fundSub(H, r))}
    <td class="num">${r.price ? num(r.price) : '—'}</td>${pctCell(r.changePct)}${gapCell(r)}
    <td class="num">${bigNum(r.vol)}</td><td class="num">$${bigNum(r.dollarVol)}</td>${usualCell(r)}${actionsCell(H, r.symbol, f)}</tr>`).join('')}</tbody></table></div>
    ${rows.length < all.length ? `<button type="button" class="small ghost" data-lev-more>Show all ${all.length}</button>` : ''}
    <p class="mu small-print">${all.length} of ${a.rows.length} funds · updated ${new Date(a.at).toLocaleTimeString()}${a.missing ? ` · ${a.missing} with no data` : ''} · refreshes every minute. ${a.session === 'pre' ? 'Before 9:30 New York time: pre-market volume only, compared with yesterday\'s whole day.' : '"vs usual" is today\'s volume against the 20-day average, allowing for how much of the session has passed (an estimate; volume is heaviest at the open).'} ${GAP_NOTE}</p>`;
}

// Pure: the underlyings that still have a fund after the side and leverage filters, each with only those funds.
export function filterUnders(unders, f = {}) {
  return (unders || []).map(u => ({ ...u, funds: filterRows(u.funds.map(x => ({ ...x })), f) })).filter(u => u.funds.length);
}
// The bull share of today's leveraged dollar volume on an underlying, as a bar: where the leveraged money leaned.
const flowCell = u => {
  if (u.bullShare == null) return '<td class="mu">—</td>';
  const p = Math.round(u.bullShare * 100);
  return `<td class="lev-flow" title="Of $${bigNum(u.levDollar)} traded today in its leveraged funds, ${p}% went to bull funds and ${100 - p}% to bear funds"><span class="lev-flowbar" role="img" aria-label="${p}% bull, ${100 - p}% bear"><i style="width:${p}%"></i></span><small>${p}% bull · $${bigNum(u.levDollar)}</small></td>`;
};
const chips = (H, u) => u.funds.map(x => `<a class="lev-chip ${x.lev > 0 ? 'bull' : 'bear'}" href="#/chart?symbol=${encodeURIComponent(x.symbol)}" title="${x.lev > 0 ? 'Bull' : 'Bear'} ${Math.abs(x.lev)}x ${H.esc(u.symbol)}${x.gap == null ? '' : `, ${x.gap > 0 ? '+' : ''}${num(x.gap)} pts vs target`}"><b data-no-tr>${H.esc(x.symbol)}</b> ${x.lev > 0 ? '' : '−'}${Math.abs(x.lev)}x <span class="${sgn(x.changePct || 0)}">${x.changePct == null ? '—' : `${x.changePct > 0 ? '+' : ''}${num(x.changePct)}%`}</span></a>`).join('');
const underSub = (H, u) => `${H.esc(u.name || '')}${u.type === 'stock' ? ' <span class="pill">stock</span>' : ''}`;

// The underlying ETFs (and the three single stocks) with their leveraged funds and where the leveraged money went.
export function underHtml(H, a, f = {}, max = 0) {
  if (!a.unders?.length) return '<p class="mu">No market data for the underlying ETFs right now.</p>';
  const all = filterUnders(a.unders, f), rows = max && !f.more ? all.slice(0, max) : all;
  if (!rows.length) return '<p class="mu">No underlying has a fund that matches these filters.</p>';
  return `<div class="tablewrap"><table class="mb-table lev-all lev-under"><thead><tr><th>#</th><th>Underlying</th><th class="num">Price</th><th class="num">Today</th><th class="num">Volume</th><th class="num">$ volume</th><th class="num" title="Today's volume against the 20-day average">vs usual</th><th title="Bull against bear dollars traded today in its leveraged funds">Leveraged flow</th><th>Leveraged funds</th><th></th></tr></thead><tbody>${rows.map((u, i) => `<tr>
    <td class="mu">${i + 1}</td>${symCell(H, u.symbol, underSub(H, u))}
    <td class="num">${u.price ? num(u.price) : '—'}</td>${pctCell(u.changePct)}
    <td class="num">${bigNum(u.vol)}</td><td class="num">$${bigNum(u.dollarVol)}</td>${usualCell(u)}${flowCell(u)}
    <td class="lev-chips">${chips(H, u)}</td>${actionsCell(H, u.symbol, f)}</tr>`).join('')}</tbody></table></div>
    ${rows.length < all.length ? `<button type="button" class="small ghost" data-lev-more>Show all ${all.length}</button>` : ''}
    <p class="mu small-print">${all.length} of ${a.unders.length} underlyings · updated ${new Date(a.at).toLocaleTimeString()}${a.underMissing ? ` · ${a.underMissing} with no data` : ''} · refreshes every minute. "Leveraged flow" is the share of today's dollar volume in its leveraged funds that went to bull funds: where short-term traders leaned, not a forecast. TSLA, NVDA and MSTR are single stocks, not ETFs; VIX futures and Bitcoin funds have no underlying to show here.</p>`;
}

// Both: each underlying, then its leveraged funds under it (funds without a listed underlying at the end).
export function groupedHtml(H, a, f = {}, max = 0) {
  if (!a.rows.length) return '<p class="mu">No market data for these funds right now.</p>';
  const allG = filterUnders(a.unders, f), groups = max && !f.more ? allG.slice(0, Math.max(3, Math.ceil(max / 3))) : allG, byU = new Map(a.rows.map(r => [r.symbol, r]));
  const listed = new Set((a.unders || []).map(u => u.symbol)), rest = filterRows(a.rows.filter(r => !listed.has(r.u)), f);
  if (!groups.length && !rest.length) return '<p class="mu">No fund matches these filters.</p>';
  const fundRow = r => `<tr class="lev-sub"><td></td>${symCell(H, r.symbol, fundSub(H, r))}<td class="num">${r.price ? num(r.price) : '—'}</td>${pctCell(r.changePct)}${gapCell(r)}<td class="num">${bigNum(r.vol)}</td><td class="num">$${bigNum(r.dollarVol)}</td>${usualCell(r)}${actionsCell(H, r.symbol, f)}</tr>`;
  return `<div class="tablewrap"><table class="mb-table lev-all lev-group"><thead><tr><th>#</th><th>Underlying / fund</th><th class="num">Price</th><th class="num">Today</th><th class="num" title="A fund's move today against its leverage times the underlying's move">vs target</th><th class="num">Volume</th><th class="num">$ volume</th><th class="num">vs usual</th><th></th></tr></thead><tbody>${groups.map((u, i) => `<tr class="lev-head">
    <td class="mu">${i + 1}</td>${symCell(H, u.symbol, `${underSub(H, u)}${u.bullShare == null ? '' : ` · flow ${Math.round(u.bullShare * 100)}% bull`}`)}
    <td class="num">${u.price ? num(u.price) : '—'}</td>${pctCell(u.changePct)}<td class="num mu">—</td><td class="num">${bigNum(u.vol)}</td><td class="num">$${bigNum(u.dollarVol)}</td>${usualCell(u)}${actionsCell(H, u.symbol, f)}</tr>
    ${u.funds.map(x => byU.get(x.symbol)).filter(Boolean).map(fundRow).join('')}`).join('')}
    ${rest.length && groups.length === allG.length ? `<tr class="lev-head"><td></td><td colspan="8"><b>Other funds</b> <small class="mu">(VIX futures, Bitcoin)</small></td></tr>${rest.map(fundRow).join('')}` : ''}</tbody></table></div>
    ${groups.length < allG.length ? `<button type="button" class="small ghost" data-lev-more>Show all ${allG.length} underlyings</button>` : ''}
    <p class="mu small-print">${allG.length} underlyings · ${a.rows.length} funds · updated ${new Date(a.at).toLocaleTimeString()} · refreshes every minute. ${GAP_NOTE}</p>`;
}

// Draws the card into box. opts: { max: rows shown before "Show all", link: true adds the strategy link }.
export function levAllCard(box, H, opts = {}) {
  const pick = (list, v) => (list.some(([k]) => k === v) ? v : list[0][0]);
  let saved = {}; try { saved = JSON.parse(store(FILT_KEY) || '{}') || {}; } catch { saved = {}; }
  const f = { side: pick(SIDES, saved.side), lev: pick(LEVS, saved.lev), more: false, alerts: new Set() };
  const seg = (name, list, on) => `<div class="seg" role="group" aria-label="${name}">${list.map(([k, t]) => `<button type="button" data-${name}="${k}" class="${k === on ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  box.innerHTML = `<div class="lev-scanctl"><h2>All leveraged ETFs</h2><label class="mb-f">Show<select data-lev-view>${VIEWS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label><label class="mb-f">Sort by<select data-lev-sort>${SORTS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label></div>
    <div class="row lev-filt">${seg('side', SIDES, f.side)}${seg('lev', LEVS, f.lev)}</div>
    <p class="mu small-print">Every leveraged and inverse fund the app knows, with today's volume. Leveraged funds reset daily: over several days they can lose money even when the index ends higher. High risk; never a safe holding. 🔔 Alert tells you, once a day, when a fund trades at 3× its usual volume for the time of day (Alerts page to manage).${opts.link ? ' <a href="#/levorb">Leveraged ETF breakout strategy</a>' : ''}</p>
    <div data-lev-out aria-live="polite"><p class="mu">Loading…</p></div>`;
  const sel = box.querySelector('[data-lev-sort]'), out = box.querySelector('[data-lev-out]');
  sel.value = pick(SORTS, store(SORT_KEY));
  const viewSel = box.querySelector('[data-lev-view]'); viewSel.value = pick(VIEWS, store(VIEW_KEY));
  viewSel.onchange = () => { store(VIEW_KEY, viewSel.value); f.more = false; draw(); };
  let data = null, timer = null;
  const draw = () => {
    if (!data) return;
    const v = viewSel.value;
    out.innerHTML = v === 'under' ? underHtml(H, data, f, opts.max || 0) : v === 'both' ? groupedHtml(H, data, f, opts.max || 0) : rowsHtml(H, data, f, opts.max || 0);
    const more = out.querySelector('[data-lev-more]'); if (more) more.onclick = () => { f.more = true; draw(); };
    // Unusual-volume alerts (LEV-06): the existing volume-spike alerts at 3× (Alerts page), once a day.
    out.querySelectorAll('[data-lev-alert]').forEach(b => (b.onclick = async () => {
      const sym = b.dataset.levAlert, on = f.alerts.has(sym); b.disabled = true;
      try {
        if (on) { const a = (await H.api('/event-alerts')).alerts.find(x => x.symbol === sym && x.kind === 'volume' && x.active); if (a) await H.api('/event-alerts/' + a.id, { method: 'PUT', body: { active: false } }); f.alerts.delete(sym); }
        else { await H.api('/event-alerts', { body: { symbol: sym, kind: 'volume', factor: 3 } }); f.alerts.add(sym); }
        draw();
      } catch (e) { b.disabled = false; b.title = e.message; b.textContent = '⚠ ' + e.message.slice(0, 40); }
    }));
  };
  const load = async () => {
    try { data = await H.api('/levorb/all?sort=' + encodeURIComponent(sel.value)); draw(); }
    catch (e) { if (!data) out.innerHTML = `<p class="err">${H.esc(e.message)}</p>`; }
  };
  const tick = () => { if (!box.isConnected) return clearInterval(timer); if (!document.hidden) load(); };
  timer = setInterval(tick, 60e3);
  sel.onchange = () => { store(SORT_KEY, sel.value); load(); };
  box.querySelectorAll('[data-side],[data-lev]').forEach(b => (b.onclick = () => {
    const k = b.dataset.side ? 'side' : 'lev'; f[k] = b.dataset[k];
    box.querySelectorAll(`[data-${k}]`).forEach(x => x.classList.toggle('on', x === b));
    store(FILT_KEY, JSON.stringify({ side: f.side, lev: f.lev })); draw();
  }));
  H.api('/event-alerts').then(d => { for (const a of d.alerts || []) if (a.kind === 'volume' && a.active) f.alerts.add(a.symbol); draw(); }).catch(() => {});
  load();
  return { reload: load };
}
