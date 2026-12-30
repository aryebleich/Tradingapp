// A small in-memory imitation of Alpaca's Broker, Trading, Market Data and OAuth APIs so the
// integration can be tested without network access. Every request is recorded for assertions.
import { greeks } from '../public/options-core.js';
import http from 'node:http';

/** The made-up chain of OPTX at a price of 110. */
let OPTX = null;
function optx() {
  if (OPTX) return OPTX; const out = [], now = Date.now(), dates = new Set();
  for (let i = 1; i <= 400; i++) { const d = new Date(now + i * 864e5); if (d.getUTCDay() === 5 && (i < 45 || (d.getUTCDate() >= 15 && d.getUTCDate() <= 21))) dates.add(d.toISOString().slice(0, 10)); }
  for (const e of dates) for (let k = 80; k <= 140; k += 2.5) for (const type of ['call', 'put']) {
    const T = (Date.parse(e + 'T20:00:00Z') - now) / 864e5 / 365, iv = 0.28 + 0.04 / (1 + T * 6) + (110 - k) / 400, g = greeks(110, k, T, iv, type), p = Math.max(0.02, g.price), w = Math.max(0.01, p * 0.015);
    out.push({ symbol: `OPTX${e.slice(2).replace(/-/g, '')}${type[0].toUpperCase()}${String(Math.round(k * 1000)).padStart(8, '0')}`, expiration: e, strike: k, oi: Math.round(4000 * Math.exp(-(((k - (type === 'call' ? 115 : 105)) / 12) ** 2))) + (k % 10 ? 0 : 900), snap: { latestQuote: { bp: +(p - w).toFixed(2), ap: +(p + w).toFixed(2) }, latestTrade: { p: +p.toFixed(2) }, impliedVolatility: +iv.toFixed(4), greeks: { delta: g.delta, gamma: g.gamma, theta: g.theta, vega: g.vega, rho: g.rho }, dailyBar: { v: Math.round(900 * Math.exp(-(((k - 110) / 10) ** 2))) } } });
  }
  return (OPTX = out);
}

export function startMock() {
  const log = [];
  const api = { autoFill: false };
  const accounts = new Map(); // broker account id -> { status, polls, acct }
  const books = new Map();    // trading account key -> { orders, positions, watchlists }
  const ach = new Map(), transfers = new Map();
  const events = [], listeners = new Set(), docs = new Map();
  let seq = 0, eventSeq = 100;
  // Account status changes are published on the events feed, like Alpaca's SSE endpoint.
  const setStatus = (acctId, status, reason = '') => {
    const r = accounts.get(acctId); if (!r || r.a.status === status) return;
    const e = { account_id: acctId, account_number: r.a.account_number, at: new Date().toISOString(), event_id: ++eventSeq, status_from: r.a.status, status_to: status, reason, crypto_status_from: r.a.crypto_status, crypto_status_to: status };
    r.a.status = status; r.a.crypto_status = status; events.push(e);
    for (const l of listeners) l.write(`data: ${JSON.stringify(e)}\n\n`);
  };
  const id = p => `${p}-${++seq}`;
  const book = k => books.get(k) || books.set(k, { orders: [], positions: [{ symbol: 'AAPL', asset_class: 'us_equity', side: 'long', qty: '10', qty_available: '10', avg_entry_price: '150', current_price: '180', market_value: '1800', cost_basis: '1500', unrealized_pl: '300', unrealized_plpc: '0.2', unrealized_intraday_pl: '20', unrealized_intraday_plpc: '0.011', change_today: '0.011' }], watchlists: [], config: { dtbp_check: 'entry', fractional_trading: true, max_margin_multiplier: '4', no_shorting: false, pdt_check: 'entry', suspend_trade: false, trade_confirm_email: 'all' } }).get(k);
  // Like Alpaca: paper accounts are numbered PA…, real-money ones are not (requests under /live).
  // Each set of API keys is its own account (its own number), like at Alpaca.
  const numFor = key => String([...String(key || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 900000, 7)).padStart(6, '0');
  const tradeAccount = (live = false, key = '') => ({ id: 'acct', account_number: live ? '3' + numFor(key) : 'PA' + numFor(key), status: 'ACTIVE', currency: 'USD', equity: '101800', last_equity: '100500', cash: '100000', buying_power: '200000', regt_buying_power: '200000', daytrading_buying_power: '400000', non_marginable_buying_power: '100000', options_buying_power: '100000', long_market_value: '1800', short_market_value: '0', initial_margin: '900', maintenance_margin: '540', multiplier: '2', sma: '0', daytrade_count: 0, pattern_day_trader: false, trading_blocked: false, shorting_enabled: true, crypto_status: 'ACTIVE', options_trading_level: 2 });

  function trading(key, path, method, body, query, live = false) {
    const b = book(key);
    let m;
    if (path === '/account') return tradeAccount(live, key);
    if (path === '/account/configurations') return method === 'PATCH' ? Object.assign(b.config, body) : b.config;
    if (path === '/account/portfolio/history') return { timestamp: [1700000000, 1700086400, 1700172800], equity: [100000, 99000, 101800], profit_loss: [0, -1000, 1800], profit_loss_pct: [0, -0.01, 0.018], base_value: 100000, timeframe: query.timeframe };
    if (path === '/orders' && method === 'POST') {
      const o = { id: id('ord'), status: 'accepted', ...body, submitted_at: new Date().toISOString(), filled_qty: '0' };
      // With autoFill on, simple market orders fill at once and move the position, like Alpaca.
      if (api.autoFill && (body.type || 'market') === 'market' && !body.order_class && body.symbol && !body.symbol.includes('/')) {
        let p = b.positions.find(x => x.symbol === body.symbol); const px = p ? +p.current_price : 100;
        const qty = body.qty ? +body.qty : +(+body.notional / px).toFixed(6), signed = body.side === 'sell' ? -qty : qty;
        if (!p) { p = { symbol: body.symbol, asset_class: 'us_equity', side: 'long', qty: '0', qty_available: '0', avg_entry_price: String(px), current_price: String(px), market_value: '0', cost_basis: '0', unrealized_pl: '0', unrealized_plpc: '0', unrealized_intraday_pl: '0', unrealized_intraday_plpc: '0', change_today: '0' }; b.positions.push(p); }
        const nq = +(+p.qty + signed).toFixed(6);
        Object.assign(p, { qty: String(nq), qty_available: String(nq), side: nq < 0 ? 'short' : 'long', market_value: String(+(nq * px).toFixed(2)) });
        if (nq === 0) b.positions = b.positions.filter(x => x !== p);
        Object.assign(o, { status: 'filled', filled_qty: String(qty), filled_avg_price: String(px), filled_at: new Date().toISOString() });
      }
      b.orders.unshift(o); return o;
    }
    if ((m = /^\/positions\/([^/]+)$/.exec(path)) && method === 'GET') { const p = b.positions.find(x => x.symbol === decodeURIComponent(m[1])); return p || { __status: 404, code: 40410000, message: 'position does not exist' }; }
    if (path === '/orders' && method === 'GET') return b.orders.filter(o => query.status !== 'open' || ['accepted', 'new'].includes(o.status));
    if (path === '/orders' && method === 'DELETE') { const r = b.orders.filter(o => o.status === 'accepted').map(o => ((o.status = 'canceled'), { id: o.id, status: 200 })); return r; }
    if ((m = /^\/orders\/([^/]+)$/.exec(path))) {
      const o = b.orders.find(x => x.id === m[1]);
      if (!o) return { __status: 404, message: 'order not found' };
      if (method === 'DELETE') { o.status = 'canceled'; return null; }
      if (method === 'PATCH') { o.status = 'replaced'; const n = { ...o, ...body, id: id('ord'), status: 'accepted', replaces: o.id }; b.orders.unshift(n); return n; }
      return o;
    }
    if (path === '/positions' && method === 'GET') return b.positions;
    if (path === '/positions' && method === 'DELETE') { const r = b.positions.map(p => ({ symbol: p.symbol, status: 200 })); b.positions = []; return r; }
    if ((m = /^\/positions\/([^/]+)$/.exec(path)) && method === 'DELETE') {
      const p = b.positions.find(x => x.symbol === decodeURIComponent(m[1]));
      if (!p) return { __status: 404, message: 'position does not exist' };
      const qty = query.qty ? +query.qty : query.percentage ? +p.qty * query.percentage / 100 : +p.qty;
      p.qty = String(+p.qty - qty); if (+p.qty <= 0) b.positions = b.positions.filter(x => x !== p);
      // The order of a close can be looked up afterwards, like at Alpaca (the app follows it until it fills, POS-08).
      const o = { id: id('ord'), symbol: p.symbol, side: 'sell', type: 'market', time_in_force: 'day', order_class: '', qty: String(qty), filled_qty: String(qty), filled_avg_price: p.current_price, submitted_at: new Date().toISOString(), status: 'filled' }; b.orders.unshift(o);
      return { ...o, status: 'accepted' };
    }
    if (path === '/watchlists' && method === 'GET') return b.watchlists;
    if (path === '/watchlists' && method === 'POST') { const w = { id: id('wl'), name: body.name, assets: (body.symbols || []).map(symbol => ({ symbol })) }; b.watchlists.push(w); return w; }
    if ((m = /^\/watchlists\/([^/]+)(?:\/([^/]+))?$/.exec(path))) {
      const w = b.watchlists.find(x => x.id === m[1]);
      if (!w) return { __status: 404, message: 'watchlist not found' };
      if (m[2] && method === 'DELETE') { w.assets = w.assets.filter(a => a.symbol !== decodeURIComponent(m[2])); return w; }
      if (method === 'POST') { w.assets.push({ symbol: body.symbol }); return w; }
      if (method === 'PUT') { if (body.name) w.name = body.name; if (body.symbols) w.assets = body.symbols.map(symbol => ({ symbol })); return w; }
      if (method === 'DELETE') { b.watchlists = b.watchlists.filter(x => x !== w); return null; }
      return w;
    }
    if (path === '/clock') return { timestamp: new Date().toISOString(), is_open: true, next_open: '2026-10-23T13:30:00Z', next_close: '2026-10-22T20:00:00Z' };
    if (path === '/calendar') return [{ date: '2026-10-23', open: '09:30', close: '16:00' }, { date: '2026-11-27', open: '09:30', close: '13:00' }];
    if (path === '/assets') return [{ symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', class: 'us_equity', tradable: true, fractionable: true, shortable: true }, { symbol: 'AMZN', name: 'Amazon.com Inc.', exchange: 'NASDAQ', class: 'us_equity', tradable: true }];
    { const am = path.match(/^\/assets\/([^/]+)$/); if (am) { const sym = decodeURIComponent(am[1]); if (sym === 'AAPL') return { symbol: 'AAPL', class: 'us_equity', tradable: true, attributes: ['fractional_eh_enabled', 'has_options', 'overnight_tradable'] }; if (sym === 'AMZN') return { symbol: 'AMZN', class: 'us_equity', tradable: true, attributes: ['has_options'] }; if (sym === 'GME') return { symbol: 'GME', class: 'us_equity', tradable: true, attributes: ['overnight_tradable', 'overnight_halted'] }; } }
    if (path === '/corporate_actions/announcements') return [{ id: 'ca1', ca_type: 'dividend', ca_sub_type: 'cash', initiating_symbol: 'AAPL', ex_date: '2026-11-07', payable_date: '2026-11-14', cash: '0.26' }];
    return { __status: 404, message: 'not found ' + path };
  }

  function data(path, query) {
    const syms = String(query.symbols || '').split(',').filter(Boolean);
    const bar = (i, base) => ({ t: new Date(Date.UTC(2026, 9, 1 + i)).toISOString(), o: base + i, h: base + i + 2, l: base + i - 1, c: base + i + 1, v: 1000 + i });
    if (path === '/v2/stocks/bars' || path === '/v1beta3/crypto/us/bars') {
      // Two pages to exercise pagination.
      const page = query.page_token ? 2 : 1;
      return { bars: Object.fromEntries(syms.map(s => [s, [bar(page * 2, 100), bar(page * 2 + 1, 100)]])), next_page_token: page === 1 ? 'p2' : null };
    }
    // Historical quotes of one stock: a steady stream of top-of-book updates (the OFI lab).
    const hq = path.match(/^\/v2\/stocks\/([A-Z.]+)\/quotes$/);
    if (hq) { const t0 = Date.parse(query.start || '2026-11-24T15:00:00Z'); return { quotes: Array.from({ length: 400 }, (_, i) => ({ t: new Date(t0 + i * 1000).toISOString(), bp: 100 + Math.round(Math.sin(i / 9) * 4) / 100, ap: 100.02 + Math.round(Math.sin(i / 9) * 4) / 100, bs: 1 + (i * 7) % 9, as: 1 + (i * 5) % 8 })), next_page_token: null }; }
    if (/\/(stocks\/quotes|crypto\/us\/latest\/quotes|stocks\/quotes\/latest)/.test(path)) return { quotes: Object.fromEntries(syms.map(s => [s, { bp: 99.5, ap: 100.5, t: new Date().toISOString() }])) };
    // Time and sales: one symbol's trades, newest first (prices step up and down; sizes from 1 to 12,000).
    const ht = path.match(/^\/v2\/stocks\/([A-Z.]+)\/trades$/);
    if (ht) { const n = Math.min(+query.limit || 100, 200), t0 = Date.now(); return { trades: Array.from({ length: n }, (_, i) => ({ t: new Date(t0 - i * 1500).toISOString(), p: +(100 + Math.round(Math.sin(i / 3) * 5) / 100).toFixed(2), s: [100, 5, 1200, 300, 12000, 1, 50][i % 7], x: 'V', c: ['@'] })) }; }
    if (path === '/v1beta3/crypto/us/trades') return { trades: Object.fromEntries(syms.map(s => [s, Array.from({ length: Math.min(+query.limit || 100, 200) }, (_, i) => ({ t: new Date(Date.now() - i * 900).toISOString(), p: 60000 + (i % 5) * 3, s: [0.01, 0.5, 2, 0.002][i % 4], tks: i % 2 ? 'B' : 'S' }))])) };
    if (/trades/.test(path)) return { trades: Object.fromEntries(syms.map(s => [s, { p: 100, s: 5, t: new Date().toISOString() }])) };
    if (path === '/v2/stocks/snapshots') return Object.fromEntries(syms.map(s => [s, { latestTrade: { p: 110 }, latestQuote: { bp: 109.9, ap: 110.1 }, dailyBar: bar(0, 108), prevDailyBar: { c: 100 } }]));
    if (path === '/v1beta3/crypto/us/snapshots') return { snapshots: Object.fromEntries(syms.map(s => [s, { latestTrade: { p: 60000 }, prevDailyBar: { c: 50000 }, dailyBar: bar(0, 59000) }])) };
    if (path === '/v1beta1/screener/stocks/most-actives') return { most_actives: [{ symbol: 'NVDA', volume: 5e7, trade_count: 4e5 }], last_updated: new Date().toISOString() };
    if (/\/v1beta1\/screener\/(stocks|crypto)\/movers/.test(path)) return { gainers: [{ symbol: 'XYZ', percent_change: 25, change: 2, price: 10 }], losers: [{ symbol: 'ABC', percent_change: -20, change: -3, price: 12 }], market_type: 'stocks' };
    if (path === '/v1beta1/news') return { news: [{ id: 1, headline: 'Apple beats estimates', summary: 'Strong quarter', source: 'benzinga', url: 'https://example.com/n1', symbols: ['AAPL'], created_at: new Date().toISOString() }] };
    // PRO-08: OPTX has a whole chain (weekly and monthly dates from today, strikes 80 to 140), priced by the same model.
    if (path === '/v2/options/contracts') { const l = query.underlying_symbols === 'OPTX' ? optx() : []; return { option_contracts: l.map(c => ({ symbol: c.symbol, expiration_date: c.expiration, open_interest: String(c.oi), open_interest_date: '2026-11-20' })), next_page_token: null }; }
    if (path === '/v1beta1/options/snapshots') { const want = new Set(String(query.symbols || '').split(',')); return { snapshots: Object.fromEntries(optx().filter(c => want.has(c.symbol)).map(c => [c.symbol, c.snap])) }; }
    if (path === '/v1beta1/options/snapshots/OPTX') { const q = query; return { snapshots: Object.fromEntries(optx().filter(c => (!q.expiration_date || c.expiration === q.expiration_date) && !(c.expiration > q.expiration_date_lte) && !(c.strike < +q.strike_price_gte) && !(c.strike > +q.strike_price_lte)).map(c => [c.symbol, c.snap])) }; }
    if (path.startsWith('/v1beta1/options/snapshots/')) return { snapshots: {
      AAPL261120C00150000: { latestQuote: { bp: 5.1, ap: 5.3 }, latestTrade: { p: 5.2 }, impliedVolatility: 0.31, greeks: { delta: 0.55, gamma: 0.03, theta: -0.05, vega: 0.12, rho: 0.04 } },
      AAPL261120P00150000: { latestQuote: { bp: 4.0, ap: 4.2 }, impliedVolatility: 0.33, greeks: { delta: -0.45, gamma: 0.03, theta: -0.04, vega: 0.12, rho: -0.03 } },
      AAPL261218C00160000: { latestQuote: { bp: 3.0, ap: 3.2 }, impliedVolatility: 0.29, greeks: { delta: 0.4, gamma: 0.02, theta: -0.03, vega: 0.15, rho: 0.05 } },
      // More strikes in the first expiration, so spreads (bull call, iron condor) can be built.
      AAPL261120C00160000: { latestQuote: { bp: 2.4, ap: 2.6 }, impliedVolatility: 0.3, greeks: { delta: 0.35, gamma: 0.03, theta: -0.04, vega: 0.11, rho: 0.03 } },
      AAPL261120C00170000: { latestQuote: { bp: 1.0, ap: 1.2 }, impliedVolatility: 0.3, greeks: { delta: 0.2, gamma: 0.02, theta: -0.03, vega: 0.09, rho: 0.02 } },
      AAPL261120P00140000: { latestQuote: { bp: 1.9, ap: 2.1 }, impliedVolatility: 0.34, greeks: { delta: -0.3, gamma: 0.03, theta: -0.03, vega: 0.11, rho: -0.02 } },
      AAPL261218C00170000: { latestQuote: { bp: 1.6, ap: 1.8 }, impliedVolatility: 0.29, greeks: { delta: 0.25, gamma: 0.02, theta: -0.02, vega: 0.13, rho: 0.03 } },
      AAPL261218C00180000: { latestQuote: { bp: 0.7, ap: 0.9 }, impliedVolatility: 0.29, greeks: { delta: 0.12, gamma: 0.01, theta: -0.02, vega: 0.1, rho: 0.02 } },
      AAPL261218P00150000: { latestQuote: { bp: 4.5, ap: 4.7 }, impliedVolatility: 0.32, greeks: { delta: -0.45, gamma: 0.02, theta: -0.03, vega: 0.15, rho: -0.04 } },
      AAPL261218P00140000: { latestQuote: { bp: 2.2, ap: 2.4 }, impliedVolatility: 0.33, greeks: { delta: -0.28, gamma: 0.02, theta: -0.03, vega: 0.13, rho: -0.03 } },
      AAPL261120P00130000: { latestQuote: { bp: 0.8, ap: 1.0 }, impliedVolatility: 0.35, greeks: { delta: -0.15, gamma: 0.02, theta: -0.02, vega: 0.08, rho: -0.01 } },
    } };
    if (path === '/v1/corporate-actions') return { corporate_actions: { cash_dividends: [{ symbol: 'AAPL', rate: 0.26, ex_date: '2026-11-07' }] } };
    return { __status: 404, message: 'not found ' + path };
  }

  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', c => (raw += c));
    req.on('end', () => {
      const u = new URL(req.url, 'http://x'), isLive = u.pathname.startsWith('/live/'), path = isLive ? u.pathname.slice(5) : u.pathname, query = Object.fromEntries(u.searchParams);
      const ct = req.headers['content-type'] || '';
      const body = raw ? (ct.includes('json') ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw))) : null;
      log.push({ method: req.method, path, query, body, headers: req.headers, live: isLive });
      const send = (out, status = 200) => {
        if (out && out.__status) { status = out.__status; out = { code: status * 100, message: out.message }; }
        res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(out == null ? '' : JSON.stringify(out));
      };
      const auth = req.headers.authorization || '', key = req.headers['apca-api-key-id'];
      let m;
      if (path === '/v1/oauth2/token') return body?.grant_type === 'client_credentials' && body.client_id === 'BCID' && body.client_secret === 'BCSECRET' ? send({ access_token: 'broker-token', token_type: 'Bearer', expires_in: 900 }) : send({ __status: 401, message: 'invalid client' });
      if (path === '/oauth/token') return body?.code === 'good-code' ? send({ access_token: 'oauth-token-123', token_type: 'bearer', scope: 'account:write trading data' }) : send({ __status: 401, message: 'invalid code' });
      if (path.startsWith('/v1/') && !path.startsWith('/v1/corporate-actions')) {
        if (auth !== 'Basic ' + Buffer.from('BKEY:BSECRET').toString('base64') && auth !== 'Bearer broker-token') return send({ __status: 401, message: 'bad broker auth' });
        if (path === '/v1/events/accounts/status') {
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          res.write(': connected\n\n');
          for (const e of events) if (!query.since_id || e.event_id > +query.since_id) res.write(`data: ${JSON.stringify(e)}\n\n`);
          listeners.add(res); res.on('close', () => listeners.delete(res));
          return;
        }
        if ((m = /^\/v1\/accounts\/([^/]+)\/documents\/upload$/.exec(path)) && req.method === 'POST') {
          if (!accounts.has(m[1])) return send({ __status: 404, message: 'account not found' });
          if (!Array.isArray(body) || !body.every(d => d.document_type && d.content && d.mime_type)) return send({ __status: 422, message: 'bad documents' });
          docs.set(m[1], [...(docs.get(m[1]) || []), ...body]);
          setStatus(m[1], 'RESUBMITTED'); accounts.get(m[1]).hold = false;
          return send(null, 204);
        }
        if (path === '/v1/accounts' && req.method === 'POST') {
          if (!body?.identity?.tax_id || !body.agreements?.length) return send({ __status: 422, message: 'missing fields' });
          const a = { id: id('bacct'), account_number: '9' + seq, status: 'SUBMITTED', crypto_status: 'SUBMITTED', currency: 'USD', last_equity: '0', created_at: new Date().toISOString(), contact: body.contact, identity: body.identity, agreements: body.agreements, enabled_assets: body.enabled_assets };
          // Like the sandbox's magic names: a given name of "Action" needs documents, "Review" waits for compliance.
          const hold = { Action: 'ACTION_REQUIRED', Review: 'APPROVAL_PENDING' }[body.identity.given_name];
          accounts.set(a.id, { polls: 0, a, hold: !!hold });
          if (body.documents) docs.set(a.id, body.documents);
          if (hold) setTimeout(() => setStatus(a.id, hold), 30);
          return send(a);
        }
        if ((m = /^\/v1\/accounts\/([^/]+)$/.exec(path))) {
          const r = accounts.get(m[1]); if (!r) return send({ __status: 404, message: 'account not found' });
          if (req.method === 'PATCH') { Object.assign(r.a.contact, body.contact); return send(r.a); }
          // Sandbox-style progression on each read: SUBMITTED -> APPROVED -> ACTIVE.
          if (!r.hold && !['ACTIVE', 'REJECTED'].includes(r.a.status)) { r.polls++; setStatus(r.a.id, r.polls >= 2 ? 'ACTIVE' : 'APPROVED'); }
          return send(r.a);
        }
        if ((m = /^\/v1\/accounts\/([^/]+)\/ach_relationships(?:\/([^/]+))?$/.exec(path))) {
          const list = ach.get(m[1]) || ach.set(m[1], []).get(m[1]);
          if (req.method === 'POST') { const r = { id: id('ach'), status: 'APPROVED', account_owner_name: body.account_owner_name, bank_account_type: body.bank_account_type, bank_account_number: '****' + body.bank_account_number.slice(-4), nickname: body.nickname }; list.push(r); return send(r); }
          if (req.method === 'DELETE') { ach.set(m[1], list.filter(x => x.id !== m[2])); return send(null, 204); }
          return send(list);
        }
        if ((m = /^\/v1\/accounts\/([^/]+)\/transfers(?:\/([^/]+))?$/.exec(path))) {
          const list = transfers.get(m[1]) || transfers.set(m[1], []).get(m[1]);
          if (req.method === 'POST') { const t = { id: id('tr'), status: 'QUEUED', ...body, created_at: new Date().toISOString() }; list.unshift(t); return send(t); }
          if (req.method === 'DELETE') { const t = list.find(x => x.id === m[2]); if (t) t.status = 'CANCELED'; return send(null, 204); }
          return send(list);
        }
        if ((m = /^\/v1\/trading\/accounts\/([^/]+)(\/.*)$/.exec(path))) return send(trading('broker:' + m[1], m[2], req.method, body, query));
        return send(trading('broker-global', path.slice(3), req.method, body, query));
      }
      if (path.startsWith('/v2/') && !path.startsWith('/v2/stocks')) {
        const k = auth.startsWith('Bearer ') ? 'oauth:' + auth.slice(7) : key ? 'keys:' + key : null;
        if (!k || (auth.startsWith('Bearer ') && auth !== 'Bearer oauth-token-123')) return send({ __status: 401, message: 'unauthorized' });
        if (path === '/v2/options/contracts') return send(data(path, query)); // PRO-08
        return send(trading(k, path.slice(3), req.method, body, query, isLive));
      }
      if (!key && !auth.startsWith('Basic ')) return send({ __status: 401, message: 'no data auth' });
      return send(data(path, query));
    });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(Object.assign(api, { url: `http://127.0.0.1:${server.address().port}`, liveUrl: `http://127.0.0.1:${server.address().port}/live`, log, close: () => { for (const l of listeners) l.end(); server.close(); }, accounts, setStatus, events, docs, books }))));
}
