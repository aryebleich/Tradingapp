// /api/alpaca/* - brokerage accounts, trading, portfolio, market data and watchlists.
import express from 'express';
import { overnightInfo, OVERNIGHT_NOTE, overnightGuard } from '../market/overnight.js';
import { isAtsOnly, ATS_ONLY_NOTE } from '../market/market-calendar.js';
import { one, run, now, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';
import * as B from '../alpaca/broker.js';
import * as D from '../alpaca/data.js';
import { buildOrder, buildReplace, sellCheck, freeForSale } from '../alpaca/trading.js';
import { connections, tradingFor, requireTrading, saveCred, oauthEnabled, oauthStartUrl, oauthDisconnect, extraAlpaca, requireTradingFor } from '../alpaca/connections.js';
import { sseHandler, streamEnabled } from '../alpaca/stream.js';
import { syncAlpacaFills, accountSummary, riskDeps } from '../trading/brokers.js';
import { breaker, chaos } from '../core/reliability.js';
import { closesOnly, optionOf } from '../trading/option-worth.js';
import { quoteAt, auditAppend } from '../trading/execution.js';
import { getSetting, setSetting } from '../core/settings.js';
import { encrypt, tryDecrypt } from '../core/crypto.js';
import crypto from 'node:crypto';
import { checkOrder, logOrder, getRisk } from '../trading/risk.js';
import { widensStop } from '../trading/riskpreview.js';
import { isPaid } from '../trading/fees.js';
import { recordCommission } from '../billing/revenue.js';
import { pack } from '../../public/bars-pack.js'; // MB-06
import { applyStatus, adoptAccount, history, kycBus, feedStatus } from '../alpaca/kyc.js';

export const router = express.Router();
router.use(requireUser);
// The Alpaca account a request works on: the primary connection, or an extra one picked with ?acct=alpaca:N.
const T = req => { const a = req.query.acct || req.body?.acct; return a && a !== 'alpaca' ? requireTradingFor(req.user.id, String(a)) : requireTrading(req.user.id); };
const bad = msg => Object.assign(new Error(msg), { status: 400 });
const symParam = s => { const v = String(s || '').trim().toUpperCase(); if (!/^[A-Z0-9.\-]{1,21}(\/[A-Z]{3,4})?$/.test(v)) throw bad('Invalid symbol'); return v; };


// ---------- connection status ----------
router.get('/status', async (req, res) => {
  // An application approved while nobody was looking should unlock trading right away.
  const pending = await one("SELECT status FROM broker_accounts WHERE user_id = ? AND status != 'ACTIVE'", req.user.id);
  if (pending && B.brokerEnabled()) await refreshBrokerAccount(req.user.id).catch(e => console.warn('kyc refresh', e.message));
  const all = await connections(req.user.id), t = await tradingFor(req.user.id);
  const b = await one('SELECT account_id, account_number, status, crypto_status, updated_at FROM broker_accounts WHERE user_id = ?', req.user.id);
  res.json({
    active: t ? { type: t.type, live: t.live } : null,
    available: Object.keys(all),
    broker: { enabled: B.brokerEnabled(), plaid: !!(process.env.PLAID_CLIENT_ID && process.env.PLAID_SECRET), account: b ? { id: b.account_id, number: b.account_number, status: b.status, cryptoStatus: b.crypto_status, step: B.kycStep(b.status), updatedAt: b.updated_at } : null },
    oauth: { enabled: (await import('../alpaca/signup.js')).connectOpenFor(req.user), connected: !!all.oauth, live: !!all.oauth?.live, last4: all.oauth?.last4 || null, at: all.oauth?.at || null },
    signup: { web: (await import('../alpaca/signup.js')).settings().web, url: (await import('../alpaca/signup.js')).ALPACA_SIGNUP_URL },
    keys: { connected: !!all.keys, live: !!all.keys?.live },
    data: D.dataEnabled(), stream: streamEnabled(),
  });
});
router.post('/connection', async (req, res) => {
  const all = await connections(req.user.id);
  if (!all[req.body.type]) throw bad('That connection is not set up');
  await run('UPDATE users SET alpaca_conn = ? WHERE id = ?', req.body.type, req.user.id);
  res.json({ ok: true });
});
router.get('/oauth/start', async (req, res) => {
  if (!oauthEnabled()) throw Object.assign(new Error('Alpaca OAuth is not configured (ALPACA_OAUTH_CLIENT_ID / SECRET)'), { status: 503 });
  if (!(await import('../alpaca/signup.js')).connectOpenFor(req.user)) throw Object.assign(new Error('Linking an Alpaca account is not open yet.'), { status: 503 });
  if (!rateLimit('alpaca-connect:' + req.user.id, 10, 15 * 60e3)) throw Object.assign(new Error('Too many tries. Please wait a few minutes.'), { status: 429 });
  res.set('Cache-Control', 'no-store').json({ url: await oauthStartUrl(req.user.id) });
});
router.delete('/oauth', async (req, res) => {
  if (await oauthDisconnect(req.user.id)) await audit(req.user.id, 'alpaca_oauth_disconnected', null, req.ip);
  res.json({ ok: true });
});

// ---------- brokerage account (Broker API) ----------
export async function refreshBrokerAccount(userId) {
  const b = await one('SELECT * FROM broker_accounts WHERE user_id = ?', userId);
  if (!b) return null;
  const a = await B.getAccount(b.account_id);
  await applyStatus(b.account_id, { to: a.status, source: 'poll', accountNumber: a.account_number, cryptoStatus: a.crypto_status });
  return { previous: b.status, account: a };
}

// Opens the account at Alpaca (POST /v1/accounts) and links the returned account id to the user.
// The request is built and sent here on the server; Broker API keys never reach the browser.
router.post('/broker/accounts', async (req, res) => {
  if (!rateLimit('acct-open:' + req.user.id, 5, 3600e3)) throw Object.assign(new Error('Too many attempts, try again later'), { status: 429 });
  if (await one('SELECT 1 FROM broker_accounts WHERE user_id = ?', req.user.id)) throw bad('You already have a brokerage account');
  const body = B.buildAccountRequest(req.body || {}, req.ip);
  const a = await B.createAccount(body);
  await run('INSERT INTO broker_accounts (user_id, account_id, account_number, status, crypto_status, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
    req.user.id, a.id, a.account_number, a.status, a.crypto_status ?? null, now(), now());
  await applyStatus(a.id, { to: a.status, source: 'created' });
  await adoptAccount(a.id);
  await run("UPDATE users SET alpaca_conn = 'broker' WHERE id = ?", req.user.id);
  await audit(req.user.id, 'broker_account_created', { account: a.account_number, status: a.status, documents: body.documents?.length || 0 }, req.ip);
  res.json({ id: a.id, accountNumber: a.account_number, status: a.status, step: B.kycStep(a.status), info: B.statusInfo(a.status) });
});
router.get('/broker/account', async (req, res) => {
  const r = await refreshBrokerAccount(req.user.id);
  if (!r) return res.json(null);
  const a = r.account;
  // Only what the UI needs; the SSN is never sent back to the browser.
  res.json({
    id: a.id, accountNumber: a.account_number, status: a.status, cryptoStatus: a.crypto_status, step: B.kycStep(a.status), info: B.statusInfo(a.status), createdAt: a.created_at,
    kyc: a.kyc_results ? { reject: a.kyc_results.reject, accept: a.kyc_results.accept, indeterminate: a.kyc_results.indeterminate, summary: a.kyc_results.summary } : null,
    contact: a.contact, name: a.identity ? `${a.identity.given_name} ${a.identity.family_name}` : null,
    enabledAssets: a.enabled_assets, agreements: (a.agreements || []).map(g => g.agreement),
    history: await history(req.user.id), live: feedStatus().connected,
  });
});
// Status history for the dashboard timeline.
router.get('/broker/events', async (req, res) => res.json({ events: await history(req.user.id), feed: feedStatus() }));
// Live status for this user's open tabs: changes from the Alpaca feed are relayed here as they arrive.
const kycClients = new Map();
router.get('/broker/events/stream', async (req, res) => {
  const uid = req.user.id;
  if ((kycClients.get(uid) || 0) >= 5) return res.status(429).json({ error: 'Too many status streams open; close some tabs.' });
  kycClients.set(uid, (kycClients.get(uid) || 0) + 1);
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  const b = await one('SELECT status FROM broker_accounts WHERE user_id = ?', uid);
  res.write(`event: hello\ndata: ${JSON.stringify({ status: b?.status || null, live: feedStatus().connected })}\n\n`);
  const on = e => { if (e.userId === uid) res.write(`event: status\ndata: ${JSON.stringify({ status: e.status, previous: e.previous, title: e.title, detail: e.detail, tone: e.tone, action: e.action, reason: e.reason, at: e.at })}\n\n`); };
  kycBus.on('status', on);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  res.on('close', () => { clearInterval(ping); kycBus.off('status', on); kycClients.set(uid, kycClients.get(uid) - 1); });
});
// Extra identity documents, e.g. when Alpaca marks the application ACTION_REQUIRED.
router.post('/broker/documents', async (req, res) => {
  if (!rateLimit('acct-docs:' + req.user.id, 10, 3600e3)) throw Object.assign(new Error('Too many uploads, try again later'), { status: 429 });
  const b = await one('SELECT account_id FROM broker_accounts WHERE user_id = ?', req.user.id);
  if (!b) throw bad('Open a brokerage account first');
  const docs = B.buildDocuments(req.body?.documents);
  if (!docs.length) throw bad('Choose a file to upload');
  await B.uploadDocuments(b.account_id, docs);
  await audit(req.user.id, 'broker_documents_uploaded', { count: docs.length, kinds: docs.map(d => d.document_sub_type) }, req.ip);
  const r = await refreshBrokerAccount(req.user.id);
  res.json({ ok: true, status: r.account.status, info: B.statusInfo(r.account.status) });
});
router.patch('/broker/account', async (req, res) => {
  const b = await one('SELECT account_id FROM broker_accounts WHERE user_id = ?', req.user.id);
  if (!b) throw bad('No brokerage account');
  const f = req.body || {}, contact = {};
  if (f.email) contact.email_address = String(f.email);
  if (f.phone) contact.phone_number = String(f.phone);
  if (f.street) contact.street_address = [String(f.street)];
  for (const [k, v] of [['unit', 'unit'], ['city', 'city'], ['state', 'state'], ['postalCode', 'postal_code']]) if (f[k]) contact[v] = String(f[k]);
  if (!Object.keys(contact).length) throw bad('Nothing to update');
  await B.updateAccount(b.account_id, { contact });
  await audit(req.user.id, 'broker_account_updated', { fields: Object.keys(contact) }, req.ip);
  res.json({ ok: true });
});

const brokerId = async req => {
  const b = await one('SELECT account_id FROM broker_accounts WHERE user_id = ?', req.user.id);
  if (!b) throw bad('Open a brokerage account first');
  return b.account_id;
};
router.get('/broker/ach', async (req, res) => res.json(await B.listAch(await brokerId(req))));
router.post('/broker/ach', async (req, res) => {
  const f = req.body || {};
  if (!/^\d{9}$/.test(String(f.routingNumber || ''))) throw bad('Routing number must have 9 digits');
  if (!/^\d{4,17}$/.test(String(f.accountNumber || ''))) throw bad('Enter a valid bank account number');
  const r = await B.createAch(await brokerId(req), {
    account_owner_name: String(f.ownerName || '').trim() || req.user.email, bank_account_type: f.accountType === 'SAVINGS' ? 'SAVINGS' : 'CHECKING',
    bank_account_number: String(f.accountNumber), bank_routing_number: String(f.routingNumber), nickname: f.nickname || undefined,
  }).catch(e => { throw B.bankError(e, 'bank'); });
  await audit(req.user.id, 'ach_linked', { last4: String(f.accountNumber).slice(-4) }, req.ip);
  res.json(r);
});
// ACH-02: link a bank through Plaid instead of typing numbers. Plaid Link (in the browser) gives a public token;
// the server swaps it for an access token, asks Plaid for an Alpaca processor token for the chosen account,
// and hands only that to Alpaca. The Plaid access token is not kept: the link lives at Alpaca.
router.post('/broker/ach/plaid-token', async (req, res) => {
  const { plaid, plaidEnabled } = await import('../wealth/roundup.js');
  if (!plaidEnabled()) throw Object.assign(new Error('Linking through Plaid is not set up on this server yet (PLAID_CLIENT_ID / PLAID_SECRET). Enter the bank numbers instead.'), { status: 503 });
  await brokerId(req);
  if (!rateLimit('achplaid:' + req.user.id, 10, 60 * 60e3)) throw Object.assign(new Error('Too many tries; wait a while.'), { status: 429 });
  const d = await plaid('/link/token/create', { user: { client_user_id: String(req.user.id) }, client_name: 'Brightolio', products: ['auth'], country_codes: ['US'], language: 'en' });
  res.json({ linkToken: d.link_token });
});
router.post('/broker/ach/plaid', async (req, res) => {
  const { plaid, plaidEnabled } = await import('../wealth/roundup.js');
  if (!plaidEnabled()) throw Object.assign(new Error('Linking through Plaid is not set up on this server yet.'), { status: 503 });
  const id = await brokerId(req), pt = String(req.body?.publicToken || ''), acc = String(req.body?.accountId || '');
  if (!/^[A-Za-z0-9-]{10,200}$/.test(pt) || !/^[A-Za-z0-9_-]{4,100}$/.test(acc)) throw bad('Pick a bank account in the Plaid window');
  const { access_token } = await plaid('/item/public_token/exchange', { public_token: pt });
  let r;
  try {
    const processor = (await plaid('/processor/token/create', { access_token, account_id: acc, processor: 'alpaca' })).processor_token;
    r = await B.createAch(id, { processor_token: processor }).catch(e => { throw B.bankError(e, 'bank'); });
  } catch (e) { await plaid('/item/remove', { access_token }).catch(() => {}); throw e; }
  // Alpaca keeps using the processor token, so the Plaid item stays; its access token is kept encrypted so that
  // removing the bank here also removes it at Plaid.
  if (r?.id) { const links = (await getSetting(req.user.id, 'achPlaid')) || {}; links[r.id] = encrypt({ token: access_token }); await setSetting(req.user.id, 'achPlaid', links); }
  await audit(req.user.id, 'ach_linked', { via: 'plaid', status: r?.status }, req.ip);
  res.json(r);
});
router.delete('/broker/ach/:id', async (req, res) => {
  await B.deleteAch(await brokerId(req), req.params.id);
  const links = (await getSetting(req.user.id, 'achPlaid')) || {}, saved = links[req.params.id];
  if (saved) {
    const { plaid, plaidEnabled } = await import('../wealth/roundup.js'), token = tryDecrypt(saved, 'bank link')?.token;
    if (token && plaidEnabled()) await plaid('/item/remove', { access_token: token }).catch(() => {});
    delete links[req.params.id]; await setSetting(req.user.id, 'achPlaid', links);
  }
  res.json({ ok: true });
});
router.get('/broker/transfers', async (req, res) => res.json(await B.listTransfers(await brokerId(req), { limit: 50 })));
router.post('/broker/transfers', async (req, res) => {
  const amount = +req.body.amount, direction = req.body.direction === 'OUTGOING' ? 'OUTGOING' : 'INCOMING';
  if (!(amount >= 1 && amount <= 50000)) throw bad('Transfers are $1 - $50,000');
  if (!req.body.relationshipId) throw bad('Pick a linked bank account');
  if (direction === 'OUTGOING' && (await getSetting(req.user.id, 'lock'))?.on) throw bad('Your account is locked: withdrawals are frozen. Unlock it under Security.', 423);
  const r = await B.createTransfer(await brokerId(req), { transfer_type: 'ach', relationship_id: String(req.body.relationshipId), amount: amount.toFixed(2), direction, timing: 'immediate' }, req.body.idempotencyKey)
    .catch(e => { throw B.bankError(e, 'transfer'); });
  await audit(req.user.id, 'transfer', { amount, direction, status: r?.status }, req.ip);
  res.json(r);
});
router.delete('/broker/transfers/:id', async (req, res) => { await B.cancelTransfer(await brokerId(req), req.params.id); res.json({ ok: true }); });

// ---------- account, configuration, portfolio ----------
router.get('/account', async (req, res) => {
  const t = await T(req), a = await t.account();
  const n = k => (a[k] == null ? null : +a[k]);
  res.json({
    connection: { type: t.type, live: t.live }, id: a.id, accountNumber: a.account_number, status: a.status, currency: a.currency,
    equity: n('equity'), lastEquity: n('last_equity'), cash: n('cash'), buyingPower: n('buying_power'), regtBuyingPower: n('regt_buying_power'),
    daytradingBuyingPower: n('daytrading_buying_power'), nonMarginableBuyingPower: n('non_marginable_buying_power'), optionsBuyingPower: n('options_buying_power'),
    longMarketValue: n('long_market_value'), shortMarketValue: n('short_market_value'), initialMargin: n('initial_margin'), maintenanceMargin: n('maintenance_margin'),
    multiplier: n('multiplier'), sma: n('sma'), daytradeCount: n('daytrade_count'), patternDayTrader: !!a.pattern_day_trader, tradingBlocked: !!a.trading_blocked,
    shortingEnabled: !!a.shorting_enabled, cryptoStatus: a.crypto_status, optionsLevel: a.options_trading_level ?? a.options_approved_level ?? null,
  });
});
router.get('/account/config', async (req, res) => res.json(await (await T(req)).configurations()));
router.patch('/account/config', async (req, res) => {
  const allowed = { dtbp_check: ['both', 'entry', 'exit'], trade_confirm_email: ['all', 'none'], max_margin_multiplier: ['1', '2', '4'] };
  const body = {};
  for (const [k, vals] of Object.entries(allowed)) if (req.body[k] !== undefined) { if (!vals.includes(String(req.body[k]))) throw bad(`Bad value for ${k}`); body[k] = String(req.body[k]); }
  for (const k of ['suspend_trade', 'no_shorting', 'fractional_trading']) if (req.body[k] !== undefined) body[k] = !!req.body[k];
  if (req.body.max_options_trading_level !== undefined) body.max_options_trading_level = Math.max(0, Math.min(3, Math.trunc(+req.body.max_options_trading_level)));
  const r = await (await T(req)).updateConfigurations(body);
  await audit(req.user.id, 'account_config', body, req.ip);
  res.json(r);
});
router.get('/portfolio/history', async (req, res) => {
  const period = ['1D', '1W', '1M', '3M', '6M', '1A', 'all'].includes(req.query.period) ? req.query.period : '1M';
  const timeframe = { '1D': '5Min', '1W': '1H', '1M': '1D', '3M': '1D', '6M': '1D', '1A': '1D', all: '1D' }[period];
  const h = await (await T(req)).portfolioHistory({ period: period === 'all' ? undefined : period, timeframe, extended_hours: period === '1D' ? true : undefined });
  const points = (h.timestamp || []).map((t, i) => ({ t: t * 1000, equity: h.equity[i], pl: h.profit_loss?.[i], plPct: h.profit_loss_pct?.[i] })).filter(p => p.equity != null);
  res.json({ period, baseValue: h.base_value, points });
});

// ---------- orders ----------
router.get('/orders', async (req, res) => {
  const status = ['open', 'closed', 'all'].includes(req.query.status) ? req.query.status : 'all';
  res.json(await (await T(req)).orders({ status, limit: Math.min(+req.query.limit || 100, 500), symbols: req.query.symbols || undefined }));
});
router.get('/orders/:id', async (req, res) => res.json(await (await T(req)).order(req.params.id)));
// Sends one order to an Alpaca account with every check the app applies (sell check, risk rules,
// the hash-chained execution log). Used by the Trade page and by the AI assistant's paper orders.
export async function placeAlpacaOrder(user, t, input, { ip, source = 'web' } = {}) {
  if (!rateLimit('order:' + user.id, 60, 60e3)) throw Object.assign(new Error('Too many orders in a minute'), { status: 429 });
  const body = buildOrder(input || {});
  await overnightGuard(body, s => t.asset(s)); // overnight: only overnight-tradable, not halted
  await sellCheck(t, body, { allowShort: input?.allow_short === true || input?.allow_short === 'true' });
  const chk = await checkOrder(user.id, 'alpaca', { symbol: body.symbol || '', side: body.side || 'buy', qty: +body.qty || 0, notional: +body.notional || 0, limitPrice: +body.limit_price || 0, order_class: body.order_class, legs: body.legs, ...(['bracket', 'oto'].includes(body.order_class) ? { stopLoss: +body.stop_loss?.stop_price || 0, takeProfit: +body.take_profit?.limit_price || 0 } : {}) }, source, riskDeps(user.id));
  if (chk?.resize && !body.order_class) { if (chk.resize.notional && body.notional) body.notional = chk.resize.notional.toFixed(2); else if (chk.resize.qty && body.qty) body.qty = String(chk.resize.qty); }
  const ref = crypto.randomUUID(), quote = body.symbol ? await quoteAt(body.symbol, null) : null;
  if (body.symbol) await (await import('../trading/protect.js')).protectOrder(user.id, 'alpaca', { symbol: body.symbol, side: body.side, type: body.type, limit: body.limit_price, confirmed: input?.confirmPrice === true }, source, quote); // X-07
  await auditAppend(user.id, 'order', { event: 'sent', orderRef: ref, venue: 'alpaca', symbol: body.symbol || 'mleg', legs: body.legs || null, side: body.side || null, qty: body.qty || null, notional: body.notional || null, type: body.type, limitPrice: body.limit_price || null, stopPrice: body.stop_price || null, source, quote, at: Date.now() });
  let o;
  try { o = await breaker('alpaca').run(async () => { await chaos(); return t.placeOrder(body); }); }
  catch (e) { await auditAppend(user.id, 'order', { event: 'rejected', orderRef: ref, venue: 'alpaca', symbol: body.symbol || 'mleg', reason: String(e.message).slice(0, 200), at: Date.now() }); throw e; }
  await auditAppend(user.id, 'order', { event: 'accepted', orderRef: ref, brokerOrderId: String(o.id), venue: 'alpaca', symbol: o.symbol || 'mleg', side: o.side, status: o.status, at: Date.now() });
  if (t.type === 'broker') await recordCommission(user.id, o, quote?.ask || quote?.price).catch(() => {});
  await logOrder(user.id, 'alpaca', { symbol: body.symbol || 'mleg', side: body.side || (closesOnly(body) ? 'sell' : 'buy'),
    value: chk?.value || +body.notional || (optionOf(body.symbol) || body.legs ? 0 : (+body.qty || 0) * (+body.limit_price || quote?.ask || quote?.price || 0)) }, source); // RISK-03: orders by shares count toward the daily limits too
  await audit(user.id, 'alpaca_order', { id: o.id, symbol: o.symbol || 'mleg', side: o.side, type: o.type, class: o.order_class, live: t.live, source }, ip);
  if (chk?.notes?.length) o.notes = chk.notes;
  if (body.extended_hours && isAtsOnly()) o.notes = [...(o.notes || []), ATS_ONLY_NOTE]; // 8-9 PM ET: thinnest liquidity
  setTimeout(() => syncAlpacaFills(user.id).catch(() => {}), 4000);
  return o;
}
router.post('/orders', async (req, res) => res.json(await placeAlpacaOrder(req.user, await T(req), req.body || {}, { ip: req.ip })));
router.patch('/orders/:id', async (req, res) => {
  const t = await T(req);
  const change = buildReplace(req.body || {});
  // Locked stops (RISK-01): the member asked that a protective stop never moves away from the price.
  if ((change.stop_price || change.trail) && (await getRisk(req.user.id)).lockStops) {
    const cur = await t.order(req.params.id), held = +(await t.position(cur.symbol).then(p => p.qty, e => { if (e.status === 404) return 0; throw e; })) || 0;
    const why = widensStop(cur, change, held);
    if (why) throw Object.assign(new Error(why), { status: 409, risk: true });
  }
  if (change.limit_price) { const cur = await t.order(req.params.id); if (cur?.symbol) await (await import('../trading/protect.js')).protectOrder(req.user.id, 'alpaca', { symbol: cur.symbol, side: cur.side, type: cur.type, limit: change.limit_price, confirmed: req.body?.confirmPrice === true }, 'web', await quoteAt(cur.symbol, null)); } // X-07
  const o = await t.replaceOrder(req.params.id, change);
  await audit(req.user.id, 'alpaca_order_replaced', { id: req.params.id, newId: o.id }, req.ip);
  res.json(o);
});
router.delete('/orders/:id', async (req, res) => { await (await T(req)).cancelOrder(req.params.id); res.json({ ok: true }); });
router.delete('/orders', async (req, res) => {
  const r = await (await T(req)).cancelAllOrders();
  await audit(req.user.id, 'alpaca_cancel_all', { count: Array.isArray(r) ? r.length : null }, req.ip);
  res.json(r || []);
});

// ---------- positions ----------
router.get('/positions', async (req, res) => {
  const ps = await (await T(req)).positions();
  res.json(ps.map(p => ({
    symbol: p.symbol, assetClass: p.asset_class, side: p.side, qty: +p.qty, qtyAvailable: +(p.qty_available ?? p.qty), avgEntry: +p.avg_entry_price, price: +p.current_price,
    marketValue: +p.market_value, costBasis: +p.cost_basis, unrealizedPl: +p.unrealized_pl, unrealizedPlPct: +p.unrealized_plpc * 100,
    todayPl: +p.unrealized_intraday_pl, todayPlPct: +p.unrealized_intraday_plpc * 100, changeToday: +p.change_today * 100,
  // Today's biggest gain first, down to today's biggest loss.
  })).sort((a, b) => (b.todayPl || 0) - (a.todayPl || 0)));
});
router.delete('/positions/:symbol', async (req, res) => {
  const t = await T(req);
  const q = {};
  if (req.query.qty) { if (!(+req.query.qty > 0)) throw bad('Quantity must be positive'); q.qty = String(+req.query.qty); }
  else if (req.query.percentage) { const p = +req.query.percentage; if (!(p > 0 && p <= 100)) throw bad('Percentage must be 1-100'); q.percentage = String(p); }
  const sym = symParam(req.params.symbol).replace('/', '');
  // Closing the whole position: open sell orders for it (a stop-loss) are canceled first, or Alpaca
  // refuses with "insufficient qty available".
  if (!q.qty && (!q.percentage || +q.percentage === 100)) {
    const p = await t.position(sym).catch(() => null), have = p ? +p.qty : 0, avail = p ? +(p.qty_available ?? p.qty) : 0;
    if (have > 0 && avail < have - 1e-9) await freeForSale(t, sym, have, avail);
  }
  const o = await t.closePosition(sym, q);
  await audit(req.user.id, 'position_closed', { symbol: req.params.symbol, ...q }, req.ip);
  res.json(o);
});
router.delete('/positions', async (req, res) => {
  const t = await T(req);
  const r = await t.closeAllPositions(true);
  await audit(req.user.id, 'positions_closed_all', null, req.ip);
  res.json(r || []);
});
router.post('/positions/:symbol/exercise', async (req, res) => { res.json(await (await T(req)).exerciseOption(symParam(req.params.symbol)) || { ok: true }); });

// ---------- watchlists ----------
router.get('/watchlists', async (req, res) => res.json(await (await T(req)).watchlists()));
router.get('/watchlists/:id', async (req, res) => res.json(await (await T(req)).watchlist(req.params.id)));
router.post('/watchlists', async (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 64);
  if (!name) throw bad('Name the watchlist');
  res.json(await (await T(req)).createWatchlist(name, (req.body.symbols || []).map(symParam)));
});
router.put('/watchlists/:id', async (req, res) => {
  const body = {};
  if (req.body.name) body.name = String(req.body.name).trim().slice(0, 64);
  if (Array.isArray(req.body.symbols)) body.symbols = req.body.symbols.map(symParam);
  res.json(await (await T(req)).updateWatchlist(req.params.id, body));
});
router.delete('/watchlists/:id', async (req, res) => { await (await T(req)).deleteWatchlist(req.params.id); res.json({ ok: true }); });
router.post('/watchlists/:id/assets', async (req, res) => res.json(await (await T(req)).addToWatchlist(req.params.id, symParam(req.body.symbol))));
router.delete('/watchlists/:id/assets/:symbol', async (req, res) => res.json(await (await T(req)).removeFromWatchlist(req.params.id, symParam(req.params.symbol))));

// ---------- market info (clock, calendar, assets, corporate actions) ----------
router.get('/clock', async (req, res) => res.json(await (await T(req)).clock()));
router.get('/calendar', async (req, res) => {
  const start = req.query.start || new Date().toISOString().slice(0, 10), end = req.query.end || new Date(Date.now() + 30 * 86400e3).toISOString().slice(0, 10);
  res.json(await (await T(req)).calendar({ start, end }));
});
router.get('/assets/search', async (req, res) => {
  const q = String(req.query.q || '').trim().toUpperCase();
  if (q.length < 1) return res.json([]);
  const cls = req.query.class === 'crypto' ? 'crypto' : 'us_equity';
  const t = await T(req);
  // The asset list is large; cache it per class for an hour.
  const key = t.type + cls;
  if (!assetCache[key] || now() - assetCache[key].at > 3600e3) assetCache[key] = { at: now(), list: await t.assets({ status: 'active', asset_class: cls }) };
  const list = assetCache[key].list;
  const hits = list.filter(a => a.symbol.startsWith(q)).concat(list.filter(a => !a.symbol.startsWith(q) && a.name?.toUpperCase().includes(q))).slice(0, 15);
  res.json(hits.map(a => ({ symbol: a.symbol, name: a.name, exchange: a.exchange, class: a.class, tradable: a.tradable, fractionable: a.fractionable, shortable: a.shortable })));
});
const assetCache = {};
// Does this stock trade in the broker's overnight session (TREND-04)? From the broker's asset
// record, cached for an hour per account type and symbol; unknown when the broker doesn't say.
const ovnCache = new Map();
router.get('/assets/:symbol/overnight', async (req, res) => {
  await dataLimit(req);
  const sym = symParam(req.params.symbol);
  if (sym.includes('/')) return res.json({ ...overnightInfo(null, sym), source: 'not-a-stock', note: OVERNIGHT_NOTE });
  const t = await T(req), key = t.type + ':' + sym, hit = ovnCache.get(key);
  if (hit && now() - hit.at < 3600e3) return res.json(hit.v);
  const asset = await t.asset(sym).catch(() => null);
  const v = { ...overnightInfo(asset, sym), note: OVERNIGHT_NOTE };
  if (ovnCache.size > 5000) ovnCache.clear();
  ovnCache.set(key, { at: now(), v });
  res.json(v);
});
router.get('/announcements', async (req, res) => {
  const since = req.query.since || new Date(Date.now() - 30 * 86400e3).toISOString().slice(0, 10), until = req.query.until || new Date(Date.now() + 60 * 86400e3).toISOString().slice(0, 10);
  const types = String(req.query.types || 'dividend,merger,spinoff,split').split(',').filter(x => ['dividend', 'merger', 'spinoff', 'split'].includes(x));
  res.json(await (await T(req)).announcements({ ca_types: types, since, until, symbol: req.query.symbol ? symParam(req.query.symbol) : undefined }));
});

// ---------- market data ----------
// DATA-01: with the dataLicensing gate on and a licensed feed in use, the attestation comes first and the use is counted.
const dataLimit = async req => {
  if (!rateLimit('data:' + req.user.id, 240, 60e3)) throw Object.assign(new Error('Too many market data requests'), { status: 429 });
  await (await import('../market/datalicense.js')).checkData(req.user);
};
router.get('/data/bars', async (req, res) => { await dataLimit(req); const d = await D.barsKept(req.query.symbols, { timeframe: req.query.timeframe, start: req.query.start, end: req.query.end, limit: req.query.limit }); res.json(req.query.compact === '1' ? Object.fromEntries(Object.entries(d).map(([s, rows]) => [s, pack(rows)])) : d); }); // compact: MB-06, the web charts
router.get('/data/orderbook', async (req, res) => {
  await dataLimit(req);
  const sym = symParam(req.query.symbol);
  if (!sym.includes('/')) return res.json({ symbol: sym, depth: false, quote: (await D.latest(sym))[sym]?.quote || null });
  // No book for this pair right now (unknown pair, or the data source is down): an empty book, not an error,
  // so the price ladder (public/pages/ladder.js) simply shows rows around the last price.
  const book = await D.orderbook(sym).catch(() => null);
  res.json(book ? { depth: true, ...book } : { symbol: sym, depth: false, bids: [], asks: [] });
});
// Time and sales (TAPE-01, public/pages/tape.js): the latest trades, newest first. No data right now: an empty tape.
router.get('/data/tape', async (req, res) => {
  await dataLimit(req);
  const sym = symParam(req.query.symbol);
  res.json(await D.tape(sym, { limit: req.query.limit }).catch(e => ({ symbol: sym, trades: [], error: e.status === 503 ? e.message : 'The trades could not be loaded right now.' })));
});
router.get('/data/fixed-income', async (req, res) => { await dataLimit(req); res.json(await D.fixedIncome(req.query.isins)); });
router.get('/data/crypto-venues', async (req, res) => { await dataLimit(req); res.json(await D.cryptoQuotes(req.query.symbols)); });
router.get('/data/latest', async (req, res) => { await dataLimit(req); res.json(await D.latest(req.query.symbols)); });
router.get('/data/snapshots', async (req, res) => { await dataLimit(req); res.json(await D.snapshots(req.query.symbols)); });
router.get('/data/most-actives', async (req, res) => { await dataLimit(req); res.json(await D.mostActives(req.query.by, req.query.top)); });
router.get('/data/movers', async (req, res) => { await dataLimit(req); res.json(await D.movers(req.query.market, req.query.top)); });
router.get('/data/news', async (req, res) => { await dataLimit(req); res.json(await D.news({ symbols: req.query.symbols, limit: req.query.limit })); });
router.get('/data/options/:underlying', async (req, res) => {
  await dataLimit(req);
  res.json(await D.optionChain(symParam(req.params.underlying), { expiration: req.query.expiration, type: ['call', 'put'].includes(req.query.type) ? req.query.type : undefined, strikeMin: req.query.strikeMin, strikeMax: req.query.strikeMax }));
});
router.get('/data/corporate-actions', async (req, res) => { await dataLimit(req); res.json(await D.corporateActions({ symbols: req.query.symbols, start: req.query.start, end: req.query.end })); });
router.get('/stream', sseHandler);

// Lets users keep their own API keys as before (stored encrypted).
// ---------- several Alpaca accounts (main + sub accounts) ----------
// Each extra account has its own API keys (paper or live). The primary connection stays "alpaca".
router.get('/accounts', async (req, res) => res.json((await extraAlpaca(req.user.id)).map(({ k, s, ...x }) => ({ ...x, keyId: k.slice(0, 4) + '…' + k.slice(-3) }))));
router.post('/accounts', async (req, res) => {
  const { keyId, secret, live, label, role } = req.body || {};
  if (!keyId || !secret) throw bad('Key id and secret are required');
  const list = await extraAlpaca(req.user.id);
  if (list.length >= 20) throw bad('Up to 20 extra Alpaca accounts');
  // Live trading is on every plan; the free plan links one extra live account, paid plans up to 20.
  if (live && !isPaid(req.user) && list.some(x => x.live)) throw Object.assign(new Error('More than one extra live Alpaca account is part of Pro'), { status: 402, upgrade: true, feature: 'Several live Alpaca accounts' });
  const c = { type: 'keys', k: String(keyId).trim(), s: String(secret).trim(), live: !!live };
  if (list.some(x => x.k === c.k)) throw bad('These keys are already connected');
  const { Trading } = await import('../alpaca/trading.js');
  const a = await new Trading(c).account(); // verifies the keys
  // The same Alpaca account must not be connected twice (it would be counted twice).
  const { loadAccounts } = await import('../trading/consolidate.js');
  const same = (await loadAccounts(req.user.id)).find(x => x.number && x.number === a.account_number && !!x.live === c.live);
  if (same) throw bad(`This is the same Alpaca account as "${same.label}" (account …${String(a.account_number).slice(-4)}); it is already connected`);
  const used = new Set(list.map(x => +x.id.split(':')[1])); let n = 2; while (used.has(n)) n++;
  const id = 'alpaca:' + n;
  await saveCred(req.user.id, id, { ...c, label: String(label || (role === 'main' ? 'Master account' : role === 'sub' ? 'Sub account ' + (n - 1) : 'Account ' + n)).slice(0, 40), role: ['main', 'sub'].includes(role) ? role : 'separate' });
  await audit(req.user.id, 'alpaca_account_added', { id, live: c.live, role }, req.ip);
  res.json({ id, accountNumber: a.account_number, equity: +a.equity });
});
router.delete('/accounts/:id', async (req, res) => {
  const id = String(req.params.id);
  if (!/^alpaca:\d{1,3}$/.test(id)) throw bad('Unknown account');
  await run('DELETE FROM credentials WHERE user_id = ? AND provider = ?', req.user.id, id);
  await audit(req.user.id, 'alpaca_account_removed', { id }, req.ip);
  res.json({ ok: true });
});
// Every account side by side, with totals for the live ones (and separately for paper/test ones).
router.get('/accounts/summary', async (req, res) => {
  const { loadAccounts, totals, WHY } = await import('../trading/consolidate.js');
  const list = await loadAccounts(req.user.id);
  const paper = await accountSummary(req.user.id, 'paper').catch(e => ({ error: e.message, positions: [] }));
  const row = x => ({ id: x.id, label: x.label, role: x.role, live: x.live, number: x.number ? '…' + String(x.number).slice(-4) : null, counted: x.counted, why: x.why ? WHY[x.why] : null, error: x.error,
    equity: x.equity != null ? +(+x.equity).toFixed(2) : null, cash: x.cash != null ? +(+x.cash).toFixed(2) : null, buyingPower: x.buyingPower ?? null,
    dayPl: x.lastEquity ? +(x.equity - x.lastEquity).toFixed(2) : null, dayPlPct: x.lastEquity ? +((x.equity - x.lastEquity) / x.lastEquity * 100).toFixed(2) : null,
    positions: (x.positions || []).length, unrealized: +(x.positions || []).reduce((s, p) => s + (p.pnl || 0), 0).toFixed(2) });
  const rows = [{ id: 'paper', label: 'Paper account (simulated)', role: 'paper', live: false, counted: false, ...(paper.error ? { error: paper.error } : { equity: +paper.equity.toFixed(2), cash: +paper.cash.toFixed(2), positions: paper.positions.length, unrealized: +paper.positions.reduce((s, p) => s + (p.pnl || 0), 0).toFixed(2), dayPl: null }) }, ...list.map(row)];
  // Totals count each account once: no duplicates and never a master together with its sub accounts.
  const t = rs => { const x = totals(rs); return { count: rs.length, equity: x.equity, cash: x.cash, dayPl: x.dayPl, unrealized: x.unrealized, positions: x.positions.length }; };
  res.json({ accounts: rows, live: t(list.filter(x => x.counted && x.live)), test: t(list.filter(x => x.counted && !x.live)), left: list.filter(x => !x.counted && !x.error).length });
});

router.post('/keys', async (req, res) => {
  const { keyId, secret, live } = req.body || {};
  if (!keyId || !secret) throw bad('Key id and secret are required');
  const c = { type: 'keys', k: String(keyId).trim(), s: String(secret).trim(), live: !!live };
  const { Trading } = await import('../alpaca/trading.js');
  const a = await new Trading(c).account(); // verifies the keys
  await saveCred(req.user.id, 'alpaca', { k: c.k, s: c.s, live: c.live });
  await run("UPDATE users SET alpaca_conn = 'keys' WHERE id = ?", req.user.id);
  await audit(req.user.id, 'alpaca_connected', { live: c.live }, req.ip);
  res.json({ ok: true, equity: +a.equity });
});
