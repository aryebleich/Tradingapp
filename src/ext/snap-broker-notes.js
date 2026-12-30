// BROK-03: what a member has to do at the broker before SnapTrade's page can link it. One entry per broker; adding one
// needs no other change. Keyed by SnapTrade's slug, with the name as backup: SnapTrade publishes no list of slugs, so the
// Admin card names every entry that matches none of its brokers. Links go only to the broker's own site or snaptrade.com
// (test/snap-broker-notes.test.js). auth: api_key, enable_first, credentials or oauth.
const SNAP = 'https://snaptrade.com/brokerage-integrations', page = p => ['SnapTrade\'s page for it', `${SNAP}/${p}`];
const CHECKED = '2026-12-30';
export const SAFETY = 'Keys go only into SnapTrade\'s page or your broker. Never turn on withdrawals. Delete the key at your broker to end the access.';
export const FALLBACK = 'If SnapTrade\'s page asks for an API key or token, make it on your broker\'s own site first. Look for API or Developer in its settings.';
export const SNAP_LIST = ['Brokers SnapTrade links', SNAP];
const signIn = (name, match, site, links = [SNAP_LIST]) => ({ name, match, site, auth: 'credentials', links, checked: CHECKED,
  steps: ['SnapTrade\'s page asks for your username and password at this broker, then the code it texts or emails you.', 'Have your phone near.'] });
const own = (name, match, site) => ({ name, match, site, auth: 'oauth', steps: [], links: [], checked: CHECKED });

export const NOTES = {
  BINANCE: { name: 'Binance', match: /^binance(?!.*\bus\b)/i, site: 'binance.com', auth: 'api_key', checked: CHECKED,
    steps: ['Turn on two-step sign-in, finish the identity checks, and put any amount in your Spot account. Binance asks for all three before it makes a key.', 'Open Profile, then Account, then API Management, then Create API.', 'Pick System-generated, give it a name, and confirm with your two-step code.', 'For view only, leave the key as Read.', 'Copy the API key and the Secret key into SnapTrade\'s page.'],
    trade: ['Binance makes keys without IP limits read-only, so trading needs an IP limit that SnapTrade\'s page names.'], notes: ['Binance.US is a different company and site. These steps are for binance.com.'],
    links: [['How to create API keys on Binance', 'https://www.binance.com/support/faq/360002502072'], page('binance-api')] },
  KRAKEN: { name: 'Kraken', match: /^kraken/i, site: 'kraken.com', auth: 'api_key', checked: CHECKED,
    steps: ['Sign in to Kraken Pro and open the account menu at the top right.', 'Open Settings, then the API tab, then Create API key, and name it.', 'For view only, tick Query Funds, Query Open Orders and Trades, Query Closed Orders and Trades, and Query Ledger Entries.', 'Tap Generate key, then copy the API key and the private key into SnapTrade\'s page.'],
    trade: ['Also tick Modify Orders and Cancel/Close Orders. Never tick Withdraw Funds.'],
    links: [['How to create an API key (Kraken)', 'https://support.kraken.com/articles/360000919966-api-key-permissions'], page('kraken-api')] },
  TRADING212: { name: 'Trading 212', match: /^trading\s?212/i, site: 'trading212.com', auth: 'api_key', checked: CHECKED,
    steps: ['Open the menu, then Settings, then API (Beta), then Generate API key.', 'Accept the risk warning.', 'Choose the permissions. Account data and Metadata are both needed to link, and Portfolio to show what you hold.', 'Name it and submit.', 'Copy both keys into SnapTrade\'s page. The secret key shows only once. If it is lost, make a new pair.'],
    trade: ['Add the permission for orders.'], notes: ['It works for Invest and Stocks and Shares ISA accounts, not for SIPP.', 'Real and practice accounts have separate keys.', 'Deleting a key stops the link at once.'],
    links: [['Trading 212 API key', 'https://helpcentre.trading212.com/hc/en-us/articles/14584770928157-Trading-212-API-key'], page('trading212-api'), ['SnapTrade help for Trading 212', 'https://support.snaptrade.com/Trading212-bd4feaa69a1c829db6cc015ee0d3b26b']] },
  'INTERACTIVE-BROKERS-FLEX': { name: 'Interactive Brokers', match: /interactive\s?brokers|ibkr/i, site: 'interactivebrokers.com', auth: 'api_key', checked: CHECKED,
    steps: ['In the Client Portal open Reporting, then Flex Queries.', 'Create an Activity Flex Query and note its Query ID from the info icon next to it.', 'Open Flex Web Service Configuration, tick Flex Web Service Status and Save.', 'Pick how long the token lasts, from 6 hours to 1 year. A short one breaks the link when it ends.', 'Copy the token, then paste the token and the Query ID on SnapTrade\'s page.'],
    notes: ['Linked or advisor sub-accounts: the token is on the main account.'],
    links: [['Enable and create the token', 'https://www.interactivebrokers.com/docs/web-api/flex-web-service/client-portal-configuration/enable-and-create-access-token'], ['Create a Flex Query', 'https://www.interactivebrokers.com/docs/web-api/flex-web-service/client-portal-configuration/create-a-flex-query'], page('ibkr-api')] },
  AJBELL: signIn('AJ Bell', /^aj\s?bell/i, 'ajbell.co.uk', [page('aj-bell-api')]),
  BUX: signIn('Bux', /^bux\b/i, 'getbux.com', [page('bux-api')]),
  COMMSEC: signIn('CommSec', /^commsec/i, 'commsec.com.au', [page('commsec-api')]),
  DEGIRO: signIn('DEGIRO', /^degiro/i, 'degiro.com', [page('degiro-api')]),
  STAKEAUS: signIn('Stake Australia', /^stake\b/i, 'hellostake.com'),
  VANGUARD: signIn('Vanguard US', /^vanguard(?!.*\buk\b)/i, 'vanguard.com', [page('vanguard-api')]),
  WEALTHSIMPLETRADE: signIn('Wealthsimple', /^wealthsimple/i, 'wealthsimple.com', [page('wealthsimple-api')]),
  XTB: signIn('XTB', /^xtb/i, 'xtb.com', [page('xtb-api')]),
  // These open the broker's own sign-in page: nothing to prepare, so no badge and no box.
  COINBASE: own('Coinbase', /^coinbase/i, 'coinbase.com'), ETRADE: own('E*TRADE', /^e\*?trade/i, 'etrade.com'), ETORO: own('eToro', /^etoro/i, 'etoro.com'), FIDELITY: own('Fidelity', /^fidelity/i, 'fidelity.com'), MOOMOO: own('moomoo', /^moomoo/i, 'moomoo.com'), PUBLIC: own('Public', /^public\b/i, 'public.com'),
  QUESTRADE: own('Questrade', /^questrade/i, 'questrade.com'), ROBINHOOD: own('Robinhood', /^robinhood/i, 'robinhood.com'), UPSTOX: own('Upstox', /^upstox/i, 'upstox.com'), WEBULL: own('Webull', /^webull/i, 'webull.com'), ZERODHA: own('Zerodha', /^zerodha/i, 'zerodha.com'),
};
const same = (key, n, b) => key === String(b.slug).toUpperCase() || n.match.test(b.name);
export const noteFor = b => (Object.hasOwn(NOTES, String(b.slug).toUpperCase()) ? NOTES[String(b.slug).toUpperCase()] : Object.values(NOTES).find(n => n.match.test(b.name))) || null;
/** Entries that match no broker SnapTrade offers now, for the Admin card. */
export const unmatched = list => Object.entries(NOTES).filter(([k, n]) => !list.some(b => same(k, n, b))).map(([, n]) => n.name);
/** What the member's page shows for one SnapTrade broker. */
export function setupFor(b, staleDays, t = Date.now()) {
  const n = noteFor(b), box = !!n && n.auth !== 'oauth', out = { auth: n?.auth || null, slow: !!b.degraded, steps: [], trade: [], notes: [], links: [] };
  if (box) Object.assign(out, { steps: n.steps, trade: (b.trade && n.trade) || [], notes: n.notes || [], links: n.links, checked: n.checked, old: t - Date.parse(n.checked) > staleDays * 864e5,
    safety: n.auth === 'credentials' ? 'Brightolio itself never asks for your username, password or codes.' : SAFETY });
  else if (!n) out.fallback = FALLBACK;
  if (!box) out.links = [...(b.url ? [['The broker\'s own site', b.url]] : []), SNAP_LIST];
  return out;
}
