// SEC-27: security questions in front of Admin (the owner's choice, 2026-12-25). Once an admin has saved answers,
// Admin asks one of them when it is first opened after signing in, and again before a big change unless one was
// answered in the last 10 minutes. Nobody is locked out: an account without saved answers is never asked, a fresh
// Google sign-in always counts as an answer, and an account that can't use Google is not asked either.
// Only scrypt hashes of the answers are kept. State is in the database, so every server process agrees.
import express from 'express';
import crypto from 'node:crypto';
import { one, run, now, audit } from '../core/db.js';
import { hashSecret, verifySecret } from '../core/crypto.js';

export const QUESTIONS = [
  ['school', 'What was the name of the first school you went to?'],
  ['street', 'What street did you live on as a child?'],
  ['job', 'What was the first place you worked?'],
];
const FRESH_MS = 10 * 60e3, TRIES = 5, TRY_MS = 15 * 60e3;
// The changes that ask again: keys, admins and members, prices and fees, Stripe, live money, sign-in rules, the server.
const BIG = /^\/admin\/(?:users|prices|security|server|hosting|ledger|assess-fees|daffy|keys|phone-accounts|broker-tools|brokerage\/linked|vonage\/keypair|secret-questions|site\/(?:admins|mode|stripe|env|money|ria|fees|credits|drive|upgrades))(?:\/|$)/i;
const EASY = /^\/admin\/(?:keys\/[^/]+\/test|server\/(?:unlock|lock))\/?$/i;
// Read by the Android app, which has no question screen: error reports only.
const OPEN = /^\/admin\/(?:client-errors|secret-questions)(?:\/|$)/i;
const googleReady = u => !!(u?.google_sub && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
// Capitals, spaces and punctuation don't matter: "Main St." is "main st".
const clean = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 100);
const saved = async id => { const r = await one('SELECT * FROM admin_questions WHERE user_id = ?', id); return r && { ...r, items: JSON.parse(r.items) }; };
const confirmed = async req => (req.sessionHash && Number((await one('SELECT at FROM admin_confirms WHERE session_hash = ? AND user_id = ?', req.sessionHash, req.user.id))?.at)) || 0;
// Which question: fixed until it is answered, so reloading can't pick an easier one.
const pick = (q, req, at) => q.items[crypto.createHash('sha256').update(`${req.sessionHash}|${at}`).digest()[0] % q.items.length];
export const isBig = (method, path) => !['GET', 'HEAD', 'OPTIONS'].includes(method) && BIG.test(path) && !EASY.test(path);

/** Counts as an answer for this session: a right answer, or a fresh Google sign-in (src/core/google.js). */
export async function passQuestions(req, how) {
  await run('DELETE FROM admin_confirms WHERE user_id = ? AND session_hash NOT IN (SELECT token_hash FROM sessions WHERE user_id = ?)', req.user.id, req.user.id);
  await run('INSERT INTO admin_confirms (session_hash, user_id, at) VALUES (?,?,?) ON CONFLICT(session_hash) DO UPDATE SET user_id = excluded.user_id, at = excluded.at', req.sessionHash, req.user.id, now());
  await run('UPDATE admin_questions SET fails = 0, fail_at = 0 WHERE user_id = ?', req.user.id);
  await audit(req.user.id, 'admin_question_ok', { how }, req.ip);
}
const ask = (q, req, at, big) => {
  const [, text] = QUESTIONS.find(([id]) => id === pick(q, req, at).id);
  return { title: big ? 'Before this change' : 'Open Admin', question: text, label: 'Your answer', ok: 'Continue', cancel: 'Cancel', google: 'Forgot it? Confirm with Google',
    note: big ? 'Big changes ask one of your security questions. The answer counts for 10 minutes.' : 'You are asked once each time you sign in.' };
};
/** Part of requireAdmin (src/core/auth.js): lets the request through, or answers 403 with the question. */
export async function questionGate(req, res, next) {
  try {
    if (req.adminAsked) return next();
    const path = req.originalUrl.split('?')[0].replace(/^\/api(?=\/)/i, ''), big = isBig(req.method, path);
    if (!big && OPEN.test(path)) return next();
    const q = await saved(req.user.id);
    if (!q || !googleReady(req.user)) return next();
    if (!req.sessionHash) return res.status(403).json({ error: 'Admin needs a normal sign-in.' });
    // The answer route itself is how a question is answered.
    if (/^\/admin\/secret-questions\/answer\/?$/i.test(path)) return next();
    const at = await confirmed(req);
    if (at && (!big || now() - at < FRESH_MS)) { req.adminAsked = true; return next(); }
    res.set('Cache-Control', 'no-store').status(403).json({ error: 'Answer your security question first.', adminQuestion: ask(q, req, at, big) });
  } catch (e) { next(e); }
}

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
const go = f => async (req, res) => { try { res.set('Cache-Control', 'no-store').json(await f(req)); } catch (e) { if (!e.status) console.warn('admin questions', e.message); res.status(e.status || 500).json({ error: e.status ? e.message : 'That did not work. Try again.' }); } };
async function view(req, note) {
  const q = await saved(req.user.id), ready = googleReady(req.user);
  return {
    set: !!q, ready, title: 'Security questions', ...(note ? { note } : {}),
    about: q ? 'On. Admin asks one of these after you sign in, and again before big changes: keys, admins and members, prices, Stripe, live money, sign-in rules and the server.'
      : 'Answer these three once. After that, Admin asks one of them each time you sign in, and again before big changes. If you ever forget, confirming with Google lets you in.',
    blocked: ready ? null : 'First sign in once with "Continue with Google" using this account\'s email, then come back here. Google is your way back in if you forget an answer.',
    hint: 'Capitals and punctuation don\'t matter. Only a scrambled copy is stored, so nobody can read your answers. An answer doesn\'t have to be true, only one you will remember.',
    questions: QUESTIONS.map(([id, text]) => ({ id, text })), save: q ? 'Save new answers' : 'Save my answers', change: 'Change my answers', off: 'Stop asking', offConfirm: 'Stop asking security questions for this account?',
  };
}
export const adminQuestionsRouter = express.Router(); // mounted under /api/admin (signed-in admins only)
adminQuestionsRouter.get('/', go(req => view(req)));
adminQuestionsRouter.put('/', go(async req => {
  if (!req.sessionHash) throw bad('Sign in again', 403);
  if (!googleReady(req.user)) throw bad('Sign in once with Google first, so you always have a way back in.');
  const items = QUESTIONS.map(([id]) => ({ id, a: clean(req.body?.answers?.[id]) }));
  if (items.some(x => x.a.length < 2)) throw bad('Answer all three questions (2 letters or more each).');
  if (new Set(items.map(x => x.a)).size < items.length) throw bad('Use a different answer for each question.');
  await run('INSERT INTO admin_questions (user_id, items, set_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET items = excluded.items, set_at = excluded.set_at, fails = 0, fail_at = 0',
    req.user.id, JSON.stringify(await Promise.all(items.map(async x => ({ id: x.id, h: await hashSecret(x.a) })))), now());
  // Every other signed-in device has to answer the new questions.
  await run('DELETE FROM admin_confirms WHERE user_id = ?', req.user.id);
  await audit(req.user.id, 'admin_questions_set', null, req.ip); await passQuestions(req, 'set');
  return view(req, 'Saved.');
}));
adminQuestionsRouter.delete('/', go(async req => {
  await run('DELETE FROM admin_questions WHERE user_id = ?', req.user.id); await run('DELETE FROM admin_confirms WHERE user_id = ?', req.user.id);
  await audit(req.user.id, 'admin_questions_off', null, req.ip);
  return view(req, 'Admin no longer asks.');
}));
adminQuestionsRouter.post('/answer', go(async req => {
  const q = await saved(req.user.id); if (!q || !req.sessionHash) throw bad('Nothing to answer');
  // One try is taken before the answer is checked, so tries sent together can't go past the limit.
  const t = now(), took = await run('UPDATE admin_questions SET fails = CASE WHEN fail_at < ? THEN 1 ELSE fails + 1 END, fail_at = CASE WHEN fail_at < ? THEN ? ELSE fail_at END WHERE user_id = ? AND (fails < ? OR fail_at < ?)', t - TRY_MS, t - TRY_MS, t, req.user.id, TRIES, t - TRY_MS);
  if (!took.changes) throw bad('Too many wrong answers. Wait 15 minutes, or confirm with Google.', 429);
  const item = pick(q, req, await confirmed(req));
  if (!await verifySecret(clean(req.body?.answer), item.h)) { await audit(req.user.id, 'admin_question_wrong', null, req.ip); throw bad('That is not the saved answer.', 400); }
  await passQuestions(req, 'answer');
  return { ok: true };
}));
