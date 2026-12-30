// SNAP-01: more brokers for Pro members, linked on SnapTrade's own page (src/ext/snaptrade.js), and the review that
// every order in those accounts needs before it is sent.
const KEY = 'qp_snap';
/** Back from the broker's sign-in: /app?snap=…&status=…&connection_id=… becomes a tidy address, finished below. */
export function takeReturn() {
  const q = new URLSearchParams(location.search); if (!q.get('snap')) return;
  try { sessionStorage.setItem(KEY, JSON.stringify({ state: q.get('snap'), status: q.get('status') || '', connection: q.get('connection_id') || '', at: Date.now() })); } catch { /* the page says it was not linked */ }
  // In the Android app, #/brokers alone opens the app's own screen, and the link would never be finished here.
  history.replaceState(null, '', /BrightolioApp\//.test(navigator.userAgent) ? '/app#/brokers?web=1' : '/app#/brokers');
}
async function finish(H, box) {
  let v = null; try { v = JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY); } catch { /* nothing waiting */ }
  if (!v || Date.now() - v.at > 10 * 60e3) return;
  box.innerHTML = '<div class="banner" role="status">Finishing the link with your broker…</div>';
  try {
    let r; for (let i = 0; i < 5; i++) { r = await H.api('/snaptrade/finish', { body: { state: v.state, status: v.status, connection: v.connection } }); if (!r.wait) break; await new Promise(ok => setTimeout(ok, 2500)); }
    if (r.wait) throw new Error('The broker has not confirmed the link yet. Please link it again in a few minutes.');
    box.innerHTML = `<div class="banner" role="status">${H.esc(r.broker)} is linked${r.trade ? '' : ', to view'}. Balances can take a few minutes to appear.</div>`;
  } catch (e) { box.innerHTML = `<div class="banner err" role="alert">${H.esc(e.message)}</div>`; }
}
export async function snapCard(slot, H) {
  const msg = document.createElement('div'), body = document.createElement('div'); slot.replaceChildren(msg, body);
  await finish(H, msg);
  const d = await H.api('/snaptrade').catch(() => null); if (!d?.on || !slot.isConnected) { if (!msg.innerHTML) slot.replaceChildren(); return; }
  draw(body, d, H); // new links start in the finder (addbroker.js, BROK-02)
}
function draw(box, d, H) {
  if (!d.links.length) { box.replaceChildren(); return; }
  const { esc, money } = H, link = l => `<div class="snaplink" data-l="${esc(l.id)}"><div class="libhead"><h3>${esc(l.broker)}</h3><span class="pill ${l.broken ? 'warn' : l.trade ? 'pos' : 'viewonly'}">${l.broken ? 'Sign in again' : l.trade ? 'View and trade' : 'View only'}</span></div>
      ${l.accounts.map(a => `<div class="snapacct" data-a="${esc(a.id)}"><div class="row" style="justify-content:space-between;gap:8px"><span>${esc(a.name)}${a.mask ? ` <span class="mu">…${esc(a.mask)}</span>` : ''}${a.paper ? ' <span class="pill">Practice</span>' : ''}</span><b class="snapsum">${l.broken ? '-' : '…'}</b></div><div class="snapord"></div></div>`).join('') || '<p class="mu">Your broker is still sending the accounts. Tap Refresh in a minute.</p>'}
      <div class="row" style="gap:8px;flex-wrap:wrap">${l.broken ? `<button type="button" data-again="${esc(l.slug)}" data-access="${l.trade ? 'trade' : 'read'}">Reconnect</button>` : ''}<button type="button" class="ghost" data-off>Remove</button></div><div class="err"></div></div>`;
  box.innerHTML = `<section class="card snapcard"><div class="row" style="justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0">Linked through SnapTrade</h2><button type="button" class="ghost small" id="snapRef">Refresh</button></div>
    ${d.note ? `<p class="mu small-print">${esc(d.note)}</p>` : ''}
    <p class="mu">See accounts at other brokers next to your own here and, where the broker allows it, trade in them.</p>
    ${d.links.map(link).join('')}
</section>`;
  const go = async body => { location.href = (await H.api('/snaptrade/start', { body })).url; return 'Opening the sign-in…'; };
  if (H.$('#snapRef', box)) H.act(H.$('#snapRef', box), async () => { draw(box, await H.api('/snaptrade/refresh', { body: {} }), H); return ''; });
  for (const el of H.$$('.snaplink', box)) {
    H.act(H.$('[data-off]', el), async () => { if (!confirm('Remove this broker link? Brightolio will no longer see or trade in its accounts. Nothing changes at your broker.')) return ''; await H.api('/snaptrade/' + el.dataset.l, { method: 'DELETE' }); draw(box, await H.api('/snaptrade'), H); return ''; });
    const again = H.$('[data-again]', el); if (again) H.act(again, () => go({ broker: again.dataset.again, access: again.dataset.access }));
    if (!again) for (const a of H.$$('.snapacct', el)) account(a, H, money, esc);
  }
}
async function account(el, H, money, esc) {
  const id = el.dataset.a, sum = H.$('.snapsum', el), ord = H.$('.snapord', el), q = '?account=' + encodeURIComponent(id);
  await H.api('/account' + q + '&light=1').then(s => { sum.textContent = money(s.equity); }).catch(e => { sum.textContent = '-'; ord.innerHTML = `<p class="err">${esc(e.message)}</p>`; });
  const open = (await H.api('/orders' + q).catch(() => [])).filter(o => o.canCancel && o.id);
  if (!open.length || !el.isConnected) return;
  ord.innerHTML = open.map((o, i) => `<div class="row snapopen" style="justify-content:space-between;gap:8px"><span>${o.side === 'sell' ? 'Sell' : 'Buy'} ${esc(String(o.qty ?? ''))} <span data-no-tr>${esc(o.symbol)}</span>${o.stop ? ' stop ' + money(o.stop) : ''}${o.limit ? (o.stop ? ', limit ' : ' at ') + money(o.limit) : ''} · ${esc(o.status)}</span><button type="button" class="ghost small" data-c="${i}">Cancel</button></div>`).join('') + '<div class="err"></div>';
  H.$$('[data-c]', ord).forEach(b => H.act(b, async () => { await H.api('/snaptrade/cancel', { body: { account: id, id: open[+b.dataset.c].id } }); b.closest('.snapopen').remove(); return 'Cancel request sent.'; }));
}
/** The review of one order. Resolves with its one-time token when the member confirms, or null. */
export function confirmOrder(r, esc) {
  return new Promise(done => {
    const d = document.createElement('dialog'), row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`, n = 'Not known';
    d.className = 'secure snapreview';
    d.innerHTML = `<form method="dialog"><h2>Confirm this order</h2><p class="mu">${esc(r.broker)}${r.live ? ' · <b class="warn">Real money</b>' : ' · Practice account'}</p>
      <dl>${row('Order', `${r.side === 'sell' ? 'Sell' : 'Buy'} ${esc(String(r.qty))} <span data-no-tr>${esc(r.symbol)}</span>`)}${row('Type', r.type === 'stop' ? `Stop at ${esc(r.stop)} · ${esc(r.tif)}` : r.type === 'stop_limit' ? `Stop at ${esc(r.stop)}, limit ${esc(r.price)} · ${esc(r.tif)}` : r.type === 'limit' ? `Limit at ${esc(r.price)} · ${esc(r.tif)}` : 'Market')}
        ${row(r.type === 'stop' ? 'Amount at your stop' : r.limit ? 'Amount at your limit' : 'Estimated amount', esc(r.amount))}${row('Estimated commission', r.fees ? esc(r.fees) : n)}${r.fx ? row('Estimated currency fee', esc(r.fx)) : ''}
        ${row(r.side === 'sell' ? 'Estimated proceeds' : 'Estimated total', r.total ? esc(r.total) : n)}${row('Estimated cash left', r.cash ? esc(r.cash) : n)}</dl>
      ${r.note ? `<p class="warnbox">${esc(r.note)}</p>` : ''}
      <p class="mu small-print">Commission and cash left are your broker's estimates. ${r.stop ? `The order waits at your broker until the price reaches your stop.${r.type === 'stop' ? ' It then trades at the market price, which can be well past your stop.' : ' It then becomes a limit order, which may not fill.'} ` : r.limit ? '' : `The amount uses the last price, ${esc(r.price)}; a market order can fill at a different one. `}This review is good for ${esc(String(r.minutes))} minutes.</p>
      <div class="row" style="justify-content:flex-end;gap:8px;margin-top:14px"><button class="ghost" value="no">Cancel</button><button value="yes" class="${r.side === 'sell' ? 'danger' : ''}">Confirm and ${r.side === 'sell' ? 'sell' : 'buy'}</button></div></form>`;
    document.body.append(d); d.onclose = () => { d.remove(); done(d.returnValue === 'yes' ? r.token : null); }; d.showModal();
  });
}
