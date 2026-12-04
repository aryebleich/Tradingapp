// Brightolio devices (DEV-CYD part 4): the small touch-screen terminal (device/esp32-cyd) talks to these routes.
// Paper only. Each device has its own token, shown once when the member registers it and stored only as a SHA-256
// hash; the member can revoke it at any time. Every route needs the token and is rate-limited per device, and
// every trade goes through placeOrder on the practice account, which runs src/risk.js checkOrder like any order.
import crypto from 'node:crypto';
import express from 'express';
import { one, all, run, audit } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';

const now = () => Date.now();
const hash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
export const WATCH_MAX = 5;
const SYM = /^[A-Z][A-Z0-9.\-]{0,9}$/;

export function cleanName(n) { return String(n || '').replace(/[^\w .\-]/g, '').trim().slice(0, 40) || 'My Brightolio device'; }
export function cleanWatch(list) {
  const out = [];
  for (const s of (Array.isArray(list) ? list : String(list || '').split(/[\s,]+/)).map(x => String(x).trim().toUpperCase())) if (SYM.test(s) && !out.includes(s) && out.length < WATCH_MAX) out.push(s);
  return out;
}

// A new device for a member: the token is returned once, never stored or logged in clear.
export async function createDevice(userId, { name, watchlist } = {}, ip = null) {
  const token = 'bdv_' + crypto.randomBytes(24).toString('base64url');
  const r = await run('INSERT INTO devices (user_id, name, token_hash, watchlist, created_at) VALUES (?, ?, ?, ?, ?)', userId, cleanName(name), hash(token), JSON.stringify(cleanWatch(watchlist || 'SPY,AAPL,MSFT,NVDA,AMZN')), now());
  await audit(userId, 'device_created', { device: r.lastInsertRowid }, ip);
  return { id: r.lastInsertRowid, token };
}
export const listDevices = userId => all('SELECT id, name, watchlist, fw_version, created_at, last_seen, revoked_at FROM devices WHERE user_id = ? ORDER BY id', userId);
export async function revokeDevice(userId, id, ip = null) {
  const r = await run('UPDATE devices SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL', now(), +id, userId);
  if (!r.changes) throw bad('No such device', 404);
  await audit(userId, 'device_revoked', { device: +id }, ip);
  return { revoked: true };
}

// The device's own token (header "Authorization: Device <token>"): the device, or null.
export async function deviceFor(header) {
  const m = /^Device (bdv_[A-Za-z0-9_\-]{20,80})$/.exec(String(header || ''));
  if (!m) return null;
  const d = await one('SELECT * FROM devices WHERE token_hash = ? AND revoked_at IS NULL', hash(m[1]));
  return d || null;
}

// The Daffy fund on the device (GIVE-01), read only: the key in Admin → Keys is the owner's own fund, so only a device
// that belongs to an admin shows it; anyone else gets null. The device never gives.
export async function givingFor(userId, D = null) {
  const u = await one('SELECT role FROM users WHERE id = ?', userId).catch(() => null);
  if (u?.role !== 'admin') return null;
  D ||= await import('../wealth/daffy.js');
  if (!D.configured()) return null;
  const r = await D.call('/users/me/balance');
  const b = r.ok ? D.shapeBalance(r.data) : null;
  return b ? { available: b.available, amount: b.amount } : null;
}

const wrap = fn => (req, res) => fn(req, res).catch(e => res.status(e.status || 400).json({ error: e.status ? e.message : 'Not available right now' }));

// The member's side, signed in (mounted at /api/devices): register a device, list them, revoke one.
export function memberRouter() {
  const r = express.Router();
  r.use(requireUser);
  r.post('/', wrap(async (req, res) => res.json(await createDevice(req.user.id, req.body || {}, req.ip))));
  r.get('/', wrap(async (req, res) => res.json({ devices: (await listDevices(req.user.id)).map(d => ({ ...d, watchlist: JSON.parse(d.watchlist || '[]') })) })));
  r.delete('/:id', wrap(async (req, res) => res.json(await revokeDevice(req.user.id, req.params.id, req.ip))));
  return r;
}

// The device's side (mounted at /device/v1). deps: { placeOrder, lastPrice, accountSummary } from brokers.js.
export function deviceRouter(deps) {
  const r = express.Router();
  r.use(express.json({ limit: '4kb' }));

  // The device's side: its token on every call, and a per-device rate limit.
  const dev = (max, perMs) => async (req, res, next) => {
    const d = await deviceFor(req.headers.authorization).catch(() => null);
    if (!d) return res.status(401).json({ error: 'Unknown or revoked device' });
    if (!rateLimit(`device:${d.id}:${req.path}`, max, perMs)) return res.status(429).json({ error: 'Slow down' });
    req.device = d; next();
  };
  r.post('/register', dev(10, 60e3), wrap(async (req, res) => {
    const fw = String(req.body?.fw || '').replace(/[^\w.\-]/g, '').slice(0, 32) || null;
    await run('UPDATE devices SET fw_version = ?, last_seen = ? WHERE id = ?', fw, now(), req.device.id);
    res.json({ device: req.device.id, name: req.device.name, watchlist: JSON.parse(req.device.watchlist || '[]'), mode: 'paper' });
  }));
  r.get('/home', dev(30, 60e3), wrap(async (req, res) => {
    const s = await deps.accountSummary(req.device.user_id, 'paper');
    const watch = JSON.parse(req.device.watchlist || '[]');
    const prices = await Promise.all(watch.map(async sym => ({ symbol: sym, price: await deps.lastPrice(sym, req.device.user_id).catch(() => null) })));
    await run('UPDATE devices SET last_seen = ? WHERE id = ?', now(), req.device.id);
    res.json({ mode: 'paper', equity: Math.round((+s.equity || 0) * 100) / 100, cash: Math.round((+s.cash || 0) * 100) / 100, watch: prices, giving: await givingFor(req.device.user_id) });
  }));
  // A paper buy of 1 share of a symbol on the device's own watchlist. Paper only: the account is fixed.
  r.post('/paper-buy', dev(6, 60e3), wrap(async (req, res) => {
    const sym = String(req.body?.symbol || '').toUpperCase();
    if (!JSON.parse(req.device.watchlist || '[]').includes(sym)) throw bad('Only symbols on this device\'s watchlist');
    if (req.body?.confirm !== true) throw bad('Confirm on the device first');
    const o = await deps.placeOrder(req.device.user_id, 'paper', { symbol: sym, side: 'buy', qty: 1 }, 'device');
    await audit(req.device.user_id, 'device_paper_buy', { device: req.device.id, symbol: sym }, req.ip);
    res.json({ ok: true, order: { id: o.id, status: o.status, symbol: sym, qty: 1, price: o.price ?? null, broker: 'paper' } });
  }));
  return r;
}
