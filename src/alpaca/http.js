// Shared HTTP client for every Alpaca API: auth headers, query strings, timeouts, retries, errors.
export const URLS = {
  broker: () => (process.env.BROKER_BASE_URL || 'https://broker-api.sandbox.alpaca.markets').replace(/\/$/, ''),
  trading: live => (live ? process.env.ALPACA_LIVE_URL || 'https://api.alpaca.markets' : process.env.ALPACA_TRADING_URL || 'https://paper-api.alpaca.markets').replace(/\/$/, ''),
  data: () => (process.env.ALPACA_DATA_URL || 'https://data.alpaca.markets').replace(/\/$/, ''),
  // Broker partners read market data from the data sandbox with their broker credentials.
  dataSandbox: () => (process.env.ALPACA_DATA_SANDBOX_URL || 'https://data.sandbox.alpaca.markets').replace(/\/$/, ''),
  stream: () => (process.env.ALPACA_STREAM_URL || 'wss://stream.data.alpaca.markets').replace(/\/$/, ''),
  oauthAuthorize: () => process.env.ALPACA_OAUTH_AUTHORIZE_URL || 'https://app.alpaca.markets/oauth/authorize',
  oauthToken: () => process.env.ALPACA_OAUTH_TOKEN_URL || 'https://api.alpaca.markets/oauth/token',
};

// auth: { basic: [key, secret] } (Broker API) | async () => { bearer } (Broker API OAuth) | { keys: [id, secret] } (Trading/Data API) | { bearer: token } (OAuth)
export function authHeaders(auth) {
  if (auth.bearer) return { Authorization: 'Bearer ' + auth.bearer };
  if (auth.basic) return { Authorization: 'Basic ' + Buffer.from(auth.basic.join(':')).toString('base64') };
  return { 'APCA-API-KEY-ID': auth.keys[0], 'APCA-API-SECRET-KEY': auth.keys[1] };
}

export function qs(params = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    p.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  const s = p.toString();
  return s ? '?' + s : '';
}

// Alpaca's 401 reaches our pages as 409: a 401 from us means "signed out of Brightolio", and the page would sign the member out.
import { plainOrderError } from '../trading/ordererrors.js';
export class AlpacaError extends Error {
  constructor(status, message, code) { super(message); this.status = status >= 500 ? 502 : status === 401 ? 409 : status; this.alpacaStatus = status; this.code = code; }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function request(base, path, { auth, method = 'GET', query, body, timeout = 15000, headers: extra } = {}) {
  const url = base + path + qs(query);
  if (typeof auth === 'function') auth = await auth(); // e.g. an OAuth token fetched on demand
  for (let attempt = 0; ; attempt++) {
    let r;
    try {
      r = await fetch(url, {
        method,
        headers: { ...authHeaders(auth), Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(extra || {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeout),
      });
    } catch (e) {
      // One more try after a dropped connection, not after a full wait: a second wait only keeps the page empty longer (FREEZE-04).
      if (attempt < 1 && method === 'GET' && e.name !== 'TimeoutError') { await sleep(500); continue; }
      throw Object.assign(new AlpacaError(503, 'Could not reach Alpaca. Please try again.'), { timedOut: e.name === 'TimeoutError' });
    }
    // Rate limited: honour Retry-After once for reads.
    if (r.status === 429 && attempt < 1 && method === 'GET') { await sleep(Math.min(5000, (+r.headers.get('retry-after') || 1) * 1000)); continue; }
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!r.ok) {
      const msg = (data && (data.message || data.error)) || (typeof data === 'string' && data.slice(0, 200)) || r.statusText;
      if (r.status === 401 && auth.bearer && base !== URLS.broker()) throw new AlpacaError(401, 'Alpaca no longer accepts this sign-in. Open Account → Alpaca account and connect with Alpaca again.', 'alpaca_reconnect');
      // A refused order says in plain words what to change (U-06); the broker's own words stay on the error.
      const plain = method !== 'GET' && /\/(orders|positions)\b/.test(path) ? plainOrderError(msg, data) : msg;
      throw Object.assign(new AlpacaError(r.status, plain === msg && (r.status === 401 || r.status === 403) ? `Alpaca refused the request (${r.status}): ${msg}` : plain, data?.code), { raw: msg });
    }
    return data;
  }
}

// Follows next_page_token pagination used by the market data APIs, merging keyed results.
export async function paged(base, path, opts, key, maxPages = 20) {
  let token, out;
  for (let i = 0; i < maxPages; i++) {
    const d = await request(base, path, { ...opts, query: { ...opts.query, page_token: token } });
    const part = d[key];
    if (Array.isArray(part)) out = (out || []).concat(part);
    else if (part && typeof part === 'object') { out ||= {}; for (const [k, v] of Object.entries(part)) out[k] = Array.isArray(v) ? (out[k] || []).concat(v) : v; }
    token = d.next_page_token;
    if (!token) break;
  }
  return out ?? (key === 'bars' ? {} : []);
}

// Brightolio's Alpaca Connect app (submitted for Alpaca's review Dec 22, 2026). The client ID is public
// (it appears in every authorize link), so it ships in code; Admin → Keys or the server .env still wins.
// The client secret is never in the repo: it comes only from Admin → Keys or the server .env.
export const ALPACA_CONNECT_CLIENT_ID = '5a37615e4d4741041fbe5b32ff98269f';
export const oauthClientId = () => process.env.ALPACA_OAUTH_CLIENT_ID || ALPACA_CONNECT_CLIENT_ID;
