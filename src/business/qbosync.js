// QBO-02: once a day, the owner's Alpaca account into the owner's QuickBooks: what sales made or lost (Brightolio's own tax lots,
// invest.js), dividends, interest, fees, and one entry that brings the brokerage account to today's value. One way only: it adds
// journal entries and never changes or deletes one; a correction is a new entry. Money moved to and from the broker is left out,
// because the bank feed in QuickBooks already has it.
//   What was sent is read from QuickBooks itself (entries named ALP-20260105-RLZ), so running twice never doubles anything.
//   It starts off. "Practice" shows the entries and sends nothing. Real books also need the owner's Real QuickBooks switch.
import crypto from 'node:crypto';
import express from 'express';
import { all, one, run, now } from '../core/db.js';
import { secret } from '../core/keystore.js';
import { safeEqual, tryDecrypt } from '../core/crypto.js';
import { getSetting, setSetting } from '../core/settings.js';
import { rateLimit } from '../core/auth.js';
import { publicUrl } from '../core/origin.js';
import { loadAccounts } from '../trading/consolidate.js';
import { tradingForAccount } from '../alpaca/connections.js';
import { shabbosAt } from '../wealth/zmanim.js';
import { luachFor } from '../wealth/luach.js';
import * as Q from './ownerqbo.js';
import { readLinked, state, today } from './invest.js';
import { isDay } from './bankbooks-core.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s }), KEY = 'qboSync', C = v => Math.round(v * 100), text = (v, n) => String(v ?? '').trim().slice(0, n);
const BROKERAGE = 'Alpaca brokerage', MAX = 200;
export const KINDS = { RLZ: ['Alpaca realized gains (losses)', 'Realized gains and losses', 'Other Income'], DIV: ['Alpaca dividends', 'Dividends', 'Other Income'], INT: ['Alpaca interest', 'Interest', 'Other Income'], FEE: ['Alpaca fees', 'Fees, margin interest and tax withheld', 'Expense'], UNR: ['Alpaca unrealized gains (losses)', 'Change to today’s value', 'Other Income'] };
const MUST = new Set(['RLZ', 'DIV']); // in real books these exist already, under these names; the others may be added
export const settingsOf = async u => ({ mode: 'off', ref: '', start: '', limit: 1000, ...(await getSetting(u, KEY, {})) });

// ---------- pure ----------
const kindOf = k => ({ dividend: 'DIV', capgain: 'DIV', interest: 'INT', lending: 'INT', fee: 'FEE', margin: 'FEE', tax: 'FEE' })[k];
/** Cents for each day and kind, from the books of one account. */
export function dayTotals(s, account, start, until) {
  const m = {}, add = (day, kind, v) => { if (kind && day >= start && day <= until) m[`${day} ${kind}`] = (m[`${day} ${kind}`] || 0) + C(v); };
  for (const r of s.realized) if (r.account === account && !r.unknown) add(r.sold, 'RLZ', r.net); for (const i of s.income) if (i.account === account) add(i.day, kindOf(i.kind), i.amount); return m;
}
/** What QuickBooks already has, from the entries this sync made: cents, and how many entries, for each day and kind. */
export function sentTotals(entries, brokerageId) {
  const m = {}; for (const e of entries) { const k = /^ALP-(\d{4})(\d\d)(\d\d)-([A-Z]{3})(?:-(\d+))?$/.exec(e.DocNumber || ''); if (!k) continue; const x = (m[`${k[1]}-${k[2]}-${k[3]} ${k[4]}`] ||= { cents: 0, n: 0 }); x.n = Math.max(x.n, +(k[5] || 1)); for (const l of e.Line || []) { const d = l.JournalEntryLineDetail; if (String(d?.AccountRef?.value) === String(brokerageId)) x.cents += (d.PostingType === 'Debit' ? 1 : -1) * C(l.Amount); } } return m;
}
export const makeEntry = (day, kind, cents, n = 1) => ({ day, kind, cents, doc: `ALP-${day.replace(/-/g, '')}-${kind}${n > 1 ? '-' + n : ''}` });
export const missing = (want, sent, start = '', until = '9999') => [...new Set([...Object.keys(want), ...Object.keys(sent).filter(k => !k.endsWith('UNR') && k.slice(0, 10) >= start && k.slice(0, 10) <= until)])].sort().map(k => { const [day, kind] = k.split(' '); return makeEntry(day, kind, (want[k] || 0) - (sent[k]?.cents || 0), (sent[k]?.n || 0) + 1); }).filter(e => e.cents);
export function body(e, ids) {
  const line = (id, debit) => ({ Amount: Math.abs(e.cents) / 100, DetailType: 'JournalEntryLineDetail', Description: KINDS[e.kind][1], JournalEntryLineDetail: { PostingType: debit ? 'Debit' : 'Credit', AccountRef: { value: String(id) } } });
  return { DocNumber: e.doc, TxnDate: e.day, PrivateNote: `Brightolio: ${KINDS[e.kind][1]}`, Line: [line(ids.brokerage, e.cents > 0), line(ids[e.kind], e.cents < 0)] };
}

// ---------- QuickBooks ----------
const books = async u => ((await Q.query(u, 'select Id, Name, AccountType, CurrentBalance from Account where Active = true maxresults 1000')).Account || []);
async function idsOf(u, { create = false, need = [] } = {}) {
  const env = (await Q.status(u)).env, l = await books(u), by = n => l.find(a => String(a.Name).toLowerCase() === n.toLowerCase()), ids = {}, absent = [], made = [];
  for (const [k, name, type] of [['brokerage', BROKERAGE, 'Other Current Asset'], ...Object.entries(KINDS).map(([k, [name, , type]]) => [k, name, type])]) {
    const a = by(name); if (a) { ids[k] = String(a.Id); continue; } if (k === 'INT' && !need.includes('INT')) continue; if (env === 'production' && (k === 'brokerage' || MUST.has(k))) throw bad(`QuickBooks has no account named “${name}”. Give yours that name first.`, 409);
    if (create) { const x = (await Q.call(u, 'POST', '/account', { query: { requestid: `ac${crypto.createHash('sha256').update(name).digest('hex').slice(0, 20)}` }, body: { Name: name, AccountType: type } })).Account; if (!x?.Id) throw bad(`QuickBooks did not add “${name}”.`, 502); ids[k] = String(x.Id); made.push(name); } else absent.push(name);
  }
  return { ids, absent, made, balance: C(+(by(BROKERAGE)?.CurrentBalance || 0)) };
}
async function sentIn(u) { const out = []; for (let at = 1; at < 20001; at += 1000) { const l = (await Q.query(u, `select * from JournalEntry where DocNumber like 'ALP-%' startposition ${at} maxresults 1000`)).JournalEntry || []; out.push(...l); if (l.length < 1000) break; } return out; }

// ---------- one run ----------
const busy = async (u, ms) => { await run('INSERT OR IGNORE INTO qbo_lock (user_id, until) VALUES (?, 0)', u); return (await run('UPDATE qbo_lock SET until = ? WHERE user_id = ? AND until < ?', now() + ms, u, now())).changes === 1; }, free = u => run('UPDATE qbo_lock SET until = 0 WHERE user_id = ?', u);
/** Reads both sides and says what is missing in QuickBooks; with send, adds it. force: also a change to today's value above the owner's limit. */
export async function sync(u, { send = false, force = false } = {}) {
  const cfg = await settingsOf(u), st = await Q.status(u); if (!st.connected) throw bad('Connect QuickBooks first.', 409); if (!cfg.ref || !isDay(cfg.start)) throw bad('Pick the Alpaca account and the first day, then save.', 409);
  const link = (await loadAccounts(u)).find(a => a.id === cfg.ref); if (!link) throw bad('That Alpaca account is not linked any more.', 409); if (st.env === 'production' && !link.live) throw bad('A practice account can’t go into your real books.', 409);
  if (st.env === 'production' && cfg.sent && cfg.sent !== cfg.ref) throw bad('Your QuickBooks already holds the entries of another Alpaca account. Pick that account again.', 409);
  if (!(await busy(u, 10 * 60e3))) throw bad('It is already running. Look again in a minute.', 409);
  try {
    const read = await readLinked(u, cfg.ref), equity = C(+(await (await tradingForAccount(u, cfg.ref)).account()).equity), t = today(); if (!Number.isFinite(equity)) throw bad('Alpaca did not say what the account is worth.', 502);
    const s = await state(u), want = dayTotals(s, read.id, cfg.start, t), need = [...new Set(Object.keys(want).map(k => k.split(' ')[1]))]; let a = await idsOf(u, { create: send, need }); const sent = a.ids.brokerage ? sentTotals(await sentIn(u), a.ids.brokerage) : {}, list = missing(want, sent, cfg.start, t), more = Math.max(0, list.length - MAX), todo = list.slice(0, MAX), out = { env: st.env, equity: equity / 100, left: read.left.slice(0, 20), leftCount: read.left.length, noCost: s.realized.filter(r => r.account === read.id && r.unknown && r.sold >= cfg.start).length, added: a.made, toAdd: a.absent, more, entries: [], held: false };
    const add = async e => { if (send) { const got = (await Q.call(u, 'POST', '/journalentry', { query: { requestid: `${e.doc}c${e.cents}d${t.replace(/-/g, '')}` }, body: body(e, a.ids) })).JournalEntry; if (!got?.Id) throw bad('QuickBooks did not confirm an entry.', 502); } out.entries.push({ ...e, amount: e.cents / 100, name: KINDS[e.kind][1] }); };
    for (const e of todo) await add(e); if (send && st.env === 'production' && !cfg.sent && out.entries.length) await setSetting(u, KEY, { ...(await settingsOf(u)), sent: cfg.ref }); if (send && todo.length) a = { ...a, balance: (await idsOf(u, { need })).balance };
    const before = a.balance + (send ? 0 : todo.reduce((n, e) => n + e.cents, 0)), gap = equity - before; Object.assign(out, { before: before / 100, gap: gap / 100 });
    if (gap && !more) { if (Math.abs(gap) > C(cfg.limit) && !force) out.held = true; else await add(makeEntry(t, 'UNR', gap, (sent[`${t} UNR`]?.n || 0) + 1)); }
    return out;
  } finally { await free(u); }
}
async function record(u, how, fn) {
  const r = await run('INSERT INTO qbo_runs (user_id, at, day, how, status, data) VALUES (?,?,?,?,?,?)', u, now(), today(), how, 'running', '{}'), id = +r.lastInsertRowid, end = (status, d) => run('UPDATE qbo_runs SET status = ?, data = ? WHERE id = ?', status, JSON.stringify(d), id);
  try { const out = await fn(); await end(out.held ? 'held' : 'ok', { ...out, entries: out.entries.slice(0, 50), count: out.entries.length }); await run('UPDATE qbo_changes SET seen = 1 WHERE user_id = ?', u); await run('DELETE FROM qbo_runs WHERE user_id = ? AND id NOT IN (SELECT id FROM qbo_runs WHERE user_id = ? ORDER BY id DESC LIMIT 100)', u, u); return out; }
  catch (e) { await end('failed', { error: e.status ? e.message : 'Something went wrong on our side.' }); throw e; }
}
const tell = async (u, body) => { const { telegramNotice } = await import('../messaging/telegram.js'); telegramNotice(u, { title: 'QuickBooks', body, kind: 'account', url: '/app#/bizinvest?part=quickbooks' }); };
/** Every half hour: after 5 PM New York, once a day, never on the days of rest of the owner's calendar; the next run catches up. */
export async function runQboSync(t = now()) {
  if (+new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date(t)) < 17) return 0; let n = 0;
  for (const { user_id } of await all('SELECT user_id FROM user_settings WHERE k = ?', KEY)) {
    const u = +user_id, cfg = await settingsOf(u); if (cfg.mode === 'off' || shabbosAt(t, (await luachFor(u)).city)) continue; const { ownsBooks } = await import('./ownerbooks.js'); if (!(await ownsBooks(u))) continue;
    const l = await all("SELECT status FROM qbo_runs WHERE user_id = ? AND day = ? AND how = 'daily'", u, today()); if (l.some(x => x.status !== 'failed') || l.length >= 3) continue; n++;
    try { const r = await record(u, 'daily', () => sync(u, { send: cfg.mode === 'on' })); if (r.held && cfg.mode === 'on') await tell(u, 'The Alpaca value in QuickBooks is further off than your limit, so that entry waits for you.'); }
    catch (e) { if (l.length === 2) await tell(u, `The daily QuickBooks run did not work: ${e.status ? e.message : 'something went wrong on our side.'}`); }
  } return n;
}

// ---------- the webhook: Intuit says what changed in the company ----------
export const verifier = () => secret('QBO_WEBHOOK_VERIFIER').trim();
export function changesIn(j) { // the older shape, and CloudEvents
  if (Array.isArray(j)) return j.map(e => { const m = /^qbo\.([a-z]+)\.([a-z]+)\./i.exec(e?.type || ''); return m && { realm: String(e.intuitaccountid ?? ''), name: m[1], op: m[2], id: String(e.intuitentityid ?? '') }; }).filter(Boolean);
  return (j?.eventNotifications || []).flatMap(n => (n?.dataChangeEvent?.entities || []).map(e => ({ realm: String(n.realmId ?? ''), name: String(e?.name ?? ''), op: String(e?.operation ?? ''), id: String(e?.id ?? '') })));
}
export async function webhook(req, res) {
  const v = verifier(), raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0); if (!v || !safeEqual(String(req.headers['intuit-signature'] || ''), crypto.createHmac('sha256', v).update(raw).digest('base64'))) return res.status(401).end();
  res.status(200).end(); let l; try { l = changesIn(JSON.parse(raw.toString('utf8'))); } catch { return; } if (!l.length) return;
  for (const s of await all("SELECT user_id, v FROM user_settings WHERE k = 'qboOwner'")) { const c = await getSetting(+s.user_id, 'qboOwner', null), realm = c?.realm && tryDecrypt(c.realm, 'QuickBooks company'); if (!realm) continue;
    for (const e of l.filter(x => x.realm === realm).slice(0, 200)) await run('INSERT INTO qbo_changes (user_id, at, name, op, eid, seen) VALUES (?,?,?,?,?,0)', +s.user_id, now(), text(e.name, 30).toLowerCase(), text(e.op, 20).toLowerCase(), text(e.id, 30)); await run('DELETE FROM qbo_changes WHERE user_id = ? AND id NOT IN (SELECT id FROM qbo_changes WHERE user_id = ? ORDER BY id DESC LIMIT 500)', +s.user_id, +s.user_id); }
}

// ---------- the owner's page (Investments → QuickBooks); bankbooks.js lets only the owner in ----------
export const qboSyncRouter = ({ note }) => {
  const r = express.Router(), U = req => req.bk.owner, slow = req => { if (!rateLimit('qbo-sync:' + U(req), 30, 3600e3)) throw bad('Too many tries, wait an hour.', 429); };
  r.get('/', async (req, res) => {
    const u = U(req), [st, cfg, linked, runs, ch] = await Promise.all([Q.status(u), settingsOf(u), loadAccounts(u).catch(() => []), all('SELECT id, at, how, status, data FROM qbo_runs WHERE user_id = ? ORDER BY id DESC LIMIT 20', u), one('SELECT COUNT(*) AS n, MAX(at) AS at FROM qbo_changes WHERE user_id = ? AND seen = 0', u)]);
    let company = null; if (st.canSend) company = await Q.query(u, 'select CompanyName from CompanyInfo').then(d => d.CompanyInfo?.[0]?.CompanyName || null).catch(() => null); const todo = [];
    if (!st.ready) todo.push(`Save QBO_CLIENT_ID and QBO_CLIENT_SECRET in Admin → Keys. In the Intuit app, the redirect address is ${Q.redirectUri()}`); if (st.connected && st.env !== Q.env()) todo.push(`The keys are now for ${Q.env() === 'production' ? 'the real company' : 'the test company'}. Disconnect under Pending receipts, then connect again.`); if (st.connected && st.env === 'production' && !st.real) todo.push('Real QuickBooks is switched off. The switch is on Pending receipts.');
    if (!verifier()) todo.push(`For the webhook: in the Intuit app, under Webhooks, enter ${publicUrl().replace(/\/$/, '')}/api/qbo/webhook. Then save the verifier token in Admin → Keys as QBO_WEBHOOK_VERIFIER.`);
    res.json({ ready: st.ready, connected: st.connected, env: st.env, company, todo, webhook: !!verifier(), changes: +ch.n, changedAt: ch.at || null, cfg, accounts: linked.filter(a => a.why !== 'duplicate').map(a => ({ id: a.id, name: a.label, live: a.live })), today: today(), runs: runs.map(x => ({ id: +x.id, at: +x.at, how: x.how, status: x.status, ...JSON.parse(x.data || '{}') })) });
  });
  r.put('/', async (req, res) => {
    const u = U(req), b = req.body || {}, cfg = await settingsOf(u); if (b.ref != null) { if (!(await loadAccounts(u)).some(a => a.id === b.ref)) throw bad('Pick the Alpaca account.'); cfg.ref = b.ref; } if (b.start != null) { if (!isDay(b.start) || b.start > today() || b.start < '2015-01-01') throw bad('Give the first day.'); cfg.start = b.start; }
    if (b.limit != null) { const n = +String(b.limit).replace(/[$,\s]/g, ''); if (!(n >= 0 && n <= 1e9)) throw bad('Check the limit.'); cfg.limit = n; } if (b.mode != null) { if (!['off', 'dry', 'on'].includes(b.mode)) throw bad('Pick how it runs.'); if (b.mode !== 'off' && !(cfg.ref && cfg.start)) throw bad('Pick the Alpaca account and the first day first.'); if (b.mode === 'on') { const st = await Q.status(u); if (st.connected && !st.canSend) throw bad('Real QuickBooks is switched off. Turn it on under Pending receipts first.', 409); } cfg.mode = b.mode; }
    await setSetting(u, KEY, cfg); await note(req, 'qbo_settings', { mode: cfg.mode, start: cfg.start }); res.json({ ok: true });
  });
  r.post('/connect', async (req, res) => res.json({ url: await Q.connectUrl(U(req), 'invest') }));
  r.post('/preview', async (req, res) => { slow(req); res.json(await record(U(req), 'preview', () => sync(U(req)))); });
  r.post('/send', async (req, res) => { slow(req); if (req.body?.sure !== true) throw bad('Say yes first.', 409); const out = await record(U(req), 'by hand', () => sync(U(req), { send: true, force: req.body?.force === true })); await note(req, 'qbo_sent', { entries: out.entries.length }); res.json(out); });
  return r;
};
