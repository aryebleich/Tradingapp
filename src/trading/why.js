// "Why did it trade?" (EXPL-01): one plain sentence per automated order, written by code from the values the
// automation decided on (no AI) and saved with the order, then with its fill (fills.why). A trade from before
// reasons were kept says so: a reason is never made up afterwards.
import express from 'express';
import { all } from '../core/db.js';
import { nyTime } from '../core/time.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { compile, operand, RULE } from './engine.js';

export const cleanWhy = v => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s ? (s.length > 400 ? s.slice(0, 397) + '...' : s) : null; };
const n2 = v => (Math.abs(v) >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(+v.toFixed(2)));
const pct = v => `${v > 0 ? '+' : ''}${(+v).toFixed(1)}%`;
const usd = v => `$${(+v).toFixed(2)}`;
// Writing the reason must never stop an order (a protective sell above all): a problem here gives a plain fallback.
const safe = (fn, fallback) => (...a) => { try { return fn(...a); } catch { return fallback; } };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// The rule lines that were true on the last bar, with their numbers: "RSI(14) was 27.4, below 30".
export const ruleValues = safe((rules, closes) => {
  const i = closes.length - 1, WORD = { '>': 'above', '<': 'below', '>=': 'at or above', '<=': 'at or below' };
  return String(rules || '').split('\n').map(s => s.trim()).filter(Boolean).filter(l => compile(l, closes)[0](i)).map(l => {
    const m = l.toUpperCase().match(RULE), side = t => { const c = /^-?\d/.test(t.trim()), v = operand(t, closes)[i]; return { c, name: t.trim() === 'CLOSE' ? 'the price' : t.trim(), v }; };
    const a = side(m[1]), b = side(m[3]), right = b.c ? m[3].trim() : `${b.name} (${n2(b.v)})`;
    return m[2].startsWith('CROSSES') ? `${a.name} (${n2(a.v)}) crossed ${m[2] === 'CROSSES_ABOVE' ? 'above' : 'below'} ${right}` : `${a.name} was ${n2(a.v)}, ${WORD[m[2]]} ${right}`;
  }).join(' and ');
}, 'its rule was met');

// A rotation strategy, tree or playbook: w is the walkdown that produced the order (src/rotation/runner.js).
export const strategyWhy = safe((s, w, ticker, side, { overrides } = {}) => {
  const weight = w.weights?.[ticker] || 0, picks = Object.entries(w.weights || {}).filter(([, v]) => v > 0).map(([t, v]) => `${t} ${(v * 100).toFixed(0)}%`).join(', ') || 'cash';
  const steps = p => p.slice(-3).map(x => { const d = String(x.decision || '').replace(/\s*→.*$/, ''); return x.t === 'cmp' && x.rule && !x.label.includes(' vs ') ? `${x.label}, ${x.rule} (${d})` : `${x.label}: ${d}`; }).join('; ');
  let why = '';
  if (w.sleeves) why = w.sleeves.filter(x => x.ticker && (weight ? x.ticker === ticker : true)).slice(0, 2).map(x => steps(x.path || [])).filter(Boolean).join('; ');
  else if (w.ranking) { const k = w.ranking.findIndex(r => r.ticker === ticker), r = w.ranking[k]; if (r) why = `${ticker} ranked ${k + 1} of ${w.ranking.length} by its ${s.spec.params?.lookback}-day return (${pct(r.score)})`; }
  else if (w.exits) {
    const x = w.exits.find(e => e.ticker === ticker), c = w.candidates?.find(r => r.ticker === ticker);
    if (x) why = `${ticker} is ${x.why}`.replace('is held', 'was held'); else if (c && w.buys?.includes(ticker)) why = `${ticker} pulled back ${Math.abs(c.pullback).toFixed(1)}% from its high with RSI ${c.rsi.toFixed(0)}, still above its 200-day average`;
  } else if (w.trace) why = w.trace.filter(x => x.rule && x.result).slice(-3).map(x => (x.result === 'then' ? `${x.rule}: yes` : x.result === 'else' ? `${x.rule}: no` : `${x.rule}: ${x.result}`)).join('; ');
  const act = weight ? `${side === 'buy' ? 'raise' : 'cut'} ${ticker} to its ${(weight * 100).toFixed(0)}% share` : `sell ${ticker}, which is no longer picked (now ${picks})`;
  return cleanWhy(`"${s.name}" said to ${act}${why ? `. ${cap(why)}` : ''}${w.capital?.throttle < 1 ? `. Reality Check had cut its money to ${(w.capital.throttle * 100).toFixed(0)}%` : ''}${overrides && Object.keys(overrides).length ? '. Some values were typed in by hand' : ''}.`);
}, 'The strategy moved to its new targets.');
export { usd as usdWhy, pct as pctWhy };

// ---------- reading it back ----------
const HAND = { web: 'You placed this order', manual: 'You placed this order', sms: 'You sent this order by text', hotline: 'You placed this order by phone', alpaca: 'Placed at Alpaca, or by an order that rested there', 'paper-limit': 'Your limit order reached its price', 'paper-stop': 'Your stop order reached its price', 'paper-stop_limit': 'Your stop-limit order reached its price' };
export const byHand = f => !f.why && !!HAND[f.source];
export function reasonOf(f) {
  if (f.why) return { text: f.why, saved: true };
  if (HAND[f.source]) return { text: HAND[f.source] + '.', saved: false };
  return { text: 'Sent by an automation. The values behind it were not saved with this trade.', saved: false };
}
// { fill id: text } for the journal; hand orders say so too.
export const whyMap = fills => new Map(fills.map(f => [f.id, reasonOf(f).text]));

// This week's automated trades, by strategy, for the weekly review on the Coach tab. Weeks start Monday, New York.
export function weekAutos(fills, trips, nameOf, t = Date.now()) {
  const n = nyTime(t), d = new Date(`${n.day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const from = d.toISOString().slice(0, 10), out = {}, row = k => (out[k] ||= { name: k, buys: 0, sells: 0, pnl: 0, closed: 0, last: null });
  for (const f of fills) { if (byHand(f) || nyTime(f.at).day < from) continue; const r = row(nameOf(f.source, f.why)); r[f.side === 'buy' ? 'buys' : 'sells']++; r.last = { symbol: f.symbol, side: f.side, at: f.at, ...reasonOf(f) }; }
  for (const x of trips) { if (nyTime(x.closedAt).day < from) continue; const r = out[nameOf(x.source)]; if (r) { r.pnl = +(r.pnl + x.pnl).toFixed(2); r.closed++; } }
  return Object.values(out).sort((a, b) => b.buys + b.sells - a.buys - a.sells);
}
// Source -> the member's own name for the strategy ("scanner:4" -> its name).
export async function namer(userId) {
  const { catalogue, keyOf } = await import('./posstrategy.js');
  const [list, scans] = await Promise.all([catalogue(userId), all('SELECT id, name FROM scanners WHERE user_id = ?', userId)]);
  const by = Object.fromEntries([...list.map(x => [x.key, x.name]), ...scans.map(x => [`scanner:${x.id}`, `Scanner: ${x.name}`])]);
  const MORE = { bot: 'Rule bot', guard: 'Automatic stop-loss or take-profit', schedule: 'Scheduled order', momentum: 'Momentum plan', intraday: 'Intraday dips', newspicks: 'AI morning picks', levtrio: 'Leveraged ETF trio', equalize: 'Equalize accounts', family: 'Family plan', income: 'Options income bot' };
  // A resting paper order keeps its own source; its saved reason says which automation left it.
  return (src, why) => (why && HAND[src] ? (/^Leveraged ETF breakout/.test(why) ? 'Leveraged ETF breakout' : 'Scheduled order') : null) || by[keyOf(src)] || by[src] || MORE[String(src).split(':')[0]] || (HAND[src] ? 'Resting order' : 'Automation');
}

export const whyRouter = (() => {
  const r = express.Router(); r.use(requireUser);
  // The last 100 automated trades of one account, each with its reason.
  r.get('/', async (req, res) => {
    if (!rateLimit('why:' + req.user.id, 120, 3600e3)) throw Object.assign(new Error('Too many requests this hour'), { status: 429 });
    const account = String(req.query.account || 'paper');
    const fills = await all('SELECT id, symbol, side, qty, price, source, why, at FROM fills WHERE user_id = ? AND account = ? ORDER BY at DESC, id DESC LIMIT 500', req.user.id, account);
    const nameOf = await namer(req.user.id), list = fills.filter(f => !byHand(f)).slice(0, 100);
    res.json({ account, trades: list.map(f => ({ id: f.id, at: f.at, symbol: f.symbol, side: f.side, qty: f.qty, price: f.price, by: nameOf(f.source, f.why), ...reasonOf(f) })), note: 'Written from the values each automation used when it sent the order. It explains the rule, not whether the trade was a good idea.' });
  });
  return r;
})();
