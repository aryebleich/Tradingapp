// Brokers (BROK-01): the accounts you linked with their balance and when they last answered, the one that opens first,
// and a card for every broker with its state and what it supports. Data: src/ext/brokerhub.js.
import { logo, pickAccount } from './brokerbar.js';
import { alpacaButton, contactAlpacaButton } from '../alpaca-ui.js';
import { finder, choosePage, brokerPage, connectHtml, wireConnect } from './addbroker.js'; // BROK-02
let H; // helpers from app.js
// Why a Schwab or TradeStation sign-in did not finish (codes from src/ext/routes.js).
export const WHY = {
  denied: 'You did not approve access, so nothing was linked. You can try again any time.',
  expired: 'That sign-in took too long or was already used. Please connect again.',
  signin: 'Sign in to Brightolio in this browser first, then connect again. Nothing was linked.',
  other: 'This sign-in was started from a different Brightolio login. Nothing was linked. Connect again from the login you want to use.',
  busy: 'The brokerage did not answer. Nothing was linked. Please try again in a few minutes.',
  noaccess: 'The brokerage did not share an account. Nothing was linked. Connect again and choose the account to share.',
  failed: 'The brokerage could not finish the sign-in. Nothing was linked. Please try again.',
};

export function registerBrokers(routes, helpers) {
  H = helpers;
  routes.brokers = brokers;
}
const STATE = { connected: ['pos', 'Connected'], action: ['warn', 'Needs action'] };
const clock = t => { const d = Date.now() - t; return d < 90e3 ? 'just now' : d < 3600e3 ? `${Math.round(d / 60e3)} min ago` : new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
const can = (c, name) => { const word = v => (v === 'trade' ? '<b class="bk-yes">Trade</b>' : v === 'view' ? 'View only' : '<span class="mu">No</span>'); return `<dl class="bk-can" aria-label="What works with ${H.esc(name)} here"><div><dt>Stocks and ETFs</dt><dd>${word(c.stocks)}</dd></div><div><dt>Options</dt><dd>${word(c.options)}</dd></div><div><dt>Crypto</dt><dd>${word(c.crypto)}</dd></div><div><dt>Accounts</dt><dd>${c.live ? 'Real' : ''}${c.live && c.test ? ' and practice' : ''}</dd></div><div class="wide"><dt>Orders</dt><dd>${H.esc(c.orders)}</dd></div></dl>`; };

async function brokers(view, q) {
  if (q.get('add')) return brokerPage(view, q.get('add'), H);
  if (q.has('choose')) return choosePage(view, H);
  const { esc, money } = H, d = await H.api('/broker-hub'), linked = d.accounts.filter(a => a.id !== 'paper'), $ = s => H.$(s, view);
  const acct = a => `<li class="bk-acct${a.viewOnly ? ' vo' : ''}" data-a="${esc(a.id)}">${logo(a.broker === 'snap' ? a.name : a.broker, esc)}
      <div class="bk-who"><b>${esc(a.name)}</b><span class="bk-pills">${a.id === 'paper' ? '<span class="pill">Practice money</span>' : a.viewOnly ? '<span class="pill viewonly">View only</span>' : `<span class="pill ${a.live ? 'warn' : ''}">${a.live ? 'Real money' : 'Test money'}</span>`}${a.isDefault ? ' <span class="pill pos">Opens first</span>' : ''}${a.confirm && !a.viewOnly ? ' <span class="pill">You confirm each order</span>' : ''}</span><span class="mu bk-sync" role="status">${a.id === 'paper' ? 'Always ready' : 'Checking…'}</span></div>
      <div class="num bk-val"><b>${a.id === 'paper' ? '' : '…'}</b><span class="mu"></span></div>
      <div class="bk-do"><button type="button" class="small ghost" data-go2="positions">Positions</button><button type="button" class="small ghost" data-go2="orders">Orders</button>${a.viewOnly ? '' : '<button type="button" class="small" data-go2="trade">Trade</button>'}</div></li>`;
  const card = b => { const [tone, word] = STATE[b.status], on = b.accounts.length > 0; return `
    <article class="card lib bk-card${b.suggested ? ' suggested' : ''}" data-b="${b.id}" aria-labelledby="bk-${b.id}"><div class="libhead"><div class="bk-name">${logo(b.id, esc)}<h3 id="bk-${b.id}">${esc(b.name)}</h3></div><span class="pill ${tone}">${word}${on && b.last4 ? ' · …' + esc(b.last4) : ''}</span></div>
      <p class="about">${esc(b.about)}</p>${can(b.can, b.name)}
      ${b.id === 'alpaca' ? `<div class="row bk-row">${alpacaButton(on ? 'Manage' : 'Open or connect Alpaca', '#/account')}${contactAlpacaButton()}</div>`
        : `${on && b.renewBy ? `<p class="${b.status === 'action' ? 'warnbox' : 'mu small-print'}">${b.renewBy < Date.now() ? 'The sign-in has expired. Sign in again to keep using it.' : `Sign in again by ${esc(new Date(b.renewBy).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }))}.`}</p>` : ''}
        ${b.kind === 'token' && b.status !== 'action' ? '' : connectHtml(b, true, esc)}
        ${on ? '<div class="row bk-row"><button type="button" class="ghost small" data-dis>Disconnect</button></div><div class="err" role="alert"></div>' : ''}`}</article>`; };
  const err = q.get('error'), opts = d.accounts.map(a => `<option value="${esc(a.id)}" ${a.id === (d.chosen || H.state.account) ? 'selected' : ''}>${esc(a.name)}${a.id === 'paper' ? '' : a.viewOnly ? ' (view only)' : a.live ? ' (real money)' : ' (test money)'}</option>`).join('');
  view.innerHTML = `
  <div class="pagehead"><div><h1>Brokers</h1><p class="mu" style="margin:4px 0 0">Every account you trade or watch, in one place.</p></div></div>
  <div id="snapMsg" role="status"></div>
  ${q.get('connected') ? `<div class="banner" role="status">Connected. Your ${esc(d.brokers.find(b => b.id === q.get('connected'))?.name || 'brokerage')} account is ready.</div>` : ''}
  ${err ? `<div class="banner err" role="alert">${WHY[Object.hasOwn(WHY, err) ? err : 'failed']}</div>` : ''}
  ${d.broken.length ? `<div class="banner err" role="alert">${esc(d.broken.join(' and '))} ${d.broken.length === 1 ? 'needs' : 'need'} you to sign in again. Use Reconnect below.</div>` : ''}
  <div id="bkAdd"><section class="card ab-wait"><h2>Add a broker</h2><p class="mu">Loading…</p></section></div>
  <section class="card" aria-labelledby="bkMine"><div class="bk-top"><div><h2 id="bkMine">Your accounts</h2><p class="abbig" id="bkTotal" ${linked.length ? '' : 'hidden'}>…</p><p class="mu small-print" id="bkNote"></p></div>
      ${linked.length ? '<div class="row bk-row"><a href="#/positions?broker=all"><button type="button" class="ghost small">All positions</button></a><a href="#/orders?broker=all"><button type="button" class="ghost small">All orders</button></a><button type="button" class="ghost small" id="bkRef">Refresh</button></div>' : ''}</div>
    <ul class="bk-list">${d.accounts.map(acct).join('')}</ul>${linked.length ? '' : '<p class="mu">Add a broker above and it shows here with its balance.</p>'}
    ${linked.length ? `<label class="bk-def">Open this account first<select id="bkDef">${opts}</select><span class="mu small-print" role="status">On every device, until you pick another account there.</span></label>` : ''}</section>
  ${d.brokers.some(b => b.accounts.length) ? `<h2 class="bk-h">Your connections</h2>
  <div class="libgrid">${d.brokers.filter(b => b.accounts.length).map(card).join('')}</div>` : ''}
  <div id="snapSlot"></div>
  <p class="mu small-print">"View only" options show with their value; trade them at your broker. Keys and sign-ins are encrypted, and you can disconnect at any time (also end the access at the broker). Real accounts trade real money.</p>`;
  H.api('/broker-guide').then(g => view.isConnected && $('#bkAdd') && finder($('#bkAdd'), g, H)).catch(e => { if ($('#bkAdd')) $('#bkAdd').innerHTML = `<section class="card"><h2>Add a broker</h2><p class="err" role="alert">${esc(e.message)}</p></section>`; });
  import('./snap.js').then(m => m.snapCard($('#snapSlot'), H)).catch(() => {}); // SNAP-01
  for (const li of H.$$('.bk-acct', view)) H.$$('[data-go2]', li).forEach(b => (b.onclick = () => pickAccount(H, li.dataset.a, b.dataset.go2 === 'positions' ? 'positions?broker=one' : b.dataset.go2)));
  const load = async fresh => {
    const r = await H.api('/broker-hub/balances' + (fresh ? '?fresh=1' : '')); if (!view.isConnected) return;
    for (const a of r.accounts) {
      const li = H.$$('.bk-acct', view).find(x => x.dataset.a === a.id); if (!li) continue;
      const usd = !a.currency || a.currency === 'USD', sync = H.$('.bk-sync', li);
      H.$('.bk-val b', li).textContent = a.equity == null ? '-' : usd ? money(a.equity) : `${a.currency} ${Math.round(a.equity).toLocaleString('en-US')}`;
      H.$('.bk-val span', li).textContent = a.equity == null ? '' : `${usd ? money(a.cash) + ' cash · ' : ''}${a.count} holding${a.count === 1 ? '' : 's'}`;
      sync.className = a.error ? 'bk-sync err' : 'mu bk-sync'; sync.textContent = a.error ? `${a.error}${a.syncedAt ? ` Last answer: ${clock(a.syncedAt)}.` : ''}` : `Updated ${clock(a.syncedAt)}${a.counted === false ? (usd ? ' · already counted in another account' : ' · not in the total') : ''}`;
    }
    const t = $('#bkTotal'); if (t) t.textContent = r.total ? money(r.total.equity) : '-';
    $('#bkNote').textContent = r.locked ? `One account. Pro adds ${r.locked} more to the total.` : r.total ? `${r.mode === 'practice' ? 'Test money' : 'Real money'} in ${r.in} account${r.in === 1 ? '' : 's'}` : '';
  };
  if (linked.length) load().catch(e => { $('#bkNote').textContent = e.message; $('#bkTotal').textContent = '-'; });
  if ($('#bkRef')) $('#bkRef').onclick = async e => { e.target.disabled = true; try { await load(true); } catch (x) { $('#bkNote').textContent = x.message; } e.target.disabled = false; };
  if ($('#bkDef')) $('#bkDef').onchange = async e => {
    const out = H.$('.bk-def [role=status]', view);
    try { await H.api('/broker-hub/default', { method: 'PUT', body: { account: e.target.value } }); await H.accounts(true); pickAccount(H, e.target.value); }
    catch (x) { out.className = 'err'; out.textContent = x.message; }
  };
  for (const el of H.$$('.bk-card', view)) {
    const id = el.dataset.b, dis = H.$('[data-dis]', el); wireConnect(el, id, H, () => H.render.soon(900));
    if (dis) H.act(dis, async () => {
      if (!confirm('Disconnect this broker? Strategies and alerts using it will stop sending orders there. Nothing changes at your broker.')) return '';
      await H.api(`/brokerages/${id}`, { method: 'DELETE' }); await H.accounts(true); if (H.state.account === id) return pickAccount(H, 'paper'); H.render(); return '';
    });
  }
}
