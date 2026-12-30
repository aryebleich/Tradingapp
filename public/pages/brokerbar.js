// BROK-01: the broker picker on Trade, Positions and Orders, and those two pages for all brokers at once
// (#/positions?broker=all, #/orders?broker=all). Data: src/ext/brokerhub.js.
const SHORT = { alpaca: 'Al', tradier: 'Tr', tastytrade: 'tt', schwab: 'CS', tradestation: 'TS', paper: 'P', coinbase: 'Co', etrade: 'E*', fidelity: 'Fi', firstrade: 'Ft', ibkr: 'IB', public: 'Pu', robinhood: 'Rh', vanguard: 'Va', webull: 'We' };
/** A broker's mark: its letters in our own style. Brokers' logos are their trademarks, so they are not copied here. */
export const logo = (id, esc) => `<span class="bk-logo" data-bk="${esc(/^alpaca/.test(id) ? 'alpaca' : SHORT[id] ? id : 'other')}" aria-hidden="true">${esc(/^alpaca/.test(id) ? 'Al' : SHORT[id] || String(id).slice(0, 2))}</span>`;
/** Makes an account the one in view, on this device, and opens a page (or draws this one again). */
export function pickAccount(H, id, page) {
  H.state.account = id; try { localStorage.setItem('qp_account', id); if (id !== 'paper') localStorage.setItem('qp_live_account', id); } catch { /* private window */ }
  const to = '#/' + (page || location.hash.slice(2).split('?')[0]);
  H.render.navKey = null; if (location.hash === to) H.render(); else location.hash = to; return '';
}
/** Chips over the page: All brokers (Positions, Orders) and every connected account. Nothing with only one account. */
export async function brokerBar(view, page, H, all = false) {
  const list = (await H.accounts(false, true)).filter(a => a.connected); if (list.length < 2 || !view.isConnected) return;
  const el = document.createElement('nav'); el.className = 'chips bk-bar'; el.setAttribute('aria-label', 'Broker');
  const chip = (id, name, on, title) => `<button type="button" data-pick="${H.esc(id)}" class="${on ? 'on' : ''}" aria-pressed="${on}"${title ? ` title="${H.esc(title)}"` : ''}>${H.esc(name)}</button>`;
  el.innerHTML = (page === 'trade' || list.length < 3 && !all ? '' : chip('all', 'All brokers', all)) + list.map(a => chip(a.id, a.id === 'paper' ? 'Paper' : a.name, !all && a.id === H.state.account, a.viewOnly ? 'View only' : a.id === 'paper' ? 'Practice money' : a.live ? 'Real money' : 'Test money')).join('') + '<a href="#/brokers" class="bk-more">Brokers</a>';
  const first = view.firstElementChild; if (first?.querySelector('h1') || first?.matches('h1')) first.after(el); else view.prepend(el);
  H.$$('[data-pick]', el).forEach(b => (b.onclick = () => { if (b.dataset.pick === 'all') location.hash = `#/${page}?broker=all`; else pickAccount(H, b.dataset.pick, page === 'positions' ? 'positions?broker=one' : page); }));
}
const time = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const lockedNote = (d, page) => (d.locked.length ? `<p class="banner">The free plan shows one broker here. Pro shows ${d.locked.length} more. <a href="#/funding">See Pro</a> or show ${d.locked.map(a => `<button type="button" class="link" data-one="${a.id}" data-page="${page}"></button>`).join(', ')}</p>` : '');
const wireLocked = (view, d, page, H) => H.$$('[data-one]', view).forEach((b, i) => { b.textContent = d.locked[i].name; b.onclick = () => { location.hash = `#/${page}?broker=all&account=${encodeURIComponent(b.dataset.one)}`; }; });
const qtyText = (H, n) => (Number.isInteger(+n) ? (+n).toLocaleString('en-US') : H.num(n, 4));
const nothing = '<div class="card"><div class="empty"><b>No broker is connected.</b><a href="#/brokers">Connect a broker</a></div></div>';
const VIEW = 'qp_bk_group', bySym = () => { try { return localStorage.getItem(VIEW) === 'symbol'; } catch { return false; } };

let stale = false; // POS-08: something was closed or bought since the last read, so the server's 15 second copy is skipped once
export async function allPositions(view, q, H) {
  const { esc, money, cls } = H, pick = q.get('account'), ask = new URLSearchParams({ ...(pick ? { account: pick } : {}), ...(stale ? { fresh: 1 } : {}) }).toString(), d = await H.api('/broker-hub/positions' + (ask ? '?' + ask : '')), sym = bySym(); stale = false;
  const link = s => (/^[A-Z][A-Z0-9.\/-]{0,14}$/.test(s) ? `<a href="#/stock?symbol=${encodeURIComponent(s)}" data-no-tr>${esc(s)}</a>` : `<span data-no-tr>${esc(s)}</span>`);
  const stat = (t, v, c = '') => `<div class="stat"><span>${t}</span><b class="${c}">${v}</b></div>`;
  const group = g => `<section class="card bk-group" data-g="${esc(g.id)}"><div class="bk-gh">${logo(g.broker === 'snap' ? g.name : g.broker, esc)}<div><h2>${esc(g.name)}</h2><span class="mu">${g.viewOnly ? 'View only' : g.live ? 'Real money' : 'Test money'}${g.counted ? '' : g.currency === 'USD' ? ' · already counted in another account' : ` · in ${esc(g.currency)}, not in the total`}</span></div><div class="num"><b>${g.error ? '-' : g.currency === 'USD' ? money(g.equity) : `${esc(g.currency)} ${Math.round(g.equity).toLocaleString('en-US')}`}</b><button type="button" class="small ghost" data-open="${esc(g.id)}">${g.viewOnly ? 'Open' : 'Open to trade'}</button></div></div>
      ${g.error ? `<p class="err" role="alert">${esc(g.error)}</p>` : g.positions.length ? `<div class="tablewrap"><table><tr><th>Symbol</th><th class="num">Quantity</th><th class="num">Average cost</th><th class="num">Price</th><th class="num">Value</th><th class="num">Profit or loss</th></tr>${g.positions.map(p => `<tr data-held="${esc(p.symbol)}" data-held-acct="${esc(g.id)}"><td>${link(p.symbol)}</td><td class="num">${qtyText(H, p.qty)}</td><td class="num">${money(p.avg)}</td><td class="num">${money(p.price)}</td><td class="num">${money(p.value)}</td><td class="num ${cls(p.pnl)}">${money(p.pnl)}</td></tr>`).join('')}</table></div>` : '<p class="mu">No positions here.</p>'}</section>`;
  view.innerHTML = `<div class="row bk-head"><h1>Positions</h1><div class="row bk-row"><div class="chips" role="group" aria-label="Group by"><button type="button" data-v="broker" class="${sym ? '' : 'on'}" aria-pressed="${!sym}">By broker</button><button type="button" data-v="symbol" class="${sym ? 'on' : ''}" aria-pressed="${sym}">By symbol</button></div><button type="button" class="small ghost" id="bkRef">Refresh</button><button type="button" class="small ghost pg-gear" id="bkGear" aria-haspopup="dialog" title="Positions settings" aria-label="Positions settings"><span aria-hidden="true">⚙</span></button></div></div>
  ${lockedNote(d, 'positions')}${!d.groups.length ? nothing : `<div class="card"><div class="stats">${stat(d.mode === 'practice' ? 'Total, test money' : 'Total', money(d.total.equity))}${stat('In positions', money(d.total.value))}${stat('Cash', money(d.total.cash))}${stat('Open profit or loss', money(d.total.pnl), cls(d.total.pnl))}</div></div>
  ${sym ? `<section class="card"><h2>Holdings</h2>${d.bySymbol.length ? `<div class="tablewrap"><table><tr><th>Symbol</th><th class="num">Quantity</th><th class="num">Value</th><th class="num">Share of total</th><th class="num">Profit or loss</th><th>Held at</th></tr>${d.bySymbol.map(h => `<tr data-held="${esc(h.symbol)}"><td>${link(h.symbol)}</td><td class="num">${qtyText(H, h.qty)}</td><td class="num">${money(h.value)}</td><td class="num">${h.share.toFixed(1)}%</td><td class="num ${cls(h.pnl)}">${money(h.pnl)}</td><td>${esc(h.at.join(', '))}</td></tr>`).join('')}</table></div>` : '<p class="mu">No positions yet.</p>'}${d.groups.filter(g => g.error).map(g => `<p class="err" role="alert">${esc(g.name)}: ${esc(g.error)}</p>`).join('')}</section>` : d.groups.map(group).join('')}
  <p class="mu small-print">Prices are the ones each broker sent at ${time(d.at)}. They can be delayed.</p>`}`;
  H.watchPositions?.(view, d.groups.filter(g => !g.error).map(g => g.id), { before: () => { stale = true; } }); // POS-08
  wireLocked(view, d, 'positions', H); H.$('#bkGear', view).onclick = async () => { try { if (await (await import('./posgroup.js')).openSettings(H)) H.render(); } catch (e) { alert(e.message); } };
  H.$$('[data-v]', view).forEach(b => (b.onclick = () => { try { localStorage.setItem(VIEW, b.dataset.v); } catch { /* private window */ } H.render(); }));
  H.$$('[data-open]', view).forEach(b => (b.onclick = () => pickAccount(H, b.dataset.open, 'positions?broker=one')));
  H.$('#bkRef', view).onclick = async e => { e.target.disabled = true; await H.api('/broker-hub/positions?fresh=1').catch(() => {}); H.render(); };
}

export async function allOrders(view, q, H) {
  const { esc, money } = H, pick = q.get('account'), all = q.get('status') === 'all', d = await H.api('/broker-hub/orders' + (pick ? '?account=' + encodeURIComponent(pick) : '')), open = d.orders.filter(o => o.open), rows = all ? d.orders : open;
  const at = o => (o.price ? money(o.price) : o.limit ? `Limit ${money(o.limit)}` : o.stop ? `Stop ${money(o.stop)}` : '-');
  view.innerHTML = `<div class="row bk-head"><h1>Orders</h1><div class="chips" role="group" aria-label="Which orders"><button type="button" data-s="open" class="${all ? '' : 'on'}" aria-pressed="${!all}">Open (${open.length})</button><button type="button" data-s="all" class="${all ? 'on' : ''}" aria-pressed="${all}">All</button></div></div>
  ${lockedNote(d, 'orders')}${d.accounts.filter(a => a.error).map(a => `<p class="banner err" role="alert">${esc(a.name)}: ${esc(a.error)}</p>`).join('')}
  ${!d.accounts.length ? nothing : `<div class="card tablewrap">${rows.length ? `<table><tr><th>Time</th><th>Broker</th><th>Symbol</th><th>Side</th><th class="num">Quantity</th><th class="num">Price</th><th>Status</th><th></th></tr>${rows.map(o => `<tr><td>${o.at ? H.date(o.at) : '-'}</td><td>${esc(o.broker)}</td><td data-no-tr>${esc(o.symbol || 'Options spread')}</td><td class="${o.side === 'sell' ? 'neg' : 'pos'}">${o.side ? (o.side === 'sell' ? 'Sell' : 'Buy') : '-'}</td><td class="num">${o.qty ? qtyText(H, o.qty) : o.notional ? money(o.notional) : '-'}</td><td class="num">${at(o)}</td><td><span class="pill ${o.open ? 'warn' : ''}">${esc(o.status)}</span></td><td><button type="button" class="small ghost" data-open="${esc(o.account)}">Open</button></td></tr>`).join('')}</table>` : `<div class="empty"><b>${all ? 'No orders yet.' : 'No open orders.'}</b><a href="#/trade">Place a trade</a></div>`}</div>
  <p class="mu small-print">The latest 50 orders of each broker, read at ${time(d.at)}. Practice orders are under Paper.</p>`}`;
  wireLocked(view, d, 'orders', H);
  H.$$('[data-s]', view).forEach(b => (b.onclick = () => { location.hash = `#/orders?broker=all${pick ? '&account=' + encodeURIComponent(pick) : ''}${b.dataset.s === 'all' ? '&status=all' : ''}`; }));
  H.$$('[data-open]', view).forEach(b => (b.onclick = () => pickAccount(H, b.dataset.open, 'orders')));
}
