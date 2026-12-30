// QBO-01: the owner's own QuickBooks company, for Brightolio's books. Separate from the QuickBooks that members connect
// (src/wealth/quickbooks.js): its own keys, its own sign-in address and its own saved connection.
//   What it can do is the list in ALLOWED: read accounts, vendors and entries, add a vendor, add or delete an expense, attach a
//   photo, and for the daily Alpaca run (qbosync.js) add an account and a journal entry.
//   There is no code here that pays, transfers or changes bank, payroll or tax settings, and call() refuses anything else.
//   It starts in Intuit's sandbox. Real books need the production setting and the owner's switch, which starts off.
//   Its own keys (BOOKS_QBO_…) come first; without them it uses the site's one Intuit app (QBO_…).
import crypto from 'node:crypto';
import { now } from '../core/db.js';
import { secret } from '../core/keystore.js';
import { encrypt, tryDecrypt, hmac, safeEqual } from '../core/crypto.js';
import { getSetting, setSetting } from '../core/settings.js';
import { siteGet, siteSet } from '../admin/site.js';
import { publicUrl } from '../core/origin.js';

const bad = (m, s = 400, x = {}) => Object.assign(new Error(m), { status: s, ...x }), KEY = 'qboOwner';
const separate = () => !!secret('BOOKS_QBO_CLIENT_ID').trim(), id = () => secret(separate() ? 'BOOKS_QBO_CLIENT_ID' : 'QBO_CLIENT_ID').trim(), pass = () => secret(separate() ? 'BOOKS_QBO_CLIENT_SECRET' : 'QBO_CLIENT_SECRET').trim();
export const env = () => ((separate() ? secret('BOOKS_QBO_ENV') : secret('QBO_ENVIRONMENT') || secret('QBO_ENV')).trim().toLowerCase() === 'production' ? 'production' : 'sandbox');
export const ready = () => !!(id() && pass());
export const realOn = () => siteGet('booksReal', false) === true;
export const setReal = v => siteSet('booksReal', v === true);
export const redirectUri = () => publicUrl().replace(/\/$/, '') + '/api/qbo/callback';
const TOKEN = () => process.env.BOOKS_QBO_TOKEN_URL || 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer';
const API = e => (process.env.BOOKS_QBO_API_URL || (e === 'production' ? 'https://quickbooks.api.intuit.com' : 'https://sandbox-quickbooks.api.intuit.com')).replace(/\/$/, '');
const conn = userId => getSetting(userId, KEY, null);

// ---------- connect ----------
// The state is signed and single-use (its number is kept with the connection), so it works on every server process.
export async function connectUrl(userId, from = '') {
  if (!ready()) throw bad('Save the two QuickBooks keys first.', 409);
  const n = crypto.randomBytes(12).toString('base64url'), at = now(), s = `${userId}.${at}.${n}`; await setSetting(userId, KEY + 'State', { n, at, from });
  return 'https://appcenter.intuit.com/connect/oauth2?' + new URLSearchParams({ client_id: id(), redirect_uri: redirectUri(), response_type: 'code', scope: 'com.intuit.quickbooks.accounting', state: `${s}.${hmac('qbo-owner:' + s)}` });
}
export const backTo = async userId => ((await getSetting(userId, KEY + 'State', null))?.from === 'invest' ? '/app#/bizinvest?part=quickbooks&qbo=' : '/app#/bizpending?qbo=');
async function token(body) {
  let r, d; try { r = await fetch(TOKEN(), { method: 'POST', redirect: 'error', headers: { Authorization: 'Basic ' + Buffer.from(`${id()}:${pass()}`).toString('base64'), Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body), signal: AbortSignal.timeout(15000) }); d = await r.json().catch(() => ({})); } catch { throw bad('QuickBooks did not answer. Try again.', 502); }
  if (!r.ok || !d.access_token) throw bad(d.error === 'invalid_grant' ? 'QuickBooks access ended. Connect it again.' : 'QuickBooks did not accept the sign-in.', 502, { ended: d.error === 'invalid_grant' }); return d;
}
export async function finish(userId, { code, state, realmId }) {
  const m = /^(\d+)\.(\d+)\.([\w-]{16})\.([\w-]{32})$/.exec(String(state || '')), kept = await getSetting(userId, KEY + 'State', null); await setSetting(userId, KEY + 'State', null);
  if (!m || +m[1] !== userId || !safeEqual(m[4], hmac(`qbo-owner:${m[1]}.${m[2]}.${m[3]}`)) || kept?.n !== m[3] || now() - +m[2] > 10 * 60e3) throw bad('The QuickBooks sign-in expired. Try again.');
  if (!/^\d{1,30}$/.test(String(realmId || ''))) throw bad('QuickBooks did not say which company to use.');
  const d = await token({ grant_type: 'authorization_code', code: String(code || ''), redirect_uri: redirectUri() });
  await setSetting(userId, KEY, { realm: encrypt(String(realmId)), env: env(), refresh: encrypt(d.refresh_token), at: now(), map: {} });
  await autoMap(userId).catch(() => {});
}
export const disconnect = userId => setSetting(userId, KEY, null);
const live = new Map(); // userId -> { token, until, at }
async function access(userId) {
  const c = await conn(userId), refresh = c?.refresh && tryDecrypt(c.refresh, 'QuickBooks token'); if (!refresh) throw bad('QuickBooks is not connected.', 409);
  const a = live.get(userId); if (a && a.at === c.at && a.until > now()) return { token: a.token, c };
  const d = await token({ grant_type: 'refresh_token', refresh_token: refresh });
  if (d.refresh_token && d.refresh_token !== refresh) await setSetting(userId, KEY, { ...(await conn(userId)), refresh: encrypt(d.refresh_token) });
  live.set(userId, { token: d.access_token, until: now() + Math.min(+d.expires_in || 3600, 3600) * 1000 - 120e3, at: c.at }); return { token: d.access_token, c };
}

// ---------- the few calls it can make ----------
const ALLOWED = [/^GET \/query$/, /^POST \/vendor$/, /^POST \/purchase$/, /^GET \/purchase\/\d+$/, /^POST \/upload$/, /^POST \/account$/, /^POST \/journalentry$/];
export async function call(userId, method, path, { query = {}, body, form } = {}) {
  if (!ALLOWED.some(r => r.test(`${method} ${path}`)) || (query.operation && !(path === '/purchase' && query.operation === 'delete'))) throw bad('Not allowed.', 403);
  const { token: t, c } = await access(userId); if (c.env === 'production' && !realOn()) throw bad('Real QuickBooks is switched off.', 409, { off: true });
  let r, d;
  try {
    r = await fetch(`${API(c.env)}/v3/company/${tryDecrypt(c.realm, 'QuickBooks company')}${path}?${new URLSearchParams({ ...query, minorversion: '75' })}`, { method, redirect: 'error', signal: AbortSignal.timeout(form ? 40000 : 20000), headers: { Authorization: `Bearer ${t}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: form || (body ? JSON.stringify(body) : undefined) });
    d = await r.json().catch(() => ({}));
  } catch { throw bad('QuickBooks did not answer.', 502); }
  const f = d.Fault || d.fault || d.AttachableResponse?.[0]?.Fault; if (r.status === 401) live.delete(userId);
  if (!r.ok || f) throw bad(`QuickBooks refused it (${r.status}${f?.Error?.[0]?.Message ? ': ' + String(f.Error[0].Message).slice(0, 120) : ''}).`, 502, { code: f?.Error?.[0]?.code }); return d;
}
export const query = (userId, sql) => q(userId, sql);
const q = (userId, sql) => call(userId, 'GET', '/query', { query: { query: sql } }).then(d => d.QueryResponse || {});
const lit = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
export const accountsOf = async userId => ((await q(userId, 'select Id, Name, AccountType from Account where Active = true maxresults 1000')).Account || []).map(a => ({ id: String(a.Id), name: a.Name, type: a.AccountType }));

// Which QuickBooks account each category here goes to: the same name, or the name QuickBooks gives it, or the fallback.
const NAMES = { 5000: /^cost of goods/i, 6000: /^payroll|wages/i, 6100: /^payroll tax|^taxes/i, 6200: /^rent/i, 6300: /^utilities/i, 6400: /software|subscription|dues/i, 6500: /^advertis/i, 6600: /^office/i, 6700: /^travel/i, 6800: /meals/i, 6900: /bank (charge|fee)|fees/i, 6950: /professional|legal|accounting/i };
const isExpense = a => /^(Expense|Other Expense|Cost of Goods Sold)$/.test(a.type);
async function autoMap(userId) {
  const l = await accountsOf(userId), c = await conn(userId), pick = (t, r) => l.find(a => a.type === t && (!r || r.test(a.name)))?.id;
  const map = { bank: pick('Bank', /check/i) || pick('Bank') || '', card: pick('Credit Card') || '', other: (l.find(a => isExpense(a) && /uncategorized|ask my accountant|other/i.test(a.name)) || l.find(isExpense))?.id || '' };
  await setSetting(userId, KEY, { ...c, map }); return map;
}
export async function setMap(userId, b) {
  const l = await accountsOf(userId), c = await conn(userId), ok = (v, t) => l.find(a => a.id === String(v) && t(a))?.id || '';
  await setSetting(userId, KEY, { ...c, map: { bank: ok(b.bank, a => a.type === 'Bank'), card: ok(b.card, a => a.type === 'Credit Card'), other: ok(b.other, isExpense) } });
}
export async function status(userId) {
  const c = await conn(userId); return { ready: ready(), connected: !!c?.refresh, env: c?.env || env(), real: realOn(), map: c?.map || {}, canSend: !!c?.refresh && (c.env !== 'production' || realOn()) };
}

/** One expense, with its photo. The request number is the entry's own, so asking twice gives the same expense, never two. */
export async function sendExpense(userId, e, { categoryName, image } = {}) {
  const c = await conn(userId), map = c?.map || {}, card = e.paidFrom === 'card', from = card ? map.card : map.bank; if (!from) throw bad(`Pick the QuickBooks ${card ? 'credit card' : 'bank account'} on the Pending receipts page first.`, 409);
  const code = e.lines.find(l => l.debit)?.account, l = (await accountsOf(userId)).filter(isExpense), to = l.find(a => a.name.toLowerCase() === String(categoryName || '').toLowerCase()) || l.find(a => NAMES[code]?.test(a.name)) || l.find(a => a.id === map.other); if (!to) throw bad('QuickBooks has no expense account to use.', 409);
  const rid = `bf${e.id}t${e.at.toString(36)}`; let vendor = null;
  try { const n = e.vendor.replace(/[:\t\n]/g, ' ').slice(0, 100); vendor = (await q(userId, `select Id from Vendor where DisplayName = '${lit(n)}'`)).Vendor?.[0]?.Id || (await call(userId, 'POST', '/vendor', { query: { requestid: rid + 'v' }, body: { DisplayName: n } })).Vendor?.Id; } catch (x) { if (x.status !== 502 || !x.code) throw x; } // a customer may have that name: the note still names it
  const p = (await call(userId, 'POST', '/purchase', { query: { requestid: rid }, body: { PaymentType: card ? 'CreditCard' : 'Cash', AccountRef: { value: from }, TxnDate: e.date, ...(vendor ? { EntityRef: { value: String(vendor), type: 'Vendor' } } : {}), PrivateNote: `Brightolio: ${e.vendor}${e.note ? ' - ' + e.note : ''}`.slice(0, 400), Line: [{ Amount: e.total, DetailType: 'AccountBasedExpenseLineDetail', Description: e.vendor, AccountBasedExpenseLineDetail: { AccountRef: { value: to.id } } }] } })).Purchase;
  if (!p?.Id) throw bad('QuickBooks did not confirm the expense.', 502);
  const out = { env: c.env, id: String(p.Id), photo: false }, m = /^data:([a-z/]+);base64,(.*)$/.exec(image || '');
  if (m) {
    const name = `receipt-${e.id}.${{ 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[m[1]] || 'jpg'}`, form = new FormData();
    form.append('file_metadata_01', new Blob([JSON.stringify({ AttachableRef: [{ EntityRef: { type: 'Purchase', value: out.id } }], FileName: name, ContentType: m[1] })], { type: 'application/json' }), 'metadata.json'); form.append('file_content_01', new Blob([Buffer.from(m[2], 'base64')], { type: m[1] }), name);
    try { await call(userId, 'POST', '/upload', { query: { requestid: rid + 'p' }, form }); out.photo = true; } catch { out.photo = false; }
  }
  return out;
}
export async function removeExpense(userId, ref) {
  const c = await conn(userId); if (!c?.refresh || c.env !== ref.env) throw bad('That QuickBooks company is not connected now.', 409);
  const p = (await call(userId, 'GET', `/purchase/${ref.id}`)).Purchase; await call(userId, 'POST', '/purchase', { query: { operation: 'delete' }, body: { Id: p.Id, SyncToken: p.SyncToken } });
}
