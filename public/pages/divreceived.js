// Dividends received (#/wealth/divreceived, DIV-01): every dividend Alpaca paid into the member's
// account, with the tax withheld (DIVNRA) and the net received, totals by year and by month, and
// "Refresh now". The data comes from the server (src/wealth/divtrack.js); no Alpaca key is ever sent
// to the browser.
let H;
export function registerDivreceived(routes, helpers) { H = helpers; Object.assign(routes, { divreceived }); }

const TYPE = { CDIV: 'Cash', SDIV: 'Stock', ROC: 'Return of capital' };
const STATUS = { executed: '', correct: 'Corrected', canceled: 'Canceled' };
const n = (v, d = 4) => (v == null || !isFinite(v) ? '-' : (+v).toLocaleString('en-US', { maximumFractionDigits: d }));
const stat = (k, v, sub = '') => `<div class="stat"><span>${k}</span><b>${v}</b>${sub ? `<small class="mu">${sub}</small>` : ''}</div>`;
const card = (title, body, extra = '') => `<div class="card"><div class="dash-ch"><h2>${title}</h2>${extra}</div>${body}</div>`;
const skel = '<div class="card"><div class="skel" role="status" aria-label="Loading"><div class="h1"></div><div></div><div></div><div class="w60"></div></div></div>';
const MONTH = p => new Date(p + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

async function divreceived(view, q) {
  view.innerHTML = `<div class="pagehead"><h1>Dividends received</h1><p class="mu" style="margin:4px 0 0">Every dividend paid into your Alpaca account, the tax withheld on it and what you kept, by month and by year. It updates by itself once a day; Refresh now checks Alpaca right away.</p></div><div id="dvro">${skel}</div>`;
  const out = H.$('#dvro', view);
  const qs = q.get('source') ? '?source=' + encodeURIComponent(q.get('source')) : '';
  let d; try { d = await H.api('/divtrack' + qs); } catch (e) { out.innerHTML = `<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; return; }
  const year = q.get('year') || '';
  const shown = d.rows.filter(r => !year || (r.date || '').startsWith(year));
  const limit = q.get('all') ? Infinity : 200;
  const sync = d.sync;
  const syncLine = !sync ? 'Not checked yet.' : `${sync.ok ? 'Last checked' : 'Last try failed'} ${H.esc(new Date(sync.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}${sync.ok ? ` · ${sync.added} new, ${sync.changed} updated` : ''}`;
  const go = p => { const u = new URLSearchParams(q); for (const [k, v] of Object.entries(p)) (v ? u.set(k, v) : u.delete(k)); location.hash = '#/wealth/divreceived' + (u.toString() ? '?' + u : ''); };
  const t = d.totals.all;
  out.innerHTML = `<div class="card row" style="align-items:flex-end;gap:12px;flex-wrap:wrap">
      ${d.sources.length > 1 ? `<label>Account<select id="dvrSrc">${d.sources.map(s => `<option value="${H.esc(s.id)}" ${s.id === d.source ? 'selected' : ''}>${H.esc(s.label)}</option>`).join('')}</select></label>` : ''}
      <label>Year<select id="dvrYear"><option value="">All years</option>${d.totals.byYear.map(y => `<option ${y.period === year ? 'selected' : ''}>${H.esc(y.period)}</option>`).join('')}</select></label>
      <div><button type="button" id="dvrRefresh">Refresh now</button></div>
      <p class="mu small-print" id="dvrSync" style="margin:0">${syncLine}</p>
      ${sync && !sync.ok ? `<p class="err" style="margin:0;flex-basis:100%">${H.esc(sync.error || '')}</p>` : ''}</div>
    <div class="stats card">${stat('Dividends, all time', H.money(t.amount), `${t.count} payment${t.count === 1 ? '' : 's'}`)}${stat('Tax withheld', H.money(t.tax))}${stat('Net received', H.money(t.net))}${stat('This year', H.money(d.totals.byYear.find(y => y.period === String(new Date().getFullYear()))?.net || 0), 'net')}</div>
    ${!d.rows.length ? card('No dividends yet', `<div class="empty"><b>${sync ? 'Alpaca lists no dividends for this account.' : 'Press Refresh now to load your dividends from Alpaca.'}</b><a href="#/accounts">Connect or check your Alpaca account →</a></div>`) : `
    <div class="grid2">
      ${card('By year', `<div class="tablewrap"><table class="slim"><thead><tr><th>Year</th><th class="num">Amount</th><th class="num">Tax withheld</th><th class="num">Net</th></tr></thead><tbody>${d.totals.byYear.map(y => `<tr><td>${H.esc(y.period)}</td><td class="num">${H.money(y.amount)}</td><td class="num">${H.money(y.tax)}</td><td class="num"><b>${H.money(y.net)}</b></td></tr>`).join('')}</tbody></table></div>`)}
      ${card('By month', `<div class="tablewrap" style="max-height:340px;overflow:auto" tabindex="0" role="region" aria-label="Dividends by month"><table class="slim"><thead><tr><th>Month</th><th class="num">Amount</th><th class="num">Tax</th><th class="num">Net</th></tr></thead><tbody>${d.totals.byMonth.filter(m => !year || m.period.startsWith(year)).map(m => `<tr><td>${H.esc(MONTH(m.period))}</td><td class="num">${H.money(m.amount)}</td><td class="num">${H.money(m.tax)}</td><td class="num"><b>${H.money(m.net)}</b></td></tr>`).join('')}</tbody></table></div>`)}
    </div>
    ${card('Every dividend', `<div class="tablewrap" tabindex="0" role="region" aria-label="Every dividend"><table class="slim"><thead><tr><th>Date</th><th>Symbol</th><th>Type</th><th class="num">Shares</th><th class="num">Per share</th><th class="num">Amount</th><th class="num">Tax withheld</th><th class="num">Net</th></tr></thead><tbody>${shown.slice(0, limit).map(r => `<tr${r.status === 'canceled' ? ' class="mu" style="text-decoration:line-through"' : ''}><td>${H.esc(r.date || '-')}</td><td><a href="#/analyze?symbol=${encodeURIComponent(r.symbol || '')}&view=dividends" data-no-tr>${H.esc(r.symbol || '-')}</a></td><td>${H.esc(TYPE[r.sub_type] || 'Dividend')}${STATUS[r.status] ? ` <span class="pill">${H.esc(STATUS[r.status])}</span>` : ''}</td><td class="num">${n(r.qty)}</td><td class="num">${r.per_share_amount == null ? '-' : '$' + n(r.per_share_amount, 6)}</td><td class="num">${H.money(r.net_amount || 0)}</td><td class="num">${r.tax ? H.money(r.tax) : '-'}</td><td class="num"><b>${H.money(r.net)}</b></td></tr>`).join('')}</tbody></table></div>
      ${shown.length > limit ? `<p><button type="button" class="link" id="dvrAll">Show all ${shown.length}</button></p>` : ''}
      <p class="mu small-print">Canceled dividends are crossed out and left out of the totals. Tax withheld is the non-resident withholding (DIVNRA) Alpaca matched to the dividend${d.unlinkedTax ? `; ${d.unlinkedTax} withholding${d.unlinkedTax === 1 ? '' : 's'} could not be matched to a dividend and ${d.unlinkedTax === 1 ? 'is' : 'are'} not shown` : ''}. For taxes, your broker's 1099 is the record.</p>`)}`}
    ${H.related([['wealth/dividends', 'Dividends & income (expected)'], ['wealth?tab=drip', 'Reinvest dividends'], ['scanner/divscan', 'Dividend scanner'], ['tax', 'Taxes']])}`;
  H.$('#dvrSrc', out)?.addEventListener('change', e => go({ source: e.target.value, year: '', all: '' }));
  H.$('#dvrYear', out).onchange = e => go({ year: e.target.value, all: '' });
  H.$('#dvrAll', out)?.addEventListener('click', () => go({ all: '1' }));
  H.act(H.$('#dvrRefresh', out), async () => {
    // Drawn again either way, so the "Last checked" line and any error from Alpaca are current.
    try { const r = await H.api('/divtrack/refresh', { body: { source: d.source } }); return `Done: ${r.added} new, ${r.changed} updated.`; }
    finally { setTimeout(() => H.render(), 1200); }
  });
}
