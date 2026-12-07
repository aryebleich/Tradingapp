// AITOOLS-05 (registry A-17, docs/research/ai-tools.md rank 5): "Your holdings today" on #/brief. The
// market brief cut to the member's own practice holdings and watchlist: today's move for each, earnings
// in the next 7 days, the last day's headlines with their sources, and how each holding's sector fund
// moved. Facts listed, no AI and no advice. Free: it reads only the member's own account and watchlist.
import express from 'express';
import { requireUser, rateLimit } from '../core/auth.js';

// The sector names of src/wealth/portfoliorisk.js sectorOf, and the SPDR fund that stands in for each.
export const SECTOR_FUND = { Technology: 'XLK', Communication: 'XLC', 'Consumer discretionary': 'XLY', 'Consumer staples': 'XLP', 'Health care': 'XLV', Financials: 'XLF', Industrials: 'XLI', Energy: 'XLE', Materials: 'XLB', Utilities: 'XLU', 'Real estate': 'XLRE' };
export const NOTE = 'Facts about your own holdings and watchlist: prices, the earnings calendar and news headlines with their sources. Not advice; sector funds stand in for each sector.';
const r2 = x => (x == null || !Number.isFinite(+x) ? null : Math.round(+x * 100) / 100);

// positions: [{ symbol, value }]; watch: [symbol]; snaps: { SYM: { price, changePct } };
// earnings: [{ symbol, date, when }]; news: [{ headline, source, url, symbols, created_at }]; sectorOf: symbol → name.
export function buildMyBrief({ positions = [], watch = [], snaps = {}, earnings = [], news = [], sectorOf = () => null }) {
  const held = positions.filter(p => p.value > 0 && !String(p.symbol).includes('/')), heldSet = new Set(held.map(p => p.symbol));
  const symbols = [...new Set([...held.map(p => p.symbol), ...watch.filter(s => !String(s).includes('/'))])].slice(0, 30);
  const total = held.reduce((a, p) => a + p.value, 0);
  const rows = symbols.map(s => ({ symbol: s, held: heldSet.has(s), weightPct: heldSet.has(s) && total ? r2(held.find(p => p.symbol === s).value / total * 100) : null, price: r2(snaps[s]?.price), changePct: r2(snaps[s]?.changePct), sector: sectorOf(s) || null }));
  const want = new Set(symbols);
  const cal = earnings.filter(e => want.has(e.symbol)).sort((a, b) => a.date.localeCompare(b.date)).map(e => ({ symbol: e.symbol, date: e.date, when: e.when || '', held: heldSet.has(e.symbol) }));
  const seen = new Set(), heads = [];
  for (const n of [...news].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))) {
    const s = (n.symbols || []).find(x => want.has(x)); if (!s || seen.has(n.headline)) continue;
    seen.add(n.headline); heads.push({ symbol: s, title: n.headline, source: n.source || '', url: n.url, at: n.created_at });
    if (heads.length >= 12) break;
  }
  const sectors = [...new Set(rows.filter(r => r.held && SECTOR_FUND[r.sector]).map(r => r.sector))].map(name => ({ name, fund: SECTOR_FUND[name], changePct: r2(snaps[SECTOR_FUND[name]]?.changePct) }));
  const moved = rows.filter(r => r.changePct != null).sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
  const lines = [];
  if (moved.length) lines.push(`Biggest moves today: ${moved.slice(0, 3).map(r => `${r.symbol} ${r.changePct > 0 ? '+' : ''}${r.changePct}%`).join(', ')}.`);
  if (cal.length) lines.push(`Earnings in the next 7 days: ${cal.slice(0, 5).map(e => `${e.symbol} on ${e.date}${e.when ? ` (${e.when})` : ''}`).join(', ')}.`);
  if (heads.length) lines.push(`${heads.length} headline${heads.length === 1 ? '' : 's'} about your names in the last day.`);
  return { symbols: symbols.length, held: held.length, rows, earnings: cal, headlines: heads, sectors, lines, empty: !symbols.length };
}

export async function gatherMyBrief(userId) {
  const [{ accountSummary }, { getSetting }, { sectorOf }, D] = await Promise.all([import('../trading/brokers.js'), import('../core/settings.js'), import('./portfoliorisk.js'), import('../alpaca/data.js')]);
  const s = await accountSummary(userId, 'paper').catch(() => ({ positions: [] }));
  const watch = (await getSetting(userId, 'marketWatch', ['AAPL', 'MSFT', 'NVDA']) || []).map(String).filter(x => /^[A-Z][A-Z0-9.]{0,9}$/.test(x));
  const base = buildMyBrief({ positions: s.positions || [], watch, sectorOf });
  if (base.empty) return { ...base, dataEnabled: D.dataEnabled(), note: NOTE };
  const syms = base.rows.map(r => r.symbol), funds = base.sectors.map(x => x.fund);
  const today = new Date().toISOString().slice(0, 10), week = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  const [snaps, news, earnings] = await Promise.all([
    D.dataEnabled() ? D.snapshots([...syms, ...funds]).catch(() => ({})) : {},
    D.dataEnabled() ? D.news({ symbols: syms, limit: 30, start: new Date(Date.now() - 864e5).toISOString() }).catch(() => []) : [],
    import('../market/events.js').then(E => E.earningsCalendar(today, week, syms)).catch(() => null),
  ]);
  return { ...buildMyBrief({ positions: s.positions || [], watch, snaps, news, earnings: earnings || [], sectorOf }), dataEnabled: D.dataEnabled(), earningsAvailable: earnings != null, note: NOTE };
}

export const myBriefRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  r.get('/', async (req, res) => {
    if (!rateLimit('mybrief:' + req.user.id, 60, 3600e3)) throw Object.assign(new Error('Too many requests this hour'), { status: 429 });
    res.json(await gatherMyBrief(req.user.id));
  });
  return r;
})();
