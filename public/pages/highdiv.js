// The high-dividend paper strategy (#/strategies/highdiv, HOME-02E): results by month against the S&P 500 and a
// dividend fund, the stocks held and why, every monthly change, and a copy to the member's practice account.
// The rules and the book are on the server (src/trading/highdiv.js).
let H;
export function registerHighdiv(routes, helpers) { H = helpers; Object.assign(routes, { highdiv }); }

const pc = (v, d = 2) => (v == null ? '-' : `${v > 0 ? '+' : ''}${(+v).toFixed(d)}%`), sg = v => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
const num = (v, u = '') => (v == null ? '-' : `${v}${u}`);
const stat = (k, v, cls = '', sub = '') => `<div class="stat"><span>${k}</span><b class="${cls}">${v}</b>${sub ? `<small class="mu">${sub}</small>` : ''}</div>`;
const month = m => new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

function chart(nav, start) {
  const L = [['Strategy', 'equity', 'p'], ['S&P 500 (SPY)', 'spy', 'a1'], ['Dividend fund (SCHD)', 'schd', 'a2']].map(([name, k, cls]) => ({ name, cls, v: [start, ...nav.map(x => x[k])] })).filter(l => l.v.slice(1).some(v => v > 0));
  const flat = L.flatMap(l => l.v).filter(v => v > 0), hi = Math.max(...flat), lo = Math.min(...flat), h = 220, X = i => i / Math.max(1, nav.length) * 1000, Y = v => 8 + (1 - (v - lo) / ((hi - lo) || 1)) * (h - 16);
  const path = v => v.map((y, i) => (y > 0 ? `${i && v[i - 1] > 0 ? 'L' : 'M'}${X(i).toFixed(1)},${Y(y).toFixed(1)}` : '')).join('');
  return `<div class="legend" style="margin-top:var(--s3)">${L.map(l => `<span><i class="sw ${l.cls}"></i>${H.esc(l.name)} <b>${H.money(l.v.findLast(v => v > 0))}</b></span>`).join('')}</div>
    <svg class="lines" viewBox="0 0 1000 ${h}" preserveAspectRatio="none" width="100%" height="${h}" role="img" aria-label="${H.esc(`Value of $10,000 since ${day(nav[0].day)}: ` + L.map(l => `${l.name} ${H.money(l.v.findLast(v => v > 0))}`).join(', '))}">${L.map(l => `<path class="ln ${l.cls}" vector-effect="non-scaling-stroke" d="${path(l.v)}"/>`).join('')}</svg>
    <p class="mu small-print">High ${H.money(hi)}, low ${H.money(lo)}, from ${day(nav[0].day)} to ${day(nav.at(-1).day)}. All three started with the same amount at the same time, with dividends counted.</p>`;
}

async function highdiv(view) {
  view.innerHTML = `<div class="pagehead"><h1>High dividend strategy</h1><p class="mu" style="margin:4px 0 0">Fixed rules pick up to 15 dividend stocks once a month, and the safety of the dividend comes before the size of it. It runs on $10,000 of paper money, and every month is shown here, good or bad.</p></div><div id="hdo"><div class="card"><div class="skel" role="status" aria-label="Loading"><div class="h1"></div><div></div><div></div></div></div></div>`;
  const out = H.$('#hdo', view); let d;
  try { d = await H.api('/highdiv'); } catch (e) { out.innerHTML = `<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; return; }
  const R = d.record, run = d.runs[0], hold = d.holdings;
  const rules = `<div class="card"><h2>The rules</h2><ul class="plain">${d.rules.map(x => `<li>${H.esc(x)}</li>`).join('')}</ul><p class="mu small-print">${H.esc(d.note)}</p><p><a href="#/scanner/divscan">Dividend scanner</a> · <a href="#/wealth/dividends">Your dividends and income</a></p></div>`;
  if (!d.started) { out.innerHTML = `<div class="card"><div class="empty"><b>The first list is not made yet.</b><span>It is made on a trading day, from 10:30 AM New York time, when the dividend list and prices are ready.</span></div></div>${rules}`; return; }
  out.innerHTML = `<div class="card"><div class="dash-ch"><h2>Results so far</h2><span class="pill">Paper money</span></div>
      ${R ? `<div class="stats">${stat('Value now', H.money(R.value), '', `started with ${H.money(d.start)}`)}${stat('Result', pc(R.ret), sg(R.ret), 'after trading costs')}${stat('S&amp;P 500', pc(R.spy), sg(R.spy), 'same days')}${stat('Dividend fund', pc(R.schd), sg(R.schd), 'SCHD, same days')}${stat('Dividends', H.money(R.divs), '', 'booked so far')}${stat('Largest fall', pc(R.fall), sg(R.fall), 'from a high')}</div>
      ${d.nav.length > 1 ? chart(d.nav, d.start) : ''}
      ${R.days < 250 ? `<p class="banner small-print">Only ${R.days} trading day${R.days === 1 ? '' : 's'} of results. That is too short to tell skill from luck; a full year is the least to look at.</p>` : ''}` : `<p>Started on ${day(d.started)}. The first value comes after the market closes.</p>`}</div>
    ${d.months.length ? `<div class="card"><h2>Month by month</h2><div class="tablewrap" tabindex="0" role="region" aria-label="Results by month"><table class="slim"><thead><tr><th>Month</th><th class="num">Strategy</th><th class="num">S&amp;P 500</th><th class="num">Dividend fund</th><th class="num">Dividends</th><th class="num">Value</th></tr></thead><tbody>${d.months.map(m => `<tr><td>${month(m.month)}</td><td class="num ${sg(m.ret)}">${pc(m.ret)}</td><td class="num ${sg(m.spy)}">${pc(m.spy)}</td><td class="num ${sg(m.schd)}">${pc(m.schd)}</td><td class="num">${H.money(m.divs)}</td><td class="num">${H.money(m.value)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="card"><div class="dash-ch"><h2>What it holds</h2><span class="mu small-print">${hold.length} of ${d.size} places, ${H.money(d.cash)} cash</span></div>
      ${run ? `<p>${H.esc(run.note)}</p>${run.ai ? '<p class="mu small-print">The rules chose the stocks. An AI wrote this note, and it can be wrong.</p>' : ''}` : ''}
      ${hold.length ? `<div class="tablewrap" tabindex="0" role="region" aria-label="Stocks held"><table class="slim"><thead><tr><th>Stock</th><th class="num">Safety</th><th class="num">Yield</th><th class="num">Payout</th><th class="num">Part</th><th class="num">Gain or loss</th><th class="num">Dividends</th><th>Since</th></tr></thead><tbody>${hold.map(h => `<tr><td><a href="#/analyze?symbol=${encodeURIComponent(h.symbol)}&view=dividends" data-no-tr><b>${H.esc(h.symbol)}</b></a> <small class="mu pos-sub">${H.esc([h.name, h.sector].filter(Boolean).join(', '))}</small></td><td class="num">${num(h.safety)}</td><td class="num">${num(h.yield, '%')}</td><td class="num">${num(h.payout, '%')}</td><td class="num">${num(h.weight, '%')}</td><td class="num ${sg(h.pl)}">${H.money(h.pl)}${h.stale ? ' <small class="mu pos-sub">no price today</small>' : ''}</td><td class="num">${H.money(h.divs)}</td><td>${day(h.since)}</td></tr>`).join('')}</tbody></table></div>
      <p class="mu small-print">Safety, yield and payout are from the day of the last change. Gain or loss counts the dividends.</p>` : '<p class="mu">All in cash: nothing passed the checks.</p>'}</div>
    ${hold.length ? `<form class="card" id="hdc"><h2>Try it on your practice account</h2><p class="mu">Buys these ${hold.length} stocks in equal parts with your own practice money, once. It does not follow later changes.</p><div class="row" style="align-items:flex-end"><label>Amount ($)<input name="dollars" type="number" min="500" max="100000" step="100" value="5000" required></label><button>Buy on practice account</button></div><p class="ok" role="status"></p><div class="err" role="alert"></div></form>` : ''}
    <div class="card"><h2>Changes each month</h2>${d.runs.map((r, i) => `<details ${i ? '' : 'open'}><summary><b>${month(r.month)}</b> <span class="mu">${r.trades.length} trade${r.trades.length === 1 ? '' : 's'}, cost ${H.money(r.costs)}</span></summary>${r.trades.length ? `<div class="tablewrap" tabindex="0" role="region" aria-label="Trades in ${month(r.month)}"><table class="slim"><thead><tr><th>Stock</th><th>Trade</th><th class="num">Value</th><th class="num">Price</th><th>Why</th></tr></thead><tbody>${r.trades.map(t => `<tr><td data-no-tr><b>${H.esc(t.symbol)}</b></td><td>${t.side === 'buy' ? 'Buy' : 'Sell'}</td><td class="num">${H.money(t.value)}</td><td class="num">${H.money(t.price)}</td><td>${H.esc(t.why)}${t.pl != null ? ` <span class="${sg(t.pl)}">(${H.money(t.pl)})</span>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="mu">No trades.</p>'}</details>`).join('')}</div>
    ${rules}`;
  const f = H.$('#hdc', out);
  if (f) f.onsubmit = async e => {
    e.preventDefault(); const b = H.$('button', f), ok = H.$('.ok', f), err = H.$('.err', f); ok.textContent = err.textContent = ''; b.disabled = true;
    try { const r = await H.api('/highdiv/copy', { body: { dollars: +H.form(f).dollars } }); if (r.placed.length) ok.textContent = `Sent ${r.placed.length} practice orders of ${H.money(r.each)} each.`; if (r.failed.length) err.textContent = 'Not placed: ' + r.failed.map(x => `${x.symbol} (${x.error})`).join(', '); }
    catch (x) { err.textContent = x.message; } finally { b.disabled = false; }
  };
}
