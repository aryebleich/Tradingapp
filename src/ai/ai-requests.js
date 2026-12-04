// The owner's "Ask AI" box (ASK-01): upgrade requests typed in plain English in Admin → AI team. Each is
// stored here, published to ai/requests.md by .github/workflows/ai-requests.yml (the repository is public,
// so emails, phone numbers and key-like strings are blanked before saving, and the box says so), and read
// by every assistant at each session. The assistants keep each request's status in that file; the same
// workflow sends the statuses back, so Admin shows where each request stands.
import { all, one, run } from '../core/db.js';
import { STATUSES, scrub } from './ai-requests-file.js';
export { STATUSES, scrub, parseFile, mergeFile, HEADER } from './ai-requests-file.js';
const now = () => Date.now();

export async function addRequest(text) {
  const t = scrub(text).slice(0, 2000);
  if (t.length < 5) throw Object.assign(new Error('Write the request in a sentence or two.'), { status: 400 });
  const r = await run('INSERT INTO owner_requests (text, status, task, note, at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', t, 'new', '', '', now(), now());
  return one('SELECT * FROM owner_requests WHERE id = ?', r.lastInsertRowid);
}
export const listRequests = () => all('SELECT * FROM owner_requests ORDER BY id DESC LIMIT 200');

// Statuses come back from ai/requests.md: [{ id, status, task, note }]. Unknown ids and statuses are ignored.
export async function applyStatuses(list = []) {
  let n = 0;
  for (const s of Array.isArray(list) ? list : []) {
    const id = +s.id, status = String(s.status || '').toLowerCase();
    if (!Number.isInteger(id) || !STATUSES.includes(status)) continue;
    const r = await run('UPDATE owner_requests SET status = ?, task = ?, note = ?, updated_at = ? WHERE id = ?', status, String(s.task || '').slice(0, 40), scrub(s.note).slice(0, 300), now(), id);
    n += r.changes;
  }
  return { updated: n };
}

