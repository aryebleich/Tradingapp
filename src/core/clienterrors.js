// Error monitoring (ERR-01): errors that happen in members' browsers and in the Android app.
// The website and the app send each error once to POST /api/client-errors; the owner sees them in
// Admin → Analytics → System health, grouped by message, with how often, on how many devices or
// sessions, the version, the page and the last stack.
//
// No personal data: email addresses, phone and account numbers, long tokens and the query part of
// links are taken out before anything is kept, the user is kept only as a count of distinct
// members, and each sender is rate limited. Browser noise that is not ours (extensions, "Script
// error." from other sites, ResizeObserver warnings) is dropped.
import crypto from 'node:crypto';
import { siteGet, siteSet } from '../admin/site.js';
import { all, run } from './db.js';

const MAX_GROUPS = 100, KEEP_MS = 30 * 86400e3;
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

// One row per kind of error, added to in the database: the live server runs more than one process, and
// a list kept in memory by each would overwrite the other's.
/** Counts a member without keeping who: a one-way tag, different for every error, that is never shown. */
const memberTag = (key, user) => crypto.createHmac('sha256', String(process.env.ENCRYPTION_KEY || 'client-errors')).update(key + '|' + user).digest('hex').slice(0, 16);

let moved = null;
/** Reports kept the old way (one list in the site settings) move into the table once. */
const moveOld = () => (moved ||= (async () => {
  const old = siteGet('clientErrors', []) || [];
  if (!old.length) return;
  for (const g of old) await run('INSERT OR IGNORE INTO client_errors (key, source, message, count, first_at, at, page, version, device, stack, fatal) VALUES (?,?,?,?,?,?,?,?,?,?,?)', g.key, g.source, g.message, g.count, g.first, g.at, g.where || '', g.version || '', g.device || '', g.stack || '', g.fatal ? 1 : 0);
  await siteSet('clientErrors', []);
})().catch(() => { moved = null; }));

/** Records one report; false when it was dropped (noise or a bad source). */
export async function noteClientError(body = {}, { user = null, now = Date.now() } = {}) {
  const source = SOURCES.has(body.source) ? body.source : null;
  const message = scrub(body.message);
  const stack = scrubStack(body.stack);
  if (!source || isNoise(message, stack)) return false;
  await moveOld();
  const key = groupKey(source, message);
  const { changes } = await run(`INSERT INTO client_errors (key, source, message, count, first_at, at, page, version, device, stack, fatal) VALUES (?,?,?,1,?,?,?,?,?,?,?)
    ON CONFLICT(key) DO UPDATE SET count = count + 1, at = excluded.at, message = excluded.message, fatal = MAX(fatal, excluded.fatal),
      page = COALESCE(NULLIF(excluded.page, ''), page), version = COALESCE(NULLIF(excluded.version, ''), version),
      device = COALESCE(NULLIF(excluded.device, ''), device), stack = COALESCE(NULLIF(excluded.stack, ''), stack)`,
  key, source, message, now, now, scrub(body.where, 120), scrub(body.version, 40), scrub(body.device, 80), stack, body.fatal ? 1 : 0);
  if (user != null && changes) await run('INSERT OR IGNORE INTO client_error_members (key, tag) SELECT ?, ? WHERE (SELECT COUNT(*) FROM client_error_members WHERE key = ?) < 200', key, memberTag(key, user), key);
  // Old kinds go after 30 days. Over the limit, one-off kinds go first, so a flood of made-up reports
  // can't push out an error that members really keep hitting.
  await run('DELETE FROM client_errors WHERE at < ? OR key IN (SELECT key FROM client_errors ORDER BY (count > 1) DESC, at DESC LIMIT -1 OFFSET ?)', now - KEEP_MS, MAX_GROUPS);
  await run('DELETE FROM client_error_members WHERE key NOT IN (SELECT key FROM client_errors)');
  return true;
}

/** The owner's list, newest first; members only as a count. */
export async function listClientErrors() {
  await moveOld();
  const rows = await all('SELECT e.*, (SELECT COUNT(*) FROM client_error_members m WHERE m.key = e.key) AS users FROM client_errors e ORDER BY e.at DESC');
  return rows.map(({ first_at, page, fatal, ...g }) => ({ ...g, first: first_at, where: page || '', fatal: !!fatal }));
}
export async function clearClientErrors() { await moveOld(); await run('DELETE FROM client_error_members'); await run('DELETE FROM client_errors'); }

/** Express handlers: the report (anyone, rate limited) and the owner's list. */
export function clientErrorsHandler({ rateLimit }) {
  return async (req, res) => {
    const who = req.user?.id ? 'u' + req.user.id : 'ip' + req.ip;
    if (!rateLimit('clienterr:' + who, 30, 600e3) || !rateLimit('clienterr:all', 1500, 600e3)) return res.status(429).json({ error: 'Too many reports' });
    const kept = await noteClientError(req.body || {}, { user: req.user?.id ?? null });
    res.json({ ok: true, kept });
  };
}
