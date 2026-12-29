// The economic, earnings and dividend calendars (PRO-10, M-03 to M-05): tabs of #/calendar next to the month (public/pages/trading.js).
// src/market/econ.js and src/market/mydates.js.
import * as C from '../events-core.js';
import { nyParts, addDays, sessionOf, fmtMin, holidayName, PRE_MIN, AFTER_END_MIN } from '../market-calendar.js';

let H, esc;
export const TABS = [['', 'Month'], ['economic', 'Economic'], ['earnings', 'Earnings'], ['dividends', 'Dividends']];
export const tabBar = on => `<nav class="chips cal-tabs" aria-label="Calendars">${TABS.map(([k, v]) => `<a href="#/calendar${k ? '?tab=' + k : ''}" class="chip${k === on ? ' on' : ''}"${k === on ? ' aria-current="page"' : ''}>${v}</a>`).join('')}</nav>`;
const noon = d => new Date(d + 'T12:00:00Z'), dayName = (d, o = { weekday: 'long', month: 'long', day: 'numeric' }) => noon(d).toLocaleDateString('en-US', { ...o, timeZone: 'UTC' }), short = d => (d ? dayName(d, { month: 'short', day: 'numeric' }) : '-');
const near = (d, t = nyParts().day) => (d === t ? 'Today, ' : d === addDays(t, 1) ? 'Tomorrow, ' : ''), nyTime = at => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
const sameZone = () => new Date().toLocaleString('en-US', { timeZoneName: 'short' }) === new Date().toLocaleString('en-US', { timeZone: 'America/New_York', timeZoneName: 'short' });
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* a private window */ } };
const skel = '<div class="skel" role="status" aria-label="Loading"><div class="box"></div><div class="box"></div></div>';

export async function draw(h, view, tab) { H = h; esc = h.esc; await ({ economic, earnings, dividends }[tab] || economic)(view); }
const head = (tab, text) => `<div class="pagehead"><div><h1>Calendar & events</h1><p class="mu" style="margin:4px 0 0">${text}</p></div></div>${tabBar(tab)}`;

// ---------- economic releases ----------
const dots = n => `<span class="imp i${n}"><i aria-hidden="true"></i><i aria-hidden="true"></i><i aria-hidden="true"></i><span>${C.LEVELS[n]}</span></span>`;
/** The trading day from 4 AM to 8 PM New York time, with the day's releases and the time now on it. */
function timeline(day, events) {
  const s = sessionOf(day), x = m => Math.max(0, Math.min(100, ((m - PRE_MIN) / (AFTER_END_MIN - PRE_MIN)) * 100)), now = nyParts(), l = events.filter(e => e.day === day && e.timed && nyParts(e.at).day === day).map(e => ({ ...e, m: nyParts(e.at).minutes }));
  const groups = []; for (const e of l) { const g = groups.find(y => y.m === e.m); g ? g.l.push(e) : groups.push({ m: e.m, l: [e] }); }
  return `<div class="tl" role="img" aria-label="${esc(`${dayName(day)}: ${s ? `the market is open from ${fmtMin(s.open)} to ${fmtMin(s.close)}` : `the market is closed${holidayName(day) ? ` for ${holidayName(day)}` : ''}`}. ${groups.map(g => `${fmtMin(g.m)} ${g.l.map(e => e.name).join(' and ')}`).join(', ') || 'No timed releases'}.`)}"><div class="tl-b">${s ? `<span class="tl-o" style="left:${x(s.open)}%;width:${x(s.close) - x(s.open)}%"><b>Market open</b></span>` : `<span class="tl-c">${esc(holidayName(day) ? `Closed: ${holidayName(day)}` : 'Market closed')}</span>`}${groups.filter(g => g.m >= PRE_MIN).map(g => `<span class="tl-e i${Math.max(...g.l.map(e => e.imp))}" style="left:${x(g.m)}%" title="${esc(`${fmtMin(g.m)}: ${g.l.map(e => e.name).join(', ')}`)}"></span>`).join('')}${now.day === day && now.minutes >= PRE_MIN && now.minutes <= AFTER_END_MIN ? `<span class="tl-n" style="left:${x(now.minutes)}%"><b>Now</b></span>` : ''}</div>
    <div class="tl-t" aria-hidden="true">${[[240, '4 AM'], [570, '9:30'], [720, 'Noon'], [960, '4 PM'], [1200, '8 PM']].map(([m, t]) => `<span style="left:${x(m)}%">${t}</span>`).join('')}</div></div>`;
}
const fig = (f, v) => C.showFigure(v, f.unit, f.digits) ?? '-';
function econRow(e) {
  const fs = e.figures.length ? e.figures : [{ label: '', actual: null, prior: null, unit: '', digits: 0, priorFor: '' }], here = sameZone() ? '' : new Date(e.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `<li class="ec"><details><summary><span class="ec-t">${e.timed ? esc(nyTime(e.at)) : 'No set time'}${e.timed && here ? `<small>${esc(here)} here</small>` : ''}</span><span class="ec-n"><b>${esc(e.name)}</b><small>${esc([C.COUNTRIES[e.c], e.ref].filter(Boolean).join(', '))}</small></span>${dots(e.imp)}
    <span class="ec-f"><span><small>Before</small>${fig(fs[0], fs[0].prior)}</span><span><small>Forecast</small>${e.forecast ? esc(`${e.forecast.value}${e.forecast.unit}`) : '-'}</span><span class="${e.past ? 'done' : ''}"><small>Result</small>${e.past ? fig(fs[0], fs[0].actual) : 'Not out yet'}</span></span></summary>
    <div class="ec-b"><p>${esc(e.about)}</p>${e.figures.length ? `<table class="slim nostack"><thead><tr><th>Figure</th><th class="num">Before</th><th class="num">Result</th></tr></thead><tbody>${e.figures.map(f => `<tr><td>${esc(f.label)}</td><td class="num">${fig(f, f.prior)}${f.priorFor ? `<br><small class="mu">${esc(f.priorFor)}</small>` : ''}</td><td class="num">${e.past ? fig(f, f.actual) : '-'}</td></tr>`).join('')}</tbody></table>` : ''}
      <p class="mu small-print">${esc(e.by)}. ${e.id === 'claims' ? 'Published every Thursday, a day earlier when Thursday is a holiday.' : e.official ? 'The date is from the official calendar.' : 'The date is from our own list; the agency can still move it.'}${e.past && e.figures.length ? ' Figures are the latest revised ones, so they can differ a little from the first report.' : ''}</p></div></details></li>`;
}
async function economic(view) {
  const today = nyParts().day; let from = today, f = { countries: [], min: 1, ...load('qp_econ', {}) }, data = null, gen = 0;
  view.innerHTML = `${head('economic', 'Jobs, inflation, growth and interest rate decisions: the reports that move the whole market.')}
    <div class="card"><div class="ec-bar"><div class="row"><button type="button" class="ghost small" data-wk="-14" aria-label="Two weeks earlier">‹</button><b id="ecR"></b><button type="button" class="ghost small" data-wk="14" aria-label="Two weeks later">›</button><button type="button" class="ghost small" data-wk="0">Today</button></div>
      <label>Importance<select id="ecI"><option value="1">All</option><option value="2">Medium and high</option><option value="3">High only</option></select></label><div class="nf-k" role="group" aria-label="Countries">${Object.entries(C.COUNTRIES).map(([k, v]) => `<label class="chk"><input type="checkbox" value="${k}"> ${v}</label>`).join('')}</div></div><div id="ecL">${skel}</div></div>`;
  const $ = s => H.$(s, view), put = () => {
    const l = C.econFilter(data.events, f), days = [...new Set([...l.map(e => e.day), ...data.days.map(d => d.day)])].sort(), show = from <= today && today <= data.to ? today : days[0];
    $('#ecL').innerHTML = `${show ? `<h3>${near(show)}${esc(dayName(show))}</h3>${timeline(show, l)}` : ''}${days.map(d => `<h3 class="ec-d">${near(d)}${esc(dayName(d))}</h3>${data.days.filter(x => x.day === d).map(x => `<p class="ec-h">US market closed: ${esc(x.name)}</p>`).join('')}${l.some(e => e.day === d) ? `<ul class="ec-l">${l.filter(e => e.day === d).map(econRow).join('')}</ul>` : ''}`).join('') || '<div class="empty"><b>Nothing in these two weeks.</b> <span class="mu">Try another importance or country.</span></div>'}
      <p class="mu small-print">Times are New York time${sameZone() ? '' : ', with your local time below'}. ${data.hasFigures ? 'Figures: Federal Reserve Bank of St. Louis (FRED).' : 'The figures can\'t be read right now; the dates still apply.'} ${data.hasForecasts ? 'Forecasts: Finnhub.' : 'There is no free source for forecasts, so that column stays empty.'}${data.official ? '' : ' The official calendars can\'t be read right now, so some releases may be missing.'}</p>`;
  };
  const get = async () => { const my = ++gen; $('#ecR').textContent = `${short(from)} to ${short(addDays(from, 13))}`; try { const d = await H.api(`/events/economic?from=${from}&days=14`); if (my !== gen || !$('#ecL')) return; data = d; put(); } catch (e) { if (my === gen && $('#ecL')) $('#ecL').innerHTML = `<p class="err">${esc(e.message)}</p>`; } };
  $('#ecI').value = String(f.min); const boxes = H.$$('.nf-k input', view); boxes.forEach(b => (b.checked = !f.countries.length || f.countries.includes(b.value)));
  const change = () => { const on = boxes.filter(b => b.checked).map(b => b.value); f = { min: +$('#ecI').value, countries: on.length === boxes.length ? [] : on }; keep('qp_econ', f); if (data) put(); }; $('#ecI').onchange = change;
  boxes.forEach(b => (b.onchange = () => { if (!boxes.some(x => x.checked)) b.checked = true; change(); })); H.$$('[data-wk]', view).forEach(b => (b.onclick = () => { from = +b.dataset.wk ? addDays(from, +b.dataset.wk) : today; get(); }));
  // A release that came out while the page is open: its result shows a few minutes later.
  const t = setInterval(() => { if (!document.hidden && data?.events.some(e => e.at < Date.now() && Date.now() - e.at < 2 * 3600e3 && e.figures.some(x => x.actual == null))) get(); }, 10 * 60e3); H.onLeave(() => clearInterval(t)); await get();
}

// ---------- whose dates ----------
const SCOPES = [['mine', 'My holdings and watchlists'], ['held', 'My holdings'], ['lists', 'My watchlists'], ['big', 'Large companies']];
async function scoped(view, key, opts, get) {
  const sel = H.$('#calScope', view), lists = (await H.api('/watchlists').catch(() => [])).filter(l => l.own); let gen = 0;
  sel.innerHTML = [...SCOPES.slice(0, 3), ...(lists.length > 1 ? lists.map(l => ['list:' + l.id, l.name]) : []), ...SCOPES.slice(3)].map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join(''); sel.value = load(key, 'mine'); if (!sel.value) sel.value = 'mine';
  const run = async () => { const my = ++gen, el = H.$('#calL', view); el.innerHTML = skel; try { const d = await H.api(`/events/${opts}?scope=${encodeURIComponent(sel.value)}`); if (my === gen && el.isConnected) get(d, el); } catch (e) { if (my === gen) el.innerHTML = `<p class="err">${esc(e.message)}</p>`; } };
  sel.onchange = () => { keep(key, sel.value); run(); }; await run();
}
const remind = (kind, text) => `<div class="card" id="calRem"><h2>Reminder the day before</h2><label class="chk"><input type="checkbox" data-r="${kind}"> ${text}</label><label class="chk"><input type="checkbox" data-r="lists"> Also for my watchlists, not only what I hold</label><p class="mu small-print">Sent after 3 PM New York time on the last trading day before, the way your other alerts come. Only for announced dates, never for estimated ones.</p><div class="err" role="alert"></div></div>`;
async function wireRemind(view) {
  const el = H.$('#calRem', view); let v = await H.api('/events/reminders').catch(() => null); if (!v) { el.remove(); return; } const boxes = H.$$('[data-r]', el), put = () => boxes.forEach(b => (b.checked = v[b.dataset.r])); put();
  boxes.forEach(b => (b.onchange = async () => { H.$('.err', el).textContent = ''; try { v = await H.api('/events/reminders', { method: 'PUT', body: { ...v, [b.dataset.r]: b.checked } }); } catch (e) { H.$('.err', el).textContent = e.message; } put(); }));
}
const scopeBar = '<div class="ec-bar"><label>Show<select id="calScope"></select></label></div><div id="calL"></div>';

// ---------- earnings ----------
async function earnings(view) {
  view.innerHTML = `${head('earnings', 'When the companies you follow report results. Tap one for its past reports.')}<div class="card">${scopeBar}</div>${remind('earnings', 'Tell me before a company I hold reports')}`; wireRemind(view);
  await scoped(view, 'qp_earnscope', 'earnings', (d, el) => {
    const days = [...new Set(d.rows.map(r => r.date))];
    el.innerHTML = `${days.map(x => `<h3 class="ec-d">${near(x)}${esc(dayName(x))}</h3><ul class="ec-l">${d.rows.filter(r => r.date === x).map(r => `<li class="ec er"><details data-sym="${esc(r.symbol)}"><summary><span class="ec-n"><b data-no-tr>${esc(r.symbol)}</b><small>${r.estimated ? 'Estimated date' : r.when ? esc(r.when.replace(/^./, c => c.toUpperCase())) : 'Time not announced'}</small></span>${r.held ? '<span class="pill ok">You hold it</span>' : ''}${r.estimated ? '<span class="pill">Estimate</span>' : ''}${r.eps == null ? '' : `<span class="ec-f"><span><small>Expected per share</small>${H.money(r.eps)}</span></span>`}</summary><div class="ec-b"></div></details></li>`).join('')}</ul>`).join('') || `<div class="empty"><b>No report dates found.</b> <span class="mu">${d.symbols ? 'None of these companies has a date in the next three months.' : 'Add symbols to a watchlist first.'}</span> <a href="#/watchlists">Watchlists</a></div>`}
      <p class="mu small-print">${d.calendar ? 'Announced dates and expected earnings: Finnhub.' : 'Announced dates and expected earnings are not available right now.'} An estimated date is worked out from the company's last reports to the SEC and can be off by a week or more.${d.skipped ? ` ${d.skipped} more symbols were not checked; pick one list to see them.` : ''}</p>`;
    H.$$('details[data-sym]', el).forEach(x => (x.ontoggle = async () => {
      const b = H.$('.ec-b', x), s = x.dataset.sym; if (!x.open || b.dataset.done) return; b.dataset.done = '1'; b.innerHTML = skel;
      try {
        const r = await H.api('/events/earnings/' + encodeURIComponent(s)), max = Math.max(1, ...r.moves.map(m => Math.abs(m.move || 0)));
        b.innerHTML = `${r.usual ? `<p>After its last reports the price moved ${H.pct(r.usual, 1).replace('+', '')} on average, up or down.</p>` : ''}${r.history.length ? `<h4>Expected and reported</h4><table class="slim nostack"><thead><tr><th>Quarter</th><th class="num">Expected</th><th class="num">Reported</th><th class="num">Difference</th></tr></thead><tbody>${r.history.map(q => `<tr><td>Q${esc(q.quarter)} ${esc(q.year)}</td><td class="num">${q.estimate == null ? '-' : H.money(q.estimate)}</td><td class="num">${H.money(q.eps)}</td><td class="num ${H.cls(q.surprisePct)}">${q.surprisePct == null ? '-' : H.pct(q.surprisePct, 1)}</td></tr>`).join('')}</tbody></table>` : ''}
          ${r.moves.length ? `<h4>Price after each report</h4><ul class="er-m">${r.moves.map(m => `<li><span>${esc(short(m.date))} ${esc(m.date.slice(0, 4))}</span><span class="er-b" aria-hidden="true"><i class="${m.move >= 0 ? 'up' : 'dn'}" style="width:${Math.abs(m.move || 0) / max * 50}%"></i></span><span class="num ${H.cls(m.move)}">${m.move == null ? '-' : H.pct(m.move, 1)}</span></li>`).join('')}</ul><p class="mu small-print">From the close before the report to the close the day after. Past moves say nothing about the next one.</p>` : r.history.length ? '' : '<p class="mu">There are no past reports to show for this symbol.</p>'}
          <p class="nf-l"><a href="#/analyze?symbol=${encodeURIComponent(s)}">Company page</a><a href="#/chart?symbol=${encodeURIComponent(s)}">Chart</a><a href="#/news?symbol=${encodeURIComponent(s)}">News</a></p>`;
      } catch (e) { delete b.dataset.done; b.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
    }));
  });
}

// ---------- dividends ----------
async function dividends(view) {
  view.innerHTML = `${head('dividends', 'Announced dividends of what you hold and follow. Own the shares before the ex-dividend day to get one.')}<div class="card">${scopeBar}</div>${remind('dividends', 'Tell me before an ex-dividend day of something I hold')}`; wireRemind(view);
  await scoped(view, 'qp_divscope', 'dividends', (d, el) => {
    const mine = d.rows.filter(r => r.cash != null && !r.foreign), sum = mine.reduce((a, r) => a + r.cash, 0), money = v => H.money(v), rate = v => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
    el.innerHTML = `${mine.length ? `<div class="stats"><div class="stat"><span>Announced for your shares</span><b>${money(sum)}</b></div><div class="stat"><span>Payments</span><b>${mine.length}</b></div></div>` : ''}${d.rows.length ? `<div class="tablewrap" tabindex="0" role="region" aria-label="Dividends"><table class="slim"><thead><tr><th>Symbol</th><th>Ex-dividend</th><th>Record</th><th>Paid</th><th class="num">Per share</th><th class="num">Yearly yield</th><th class="num">For your shares</th></tr></thead><tbody>${d.rows.map(r => `<tr><td><a href="#/analyze?symbol=${encodeURIComponent(r.symbol)}" data-no-tr>${esc(r.symbol)}</a>${r.special ? ' <span class="pill">Special</span>' : ''}</td><td>${near(r.ex, d.day)}${esc(short(r.ex))}${r.late ? '<br><small class="mu">Too late to buy for it</small>' : ''}</td><td>${esc(short(r.record))}</td><td>${esc(short(r.pay))}</td><td class="num">${rate(r.rate)}</td><td class="num">${r.yieldPct == null ? '-' : r.yieldPct.toFixed(2) + '%'}</td><td class="num">${r.cash == null ? '-' : money(r.cash)}</td></tr>`).join('')}</tbody></table></div>` : `<div class="empty"><b>${d.available ? 'No dividends announced.' : 'Dividends can\'t be read right now.'}</b> <span class="mu">${d.available ? 'Nothing for these symbols in the next three months yet.' : 'Try again in a minute.'}</span></div>`}
      <p class="mu small-print">"For your shares" uses the shares you hold now, practice account included, before tax. The yield is the last 12 months of regular dividends against the price. Companies can change or cancel a dividend.</p>`;
  });
}
