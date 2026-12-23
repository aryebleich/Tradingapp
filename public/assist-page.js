// Brightolio Assist (ASSIST-01): the one script the Android app runs on Alpaca's pages, after the member taps "Allow".
// It is a single function, called as (assistPage)(command) with evaluateJavascript, and it only returns a value: it
// leaves nothing behind on the page and opens no way for the page to call the app. The app ships this file inside the
// APK and never loads it from a server.
//   { op: 'look' }                  which step this is, which fields could be filled, how many are private
//   { op: 'fill', values: {...} }   types the given values into empty, matching fields
// What it never does, by construction (test/assist.test.js checks this file for it):
//   - it presses nothing, ticks nothing and submits nothing;
//   - private fields (Social Security number, tax ID, password, sign-in code, ID, card, signature, files, ticks) are
//     only counted: their labels and contents are neither read out nor filled;
//   - it never returns what is written in any field.
(function assistPage(cmd) {
  if (location.protocol !== 'https:' || location.hostname !== 'app.alpaca.markets' || window.top !== window) return { ok: false, why: 'not-alpaca' };
  const norm = s => String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-*:]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const PRIVATE = /\bssn\b|social security|\bitin\b|\btin\b|tax ?(payer)? ?(id|identification)|\bpass ?word\b|\bpass ?code\b|\bpin\b|passport|licen[cs]e|\bid (number|document|card)\b|government id|(one.?time|verification|security|authenticat\w*|sign.?in|log.?in|login|mfa|2fa|sms|confirmation|backup|recovery|\d.?digit) ?code|\botp\b|\btotp\b|signature|sign here|initials|\bagree|consent|certif|card number|\bcvv\b|\bcvc\b|routing|account number|secret|api key/;
  const RULES = [
    ['givenName', /\b(first|given|legal first) name\b/, /given-name/], ['familyName', /\b(last|family|legal last) name\b|surname/, /family-name/],
    ['email', /\be ?mail\b/, /^(username |section-\w+ )?email$/], ['phone', /\b(phone|mobile|cell)\b/, /^tel/], ['dob', /date of birth|birth ?date|birthday|\bdob\b/, /^bday$/],
    ['unit', /\b(apartment|apt|unit|suite|address( line)? ?2|line 2)\b/, /address-line2/], ['street', /\bstreet\b|\b(home|physical|residential|legal)? ?address( line)?( ?1)?\b/, /street-address|address-line1/],
    ['city', /\bcity\b|\btown\b/, /address-level2/], ['zip', /\bzip\b|postal ?code/, /postal-code/], ['state', /\bstate\b|province/, /address-level1/],
    ['employer', /\bemployer\b|company name/, /^organization$/], ['jobTitle', /\bposition\b|job title|occupation/, /organization-title/], ['employment', /employment status|\bemployment\b/, null],
    ['liquid', /liquid/, null], ['worth', /net worth/, null], ['income', /annual income|yearly income|household income|\bincome\b/, null], ['source', /funding source|source of (funds|wealth)|account funding/, null],
    ['amount', /^(deposit |transfer )?amount\b/, null],
  ];
  const seen = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && c.display !== 'none'; };
  const labelOf = e => norm([e.getAttribute('aria-label'), ...[...(e.labels || [])].map(l => l.textContent), ...(e.getAttribute('aria-labelledby') || '').split(' ').filter(Boolean).map(i => document.getElementById(i)?.textContent), e.getAttribute('placeholder'), e.name, e.id].filter(Boolean).join(' | '));
  const kindOf = e => {
    const type = norm(e.getAttribute('type') || 'text'), ac = String(e.getAttribute('autocomplete') || '').toLowerCase(), label = labelOf(e);
    if (/password|file|checkbox|radio|hidden|submit|button|image|reset/.test(type) || /password|one-time-code|^cc-/.test(ac) || PRIVATE.test(label)) return 'private';
    if (e.maxLength > 0 && e.maxLength <= 2 && !/state/.test(label)) return 'private'; // the single boxes of a sign-in code
    for (const [k, , a] of RULES) if (a && ac && a.test(ac)) return k;
    for (const [k, r] of RULES) if (r.test(label)) return k === 'amount' && !/\/funding\/deposit/.test(location.pathname) ? null : k;
    return null;
  };
  // A page's step, from its address first, then its headings.
  const path = location.pathname, head = norm([...document.querySelectorAll('h1,h2,h3,legend')].filter(seen).map(h => h.textContent).join(' | ')).slice(0, 2000);
  const step = /\/oauth/.test(path) ? 'connect' : /\/funding\/deposit/.test(path) ? 'deposit' : /\/funding/.test(path) ? 'funding' : /\/documents/.test(path) ? 'documents' : /\/transfers?\b|acats?/.test(path) ? 'transfer' : /\/signup/.test(path) ? 'signup' : /\/login|\/signin/.test(path) ? 'signin'
    : (/two.?factor|multi.?factor|verification code|authenticator/.test(head) && 'mfa') || (/account type|individual or business/.test(head) && 'type') || (/identity|selfie|biometric/.test(head) && 'identity')
    || (/disclosure|affiliat/.test(head) && 'disclosures') || (/employment/.test(head) && 'employment') || (/financial|net worth|income/.test(head) && 'financial') || (/agreement/.test(head) && 'agreements')
    || (/basic info|address|tax resident|personal/.test(head) && 'basic') || (/submitted|under review|pending/.test(head) && 'submitted') || (/approved/.test(head) && 'approved') || 'other';
  const found = [...document.querySelectorAll('input,select,textarea')].filter(e => seen(e) && !e.disabled && !e.readOnly).map(e => ({ e, k: kindOf(e) }));
  const secret = found.filter(f => f.k === 'private').length, open = found.filter(f => f.k && f.k !== 'private');
  // A sign-in code on the page: Assist stops. It types nothing at all until that page is gone.
  const code = step === 'mfa' || !!document.querySelector('input[autocomplete="one-time-code"]') || /(6|six).?digit code|verification code|authenticator app/.test(head);
  if (cmd?.op === 'look') return { ok: true, pause: code, step, fields: [...new Set(open.map(f => f.k))], private: secret, unknown: found.filter(f => !f.k).length };
  if (cmd?.op !== 'fill') return { ok: false, why: 'unknown-command' };
  if (code) return { ok: false, why: 'code-page' };

  const money = s => { const m = [...String(s).toLowerCase().replace(/,/g, '').matchAll(/\$?\s*(\d+(?:\.\d+)?)\s*(k|m|thousand|million)?/g)].map(x => +x[1] * ({ k: 1e3, thousand: 1e3, m: 1e6, million: 1e6 }[x[2]] || 1)); return !m.length ? null : m.length > 1 ? [m[0], m[1]] : /under|less|below|up to|</.test(String(s).toLowerCase()) ? [0, m[0]] : [m[0], Infinity]; };
  const WORDS = { employed: /^(employed|full.?time)/, 'self-employed': /self/, student: /student/, retired: /retired/, 'not employed': /^(unemployed|not employed)/, 'job income': /employment|salary|job|wages/, savings: /saving/, investments: /investment/, 'business income': /business/, 'family or inheritance': /famil|inherit|gift/ };
  // The one option that clearly fits; none when it is a judgement call, so the member picks.
  const choose = (sel, k, v) => {
    const o = [...sel.options].filter(x => !x.disabled && x.value !== ''), t = norm(v), text = x => norm(x.textContent);
    let hit = o.filter(x => text(x) === t || norm(x.value) === t);
    if (!hit.length && WORDS[String(v).toLowerCase()]) hit = o.filter(x => WORDS[String(v).toLowerCase()].test(text(x)));
    if (!hit.length && ['income', 'worth', 'liquid'].includes(k)) { const r = money(v); hit = r ? o.filter(x => { const y = money(x.textContent); return y && y[0] <= r[0] + 1 && y[1] >= r[1] - 1; }) : []; }
    return hit.length === 1 ? hit[0].value : null;
  };
  const set = (e, v) => {
    const proto = e.tagName === 'SELECT' ? HTMLSelectElement : e.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(e, v); // the way React notices
    for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true }));
    e.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
  };
  const filled = [], left = [], done = new Set();
  for (const { e, k } of open) {
    const v = cmd.values?.[k]; if (v == null || v === '' || done.has(k)) continue;
    if (e.value !== '') { done.add(k); continue; } // never write over what the member typed
    const w = e.tagName === 'SELECT' ? choose(e, k, v) : k === 'dob' && e.type !== 'date' ? String(v).replace(/^(\d{4})-(\d\d)-(\d\d)$/, '$2/$3/$1') : e.getAttribute('role') === 'combobox' || e.getAttribute('aria-haspopup') ? null : String(v).slice(0, 200);
    if (w == null) { left.push(k); continue; }
    set(e, w); done.add(k); filled.push(k);
  }
  return { ok: true, step, filled, left: [...new Set(left)], private: secret };
})
