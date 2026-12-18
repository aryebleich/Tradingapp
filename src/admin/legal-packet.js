// GROW-05 (docs/research/billion-plan.md step 1): the review packet for the owner's lawyer, in one printable page.
// What it holds, read live from the app so it is never out of date:
//   1. the switches that move real money or send real texts, with their state today;
//   2. every legal gate (src/core/legal-gates.js): what it covers, on or off, when it last changed;
//   3. the open review items and their questions (both tables of LEGAL_REVIEW.md);
//   4. the disclosures members and visitors see (the footer of the public pages, the planning-tools note).
// GET /api/admin/legal-packet (JSON) and ?format=html (a standalone page to print or save as PDF). Admin only.
// Nothing here changes a switch.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { requireUser, requireAdmin } from '../core/auth.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = s => String(s ?? '').replace(/\*\*(.*?)\*\*/g, '$1').replace(/`([^`]*)`/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim();

// The review tables of LEGAL_REVIEW.md: rows that start with an id (L1, L-DEP1 …), each cell as plain text.
export function reviewItems(md) {
  const out = [];
  let section = 'Review items';
  for (const line of String(md || '').split('\n')) {
    const h = /^##\s+(.*)/.exec(line); if (h) { section = plain(h[1]); continue; }
    const m = /^\|\s*(L[\w-]*\d\w*)\s*\|(.*)\|\s*$/.exec(line);
    if (!m) continue;
    const cells = m[2].split('|').map(plain);
    out.push({ id: m[1], section, where: cells[0] || '', what: cells.slice(1, -1).join(' · '), question: cells.at(-1) || '' });
  }
  return out;
}
// The footer disclosure of the public homepage (the <p class="disc"> paragraph), as plain text.
export function footerDisclosure(html) {
  const m = /<p class="disc">([\s\S]*?)<\/p>/.exec(String(html || ''));
  return m ? m[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim() : null;
}

export async function packet(t = Date.now()) {
  const read = f => fs.readFile(path.join(root, f), 'utf8').catch(() => '');
  const [G, site, stripe, TL, tools, md, home] = await Promise.all([
    import('../core/legal-gates.js'), import('./site.js'), import('../billing/stripe-client.js'), import('../messaging/textline.js'),
    import('../tradetools/routes.js').catch(() => ({})), read('LEGAL_REVIEW.md'), read('public/index.html'),
  ]);
  const line = TL.status();
  const switches = [
    { name: 'Stripe live mode (real card charges)', on: stripe.stripeLiveOn(), where: 'Admin → Prices', what: 'Off: every payment runs in Stripe test mode and nobody is charged.' },
    { name: 'Registered-adviser mode', on: site.adviserMode(), where: 'Admin → Upgrades → Business mode', what: 'Needed, with their legal gates, for real-money copy trading and performance fees.' },
    { name: 'Members\' text line', on: line.on, where: 'Admin → Calls, texts & email', what: `Members text commands to the line and get answers by text. Orders by text go to the practice account${line.liveByText ? ', or a real account (the gate is on)' : ' (the real-money gate is off)'}.` },
    ...G.legalGates().map(g => ({ name: g.title, on: g.on, where: 'Admin → Security → Legal gates', what: g.what, review: g.review, changedAt: g.changedAt })),
  ];
  return {
    generatedAt: new Date(t).toISOString(),
    summary: 'Brightolio is trading software. Members trade through their own brokerage account (Alpaca and others) under their own account agreement; paper (practice) trading is the default. The switches below are what turn on real money, real texts and licensed data; each is off until the owner turns it on.',
    switches,
    review: reviewItems(md),
    disclosures: [
      { where: 'Footer of every public page (public/index.html and the others)', text: footerDisclosure(home) },
      ...(tools.DISCLOSURE ? [{ where: 'Planning tools (position size, risk/reward)', text: tools.DISCLOSURE }] : []),
    ].filter(d => d.text),
    pages: ['/risk', '/terms', '/privacy', '/security', '/insurance'].map(p => ({ path: p })),
  };
}

export function packetHtml(p, base = '') {
  const when = s => (s ? new Date(s).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '');
  const onOff = on => `<span class="pill ${on ? 'on' : ''}">${on ? 'On' : 'Off'}</span>`;
  const groups = [...new Set(p.review.map(r => r.section))];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Brightolio review packet</title>
<style>
  :root { color-scheme: light; } body { font: 14px/1.5 system-ui, -apple-system, Segoe UI, sans-serif; color: #111; background: #fff; margin: 0 auto; max-width: 900px; padding: 24px 16px 48px; }
  h1 { font-size: 24px; margin: 0 0 4px; } h2 { font-size: 18px; margin: 28px 0 8px; border-bottom: 2px solid #ddd; padding-bottom: 4px; } h3 { font-size: 15px; margin: 18px 0 6px; }
  .mu { color: #555; } table { width: 100%; border-collapse: collapse; margin: 6px 0 12px; } th, td { text-align: left; vertical-align: top; border-bottom: 1px solid #e5e5e5; padding: 6px 8px; overflow-wrap: anywhere; }
  th { overflow-wrap: normal; white-space: nowrap; background: #f5f5f5; font-size: 12px; text-transform: uppercase; letter-spacing: .03em; } .pill { display: inline-block; padding: 1px 8px; border-radius: 10px; background: #eee; font-size: 12px; font-weight: 600; white-space: nowrap; overflow-wrap: normal; }
  .pill.on { background: #fde2c4; } blockquote { margin: 6px 0 12px; padding: 8px 12px; border-left: 3px solid #bbb; background: #fafafa; } .bar { display: flex; gap: 8px; margin: 12px 0; }
  @media (max-width: 640px) { th:nth-child(3), td:nth-child(3) { display: none; } }
  @media print { .bar { display: none; } body { padding: 0; max-width: none; font-size: 11.5px; } h2 { break-after: avoid; } tr { break-inside: avoid; } th:nth-child(3), td:nth-child(3) { display: table-cell; } }
</style></head><body>
<h1>Brightolio: review packet</h1>
<p class="mu">Generated ${esc(when(p.generatedAt))} from the live app. Read-only: nothing here changes a switch.</p>
<p class="bar mu">To print or save as PDF: Ctrl+P (⌘P on a Mac), or Share → Print on a phone.</p>
<p>${esc(p.summary)}</p>
<h2>1. The switches today</h2>
<table><tr><th>Switch</th><th>State</th><th>What it does</th><th>Where</th></tr>
${p.switches.map(s => `<tr><td><b>${esc(s.name)}</b>${s.review ? `<br><span class="mu">Review item ${esc(s.review)}</span>` : ''}</td><td>${onOff(s.on)}${s.changedAt ? `<br><span class="mu">${esc(when(s.changedAt))}</span>` : ''}</td><td>${esc(s.what)}</td><td>${esc(s.where)}</td></tr>`).join('\n')}
</table>
<h2>2. Questions for review</h2>
${groups.map(g => `<h3>${esc(g)}</h3><table><tr><th>#</th><th>Where or what</th><th>Details</th><th>Question</th></tr>
${p.review.filter(r => r.section === g).map(r => `<tr><td><b>${esc(r.id)}</b></td><td>${esc(r.where)}</td><td>${esc(r.what)}</td><td>${esc(r.question)}</td></tr>`).join('\n')}</table>`).join('\n')}
<h2>3. Disclosures shown today</h2>
${p.disclosures.map(d => `<h3>${esc(d.where)}</h3><blockquote>${esc(d.text)}</blockquote>`).join('\n')}
<p>Full pages: ${p.pages.map(x => `<a href="${esc(base + x.path)}">${esc(base + x.path)}</a>`).join(' · ')}</p>
</body></html>`;
}

export const legalPacketRouter = (() => {
  const r = express.Router();
  r.use(requireUser, requireAdmin);
  r.get('/', (req, res, next) => packet().then(p => {
    res.set('Cache-Control', 'no-store');
    if (req.query.format === 'html') return res.type('html').send(packetHtml(p, process.env.APP_URL || ''));
    res.json(p);
  }, next));
  return r;
})();
