// Public ticker pages (SEO-02, docs/research/growth-channels.md): /stocks and /stock/<TICKER>, server-rendered
// and indexable, so people who search for a company find Brightolio. Built only from what may be shown publicly:
// Brightolio's own editorial profiles (asset-profiles.js), the SEC's public filings (fundamentals.js), the dividend
// history the dividend scanner keeps, the fund facts table and the leveraged ETF list with its risk note. No forecasts,
// no ratings, no advice. The end-of-day price chart stays off until the owner turns it on in Admin → SEO, because showing
// prices to the public needs a data license that allows it (OWN-06).
//
// Only a fixed list of tickers has a page (the curated profiles, the fund table, the leveraged ETFs and the screen's
// universe), so crawlers can't make the server fetch arbitrary symbols. Pages are cached in memory.
import { PROFILES } from './asset-profiles.js';
import { ETFS, UNIVERSE, tickerCiks, frames, fundamentalsFromFrames, fundamentalsFromFacts } from './fundamentals.js';
import { LEVERAGED, RISK_NOTE } from '../trading/leveraged.js';
import { one } from '../core/db.js';
import { summaryFor } from './company-summaries.js';

const HOUR = 36e5;
const DEMO_PRESETS = ['SMA cross', 'RSI dip in uptrend', 'Bollinger revert', 'Breakout', 'MACD trend', 'Momentum 12m']; // the home page's demo

const LEV = Object.fromEntries(LEVERAGED.map(([s, name, x, index, group]) => [s, { name, x, index, group }]));
export const TICKERS = Object.freeze([...new Set([...Object.keys(PROFILES), ...Object.keys(ETFS), ...Object.keys(LEV), ...UNIVERSE])].sort());
const SET = new Set(TICKERS);
export const norm = s => String(s || '').trim().toUpperCase();
export const hasPage = s => SET.has(norm(s));
// The address of a ticker's page: BRK.B → /stock/BRK.B (dots are fine in a path segment).
export const pathFor = s => `/stock/${encodeURIComponent(norm(s))}`;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const big = v => {
  if (v == null || !Number.isFinite(v)) return null;
  const a = Math.abs(v), sign = v < 0 ? '−' : '';
  return a >= 1e12 ? `${sign}$${(a / 1e12).toFixed(2)} trillion` : a >= 1e9 ? `${sign}$${(a / 1e9).toFixed(2)} billion` : a >= 1e6 ? `${sign}$${(a / 1e6).toFixed(1)} million` : `${sign}$${Math.round(a).toLocaleString('en-US')}`;
};
const pct = v => (v == null || !Number.isFinite(v) ? null : `${v > 0 ? '+' : ''}${v.toFixed(1)}%`);
const usd = v => (v == null || !Number.isFinite(v) ? null : `${v < 0 ? '−' : ''}$${Math.abs(v).toFixed(2)}`);

// What the page knows about a ticker. `deps` lets tests replace the SEC calls.
export async function facts(sym, deps = {}) {
  sym = norm(sym);
  if (!SET.has(sym)) return null;
  const p = PROFILES[sym] || null, sum = p ? null : summaryFor(sym), etf = ETFS[sym] || null, lev = LEV[sym] || null;
  const out = { symbol: sym, name: p?.name || lev?.name || etf?.[0] || sum?.name || sym, profile: p, summary: sum, etf: etf ? { name: etf[0], index: etf[1], expenseRatio: etf[2], about: etf[3], issuer: etf[4] } : null, leveraged: lev, sec: null, company: null, dividends: null, complete: true };
  if (!etf && !lev && p?.assetType !== 'Leveraged ETF' && !/ETF/.test(p?.assetType || '')) {
    const sec = deps.sec || (async s => {
      const hit = (await tickerCiks())[s];
      if (!hit) return null;
      let fd = fundamentalsFromFrames(await frames(), hit.cik);
      if (fd.revenue == null && fd.eps == null && fd.netIncome == null) fd = await fundamentalsFromFacts(hit.cik);
      return { name: hit.name, cik: hit.cik, fd };
    });
    const wait = deps.waitMs ?? 4000;
    try {
      const r = await Promise.race([sec(sym), new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('slow'), { slow: true })), wait).unref?.())]);
      if (r) { out.sec = r.fd; out.company = { name: r.name, cik: r.cik }; if (!p && !sum) out.name = r.name; }
    } catch { out.complete = false; }
  }
  try {
    const d = await one('SELECT freq, dps, dps_prev, growth, payout, payments, last_ex, updated_at FROM div_scan WHERE symbol = ?', sym);
    if (d && d.dps > 0) out.dividends = { freq: d.freq, dps: d.dps, dpsPrev: d.dps_prev, growth: d.growth, payout: d.payout, payments: d.payments, lastEx: d.last_ex, updated: d.updated_at };
  } catch { /* the table is built on first scan */ }
  if (deps.chart) {
    const year = new Date(Date.now() - 366 * 864e5).toISOString().slice(0, 10);
    const b = await Promise.race([deps.bars(sym, year), new Promise(r => setTimeout(r, 5000, null).unref?.())]).catch(() => null);
    if (b?.closes?.length > 20 && b.source !== 'synthetic') out.chart = { closes: b.closes, dates: b.dates }; else out.complete = false;
  }
  return out;
}

// One year of closing prices as a picture: no script, readable by a screen reader through its title.
export function priceChart(c, sym) {
  const v = c.closes, W = 720, H = 220, lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1, x = i => 4 + (i / (v.length - 1)) * (W - 70), y = p => 12 + (1 - (p - lo) / span) * (H - 40);
  const d = v.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p).toFixed(1)}`).join(''), f = p => p.toFixed(2), day = i => String(c.dates?.[i] || '').slice(0, 10), last = v.length - 1;
  return `<figure class="pchart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(sym)} closing price over one year: from $${f(v[0])} to $${f(v[last])}, lowest $${f(lo)}, highest $${f(hi)}">
<line x1="4" x2="${W - 66}" y1="${y(hi).toFixed(1)}" y2="${y(hi).toFixed(1)}"/><line x1="4" x2="${W - 66}" y1="${y(lo).toFixed(1)}" y2="${y(lo).toFixed(1)}"/>
<path d="${d}"/><circle cx="${x(last).toFixed(1)}" cy="${y(v[last]).toFixed(1)}" r="4"/>
<text x="${W - 60}" y="${(y(hi) + 4).toFixed(1)}">$${f(hi)}</text><text x="${W - 60}" y="${(y(lo) + 4).toFixed(1)}">$${f(lo)}</text><text x="4" y="${H - 6}">${esc(day(0))}</text><text x="${W - 66}" y="${H - 6}" text-anchor="end">${esc(day(last))}</text></svg>
<figcaption>Closing prices, end of day ${esc(day(last))}. Not live. Past prices don't predict future ones.</figcaption></figure>`;
}

const SHELL = ({ title, desc, canonical, body, ld }) => `<!doctype html>
<html lang="en" dir="ltr" class="lv2">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<base href="/">
<link rel="canonical" href="${esc(canonical)}">
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<meta name="theme-color" content="#0b1324">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<link rel="stylesheet" href="/site.css">
<link rel="stylesheet" href="/layout.css">
<script defer src="/config.js"></script>
<script type="module" src="/site.js"></script>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>
<body>
<header class="top"><div class="wrap">
  <a class="logo" href="/"><img src="/favicon.svg" alt=""><b>Bright<span>olio</span></b></a>
  <nav class="links" id="siteMenu"><a href="/features">Platform</a><a href="/stocks">Company profiles</a><a href="/#pricing">Pricing</a><a href="/about">About</a><a href="/contact">Contact</a></nav>
  <a class="btn ghost" data-app="#/login" href="/app">Sign in</a>
  <a class="btn" data-app="#/register" href="/app">Start free</a>
  <button type="button" class="mnav" aria-label="Menu" aria-expanded="false" aria-controls="siteMenu"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path class="m1" d="M4 7h16"/><path class="m2" d="M4 12h16"/><path class="m3" d="M4 17h16"/></svg></button>
</div></header>
<main>
<article class="doc stockpage">${body}</article>
</main>
<footer class="site"><div class="wrap">
  <div class="cols">
    <div><a class="logo" href="/"><img src="/favicon.svg" alt=""><b>Bright<span>olio</span></b></a><p style="max-width:320px">Research companies and funds, then practice on a free paper account before any real money is involved.</p></div>
    <div><b>Product</b><a href="/features">The platform</a><a href="/stocks">Company profiles</a><a href="/#pricing">Pricing</a><a data-app="#/register" href="/app">Create account</a></div>
    <div><b>Company</b><a href="/about">About</a><a href="/contact">Contact &amp; support</a><a href="/terms">Terms of Service</a><a href="/privacy">Privacy Policy</a><a href="/risk">Risk Disclosure</a></div>
  </div>
  <p class="disc">For information and education only; not investment advice and not a recommendation to buy or sell any security. Figures come from public SEC filings and may be out of date. Investing involves risk, including possible loss of principal. Brightolio is a software provider and is not a broker-dealer.</p>
</div></footer>
</body>
</html>
`;

const row = (k, v) => (v == null || v === '' ? '' : `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`);

export function renderStock(f, base = '') {
  const s = f.symbol, p = f.profile, title = `${s}: ${f.name} | Company profile | Brightolio`;
  const lev = f.leveraged || (p?.assetType === 'Leveraged ETF' ? {} : null);
  const about = p?.overview || f.summary?.overview || (f.etf ? `${f.etf.name} is a fund that tracks the ${f.etf.index} (${f.etf.about.toLowerCase()}), from ${f.etf.issuer}.` : lev && f.leveraged ? `${f.name} aims for ${f.leveraged.x > 0 ? f.leveraged.x + '×' : 'the inverse (' + f.leveraged.x + '×)'} the daily move of the ${f.leveraged.index}.` : f.sec ? `${f.name} files annual reports with the SEC. The figures below come from its latest annual filing.` : `${f.name}.`);
  const desc = `${s} (${f.name}): ${about}`.slice(0, 155);
  const parts = [`<p class="crumbs"><a href="/stocks">Company profiles</a> › ${esc(s)}</p>`, `<h1>${esc(f.name)} <span class="tick">${esc(s)}</span></h1>`];
  if (p?.assetType || p?.sector) parts.push(`<p class="lead">${esc([p.assetType, p.sector, p.headquarters].filter(Boolean).join(' · '))}</p>`);
  else if (f.summary) parts.push(`<p class="lead">${esc(f.summary.sector)}</p>`);
  if (lev) parts.push(`<div class="risknote" role="note"><b>High risk.</b> ${esc(RISK_NOTE)}</div>`);
  parts.push(`<h2>What it is</h2><p>${esc(about)}</p>`);
  if (f.chart) parts.push(`<h2>Price over the last year</h2>${priceChart(f.chart, s)}`);
  if (p?.keyProductsOrHoldings?.length) parts.push(`<h2>${p.assetType === 'Equity' ? 'Main products and businesses' : 'What it holds'}</h2><ul>${p.keyProductsOrHoldings.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`);
  if (f.etf) parts.push(`<h2>Fund facts</h2><table class="facts">${row('Index', f.etf.index)}${row('Issuer', f.etf.issuer)}${row('Yearly cost (expense ratio)', `${f.etf.expenseRatio}%, about $${(f.etf.expenseRatio * 100).toFixed(2)} a year per $10,000`)}</table>`);
  const fd = f.sec;
  if (fd && (fd.revenue != null || fd.netIncome != null || fd.eps != null)) {
    parts.push(`<h2>From the latest annual report${fd.year ? ` (${esc(fd.year)})` : ''}</h2><table class="facts">${row('Revenue', big(fd.revenue))}${row('Revenue growth', pct(fd.revenueGrowth))}${row('Net income', big(fd.netIncome))}${row('Earnings per share (diluted)', usd(fd.eps))}${row('Earnings per share growth', pct(fd.epsGrowth))}${row("Shareholders' equity", big(fd.equity))}</table><p class="src">Source: SEC EDGAR filings${f.company?.cik ? ` (CIK ${esc(String(f.company.cik).padStart(10, '0'))})` : ''}.</p>`);
  } else if (!f.complete) parts.push(`<p class="src">The figures from the SEC filings are loading; check back in a minute.</p>`);
  const d = f.dividends;
  if (d) parts.push(`<h2>Dividends</h2><table class="facts">${row('Paid', d.freq)}${row('Cash dividends, last 12 months', usd(d.dps) && `${usd(d.dps)} a share`)}${row('Change from the year before', pct(d.growth))}${row('Share of earnings paid out', d.payout != null ? `${Math.round(d.payout)}%` : null)}${row('Last ex-dividend date', d.lastEx)}</table><p class="src">Companies can raise, cut or stop a dividend at any time.</p>`);
  parts.push(`<h2 id="demo">Test a strategy on ${esc(s)}</h2><p>Pick a set of rules and see how it would have done since 2015, next to buying and holding. The result is hypothetical.</p>
<div class="demo"><form id="demoForm" data-wait><input type="hidden" name="symbol" value="${esc(s)}"><label>Strategy<select name="preset">${DEMO_PRESETS.map(x => `<option>${esc(x)}</option>`).join('')}</select></label><button class="btn" style="margin-top:14px;width:100%">Run it</button><div class="err" id="demoErr"></div><p class="mu" style="font-size:13px" id="demoSrc"></p></form>
<div dir="ltr" id="demoOut" hidden><canvas id="demoChart" aria-label="Result of the test"></canvas><div class="stats" id="demoStats"></div></div></div>`);
  parts.push(`<div class="cta"><h2>Try it on paper</h2><p>Research ${esc(s)} with charts, scanners and the AI assistant, and practice trading it on a free $100,000 paper account. No card needed.</p><a class="btn" data-app="#/register" href="/app">Start free</a></div>`);
  if (p?.needsReview || f.summary) parts.push(`<p class="src">This summary is waiting for a check against the issuer's own pages.</p>`);
  parts.push(`<p class="src">Profile ${f.summary ? "written" : "reviewed"} ${p || f.summary ? "2026-12" : "from filings"}. Not investment advice.</p>`);
  const canonical = `${base}${pathFor(s)}`;
  const ld = { '@context': 'https://schema.org', '@type': 'WebPage', name: title, url: canonical, description: desc, isPartOf: { '@type': 'WebSite', name: 'Brightolio', url: `${base}/` },
    about: f.etf || lev ? { '@type': 'InvestmentFund', name: f.name, tickerSymbol: s } : { '@type': 'Corporation', name: f.name, tickerSymbol: s },
    breadcrumb: { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Company profiles', item: `${base}/stocks` }, { '@type': 'ListItem', position: 2, name: s, item: canonical }] } };
  return SHELL({ title, desc, canonical, body: parts.join('\n'), ld });
}

export function renderIndex(base = '', custom = {}) {
  const groups = [['Companies', TICKERS.filter(t => !ETFS[t] && !LEV[t] && !/ETF/.test(PROFILES[t]?.assetType || ''))], ['Funds (ETFs)', TICKERS.filter(t => ETFS[t] || (/ETF/.test(PROFILES[t]?.assetType || '') && PROFILES[t]?.assetType !== 'Leveraged ETF' && !LEV[t]))], ['Leveraged and inverse ETFs (high risk)', TICKERS.filter(t => LEV[t] || PROFILES[t]?.assetType === 'Leveraged ETF')]];
  const name = t => PROFILES[t]?.name || LEV[t]?.name || ETFS[t]?.[0] || summaryFor(t)?.name || '';
  const body = [`<h1>Company and fund profiles</h1><p class="lead">What each company does or what each fund holds, with figures from public SEC filings. Free to read; practice trading any of them on a paper account.</p>`,
    `<form class="stockfind" id="stockFind" role="search"><label for="sfq">Find a company or fund</label><input id="sfq" type="search" placeholder="Name or ticker" autocomplete="off" maxlength="40"><p class="mu" id="sfNone" role="status" hidden>Nothing here matches. The app covers many more companies.</p></form>`,
    ...groups.map(([g, list]) => `<h2>${esc(g)}</h2>${g.startsWith('Leveraged') ? `<div class="risknote" role="note">${esc(RISK_NOTE)}</div>` : ''}<ul class="tickers">${list.map(t => `<li><a href="${pathFor(t)}"><b>${esc(t)}</b> ${esc(name(t))}</a></li>`).join('')}</ul>`)].join('\n');
  const canonical = `${base}/stocks`;
  return SHELL({ title: custom.title || 'Company and fund profiles | Brightolio', desc: custom.description || 'Plain-language profiles of US companies and funds, with figures from SEC filings. Not investment advice.', canonical, body,
    ld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Company and fund profiles', url: canonical } });
}

// The Express handlers, with an in-memory cache: complete pages for 12 hours, pages still waiting for the SEC
// for 5 minutes. `opts.off()` is true when the owner hid these pages in Admin → SEO (noindex).
const cache = new Map();
export function clearCache() { cache.clear(); }
export function stockPages({ base = () => '', off = () => false, custom = () => ({}), chart = () => false, deps = {} } = {}) {
  const send = (res, html, noindex) => res.type('html').set('Cache-Control', 'public, max-age=600').set('X-Robots-Tag', noindex ? 'noindex, follow' : 'index, follow').send(noindex ? html.replace('content="index, follow, max-image-preview:large, max-snippet:-1"', 'content="noindex, follow"') : html);
  return {
    index: (req, res) => send(res, renderIndex(base(), custom()), off()),
    stock: async (req, res, next) => {
      const raw = String(req.params.sym || ''), sym = norm(raw);
      if (!SET.has(sym)) return next();
      if (raw !== sym) return res.redirect(301, pathFor(sym));
      const hit = cache.get(sym);
      if (hit && hit.until > Date.now()) return send(res, hit.html, off());
      const on = chart(), f = await facts(sym, { ...deps, chart: on, bars: deps.bars || (async (x, from) => (await import('../trading/brokers.js')).getBars(x, from, null)) });
      const html = renderStock(f, base());
      cache.set(sym, { html, until: Date.now() + (f.complete ? 12 * HOUR : 5 * 6e4) });
      return send(res, html, off());
    },
  };
}
