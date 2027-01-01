// SNAP-01: more brokers for Pro members, linked on SnapTrade's own page (src/ext/snaptrade.js), and the review that
// every order in those accounts needs before it is sent.
const KEY = 'qp_snap';
const APP = () => /BrightolioApp\//.test(navigator.userAgent), wait = ms => new Promise(ok => setTimeout(ok, ms));
/** Back from the broker's sign-in: /app?snap=…&status=…&connection_id=… becomes a tidy address, finished below. */
export async function takeReturn() {
  const raw = location.search.slice(1).replace(/\?/g, '&'), q = new URLSearchParams(raw); if (!q.get('snap')) return; // a second "?" where "&" belongs
  const v = { state: q.get('snap'), status: q.get('status') || '', connection: q.get('connection_id') || '', at: Date.now() };
  // Started in the Android app, but this is a browser tab: only the app is surely signed in as the member.
  if (q.get('from') === 'app' && !APP() && /Android/i.test(navigator.userAgent)) await handBack(raw);
  try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch { /* the page says it was not linked */ }
  // In the Android app, #/brokers alone opens the app's own screen, and the link would never be finished here.
  history.replaceState(null, '', APP() ? '/app#/brokers?web=1' : '/app#/brokers');
}
/** Chrome opens an app only after a tap, so the tab asks for one. Resolves when the member would rather go on here. */
function handBack(raw) {
  return new Promise(go => {
    const d = document.createElement('dialog'); d.className = 'secure snapback';
    d.innerHTML = '<h2>One more step</h2><p>Go back to the Brightolio app to finish linking your broker.</p><p><a class="btnlink"><button type="button">Open the Brightolio app</button></a></p><p class="mu small-print">Until you do, the account is not linked.</p><button type="button" class="ghost">Finish in this browser instead</button>';
    const q = [...new URLSearchParams(raw)].filter(([k]) => /^[a-z_]{1,30}$/i.test(k)).sort((a, b) => (b[0] === 'snap') - (a[0] === 'snap')).map(([k, x]) => `${k}=${encodeURIComponent(x)}`).join('&'); // the app looks for "snap=" first
    d.querySelector('a').href = `intent://${location.host}/app?${q}#Intent;scheme=https;package=com.brightolio.app;end`;
    d.querySelector('button.ghost').onclick = () => d.close(); d.oncancel = e => e.preventDefault();
    d.onclose = () => { d.remove(); go(); };
    document.body.append(d); d.showModal();
  });
}
// What happened stands at the top of Brokers (#snapMsg), where the member lands, and survives the page being drawn again.
let note = null, busy = false;
const put = () => { const b = document.getElementById('snapMsg'); if (b) b.innerHTML = note && Date.now() - note.at < 120e3 ? note.html : ''; };
const say = (html, err = false) => { note = html && { at: Date.now(), html: `<div class="banner${err ? ' err' : ''}"${err ? ' role="alert"' : ''}>${html}</div>` }; put(); };
const here = () => /^#\/brokers/.test(location.hash);
async function finish(H) {
  let v = null; try { v = JSON.parse(sessionStorage.getItem(KEY)); } catch { /* nothing waiting */ }
  const forget = () => { try { sessionStorage.removeItem(KEY); } catch { /* private mode */ } };
  if (!v) return null;
  if (Date.now() - v.at > 25 * 60e3) { forget(); return null; }
  say('Finishing the link with your broker…');
  for (let i = 0; i < 12; i++) {
    try {
      const r = await H.api('/snaptrade/finish', { body: { state: v.state, status: v.status, connection: v.connection } });
      if (!r.wait) { forget(); return r; }
    } catch (e) { if ([400, 402, 403, 409].includes(e.status)) { forget(); say(H.esc(e.message), true); return null; } } // no answer: asked again
    if (!here()) return null; // finished when the member comes back to the page
    if (i === 3) say('Your broker is still confirming the link. This can take a minute…');
    await wait(3000);
  }
  say('Your broker has not confirmed the link yet. Your sign-in is kept for a few minutes. <button type="button" class="small ghost" id="snapAgain">Try again</button>', true);
  const b = document.getElementById('snapAgain'); if (b) b.onclick = () => H.render();
  return null;
}
/** A link without accounts yet: the page reads again by itself for three minutes; after that the server does. */
async function follow(H, name) {
  const loading = () => say(`Your accounts are still loading from ${H.esc(name)}. This page checks again by itself, so there is nothing to do.`);
  loading();
  for (let i = 0; i < 18; i++) {
    await wait(i < 3 ? 5000 : 10000); if (!here()) return;
    const d = await H.api('/snaptrade/refresh', { body: {} }).catch(() => null), l = d?.links?.find(x => x.broker === name);
    if (d && !l) { say(''); return; }
    if (l?.accounts.length) { say(`${H.esc(name)} is linked. Your accounts are below. Balances can take a few minutes to appear.`); H.render(); return; }
    if (l && !l.loading) { say(l.broken ? `${H.esc(name)} needs you to sign in again. Use Reconnect below.` : none(H, name), true); return; }
  }
  say(`${H.esc(name)} is linked, but it has not sent your accounts yet. We keep checking, and they show up here as soon as they arrive.`);
}
const none = (H, name) => `${H.esc(name)} shared no investment account, only another kind, such as a bank account. Sign in with the login that has your investment account, or choose it when ${H.esc(name)} asks what to share.`;
export async function snapCard(slot, H) {
  put();
  const mine = !busy; if (mine) busy = true;
  try {
    const r = mine ? await finish(H) : null;
    if (r) {
      if (r.accounts) { say(`${H.esc(r.broker)} is linked${r.trade ? '' : ', to view'}. ${r.accounts === 1 ? 'Your account is' : 'Your accounts are'} below. Balances can take a few minutes to appear.`); busy = false; H.render(); return; }
      if (r.other) say(none(H, r.broker), true);
    }
    const d = await H.api('/snaptrade').catch(() => null); if (!d?.on || !slot.isConnected) { slot.replaceChildren(); return; }
    draw(slot, d, H); // new links start in the finder (addbroker.js, BROK-02)
    const l = mine && !r?.other && d.links.find(x => x.loading); if (l) await follow(H, l.broker);
  } finally { if (mine) busy = false; }
}
function draw(box, d, H) {
  if (!d.links.length) { box.replaceChildren(); return; }
  const { esc, money } = H, link = l => `<div class="snaplink" data-l="${esc(l.id)}"><div class="libhead"><h3>${esc(l.broker)}</h3><span class="pill ${l.broken ? 'warn' : l.trade ? 'pos' : 'viewonly'}">${l.broken ? 'Sign in again' : l.trade ? 'View and trade' : 'View only'}</span></div>
      ${l.accounts.map(a => `<div class="snapacct" data-a="${esc(a.id)}"><div class="row" style="justify-content:space-between;gap:8px"><span>${esc(a.name)}${a.mask ? ` <span class="mu">…${esc(a.mask)}</span>` : ''}${a.paper ? ' <span class="pill">Practice</span>' : ''}</span><b class="snapsum">${l.broken ? '-' : '…'}</b></div><div class="snapord"></div></div>`).join('') || `<p class="mu">Your accounts are still loading from ${esc(l.broker)}.</p>`}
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
