// BTOOL-01: the switches for the tools that work across every linked broker (src/ext/brokertools.js), shown in Admin →
// Brokerage accounts. Off until the owner turns one on; admins always see the tools, to test them.
import { siteGet, siteSet } from './site.js';
import { audit } from '../core/db.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status }), KEY = 'broker_tools';
// page: the member page that disappears while every tool on it is off.
export const TOOLS = {
  oneScreen: { name: 'Every broker on one screen', page: 'allbrokers', what: 'All linked accounts with one total. Free members see one broker, Pro sees all of them.' },
  crypto: { name: 'Stocks and crypto together', page: 'allbrokers', what: 'Splits the total into stocks, crypto and cash, and sets one move alert on everything a member holds.' },
  calendar: { name: 'Dividend and earnings calendar', page: 'allbrokers', what: 'The next 30 days for everything a member holds, at every broker.' },
  idleCash: { name: 'Idle cash alert', page: 'allbrokers', what: 'Shows uninvested cash at each broker. A weekly notice goes only to members who switch it on.' },
  brightCash: { name: 'Bright Cash', page: 'brightcash', orders: true, what: 'A member keeps a list of what to sell first. When they need cash they see the sales, confirm, and the money stays at their own broker.' },
  rebalance: { name: 'Rebalance in one tap', open: '#/rules', orders: true, what: 'Rules across accounts can include linked brokers. The member sees every order across all of them and confirms once.' },
  taxLoss: { name: 'Tax-loss finder for every broker', open: '#/taxpilot', orders: true, what: 'The tax autopilot also looks at linked brokers. The member picks the sales, sees the costs and confirms.' },
  ownStrategies: { name: 'Strategies on a member\'s own broker', open: '#/strategies', orders: true, what: 'Strategies and the leveraged ETF trio can use a linked broker. Brightolio prepares the orders and sends a notice; the member confirms each time.' },
};
const stored = () => { const v = siteGet(KEY, {}); return v && typeof v === 'object' ? v : {}; };
export const toolOn = id => Object.hasOwn(TOOLS, id) && stored()[id] === true;
export const toolFor = (id, user) => toolOn(id) || user?.role === 'admin';
export const needTool = (id, user) => { if (!toolFor(id, user)) throw bad('This is not available yet.', 403); };
/** Pages left out of the menu for this member (src/core/auth.js adds them to the sections that are off). */
export const pagesHidden = user => { const by = {}; for (const [id, t] of Object.entries(TOOLS)) if (t.page) by[t.page] ||= toolFor(id, user); return Object.keys(by).filter(p => !by[p]); };
export function toolsAdmin() {
  return { title: 'Tools across brokers', about: 'Each switch shows a tool to members. You always see them, so you can try each one first.',
    tools: Object.entries(TOOLS).map(([id, t]) => ({ id, name: t.name, what: t.what, on: toolOn(id), tag: t.orders ? 'Places orders' : null, page: t.open || '#/accounts/' + t.page })) };
}
export async function setTool(admin, id, on, ip) {
  if (!Object.hasOwn(TOOLS, id) || typeof on !== 'boolean') throw bad('Unknown switch');
  await siteSet(KEY, { ...stored(), [id]: on }); await audit(admin.id, 'broker_tool', { id, on }, ip);
  return toolsAdmin();
}
