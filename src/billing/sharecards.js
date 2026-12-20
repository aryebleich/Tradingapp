// Share cards (GROW-06, docs/research/growth-channels.md): a member shares a picture and a link of
// their practice (paper) results or of a scanner list. Rules, so sharing never turns into a promise:
//  - paper only: the results card is built from the paper account, never a real one, and says so;
//  - every card says "Past results don't predict future results" and that it is not advice;
//  - no money amounts unless the member ticks "Show dollar amounts" (percentages only by default);
//  - no name, email or account details: the card says "A Brightolio member";
//  - a snapshot: the card shows what was true when it was made, with its date, and the member can stop
//    sharing it at any time (the link then shows "no longer shared").
// The card is an SVG drawn here (1200 x 630, the size link previews use); the page turns it into a PNG
// for downloading. /s/<id> is the public page, /s/<id>/card.svg the picture.
import express from 'express';
import { randomBytes } from 'node:crypto';
import { one, all, run, now } from '../core/db.js';
import { requireUser, rateLimit } from '../core/auth.js';

export const PAST = "Past results don't predict future results.";
export const NOT_ADVICE = 'Not investment advice or a recommendation to buy or sell.';
const MAX_A_DAY = 30;
const bad = (m, s = 400) => Object.assign(new Error(m), { status: s });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SYM = /^[A-Z0-9][A-Z0-9./-]{0,11}$/;
const text = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

// The paper card's figures, from the paper account summary. Dollar amounts only when asked for.
export function paperCard(sum, { money = false, t = Date.now() } = {}) {
  if (!sum || !(sum.startCash > 0)) throw bad('No paper account to share yet');
  const equity = +sum.equity || 0, pos = (sum.positions || []).filter(p => p.value > 0).sort((a, b) => b.value - a.value);
  const invested = pos.reduce((a, p) => a + p.value, 0);
  const card = {
    kind: 'paper', at: t,
    returnPct: round((equity / sum.startCash - 1) * 100),
    positions: pos.length,
    top: pos.slice(0, 5).map(p => ({ symbol: text(p.symbol, 12), weight: round(equity > 0 ? p.value / equity * 100 : 0, 1) })),
    cashPct: round(equity > 0 ? Math.max(0, 100 - invested / equity * 100) : 100, 1),
  };
  if (money) Object.assign(card, { money: true, equity: round(equity), pnl: round(equity - sum.startCash), start: round(sum.startCash) });
  return card;
}

// The scanner card: a title and up to ten symbols with the reason each matched. No prices.
export function scanCard(body, { t = Date.now() } = {}) {
  const title = text(body?.title, 80);
  if (!title) throw bad('A title is needed');
  const items = (Array.isArray(body?.items) ? body.items : []).slice(0, 10)
    .map(i => ({ symbol: text(i?.symbol, 12).toUpperCase(), why: text(i?.why, 90) }))
    .filter(i => SYM.test(i.symbol));
  if (!items.length) throw bad('Nothing to share: the list is empty');
  return { kind: 'scan', at: t, title, items, scanned: Number.isInteger(body?.scanned) && body.scanned > 0 ? Math.min(body.scanned, 100000) : null };
}

const day = t => new Date(t).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/New_York' });
const usd = x => (x < 0 ? '-$' : '$') + Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: 0 });
const sign = x => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(2) + '%';

// The picture. Plain shapes and system fonts, so it renders the same in a browser and in a canvas.
export function cardSvg(c) {
  const F = 'font-family="Inter, Segoe UI, Roboto, Helvetica, Arial, sans-serif"';
  const head = `<rect width="1200" height="630" rx="0" fill="url(#bg)"/>
  <text x="64" y="92" ${F} font-size="34" font-weight="800" fill="#e8ecf6">Bright<tspan fill="#60a5fa">olio</tspan></text>
  <rect x="${c.kind === 'paper' ? 860 : 820}" y="58" width="${c.kind === 'paper' ? 276 : 316}" height="46" rx="23" fill="#6d3fd1" fill-opacity=".28" stroke="#b69cff" stroke-opacity=".6"/>
  <text x="${c.kind === 'paper' ? 998 : 978}" y="89" ${F} font-size="20" font-weight="700" fill="#d6c8ff" text-anchor="middle">${c.kind === 'paper' ? 'PAPER · PRACTICE MONEY' : 'SCANNER · CANDIDATES ONLY'}</text>`;
  let body = '';
  if (c.kind === 'paper') {
    const tint = c.returnPct > 0 ? '#22c55e' : c.returnPct < 0 ? '#ff7a7a' : '#e8ecf6';
    body = `<text x="64" y="190" ${F} font-size="28" fill="#9aa4bd">A Brightolio member's paper account since it started</text>
  <text x="64" y="300" ${F} font-size="112" font-weight="800" fill="${tint}">${esc(sign(c.returnPct))}</text>
  ${c.money ? `<text x="64" y="350" ${F} font-size="28" fill="#cbd5e1">${esc(usd(c.equity))} today from ${esc(usd(c.start))} of practice money (${c.pnl >= 0 ? '+' : '-'}${esc(usd(Math.abs(c.pnl)).replace('-', ''))})</text>` : ''}
  <text x="64" y="${c.money ? 410 : 370}" ${F} font-size="26" fill="#9aa4bd">${c.positions} holding${c.positions === 1 ? '' : 's'} · ${c.cashPct}% cash</text>
  ${c.top.map((p, i) => `<rect x="${64 + i * 214}" y="${c.money ? 432 : 396}" width="198" height="56" rx="14" fill="#ffffff" fill-opacity=".07" stroke="#ffffff" stroke-opacity=".12"/>
  <text x="${80 + i * 214}" y="${c.money ? 468 : 432}" ${F} font-size="24" font-weight="700" fill="#e8ecf6">${esc(p.symbol)}<tspan font-weight="400" fill="#9aa4bd"> ${p.weight}%</tspan></text>`).join('')}`;
  } else {
    body = `<text x="64" y="176" ${F} font-size="44" font-weight="800" fill="#e8ecf6">${esc(c.title.slice(0, 48))}</text>
  ${c.items.slice(0, 6).map((i, n) => `<text x="64" y="${236 + n * 48}" ${F} font-size="28" font-weight="700" fill="#93c5fd">${esc(i.symbol)}</text>
  <text x="250" y="${236 + n * 48}" ${F} font-size="24" fill="#cbd5e1">${esc(i.why.slice(0, 64))}</text>`).join('')}
  ${c.items.length > 6 ? `<text x="64" y="${236 + 6 * 48}" ${F} font-size="22" fill="#9aa4bd">and ${c.items.length - 6} more</text>` : ''}`;
  }
  const foot = `<line x1="64" x2="1136" y1="540" y2="540" stroke="#ffffff" stroke-opacity=".12"/>
  <text x="64" y="578" ${F} font-size="20" fill="#9aa4bd">${esc(PAST)} ${c.kind === 'paper' ? 'Paper trading, not real money.' : 'A scan finds candidates; it never says what to buy.'}</text>
  <text x="64" y="606" ${F} font-size="18" fill="#7d89a3">${esc(day(c.at))} · ${esc(NOT_ADVICE)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${esc(describe(c))}">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b2140"/><stop offset="1" stop-color="#050b16"/></linearGradient></defs>
  ${head}${body}${foot}</svg>`;
}

// One line for the link preview and the picture's text alternative.
export function describe(c) {
  return c.kind === 'paper'
    ? `Paper account (practice money): ${sign(c.returnPct)} since it started, ${c.positions} holding${c.positions === 1 ? '' : 's'}. ${PAST}`
    : `${c.title}: ${c.items.map(i => i.symbol).join(', ')}. Scanner candidates, not recommendations. ${PAST}`;
}

function page(id, c, base) {
  const title = c.kind === 'paper' ? 'Paper trading results on Brightolio' : `${c.title} · a Brightolio scan`;
  const url = `${base}/s/${id}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(describe(c))}"><meta name="robots" content="noindex">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(describe(c))}"><meta property="og:url" content="${esc(url)}"><meta property="og:type" content="website">
<meta name="twitter:card" content="summary"><link rel="icon" href="/favicon.svg">
<style>:root{color-scheme:dark}body{margin:0;background:#050b16;color:#e8ecf6;font:16px/1.5 Inter,system-ui,sans-serif}main{max-width:900px;margin:0 auto;padding:24px 16px}img{width:100%;height:auto;border-radius:16px;display:block}a{color:#93c5fd}.btn{display:inline-block;margin-top:18px;padding:12px 20px;border-radius:999px;background:#2563eb;color:#fff;text-decoration:none;font-weight:700}.mu{color:#9aa4bd;font-size:14px}</style></head>
<body><main><img src="/s/${esc(id)}/card.svg" width="1200" height="630" alt="${esc(describe(c))}">
<p class="mu">${esc(PAST)} ${c.kind === 'paper' ? 'These are results on a paper (practice) account, made with practice money, not real trading.' : 'A scan lists candidates that matched rules; it does not say what to buy.'} ${esc(NOT_ADVICE)} Shared on ${esc(day(c.at))}.</p>
<a class="btn" href="/app#/register">Try Brightolio free on paper</a> <p class="mu"><a href="/">What is Brightolio?</a> · <a href="/risk">Risk disclosure</a></p></main></body></html>`;
}

const gone = res => res.status(404).type('html').send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not shared</title><body style="font:16px system-ui;padding:24px">This card is no longer shared. <a href="/">Brightolio</a></body>');
const load = async id => (/^[A-Za-z0-9_-]{12,32}$/.test(id) ? one('SELECT * FROM share_cards WHERE id = ? AND revoked = 0', id) : null);

// The member's routes, under /api/share.
export function shareRouter({ summarize } = {}) {
  const r = express.Router();
  r.use(requireUser);
  r.get('/', async (req, res) => {
    const rows = await all('SELECT id, kind, data, created_at, views FROM share_cards WHERE user_id = ? AND revoked = 0 ORDER BY created_at DESC LIMIT 50', req.user.id);
    res.json({ cards: rows.map(c => ({ id: c.id, kind: c.kind, at: c.created_at, views: c.views, text: describe(JSON.parse(c.data)), url: `/s/${c.id}` })) });
  });
  r.post('/', async (req, res, next) => {
    try {
      if (!rateLimit(`share:${req.user.id}`, 10, 60e3)) throw bad('Too many cards; try again in a minute', 429);
      const since = Date.now() - 864e5;
      if ((await one('SELECT COUNT(*) AS n FROM share_cards WHERE user_id = ? AND created_at > ?', req.user.id, since)).n >= MAX_A_DAY) throw bad(`At most ${MAX_A_DAY} cards a day`, 429);
      const b = req.body || {};
      const card = b.kind === 'paper' ? paperCard(await summarize(req.user.id, 'paper'), { money: b.money === true })
        : b.kind === 'scan' ? scanCard(b) : null;
      if (!card) throw bad('Unknown card');
      const id = randomBytes(12).toString('base64url');
      await run('INSERT INTO share_cards (id, user_id, kind, data, created_at) VALUES (?,?,?,?,?)', id, req.user.id, card.kind, JSON.stringify(card), now());
      res.json({ id, url: `/s/${id}`, image: `/s/${id}/card.svg`, text: describe(card), card });
    } catch (e) { next(e); }
  });
  r.delete('/:id', async (req, res) => {
    const x = await run('UPDATE share_cards SET revoked = 1 WHERE id = ? AND user_id = ?', String(req.params.id), req.user.id);
    res.json({ ok: true, stopped: (x?.changes ?? 1) > 0 });
  });
  return r;
}

// The public page and picture, on the site (not under /api).
export function sharePages({ base = () => '' } = {}) {
  return {
    page: async (req, res) => {
      const c = await load(req.params.id);
      if (!c) return gone(res);
      run('UPDATE share_cards SET views = views + 1 WHERE id = ?', c.id).catch(() => {});
      res.set('Cache-Control', 'private, max-age=60').type('html').send(page(c.id, JSON.parse(c.data), base()));
    },
    svg: async (req, res) => {
      const c = await load(req.params.id);
      if (!c) return res.status(404).end();
      res.set({ 'Cache-Control': 'public, max-age=300', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" }).type('image/svg+xml').send(cardSvg(JSON.parse(c.data)));
    },
  };
}
