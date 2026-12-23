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

const cdf = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
// Black-Scholes value per share, the same formula as the server (src/trading/optionsdesk.js greeks).
export function optionValue(S, K, days, iv, type, r = 0.04) {
  const call = type === 'call', T = days / 365; if (!(T > 0) || !(iv > 0)) return Math.max(0, call ? S - K : K - S);
  const sq = Math.sqrt(T), d1 = (Math.log(S / K) + (r + iv * iv / 2) * T) / (iv * sq), d2 = d1 - iv * sq, disc = Math.exp(-r * T);
  return call ? S * cdf(d1) - K * disc * cdf(d2) : K * disc * cdf(-d2) - S * cdf(-d1);
}
// Profit or loss in dollars after a price move (%), some days, and a volatility change (points).
export function whatIf(c, spot, { side = 'buy', qty = 1, move = 0, days = 0, vol = 0 } = {}) {
  const iv = Math.max(1, (c.iv || 30) + vol) / 100, base = optionValue(spot, c.strike, c.dte, (c.iv || 30) / 100, c.type);
  // Measured from the model's own value today, so with every slider at zero the answer is zero.
  const v = optionValue(spot * (1 + move / 100), c.strike, Math.max(0, c.dte - days), iv, c.type), value = Math.max(0, c.mid + v - base);
  return { value, pnl: (side === 'sell' ? -1 : 1) * (value - c.mid) * 100 * qty };
}
