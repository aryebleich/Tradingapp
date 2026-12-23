// Bracket templates (BRKT-01): the math shared by both tickets, the server and the tests.
// A template: { name, stopPct, targetPct, riskPct } where riskPct 0 leaves the number of shares to the member.
export const MAX_TEMPLATES = 8;
export const EXAMPLES = [{ name: 'Example: close', stopPct: 2, targetPct: 4, riskPct: 0.5 }, { name: 'Example: wide', stopPct: 5, targetPct: 10, riskPct: 1 }];
const n = (v, lo, hi, what) => { const x = Math.round(+v * 100) / 100; if (!(x >= lo && x <= hi)) throw Object.assign(new Error(`${what} must be from ${lo} to ${hi}%`), { status: 400 }); return x; };
export function cleanTemplate(t) {
  const name = String(t?.name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24);
  if (!name) throw Object.assign(new Error('Give each template a name'), { status: 400 });
  return { name, stopPct: n(t.stopPct, 0.1, 50, 'The stop'), targetPct: n(t.targetPct, 0.1, 500, 'The target'), riskPct: n(t.riskPct || 0, 0, 10, 'The risk') };
}
export function cleanTemplates(list) {
  if (!Array.isArray(list) || list.length > MAX_TEMPLATES) throw Object.assign(new Error(`Up to ${MAX_TEMPLATES} templates`), { status: 400 });
  const out = list.map(cleanTemplate);
  if (new Set(out.map(t => t.name.toLowerCase())).size !== out.length) throw Object.assign(new Error('Two templates have the same name'), { status: 400 });
  return out;
}
// Prices as an exchange takes them: cents, or four decimals under a dollar.
export const tick = p => (p < 1 ? Math.round(p * 1e4) / 1e4 : Math.round(p * 100) / 100);
// A template filled in at an entry price, for a buy or a short sale. Shares: the risk % of the account over the
// distance to the stop, never more than the money there is. qty null: no size in the template or no money figure.
export function planOf(t, { entry, side = 'buy', equity = 0, money = 0 }) {
  if (!(entry > 0)) return null;
  const s = side === 'sell' ? -1 : 1, stop = tick(entry * (1 - s * t.stopPct / 100)), target = tick(entry * (1 + s * t.targetPct / 100)), per = Math.abs(entry - stop);
  if (!(stop > 0) || !(target > 0) || !(per > 0)) return null;
  let qty = null, capped = false;
  if (t.riskPct > 0 && equity > 0) { qty = Math.floor(equity * t.riskPct / 100 / per + 1e-9); const most = Math.floor(money / entry + 1e-9); if (qty > most) { qty = Math.max(0, most); capped = true; } }
  return { stop, target, qty, capped };
}
// What a bracket would lose at the stop and make at the target, before costs.
export function outcome({ entry, stop, target, qty, side = 'buy' }) {
  const s = side === 'sell' ? -1 : 1, risk = (entry - stop) * s, reward = (target - entry) * s;
  return risk > 0 && reward > 0 && qty > 0 ? { loss: risk * qty, gain: reward * qty, rr: reward / risk } : null;
}
