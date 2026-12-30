// BROK-02: how to choose a broker, open an account there and link it (#/brokers?add=…). Facts were read on each broker's
// own pages (through search, on CHECKED; docs/research/broker-guide.md); after STALE_DAYS the page says they may have changed. The order is
// alphabetical, never a ranking. What a member can link today comes from the live connections, not from this list.
import express from 'express';
import { all, one, run, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { isPaid } from '../trading/fees.js';
import { snapFor, brokers as snapBrokers } from './snaptrade.js';
import { akoyaFor, providers } from '../wealth/akoya.js';
import { hub, CAN } from './brokerhub.js';
import { setupFor } from './snap-broker-notes.js';
import { toolFor } from '../admin/brokertools.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status });
export const CHECKED = '2026-12-29', STALE_DAYS = 120;
const ID = 'Your Social Security number', PHOTO = 'A government photo ID, such as a driver\'s license or passport', JOB = 'Your job and your employer\'s name and address', BANK = 'Your bank\'s routing and account number, to add money', HOME = 'Your home address in the US, phone and email';
// offers: s stocks and ETFs, o options, c crypto, f mutual funds, i IRA.
export const FIRMS = [
  { id: 'alpaca', name: 'Alpaca', site: 'alpaca.markets', open: null, offers: 'soc', min: '$0', match: /alpaca/i, need: [ID, PHOTO, JOB, BANK, HOME],
    steps: ['Tap "Open or connect Alpaca" below and choose to open a new account.', 'Fill in your details on Alpaca\'s form. Use the name on your ID.', 'Alpaca checks the application and emails you its answer.'], notes: ['It works with the most in Brightolio: every order type, options, crypto and parts of a share.'], src: [['Alpaca support', 'https://alpaca.markets/support']] },
  { id: 'coinbase', name: 'Coinbase', site: 'coinbase.com', open: 'https://www.coinbase.com/', offers: 'c', min: 'See its page', match: /^coinbase/i, need: [PHOTO + ' (a passport card is not accepted)', 'Your tax ID number', 'A phone that gets text messages'],
    steps: ['Choose Sign up and enter your name as it is on your ID.', 'Confirm your email, then your phone with the code it texts you.', 'Enter your details and take the ID photos it asks for.', 'Add a bank account or card.'], notes: ['Made for crypto. Trades have a fee, shown before you confirm.'], src: [['Create an account', 'https://help.coinbase.com/en-gb/coinbase/getting-started/getting-started-with-coinbase/create-a-coinbase-account']] },
  { id: 'etrade', name: 'E*TRADE', site: 'etrade.com', open: 'https://us.etrade.com/what-we-offer/our-accounts/brokerage-account', offers: 'socfi', min: '$0', match: /e\*?trade/i, need: [ID, 'Your date of birth and home address', JOB, BANK],
    steps: ['Choose Open an account, then Brokerage.', 'Enter your name, address, date of birth and the other details it asks for.', 'Create your sign-in.', 'Add money within 30 days, or the account can be closed.'], notes: ['Part of Morgan Stanley.'], src: [['Brokerage account', 'https://us.etrade.com/what-we-offer/our-accounts/brokerage-account'], ['Opening questions', 'https://us.etrade.com/frequently-asked-questions/open-an-account']] },
  { id: 'fidelity', name: 'Fidelity', site: 'fidelity.com', open: 'https://www.fidelity.com/investing/brokerage-account', offers: 'socfi', min: '$0', match: /^fidelity/i, need: [ID, HOME, 'Your date of birth and a government ID number', JOB, BANK],
    steps: ['On Fidelity\'s page choose "Open a brokerage account". For retirement, choose a Roth or traditional IRA instead.', 'If you have a Fidelity 401(k) or NetBenefits sign-in, use it: the form fills in much of itself.', 'Enter your personal details, address and job, then check them. It takes a few minutes.', 'Create your username and password, and turn on two-step sign-in.', 'Choose Transfer to link your bank and add money. You can also do this later.'],
    signin: true, link: ['Fidelity\'s own sign-in page opens from there. Sign in and choose which accounts to share. You can share one and leave out the others.'], end: 'At Fidelity, open your data sharing dashboard in the security settings and remove the connection.', notes: ['The online form is for US citizens and US resident aliens.', 'Shared holdings can be a little behind what Fidelity itself shows.'], src: [['Brokerage account', 'https://www.fidelity.com/investing/brokerage-account'], ['How to open an account', 'https://www.fidelity.com/learning-center/smart-money/how-to-open-a-brokerage-account'], ['Fidelity Access', 'https://www.fidelity.com/security/fidelity-access-data-security']] },
  { id: 'firstrade', name: 'Firstrade', site: 'firstrade.com', open: 'https://www.firstrade.com/', offers: 'socfi', min: '$0', match: /^firstrade/i, need: [ID, PHOTO, JOB, BANK],
    steps: ['Choose Open an account and pick the type: individual, joint or IRA.', 'Enter your personal, job and money details.', 'Create your sign-in.', 'Add money. It has to clear before your first order.'], notes: ['People in some other countries can apply with a passport.'], src: [['Minimum to open', 'https://help.en-us.firstrade.com/article/69-how-much-money-do-i-need-to-open-an-account-with-firstrade'], ['What you can trade', 'https://www.firstrade.com/trading']] },
  { id: 'ibkr', name: 'Interactive Brokers', site: 'interactivebrokers.com', open: 'https://www.interactivebrokers.com/', offers: 'socfi', min: '$0 ($2,000 for margin)', match: /interactive|ibkr/i, need: [PHOTO, ID + ' or tax ID', 'Your income, net worth and trading experience', JOB, BANK],
    steps: ['Choose Open account, then Individual.', 'Pick IBKR Lite or IBKR Pro. Read the price page first: the two charge differently.', 'Choose a cash account if you don\'t plan to borrow.', 'Enter your details, income and experience, and send a photo of your ID.', 'Add money by bank transfer or wire once it is approved.'],
    link: ['If it asks for a Flex token and a query ID: at Interactive Brokers open Reporting, then Flex Queries, then Flex Web Service Configuration. Turn it on and copy the token. A token lasts 6 hours unless you choose longer, up to a year.'], end: 'At Interactive Brokers, turn the Flex Web Service off or make a new token: the old one stops working.', notes: ['A wide choice of markets and countries, with a longer application.'], src: [['Minimums', 'https://www.interactivebrokers.com/en/accounts/required-minimums.php'], ['What you need', 'https://www.interactivebrokers.com/en/general/what-you-need-inv.php'], ['Flex token', 'https://www.ibkrguides.com/clientportal/performanceandstatements/flex-web-service.htm']] },
  { id: 'public', name: 'Public', site: 'public.com', open: 'https://public.com/', offers: 'soci', min: 'See its page', match: /^public\b/i, need: [ID, HOME, 'Proof that you are a US citizen, permanent resident or visa holder, if it asks', BANK],
    steps: ['Choose Sign up and enter your email.', 'Enter your name, address, date of birth and Social Security number.', 'If it can\'t confirm them, send a photo of your license or passport.', 'Link your bank and add money.'], notes: ['Its papers give two different minimums, so check before you add money.'], src: [['Who can open one', 'https://help.public.com/en/articles/4374819-who-can-create-an-account'], ['IRA', 'https://public.com/ira']] },
  { id: 'robinhood', name: 'Robinhood', site: 'robinhood.com', open: 'https://robinhood.com/us/en/support/articles/open-an-account/', offers: 'soci', min: 'See its page', match: /^robinhood/i, need: [ID + ' (a tax ID number is not accepted)', HOME, 'An email you can open to read a 6-digit code'],
    steps: ['Get the app from the page below, or sign up on the website.', 'Enter your email, then the 6-digit code it sends you.', 'Fill in the application. You must be 18 or older.', 'Wait for the email: approved, or a question. It can take 1 to 2 weeks.', 'Link your bank and add money.'], notes: ['Robinhood says a real partner never asks for your Robinhood password.'], src: [['Open an account', 'https://robinhood.com/us/en/support/articles/open-an-account/'], ['What you need', 'https://robinhood.com/us/en/support/articles/what-you-need-to-get-started/'], ['Linked services', 'https://robinhood.com/us/en/support/articles/third-party-connections/']] },
  { id: 'schwab', name: 'Charles Schwab', site: 'schwab.com', open: 'https://www.schwab.com/brokerage', offers: 'socfi', min: '$0', match: /schwab/i, need: [ID, PHOTO, JOB, BANK],
    steps: ['Choose Open an account, then Individual or Joint.', 'Enter your personal, job and money details. It takes about 10 minutes.', 'Create your sign-in and turn on two-step sign-in.', 'Link your bank and add money.'],
    link: ['Tap the sign-in button below. Schwab\'s own page opens.', 'Sign in there, choose the accounts to share and agree.', 'You come back here and the account shows on Brokers.', 'Schwab asks you to sign in again every 7 days. We show the day.'], notes: ['Its crypto account is separate, and Schwab decides who can open one.'], src: [['Brokerage account', 'https://www.schwab.com/brokerage'], ['Prices', 'https://www.schwab.com/pricing']] },
  { id: 'tastytrade', name: 'tastytrade', site: 'tastytrade.com', open: 'https://tastytrade.com/', offers: 'soci', min: '$0 ($2,000 for margin)', match: /tasty/i, need: [ID, PHOTO, JOB, BANK],
    steps: ['Choose Open an account and create your sign-in.', 'Pick Individual, Joint or IRA, and cash or margin.', 'Enter your personal, job and money details.', 'Add money by bank transfer, wire or check, or move an account from another broker.'],
    link: ['Sign in at my.tastytrade.com and open Manage, My Profile, API, OAuth Applications.', 'Create an application and keep its client secret.', 'Tap Manage next to it, then Create Grant, and copy the refresh token.', 'Paste both below and tap Connect.'], end: 'At my.tastytrade.com, open the same API page and delete the grant.', notes: ['Built mostly for options.'], src: [['Minimums', 'https://support.tastytrade.com/support/s/solutions/articles/43000435184'], ['Refresh token', 'https://developer.tastytrade.com/docs/authentication/oauth2/']] },
  { id: 'tradestation', name: 'TradeStation', site: 'tradestation.com', open: 'https://www.tradestation.com/', offers: 'soi', min: 'See its page', match: /tradestation/i, need: [PHOTO, ID, 'Your income, net worth and trading experience', BANK],
    steps: ['Choose Open an account and enter your name as it is on your ID.', 'Fill in your address, income and experience.', 'Upload the photo of your ID.', 'Add money when it is approved.'],
    link: ['To practice first, tick "Use the TradeStation simulator".', 'Tap the sign-in button below. TradeStation\'s own page opens.', 'Sign in there and approve the access.', 'You come back here and the account shows on Brokers.'], notes: ['It can charge a monthly fee on accounts with little money and few trades. Check its price page.'], src: [['Questions', 'https://www.tradestation.com/faqs/'], ['Application', 'https://cdn.tradestation.com/uploads/individual-joint-and-ira-account-application.pdf']] },
  { id: 'tradier', name: 'Tradier', site: 'tradier.com', open: 'https://tradier.com/', offers: 'soi', min: '$0 ($2,000 for margin)', match: /tradier/i, need: [ID, PHOTO, JOB, BANK],
    steps: ['Choose Open an account and create your sign-in.', 'Pick Individual, Joint or IRA.', 'Enter your personal, job and money details.', 'Add money when it is approved.'],
    link: ['Sign in at web.tradier.com, tap your name at the top right, then API Access.', 'Copy the production token. To test without real money, copy the sandbox token and tick the sandbox box below.', 'Paste it below and tap Connect.'], end: 'At Tradier, open API Access and make a new token: the old one stops working.', notes: ['$50 a year with fewer than 2 trades in the year, and $30 a year for an IRA.'], src: [['Prices', 'https://tradier.com/individuals/pricing'], ['Token', 'https://docs.tradier.com/overview/authentication']] },
  { id: 'vanguard', name: 'Vanguard', site: 'vanguard.com', open: 'https://investor.vanguard.com/accounts-plans/brokerage-accounts', offers: 'sofi', min: '$0', match: /^vanguard(?!.*\buk\b)/i, need: [ID, JOB, BANK],
    steps: ['Choose Open an account and create a Vanguard sign-in, or use yours.', 'Pick Brokerage account or an IRA.', 'Enter your personal and job details. It takes 5 to 10 minutes.', 'Choose how to add money. It is usually ready to invest in 3 to 7 days.'], notes: ['Most Vanguard mutual funds need $3,000 to start. Its ETFs need $1.', '$25 a year for each brokerage account, which Vanguard says you may be able to avoid.'], src: [['Brokerage account', 'https://investor.vanguard.com/accounts-plans/brokerage-accounts']] },
  { id: 'webull', name: 'Webull', site: 'webull.com', open: 'https://www.webull.com/', offers: 'soci', min: '$0', match: /^webull/i, need: [ID + ' or ITIN', PHOTO + ', valid for more than a month', HOME],
    steps: ['Get the app or sign up on the website with your phone or email.', 'Choose Open account and pick Individual cash, margin or IRA.', 'Enter your name exactly as it is on your ID.', 'Take photos of the ID itself. Screenshots, scans and digital IDs are not accepted.', 'Link your bank and add money.'], notes: [], src: [['Requirements', 'https://www.webull.com/help/faq/622-Opening-Your-Account'], ['IRA', 'https://www.webull.com/help/faq/11011-Trading-in-an-IRA']] },
];
const DIRECT = new Set(['alpaca', 'schwab', 'tastytrade', 'tradestation', 'tradier']);
const SNAP_LINK = n => ['Choose below what Brightolio may do, then tap Continue.', 'SnapTrade\'s page opens. It is a separate company that makes the link.', `Sign in to ${n} the way that page asks and approve the access.`, 'You come back here. Balances can take a few minutes to appear.'];
// With the setup notes on (BROK-03), the third step says what that page wants.
const snapSteps = (n, auth) => SNAP_LINK(n).map((t, i) => (i === 2 && auth === 'api_key' ? 'Paste there what you made at ' + n + '.' : t));
const END = n => `At ${n}, look in the security or privacy settings for connected or third-party apps and remove it there too.`;

/** What this member can do with each firm right now: linked, ready, pro (needs a paid plan), busy or soon. */
export async function guide(user) {
  const h = await hub(user), on = snapFor(user), notes = toolFor('brokerNotes', user), paid = isPaid(user); let list = [], down = false;
  if (on) try { list = await snapBrokers(); } catch { down = true; }
  const linked = on ? (await all('SELECT DISTINCT broker FROM snap_conns WHERE user_id = ? AND confirmed = 1', user.id)).map(r => r.broker) : [], worth = akoyaFor(user) ? providers().map(p => p.name) : [], waits = new Set((await all('SELECT broker FROM broker_waits WHERE user_id = ? AND told_at IS NULL', user.id)).map(r => r.broker));
  const firms = FIRMS.map(({ match, ...f }) => {
    const out = { ...f, offers: [...f.offers], end: f.end || END(f.name), worth: worth.some(n => match.test(n)), waiting: waits.has(f.id) };
    if (DIRECT.has(f.id)) {
      const b = h.brokers.find(x => x.id === f.id), c = CAN[f.id];
      return { ...out, link: f.link || [], how: f.id === 'alpaca' ? 'alpaca' : 'direct', state: { connected: 'linked', action: 'again', ready: 'ready', soon: 'soon' }[b.status], can: c.stocks, works: c, connect: { kind: b.kind, fields: b.fields, about: b.about } };
    }
    const s = list.find(b => match.test(b.name)), mine = linked.some(n => match.test(n)), setup = notes && s ? setupFor(s, STALE_DAYS, now()) : null, steps = snapSteps(f.name, setup?.auth);
    return { ...out, how: 'snap', link: [...steps.slice(0, f.signin ? 2 : 3), ...(setup?.steps.length ? [] : f.link || []), steps[3]], ...(setup && { setup }), state: mine ? 'linked' : !s ? (down ? 'busy' : 'soon') : paid ? 'ready' : 'pro', can: s ? (s.trade ? 'trade' : 'view') : null, slug: s?.slug || null };
  });
  const more = list.filter(b => !FIRMS.some(f => f.match.test(b.name))).map(b => ({ slug: b.slug, name: b.name, can: b.trade ? 'trade' : 'view', state: linked.includes(b.name) ? 'linked' : paid ? 'ready' : 'pro', ...(notes && (setup => ({ setup, link: snapSteps(b.name, setup.auth) }))(setupFor(b, STALE_DAYS, now()))) }));
  return { firms, more, moreLink: SNAP_LINK('your broker'), checked: CHECKED, old: now() - Date.parse(CHECKED) > STALE_DAYS * 864e5 };
}
/** Tells each member who asked, once, when the broker they wait for can be linked. */
export async function tellWaiting(tell) {
  let n = 0; const rows = await all('SELECT DISTINCT user_id FROM broker_waits WHERE told_at IS NULL LIMIT 500');
  for (const { user_id } of rows) {
    const user = await one('SELECT * FROM users WHERE id = ?', user_id); if (!user) continue;
    const g = await guide(user).catch(() => null); if (!g) continue;
    for (const f of g.firms.filter(x => x.waiting && !['soon', 'busy'].includes(x.state))) {
      if (!(await run('UPDATE broker_waits SET told_at = ? WHERE user_id = ? AND broker = ? AND told_at IS NULL', now(), user_id, f.id)).changes) continue;
      if (f.state === 'linked') continue;
      await tell(user_id, `You can now link ${f.name} in Brightolio${f.state === 'pro' ? ' with Pro' : ''}. Open Brokers and choose ${f.name}.`); n++;
    }
  }
  return n;
}
export const waitingCounts = () => all('SELECT broker, COUNT(*) n FROM broker_waits WHERE told_at IS NULL GROUP BY broker ORDER BY n DESC, broker');

export const brokerGuideRouter = (() => { // mounted under /api/broker-guide
  const r = express.Router(); r.use(requireUser);
  r.get('/', async (req, res) => { if (!rateLimit('bguide:' + req.user.id, 120, 10 * 60e3)) throw bad('Too many requests. Wait a few minutes.', 429); res.json(await guide(req.user)); });
  r.put('/wait', async (req, res) => {
    const f = FIRMS.find(x => x.id === req.body?.broker); if (!f) throw bad('Pick a broker from the list.');
    if (!rateLimit('bwait:' + req.user.id, 40, 3600e3)) throw bad('Too many changes. Wait a little.', 429);
    if (req.body.on === true) await run('INSERT INTO broker_waits (user_id, broker, at) VALUES (?,?,?) ON CONFLICT(user_id, broker) DO UPDATE SET at = excluded.at, told_at = NULL', req.user.id, f.id, now());
    else await run('DELETE FROM broker_waits WHERE user_id = ? AND broker = ?', req.user.id, f.id);
    res.json({ ok: true, waiting: req.body.on === true });
  });
  return r;
})();
