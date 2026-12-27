// ACCT-01: Admin → Users → Account check. Says for each sign-up whether a real person, a tester or a bot
// most likely opened it, and whether it was made in the Android app or on the website,
// from what is already stored, and says why, plus a safety check of every admin and Google account. The labels are
// hints for a person to read: nothing is locked, changed or deleted here, and only admins can open it.
import { all } from '../core/db.js';
import { adminByEmail, canonicalEmail, isAdminEmail } from '../core/auth.js';
import { isAdminPhone } from './site.js';
import { signupFrom } from '../core/signupfrom.js';

const DAY = 864e5, OWN = new Set(['paper-check@brightolio.invalid', 'load-test@brightolio.invalid']);
const TEST_DOMAIN = /@(?:[^@]*\.)?(?:example\.(?:com|org|net)|test|invalid|localhost|mailinator\.com|guerrillamail\.com|yopmail\.com|tempmail\.com|10minutemail\.com|sharklasers\.com|trashmail\.com)$/i;
const TEST_NAME = /^(?:test|tester|testing|qa|demo|smoke|e2e|bot|dummy|fake|load|user)[-_.+]?\d*(?:[-_.+].*)?$/i;
const PHONE_ONLY = /@phone\.invalid$/i;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** One account's label and the reasons for it. `f` holds the facts read below. */
export function judge(f) {
  if (OWN.has(f.email)) return { label: 'own', why: ['Made by Brightolio itself for its automatic checks'] };
  if (f.admin) return { label: 'admin', why: [] };
  const good = [], bad = [];
  if (f.paid) good.push('Has a paid plan or a card on file');
  if (f.brokers) good.push('Connected a brokerage');
  if (f.phone) good.push('Confirmed a phone number');
  if (f.google) good.push('Signed in with Google');
  else if (f.github) good.push('Signed in with GitHub');
  if (f.days > 1) good.push(`Signed in on ${f.days} different days`);
  if (f.trades) good.push(plural(f.trades, 'trade'));
  const [name] = f.email.split('@'), phoneOnly = PHONE_ONLY.test(f.email);
  if (!phoneOnly && TEST_DOMAIN.test(f.email)) bad.push('The email address is a test or throwaway one');
  else if (!phoneOnly && TEST_NAME.test(name)) bad.push('The email name looks like a test');
  if (f.from === 'script') bad.unshift('Opened by a program, not a browser or the app');
  if (f.sameNetwork > 2) bad.push(`${f.sameNetwork} accounts signed up from the same network within a day`);
  if (!f.trades && f.days <= 1 && f.age > 2 * DAY) bad.push('Never came back or tried anything');
  const testAddress = bad.some(b => b.startsWith('The email')), strong = f.paid || f.brokers || f.phone;
  const label = f.from === 'script' && !strong ? 'bot' : testAddress && !strong ? 'test' : strong || (good.length && !bad.length) || good.length > 1 + bad.length ? 'real' : bad.length > 1 && !good.length ? 'bot' : 'unsure';
  return { label, why: [...bad, ...good] };
}

const LABELS = { admin: 'Admin', real: 'Real person', unsure: 'Not sure', test: 'Tester', bot: 'Bot', own: 'Our own check account' };
const FROM = { app: 'Android app', web: 'Website', script: 'A program', own: 'Brightolio itself', text: 'Text message', call: 'Phone call' }, NEAR = 10 * 60e3;
/** Where an account was opened: recorded since 2026-12-25; before that, a guess from what happened in its first 10 minutes. */
export function openedWith({ email, joined, detail, events = [], devices = [] }) {
  if (OWN.has(email)) return { id: 'own', text: FROM.own };
  const has = k => events.some(e => e.event === k); if (has('sms_signup')) return { id: 'text', text: FROM.text }; if (has('hotline_signup')) return { id: 'call', text: FROM.call };
  const near = t => Math.abs(t - joined) < NEAR, handed = events.some(e => e.event === 'app_handoff' && near(e.at)) || events.some(e => e.event === 'login' && near(e.at) && /"via":"android"/.test(e.detail || ''));
  let kept = null; try { kept = JSON.parse(detail || '{}').from; } catch {}
  if (kept && !(kept === 'web' && handed)) return { id: kept, text: FROM[kept] || 'Unknown' };
  const first = devices.find(d => near(d.created_at)), id = handed ? 'app' : first ? signupFrom(first.ua) : null;
  return id ? { id, text: `${FROM[id]} (likely)` } : { id: null, text: 'Unknown' };
}

export async function accountCheck(now = Date.now()) {
  const count = async sql => new Map((await all(sql).catch(() => [])).map(r => [r.user_id, r.n]));
  const [users, events, brokers, tokens, fills, papers, sessions, devices] = await Promise.all([
    all('SELECT id, email, role, plan, plan_status, stripe_customer, google_sub, github_id, email_verified, phone, phone_verified, totp_enabled, created_at FROM users ORDER BY id DESC LIMIT 2000'),
    all("SELECT user_id, event, detail, ip, at FROM audit_log WHERE event IN ('register', 'google_linked', 'github_linked', 'sms_signup', 'hotline_signup', 'app_handoff', 'admin_unproven_removed') OR (event LIKE 'login%' AND event != 'login_failed' AND at > ?) ORDER BY id DESC LIMIT 50000", now - 180 * DAY),
    count('SELECT user_id, COUNT(*) n FROM credentials GROUP BY user_id'), count('SELECT user_id, COUNT(*) n FROM api_tokens GROUP BY user_id'),
    count('SELECT user_id, COUNT(*) n FROM fills GROUP BY user_id'), count('SELECT user_id, COUNT(*) n FROM paper_orders GROUP BY user_id'),
    all('SELECT user_id, COUNT(*) n, COUNT(DISTINCT ip) nets FROM sessions WHERE expires_at > ? AND mfa_pending = 0 GROUP BY user_id', now).then(r => new Map(r.map(x => [x.user_id, x]))),
    all('SELECT user_id, ua, created_at FROM sessions ORDER BY created_at').then(r => { const m = new Map(); for (const x of r) m.set(x.user_id, [...(m.get(x.user_id) || []), x]); return m; }),
  ]);
  const by = new Map(), signups = new Map();
  for (const e of events) {
    if (!by.has(e.user_id)) by.set(e.user_id, []);
    by.get(e.user_id).push(e);
    if (e.event === 'register' && e.ip) { if (!signups.has(e.ip)) signups.set(e.ip, []); signups.get(e.ip).push(e.at); }
  }
  const spellings = new Map(); for (const u of users) { const c = canonicalEmail(u.email); spellings.set(c, (spellings.get(c) || 0) + 1); }
  const rows = users.map(u => {
    const ev = by.get(u.id) || [], reg = ev.find(e => e.event === 'register'), logins = ev.filter(e => e.event.startsWith('login'));
    const how = ev.some(e => e.event === 'sms_signup') ? 'Text message' : ev.some(e => e.event === 'hotline_signup') ? 'Phone call'
      : /"google"/.test(reg?.detail || '') ? 'Google' : /"github"/.test(reg?.detail || '') ? 'GitHub' : reg ? 'Email and password' : 'Not recorded';
    const made = openedWith({ email: u.email, joined: u.created_at, detail: reg?.detail, events: ev, devices: devices.get(u.id) });
    const j = judge({
      from: made.id,
      email: u.email, admin: u.role === 'admin', paid: !!u.stripe_customer || u.plan_status === 'trialing', brokers: brokers.get(u.id) || 0, phone: !!u.phone_verified,
      google: !!u.google_sub, github: !!u.github_id, trades: (fills.get(u.id) || 0) + (papers.get(u.id) || 0), age: now - u.created_at,
      days: new Set([u.created_at, ...logins.map(e => e.at)].map(t => Math.floor(t / DAY))).size,
      sameNetwork: reg?.ip ? signups.get(reg.ip).filter(t => Math.abs(t - reg.at) < DAY).length : 0,
    });
    return { id: u.id, email: u.email, how, made: made.text, joined: u.created_at, lastSignIn: logins[0]?.at || null, label: j.label, labelText: LABELS[j.label], why: j.why };
  });
  // Every admin and every account linked to Google: what it can reach, and anything that needs a look.
  const removed = u => u.role !== 'admin' && (by.get(u.id) || []).some(e => e.event === 'admin_unproven_removed');
  const safety = users.filter(u => u.role === 'admin' || u.google_sub || removed(u)).slice(0, 200).map(u => {
    const s = sessions.get(u.id), look = [], admin = u.role === 'admin', keys = tokens.get(u.id) || 0;
    if (admin && !isAdminEmail(u.email) && !(u.phone_verified && isAdminPhone(u.phone))) look.push('Is an admin but is not on the admin list. Remove admin access if you did not give it.');
    else if (admin && !adminByEmail(u) && !(u.phone_verified && isAdminPhone(u.phone))) look.push('Has admin access, but never proved it owns this address. If it is not yours, remove admin access.');
    if (removed(u)) look.push('Admin access was taken off this account on December 25, because it never proved it owns the address. If it is yours, press Make admin in the list below.');
    if (admin && !u.totp_enabled) look.push('No two-factor code. Turn it on in Settings → Sign-in and security.');
    if (spellings.get(canonicalEmail(u.email)) > 1) look.push('Another account uses a different spelling of the same address.');
    if (s?.nets > 3) look.push(`Signed in from ${s.nets} different networks. If that is not you, use Details → Sign out everywhere.`);
    return { id: u.id, email: u.email, role: admin ? 'Admin' : 'Member', google: !!u.google_sub, facts: [u.google_sub ? 'Linked to Google' : 'Not linked to Google', `Signed in on ${plural(s?.n || 0, 'device')}`,
      plural(brokers.get(u.id) || 0, 'saved connection'), plural(keys, 'API key')], look };
  });
  const n = k => rows.filter(r => r.label === k).length, week = rows.filter(r => r.label !== 'own' && now - r.joined < 7 * DAY).length;
  return {
    title: 'Account check', about: 'A best guess at who opened each account: a real person, a tester or a bot. These are hints, not proof, and nothing is locked or deleted. App or website is recorded for accounts opened from December 25 on; for older ones it is a guess, or Unknown.',
    stats: [['Real people', n('real')], ['Testers', n('test')], ['Bots', n('bot')], ['Not sure', n('unsure')], ['Our own checks', n('own')], ['New in 7 days', week]],
    filters: [['', 'All'], ['real', LABELS.real], ['unsure', LABELS.unsure], ['test', LABELS.test], ['bot', LABELS.bot]],
    columns: ['Account', 'Result', 'Why', 'Made with', 'Signed up with', 'Joined', 'Last sign-in'], rows: rows.slice(0, 500),
    safetyTitle: 'Admin and Google accounts', safetyOk: 'Nothing to look at', safety, empty: 'No accounts match.', never: 'Not since joining', limit: rows.length > 500 ? 'Showing the newest 500.' : '',
  };
}
