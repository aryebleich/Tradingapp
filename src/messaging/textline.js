// The text line (TEXT-01): members text stock commands to Brightolio's Telnyx number, SMS_FROM_NUMBER
// (saved in Admin → Keys), and get the answer back by text. Off until the owner turns it on in
// Admin → Calls, texts & email → Texting numbers.
//
// Who can use it: a member whose verified phone (Settings → Phone) is the sender. Texting the line is
// their opt-in; STOP (and the other CTIA words) opts them out, START back in, HELP is free and says how
// to stop. Anyone else gets one short pointer to Settings → Phone (at most 3 an hour per number), unless the
// number is also someone's message drawer (the owner's, COMMS-FROM): then their texts go to that drawer as before.
// Orders by text stay on the practice (paper) account unless the owner turned on the legal gate
// "Real-money orders by text" (liveByText, Admin → Security → Legal gates; off by default).
// The same commands as the Twilio number (src/messaging/commands.js, member-text.js), one credit per reply.
// With the line on and no Twilio keys, the site's other texts (sign-in and phone codes, price alerts)
// go out from this number too (src/messaging/notify.js), never to a number that sent STOP.
//
// Privacy as in src/sms-voice: no message text and no phone number is stored or logged here; the
// opt-out list keeps only a keyed hash of the number.
import { one, run, now } from '../core/db.js';
import { hmac } from '../core/crypto.js';
import { rateLimit } from '../core/auth.js';
import { siteGet, siteSet, normalizePhone } from '../admin/site.js';
import { legalGate } from '../core/legal-gates.js';
import { isE164 } from '../sms-voice/phone.js';
import { getAdapter } from '../sms-voice/adapter.js';
import { keywordOf, clog } from '../sms-voice/core.js';
import '../sms-voice/index.js'; // registers the adapters
import { userByPhone, helpText } from './commands.js';
import { memberReply } from './member-text.js';

export const LINE_PER_HOUR = 600; // every text in or out of the line, so a flood cannot run up the bill
// COMMS_HELP_REPLY=off (docs/COMMS_SETUP.md): the provider already confirms STOP and START itself, so the line
// records the choice without a second reply. HELP still answers, because it carries the member commands.
const providerAnswers = () => process.env.COMMS_HELP_REPLY === 'off';

export const STRANGER = "This is Brightolio's texting line for members. To use it, add this phone in the Brightolio app under Settings → Phone, then text HELP. Info only, not advice. Msg & data rates may apply. Reply STOP to opt out.";
export const STOPPED = 'You will get no more texts from Brightolio on this number. Reply START to turn them back on.';
export const STARTED = 'Texts from Brightolio are back on. Text HELP for the commands. Reply STOP to opt out.';

// ---------- settings ----------
export const lineNumber = () => { const n = normalizePhone(process.env.SMS_FROM_NUMBER || ''); return isE164(n) ? n : null; };
// carrierOk: the owner says the carriers approved the number (10DLC). Until then members don't see it, because their texts would not arrive.
export const settings = () => { const s = siteGet('textLine', {}) || {}; return { enabled: s.enabled === true, carrierOk: s.carrierOk === true }; };
export async function saveSettings({ enabled, carrierOk } = {}) {
  if ([enabled, carrierOk].every(v => v === undefined) || [enabled, carrierOk].some(v => v !== undefined && typeof v !== 'boolean')) throw Object.assign(new Error('Say on or off'), { status: 400 });
  const s = settings(); await siteSet('textLine', { enabled: enabled ?? s.enabled, carrierOk: carrierOk ?? s.carrierOk });
  return status();
}
const adapter = () => { try { const a = getAdapter(); return a.configured() ? a : null; } catch { return null; } };
export const lineOn = () => settings().enabled && !!lineNumber() && !!adapter();
/** The number members see, or null. */
export const shownNumber = () => (lineOn() && settings().carrierOk ? lineNumber() : null);
// MEMBER-02: what the plans and the home page say about trading by text and phone, so they never promise more than the two pages do.
const PLAN_LINE = 'Trading and alerts by text and phone';
export const planNote = () => (process.env.TWILIO_FROM ? '' : shownNumber() ? 'phone coming soon' : 'coming soon');
export const planText = t => { const n = planNote(); return n && typeof t === 'string' ? t.replaceAll(PLAN_LINE, () => `${PLAN_LINE} (${n})`) : t; };
export const planTexts = plans => Object.fromEntries(Object.entries(plans).map(([k, p]) => [k, { ...p, features: (p.features || []).map(planText) }]));
export const liveByText = () => legalGate('liveByText');
// What still stops the line, in the order to fix it (Admin → Calls, texts & email shows the list).
export const missing = () => [
  ...(lineNumber() ? [] : ['SMS_FROM_NUMBER']),
  ...(process.env.TELNYX_API_KEY ? [] : ['TELNYX_API_KEY']),
  ...(process.env.TELNYX_PUBLIC_KEY ? [] : ['TELNYX_PUBLIC_KEY']),
  ...(settings().enabled ? [] : ['the switch below']),
];
export const status = () => ({ ...settings(), number: lineNumber(), ready: !!adapter(), on: lineOn(), liveByText: liveByText(), missing: missing() });
export const isLineNumber = to => lineOn() && to === lineNumber();

// ---------- opt-out list (keyed hash of the number only) ----------
export const phoneKey = phone => hmac(`textline:${normalizePhone(phone)}`);
export const optedOut = async phone => !!(await one('SELECT 1 AS x FROM sms_line_optout WHERE phone_key = ?', phoneKey(phone)));
export async function setOptOut(phone, out) {
  if (out) await run('INSERT INTO sms_line_optout (phone_key, at) VALUES (?,?) ON CONFLICT(phone_key) DO UPDATE SET at = excluded.at', phoneKey(phone), now());
  else await run('DELETE FROM sms_line_optout WHERE phone_key = ?', phoneKey(phone));
}

// ---------- an inbound text on the line (called by src/sms-voice/core.js after the event was claimed) ----------
// Returns { outcome, userId?, after }: the reply is worked out and sent once Telnyx has its 200.
export async function receiveLineSms(ev, a = getAdapter(), { drawer = false } = {}) {
  const peer = ev.from, from = ev.to, kw = keywordOf(ev.text);
  const say = text => async () => { await a.sendSms({ from, to: peer, text: String(text).slice(0, 1500) }); };
  if (!isE164(peer)) return { outcome: 'invalid', after: [] };
  const user = await userByPhone(peer);
  // Not a member, and the number is also someone's message drawer (COMMS-FROM gives SMS_FROM_NUMBER to the
  // owner): the text goes to that drawer exactly as before the line was on, STOP and HELP included.
  if (!user && drawer) return { outcome: 'to_drawer', after: [] };
  if (!rateLimit('textline:all', LINE_PER_HOUR, 3600e3)) { clog('warn', 'line_busy', { provider: a.name }); return { outcome: 'line_busy', after: [] }; }
  if (kw === 'stop') { await setOptOut(peer, true); clog('info', 'line_opt_out', { provider: a.name }); return { outcome: 'opt_out', after: providerAnswers() ? [] : [say(STOPPED)] }; }
  if (kw === 'start') { await setOptOut(peer, false); return { outcome: 'opt_in', after: providerAnswers() ? [] : [say(STARTED)] }; }
  if (await optedOut(peer)) return { outcome: 'opted_out', after: [] }; // after STOP, silence until START
  // ALP-SIGNUP: OPEN or APPLY answers with Alpaca's sign-up and the Connect link when the owner turned it on.
  const AS = await import('../alpaca/signup.js');
  if (AS.textOn() && AS.asksToOpen(ev.text)) {
    if (!rateLimit(`textline:signup:${phoneKey(peer)}`, 10, 3600e3)) return { outcome: 'rate_limited', after: [] };
    return { outcome: 'alpaca_signup', userId: user?.id, after: [say(AS.textReply({ member: !!user }))] };
  }
  if (!user) {
    if (!rateLimit(`textline:stranger:${phoneKey(peer)}`, 3, 3600e3)) return { outcome: 'not_member', after: [] };
    return { outcome: 'not_member', after: [say(STRANGER)] };
  }
  if (!rateLimit(`textline:member:${user.id}`, 60, 3600e3)) return { outcome: 'rate_limited', userId: user.id, after: [] };
  const live = liveByText();
  if (kw === 'help') return { outcome: 'help', userId: user.id, after: [say(helpText({ live, line: true }))] }; // HELP is free
  return { outcome: 'command', userId: user.id, after: [async () => say(await memberReply(user, String(ev.text || ''), { liveAllowed: live, line: true }))()] };
}

// ---------- the site's own texts from the line (notify.js, when there is no Twilio) ----------
export async function sendLineSms(to, body) {
  const p = normalizePhone(to), a = adapter(), from = lineNumber();
  if (!lineOn() || !a || !isE164(p)) return { skipped: true };
  if (await optedOut(p)) return { skipped: true, optedOut: true };
  if (!rateLimit('textline:all', LINE_PER_HOUR, 3600e3)) throw new Error('The texting line is busy. Please try again later.');
  const sent = await a.sendSms({ from, to: p, text: String(body).slice(0, 1500) });
  return { sid: sent.messageId, status: sent.status, via: 'text_line' };
}

// ---------- Admin: a test text to the owner's own verified phone (FIX-TEXT02) ----------
// Sends from the line's number even while the switch is off, then reads Telnyx's delivery result, so the owner
// sees why texts don't arrive (for example a 10DLC registration that isn't approved yet). Only to the admin's own
// verified phone (Settings → Phone): it can never text anyone else.
export const DELIVERY_HINTS = {
  40010: 'US carriers block texts from this number until its 10DLC campaign is approved. In Telnyx: Messaging → Compliance (10DLC), register the brand and campaign, and assign this number to the campaign.',
  40300: 'This phone texted STOP to the number. Text START to it, then try again.',
};
const FINAL = ['delivered', 'delivery_failed', 'sending_failed', 'delivery_unconfirmed'];
export async function testText(user, { a = adapter(), wait = ms => new Promise(r => setTimeout(r, ms)), tries = 5 } = {}) {
  const from = lineNumber();
  if (!from) return { ok: false, step: 'number', text: 'SMS_FROM_NUMBER is missing or not a full number like +15551234567 (Admin → Keys).' };
  if (!a) return { ok: false, step: 'keys', text: 'TELNYX_API_KEY and TELNYX_PUBLIC_KEY are needed (Admin → Keys).' };
  const u = await one('SELECT phone, phone_verified FROM users WHERE id = ?', user.id);
  const to = normalizePhone(u?.phone || '');
  if (!u?.phone_verified || !isE164(to)) return { ok: false, step: 'phone', text: 'Your own phone is not verified yet. Add it in Settings → Phone first: the line also only answers members whose phone is verified there.' };
  let sent;
  try { sent = await a.sendSms({ from, to, text: 'Brightolio test text: the texting line can reach this phone. Reply STOP to opt out.' }); }
  catch (e) { return { ok: false, step: 'send', code: e.code || null, text: `Telnyx refused to send${e.code ? ` (code ${e.code})` : ''}${e.detail ? `: ${e.detail}` : '.'}`, hint: DELIVERY_HINTS[e.code] || null }; }
  let st = { status: sent.status, errors: [] };
  for (let i = 0; i < tries && typeof a.messageStatus === 'function'; i++) {
    await wait(2500);
    try { st = await a.messageStatus(sent.messageId); } catch { break; }
    if (FINAL.includes(st.status)) break;
  }
  const err = st.errors?.[0];
  const ok = st.status === 'delivered' || st.status === 'sent' || st.status === 'delivery_unconfirmed';
  return { ok, step: 'delivery', status: st.status, code: err?.code || null,
    text: ok ? `Telnyx reports "${st.status}". If it doesn't arrive within a minute, the carrier dropped it (often 10DLC).` : err ? `Telnyx reports "${st.status}", code ${err.code}: ${err.detail || err.title}` : `Telnyx reports "${st.status}" (not delivered yet).`,
    hint: err ? DELIVERY_HINTS[err.code] || null : null, lineOn: lineOn() };
}
