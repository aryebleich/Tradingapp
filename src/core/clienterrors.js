// Error monitoring (ERR-01): errors that happen in members' browsers and in the Android app.
// The website and the app send each error once to POST /api/client-errors; the owner sees them in
// Admin → Analytics → System health, grouped by message, with how often, on how many devices or
// sessions, the version, the page and the last stack.
//
// No personal data: email addresses, phone and account numbers, long tokens and the query part of
// links are taken out before anything is kept, the user is kept only as a count of distinct
// members, and each sender is rate limited. Browser noise that is not ours (extensions, "Script
// error." from other sites, ResizeObserver warnings) is dropped.
import { siteGet, siteSet } from '../admin/site.js';

const MAX_GROUPS = 100;
const SOURCES = new Set(['web', 'android']);

/** Takes out what could identify a person or open an account, and the query part of links. */
export function scrub(text, max = 400) {
  // Cut first: these patterns get slow on long text, and anyone can send a report.
  return String(text ?? '').slice(0, max * 3)
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]')
    .replace(/(https?:\/\/[^\s?#)]+)[?#][^\s)]*/g, '$1')
    .replace(/\b(?:Bearer|token|key|secret|password)[=: ]+\S+/gi, m => m.split(/[=: ]/)[0] + '=[hidden]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[token]')
    .replace(/\+?\d[\d ().-]{7,}\d/g, '[number]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Stacks keep their lines, each scrubbed, at most 12 lines. */
export const scrubStack = s => String(s ?? '').split('\n').slice(0, 12).map(l => scrub(l, 240)).filter(Boolean).join('\n').slice(0, 1600);

/** The grouping key: the message with numbers and quoted values made generic, so repeats count as one. */
export const groupKey = (source, message) => source + ':' + message.replace(/\d+/g, '#').replace(/(["'`]).*?\1/g, '…').toLowerCase().slice(0, 160);

const NOISE = /ResizeObserver loop|^Script error\.?$|chrome-extension:|moz-extension:|safari-extension:|Non-Error promise rejection captured|AbortError|The user aborted a request|Load failed$|NetworkError when attempting|Failed to fetch$/i;
export const isNoise = (message, stack = '') => !message || NOISE.test(message) || /(?:chrome|moz|safari)-extension:/.test(stack);

let groups = null;
const load = () => (groups ||= [...(siteGet('clientErrors', []) || [])]);
let saveTimer = null;
const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => siteSet('clientErrors', groups).catch(() => {}), 3000); saveTimer.unref?.(); };

/** Records one report; returns false when it was dropped (noise or a bad source). */
export function noteClientError(body = {}, { user = null, now = Date.now() } = {}) {
  const source = SOURCES.has(body.source) ? body.source : null;
  const message = scrub(body.message);
  const stack = scrubStack(body.stack);
  if (!source || isNoise(message, stack)) return false;
  const list = load(), key = groupKey(source, message);
  const where = scrub(body.where, 120), version = scrub(body.version, 40), device = scrub(body.device, 80);
  let g = list.find(x => x.key === key);
  if (!g) {
    g = { key, source, message, count: 0, first: now, at: now, users: 0, userIds: [], where, version, device, stack, fatal: false };
    list.unshift(g);
  }
  g.count++; g.at = now; g.message = message;
  if (where) g.where = where;
  if (version) g.version = version;
  if (device) g.device = device;
  if (stack) g.stack = stack;
  if (body.fatal) g.fatal = true;
  // Distinct members, counted with a short scrambled tag per member (never shown), at most 200.
  if (user != null) {
    const tag = (Math.imul(Number(user) || 0, 2654435761) >>> 0).toString(36);
    if (!g.userIds.includes(tag) && g.userIds.length < 200) { g.userIds.push(tag); g.users = g.userIds.length; }
  }
  list.sort((a, b) => b.at - a.at);
  list.length = Math.min(list.length, MAX_GROUPS);
  save();
  return true;
}

/** The owner's list, newest first, without the member tags. */
export const listClientErrors = () => load().map(({ userIds, ...g }) => g).sort((a, b) => b.at - a.at);
export async function clearClientErrors() { groups = []; await siteSet('clientErrors', []); }

/** Express handlers: the report (anyone, rate limited) and the owner's list. */
export function clientErrorsHandler({ rateLimit }) {
  return (req, res) => {
    const who = req.user?.id ? 'u' + req.user.id : 'ip' + req.ip;
    if (!rateLimit('clienterr:' + who, 30, 600e3)) return res.status(429).json({ error: 'Too many reports' });
    const kept = noteClientError(req.body || {}, { user: req.user?.id ?? null });
    res.json({ ok: true, kept });
  };
}
