// Companies by category (Research → Research & news → Companies by category, #/categories; src/market/categories.js,
// UX-01). The large US companies by sector, each sector with a plain line on what it holds and its fund's move
// today, and every company with its price and move, linking to its stock page. Information, not advice.
let H;
export function registerCategories(routes, helpers) { H = helpers; routes.categories = categories; }
const pc = x => (x == null ? '-' : `${x >= 0 ? '+' : ''}${(+x).toFixed(2)}%`);

async function categories(view, q) {
  view.innerHTML = `<div class="pagehead"><h1>Companies by category</h1><p class="mu" style="margin:4px 0 0">Browse the largest US companies by what they do, then open one to see its overview, earnings and news before you buy anything.</p></div>
    <div id="catOut"><div class="card"><p class="mu">Loading…</p></div></div>`;
  const d = await H.api('/market/categories').catch(e => ({ error: e.message }));
  const out = H.$('#catOut', view); if (!out) return;
  if (d.error) { out.innerHTML = `<div class="card"><p class="err">${H.esc(d.error)}</p></div>`; return; }
  const cats = d.categories || [], pick = q?.get('c'), cur = cats.find(c => c.name === pick) || cats[0];
  if (!cur) { out.innerHTML = '<div class="card"><p class="mu">No companies to show right now.</p></div>'; return; }
  out.innerHTML = `<div class="card"><div class="chips catchips" role="tablist" aria-label="Categories">${cats.map(c => `<a role="tab" aria-selected="${c === cur}" class="chip ${c === cur ? 'on' : ''}" href="#/categories?c=${encodeURIComponent(c.name)}">${H.esc(c.name)} <small>${c.companies.length}</small></a>`).join('')}</div></div>
    <div class="card"><div class="row" style="justify-content:space-between;align-items:baseline"><h2 style="margin:0">${H.esc(cur.name)}</h2>${cur.etf ? `<span class="mu small-print">Sector fund <span data-no-tr>${H.esc(cur.etf)}</span> today: <b class="${H.cls(cur.etfChangePct)}">${pc(cur.etfChangePct)}</b></span>` : ''}</div>
      <p class="mu">${H.esc(cur.about)}</p>
      <ul class="catlist" aria-label="${H.esc(cur.name)} companies">${cur.companies.map(c => `<li><a class="cl-co" href="#/analyze?symbol=${encodeURIComponent(c.symbol)}"><b data-no-tr>${H.esc(c.symbol)}</b><span class="mu">${H.esc(c.name === c.symbol ? '' : c.name)}</span></a><span class="cl-px">${c.price == null ? '-' : H.money(c.price)}</span><span class="cl-chg ${H.cls(c.changePct)}">${pc(c.changePct)}</span><a class="cl-tr" href="#/trade?symbol=${encodeURIComponent(c.symbol)}" aria-label="Trade ${H.esc(c.symbol)}">Trade</a></li>`).join('')}</ul>
      <p class="mu small-print">${H.esc(d.note || '')}${d.live ? '' : ' Prices need the market-data source, which is not set up on this server.'}</p></div>`;
}
