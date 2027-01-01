// SECT-01: the owner's on/off switch for every section of the app (Admin → Sections).
// A section that is off leaves the menu, tabs, search and links, and its address shows a short "not
// available" page. Only the page is hidden: saved data, orders, bots and jobs are never touched.
// The list is the same as the menu in public/app.js (test/sections.test.js compares the two).
import express from 'express';
import { siteGet, siteSet } from './site.js';
import { betaView, setBeta } from './beta.js'; // BETA-01
import { audit } from '../core/db.js';
import { rateLimit } from '../core/auth.js';

const KEY = 'sections_off';
// [group, [[entry, name, [[page, name], ...tabs]]]]. An entry without tabs is one page.
export const SECTIONS = [
  ['Home', [['dashboard', 'Home'], ['start', 'Get started'], ['trade', 'Trade'], ['positions', 'Positions'], ['aimanager', 'AI Portfolio Manager'], ['workspace', 'Workspace', [['workspace', 'Workspace (several charts)'], ['watchlists', 'Watchlists']]], ['brokers', 'Brokers', [['brokers', 'My brokers'], ['allbrokers', 'Every broker'], ['brightcash', 'Bright Cash']]], ['chart', 'Charts', [['chart', 'Chart'], ['marketreplay', 'Market replay']]], ['options', 'Options', [['options', 'Options desk'], ['optionslab', 'Options lab']]], ['funding', 'Plans & billing'], ['extras', 'My tools']]],
  ['Trading tools', [
    ['orders', 'Orders'],
    ['daytrader', 'Day trading hub'],
    ['active', 'Active trading desk'],
    ['short', 'Short selling'],
    ['tradetools', 'Planning tools'],
    ['text', 'Phone & text', [['text', 'Text commands'], ['hotline', 'Phone hotline']]]]],
  ['Scan', [
    ['scanner', 'Scanners', [['scanner', 'Scanner'], ['leaders', 'New leaders'], ['valuescan', 'Growth at a price'], ['divscan', 'Dividends'], ['momentum', 'Momentum ranking']]],
    ['markets', 'Market overview']]],
  ['Research', [
    ['analyze', 'Stock & fund analyzer', [['analyze', 'Stock & fund analyzer'], ['earnings', 'Earnings vs expectations'], ['compare', 'Compare stocks']]],
    ['research', 'Research & news', [['research', 'Plain-language research'], ['news', 'News & sentiment'], ['intel', 'Market intelligence'], ['regime', 'Market regime'], ['institutions', 'Institutional portfolios'], ['insiders', 'Insider trades'], ['congress', 'Congressional trades'], ['categories', 'Companies by category'], ['rates', 'Rates vs stocks']]],
    ['ai', 'AI assistant', [['ai', 'AI assistant'], ['aitools', 'AI tools']]],
    ['calendar', 'Calendar & events']]],
  ['Automate', [
    ['strategies', 'Strategies', [['strategies', 'Strategy library'], ['playbooks', 'Playbooks'], ['backtest', 'Backtest'], ['breakout', 'Momentum breakout'], ['levorb', 'Leveraged ETF breakout'], ['highdiv', 'High dividend']]],
    ['levtrio', 'Leveraged ETF trio'],
    ['bots', 'Bots', [['bots', 'My bots'], ['aibots', 'AI bots'], ['agents', 'Forecasts & AI agents'], ['intraday', 'AI intraday']]],
    ['signals', 'Alerts & signals', [['signals', 'Alerts to trades'], ['aisignals', 'AI signals'], ['fleet', 'Signal fleet'], ['newspicks', 'AI morning picks']]],
    ['schedule', 'Scheduled trades'],
    ['pairs', 'Pairs & stat arb', [['pairs', 'Pairs trading'], ['statarb', 'Statistical arbitrage'], ['livepairs', 'Live ratio'], ['ofi', 'Order flow (OFI) lab']]],
    ['marketplace', 'Marketplace', [['marketplace', 'Overview'], ['traders', 'Top traders'], ['aimarket', 'AI strategy marketplace'], ['sharedstrategies', 'Strategies'], ['sharedportfolios', 'Portfolios'], ['signalchannels', 'Signal channels']]],
    ['developers', 'Developers', [['developers', 'Developer API'], ['agenthub', 'Agents & API'], ['code', 'Code lab'], ['quantconnect', 'Cloud algorithms'], ['alpaca-dev', 'Alpaca AI & CLI tools']]]]],
  ['Invest', [
    ['wealth', 'Investing toolkit', [['wealth', 'Investing toolkit'], ['sp500', 'S&P 500 plan'], ['lowcost', 'Low-cost index & mutual funds'], ['passive', 'Passive investing'], ['dividends', 'Dividends & income'], ['divreceived', 'Dividends received']]],
    ['portfolios', 'Portfolios', [['portfolios', 'Portfolios'], ['robo', 'Automated portfolios'], ['aifunds', 'AI long/short portfolios'], ['rules', 'Rules across accounts']]],
    ['invest', 'Futures, bonds & more', [['invest', 'Futures, funds & savings'], ['alpaca-tools', 'Bonds, rates & crypto'], ['tokenized', 'Tokenized securities']]],
    ['values', 'Values investing'],
    ['spend', 'Invest as you spend'],
    ['retirement', 'Retirement & IRAs']]],
  ['Account', [
    ['accounts', 'Accounts', [['accounts', 'All accounts'], ['account', 'Alpaca account'], ['debitcard', 'Test card']]],
    ['insights', 'Performance', [['insights', 'Insights & journal'], ['longterm', 'Long-term view'], ['execution', 'Execution & routing'], ['brief', 'Weekly brief']]],
    ['riskview', 'Risk', [['riskview', 'Portfolio & risk'], ['risk', 'Risk controls'], ['margin', 'Margin center'], ['diversify', 'Diversification']]],
    ['tax', 'Taxes', [['tax', 'Taxes'], ['taxpilot', 'Tax autopilot']]],
    ['money', 'Net Worth', [['money', 'Net Worth'], ['private', 'Private markets'], ['currencies', 'Currencies']]],
    ['referrals', 'Invite & earn'],
    ['learn', 'Learning center'],
    ['earn', 'How to earn'],
    ['security', 'Security & protection', [['security', 'Security & help'], ['protection', 'Investor protection']]],
    ['android', 'Android app'],
    ['inbox', 'Inbox'],
    ['settings', 'Settings']]],
  ['My business', [['business', 'Business dashboard'], ['bizbooks', 'Business Books'], ['bizbank', 'Transactions & tax year'], ['bizinvest', 'Investments'], ['bizpending', 'Pending receipts'], ['invoices', 'Invoices & payments'], ['books', 'Bookkeeping'], ['bank', 'Bank & receipts'], ['inventory', 'Inventory'], ['payroll', 'Payroll'], ['bizreports', 'Financial reports']]],
];
// Always on: nobody can be locked out, and the promise on the site holds (cancel in Plans & billing,
// delete your data in Settings, lock the account in Security).
export const ALWAYS = { dashboard: 'the first page after signing in', funding: 'members cancel their plan here', settings: 'sign-in, privacy and deleting an account', security: 'the account lock and help' };
// What the Alpaca customer-flow video shows: connect an account, look up a stock, place an order and see it.
const VIDEO = new Set(['start', 'trade', 'positions', 'orders', 'watchlists', 'chart', 'accounts', 'account', 'inbox']);

const pagesOf = ([key, name, tabs]) => tabs || [[key, name]];
export const PAGES = SECTIONS.flatMap(([, items]) => items.flatMap(pagesOf)).map(([k]) => k);
const KNOWN = new Set(PAGES);
const clean = list => [...new Set(Array.isArray(list) ? list : [])].filter(k => KNOWN.has(k) && !ALWAYS[k]);
// The pages that are off now (sent to the app with the signed-in user: public/sections.js).
export const sectionsOff = () => clean(siteGet(KEY, []));

const NOTES = {
  trade: 'Also hides the order box on Home.', ai: 'Also hides the AI card on Home.',
  positions: 'While this is off, members can\'t see or close positions here.', orders: 'While this is off, members can\'t see or cancel open orders here.',
  account: 'Connecting and opening an Alpaca account.', bots: 'Bots that are already running keep running.', signals: 'Alerts that are already set up keep working.',
  schedule: 'Scheduled trades that are already set up still run.', risk: 'Limits members have set still apply to every order.', text: 'The phone line itself keeps working.',
};
function view(note) {
  const off = new Set(sectionsOff()), row = ([k, name]) => ({ key: k, name, on: !off.has(k), locked: ALWAYS[k] ? `Always on: ${ALWAYS[k]}` : null, note: NOTES[k] || null });
  return {
    beta: betaView(), title: 'Sections', total: PAGES.length, offCount: off.size, ...(note ? { note } : {}),
    about: 'Switch any section on or off. An off section disappears from the menu, tabs, search and links for everyone, you included, and nothing in it is deleted. Members see the change within a few minutes, or at once when they reload. Open still works for you here, so you can keep working on a section while it is off.',
    state: off.size ? `${off.size} of ${PAGES.length} pages are off` : 'Every section is on',
    presets: [
      { id: 'video', label: 'Only what the Alpaca video needs', confirm: 'Switch off everything except Home, Get started, Trade, Positions, Orders, Watchlists, Chart, Accounts, Inbox and the pages that are always on?' },
      { id: 'none', label: 'Turn everything off', confirm: 'Switch off every section except the ones that are always on?' },
      { id: 'all', label: 'Turn everything on', confirm: 'Switch every section on for all members?' },
    ],
    labels: { open: 'Open', all: 'All of it', on: 'On', off: 'Off' },
    groups: SECTIONS.map(([name, items]) => ({ name, note: name === 'My business' ? 'Only admins ever see these.' : null, items: items.map(it => ({ ...row(it), tabs: it[2] ? it[2].map(row) : null })) })),
  };
}
const fail = m => Object.assign(new Error(m), { status: 400 });

export const sectionsAdminRouter = express.Router(); // mounted under /api/admin (signed-in admins only)
const go = f => async (req, res) => {
  if (!rateLimit('sections:' + req.user.id, 120, 60e3)) return res.status(429).json({ error: 'Too many changes. Wait a minute.' });
  try { res.json(await f(req)); } catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'That did not work. Try again.' }); }
};
sectionsAdminRouter.get('/', go(() => view()));
// { pages: [...], on: true|false } switches those pages; { preset: 'all' | 'none' | 'video' } sets all of them.
sectionsAdminRouter.put('/', go(async req => {
  const { pages, on, preset, beta } = req.body || {}; let off;
  if (beta !== undefined) {
    if (typeof beta !== 'boolean') throw fail('Unknown choice');
    await setBeta(beta); await audit(req.user.id, 'beta_notice', JSON.stringify({ on: beta }), req.ip);
    return view();
  }
  if (preset !== undefined) {
    if (!['all', 'none', 'video'].includes(preset)) throw fail('Unknown choice');
    off = preset === 'all' ? [] : PAGES.filter(k => preset === 'none' || !VIDEO.has(k));
  } else {
    if (typeof on !== 'boolean' || !Array.isArray(pages) || !pages.length || pages.length > PAGES.length || !pages.every(k => KNOWN.has(k))) throw fail('Unknown section');
    if (!on && pages.every(k => ALWAYS[k])) throw fail('This section is always on');
    const now = new Set(sectionsOff()); for (const k of pages) on ? now.delete(k) : now.add(k);
    off = [...now];
  }
  await siteSet(KEY, clean(off));
  await audit(req.user.id, 'sections_changed', JSON.stringify(preset ? { preset } : { pages, on }));
  return view();
}));
