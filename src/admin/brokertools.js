// BTOOL-01: the switches for the tools that work across every linked broker (src/ext/brokertools.js), shown in Admin →
// Brokerage accounts. Off until the owner turns one on; admins always see the tools, to test them.
import { siteGet, siteSet } from './site.js';
import { cardFor } from '../core/card-gate.js';
import { aimFor } from '../aim/gate.js';
import { audit } from '../core/db.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status }), KEY = 'broker_tools';
// page: the member page that disappears while every tool on it is off.
export const TOOLS = {
  brokerNotes: { live: true, name: 'Broker setup notes (SnapTrade)', open: '#/brokers', what: 'Under "Add a broker": how each SnapTrade broker connects, what to do there first (an API key, a setting or a sign-in), links to its own guide, and "May have problems" when SnapTrade says so. Brightolio never asks for a broker\'s key here.' },
  oneScreen: { name: 'Every broker on one screen', page: 'allbrokers', what: 'All linked accounts with one total. Free members see one broker, Pro sees all of them.' },
  crypto: { name: 'Stocks and crypto together', page: 'allbrokers', what: 'Splits the total into stocks, crypto and cash, and sets one move alert on everything a member holds.' },
  calendar: { name: 'Dividend and earnings calendar', page: 'allbrokers', what: 'The next 30 days for everything a member holds, at every broker.' },
  idleCash: { name: 'Idle cash alert', page: 'allbrokers', what: 'Shows uninvested cash at each broker. A weekly notice goes only to members who switch it on.' },
  brokerPerks: { name: 'What your brokers offer', page: 'allbrokers', what: 'Interest on cash, IRA match, currencies and foreign exchanges, by broker, with an estimate for the member\'s own cash. Shows only what you filled in under "What brokers offer".' },
  brightCash: { name: 'Bright Cash', page: 'brightcash', orders: true, what: 'A member keeps a list of what to sell first. When they need cash they see the sales, confirm, and the money stays at their own broker.' },
  rebalance: { name: 'Rebalance in one tap', open: '#/rules', orders: true, what: 'Rules across accounts can include linked brokers. The member sees every order across all of them and confirms once.' },
  taxLoss: { name: 'Tax-loss finder for every broker', open: '#/taxpilot', orders: true, what: 'The tax autopilot also looks at linked brokers. The member picks the sales, sees the costs and confirms.' },
  ownStrategies: { name: 'Strategies on a member\'s own broker', open: '#/strategies', orders: true, what: 'Strategies and the leveraged ETF trio can use a linked broker. Brightolio prepares the orders and sends a notice; the member confirms each time.' },
  ownBots: { name: 'AI bots on a member\'s own broker', open: '#/aibots', orders: true, what: 'Regular-buy, grid and plain-English bots can use a linked broker. The bot prepares the order and sends one notice a day; the member confirms each one. Scalping stays out.' },
  stopOrders: { name: 'Stop orders at linked brokers', open: '#/trade', orders: true, what: 'Stop and stop-limit orders from the ticket, with the broker\'s estimate and one confirm. The order waits at the broker, not here.' },
  fillNotice: { name: 'Notice when a waiting order ends', open: '#/orders', what: 'Tells a member when a limit or stop order they left at a linked broker is filled, canceled, refused or expired. Checked every 10 minutes.' },
  textTrade: { name: 'Orders by text, confirmed twice', open: '#/settings', orders: true, what: 'BUY 5 AAPL WEBULL by text answers with the broker\'s estimate. Only CONFIRM and the PIN, within four minutes, sends it. On the Telnyx line it also needs "Real-money orders by text" on under Security.' },
  telegramTrade: { name: 'Brightolio in Telegram', open: '#/settings', orders: true, what: 'Members link their own Telegram chat in Settings and use the same commands there, free. Needs the bot token in Keys. Real orders also need "Real-money orders by text" on under Security. After a new bot token, turn this off and on again.' },
  journal: { name: 'Automatic journal', open: '#/insights?tab=journal', what: 'Pro members who switch it on get the trades from their linked brokers in the journal every day, and a review of the week on Sunday. The AI gets counts, never amounts.' },
  moreLetfs: { live: true, name: 'More leveraged ETFs (LETF-02)', open: '#/markets', what: 'The Leveraged ETFs card on Market overview shows 71 funds in pages of 20 instead of 21, with bonds, commodities, international, more sectors and single stocks. Off: members see the card as it was.' },
  leaderboard: { name: 'Verified results', open: '#/traders', what: 'Members who join show percentages from all their real accounts together, with deposits taken out, three days late, under their alias. Needs 20 trading days before anyone appears.' },
};
const stored = () => { const v = siteGet(KEY, {}); return v && typeof v === 'object' ? v : {}; };
// live: the owner approved it for members (BROK-03, 2026-12-30; LETF-02, 2026-12-31), so it is on until the switch here is turned off.
export const toolOn = id => Object.hasOwn(TOOLS, id) && (stored()[id] ?? TOOLS[id].live) === true;
export const toolFor = (id, user) => toolOn(id) || user?.role === 'admin';
export const needTool = (id, user) => { if (!toolFor(id, user)) throw bad('This is not available yet.', 403); };
/** Pages left out of the menu for this member (src/core/auth.js adds them to the sections that are off). */
export const pagesHidden = user => { const by = {}; for (const [id, t] of Object.entries(TOOLS)) if (t.page) by[t.page] ||= toolFor(id, user); by.debitcard = cardFor(user); by.aimanager = aimFor(user); return Object.keys(by).filter(p => !by[p]); }; // debitcard: CARD-01; aimanager: AIM-01
export function toolsAdmin() {
  return { title: 'Tools across brokers', about: 'Each switch shows a tool to members. You always see them, so you can try each one first.',
    tools: Object.entries(TOOLS).map(([id, t]) => ({ id, name: t.name, what: t.what, on: toolOn(id), tag: t.orders ? 'Places orders' : null, page: t.open || '#/brokers/' + t.page })) };
}
export async function setTool(admin, id, on, ip) {
  if (!Object.hasOwn(TOOLS, id) || typeof on !== 'boolean') throw bad('Unknown switch');
  if (id === 'telegramTrade') { // the bot's messages come to this site only while the switch is on
    const T = await import('../messaging/telegram.js'); if (on && !T.hasToken()) throw bad('Save TELEGRAM_BOT_TOKEN in Keys first.', 409);
    await (await import('../messaging/telegram-members.js')).setHook(on);
  }
  await siteSet(KEY, { ...stored(), [id]: on }); await audit(admin.id, 'broker_tool', { id, on }, ip);
  return toolsAdmin();
}
