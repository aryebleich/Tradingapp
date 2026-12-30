// CH-01, CH-04, CH-07, C-07, C-11 to C-14 (docs/PRO_SPEC.md): the settings beside the chart. The look of the chart, each
// indicator with sliders, colors, its timeframe and its alerts, and the member's templates and saved layouts. Every change
// is drawn at once. The page (chart.js) owns the settings; this file only edits them.
import { INDICATORS, GROUPS, byId, limits, cleanParams } from './indicators.js';
import * as K from './chart-core.js';
import { NOTES, TOP } from './indicator-notes.js';
import { builder } from './indicator-builder.js';
import * as CS from './chartsync.js';
import * as SH from './chart-shapes.js';

const PAL = ['#f59e0b', '#3b82f6', '#8b5cf6', '#0ea5e9', '#f97316', '#14b8a6', '#e11d48', '#84cc16'];
export const CMP_COLORS = ['#e11d48', '#0891b2', '#8b5cf6', '#ca8a04']; // CH-10
/** The color of line j of the k-th indicator: the member's own, or one from the list. */
export const colorOf = (st, k, j = 0) => st.c?.[j] || PAL[(k + (byId(st.id)?.fill ? 0 : j)) % PAL.length];
export const priceOf = s => ({ close: b => b.c, open: b => b.o, high: b => b.h, low: b => b.l, hl2: b => (b.h + b.l) / 2, hlc3: b => (b.h + b.l + b.c) / 3, ohlc4: b => (b.o + b.h + b.l + b.c) / 4 }[s] || (b => b.c));

/** One line of text in our own dialog; null when cancelled. */
/** C-15, C-16: the levels of a Fibonacci drawing, each with its price and its own alert. Gives { lv, keep } or null. */
export function levels({ d, fmt, last, onAlert }, H) {
  return new Promise(res => {
    const m = document.createElement('dialog'), std = SH.levelsOf({ type: d.type }), row = r => { const p = SH.levelPrice(d, r); return `<li><label><input type="number" step="any" min="-1000" max="2000" inputmode="decimal" value="${+(r * 100).toFixed(2)}" aria-label="Level in percent"> %</label><b class="num" data-p>${p > 0 ? H.esc(fmt(p)) : '-'}</b><button type="button" class="ghost small" data-al>Alert</button><button type="button" class="ghost small" data-rm aria-label="Remove this level" title="Remove">×</button></li>`; };
    m.className = 'secure cfib'; m.setAttribute('aria-labelledby', 'lvH');
    m.innerHTML = `<form method="dialog"><h2 id="lvH">${d.type === 'fibx' ? 'Extension' : 'Retracement'} levels</h2><p class="mu small-print">The last price is ${H.esc(fmt(last))}. An alert tells you when the price reaches that level.</p><ul class="cfl"></ul><div class="row"><button type="button" class="ghost small" data-add>Add a level</button><button type="button" class="ghost small" data-std>Usual levels</button></div><label class="chk"><input type="checkbox" name="keep">Use these levels for new drawings</label><p class="err" role="alert"></p><div class="row" style="justify-content:flex-end;margin-top:14px"><button class="ghost" value="no" formnovalidate>Cancel</button><button value="yes">Save levels</button></div></form>`;
    const $ = s => m.querySelector(s), ul = $('.cfl'), err = $('.err'), val = li => parseFloat(li.querySelector('input').value) / 100, read = () => SH.cleanLevels([...ul.children].map(val));
    const fill = l => { ul.innerHTML = l.map(row).join(''); }; fill(SH.levelsOf(d));
    ul.oninput = e => { const li = e.target.closest('li'), p = SH.levelPrice(d, val(li)); li.querySelector('[data-p]').textContent = p > 0 ? fmt(p) : '-'; };
    let alertAt = null; ul.onclick = e => { const li = e.target.closest('li'); if (e.target.matches('[data-rm]')) { li.remove(); return; } if (e.target.matches('[data-al]')) { const p = SH.levelPrice(d, val(li)); if (!(p > 0)) { err.textContent = 'This level has no price above zero.'; return; } alertAt = p; $('[value=yes]').click(); } };
    $('[data-add]').onclick = () => { if (ul.children.length >= SH.MAX_LEVELS) { err.textContent = `Up to ${SH.MAX_LEVELS} levels.`; return; } ul.insertAdjacentHTML('beforeend', row((read()?.at(-1) ?? 0) + 0.5)); ul.lastElementChild.querySelector('input').select(); };
    $('[data-std]').onclick = () => fill(std);
    $('[value=yes]').onclick = e => { if (!read()) { e.preventDefault(); alertAt = null; err.textContent = 'Add at least one level.'; } };
    m.querySelector('form').onkeydown = e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); $('[value=yes]').click(); } };
    m.onclose = () => { const lv = read(), ok = m.returnValue === 'yes' && lv, keep = $('[name=keep]').checked; m.remove(); res(ok ? { lv: String(lv) === String(std) ? null : lv, keep } : null); if (ok && alertAt) onAlert(alertAt); };
    (document.fullscreenElement || document.body).append(m); m.showModal();
  });
}
export function ask({ title, label, hint = '', value = '', max = 40, ok = 'Save', type = 'text' }, H) {
  return new Promise(res => {
    const d = document.createElement('dialog'); d.className = 'secure'; d.setAttribute('aria-labelledby', 'askH');
    d.innerHTML = `<form method="dialog"><h2 id="askH">${H.esc(title)}</h2><label>${H.esc(label)}<input name="v" type="${type}" maxlength="${max}" value="${H.esc(value)}" autocomplete="off" required></label>${hint ? `<p class="mu small-print">${H.esc(hint)}</p>` : ''}<div class="row" style="justify-content:flex-end;margin-top:14px"><button class="ghost" value="no" formnovalidate>Cancel</button><button value="yes">${H.esc(ok)}</button></div></form>`;
    (document.fullscreenElement || document.body).append(d); const i = d.querySelector('input');
    // Enter saves; without this the first button (Cancel) would take it.
    i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('[value=yes]').click(); } };
    d.onclose = () => { const v = i.value.trim(); d.remove(); res(d.returnValue === 'yes' && v ? v : null); }; d.showModal(); i.focus(); i.select();
  });
}
/** The list of indicators, with a search. add(id) returns a message when it can't be added. */
/** C-09: every indicator with a plain sentence, by category, with the member's favorites first in reach. */
export function library({ H, cfg, add, remove, fav, setFav, own }) {
  const dlg = document.createElement('dialog'), { esc } = H, stars = new Set(fav()); let cat = stars.size ? 'fav' : 'top'; dlg.className = 'secure indlib'; dlg.setAttribute('aria-labelledby', 'ilH');
  const CATS = [...(own ? [['mine', 'My own']] : []), ['top', 'Most used'], ['fav', 'Favorites'], ['all', 'All'], ['on', 'On the chart'], ...GROUPS.map(g => [g, g])], find = Object.fromEntries(INDICATORS.map(x => [x.id, `${x.name} ${x.id} ${x.group} ${NOTES[x.id] || ''}`.toLowerCase()]));
  dlg.innerHTML = `<form method="dialog"><h2 id="ilH">Indicators <span class="mu">${INDICATORS.length}</span></h2><input name="q" type="search" placeholder="Search: RSI, bands, volume…" aria-label="Search indicators" autocomplete="off">
    <div class="chips indcats" role="group" aria-label="Categories">${CATS.map(([k, t]) => `<button type="button" class="chip" data-cat="${esc(k)}">${esc(t)}</button>`).join('')}</div>
    <p class="mu small-print" role="status" data-n></p><ul class="indlist"></ul><div class="err" role="alert"></div><div class="row"><button value="close" class="ghost">Done</button>${own ? '<button type="button" data-build>Build your own</button>' : ''}</div></form>`;
  if (own) dlg.querySelector('[data-build]').onclick = () => { dlg.close(); own.build(); };
  (document.fullscreenElement || document.body).append(dlg); dlg.showModal();
  const q = dlg.querySelector('[name=q]'), ul = dlg.querySelector('.indlist'), err = dlg.querySelector('.err'), has = id => cfg.studies.filter(s => s.id === id).length;
  const list = () => { const words = q.value.trim().toLowerCase().split(/\s+/).filter(Boolean); if (words.length) return INDICATORS.filter(x => words.every(w => find[x.id].includes(w))).sort((a, b) => (TOP.includes(b.id) - TOP.includes(a.id)) || (b.id === words[0]) - (a.id === words[0])); return cat === 'top' ? TOP.map(byId) : INDICATORS.filter(x => (cat === 'all' ? true : cat === 'fav' ? stars.has(x.id) : cat === 'on' ? has(x.id) : x.group === cat)); };
  const row = x => { const n = has(x.id), st = stars.has(x.id); return `<li data-id="${x.id}"><button type="button" class="ghost small star${st ? ' on' : ''}" data-star aria-pressed="${st}" aria-label="Favorite: ${esc(x.name)}">${st ? '★' : '☆'}</button><div><b>${esc(x.name)}</b> <span class="mu small-print">${x.pane === 'price' ? 'on price' : 'own pane'}</span><p class="mu">${esc(NOTES[x.id] || '')}</p></div><span class="acts">${n ? `<button type="button" class="ghost small" data-rm aria-label="Remove ${esc(x.name)}">Remove</button>` : ''}<button type="button" class="ghost small indadd" data-add aria-label="${n ? 'Add another' : 'Add'}: ${esc(x.name)}">${n ? 'Add another' : 'Add'}</button></span></li>`; };
  const mineRow = x => { const on = own.on(x.id); return `<li data-id="own${x.id}" data-own="${x.id}"><span aria-hidden="true">${x.spec ? '▦' : '{ }'}</span><div><b data-no-tr>${esc(x.name)}</b> <span class="mu small-print">${x.spec ? 'made with the builder' : 'script'}${x.alert ? `, alert on ${esc(x.symbol)}` : ''}</span>${x.share ? `<p class="mu">Shared by link. <button type="button" class="ghost small" data-unshare>Stop sharing</button></p>` : ''}</div><span class="acts"><button type="button" class="ghost small" data-tog>${on ? 'Remove' : 'Add'}</button><button type="button" class="ghost small" data-edit>Change</button><button type="button" class="ghost small" data-share>${x.share ? 'Copy link' : 'Share'}</button><button type="button" class="ghost small" data-del aria-label="Delete ${esc(x.name)}">Delete</button></span></li>`; };
  const drawMine = () => { const l = own.list(); ul.innerHTML = l.map(mineRow).join('') || '<li class="mu">None yet. “Build your own” makes one without code; the Script button is for formulas.</li>'; dlg.querySelector('[data-n]').textContent = `${l.length} saved`; };
  const mineClick = async (b, id) => {
    const x = own.list().find(y => y.id === id), D = b.dataset; if (!x) return;
    try {
      if ('tog' in D) { err.textContent = own.toggle(id); drawMine(); ul.querySelector(`[data-own="${id}"] [data-tog]`)?.focus(); }
      else if ('edit' in D) { dlg.close(); own.edit(x); }
      else if ('share' in D) { const link = own.link(await own.share(x, true)); drawMine(); const ok = await navigator.clipboard?.writeText(link).then(() => true).catch(() => false); err.textContent = ''; dlg.querySelector('[data-n]').innerHTML = `${ok ? 'Link copied' : 'Copy this link'}: <input readonly data-no-tr aria-label="Link" value="${esc(link)}"> Anyone with it can see and copy this indicator as it is now, never your name or account.`; }
      else if ('unshare' in D) { await own.share(x, false); drawMine(); }
      else if ('del' in D && confirm(`Delete “${x.name}”? ${x.alert ? 'Its alert stops too. ' : ''}${x.share ? 'Its link stops working. ' : ''}Copies other people saved stay theirs.`)) { await own.del(x); drawMine(); }
    } catch (e) { err.textContent = e.message; }
  };
  const draw = () => { const l = cat === 'mine' && !q.value.trim() ? [] : list(); ul.innerHTML = l.map(row).join('') || `<li class="mu">${q.value.trim() ? 'No indicator matches. Try a shorter word, such as “trend” or “volume”.' : cat === 'fav' ? 'Tap a star to keep an indicator here.' : 'None yet.'}</li>`; dlg.querySelector('[data-n]').textContent = `${l.length} shown`; dlg.querySelectorAll('[data-cat]').forEach(b => { const on = !q.value.trim() && b.dataset.cat === cat; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); if (cat === 'mine' && !q.value.trim()) drawMine(); };
  const again = (id, sel) => { const top = ul.scrollTop; draw(); ul.scrollTop = top; (ul.querySelector(`[data-id="${id}"] ${sel}`) || ul.querySelector(`[data-id="${id}"] [data-add]`) || q).focus(); };
  q.oninput = draw; q.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ul.querySelector('[data-add]')?.click(); } };
  dlg.querySelectorAll('[data-cat]').forEach(b => (b.onclick = () => { q.value = ''; cat = b.dataset.cat; draw(); ul.scrollTop = 0; }));
  ul.onclick = async e => {
    const b = e.target.closest('button'), id = b?.closest('li')?.dataset.id; if (!id) return; err.textContent = ''; if (b.closest('[data-own]')) return mineClick(b, +b.closest('[data-own]').dataset.own);
    if ('add' in b.dataset) { const why = add(id); err.textContent = why || ''; again(id, '[data-add]'); } else if ('rm' in b.dataset) { remove(id); again(id, '[data-add]'); }
    else { const on = !stars.has(id); on ? stars.add(id) : stars.delete(id); again(id, '[data-star]'); try { await setFav([...stars]); } catch (x) { on ? stars.delete(id) : stars.add(id); draw(); err.textContent = `Your favorites were not saved: ${x.message}`; } }
  };
  dlg.onclose = () => dlg.remove(); draw();
}

const NAMES = { length: 'Length', fast: 'Fast', slow: 'Slow', signal: 'Signal', mult: 'Standard deviations', source: 'Price used', average: 'Kind of average', upper: 'Overbought level', lower: 'Oversold level', smooth: 'Smoothing line (0 = off)', from: 'Starts again', anchor: 'Anchored at', l1: 'Average 1', l2: 'Average 2', l3: 'Average 3', l4: 'Average 4', l5: 'Average 5 (0 = off)', l6: 'Average 6 (0 = off)' };
const CHOICE = { ...K.SOURCES, session: 'Every session', week: 'Every week', month: 'Every month', anchor: 'At a date I pick' }, nice = k => NAMES[k] || k[0].toUpperCase() + k.slice(1).replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase();
const local = t => { const d = new Date(t - new Date(t).getTimezoneOffset() * 60e3); return d.toISOString().slice(0, 16); };

export function settings({ H, el, cfg, lib, applied, active, useTemplate, render, save, saveLib, maxLayout, reload }) {
  const { esc, $, $$ } = H; let kind = null, who = null, from = null, off = null;
  const close = only => { if (only && only !== kind) return; const had = el.contains(document.activeElement); kind = who = null; off?.(); off = null; el.hidden = true; el.innerHTML = ''; el.parentElement.classList.remove('withset'); if (had) from?.focus?.(); };
  const open = (k, title, html) => {
    const again = kind === k; off?.(); off = null; if (!again && el.hidden) from = document.activeElement; kind = k; el.hidden = false; el.parentElement.classList.add('withset');
    el.innerHTML = `<div class="csh"><h2 id="csetH" tabindex="-1">${title}</h2><button type="button" class="ghost small" data-x aria-label="Close">✕</button></div>${html}`;
    $('[data-x]', el).onclick = () => close(); if (!again) $('#csetH', el).focus({ preventScroll: true });
  };
  const color = (id, label, v, dflt) => `<div class="ccolor"><label><input type="color" data-col="${id}" value="${v || dflt}">${label}</label>${v ? `<button type="button" class="ghost small" data-clr="${id}">Default</button>` : ''}</div>`;
  const pick = (id, label, list, v) => `<label>${label}<select data-sel="${id}">${list.map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const tick = (id, label, v) => `<label class="chk"><input type="checkbox" data-chk="${id}"${v ? ' checked' : ''}>${label}</label>`;
  const hex = n => { const g = document.createElement('canvas').getContext('2d'); g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return /^#[0-9a-f]{6}$/i.test(g.fillStyle) ? g.fillStyle : '#888888'; };

  // CH-10: other symbols, or the same one in earlier years, over the chart.
  function cmpSet(l) {
    const had = cfg.cmp.length; cfg.cmp = K.cleanCmp(l); // a comparison reads best in percent; the scale the member had comes back after the last one
    if (!had && cfg.cmp.length && cfg.look.scale === 'lin') { cfg.look.scale = 'pct'; cfg.cmpPct = true; } else if (!cfg.cmp.length && cfg.cmpPct) { if (cfg.look.scale === 'pct') cfg.look.scale = 'lin'; delete cfg.cmpPct; }
    applied(); if (kind === 'cmp') compare();
  }
  function compare(note = '') {
    const p = active(), full = cfg.cmp.length >= K.MAX_CMP, off = p.info.intraday && cfg.cmp.some(c => c.y), brick = ['renko', 'pnf', 'range'].includes(cfg.look.type);
    open('cmp', 'Compare', `<p class="mu small-print">Each line starts level with ${esc(p.sym)} at the first bar on screen, so what you see is the percent change since then. Move the chart to compare from another day.</p>
      ${cfg.cmp.length ? `<ul class="csaved">${cfg.cmp.map((c, i) => `<li><span class="cpick"><i class="sw" style="background:${CMP_COLORS[i]}" aria-hidden="true"></i> <b data-no-tr>${esc(K.cmpName(c, p.sym))}</b></span><button type="button" class="ghost small" data-c="${i}" aria-label="Remove ${esc(K.cmpName(c, p.sym))}">×</button></li>`).join('')}</ul>` : ''}
      ${off ? '<p class="mu small-print">Earlier years are shown on daily, weekly and monthly bars.</p>' : ''}${brick ? '<p class="mu small-print">Not shown on Renko, range bars or point and figure: they don’t run along time.</p>' : ''}
      ${full ? `<p class="mu">Up to ${K.MAX_CMP} at a time.</p>` : `<form data-f><fieldset><legend>Another symbol</legend><div class="row"><input name="sym" placeholder="QQQ" aria-label="Symbol" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="15"><button>Add</button></div></fieldset></form>
      <fieldset><legend>${esc(p.sym)} in earlier years</legend><div class="chips">${[1, 2, 3, 5, 10].map(y => `<button type="button" class="chip" data-y="${y}"${cfg.cmp.some(c => !c.sym && c.y === y) ? ' disabled' : ''}>${y} year${y > 1 ? 's' : ''} earlier</button>`).join('')}</div></fieldset>`}<p class="mu small-print">Past prices, adjusted for splits and dividends. How they moved before says nothing about what comes next.</p><div class="err" role="alert">${esc(note)}</div>`);
    const f = $('[data-f]', el); if (f) f.onsubmit = e => { e.preventDefault(); const s = f.sym.value.trim().toUpperCase(); if (!CS.symOk(s) || s === p.sym) { $('.err', el).textContent = s === p.sym ? 'That is the symbol of this chart. Pick an earlier year below instead.' : 'Type a symbol, such as QQQ or BTC/USD.'; return; } cmpSet([...cfg.cmp, { sym: s, y: 0 }]); $('[name=sym]', el)?.focus(); };
    $$('[data-y]', el).forEach(b => (b.onclick = () => cmpSet([...cfg.cmp, { sym: null, y: +b.dataset.y }]))); $$('[data-c]', el).forEach(b => (b.onclick = () => cmpSet(cfg.cmp.filter((_, i) => i !== +b.dataset.c))));
  }

  // C-04, C-05: the size of a brick or a box, and what fills it.
  const boxFields = L => { const n = (k, label, v, a) => `<label>${label}<input type="number" inputmode="decimal" data-num="${k}" value="${v ?? ''}" ${a}></label>`; return `${pick('boxBy', L.type === 'renko' ? 'Brick size' : L.type === 'range' ? 'Height of a bar' : 'Box size', [['atr', 'From the usual move (ATR)'], ['pts', 'A price amount'], ['pct', 'A percent']], L.boxBy)}${L.boxBy === 'atr' ? n('boxAtr', 'Bars in the ATR', L.boxAtr, 'min="2" max="100" step="1"') : L.boxBy === 'pts' ? n('boxPts', 'Amount', L.boxPts, 'min="0" step="any" placeholder="From the ATR"') : n('boxPct', 'Percent', L.boxPct, 'min="0.01" max="50" step="any"')}${L.type === 'range' ? '' : pick('boxFrom', 'Built from', [['close', 'Closing prices'], ['hl', 'Highs and lows']], L.boxFrom)}${L.type === 'pnf' ? n('rev', 'Boxes for a turn', L.rev, 'min="1" max="10" step="1"') + tick('sig', 'Mark a new high or low against the column before (Buy, Sell)', L.sig) + (L.sig ? '<p class="mu small-print">Buy and Sell are the names this method gives a breakout. They are not advice.</p>' : '') : ''}<p class="mu small-print">An ATR size changes a little as new prices come in, so older ${L.type === 'renko' ? 'bricks' : 'columns'} can move. A fixed amount stays put.</p>`; };
  // ---------- the look (C-01, C-02, C-06, CH-04) ----------
  function look() {
    const L = cfg.look, line = ['line', 'area', 'baseline'].includes(L.type), box = ['renko', 'pnf', 'range'].includes(L.type), up = hex('--gr'), dn = hex('--rd');
    open('look', 'Chart settings', `<fieldset><legend>Prices</legend>${pick('type', 'Chart type', Object.entries(K.TYPES).map(([k, [t]]) => [k, t]), L.type)}<p class="mu small-print">${esc(K.TYPES[L.type][1])}</p>
        ${line ? pick('src', 'Price shown', Object.entries(K.SOURCES), L.src) : ''}${L.type === 'baseline' ? `<label>Baseline price<input type="number" step="any" min="0" inputmode="decimal" data-num="base" value="${L.base ?? ''}" placeholder="First price on screen"></label>` : ''}${box ? boxFields(L) : ''}
        ${pick('scale', 'Price scale', [['lin', 'Regular'], ['log', 'Logarithmic (equal percent, equal height)'], ['pct', 'Percent from the first bar on screen']], L.scale)}
        ${tick('ext', 'Show hours before and after the session', L.ext)}${tick('gaps', 'Show time gaps (nights, weekends, holidays)', L.gaps)}${tick('left', 'Price scale on the left too (wide screens)', L.left)}</fieldset>
      ${cfg.ov.vp ? `<fieldset><legend>Volume by price</legend>${pick('vpKind', 'Counted over', [['view', 'The bars on screen'], ['day', 'Each day (each month on daily bars)']], L.vpKind)}<label>Rows<input type="number" inputmode="numeric" data-num="vpRows" min="10" max="120" step="1" value="${L.vpRows}"></label><label>Value area, percent of the volume<input type="number" inputmode="numeric" data-num="vpArea" min="40" max="95" step="1" value="${L.vpArea}"></label><p class="mu small-print">The solid line is the busiest price. The dashed lines hold the value area. For any other range, use the volume tool beside the text note.</p></fieldset>` : ''}
      <fieldset><legend>Colors</legend>${line && L.type !== 'baseline' ? color('line', 'Line', L.line, hex('--ac')) : ''}${color('up', 'Up', L.up, up)}${color('down', 'Down', L.down, dn)}${line || box || L.type === 'bars' ? '' : color('wickUp', 'Wick, up', L.wickUp, L.up || up) + color('wickDown', 'Wick, down', L.wickDown, L.down || dn) + color('edgeUp', 'Border, up', L.edgeUp, L.up || up) + color('edgeDown', 'Border, down', L.edgeDown, L.down || dn)}${color('bg', 'Background', L.bg, hex('--card'))}${color('gridColor', 'Grid', L.gridColor, hex('--bd'))}</fieldset>
      <fieldset><legend>Screen</legend>${pick('grid', 'Grid', [['off', 'Off'], ['normal', 'Normal'], ['strong', 'Strong, with time lines']], L.grid)}${pick('cross', 'Crosshair', [['dash', 'Dashed'], ['dots', 'Dotted'], ['solid', 'Solid'], ['off', 'Off']], L.cross)}<label>Text size<input type="range" min="-1" max="4" step="1" data-num="font" value="${L.font}"></label>${tick('water', 'Symbol in the background', L.water)}</fieldset>
      <div class="row"><button type="button" class="ghost" data-reset>Reset to defaults</button><button type="button" data-tpl>Save as template</button></div><div class="err" role="alert"></div>`);
    const set = (k, v, again) => { cfg.look = K.cleanLook({ ...cfg.look, [k]: v }); applied(); if (again) look(); };
    $$('[data-sel]', el).forEach(x => (x.onchange = () => set(x.dataset.sel, x.value, ['type', 'boxBy'].includes(x.dataset.sel)))); $$('[data-chk]', el).forEach(x => (x.onchange = () => set(x.dataset.chk, x.checked)));
    $$('[data-num]', el).forEach(x => (x.oninput = () => set(x.dataset.num, x.value === '' ? null : +x.value))); $$('[data-col]', el).forEach(x => { x.oninput = () => set(x.dataset.col, x.value); x.onchange = () => look(); }); $$('[data-clr]', el).forEach(x => (x.onclick = () => set(x.dataset.clr, null, true)));
    $('[data-reset]', el).onclick = () => { cfg.look = K.cleanLook({ type: cfg.look.type }); applied(); look(); }; $('[data-tpl]', el).onclick = () => newTemplate();
  }

  // ---------- one indicator (C-11 to C-14, CH-07) ----------
  function study(st) {
    if (!st) return close(); who = st; const k = cfg.studies.indexOf(st), d = byId(st.id), p = active();
    const field = ([n, v]) => {
      if (d.choices?.[n]) return pick('p:' + n, nice(n), d.choices[n].map(c => [c, CHOICE[c] || c]), v); if (d.flags?.[n]) return tick('p:' + n, d.flags[n], !!v);
      if (n === 'anchor') return st.params.from === 'anchor' ? `<label>${nice(n)}<input type="datetime-local" data-anchor value="${v ? local(v) : ''}"></label>` : '';
      const [lo, hi, step] = limits(d, n), top = Math.min(hi, /^(upper|lower)$/.test(n) ? 100 : Math.max(step < 1 ? 5 : 50, (d.params[n] || 50) * 4, v));
      return `<div class="cslide"><label for="cs_${n}">${esc(nice(n))}</label><input type="range" id="cs_${n}" min="${lo}" max="${top}" step="${step}" value="${v}" data-r="${n}"><input type="number" min="${lo}" max="${hi}" step="${step}" value="${v}" data-n="${n}" aria-label="${esc(nice(n))}, exact"></div>`;
    };
    const lines = (p?.studies?.().find(x => x.st === st)?.r.lines || [{ name: d.name }]).slice(0, 8), higher = K.TF_MAIN.filter(t => K.tfInfo(t).min > K.tfInfo(p.tf).min || t === st.tf);
    open('study', esc(d.name), `<p class="mu small-print">${esc(NOTES[d.id] || '')}</p><fieldset><legend>Settings</legend>${Object.entries(st.params).map(field).join('') || '<p class="mu">Nothing to set.</p>'}
        <label>Worked out on<select data-sel="tf"><option value="">The chart's own bars</option>${higher.map(t => `<option value="${t}"${t === st.tf ? ' selected' : ''}>${K.tfInfo(t).label} bars</option>`).join('')}</select></label>${st.tf ? '<p class="mu small-print">A longer bar counts once it is finished, so past values never change.</p>' : ''}</fieldset>
      <fieldset><legend>Lines</legend>${lines.map((l, j) => (l.hist ? '' : color(String(j), esc(l.name), st.c?.[j], colorOf(st, k, j)))).join('')}${pick('w', 'Line width', [1, 2, 3, 4].map(w => [w, `${w} px`]), st.w || 1)}</fieldset>
      <fieldset><legend>Shown on bars of</legend><div class="cons">${Object.entries(K.SPANS).map(([n, t]) => `<label class="chk"><input type="checkbox" data-on="${n}"${!st.on || st.on.includes(n) ? ' checked' : ''}>${t}</label>`).join('')}</div></fieldset>
      <div class="row"><button type="button" class="ghost" data-reset>Reset to defaults</button><button type="button" data-tpl>Save as template</button></div>
      <fieldset><legend>Alerts</legend><div data-alerts class="calerts"></div></fieldset><div class="err" role="alert"></div>`);
    const set = (n, v, again) => { st.params = cleanParams(st.id, { ...st.params, [n]: v }); applied(); alerts(st); if (again) study(st); };
    $$('[data-r]', el).forEach(x => (x.oninput = () => { $(`[data-n="${x.dataset.r}"]`, el).value = x.value; set(x.dataset.r, x.value); })); $$('[data-n]', el).forEach(x => (x.onchange = () => { set(x.dataset.n, x.value); const v = st.params[x.dataset.n], r = $(`[data-r="${x.dataset.n}"]`, el); x.value = v; r.max = Math.max(+r.max, v); r.value = v; }));
    $$('[data-chk]', el).forEach(x => (x.onchange = () => set(x.dataset.chk.slice(2), x.checked ? 1 : 0)));
    $$('[data-sel]', el).forEach(x => (x.onchange = () => { const n = x.dataset.sel; if (n === 'tf') { if (x.value) st.tf = x.value; else delete st.tf; applied(); study(st); } else if (n === 'w') { st.w = +x.value; applied(); } else { if (n === 'p:from' && x.value === 'anchor' && !st.params.anchor) st.params.anchor = p?.bars.at(-Math.min(60, p.bars.length))?.t || 0; set(n.slice(2), x.value, n === 'p:from'); } }));
    $$('[data-on]', el).forEach(x => (x.onchange = () => { const on = $$('[data-on]:checked', el).map(y => y.dataset.on).join(''); if (!on) { x.checked = true; $('.err', el).textContent = 'Keep at least one. To take it off the chart for now, use the eye beside its name.'; return; } $('.err', el).textContent = ''; if (on.length === 4) delete st.on; else st.on = on; applied(); }));
    const an = $('[data-anchor]', el); if (an) an.onchange = () => { const t = Date.parse(an.value); if (t) set('anchor', t); };
    $$('[data-col]', el).forEach(x => { x.oninput = () => { st.c = Array.from({ length: 8 }, (_, j) => (j === +x.dataset.col ? x.value : st.c?.[j] || null)); applied(); }; x.onchange = () => study(st); }); $$('[data-clr]', el).forEach(x => (x.onclick = () => { st.c[+x.dataset.clr] = null; applied(); study(st); }));
    $('[data-reset]', el).onclick = () => { st.params = cleanParams(st.id, {}); delete st.c; delete st.w; delete st.tf; delete st.on; applied(); study(st); }; $('[data-tpl]', el).onclick = () => newTemplate(); alerts(st);
  }
  /** The alerts of an indicator: the ones this symbol has, and the ones that can be set. */
  let alertT = 0; const alerts = st => { clearTimeout(alertT); alertT = setTimeout(() => alertsNow(st), 200); };
  async function alertsNow(st) {
    const box = $('[data-alerts]', el), p = active(); if (!box || who !== st || !p) return; if (!H.me()) { box.innerHTML = '<p class="mu">Sign in to set alerts.</p>'; return; }
    const list = K.alertChoices(st, cfg.studies.filter(s => !s.hide && !s.tf === !st.tf), p.tf), tf = st.tf || p.tf, names = K.lineNames(st.id, st.params), onPrice = byId(st.id).pane === 'price';
    const all = (await H.api('/alerts').catch(() => [])).filter(a => a.kind === 'ind' && a.symbol === p.sym && +a.active === 1); if (who !== st || !box.isConnected) return;
    const same = c => { const t = K.condText(c); return all.find(a => { try { return K.condText(JSON.parse(a.line)) === t; } catch { return false; } }); };
    box.innerHTML = K.tfInfo(tf).min < K.ALERT_MIN ? `<p class="mu">Indicator alerts need bars of ${K.ALERT_MIN} minutes or longer.</p>`
      : `<ul>${list.map((x, i) => { const on = same(x.cond); return `<li><span>${esc(x.label)}</span><button type="button" class="ghost small${on ? ' on' : ''}" data-al="${i}"${on ? ` data-id="${on.id}"` : ''} aria-label="${on ? 'Remove the alert' : 'Alert me'}: ${esc(x.label)}">${on ? 'Remove alert' : 'Alert me'}</button></li>`; }).join('')}</ul><div class="cown" role="group" aria-label="Your own condition"><b>Your own condition</b><div class="row">${names.length > 1 ? `<select data-own="a" aria-label="Line">${names.slice(0, 8).map((n, i) => `<option value="${i}">${esc(n)}</option>`).join('')}</select>` : ''}<select data-own="op" aria-label="Crosses"><option value="up">crosses above</option><option value="down">crosses below</option></select><input data-own="v" type="number" step="any" inputmode="decimal" placeholder="${onPrice ? 'A price' : 'A value'}" aria-label="${onPrice ? 'Price' : 'Value'}"><button type="button" class="ghost small" data-own="go">Alert me</button></div></div>${tick('rep', 'Alert me every time, not only once', st.rep)}<p class="mu small-print">For ${esc(p.sym)}, when a ${K.tfInfo(tf).label} bar finishes. Checked about every 5 minutes; it comes to your <a href="#/inbox">inbox</a>.</p>`;
    const own = k => $(`[data-own=${k}]`, box), go = own('go'); if (go) go.onclick = async () => { const v = own('v').value; $('.err', el).textContent = ''; if (v === '') { $('.err', el).textContent = 'Type the number to watch.'; own('v').focus(); return; } go.disabled = true; try { await H.api('/alerts', { method: 'POST', body: { symbol: p.sym, kind: 'ind', cond: { tf, a: { id: st.id, params: st.params, line: +(own('a')?.value || 0) }, op: own('op').value, b: { v: +v } }, repeat: rep.checked } }); reload(); go.textContent = 'Alert set'; own('v').value = ''; setTimeout(() => { if (go.isConnected) { go.textContent = 'Alert me'; go.disabled = false; } }, 1500); } catch (e) { $('.err', el).textContent = e.message; go.disabled = false; } };
    const rep = $('[data-chk=rep]', box); if (rep) rep.onchange = () => { Object.defineProperty(st, 'rep', { value: rep.checked, configurable: true, writable: true, enumerable: false }); };
    $$('[data-al]', box).forEach(b => (b.onclick = async () => { b.disabled = true; $('.err', el).textContent = ''; try { if (b.dataset.id) await H.api('/alerts/' + b.dataset.id, { method: 'DELETE' }); else await H.api('/alerts', { method: 'POST', body: { symbol: p.sym, kind: 'ind', cond: list[+b.dataset.al].cond, repeat: rep.checked } }); reload(); await alertsNow(st); $(`[data-al="${b.dataset.al}"]`, box)?.focus(); } catch (e) { $('.err', el).textContent = e.message; b.disabled = false; } }));
  }

  // CH-08: the no-code builder. Closing it takes the preview off the chart.
  function build(item, { done, ...o }) { open('build', item.id ? 'Change your indicator' : 'Build an indicator', ''); const end = builder({ H, el, item, ...o }); off = () => { end(); done(); }; }

  // ---------- templates and layouts (CH-01, C-07) ----------
  const put = async (f, ok) => { const was = structuredClone(lib.v); f(lib.v); lib.v = K.cleanCharts(lib.v); try { await saveLib(); saved(ok); } catch (e) { lib.v = was; saved(''); $('.err', el).textContent = e.message; } };
  const now = () => ({ look: cfg.look, ind: cfg.ov, studies: cfg.studies.map(s => ({ ...s })), own: cfg.own });
  async function newTemplate() { const name = await ask({ title: 'Save as template', label: 'Name', hint: 'Keeps the chart type, colors, indicators and timeframe. Not the symbol.' }, H); if (name) put(v => { const old = v.tpl.find(t => t.name.toLowerCase() === name.toLowerCase()), t = { id: old?.id || K.uid(), name, tf: active().tf, ...now() }; if (old) v.tpl[v.tpl.indexOf(old)] = t; else if (v.tpl.length >= K.MAX_SAVED) v.tpl[0] = t; else v.tpl.push(t); }, `Saved “${name}”.`); }
  function saved(note = '') {
    const V = lib.v, row = (x, kind2, info) => `<li><button type="button" class="ghost cpick" data-use="${kind2}:${x.id}"><b>${esc(x.name)}</b> <span class="mu">${esc(info)}</span></button><button type="button" class="ghost small" data-del="${kind2}:${x.id}" aria-label="Delete ${esc(x.name)}" title="Delete">×</button></li>`;
    open('saved', 'Templates and layouts', `<p class="ok" role="status">${esc(note)}</p><fieldset><legend>Templates</legend><p class="mu small-print">Chart type, colors, indicators and timeframe, ready for any symbol.</p>${V.tpl.length ? `<ul class="csaved">${V.tpl.map(t => row(t, 'tpl', `${K.TYPES[t.look.type][0]}, ${t.studies.length} indicator${t.studies.length === 1 ? '' : 's'}${t.tf ? ', ' + K.tfInfo(t.tf).label : ''}`)).join('')}</ul>` : '<p class="mu">None yet. Set up the chart the way you like it, then save it.</p>'}<button type="button" data-tpl>Save this chart as a template</button>
        ${V.tpl.length ? `<h3>Charts open with</h3>${Object.entries(K.SYM_TYPES).map(([k, t]) => `<label>${t}<select data-def="${k}"><option value="">${k === 'all' ? 'The last chart I used' : 'No own template'}</option>${V.tpl.map(x => `<option value="${x.id}"${V.def[k] === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>`).join('')}<p class="mu small-print">“${K.SYM_TYPES.all}” is used on a new device. The others are put on when you switch to that kind of symbol.</p>` : ''}</fieldset>
      <fieldset><legend>Layouts</legend><p class="mu small-print">The whole page: how many charts, their symbols, timeframes, links and look.</p>${V.lay.length ? `<ul class="csaved">${V.lay.map(l => row(l, 'lay', `${l.layout} chart${l.layout > 1 ? 's' : ''}: ${l.symbols.slice(0, 4).join(', ')}`)).join('')}</ul>` : '<p class="mu">None yet.</p>'}<button type="button" data-lay>Save this layout</button></fieldset><div class="err" role="alert"></div>`);
    $('[data-tpl]', el).onclick = newTemplate;
    $('[data-lay]', el).onclick = async () => { const name = await ask({ title: 'Save this layout', label: 'Name' }, H); if (name) put(v => { const old = v.lay.find(t => t.name.toLowerCase() === name.toLowerCase()), n = cfg.layout, t = { id: old?.id || K.uid(), name, layout: n, tf: cfg.tf, symbols: cfg.symbols.slice(0, n), tfs: Array.from({ length: n }, (_, i) => CS.paneTf(cfg, i)), groups: Array.from({ length: n }, (_, i) => CS.groupOf(cfg, i)), link: cfg.link, ...now() }; if (old) v.lay[v.lay.indexOf(old)] = t; else if (v.lay.length >= K.MAX_SAVED) v.lay[0] = t; else v.lay.push(t); }, `Saved “${name}”.`); };
    $$('[data-def]', el).forEach(x => (x.onchange = () => put(v => { v.def[x.dataset.def] = x.value; }, 'Saved.')));
    $$('[data-del]', el).forEach(x => (x.onclick = () => { const [k, id] = x.dataset.del.split(':'), t = V[k].find(y => y.id === id); if (confirm(`Delete “${t.name}”?`)) put(v => { v[k] = v[k].filter(y => y.id !== id); }, `Deleted “${t.name}”.`); }));
    $$('[data-use]', el).forEach(x => (x.onclick = () => {
      const [k, id] = x.dataset.use.split(':'), t = V[k].find(y => y.id === id); useTemplate(k === 'tpl' ? t : { ...t, tf: null }); if (k === 'tpl') { applied(); saved(`“${t.name}” is on.`); return; }
      if (t.layout > maxLayout) { $('.err', el).textContent = `This layout has ${t.layout} charts; your plan shows ${maxLayout}.`; applied(); return; }
      Object.assign(cfg, { layout: t.layout, tf: t.tf, tfs: [...t.tfs], groups: [...t.groups], link: { ...cfg.link, ...t.link }, symbols: cfg.symbols.map((s, i) => t.symbols[i] || s) }); save(); render();
    }));
  }
  return { look, study, saved, build, compare, cmpSet, close, refresh: () => kind === 'look' && look() };
}
