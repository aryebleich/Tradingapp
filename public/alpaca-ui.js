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
