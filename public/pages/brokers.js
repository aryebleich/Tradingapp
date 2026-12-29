// Choose your brokerage: Alpaca (suggested), Schwab, tastytrade, Tradier and TradeStation.
import { alpacaButton, contactAlpacaButton } from '../alpaca-ui.js';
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

async function brokers(view, q) {
  const [list, accounts] = await Promise.all([H.api('/brokerages'), H.api('/accounts')]);
  const alpaca = accounts.find(a => a.id === 'alpaca');
  view.innerHTML = `
  <div class="pagehead"><div><h1>Brokerages</h1><p class="mu" style="margin:4px 0 0">Brightolio works with the brokerage you prefer. Connect the account you already have, or open a new one: we suggest Alpaca (commission-free, opens in minutes inside the app). Connect as many as you like; each shows up in the account pickers, so alerts, strategies, pairs and the S&amp;P 500 plan can send orders to any of them.</p></div></div>
  ${q.get('connected') ? `<div class="banner">Connected. Your ${H.esc(list.find(b => b.id === q.get('connected'))?.name || 'brokerage')} account is ready.</div>` : ''}
  ${q.get('error') ? `<div class="banner err" role="alert">${WHY[Object.hasOwn(WHY, q.get('error')) ? q.get('error') : 'failed']}</div>` : ''}
  <div class="libgrid">
    <div class="card lib suggested"><div class="libhead"><h3>Alpaca <span class="pill">Suggested</span></h3>${alpaca?.connected ? `<span class="pill pos">Connected${alpaca.live ? ' · live' : ''}</span>` : '<span class="pill">Not connected</span>'}</div>
      <p class="about">The easiest start: open a new commission-free account right here, sign in to an Alpaca account you have, or use API keys. Stocks, ETFs, options and crypto, with fractional shares.</p>
      <div class="row" style="gap:8px;flex-wrap:wrap">${alpacaButton(alpaca?.connected ? 'Manage' : 'Open or connect Alpaca', '#/account')}${contactAlpacaButton()}</div></div>
    ${list.map(b => `
    <div class="card lib" data-b="${b.id}"><div class="libhead"><h3>${H.esc(b.name)}</h3>${b.connected ? `<span class="pill pos">Connected${b.live ? ' · live' : ' · test'}${b.account ? ' · …' + H.esc(b.account) : ''}</span>` : '<span class="pill">Not connected</span>'}</div>
      <p class="about">${H.esc(b.about)}</p>
      ${b.connected ? `<div class="sum mu" style="font-size:var(--t-sm)">Loading balance…</div><div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="ghost" data-dis>Disconnect</button></div><div class="err"></div>`
        : b.kind === 'token' ? `<form>${b.fields.map(f => f.type === 'checkbox' ? `<label class="chk2"><input type="checkbox" name="${f.k}"> ${H.esc(f.label)}</label>` : `<label>${H.esc(f.label)}<input name="${f.k}" type="${f.secret ? 'password' : 'text'}" autocomplete="off"></label>`).join('')}<button>Connect ${H.esc(b.name)}</button><div class="err"></div></form>`
        : b.available ? `${b.id === 'tradestation' ? '<label class="chk2"><input type="checkbox" data-sim> Use the TradeStation simulator</label>' : ''}<button type="button" data-oauth>Sign in with ${H.esc(b.name)}</button><div class="err"></div>`
        : `<p class="mu" style="font-size:var(--t-sm)">Not available yet on this server: the owner needs to register a ${H.esc(b.name)} developer app first.</p>`}
    </div>`).join('')}
  </div>
  <div id="snapSlot"></div>
  <p class="mu" style="font-size:var(--t-xs)">Keys and tokens are encrypted before they are stored, and you can disconnect at any time (also revoke access at the broker). Orders on these brokerages are whole shares only. Live accounts trade real money.</p>`;
  import('./snap.js').then(m => m.snapCard(H.$('#snapSlot', view), H)).catch(() => {}); // SNAP-01
  for (const card of H.$$('[data-b]', view)) {
    const id = card.dataset.b, f = H.$('form', card);
    if (f) H.act(H.$('button', f), async () => { const r = await H.api(`/brokerages/${id}/connect`, { body: H.form(f) }); H.render.soon(900); return `Connected (${r.live ? 'live' : 'test'} account)`; });
    if (H.$('[data-oauth]', card)) H.act(H.$('[data-oauth]', card), async () => { location.href = (await H.api(`/brokerages/${id}/start`, { body: { sim: !!H.$('[data-sim]', card)?.checked } })).url; return 'Opening sign-in…'; });
    if (H.$('[data-dis]', card)) {
      H.act(H.$('[data-dis]', card), async () => { if (!confirm('Disconnect this brokerage? Strategies and alerts using it will stop sending orders there.')) return ''; await H.api(`/brokerages/${id}`, { method: 'DELETE' }); H.render(); return ''; });
      H.api(`/brokerages/${id}/summary`).then(s => { H.$('.sum', card).innerHTML = `Equity <b>${H.money(s.equity)}</b> · cash ${H.money(s.cash)} · ${s.positions.length} position${s.positions.length === 1 ? '' : 's'}`; })
        .catch(e => { H.$('.sum', card).innerHTML = `<span class="err">${H.esc(e.message)}</span>`; });
    }
  }
}
