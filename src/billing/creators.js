// GROW-08: the creator program, needs-legal-review: off until the owner turns on the legal gate "creatorProgram"
// (docs/research/creator-program.md). A creator applies, accepts the rules, and an admin approves. They use their normal
// invite link, earn the same plan credit as any member who invites a friend, never more per trade, deposit or opened
// account, and record every post here so an admin can read it. Admins can always see the page, to test it.
import crypto from 'node:crypto';
import express from 'express';
import { all, one, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { legalGate } from '../core/legal-gates.js';

const bad = (m, status = 400) => Object.assign(new Error(m), { status });
export const RULES_VERSION = '2026-12-28';
export const RULES = [
  ['Say it is paid, first', 'Start every post with "Paid partnership with Brightolio". In a video, say it and show it in the video itself, not only in the description. In a live stream, repeat it. The platform\'s own label is extra, not a replacement.'],
  ['No promised results', 'Never say or hint that people will make money, that a trade or fund is safe, or that losses are unlikely. Do not show your own returns as what others can expect.'],
  ['No trade tips in a paid post', 'Show how a feature works. Do not tell people what to buy or sell, or when.'],
  ['Give both sides', 'Say that trading can lose money, and that paper trading uses pretend money. If you show a leveraged ETF, include its risk note.'],
  ['True and your own', 'Only describe what you used. No invented reviews, screenshots, users or numbers, and no countdowns or fake shortages.'],
  ['Keep a record', 'Add the link to each post on this page within a day. We read them, may ask you to fix or remove one, and keep the record.'],
  ['How you are paid', 'The same plan credit every member gets when an invited friend subscribes. Nothing for trades, deposits or opened brokerage accounts.'],
];
export const LABEL = 'Paid partnership with Brightolio. Trading can lose money. Not investment advice.';
const BAD = [
  [/\bguarante(e|ed|es)\b/i, 'Take out "guaranteed": no result is.'], [/\brisk[- ]?free\b|\bno[- ]risk\b|\bcan(no|')?t lose\b|\bnever lose\b/i, 'Do not say there is no risk.'],
  [/\b(easy|free|passive|quick|fast) (money|income|profits?|cash)\b|\bget rich\b|\bfinancial freedom\b/i, 'Do not promise easy money.'], [/\b(make|earn|made|earned|profit(ed)?|returns?( of)?|up|gain(ed|s)?)\b[^.!?\n]{0,24}(\$ ?\d|\d+(\.\d+)? ?%)/i, 'Take out the profit figure: people read it as what they will get.'],
  [/\b(buy|sell|short) (\$?[A-Z]{1,5}) (now|today|before)\b/, 'Do not tell people what to buy or sell.'], [/\b(hurry|last chance|only \d+ (spots|places|left)|ends (tonight|today))\b/i, 'Do not rush people.'],
];
/** Pure: what to fix in a draft before posting. An empty list is not an approval. */
export function checkDraft(text) {
  const s = String(text || '').replace(/[\u2018\u2019]/g, "'").slice(0, 10000).trim(); if (!s) throw bad('Paste your draft first.');
  const out = BAD.filter(([re]) => re.test(s)).map(x => x[1]), at = s.search(/\bpaid partnership\b/i);
  if (at < 0) out.unshift('Add "Paid partnership with Brightolio" at the start.'); else if (at > 60) out.unshift('Move "Paid partnership with Brightolio" to the start.');
  if (!/\b(lose|loss|losses|risk)\b/i.test(s)) out.push('Say that trading can lose money.');
  return out;
}
export function webUrl(v) {
  let u; try { u = new URL(String(v || '').trim().slice(0, 500)); } catch { throw bad('Enter a full link, starting with https://'); }
  if (u.protocol !== 'https:' || u.username || u.password || !u.hostname.includes('.')) throw bad('Enter a full link, starting with https://');
  return u.href;
}
const open = user => legalGate('creatorProgram') || user?.role === 'admin';
const need = user => { if (!open(user)) throw bad('This is not available yet.', 403); };
const mineRow = id => one('SELECT * FROM creators WHERE user_id = ?', id);
async function view(user) {
  const c = await mineRow(user.id), u = await one('SELECT ref_code FROM users WHERE id = ?', user.id), ok = c?.status === 'approved' && c.rules_v === RULES_VERSION;
  if (ok && !u.ref_code) { u.ref_code = crypto.randomBytes(4).toString('hex'); await run('UPDATE users SET ref_code = ? WHERE id = ?', u.ref_code, user.id); }
  const n = ok ? await one('SELECT COUNT(*) n, SUM(CASE WHEN referral_rewarded = 1 THEN 1 ELSE 0 END) paid FROM users WHERE referred_by = ?', user.id) : null;
  return { rules: RULES, version: RULES_VERSION, label: LABEL, status: c?.status || null, note: c?.note || '', channel: c?.channel || '', again: !!c && c.rules_v !== RULES_VERSION,
    link: ok ? `${(process.env.PUBLIC_URL || 'https://app.brightolio.com').replace(/\/$/, '')}/?ref=${u.ref_code}` : null, joined: n?.n || 0, paying: n?.paid || 0,
    posts: c ? await all('SELECT id, url, state, note, at FROM creator_posts WHERE user_id = ? ORDER BY id DESC LIMIT 100', user.id) : [] };
}
export const creatorsRouter = (() => { // mounted under /api/creators
  const r = express.Router(); r.use(requireUser, (req, res, next) => { need(req.user); if (req.method !== 'GET' && !rateLimit('creators:' + req.user.id, 30, 3600e3)) throw bad('Too many requests. Try again later.', 429); next(); });
  r.get('/', async (req, res) => res.json(await view(req.user)));
  r.post('/apply', async (req, res) => {
    if (req.body?.agree !== true) throw bad('Read the rules and tick the box first.'); const channel = webUrl(req.body.channel), c = await mineRow(req.user.id);
    if (c?.status === 'stopped') throw bad('This account cannot join the creator program. Contact us if you think that is wrong.', 403);
    const keep = c?.status === 'approved' && c.channel === channel ? 'approved' : 'waiting'; // new rules accepted: an approved creator stays one
    await run('INSERT INTO creators (user_id, channel, status, rules_v, agreed_at, note) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET channel = excluded.channel, status = excluded.status, rules_v = excluded.rules_v, agreed_at = excluded.agreed_at', req.user.id, channel, keep, RULES_VERSION, now(), '');
    await audit(req.user.id, 'creator_applied', { rules: RULES_VERSION }, req.ip); res.json(await view(req.user));
  });
  r.post('/check', (req, res) => res.json({ fix: checkDraft(req.body?.text) }));
  r.post('/posts', async (req, res) => {
    const c = await mineRow(req.user.id); if (c?.status !== 'approved') throw bad('You can add posts once you are approved.', 403);
    const url = webUrl(req.body?.url); if ((await one('SELECT COUNT(*) n FROM creator_posts WHERE user_id = ?', req.user.id)).n >= 1000) throw bad('That is the most posts one account can add.', 409);
    if (!await one('SELECT 1 x FROM creator_posts WHERE user_id = ? AND url = ?', req.user.id, url)) await run("INSERT INTO creator_posts (user_id, url, state, note, at) VALUES (?,?,'waiting','',?)", req.user.id, url, now());
    res.json(await view(req.user));
  });
  return r;
})();
export const creatorsAdmin = async () => ({ on: legalGate('creatorProgram'), about: 'Needs a legal review first. Switch: Admin → Security → Legal gates.',
  creators: await all('SELECT c.user_id id, u.email, c.channel, c.status, c.rules_v rules, c.agreed_at at, c.note FROM creators c JOIN users u ON u.id = c.user_id ORDER BY c.agreed_at DESC LIMIT 500'),
  posts: await all('SELECT p.id, u.email, p.url, p.state, p.note, p.at FROM creator_posts p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 200') });
const STATES = { creator: ['approved', 'stopped', 'waiting'], post: ['ok', 'fix', 'waiting'] };
export async function decide(admin, kind, id, b, ip) {
  const n = Number(id), s = b?.state, note = String(b?.note || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!Object.hasOwn(STATES, kind) || !Number.isInteger(n) || !STATES[kind].includes(s)) throw bad('Unknown choice');
  if (s === 'fix' && !note) throw bad('Say what to fix.');
  const r = await (kind === 'creator' ? run('UPDATE creators SET status = ?, note = ? WHERE user_id = ?', s, note, n) : run('UPDATE creator_posts SET state = ?, note = ? WHERE id = ?', s, note, n));
  if (!r.changes) throw bad('Not found', 404);
  await audit(admin.id, 'creator_decided', { kind, id: n, state: s }, ip); return creatorsAdmin();
}
