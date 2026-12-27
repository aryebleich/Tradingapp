// All my money: accounts at other investment firms, linked through Akoya (AKO-01, src/wealth/akoya.js).
const kind = s => (/^(ira|cd|hsa|401k|403b|529)$/.test(s) ? s.replace('ira', 'IRA').replace('cd', 'CD').replace('hsa', 'HSA').replace('k', '(k)').replace('b', '(b)') : s === 'creditcard' ? 'credit card' : s.replace(/ira\b/g, 'IRA'));
export function firmsCard(a, { esc, money }) {
  const row = x => {
    const owed = x.type === 'credit' || x.type === 'loan', head = `<span><b>${esc(x.name)}</b> <span class="mu">${x.mask ? '••' + esc(x.mask) : ''} ${esc(kind(x.subtype || ''))}${x.holdings.length ? ` · ${x.holdings.length} holding${x.holdings.length === 1 ? '' : 's'} ▾` : ''}</span></span><b class="${owed ? 'neg' : ''}" dir="ltr">${x.balance == null ? '-' : money(owed ? -Math.abs(x.balance) : x.balance)}</b>`;
    if (!x.holdings.length) return `<div class="firmacct">${head}</div>`;
    return `<details class="firmacct"><summary>${head}</summary><div class="tablewrap"><table class="slim"><tr><th>Holding</th><th class="num">Shares</th><th class="num">Value</th></tr>${x.holdings.map(h => `<tr><td data-no-tr>${h.symbol ? `<a href="#/analyze?symbol=${encodeURIComponent(h.symbol)}">${esc(h.symbol)}</a> ` : ''}<span class="mu">${esc(h.name && h.name !== h.symbol ? h.name : '')}</span></td><td class="num" dir="ltr">${h.units == null ? '-' : esc(h.units.toLocaleString('en-US', { maximumFractionDigits: 4 }))}</td><td class="num" dir="ltr">${h.value == null ? '-' : money(h.value)}</td></tr>`).join('')}</table></div></details>`;
  };
  return `<div class="card" id="firms"><h2>Investments at other firms</h2>
    ${a.test ? '<p><span class="pill warn">Test accounts, visible only to you</span></p>' : ''}
    ${a.links.map(l => `<div class="bank"><div class="row" style="justify-content:space-between;align-items:center"><b>${esc(l.institution)}</b><button class="small ghost" data-firmoff="${l.id}">Unlink</button></div>
      ${l.status === 'reconnect' ? `<p class="err">This firm ended the access. <button class="small" data-firm="${esc(l.provider)}">Connect again</button></p>` : ''}${l.accounts.map(row).join('') || (l.status === 'reconnect' ? '' : '<p class="mu">Accounts are on their way. Press Refresh in a minute.</p>')}
      ${l.refreshedAt ? `<p class="mu small-print">Updated ${esc(new Date(l.refreshedAt).toLocaleString())}</p>` : ''}</div>`).join('')}
    ${a.providers.length ? `<h3>Link a firm</h3><div class="row firmpick">${a.providers.map(p => `<button type="button" class="ghost" data-firm="${esc(p.id)}">${esc(p.name)}</button>`).join('')}</div>` : ''}
    <div class="err" role="alert"></div><div class="ok" role="status"></div>
    <p class="mu small-print">You sign in on the firm's own page, through Akoya, and choose what to share. Brightolio can only look: it never sees your password, and can't trade or move money there. Unlink any time. If you already connected the same account another way, link it only once so it isn't counted twice.</p></div>`;
}
export function wireFirms(view, q, { $, $$, api, act, render }) {
  const box = $('#firms', view); if (!box) return;
  const err = $(':scope > .err', box), msg = q?.get('linked');
  if (msg) { $(msg === 'ok' ? ':scope > .ok' : ':scope > .err', box).textContent = msg === 'ok' ? 'Linked.' : msg.slice(0, 200); history.replaceState(null, '', location.pathname + location.search + '#/money'); }
  $$('[data-firm]', box).forEach(b => act(b, async () => { location.href = (await api('/akoya/start', { body: { provider: b.dataset.firm } })).url; return ''; }, err));
  $$('[data-firmoff]', box).forEach(b => act(b, async () => { if (!confirm('Unlink this firm? Its accounts leave this page and Brightolio can no longer read them.')) return ''; await api('/akoya/' + b.dataset.firmoff, { method: 'DELETE' }); render(); return ''; }, err));
}
