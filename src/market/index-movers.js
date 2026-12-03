// Why the market moved today (MOVE-01): not just "the S&P 500 is up 0.8%", but which large companies moved it
// and the news about them. Index weights are licensed data, so this works from public facts instead: each large
// company's market value (shares outstanding from SEC filings × price) and today's move give the change in its
// market value. The companies whose value changed most are what moved a value-weighted index like the S&P 500.
import { evidence } from '../ai/ai-evidence.js';

const r2 = (x, d = 2) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);
const pct = x => `${x >= 0 ? '+' : ''}${(+x).toFixed(2)}%`;
const bn = x => `${x < 0 ? '-' : '+'}$${Math.abs(x / 1e9).toFixed(1)}B`;

// rows: [{ symbol, name, changePct, price, shares }] → the companies that moved most, by change in market value.
export function drivers(rows, { top = 5 } = {}) {
  const list = rows.filter(r => r.changePct != null && r.price > 0 && r.shares > 0).map(r => {
    const cap = r.price * r.shares, change = cap - cap / (1 + r.changePct / 100);
    return { symbol: r.symbol, name: r.name || r.symbol, changePct: r2(r.changePct), marketCap: Math.round(cap), valueChange: Math.round(change) };
  });
  const net = list.reduce((a, x) => a + x.valueChange, 0), gross = list.reduce((a, x) => a + Math.abs(x.valueChange), 0) || 1;
  const ranked = [...list].sort((a, b) => Math.abs(b.valueChange) - Math.abs(a.valueChange)).slice(0, top).map(x => ({ ...x, share: r2(Math.abs(x.valueChange) / gross * 100, 1) }));
  return { counted: list.length, net, ranked };
}

// Plain words for the panel, from the drivers and the headlines found.
export function explain(index, d, news = {}) {
  const dir = index.changePct >= 0 ? 'up' : 'down';
  const same = d.ranked.filter(x => Math.sign(x.valueChange) === Math.sign(index.changePct || 1));
  const lead = same.slice(0, 3).map(x => `${x.symbol} (${pct(x.changePct)})`);
  const headline = index.changePct == null ? 'No index price right now' : `The S&P 500 is ${dir} ${pct(index.changePct).replace(/^[+-]/, '')}${lead.length ? `, led by ${lead.join(', ')}` : ''}`;
  const lines = d.ranked.map(x => {
    const n = news[x.symbol]?.[0];
    return { ...x, text: `${x.name} ${x.changePct >= 0 ? 'gained' : 'lost'} ${pct(x.changePct).replace(/^[+-]/, '')}, about ${bn(x.valueChange)} of market value (${x.share}% of today's moves among the largest companies)${n ? `. In the news: "${n.headline}"` : '. No headline about it was found, so the reason isn\'t known.'}`, ...(n ? { news: { headline: n.headline, source: n.source, url: n.url } } : {}) };
  });
  return { headline, lines, summary: d.counted ? `Among the ${d.counted} largest US companies, market value changed by ${bn(d.net)} in total today.` : 'The company data (shares outstanding and today\'s prices) is not available right now, so the companies behind the move can\'t be shown.' };
}

// deps (for tests and the route): snapshots(symbols) → { SYM: { price, changePct } }, news(symbols) → [{ symbols, headline, source, url }],
// companies() → { SYM: { name, shares } }.
export async function whyMoved(deps, universe) {
  const syms = universe.slice(0, 40);
  const [snaps, co] = await Promise.all([deps.snapshots([...syms, 'SPY', 'QQQ']).catch(() => ({})), deps.companies(syms).catch(() => ({}))]);
  const rows = syms.map(s => ({ symbol: s, name: co[s]?.name, shares: co[s]?.shares, price: snaps[s]?.price, changePct: snaps[s]?.changePct }));
  const d = drivers(rows);
  const news = {};
  try { for (const n of (await deps.news(d.ranked.map(x => x.symbol))) || []) for (const s of n.symbols || []) if (d.ranked.some(x => x.symbol === s)) (news[s] ||= []).length < 2 && news[s].push(n); } catch {}
  const index = { symbol: 'SPY', changePct: snaps.SPY?.changePct != null ? r2(snaps.SPY.changePct) : null }, nasdaq = snaps.QQQ?.changePct != null ? r2(snaps.QQQ.changePct) : null;
  return { at: Date.now(), index, nasdaq, ...explain(index, d, news), counted: d.counted,
    note: 'Worked out from public data: shares outstanding from SEC filings and today\'s prices. The exact index weights are licensed, so this shows which large companies\' market value changed most, not exact index points. Information, not advice.',
    evidence: evidence({ by: 'rules', data: ['Today\'s prices', 'Shares outstanding (SEC filings)', 'News headlines'] }) };
}
