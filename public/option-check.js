// What to know before an options order (EARNW-01), shown in the review of every page that sends one, plus the
// what-if value of one contract for the sliders. The checks come from src/trading/optioncheck.js.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// legs: [{ symbol, side, qty }]. A failed check says so instead of looking like "nothing to worry about".
export async function optionCheck(api, legs) {
  try { return await api('/optdesk/precheck', { body: { legs: legs.map(l => ({ symbol: l.symbol, side: l.side, qty: +l.qty || 1 })) } }); } catch { return null; }
}
export function checkHtml(c) {
  if (!c) return '<p class="banner optcheck">We could not check the earnings date and time decay just now. Look them up before you send this.</p>';
  return `<div class="optcheck">${c.warnings.map(w => `<div class="banner ${w.level === 'warn' ? 'warn' : ''}" data-w="${esc(w.id)}"><b>${esc(w.title)}</b><p>${esc(w.text)}</p></div>`).join('')}
    <p class="mu small-print">${c.daysLeft} day${c.daysLeft === 1 ? '' : 's'} left.${c.decayText ? ` Time decay: ${esc(c.decayText.charAt(0).toLowerCase() + c.decayText.slice(1))}.` : ''}</p></div>`;
}

import { value } from './options-core.js';
export const optionValue = (S, K, days, iv, type) => value(S, K, days / 365, iv, type);
// Profit or loss in dollars after a price move (%), some days, and a volatility change (points).
export function whatIf(c, spot, { side = 'buy', qty = 1, move = 0, days = 0, vol = 0 } = {}) {
  const iv = Math.max(1, (c.iv || 30) + vol) / 100, base = optionValue(spot, c.strike, c.dte, (c.iv || 30) / 100, c.type);
  // Measured from the model's own value today, so with every slider at zero the answer is zero.
  const v = optionValue(spot * (1 + move / 100), c.strike, Math.max(0, c.dte - days), iv, c.type), value = Math.max(0, c.mid + v - base);
  return { value, pnl: (side === 'sell' ? -1 : 1) * (value - c.mid) * 100 * qty };
}
