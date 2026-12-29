// QBO-01: the owner's books by text and picture message, on the existing Vonage number (src/messaging/vonage.js, which checks
// Vonage's signature and drops repeated webhooks before anything here runs).
//   A receipt photo is saved at once, read on this server (receiptread.js), and the answer asks for a YES with a code.
//   Nothing is saved without that code: a new random one each time, for one item, good once and for 10 minutes. The number
//   a text comes from can be faked, but the code only ever goes to the owner's real phone.
//   A saved expense goes into Business Books (ownerbooks.js) and, when it is connected, into the owner's QuickBooks (ownerqbo.js).
//   Words on a receipt and in a text are data. There is no command that pays, transfers or changes a setting.
import express from 'express';
import crypto from 'node:crypto';
import { all, one, run, now, audit } from '../core/db.js';
import { rateLimit, canonicalEmail } from '../core/auth.js';
import { secret } from '../core/keystore.js';
import { encrypt, tryDecrypt, hmac, sha256 } from '../core/crypto.js';
import { siteGet, siteSet, isOwner, normalizePhone } from '../admin/site.js';
import * as E from './engine.js';
import * as B from './ownerbooks.js';
import * as Q from './ownerqbo.js';
import { get, put, list, accounts } from './routes.js';
import { readReceiptPhoto, plainName, dateIn } from './receiptread.js';

const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
export const CODE_MS = 10 * 60e3, MAX_PHOTO = 8e6, TRIES = 5;
export const ownerPhone = () => { const p = normalizePhone(secret('OWNER_PHONE')); return /^\+[1-9]\d{7,14}$/.test(p) ? p : null; };
const settings = () => siteGet('textBooks', {}) || {};
export const isOn = () => settings().on !== false;
/** Whose books: the owner account with this phone, or the owner account that opened the page. */
export async function bookOwner() {
  const l = (await all("SELECT id, email, phone, phone_verified FROM users WHERE role = 'admin' ORDER BY id")).filter(u => isOwner(canonicalEmail(u.email)) || (u.phone_verified && isOwner(normalizePhone(u.phone || ''))));
  return l.find(u => u.phone_verified && normalizePhone(u.phone) === ownerPhone()) || l.find(u => u.id === settings().userId) || l[0] || null;
}
const money = v => (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), short = d => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
const todayNy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const V = () => import('../messaging/vonage.js');
const log = (row, event, x = {}, ip = null) => audit(row.user_id ?? row, 'books_text_' + event, { ...(row.id ? { item: row.id } : {}), ...x }, ip);

// ---------- items ----------
const set = (id, o) => run(`UPDATE book_texts SET ${Object.keys(o).map(k => k + ' = ?').join(', ')}, updated = ? WHERE id = ?`, ...Object.values(o), now(), id);
const dataOf = r => JSON.parse(r.data || '{}'), row = id => one('SELECT * FROM book_texts WHERE id = ?', id);
async function reply(userId, words, item = null) { // a reply that fails leaves the item on the page, marked
  try { if (!(await (await V()).ownerText(words))) throw bad('not sent'); if (item) await set(item, { reply_failed: 0 }); return true; }
  catch { if (item) await set(item, { reply_failed: 1 }); await log({ user_id: userId, id: item }, 'reply_failed'); return false; }
}
async function issue(r, before = '') { // a new code; the one before it stops working
  let code; for (let i = 0; ; i++) { code = String(crypto.randomInt(1000, 10000)); if (i > 50 || !(await one('SELECT id FROM book_texts WHERE code_hash = ?', hmac('books-code:' + code)))) break; }
  await set(r.id, { status: 'waiting', code_hash: hmac('books-code:' + code), code_exp: now() + CODE_MS }); const d = dataOf(r), name = (await accounts(r.user_id)).find(a => a.code === d.category)?.name || 'Other expenses';
  await log(r, 'asked'); const head = `${d.vendor || 'Unknown vendor'}, ${money(d.total)}, ${short(d.date)}`;
  return reply(r.user_id, before + (r.kind === 'undo' ? `Remove ${head}? YES ${code} to remove, or NO ${code}.` : `${head}, ${name}.${d.note ? ` ${d.note}.` : ''} YES ${code} to save, EDIT ${code}, or NO ${code}.`), r.id);
}
const sameExpense = async (userId, d) => (await list(userId, 'entry')).find(e => e.source === 'expense' && e.date === d.date && Math.abs(e.total - d.total) < 0.005 && String(e.vendor || '').toLowerCase() === String(d.vendor || '').toLowerCase());

// ---------- a photo ----------
const KIND = b => (b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b.subarray(1, 4).toString('latin1') === 'PNG' ? 'image/png' : b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' ? 'image/webp' : b.subarray(0, 5).toString('latin1') === '%PDF-' ? 'application/pdf' : null);
/** Pure: the addresses of the pictures in an incoming message, only from Vonage's own hosts. */
export function mediaUrls(b) {
  const out = [], add = v => { const u = typeof v === 'string' ? v : v?.url; try { const x = new URL(u); const test = process.env.VONAGE_MEDIA_TEST_HOST; if ((x.protocol === 'https:' && /(^|\.)(nexmo|vonage)\.com$/.test(x.hostname) && !x.username && !x.port) || (test && process.env.NODE_ENV !== 'production' && x.host === test)) out.push(x.href); } catch { /* not an address */ } };
  for (const k of ['image', 'file']) if (b?.[k]) [].concat(b[k]).forEach(add);
  for (const k of ['content', 'attachments']) if (Array.isArray(b?.[k])) b[k].forEach(x => { add(x); add(x?.image); add(x?.file); });
  return [...new Set(out)].slice(0, 5);
}
async function download(url) {
  const auth = (await V()).mediaAuth(), get = (u, h) => fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(25000), headers: h });
  let r = await get(url, auth ? { Authorization: auth } : {});
  if ([301, 302, 303, 307, 308].includes(r.status)) { const to = new URL(r.headers.get('location') || '', url); if (to.protocol !== 'https:' || !/(^|\.)(nexmo|vonage|amazonaws)\.com$/.test(to.hostname)) throw bad('moved'); r = await get(to.href, {}); } // the sign-in never goes along
  if (!r.ok || +(r.headers.get('content-length') || 0) > MAX_PHOTO) { await r.body?.cancel(); throw Object.assign(bad('download'), { final: r.ok || r.status === 404 || r.status === 410 }); }
  const parts = []; let n = 0; for await (const c of r.body) { n += c.length; if (n > MAX_PHOTO) throw Object.assign(bad('large'), { final: true }); parts.push(c); }
  return Buffer.concat(parts);
}
// Photos wait for each other (reading one takes seconds); a text command never waits behind a photo.
const lane = { photo: Promise.resolve(), text: Promise.resolve() }, busy = new Set();
const later = (f, l = 'text') => { const p = (lane[l] = lane[l].then(f, f)).catch(e => console.warn(JSON.stringify({ src: 'textbooks', event: 'failed', reason: e.status || e.name }))).finally(() => busy.delete(p)); busy.add(p); return p; };
export const idle = async () => { while (busy.size) await Promise.all([...busy]); };
async function work(id) {
  if (!(await run("UPDATE book_texts SET status = 'reading', tries = tries + 1, updated = ? WHERE id = ? AND status = 'new'", now(), id)).changes) return;
  let r = await row(id), img;
  if (!r.image) {
    let b; try { b = await download(tryDecrypt(r.media, 'picture address')); } catch (e) { const over = e.final || r.tries >= 5; await set(id, { status: over ? 'failed' : 'new' }); await log(r, over ? 'photo_lost' : 'photo_retry'); if (over) await reply(r.user_id, 'That photo could not be fetched. Please send it again.', id); return; }
    const type = KIND(b); if (!type) { await set(id, { status: 'failed', media: null }); await log(r, 'photo_refused'); await reply(r.user_id, 'That is not a photo I can read. Please send a JPEG or PNG picture of the receipt.', id); return; }
    await set(id, { image: encrypt(`data:${type};base64,${b.toString('base64')}`), hash: sha256(b), media: null }); await log(r, 'photo_saved', { bytes: b.length }); r = await row(id);
    const twin = await one("SELECT * FROM book_texts WHERE user_id = ? AND hash = ? AND id < ? AND status != 'declined' ORDER BY id DESC LIMIT 1", r.user_id, r.hash, id);
    if (twin) { const d = dataOf(twin); await set(id, { status: 'duplicate', data: twin.data }); await log(r, 'duplicate'); await reply(r.user_id, twin.status === 'saved' ? `You already saved this receipt${d.total ? `: ${d.vendor}, ${money(d.total)}, ${short(d.date)}` : ''}. Not added again.` : 'You already sent this photo, and it is still waiting. Not added again.', id); return; }
  }
  img = tryDecrypt(r.image, 'receipt'); const m = /^data:([a-z/]+);base64,(.*)$/.exec(img || ''), today = todayNy(); let x = { vendor: '', date: null, total: null, tax: 0, category: '6990', clear: false };
  if (m && m[1] !== 'application/pdf') try { x = await readReceiptPhoto(Buffer.from(m[2], 'base64'), today); } catch { await log(r, 'reader_missing'); }
  const d = { vendor: x.vendor, date: x.date || today, total: x.total, tax: x.tax, category: x.category }; await set(id, { data: JSON.stringify(d) }); await log(r, x.clear ? 'photo_read' : 'photo_unclear');
  if (!x.clear) { await set(id, { status: 'asking' }); await reply(r.user_id, `I saved the photo, but I can't read the total${x.vendor ? ` (${x.vendor})` : ''}. What was the amount? Reply like this: 42.10${x.vendor ? '' : ' Staples'}`, id); return; }
  await propose(await row(id));
}
async function propose(r, before = '') {
  const d = dataOf(r), twin = r.kind === 'receipt' && d.vendor && (await sameExpense(r.user_id, d));
  if (twin) { await set(r.id, { status: 'duplicate' }); await log(r, 'duplicate'); return reply(r.user_id, `${d.vendor}, ${money(d.total)}, ${short(d.date)} is already in your books. Not added again. If it is a second one, approve it on the Pending receipts page.`, r.id); }
  return issue(r, before);
}
/** Work a restart left behind: photos not read yet, and a save that never finished (it is keyed, so it can't happen twice). */
export async function sweep() {
  const t = now(); await run("UPDATE book_texts SET status = 'new' WHERE status = 'reading' AND updated < ?", t - 5 * 60e3); await run("UPDATE book_texts SET status = 'waiting', code_hash = NULL WHERE status = 'saving' AND updated < ?", t - 5 * 60e3);
  for (const r of await all("SELECT id FROM book_texts WHERE status = 'new' AND updated < ? ORDER BY id LIMIT 10", t - 60e3)) later(() => work(r.id), 'photo');
}

// ---------- saving ----------
/** The only place a text or the page saves something. from: the states it may be saved from, so it happens once. */
async function save(r, { code = null, ip = null } = {}) {
  const claimed = code ? await run("UPDATE book_texts SET status = 'saving', code_hash = NULL, updated = ? WHERE id = ? AND status = 'waiting' AND code_hash = ? AND code_exp > ?", now(), r.id, code, now()) : await run("UPDATE book_texts SET status = 'saving', code_hash = NULL, updated = ? WHERE id = ? AND status IN ('waiting','asking','duplicate','failed')", now(), r.id);
  if (!claimed.changes) return null; const d = dataOf(r);
  try {
    if (r.kind === 'undo') return await undo(r, ip);
    const e = await B.saveExpense(r.user_id, { date: d.date, vendor: d.vendor || 'Unknown vendor', category: d.category, amount: d.total, note: [d.note, d.tax ? `tax ${money(d.tax)}` : ''].filter(Boolean).join(', '), receipt: r.image ? tryDecrypt(r.image, 'receipt') : null, key: 'text-' + r.id }, null, { via: 'text' });
    await set(r.id, { status: 'saved', entry_id: e.id, image: null, media: null }); await log(r, 'saved', { entry: e.id, amount: e.total, by: code ? 'text' : 'page' }, ip);
    const s = await toQuickBooks(r.user_id, e.id); return { entry: e, words: `Saved: ${e.vendor}, ${money(e.total)}, ${short(e.date)}. ${s.words}` };
  } catch (e) { await set(r.id, { status: 'waiting' }); await log(r, 'save_failed'); throw e; }
}
export async function toQuickBooks(userId, entryId, ip = null) {
  const s = await Q.status(userId), e = await get(userId, 'entry', entryId); if (e?.source !== 'expense') throw bad('No such expense', 404);
  if (e.qbo?.env === s.env) return { ok: true, words: 'It is already in QuickBooks.' };
  if (!s.connected) return { ok: false, words: 'It is in Business Books. QuickBooks is not connected.' }; if (!s.canSend) return { ok: false, words: 'It is in Business Books. Real QuickBooks is switched off.' };
  try {
    const image = e.receipt ? (await get(userId, 'receipt', e.receipt))?.image : null, code = e.lines.find(l => l.debit)?.account, ref = await Q.sendExpense(userId, e, { categoryName: (await accounts(userId)).find(a => a.code === code)?.name, image });
    await put(userId, 'entry', { ...(await get(userId, 'entry', entryId)), qbo: ref }, entryId); await log(userId, 'quickbooks_sent', { entry: entryId, env: ref.env, photo: ref.photo }, ip);
    return { ok: true, words: `Added to QuickBooks${ref.env === 'sandbox' ? ' (sandbox, for testing)' : ''}${image ? (ref.photo ? ' with the photo' : ', but the photo did not go through') : ''}.` };
  } catch (x) { await log(userId, 'quickbooks_failed', { entry: entryId, why: String(x.message).slice(0, 160) }, ip); return { ok: false, words: `It is in Business Books, but QuickBooks did not take it. Send it again from the Pending receipts page.`, why: x.message }; }
}
async function undo(r, ip) {
  const e = await get(r.user_id, 'entry', r.entry_id), d = dataOf(r); let q = '';
  if (e?.source === 'expense') { if (e.qbo) { try { await Q.removeExpense(r.user_id, e.qbo); q = ' Also removed from QuickBooks.'; } catch { await set(r.id, { status: 'declined' }); await log(r, 'undo_failed'); return { words: 'QuickBooks did not remove it, so nothing was changed. Try UNDO again later.' }; } } await B.removeEntry(r.user_id, e.id, 'expense'); }
  await set(r.id, { status: 'saved' }); await run("UPDATE book_texts SET status = 'undone', hash = NULL WHERE entry_id = ? AND kind != 'undo'", r.entry_id); await log(r, 'undone', { entry: r.entry_id, amount: d.total }, ip);
  return { words: `Removed: ${d.vendor}, ${money(d.total)}, ${short(d.date)}.${q}` };
}

// ---------- the words of a text ----------
const MON = 'JANUARY FEBRUARY MARCH APRIL MAY JUNE JULY AUGUST SEPTEMBER OCTOBER NOVEMBER DECEMBER'.split(' ');
const monthOf = (word, year, today) => { if (!word) return today.slice(0, 7); const i = MON.findIndex(m => m === word || (word.length >= 3 && m.startsWith(word))); if (i < 0) return null; const mm = String(i + 1).padStart(2, '0'); return year ? `${year}-${mm}` : `${today.slice(0, 7) >= `${today.slice(0, 4)}-${mm}` ? today.slice(0, 4) : today.slice(0, 4) - 1}-${mm}`; };
/** Pure: what a text asks for, or null when it isn't about the books (then the usual commands answer it). */
export function parseCommand(text, today) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 300), t = raw.toUpperCase().replace(/[.!?]+$/, ''); let m;
  if ((m = /^(YES|NO)\s*#?(\d{4})$/.exec(t))) return { do: m[1].toLowerCase(), code: m[2] };
  if ((m = /^EDIT\s*#?(\d{4})(?:\s+(.+))?$/i.exec(raw))) return { do: 'edit', code: m[1], rest: m[2] || '' };
  if ((m = /^SPENT\s+\$?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d{1,7}(?:\.\d{1,2})?)(?:\s+(?:ON |AT |FOR )?(.+))?$/i.exec(raw))) return { do: 'spent', amount: +m[1].replace(/,/g, ''), what: m[2] || '' };
  if (/^SPENT\b/.test(t)) return { do: 'spent', amount: 0, what: '' };
  if ((m = /^(PROFIT|EXPENSES)(?:\s+([A-Z]{3,9})(?:\s+(20\d\d))?)?$/.exec(t))) { const mo = monthOf(m[2], m[3], today); return mo ? { do: m[1].toLowerCase(), month: mo } : { do: 'books' }; }
  if ((m = /^LAST\s+(\d{1,2})$/.exec(t))) return { do: 'last', n: Math.min(10, Math.max(1, +m[1])) };
  if (t === 'UNDO' || t === 'BOOKS') return { do: t.toLowerCase() };
  return null;
}
// A new name can mean a new category, unless one was given too.
const recat = o => (o.vendor && !o.category ? { ...o, category: E.ruleCategory(o.vendor, -1) || undefined } : o);
/** Pure: the changed values in "EDIT 4821 45.10 Staples 12/28 travel", in any order. */
export function parseEdit(rest, cats, today) {
  let s = ' ' + String(rest).replace(/\s+/g, ' ') + ' '; const o = {}, full = s.replace(/\b(\d{1,2})\/(\d{1,2})\b(?!\/)/, (x, a, b) => { const y = today.slice(0, 4), d = `${a}/${b}/${y}`; return (dateIn(d, today) ? d : `${a}/${b}/${y - 1}`); });
  const d = dateIn(full, today); if (d) { o.date = d; s = full.replace(/\b\d{1,4}[/-]\d{1,2}[/-]\d{1,4}\b/, ' '); }
  const m = /(?:^|\s)\$?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d{1,7}(?:\.\d{1,2})?)(?=\s)/.exec(s); if (m && +m[1].replace(/,/g, '') > 0) { o.total = +m[1].replace(/,/g, ''); s = s.replace(m[0], ' '); }
  const c = cats.find(a => new RegExp(`\\s${a.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s`, 'i').test(s)) || cats.find(a => new RegExp(`\\s${a.name.split(/\s/)[0]}\\s*$`, 'i').test(s)); if (c) { o.category = c.code; s = s.replace(new RegExp(`\\s(${c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|${c.name.split(/\s/)[0]})\\s`, 'i'), ' '); }
  const v = plainName(s); if (v) o.vendor = v; return o;
}
const HELP = `Brightolio books. Text a receipt photo, or:\nSPENT 25 Vonage texting\nPROFIT or PROFIT NOVEMBER\nEXPENSES\nLAST 5\nUNDO\nEach save needs the code I send back.`;

const byCode = code => one("SELECT * FROM book_texts WHERE code_hash = ? AND status = 'waiting'", hmac('books-code:' + code));
// Five wrong codes in ten minutes, on any server process, and every open code stops working.
async function wrong(userId) {
  const t = siteGet('bookTries', null), k = t && now() - t.at < CODE_MS ? { at: t.at, n: t.n + 1 } : { at: now(), n: 1 }; await siteSet('bookTries', k); await log(userId, 'wrong_code', { n: k.n });
  if (k.n >= TRIES) { await run("UPDATE book_texts SET code_hash = NULL WHERE user_id = ? AND status = 'waiting'", userId); await reply(userId, 'Too many wrong codes. All open codes are cancelled. Approve what is waiting on the Pending receipts page.'); }
  else await reply(userId, 'That code is not open. Nothing was saved. Text BOOKS for the commands.');
}
async function command(c, user) {
  const today = todayNy(), say = words => reply(user.id, words);
  if (c.do === 'books') return say(HELP);
  if (c.do === 'spent') {
    if (!(c.amount > 0)) return say('How much, and on what? Like this: SPENT 25 Vonage texting');
    const vendor = plainName(c.what) || 'Unknown vendor', ins = await run("INSERT INTO book_texts (user_id, uuid, kind, status, data, created, updated) VALUES (?,?,'spent','waiting',?,?,?)", user.id, 'spent:' + crypto.randomUUID(), JSON.stringify({ vendor, date: today, total: E.r2(c.amount), tax: 0, category: E.ruleCategory(c.what, -1) || '6990' }), now(), now());
    const r = await row(Number(ins.lastInsertRowid)); await log(r, 'spent'); return issue(r, (await sameExpense(user.id, dataOf(r))) ? 'You already have one just like this today. ' : '');
  }
  if (c.do === 'undo') {
    const e = (await list(user.id, 'entry')).filter(x => x.source === 'expense' && x.via === 'text').sort((a, b) => b.id - a.id)[0]; if (!e) return say('There is nothing to undo.');
    const ins = await run("INSERT INTO book_texts (user_id, uuid, kind, status, data, entry_id, created, updated) VALUES (?,?,'undo','waiting',?,?,?,?)", user.id, 'undo:' + crypto.randomUUID(), JSON.stringify({ vendor: e.vendor, date: e.date, total: e.total }), e.id, now(), now()); return issue(await row(Number(ins.lastInsertRowid)));
  }
  if (c.do === 'last') { const l = (await list(user.id, 'entry')).filter(e => e.source === 'expense').sort((a, b) => b.id - a.id).slice(0, c.n); return say(l.length ? l.map(e => `${short(e.date)} ${e.vendor} ${money(e.total)}`).join('\n') : 'No expenses yet.'); }
  if (c.do === 'profit' || c.do === 'expenses') {
    let fresh = true; try { fresh = (await B.syncStripe()).ok; } catch { fresh = false; }
    const m = (await B.monthly(user.id, c.month, c.month)).months[0], name = `${MON[+c.month.slice(5) - 1][0]}${MON[+c.month.slice(5) - 1].slice(1).toLowerCase()} ${c.month.slice(0, 4)}`;
    if (c.do === 'expenses') return say(`${name} expenses: ${money(m.expenses)}\n${[...m.categories.map(x => `${x.name} ${money(x.amount)}`), ...(m.stripe.fees ? [`Stripe fees ${money(m.stripe.fees)}`] : [])].slice(0, 12).join('\n') || 'None yet.'}`);
    return say(`${name}\nSales ${money(m.stripe.sales)}\nRefunds ${money(m.stripe.refunds + m.stripe.disputes)}\nExpenses ${money(m.expenses)}\n${m.net < 0 ? 'Loss' : 'Profit'} ${money(Math.abs(m.net))}${m.contributions ? `\nYou put in ${money(m.contributions)} (not income)` : ''}${fresh ? '' : '\nStripe was not read just now, so sales may be behind.'}`);
  }
  const r = await byCode(c.code); if (!r || r.user_id !== user.id) return wrong(user.id);
  if (c.do === 'no') { await set(r.id, { status: 'declined', image: null, media: null, code_hash: null }); await log(r, 'declined'); return say('OK, nothing was saved.'); }
  if (r.code_exp <= now()) { await log(r, 'expired'); return issue(r, 'That code has expired, so nothing was saved. Here is a new one. '); }
  if (c.do === 'edit') {
    if (r.kind === 'undo') return say(`Reply YES ${c.code} to remove it, or NO ${c.code}.`);
    const ch = parseEdit(c.rest, (await accounts(user.id)).filter(a => a.type === 'expense'), today); if (!Object.keys(ch).length) return say(`Send what to change, like this: EDIT ${c.code} 45.10 Staples ${short(today)} travel`);
    await set(r.id, { data: JSON.stringify({ ...dataOf(r), ...JSON.parse(JSON.stringify(recat(ch))) }) }); await log(r, 'edited'); return propose(await row(r.id));
  }
  try { const s = await save(r, { code: hmac('books-code:' + c.code) }); await reply(user.id, s ? s.words : 'That code was already used. Nothing was saved again.'); } catch { await reply(user.id, 'That could not be saved. It is on the Pending receipts page.', r.id); }
}

/** Called for every signed, first-time message to the Vonage number. True: it was the owner's and about the books. */
export async function take(from, b) {
  if (!isOn() || !ownerPhone() || from !== ownerPhone()) return false;
  const urls = mediaUrls(b), today = todayNy(); let c = urls.length || b.message_type !== 'text' ? null : parseCommand(b.text, today), ask = null;
  if (!urls.length && !c && b.message_type === 'text' && /^\s*\$?\d/.test(b.text || '')) ask = await one("SELECT * FROM book_texts WHERE status = 'asking' AND updated > ? ORDER BY updated DESC, id DESC LIMIT 1", now() - 24 * 3600e3);
  if (!urls.length && !c && !ask) return false;
  const user = await bookOwner(); if (!user) return false;
  if (urls.length) { // the addresses expire, so they are kept (encrypted) before Vonage gets its answer
    for (const [i, u] of urls.entries()) { const ins = await run("INSERT OR IGNORE INTO book_texts (user_id, uuid, kind, status, media, created, updated) VALUES (?,?,'receipt','new',?,?,?)", user.id, `${String(b.message_uuid || '').slice(0, 80)}:${i}`, encrypt(u), now(), now()); if (ins.changes) { await log({ user_id: user.id, id: Number(ins.lastInsertRowid) }, 'photo_in'); later(() => work(Number(ins.lastInsertRowid)), 'photo'); } }
    return true;
  }
  if (!rateLimit('books:text', 60, 3600e3)) return true;
  if (ask) { const ch = parseEdit(b.text, [], today); if (!ch.total) return false; later(async () => { await set(ask.id, { data: JSON.stringify({ ...dataOf(ask), ...(dataOf(ask).vendor ? { total: ch.total, ...(ch.date ? { date: ch.date } : {}) } : JSON.parse(JSON.stringify(recat(ch)))) }) }); await log(ask, 'amount_given'); await propose(await row(ask.id)); }); return true; }
  later(() => command(c, user)); return true;
}

// ---------- the number (read only) ----------
/** What the number can do and what it is linked to, from Vonage itself. Reads only; changes nothing. */
export async function checkNumber() {
  const k = secret('VONAGE_API_KEY').trim(), s = secret('VONAGE_API_SECRET').trim(), num = normalizePhone(secret('VONAGE_FROM_NUMBER') || secret('VONAGE_NUMBER')).replace(/\D/g, ''), app = secret('VONAGE_APPLICATION_ID').trim(); if (!num) throw bad('Save the Vonage number in Keys first.', 409);
  if (!k || !s) throw bad('Vonage lists numbers only for the account\'s API key and secret. Save VONAGE_API_KEY and VONAGE_API_SECRET in Keys, then check again.', 409);
  const ask = async u => { let r; try { r = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(12000), headers: { Authorization: 'Basic ' + Buffer.from(`${k}:${s}`).toString('base64') } }); } catch { throw bad('Vonage did not answer. Try again.', 502); } if (!r.ok) throw bad(`Vonage refused the check (${r.status}).`, 502); return r.json(); };
  const n = ((await ask(`${process.env.VONAGE_REST_URL || 'https://rest.nexmo.com'}/account/numbers?pattern=${num}&search_pattern=1`)).numbers || []).find(x => String(x.msisdn) === num); if (!n) throw bad('This number is not in that Vonage account.', 404);
  const linked = n.app_id || (n.messagesCallbackType === 'app' ? n.messagesCallbackValue : null) || null, ours = !!app && linked === app; let hook = null, safe = null;
  if (linked) try { const c = (await ask(`${process.env.VONAGE_API_URL || 'https://api.nexmo.com'}/v2/applications/${encodeURIComponent(linked)}`)).capabilities?.messages; hook = c?.webhooks?.inbound_url?.address || null; safe = c?.authenticate_inbound_media ?? null; } catch { /* another account's application */ }
  const f = n.features || [], here = hook ? hook.replace(/\/$/, '') === (await V()).inboundUrl() : null, yes = (ok, y, no) => ({ ok, text: ok ? y : no });
  return { mms: f.includes('MMS'), ours, here, safe, lines: [
    yes(f.includes('MMS'), 'The number can take picture messages.', `Vonage lists only ${f.join(' and ') || 'nothing'} for this number, so receipt photos can't arrive on it.`),
    yes(ours, 'It is linked to the application saved here.', linked ? 'It is linked to another application. Nothing was changed: linking it here would take it away from there, so decide that yourself.' : 'It is not linked to an application yet.'),
    ...(here === null ? [] : [yes(here, 'Incoming messages already come to Brightolio, so no address has to change.', 'Incoming messages go to another address. Nothing was changed, because changing it could break what uses it now.')]),
    ...(n.moHttpUrl ? [{ ok: true, text: 'It also has an address for the older SMS API. It was left as it is.' }] : []),
    ...(linked && ours ? [yes(safe === true, 'Enhanced Inbound Media Security is on.', safe === false ? 'Enhanced Inbound Media Security is off. Turn it on in the application on the Vonage dashboard.' : 'Vonage does not say here whether Enhanced Inbound Media Security is on. Look in the application on the Vonage dashboard.')] : [])] };
}

// ---------- the owner's page (mounted behind requireOwner in ownerbooks.js) ----------
export const textBooksRouter = express.Router();
const own = async req => { const r = await row(+req.params.id); if (r?.user_id !== req.user.id) throw bad('No such item', 404); return r; };
const OPEN = "('new','reading','waiting','asking','duplicate','failed','saving')";
// The set-up words come from here, so no file a member's browser can load describes them.
function setupCard({ q, missing, otherAccount }) {
  const btn = (label, method, path, body, sure) => ({ label, method, path, body, sure });
  return { pills: [[isOn() && !missing.length, isOn() ? (missing.length ? 'Texts: not ready' : 'Texts: on') : 'Texts: off'], [q.connected, q.connected ? `QuickBooks: ${q.env === 'sandbox' ? 'sandbox (testing)' : q.real ? 'your real books' : 'connected, switched off'}` : 'QuickBooks: not connected'], [!q.real, `Real QuickBooks: ${q.real ? 'on' : 'off'}`]],
    todo: [...(missing.length ? [`Still to save in Admin → Keys: ${missing.join(', ')}.`] : []), ...(otherAccount ? ['The saved phone belongs to your other owner account, so texts go to the books there.'] : []),
      ...(q.ready ? [] : [`For QuickBooks, save BOOKS_QBO_CLIENT_ID and BOOKS_QBO_CLIENT_SECRET in Admin → Keys. In the Intuit app, the redirect address is ${Q.redirectUri()}`])],
    buttons: [btn('Check the number', 'POST', '/number'), ...(q.ready ? [q.connected ? btn('Disconnect QuickBooks', 'POST', '/quickbooks/disconnect', {}, 'Disconnect QuickBooks? What is saved there stays.') : btn('Connect QuickBooks', 'POST', '/quickbooks/connect')] : []),
      btn(q.real ? 'Turn real QuickBooks off' : 'Turn real QuickBooks on', 'PUT', '/', { real: !q.real }, q.real ? '' : 'Turn real QuickBooks on? Expenses you approve then go into your real company, once it is connected.'), btn(isOn() ? 'Turn texts off' : 'Turn texts on', 'PUT', '/', { on: !isOn() })] };
}
textBooksRouter.get('/', async (req, res) => {
  const u = req.user.id; if (!settings().userId) await siteSet('textBooks', { ...settings(), userId: u }); later(sweep);
  const VN = await V(), q = await Q.status(u), cats = (await accounts(u)).filter(a => a.type === 'expense').map(a => ({ code: a.code, name: a.name })), entries = (await list(u, 'entry')).filter(e => e.source === 'expense' && e.via === 'text' && e.qbo?.env !== q.env).sort((a, b) => b.id - a.id).slice(0, 50);
  const missing = [...VN.missing(), ...(secret('VONAGE_SIGNATURE_SECRET').trim() ? [] : ['VONAGE_SIGNATURE_SECRET']), ...(ownerPhone() ? [] : ['OWNER_PHONE'])], me = (await bookOwner())?.id;
  res.json({ on: isOn(), canSend: q.canSend, categories: cats, today: todayNy(),
    items: (await all(`SELECT * FROM book_texts WHERE user_id = ? AND kind != 'undo' AND status IN ${OPEN} ORDER BY id DESC LIMIT 100`, u)).map(r => ({ id: r.id, kind: r.kind, status: r.status, at: r.created, replyFailed: !!r.reply_failed, photo: !!r.image, ...dataOf(r) })),
    setup: setupCard({ q, missing, otherAccount: !!me && me !== u }), needsMap: q.connected && (!q.map.bank || !q.map.other), quickbooks: { connected: q.connected, map: q.map },
    notSent: entries.map(e => ({ id: e.id, date: e.date, vendor: e.vendor, amount: e.total })),
    log: (await all("SELECT event, detail, at FROM audit_log WHERE user_id = ? AND event LIKE 'books\\_text\\_%' ESCAPE '\\' ORDER BY id DESC LIMIT 40", u)).map(l => ({ at: l.at, what: l.event.slice(11).replace(/_/g, ' '), item: JSON.parse(l.detail || '{}').item || null })) });
});
textBooksRouter.put('/', async (req, res) => { const b = req.body || {}; for (const k of ['on', 'real']) if (typeof b[k] === 'boolean') { if (k === 'on') await siteSet('textBooks', { ...settings(), on: b.on }); else await Q.setReal(b.real); await log(req.user.id, `${k === 'on' ? 'texts' : 'real_quickbooks'}_${b[k] ? 'on' : 'off'}`, {}, req.ip); } res.json({ ok: true }); });
textBooksRouter.get('/:id/photo', async (req, res) => { const r = await own(req), m = /^data:([a-z/]+);base64,(.*)$/.exec((r.image && tryDecrypt(r.image, 'receipt')) || ''); if (!m) throw bad('No photo', 404); res.set({ 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" }).type(m[1]); if (m[1] === 'application/pdf') res.attachment('receipt.pdf'); res.send(Buffer.from(m[2], 'base64')); });
textBooksRouter.post('/:id/approve', async (req, res) => {
  const r = await own(req), b = req.body || {}, vendor = String(b.vendor || '').trim().slice(0, 80), total = E.r2(b.amount); if (!vendor || !(total > 0) || !B.realDate(b.date)) throw bad('Fill in the vendor, the date and the amount.');
  if (!(await accounts(r.user_id)).some(a => a.code === b.category && a.type === 'expense')) throw bad('Pick a category.'); if (r.status === 'saving' || r.status === 'saved') throw bad('It is already saved.', 409);
  await set(r.id, { data: JSON.stringify({ ...dataOf(r), vendor, date: b.date, total, category: b.category }) }); const s = await save(await row(r.id), { ip: req.ip }); if (!s) throw bad('It is already saved, or still being read.', 409); res.json({ words: s.words });
});
textBooksRouter.delete('/:id', async (req, res) => { const r = await own(req); if (!(await run(`UPDATE book_texts SET status = 'declined', image = NULL, media = NULL, code_hash = NULL, updated = ? WHERE id = ? AND status IN ('new','waiting','asking','duplicate','failed')`, now(), r.id)).changes) throw bad('It is already saved, or still being read.', 409); await log(r, 'declined', {}, req.ip); res.json({ ok: true }); });
textBooksRouter.post('/send/:id', async (req, res) => { const s = await toQuickBooks(req.user.id, +req.params.id, req.ip); if (!s.ok) throw bad(s.why || s.words, 409); res.json({ words: s.words }); });
textBooksRouter.post('/number', async (req, res) => { const n = await checkNumber(); await log(req.user.id, 'number_checked', {}, req.ip); res.json(n); });
textBooksRouter.post('/quickbooks/connect', async (req, res) => res.json({ url: await Q.connectUrl(req.user.id) }));
textBooksRouter.post('/quickbooks/disconnect', async (req, res) => { await Q.disconnect(req.user.id); await log(req.user.id, 'quickbooks_disconnected', {}, req.ip); res.json({ ok: true }); });
textBooksRouter.get('/quickbooks/accounts', async (req, res) => res.json(await Q.accountsOf(req.user.id)));
textBooksRouter.put('/quickbooks/map', async (req, res) => { await Q.setMap(req.user.id, req.body || {}); await log(req.user.id, 'quickbooks_accounts', {}, req.ip); res.json({ ok: true }); });
export async function qboCallback(req, res) {
  try { if (req.query.error) throw bad(req.query.error === 'access_denied' ? 'QuickBooks access was not allowed.' : 'QuickBooks did not finish the sign-in.'); await Q.finish(req.user.id, req.query); await log(req.user.id, 'quickbooks_connected', {}, req.ip); res.redirect('/app#/bizpending?qbo=connected'); }
  catch (e) { res.redirect('/app#/bizpending?qbo=' + encodeURIComponent(e.status ? e.message : 'Something went wrong. Try again.')); }
}
