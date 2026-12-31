// Trade, Positions and Orders for the practice account and the brokerages other than Alpaca
// (Schwab, tastytrade, Tradier, TradeStation). The account is the one chosen in the side panel;
// Alpaca accounts get the full screens in trading.js.
import { chartLink } from '../symlinks.js';
import * as OK from '../orderkit.js';
import * as OD from './orderdesk.js';
import * as FX from '../fx.js';
import * as LD from './ladder.js';
import { scheduledFor, scheduledCells, wireScheduled, SCHEDULED_NOTE } from './when.js';
const acctName = async H => { const a = (await H.accounts(false, true)).find(x => x.id === H.state.account); return a ? H.acctLabel(a) : 'Paper account'; };
const badge = a => (a.viewOnly ? '<span class="pill viewonly">View only</span>' : a.live ? '<span class="pill warn">LIVE MONEY</span>' : '<span class="pill">Practice money</span>');
const failed = (view, title, e, H) => { view.innerHTML = `<h1>${title}</h1><div class="card"><p class="err">${H.esc(e.message)}</p><a href="#/brokers"><button type="button" class="ghost">Choose your brokerage</button></a></div>`; };

export async function trade(view, q, H) {
  const account = H.state.account;
  let a; try { a = await H.api('/account?account=' + account); } catch (e) { return failed(view, 'Trade', e, H); }
  const symbol = (q.get('symbol') || 'SPY').toUpperCase().replace(/[^A-Z0-9./-]/g, '').slice(0, 15) || 'SPY';
  const held = a.positions.find(p => p.symbol === symbol);
  view.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h1>Trade ${badge(a)}</h1><span class="mu">${H.esc(await acctName(H))}</span></div>
  ${FX.tapeHtml()}
  <div class="grid">
    ${H.ticketHtml(a, symbol, { tools: true })}
    <div>
      <div class="card"><h2>This account</h2><div class="stats acctstats"><div class="stat"><span>Cash</span><b>${H.money(a.cash)}</b></div><div class="stat"><span>Buying power</span><b>${H.money(a.buyingPower ?? a.cash)}</b></div><div class="stat"><span>Value</span><b>${H.money(a.equity)}</b></div></div>
        ${held ? `<p class="mu" style="margin-bottom:0">You hold <b>${Number.isInteger(+held.qty) ? (+held.qty).toLocaleString('en-US') : H.num(held.qty, 4)}</b> <span data-no-tr>${H.esc(symbol)}</span>, worth ${H.money(held.value)}.</p>` : ''}</div>
      <div class="card"><h2>Positions</h2>${a.positions.length ? `<div class="tablewrap"><table class="slim"><tr><th>Symbol</th><th class="num">Qty</th><th class="num">Value</th><th class="num">P/L</th></tr>${a.positions.slice(0, 12).map(p => `<tr data-held="${H.esc(p.symbol)}"><td><a href="#/trade?symbol=${encodeURIComponent(p.symbol)}" data-no-tr>${H.esc(p.symbol)}</a></td><td class="num">${Number.isInteger(+p.qty) ? (+p.qty).toLocaleString('en-US') : H.num(p.qty, 4)}</td><td class="num">${H.money(p.value)}</td><td class="num ${H.cls(p.pnl)}">${H.money(p.pnl)}</td></tr>`).join('')}</table></div><p style="margin-bottom:0"><a href="#/positions">All positions →</a></p>` : '<p class="mu" style="margin-bottom:0">Nothing held yet. Your first purchase shows up here.</p>'}</div>
      ${OD.toolsCard(symbol)}
      ${a.viewOnly ? '' : LD.ladderCard(symbol)}
      ${/^(paper)$/.test(account) ? '<p class="mu small-print">Charts, options and every order type on one screen come with an Alpaca account: switch the Trading mode to Live after you <a href="#/brokers">connect one</a>.</p>' : ''}
    </div>
  </div>`;
  H.wireQuickTicket(H.$('#ticket', view), view, a);
  if (a.positions.length) H.watchPositions?.(view, [account]);
  if (!a.viewOnly) LD.wireLadder(H.$('#ladderCard', view), { api: H.api, symbol, account, crypto: symbol.includes('/'), ticket: () => H.$('#ticket', view), onLeave: H.onLeave });
  FX.wireTape(H.$('.fx-tape', view), { api: H.api, symbols: [...a.positions.map(p => p.symbol).slice(0, 4), ...FX.TAPE], live: (syms, on, st) => FX.stream(syms, on, st, H.onLeave) });
}

export async function positions(view, q, H) {
  const account = H.state.account;
  let a; try { a = await H.api('/account?account=' + account); } catch (e) { return failed(view, 'Positions', e, H); }
  // The Total box and the sortable, filterable table come from posbox.js (also used by the Alpaca page).
  const [PB, PG] = await Promise.all([import('./posbox.js'), import('./posgroup.js')]);
  const rows = a.positions.map(p => ({ symbol: p.symbol, qty: +p.qty, avg: +p.avgPrice, price: +p.price, value: +p.value || 0, day: p.dayPl ?? null, pl: +p.pnl || 0, qtyAvailable: p.qtyAvailable ?? p.qty }));
  const t = PB.summarize(rows, { cash: a.cash == null ? null : +a.cash, equity: a.equity == null ? null : +a.equity });
  const grpP = PG.loadStrategies(H, account, rows), name = await acctName(H);
  view.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h1>Positions ${badge(a)}</h1><div class="row" style="gap:8px;align-items:center"><span class="mu">${H.esc(name)}</span>${PG.gearHtml}</div></div>
  ${a.viewOnly ? '<p class="banner viewonly-note"><b>View only.</b> You see these positions here. To trade them, use your broker\'s own app.</p>' : ''}
  ${PB.totalBox(H, t, { bp: a.buyingPower ?? null })}
  ${a.positions.length ? OD.priceLine(a.priceInfo) : ''}
  <div class="card${a.viewOnly ? ' viewonly-list' : ''}" id="posList"></div><div class="err" id="posErr"></div>
  <div class="card" id="posHist"></div>`;
  const wire = () => {
    H.$$('[data-later]', view).forEach(b => (b.onclick = async () => {
      const { closeLater } = await import('./when.js');
      const msg = await closeLater(H.api, { account, symbol: b.dataset.later, qty: +b.dataset.qty, live: !!a.live });
      if (msg) { const e = H.$('#posErr', view); e.className = 'ok'; e.textContent = msg; }
    }));
    H.$$('[data-close]', view).forEach(b => (b.onclick = async () => {
      const sym = b.dataset.close, p = rows.find(x => x.symbol === sym);
      b.disabled = true;
      try { if (await OK.closeSymbol(H.api, account, { ...p, pnl: p.pl }, { live: !!a.live, name })) H.render.soon(800); b.disabled = false; } // X-09: shows what is sold, cancels its open orders first
      catch (e) { b.disabled = false; H.$('#posErr', view).textContent = e.message; }
    }));
  };
  PB.mountHistory(H, H.$('#posHist', view), a.history || []);
  const mopts = { key: 'qp_pos_view', cash: +a.cash || 0, file: 'positions-' + account, bind: wire,
    actions: p => a.viewOnly ? `<span class="pill viewonly">View only</span> ${PG.detailBtn(H, p.symbol)} ${chartLink(p.symbol)}` : `${PG.detailBtn(H, p.symbol)} ${chartLink(p.symbol)} ${OK.quickBtn(p.symbol, 'Trade')} <button class="small ghost" data-close="${H.esc(p.symbol)}" data-qty="${p.qtyAvailable}">Close</button> <button class="small ghost" data-later="${H.esc(p.symbol)}" data-qty="${p.qty}">Close later</button>` };
  // After a close: the Total box from the rows that are left and the account's new cash.
  const totals = async left => {
    const x = await H.api('/account?light=1&account=' + encodeURIComponent(account)).catch(() => null), box = H.$('.posbox', view); if (!x || !box) return;
    box.outerHTML = PB.totalBox(H, PB.summarize(left, { cash: x.cash == null ? null : +x.cash, equity: x.equity == null ? null : +x.equity }), { bp: x.buyingPower ?? null });
  };
  // Positions grouped by strategy (POS-03).
  PG.mountWithStrategies(H, view, { rows, mopts, mount: PB.mountPositions, grp: await grpP, account, acctName: name, live: !!a.live, totals });
}

export async function orders(view, q, H) {
  const account = H.state.account;
  let list, sched; try { [list, sched] = await Promise.all([H.api('/orders?account=' + account), scheduledFor(H.api, account)]); } catch (e) { return failed(view, 'Orders', e, H); }
  const open = list.filter(o => o.orderId || /^(open|new|accepted|pending|partially_filled|filling|working|queued)/i.test(o.status || ''));
  const tab = q.get('status') === 'fills' ? 'fills' : q.get('status') === 'all' ? 'all' : q.get('status') === 'closed' ? 'closed' : open.length ? (q.get('status') || 'open') : 'all';
  const rows = tab === 'open' ? open : tab === 'closed' ? list.filter(o => !open.includes(o)) : list;
  const editable = OK.canEdit(account), syms = editable ? [...new Set(open.map(o => o.symbol))] : [];
  const sc = tab === 'closed' ? [] : sched; // scheduled orders sit with the open ones (Open and All)
  view.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h1>Orders</h1><div class="row" style="gap:10px;align-items:center"><span class="mu">${H.esc(await acctName(H))}</span>
    <div class="chips">${[['open', `Open (${open.length + sched.length})`], ['closed', 'Filled & closed'], ['all', 'All'], ['fills', 'Fills']].map(([k, t]) => `<a href="#/orders?status=${k}"><button type="button" class="${k === tab ? 'on' : ''}">${t}</button></a>`).join('')}</div></div></div>
  ${(() => {
    // Key numbers first: what is waiting, and today's fills by side (New York day).
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    const day = o => o.at && new Date(o.at).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) === today && /fill/i.test(o.status || '') && !o.orderId;
    const val = o => (+o.qty && +o.price ? +o.qty * +o.price : +o.notional || 0);
    const t = list.filter(day), sum = side => t.filter(o => o.side === side).reduce((a, o) => a + val(o), 0);
    return `<div class="stats ordkpis"><div class="stat"><span>Open orders</span><b>${open.length}</b>${sched.length ? `<small class="mu">+ ${sched.length} scheduled</small>` : ''}</div><div class="stat"><span>Filled today</span><b>${t.length}</b></div><div class="stat"><span>Bought today</span><b>${H.money(sum('buy'))}</b></div><div class="stat"><span>Sold today</span><b>${H.money(sum('sell'))}</b></div></div>`;
  })()}
  ${tab === 'fills' ? '<div class="card" id="fillsBox"></div>' : `${syms.length || account === 'paper' ? `<div class="row okcancel">${account === 'paper' ? '<button type="button" class="ghost small" id="walkGo">Walk a limit order</button><button type="button" class="ghost small" id="pairGo">Place two linked orders</button><button type="button" class="ghost small" id="condGo">Order on a condition</button>' : ''}${syms.length > 1 ? `<select id="cancelSym" aria-label="Cancel the open orders of one symbol"><option value="">Cancel one symbol…</option>${syms.map(s => `<option>${H.esc(s)}</option>`).join('')}</select>` : ''}${syms.length ? '<button type="button" class="danger small" id="cancelAll">Cancel all open</button>' : ''}</div>` : ''}${account === 'paper' ? '<div id="condList"></div>' : ''}<div class="card tablewrap"><table class="ordtable"><tr><th>Time</th><th>Symbol</th><th>Side</th><th class="num">Amount</th><th class="num">Price</th><th class="num">Value</th><th>Status</th><th>Price source</th><th></th></tr>
  ${sc.map(o => { const c = scheduledCells(o); return `<tr class="schedrow"><td>Runs ${H.esc(c.when)}</td><td><a href="#/trade?symbol=${encodeURIComponent(c.symbol)}" data-no-tr>${H.esc(c.symbol)}</a></td><td class="${c.side === 'sell' ? 'neg' : 'pos'}">${c.side === 'sell' ? 'Sell' : 'Buy'}</td><td class="num">${H.esc(c.amount)}</td><td class="num">${H.esc(c.price || '-')}</td><td class="num">-</td><td><span class="pill ${c.paused ? '' : 'warn'}">${H.esc(c.status)}</span></td><td class="mu small-print"><span class="pill">Scheduled</span> ${H.esc(c.note)}</td><td><a class="small" href="#/schedule">Edit</a> <button class="small ghost" data-scancel="${H.esc(String(c.id))}">Cancel</button></td></tr>`; }).join('')}
  ${rows.map(o => {
        const v = +o.qty && +o.price ? +o.qty * +o.price : null;
    const src = o.priceSource || (o.source && !o.orderId) ? `${H.esc(o.priceSource || 'Not recorded (an older fill)')}${o.at ? ` · ${new Date(o.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}` : o.orderId ? `${o.bracket ? `<b>${H.esc(o.bracket[0].toUpperCase() + o.bracket.slice(1))}</b>. ` : ''}Fills at the market price when it reaches yours` : o.reason ? H.esc(o.reason) : '';
    return `<tr><td>${o.at ? H.date(o.at) : '-'}</td><td>${o.spread ? 'Options spread' : `<a href="#/trade?symbol=${encodeURIComponent(o.symbol)}" data-no-tr>${H.esc(o.symbol)}</a>`}</td><td class="${o.side ? o.side === 'sell' ? 'neg' : 'pos' : ''}">${o.side ? o.side === 'sell' ? 'Sell' : 'Buy' : '-'}</td><td class="num">${o.qty ? (Number.isInteger(+o.qty) ? (+o.qty).toLocaleString('en-US') : H.num(o.qty, 4)) : o.notional ? H.money(o.notional) : '-'}</td><td class="num">${o.price ? H.money(o.price) : '-'}</td><td class="num">${v == null ? '-' : H.money(v)}</td><td>${OK.pill(o.status)}</td><td class="mu small-print"${o.source ? ` title="Placed from: ${H.esc(o.source)}"` : ''}>${src}</td><td><span class="okacts">${o.orderId ? `<button class="small ghost" data-pedit="${H.esc(String(o.orderId))}">Change</button> <button class="small ghost" data-pcancel="${H.esc(String(o.orderId))}">Cancel</button>` : ''}${o.bookId || (account !== 'paper' && o.id) ? ` <button class="small ghost" data-steps="${H.esc(String(o.bookId || o.id))}">Steps</button>` : ''}</span></td></tr>`;
  }).join('') || (sc.length ? '' : `<tr><td colspan="9" class="mu">${tab === 'open' ? 'No open orders.' : 'No orders yet.'} <a href="#/trade">Place a trade</a></td></tr>`)}
  </table></div><p class="mu small-print">The latest 50 orders of this account. A fill's price source is where its price came from (the practice account fills at that quote).${sc.length ? ' ' + SCHEDULED_NOTE : ''}</p>`}`;
  if (tab === 'fills') OK.fillsView(H.$('#fillsBox', view), H.api, account); // E-17
  const wipe = async symbol => { if (!await OK.ask({ title: symbol ? `Cancel the open orders for ${symbol}?` : 'Cancel all open orders?', html: `<p>${symbol ? 'Every open order for this symbol' : `All ${open.length} open orders`} in this account will be cancelled. Your positions stay.</p>`, ok: 'Cancel them', cancel: 'Keep them', danger: true })) return; try { await H.api('/orders/cancel', { body: { account, symbol } }); } catch (e) { return OK.ask({ title: 'Not cancelled', html: `<p>${H.esc(e.message)}</p>`, ok: '', cancel: 'Close' }); } H.render(); };
  if (H.$('#walkGo', view)) H.$('#walkGo', view).onclick = async () => { if (await (await import('./walk.js')).walkOrder(H, { symbol: open[0]?.symbol })) H.render(); };
  if (H.$('#pairGo', view)) H.$('#pairGo', view).onclick = async () => { if (await (await import('./linked.js')).linkedOrders(H, { symbol: open[0]?.symbol })) H.render(); };
  if (H.$('#condGo', view)) H.$('#condGo', view).onclick = async () => { if (await (await import('./conditional.js')).conditionalOrder(H, { symbol: open[0]?.symbol })) H.render(); }; // E-08
  if (H.$('#condList', view)) import('./conditional.js').then(m => m.conditionalList(H.$('#condList', view), H, tab)).catch(() => {});
  if (H.$('#cancelAll', view)) H.$('#cancelAll', view).onclick = () => wipe(''); if (H.$('#cancelSym', view)) H.$('#cancelSym', view).onchange = e => { const s = e.target.value; e.target.value = ''; if (s) wipe(s); };
  H.$$('[data-pedit]', view).forEach(b => (b.onclick = async () => { const o = list.find(x => String(x.orderId) === b.dataset.pedit); if (await OK.editOrder(H.api, account, { ...o, id: o.orderId })) H.render(); }));
  H.$$('[data-steps]', view).forEach(b => (b.onclick = () => OK.showSteps(H.api, account, b.dataset.steps)));
  H.$$('[data-pcancel]', view).forEach(b => H.act(b, async () => { await H.api('/paper/orders/' + b.dataset.pcancel, { method: 'DELETE' }); H.render(); return ''; }));
  wireScheduled(view, H.api, () => H.render());
}
