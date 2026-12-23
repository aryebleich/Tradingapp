// The account-opening helper (ACCT-02): the customer types their details once, in Brightolio's own fields, and
// Alpaca's sign-up opens beside them with the next answer ready to paste. A web page can't type into another
// company's site, so the paste is the customer's.
// Privacy: nothing here is ever sent to Brightolio's server. The details are encrypted with a key that this browser
// keeps and won't hand out (AES-GCM, not extractable), and are deleted after 7 days, at sign-out, once the account
// is linked, or with "Delete my details". The Social Security number, ID and password are never asked for here.
const DB = 'bo-open', KEEP = 7 * 864e5;
let mem = null; // when the browser has no storage (private window): kept until the page closes

const idb = () => new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked')); });
const tx = async (mode, fn) => { const d = await idb(); try { return await new Promise((ok, no) => { const t = d.transaction('s', mode), q = fn(t.objectStore('s')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); } };
export async function saveDetails(v) {
  mem = v;
  try {
    let key = await tx('readonly', s => s.get('key'));
    if (!key) { key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); await tx('readwrite', s => s.put(key, 'key')); }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(v)));
    await tx('readwrite', s => s.put({ iv, box, at: Date.now() }, 'data'));
  } catch { /* stays in memory only */ }
}
export async function loadDetails() {
  try {
    const d = await tx('readonly', s => s.get('data')); if (!d) return mem;
    if (Date.now() - d.at > KEEP) { await clearDetails(); return null; }
    const key = await tx('readonly', s => s.get('key'));
    return (mem = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.iv }, key, d.box))));
  } catch { return mem; }
}
export async function clearDetails() { mem = null; try { await tx('readwrite', s => s.clear()); } catch { /* nothing kept */ } }

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// name, label, input attributes, required
export const FIELDS = [
  ['givenName', 'Legal first name', 'autocomplete="given-name" maxlength="50"', 1], ['familyName', 'Legal last name', 'autocomplete="family-name" maxlength="50"', 1],
  ['email', 'Email', 'type="email" autocomplete="email" maxlength="120"', 1], ['phone', 'Mobile phone', 'type="tel" autocomplete="tel" maxlength="20"', 1],
  ['dob', 'Date of birth', 'type="date" autocomplete="bday"', 1], ['street', 'Home address (not a PO box)', 'autocomplete="address-line1" maxlength="100"', 1],
  ['unit', 'Apartment or unit (optional)', 'autocomplete="address-line2" maxlength="20"', 0], ['city', 'City', 'autocomplete="address-level2" maxlength="60"', 1],
  ['state', 'State', 'autocomplete="address-level1" maxlength="40"', 1], ['zip', 'ZIP code', 'inputmode="numeric" autocomplete="postal-code" maxlength="10"', 1],
  ['employer', 'Employer (optional)', 'autocomplete="organization" maxlength="80"', 0], ['job', 'Job title (optional)', 'autocomplete="organization-title" maxlength="80"', 0],
];
const usDate = v => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? `${m[2]}/${m[3]}/${m[1]}` : v; };
export const answers = v => FIELDS.filter(([k]) => v?.[k]).map(([k, label]) => ({ k, label: label.replace(/ \(.*\)$/, ''), value: k === 'dob' ? usDate(v[k]) : v[k] }));
export function problem(v, today = new Date()) {
  for (const [k, label, , need] of FIELDS) if (need && !String(v[k] || '').trim()) return `Please fill in: ${label.replace(/ \(.*\)$/, '')}`;
  if (!/^\S+@\S+\.\S+$/.test(v.email)) return 'Please check the email address';
  if (v.phone.replace(/\D/g, '').length < 10) return 'Please check the phone number';
  if (/\bp\.?\s*o\.?\s*box\b/i.test(v.street)) return 'Alpaca needs a home address, not a PO box';
  const d = new Date(v.dob + 'T00:00:00Z'), a = new Date(Date.UTC(today.getUTCFullYear() - 18, today.getUTCMonth(), today.getUTCDate()));
  if (!(d <= a) || d.getUTCFullYear() < 1900) return 'You must be 18 or older to open an account. Please check the date of birth';
  return '';
}
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = Object.assign(document.createElement('textarea'), { value: text }); document.body.append(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); return ok;
  }
}
// Alpaca's page in a window beside this one (a new tab on a phone). false: the browser blocked it.
export function openBeside(url) {
  const wide = screen.availWidth >= 1000, w = Math.min(760, Math.round(screen.availWidth * 0.55));
  const o = window.open(url, 'alpaca-signup', wide ? `popup,width=${w},height=${screen.availHeight - 60},left=${screen.availWidth - w},top=0` : '');
  if (o) { try { o.opener = null; } catch { /* already on Alpaca's site */ } }
  return !!o;
}

// Draws the helper in box. H: act. o: { url, button (Alpaca's button as HTML), email, next() }.
export async function openHelper(box, H, o) {
  let v = await loadDetails(), at = v?.step || 0;
  const bar = n => `<ol class="ao-bar" aria-label="Step ${n + 1} of 3">${['Your details', 'Apply at Alpaca', 'Submitted'].map((t, i) => `<li class="${i < n ? 'done' : i === n ? 'on' : ''}"${i === n ? ' aria-current="step"' : ''}>${t}</li>`).join('')}</ol>`;
  const lock = '<p class="ao-lock"><b>Encrypted in this browser only.</b> Your details never reach Brightolio and are deleted after 7 days.</p>';
  const go = async (n, more = {}) => { at = n; v = { ...v, ...more, step: n }; await saveDetails(v); draw(); box.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  const wipe = () => { const b = box.querySelector('[data-wipe]'); if (b) b.onclick = async () => { await clearDetails(); v = null; at = 0; draw(); }; };
  const start = () => {
    box.innerHTML = `<h2>Open your account at Alpaca</h2><p class="mu">Fill in your details once. We open Alpaca's application beside this page and hand you each answer, one tap at a time.</p>
      <div class="alpc-act">${o.button}</div><p class="mu small-print">Prefer to do it yourself? <a href="${o.url}" target="_blank" rel="noopener">Go straight to Alpaca</a>.</p>`;
    box.querySelector('button').onclick = () => { v = { email: o.email || '' }; at = 0; form(); };
  };
  const form = () => {
    box.innerHTML = `${bar(0)}<h2>Your details</h2>${lock}<form class="ao-form" novalidate>${FIELDS.map(([k, l, a]) => `<label>${l}<input name="${k}" ${a} value="${esc(v?.[k])}"></label>`).join('')}
      <div class="ao-foot"><button>Continue</button>${v?.givenName ? '<button type="button" class="ghost" data-wipe>Delete my details</button>' : ''}</div><div class="err" role="alert"></div></form>`;
    const f = box.querySelector('form');
    f.onsubmit = async e => {
      e.preventDefault();
      const d = Object.fromEntries([...new FormData(f)].map(([k, x]) => [k, String(x).trim()])), bad = problem(d);
      box.querySelector('.err').textContent = bad;
      if (!bad) await go(1, { ...d, done: [] });
    };
    wipe(); f.querySelector('input').focus({ preventScroll: true });
  };
  const apply = () => {
    const list = answers(v), done = new Set(v.done || []), next = list.find(a => !done.has(a.k));
    box.innerHTML = `${bar(1)}<h2>Apply at Alpaca</h2><p class="mu">Open Alpaca's application, then copy each answer here and paste it there. The order can differ; tap any answer to copy it.</p>
      <div class="alpc-act"><button type="button" data-open class="${v.opened ? 'ghost' : ''}">${v.opened ? "Open Alpaca's application again" : "Open Alpaca's application"}</button></div><p class="mu" data-blocked hidden>Your browser blocked the window. <a href="${o.url}" target="_blank" rel="noopener">Open Alpaca here</a>.</p>
      <div class="ao-next">${next ? `<div><span class="mu">Next: ${esc(next.label)}</span><b data-no-tr>${esc(next.value)}</b></div><button type="button" data-copy="${next.k}">Copy</button>` : '<div><b>All answers copied</b><span class="mu">Finish the last questions at Alpaca.</span></div>'}</div>
      <ul class="ao-list">${list.map(a => `<li><button type="button" class="ghost ${done.has(a.k) ? 'done' : ''}" data-copy="${a.k}"><span>${esc(a.label)}</span><b data-no-tr>${esc(a.value)}</b><i>${done.has(a.k) ? 'Copied' : 'Copy'}</i></button></li>`).join('')}</ul>
      <p class="ao-lock"><b>Type these only at Alpaca:</b> your Social Security number, your ID and your new password. Brightolio never asks for them here.</p>
      <div class="ao-foot"><button type="button" data-sent>I submitted my application</button><button type="button" class="ghost" data-back>Edit my details</button><button type="button" class="ghost" data-wipe>Delete my details</button></div><p class="sr-only" aria-live="polite" data-say></p>`;
    box.querySelector('[data-open]').onclick = async () => { const ok = openBeside(o.url); v = { ...v, opened: true }; await saveDetails(v); if (ok) draw(); else box.querySelector('[data-blocked]').hidden = false; };
    box.querySelectorAll('[data-copy]').forEach(b => (b.onclick = async () => {
      const a = list.find(x => x.k === b.dataset.copy), big = !!b.closest('.ao-next');
      if (!(await copyText(a.value))) { b.closest('.ao-next, li').querySelector('b').style.userSelect = 'all'; box.querySelector('[data-say]').textContent = 'Could not copy. Select the text instead.'; return; }
      done.add(a.k); v = { ...v, done: [...done] }; await saveDetails(v); draw();
      box.querySelector('[data-say]').textContent = `${a.label} copied`; (big ? box.querySelector('.ao-next button') : box.querySelector(`li [data-copy="${a.k}"]`))?.focus({ preventScroll: true });
    }));
    box.querySelector('[data-sent]').onclick = async () => { await go(2); o.next?.(); };
    box.querySelector('[data-back]').onclick = () => go(0);
    wipe();
  };
  const sent = () => {
    box.innerHTML = `${bar(2)}<h2>Application submitted</h2><p class="mu">Alpaca reviews it and emails you its decision. When your account is approved, come back here and authorize Brightolio in the next step.</p>
      <div class="ao-foot"><button type="button" class="ghost" data-back>Back to my answers</button><button type="button" class="ghost" data-wipe>Delete my details</button></div>`;
    box.querySelector('[data-back]').onclick = () => go(1); wipe();
  };
  const draw = () => (!v ? start() : at === 1 ? apply() : at === 2 ? sent() : v.givenName ? form() : start());
  draw();
}
