// Options lab → Strategy builder (PRO-08: O-03, O-06 to O-17, X-03, MB-04). Pick a strategy or add contracts by hand;
// the risk graph, the Greeks and the chances follow every change, strikes can be dragged on the graph, and all option
// legs go out as one order after a review. The math is public/options-core.js; nothing here needs the server but prices.
import { freshBadge } from '../fresh.js';
import * as C from '../options-core.js';
import { risk } from '../optcharts.js';
import { chanceBox } from './optchain.js';
const f2 = v => (v == null || !Number.isFinite(+v) ? '-' : (+v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })), GREEK = { delta: 'Delta', gamma: 'Gamma', theta: 'Theta', vega: 'Vega', rho: 'Rho' };
const day = (t, y) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(y ? { year: '2-digit' } : {}), timeZone: 'UTC' });
const FEE = 'qp_optfee', feeNow = () => { try { const v = +localStorage.getItem(FEE); return v >= 0 && v <= 20 ? v : 0; } catch { return 0; } };

export async function buildTab(view, head, q, H, send) {
  const esc = H.esc, $ = s => H.$(s, view), $$ = s => H.$$(s, view), money0 = v => (v < 0 ? '−$' : '$') + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: Math.abs(v) < 10 && v ? 2 : 0 }), usd = v => (v === 'unlimited' ? 'Unlimited' : H.money(v));
  let pos = null; try { pos = JSON.parse(sessionStorage.getItem('qp_opt') || 'null'); sessionStorage.removeItem('qp_opt'); } catch { /* a private window */ }
  const clean = v => String(v || '').trim().toUpperCase().replace(/[^A-Z0-9.]/g, '').slice(0, 8);
  let und = clean(q.get('symbol') || pos?.underlying) || 'SPY', legs = C.cleanLegs(pos?.legs), spot = +pos?.spot || 0, held = !!pos?.held, strat = null, group = 'rise', set = {}, dates = [], feed = null, hold = null, table = false, touched = false, alive = true, drawn = null, tmr;
  const parts = new Map(); H.onLeave(() => { alive = false; clearInterval(tmr); });
  view.innerHTML = `${head}
  <div class="card"><div class="oc-top"><h2>Strategy</h2><span id="feed"></span></div>
    <div class="row"><label>Underlying<input id="und" value="${esc(und)}" autocapitalize="characters" autocomplete="off" spellcheck="false" data-no-tr></label><label>Expiration<select id="exp"><option value="">About a month out</option></select></label><label id="farL" hidden>Later expiration<select id="far"><option value="">About a month later</option></select></label></div>
    <div class="chips" id="grp" role="group" aria-label="What you expect"></div><div class="tpls oc-tpls"></div><div id="set"></div><div class="err" id="tErr" role="alert"></div></div>
  <div class="grid optgrid oc-work">
    <div class="card"><h2 id="pname">Position</h2><div class="oc-legbox"><table id="legs" class="nostack oc-legs"></table></div>
      <div class="row oc-add"><button type="button" class="ghost small" id="addLeg">+ Add leg</button><button type="button" class="ghost small" id="addPut">+ Put</button><button type="button" class="ghost small" id="addStock">+ 100 shares</button><button type="button" class="ghost small" id="clear">Clear</button><label class="inline">Price now <input id="spot" type="number" step="0.01" min="0" inputmode="decimal"></label></div>
      <div id="warn"></div><div id="ordBox"></div></div>
    <div class="card"><div class="oc-top"><h2>Profit and loss</h2><div class="seg"><button type="button" data-v="graph" class="on">Graph</button><button type="button" data-v="table">Table</button></div></div>
      <div class="stats" id="pstats"></div><div id="rg"></div><div id="tbl" hidden></div>
      <p class="mu small-print" id="rgNote"></p>
      <label>Price <b id="pcv"></b><input type="range" id="pc" min="-35" max="35" step="0.5" value="0"></label>
      <label>Days from today <b id="dfv">0</b><input type="range" id="df" min="0" max="60" value="0"></label>
      <label>Implied volatility <b id="ivv">0 points</b><input type="range" id="iv" min="-30" max="50" value="0"></label>
      <p id="pwhat" role="status"></p>
      <label class="inline">Fee a contract, each way <input id="fee" type="number" min="0" max="20" step="0.01" inputmode="decimal" value="${feeNow()}"></label></div>
  </div>
  <div class="grid optgrid" id="more" hidden><div class="card"><h2>Greeks</h2><div class="stats oc-greeks" id="gk"></div><p class="mu small-print">For the whole position, at the price, day and volatility chosen above.</p></div><div class="card"><h2>Chances</h2><div id="ch"></div><div class="oc-chance"></div></div></div>
  <details class="card" id="roll" hidden><summary>How to roll the sold contract</summary><ol>${C.ROLL_GUIDE.map(x => `<li>${esc(x)}</li>`).join('')}</ol></details>`;
  const err = $('#tErr'), val = id => +$('#' + id).value;

  // ---------- prices ----------
  const load = date => { const k = und + (date || ''); if (!parts.has(k)) { const p = H.api(`/optdesk/part/${encodeURIComponent(und)}${date ? '?expiration=' + date : ''}`).then(d => { parts.set(und + d.expiration, Promise.resolve(d)); const by = d.by = new Map(); for (const c of d.contracts) by.set(c.type + c.strike, c); return d; }); parts.set(k, p); p.catch(() => parts.delete(k)); } return parts.get(k); };
  const got = new Map(); // date → loaded chain, for lists that must not wait
  const take = d => { got.set(d.expiration, d); if (d.expirations.length) { dates = d.expirations; const s = $('#exp'), v = s.value, o = dates.map(e => `<option value="${e.date}">${day(e.date + 'T12:00:00Z', e.dte > 300)} (${e.dte} days)</option>`).join(''); s.innerHTML = '<option value="">About a month out</option>' + o; s.value = v; const f = $('#far'), w = f.value; f.innerHTML = '<option value="">About a month later</option>' + o; f.value = w; } feed = d.feed; $('#feed').innerHTML = `${d.spot ? `<b data-no-tr>${esc(und)}</b> ${f2(d.spot)} ` : ''}${freshBadge(feed)}`; return d; };
  async function chainFor(want, after) {
    if (want) return take(await load(want));
    if (!dates.length) take(await load('')); const base = after ? dates.find(e => e.date === after)?.dte ?? 0 : 0, aim = after ? base + 21 : 20, later = dates.filter(e => !after || e.date > after);
    const e = later.find(x => x.dte >= aim && x.kind !== 'weekly' && x.dte <= aim + 32) || later.find(x => x.dte >= aim) || later.at(-1) || (after ? null : dates[0]); if (!e) throw new Error(after ? 'There is no later expiration for this symbol.' : 'No contracts found for this symbol.'); return take(await load(e.date));
  }
  const stops = (kind, exp) => (got.get(exp)?.contracts || []).filter(c => c.type === kind).map(c => c.strike).sort((a, b) => a - b);
  /** Another strike, type or date for a leg: the matching contract with its price, or a typed-in leg when there is none. */
  function repick(l) { const c = got.get(l.expiration)?.by?.get(l.kind + l.strike); if (c) Object.assign(l, C.legOf(c, l.side, l.qty), { hand: false }); else { delete l.symbol; l.bid = l.ask = l.delta = null; } }

  // ---------- strategies ----------
  const groups = () => {
    $('#grp').innerHTML = Object.entries(C.GROUPS).map(([k, n]) => `<button type="button" class="chip ${k === group ? 'on' : ''}" data-g="${k}" aria-pressed="${k === group}">${n}</button>`).join('');
    $('.tpls').innerHTML = Object.entries(C.STRATEGIES).filter(([, s]) => s.g === group).map(([k, s]) => `<button type="button" class="tpl ${k === strat ? 'on' : ''}" data-t="${k}" aria-pressed="${k === strat}"><b>${esc(s.name)}</b><span class="mu">${esc(s.desc)}</span>${s.risk ? '<span class="pill warn">Unlimited risk</span>' : ''}</button>`).join('');
    $$('[data-g]').forEach(b => (b.onclick = () => { group = b.dataset.g; groups(); $(`[data-g=${group}]`).focus(); }));
    $$('[data-t]').forEach(b => (b.onclick = async () => { strat = b.dataset.t; set = {}; b.disabled = true; await make(); if (!alive) return; groups(); $(`[data-t=${strat}]`)?.focus(); }));
  };
  function settings() {
    const s = C.STRATEGIES[strat], box = $('#set'); $('#farL').hidden = !s?.two; $('#roll').hidden = !s?.two; if (!s) { box.innerHTML = ''; return; }
    const inc = { covered_call: ['y', 'Or: premium a year of at least, %'], cash_secured_put: ['y', 'Or: buy price below now by at least, %'] }[strat];
    box.innerHTML = `<div class="row oc-knobs">${s.set.map(k => `<label>${esc(k.l)}<input type="number" data-k="${k.k}" min="${k.min}" max="${k.max}" step="${k.step}" inputmode="decimal" value="${set[k.k] ?? k.v}">${k.hint ? `<small class="mu">${esc(k.hint)}</small>` : ''}</label>`).join('')}${inc ? `<label>${inc[1]}<input type="number" data-k="y" min="0" max="500" step="1" inputmode="decimal" value="${set.y ?? ''}"></label>` : ''}</div><div id="inc"></div>`;
    $$('#set [data-k]').forEach(i => (i.onchange = () => { set[i.dataset.k] = i.value; if (i.dataset.k === 'd') delete set.y; make(); }));
  }
  let run = 0;
  async function make() {
    const me = ++run, s = C.STRATEGIES[strat]; if (!s) return; err.textContent = '';
    try {
      const near = await chainFor($('#exp').value), far = s.two ? await chainFor($('#far').value, near.expiration) : null; if (me !== run || !alive) return;
      if (far && far.expiration <= near.expiration) throw new Error('Pick a later expiration that is after the first one.');
      spot = near.spot; let next = C.build(strat, { S: spot, u: und, near: near.contracts, far: far?.contracts, p: set });
      // Picked by yearly premium, or by how far below the price the shares would be bought (O-09, O-10).
      const y = +set.y; if (set.y !== undefined && set.y !== '' && y >= 0) { const l = strat === 'covered_call' ? C.coveredCalls(near.contracts, spot).filter(r => r.kept >= y).at(-1) : strat === 'cash_secured_put' ? C.securedPuts(near.contracts, spot).find(r => r.below >= y) : null; if (l) next = next.map(x => (C.isOpt(x) ? C.legOf(l.c, 'sell') : x)); else err.textContent = 'No strike reaches that. Showing the one by delta.'; }
      legs = next; held = false; touched = false; $('#pname').textContent = `${s.name}: ${und} ${near.expiration}${far ? ' and ' + far.expiration : ''}`; ['pc', 'df', 'iv'].forEach(k => ($('#' + k).value = 0)); settings(); income(near); owned(); all();
    } catch (e) { if (me === run && alive) { settings(); err.textContent = `${e.message} You can add contracts by hand below, with the market price you see at your brokerage.`; } }
  }
  function income(near) {
    const box = $('#inc'), put = strat === 'cash_secured_put'; if (!box || (strat !== 'covered_call' && !put)) return; const mine = legs.find(C.isOpt)?.strike, all = put ? C.securedPuts(near.contracts, spot) : C.coveredCalls(near.contracts, spot, { cost: hold?.cost }), i = Math.max(0, all.findIndex(r => r.c.strike === mine)), from = Math.max(0, Math.min(i - 3, all.length - 7)), l = all.slice(from, from + 7), p1 = v => v.toFixed(1) + '%';
    box.innerHTML = `<div class="tablewrap"><table class="slim nostack oc-inc"><tr><th scope="col">Strike</th><th class="num" scope="col">Delta</th><th class="num" scope="col">Premium</th>${put ? '<th class="num" scope="col">Cash set aside</th><th class="num" scope="col">You would pay</th><th class="num" scope="col">Premium a year</th>' : '<th class="num" scope="col">A year, if kept</th><th class="num" scope="col">A year, if called</th><th class="num" scope="col">Gain up to</th>'}</tr>${l.map(r => `<tr class="${r.c.strike === mine ? 'on' : ''}"><td><button type="button" class="small ${r.c.strike === mine ? '' : 'ghost'}" data-s="${r.c.strike}" aria-pressed="${r.c.strike === mine}">${r.c.strike}</button></td><td class="num">${r.delta == null ? '-' : Math.abs(r.delta).toFixed(2)}</td><td class="num">${f2(r.premium)}</td>${put ? `<td class="num">${money0(r.cash)}</td><td class="num">${f2(r.price)} <small class="mu">${r.below.toFixed(1)}% below</small></td><td class="num">${p1(r.yield)}</td>` : `<td class="num">${p1(r.kept)}</td><td class="num">${p1(r.called)}</td><td class="num">${r.room.toFixed(1)}%</td>`}</tr>`).join('')}</table></div>
      <p class="mu small-print">${put ? 'Yearly figures repeat this one trade for a year, which nobody can promise. If the price falls far below the strike you still have to buy at the strike.' : 'Yearly figures repeat this one trade for a year, which nobody can promise. If the price rises above the strike, the gain above it goes to the buyer of the call.'}</p>`;
    $$('#inc [data-s]').forEach(b => (b.onclick = () => { const c = l.find(r => String(r.c.strike) === b.dataset.s).c; legs = legs.map(x => (C.isOpt(x) ? C.legOf(c, 'sell', x.qty) : x)); touched = false; income(near); all(); $(`#inc [data-s="${b.dataset.s}"]`)?.focus(); }));
  }
  // What the member holds decides whether a sold call is covered (O-09) and whether the cash is there (O-10).
  async function owned() { if (!legs.some(l => l.side === 'sell' && C.isOpt(l))) return; if (hold?.underlying !== und) { const u = und; hold = await H.api(`/optdesk/holding/${encodeURIComponent(u)}?account=alpaca`).catch(() => ({ underlying: u, shares: null })); if (!alive || u !== und) return; } const d = got.get(legs.find(C.isOpt)?.expiration); if (d) income(d); order(); }

  // ---------- legs ----------
  function drawLegs() {
    const opt = (l, sel) => l.map(([v, n]) => `<option value="${v}" ${String(v) === String(sel) ? 'selected' : ''}>${n}</option>`).join(''), cell = (n, h, c = '') => `<td class="${c}"><span class="oc-l">${n}</span>${h}</td>`;
    $('#legs').innerHTML = '<thead><tr><th scope="col">Side</th><th scope="col">Number</th><th scope="col">Type</th><th scope="col">Strike</th><th scope="col">Expiration</th><th scope="col">Price</th><th scope="col">IV %</th><th></th></tr></thead><tbody>' + (legs.map((l, i) => {
      const o = C.isOpt(l), ks = o ? stops(l.kind, l.expiration) : [], ds = dates.length && o ? [...new Set([...dates.map(e => e.date), l.expiration])].sort() : [];
      return `<tr data-i="${i}"${o ? '' : ' class="oc-st"'}>${cell('Side', `<select data-k="side" aria-label="Side">${opt([['buy', 'Buy'], ['sell', 'Sell']], l.side)}</select>`)}${cell('Number', `<input data-k="qty" type="number" min="1" inputmode="numeric" aria-label="Number" value="${l.qty}">`)}${cell('Type', `<select data-k="kind" aria-label="Type">${opt([['call', 'Call'], ['put', 'Put'], ['stock', 'Shares']], l.kind)}</select>`)}
        ${cell('Strike', !o ? '-' : ks.length ? `<select data-k="strike" aria-label="Strike">${opt([...new Set([...ks, l.strike])].sort((a, b) => a - b).map(k => [k, k]), l.strike)}</select>` : `<input data-k="strike" type="number" step="0.5" min="0" inputmode="decimal" aria-label="Strike" value="${l.strike ?? ''}">`)}
        ${cell('Expiration', !o ? '-' : ds.length ? `<select data-k="expiration" aria-label="Expiration">${opt(ds.map(d => [d, day(d + 'T12:00:00Z', true)]), l.expiration)}</select>` : `<input data-k="expiration" type="date" aria-label="Expiration" value="${l.expiration || ''}">`)}
        ${cell('Price', `<input data-k="premium" type="number" step="0.01" min="0" inputmode="decimal" aria-label="Price" value="${l.premium ?? 0}">`)}${cell('IV %', !o ? '-' : `<input data-k="iv" type="number" step="1" min="1" inputmode="decimal" aria-label="Implied volatility" value="${Math.round((l.iv || 0.3) * 100)}">`)}<td class="oc-x"><button type="button" class="small ghost" data-rm="${i}" aria-label="Remove leg ${i + 1}">✕</button></td></tr>`;
    }).join('') || '<tr><td colspan="8" class="mu">Pick a strategy above, or add legs by hand.</td></tr>') + '</tbody>';
    $$('#legs [data-k]').forEach(inp => (inp.onchange = async () => {
      const i = +inp.closest('tr').dataset.i, l = legs[i], k = inp.dataset.k; if (!l) return; const v = inp.value;
      if (k === 'iv') { l.iv = Math.max(1, +v || 30) / 100; } else if (k === 'premium') { l.premium = Math.max(0, +v || 0); l.hand = true; touched = false; } else if (k === 'qty') l.qty = Math.max(1, Math.round(+v || 1)); else if (k === 'side') l.side = v;
      else if (k === 'strike') { l.strike = +v; repick(l); } else if (k === 'expiration') { if (!v) return; l.expiration = v; if (dates.length && !got.has(v)) await load(v).then(take, () => {}); if (!alive) return; nearest(l); }
      else if (k === 'kind') { l.kind = v; if (v === 'stock') { legs[i] = { kind: 'stock', side: l.side, qty: 100, premium: spot, symbol: und }; } else { l.strike ||= Math.round(spot || 100); l.expiration ||= firstDate(); l.iv ||= 0.3; if (l.qty >= 100) l.qty = 1; nearest(l); } }
      if (k !== 'iv' && k !== 'premium') touched = false; all(); $(`#legs tr[data-i="${i}"] [data-k=${k}]`)?.focus();
    }));
    $$('[data-rm]').forEach(b => (b.onclick = () => { legs.splice(+b.dataset.rm, 1); touched = false; if (!legs.length) held = false; all(); }));
    $('#spot').value = spot ? +(+spot).toFixed(2) : '';
  }
  const nearest = l => { const s = stops(l.kind, l.expiration); if (s.length && !s.includes(l.strike)) l.strike = s.reduce((a, k) => (Math.abs(k - l.strike) < Math.abs(a - l.strike) ? k : a)); repick(l); };
  const firstDate = () => legs.find(C.isOpt)?.expiration || got.keys().next().value || new Date(Date.now() + 30 * C.DAY).toISOString().slice(0, 10);
  const add = kind => { held = false; touched = false; const l = { kind, side: 'buy', qty: 1, strike: Math.round(spot || 100), premium: 1, iv: 0.3, expiration: firstDate() }; nearest(l); if (legs.some(x => x.kind === kind && x.strike === l.strike && x.expiration === l.expiration)) { const s = stops(kind, l.expiration), k = s[s.indexOf(l.strike) + (kind === 'put' ? -1 : 1)]; if (k) { l.strike = k; repick(l); } } legs.push(l); all(); };

  // ---------- results ----------
  const now = () => { const t = Date.now(), fee = Math.max(0, val('fee') || 0), shift = val('iv') / 100, days = val('df'); return { t, fee, shift, at: t + days * C.DAY, price: spot * (1 + val('pc') / 100) }; };
  /** Everything below the legs. Called for each slider move and each step of a drag. */
  function calc() {
    const on = legs.length && spot > 0 && legs.every(l => !C.isOpt(l) || (l.strike > 0 && l.expiration)); $('#more').hidden = !on; $('#pcv').textContent = `${val('pc') > 0 ? '+' : ''}${val('pc')}%${spot > 0 ? ` (${f2(spot * (1 + val('pc') / 100))})` : ''}`; $('#dfv').textContent = val('df') ? `${val('df')} (${day(Date.now() + val('df') * C.DAY)})` : '0'; $('#ivv').textContent = `${val('iv') > 0 ? '+' : ''}${val('iv')} points`;
    if (!on) { drawn = null; $('#pstats').innerHTML = ''; $('#rg').innerHTML = `<p class="mu oc-none">${legs.length ? 'Enter the price of the stock now to see the graph.' : 'Pick a strategy or add a leg to see what it can make and lose.'}</p>`; delete $('#rg')._risk; $('#tbl').innerHTML = $('#rgNote').textContent = $('#pwhat').textContent = $('#warn').innerHTML = ''; return; }
    const n = now(), R = C.read(legs, spot, n), iv = C.ivOf(legs, spot, n.t), opt = legs.some(C.isOpt), rr = R.maxProfit !== 'unlimited' && R.maxLoss !== 'unlimited' && R.maxLoss < 0 ? R.maxProfit / -R.maxLoss : null, st = (k, v, s = '') => `<div class="stat"><span>${k}</span><b>${v}</b>${s ? `<small class="mu">${s}</small>` : ''}</div>`; drawn = R;
    $('#pstats').innerHTML = `${st(R.net >= 0 ? 'Credit received' : 'Cost', H.money(Math.abs(R.net)))}${st('Max profit', `<span class="pos">${usd(R.maxProfit)}</span>`, R.modeled ? 'estimate' : '')}${st('Max loss', `<span class="neg">${usd(R.maxLoss)}</span>`, R.modeled && R.maxLoss !== 'unlimited' ? 'estimate' : '')}${st('Break-even', R.breakevens.map(f2).join(' / ') || '-')}${opt ? st('Chance of profit', Math.round(R.probProfit) + '%', 'at expiration') : ''}${rr != null && rr > 0 ? st('Reward to risk', rr >= 1 ? `${rr.toFixed(1)} to 1` : `1 to ${(1 / rr).toFixed(1)}`) : ''}`;
    if (!table) risk($('#rg'), { legs, S: spot, t: n.t, at: n.at, shift: n.shift, fee: n.fee, be: R.breakevens, iv: opt ? iv : 0, price: n.price, stops: held ? null : stops, money: money0, onMove: moved });
    else tableView(n);
    $('#rgNote').textContent = opt ? `${table ? '' : 'Drag a strike under the graph, or focus it and use the arrow keys. '}${R.modeled ? 'With two expirations the graph ends on the first, and the later contract keeps an estimated value. ' : ''}Before expiration, values come from a standard pricing model.` : '';
    const d = C.pnlAt(legs, n.price, Math.min(n.at, R.end), n), e = C.pnlAt(legs, n.price, R.end, n); $('#pwhat').innerHTML = `At ${f2(n.price)}: <b class="${H.cls(d)}">${H.money(d)}</b> ${val('df') ? 'on that day' : 'today'}${opt ? `, <b class="${H.cls(e)}">${H.money(e)}</b> at expiration` : ''}.`;
    const g = C.totals(legs, n.price, Math.min(n.at, R.end), n.shift), w = C.greekWords(g); $('#gk').innerHTML = Object.keys(GREEK).map(k => st(GREEK[k], k === 'delta' || k === 'gamma' ? g[k].toFixed(k === 'gamma' ? 2 : 1) : H.money(g[k]), w[k])).join('');
    if (opt) { const T = R.days / 365, row = (n, v) => `<tr><th scope="row">${n}</th><td class="num"><b>${Math.round(v * 100)}%</b></td></tr>`; $('#ch').innerHTML = `<table class="slim nostack">${row('Makes money by expiration', R.probProfit / 100)}${R.breakevens.slice(0, 2).map(b => row(`Touches ${f2(b)}, a break-even`, C.probTouch(spot, b, T, iv))).join('')}${legs.filter(l => C.isOpt(l) && l.side === 'sell').slice(0, 2).map(l => row(`The sold ${l.strike} ${l.kind} ends in the money`, l.kind === 'call' ? C.probAbove(spot, l.strike, T, iv) : 1 - C.probAbove(spot, l.strike, T, iv))).join('')}</table>`; } else $('#ch').innerHTML = '';
    $('#warn').innerHTML = C.warnings(legs, spot, n).map(x => `<div class="banner ${x.level}"><b>${esc(x.title)}</b><p>${esc(x.text)}</p></div>`).join('');
  }
  function tableView(n) {
    const lo = Math.max(0.01, Math.min(...legs.filter(C.isOpt).map(l => l.strike), spot * 0.9) * 0.97), hi = Math.max(...legs.filter(C.isOpt).map(l => l.strike), spot * 1.1) * 1.03, G = C.grid(legs, spot, { ...n, lo, hi, cols: innerWidth < 600 ? 3 : 6 });
    $('#tbl').innerHTML = `<div class="tablewrap"><table class="slim nostack scen"><tr><th scope="col">Price</th>${G.when.map((w, i) => `<th class="num" scope="col">${i ? day(w) : 'Today'}</th>`).join('')}</tr>${G.rows.map(r => `<tr class="${r.now ? 'atmrow' : ''}"><th scope="row">${f2(r.p)}</th>${r.v.map(v => `<td class="num ${H.cls(v)}">${v > 0 ? '+' : ''}${money0(v)}</td>`).join('')}</tr>`).join('')}</table></div>`;
  }
  function moved(i, k, done) {
    const l = legs[i]; if (!l) return; if (l.strike !== k) { l.strike = k; repick(l); touched = false; }
    if (done) all(); else calc();
  }
  const dup = () => { const s = legs.filter(C.isOpt).map(l => l.kind + l.strike + l.expiration); return new Set(s).size !== s.length; };
  function chances() { const box = $('.oc-chance'), o = legs.find(C.isOpt); if (!o || !(spot > 0)) { box.innerHTML = ''; return; } chanceBox(box, H, { S: spot, iv: C.ivOf(legs, spot), days: C.daysTo(C.expirations(legs)[0]), at: drawn?.breakevens[0] }); }
  function sliders() { const e = C.endOf(legs), m = Math.max(1, Math.floor(e ? (e - Date.now()) / C.DAY : 60)), d = $('#df'); d.max = m; if (+d.value > m) d.value = m; }
  function all() { drawLegs(); sliders(); calc(); chances(); order(); }

  // ---------- the order ----------
  function order() {
    const box = $('#ordBox'), opt = legs.filter(C.isOpt), keepQty = +$('#of')?.elements.qty.value || 1, keepLimit = touched ? $('#of')?.elements.limit.value : null; if (!legs.length || !opt.length) { box.innerHTML = ''; return; }
    const say = t => { box.innerHTML = `<p class="mu small-print">${t}</p>`; }; if (held) return say('This is what you hold now. To trade it, use “My options” on the options desk, or pick a strategy to build a new order.');
    if (!opt.every(l => l.symbol)) return say('Legs built from the live chain can be sent as an order. Hand-entered legs are for what-if only.');
    if (dup()) return say('Two legs use the same contract. Change a strike or remove one before you send.'); if (opt.length > 4) return say('One order can hold up to 4 option legs.');
    const stock = legs.filter(l => !C.isOpt(l)).reduce((a, l) => a + (l.side === 'sell' ? -l.qty : l.qty), 0), need = C.uncovered(opt).calls * 100, free = hold?.shares != null ? Math.max(0, hold.shares - hold.sold * 100) : null, p = C.netPrice(legs), puts = C.uncovered(legs).puts, cash = puts ? opt.filter(l => l.kind === 'put' && l.side === 'sell').reduce((a, l) => a + l.strike * 100 * l.qty, 0) : 0;
    const short = q => stock > 0 && need && free != null && free < need * q;
    box.innerHTML = `<form class="row" id="of"><label>Times<input name="qty" type="number" min="1" max="1000" inputmode="numeric" value="${keepQty}"></label><label>Limit, net a share<input name="limit" type="number" step="0.01" value="${keepLimit ?? p.mid.toFixed(2)}"></label><button>Review ${opt.length === 1 ? 'order' : `${opt.length}-leg order`}</button></form>
      <p class="chips"><button type="button" class="chip" data-p="${p.mid}">Middle ${f2(Math.abs(p.mid))}</button><button type="button" class="chip" data-p="${p.now}">Likely to fill now ${f2(Math.abs(p.now))}</button></p>
      <p class="mu small-print" id="ofNote"></p><div class="err" role="alert"></div>`;
    const of = $('#of'), note = () => { const v = +of.elements.limit.value, n = +of.elements.qty.value || 1; $('#ofNote').innerHTML = `${v < 0 ? `You receive at least ${f2(-v)}` : `You pay at most ${f2(v)}`} a share, about ${H.money(Math.abs(v) * 100 * n)} in all. ${stock ? `The shares are not part of the order. ${free == null ? 'Make sure you own them first.' : short(n) ? `<b>You have ${free.toLocaleString('en-US')} free ${esc(und)} shares and this needs ${(need * n).toLocaleString('en-US')}. Buy the shares first.</b>` : `You have ${free.toLocaleString('en-US')} free ${esc(und)} shares.`}` : ''}${cash ? ` Cash to keep ready: ${H.money(cash * n)}${hold?.cash != null ? `; you have ${H.money(hold.cash)}` : ''}.` : ''}`; };
    of.oninput = e => { if (e.target.name === 'limit') touched = true; note(); }; $$('#ordBox [data-p]').forEach(b => (b.onclick = () => { of.elements.limit.value = (+b.dataset.p).toFixed(2); touched = true; note(); })); note();
    H.act(H.$('button', of), async () => {
      const n = Math.round(+of.elements.qty.value), v = +of.elements.limit.value; if (!(n >= 1 && n <= 1000)) throw new Error('Enter how many times, 1 to 1000.'); if (!Number.isFinite(v) || !v) throw new Error('Enter a limit price.'); if (opt.length === 1 && v > 0 !== (opt[0].side === 'buy')) throw new Error(opt[0].side === 'buy' ? 'A price you pay is above zero.' : 'A price you receive is below zero.'); if (short(n)) throw new Error('Buy the shares first. Without them the sold call has unlimited risk.');
      const better = opt.reduce((a, l) => a + (l.side === 'sell' ? -1 : 1) * l.qty * l.premium, 0) - v, R = C.read(legs, spot, now()); // the limit moves both ends of the result
      return send({ legs: opt, qty: n, limit: v, body: C.orderOf(opt, n, v), rows: [['Most you can lose', R.maxLoss === 'unlimited' ? 'No limit' : H.money(Math.abs(Math.min(0, (R.maxLoss + better * 100) * n)))], ['Most you can make', R.maxProfit === 'unlimited' ? 'No limit' : H.money(Math.max(0, (R.maxProfit + better * 100) * n))]], warn: C.warnings(legs, spot) });
    }, H.$('.err', box));
  }

  // ---------- wiring ----------
  $('#spot').onchange = e => { spot = Math.max(0, +e.target.value || 0); calc(); chances(); };
  $('#addLeg').onclick = () => add('call'); $('#addPut').onclick = () => add('put'); $('#addStock').onclick = () => { held = false; legs.push({ kind: 'stock', side: 'buy', qty: 100, premium: spot, symbol: und }); all(); }; $('#clear').onclick = () => { legs = []; held = false; strat = null; touched = false; $('#pname').textContent = 'Position'; groups(); settings(); all(); };
  ['pc', 'df', 'iv'].forEach(k => ($('#' + k).oninput = calc)); $('#fee').onchange = e => { const v = Math.min(20, Math.max(0, +e.target.value || 0)); e.target.value = v; try { localStorage.setItem(FEE, v); } catch { /* a private window */ } calc(); };
  $$('[data-v]').forEach(b => (b.onclick = () => { table = b.dataset.v === 'table'; $$('[data-v]').forEach(x => x.classList.toggle('on', x === b)); $('#rg').hidden = table; $('#tbl').hidden = !table; calc(); }));
  $('#exp').onchange = $('#far').onchange = () => { if (strat) make(); };
  $('#und').onchange = e => { const u = clean(e.target.value); if (!u || u === und) return; und = u; e.target.value = u; dates = []; got.clear(); hold = null; $('#exp').innerHTML = '<option value="">About a month out</option>'; $('#far').innerHTML = '<option value="">About a month later</option>'; $('#feed').innerHTML = ''; legs = []; spot = 0; all(); if (strat) make(); else chainFor('').then(d => { if (alive && !spot) { spot = d.spot || 0; drawLegs(); } }, x => { if (alive) err.textContent = x.message; }); };
  groups(); settings(); all();
  if (pos?.legs?.length) $('#pname').textContent = `${held ? 'Your position' : 'Position'}: ${und}`;
  // The chains of the legs brought along (or the default one), so strikes can be picked and dragged at once.
  (async () => {
    const want = C.expirations(legs); const first = await (want.length ? load(want[0]).then(take) : chainFor('')).catch(() => null); if (!alive || !first) return; for (const e of want.slice(1)) await load(e).then(take, () => {}); if (!alive) return;
    if (!legs.length) { if (!spot) { spot = first.spot || 0; $('#spot').value = spot ? +spot.toFixed(2) : ''; } return; }
    if (first.spot) spot = first.spot; for (const l of legs) { const c = C.isOpt(l) && got.get(l.expiration)?.by?.get(l.kind + l.strike); if (c) { l.symbol = c.symbol; l.bid = c.bid; l.ask = c.ask; l.delta = c.delta; if (c.iv) l.iv = c.iv; if (!held) l.premium = C.legOf(c, l.side).premium; } } all(); owned();
  })();
  // Prices of the legs, every 10 seconds while the page is looked at. What is being typed or dragged is left alone.
  tmr = setInterval(async () => {
    const list = legs.filter(l => l.symbol && C.isOpt(l)); if (!alive || document.hidden || !list.length || $('#rg')._risk?.hold) return; const u = und, r = await H.api('/optdesk/quotes?symbols=' + list.map(l => l.symbol).join(',')).catch(() => null); if (!r || !alive || u !== und || $('#rg')._risk?.hold) return;
    const m = new Map(r.quotes.map(c => [c.symbol, c])); if (r.spots?.[und] && document.activeElement !== $('#spot')) { spot = r.spots[und]; $('#spot').value = +spot.toFixed(2); }
    legs.forEach((l, i) => { const c = m.get(l.symbol); if (!c) return; l.bid = c.bid; l.ask = c.ask; if (c.iv) l.iv = c.iv; if (!held && !l.hand) { l.premium = C.legOf(c, l.side).premium; const inp = $(`#legs tr[data-i="${i}"] [data-k=premium]`); if (inp && inp !== document.activeElement) inp.value = l.premium; } }); calc(); if (!$('#ordBox')?.contains(document.activeElement) && !$('#ordBox .ok')?.textContent) order();
  }, 10000);
}
