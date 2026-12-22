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

// Alpaca Connect's required authorization text (ALP-OAUTH-DISCLOSURE), shown before the member is sent to
// Alpaca's sign-in. Wording is Alpaca's, with Brightolio as the app name; do not change it without Alpaca's OK.
export const OAUTH_DISCLOSURE = `<div id="oauthAuth" class="oauth-auth" role="region" aria-labelledby="oauthAuthTitle" hidden>
  <h3 id="oauthAuthTitle">Authorize Brightolio</h3>
  <p>By allowing Brightolio to access your Alpaca account, you are granting Brightolio access to your account information and authorization to place transactions in your account at your direction. Alpaca does not warrant or guarantee that Brightolio will work as advertised or expected. Before authorizing, <a href="/terms" target="_blank" rel="noopener">learn more about Brightolio</a>.</p>
  <div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" id="oauthGo" class="alpbtn">${ALP_MARK}<span>Authorize</span></button><button type="button" id="oauthCancel" class="ghost">Cancel</button></div>
</div>`;
