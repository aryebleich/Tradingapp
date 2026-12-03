// Portfolio fundamentals (VAL-02): what the member's holdings look like as businesses, next to the market.
// From SEC filings and today's prices (src/market/fundamentals.js screen): the value-weighted P/E (through earnings
// yield, so a few very high P/Es don't dominate; companies with losses are counted apart), earnings and revenue
// growth, net margin and the sector mix, beside the same figures for the 125 largest US companies weighted by
// market value (a stand-in for the S&P 500, whose exact weights are licensed). Information, not advice.
const r2 = (x, d = 1) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);

// items: [{ weight, pe, epsGrowth, revenueGrowth, netMargin }] → the weighted figures.
export function weighted(items) {
  const w = items.reduce((a, x) => a + x.weight, 0);
  if (!w) return { pe: null, lossShare: null, epsGrowth: null, revenueGrowth: null, netMargin: null };
  const prof = items.filter(x => x.pe > 0), pw = prof.reduce((a, x) => a + x.weight, 0);
  const ey = prof.reduce((a, x) => a + x.weight / x.pe, 0);
  const loss = items.filter(x => x.pe != null && !(x.pe > 0)).reduce((a, x) => a + x.weight, 0);
  const avg = k => { const l = items.filter(x => x[k] != null && Number.isFinite(x[k])), lw = l.reduce((a, x) => a + x.weight, 0); return lw ? l.reduce((a, x) => a + x.weight * x[k], 0) / lw : null; };
  return { pe: ey > 0 ? r2(pw / ey) : null, lossShare: r2(loss / w * 100), epsGrowth: r2(avg('epsGrowth')), revenueGrowth: r2(avg('revenueGrowth')), netMargin: r2(avg('netMargin')) };
}

// holdings: [{ symbol, value }] (long positions); rows: the screen's rows; sectorOf(symbol).
export function portfolioFundamentals(holdings, rows, sectorOf) {
  const by = new Map(rows.map(r => [r.symbol, r]));
  const long = holdings.filter(h => h.value > 0), total = long.reduce((a, h) => a + h.value, 0);
  const covered = long.filter(h => by.has(h.symbol));
  const mine = weighted(covered.map(h => ({ weight: h.value, ...pick(by.get(h.symbol)) })));
  const market = weighted(rows.filter(r => r.marketCap > 0).map(r => ({ weight: r.marketCap, ...pick(r) })));
  const sectors = {}, mkt = {}, capTotal = rows.reduce((a, r) => a + (r.marketCap > 0 ? r.marketCap : 0), 0);
  for (const h of long) sectors[sectorOf(h.symbol)] = (sectors[sectorOf(h.symbol)] || 0) + h.value;
  for (const r of rows) if (r.marketCap > 0) mkt[sectorOf(r.symbol)] = (mkt[sectorOf(r.symbol)] || 0) + r.marketCap;
  const names = [...new Set([...Object.keys(sectors), ...Object.keys(mkt)])];
  const mix = names.map(n => ({ sector: n, mine: r2(total ? (sectors[n] || 0) / total * 100 : 0), market: r2(capTotal ? (mkt[n] || 0) / capTotal * 100 : 0) }))
    .filter(x => x.mine || x.market).sort((a, b) => b.mine - a.mine || b.market - a.market);
  return {
    mine, market, mix,
    coverage: r2(total ? covered.reduce((a, h) => a + h.value, 0) / total * 100 : 0),
    holdings: covered.map(h => ({ symbol: h.symbol, weight: r2(h.value / total * 100), ...pick(by.get(h.symbol)) })).sort((a, b) => b.weight - a.weight),
    notCovered: long.filter(h => !by.has(h.symbol)).map(h => h.symbol),
    lines: explain(mine, market),
  };
}
const pick = r => ({ pe: r?.pe ?? null, epsGrowth: r?.epsGrowth ?? null, revenueGrowth: r?.revenueGrowth ?? null, netMargin: r?.netMargin ?? null });

// Plain words: how the holdings compare, never what to do about it.
export function explain(m, k) {
  const out = [];
  if (m.pe != null && k.pe != null) out.push(m.pe > k.pe * 1.15 ? `Your holdings cost more per dollar of profit than the market (P/E ${m.pe} vs ${k.pe}): the price assumes faster growth.` : m.pe < k.pe * 0.85 ? `Your holdings cost less per dollar of profit than the market (P/E ${m.pe} vs ${k.pe}).` : `Your holdings are valued about like the market (P/E ${m.pe} vs ${k.pe}).`);
  if (m.epsGrowth != null && k.epsGrowth != null) out.push(`Their earnings grew ${m.epsGrowth}% in the last fiscal year, against ${k.epsGrowth}% for the market.`);
  if (m.lossShare) out.push(`${m.lossShare}% of what you hold is in companies that lost money last year.`);
  return out;
}
