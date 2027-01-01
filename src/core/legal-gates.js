// Legal gates (Admin → Security → Legal gates; LEGAL_REVIEW.md L-MP1 to L-MP4). Parts of the master plan
// that can make Brightolio a broker, an adviser or a seller of trade ideas run only behind a switch that
// is off until the owner turns it on (the owner removed the separate legal sign-off step on 2026-12-09).
// Off is the default, and turning one on asks for the owner's password (the Admin unlock) and is written
// to the audit log (server.js).
// What stays open with every gate off: paper trading and paper copies, copies the member approves trade
// by trade, free sharing of strategies, and every member's own orders on their own broker.
import { siteGet, siteSet, adviserMode, isOwner } from '../admin/site.js';

export const GATES = {
  copyTrading: { review: 'L-MP1', title: 'Copy trading with real money', rows: ['SO-11'],
    what: "Following another member's trades, a shared Playbook or a ready-made strategy automatically in a real account. Also needs registered-adviser mode (Admin → Business mode)." },
  paidIdeas: { review: 'L-MP2', title: 'Paid trade ideas', rows: ['AT-18', 'MK-02', 'MK-03', 'MK-04', 'MK-08', 'SO-08', 'SO-13', 'SO-14'],
    what: 'Paid strategy and bot listings, and paid creator memberships, research, newsletters or livestreams that give trade ideas.' },
  adviceAndCut: { review: 'L-MP3', title: 'Personalized advice and a cut of trades', rows: ['E-02', 'E-05', 'SEC-15'],
    what: 'Personalized advice, adviser portals and the performance fee on profits. Also needs registered-adviser mode.' },
  brokerPerTrade: { review: 'L-MP4', title: 'Brokerage pay per trade', rows: [],
    what: 'The partner commission on orders in brokerage accounts opened through Brightolio.' },
  returnEstimates: { review: 'L-INV1', title: 'Return estimates', rows: ['P-18'],
    what: "An estimate of what a fund mix could return over the years (low, middle and high), on Automated portfolios. A projection, so FINRA Rule 2214 applies: the method, the assumptions and their limits are shown with every result." },
  liveStrategies: { review: 'L-LIVE1', title: 'Strategies trading real money', rows: ['MB-10', 'MB-11', 'LEV-01'],
    what: 'Lets a member run the momentum breakout strategy on their own connected brokerage account, after they pick the account and size, tick "I understand" and confirm (no plan, backtest or paper-trade requirement since 2026-12-13). Each day it opens new trades costs credits; exits always run. Orders go through the same guardrails as every other order (kill switch, daily loss stop, limits). Also covers buying one scanner signal by hand on a real account (MB-11).' },
  fundPicker: { review: 'L-INV2', title: 'Fund picker', rows: ['P-19'],
    what: 'Picks up to three funds for a goal and amount the member gives, by fixed rules (fit, minimum, cost, index first, what they already hold), on Low-cost index & mutual funds. Nothing is bought.' },
  deviceCardFunding: { review: 'L-DEV1', title: 'Card funding on the trading terminal', rows: [],
    what: 'Tapping or inserting a debit card on the Brightolio terminal to add cash to a brokerage account. Not built: only a paper simulation exists. Needs a broker or bank partner with a certified reader, and a legal review of money transmission, card-network rules and Reg E (docs/research/device-01.md).' },
  memberDeposits: { review: 'L-DEP1', title: 'Member deposits with real money', rows: [], ownerOnly: true,
    what: "Members paying real money into Brightolio by card or bank (Stripe, Helcim, Square, Authorize.net) on #/funding, with the owner's service fee on top. Off: the deposit form is hidden and the server refuses every new deposit; paper deposits still work, and a payment a member already made before the switch went off is still credited. Only the owner can turn it on." },
  liveByText: { review: 'L-TXT1', title: 'Real-money orders by text', rows: ['TEXT-01'],
    what: "Lets a member place orders on their own connected brokerage account by texting Brightolio's Telnyx number (BUY 5 AAPL LIVE 1234, with their PIN). Off: every order by text goes to the practice (paper) account, and look-ups, watchlists, alerts and balances still work." },
  dataLicensing: { review: 'L-DATA1', title: 'Licensed real-time market data', rows: ['DATA-01'],
    what: 'When a licensed real-time feed (consolidated SIP prices) is in use, members answer the exchanges\' non-professional questions and sign before they see it, and each member\'s use is counted per month and feed for the usage report (Admin → Market data). Off: no questions and no counting; the free IEX feed and 15-minute delayed prices never need them. Turn on only with a signed data agreement (OWN-06).' },
  newsletter: { review: 'L-MAIL1', title: 'News emails to members', rows: ['E-46'],
    what: 'Lets you email news and tips to members who asked for them in Settings (off for everyone at the start), each with a one-click unsubscribe. The law needs your postal address in every one: save it in Admin → Email. Off: members don\'t see the choice and nothing can be sent.' },
  licensedNews: { review: 'L-NEWS1', title: 'Licensed news and forecasts', rows: ['E-44'],
    what: 'Streams headlines from your market-data plan to members the moment they arrive, and shows economic forecasts from Finnhub (its paid plans only). Turn it on once your data agreement allows showing them to members. Off: members see company filings, Fed and SEC releases, and the headlines the site already shows, refreshed about once a minute.' },
  linkedInvestments: { review: 'L-AKO1', title: 'Investments at other firms (Akoya)', rows: ['P-22'],
    what: 'Members link accounts at firms such as Fidelity through Akoya, view only, on Net Worth. Needs your signed Akoya agreement, the AKOYA_ keys with AKOYA_ENV set to production, and a line about Akoya on the Privacy page. Off: members see nothing of it; you can still try it with test accounts.' },
  snapTrade: { review: 'L-SNAP1', title: 'More brokers (SnapTrade)', rows: ['T-44'], needs: ['SNAPTRADE_CLIENT_ID', 'SNAPTRADE_CONSUMER_KEY'],
    what: "Pro members link brokers such as Fidelity, Robinhood or Webull through SnapTrade, to view or to trade; every order needs the member's own confirmation. Turns on only once both SnapTrade keys are saved. Before members use it: SnapTrade's production approval, its billing, and a line about SnapTrade on the Privacy page. Off: only admins see the card, for testing." },
  creatorProgram: { review: 'L-CRE1', title: 'Creator program', rows: ['E-33'],
    what: 'Members can apply as creators, accept the rules (paid label first, no promised results, no trade tips) and record their posts for you to read in Admin → Money & fees. They earn the same plan credit as Invite & earn, never more per trade or account. Off: only admins see the page, for testing.' },
  debitCard: { review: 'L-CARD1', title: 'Brightolio debit card (test)', rows: ['P-23'], needs: ['STRIPE_ISSUING_TEST_KEY'],
    what: 'Shows members the test version of the Brightolio Visa debit card: a virtual card with pretend money, on Stripe test keys only. A live key is refused even with this on. Real cards need Stripe\'s approval of a consumer prepaid program first. Off: only admins see it.' },
  aiManager: { review: 'L-AIM1', title: 'AI Portfolio Manager (paper money)', rows: ['T-64'],
    what: 'Shows members the AI Portfolio Manager: it runs a simulated portfolio by fixed rules inside the settings each member picks, and explains every decision. Simulated money only: there is no code that lets it reach a brokerage account, and no switch for real money. Off: only admins see it, and members\' managers stand still.' },
  playBilling: { review: 'L-PLAY1', title: 'Google Play payments in the Android app', rows: ['P-26'], needs: ['PLAY_SERVICE_ACCOUNT_KEY'], ownerOnly: true,
    what: 'The Android app sells the plan through Google Play, at the price you set for the product in Play Console. The server checks each purchase with Google before a plan turns on. Before turning it on: create the products (pro_month, pro_year) in Play Console at the prices in Admin → Prices, save the service account key, and try one purchase with a license test account; admins see the plans in the app before this is on. Off: the app links to the website, and plans already bought through Google Play go on.' },
  aiManagerLive: { review: 'L-AIM2', title: 'AI Portfolio Manager with real money', rows: ['T-65'], ownerOnly: true,
    what: "Lets a member turn on the AI Portfolio Manager for their own linked Alpaca account: it then buys and sells there by itself, inside the limit below, after the member accepts the risk agreement. Off for every member until they turn it on. Needs the AI Portfolio Manager switch on too. Trading other people's money for them by your own decisions can need registration as an investment adviser; ask your lawyer before you turn this on for members. Off: only simulated money, and an Alpaca paper account for admins, for testing." },
  daffyGiving: { review: 'L-DAFFY', title: 'Giving through Daffy from the site', rows: ['GIVE-01'],
    what: "Donations from the owner's Daffy fund made from Admin → Giving (real charitable money). Reading the fund, its donations and charities works with this off." },
};

const stored = () => { const v = siteGet('legalGates', {}); return v && typeof v === 'object' ? v : {}; };
// On only when the owner turned it on; an unknown name is always off.
export const legalGate = id => Object.hasOwn(GATES, id) && stored()[id]?.on === true;

// Automatic real-money copies need both the adviser registration and the gate.
export const realCopyAllowed = () => adviserMode() && legalGate('copyTrading');
export const performanceFeeAllowed = () => adviserMode() && legalGate('adviceAndCut');
export const brokerCommissionAllowed = () => legalGate('brokerPerTrade');
// DEP-01: new real-money deposits start only with this on (server.js checks it on every deposit path).
export const depositsAllowed = () => legalGate('memberDeposits');
export const DEPOSITS_OFF = 'Deposits to Brightolio are turned off right now. You can still fund your brokerage account directly on the Brokerage account page.';

export function legalGates() {
  const s = stored();
  return Object.entries(GATES).map(([id, g]) => ({ id, ...g, on: s[id]?.on === true, changedAt: s[id]?.at || null, changedBy: s[id]?.by || null }));
}

// The caller has already checked the Admin unlock (the password step-up).
export async function setLegalGate(admin, id, on) {
  if (!Object.hasOwn(GATES, id)) throw Object.assign(new Error('Unknown legal gate'), { status: 400 });
  if (typeof on !== 'boolean') throw Object.assign(new Error('Say on or off'), { status: 400 });
  if (on && GATES[id].needs?.some(k => !process.env[k])) throw Object.assign(new Error('Save these keys first in Admin → Keys: ' + GATES[id].needs.join(', ')), { status: 409 });
  if (GATES[id].ownerOnly && !isOwner((await import('./auth.js')).canonicalEmail(admin?.email || ''))) throw Object.assign(new Error('Only the owner can change this switch'), { status: 403 });
  const s = { ...stored(), [id]: { on, at: Date.now(), by: admin?.email || null } };
  await siteSet('legalGates', s);
  return legalGates().find(g => g.id === id);
}
