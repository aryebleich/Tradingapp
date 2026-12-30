// Panels from a sentence (TREND-05, src/market/panels.js), on the Scanner and the Active trading desk.
const EXAMPLES = ['Stocks up over 3% on twice their usual volume', 'Nasdaq stocks within 2% of their 52-week high', 'Dow stocks below their 200-day average with RSI under 35', 'My watchlist down today'];
export const HEAD = { price: 'Price', change: 'Today', change1w: 'Week', change1m: 'Month', change3m: '3 months', relVol: 'Volume', dollars: 'Traded a day', offHigh: 'From high', sma20: '20-day', sma50: '50-day', sma200: '200-day', rsi: 'RSI' };
const SRC = { alpaca: 'Alpaca', yahoo: 'Yahoo', stooq: 'Stooq', synthetic: 'sample prices, not real' };
/** One figure of a panel as text (the Workspace shows it too). */
export const figure = (f, v, money) => (v == null ? '-' : f === 'price' ? money(v) : f === 'dollars' ? `$${v >= 1000 ? (v / 1000).toFixed(1) + 'B' : Math.round(v) + 'M'}` : f === 'relVol' ? v.toFixed(1) + '×' : f === 'rsi' ? v.toFixed(0) : `${v > 0 ? '+' : ''}${v.toFixed(2)}%`);
export async function panelsCard(el, H) {
  const esc = H.esc, sign = v => `<span class="${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}">${v > 0 ? '+' : ''}${v.toFixed(2)}%</span>`;
  const cell = (f, v) => (v == null || ['price', 'dollars', 'relVol', 'rsi'].includes(f) ? figure(f, v, H.money) : sign(v));
  const rule = d => `<p class="pn-rule"><b>${esc(d.list)}</b>${d.rule.map(x => ` · ${esc(x)}`).join('')}</p>`;
  const how = d => `<details><summary>How each figure is worked out</summary><ul class="plain small-print">${d.how.map(h => `<li><b>${esc(h.name)}:</b> ${esc(h.calc)}</li>`).join('')}<li>${esc(d.sort)}</li></ul></details>`;
  const list = r => `${r.instead ? `<p class="banner">${esc(r.instead)}</p>` : ''}${r.rows.length ? `<div class="tablewrap"><table class="slim nostack pn-t"><tr><th>Symbol</th>${r.cols.map(c => `<th class="num">${HEAD[c]}</th>`).join('')}</tr>${r.rows.map(x => `<tr><td><a href="#/stock/${encodeURIComponent(x.symbol)}" data-no-tr><b>${esc(x.symbol)}</b></a></td>${r.cols.map(c => `<td class="num">${cell(c, x.at[c])}</td>`).join('')}</tr>`).join('')}</table></div>` : '<p class="mu">Nothing meets this rule right now.</p>'}
    <p class="mu small-print">${r.matches} of ${r.looked} match${r.matches > r.rows.length ? `, the first ${r.rows.length} shown` : ''}${r.noData ? `; ${r.noData} without enough data` : ''}. ${r.late ? 'Prices are not answering; these are' : 'Prices'} from ${new Date(r.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${r.source ? ` (${esc(SRC[r.source] || r.source)}, daily bars)` : ''}.</p>${r.risk ? `<p class="small-print warn-t">${esc(r.risk)}</p>` : ''}`;
  // TREND-07: the last year of a rule. The bar is the middle 8 in 10 results; the mark in it is the middle one.
  const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), p2 = v => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`, s1 = v => `<span class="${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}">${p2(v)}</span>`;
  const back = r => {
    const bar = (name, s, m) => { const x = v => 50 + v / m * 50; return `<div class="pn-bk"><span>${name}</span>${s ? `<span class="pn-bar" role="img" aria-label="${name}: 8 in 10 results between ${p2(s.low)} and ${p2(s.high)}, the middle one ${p2(s.mid)}"><i style="left:${x(s.low)}%;width:${x(s.high) - x(s.low)}%"></i><b style="left:${x(s.mid)}%"></b></span><span class="num">${p2(s.low)} to ${p2(s.high)}</span>` : '<span class="mu">No results yet</span>'}</div>`; };
    return `${r.instead ? `<p class="banner">${esc(r.instead)}</p>` : ''}${/synthetic/.test(r.source) ? '<p class="banner">These are sample prices, not real ones.</p>' : ''}
      <p>${r.met ? `Stocks on this list met the rule <b>${r.met.toLocaleString()} times on ${r.onDays} of ${r.days} trading days</b>, from ${day(r.from)} to ${day(r.to)}.` : r.days ? `No stock on this list met the rule in ${r.days} trading days.` : 'There is not enough price history for this rule.'}</p>
      ${r.met && r.few ? `<p class="banner">It was met on only ${r.onDays} different days. That is too few to learn much from.</p>` : ''}
      ${r.met ? r.ahead.map(a => { const m = Math.max(0.01, ...[a.rule, a.every].filter(Boolean).flatMap(s => [Math.abs(s.low), Math.abs(s.high)])); return `<div class="pn-ah"><b>The next ${a.h === 1 ? 'trading day' : `${a.h} trading days`}</b>${bar('After the rule', a.rule, m)}${bar('All days', a.every, m)}</div>`; }).join('') + `<p class="mu small-print">Each bar holds 8 in 10 results. The line in the middle of the chart is no change, and the mark is the middle result.</p>
      <div class="tablewrap"><table class="slim nostack pn-t pn-bt"><tr><th>Days</th><th class="num">Middle</th><th class="num">Average</th><th class="num">Rose</th><th class="num">Worst</th><th class="num">Best</th></tr>${r.ahead.flatMap(a => [['rule', a.rule], ['all', a.every]].map(([n, s]) => `<tr><td>${a.h}, ${n}</td>${s ? `<td class="num">${s1(s.mid)}</td><td class="num">${s1(s.avg)}</td><td class="num">${s.up}%</td><td class="num">${s1(s.worst)}</td><td class="num">${s1(s.best)}</td>` : '<td colspan="5" class="mu">No results yet</td>'}</tr>`)).join('')}</table></div>
      <details><summary>Each stock</summary><div class="tablewrap"><table class="slim nostack pn-t"><tr><th>Symbol</th><th class="num">Days met</th><th class="num">Last time</th></tr>${r.per.map(x => `<tr><td><a href="#/stock/${encodeURIComponent(x.symbol)}" data-no-tr><b>${esc(x.symbol)}</b></a></td><td class="num">${x.met} of ${x.of}</td><td class="num">${x.last ? day(x.last) : '-'}</td></tr>`).join('')}</table></div></details>` : ''}
      <ul class="plain small-print mu">${r.limits.map(x => `<li>${esc(x)}</li>`).join('')}</ul>${r.noData ? `<p class="mu small-print">${r.noData} without enough data left out.</p>` : ''}${r.risk ? `<p class="small-print warn-t">${esc(r.risk)}</p>` : ''}`;
  };
  el.innerHTML = `<h2>My panels</h2><p class="mu">Describe a list in your own words and keep it here. Every panel shows its exact rule.</p>
    <form class="row pn-ask"><label class="grow">What do you want to see?<input name="text" maxlength="300" required placeholder="${EXAMPLES[0]}"></label><button>Make the panel</button></form><p class="err" role="alert"></p>
    <div class="chips pn-ex">${EXAMPLES.map(x => `<button type="button" class="chip">${x}</button>`).join('')}</div><div data-try aria-live="polite"></div><div class="pn-grid" data-list></div>
    <p class="mu small-print">A panel lists stocks that meet a rule. It is not a recommendation and never places an order. Alerts come in the app and as a push notification, checked every 5 minutes while the US market is open, and name a stock once a day for each panel.</p>`;
  const f = el.querySelector('form'), box = el.querySelector('[data-list]'), tryBox = el.querySelector('[data-try]'); f.onsubmit = e => e.preventDefault();
  let panels = [];
  const fill = async id => {
    const b = box.querySelector(`[data-panel="${id}"] [data-body]`); if (!b) return;
    try { const d = await H.api(`/scanners/panels/${id}/list`); if (b.isConnected) b.innerHTML = list(d.result); } catch (e) { if (b.isConnected) b.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
  };
  const draw = () => {
    box.innerHTML = panels.map((p, i) => `<section class="pn" data-panel="${p.id}" aria-label="${esc(p.name)}"><div class="pn-head"><h3 data-no-tr>${esc(p.name)}</h3><span class="pn-act"><button type="button" class="small ghost" data-mv="-1" aria-label="Move up" ${i ? '' : 'disabled'}>↑</button><button type="button" class="small ghost" data-mv="1" aria-label="Move down" ${i < panels.length - 1 ? '' : 'disabled'}>↓</button><button type="button" class="small ghost" data-ren>Rename</button><button type="button" class="small ghost" data-del>Remove</button></span></div>${rule(p)}<label class="check"><input type="checkbox" data-al ${p.alert ? 'checked' : ''}> Tell me when a stock enters</label><div data-body><p class="mu">Loading…</p></div><button type="button" class="small ghost" data-look aria-expanded="false">Look back a year</button><div class="pn-look" data-back aria-live="polite" hidden></div>${how(p)}<p class="err" role="alert"></p></section>`).join('');
    for (const s of box.querySelectorAll('[data-panel]')) {
      const id = s.dataset.panel, p = panels.find(x => x.id === id), err = s.querySelector('.err'), go = async fn => { err.textContent = ''; try { await fn(); } catch (e) { err.textContent = e.message; } };
      s.querySelectorAll('[data-mv]').forEach(b => (b.onclick = () => go(async () => { panels = (await H.api('/scanners/panels/' + id, { method: 'PATCH', body: { move: +b.dataset.mv } })).panels; draw(); })));
      s.querySelector('[data-ren]').onclick = () => { const h = s.querySelector('h3'), w = document.createElement('form'); w.className = 'row'; w.innerHTML = '<input name="name" maxlength="60" aria-label="Panel name"><button class="small">Save</button>'; w.name.value = p.name; h.replaceWith(w); w.name.focus();
        w.onsubmit = e => { e.preventDefault(); go(async () => { panels = (await H.api('/scanners/panels/' + id, { method: 'PATCH', body: { name: new FormData(w).get('name') } })).panels; draw(); }); }; };
      const al = s.querySelector('[data-al]'); al.onchange = () => go(async () => { const on = al.checked; al.disabled = true; try { panels = (await H.api('/scanners/panels/' + id, { method: 'PATCH', body: { alert: on } })).panels; } catch (e) { al.checked = !on; throw e; } finally { al.disabled = false; } });
      const lk = s.querySelector('[data-look]'), bk = s.querySelector('[data-back]');
      lk.onclick = () => go(async () => { const show = bk.hidden; bk.hidden = !show; lk.setAttribute('aria-expanded', String(show)); lk.textContent = show ? 'Hide the look back' : 'Look back a year'; if (!show || bk.dataset.ok) return; bk.innerHTML = '<p class="mu">Loading…</p>'; try { bk.innerHTML = back(await H.api(`/scanners/panels/${id}/lookback`)); bk.dataset.ok = 1; } catch (e) { bk.innerHTML = `<p class="err">${esc(e.message)}</p>`; } });
      s.querySelector('[data-del]').onclick = () => go(async () => { await H.api('/scanners/panels/' + id, { method: 'DELETE' }); panels = panels.filter(x => x.id !== id); draw(); });
    }
    panels.forEach(p => fill(p.id));
  };
  const attempt = async () => {
    if (!f.reportValidity()) return ''; tryBox.innerHTML = '';
    const d = await H.api('/scanners/panels/try', { body: { text: new FormData(f).get('text') } });
    tryBox.innerHTML = `<section class="pn pn-new"><h3>Check the rule, then keep it</h3>${rule(d)}${d.spec.unused.length ? `<p class="banner">Not used, because a panel can't check it: ${esc(d.spec.unused.join(', '))}.</p>` : ''}${d.engine === 'AI' ? '<p class="mu small-print">AI read your sentence. Check that the rule above is what you meant.</p>' : ''}<div class="row"><button type="button" data-keep>Keep this panel</button><button type="button" class="ghost" data-no>Discard</button></div><p class="err" role="alert"></p>${list(d.result)}${how(d)}</section>`;
    tryBox.querySelector('[data-no]').onclick = () => { tryBox.innerHTML = ''; };
    H.act(tryBox.querySelector('[data-keep]'), async () => { panels.push(await H.api('/scanners/panels', { body: { text: d.text, spec: d.spec } })); tryBox.innerHTML = ''; f.reset(); draw(); return ''; }, tryBox.querySelector('.err')); return '';
  };
  H.act(f.querySelector('button'), attempt, el.querySelector('.err'));
  el.querySelectorAll('.pn-ex button').forEach(b => (b.onclick = () => { f.text.value = b.textContent; f.querySelector('button').click(); }));
  try { panels = (await H.api('/scanners/panels')).panels; } catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  draw();
  const t = setInterval(() => { if (!el.isConnected) return clearInterval(t); if (!document.hidden) panels.forEach(p => fill(p.id)); }, 90e3);
}
