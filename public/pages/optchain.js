// The options chain (PRO-08: O-01, P-09, MB-04). The strikes near the price come first, the rest follows in the
// background, and only the rows on screen are refreshed. On a phone: one expiration and one side at a time, a swipe
// changes the side, and a tap opens the contract's card, which swipes to the next strike.
import { freshBadge } from '../fresh.js';
import { nyParts, isTradingDay } from '../market-calendar.js';
import { midOf, spreadPct, probAbove, probTouch, expectedMove, legOf } from '../options-core.js';
const f2 = v => (v == null || !Number.isFinite(+v) ? '-' : (+v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const n0 = v => (v == null ? '-' : (+v).toLocaleString('en-US')), pc = (v, d = 1) => (v == null ? '-' : (v * 100).toFixed(d) + '%'), fx = (v, d) => (v == null ? '-' : (+v).toFixed(d).replace(/^-(0\.?0*)$/, '$1'));
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch { /* a private window */ } return null; };
export const COLS = {
  bid: ['Bid', c => f2(c.bid)], ask: ['Ask', c => f2(c.ask)], mid: ['Mid', c => f2(midOf(c) || null)], last: ['Last', c => f2(c.last)], spread: ['Spread', c => (spreadPct(c) == null ? '-' : spreadPct(c).toFixed(0) + '%')],
  volume: ['Volume', c => n0(c.volume)], openInterest: ['Open interest', c => n0(c.openInterest)], iv: ['IV', c => pc(c.iv)], delta: ['Delta', c => fx(c.delta, 2)], gamma: ['Gamma', c => fx(c.gamma, 3)], theta: ['Theta', c => fx(c.theta, 3)], vega: ['Vega', c => fx(c.vega, 3)], rho: ['Rho', c => fx(c.rho, 3)],
  itm: ['Chance ITM', c => pc(c.itm, 0)], decay: ['Decay a day', c => (c.theta == null ? '-' : '$' + Math.abs(c.theta * 100).toFixed(2))],
};
const WIDE = ['openInterest', 'volume', 'iv', 'delta', 'bid', 'ask'], PHONE = ['bid', 'ask', 'iv', 'delta'], KINDS = { all: 'All dates', weekly: 'Weekly', monthly: 'Monthly', leaps: 'Long-term' };

// IV rank and percentile (OPT-01): today's 30-day at-the-money IV against the days recorded for this symbol.
export function ivStrip(v) {
  if (!v || v.iv30 == null) return '';
  const p = x => (x == null ? '-' : `${(+x).toFixed(1)}%`), lvl = x => (x == null ? '' : x >= 70 ? 'warn' : x <= 30 ? 'ok' : '');
  const ranked = v.enough
    ? `<div class="stat"><span>IV rank</span><b class="${lvl(v.rank)}">${Math.round(v.rank)}</b></div><div class="stat"><span>IV percentile</span><b>${Math.round(v.percentile)}</b></div><div class="stat"><span>Range of the last ${v.days} days</span><b>${p(v.low)} – ${p(v.high)}</b></div>`
    : `<div class="stat"><span>IV rank and percentile</span><b class="mu">Building history: ${v.days} of ${v.minDays} days</b></div>`;
  return `<div class="stats ivstrip" aria-label="Implied volatility"><div class="stat"><span>IV, 30 days at the money</span><b>${p(v.iv30)}</b></div>${ranked}${v.realized30 == null ? '' : `<div class="stat"><span>Realized, 30 days</span><b>${p(v.realized30)}</b>${v.ivToRealized ? `<small class="mu">IV is ${v.ivToRealized}× realized</small>` : ''}</div>`}</div>
    <p class="mu small-print" style="margin-top:4px">${String(v.note || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</p>`;
}
/** The volatility answer in the shape ivStrip shows. */
export const stripOf = v => { const h = v?.hv?.[30]?.at(-1); return v?.now ? { ...v.now, iv30: v.now.iv == null ? null : v.now.iv * 100, realized30: h == null ? null : h * 100, ivToRealized: h && v.now.iv ? Math.round(v.now.iv / h * 100) / 100 : null } : null; };

/** O-06: chances for any price, from the volatility. */
export function chanceBox(box, H, { S, iv, days, at }) {
  box.innerHTML = `<h3>Chance of any price</h3><div class="row"><label>If the price is<input type="number" step="any" min="0.01" inputmode="decimal" value="${(at || S * 1.05).toFixed(2)}"></label><label>Within days<input type="number" step="1" min="1" max="1200" inputmode="numeric" value="${Math.max(1, Math.round(days))}"></label></div><p role="status"></p><p class="mu small-print">An estimate from implied volatility (${pc(iv)}) that assumes roughly normal price moves. Real markets jump more often than that.</p>`;
  const [a, b] = box.querySelectorAll('input'), go = () => { const X = +a.value, T = Math.max(0, +b.value) / 365, o = box.querySelector('[role=status]'); if (!(X > 0) || !(T > 0)) { o.textContent = 'Enter a price and a number of days.'; return; } const up = probAbove(S, X, T, iv), m = expectedMove(S, iv, +b.value); o.innerHTML = `Ends above ${f2(X)}: <b>${pc(up, 0)}</b>. Ends below: <b>${pc(1 - up, 0)}</b>. Touches it on the way: <b>${pc(probTouch(S, X, T, iv), 0)}</b>.<br><span class="mu">Two times in three it ends between ${f2(S - m)} and ${f2(S + m)}.</span>`; };
  a.oninput = b.oninput = go; go();
}
export function sheet(H, title, html) {
  const d = document.createElement('dialog'); d.className = 'infodlg sc-sheet'; d.setAttribute('aria-label', title); d.innerHTML = `<div class="info-in"><div class="info-head"><h2>${H.esc(title)}</h2><button type="button" class="small ghost" data-close aria-label="Close">✕</button></div><div class="info-body">${html}</div></div>`; document.body.append(d);
  const shut = () => d.close(); d.onclose = () => { d.remove(); removeEventListener('hashchange', shut); }; addEventListener('hashchange', shut); d.querySelector('[data-close]').onclick = shut; d.onclick = e => { if (e.target === d) shut(); }; d.showModal(); return d;
}

export async function chainTab(out, und, q, H, { contract, levelsHtml }) {
  const phone = matchMedia('(max-width: 760px)'), esc = H.esc, saved = store('qp_optchain') || {}, account = () => q.get('account') || H.state.account;
  const set = { range: q.get('range') || saved.range || '10', money: saved.money || 'all', kind: 'all', view: saved.view || 'both', side: 'call' }, cols = () => { const c = (store(phone.matches ? 'qp_optcols_m' : 'qp_optcols') || []).filter(k => COLS[k]); return c.length ? c : phone.matches ? PHONE : WIDE; };
  let d = null, exp = q.get('exp') || '', vol = null, alive = true, seq = 0, tick = 0, build = false, timer; const legs = [], rows = new Map();
  H.onLeave(() => { alive = false; clearTimeout(timer); eye?.disconnect(); });
  out.innerHTML = '<div id="cb"><p class="mu card">Loading the chain…</p></div><div id="lv"></div><div id="ct"></div><div class="oc-tray" hidden></div>';
  const cb = H.$('#cb', out), ct = H.$('#ct', out), tray = H.$('.oc-tray', out);
  const get = near => H.api(`/optdesk/part/${encodeURIComponent(und)}?near=${near}${exp ? '&expiration=' + exp : ''}`);
  const take = r => { d = r; exp = r.expiration || exp; rows.clear(); for (const c of r.contracts) rows.set(c.symbol, c); };
  // The nearest strikes first, then the whole expiration (P-09).
  async function load() {
    const me = ++seq; try { const r = await get(0.12); if (me !== seq || !alive) return; take(r); } catch (e) { if (me === seq && alive) { cb.innerHTML = `<div class="card"><p class="err">${esc(e.message)}</p><button type="button" class="ghost" data-again>Try again</button></div>`; H.$('[data-again]', cb).onclick = load; } return; }
    if (!d.expirations.length) { cb.innerHTML = '<p class="mu card">No option contracts found for this symbol.</p>'; return; }
    draw(); later();
    if (d.part) get(0).then(r => { if (me !== seq || !alive || !r.contracts.length) return; take(r); draw(); levels(); }, () => {}); else levels();
    if (!vol) H.api('/optdesk/volatility/' + encodeURIComponent(und)).then(v => { vol = v; if (alive) { const s = H.$('.oc-iv', cb); if (s) s.innerHTML = strip(); } }, () => {});
  }
  const strip = () => { const d = { iv: stripOf(vol) }; return `${ivStrip(d.iv)}`; };
  const levels = () => { H.$('#lv', out).innerHTML = d.levels ? levelsHtml(d.levels, d.spot) : ''; };
  const pick = () => {
    const ks = [...new Set(d.contracts.map(c => c.strike))].sort((a, b) => a - b), S = d.spot, atm = ks.reduce((a, k) => (a == null || Math.abs(k - S) < Math.abs(a - S) ? k : a), null), lim = set.range === 'all' ? Infinity : +set.range, by = {}; for (const c of d.contracts) (by[c.strike] ||= {})[c.type] = c;
    let list = ks.filter(k => Math.abs(k / S - 1) * 100 <= lim); const widened = !list.length; if (widened) list = ks;
    return { ks, by, atm, widened, list };
  };
  const isItm = c => (c.type === 'call' ? c.strike < d.spot : c.strike > d.spot), money = (c, atm) => set.money === 'all' || (set.money === 'atm' ? c.strike === atm : set.money === 'itm' ? isItm(c) : !isItm(c));
  let eye = null; const onScreen = new Set();
  function draw() {
    const { by, atm, list, widened } = pick(), S = d.spot, C = cols(), one = phone.matches || set.view !== 'both', side = phone.matches ? set.side : set.view === 'both' ? set.side : set.view, dates = d.expirations.filter(e => set.kind === 'all' || e.kind === set.kind), i = dates.findIndex(e => e.date === d.expiration);
    const a = by[atm] || {}, st = a.call && a.put && midOf(a.call) && midOf(a.put) ? midOf(a.call) + midOf(a.put) : null, iv = [a.call?.iv, a.put?.iv].filter(Boolean), mv = expectedMove(S, iv.reduce((x, v) => x + v, 0) / (iv.length || 1), d.dte);
    const cell = (c, k) => `<td class="num${k === 'bid' || k === 'ask' ? ' pick' : ''}${isItm(c) ? ' itm' : ''}" data-c="${k}" data-sym="${c.symbol}"${k === 'bid' || k === 'ask' ? ` tabindex="-1" aria-label="${c.type} ${c.strike} ${k === 'bid' ? 'sell at bid' : 'buy at ask'} ${COLS[k][1](c)}"` : ''}>${COLS[k][1](c)}</td>`, half = (c, l) => (c && money(c, atm) ? l.map(k => cell(c, k)).join('') : `<td colspan="${l.length}" class="mu ctr">${c ? '' : '-'}</td>`);
    const head = l => l.map(k => `<th class="num" scope="col">${COLS[k][0]}</th>`).join(''), back = [...C].reverse(), strike = k => `<th scope="row" class="strike"><b>${f2(k)}</b><small class="mu">${k >= S ? '+' : ''}${((k / S - 1) * 100).toFixed(1)}%</small></th>`, shown = list.filter(k => (one ? [side] : ['call', 'put']).some(t => by[k][t] && money(by[k][t], atm)));
    const sel = (id, label, l, v) => `<label class="inline">${label} <select data-set="${id}">${l.map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`, keep = H.$('.oc-scroll', cb)?.scrollLeft || 0, chips = H.$('.expchips', cb)?.scrollLeft;
    cb.innerHTML = `<div class="card oc-card"><div class="oc-top"><div><b data-no-tr>${esc(d.underlying)}</b> <b>${f2(S)}</b> ${d.changePct == null ? '' : `<span class="${H.cls(d.changePct)}">${H.pct(d.changePct, 2)}</span>`} <span class="mu">expires ${esc(d.expiration)}, ${Math.round(d.dte)} days</span></div><div>${freshBadge(d.feed)} <span class="mu small-print" data-upd></span></div></div>
      ${mv ? `<p class="oc-mv">Expected move ±<b>${f2(mv)}</b> (${(mv / S * 100).toFixed(1)}%)${st ? `, straddle <b>${f2(st)}</b>` : ''}</p>` : ''}
      <div class="oc-dates"><button type="button" class="small ghost" data-go="-1" ${i <= 0 ? 'disabled' : ''} aria-label="Earlier expiration">‹</button><div class="chips expchips" data-no-fig>${dates.map(e => `<button type="button" class="chip ${e.date === d.expiration ? 'on' : ''}" data-e="${e.date}" ${e.date === d.expiration ? 'aria-current="date"' : ''}>${new Date(e.date + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(e.dte > 300 ? { year: '2-digit' } : {}), timeZone: 'UTC' })} <small>${e.dte}d</small></button>`).join('') || '<span class="mu">No dates of this kind.</span>'}</div><button type="button" class="small ghost" data-go="1" ${i < 0 || i >= dates.length - 1 ? 'disabled' : ''} aria-label="Later expiration">›</button></div>
      <div class="oc-set">${sel('kind', 'Dates', Object.entries(KINDS).filter(([k]) => k === 'all' || d.expirations.some(e => e.kind === k)), set.kind)}${sel('range', 'Strikes', [['5', '±5%'], ['10', '±10%'], ['20', '±20%'], ['all', 'All']], set.range)}${sel('money', 'Show', [['all', 'Every strike'], ['itm', 'In the money'], ['atm', 'At the money'], ['otm', 'Out of the money']], set.money)}${phone.matches ? '' : sel('view', 'Side', [['both', 'Calls and puts'], ['call', 'Calls'], ['put', 'Puts']], set.view)}<button type="button" class="small ghost" data-cols>Columns</button><button type="button" class="small ${build ? '' : 'ghost'}" data-build aria-pressed="${build}">Combine contracts</button></div>
      ${phone.matches ? `<div class="seg oc-side"><button type="button" data-side="call" class="${side === 'call' ? 'on' : ''}">Calls</button><button type="button" data-side="put" class="${side === 'put' ? 'on' : ''}">Puts</button></div>` : ''}
      <div class="tablewrap oc-scroll"><table class="chain optchain nostack${one ? ' one' : ''}"><thead>${one ? '' : `<tr><th colspan="${C.length}" class="ctr" scope="colgroup">Calls</th><th></th><th colspan="${C.length}" class="ctr" scope="colgroup">Puts</th></tr>`}<tr>${one ? `<th class="ctr" scope="col">Strike</th>${head(C)}` : `${head(C)}<th class="ctr" scope="col">Strike</th>${head(back)}`}</tr></thead><tbody>
      ${shown.map(k => `<tr data-k="${k}" class="${k === atm ? 'atmrow' : ''}">${one ? strike(k) + half(by[k][side], C) : half(by[k].call, C) + strike(k) + half(by[k].put, back)}</tr>`).join('') || `<tr><td colspan="${C.length + 1}" class="mu">No contracts match these choices.</td></tr>`}</tbody></table></div>
      <p class="mu small-print">${build ? 'Tap a bid to sell or an ask to buy, up to 4 contracts, then open them in the strategy builder.' : phone.matches ? 'Tap a row for the full contract. Swipe the table to change between calls and puts.' : 'Shaded: in the money. Marked row: at the money. Click a bid to sell or an ask to buy.'} Prices are a share; one contract is 100 shares. ${esc(d.feed.note)}${d.oiDate ? ` Open interest of ${esc(d.oiDate)}.` : ''}${widened ? ' No strikes are that close to the price, so all are shown.' : ''}</p>
      <div class="oc-iv">${strip()}</div></div>`;
    H.$('.oc-scroll', cb).scrollLeft = keep; const ch = H.$('.expchips', cb), on = H.$('.expchips .on', cb); ch.scrollLeft = chips ?? (on ? on.offsetLeft - ch.offsetLeft - 40 : 0); if (on && (on.offsetLeft - ch.offsetLeft < ch.scrollLeft || on.offsetLeft - ch.offsetLeft + on.offsetWidth > ch.scrollLeft + ch.clientWidth)) ch.scrollLeft = on.offsetLeft - ch.offsetLeft - 40;
    wire(dates, i, side); stamp();
  }
  const stamp = () => { const u = H.$('[data-upd]', cb); if (u) u.textContent = new Date(d.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' }); };
  const openDate = e => { exp = e; const u = new URLSearchParams(location.hash.split('?')[1] || ''); u.set('underlying', und); u.set('exp', e); u.delete('contract'); history.replaceState(null, '', location.pathname + location.search + '#/options?' + u); H.$('.oc-scroll', cb)?.classList.add('busy'); load(); };
  function wire(dates, i) {
    H.$$('[data-e]', cb).forEach(b => (b.onclick = () => openDate(b.dataset.e))); H.$$('[data-go]', cb).forEach(b => (b.onclick = () => openDate(dates[i + +b.dataset.go].date)));
    H.$$('[data-set]', cb).forEach(s => (s.onchange = () => { set[s.dataset.set] = s.value; store('qp_optchain', { range: set.range, money: set.money, view: set.view }); draw(); H.$(`[data-set=${s.dataset.set}]`, cb).focus(); }));
    H.$$('.oc-side [data-side]', cb).forEach(b => (b.onclick = () => flip(b.dataset.side))); H.$('[data-cols]', cb).onclick = columns; H.$('[data-build]', cb).onclick = () => { build = !build; draw(); drawTray(); };
    const tb = H.$('tbody', cb), picks = () => H.$$('td.pick', tb), first = picks()[0]; if (first) first.tabIndex = 0;
    tb.onclick = e => { const td = e.target.closest('td[data-sym]') || (phone.matches && e.target.closest('tr')?.querySelector('td[data-sym]')); if (td) choose(td.dataset.sym, td.dataset.c === 'bid' ? 'sell' : 'buy'); };
    tb.onkeydown = e => { const td = e.target.closest('td.pick'); if (!td) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(td.dataset.sym, td.dataset.c === 'bid' ? 'sell' : 'buy'); return; } const r = [...td.parentElement.querySelectorAll('td.pick')], n = r.indexOf(td), up = { ArrowUp: 'previousElementSibling', ArrowDown: 'nextElementSibling' }[e.key]; const to = up ? td.parentElement[up]?.querySelectorAll('td.pick')[n] : { ArrowLeft: r[n - 1], ArrowRight: r[n + 1] }[e.key]; if (to) { e.preventDefault(); td.tabIndex = -1; to.tabIndex = 0; to.focus(); } };
    // A swipe across the table changes the side, when the table itself has nothing to scroll.
    const sc = H.$('.oc-scroll', cb); let s0 = null; sc.addEventListener('touchstart', e => { const t = e.touches[0]; s0 = phone.matches && e.touches.length === 1 && sc.scrollWidth <= sc.clientWidth + 2 ? [t.clientX, t.clientY] : null; }, { passive: true }); sc.addEventListener('touchend', e => { if (!s0) return; const t = e.changedTouches[0], dx = t.clientX - s0[0]; if (Math.abs(dx) > 60 && Math.abs(t.clientY - s0[1]) < Math.abs(dx) * 0.4) { e.stopPropagation(); flip(set.side === 'call' ? 'put' : 'call'); } s0 = null; });
    eye?.disconnect(); onScreen.clear(); eye = new IntersectionObserver(l => { for (const x of l) for (const td of x.target.querySelectorAll('td[data-c]')) onScreen[x.isIntersecting ? 'add' : 'delete'](td.dataset.sym); }); H.$$('tr[data-k]', tb).forEach(r => eye.observe(r));
  }
  const flip = side => { set.side = side; draw(); };
  function columns() {
    const on = cols(), x = sheet(H, 'Columns', `<p class="mu small-print">Kept on this device.</p><div class="chips">${Object.entries(COLS).map(([k, c]) => `<label class="chk"><input type="checkbox" value="${k}" ${on.includes(k) ? 'checked' : ''}>${c[0]}</label>`).join('')}</div><p class="err" role="alert"></p><div class="row sc-foot"><button type="button" data-ok>Show these</button></div>`);
    x.querySelector('[data-ok]').onclick = () => { const l = [...x.querySelectorAll('input:checked')].map(i => i.value); if (!l.length) { x.querySelector('.err').textContent = 'Pick at least one.'; return; } l.sort((a, b) => (on.indexOf(a) + 99) % 99 - (on.indexOf(b) + 99) % 99); const near = l.filter(k => k !== 'bid' && k !== 'ask'); store(phone.matches ? 'qp_optcols_m' : 'qp_optcols', phone.matches ? l : [...near, ...l.filter(k => k === 'bid' || k === 'ask')]); x.close(); draw(); };
  }
  function choose(sym, side) {
    const c = rows.get(sym); if (!c) return;
    if (build) { const i = legs.findIndex(l => l.symbol === sym); if (i >= 0 && legs[i].side === side) legs.splice(i, 1); else if (i >= 0) legs[i].side = side; else if (legs.length < 4) legs.push(legOf(c, side)); drawTray(); return; }
    ct.dataset.side = side;
    if (phone.matches) return card(sym, side);
    contract(ct, sym, account()).then(() => ct.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  }
  function drawTray() {
    for (const td of H.$$('td.pick.sel', cb)) td.classList.remove('sel'); for (const l of legs) H.$(`td[data-sym="${l.symbol}"][data-c=${l.side === 'sell' ? 'bid' : 'ask'}]`, cb)?.classList.add('sel');
    tray.hidden = !legs.length; if (!legs.length) return;
    tray.innerHTML = `<span>${legs.map(l => `<b class="${l.side}">${l.side === 'sell' ? 'Sell' : 'Buy'} ${l.strike} ${l.kind}</b>`).join(' ')}</span><span class="row"><button type="button" class="small ghost" data-clear>Clear</button><button type="button" class="small" data-open>Open in the builder</button></span>`;
    H.$('[data-clear]', tray).onclick = () => { legs.length = 0; drawTray(); }; H.$('[data-open]', tray).onclick = () => { sessionStorage.setItem('qp_opt', JSON.stringify({ underlying: und, spot: d.spot, legs })); location.hash = '#/optionslab?symbol=' + encodeURIComponent(und); };
  }
  // The contract's card on a phone: the same page part as on a computer, with the next strike one swipe away (MB-04).
  function card(sym, side) {
    const c0 = rows.get(sym), list = d.contracts.filter(c => c.type === c0.type).sort((a, b) => a.strike - b.strike); let i = list.findIndex(c => c.symbol === sym);
    const x = sheet(H, 'Contract', '<div class="oc-next"><button type="button" class="ghost" data-n="-1">‹ <span></span></button><button type="button" class="ghost" data-n="1"><span></span> ›</button></div><div data-box></div>'), box = x.querySelector('[data-box]'); x.classList.add('oc-sheet'); box.dataset.side = side;
    const go = n => { if (!list[i + n]) return; i += n; for (const b of x.querySelectorAll('[data-n]')) { const k = list[i + +b.dataset.n]; b.disabled = !k; b.querySelector('span').textContent = k ? f2(k.strike) : ''; } delete box.dataset.wp; contract(box, list[i].symbol, account()); }; go(0);
    x.querySelectorAll('[data-n]').forEach(b => (b.onclick = () => go(+b.dataset.n)));
    let s0 = null; box.addEventListener('touchstart', e => { const t = e.touches[0]; s0 = e.touches.length === 1 && !e.target.closest('input, select, .tablewrap') ? [t.clientX, t.clientY] : null; }, { passive: true }); box.addEventListener('touchend', e => { if (!s0) return; const t = e.changedTouches[0], dx = t.clientX - s0[0]; if (Math.abs(dx) > 70 && Math.abs(t.clientY - s0[1]) < Math.abs(dx) * 0.4) go(dx < 0 ? 1 : -1); s0 = null; });
  }
  // Only the rows on screen are asked for: every 5 seconds in market hours, every minute otherwise.
  const open = () => { const p = nyParts(); return isTradingDay(p.day) && p.minutes >= 570 && p.minutes < 975; };
  function later() { clearTimeout(timer); timer = setTimeout(async () => { if (!alive || !out.isConnected) return; if (!document.hidden) { await fresh().catch(() => {}); if (open() && ++tick % 4 === 0 && ct.dataset.sym && !ct.contains(document.activeElement)) await contract(ct, ct.dataset.sym, account(), true); } later(); }, open() ? 5000 : 60000); }
  async function fresh() {
    const list = [...onScreen].slice(0, 120); if (!list.length) return; const me = seq, r = await H.api('/optdesk/quotes?symbols=' + list.join(',')); if (me !== seq || !alive) return; d.at = r.at; stamp();
    for (const n of r.quotes) { const c = rows.get(n.symbol); if (!c) continue; for (const k in n) if (n[k] != null || k === 'bid' || k === 'ask') c[k] = n[k]; for (const td of cb.querySelectorAll(`td[data-sym="${n.symbol}"]`)) { const t = COLS[td.dataset.c][1](c); if (td.textContent !== t) td.textContent = t; } }
  }
  const turned = () => d && alive && draw(); phone.addEventListener('change', turned); H.onLeave(() => phone.removeEventListener('change', turned));
  await load(); if (q.get('contract') && alive) contract(ct, q.get('contract'), account());
}
