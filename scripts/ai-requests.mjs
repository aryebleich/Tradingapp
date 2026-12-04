// The owner's "Ask AI" requests (ASK-01): brings new ones from the server into ai/requests.md, and sends the
// statuses the assistants wrote there back to the server, so Admin shows where each request stands.
// Run by .github/workflows/ai-requests.yml:  APP_URL=… CRON_SECRET=… node scripts/ai-requests.mjs sync
// The secret is only sent in the Authorization header; nothing here prints it.
import fs from 'node:fs';
import { mergeFile, parseFile, HEADER } from '../src/ai/ai-requests-file.js';

const FILE = 'ai/requests.md';
export async function sync({ base, secret, fetchFn = fetch, file = FILE } = {}) {
  const h = { authorization: `Bearer ${secret}`, 'content-type': 'application/json' };
  const r = await fetchFn(`${base}/internal/ai-requests`, { headers: h });
  if (!r.ok) throw new Error(`the server answered ${r.status} for the request list`);
  const { requests = [] } = await r.json();
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : HEADER;
  const after = mergeFile(before, requests);
  if (after !== before) fs.writeFileSync(file, after);
  const statuses = [...parseFile(after).values()].map(({ id, status, task, note }) => ({ id, status, task, note }));
  const s = await fetchFn(`${base}/internal/ai-requests/status`, { method: 'POST', headers: h, body: JSON.stringify({ statuses }) });
  if (!s.ok) throw new Error(`the server answered ${s.status} for the statuses`);
  return { requests: requests.length, changed: after !== before, statuses: statuses.length };
}

if (process.argv[2] === 'sync') {
  const base = (process.env.APP_URL || 'https://app.brightolio.com').replace(/\/$/, ''), secret = process.env.CRON_SECRET;
  if (!secret) { console.log('CRON_SECRET is not set: nothing to sync.'); process.exit(0); }
  sync({ base, secret }).then(r => console.log(`requests: ${r.requests}; file ${r.changed ? 'updated' : 'unchanged'}; statuses sent: ${r.statuses}`), e => { console.error(e.message); process.exit(1); });
}
