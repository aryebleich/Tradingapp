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
  el.innerHTML = secs.length ? `${secs.map((s, i) => `<details class="pg-sec" data-sec="${H.esc(s.key)}"${closed.has(s.key || '-') ? '' : ' open'}>
      <summary><span class="pg-name"><b>${H.esc(s.name)}</b><span class="mu small-print">${s.key ? H.esc(kinds[s.key] || 'Strategy') : 'Opened by hand or outside the app'} · ${s.count} position${s.count === 1 ? '' : 's'}${share(s.value)}</span></span>
        ${s.key ? status : ''}<span class="pg-tot"><span><small class="mu">Value</small>${H.money(s.value)}</span><span class="${H.cls(s.day)}"><small class="mu">Today</small>${s.day == null ? '-' : H.money(s.day)}</span><span class="${H.cls(s.pl)}"><small class="mu">P&amp;L</small>${H.money(s.pl)}</span></span></summary>
      <div class="pg-body" id="pgBody${i}"></div></details>`).join('')}
    <p class="mu small-print pg-check">All sections together: ${H.money(sum)} in ${rows.length} positions${cents(sum) === cents(all.value) ? ', the same as the combined total.' : '.'}</p>`
    : `<p class="mu">${opts.empty || 'No open positions.'}</p>`;
  secs.forEach((s, i) => opts.mount(H, H.$('#pgBody' + i, el), s.rows, { ...opts, key: (opts.key || 'qp_pos_view') + ':grp' }));
  H.$$('details.pg-sec', el).forEach(d => d.addEventListener('toggle', () => { const k = d.dataset.sec || '-'; d.open ? closed.delete(k) : closed.add(k); saveClosed(closed); }));
}

// The settings gear: one switch for now ("Group by strategy"). Resolves with the new value or null.
export function settingsDialog(H, grouped) {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.className = 'pg-dlg';
    d.innerHTML = `<form method="dialog"><h2>Positions settings</h2>
      <label class="switch-row"><input type="checkbox" name="grouped"${grouped ? ' checked' : ''}> <span><b>Group by strategy</b><br><span class="mu small-print">One section for each strategy with its own value, day change and P&amp;L. Positions opened without a strategy go under Unassigned. Turn it off to return to the combined list.</span></span></label>
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="ghost" value="no" formnovalidate>Cancel</button><button value="yes">Save</button></div></form>`;
    document.body.append(d);
    d.onclose = () => { resolve(d.returnValue === 'yes' ? !!H.$('[name=grouped]', d).checked : null); d.remove(); };
    d.showModal();
  });
}

// The position's detail view: its numbers and the strategy it belongs to, which can be changed.
// Resolves true after a move.
export function detailDialog(H, p, { grp, account, acctName }) {
  const cur = grp?.assign?.[p.symbol] || { key: '', by: 'auto' };
  const list = grp?.strategies || [];
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.className = 'pg-dlg';
    d.innerHTML = `<form method="dialog"><h2 data-no-tr>${H.esc(p.symbol)}</h2><p class="mu">${H.esc(acctName || account)}</p>
      <dl class="pg-dl"><dt>Quantity</dt><dd>${H.num(+p.qty, 4)}</dd><dt>Average cost</dt><dd>${H.money(p.avg)}</dd><dt>Price</dt><dd>${H.money(p.price)}</dd><dt>Value</dt><dd>${H.money(p.value)}</dd>
        <dt>Today</dt><dd class="${H.cls(p.day)}">${p.day == null ? '-' : H.money(p.day)}</dd><dt>Total P&amp;L</dt><dd class="${H.cls(p.pl)}">${H.money(p.pl)}</dd></dl>
      <label>Strategy<select name="key"><option value="">${UNASSIGNED}</option>${list.map(s => `<option value="${H.esc(s.key)}"${s.key === cur.key ? ' selected' : ''}>${H.esc(s.name)} (${H.esc(s.kind)})</option>`).join('')}</select></label>
      <p class="mu small-print">${cur.by === 'you' ? 'You moved this position here.' : cur.key ? 'Set by the strategy that opened it.' : 'Opened by hand or outside the app.'} A position belongs to one strategy at a time. Moving it changes only this view and its totals, not any order, and the move is saved in your activity log.</p>
      <p class="err" role="alert"></p>
      <div class="row" style="justify-content:flex-end;margin-top:10px"><button class="ghost" value="no" formnovalidate>Close</button><button type="button" data-move>Move</button></div></form>`;
    document.body.append(d);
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
export function mountWithStrategies(H, view, { rows, mopts, mount, grp, account, acctName, live }) {
  const g = grp || null;
  const draw = () => {
    const el = H.$('#posList', view); if (!el) return;
    if (g?.grouped && rows.length) mountGrouped(H, el, rows, { ...opts, tools: false, mount, grp: g, live });
    else mount(H, el, rows, opts);
  };
  const opts = { ...mopts, bind: (el, list) => {
    mopts.bind?.(el, list);
    H.$$('[data-pdet]', el).forEach(b => (b.onclick = async () => {
      const p = rows.find(x => x.symbol === b.dataset.pdet);
      if (p && await detailDialog(H, p, { grp: g || { strategies: [], assign: {} }, account, acctName })) draw();
    }));
  } };
  draw();
  const gear = H.$('#posGear', view);
  if (gear) gear.onclick = async () => {
    if (!g) return alert('Strategies could not be loaded. Try again in a moment.');
    const on = await settingsDialog(H, !!g.grouped);
    if (on == null || on === !!g.grouped) return;
    g.grouped = on; draw();
    H.api('/posstrategy/view', { method: 'POST', body: { grouped: on } }).catch(e => alert(e.message));
  };
}
export const gearHtml = '<button type="button" class="small ghost pg-gear" id="posGear" aria-haspopup="dialog" title="Positions settings" aria-label="Positions settings"><span aria-hidden="true">⚙</span></button>';
export const detailBtn = (H, sym) => `<button class="small ghost" data-pdet="${H.esc(sym)}">Details</button>`;
export const loadStrategies = (H, account, rows) => H.api(`/posstrategy?account=${encodeURIComponent(account)}&symbols=${encodeURIComponent(rows.map(p => p.symbol).join(','))}`).catch(() => null);
