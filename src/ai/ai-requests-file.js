// The public file side of the owner's "Ask AI" box (ASK-01): scrubbing, and reading and writing
// ai/requests.md. No database here, so scripts/ai-requests.mjs (the workflow) can use it on its own.
export const STATUSES = ['new', 'queued', 'in progress', 'done', 'declined'];

// What may never reach a public file: email addresses, phone numbers, and long key-like strings.
export function scrub(text) {
  return String(text || '')
    .replace(/\b(?=[A-Za-z0-9_\-]{24,}\b)(?=[^\s]*\d)(?=[^\s]*[A-Za-z])[A-Za-z0-9_\-]+\b/g, '[key-like text removed]')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email removed]')
    .replace(/\+?\d[\d\s().-]{8,}\d/g, '[number removed]')
    .replace(/\s+\n/g, '\n').trim();
}

// The file the assistants read. One block per request, newest last, so a request keeps its place.
const LINE = /^### R-(\d+) · (new|queued|in progress|done|declined)(?: · ([A-Z0-9-]+))?$/;
export function parseFile(md = '') {
  const out = new Map(); let cur = null;
  for (const l of String(md).split('\n')) {
    const m = l.match(LINE);
    if (m) { cur = { id: +m[1], status: m[2], task: m[3] || '', text: [], note: '' }; out.set(cur.id, cur); continue; }
    if (!cur) continue;
    const n = l.match(/^- Note: (.*)$/);
    if (n) cur.note = n[1]; else if (l.startsWith('> ')) cur.text.push(l.slice(2));
  }
  for (const r of out.values()) r.text = r.text.join('\n');
  return out;
}
export const HEADER = `# Owner requests (Admin → AI team → Ask AI)

Every assistant reads this file at the start of each session (AGENTS.md, step 1). New requests arrive here from
Admin through .github/workflows/ai-requests.yml. For each one: queue it as a row in AI_HANDOFF.md (or explain
why not), then change its heading to the status and the row's ID, for example \`### R-3 · queued · UX-02\`, and
add a "- Note:" line. Statuses: new, queued, in progress, done, declined. The statuses go back to Admin.

This file is public: the text is scrubbed of emails, phone numbers and key-like strings before it is saved.
`;
// Merges the server's requests into the file: new ones are added; the file's own status, task and note win.
export function mergeFile(md, rows) {
  const have = parseFile(md);
  for (const r of rows) if (!have.has(r.id)) have.set(r.id, { id: r.id, status: 'new', task: '', text: scrub(r.text), note: '' });
  const body = [...have.values()].sort((a, b) => a.id - b.id).map(r =>
    `### R-${r.id} · ${r.status}${r.task ? ' · ' + r.task : ''}\n${r.text.split('\n').map(x => '> ' + x).join('\n')}${r.note ? '\n- Note: ' + r.note : ''}\n`).join('\n');
  return HEADER + '\n' + (body || '_No requests yet._\n');
}
