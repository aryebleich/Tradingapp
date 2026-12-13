// INVEST-01 rank 3 (registry P-19): a fund picker. The member says what the money is for, how much, and
// whether they want ETFs (tradable here) or mutual funds; rules pick up to three funds from the fund table
// (src/wealth/invest.js FUNDS) and say why in plain words, and why the others ranked lower. Nothing is
// bought. Behind the Admin switch "Fund picker" (Admin → Security → Legal gates, LEGAL_REVIEW.md L-INV2,
// off by default): fund picks for one person are close to investment advice.
// The rules, in order: the fund must fit the goal; its minimum must fit the amount; then the lowest yearly
// cost wins, an index fund beats an actively managed one at the same cost, and a fund tracking the same
// thing as one the member already holds is marked, so they can see it would add nothing new.
import express from 'express';
import { requireUser, rateLimit } from '../core/auth.js';
import { legalGate } from '../core/legal-gates.js';
import { fundRows, CLOSEST_ETF } from './invest.js';
import { accountSummary } from '../trading/brokers.js';

export const GOALS = {
  growth: { name: 'Growth over many years', fits: h => /S&P 500|whole US stock market|whole world/i.test(h), about: 'Broad stock funds: the most growth over decades, with deep drops on the way (the S&P 500 fell about 50% in 2008-09).' },
  world: { name: 'Spread across the world', fits: h => /outside the US|whole world/i.test(h), about: 'Stocks in many countries, so one market is less of the whole.' },
  balanced: { name: 'Stocks and bonds in one fund', fits: h => /stocks and bonds|% stocks/i.test(h), about: 'One fund holding both, so drops are usually smaller than all-stock funds, and so is growth.' },
  income: { name: 'Regular income (dividends)', fits: h => /dividend/i.test(h), about: 'Companies that pay or raise dividends. Dividends can be cut, and the fund can still fall.' },
  steady: { name: 'Steadier money (bonds and T-bills)', fits: h => /bonds$|investment-grade bonds|Treasury bills/i.test(h) && !/stocks/i.test(h), about: 'Bonds and Treasury bills: smaller swings and lower returns. Bond funds can still lose value when rates rise.' },
};
const bad = m => Object.assign(new Error(m), { status: 400 });

// Pure: the ranked list for a goal. held: symbols the member owns.
export function pick({ goal, amount = 0, prefer = 'any', held = [] } = {}, funds = fundRows()) {
  const g = GOALS[goal];
  if (!g) throw bad('Pick a goal');
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt < 0 || amt > 1e9) throw bad('The amount must be between $0 and $1,000,000,000');
  if (!['any', 'etf', 'mutual'].includes(prefer)) throw bad('Pick ETFs, mutual funds or either');
  const heldSet = new Set(held.map(s => String(s).toUpperCase()));
  const heldHolds = new Map(funds.filter(f => heldSet.has(f.symbol)).map(f => [f.holds.split(':')[0].trim().toLowerCase(), f.symbol]));
  const rows = funds.filter(f => g.fits(f.holds)).map(f => {
    const why = [], against = [];
    const same = heldHolds.get(f.holds.split(':')[0].trim().toLowerCase());
    if (prefer === 'etf' && f.kind !== 'ETF') against.push('a mutual fund, and you asked for ETFs');
    if (prefer === 'mutual' && f.kind !== 'Mutual fund') against.push('an ETF, and you asked for mutual funds');
    if (f.min > amt) against.push(`its minimum is $${f.min.toLocaleString('en-US')}, more than $${amt.toLocaleString('en-US')}`);
    if (heldSet.has(f.symbol)) against.push('you already hold it');
    else if (same) against.push(`you already hold ${same}, which holds the same thing`);
    why.push(`costs ${f.cost}% a year (about $${(f.cost * 100).toFixed(2).replace(/\.00$/, '')} on $10,000)`);
    why.push(/^Index/.test(f.managed) ? 'an index fund: it follows a list of companies instead of a manager\'s picks' : 'actively managed: a manager picks, which usually costs more');
    why.push(f.min ? `$${f.min.toLocaleString('en-US')} minimum` : 'no minimum');
    why.push(f.kind === 'ETF' ? 'an ETF you can buy here' : CLOSEST_ETF[f.symbol] ? `a mutual fund (not sold here); the closest ETF here is ${CLOSEST_ETF[f.symbol][0]}` : 'a mutual fund (not sold here)');
    return { symbol: f.symbol, name: f.name, kind: f.kind, holds: f.holds, cost: f.cost, min: f.min, managed: f.managed, family: f.family, cost30y: f.cost30y, why, against, fits: !against.length };
  });
  const order = (a, b) => b.fits - a.fits || a.against.length - b.against.length || a.cost - b.cost || /^Index/.test(b.managed) - /^Index/.test(a.managed) || a.symbol.localeCompare(b.symbol);
  rows.sort(order);
  const top = rows.filter(r => r.fits).slice(0, 3);
  for (const r of rows) if (r.fits && !top.includes(r)) r.against.push(`fits too, but costs ${r.cost}% a year, no less than the picks above`);
  return {
    goal, goalName: g.name, about: g.about, amount: amt, prefer,
    picks: top, others: rows.filter(r => !top.includes(r)),
    rules: 'Funds that fit the goal, with a minimum you can meet, ranked by yearly cost (lowest first); an index fund beats an actively managed one at the same cost; funds you already hold, or that hold the same thing as one you hold, move down.',
    limits: 'Picked by fixed rules from a list of well-known funds, not from every fund there is. Costs and minimums are as each fund company published them in 2025. Not personal advice: it doesn\'t know your taxes, other savings or when you need the money. Nothing is bought.',
  };
}

export const fundPickerRouter = (() => {
  const r = express.Router();
  r.use(requireUser);
  r.get('/', (req, res) => res.json({ on: legalGate('fundPicker'), goals: Object.entries(GOALS).map(([id, g]) => ({ id, name: g.name })) }));
  r.post('/', async (req, res) => {
    if (!rateLimit('fundpicker:' + req.user.id, 30, 60e3)) return res.status(429).json({ error: 'Too many requests. Wait a minute and try again.' });
    if (!legalGate('fundPicker')) return res.status(403).json({ error: 'The fund picker is off. The owner turns it on in Admin → Security → Legal gates.', off: true });
    try {
      const b = req.body || {}, account = typeof b.account === 'string' ? b.account.slice(0, 64) : '';
      const held = account ? (await accountSummary(req.user.id, account).catch(() => ({ positions: [] }))).positions?.map(p => p.symbol) || [] : [];
      res.json(pick({ goal: b.goal, amount: b.amount, prefer: b.prefer || 'any', held }));
    } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Could not pick funds' }); }
  });
  return r;
})();
