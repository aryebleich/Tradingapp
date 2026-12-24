// The dividend scanner (#/scanner/divscan, FEAT-01): every US-listed stock and fund that paid a cash
// dividend in the last year, filtered by yield, quick safety, growth, payout, frequency and size.
// The list is built once a day on the server (src/market/divscan.js). Free members see the first 25
// rows of any filter; paid plans see every row, 100 a page.
import { unlockLabel } from '../paid-controls.js';
let H;
export function registerDivscan(routes, helpers) { H = helpers; Object.assign(routes, { divscan }); }

const n = (v, d = 2) => (v == null || !isFinite(v) ? '-' : (+v).toLocaleString('en-US', { maximumFractionDigits: d }));
const pct = (v, d = 1) => (v == null ? '-' : `${(+v).toFixed(d)}%`);
const big = v => (v == null ? '-' : v >= 1e12 ? `$${n(v / 1e12, 2)}T` : v >= 1e9 ? `$${n(v / 1e9, 1)}B` : `$${n(v / 1e6, 0)}M`);
const FREQ = { monthly: 'Monthly', quarterly: 'Quarterly', semiannual: 'Twice a year', annual: 'Once a year', irregular: 'Irregular' };
const PRESETS = [
  ['steady', 'Steady payers', { minSafety: 70, minGrowth: 0, hideWarn: '1', sort: 'safety' }],
  ['income', 'Higher income, covered', { minYield: 4, maxPayout: 80, hideWarn: '1', sort: 'yield' }],
  ['growers', 'Growing dividends', { minGrowth: 5, minSafety: 45, sort: 'growth' }],
  ['monthly', 'Pays monthly', { freq: 'monthly', sort: 'yield' }],
  ['soon', 'Ex-dividend soon', { upcoming: '1', sort: 'next' }],
];
const FIELDS = ['q', 'kind', 'freq', 'cap', 'minYield', 'maxYield', 'minSafety', 'minGrowth', 'maxPayout', 'hideWarn', 'upcoming', 'sort', 'page'];

async function divscan(view, q) {
  const params = Object.fromEntries(FIELDS.map(k => [k, q.get(k) || '']).filter(([, v]) => v !== ''));
  const opt = (name, list, cur) => list.map(([v, t]) => `<option value="${v}" ${String(cur || '') === v ? 'selected' : ''}>${t}</option>`).join('');
  view.innerHTML = `<div class="pagehead"><h1>Dividend scanner</h1><p class="mu" style="margin:4px 0 0">Every US-listed stock and fund that paid a cash dividend in the last year: yield, how often it pays, growth, payout and a quick safety check. Built once a day.</p></div>
    <div class="chips" role="group" aria-label="Presets">${PRESETS.map(([k, t]) => `<button type="button" data-dpre="${k}">${t}</button>`).join('')}</div>
    <form class="card" id="dsf"><div class="row">
      <label>Symbol or name<input name="q" value="${H.esc(params.q || '')}" placeholder="e.g. KO or Coca" data-no-tr></label>
      <label>Type<select name="kind">${opt('kind', [['', 'Stocks and funds'], ['stock', 'Stocks'], ['fund', 'Funds and other']], params.kind)}</select></label>
      <label>Pays<select name="freq">${opt('freq', [['', 'Any schedule'], ...Object.entries(FREQ)], params.freq)}</select></label>
      <label>Size<select name="cap">${opt('cap', [['', 'Any size'], ['mega', 'Mega cap'], ['large', 'Large cap'], ['mid', 'Mid cap'], ['small', 'Small cap'], ['micro', 'Micro cap']], params.cap)}</select></label></div>
      <div class="row">
      <label>Yield from (%)<input name="minYield" type="number" min="0" max="100" step="any" value="${H.esc(params.minYield || '')}"></label>
      <label>Yield up to (%)<input name="maxYield" type="number" min="0" max="100" step="any" value="${H.esc(params.maxYield || '')}"></label>
      <label>Safety at least<input name="minSafety" type="number" min="0" max="100" value="${H.esc(params.minSafety || '')}"></label>
      <label>Growth at least (%)<input name="minGrowth" type="number" step="any" value="${H.esc(params.minGrowth || '')}"></label>
      <label>Payout up to (%)<input name="maxPayout" type="number" min="0" step="any" value="${H.esc(params.maxPayout || '')}"></label>
      <label>Sort by<select name="sort">${opt('sort', [['safety', 'Safety'], ['yield', 'Yield'], ['growth', 'Growth'], ['payout', 'Lowest payout'], ['cap', 'Size'], ['next', 'Next ex-date'], ['symbol', 'Symbol']], params.sort || 'safety')}</select></label></div>
      <div class="row" style="gap:12px;align-items:center"><label class="chk"><input type="checkbox" name="hideWarn" value="1" ${params.hideWarn ? 'checked' : ''}> Hide yields over 10%</label><label class="chk"><input type="checkbox" name="upcoming" value="1" ${params.upcoming ? 'checked' : ''}> Ex-dividend date announced</label><button>Scan</button><button type="button" class="ghost" id="dsReset">Clear</button></div></form>
    <div id="dso"><div class="card"><div class="skel"><div></div><div></div><div></div></div></div></div>`;
  const f = H.$('#dsf', view), out = H.$('#dso', view);
  const go = p => { const qs = new URLSearchParams(Object.entries(p).filter(([, v]) => v !== '' && v != null)); location.hash = '#/scanner/divscan' + (qs.toString() ? '?' + qs : ''); };
  f.onsubmit = e => { e.preventDefault(); const v = H.form(f); go({ ...v, hideWarn: v.hideWarn ? '1' : '', upcoming: v.upcoming ? '1' : '' }); };
  H.$('#dsReset', view).onclick = () => go({});
  H.$$('[data-dpre]', view).forEach(b => (b.onclick = () => go(PRESETS.find(p => p[0] === b.dataset.dpre)[2])));

  let d; try { d = await H.api('/divscan?' + new URLSearchParams(params)); } catch (e) { out.innerHTML = `<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; return; }
  if (!d.universe) {
    out.innerHTML = `<div class="card"><div class="empty"><b>${d.building ? 'Building the list of dividend payers… this takes a few minutes the first time. Reload soon.' : d.dataEnabled ? 'The list is built once a day and is not ready yet.' : 'The dividend scanner needs market data (Alpaca), which is not set up on this server.'}</b><a href="#/wealth/dividends">Your own dividends →</a></div></div>`;
    return;
  }
  const safe = r => (r.safety == null ? `<span class="mu">${r.kind === 'fund' ? 'Fund' : '-'}</span>` : `<details class="dsafe"><summary><span class="pill ${r.safety_label === 'Not enough data' ? '' : r.safety >= 70 ? 'pos' : r.safety >= 45 ? '' : 'neg'}">${r.safety} · ${H.esc(r.safety_label)}</span></summary><ul class="plain small-print">${(r.parts || []).map(p => `<li><b>${H.esc(p.name)}</b> ${p.points}: ${H.esc(p.detail)}</li>`).join('')}</ul></details>`);
  const pages = Math.ceil(d.total / d.pageSize), page = d.page;
  out.innerHTML = `<div class="card"><div class="dash-ch"><h2>${n(d.total, 0)} dividend payer${d.total === 1 ? '' : 's'} <span class="mu">of ${n(d.universe, 0)}</span></h2><span class="mu small-print">Updated ${d.at ? new Date(d.at).toLocaleString() : '-'}</span></div>
    <div class="tablewrap" tabindex="0" role="region" aria-label="Dividend payers"><table class="slim"><thead><tr><th>Symbol</th><th class="num">Price</th><th class="num">Yearly per share</th><th class="num">Yield</th><th>Pays</th><th class="num">Growth</th><th class="num">Payout</th><th>Quick safety</th><th>Next ex-date</th><th class="num">Size</th></tr></thead><tbody>
    ${d.rows.map(r => `<tr><td><a href="#/analyze?symbol=${encodeURIComponent(r.symbol)}&view=dividends" data-no-tr><b>${H.esc(r.symbol)}</b></a><small class="mu pos-sub">${H.esc(r.name || (r.kind === 'fund' ? 'Fund or other' : ''))}</small></td>
      <td class="num">${H.money(r.price)}</td><td class="num">${H.money(r.dps)}${r.special ? `<small class="mu pos-sub">+ ${H.money(r.special)} special</small>` : ''}</td>
      <td class="num">${pct(r.yield, 2)}${r.warn ? ' <span class="pill warn" title="A yield this high is often a sign the market expects a cut">check</span>' : ''}</td>
      <td>${H.esc(FREQ[r.freq] || '-')}</td><td class="num ${r.growth > 0 ? 'pos' : r.growth < 0 ? 'neg' : ''}">${pct(r.growth)}</td><td class="num">${pct(r.payout, 0)}</td><td>${safe(r)}</td>
      <td>${r.next_ex ? `${H.esc(r.next_ex)}<small class="mu pos-sub">${H.money(r.next_rate)}</small>` : '<span class="mu">-</span>'}</td><td class="num">${big(r.market_cap)}</td></tr>`).join('') || '<tr><td colspan="10" class="mu">Nothing matches these filters.</td></tr>'}
    </tbody></table></div>
    ${d.limited ? `<div class="empty lock"><b>Showing the first ${d.rows.length} of ${n(d.total, 0)}.</b><button type="button" class="link" data-upgrade="Full dividend scanner">${unlockLabel('Full dividend scanner')}</button></div>` : ''}
    ${pages > 1 && !d.limited ? `<p class="row" style="gap:8px;align-items:center">${page > 0 ? '<button type="button" class="small ghost" data-dpage="-1">Previous</button>' : ''}<span class="mu">Page ${page + 1} of ${pages}</span>${page + 1 < pages ? '<button type="button" class="small ghost" data-dpage="1">Next</button>' : ''}</p>` : ''}
    <p class="mu small-print">Quick safety uses the payout ratio, growth, two years of payments and last year's profit, for every company at once. Open a stock for the full five-part score with free cash flow and debt. Yields use the last 12 months of regular dividends and today's price.</p>
    <p class="mu small-print">${H.esc(d.note)}</p></div>`
    + H.related([['wealth/dividends', 'Your dividends and income'], ['strategies/highdiv', 'High dividend paper strategy'], ['wealth?tab=drip', 'Reinvest dividends'], ['scanner/valuescan', 'Growth at a price'], ['learn', 'Learn about dividends']]);
  H.$$('[data-dpage]', out).forEach(b => (b.onclick = () => go({ ...params, page: String(Math.max(0, page + +b.dataset.dpage)) })));
}
