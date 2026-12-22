// AI trading assistant for the web app (text or voice in the browser). The model (a free one, or
// Claude as the upgrade) answers market
// questions with live tools (prices, technicals, news, the user's portfolio, backtests, web search
// for fundamentals) and drafts strategies in the rule language; the user saves, backtests or
// deploys a draft with a button. Practice (paper) orders are prepared by the assistant and sent
// only when the user presses the button on the order card; it never places real-money orders.
import express from 'express';
import { tierOf, ULTIMATE_NAME } from '../billing/sale.js';
import { trySpend } from '../billing/credits.js';
import { mayShareAccount } from './aiaccess.js';
import { provider } from './llm.js';
import { llmEnabled, llmInfo, toolChat } from './llm.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { getBars, accountSummary } from '../trading/brokers.js';
import { backtest, warmupFor, compile } from '../trading/engine.js';
import { heuristic } from './ai.js';
import { snapshot } from '../market/ta.js';
import { researchTools } from '../market/research.js';
import { isPaid, AI_LIMITS } from '../trading/fees.js';
import * as D from '../alpaca/data.js';
import { tradingTools, aiTradingRouter } from './aitrading.js';
import { withEvidence } from './ai-evidence.js';

export const chatEnabled = llmEnabled;
const DSL = `Strategy rules use one condition per line: <operand> <op> <operand>. Ops: > < >= <= crosses_above crosses_below.
Operands: Close, numbers, SMA(n), EMA(n), RSI(n), BBU(n,k), BBL(n,k), HIGH(n), LOW(n), ROC(n), MACD(f,s), MACDSIG(f,s,sig).
Entry lines must all be true (AND); any exit line closes the trade (OR). Daily bars, long only.`;
const SYSTEM = `You are the Brightolio assistant inside an investing and trading app. Help with prices, the user's accounts, practice trades, market questions, analysis and simple strategies.
Write in simple, everyday English: short sentences, common words, no jargon. When a trading word is needed (like "limit order" or "buying power"), explain it in a few plain words the first time. Lead with the answer, then the detail.
Use the tools for every number you give. For the price now use live_quote; for how a price moved use price_history; for the user's practice account use paper_buying_power and paper_orders; for real-money balances and positions use live_balances (read only). Say which account a number is from.
Practice trades: when the user asks to buy or sell with practice (paper) money, call prepare_paper_order. It is shown as a card and is sent only when the user presses "Place paper order", so say that. If something is missing (how many, which symbol), ask first. After an order, paper_orders shows its status and how much filled.
Real-money orders: only with prepare_live_order, and only when that tool is available and the user clearly asks to use real money. It shows a red card the user must press and confirm, so say that. Without that tool you cannot place real-money orders; say so kindly and point to the Trade page (on the ${ULTIMATE_NAME} plan they can turn it on in the assistant).
Use sec_filing to summarize a 10-K or 10-Q, portfolio_stress_test for what-if crash questions, and web_search for company news and fundamentals, naming your sources.
To design or change a strategy, call propose_strategy with complete rules; the user then backtests, saves or deploys it with buttons.
${DSL}
Do not give personal investment advice or promise returns; explain risks plainly. Keep answers short. Use Markdown lists or small tables when they help.
Reply in the language the user writes in (Yiddish if they write Yiddish).`;

const sym = s => String(s || '').trim().toUpperCase();
const yearsAgo = n => new Date(Date.now() - n * 365 * 864e5).toISOString().slice(0, 10);

export function tools(user, ctx) {
  const defs = {
    technical_snapshot: { description: 'Technical indicators from daily bars: RSI, moving averages, momentum (ROC), volatility, 52-week range, MACD.', schema: { symbol: { type: 'string' } }, required: ['symbol'],
      run: async ({ symbol }) => { const b = await getBars(sym(symbol), yearsAgo(2), user.id); return { symbol: sym(symbol), dataSource: b.source, ...snapshot(b.closes) }; } },
    market_news: { description: 'Recent news headlines for symbols.', schema: { symbols: { type: 'string', description: 'Comma separated' } }, required: ['symbols'],
      run: async ({ symbols }) => (D.dataEnabled() ? (await D.news({ symbols: sym(symbols), limit: 8 })).map(n => ({ headline: n.headline, summary: n.summary?.slice(0, 300), source: n.source, at: n.created_at, symbols: n.symbols })) : { note: 'News feed is not configured on this server' }) },
    my_portfolio: { description: "The user's holdings and cash for one account (paper, alpaca, or a connected brokerage id).", schema: { account: { type: 'string' } }, required: [],
      run: async ({ account = 'paper' }) => { if (!mayShareAccount(provider())) return { note: 'The owner keeps account figures away from this AI service (Admin → AI & privacy). The user can see them on the Portfolio page.' }; const s = await accountSummary(user.id, account); return { account, equity: s.equity, cash: s.cash, positions: s.positions.map(p => ({ symbol: p.symbol, qty: p.qty, value: p.value, pnl: p.pnl })) }; } },
    backtest_rules: { description: 'Backtest entry/exit rules on daily data since 2016 and return the key results.', schema: { symbol: { type: 'string' }, entry: { type: 'string' }, exit: { type: 'string' }, stopLoss: { type: 'number' }, takeProfit: { type: 'number' }, trailingStop: { type: 'number' } }, required: ['symbol', 'entry', 'exit'],
      run: async a => {
        const b = await getBars(sym(a.symbol), '2016-01-01', user.id), cfg = { entry: a.entry, exit: a.exit, sl: a.stopLoss || 0, tp: a.takeProfit || 0, ts: a.trailingStop || 0, capital: 10000 };
        const r = backtest(b.closes, cfg, warmupFor(cfg), b.closes.length, b.dates);
        return { symbol: sym(a.symbol), dataSource: b.source, from: b.dates[0], ...r.m };
      } },
    propose_strategy: { description: 'Show the user a strategy draft they can backtest, save and deploy. Use the rule language exactly.', schema: { name: { type: 'string' }, symbol: { type: 'string' }, entry: { type: 'string' }, exit: { type: 'string' }, stopLoss: { type: 'number' }, takeProfit: { type: 'number' }, trailingStop: { type: 'number' }, explanation: { type: 'string' } }, required: ['name', 'symbol', 'entry', 'exit', 'explanation'],
      run: async a => {
        const probe = Array.from({ length: 300 }, (_, i) => 100 + i % 7); // checks the rules parse (throws a readable error)
        compile(a.entry, probe); compile(a.exit, probe);
        ctx.draft = { name: String(a.name).slice(0, 60), symbol: sym(a.symbol), entry: a.entry, exit: a.exit, sl: a.stopLoss || 0, tp: a.takeProfit || 0, ts: a.trailingStop || 0, explanation: a.explanation };
        return { shown: true };
      } },
  };
  Object.assign(defs, researchTools(user), tradingTools(user, ctx));
  for (const [k, f] of Object.entries(ctx.extraTools || {})) defs[k] = f;
  return defs;
}

// Runs the conversation with tools until the model answers (at most 8 tool rounds).
export async function chat(user, history, { extraTools } = {}) {
  const ctx = { draft: null, order: null, used: [], sources: [], extraTools };
  // Ultimate, with real-money orders turned on: the assistant can prepare them too.
  const { liveSettings } = await import('./aitrading.js'), ls = await liveSettings(user).catch(() => null);
  if (ls?.allowed && ls.enabled) { const { accountsFor } = await import('../ext/routes.js'); ctx.live = { ...ls, accounts: (await accountsFor(user.id)).filter(a => a.connected && a.live) }; }
  const r = await toolChat({ system: SYSTEM, messages: history, defs: tools(user, ctx) });
  ctx.used = r.used; ctx.sources = r.sources;
  return { reply: r.text, ...out(ctx) };
}
const out = ctx => ({ draft: ctx.draft, order: ctx.order || null, tools: [...new Set(ctx.used)], sources: ctx.sources.filter((s, i, a) => a.findIndex(x => x.url === s.url) === i).slice(0, 6) });

// Without an AI key the assistant still answers the common questions from live data.
export async function fallbackChat(user, history) {
  const text = String(history.at(-1)?.content || ''), lower = text.toLowerCase();
  const ticker = text.match(/\b[A-Z]{1,5}(?:\/USD)?\b/g)?.find(t => !['I', 'A', 'RSI', 'SMA', 'EMA', 'MACD', 'AND', 'OR', 'ETF', 'AI'].includes(t));
  const ctx = { draft: null, used: [], sources: [] }, defs = tools(user, ctx);
  if (/strategy|bot|buy when|sell when|rule|system/.test(lower)) {
    const h = heuristic(text);
    await defs.propose_strategy.run({ name: h.name, symbol: h.symbol, entry: h.entry, exit: h.exit, stopLoss: h.stopLoss, takeProfit: h.takeProfit, trailingStop: h.trailingStop, explanation: h.explanation || 'Built from the keywords in your message.' });
    return { tools: ['propose_strategy'], reply: `Here is a draft: **${h.name}** on ${h.symbol}. Entry: \`${h.entry.replace(/\n/g, ' AND ')}\`, exit: \`${h.exit.replace(/\n/g, ' OR ')}\`. Backtest it below, then save or deploy. (The full AI assistant needs a free AI key on the server: GROQ_API_KEY or GEMINI_API_KEY.)`, ...out(ctx) };
  }
  if (ticker) {
    const s = await defs.technical_snapshot.run({ symbol: ticker });
    const trend = s.aboveSma200 ? 'above' : 'below';
    return { tools: ['technical_snapshot'], reply: `**${s.symbol}** ${s.price}. RSI(14) ${s.rsi14}, ${trend} its 200-day average (${s.sma200}). Momentum: 1 month ${s.roc1m}%, 6 months ${s.roc6m}%, 1 year ${s.roc1y}%. Volatility ${s.vol20}% a year; ${s.fromHighPct}% from the 52-week high.${s.dataSource === 'synthetic' ? ' (Simulated data: no market data source is configured.)' : ''}`, ...out(ctx) };
  }
  return { reply: 'Ask me about a ticker (for example "How does AAPL look?") or describe a strategy ("buy SPY when RSI is below 30, sell above 60"). The full AI assistant needs a free AI key on the server: GROQ_API_KEY or GEMINI_API_KEY.', ...out(ctx) };
}

export function chatRouter({ extraTools } = {}) {
  const r = express.Router();
  r.use(requireUser);
  r.use('/', aiTradingRouter);
  r.get('/status', (req, res) => res.json({ ai: chatEnabled(), model: llmInfo() }));
  r.post('/chat', async (req, res) => {
    const limit = req.user.role === 'admin' && !req.user.previewPlan ? AI_LIMITS.ultimate : isPaid(req.user) ? AI_LIMITS[tierOf(req.user.plan)] || AI_LIMITS.pro : AI_LIMITS.free;
    // Beyond the plan's daily messages, each message costs a credit (Plans & billing → Credits).
    if (!rateLimit('chat:' + req.user.id, limit, 86400e3) && !(await trySpend(req.user, 'ai', { memo: 'over the daily allowance' }))) throw Object.assign(new Error(`Daily AI limit reached (${limit} messages) and no credits left. Buy a credit pack under Plans & billing.`), { status: 402, upgrade: true, credits: true, feature: 'More AI messages' });
    const history = (Array.isArray(req.body?.messages) ? req.body.messages : []).filter(m => m && m.content).slice(-20);
    if (!history.length || history.at(-1).role === 'assistant') throw Object.assign(new Error('Send a message'), { status: 400 });
    const extra = typeof extraTools === 'function' ? extraTools(req.user) : undefined;
    // Every answer says what it was built on and how sure it is (src/ai/ai-evidence.js, registry A-19).
    const on = chatEnabled();
    res.json(withEvidence(on ? await chat(req.user, history, { extraTools: extra }) : await fallbackChat(req.user, history), { by: on ? 'ai' : 'rules' }));
  });
  return r;
}
