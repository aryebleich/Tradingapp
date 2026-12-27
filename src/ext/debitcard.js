// CARD-01: the Brightolio Visa debit card, a TEST build on Stripe Issuing. It works with Stripe test keys only: a live
// key, a live object and a live webhook are all refused here, whatever the switch says. No real card, no real money.
// Behind Admin → Security → Legal gates → "Brightolio debit card (test)", off by default; admins can always try it.
// Stripe gets a made-up cardholder, never the member's own name, address, birth date or email, and the card number goes
// from Stripe straight to the member's screen: it never passes through or rests on this server.
// Money is whole cents. What a member can spend = every entry in card_ledger minus what is held for open purchases.
import express from 'express';
import { one, all, run, tx, now, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import { randomToken } from '../core/crypto.js';
import { nyTime, nyAt } from '../core/time.js';
import { publicUrl } from '../core/origin.js';
import { siteGet, siteSet } from '../admin/site.js';
import { toolFor, needTool } from '../admin/brokertools.js';
import { legalGate } from '../core/legal-gates.js';
import { testKey, cardReady, cardFor } from '../core/card-gate.js';
import { stripeRequest, stripeVersion, keyMode, logStripe } from '../billing/stripe-client.js';
import { claimEvent, finishEvent, failEvent } from '../billing/stripe-events.js';
import { verifyStripe } from '../messaging/notify.js';
import { onSent } from '../trading/orderplan.js';
import { reviewSales, settles } from '../trading/brightcash.js';

const env = k => String(process.env[k] || '').trim(), bad = (m, status = 400) => Object.assign(new Error(m), { status });
const OFF = 'The Brightolio card is not available yet.', BUSY = 'The card service is not answering right now. Try again in a minute.';
export const MAX_CARDS = 3, MAX_BALANCE = 1e6, DECIDE_MS = 1400; // Stripe waits about 2 seconds for an answer
const stripe = async (method, path, params, opts = {}) => {
  const key = env('STRIPE_ISSUING_TEST_KEY'); if (!testKey(key)) throw bad(OFF, 503);
  let r; try { r = await stripeRequest(method, path, params, { timeoutMs: 12000, ...opts, key }); }
  catch (e) { throw Object.assign(bad(BUSY, 502), { detail: e.detail || e.message, stripe: e.status }); }
  if (r?.livemode === true) { logStripe('error', 'card_live_object_refused', { path }); throw bad(OFF, 503); }
  return r;
};
const post = (path, params, idem) => stripe('POST', path, params, { idempotencyKey: idem || 'card-' + randomToken(18) }), usd = c => '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cents = (v, lo, hi, what) => { const c = Math.round(Number(v) * 100); if (!Number.isFinite(c) || c < lo || c > hi) throw bad(`${what}: enter an amount from ${usd(lo)} to ${usd(hi)}.`); return c; };

// ---------- the balance ----------
const LEDGER = 'SELECT COALESCE(SUM(amount), 0) n FROM card_ledger WHERE user_id = ?', HELD = "SELECT COALESCE(SUM(held), 0) n FROM card_auths WHERE user_id = ? AND state = 'pending'";
export async function balance(userId, q = { one }) { const total = Number((await q.one(LEDGER, userId)).n), held = Number((await q.one(HELD, userId)).n); return { total, held, available: total - held }; }

// ---------- the real-time check ----------
const SAY = { funds: 'Not enough money on the card', limit: 'Over your daily limit', locked: 'The card is locked', off: 'The card is not available', bad: 'The request could not be read', slow: 'No answer in time' };
/** Approve or decline one purchase. The check and the hold are one database write, so two purchases can't spend the same money. */
export async function decide(ev, t = now()) {
  const a = ev?.data?.object || {}, p = a.pending_request, want = Number(p?.amount), cardId = a.card?.id || a.card;
  if (ev.livemode !== false || a.livemode === true || !a.id || typeof cardId !== 'string') return { approved: false, why: 'bad' };
  return tx(async q => {
    const card = await q.one('SELECT * FROM card_cards WHERE id = ?', cardId); if (!card) return { approved: false, why: 'bad' };
    const old = await q.one('SELECT * FROM card_auths WHERE id = ?', a.id);
    if (old && old.event === ev.id) return { approved: old.ok === 1, why: old.why }; // Stripe asked again: the same answer
    const acct = await q.one('SELECT * FROM card_accounts WHERE user_id = ?', card.user_id), u = await q.one('SELECT id, role FROM users WHERE id = ?', card.user_id);
    const spent = Number((await q.one("SELECT COALESCE(SUM(asked), 0) n FROM card_auths WHERE user_id = ? AND ok = 1 AND state IN ('pending', 'closed') AND at >= ?", card.user_id, nyAt(nyTime(t).day, 0))).n);
    const why = !Number.isSafeInteger(want) || want < 0 || (p.currency || 'usd') !== 'usd' ? 'bad' : !cardFor(u) ? 'off' : acct?.state !== 'active' || card.state !== 'active' ? 'locked'
      : (await balance(card.user_id, q)).available < want ? 'funds' : spent + want > acct.daily ? 'limit' : null;
    const m = a.merchant_data || {}, name = String(m.name || 'A shop').slice(0, 60);
    if (old) { // a shop asks for more on a purchase that is already open; a refusal leaves the first part as it was
      if (!why) await q.run("UPDATE card_auths SET held = held + ?, asked = asked + ?, event = ?, ok = 1, why = NULL WHERE id = ? AND state = 'pending'", want, want, ev.id, a.id);
    } else await q.run('INSERT INTO card_auths (id, user_id, card_id, asked, held, state, ok, why, merchant, event, at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', a.id, card.user_id, card.id, Number.isSafeInteger(want) ? want : 0, why ? 0 : want, why ? 'declined' : 'pending', why ? 0 : 1, why, name, ev.id, t);
    return { approved: !why, why };
  });
}
/** What Stripe settled on: it wins over our own answer (a late answer, a shop that let go, a hold that ran out). */
export async function syncAuth(o) {
  if (o?.livemode === true || !o?.id) return;
  const row = await one('SELECT * FROM card_auths WHERE id = ?', o.id), card = row || await one('SELECT id, user_id FROM card_cards WHERE id = ?', o.card?.id || o.card || ''); if (!card) return;
  const amount = Math.abs(Math.round(+o.amount || 0)), state = o.approved === false ? 'declined' : o.status === 'pending' ? 'pending' : o.status === 'closed' ? 'closed' : 'released';
  if (!row) return void await run('INSERT OR IGNORE INTO card_auths (id, user_id, card_id, asked, held, state, ok, why, merchant, event, at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', o.id, card.user_id, card.id, amount, state === 'pending' ? amount : 0, state, o.approved === false ? 0 : 1, null, String(o.merchant_data?.name || 'A shop').slice(0, 60), null, now());
  if (state === 'declined') await run("UPDATE card_auths SET state = 'declined', ok = 0, held = 0, why = COALESCE(why, 'slow') WHERE id = ?", o.id);
  else if (state === 'pending') { const taken = Number((await one('SELECT COALESCE(-SUM(amount), 0) n FROM card_ledger WHERE auth = ?', o.id)).n); await run("UPDATE card_auths SET held = ?, state = 'pending', ok = 1, why = NULL WHERE id = ? AND state IN ('pending', 'declined')", Math.max(0, amount - Math.max(0, taken)), o.id); }
  else await run('UPDATE card_auths SET state = ?, held = 0 WHERE id = ?', state, o.id); // an ended purchase never opens again
}
/** A purchase or a refund that went through. Stripe's amount is below zero for a purchase. Counted once. */
export async function postTransaction(o) {
  if (o?.livemode === true || !o?.id || !Number.isSafeInteger(o.amount)) return false;
  const auth = o.authorization?.id || o.authorization || null, card = await one('SELECT user_id FROM card_cards WHERE id = ?', o.card?.id || o.card || ''); if (!card) return false;
  return tx(async q => {
    const r = await q.run('INSERT OR IGNORE INTO card_ledger (user_id, kind, amount, ref, auth, memo, at) VALUES (?,?,?,?,?,?,?)', card.user_id, o.amount < 0 ? 'purchase' : 'refund', o.amount, o.id, auth, String(o.merchant_data?.name || 'A shop').slice(0, 60), now());
    if (r.changes && auth && o.amount < 0) await q.run('UPDATE card_auths SET held = MAX(0, held + ?) WHERE id = ?', o.amount, auth);
    return !!r.changes;
  });
}

// ---------- money in ----------
const KIND = { bank: 'Bank transfer', brightcash: 'Bright Cash' };
async function startTransfer(d) { // Stripe's test bank account, which always has money
  if (!(await run("UPDATE card_deposits SET state = 'sending' WHERE id = ? AND state = 'waiting'", d.id)).changes) return;
  try {
    const pi = await post('/payment_intents', { amount: String(d.amount), currency: 'usd', 'payment_method_types[]': 'us_bank_account', payment_method: 'pm_usBankAccount_success', confirm: 'true', 'mandate_data[customer_acceptance][type]': 'offline', 'metadata[kind]': 'card_deposit', 'metadata[deposit]': d.id }, 'card-dep-' + d.id);
    await run("UPDATE card_deposits SET state = 'moving', pi = ? WHERE id = ?", pi.id, d.id); await settle(pi);
  } catch (e) { await run("UPDATE card_deposits SET state = 'waiting' WHERE id = ? AND state = 'sending'", d.id); throw e; }
}
/** The bank transfer's own result. The money counts only once it arrived, and once. */
export async function settle(pi) {
  if (pi?.livemode === true || !pi?.id) return;
  if (pi.status === 'succeeded') await tx(async q => {
    const d = await q.one('SELECT * FROM card_deposits WHERE pi = ?', pi.id); if (!d || pi.amount !== d.amount || !(await q.run("UPDATE card_deposits SET state = 'arrived', done_at = ? WHERE id = ? AND state = 'moving'", now(), d.id)).changes) return;
    await q.run('INSERT OR IGNORE INTO card_ledger (user_id, kind, amount, ref, memo, at) VALUES (?,?,?,?,?,?)', d.user_id, 'deposit', d.amount, 'dep:' + d.id, KIND[d.source], now());
  });
  else if (['requires_payment_method', 'canceled'].includes(pi.status)) await run("UPDATE card_deposits SET state = 'failed', done_at = ? WHERE pi = ? AND state = 'moving'", now(), pi.id);
}
/** A bank can take a transfer back after it arrived. */
async function takeBack(o) {
  const d = await one("SELECT * FROM card_deposits WHERE pi = ? AND state = 'arrived'", String(o.payment_intent || '')); if (!d) return;
  await run('INSERT OR IGNORE INTO card_ledger (user_id, kind, amount, ref, memo, at) VALUES (?,?,?,?,?,?)', d.user_id, 'returned', -d.amount, 'back:' + d.id, 'The bank took a transfer back', now());
}
async function follow(userId) { // on a visit: transfers on their way, without waiting for a webhook
  for (const d of await all("SELECT * FROM card_deposits WHERE user_id = ? AND state = 'moving' ORDER BY at DESC LIMIT 5", userId)) await stripe('GET', '/payment_intents/' + d.pi).then(settle).catch(() => {});
}
const room = async (userId, c) => { const b = await balance(userId), on = Number((await one("SELECT COALESCE(SUM(amount), 0) n FROM card_deposits WHERE user_id = ? AND state IN ('waiting', 'sending', 'moving')", userId)).n); if (b.total + on + c > MAX_BALANCE) throw bad(`The card can hold up to ${usd(MAX_BALANCE)}, with transfers on their way.`, 409); };
// Bright Cash: the member confirmed these practice sales. The money moves on the day they settle.
onSent('cardrefill', async (userId, meta, results) => {
  const sold = Math.round(results.filter(r => r.ok && r.price > 0).reduce((s, r) => s + r.qty * r.price, 0) * 100), amount = Math.min(sold, Math.round(meta.amount * 100)); if (amount < 100) return;
  await run('INSERT INTO card_deposits (id, user_id, amount, source, state, ready, at) VALUES (?,?,?,?,?,?,?)', randomToken(12), userId, amount, 'brightcash', 'waiting', meta.settles, now());
});
/** Every 30 minutes: settled refills move, and a member who set a level hears once when the card is under it. Nothing is sold. */
export async function runCards(t = now(), { notify } = {}) {
  if (!cardReady()) return 0; let k = 0; const may = async id => cardFor(await one('SELECT id, role FROM users WHERE id = ?', id));
  await run("UPDATE card_deposits SET state = 'waiting' WHERE state = 'sending' AND at < ?", t - 3600e3); // a stopped server; Stripe gets the same key, so it can't move twice
  for (const d of await all("SELECT * FROM card_deposits WHERE state = 'waiting' AND ready <= ? ORDER BY at LIMIT 50", nyTime(t).day)) if (await may(d.user_id)) await startTransfer(d).then(() => k++, e => console.warn('card refill', e.detail || e.message));
  for (const d of await all("SELECT pi FROM card_deposits WHERE state = 'moving' AND at < ? ORDER BY at LIMIT 50", t - 1800e3)) await stripe('GET', '/payment_intents/' + d.pi).then(settle).catch(() => {}); // a lost webhook
  for (const a of await all("SELECT * FROM card_accounts WHERE state = 'active' AND low > 0 AND COALESCE(warned_at, 0) < ?", t - 3 * 864e5)) {
    if (!(await may(a.user_id)) || (await balance(a.user_id)).available >= a.low || await one("SELECT 1 FROM card_deposits WHERE user_id = ? AND state IN ('waiting', 'sending', 'moving')", a.user_id)) continue;
    if (!(await run('UPDATE card_accounts SET warned_at = ? WHERE user_id = ? AND COALESCE(warned_at, 0) = ?', t, a.user_id, a.warned_at || 0)).changes) continue;
    notify ||= (await import('../messaging/webpush.js')).pushToUser; k++;
    await notify(a.user_id, { title: 'Your test card is low', body: `The card is under your ${usd(a.low)} level. Open it to see which sales from your Bright Cash list would refill it. Nothing is sold until you confirm.`, url: '/app#/accounts/debitcard', kind: 'account' }).catch(() => {});
  }
  return k;
}

// ---------- Stripe calls this address ----------
export async function cardWebhook(req, res) {
  const t0 = Date.now(), raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  if (!cardReady() || !verifyStripe(raw, req.headers['stripe-signature'], env('STRIPE_ISSUING_WEBHOOK_SECRET'))) return res.status(400).send('bad signature');
  let ev; try { ev = JSON.parse(raw); } catch { return res.status(400).send('bad payload'); }
  if (!ev || typeof ev.type !== 'string' || ev.livemode !== false) return res.status(400).send('test events only');
  if (ev.type === 'issuing_authorization.request') {
    let timer; const late = new Promise(r => { timer = setTimeout(() => r({ approved: false, why: 'slow' }), DECIDE_MS); });
    const d = await Promise.race([decide(ev).catch(e => { console.warn('card decision', e.message); return { approved: false, why: 'slow' }; }), late]); clearTimeout(timer);
    res.set('Stripe-Version', stripeVersion()).json({ approved: d.approved });
    siteSet('cardLastCheck', { at: now(), ms: Date.now() - t0, approved: d.approved, why: d.why || null }).catch(() => {});
    return;
  }
  if (await claimEvent(ev) === 'duplicate') return res.json({ received: true, duplicate: true });
  const o = ev.data?.object || {};
  try {
    if (/^issuing_authorization\.(created|updated)$/.test(ev.type)) await syncAuth(o);
    else if (/^issuing_transaction\.(created|updated)$/.test(ev.type)) await postTransaction(o);
    else if (ev.type === 'issuing_card.updated') await run("UPDATE card_cards SET state = ? WHERE id = ? AND state != 'closed'", stateOf(o), String(o.id));
    else if (/^payment_intent\./.test(ev.type)) await settle(o);
    else if (ev.type === 'charge.dispute.created') await takeBack(o);
    await finishEvent(ev); res.json({ received: true });
  } catch (e) { await failEvent(ev); console.warn('card webhook', ev.type, e.message); res.status(500).send('try again'); }
}
const stateOf = c => (c.status === 'active' ? 'active' : c.status === 'canceled' ? 'closed' : 'locked');

// ---------- the member's side ----------
const acctOf = async id => { const a = await one('SELECT * FROM card_accounts WHERE user_id = ?', id); if (!a) throw bad('Open the test card first.', 409); return a; };
const cardOf = async (id, card) => { const c = await one('SELECT * FROM card_cards WHERE id = ? AND user_id = ?', String(card), id); if (!c) throw bad('Card not found', 404); return c; };
export async function view(user) {
  if (!cardFor(user)) return { on: false, text: OFF };
  const a = await one('SELECT * FROM card_accounts WHERE user_id = ?', user.id); if (!a) return { on: true, open: false };
  await follow(user.id); const b = await balance(user.id);
  const [cards, auths, led, deps] = await Promise.all([all("SELECT id, last4, exp, state FROM card_cards WHERE user_id = ? AND state != 'closed' ORDER BY at", user.id), all("SELECT id, asked, held, state, why, merchant, at FROM card_auths WHERE user_id = ? AND state IN ('pending', 'declined') ORDER BY at DESC LIMIT 20", user.id),
    all('SELECT kind, amount, memo, at FROM card_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 40', user.id), all("SELECT amount, source, state, ready, at FROM card_deposits WHERE user_id = ? AND state != 'arrived' ORDER BY at DESC LIMIT 10", user.id)]);
  return { on: true, open: true, state: a.state, balance: b, daily: a.daily, low: a.low, max: MAX_CARDS, refill: toolFor('brightCash', user), cards, publishable: /^pk_test_\w+$/.test(env('STRIPE_ISSUING_PUBLISHABLE_KEY')) ? env('STRIPE_ISSUING_PUBLISHABLE_KEY') : null,
    waiting: deps, settles: settles(), activity: [...auths.map(x => ({ kind: x.state === 'pending' ? 'held' : 'declined', amount: -(x.state === 'pending' ? x.held : x.asked), text: x.merchant, note: x.state === 'declined' ? SAY[x.why] || 'Declined' : 'Waiting for the shop', at: x.at })), ...led.map(x => ({ kind: x.kind, amount: x.amount, text: x.memo, note: null, at: x.at }))].sort((x, y) => y.at - x.at).slice(0, 40) };
}
// A person who does not exist. Stripe asks for a name and an address even in test mode.
const HOLDER = { type: 'individual', name: 'Test Member', status: 'active', 'individual[first_name]': 'Test', 'individual[last_name]': 'Member', 'individual[dob][day]': '1', 'individual[dob][month]': '1', 'individual[dob][year]': '1990', 'billing[address][line1]': '123 Main Street', 'billing[address][city]': 'San Francisco', 'billing[address][state]': 'CA', 'billing[address][postal_code]': '94111', 'billing[address][country]': 'US' };
async function newCard(userId, a) {
  if ((await one("SELECT COUNT(*) n FROM card_cards WHERE user_id = ? AND state != 'closed'", userId)).n >= MAX_CARDS) throw bad(`You can have up to ${MAX_CARDS} cards. Close one first.`, 409);
  const c = await post('/issuing/cards', { cardholder: a.holder, currency: 'usd', type: 'virtual', status: 'active', 'spending_controls[spending_limits][0][amount]': String(a.daily), 'spending_controls[spending_limits][0][interval]': 'daily' });
  await run('INSERT INTO card_cards (id, user_id, last4, exp, state, at) VALUES (?,?,?,?,?,?)', c.id, userId, String(c.last4 || ''), `${String(c.exp_month).padStart(2, '0')}/${String(c.exp_year).slice(-2)}`, stateOf(c), now());
}
export const cardRouter = (() => { // mounted under /api/debit-card
  const r = express.Router(); r.use(requireUser);
  r.use((req, res, next) => (rateLimit('card:' + req.user.id, 90, 60e3) ? next() : res.status(429).json({ error: 'Too many requests. Try again in a minute.' })));
  r.get('/', async (req, res) => res.json(await view(req.user)));
  r.use((req, res, next) => { if (!cardFor(req.user)) throw bad(OFF, 403); next(); });
  const slow = (req, n = 20) => { if (!rateLimit('cardw:' + req.user.id, n, 3600e3)) throw bad('That is a lot of changes for one hour. Try again later.', 429); };
  const done = async (req, res, what, extra) => { await audit(req.user.id, what, extra || {}, req.ip); res.json(await view(req.user)); };
  r.post('/open', async (req, res) => {
    slow(req); if (req.body?.agree !== true) throw bad('Tick the box first.');
    let a = await one('SELECT * FROM card_accounts WHERE user_id = ?', req.user.id);
    if (!a) {
      const ref = randomToken(12), h = await post('/issuing/cardholders', { ...HOLDER, 'individual[card_issuing][user_terms_acceptance][date]': String(Math.floor(now() / 1000)), 'individual[card_issuing][user_terms_acceptance][ip]': '203.0.113.1', 'metadata[ref]': ref });
      const mine = await run("INSERT OR IGNORE INTO card_accounts (user_id, holder, state, daily, low, at) VALUES (?,?,'active',50000,0,?)", req.user.id, h.id, now()); a = await acctOf(req.user.id);
      if (mine.changes) await newCard(req.user.id, a); // two taps open one account
    }
    await done(req, res, 'card_opened');
  });
  r.post('/cards', async (req, res) => { slow(req); await newCard(req.user.id, await acctOf(req.user.id)); await done(req, res, 'card_added'); });
  r.put('/cards/:id', async (req, res) => {
    slow(req, 60); const c = await cardOf(req.user.id, req.params.id), to = { lock: 'inactive', unlock: 'active', close: 'canceled' }[req.body?.do]; if (!to || c.state === 'closed') throw bad('That can\'t be done with this card.');
    if (to !== 'active') await run('UPDATE card_cards SET state = ? WHERE id = ?', to === 'inactive' ? 'locked' : c.state === 'active' ? 'locked' : c.state, c.id); // our own check declines at once, even when Stripe is slow
    const x = await post('/issuing/cards/' + encodeURIComponent(c.id), { status: to }); await run('UPDATE card_cards SET state = ? WHERE id = ?', stateOf(x), c.id); await done(req, res, 'card_' + req.body.do);
  });
  r.put('/settings', async (req, res) => {
    slow(req, 60); await acctOf(req.user.id); const daily = cents(req.body?.daily, 100, 500000, 'Daily limit'), low = Number(req.body?.low) > 0 ? cents(req.body.low, 100, MAX_BALANCE, 'Low balance') : 0;
    await run('UPDATE card_accounts SET daily = ?, low = ?, warned_at = NULL WHERE user_id = ?', daily, low, req.user.id);
    for (const c of await all("SELECT id FROM card_cards WHERE user_id = ? AND state != 'closed'", req.user.id)) await post('/issuing/cards/' + encodeURIComponent(c.id), { 'spending_controls[spending_limits][0][amount]': String(daily), 'spending_controls[spending_limits][0][interval]': 'daily' });
    await done(req, res, 'card_settings', { daily, low });
  });
  // The number, date and code: this only trades Stripe's one-time value for a short key that Stripe.js in the member's browser uses.
  r.post('/cards/:id/reveal', async (req, res) => {
    slow(req, 60); const c = await cardOf(req.user.id, req.params.id), nonce = String(req.body?.nonce || ''); if (!/^[\w-]{8,200}$/.test(nonce)) throw bad('Try again.');
    const k = await stripe('POST', '/ephemeral_keys', { issuing_card: c.id, nonce }, { version: stripeVersion() }); await audit(req.user.id, 'card_shown', { last4: c.last4 }, req.ip); res.json({ secret: k.secret });
  });
  r.post('/transfer', async (req, res) => {
    slow(req); await acctOf(req.user.id); const c = cents(req.body?.amount, 100, 200000, 'Transfer'); await room(req.user.id, c);
    const d = { id: randomToken(12), amount: c }; await run('INSERT INTO card_deposits (id, user_id, amount, source, state, ready, at) VALUES (?,?,?,?,?,?,?)', d.id, req.user.id, c, 'bank', 'waiting', nyTime().day, now());
    try { await startTransfer(d); } catch (e) { if (!(e.stripe >= 400 && e.stripe < 500)) console.warn('card transfer waits', e.detail || e.message); else { await run("DELETE FROM card_deposits WHERE id = ? AND state = 'waiting'", d.id); throw e; } } // no clear answer: the job tries again with the same key
    await done(req, res, 'card_transfer', { cents: c });
  });
  r.post('/refill/review', async (req, res) => {
    needTool('brightCash', req.user); await acctOf(req.user.id); const c = cents(req.body?.amount, 100, 200000, 'Refill'); await room(req.user.id, c);
    res.json(await reviewSales(req.user, c / 100, { kind: 'cardrefill', title: `Refill the test card with ${usd(c)}`, practiceOnly: true }));
  });
  // A pretend purchase, sent through Stripe's test network: the same check answers it as in a shop.
  r.post('/try', async (req, res) => {
    slow(req, 40); await acctOf(req.user.id); const c = await cardOf(req.user.id, req.body?.card), amount = cents(req.body?.amount, 50, 200000, 'Purchase');
    const a = await post('/test_helpers/issuing/authorizations', { card: c.id, amount: String(amount), currency: 'usd', 'merchant_data[name]': 'Brightolio Test Shop', 'merchant_data[category]': 'grocery_stores_supermarkets' }); await syncAuth(a);
    if (a.approved) { const x = await post(`/test_helpers/issuing/authorizations/${encodeURIComponent(a.id)}/capture`, {}); for (const y of x.transactions || []) if (y && typeof y === 'object') await postTransaction(y); await syncAuth(x); }
    await audit(req.user.id, 'card_test_purchase', { cents: amount, approved: !!a.approved }, req.ip); res.json({ approved: !!a.approved, why: a.approved ? null : SAY[(await one('SELECT why FROM card_auths WHERE id = ?', a.id))?.why] || 'Declined', view: await view(req.user) });
  });
  r.use((e, req, res, next) => { if (e.detail) console.warn('card', e.stripe || '', e.detail); next(e); });
  return r;
})();

// ---------- Admin → Brokerage accounts ----------
export async function cardAdmin({ test = false } = {}) {
  const key = env('STRIPE_ISSUING_TEST_KEY'), on = legalGate('debitCard'), last = siteGet('cardLastCheck', null), next = [], n = async (t, w = '1=1') => Number((await one(`SELECT COUNT(*) n FROM ${t} WHERE ${w}`)).n);
  if (key && !testKey(key)) next.push('The key in STRIPE_ISSUING_TEST_KEY is not a test key, so it is refused. Use one that starts with sk_test_ or rk_test_.');
  if (!key) next.push('In Stripe, switch to test mode, turn on Issuing, and save the test secret key in Keys as STRIPE_ISSUING_TEST_KEY.');
  if (!/^pk_test_/.test(env('STRIPE_ISSUING_PUBLISHABLE_KEY'))) next.push('Save the test publishable key (pk_test_) as STRIPE_ISSUING_PUBLISHABLE_KEY. It shows the card number.');
  if (!env('STRIPE_ISSUING_WEBHOOK_SECRET')) next.push(`In Stripe's test mode, add the webhook ${publicUrl()}/webhooks/stripe-issuing with these events: issuing_authorization.request, .created and .updated, issuing_transaction.created, issuing_card.updated, payment_intent.succeeded, payment_intent.payment_failed and charge.dispute.created. Save its signing secret as STRIPE_ISSUING_WEBHOOK_SECRET.`, 'In Stripe → Issuing → Settings, use that webhook for real-time authorizations, and decline when no answer comes in time.');
  if (cardReady() && !last) next.push('In Stripe\'s test mode, add test money to the Issuing balance. Then open the card page and try a purchase.');
  let result = null;
  if (test) try { const b = await stripe('GET', '/balance'), c = await stripe('GET', '/issuing/cards', { limit: '1' }); const i = b.issuing?.available?.find(x => x.currency === 'usd'); result = { ok: true, text: `The test key works and Issuing is on (${c.data?.length ? 'cards exist' : 'no cards yet'}). Test money in the Issuing balance: ${usd(i?.amount || 0)}.` }; }
  catch (e) { result = { ok: false, text: 'Stripe said: ' + String(e.detail || e.message).slice(0, 200) }; }
  return { title: 'Brightolio debit card (test)', tone: on ? 'warn' : '', state: !cardReady() ? 'Not set up' : on ? 'Members see the test card' : 'Only admins see it', next, test: result, button: cardReady() ? 'Check the test key' : null, page: cardReady() ? '#/accounts/debitcard' : null,
    facts: [['Test accounts', await n('card_accounts')], ['Open cards', await n('card_cards', "state != 'closed'")], ['Purchases checked', await n('card_auths')], ['Last check', last ? `${last.approved ? 'Approved' : 'Declined'} in ${last.ms} ms` : 'None yet'], ['Mode', keyMode(key) === 'test' ? 'Test keys only' : 'No test key']],
    needs: ['Real cards need Stripe\'s approval first. Stripe lists its consumer prepaid and debit program as a private preview: ask Stripe sales for "consumer prepaid Issuing" for Brightolio.', 'Before real cards: a bank partner\'s approval of the program, identity checks done on Stripe\'s side, the cardholder agreement and fee disclosures, error and dispute handling, and a legal review.', 'The clear and glowing card is on hold.'] };
}
