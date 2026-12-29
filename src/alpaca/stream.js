// Real-time quotes and trades. The server holds one WebSocket per feed (stocks, crypto) to
// Alpaca's market data stream (free plans allow a single connection) and fans updates out to
// browsers over Server-Sent Events, coalesced to at most two pushes per second per browser.
import { URLS } from './http.js';
import { brokerEnabled } from './broker.js';
import { isLeader } from '../core/bus.js';

const MAX_SYMBOLS = +process.env.ALPACA_STREAM_MAX_SYMBOLS || 30;
const clients = new Set(); // { res, symbols:Set, pending:Map, timer }

function creds() {
  if (process.env.ALPACA_KEY_ID && process.env.ALPACA_SECRET) return { key: process.env.ALPACA_KEY_ID, secret: process.env.ALPACA_SECRET, base: URLS.stream() };
  if (brokerEnabled()) return { key: process.env.BROKER_API_KEY, secret: process.env.BROKER_API_SECRET, base: URLS.stream().replace('stream.data.', 'stream.data.sandbox.') };
  return null;
}
// Live prices come from Alpaca's stream, or from another provider's WebSocket (src/market/streams.js).
import { hub, alertSymbols, checkTick } from '../market/streams.js';
const alpacaReady = () => !!creds() && typeof WebSocket === 'function';
export const streamEnabled = () => alpacaReady() || !!hub.provider();
const usingAlpaca = () => alpacaReady() && !hub.provider();
// Symbols with an active price alert are followed live too, even with no browser open.
let alertSet = new Set();
async function refreshAlerts() { if (!isLeader()) return; const { isActiveHost } = await import('../admin/hosting.js'); alertSet = isActiveHost() ? new Set((await alertSymbols().catch(() => [])).map(a => a.symbol)) : new Set(); syncAll(); }
setInterval(() => refreshAlerts(), 60e3).unref?.();
setTimeout(() => refreshAlerts(), 5000).unref?.();
const notify = async (uid, msg) => (await import('../messaging/notify-user.js')).notifyUser(uid, msg);

class Feed {
  constructor(name, path) { this.name = name; this.path = path; this.ws = null; this.ready = false; this.subscribed = new Set(); this.backoff = 1000; }
  connect() {
    const c = creds();
    if (!c || this.ws) return;
    const ws = this.ws = new WebSocket(c.base + this.path);
    ws.onmessage = ev => {
      let msgs; try { msgs = JSON.parse(ev.data); } catch { return; }
      for (const m of [].concat(msgs)) {
        if (m.T === 'success' && m.msg === 'connected') ws.send(JSON.stringify({ action: 'auth', key: c.key, secret: c.secret }));
        else if (m.T === 'success' && m.msg === 'authenticated') { this.ready = true; this.backoff = 1000; this.subscribed.clear(); this.sync(); }
        else if (m.T === 'error') console.warn(`stream ${this.name}:`, m.code, m.msg);
        else if (m.T === 't' || m.T === 'q' || m.T === 'b') dispatch(m);
      }
    };
    ws.onclose = () => {
      this.ws = null; this.ready = false;
      if (wanted(this.name).size) setTimeout(() => this.connect(), this.backoff = Math.min(this.backoff * 2, 60000)).unref?.();
    };
    ws.onerror = () => {};
  }
  sync() {
    const want = wanted(this.name);
    if (!want.size) { if (this.ws) this.ws.close(); return; }
    if (!this.ws) return this.connect();
    if (!this.ready) return;
    const add = [...want].filter(s => !this.subscribed.has(s)), del = [...this.subscribed].filter(s => !want.has(s));
    if (add.length) this.ws.send(JSON.stringify({ action: 'subscribe', trades: add, quotes: add }));
    if (del.length) this.ws.send(JSON.stringify({ action: 'unsubscribe', trades: del, quotes: del }));
    this.subscribed = new Set(want);
  }
}
const feeds = { stocks: new Feed('stocks', `/v2/${process.env.ALPACA_STOCK_FEED || 'iex'}`), crypto: new Feed('crypto', '/v1beta3/crypto/us') };

// Server-side listeners (the live pairs engine): symbols they follow are streamed like a browser's.
const watchers = new Set(); // { symbols: Set, fn }
export function watch(symbols, fn) {
  const w = { symbols: new Set(symbols.map(x => String(x).toUpperCase())), fn };
  watchers.add(w); syncAll();
  return () => { watchers.delete(w); syncAll(); };
}
function wanted(name) {
  if (!usingAlpaca()) return new Set();
  const all = new Set();
  for (const w of watchers) for (const s of w.symbols) if ((name === 'crypto') === s.includes('/')) all.add(s);
  for (const c of clients) for (const s of c.symbols) if ((name === 'crypto') === s.includes('/')) all.add(s);
  for (const s of alertSet) if ((name === 'crypto') === s.includes('/')) all.add(s);
  return new Set([...all].slice(0, MAX_SYMBOLS));
}
// Every symbol any browser or alert follows, for the other providers' stream.
function wantedAll() { const all = new Set(alertSet); for (const c of clients) for (const s of c.symbols) all.add(s); for (const w of watchers) for (const s of w.symbols) all.add(s); return all; }
// The market-data connections live in the leader process only (src/core/bus.js; Caddy sends every live
// stream there), so a provider that allows one connection never sees two.
function syncAll() { if (!isLeader()) return; feeds.stocks.sync(); feeds.crypto.sync(); hub.sync(); }
hub.configure({ sink: u => push(u), want: wantedAll, alpacaReady });

function dispatch(m) {
  const update = m.T === 't' ? { symbol: m.S, price: m.p, size: m.s, time: m.t } : m.T === 'q' ? { symbol: m.S, bid: m.bp, ask: m.ap, time: m.t } : { symbol: m.S, price: m.c, time: m.t };
  push({ ...update, source: 'Alpaca', realtime: true });
}
// One update from any stream: to the browsers following it, and to the price alerts.
export function push(update) {
  if (update.price > 0) checkTick(update.symbol, update.price, notify).catch(() => {});
  for (const w of watchers) if (w.symbols.has(update.symbol)) { try { w.fn(update); } catch {} }
  for (const c of clients) {
    const m = { S: update.symbol };
    if (!c.symbols.has(m.S)) continue;
    c.pending.set(m.S, { ...(c.pending.get(m.S) || {}), ...update });
    c.timer ||= setTimeout(() => flush(c), c.pace);
  }
}
function flush(c) {
  c.timer = null;
  if (!c.pending.size) return;
  c.res.write(`data: ${JSON.stringify([...c.pending.values()])}\n\n`);
  c.pending.clear();
}

// Express handler: GET /api/alpaca/stream?symbols=AAPL,BTC/USD
export function sseHandler(req, res) {
  const symbols = new Set(String(req.query.symbols || '').split(',').map(s => s.trim().toUpperCase()).filter(s => /^[A-Z0-9.\-]{1,12}(\/[A-Z]{3,4})?$/.test(s)).slice(0, MAX_SYMBOLS));
  const uid = req.user?.id;
  if (uid && [...clients].filter(c => c.uid === uid).length >= 5) return res.status(429).json({ error: 'Too many live price streams open; close some tabs.' });
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  const via = usingAlpaca() ? { source: `Alpaca (${(process.env.ALPACA_STOCK_FEED || 'iex').toUpperCase()})`, realtime: true } : hub.provider() ? { source: hub.status().available[hub.provider()].name, realtime: hub.status().available[hub.provider()].realtime } : null;
  res.write(`event: hello\ndata: ${JSON.stringify({ live: streamEnabled(), symbols: [...symbols], ...(via || {}) })}\n\n`);
  if (!streamEnabled()) return res.end();
  // MB-06: a weak connection asks for one message every 2 seconds.
  const c = { res, symbols, pending: new Map(), timer: null, uid, pace: req.query.pace === 'slow' ? 2000 : 500 };
  clients.add(c);
  syncAll();
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  res.on('close', () => { clearInterval(ping); clearTimeout(c.timer); clients.delete(c); syncAll(); });
}
