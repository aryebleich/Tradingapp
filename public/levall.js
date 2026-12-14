// The list of every leveraged and inverse ETF (GET /api/levorb/all), shared by the Scanner page
// (#/scanner) and the leveraged breakout's Scanner tab (#/levorb?tab=scan). Sorted on the server;
// filtered by side and leverage here. Always shown with the daily-reset risk note.
const SORT_KEY = 'qp_lev_allsort', FILT_KEY = 'qp_lev_allfilt';
const SORTS = [['volume', 'Highest volume'], ['dollar', 'Highest dollar volume'], ['rvol', 'Volume vs usual'], ['change', 'Biggest move']];
const SIDES = [['all', 'All'], ['bull', 'Bull'], ['bear', 'Bear']];
const LEVS = [['all', 'Any'], ['3', '3x'], ['2', '2x']];
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* private mode */ } return null; };
const num = (x, d = 2) => (x == null || !Number.isFinite(+x) ? '—' : (+x).toFixed(d));
const sgn = x => (x > 0 ? 'pos' : x < 0 ? 'neg' : '');
export const bigNum = v => (v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'K' : String(Math.round(v || 0)));

// Pure: which rows pass the side and leverage filters.
export function filterRows(rows, f = {}) {
  return rows.filter(r => (f.side === 'bull' ? r.lev > 0 : f.side === 'bear' ? r.lev < 0 : true)
    && (f.lev === '3' ? Math.abs(r.lev) >= 3 : f.lev === '2' ? Math.abs(r.lev) < 3 : true));
}

export function rowsHtml(H, a, f = {}, max = 0) {
  if (!a.rows.length) return '<p class="mu">No market data for these funds right now.</p>';
  const all = filterRows(a.rows, f), rows = max && !f.more ? all.slice(0, max) : all;
  if (!rows.length) return '<p class="mu">No fund matches these filters.</p>';
  const lead = all[0];
  const hot = all.filter(r => r.pace >= 3).length;
  return `${hot ? `<p class="small-print"><span class="pill warn">${hot} trading at 3× usual volume or more</span></p>` : ''}${a.sort === 'volume' && lead ? `<p class="small-print">Most traded now: <b data-no-tr>${H.esc(lead.symbol)}</b> (${lead.lev > 0 ? '' : '−'}${Math.abs(lead.lev)}x ${H.esc(lead.u)}), ${bigNum(lead.vol)} shares.</p>` : ''}
  <div class="tablewrap"><table class="mb-table lev-all"><thead><tr><th>#</th><th>Fund</th><th class="num">Price</th><th class="num">Today</th><th class="num">Volume</th><th class="num">$ volume</th><th class="num" title="Today's volume against the 20-day average, allowing for how much of the session has passed">vs usual</th><th></th></tr></thead><tbody>${rows.map((r, i) => `<tr>
    <td class="mu">${i + 1}</td>
    <td><a href="#/chart?symbol=${encodeURIComponent(r.symbol)}"><b data-no-tr>${H.esc(r.symbol)}</b></a><br><small class="mu">${r.lev > 0 ? 'Bull' : 'Bear'} ${Math.abs(r.lev)}x ${H.esc(r.u)}</small></td>
    <td class="num">${r.price ? num(r.price) : '—'}</td><td class="num ${sgn(r.changePct || 0)}">${r.changePct == null ? '—' : `${r.changePct > 0 ? '+' : ''}${num(r.changePct)}%`}</td>
    <td class="num">${bigNum(r.vol)}</td><td class="num">$${bigNum(r.dollarVol)}</td><td class="num${r.pace >= 2 ? ' pos' : ''}">${r.pace != null ? num(r.pace) + '×' : r.rvol == null ? '—' : num(r.rvol) + '× <small class="mu">vs yesterday</small>'}</td>
    <td class="nowrap"><button type="button" class="small ghost" data-lev-alert="${H.esc(r.symbol)}" aria-pressed="${f.alerts?.has(r.symbol) ? 'true' : 'false'}" title="Tell me when it trades at 3× its usual volume for the time of day (once a day)">${f.alerts?.has(r.symbol) ? '🔔 On' : '🔔 Alert'}</button> <a href="#/trade?symbol=${encodeURIComponent(r.symbol)}"><button type="button" class="small ghost">Trade</button></a></td></tr>`).join('')}</tbody></table></div>
    ${rows.length < all.length ? `<button type="button" class="small ghost" data-lev-more>Show all ${all.length}</button>` : ''}
    <p class="mu small-print">${all.length} of ${a.rows.length} funds · updated ${new Date(a.at).toLocaleTimeString()}${a.missing ? ` · ${a.missing} with no data` : ''} · refreshes every minute. ${a.session === 'pre' ? 'Before 9:30 New York time: pre-market volume only, compared with yesterday\'s whole day.' : '"vs usual" is today\'s volume against the 20-day average, allowing for how much of the session has passed (an estimate; volume is heaviest at the open).'}</p>`;
}

// Draws the card into box. opts: { max: rows shown before "Show all", link: true adds the strategy link }.
export function levAllCard(box, H, opts = {}) {
  const pick = (list, v) => (list.some(([k]) => k === v) ? v : list[0][0]);
  let saved = {}; try { saved = JSON.parse(store(FILT_KEY) || '{}') || {}; } catch { saved = {}; }
  const f = { side: pick(SIDES, saved.side), lev: pick(LEVS, saved.lev), more: false, alerts: new Set() };
  const seg = (name, list, on) => `<div class="seg" role="group" aria-label="${name}">${list.map(([k, t]) => `<button type="button" data-${name}="${k}" class="${k === on ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  box.innerHTML = `<div class="lev-scanctl"><h2>All leveraged ETFs</h2><label class="mb-f">Sort by<select data-lev-sort>${SORTS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label></div>
    <div class="row lev-filt">${seg('side', SIDES, f.side)}${seg('lev', LEVS, f.lev)}</div>
    <p class="mu small-print">Every leveraged and inverse fund the app knows, with today's volume. Leveraged funds reset daily: over several days they can lose money even when the index ends higher. High risk; never a safe holding. 🔔 Alert tells you, once a day, when a fund trades at 3× its usual volume for the time of day (Alerts page to manage).${opts.link ? ' <a href="#/levorb">Leveraged ETF breakout strategy</a>' : ''}</p>
    <div data-lev-out aria-live="polite"><p class="mu">Loading…</p></div>`;
  const sel = box.querySelector('[data-lev-sort]'), out = box.querySelector('[data-lev-out]');
  sel.value = pick(SORTS, store(SORT_KEY));
  let data = null, timer = null;
  const draw = () => {
    if (!data) return;
    out.innerHTML = rowsHtml(H, data, f, opts.max || 0);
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
