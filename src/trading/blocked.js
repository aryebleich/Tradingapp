// A rule stopped an automated order (RISK-02): the member hears about it in the inbox and by push, at most once
// per rule a day, because a bot that checks every minute would otherwise repeat itself all day. Orders placed by
// hand get their answer on screen, so they send nothing. Free: no text and no email.
import { run, all, now } from '../core/db.js';
import { nyTime } from '../core/time.js';
import { pushToUser } from '../messaging/webpush.js';
import { byPerson } from './pausedays.js';

export const RULES = { lock: 'Account lock', kill: 'Kill switch', paused: 'Paused days', count: 'Buys per day', plan: 'Your day plan', trade: 'Rules for each trade', deny: 'Never-buy list', allow: 'Allowed symbols', size: 'Largest single buy', budget: 'New-buy budget', position: 'Largest position', loss: 'Daily loss limit', volatility: 'Graduated limits', band: 'Price protection', halt: 'Trading halts', auto: 'Automatic order limits', dry: 'Dry run', other: 'Risk controls' };
const who = s => (/hook/.test(s) ? 'webhook alert' : /^ai|agent|mcp/.test(s) ? 'AI bot' : /^paper-/.test(s) ? 'waiting practice order' : /rule|basket|rebal|strateg/.test(s) ? 'automated portfolio' : 'automation');
export const ruleOf = e => (RULES[e?.rule] ? e.rule : e?.locked ? 'lock' : e?.paused ? 'paused' : e?.plan ? 'plan' : 'other');

export async function noticeBlocked(userId, { account, symbol, side, source, byHand }, e, t = now()) {
  if (!e?.risk || byPerson({ byHand }, source)) return false;
  const rule = ruleOf(e), day = nyTime(t).day, detail = JSON.stringify({ rule, account, symbol, side, source: who(String(source || '')), why: String(e.message).slice(0, 200) });
  // One statement, so two servers can't both send it.
  const first = (await run("INSERT INTO risk_log (user_id, day, kind, detail, at) SELECT ?, ?, 'block', ?, ? WHERE NOT EXISTS (SELECT 1 FROM risk_log WHERE user_id = ? AND day = ? AND kind = 'block' AND json_extract(detail, '$.rule') = ?)", userId, day, detail, t, userId, day, rule)).changes > 0;
  if (first) await pushToUser(userId, { title: 'Automated order stopped', body: `${RULES[rule]}: a ${who(String(source || ''))} wanted to ${side === 'sell' ? 'sell' : 'buy'} ${symbol}. ${String(e.message).slice(0, 160)} More stops by this rule today are not sent.`, url: '/app#/risk', kind: 'orders' }).catch(() => {});
  return first;
}
export const recentBlocks = async userId => (await all("SELECT detail, at FROM risk_log WHERE user_id = ? AND kind = 'block' ORDER BY id DESC LIMIT 10", userId)).map(x => { const d = JSON.parse(x.detail); return { ...d, rule: RULES[d.rule] || RULES.other, at: x.at }; });
