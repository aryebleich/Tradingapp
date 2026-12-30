// Saved Brightolio Scripts (public/script.js) and their alerts: a script with "alert me" on is run on
// its symbol's daily prices after each trading day's close, and the user is told when one of its
// alertcondition() lines is true on the last bar (once per day and script).
import express from 'express';
import crypto from 'node:crypto';
import { one, all, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { run as runScript, firing } from '../../public/script.js';
import { cleanSpec, toScript } from '../../public/builder-core.js';
import { notifyUser } from '../messaging/notify-user.js';
import { nyTime } from '../core/time.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
const SYM = /^[A-Z][A-Z0-9.]{0,9}(\/USD)?$/;

// Daily candles: Alpaca's market data when set up, otherwise closes from the other price sources.
export async function dailyBars(symbol, days = 500, userId = null) {
  const start = new Date(Date.now() - days * 864e5).toISOString();
  try {
    const D = await import('../alpaca/data.js');
    if (D.dataEnabled()) { const r = (await D.bars(symbol, { timeframe: '1Day', start, limit: 5000 }))[symbol]; if (r?.length) return r.map(x => ({ t: Date.parse(x.t), o: x.o, h: x.h, l: x.l, c: x.c, v: x.v || 0 })); }
  } catch {}
  const { getBars } = await import('./brokers.js');
  const b = await getBars(symbol, start.slice(0, 10), userId);
  return b.closes.map((c, i) => ({ t: Date.parse(b.dates?.[i] || 0) || i, o: b.closes[i - 1] ?? c, h: c, l: c, c, v: 0 }));
}

export async function checkScript(s, t = now()) {
  const bars = await dailyBars(s.symbol, 500, s.user_id);
  if (bars.length < 30) return null;
  const out = runScript(s.source, bars), hits = firing(out);
  const day = nyTime(t).day;
  if (!hits.length || s.last_fired === day) return { hits: [] };
  await run('UPDATE scripts SET last_fired = ? WHERE id = ?', day, s.id);
  await notifyUser(s.user_id, `Script "${s.name}" on ${s.symbol}: ${hits.join('; ')} (close ${bars.at(-1).c}).`).catch(() => {});
  return { hits };
}
// Weekdays from 4:15 pm New York, once each.
export async function runScriptAlerts(t = now()) {
  const n = nyTime(t);
  if (n.weekend || n.minutes < 975) return 0;
  let done = 0;
  for (const s of await all('SELECT * FROM scripts WHERE alert = 1')) {
    if (s.last_checked === n.day) continue;
    await run('UPDATE scripts SET last_checked = ? WHERE id = ?', n.day, s.id);
    try { if ((await checkScript(s, t))?.hits?.length) done++; } catch (e) { console.warn('script alert', s.id, e.message); }
  }
  return done;
}

const limit = (req, key, n) => { if (!rateLimit(`${key}:${req.user?.id || req.ip}`, n, 3600e3)) throw bad('Too many requests. Try again in a little while.', 429); };
const parse = s => { try { return JSON.parse(s); } catch { return null; } };
/** The builder's spec is kept only while it still makes exactly this script; a script changed by hand is a script. */
function specOf(raw, source) { if (!raw || typeof raw !== 'object') return null; const s = cleanSpec(raw); return toScript(s) === source ? s : null; }

export const scriptsRouter = (() => {
  const r = express.Router();
  // C-10: a shared script by its link, for anyone who has it: a read-only copy, without who made it.
  r.get('/shared/:code', async (req, res) => {
    limit(req, 'scshared', 120); const c = String(req.params.code || ''), s = /^[\w-]{22}$/.test(c) ? await one('SELECT shared FROM scripts WHERE share_code = ?', c) : null, x = parse(s?.shared); if (!x) throw bad('This indicator is no longer shared.', 404);
    res.set('Cache-Control', 'no-store'); res.json({ name: x.name, source: x.source, spec: x.spec || null });
  });
  r.use(requireUser);
  const own = async req => { const s = await one('SELECT * FROM scripts WHERE id = ? AND user_id = ?', +req.params.id || 0, req.user.id); if (!s) throw bad('This indicator was not found.', 404); return s; };
  r.get('/', async (req, res) => res.json((await all('SELECT id, name, symbol, alert, last_fired, source, spec, share_code, updated_at FROM scripts WHERE user_id = ? ORDER BY updated_at DESC', req.user.id)).map(({ share_code, spec, ...s }) => ({ ...s, alert: !!s.alert, spec: parse(spec), share: share_code || null }))));
  r.post('/', async (req, res) => {
    limit(req, 'scsave', 240);
    const b = req.body || {}, name = String(b.name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60) || 'My script', symbol = String(b.symbol || 'SPY').trim().toUpperCase(), source = String(b.source || '');
    if (!SYM.test(symbol)) throw bad('Check the symbol');
    if (source.length > 20000) throw bad('Scripts are limited to 20,000 characters');
    // It has to run before it is saved (so an alert can never fail every evening).
    try { runScript(source, Array.from({ length: 60 }, (_, i) => ({ t: i, o: 100 + i, h: 101 + i, l: 99 + i, c: 100 + i, v: 1000 }))); } catch (e) { throw bad(e.message); }
    const s = specOf(b.spec, source), spec = s ? JSON.stringify(s) : null;
    if (b.id) { const u = await run('UPDATE scripts SET name = ?, symbol = ?, source = ?, alert = ?, spec = ?, updated_at = ? WHERE id = ? AND user_id = ?', name, symbol, source, b.alert ? 1 : 0, spec, now(), +b.id, req.user.id); if (!u.changes) throw bad('This indicator was not found. It may have been deleted on another device.', 404); }
    else {
      if ((await one('SELECT COUNT(*) AS n FROM scripts WHERE user_id = ?', req.user.id)).n >= 50) throw bad('Up to 50 saved scripts');
      b.id = Number((await run('INSERT INTO scripts (user_id, name, symbol, source, alert, spec, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)', req.user.id, name, symbol, source, b.alert ? 1 : 0, spec, now(), now())).lastInsertRowid);
    }
    await audit(req.user.id, 'script_saved', { id: b.id, alert: !!b.alert }, req.ip);
    res.json({ id: b.id });
  });
  r.post('/:id/share', async (req, res) => {
    limit(req, 'scshare', 60); const s = await own(req), on = req.body?.on !== false, code = on ? s.share_code || crypto.randomBytes(16).toString('base64url') : null;
    await run('UPDATE scripts SET share_code = ?, shared = ? WHERE id = ? AND user_id = ?', code, on ? JSON.stringify({ name: s.name, source: s.source, spec: parse(s.spec) }) : null, s.id, req.user.id);
    await audit(req.user.id, on ? 'script_shared' : 'script_unshared', { id: s.id }, req.ip); res.json({ code });
  });
  r.delete('/:id', async (req, res) => { await run('DELETE FROM scripts WHERE id = ? AND user_id = ?', +req.params.id, req.user.id); res.json({ ok: true }); });
  return r;
})();
