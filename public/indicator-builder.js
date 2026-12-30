// CH-08, C-10 (docs/PRO_SPEC.md): the screen of the no-code indicator builder, in the panel beside the chart, so every change
// shows on the chart at once. The rules are in builder-core.js. Parts can be dragged with a mouse; with a finger or the
// keyboard: tap a box, then a part. Lines and conditions have move buttons beside the drag handle.
import * as B from './builder-core.js';
import { INDICATORS, GROUPS, byId, limits, cleanParams } from './indicators.js';
import { lineNames, SOURCES } from './chart-core.js';

const CHIPS = [['p', 'Price'], ['v', 'Volume'], ['n', 'Number'], ['ema', 'EMA'], ['sma', 'SMA'], ['rsi', 'RSI'], ['vwap', 'VWAP'], ['atr', 'ATR'], ['volma', 'Average volume']];
const make = k => (k === 'v' ? { k: 'p', s: 'volume' } : k === 'volma' ? { ...B.newPart('volma'), l: 1 } : B.newPart(k));
const NICE = { length: 'Length', fast: 'Fast', slow: 'Slow', signal: 'Signal', mult: 'Bands, times', source: 'Price used' }, nice = k => NICE[k] || k[0].toUpperCase() + k.slice(1).replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase();

/** el: where it is drawn. item: { id, name, spec, alert } to change, or { spec } to start with. preview(source) → what the script gave, or throws. */
export function builder({ H, el, item = {}, sym, preview, save, asScript }) {
  const { esc } = H, $ = s => el.querySelector(s), $$ = s => [...el.querySelectorAll(s)]; let S = B.cleanSpec(item.spec || B.STARTS.trend[1]), sel = null, timer = 0, dirty = false;
  if (item.name) S.name = B.cleanName(item.name, S.name);
  const get = k => { const [w, i, j] = k.split(':'); return w === 'L' ? S.lines[i]?.t[j] : S.conds[i]?.[j]; };
  const put = (k, x) => { const [w, i, j] = k.split(':'); if (w === 'L') S.lines[i].t[j] = { ...x, op: S.lines[i].t[j]?.op }; else S.conds[i][j] = x; };
  const usable = k => { const [w, i] = k.split(':'); return w === 'L' ? +i : S.lines.length; }; // a line only uses the lines above it

  const slot = k => { const x = get(k), on = sel === k; return `<button type="button" class="ghost small bslot${on ? ' on' : ''}" data-slot="${k}" aria-expanded="${on}">${esc(B.partText(x))}</button>`; };
  const opts = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${esc(k)}"${k === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('');
  function editor(k) {
    if (sel !== k) return ''; const x = get(k), d = x.k === 'i' ? byId(x.id) : null, kind = x.k === 'i' ? x.id : x.k === 'l' ? `l:${x.i}` : x.k === 'p' && x.s === 'volume' ? 'v' : x.k, ln = d ? lineNames(x.id, x.p) : [], nf = (key, label, v, a = '') => `<label>${esc(label)}<input type="number" inputmode="decimal" data-e="${key}" value="${v}" ${a}></label>`;
    return `<div class="bedit" role="group" aria-label="This part"><label>What<select data-e="kind"><optgroup label="Basics"><option value="p"${kind === 'p' ? ' selected' : ''}>A price</option><option value="v"${kind === 'v' ? ' selected' : ''}>Volume</option><option value="n"${kind === 'n' ? ' selected' : ''}>A number</option>${S.lines.slice(0, usable(k)).map((l, i) => `<option value="l:${i}"${kind === `l:${i}` ? ' selected' : ''}>Line ${i + 1}: ${esc(l.n)}</option>`).join('')}</optgroup>${GROUPS.map(g => `<optgroup label="${esc(g)}">${INDICATORS.filter(q => q.group === g).map(q => `<option value="${q.id}"${q.id === kind ? ' selected' : ''}>${esc(q.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>
      ${x.k === 'p' && x.s !== 'volume' ? `<label>Which price<select data-e="s">${opts(SOURCES, x.s)}</select></label>` : ''}${x.k === 'n' ? nf('v', 'Number', x.v, 'step="any"') : ''}
      ${ln.length > 1 ? `<label>Which line<select data-e="l">${opts(ln, x.l)}</select></label>` : ''}
      ${d ? Object.entries(x.p).filter(([n]) => !d.flags?.[n] && !['upper', 'lower', 'smooth', 'anchor'].includes(n)).map(([n, v]) => { if (d.choices?.[n]) return `<label>${nice(n)}<select data-p="${n}">${d.choices[n].map(c => `<option value="${c}"${c === v ? ' selected' : ''}>${esc(SOURCES[c] || c)}</option>`).join('')}</select></label>`; const [lo, hi, st] = limits(d, n); return `<label>${nice(n)}<input type="number" inputmode="decimal" data-p="${n}" value="${v}" min="${lo}" max="${hi}" step="${st}"></label>`; }).join('') : ''}
      ${x.k !== 'n' ? nf('x', 'Times', x.x ?? 1, 'step="any"') + nf('ago', 'Bars ago', x.ago || 0, 'min="0" max="500" step="1"') : ''}</div>`;
  }
  const tools = (list, i, n, what) => `<span class="btools"><span class="bgrip" draggable="true" data-row="${list}:${i}" aria-hidden="true" title="Drag to move">⠿</span><button type="button" class="ghost small" data-mv="${list}:${i}:-1" aria-label="Move ${what} up" ${i ? '' : 'disabled'}>↑</button><button type="button" class="ghost small" data-mv="${list}:${i}:1" aria-label="Move ${what} down" ${i < n - 1 ? '' : 'disabled'}>↓</button><button type="button" class="ghost small" data-del="${list}:${i}" aria-label="Delete ${what}">×</button></span>`;
  function draw(focus) {
    const top = el.scrollTop;
    $('[data-b=lines]').innerHTML = S.lines.map((l, i) => `<li data-drop="lines:${i}"><div class="brow"><input data-ln="${i}" value="${esc(l.n)}" maxlength="40" aria-label="Name of line ${i + 1}">${tools('lines', i, S.lines.length, `line ${i + 1}`)}</div><div class="bparts">${l.t.map((x, j) => `${j ? `<select data-op="${i}:${j}" aria-label="Then">${opts(B.MATH, x.op)}</select>` : ''}${slot(`L:${i}:${j}`)}${j ? `<button type="button" class="ghost small" data-term="${i}:${j}" aria-label="Take out ${esc(B.partText(x))}">×</button>` : ''}`).join('')}${l.t.length < B.MAX.terms ? `<button type="button" class="ghost small" data-more="${i}" aria-label="Add to line ${i + 1}">+</button>` : ''}</div>${l.t.map((_, j) => editor(`L:${i}:${j}`)).join('')}</li>`).join('') || '<li class="mu">No line yet. Tap a part above, or drag it here.</li>';
    $('[data-b=conds]').innerHTML = S.conds.map((c, i) => `<li data-drop="conds:${i}"><div class="bparts">${slot(`C:${i}:a`)}<select data-test="${i}" aria-label="Compared">${opts(B.TESTS, c.op)}</select>${slot(`C:${i}:b`)}${tools('conds', i, S.conds.length, `condition ${i + 1}`)}</div>${editor(`C:${i}:a`)}${editor(`C:${i}:b`)}</li>`).join('') || '<li class="mu">No condition: the lines are drawn, nothing is marked.</li>';
    $('[data-b=join]').hidden = S.conds.length < 2; $('[data-add=line]').disabled = S.lines.length >= B.MAX.lines; $('[data-add=cond]').disabled = S.conds.length >= B.MAX.conds; $('[data-b=alertrow]').hidden = !S.conds.length;
    el.scrollTop = top; if (focus) $(focus)?.focus({ preventScroll: true }); show();
  }
  /** The chart follows a moment after the last change; the text says what was marked, and that it is the past. */
  function show() {
    clearTimeout(timer); timer = setTimeout(() => {
      const out = $('[data-b=out]'); if (!out) return; if (!S.lines.length && !S.conds.length) { preview(null); out.textContent = 'Nothing to draw yet.'; return; }
      try { const { r, bars, when } = preview(B.toScript(S)), hit = r.shapes[0]?.when, at = hit ? hit.map((v, i) => (v ? i : -1)).filter(i => i >= 0) : []; const empty = r.plots.filter(p => p.values.every(v => v == null)).map(p => p.title);
        out.textContent = (hit ? (at.length ? `Became true on ${at.length} of the ${bars} bars loaded, last on ${when(at.at(-1))}. ` : `Never true in the ${bars} bars loaded. `) + 'What it marked in the past says nothing about the next time.' : 'Drawn on the chart.') + (empty.length ? ` ${empty.join(', ')}: no values yet; it needs more bars.` : ''); out.classList.remove('err'); }
      catch (e) { out.textContent = e.message; out.classList.add('err'); }
    }, 120);
  }
  const change = focus => { dirty = true; S = B.cleanSpec(S); draw(focus); };
  const pickKind = (k, v) => { const old = get(k); put(k, { ...make(v), ...(v !== 'n' && old.x != null ? { x: old.x } : {}), ...(v !== 'n' && old.ago ? { ago: old.ago } : {}) }); };
  /** A part was dropped on a box, on a row, or tapped: it goes into the box, or makes a new line. */
  const place = (kind, k) => { if (k && get(k)) { put(k, make(kind)); sel = k; return change(`[data-slot="${k}"]`); } if (S.lines.length >= B.MAX.lines) { $('.err').textContent = `Up to ${B.MAX.lines} lines. Tap a box first to put it there.`; return; } S.lines.push({ auto: true, t: [make(kind)] }); sel = `L:${S.lines.length - 1}:0`; change(`[data-slot="${sel}"]`); };

  el.insertAdjacentHTML('beforeend', `<div class="ibuild"><label>Name<input data-b="name" maxlength="40"></label>
    <div class="row"><label>Drawn<select data-b="pane"><option value="price">On the price</option><option value="sub">In its own pane</option></select></label><label>Start from<select data-b="start"><option value="">This one</option>${Object.entries(B.STARTS).map(([k, [t]]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select></label></div>
    <fieldset><legend>Parts</legend><p class="mu small-print">Drag a part into a box, or tap a box and then a part. All ${INDICATORS.length} indicators are in the box’s own list.</p><div class="chips bpal">${CHIPS.map(([k, t]) => `<button type="button" class="chip" draggable="true" data-part="${k}">${t}</button>`).join('')}</div></fieldset>
    <fieldset><legend>Lines</legend><p class="mu small-print">Worked out from left to right.</p><ul data-b="lines"></ul><button type="button" class="ghost small" data-add="line">+ Line</button></fieldset>
    <fieldset><legend>Mark the bars where</legend><label data-b="join" hidden>Needed<select data-b="joinv"><option value="and">All of these</option><option value="or">Any of these</option></select></label><ul data-b="conds"></ul><button type="button" class="ghost small" data-add="cond">+ Condition</button></fieldset>
    <p class="mu" data-b="out" role="status"></p>
    <label class="chk" data-b="alertrow"><input type="checkbox" data-b="alert"${item.alert ? ' checked' : ''}>Tell me after the close on days it becomes true for ${esc(sym)} (daily bars)</label>
    <div class="err" role="alert"></div><div class="row"><button type="button" data-b="save">${item.id ? 'Save changes' : 'Save and keep on the chart'}</button><button type="button" class="ghost" data-b="code">Open as a script</button></div></div>`);
  const sync = () => { $('[data-b=name]').value = S.name; $('[data-b=pane]').value = S.pane; $('[data-b=joinv]').value = S.join; };
  sync(); draw();

  el.oninput = e => { const t = e.target, D = t.dataset; if (D.b === 'name') { S.name = t.value; dirty = true; show(); } else if (D.ln != null) { S.lines[+D.ln].n = t.value; delete S.lines[+D.ln].auto; dirty = true; show(); } else if (t.type === 'number' && (D.e || D.p)) { const x = get(sel); if (!x || t.value === '') return; if (D.p) x.p = cleanParams(x.id, { ...x.p, [D.p]: t.value }); else x[D.e] = +t.value; dirty = true; const b = $(`[data-slot="${sel}"]`); if (b) b.textContent = B.partText(x); show(); } };
  el.onchange = e => {
    const t = e.target, D = t.dataset; if (D.b === 'pane') { S.pane = t.value; change(); } else if (D.b === 'joinv') { S.join = t.value; change(); }
    else if (D.b === 'start') { if (!t.value) return; if (dirty && !confirm('Start again? What you built here is replaced.')) { t.value = ''; return; } S = B.cleanSpec(B.STARTS[t.value][1]); sel = null; dirty = false; t.value = ''; sync(); draw(); }
    else if (D.op) { const [i, j] = D.op.split(':'); S.lines[i].t[j].op = t.value; change(`[data-op="${D.op}"]`); } else if (D.test) { S.conds[D.test].op = t.value; change(`[data-test="${D.test}"]`); }
    else if (D.e === 'kind') { pickKind(sel, t.value); change('[data-e=kind]'); } else if (D.e === 's') { get(sel).s = t.value; change('[data-e=s]'); } else if (D.e === 'l') { get(sel).l = +t.value; change('[data-e=l]'); }
    else if (D.p && t.tagName === 'SELECT') { const x = get(sel); x.p = cleanParams(x.id, { ...x.p, [D.p]: t.value }); change(`[data-p="${D.p}"]`); } else if (D.e || D.p) { /* no new drawing here: it would take the button away that is being pressed */ S = B.cleanSpec(S); $$('[data-ln]').forEach((q, i) => { if (S.lines[i]?.auto) q.value = S.lines[i].n; }); const x = get(sel); if (x) t.value = D.p ? x.p[D.p] : D.e === 'x' ? x.x ?? 1 : D.e === 'ago' ? x.ago || 0 : x[D.e]; show(); } else if (D.b === 'name' || D.ln != null) { S = B.cleanSpec(S); if (D.ln != null) t.value = S.lines[+D.ln].n; else t.value = S.name; }
  };
  const shift = (list, from, to) => { const n = B.move(S, list, from, to); $('.err').textContent = n || to < 0 || to >= S[list].length || from === to ? '' : 'A line can only use lines above it.'; if (n) { S = n; sel = null; change(`[data-mv="${list}:${to}:${to ? -1 : 1}"]`); } };
  el.onclick = async e => {
    const b = e.target.closest('button'); if (!b || !b.closest('.ibuild')) return; const D = b.dataset; $('.err').textContent = '';
    if (D.part) return place(D.part, sel);
    if (D.slot) { sel = sel === D.slot ? null : D.slot; return draw(`[data-slot="${D.slot}"]`); }
    if (D.add === 'line') { sel = null; return place('p'); }
    if (D.add === 'cond') { S.conds.push({ a: S.lines.length ? { k: 'l', i: 0 } : B.newPart('p'), op: '>', b: B.newPart(S.lines.length ? 'n' : 'sma') }); sel = `C:${S.conds.length - 1}:b`; return change(`[data-slot="${sel}"]`); }
    if (D.more) { const l = S.lines[D.more]; l.t.push({ ...B.newPart('n'), v: 1, op: '*' }); sel = `L:${D.more}:${l.t.length - 1}`; return change(`[data-slot="${sel}"]`); }
    if (D.term) { const [i, j] = D.term.split(':'); S.lines[i].t.splice(+j, 1); sel = null; return change(`[data-more="${i}"]`); }
    if (D.mv) { const [l, i, d] = D.mv.split(':'); return shift(l, +i, +i + +d); }
    if (D.del) { const [l, i] = D.del.split(':'); if (l === 'lines') S = B.dropLine(S, +i); else S.conds.splice(+i, 1); sel = null; return change(`[data-add=${l === 'lines' ? 'line' : 'cond'}]`); }
    if (D.b === 'code') return asScript(B.toScript(S), S.name);
    if (D.b === 'save') { S = B.cleanSpec(S); if (!S.lines.length && !S.conds.length) { $('.err').textContent = 'Add a line or a condition first.'; return; } b.disabled = true; try { await save({ id: item.id, name: S.name, source: B.toScript(S), spec: S, alert: !!S.conds.length && $('[data-b=alert]').checked }); dirty = false; } catch (x) { if ($('.err')) $('.err').textContent = x.message; b.disabled = false; } }
  };
  // Dragging with a mouse: parts into boxes, rows by their handle.
  let drag = null; const mark = t => $$('.drop').forEach(x => x !== t && x.classList.remove('drop'));
  el.ondragstart = e => { const t = e.target.closest?.('[data-part],[data-row]'); if (!t) return; drag = t.dataset.part ? { part: t.dataset.part } : { row: t.dataset.row }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', drag.part || drag.row); };
  const target = e => (drag?.part ? e.target.closest?.('[data-slot]') || e.target.closest?.('[data-b=lines]') : drag?.row ? [e.target.closest?.('[data-drop]')].find(x => x?.dataset.drop.split(':')[0] === drag.row.split(':')[0]) : null);
  el.ondragover = e => { const t = target(e); mark(t); if (t) { e.preventDefault(); t.classList.add('drop'); } };
  el.ondrop = e => { const t = target(e), d = drag; drag = null; mark(null); if (!t) return; e.preventDefault(); if (d.part) place(d.part, t.dataset.slot); else { const [l, i] = d.row.split(':'); shift(l, +i, +t.dataset.drop.split(':')[1]); } };
  el.ondragend = () => { drag = null; mark(null); };
  return () => { clearTimeout(timer); for (const k of ['oninput', 'onchange', 'onclick', 'ondragstart', 'ondragover', 'ondrop', 'ondragend']) el[k] = null; };
}
