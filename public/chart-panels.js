// CH-01, CH-04, CH-07, C-07, C-11 to C-14 (docs/PRO_SPEC.md): the settings beside the chart. The look of the chart, each
// indicator with sliders, colors, its timeframe and its alerts, and the member's templates and saved layouts. Every change
// is drawn at once. The page (chart.js) owns the settings; this file only edits them.
import { INDICATORS, GROUPS, byId, limits, cleanParams } from './indicators.js';
import * as K from './chart-core.js';
import * as CS from './chartsync.js';
import * as SH from './chart-shapes.js';

const PAL = ['#f59e0b', '#3b82f6', '#8b5cf6', '#0ea5e9', '#f97316', '#14b8a6', '#e11d48', '#84cc16'];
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
export function ask({ title, label, hint = '', value = '', max = 40, ok = 'Save' }, H) {
  return new Promise(res => {
    const d = document.createElement('dialog'); d.className = 'secure'; d.setAttribute('aria-labelledby', 'askH');
    d.innerHTML = `<form method="dialog"><h2 id="askH">${H.esc(title)}</h2><label>${H.esc(label)}<input name="v" maxlength="${max}" value="${H.esc(value)}" autocomplete="off" required></label>${hint ? `<p class="mu small-print">${H.esc(hint)}</p>` : ''}<div class="row" style="justify-content:flex-end;margin-top:14px"><button class="ghost" value="no" formnovalidate>Cancel</button><button value="yes">${H.esc(ok)}</button></div></form>`;
    (document.fullscreenElement || document.body).append(d); const i = d.querySelector('input');
    // Enter saves; without this the first button (Cancel) would take it.
    i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('[value=yes]').click(); } };
    d.onclose = () => { const v = i.value.trim(); d.remove(); res(d.returnValue === 'yes' && v ? v : null); }; d.showModal(); i.focus(); i.select();
  });
}
/** The list of indicators, with a search. add(id) returns a message when it can't be added. */
export function library({ H, cfg, add }) {
  const dlg = document.createElement('dialog'); dlg.className = 'secure indlib'; dlg.setAttribute('aria-labelledby', 'ilH');
  const has = () => new Set(cfg.studies.map(s => s.id));
  dlg.innerHTML = `<form method="dialog"><h2 id="ilH">Indicators <span class="mu">${INDICATORS.length}</span></h2><input name="q" placeholder="Search: RSI, bands, volume…" aria-label="Search indicators" autocomplete="off"><div class="indlist">${GROUPS.map(g => `<h3>${H.esc(g)}</h3>${INDICATORS.filter(x => x.group === g).map(x => `<button type="button" class="ghost small indadd${has().has(x.id) ? ' on' : ''}" data-id="${x.id}" data-n="${H.esc(x.name.toLowerCase())} ${x.id}">${H.esc(x.name)} <span class="mu">${x.pane === 'price' ? 'on price' : 'own pane'}</span></button>`).join('')}`).join('')}</div><div class="err" role="alert"></div><div class="row"><button value="close" class="ghost">Done</button></div></form>`;
  (document.fullscreenElement || document.body).append(dlg); dlg.showModal();
  const q = dlg.querySelector('[name=q]'); q.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); dlg.querySelector('.indadd:not([hidden])')?.click(); } };
  q.oninput = () => { const v = q.value.trim().toLowerCase(); dlg.querySelectorAll('.indadd').forEach(b => (b.hidden = !!v && !b.dataset.n.includes(v))); dlg.querySelectorAll('.indlist h3').forEach(h => { let n = h.nextElementSibling, any = false; while (n && n.tagName !== 'H3') { if (!n.hidden) any = true; n = n.nextElementSibling; } h.hidden = !any; }); };
  dlg.querySelectorAll('.indadd').forEach(b => (b.onclick = () => { const why = add(b.dataset.id); dlg.querySelector('.err').textContent = why || ''; if (!why) b.classList.add('on'); }));
  dlg.onclose = () => dlg.remove();
}

const NAMES = { length: 'Length', fast: 'Fast', slow: 'Slow', signal: 'Signal', mult: 'Standard deviations', source: 'Price used', average: 'Kind of average', upper: 'Overbought level', lower: 'Oversold level', smooth: 'Smoothing line (0 = off)', from: 'Starts again', anchor: 'Anchored at', l1: 'Average 1', l2: 'Average 2', l3: 'Average 3', l4: 'Average 4', l5: 'Average 5 (0 = off)', l6: 'Average 6 (0 = off)' };
const CHOICE = { ...K.SOURCES, session: 'Every session', week: 'Every week', month: 'Every month', anchor: 'At a date I pick' }, nice = k => NAMES[k] || k[0].toUpperCase() + k.slice(1).replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase();
const local = t => { const d = new Date(t - new Date(t).getTimezoneOffset() * 60e3); return d.toISOString().slice(0, 16); };

export function settings({ H, el, cfg, lib, applied, active, useTemplate, render, save, saveLib, maxLayout, reload }) {
  const { esc, $, $$ } = H; let kind = null, who = null, from = null;
  const close = only => { if (only && only !== kind) return; const had = el.contains(document.activeElement); kind = who = null; el.hidden = true; el.innerHTML = ''; el.parentElement.classList.remove('withset'); if (had) from?.focus?.(); };
  const open = (k, title, html) => {
    const again = kind === k; if (!again && el.hidden) from = document.activeElement; kind = k; el.hidden = false; el.parentElement.classList.add('withset');
    el.innerHTML = `<div class="csh"><h2 id="csetH" tabindex="-1">${title}</h2><button type="button" class="ghost small" data-x aria-label="Close">✕</button></div>${html}`;
    $('[data-x]', el).onclick = () => close(); if (!again) $('#csetH', el).focus({ preventScroll: true });
  };
  const color = (id, label, v, dflt) => `<div class="ccolor"><label><input type="color" data-col="${id}" value="${v || dflt}">${label}</label>${v ? `<button type="button" class="ghost small" data-clr="${id}">Default</button>` : ''}</div>`;
  const pick = (id, label, list, v) => `<label>${label}<select data-sel="${id}">${list.map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const tick = (id, label, v) => `<label class="chk"><input type="checkbox" data-chk="${id}"${v ? ' checked' : ''}>${label}</label>`;
  const hex = n => { const g = document.createElement('canvas').getContext('2d'); g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return /^#[0-9a-f]{6}$/i.test(g.fillStyle) ? g.fillStyle : '#888888'; };

  // C-04, C-05: the size of a brick or a box, and what fills it.
  const boxFields = L => { const n = (k, label, v, a) => `<label>${label}<input type="number" inputmode="decimal" data-num="${k}" value="${v ?? ''}" ${a}></label>`; return `${pick('boxBy', L.type === 'renko' ? 'Brick size' : 'Box size', [['atr', 'From the usual move (ATR)'], ['pts', 'A price amount'], ['pct', 'A percent']], L.boxBy)}${L.boxBy === 'atr' ? n('boxAtr', 'Bars in the ATR', L.boxAtr, 'min="2" max="100" step="1"') : L.boxBy === 'pts' ? n('boxPts', 'Amount', L.boxPts, 'min="0" step="any" placeholder="From the ATR"') : n('boxPct', 'Percent', L.boxPct, 'min="0.01" max="50" step="any"')}${pick('boxFrom', 'Built from', [['close', 'Closing prices'], ['hl', 'Highs and lows']], L.boxFrom)}${L.type === 'pnf' ? n('rev', 'Boxes for a turn', L.rev, 'min="1" max="10" step="1"') + tick('sig', 'Mark a new high or low against the column before (Buy, Sell)', L.sig) + (L.sig ? '<p class="mu small-print">Buy and Sell are the names this method gives a breakout. They are not advice.</p>' : '') : ''}<p class="mu small-print">An ATR size changes a little as new prices come in, so older ${L.type === 'renko' ? 'bricks' : 'columns'} can move. A fixed amount stays put.</p>`; };
  // ---------- the look (C-01, C-02, C-06, CH-04) ----------
  function look() {
    const L = cfg.look, line = ['line', 'area', 'baseline'].includes(L.type), box = ['renko', 'pnf'].includes(L.type), up = hex('--gr'), dn = hex('--rd');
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
    open('study', esc(d.name), `<fieldset><legend>Settings</legend>${Object.entries(st.params).map(field).join('') || '<p class="mu">Nothing to set.</p>'}
        <label>Worked out on<select data-sel="tf"><option value="">The chart's own bars</option>${higher.map(t => `<option value="${t}"${t === st.tf ? ' selected' : ''}>${K.tfInfo(t).label} bars</option>`).join('')}</select></label>${st.tf ? '<p class="mu small-print">A longer bar counts once it is finished, so past values never change.</p>' : ''}</fieldset>
      <fieldset><legend>Lines</legend>${lines.map((l, j) => (l.hist ? '' : color(String(j), esc(l.name), st.c?.[j], colorOf(st, k, j)))).join('')}${pick('w', 'Line width', [1, 2, 3, 4].map(w => [w, `${w} px`]), st.w || 1)}</fieldset>
      <div class="row"><button type="button" class="ghost" data-reset>Reset to defaults</button><button type="button" data-tpl>Save as template</button></div>
      <fieldset><legend>Alerts</legend><div data-alerts class="calerts"></div></fieldset><div class="err" role="alert"></div>`);
    const set = (n, v, again) => { st.params = cleanParams(st.id, { ...st.params, [n]: v }); applied(); alerts(st); if (again) study(st); };
    $$('[data-r]', el).forEach(x => (x.oninput = () => { $(`[data-n="${x.dataset.r}"]`, el).value = x.value; set(x.dataset.r, x.value); })); $$('[data-n]', el).forEach(x => (x.onchange = () => { set(x.dataset.n, x.value); const v = st.params[x.dataset.n], r = $(`[data-r="${x.dataset.n}"]`, el); x.value = v; r.max = Math.max(+r.max, v); r.value = v; }));
    $$('[data-chk]', el).forEach(x => (x.onchange = () => set(x.dataset.chk.slice(2), x.checked ? 1 : 0)));
    $$('[data-sel]', el).forEach(x => (x.onchange = () => { const n = x.dataset.sel; if (n === 'tf') { if (x.value) st.tf = x.value; else delete st.tf; applied(); study(st); } else if (n === 'w') { st.w = +x.value; applied(); } else { if (n === 'p:from' && x.value === 'anchor' && !st.params.anchor) st.params.anchor = p?.bars.at(-Math.min(60, p.bars.length))?.t || 0; set(n.slice(2), x.value, n === 'p:from'); } }));
    const an = $('[data-anchor]', el); if (an) an.onchange = () => { const t = Date.parse(an.value); if (t) set('anchor', t); };
    $$('[data-col]', el).forEach(x => { x.oninput = () => { st.c = Array.from({ length: 8 }, (_, j) => (j === +x.dataset.col ? x.value : st.c?.[j] || null)); applied(); }; x.onchange = () => study(st); }); $$('[data-clr]', el).forEach(x => (x.onclick = () => { st.c[+x.dataset.clr] = null; applied(); study(st); }));
    $('[data-reset]', el).onclick = () => { st.params = cleanParams(st.id, {}); delete st.c; delete st.w; delete st.tf; applied(); study(st); }; $('[data-tpl]', el).onclick = () => newTemplate(); alerts(st);
  }
  /** The alerts of an indicator: the ones this symbol has, and the ones that can be set. */
  let alertT = 0; const alerts = st => { clearTimeout(alertT); alertT = setTimeout(() => alertsNow(st), 200); };
  async function alertsNow(st) {
    const box = $('[data-alerts]', el), p = active(); if (!box || who !== st || !p) return; if (!H.me()) { box.innerHTML = '<p class="mu">Sign in to set alerts.</p>'; return; }
    const list = K.alertChoices(st, cfg.studies.filter(s => !s.hide && !s.tf === !st.tf), p.tf), tf = st.tf || p.tf; if (!list.length) { box.innerHTML = ''; return; }
    const all = (await H.api('/alerts').catch(() => [])).filter(a => a.kind === 'ind' && a.symbol === p.sym && +a.active === 1); if (who !== st || !box.isConnected) return;
    const same = c => { const t = K.condText(c); return all.find(a => { try { return K.condText(JSON.parse(a.line)) === t; } catch { return false; } }); };
    box.innerHTML = K.tfInfo(tf).min < K.ALERT_MIN ? `<p class="mu">Indicator alerts need bars of ${K.ALERT_MIN} minutes or longer.</p>`
      : `<ul>${list.map((x, i) => { const on = same(x.cond); return `<li><span>${esc(x.label)}</span><button type="button" class="ghost small${on ? ' on' : ''}" data-al="${i}"${on ? ` data-id="${on.id}"` : ''} aria-label="${on ? 'Remove the alert' : 'Alert me'}: ${esc(x.label)}">${on ? 'Remove alert' : 'Alert me'}</button></li>`; }).join('')}</ul>${tick('rep', 'Alert me every time, not only once', st.rep)}<p class="mu small-print">For ${esc(p.sym)}, when a ${K.tfInfo(tf).label} bar finishes. Checked about every 5 minutes; it comes to your <a href="#/inbox">inbox</a>.</p>`;
    const rep = $('[data-chk=rep]', box); if (rep) rep.onchange = () => { Object.defineProperty(st, 'rep', { value: rep.checked, configurable: true, writable: true, enumerable: false }); };
    $$('[data-al]', box).forEach(b => (b.onclick = async () => { b.disabled = true; $('.err', el).textContent = ''; try { if (b.dataset.id) await H.api('/alerts/' + b.dataset.id, { method: 'DELETE' }); else await H.api('/alerts', { method: 'POST', body: { symbol: p.sym, kind: 'ind', cond: list[+b.dataset.al].cond, repeat: rep.checked } }); reload(); await alertsNow(st); $(`[data-al="${b.dataset.al}"]`, box)?.focus(); } catch (e) { $('.err', el).textContent = e.message; b.disabled = false; } }));
  }

  // ---------- templates and layouts (CH-01, C-07) ----------
  const put = async (f, ok) => { const was = structuredClone(lib.v); f(lib.v); lib.v = K.cleanCharts(lib.v); try { await saveLib(); saved(ok); } catch (e) { lib.v = was; saved(''); $('.err', el).textContent = e.message; } };
  const now = () => ({ look: cfg.look, ind: cfg.ov, studies: cfg.studies.map(s => ({ ...s })) });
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
  return { look, study, saved, close, refresh: () => kind === 'look' && look() };
}
