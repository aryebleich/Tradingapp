// Congressional trades (#/congress, I-03): stock trades members of the House and Senate reported in
// Periodic Transaction Reports, read from the Clerk of the House and the Senate eFD site (src/market/congress.js). Amount ranges as
// filed, the trade date, the filing date and the days between, and a link to each official filing.
let H;
export function registerCongress(routes, helpers) { H = helpers; Object.assign(routes, { congress }); }

const TONE = { Purchase: 'pos', Sale: 'neg', 'Partial sale': 'neg', Exchange: '' };
const link = u => (H.safeUrl ? H.safeUrl(u) : u);

async function congress(view, q) {
  const f = { symbol: (q.get('symbol') || '').toUpperCase(), member: q.get('member') || '', tx: q.get('tx') || '', days: q.get('days') || '90', minAmount: q.get('minAmount') || '', chamber: q.get('chamber') || '' };
  const opt = (v, list) => list.map(([k, t]) => `<option value="${k}" ${String(k) === String(v) ? 'selected' : ''}>${t}</option>`).join('');
  view.innerHTML = `<div class="pagehead"><h1>Congressional trades</h1><p class="mu" style="margin:4px 0 0">Stock trades that members of the House and Senate reported under the STOCK Act, with the amount range as filed and a link to each official report.</p></div>
    <form class="card" id="cgf"><div class="grid2" style="gap:10px">
      <label>Symbol<input name="symbol" value="${H.esc(f.symbol)}" placeholder="e.g. NVDA" data-no-tr autocomplete="off" dir="ltr"></label>
      <label>Member<input name="member" value="${H.esc(f.member)}" placeholder="Last name" autocomplete="off"></label>
      <label>Chamber<select name="chamber">${opt(f.chamber, [['', 'House and Senate'], ['House', 'House'], ['Senate', 'Senate']])}</select></label>
      <label>Type<select name="tx">${opt(f.tx, [['', 'Purchases and sales'], ['P', 'Purchases'], ['S', 'Sales']])}</select></label>
      <label>Filed in the last<select name="days">${opt(f.days, [[30, '30 days'], [90, '90 days'], [180, '6 months'], [365, 'year'], [730, '2 years']])}</select></label>
      <label>Smallest amount<select name="minAmount">${opt(f.minAmount, [['', 'Any'], [15001, '$15,001 or more'], [50001, '$50,001 or more'], [250001, '$250,001 or more'], [1000001, '$1,000,001 or more']])}</select></label>
      <div style="align-self:end"><button>Show</button></div></div></form>
    <div id="cgOut"><div class="card"><div class="skel"><div class="h1"></div><div></div><div class="box"></div></div></div></div>`;
  H.$('#cgf', view).onsubmit = e => {
    e.preventDefault();
    const p = new URLSearchParams(); for (const [k, v] of new FormData(e.target)) if (String(v).trim()) p.set(k, String(v).trim());
    location.hash = '#/congress' + (p.toString() ? '?' + p : '');
  };
  const p = new URLSearchParams(); for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  let d; try { d = await H.api('/congress?' + p); } catch (e) { H.$('#cgOut', view).innerHTML = `<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; return; }
  const out = H.$('#cgOut', view); if (!out) return;
  const buys = d.rows.filter(r => r.txCode === 'P').length, sells = d.rows.filter(r => /^S/.test(r.txCode)).length, late = d.rows.filter(r => r.late).length;
  out.innerHTML = `<div class="card"><div class="stats"><div class="stat"><span>Trades</span><b>${d.rows.length}</b></div><div class="stat"><span>Purchases</span><b class="pos">${buys}</b></div><div class="stat"><span>Sales</span><b class="neg">${sells}</b></div>
      <div class="stat"><span>Reported after 45 days</span><b>${late}</b></div></div>
      <p class="mu small-print">${d.filings ? `${d.filings} reports read so far` : 'No reports read yet: the first read runs within 6 hours of the server starting'}${d.updatedAt ? `, last on ${H.esc(new Date(d.updatedAt).toLocaleString())}` : ''}.</p></div>
    <div class="card tablewrap">${d.rows.length ? `<table><tr><th>Filed</th><th>Member</th><th>Symbol</th><th>Type</th><th>Amount (range as filed)</th><th>Traded</th><th class="num">Days to report</th><th>Owner</th><th></th></tr>
      ${d.rows.map(r => `<tr><td>${H.esc(r.filed || '')}</td><td><a href="#/congress?member=${encodeURIComponent(r.member.split(' ').pop())}">${H.esc(r.member)}</a><div class="mu small-print">${H.esc([r.chamber, r.state].filter(Boolean).join(' · '))}</div></td>
        <td data-no-tr><a href="#/congress?symbol=${encodeURIComponent(r.symbol)}"><b>${H.esc(r.symbol)}</b></a><div class="mu small-print">${H.esc(r.asset || '')}${r.assetType === 'OP' ? ' (options)' : ''}</div></td>
        <td><span class="${TONE[r.tx] || ''}">${H.esc(r.tx)}</span></td><td>${H.esc(r.amount || '')}</td><td>${H.esc(r.tradeDate || '')}</td>
        <td class="num">${r.lagDays ?? '-'}${r.late ? ' <span class="pill warn" title="The STOCK Act allows up to 45 days">late</span>' : ''}</td><td>${H.esc(r.owner)}</td>
        <td><a href="${H.esc(link(r.url))}" target="_blank" rel="noopener noreferrer">Filing ↗</a></td></tr>`).join('')}</table>`
      : '<p class="mu">No trades match. Try a longer period or clear the filters.</p>'}</div>
    ${d.paper?.length ? `<div class="card"><h2>Paper filings</h2><p class="mu small-print">These reports are scanned images, so their trades can't be read automatically. Open them on the official site.</p>
      <ul class="plain">${d.paper.map(x => `<li>${H.esc(x.filed || '')} · ${H.esc(x.member)}${x.state ? ` (${H.esc(x.state)})` : ''} · <a href="${H.esc(link(x.url))}" target="_blank" rel="noopener noreferrer">Report ↗</a></li>`).join('')}</ul></div>` : ''}
    <p class="mu small-print">${H.esc(d.note)} <a href="#/insiders">Company insider trades →</a></p>`;
}
