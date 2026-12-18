// DATA-01 (docs/research/data-licensing.md): what an exchange data agreement asks of the product before
// members may see licensed real-time data (consolidated SIP prices):
//   1. a non-professional attestation from each member who sees it (the exchanges' standard questions;
//      one "yes" makes the member a professional subscriber, who costs more and needs another agreement);
//   2. a monthly count of who saw which feed, for the usage report the vendor files.
// Behind the legal gate "dataLicensing" (Admin → Security → Legal gates), off by default. Off: nothing changes.
// On: when a licensed feed is in use (ALPACA_STOCK_FEED=sip, or SIP overnight), member data requests need the
// attestation first (428 with attest: true, the app shows the questions), and each request is counted.
// The free IEX feed and 15-minute delayed SIP need neither.
import express from 'express';
import { one, all, run, now, audit } from '../core/db.js';
import { requireUser, requireAdmin, rateLimit } from '../core/auth.js';
import { legalGate } from '../core/legal-gates.js';

export const VERSION = '2026-12-18';
// The usual non-professional test (NYSE, Nasdaq and the CT Plan use the same ideas). Any "yes" = professional.
export const QUESTIONS = [
  ['business', 'Will you use the data for a business, or for anyone other than yourself?'],
  ['registered', 'Are you registered or qualified with the SEC, the CFTC, a state securities agency, a securities exchange or association, or a commodities or futures body?'],
  ['adviser', 'Are you an investment adviser, or do you give investment advice to others for pay?'],
  ['employed', 'Do you work for a bank, broker, insurer or other financial firm, and use this data in that work?'],
  ['redistribute', 'Will you pass the data on to anyone, or show it to others?'],
];
const LICENSED = new Set(['sip']); // feeds that need an agreement; iex, boats, overnight and delayed_sip do not

export const isOn = () => legalGate('dataLicensing');
// The licensed feeds the server reads right now (data.js picks them by session).
export async function licensedFeeds(t = Date.now()) {
  const { stockFeeds } = await import('../alpaca/data.js');
  return stockFeeds(t).filter(f => LICENSED.has(f));
}
// answers: { key: true|false } for every question → 'nonpro' | 'pro', or null when one is missing.
export function classify(answers) {
  if (!answers || typeof answers !== 'object') return null;
  const vals = QUESTIONS.map(([k]) => answers[k]);
  if (vals.some(v => typeof v !== 'boolean')) return null;
  return vals.some(Boolean) ? 'pro' : 'nonpro';
}
export const month = (t = Date.now()) => new Date(t).toISOString().slice(0, 7);

const cache = new Map(); // user id -> { kind, version } (cleared on a new answer)
export async function attestationOf(userId) {
  if (cache.has(userId)) return cache.get(userId);
  const r = await one('SELECT kind, version, at FROM data_attestations WHERE user_id = ?', userId).catch(() => null);
  const v = r ? { kind: r.kind, version: r.version, at: r.at } : null;
  if (cache.size > 50000) cache.clear();
  cache.set(userId, v);
  return v;
}

// Usage: counted in memory, written once a minute (one row per month, member and feed).
const pending = new Map(); // `${month}|${uid}|${feed}` -> n
export function count(userId, feeds, t = Date.now()) {
  start();
  for (const f of feeds) { const k = `${month(t)}|${userId}|${f}`; pending.set(k, (pending.get(k) || 0) + 1); }
}
export async function flush(t = now()) {
  const p = [...pending.entries()]; pending.clear();
  for (const [k, n] of p) {
    const [m, uid, feed] = k.split('|');
    await run('INSERT INTO data_usage (month, user_id, feed, n, first_at, last_at) VALUES (?,?,?,?,?,?) ON CONFLICT(month, user_id, feed) DO UPDATE SET n = n + excluded.n, last_at = excluded.last_at', m, +uid, feed, n, t, t).catch(() => {});
  }
  return p.length;
}
let timer = null;
export function start() { if (!timer) { timer = setInterval(() => flush().catch(() => {}), 60e3); timer.unref?.(); } }

// Called before a member's market data request. Nothing happens while the gate is off or no licensed feed is used.
export async function checkData(user, t = Date.now()) {
  if (!user || !isOn()) return;
  const feeds = await licensedFeeds(t);
  if (!feeds.length) return;
  const a = await attestationOf(user.id);
  if (!a || a.version !== VERSION) throw Object.assign(new Error('Before you see real-time prices, the exchanges ask a few questions about how you use the data.'), { status: 428, attest: true });
  if (a.kind === 'pro') throw Object.assign(new Error('Real-time prices for professional users need a separate agreement. Contact support; delayed prices stay available.'), { status: 403, dataPro: true });
  count(user.id, feeds, t);
}

// The monthly report: members per feed (non-professional only, since professionals are refused) and the rows.
export async function report(m = month()) {
  await flush();
  const rows = await all('SELECT u.user_id, u.feed, u.n, u.first_at, u.last_at, a.kind, a.at attested_at FROM data_usage u LEFT JOIN data_attestations a ON a.user_id = u.user_id WHERE u.month = ? ORDER BY u.feed, u.user_id', m);
  const byFeed = {};
  for (const r of rows) { const f = (byFeed[r.feed] ||= { members: 0, requests: 0 }); f.members++; f.requests += r.n; }
  const att = await one("SELECT SUM(kind = 'nonpro') nonpro, SUM(kind = 'pro') pro FROM data_attestations").catch(() => ({}));
  return { month: m, on: isOn(), feedsNow: await licensedFeeds(), byFeed, rows, attestations: { nonpro: att?.nonpro || 0, pro: att?.pro || 0 } };
}
export const csv = r => ['month,user_id,feed,requests,first_seen,last_seen,status,attested_at',
  ...r.rows.map(x => [r.month, x.user_id, x.feed, x.n, new Date(x.first_at).toISOString(), new Date(x.last_at).toISOString(), x.kind || '', x.attested_at ? new Date(x.attested_at).toISOString() : ''].join(','))].join('\n') + '\n';

export const dataLicenseRouter = (() => {
  const r = express.Router();
  const wrap = fn => (req, res, next) => fn(req, res).catch(next);
  r.use(requireUser);
  r.get('/me', wrap(async (req, res) => {
    const a = await attestationOf(req.user.id);
    res.json({ on: isOn(), needed: isOn() && (await licensedFeeds()).length > 0, version: VERSION, questions: QUESTIONS.map(([key, text]) => ({ key, text })), attestation: a && a.version === VERSION ? a : null });
  }));
  r.post('/attest', wrap(async (req, res) => {
    if (!rateLimit('dataattest:' + req.user.id, 10, 60 * 60e3)) return res.status(429).json({ error: 'Too many tries; wait a while.' });
    const answers = Object.fromEntries(QUESTIONS.map(([k]) => [k, req.body?.answers?.[k]]));
    const kind = classify(answers), name = String(req.body?.name || '').trim().slice(0, 120);
    if (!kind) return res.status(400).json({ error: 'Answer every question.' });
    if (name.length < 2) return res.status(400).json({ error: 'Type your full name to sign.' });
    await run('INSERT INTO data_attestations (user_id, kind, answers, name, version, at) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET kind = excluded.kind, answers = excluded.answers, name = excluded.name, version = excluded.version, at = excluded.at',
      req.user.id, kind, JSON.stringify(answers), name, VERSION, now());
    cache.delete(req.user.id);
    await audit(req.user.id, 'data_attestation', { kind, version: VERSION }, req.ip);
    res.json({ kind });
  }));
  r.get('/admin', requireAdmin, wrap(async (req, res) => {
    const m = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? String(req.query.month) : month();
    const rep = await report(m);
    if (req.query.format === 'csv') { res.type('text/csv').attachment(`data-usage-${m}.csv`).send(csv(rep)); return; }
    res.json(rep);
  }));
  return r;
})();
