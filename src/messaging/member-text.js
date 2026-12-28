// The reply to a text from a linked member (a verified phone on their account), shared by the Twilio
// number (/twilio/sms in server.js) and the Telnyx text line (src/messaging/textline.js): plan check,
// rate limit, one credit per reply, then the commands (src/messaging/commands.js) or the AI assistant.
import { audit } from '../core/db.js';
import { rateLimit } from '../core/auth.js';
import { isPaid } from '../trading/fees.js';
import * as CR from '../billing/credits.js';
import { aiEnabled, interpret, toCommand } from '../ai/assistant.js';
import { handleCommand, normalize, helpText, KNOWN, CHAT_WORDS, FREE_COMMANDS } from './commands.js';

// A stock look-up ("AAPL", "AAPL CHART", "CHART AAPL", "AAPL INFO"), answered without the AI.
export const isLookup = body => (/^\s*[A-Za-z][A-Za-z0-9.]{0,5}\s*$/.test(body) && !CHAT_WORDS.has(body.trim().toUpperCase()))
  || /^\s*[A-Za-z][A-Za-z0-9.]{0,5}\s+(chart|earnings|news|price|quote|info)\s*$/i.test(body) || /^\s*(chart|earnings|news|info)\s+[A-Za-z][A-Za-z0-9.]{0,5}\s*$/i.test(body);

// Commands first; anything else goes to the AI assistant, which turns it into a command or answers.
// A trade the AI understood still needs the PIN, so the reply tells the user exactly what to send.
// opts.liveAllowed false keeps every order on the practice account (the text line, unless the owner's gate is on).
export async function smsReply(user, body, opts = {}) {
  const lookup = isLookup(body);
  if (lookup || KNOWN.includes(normalize(body).split(' ')[0]) || !aiEnabled()) return handleCommand(user, body, opts);
  const r = await interpret(user, body), cmd = toCommand(r);
  if (!cmd) return (r.reply || helpText({ live: opts.liveAllowed !== false, line: !!opts.line })).slice(0, 600);
  const last = body.trim().split(/\s+/).pop(), pin = /^\d{4,8}$/.test(last) ? last : null;
  const out = await handleCommand(user, pin ? `${cmd} ${pin}` : cmd, opts);
  return /needs your PIN/.test(out) ? `To do that, reply: ${cmd} <your PIN>` : out;
}

// Starter (free): look-ups, watchlist, alerts, plan and their own trades by text; questions in their
// own words, recurring buys and bots are Pro and up.
export async function memberReply(user, body, { from = null, liveAllowed = true, line = false, via = 'text' } = {}) {
  const text = String(body || '');
  if (!isPaid(user) && !FREE_COMMANDS.includes(normalize(text).split(' ')[0]) && !isLookup(text)) return 'Questions in your own words, recurring buys and bots by text are part of Brightolio Pro. On your plan: any ticker (AAPL), AAPL CHART, AAPL INFO, WATCH AAPL, ALERT AAPL 250, BAL, PLAN. Text HELP for all.';
  if (!rateLimit('sms:' + user.id, 30, 3600e3)) return 'Too many messages, try again later.';
  if (normalize(text) === 'UPGRADE') { await audit(user.id, 'sms_command', { cmd: 'UPGRADE' }, from); return handleCommand(user, 'UPGRADE'); } // PAY-04: asking to pay never costs a credit
  if (via !== 'telegram' && !(await CR.trySpend(user, 'sms', { memo: 'reply' }))) return 'You are out of credits for text replies. Buy a credit pack in the app under Plans & billing.';
  let reply;
  try { reply = await smsReply(user, text, { liveAllowed, line, via }); } catch (e) { reply = 'Error: ' + e.message; }
  await audit(user.id, 'sms_command', { cmd: text.split(/\s+/)[0], ...(line ? { via: 'text_line' } : via === 'telegram' ? { via } : {}) }, from);
  return reply;
}
