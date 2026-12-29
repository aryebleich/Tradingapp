// BRK-01: what brokers offer beyond trading (interest on cash, IRA match, currencies, foreign exchanges). The site never
// guesses a rate: published lists disagree and change often (docs/research/broker-perks.md), so a broker shows only after
// an admin copied its terms from the broker's own page, with the date and the link. A rate older than STALE_DAYS is hidden
// until it is checked again. The list is alphabetical; no broker can pay for a place in it.
import { siteGet, siteSet } from '../admin/site.js';
import { audit } from '../core/db.js';
import { nyTime } from '../core/time.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s }), KEY = 'broker_perks';
export const STALE_DAYS = 45;
// The broker, how its linked accounts are named, and the only web address its terms may be linked from.
export const BROKERS = {
  alpaca: { name: 'Alpaca', match: /alpaca/i, site: 'alpaca.markets' }, etrade: { name: 'E*TRADE', match: /e\*?trade/i, site: 'etrade.com' }, fidelity: { name: 'Fidelity', match: /fidelity/i, site: 'fidelity.com' }, firstrade: { name: 'Firstrade', match: /firstrade/i, site: 'firstrade.com' },
  ibkr: { name: 'Interactive Brokers', match: /interactive|ibkr/i, site: 'interactivebrokers.com' }, public: { name: 'Public', match: /\bpublic\b/i, site: 'public.com' }, robinhood: { name: 'Robinhood', match: /robinhood/i, site: 'robinhood.com' }, schwab: { name: 'Schwab', match: /schwab/i, site: 'schwab.com' },
  tastytrade: { name: 'tastytrade', match: /tasty/i, site: 'tastytrade.com' }, tradestation: { name: 'TradeStation', match: /tradestation/i, site: 'tradestation.com' }, vanguard: { name: 'Vanguard', match: /vanguard/i, site: 'vanguard.com' }, webull: { name: 'Webull', match: /webull/i, site: 'webull.com' },
};
const stored = () => { const v = siteGet(KEY, {}); return v && typeof v === 'object' ? v : {}; };
const age = (d, today) => Math.round((Date.parse(today) - Date.parse(d)) / 864e5), today = () => nyTime(Date.now()).day;
// Pure: what an admin typed, checked. null when the row is emptied.
export function cleanPerk(id, b, day = today()) {
  if (!Object.hasOwn(BROKERS, id)) throw bad('Unknown broker');
  const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n), num = (v, max, name) => { if (v === '' || v == null) return null; const x = +v; if (!(x >= 0 && x <= max)) throw bad(`${name}: enter a number from 0 to ${max}`); return Math.round(x * 100) / 100; };
  const p = { apy: num(b?.apy, 20, 'Interest on cash'), from: num(b?.from, 1e7, 'Cash that earns nothing'), needs: text(b?.needs, 160), ira: num(b?.ira, 20, 'IRA match'), iraNeeds: text(b?.iraNeeds, 160), currencies: text(b?.currencies, 160), foreign: text(b?.foreign, 160), url: text(b?.url, 300), checked: text(b?.checked, 10) };
  if (p.apy == null && p.ira == null && !p.currencies && !p.foreign) return null;
  let u; try { u = new URL(p.url); } catch { throw bad('Add the link to the broker\'s own page'); }
  const site = BROKERS[id].site; if (u.protocol !== 'https:' || u.username || u.port || !(u.hostname === site || u.hostname.endsWith('.' + site))) throw bad(`The link must be an https page on ${site}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.checked) || !Number.isFinite(Date.parse(p.checked)) || p.checked > day) throw bad('Enter the date you checked the page');
  return { ...p, url: u.href };
}
// Pure: a year of interest on `cash`, when only the part above `from` earns. Simple yearly rate, before tax.
export const yearly = (cash, p) => (p?.apy == null || !(cash > 0) ? null : Math.round(Math.max(0, cash - (p.from || 0)) * p.apy) / 100);
export function perkRows(list = stored(), day = today()) {
  return Object.entries(BROKERS).filter(([id]) => list[id]).map(([id, b]) => { const p = list[id], old = age(p.checked, day) > STALE_DAYS; return { id, name: b.name, ...p, ...(old ? { apy: null, from: null, ira: null } : {}), old }; }).sort((a, b) => a.name.localeCompare(b.name));
}
export function mine(accounts, rows) {
  return accounts.filter(a => a.counted && !a.error).map(a => { const p = rows.find(r => BROKERS[r.id].match.test(a.name) || (r.id === 'alpaca' && /^alpaca/.test(a.id))); return { name: a.name, cash: a.cash, broker: p?.name || null, yearly: yearly(a.cash, p) }; });
}
export const NOTE = 'Copied from each broker\'s own page on the date shown. Rates change without notice and can depend on a paid plan, a minimum or your account type, so check the page before you decide. Interest is an estimate at today\'s rate, before tax, not a promise. The list is alphabetical and no broker can pay for a place in it. Not a recommendation to open, move or close an account.';

export function perksAdmin() {
  const l = stored(), day = today();
  return { title: 'What brokers offer', about: `Members see a broker only after you copy its terms from its own page. A rate is hidden ${STALE_DAYS} days after the date you checked it. The switch is "What your brokers offer" under Tools across brokers.`, today: day,
    rows: Object.entries(BROKERS).map(([id, b]) => ({ id, name: b.name, site: b.site, ...(l[id] || {}), state: !l[id] ? 'Not filled in' : age(l[id].checked, day) > STALE_DAYS ? 'Check again' : 'Shown' })) };
}
export async function setPerk(admin, id, body, ip) {
  const p = cleanPerk(id, body), l = { ...stored() }; if (p) l[id] = p; else delete l[id];
  await siteSet(KEY, l); await audit(admin.id, 'broker_perks', { id, on: !!p, checked: p?.checked || null }, ip); return perksAdmin();
}
