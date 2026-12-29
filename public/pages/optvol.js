// Options desk → Analysis (PRO-08: O-02, O-04, O-05): calls against puts, open interest by strike and max pain,
// volatility by strike and by date, the expected move of each expiration, and implied against realized volatility.
import { freshBadge } from '../fresh.js';
import { lines, strikes } from '../optcharts.js';
import { putCall, smile, richCheap } from '../options-core.js';
import { ivStrip, stripOf } from './optchain.js';
const f2 = v => (v == null ? '-' : (+v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })), pc = v => (v == null ? '-' : (v * 100).toFixed(1) + '%'), n0 = v => (+v || 0).toLocaleString('en-US');
const day = (t, y) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(y ? { year: '2-digit' } : {}), timeZone: 'UTC' });

export async function analysisTab(out, und, q, H) {
  const esc = H.esc; let alive = true, exp = q.get('exp') || '', win = 30, by = 'openInterest', d = null, v = null; H.onLeave(() => { alive = false; });
  out.innerHTML = `<div class="card" id="oaPc"><h2>Calls against puts</h2><p class="mu">Loading…</p></div><div class="grid2 oa-two"><div class="card" id="oaSmile"><h2>Volatility by strike</h2><p class="mu">Loading…</p></div><div class="card" id="oaTerm"><h2>Volatility by expiration</h2><p class="mu">Loading…</p></div></div><div class="card" id="oaHv"><h2>Implied and realized volatility</h2><p class="mu">Loading…</p></div><div class="card" id="oaMove"><h2>Expected move</h2><p class="mu">Loading…</p></div>`;
  const $ = s => H.$(s, out), fail = (id, h, e, again) => { const b = $(id); b.innerHTML = `<h2>${h}</h2><p class="err">${esc(e.message)}</p><button type="button" class="ghost">Try again</button>`; H.$('button', b).onclick = again; };
  const part = async () => { try { d = await H.api(`/optdesk/part/${encodeURIComponent(und)}${exp ? '?expiration=' + exp : ''}`); if (!alive) return; exp = d.expiration || ''; if (!d.contracts.length) { $('#oaPc').innerHTML = '<h2>Calls against puts</h2><p class="mu">No option contracts found for this symbol.</p>'; $('#oaSmile').innerHTML = '<h2>Volatility by strike</h2><p class="mu">Nothing to show.</p>'; return; } calls(); smiles(); } catch (e) { if (alive) fail('#oaPc', 'Calls against puts', e, part); } };
  const vols = async () => { try { v = await H.api('/optdesk/volatility/' + encodeURIComponent(und)); if (alive) { term(); hv(); moves(); if (d) smiles(); } } catch (e) { if (!alive) return; fail('#oaHv', 'Implied and realized volatility', e, vols); $('#oaTerm').innerHTML = '<h2>Volatility by expiration</h2><p class="mu">Not available right now.</p>'; $('#oaMove').innerHTML = '<h2>Expected move</h2><p class="mu">Not available right now.</p>'; } };

  function calls() {
    const b = $('#oaPc'), r = putCall(d.contracts), L = d.levels, S = d.spot, x = r.volume.ratio ?? r.oi.ratio, row = (n, k) => `<tr><th scope="row">${n}</th><td class="num">${n0(r[k].calls)}</td><td class="num">${n0(r[k].puts)}</td><td class="num"><b>${r[k].ratio ?? '-'}</b></td></tr>`;
    const list = [...new Set(d.contracts.map(c => c.strike))].sort((a, c) => Math.abs(a - S) - Math.abs(c - S)).slice(0, 21).sort((a, c) => c - a), of = (k, t) => +d.contracts.find(c => c.strike === k && c.type === t)?.[by] || 0, near = list.reduce((a, k) => (Math.abs(k - S) < Math.abs(a - S) ? k : a), list[0]), marks = {};
    const mark = (k, w) => { if (k != null) marks[k] = marks[k] ? marks[k] + ', ' + w : w; }; mark(near, 'price now'); if (L?.enough) mark(L.maxPain, 'max pain');
    b.innerHTML = `<div class="oc-top"><h2>Calls against puts</h2>${freshBadge(d.feed)}</div><label class="inline">Expiration <select data-x>${d.expirations.map(e => `<option value="${e.date}" ${e.date === exp ? 'selected' : ''}>${e.date} (${e.dte} days)</option>`).join('')}</select></label>
      <div class="tablewrap"><table class="slim nostack"><tr><th></th><th class="num" scope="col">Calls</th><th class="num" scope="col">Puts</th><th class="num" scope="col">Put/call</th></tr>${row('Volume today', 'volume')}${row('Open interest', 'oi')}</table></div>
      <p>${x == null ? '' : x > 1.1 ? 'More puts than calls: more bets on a fall, or more protection being bought.' : x < 0.7 ? 'More calls than puts: more bets on a rise, or more calls sold on shares.' : 'Calls and puts are about even.'} ${L?.enough ? `Max pain is <b>${f2(L.maxPain)}</b>, the price at which option holders would collect the least. It is a number traders watch, not a target.` : ''}</p>
      <div class="seg"><button type="button" data-by="openInterest" class="${by === 'openInterest' ? 'on' : ''}">Open interest</button><button type="button" data-by="volume" class="${by === 'volume' ? 'on' : ''}">Volume</button></div><div class="oa-bars"></div>
      <p class="mu small-print">The 21 strikes nearest the price.${d.oiDate ? ` Open interest of ${esc(d.oiDate)}.` : ' Open interest is counted once a day.'} ${esc(d.feed.note)}</p>`;
    strikes(H.$('.oa-bars', b), { rows: list.map(k => ({ k, c: of(k, 'call'), p: of(k, 'put') })), marks, what: by === 'volume' ? 'Volume' : 'Open interest' });
    H.$('[data-x]', b).onchange = e => { exp = e.target.value; part(); }; H.$$('[data-by]', b).forEach(x => (x.onclick = () => { by = x.dataset.by; calls(); }));
  }
  function smiles() {
    const b = $('#oaSmile'), pts = smile(d.contracts, d.spot), low = pts.find(p => p.k >= d.spot * 0.9), up = [...pts].reverse().find(p => p.k <= d.spot * 1.1), sk = low && up ? (low.iv - up.iv) * 100 : null;
    b.innerHTML = `<h2>Volatility by strike</h2><p class="mu">Expires ${esc(exp)}. Puts below the price, calls above it.</p><div data-c></div><p>${sk == null ? '' : sk > 1 ? `Contracts 10% below the price carry ${sk.toFixed(1)} points more volatility than those 10% above: protection costs more, which is usual.` : sk < -1 ? `Contracts above the price carry ${(-sk).toFixed(1)} points more volatility than those below: buyers pay up for a rise.` : 'Volatility is about the same above and below the price.'}</p>`;
    lines(H.$('[data-c]', b), { series: [{ name: 'Implied volatility', cls: 's1', pts: pts.map(p => [p.k, p.iv]), dots: pts.length < 25 }], marks: [{ x: d.spot, label: 'price' }], fx: x => (+x.toFixed(2)).toString(), fy: x => Math.round(x * 100) + '%', label: 'Implied volatility by strike' });
  }
  function term() {
    const b = $('#oaTerm'), t = v.term, a = t.find(x => x.days >= 5), z = t.at(-1);
    b.innerHTML = `<h2>Volatility by expiration</h2><p class="mu">At the strike nearest the price.</p><div data-c></div><p>${a && z && a !== z ? (a.iv > z.iv * 1.05 ? 'Near dates are priced for more movement than later ones. That often means an event is close, such as earnings.' : z.iv > a.iv * 1.05 ? 'Later dates are priced for more movement than near ones, which is usual in a calm market.' : 'About the same for every date.') : ''}</p>`;
    lines(H.$('[data-c]', b), { series: [{ name: 'Implied volatility', cls: 's1', pts: t.map(x => [x.days, x.iv]), dots: true }], fx: x => Math.round(x) + 'd', fy: x => Math.round(x * 100) + '%', label: 'Implied volatility by days to expiration' });
  }
  function hv() {
    const b = $('#oaHv'), h = v.hv[win], T = v.days.map(x => Date.parse(x)), last = h.at(-1), r = richCheap(v.now.iv, last), some = v.ivDays.filter(x => x != null).length;
    b.innerHTML = `<div class="oc-top"><h2>Implied and realized volatility</h2>${freshBadge('close')}</div>${ivStrip(stripOf(v))}<div class="oc-set"><span class="mu">Realized over</span><div class="seg">${[10, 20, 30, 60].map(n => `<button type="button" data-w="${n}" class="${n === win ? 'on' : ''}">${n} days</button>`).join('')}</div></div><div data-c></div>
      <p>${r ? `Options look <b>${r.word}</b>: implied volatility is ${pc(v.now.iv)}, ${r.x} times the ${pc(last)} the stock really moved over ${win} trading days. ${esc(r.text)}` : 'There is not enough price history to compare yet.'}</p>
      <p class="mu small-print">Realized is worked out from daily closes, as a yearly figure. ${some < 60 ? `Implied is drawn for the ${some} days Brightolio has recorded for this symbol, and grows every trading day.` : ''}</p>`;
    if (last == null && some < 2) { H.$('[data-c]', b).innerHTML = ''; H.$$('[data-w]', b).forEach(x => (x.onclick = () => { win = +x.dataset.w; hv(); })); return; }
    const iv = v.ivDays.map((x, i) => [T[i], x]); if (v.now.iv) iv[iv.length - 1] = [T.at(-1), v.now.iv];
    lines(H.$('[data-c]', b), { series: [{ name: `Realized, ${win} days`, cls: 's2', pts: h.map((x, i) => [T[i], x]) }, { name: 'Implied, 30 days', cls: 's1', pts: iv, dots: some < 30 }], fx: x => day(x, true), fy: x => Math.round(x * 100) + '%', dates: true, h: 240, label: 'Realized and implied volatility over the last year' });
    H.$$('[data-w]', b).forEach(x => (x.onclick = () => { win = +x.dataset.w; hv(); }));
  }
  function moves() {
    $('#oaMove').innerHTML = `<h2>Expected move</h2><p class="mu">How far the options market expects the price to go by each date. About two times in three it ends inside this range.</p><div class="tablewrap"><table class="slim nostack oa-mv"><tr><th scope="col">Expires</th><th class="num" scope="col">IV</th><th class="num" scope="col">Move</th><th class="num" scope="col">Range</th></tr>${v.term.slice(0, 14).map(x => `<tr><td>${esc(x.date)} <small class="mu">${Math.round(x.days)}d</small></td><td class="num">${pc(x.iv)}</td><td class="num">±${f2(x.move)} <small class="mu">${x.movePct}%</small></td><td class="num">${f2(v.spot - x.move)} – ${f2(v.spot + x.move)}</td></tr>`).join('')}</table></div>`;
  }
  await Promise.all([part(), vols()]);
}
