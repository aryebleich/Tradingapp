// Alpaca in one place (ALP-02): the mark, the yellow Alpaca button (black on Alpaca yellow, public/theme.css
// .alpbtn) and "Contact Alpaca", so every page shows Alpaca the same way. Alpaca runs the brokerage accounts;
// questions about an Alpaca account, its approval, transfers or statements go to Alpaca's own support.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const ALPACA_SUPPORT = 'https://alpaca.markets/support';
export const ALP_MARK = '<svg class="alp-mark" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M8 2h2v3h3V2h2v4.500c1.200.900 2 2.300 2 3.900V13h-3.500v9h-4v-7.200C7.400 14.300 6 12.400 6 10.200c0-1.600.800-2.900 2-3.700V2zm2 7.200a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/></svg>';

// A link styled as the Alpaca button. External links open in a new tab and say so to screen readers.
export function alpacaButton(label, href) {
  const ext = /^https?:/.test(href);
  return `<a href="${esc(href)}"${ext ? ' target="_blank" rel="noopener"' : ''}><button type="button" class="alpbtn">${ALP_MARK}<span>${esc(label)}</span>${ext ? '<span class="sr-only"> (opens Alpaca\'s site in a new tab)</span>' : ''}</button></a>`;
}
export const contactAlpacaButton = () => alpacaButton('Contact Alpaca', ALPACA_SUPPORT);

// Alpaca Connect's required authorization text (ALP-OAUTH-DISCLOSURE), shown right above the one button that
// sends the member to Alpaca's sign-in. Wording is Alpaca's, with Brightolio as the app name; do not change it without Alpaca's OK.
const DISCLOSURE = 'By allowing Brightolio to access your Alpaca account, you are granting Brightolio access to your account information and authorization to place transactions in your account at your direction. Alpaca does not warrant or guarantee that Brightolio will work as advertised or expected. Before authorizing, <a href="/terms" target="_blank" rel="noopener">learn more about Brightolio</a>.';

// The Alpaca panel (ACCT-01), the same on every page: the text above and one button. o is /alpaca/status oauth.
export function connectPanel(o, { date = v => new Date(v).toLocaleString(), title = 'Authorize Brightolio' } = {}) {
  const head = (h, sub, pill = '') => `<div class="alpc-head"><span class="alpc-mark">${ALP_MARK}</span><div><h2>${h}</h2><p class="mu">${sub}</p></div>${pill}</div>`;
  if (o?.connected) return `<section class="card alpconnect" id="alpPanel">${head(`Alpaca account${o.last4 ? ` ending ${esc(o.last4)}` : ''}`, `Connected${o.at ? ` since ${esc(date(o.at))}` : ''}`, `<span class="pill ${o.live ? 'warn' : ''}">${o.live ? 'LIVE MONEY' : 'Paper'}</span>`)}
    <div class="alpc-act"><a href="#/trade"><button type="button">Trade</button></a><button type="button" class="ghost" id="oauthGo">Sign in again</button><button type="button" class="ghost" id="oauthOff">Disconnect</button></div><div class="err"></div>
    <p class="mu small-print">Disconnecting deletes Alpaca's access key from Brightolio and stops trading through it here. Open orders and positions stay at Alpaca. ${DISCLOSURE}</p></section>`;
  if (!o?.enabled) return `<section class="card alpconnect" id="alpPanel">${head(title === 'Authorize Brightolio' ? 'Link your Alpaca account' : title, 'Linking is not open yet. Your Alpaca account works on its own until then.')}</section>`;
  return `<section class="card alpconnect" id="alpPanel">${head(title, 'Link the Alpaca account you already have. It takes about a minute.')}
    <ul class="alpc-points"><li>You sign in on Alpaca's own site. We never see your password.</li><li>See your balances, positions and orders here, and trade from Brightolio.</li><li>Disconnect any time.</li></ul>
    <p class="alpc-legal">${DISCLOSURE}</p>
    <div class="alpc-act"><button type="button" id="oauthGo" class="alpbtn">${ALP_MARK}<span>Authorize with Alpaca</span></button></div><div class="err"></div></section>`;
}
// H: act, api, render, updateBadge (optional).
export function wireConnect(view, H) {
  view.querySelector('.connmsg')?.scrollIntoView({ block: 'center' }); // Back keeps the old scroll position
  const go = view.querySelector('#oauthGo'), off = view.querySelector('#oauthOff'), err = view.querySelector('#alpPanel .err');
  if (go) H.act(go, async () => {
    const { url } = await H.api('/alpaca/oauth/start');
    markConnectTry();
    addEventListener('pageshow', e => { if (e.persisted) H.render(); }, { once: true });
    location.href = url;
  }, err);
  if (off) H.act(off, async () => {
    if (!confirm('Disconnect this Alpaca account from Brightolio? Open orders and positions stay at Alpaca.')) return;
    await H.api('/alpaca/oauth', { method: 'DELETE' }); H.updateBadge?.(true); H.render();
  }, err);
}


// How a Connect sign-in ended (ALP-CONNECT-02). The server sends only a code; these are the words.
export const CONNECT_ERRORS = {
  denied: 'You did not approve access at Alpaca, so nothing was linked. You can try again any time.',
  app: 'Linking is not open yet. Nothing was linked and nothing is wrong with your Alpaca account. Please try again later.',
  expired: 'That sign-in took too long or was already used. Please connect again.',
  signin: 'Sign in to Brightolio in this browser first, then connect again. Nothing was linked.',
  other: 'This sign-in was started from a different Brightolio login. Nothing was linked. Connect again from the login you want to use.',
  busy: 'Alpaca did not answer. Nothing was linked. Please try again in a few minutes.',
  noaccess: 'Alpaca accepted the sign-in but did not give access to the account. Nothing was linked. Check at Alpaca that the account is approved and open, then try again.',
  kind: 'Alpaca opened a different kind of account (practice instead of real money, or the other way round). Nothing was linked. Please try again.',
  failed: 'Alpaca could not finish the sign-in. Nothing was linked. Please try again.',
};
const TRIED = 'qp_alpaca_try';
// Some errors stay on Alpaca's own page and never send the member back, so we only notice that they
// left for Alpaca and returned without an answer (within 30 minutes, in the same tab).
export const markConnectTry = () => { try { sessionStorage.setItem(TRIED, String(Date.now())); } catch {} };
export function connectBanner(q, { connected = false } = {}) {
  let at = 0; try { at = +sessionStorage.getItem(TRIED) || 0; sessionStorage.removeItem(TRIED); } catch {}
  if (q.get('connected')) return '<div class="banner connmsg" role="status">Your Alpaca account is connected.</div>';
  const err = q.get('error');
  if (err) return `<div class="banner err connmsg" role="alert">${Object.hasOwn(CONNECT_ERRORS, err) ? CONNECT_ERRORS[err] : CONNECT_ERRORS.failed}</div>`;
  if (!at || connected || Date.now() - at > 30 * 60e3) return '';
  return `<div class="banner connmsg" role="status">Your Alpaca sign-in did not finish, so nothing was linked. If Alpaca showed an error, linking may not be open yet; your Alpaca account is fine. You can try again later.</div>`;
}
