// Admin → Email (MAIL-02): the owner writes to one member or a group, looks through what was sent, and sees one member's email.
// Two kinds: "account" (about the service or their account, no marketing) and "news" (only members who asked, behind its legal gate).
import express from 'express';
import { all, one, run, now, audit } from '../core/db.js';
import { requireUser, requireAdmin, rateLimit } from '../core/auth.js';
import { siteGet, siteSet } from '../admin/site.js';
import { CHOICES, build, choices, saveChoices, suppressed, switchOn, groupWhere, GROUPS, sendNow, canSend, usable, onPage, baseUrl, maskEmail } from './email.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
const START = { // starting points; {word} parts are for the owner to fill in
  blank: ['Blank', '', '', 'account'],
  followup: ['Personal follow-up', 'About your question', 'Hello,\n\nThank you for writing to us. {your answer}\n\nIf anything is still unclear, just reply to this email.\n\nBrightolio', 'account'],
  fixed: ['A problem is fixed', '{What} works again', 'Hello,\n\nOn {day}, {what happened}. It is fixed now, and {what members should check, or "you don\'t need to do anything"}.\n\nWe are sorry for the trouble.\n\nBrightolio', 'account'],
  planned: ['Planned maintenance', 'Brightolio will be briefly unavailable on {day}', 'Hello,\n\nOn {day} from {time} to {time} New York time, Brightolio will be unavailable while we do maintenance. Orders already at your broker are not affected, and you can manage them there.\n\nBrightolio', 'account'],
  feature: ['A new feature (news)', 'New: {feature}', 'Hello,\n\n{What it does, in one or two sentences.}\n\nTry it: {base}/app#/dashboard\n\nBrightolio', 'news'],
};
const WORDS = { write: 'Write an email', about: 'To one member, or to a group. You see the email and how many people get it before anything is sent.', to: 'To', oneMember: 'One person', person: 'Email address or member', kind: 'What is it about?', kinds: { account: 'Their account or the service', news: 'News, tips or offers' }, kindNote: { account: 'For messages members need, such as a fix or maintenance. Nothing promotional: the law treats that as marketing. It has no unsubscribe link.', news: 'Goes only to members who turned on news in Settings, with an unsubscribe link and your postal address.' },
  newsOff: 'Not ready: turn on "News emails to members" in Admin → Security → Legal gates, and save the postal address below.', start: 'Start from', subject: 'Subject', body: 'Message', preview: 'Preview', test: 'Send me a test', send: 'Send', saveAs: 'Save as template', remove: 'Delete this template', sending: 'Being sent', stop: 'Stop sending', past: 'Group emails', sent: 'Sent emails', sentAbout: 'The words of an email are not kept here, and addresses are shortened. The record goes back 60 days.', more: 'Show more', member: 'One member\'s email', memberAbout: 'What they get, whether their address works, and what was sent. You can turn a kind off for them, for example when they ask you to; only they can turn it on.', find: 'Find', turnOff: 'Turn off', noKey: 'Emails are not going out: save RESEND_API_KEY and EMAIL_FROM in Admin → Keys.' };
const text = (v, n) => String(v ?? '').trim().slice(0, n + 1);
function draft(b) {
  const subject = text(b?.subject, 120).replace(/[\r\n]+/g, ' '), body = text(b?.body, 8000), kind = b?.kind === 'news' ? 'news' : 'account';
  if (subject.length < 3 || subject.length > 120) throw bad('The subject needs 3 to 120 letters.'); if (body.length < 10 || body.length > 8000) throw bad('The message needs 10 to 8,000 letters.');
  const gap = /\{[^{}\n]{1,120}\}/.exec(subject + '\n' + body); if (gap) throw bad(`Fill in ${gap[0]} first.`); return { subject, body, kind };
}
async function target(b, kind) {
  if (b?.group) { if (!Object.hasOwn(GROUPS, b.group)) throw bad('Unknown group'); return { group: b.group }; }
  const v = text(b?.to, 200).toLowerCase(), u = /^#?\d{1,12}$/.test(v) ? await one('SELECT id, email FROM users WHERE id = ?', +v.replace('#', '')) : await one('SELECT id, email FROM users WHERE email = ?', v), email = u?.email || v;
  if (!usable(email)) throw bad('Enter an email address, or a member\'s number.'); if (kind === 'news') { if (!u) throw bad('News goes only to members who asked for it.'); if (!(await choices(u.id)).news) throw bad('This member has not asked for news.'); } return { user: u, email };
}
const countOf = async (kind, group, at) => (await one(`SELECT COUNT(*) n FROM users u WHERE ${groupWhere(kind, group, at)}`)).n;
const mine = () => siteGet('mailTemplates', []) || [];
const newsReady = () => switchOn('news');
const list = () => all('SELECT id, subject, kind, grp, status, total, sent, note, created_at FROM email_news ORDER BY id DESC LIMIT 15');

export const mailWriteRouter = express.Router(); mailWriteRouter.use(requireUser, requireAdmin); // /api/admin/email, after mailAdminRouter
mailWriteRouter.get('/write', async (req, res) => {
  const t = now(), counts = {}; for (const g of Object.keys(GROUPS)) counts[g] = { account: await countOf('account', g, t), news: await countOf('news', g, t) };
  res.json({ words: WORDS, ready: canSend(), newsReady: newsReady(), groups: Object.entries(GROUPS).map(([k, g]) => ({ k, name: g.name, count: counts[k] })), templates: [...Object.entries(START).map(([k, [name, subject, body, kind]]) => ({ k, name, subject, body: body.replaceAll('{base}', baseUrl()), kind })), ...mine().map(x => ({ ...x, own: true }))], list: await list() });
});
mailWriteRouter.post('/preview', async (req, res) => {
  const d = draft(req.body), t = await target(req.body, d.kind), count = t.group ? await countOf(d.kind, t.group, now()) : 1, b = t.group ? null : await suppressed(t.email);
  res.json({ count, to: t.group ? GROUPS[t.group].name : t.email, warn: b ? `This address is not written to (${b.reason}).` : t.group && !count ? (d.kind === 'news' ? 'Nobody in this group has asked for news yet.' : 'Nobody is in this group.') : null, html: onPage((await build('you@example.com', d.subject, d.body, { kind: d.kind, userId: req.user.id })).html) });
});
mailWriteRouter.post('/write/test', async (req, res) => {
  const d = draft(req.body); if (!canSend()) throw bad(WORDS.noKey, 409); if (!rateLimit('mailtest:' + req.user.id, 20, 3600e3)) throw bad('Twenty tests an hour is the most.', 429); await sendNow(req.user.email, 'Test: ' + d.subject, d.body, { kind: d.kind, userId: req.user.id }, 'test'); res.json({ to: req.user.email });
});
/** expect: the number of people the preview showed. When it changed meanwhile, nothing is sent. */
mailWriteRouter.post('/write', async (req, res) => {
  const d = draft(req.body); if (!canSend()) throw bad(WORDS.noKey, 409); if (d.kind === 'news' && !newsReady()) throw bad(WORDS.newsOff, 409); const t = await target(req.body, d.kind);
  if (!t.group) {
    if (!rateLimit('mailone:' + req.user.id, 60, 3600e3)) throw bad('Sixty emails an hour to single people is the most.', 429);
    const { mailTo, record } = await import('./comms.js'); await mailTo(t.email, d.subject, d.body, { kind: d.kind === 'news' ? 'news' : 'reply', userId: t.user?.id }); await record({ channel: 'email', direction: 'out', party: t.email, subject: d.subject, body: d.body }); await audit(req.user.id, 'email_written', { to: maskEmail(t.email) }, req.ip); return res.json({ sent: 1, list: await list() });
  }
  const at = now(), n = await countOf(d.kind, t.group, at); if (!n) throw bad('Nobody would get this.', 409); if (req.body.expect !== n) throw bad(`It would now go to ${n}. Look at the preview again.`, 409);
  const r = await run("INSERT INTO email_news (subject, body, kind, grp, total, status, last_user, sent, created_by, created_at) SELECT ?,?,?,?,?,'sending',0,0,?,? WHERE NOT EXISTS (SELECT 1 FROM email_news WHERE status = 'sending')", d.subject, d.body, d.kind, t.group, n, req.user.id, at);
  if (!r.changes) throw bad('Another group email is still being sent.', 409); await audit(req.user.id, 'email_group_sent', { subject: d.subject, kind: d.kind, group: t.group, count: n }, req.ip); res.json({ sending: n, list: await list() });
});
mailWriteRouter.post('/write/stop', async (req, res) => { await run("UPDATE email_news SET status = 'stopped' WHERE status = 'sending'"); await audit(req.user.id, 'email_group_stopped', null, req.ip); res.json({ list: await list() }); });
mailWriteRouter.post('/templates', async (req, res) => {
  const name = text(req.body?.name, 60).replace(/\s+/g, ' '), subject = text(req.body?.subject, 120).replace(/[\r\n]+/g, ' '), body = text(req.body?.body, 8000); if (!name || name.length > 60) throw bad('Give it a name of up to 60 letters.'); if (subject.length > 120 || body.length > 8000 || !body) throw bad('Write the message first (up to 8,000 letters).');
  const rest = mine().filter(x => x.name !== name); if (rest.length >= 30) throw bad('Thirty templates is the most. Delete one first.', 409); await siteSet('mailTemplates', [...rest, { k: 'own-' + now().toString(36), name, subject, body, kind: req.body?.kind === 'news' ? 'news' : 'account' }]); res.json({ ok: true });
});
mailWriteRouter.delete('/templates/:k', async (req, res) => { await siteSet('mailTemplates', mine().filter(x => x.k !== req.params.k)); res.json({ ok: true }); });
const STATUS = ['sent', 'delivered', 'delayed', 'bounced', 'complained', 'failed', 'blocked'];
mailWriteRouter.get('/log', async (req, res) => {
  const st = STATUS.includes(req.query.status) ? req.query.status : null, before = +req.query.before || 9e15, rows = await all(`SELECT l.id, l.kind, l.to_mask, l.status, l.note, l.at, l.user_id FROM email_log l WHERE l.at < ? ${st ? 'AND l.status = ?' : ''} ORDER BY l.at DESC LIMIT 41`, before, ...(st ? [st] : []));
  res.json({ statuses: STATUS, more: rows.length > 40, rows: rows.slice(0, 40) });
});
mailWriteRouter.get('/members', async (req, res) => { // by part of the address or by number
  const q = text(req.query.q, 100).toLowerCase(); if (q.length < 2 && !/^#?\d+$/.test(q)) return res.json({ rows: [] }); const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
  res.json({ rows: await all("SELECT id, email FROM users WHERE email LIKE ? ESCAPE '\\' OR id = ? ORDER BY id LIMIT 8", like, /^#?\d{1,12}$/.test(q) ? +q.replace('#', '') : -1) });
});
const memberView = async id => { const u = await one('SELECT id, email, email_verified, google_sub FROM users WHERE id = ?', +id || 0); if (!u) throw bad('Member not found', 404); const v = await choices(u.id), b = await suppressed(u.email); return { id: u.id, email: u.email, confirmed: !!(u.email_verified || u.google_sub), blocked: b ? { reason: b.reason, note: b.note, at: b.at } : null, choices: Object.entries(CHOICES).map(([k, c]) => ({ k, name: c.name, on: v[k] })), rows: await all('SELECT kind, status, note, at FROM email_log WHERE user_id = ? ORDER BY at DESC LIMIT 10', u.id) }; };
mailWriteRouter.get('/member/:id', async (req, res) => res.json(await memberView(req.params.id)));
mailWriteRouter.put('/member/:id', async (req, res) => { const { k } = req.body || {}, m = await memberView(req.params.id); if (!Object.hasOwn(CHOICES, String(k))) throw bad('Unknown kind'); await saveChoices(m.id, { [k]: false }); await audit(req.user.id, 'email_choice_off', { member: m.id, kind: k }, req.ip); res.json(await memberView(m.id)); });
