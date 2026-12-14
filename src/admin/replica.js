// The backup server (OPS standby, MIGRATION_ORACLE.md "The backup server").
//
// A second Oracle Always Free VM keeps a warm copy of the main server: the same code (its own
// update timer deploys main), the same settings, and a copy of the database that
// .github/workflows/oracle-standby.yml brings over every 30 minutes (encrypted, checked, swapped in).
// While REPLICA=1 is in its .env it is only a copy:
//   - it never runs jobs (hosting.js standby()), so no bot, alert or fee runs twice;
//   - it turns every visitor away with a page that points at the site (PUBLIC_URL), because orders or
//     sign-ups made on a copy that is about to be overwritten would be lost or sent twice;
//   - health checks and the workflows' /internal calls still answer, so it can be watched and promoted.
// Promotion (the workflow's switch or failover step, deploy/vm/migrate.sh promote) removes REPLICA and
// makes it the active server; the DNS record of the main address then moves to it.
import fs from 'node:fs';
import path from 'node:path';
import { dbFile } from '../core/db.js';

export const replica = () => process.env.REPLICA === '1';

// What the last copy was (written by migrate.sh snapshot-in next to the database): when, size, tables, users.
export function replicaInfo(file = dbFile) {
  if (!file) return null;
  try { return JSON.parse(fs.readFileSync(path.join(path.dirname(file), 'replica.json'), 'utf8')); } catch { return null; }
}

const OPEN = /^\/(healthz|readyz|internal)(\/|$)/;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function replicaGate(req, res, next) {
  if (!replica() || OPEN.test(req.path)) return next();
  const site = String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
  res.set('Retry-After', '300'); res.set('Cache-Control', 'no-store'); res.set('X-Robots-Tag', 'noindex');
  if (req.path.startsWith('/api/') || req.method !== 'GET') return res.status(503).json({ error: `This is Brightolio's backup server. Use ${site || 'the main site'}.`, backup: true });
  res.status(503).type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Brightolio backup server</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#f6f7fb;color:#152033}main{max-width:30rem;padding:24px}a{color:#1d4ed8}</style></head>
<body><main><h1>This is Brightolio's backup server</h1><p>It keeps a copy of the site in case the main server goes down. Nothing can be done here.</p>${site ? `<p><a href="${esc(site)}">Go to ${esc(site.replace(/^https?:\/\//, ''))}</a></p>` : ''}</main></body></html>`);
}
