import { accountPlanSuffix, unlockLabel } from './paid-controls.js';
// Where things are (public/):
//   app.html, app.js   the app's page and its core: sign-in, menu, page switching, shared helpers
//   pages/             one file per area of the app (trading, strategies, AI studio, admin, ...)
//   chart.js, i18n.js  the price chart and languages, used everywhere
//   i18n/              translations
//   index.html, yi.html, terms.html ...   the public website; site.js, site.css, chartstates.js
//   sw.js              keeps files on the device so repeat visits open at once
// Brightolio single-page client. Hash routes, no framework.
import { isOff, watchLinks, OFF_PAGE } from './sections.js'; // SECT-01
import { withShedRetry, SHED_TEXT, fetchWithin } from './shed-retry.js';
import { guardRender, startFreezeGuard } from './freeze-guard.js';
import { chartStates, RICH_STATES, richStates, blendedColors } from './chartstates.js';
import { registerProtect, getPasskey } from './pages/protect.js';
import { registerAddons } from './pages/addons.js';
import * as OD from './pages/orderdesk.js';
import { riskSlot, liveChecks } from './riskpreview.js';
import * as OK from './orderkit.js';
import { canTap } from './orderprefs.js';
import { isFinal, stateKey, stateName, trailStop } from './order-core.js';
import { stageButton, stageSlot, wireStage } from './pages/staging.js';
import { bracketHtml, wireBracket, supported as canBracket } from './pages/brackets.js';
import { marketStatus, marketState } from './market-calendar.js';
import { whenHtml, wireWhen, reviewAndSchedule } from './pages/when.js';
import { startBell } from './pages/bell.js';
import { registerStart } from './pages/start.js';
import { initSearch } from './pages/search.js';
import * as SYNC from './sync.js'; // A-10
import { wireQuickAdd } from './quickadd.js'; // A-08
import * as HC from './home-cards.js'; // MB-07
import * as TB from './tabbar.js'; // MB-08: the bar at the bottom of a phone
import { addSteps, drawTools } from './symlinks.js'; // LINK-01: the next step for the same symbol
import * as DP from './display.js'; // U-09: text size, spacing, contrast, motion
import * as CMD from './pages/commands.js';
import * as HELD from './held-watch.js';
import * as FX from './fx.js';
import * as HK from './pages/hotkeys.js';
import { attachGlossary } from './pages/glossary.js';
import { startI18n, setLang as setLangHere, LANGS, current as currentLang } from './i18n.js';
// A language choice: switches the page at once, and is saved to the account when signed in.
const setLang = async l => { await setLangHere(l); if (ME) fetch('/api/prefs/lang', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify({ value: l }) }).catch(() => {}); };
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
// Links built from outside data (news, filings, feeds) may only open http(s) addresses.
const safeUrl = u => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '#');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Formatters are built once: toLocaleString with options builds a new one on every call (PERF-03).
const MONEY_FMT = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = x => (x < 0 ? '-$' : '$') + MONEY_FMT.format(Math.abs(+x || 0));
const pct = (x, d = 1) => (isFinite(x) ? (x > 0 ? '+' : '') + (+x).toFixed(d) + '%' : '-');
const num = (x, d = 2) => (isFinite(x) ? (+x).toFixed(d) : '-');
const cls = x => (x > 0 ? 'pos' : x < 0 ? 'neg' : '');
const date = t => new Date(t).toLocaleString();

// Pages open at once on a repeat visit: while a page is being drawn, data it read in the last 10
// minutes is used right away and fetched again in the background; if anything changed, the page is
// drawn again quietly. Saving anything (any request that is not a read) empties this memory.
// The memory also survives closing the app (this browser only, for the signed-in user, emptied on
// sign-out): opening the app shows the last numbers at once while fresh ones load.
// The background loader (see prefetchAll): a hidden copy of the app that opens every section once,
// only reads, and hands every answer to the visible app.
const PREFETCH = window.parent !== window && new URLSearchParams(location.search).has('prefetch');
if (PREFETCH) Object.assign(window, { alert: () => {}, confirm: () => false, prompt: () => null });
const SWR = new Map(), SWR_SKIP = /^\/(auth|positions\/held|alpaca\/stream|notifications|admin\/agents|sponsored|alpaca\/data\/bars|chart\/drawings|sync|newsfeed)/; // charts keep their own copy (chart-data.js)
const KEEP_KEY = 'qp_keep', LAST_KEY = 'qp_last';
// P-01: the app opens on the page used last on this device (within 12 hours; Settings can turn it off).
// Only the page's name is kept, never an admin page, and signing out forgets it.
if (!PREFETCH && location.pathname === '/app' && !location.hash && !location.search) try {
  const l = JSON.parse(localStorage.getItem(LAST_KEY) || 'null');
  if (l && localStorage.getItem('qp_home_first') !== '1' && Date.now() - l.at < 432e5 && /^[a-z][a-z0-9/-]{1,40}$/.test(l.r)) history.replaceState(null, '', '/app#/' + l.r);
} catch {}
const keepLast = route => { if (!ME || ME.confirmEmail || AUTH_PAGES.has(route) || /^(admin|start$|logout|assist$|open-account)/.test(route)) return; try { localStorage.setItem(LAST_KEY, JSON.stringify({ r: route, at: Date.now() })); } catch {} };
// Saved numbers on screen while fresh ones load: a small line says from when they are.
const savedNote = { n: 0, at: 0, t: null, failed: false };
function savedStart(at) { if (PREFETCH) return; savedNote.at = savedNote.n++ ? Math.min(savedNote.at, at) : at; savedNote.failed = false; clearTimeout(savedNote.t); savedNote.t = setTimeout(savedDraw, 500); }
function savedEnd(ok) { if (PREFETCH) return; savedNote.n = Math.max(0, savedNote.n - 1); if (!ok) savedNote.failed = true; if (!savedNote.n) { clearTimeout(savedNote.t); savedDraw(); } }
function savedDraw() {
  let el = $('#savedNote'); const show = ME && (savedNote.n > 0 || savedNote.failed) && Date.now() - savedNote.at > 60e3;
  if (!show) return el?.remove();
  if (!el) { el = document.createElement('div'); el.id = 'savedNote'; el.setAttribute('role', 'status'); document.body.append(el); }
  const d = new Date(savedNote.at), same = d.toDateString() === new Date().toDateString();
  el.innerHTML = `<span>Last updated ${esc(d.toLocaleString([], same ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}. ${savedNote.n ? 'Getting new numbers…' : 'New numbers did not load.'}</span>${savedNote.n ? '' : ' <button type="button" class="small ghost">Try again</button>'}`;
  const b = el.querySelector('button'); if (b) b.onclick = () => { savedNote.failed = false; el.remove(); render({ quiet: true }); };
}
let commsFor = null; // the user the SMS and voice drawer was started for
let swrOn = false, swrRedraw = null, keepTimer = null;
// Small saves (seen markers, settings of one area) only forget that area; anything else forgets all.
// Counting a visit changes nothing a page shows, so it must not empty the memory (it did on every page until 2026-12-29).
const LIGHT = /^\/(prefs|watchlists|learn\/ack|sponsored|a\/track)(\/|$)/;
// A-10: another screen changed a topic: what this one remembers of it is read again.
const TOPIC_PATHS = { watchlists: /^\/(watchlists|market\/overview)/, alerts: /^\/alerts/, scans: /^\/scanners/ };
const forgetTopic = t => { const re = TOPIC_PATHS[t] || (t.startsWith('prefs:') ? new RegExp(`^/prefs/${t.slice(6)}`) : null); if (re) for (const k of [...SWR.keys()]) if (re.test(k)) SWR.delete(k); };
const keepLoad = uid => { try { const k = JSON.parse(sessionStorage.getItem(KEEP_KEY) || 'null'); if (!k || k.uid !== uid || Date.now() - k.at > 864e5) return; for (const [p, d, at = k.at, used = 0] of k.e) if (Date.now() - at < 864e5) SWR.set(p, { at, used, data: d, json: JSON.stringify(d), ok: true, p: Promise.resolve(d), kept: true }); } catch {} };
const keepSave = () => { if (keepTimer || PREFETCH) return; /* not put off again and again while the background loader works */ keepTimer = setTimeout(() => { keepTimer = null; if (!ME) return; try { const e = [...SWR].filter(([, v]) => v.ok && v.json.length < 60000).sort((a, b) => (a[1].used || 0) - (b[1].used || 0)).slice(-60).map(([k, v]) => [k, v.data, v.at, v.used || 0]); sessionStorage.setItem(KEEP_KEY, JSON.stringify({ uid: ME.email || ME.phone, at: Date.now(), e })); } catch {} }, 1500); };
const keepClear = () => { SWR.clear(); OK.forgetMine(); try { localStorage.removeItem('qp_pos_start'); } catch { /* private window */ } commsFor = null; document.dispatchEvent(new Event('qp:signout')); try { navigator.serviceWorker?.controller?.postMessage('qp-clear-user'); } catch {} try { sessionStorage.removeItem(KEEP_KEY); localStorage.removeItem('qp_me'); localStorage.removeItem(LAST_KEY); localStorage.removeItem('qp_hdr_scope'); } catch {} };
// Orders sent from any ticket: a toast when they fill, wait or are rejected (public/fx.js).
const ORDER_PATH = /^\/(orders|alpaca\/orders|paper\/orders)$/;
async function api(path, opts = {}, retried) {
  if (retried || !opts.body || (opts.method && opts.method !== 'POST') || !ORDER_PATH.test(path)) return apiOnce(path, opts, retried);
  // The order's result is settled first; the toast and the pause of effects can never change it.
  FX.quiet(true); sentStart(opts.body);
  let r;
  try { r = await apiOnce(path, opts, retried); }
  catch (e) { FX.quiet(false); sentEnd(); FX.orderToast(null, opts.body, e); throw e; }
  FX.quiet(false); sentEnd(); FX.orderToast(r, opts.body);
  followSent(r, path === '/alpaca/orders' ? opts.body.acct || 'alpaca' : r?.routedTo || opts.body.account);
  return r;
}
// P-08: "Sent" shows the moment an order leaves; with no answer after 4 seconds it says so and keeps waiting.
let SENT = null;
function sentStart(b) {
  sentEnd(); const el = FX.toast({ kind: 'info', title: 'Sent', body: `${b.side === 'sell' ? 'Sell' : 'Buy'} ${b.qty ? +b.qty + ' ' : ''}${b.symbol || ''}: waiting for the answer…`, ms: 90000 });
  SENT = { el, t: setTimeout(() => { const s = el?.querySelector('.fx-tb span'); if (s) s.textContent = 'No answer yet. Still checking; there is no need to send it again.'; }, 4000) };
}
function sentEnd() { if (SENT) { clearTimeout(SENT.t); SENT.el?.remove(); SENT = null; } }
// Then each new state of the order, as the brokerage reports it. A practice order already has its answer.
function followSent(r, account) {
  if (!r?.id || !account || account === 'paper' || account === 'smart' || isFinal(stateKey(r.status))) return;
  let first = true;
  OK.follow(api, account, r.id, o => {
    const same = first && ['sent', 'accepted', 'working', 'held'].includes(o.state); first = false; document.dispatchEvent(new CustomEvent('qp:orders', { detail: { account } })); if (same) return;
    FX.toast({ kind: o.state === 'filled' ? 'fill' : o.state === 'rejected' ? 'reject' : 'info', title: `Order ${stateName(o.state).toLowerCase()}`, body: `${o.side === 'sell' ? 'Sell' : 'Buy'} ${o.symbol}: ${o.qty ? `${o.filled || 0} of ${o.qty} filled` : ''}${o.avgPrice ? ` at ${money(o.avgPrice)}` : ''}${o.reason ? `. ${o.reason}` : ''}`, href: '#/orders' });
  }).catch(() => {});
}
async function apiOnce(path, opts = {}, retried) {
  const get = !opts.method && !opts.body;
  if (PREFETCH && !get) throw new Error('Read-only while loading in the background');
  if (PREFETCH && get && SWR.get(path)?.ok && Date.now() - SWR.get(path).at < 60e3) return structuredClone(SWR.get(path).data);
  // Before an order: the second opinion, the user's own habits and the tax, when switched on.
  if (!get && !retried && !opts.checked && opts.body && /^\/(orders|alpaca\/orders)$/.test(path) && (EXTRAS.devil || EXTRAS.coach || EXTRAS.taxticket)) {
    if (!(await (await import('./pages/extras.js')).beforeOrder(shared, opts.body))) throw new Error('The order was not sent.');
  }
  if (!get && ACCTS && !LIGHT.test(path)) ACCTS.at = 0; // a change may have connected or removed an account: the list is read again
  if (!get) { if (LIGHT.test(path)) { const top = path.split('/')[1]; for (const k of [...SWR.keys()]) if (k.split(/[/?]/)[1] === top || (top === 'watchlists' && k.startsWith('/market/overview'))) SWR.delete(k); } else SWR.clear(); }
  else if (!opts.fresh && !SWR_SKIP.test(path)) { // fresh: a decision about an order never rests on a remembered copy
    const hit = SWR.get(path), age = hit ? Date.now() - hit.at : Infinity, used = () => { const h = SWR.get(path); if (h && !PREFETCH) h.used = Date.now(); }; // what the person opened is kept first
    if (hit) used();
    if (hit && age < 3000 && !hit.kept) return structuredClone(await hit.p);
    if (hit && swrOn && (age < 600e3 || hit.kept) && hit.ok) {
      const route = location.hash;
      // Refreshed once in the background; the remembered copy stays until the fresh one arrives.
      if (!hit.refreshing) {
        hit.refreshing = true; savedStart(hit.at); const asked = Date.now();
        apiCall(path, {}).then(d => {
          savedEnd(true);
          const json = JSON.stringify(d);
          if (asked > changedAt) SWR.set(path, { at: Date.now(), used: Date.now(), data: d, json, ok: true, p: Promise.resolve(d) }); keepSave();
          if (json !== hit.json && location.hash === route) { clearTimeout(swrRedraw); swrRedraw = setTimeout(() => location.hash === route && !userBusySince(render.startedAt) && render({ quiet: true }), 150); }
        }).catch(() => { hit.refreshing = false; savedEnd(false); });
      }
      return structuredClone(hit.data);
    }
    const got = structuredClone(await fetchJson(path)); used(); return got;
  }
  if (get || LIGHT.test(path)) return apiCall(path, opts, retried);
  // POS-08: what was read while an order was on its way can still hold the position it closed, so it is forgotten too.
  try { return await apiCall(path, opts, retried); } finally { SWR.clear(); changedAt = Date.now(); }
}
let changedAt = 0; // when the last change finished: an answer asked for before it is never remembered
// A read that is remembered (see above); failures are not remembered.
function fetchJson(path) {
  const e = { at: Date.now(), ok: false };
  e.p = apiCall(path, {}).then(d => { Object.assign(e, { data: d, json: JSON.stringify(d), ok: true }); if (PREFETCH) parent.postMessage({ qpData: [path, d, e.at] }, location.origin); else keepSave(); return d; }, err => { SWR.delete(path); throw err; });
  SWR.set(path, e);
  if (SWR.size > 300) SWR.delete(SWR.keys().next().value);
  return Promise.resolve(e.p);
}
// Maintenance: the banner is never shown any more (owner, 2026-12-03), because maintenance never pauses trading.
function maintenanceBanner(on) {
  let b = document.getElementById('maintBanner');
  if (!on) { b?.remove(); return; }
  if (b) return;
  b = document.createElement('div'); b.id = 'maintBanner'; b.className = 'maint-banner'; b.setAttribute('role', 'status');
  b.textContent = 'Server work is in progress; trading continues as normal.';
  document.body.prepend(b);
}
// Notices for the signed-in user (paused automations): one banner each, with a close button that
// clears the saved notice on the server.
function noticeBanners() {
  const list = ME?.notices || [];
  document.querySelectorAll('.notice-banner').forEach(b => { if (!list.some(n => 'notice-' + n.id === b.id)) b.remove(); });
  for (const n of list) {
    if (document.getElementById('notice-' + n.id)) continue;
    const b = document.createElement('div'); b.id = 'notice-' + n.id; b.className = 'maint-banner notice-banner'; b.setAttribute('role', 'status');
    const t = document.createElement('span'); t.textContent = n.text;
    const x = document.createElement('button'); x.type = 'button'; x.className = 'small ghost'; x.textContent = '×'; x.setAttribute('aria-label', 'Close');
    x.onclick = () => { b.remove(); api('/auth/notice', { method: 'DELETE' }).catch(() => {}); ME.notices = (ME.notices || []).filter(y => y.id !== n.id); };
    b.append(t, x); document.body.prepend(b);
  }
  mfaBanner();
  trialBanner();
  betaBanner();
}
// BETA-01: the beta notice and the tag next to the logo, while the server says so (one switch in Admin removes both).
// Closing the message keeps it closed on this device; the tag stays.
let BETA_CFG = null; // the same notice for sign-in and sign-up
function betaBanner() {
  const b = ME ? ME.beta : BETA_CFG, brand = $('#top .brand'); let shut = false;
  try { shut = localStorage.getItem('qp_beta_closed') === '1'; } catch {}
  let tag = $('.betatag'), bar = $('#betaBar');
  if (!b) { tag?.remove(); bar?.remove(); return; }
  if (!shut) { tag?.remove(); tag = null; } // one notice at a time: the message first, the tag once it is closed
  if (shut && !tag && brand) { tag = document.createElement('span'); tag.className = 'pill betatag'; brand.append(tag); }
  if (tag) { tag.textContent = b.label; tag.title = b.text; }
  if (shut) { bar?.remove(); return; }
  if (bar) return;
  bar = document.createElement('div'); bar.id = 'betaBar'; bar.className = 'beta-bar'; bar.setAttribute('role', 'status');
  const t = document.createElement('span'), x = document.createElement('button'); t.textContent = b.text;
  x.type = 'button'; x.className = 'small ghost'; x.textContent = '×'; x.setAttribute('aria-label', 'Close');
  x.onclick = () => { bar.remove(); try { localStorage.setItem('qp_beta_closed', '1'); } catch {} betaBanner(); };
  bar.append(t, x); document.body.prepend(bar);
}
// The free trial ends in 3 days or less (src/billing/trial-notice.js): the date and the price, and one tap to
// the billing portal to keep or cancel it. No countdown.
function trialBanner() {
  const n = ME?.trialNotice, old = document.getElementById('trial-banner');
  let hidden = false; try { hidden = n && sessionStorage.getItem('qp_trial_hidden') === n.stage; } catch {}
  if (!n || hidden) { old?.remove(); return; }
  if (old?.dataset.stage === n.stage) return; old?.remove();
  const b = document.createElement('div'); b.id = 'trial-banner'; b.dataset.stage = n.stage; b.className = 'maint-banner notice-banner'; b.setAttribute('role', 'status');
  const t = document.createElement('span'); t.textContent = n.text;
  const go = document.createElement('button'); go.type = 'button'; go.className = 'small'; go.textContent = 'Manage or cancel';
  go.onclick = () => { location.hash = '#/funding?manage=1'; };
  const x = document.createElement('button'); x.type = 'button'; x.className = 'small ghost'; x.textContent = '×'; x.setAttribute('aria-label', 'Close');
  x.onclick = () => { b.remove(); try { sessionStorage.setItem('qp_trial_hidden', n.stage); } catch {} };
  b.append(t, ' ', go, ' ', x); document.body.prepend(b);
}
// Recovery codes, shown once when two-factor or a first passkey is set up (src/core/mfa-policy.js).
function showRecoveryCodes(codes) {
  const d = document.createElement('dialog'); d.className = 'modal';
  d.innerHTML = `<div class="top"><h2>Your recovery codes</h2></div><div class="body"><p>Each code signs you in once if you lose your authenticator app. Keep them somewhere safe; they are shown only now.</p><pre data-no-tr>${codes.map(esc).join('\n')}</pre><button type="button">I saved them</button></div>`;
  document.body.append(d); d.querySelector('button').onclick = () => { d.close(); d.remove(); }; d.showModal?.();
}
// "Require two-factor sign-in" (Admin → Security): during the grace period, a banner with the date and
// "Set up now"; after it, the server answers 403 mfaSetupRequired and the app opens Settings → Security.
function mfaBanner() {
  const m = ME?.mfa, old = document.getElementById('mfa-banner');
  if (!m?.required || m.done || !m.grace) { old?.remove(); return; }
  if (old) return;
  const b = document.createElement('div'); b.id = 'mfa-banner'; b.className = 'maint-banner notice-banner'; b.setAttribute('role', 'status');
  const t = document.createElement('span'); t.textContent = `Two-factor sign-in (an authenticator app or a passkey) is required for your account from ${new Date(m.deadline).toLocaleDateString()}.`;
  const go = document.createElement('a'); go.href = '#/security'; go.className = 'small'; go.textContent = 'Set up now';
  b.append(t, ' ', go); document.body.prepend(b);
}
async function apiCall(path, opts = {}, retried) {
  // A call the overloaded server refused (503, shed) is tried again quietly (public/shed-retry.js).
  const wr = opts.method ? opts.method !== 'GET' : !!opts.body;
  if (wr && SYNC.offline()) throw Object.assign(new Error('You are offline. Nothing was sent or changed.'), { offline: true }); // A-10: read-only without a connection
  const { r, data: d } = await withShedRetry(async () => {
    const method = opts.method || (opts.body ? 'POST' : 'GET');
    const r = await fetchWithin('/api' + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp', ...SYNC.headers(path, wr) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    }, { write: method !== 'GET', ms: opts.timeoutMs });
    return { r, status: r.status, retryAfter: r.headers.get('retry-after'), data: await r.json().catch(() => ({})) };
  });
  SYNC.answered(path, r);
  maintenanceBanner(false); // never shown (owner, 2026-12-03): maintenance does not pause trading
  // Session expired (or signed out in another tab): go back to sign-in instead of showing errors.
  if (r.status === 401 && ME && !path.startsWith('/auth/')) { keepClear(); ME = null; location.hash = '#/login'; }
  if (r.status === 402 && d.upgrade) showUpgrade(d.feature);
  if (r.status === 403 && d.confirmEmail && ME && !PREFETCH) { ME.confirmEmail = true; location.hash = '#/confirm'; } // EMAIL-01
  if (r.status === 403 && d.mfaSetupRequired && location.hash !== '#/security') location.hash = '#/security';
  // SEC-27: the owner's pages may ask a security question first; then the request runs again.
  if (r.status === 403 && d.adminQuestion && !retried && !PREFETCH) {
    const m = await import('./pages/admin-ask.js');
    if (await m.askQuestion(d.adminQuestion, (opts.method || (opts.body ? 'POST' : 'GET')) !== 'GET', answer => apiCall('/admin/secret-questions/answer', { body: { answer } }, true))) return apiCall(path, opts, true);
  }
  // Speed bump: read the risk notice (a 10-second wait), then the order is sent again once.
  // SNAP-01: this account's orders are sent only after the member confirms the broker's review of that exact order.
  if (r.status === 409 && d.needsConfirm === 'price' && !retried && !PREFETCH) { // X-07: a limit far through the market
    sentEnd(); if (!await OK.confirmPrice(api, d.error)) throw new Error('The order was not sent.');
    return apiCall(path, { ...opts, body: { ...opts.body, confirmPrice: true } }, true);
  }
  if (r.status === 409 && d.snapReview && !PREFETCH) {
    sentEnd();
    const snapConfirm = await (await import('./pages/snap.js')).confirmOrder(d.snapReview, esc);
    if (!snapConfirm) throw new Error('The order was not sent.');
    return apiCall(path, { ...opts, body: { ...opts.body, snapConfirm } }, retried);
  }
  if (d.needsAck || d.stepUp) sentEnd();
  if (d.needsAck && !retried && await riskNotice(d.needsAck)) { await api('/learn/ack/' + d.needsAck, { body: {} }); return apiCall(path, opts, true); }
  if (d.needsLesson && confirm(d.error + ' Open the lesson now?')) location.hash = '#/learn';
  // Step-up: the session must confirm it is the account holder before trading or moving money.
  if (d.stepUp && !retried && await stepUpBox()) return apiCall(path, opts, true);
  // DATA-01: licensed real-time prices need the exchanges' non-professional questions first; then the request runs again.
  if (r.status === 428 && d.attest && !retried && await (await import('./data-attest.js')).attestDialog(api)) return apiCall(path, opts, true);
  if (r.status === 503 && d.shed) throw Object.assign(new Error(SHED_TEXT), { status: 503, shed: true });
  if (r.ok && opts.method !== 'GET' && (opts.method || opts.body) && /^\/(orders|positions|paper\/orders|alpaca\/(orders|positions))\b/.test(path)) setTimeout(() => document.dispatchEvent(new CustomEvent('qp:orders', { detail: {} })), 50); // lists and charts read again
  if (!r.ok) throw Object.assign(new Error(d.error || (r.status >= 500 ? 'The server is busy, please try again.' : r.statusText)), { status: r.status, addonOff: d.addonOff, googleOk: d.googleOk });
  return d;
}
// Server and database settings (Admin → Database, Hosting, Keys): the server answers 403 until the
// admin confirms the password again (and the 2FA code when it is on); then it stays open 15 minutes.
async function adminUnlocked(path, opts = {}) {
  try { return await api(path, opts); } catch (e) {
    if (e.status !== 403 || !/Confirm your password/.test(e.message)) throw e;
    if (PREFETCH) throw e; // never a password dialog in the hidden background copy
    // Back from Google with 2FA on: only the authenticator code is left.
    if (e.googleOk) { const code = prompt('The 6-digit code from your authenticator app'); if (!code) throw new Error('Not confirmed.'); await api('/admin/server/unlock', { body: { google: true, code } }); return api(path, opts); }
    const c = await secureConfirm({ title: 'Confirm it is you', html: '<p class="mu">Server and database settings need your password again. They stay open for 15 minutes on this device.</p>', okText: 'Open' });
    if (!c) throw new Error('Not confirmed.');
    const body = { password: c.password, confirm: c.confirm };
    try { await api('/admin/server/unlock', { body }); }
    catch (x) { if (!/authenticator/.test(x.message)) throw x; const code = prompt('The 6-digit code from your authenticator app'); await api('/admin/server/unlock', { body: { ...body, code } }); }
    return api(path, opts);
  }
}
const form = el => Object.fromEntries($$('[name]', el).map(i => [i.name, i.type === 'checkbox' ? i.checked : i.value]));

// A modal with a countdown before the confirm button works (risk notices for options, crypto, margin).
async function riskNotice(kind) {
  const notices = (await fetch('/api/learn', { headers: { 'X-Requested-With': 'qp' } }).then(r => r.json()).catch(() => ({}))).notices || {};
  return new Promise(done => {
    const d = document.createElement('dialog'); d.className = 'upgrade';
    d.innerHTML = `<div class="top"><h2>Before you trade ${esc(kind)}</h2></div><div class="body"><p>${esc(notices[kind] || '')}</p><p class="mu">Take a moment. This order will be sent after you confirm.</p>
      <div class="row" style="justify-content:flex-end"><button class="ghost" value="no">Cancel</button><button value="yes" disabled><b>I understand</b> <span>10</span></button></div></div>`;
    document.body.append(d); d.showModal();
    const y = d.querySelector('[value=yes]'); let n = 10;
    const t = setInterval(() => { n--; y.querySelector('span').textContent = n > 0 ? n : ''; if (n <= 0) { clearInterval(t); y.disabled = false; } }, 1000);
    d.querySelector('[value=no]').onclick = () => { clearInterval(t); d.close(); d.remove(); done(false); };
    y.onclick = () => { clearInterval(t); d.close(); d.remove(); done(true); };
  });
}
function stepUpBox() {
  return new Promise(done => {
    const d = document.createElement('dialog'); d.className = 'upgrade';
    d.innerHTML = `<div class="top"><h2>Confirm it is you</h2></div><form class="body" method="dialog"><p class="mu">Something about this session looked unusual, so trading and transfers need your password${ME?.totpEnabled ? ' and 2FA code' : ''}.</p>
      <label>Password<input name="password" type="password" autocomplete="current-password" required></label>${ME?.totpEnabled ? '<label>2FA code<input name="code" inputmode="numeric"></label>' : ''}
      <div class="row" style="justify-content:flex-end"><button type="button" class="ghost" value="no">Cancel</button><button value="yes">Confirm</button></div><div class="err"></div></form>`;
    document.body.append(d); d.showModal();
    d.querySelector('[value=no]').onclick = () => { d.close(); d.remove(); done(false); };
    d.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      const r = await fetch('/api/security/step-up', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify(form(d)) });
      if (r.ok) { d.close(); d.remove(); done(true); } else d.querySelector('.err').textContent = (await r.json().catch(() => ({}))).error || 'Try again';
    };
  });
}

// Wire a button to an async action with an error/ok line under it.
// Wire a button to an async action with a status line under it ("Working…", then the result or error).
function act(btn, fn, out) {
  btn.onclick = async e => {
    e.preventDefault();
    let o = out || btn.__out || btn.parentElement.querySelector('.err');
    if (!o) { o = document.createElement('div'); btn.after(o); }
    btn.__out = o;
    btn.disabled = true; o.className = 'mu'; o.style.marginTop = '8px'; o.textContent = 'Working…';
    try { const m = await fn(); o.className = 'ok'; o.textContent = typeof m === 'string' ? m : ''; }
    catch (err) { o.className = 'err'; o.textContent = err.message; }
    btn.disabled = false;
  };
}

let ME = null, CFG = null;
try { if (new URLSearchParams(location.search).get('next') === 'handoff') { sessionStorage.setItem('qp_next', 'handoff'); document.cookie = `qp_from=app; Path=/; Max-Age=900; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`; } } catch {}
// The user's display preferences (Settings → Portfolio numbers), loaded once after sign-in.
const PREFS = { portfolio: { mode: 'live', hideToday: false }, chart: { mode: 'gainloss', color: '#2563eb' }, loaded: false };
async function loadPrefs() {
  if (PREFS.loaded || !ME) return PREFS;
  const [v, c] = await Promise.all([api('/prefs/portfolio').catch(() => null), api('/prefs/chart').catch(() => null)]);
  if (v?.value) PREFS.portfolio = v.value;
  if (c?.value) PREFS.chart = c.value;
  PREFS.loaded = true; return PREFS;
}
// "Since you last looked": the change from the value at the previous visit. A visit lasts 30
// minutes, so reloading or switching pages keeps comparing with the same earlier visit.
async function sinceLastLook(account, equity) {
  const seen = (await api('/prefs/seen').catch(() => null))?.value || {}, s = seen[account];
  let base = s?.prevEquity ? { equity: s.prevEquity, at: s.prevAt } : null;
  if (!s || Date.now() - s.at > 30 * 60e3) {
    // A new visit: the last one becomes the comparison point.
    if (s) base = { equity: s.equity, at: s.at };
    api('/prefs/seen', { method: 'PUT', body: { value: { ...seen, [account]: { equity, at: Date.now(), ...(base ? { prevEquity: base.equity, prevAt: base.at } : {}) } } } }).catch(() => {});
  }
  return base && base.equity > 0 ? { change: equity - base.equity, pct: (equity / base.equity - 1) * 100, at: base.at } : null;
}
// The stat box for it (or nothing when this is the first look).
const sinceStat = s => (s ? `<div class="stat since"><span>Since you last looked</span><b class="${cls(s.change)}">${money(s.change)}</b><small class="mu"><span dir="ltr">${pct(s.pct, 2)}</span> · ${new Date(s.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small></div>` : '');
// Accounts the user can trade (paper, Alpaca, other brokerages), cached for a minute.
let ACCTS = null;
// Beginner help on or off (Settings → Display and language). Off hides every guide and tip at once.
const helpOn = () => { try { return localStorage.getItem('qp_help') !== 'off'; } catch { return true; } };
document.body.classList.toggle('nohelp', !helpOn());
// Optional features the user switched on (Settings → Optional features; pages/extras.js).
let EXTRAS = {};
const TOOL_KEYS = ['goals', 'family', 'replay', 'coach', 'explain', 'autopsy', 'promises', 'crowd', 'shailos', 'statement'];
const loadExtras = async () => { EXTRAS = (await api('/extras').catch(() => null))?.on || EXTRAS; };
// all: also the accounts where the member confirms every order (SNAP-01). Pickers for automations leave those out.
async function accounts(force, all) {
  if (force || !ACCTS || Date.now() - ACCTS.at > 60e3) { ACCTS = { at: Date.now(), list: await api('/accounts?all=1').catch(() => [{ id: 'paper', name: 'Paper account', connected: true }]) }; if (typeof drawModeBtn === 'function') drawModeBtn(); }
  return all ? ACCTS.list : ACCTS.list.filter(a => !a.manual);
}
const acctLabel = a => (a.id === 'paper' ? 'Paper account' : `${a.name}${a.viewOnly ? ' (view only)' : a.live ? ' (live)' : a.id === 'alpaca' ? '' : ' (test)'}`);
const accountOptions = (list, selected, paid = true) => list.filter(a => a.connected || a.id === selected || a.id === 'alpaca')
  .map(a => `<option value="${a.id}" ${a.id === selected ? 'selected' : ''}>${esc(acctLabel(a))}${accountPlanSuffix(a.id, paid)}${!a.connected ? ' · not connected' : ''}</option>`).join('');
// Real money (the live account) is the default; the choice is remembered per browser.
const state = { account: (() => { try { return localStorage.getItem('qp_account') || ''; } catch { return ''; } })() };
// No choice made yet in this browser: the live account when one is connected, otherwise practice money.
// Until the user picks Paper or Live themselves, this follows the connection: connecting a brokerage
// moves a new user from practice money to that account without another step.
async function defaultAccount() {
  let chosen = ''; try { chosen = localStorage.getItem('qp_account') || ''; } catch { chosen = state.account; }
  if (chosen) { if (!state.account) state.account = chosen; return; }
  const list = await accounts(false, true).catch(() => []);
  state.account = list.find(a => a.isDefault && a.connected)?.id || (list.some(a => a.id === 'alpaca' && a.connected) ? 'alpaca' : 'paper'); // isDefault: chosen on the Brokers page (BROK-01)
}

// ---------- chart: the equity line, colored by gain/loss state (chartstates.js), drawing itself in ----------
const calmMotion = () => DP.calm();
// Under charts other than the portfolio: what each color means (colorful mode only).
function chartLegend(canvas, series, states, base) {
  if (!canvas.parentElement) return;
  let el = canvas.nextElementSibling;
  if (!el?.classList.contains('chartlegend')) { el = document.createElement('div'); el.className = 'chartlegend'; canvas.after(el); }
  const rich = richStates(series, base), used = new Set(rich.slice(1)), now = rich[rich.length - 1];
  const fromBase = base ? (series[series.length - 1] / base - 1) * 100 : 0;
  el.innerHTML = `<span class="now"><i style="background:${RICH_STATES[now].color}"></i><b>${esc(RICH_STATES[now].label)}</b> <span dir="ltr">${fromBase >= 0 ? '+' : ''}${fromBase.toFixed(1)}%</span></span>`
    + Object.entries(RICH_STATES).filter(([k]) => used.has(k)).map(([k, v]) => `<span><i style="background:${v.color}"></i>${esc(v.label)}</span>`).join('');
}
// The last data drawn in each chart spot, so a refresh with the same numbers does not replay the
// drawing animation (a chart that keeps redrawing while you look at it is unsettling).
const chartSeen = new Map();
function drawChart(canvas, series, { base, compare, legend = true, dates = null, time = false, axis = true, unit = '$' } = {}) {
  cancelAnimationFrame(canvas.__anim || 0);
  // Too few points: a sharp HTML note in the chart's place (canvas text blurs when the chart is resized).
  const empty = canvas.previousElementSibling?.classList.contains('chart-empty') ? canvas.previousElementSibling : null;
  if (series.length < 2) {
    // The canvas stays in place (empty); the note lies over it at the same height.
    canvas.__hover = null; canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    const note = empty || (canvas.insertAdjacentHTML('beforebegin', `<p class="chart-empty" role="note"><span aria-hidden="true">📈</span>Your equity curve starts filling in after the first trading day.</p>`), canvas.previousElementSibling);
    const h = canvas.clientHeight || 160; note.style.height = h + 'px'; note.style.marginBottom = -h + 'px';
    return;
  }
  empty?.remove();
  const key = (canvas.id || 'chart') + location.hash.split('?')[0], sig = JSON.stringify([series, base, compare]);
  const seen = chartSeen.has(key);
  chartSeen.set(key, sig);
  const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const g = canvas.getContext('2d'); g.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement), C = k => css.getPropertyValue(k).trim();
  base ??= series[0];
  const states = chartStates(series, base);
  if (legend && PREFS.chart?.mode === 'colorful') chartLegend(canvas, series, states, base); else canvas.nextElementSibling?.classList.contains('chartlegend') && canvas.nextElementSibling.remove();
  const all = [...series, ...(compare || []), base];
  let lo = Math.min(...all), hi = Math.max(...all); if (hi === lo) { hi += 1; lo -= 1; }
  // Price scale on both sides, in round numbers that follow the prices shown (like trading charts);
  // too narrow a chart keeps the full width for the line.
  const ticks = axis && w >= 300 && h >= 120 ? niceTicks(lo, hi, Math.max(3, Math.min(6, Math.floor(h / 45)))) : [];
  if (ticks.length) { lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks.at(-1)); }
  const tickFmt = axisFormat(ticks, unit);
  g.font = `${DP.fontPx(11)}px Inter, system-ui, sans-serif`;
  const gut = ticks.length ? Math.ceil(Math.max(...ticks.map(t => g.measureText(tickFmt(t)).width))) + 12 : 0;
  const pad = 10, padL = pad + gut, padR = pad + gut;
  const X = i => padL + (i / Math.max(series.length - 1, 1)) * (w - padL - padR), Y = v => pad + (1 - (v - lo) / (hi - lo)) * (h - 2 * pad);
  const yb = Y(base);
  // Colors (Settings → Chart colors): one color, a color the user picked, or colorful with blending.
  // Gain/loss (the default): the theme's green when the latest value is at or above the start, red below.
  const cm = PREFS.chart || {}, hex = v => (/^#[0-9a-f]{6}$/i.test(v) ? v : null);
  const one = cm.mode === 'one' ? hex(C('--ac')) || '#1d4ed8' : cm.mode === 'custom' && hex(cm.color || '') ? cm.color : cm.mode !== 'colorful' ? hex(C(series.at(-1) >= base ? '--gr' : '--rd')) || (series.at(-1) >= base ? '#0d7b3d' : '#c03c40') : null;
  const rich = one ? null : richStates(series, base);
  const pts = one ? series.map(() => one.match(/\w\w/g).map(x => parseInt(x, 16))) : blendedColors(series, base);
  const colorAt = i => `rgb(${pts[i].join(',')})`;
  const grad = alpha => {
    const gr = g.createLinearGradient(X(0), 0, X(series.length - 1), 0), n = series.length - 1;
    pts.forEach((c, i) => gr.addColorStop(n ? i / n : 0, `rgba(${c.join(',')},${alpha})`));
    return gr;
  };
  const frame = t => {
    g.clearRect(0, 0, w, h);
    if (ticks.length) {
      g.font = `${DP.fontPx(11)}px Inter, system-ui, sans-serif`; g.fillStyle = C('--mu'); g.strokeStyle = C('--bd'); g.lineWidth = 1;
      for (const t of ticks) {
        const y = Y(t); if (y < 4 || y > h - 4) continue;
        g.globalAlpha = 0.35; g.beginPath(); g.moveTo(padL, y); g.lineTo(w - padR, y); g.stroke(); g.globalAlpha = 1;
        g.textAlign = 'right'; g.fillText(tickFmt(t), padL - 6, y + 4);
        g.textAlign = 'left'; g.fillText(tickFmt(t), w - padR + 6, y + 4);
      }
    }
    g.strokeStyle = C('--bd'); g.lineWidth = 1; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(padL, yb); g.lineTo(w - padR, yb); g.stroke(); g.setLineDash([]);
    if (compare) { g.strokeStyle = C('--mu'); g.globalAlpha = 0.7; g.lineWidth = 1.2; g.beginPath(); compare.forEach((v, i) => (i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)))); g.stroke(); g.globalAlpha = 1; }
    g.save(); g.beginPath(); g.rect(0, 0, padL + t * (w - padL), h); g.clip();
    // The area between the line and the starting value, then the line, each in the blended colors.
    g.beginPath(); g.moveTo(X(0), yb); series.forEach((v, i) => g.lineTo(X(i), Y(v))); g.lineTo(X(series.length - 1), yb); g.closePath();
    if (one) { // One color: a soft fill that fades toward the starting value.
      const far = series.at(-1) >= base ? Math.max(...series) : Math.min(...series), vg = g.createLinearGradient(0, Y(far), 0, yb), c = pts[0].join(',');
      vg.addColorStop(0, `rgba(${c},0.22)`); vg.addColorStop(1, `rgba(${c},0.02)`); g.fillStyle = vg;
    } else g.fillStyle = grad(0.18);
    g.fill();
    g.beginPath(); series.forEach((v, i) => (i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))));
    g.lineWidth = 2.5; g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = grad(1); g.stroke();
    g.restore();
    if (t >= 1) { const x = X(series.length - 1), y = Y(series[series.length - 1]); g.fillStyle = colorAt(series.length - 1); g.beginPath(); g.arc(x - 1, y, 4, 0, 7); g.fill(); g.globalAlpha = 0.25; g.beginPath(); g.arc(x - 1, y, 9, 0, 7); g.fill(); g.globalAlpha = 1; }
  };
  // Pointing at the chart (mouse or finger) shows the date and value at that spot.
  canvas.__hover = { series, dates, time, base, X, Y, w, h, pad, padL, padR, frame, color: colorAt, label: i => (rich ? RICH_STATES[rich[i]].label : null) };
  if (!canvas.__hoverWired) { canvas.__hoverWired = true; wireChartHover(canvas); }
  // Animate only the first time this chart is shown; later redraws (new data, resize, theme) are instant.
  if (calmMotion() || seen) return frame(1);
  const t0 = performance.now(), run = now => { const t = Math.min(1, (now - t0) / 700); frame(1 - (1 - t) ** 3); if (t < 1) canvas.__anim = requestAnimationFrame(run); };
  canvas.__anim = requestAnimationFrame(run);
}

// Round price levels for an axis: 1, 2, 2.5 or 5 times a power of ten, about `count` of them.
export function niceTicks(lo, hi, count = 5) {
  if (!(hi > lo)) return [];
  const raw = (hi - lo) / Math.max(1, count - 1), p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  const step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
  const out = []; for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.5; v += step) out.push(+v.toFixed(10));
  return out.length > 12 ? out.filter((_, i) => i % 2 === 0) : out;
}
// Labels for those levels: $1.2M / $45.5K for big numbers, cents only when the steps need them.
export function axisFormat(ticks, unit = '$') {
  const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 1, big = Math.max(...ticks.map(Math.abs), 0);
  if (big >= 1e6) return v => `${unit}${(v / 1e6).toFixed(step >= 1e6 ? 0 : step >= 1e5 ? 1 : 2)}M`;
  if (big >= 1e5) return v => `${unit}${(v / 1e3).toFixed(step >= 1e3 ? 0 : 1)}K`;
  const d = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 4;
  return v => `${v < 0 ? '-' : ''}${unit}${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}
// The read-out for drawChart: a thin line, a dot and a label with the date and value.
function wireChartHover(canvas) {
  const box = canvas.parentElement;
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
  const tip = document.createElement('div'); tip.className = 'charttip'; tip.hidden = true; tip.setAttribute('dir', 'ltr'); box.append(tip);
  const fmtDay = (d, time) => { const t = new Date(typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d + 'T12:00:00Z' : d); return isNaN(t) ? '' : t.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric', ...(time ? { hour: 'numeric', minute: '2-digit' } : { timeZone: 'UTC' }) }); };
  const show = e => {
    const c = canvas.__hover; if (!c || c.series.length < 2) return;
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left;
    const pl = c.padL ?? c.pad, pr = c.padR ?? c.pad;
    const i = Math.max(0, Math.min(c.series.length - 1, Math.round((x - pl) / (c.w - pl - pr) * (c.series.length - 1))));
    const v = c.series[i], px = c.X(i), py = c.Y(v);
    cancelAnimationFrame(canvas.__anim || 0); c.frame(1);
    const g = canvas.getContext('2d'), css = getComputedStyle(document.documentElement);
    g.save(); g.strokeStyle = css.getPropertyValue('--mu').trim(); g.globalAlpha = 0.5; g.lineWidth = 1; g.beginPath(); g.moveTo(px, 0); g.lineTo(px, c.h); g.stroke(); g.restore();
    g.fillStyle = c.color(i); g.beginPath(); g.arc(px, py, 4.5, 0, 7); g.fill(); g.strokeStyle = css.getPropertyValue('--card').trim() || '#fff'; g.lineWidth = 2; g.stroke();
    const chg = c.base ? (v / c.base - 1) * 100 : null;
    tip.innerHTML = `${c.dates?.[i] != null ? `<span>${esc(fmtDay(c.dates[i], c.time))}</span>` : ''}<b>${money(v)}</b>${chg != null ? `<span class="${chg >= 0 ? 'up' : 'dn'}">${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%</span>` : ''}${c.label?.(i) ? `<span><i class="dot" style="background:${c.color(i)}"></i>${esc(c.label(i))}</span>` : ''}`;
    tip.hidden = false;
    const tw = tip.offsetWidth, left = canvas.offsetLeft + Math.min(Math.max(px - tw / 2, 0), c.w - tw);
    tip.style.left = left + 'px'; tip.style.top = Math.max(0, canvas.offsetTop + py - tip.offsetHeight - 12) + 'px';
  };
  const hide = () => { tip.hidden = true; const c = canvas.__hover; if (c) c.frame(1); };
  canvas.addEventListener('pointermove', show);
  canvas.addEventListener('pointerdown', show);
  canvas.addEventListener('pointerleave', hide);
  canvas.addEventListener('pointercancel', hide);
  // On phones the label stays a moment after the finger lifts.
  canvas.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') setTimeout(hide, 2500); });
  canvas.style.touchAction = 'pan-y';
}

// ---------- theme: auto (device), light or dark ----------
const THEMES = ['auto', 'light', 'dark'];
function applyTheme(t) {
  if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.dataset.theme = t;
  const svg = { auto: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16a8 8 0 0 0 0-16z" fill="currentColor"/>', light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', dark: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>' }[t];
  const b = $('#themeBtn'); if (b) { b.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">${svg}</svg>`; b.title = `Theme: ${t} (click to change)`; }
}
let theme = (() => { try { return localStorage.getItem('qp_theme') || 'auto'; } catch { return 'auto'; } })();
applyTheme(theme);
// The theme is chosen in Settings → Display (it used to be a header button; the owner moved it there).
const setTheme = t => { theme = THEMES.includes(t) ? t : 'auto'; try { localStorage.setItem('qp_theme', theme); } catch {} applyTheme(theme); };
if ($('#themeBtn')) $('#themeBtn').onclick = () => { setTheme(THEMES[(THEMES.indexOf(theme) + 1) % 3]); render(); };

// ---------- upgrade window: shown when a paid feature or a plan limit is reached ----------
// Honest and specific: it names the plan that unlocks the feature (the next plan up from the member's
// own), shows that plan's real prices with a Monthly/Yearly choice, says what stays free, and offers
// the free trial only to members who have not used it. Members who already pay change plan in the
// billing portal (never a second checkout). Nothing that costs money is pre-selected.
// A price in its own currency (prices come from Admin → Prices).
const CUR_FMT = new Map();
const money0 = (n, currency) => { const c = currency || 'USD'; let f = CUR_FMT.get(c); if (!f) CUR_FMT.set(c, f = new Intl.NumberFormat('en-US', { style: 'currency', currency: c })); return f.format(n); };
const PLAN_ORDER = ['free', 'pro', 'elite', 'ultimate'];
const subscribed = () => !!ME && ME.plan !== 'free' && ['active', 'trialing', 'past_due'].includes(ME.planStatus);
async function showUpgrade(feature) {
  if (document.querySelector('dialog.upgrade')) return;
  CFG ||= await api('/config').catch(() => null);
  const plans = Object.fromEntries(Object.entries(CFG?.plans || {}).filter(([, x]) => !x.legacy)), mine = ME?.plan || 'free';
  const nextKey = PLAN_ORDER.slice(PLAN_ORDER.indexOf(mine) + 1).find(k => plans[k]), p = plans[nextKey];
  const d = document.createElement('dialog'); d.className = 'upgrade';
  if (!p || ME?.planStatus === 'past_due') {
    // No plan above, or a payment problem: say so plainly, without a sales pitch.
    const due = ME?.planStatus === 'past_due';
    d.innerHTML = `<div class="top"><h2>${due ? 'Your last payment failed' : "Reached your plan's limit"}</h2></div><div class="body"><p>${due ? 'Paid features pause until the card on file works again. Update it in Manage billing.' : `${esc(feature || 'This')} is at the most your plan allows. Contact support if you need more.`}</p>
      <div class="row" style="justify-content:flex-end"><button class="ghost" value="no">Close</button><a href="#/funding" data-close><button type="button">See all plans</button></a></div></div>`;
    d.querySelector('[value=no]').onclick = () => d.close(); d.querySelector('[data-close]').onclick = () => d.close();
  } else {
    const trial = !ME?.trialUsed && !subscribed(), days = CFG?.trialDays || 14;
    let yearly = false;
    const draw = () => {
      const price = !(p.monthly > 0) ? 'Price not set yet' : yearly ? `${money0(p.yearly / 12, p.currency)}/month, billed ${money0(p.yearly, p.currency)} yearly` : `${money0(p.monthly, p.currency)}/month`;
      d.innerHTML = `<div class="top"><h2>${esc(feature || 'This feature')} needs ${esc(p.name)}</h2><div>${esc(p.tagline || '')}</div></div>
      <div class="body"><ul class="ticks">${p.features.filter(f => !/^Everything in/.test(f)).slice(0, 5).map(f => `<li>${esc(f)}</li>`).join('')}</ul>
        <div class="seg up-int" role="group" aria-label="Billing" ${p.yearly > 0 ? '' : 'hidden'}><button type="button" data-i="month" class="${yearly ? '' : 'on'}" aria-pressed="${!yearly}">Monthly</button><button type="button" data-i="year" class="${yearly ? 'on' : ''}" aria-pressed="${yearly}">Yearly <span class="save">2 months free</span></button></div>
        <p class="up-price"><b>${price}</b></p>
        ${mine === 'free' ? '<p class="mu small-print" style="margin:0 0 10px"><b>What stays free:</b> your $100,000 paper account, backtests, the strategy library and everything you use now.</p>' : ''}
        <p class="mu small-print" style="margin:0 0 14px">${trial ? "You won't be charged until the trial ends. Cancel anytime from Manage billing." : subscribed() ? 'Your plan changes in Manage billing; you see the difference for the rest of this period first.' : 'Cancel anytime from Manage billing.'} <a href="#/funding" data-close>See all plans</a></p>
        <div class="row" style="justify-content:flex-end"><button class="ghost" value="no">Not now</button><button value="yes">${trial ? `Start ${days}-day free trial of ${esc(p.name)}` : subscribed() ? `Unlock with ${esc(p.name)}` : `Choose ${esc(p.name)}`}</button></div><div class="err"></div></div>`;
      d.querySelector('[value=no]').onclick = () => d.close();
      d.querySelector('[data-close]').onclick = () => d.close();
      d.querySelectorAll('.up-int [data-i]').forEach(b => (b.onclick = () => { yearly = b.dataset.i === 'year'; draw(); }));
      act(d.querySelector('[value=yes]'), async () => {
        if (!CFG?.stripe) { d.close(); location.hash = '#/funding'; return; }
        d.close(); location.hash = subscribed() ? '#/funding?manage=1' : `#/funding?pay=${nextKey}&interval=${yearly ? 'year' : 'month'}`; // PAY-05
      });
    };
    draw();
  }
  document.body.append(d);
  d.onclose = () => d.remove();
  d.showModal();
}

// ---------- routing ----------
// Pages of add-ons the user can switch off (Settings → Add-ons) leave the menu when off.
const ADDON_PAGES = { brief: 'brief', taxpilot: 'taxPilot' };
// The menu (U-02): Home and its few pages always show, then one group per job. A tool is in one group only.
// Trading tools starts open; the others open with their arrow. A group with a single page is a plain link.
const EVERYDAY = ['dashboard', 'trade', 'positions', 'orders', 'workspace']; // loaded first in the background
const CORE = [['dashboard', 'Home'], ['start', 'Get started'], ['trade', 'Trade'], ['positions', 'Positions'], ['aimanager', 'AI Portfolio Manager'], ['workspace', 'Workspace'], ['brokers', 'Brokers'], ['chart', 'Charts'], ['options', 'Options'], ['funding', 'Plans & billing']]; // always shown, never in a folded group (owner requests, NAV-01); every single page stands here, so only groups follow (NAV-02)
// The owner's own business books (Admin only): payroll, invoices, bookkeeping and the rest.
const BIZ_NAV = ['My business', [['business', 'Business dashboard'], ['bizbooks', 'Business Books'], ['bizbank', 'Transactions & tax year'], ['bizinvest', 'Investments'], ['bizpending', 'Pending receipts'], ['invoices', 'Invoices & payments'], ['books', 'Bookkeeping'], ['bank', 'Bank & receipts'], ['inventory', 'Inventory'], ['payroll', 'Payroll'], ['bizreports', 'Financial reports']]];
// The menu is organized by what members want to do (docs/archive/STRUCTURE_AUDIT.md). Pages that do one job
// together are merged into one entry with tabs (HUBS below); every old address still works.
const NAV = [
  ['Trading tools', [['orders', 'Orders'], ['daytrader', 'Day trading hub'], ['active', 'Active trading desk'], ['short', 'Short selling'], ['tradetools', 'Planning tools'], ['text', 'Phone & text']]],
  ['Scan', [['scanner', 'Scanners'], ['markets', 'Market overview']]],
  ['Research', [['analyze', 'Stock & fund analyzer'], ['research', 'Research & news'], ['ai', 'AI assistant'], ['calendar', 'Calendar & events']]],
  ['Automate', [['strategies', 'Strategies'], ['levtrio', 'Leveraged ETF trio'], ['bots', 'Bots'], ['signals', 'Alerts & signals'], ['schedule', 'Scheduled trades'], ['pairs', 'Pairs & stat arb'], ['marketplace', 'Marketplace'], ['developers', 'Developers']]],
  ['Invest', [['wealth', 'Investing toolkit'], ['portfolios', 'Portfolios'], ['invest', 'Futures, bonds & more'], ['values', 'Values investing'], ['spend', 'Invest as you spend'], ['retirement', 'Retirement & IRAs']]],
  ['Account', [['accounts', 'Accounts'], ['insights', 'Performance'], ['riskview', 'Risk'], ['tax', 'Taxes'], ['money', 'Net Worth'], ['referrals', 'Invite & earn'], ['learn', 'Learning center'], ['earn', 'How to earn'], ['security', 'Security & protection'], ['android', 'Android app'], ['inbox', 'Inbox'], ['settings', 'Settings']]],
];
const navOpen = () => { try { return (JSON.parse(localStorage.getItem('qp_nav_open2')) || ['Trading tools']).map(g => (g === 'Trade' ? 'Trading tools' : g)); } catch { return ['Trading tools']; } }; // 'Trade' was this group's name before NAV-02
// Merged pages: one menu entry, tabs across the pages that do the same job. The first tab is the
// entry's own page (#/bots); the others live at #/<entry>/<tab> (#/bots/aibots), and their old
// address (#/aibots) redirects there with its query string. Each tab is still its own page, so
// every feature, setting and saved item stays exactly where it was.
const HUBS = {
  analyze: ['Stock & fund analyzer', [['analyze', 'Stock & fund analyzer'], ['earnings', 'Earnings vs expectations'], ['compare', 'Compare stocks']]],
  research: ['Research & news', [['research', 'Plain-language research'], ['news', 'News & sentiment'], ['intel', 'Market intelligence'], ['regime', 'Market regime'], ['institutions', 'Institutional portfolios'], ['insiders', 'Insider trades'], ['congress', 'Congressional trades'], ['categories', 'Companies by category'], ['rates', 'Rates vs stocks']]],
  scanner: ['Scanners', [['scanner', 'Scanner'], ['leaders', 'New leaders'], ['valuescan', 'Growth at a price'], ['divscan', 'Dividends'], ['momentum', 'Momentum ranking']]],
  ai: ['AI assistant', [['ai', 'AI assistant'], ['aitools', 'AI tools']]],
  options: ['Options', [['options', 'Options desk'], ['optionslab', 'Options lab']]],
  workspace: ['Workspace', [['workspace', 'Workspace (several charts)'], ['watchlists', 'Watchlists']]],
  chart: ['Chart', [['chart', 'Chart'], ['marketreplay', 'Market replay']]],
  text: ['Phone & text', [['text', 'Text commands'], ['hotline', 'Phone hotline']]],
  wealth: ['Investing toolkit', [['wealth', 'Investing toolkit'], ['sp500', 'S&P 500 plan'], ['lowcost', 'Low-cost index & mutual funds'], ['passive', 'Passive investing'], ['dividends', 'Dividends & income'], ['divreceived', 'Dividends received']]],
  portfolios: ['Portfolios', [['portfolios', 'Portfolios'], ['robo', 'Automated portfolios'], ['aifunds', 'AI long/short portfolios'], ['rules', 'Rules across accounts']]],
  invest: ['Futures, bonds & more', [['invest', 'Futures, funds & savings'], ['alpaca-tools', 'Bonds, rates & crypto'], ['tokenized', 'Tokenized securities']]],
  strategies: ['Strategies', [['strategies', 'Strategy library'], ['playbooks', 'Playbooks'], ['backtest', 'Backtest'], ['breakout', 'Momentum breakout'], ['levorb', 'Leveraged ETF breakout'], ['highdiv', 'High dividend']]],
  bots: ['Bots', [['bots', 'My bots'], ['aibots', 'AI bots'], ['agents', 'Forecasts & AI agents'], ['intraday', 'AI intraday']]],
  signals: ['Alerts & signals', [['signals', 'Alerts to trades'], ['aisignals', 'AI signals'], ['fleet', 'Signal fleet'], ['newspicks', 'AI morning picks']]],
  pairs: ['Pairs & stat arb', [['pairs', 'Pairs trading'], ['statarb', 'Statistical arbitrage'], ['livepairs', 'Live ratio'], ['ofi', 'Order flow (OFI) lab']]],
  marketplace: ['Marketplace', [['marketplace', 'Overview'], ['traders', 'Top traders'], ['aimarket', 'AI strategy marketplace'], ['sharedstrategies', 'Strategies'], ['sharedportfolios', 'Portfolios'], ['signalchannels', 'Signal channels']]],
  developers: ['Developers', [['developers', 'Developer API'], ['agenthub', 'Agents & API'], ['code', 'Code lab'], ['quantconnect', 'Cloud algorithms'], ['alpaca-dev', 'Alpaca AI & CLI tools']]],
  insights: ['Performance', [['insights', 'Insights & journal'], ['longterm', 'Long-term view'], ['execution', 'Execution & routing'], ['brief', 'Weekly brief']]],
  riskview: ['Risk', [['riskview', 'Portfolio & risk'], ['risk', 'Risk controls'], ['margin', 'Margin center'], ['diversify', 'Diversification']]],
  tax: ['Taxes', [['tax', 'Taxes'], ['taxpilot', 'Tax autopilot']]],
  money: ['Net Worth', [['money', 'Net Worth'], ['private', 'Private markets'], ['currencies', 'Currencies']]],
  accounts: ['Accounts', [['accounts', 'All accounts'], ['account', 'Alpaca account'], ['debitcard', 'Test card']]],
  brokers: ['Brokers', [['brokers', 'My brokers'], ['allbrokers', 'Every broker'], ['brightcash', 'Bright Cash']]],
  security: ['Security & protection', [['security', 'Security & help'], ['protection', 'Investor protection']]],
};
// Old address → the merged page that now holds it (#/aibots → #/bots/aibots).
const MERGED_INTO = Object.fromEntries(Object.entries(HUBS).flatMap(([h, [, tabs]]) => tabs.filter(([k]) => k !== h).map(([k]) => [k, h])));
// The page a route draws: "bots/aibots" draws aibots; any other route draws itself.
const pageOf = route => { const [h, t] = route.split('/'); return t && HUBS[h]?.[1].some(([k]) => k === t) ? t : route; };
// The menu entry a route belongs to: "bots/aibots" and "bots" are both under Bots.
// Detail pages open from a list and belong under it in the menu (one Playbook under Strategies).
const PARENT = { playbook: 'strategies', strategy: 'strategies', luach: 'extras', speedlab: 'pairs' };
const entryOf = route => { const [h, t] = route.split('/'); return t && HUBS[h] ? h : PARENT[route] || route; };
const hubHref = (h, k) => (k === h ? `#/${h}` : `#/${h}/${k}`);
// SECT-01: sections the site has switched off (ME.hide). A menu entry goes when all of its tabs are off,
// and opens its first tab that is on.
const pageOff = k => isOff(ME?.hide, k);
const entryOff = k => (HUBS[k] ? HUBS[k][1].every(([t]) => pageOff(t)) : pageOff(k));
const firstOn = k => (HUBS[k] ? HUBS[k][1].find(([t]) => !pageOff(t))?.[0] || k : k);
const hrefOff = href => { const [r] = String(href).replace(/^#?\/?/, '').split('?'); return !!r && (HUBS[r] ? entryOff(r) : pageOff(pageOf(r))); };
// A menu list without its switched-off entries; a small heading goes when nothing is left under it.
const menuItems = items => items.filter(([k], i) => {
  if (k != null) return !entryOff(k);
  for (const [x] of items.slice(i + 1)) { if (x == null) return false; if (!entryOff(x)) return true; }
  return false;
});
// The browser title of each screen (tabs, history, screen readers: WCAG 2.4.2): its menu or tab name,
// else the text of its heading. Admin pages use their tab names.
const PAGE_TITLES = { login: 'Sign in', 'login-phone': 'Sign in by phone', register: 'Create your account', forgot: 'Reset your password', reset: 'Choose a new password', mfa: 'Two-factor code', verify: 'Verify your email', start: 'Get started', playbook: 'Playbook', strategy: 'Strategy', extras: 'My tools', luach: 'Luach', speedlab: 'Speed lab' };
function pageTitle(view, page) {
  const named = PAGE_TITLES[page] || CORE.find(([k]) => k === page)?.[1] || HUBS[page]?.[0] || Object.values(HUBS).flatMap(h => h[1]).find(([k]) => k === page)?.[1] || NAV.flatMap(g => g[1]).find(([k]) => k === page)?.[1];
  const h = $('h1', view), own = h ? [...h.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim() : '';
  return (named || own || '').replace(/[\u{1F300}-\u{1FAFF}]/gu, '').trim();
}
// The tab strip of a merged page (add-on tabs leave it while the add-on is off).
function hubTabs(page) {
  const h = HUBS[page] ? page : MERGED_INTO[page]; if (!h) return '';
  const [label, tabs] = HUBS[h], list = tabs.filter(([k]) => !pageOff(k) && !(ADDON_PAGES[k] && ME?.addons?.[ADDON_PAGES[k]] === false));
  if (list.length < 2) return '';
  return `<nav class="hubtabs chips" aria-label="${esc(label)}">${list.map(([k, t]) => `<a href="${hubHref(h, k)}"${k === page ? ' aria-current="page" class="on"' : ''}>${esc(t)}</a>`).join('')}</nav>`;
}
// Related: links from a page to the features it works with, shown at the end of the page (a page
// never links to itself). The strategy and Playbook pages also link their own backtest, bot and
// Marketplace listing at the top (relatedHtml from the page files).
const R = {
  strategies: ['strategies', 'Strategy library'], playbooks: ['strategies/playbooks', 'Playbooks'], backtest: ['strategies/backtest', 'Backtest'], breakout: ['strategies/breakout', 'Momentum breakout'], levorb: ['strategies/levorb', 'Leveraged ETF breakout'], highdiv: ['strategies/highdiv', 'High dividend strategy'], bots: ['bots', 'My bots'],
  aibots: ['bots/aibots', 'AI bots'], agents: ['bots/agents', 'Forecasts & AI agents'], schedule: ['schedule', 'Scheduled trades'], signals: ['signals', 'Alerts to trades'],
  aisignals: ['signals/aisignals', 'AI signals'], fleet: ['signals/fleet', 'Signal fleet'], risk: ['riskview/risk', 'Risk controls'], riskview: ['riskview', 'Portfolio & risk'],
  margin: ['riskview/margin', 'Margin center'], short: ['short', 'Short selling'], mStrat: ['marketplace/sharedstrategies', 'Shared strategies'], mBots: ['marketplace/aimarket', 'AI strategy marketplace'],
  mPorts: ['marketplace/sharedportfolios', 'Shared portfolios'], mChan: ['marketplace/signalchannels', 'Signal channels'], traders: ['marketplace/traders', 'Top traders'],
  portfolios: ['portfolios', 'Portfolios'], robo: ['portfolios/robo', 'Automated portfolios'], rules: ['portfolios/rules', 'Rules across accounts'], accounts: ['accounts', 'All accounts'],
  taxpilot: ['tax/taxpilot', 'Tax autopilot'], tax: ['tax', 'Taxes'], insights: ['insights', 'Performance'], orders: ['orders', 'Orders'], watchlists: ['watchlists', 'Watchlists'],
  chart: ['chart', 'Chart'], scanner: ['scanner', 'Scanners'], analyze: ['analyze', 'Stock & fund analyzer'], research: ['research', 'Research & news'], calendar: ['calendar', 'Calendar & events'],
  aitools: ['ai/aitools', 'AI tools'], options: ['options', 'Options'], learn: ['learn', 'Learning center'], code: ['developers/code', 'Code lab'], developers: ['developers', 'Developer API'],
  agenthub: ['developers/agenthub', 'Agents & API'], wealth: ['wealth', 'Investing toolkit'], sp500: ['wealth/sp500', 'S&P 500 plan'], retirement: ['retirement', 'Retirement & IRAs'],
  money: ['money', 'Net Worth'], spend: ['spend', 'Invest as you spend'], funding: ['funding', 'Plans & billing'], security: ['security', 'Security & protection'], settings: ['settings', 'Settings'], inbox: ['inbox', 'Inbox'],
  pairs: ['pairs', 'Pairs & stat arb'], invest: ['invest', 'Futures, bonds & more'],
};
const RELATED = (() => {
  const g = (keys, list) => Object.fromEntries(keys.map(k => [k, list]));
  return {
    ...g(['strategies', 'playbooks', 'backtest', 'breakout', 'levorb', 'highdiv'], ['strategies', 'playbooks', 'backtest', 'breakout', 'levorb', 'highdiv', 'bots', 'mStrat', 'risk']),
    ...g(['bots', 'aibots', 'agents'], ['bots', 'aibots', 'strategies', 'backtest', 'mBots', 'risk', 'schedule']),
    ...g(['signals', 'aisignals', 'fleet'], ['signals', 'aisignals', 'fleet', 'mChan', 'traders', 'risk']),
    ...g(['pairs', 'statarb'], ['backtest', 'bots', 'code', 'risk']),
    ...g(['portfolios', 'robo', 'aifunds', 'rules'], ['portfolios', 'robo', 'rules', 'mPorts', 'accounts', 'taxpilot', 'riskview']),
    ...g(['marketplace', 'traders', 'aimarket', 'sharedstrategies', 'sharedportfolios', 'signalchannels'], ['strategies', 'aibots', 'portfolios', 'fleet', 'risk']),
    ...g(['developers', 'agenthub', 'code', 'quantconnect', 'alpaca-dev'], ['developers', 'agenthub', 'code', 'backtest', 'risk']),
    ...g(['scanner', 'leaders'], ['watchlists', 'chart', 'signals', 'analyze']),
    ...g(['analyze', 'earnings'], ['chart', 'research', 'calendar', 'watchlists']),
    ...g(['research', 'news', 'intel', 'institutions'], ['analyze', 'aitools', 'calendar', 'watchlists']),
    ...g(['ai', 'aitools'], ['research', 'analyze', 'agenthub']),
    ...g(['options', 'optionslab'], ['margin', 'risk', 'learn']),
    short: ['margin', 'risk', 'options'],
    ...g(['riskview', 'risk', 'margin'], ['riskview', 'risk', 'margin', 'short', 'insights']),
    ...g(['insights', 'longterm', 'execution'], ['orders', 'riskview', 'tax']),
    ...g(['tax', 'taxpilot'], ['tax', 'taxpilot', 'insights', 'robo']),
    ...g(['wealth', 'sp500', 'lowcost'], ['sp500', 'schedule', 'portfolios', 'retirement']),
    retirement: ['wealth', 'tax'], schedule: ['sp500', 'bots', 'risk'],
    ...g(['money', 'private', 'currencies'], ['accounts', 'spend']), spend: ['money', 'sp500'],
    ...g(['invest', 'alpaca-tools', 'tokenized'], ['options', 'money']),
    ...g(['accounts', 'brokers', 'account', 'allbrokers', 'brightcash', 'debitcard'], ['funding', 'money', 'security']),
    ...g(['text', 'hotline'], ['security', 'settings']), ...g(['security', 'protection'], ['learn', 'settings']),
    chart: ['options', 'scanner', 'watchlists', 'analyze'], watchlists: ['scanner', 'chart', 'research'], calendar: ['analyze', 'research'],
    tradetools: ['riskview', 'risk', 'chart'], workspace: ['chart', 'watchlists'], values: ['portfolios', 'risk'], learn: ['security', 'wealth'],
    brief: ['insights', 'money'], aimanager: ['portfolios', 'robo', 'strategies', 'riskview'],
  };
})();
// One "Related" row. Each item is [route, label]; a route of the current page or its tab is left out.
const relatedHtml = (items, here) => {
  const list = items.filter(([href]) => pageOf(href) !== here && href !== here && !hrefOff(href));
  return list.length ? `<nav class="related" aria-label="Related"><span>Related</span>${list.map(([href, t]) => `<a href="#/${href}">${esc(t)}</a>`).join('')}</nav>` : '';
};
// The day trading chip (DAY-02) on the pages where orders are placed: the tilt level, day trades left on real
// accounts and a held day plan's limit, linking to #/daytrader. Quiet when it can't load.
const DAY_CHIP = new Set(['trade', 'active']);
async function addDayChip(view, page) {
  if (!DAY_CHIP.has(page) || !ME) return;
  let d; try { d = await api('/daycoach?lite=1'); } catch { return; }
  if (!view.isConnected) return;
  $$('.dtchip', view).forEach(x => x.remove());
  const word = { calm: 'Calm', warm: 'Warming up', hot: 'Tilt risk high' }[d.level] || 'Calm';
  const html = `<a class="dtchip dt-${esc(d.level)}" href="#/daytrader" title="Open the Day trading hub"><span class="dtdot" aria-hidden="true"></span><b>${word}</b>${d.block ? ' <span class="mu">· day plan limit reached</span>' : !d.planSaved ? ' <span class="mu">· no plan for today yet</span>' : ''}</a>`;
  const h1 = $('h1', view), top = h1 && [...view.children].find(c => c === h1 || c.contains(h1));
  if (top) top.insertAdjacentHTML('afterend', html); else view.insertAdjacentHTML('afterbegin', html);
}
function addRelated(view, page) {
  if (!RELATED[page] || $(':scope > .related.pagerel', view)) return;
  const html = relatedHtml(RELATED[page].map(k => R[k]).filter(Boolean), page); if (!html) return;
  view.insertAdjacentHTML('beforeend', html.replace('class="related"', 'class="related pagerel"'));
}
// Puts the tab strip right under the page title (after the Home clock and the page's own top row).
function addHubTabs(view, page) {
  if ($('.hubtabs', view)) return;
  const html = hubTabs(page); if (!html) return;
  const h1 = $('h1', view), top = h1 && [...view.children].find(c => c === h1 || c.contains(h1));
  if (!top) return view.insertAdjacentHTML('afterbegin', html);
  // A title row (or the title itself) gets the tabs below it; a title inside a card gets them above the card.
  if (top === h1 || top.classList.contains('row') || top.classList.contains('pagehead')) top.insertAdjacentHTML('afterend', html);
  else top.insertAdjacentHTML('beforebegin', html);
}
// Simple line icons (24x24 paths) for the menu.
const ICONS = {
  aimanager: '<circle cx="12" cy="12" r="9"/><path d="M12 3v9l6.4 6.4"/><path d="M15.5 6l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z"/>',
  active: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  tradetools: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 19h8"/>',
  aimarket: '<path d="M3 9l2-5h14l2 5M3 9v11h18V9"/><circle cx="12" cy="15" r="2.5"/>', sharedstrategies: '<path d="M4 18l5-6 4 3 7-9"/><path d="M3 21h18"/>', sharedportfolios: '<circle cx="12" cy="12" r="9"/><path d="M12 3v9l7 4"/>', signalchannels: '<path d="M5 12a7 7 0 0 1 14 0M8 12a4 4 0 0 1 8 0"/><circle cx="12" cy="14" r="1.5"/><path d="M12 16v5"/>',
  aitools: '<path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>', agenthub: '<rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4M9 12h.01M15 12h.01M9 16h6"/>', aibots: '<path d="M4 17l5-5 4 4 7-8"/><circle cx="20" cy="8" r="1.5"/><path d="M4 21h16"/>', aisignals: '<path d="M2 12h4l3-8 4 16 3-8h6"/>', intel: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M8 11h6M11 8v6"/>',
  business: '<path d="M3 7h18v13H3z"/><path d="M8 7V4h8v3M3 12h18"/>', invoices: '<path d="M6 2h9l4 4v16H6z"/><path d="M9 10h7M9 14h7M9 18h4"/>',
  books: '<path d="M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z"/><path d="M20 4h-6v16h6z"/>', bank: '<path d="M3 10h18L12 4z"/><path d="M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18"/>',
  inventory: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>', payroll: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/>',
  traders: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>', robo: '<rect x="5" y="8" width="14" height="11" rx="2"/><path d="M12 4v4M9 13h.01M15 13h.01M9 16h6"/>',
  analyze: '<circle cx="10" cy="10" r="6"/><path d="M21 21l-6.5-6.5M7.5 11l2-2 1.5 1.5 2-2.5"/>', lowcost: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .9-3 2.2 0 3 6 1.6 6 4.6 0 1.3-1.3 2.2-3 2.2-1.4 0-2.6-.6-3-1.6M12 6v2M12 16v2"/>',
  earnings: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/><path d="M14 6l3-3 3 3"/>', leaders: '<path d="M3 20h18M6 20V12M11 20V8M16 20V4"/><path d="M14 4h4v4"/>',
  short: '<path d="M3 6l6 6 4-4 8 8"/><path d="M21 10v6h-6"/>', margin: '<path d="M3 12h18M12 3v18"/><circle cx="12" cy="12" r="9"/>', aifunds: '<path d="M4 18l5-6 4 3 7-9"/><circle cx="18" cy="17" r="3"/><path d="M18 15.5v3M16.5 17h3"/>',
  currencies: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  bizinvest: '<path d="M4 19V5M4 19h16"/><path d="M8 15l4-5 3 3 5-7"/>',
  bizbank: '<path d="M4 7h16M4 12h10M4 17h7"/><path d="M15 17l2 2 4-4"/>',
  bizpending: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  bizbooks: '<path d="M5 3h12a2 2 0 0 1 2 2v16H7a2 2 0 0 1-2-2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  bizreports: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  riskview: '<path d="M12 3v9l7 4"/><circle cx="12" cy="12" r="9"/>',
  retirement: '<path d="M3 21h18M5 21V10l7-6 7 6v11"/><path d="M10 21v-6h4v6"/>',
  playbooks: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><path d="M10 6.5h4v11h0"/>',
  developers: '<path d="M8 8l-5 4 5 4M16 8l5 4-5 4M14 4l-4 16"/>',
  research: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h5"/>',
  tokenized: '<path d="M12 2l8 5v10l-8 5-8-5V7z"/><path d="M8 12h8"/>',
  protection: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  brokers: '<path d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3"/>',
  sp500: '<path d="M3 17l5-5 4 4 8-9"/><path d="M14 7h6v6"/>',
  pairs: '<path d="M7 4v16M17 4v16M4 8h6M14 16h6"/>',
  statarb: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
  strategies: '<path d="M12 3v18M5 8h14M7 13h10M9 18h6"/>',
  signals: '<path d="M4 12h4l3-8 4 16 3-8h2"/>',
  dashboard: '<path d="M3 3v18h18"/><path d="M7 14l4-4 3 3 5-6"/>', trade: '<path d="M7 17 17 7M9 7h8v8"/>',
  orders: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', positions: '<path d="M21 12a9 9 0 1 1-9-9v9z"/><path d="M12 3a9 9 0 0 1 9 9h-9z"/>',
  watchlists: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>', markets: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>',
  options: '<path d="M3 6h18M3 12h18M3 18h18M9 3v18M15 3v18"/>', calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>',
  backtest: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5M12 7v5l3 2"/>', bots: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 8V4M9 14h.01M15 14h.01"/>',
  schedule: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>', quantconnect: '<path d="M21 16V8l-9-5-9 5v8l9 5z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
  account: '<path d="M3 10l9-6 9 6M5 10v9h14v-9M9 19v-5h6v5"/>', funding: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  referrals: '<path d="M20 12v9H4v-9M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z"/>',
  tax: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 15l6-6M9.5 9.5h.01M14.5 14.5h.01"/>',
  text: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>', hotline: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>', settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 13H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 10h.1a2 2 0 1 1 0 4z"/>',
  extras: '<path d="M12 3l2.200 5.400 5.800.500-4.400 3.800 1.400 5.700L12 15.300 6.999 18.400l1.400-5.700L4 8.900l5.800-.500z"/>',
  'admin-phoneaccts': '<rect x="7" y="2" width="10" height="20" rx="2"/><circle cx="12" cy="10" r="2.200"/><path d="M8.500 16c.700-1.600 2-2.400 3.500-2.400s2.800.800 3.500 2.400M11 19h2"/>',
  'admin-phone': '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
  'admin-ai': '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
  'admin-readme': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  'admin-users': '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.7.8 2.7 2.6 3 5.2"/>',
  'admin-prices': '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  'admin-money': '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/>',
  'admin-support': '<path d="M4 5h16v11H8l-4 4z"/><path d="M8 9h8M8 12.5h5"/>',
  'admin-setup': '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  admin: '<path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6z"/>',
  wealth: '<path d="M3 20h18M5 20V10M10 20V6M15 20v-8M20 20V4"/>', 'alpaca-tools': '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  'daytrader': '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.900 4.900l2.100 2.100M17 17l2.100 2.100M4.900 19.100 7 17M17 7l2.100-2.100"/>',
  'compare': '<path d="M7 4v16M17 4v16M3 8l4-4 4 4M13 16l4 4 4-4"/>',
  'admin-routing': '<circle cx="5" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M7 6h7a4 4 0 0 1 0 8h-4a4 4 0 0 0 0 4h7"/>',
  'compass': '<circle cx="12" cy="12" r="9"/><path d="M15.500 8.500l-2 5-5 2 2-5z"/>',
  'admin-giving': '<path d="M12 21s-7-4.400-9.300-9A5.400 5.400 0 0 1 12 6a5.400 5.400 0 0 1 9.300 6c-2.300 4.600-9.300 9-9.300 9z"/>',
  'admin-alpaca': '<path d="M4 19V5l8 7 8-7v14"/>', 'admin-upgrades': '<path d="M12 19V5M5 12l7-7 7 7"/><path d="M5 21h14"/>', 'admin-sponsored': '<path d="M4 11v2a1 1 0 0 0 1 1h2l5 4V6L7 10H5a1 1 0 0 0-1 1z"/><path d="M16 8a5 5 0 0 1 0 8M19 5a9 9 0 0 1 0 14"/>', 'admin-business': '<path d="M3 7h18v13H3zM8 7V4h8v3"/>', 'admin-admins': '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>', 'admin-keys': '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>', 'admin-security': '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>', 'admin-database': '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  chart: '<path d="M7 4v16M17 6v12M4 8h6v8H4zM14 9h6v6h-6z"/>', ai: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  agents: '<path d="M3 17l6-6 4 4 8-8"/><circle cx="21" cy="7" r="1"/><path d="M3 21h18"/>', news: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2"/><path d="M8 9h5M8 13h5"/>',
  scanner: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5M8 11h6M11 8v6"/>', optionslab: '<path d="M3 18c4 0 5-12 9-12s5 12 9 12"/><path d="M3 21h18"/>',
  institutions: '<path d="M3 21h18M5 21V10M19 21V10M9 21v-7M15 21v-7M2 10l10-6 10 6z"/>', code: '<path d="M8 8l-5 4 5 4M16 8l5 4-5 4M14 4l-4 16"/>',
  portfolios: '<path d="M12 3v9l7.8 4.5A9 9 0 1 1 12 3z"/><path d="M15 3.5A9 9 0 0 1 20.5 13H15z"/>', fleet: '<circle cx="5" cy="12" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 11l10-5M7 13l10 5"/>',
  marketplace: '<path d="M3 9l2-5h14l2 5M3 9v11h18V9M3 9h18M9 20v-6h6v6"/>', insights: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  risk: '<path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6z"/><path d="M12 8v5M12 16h.01"/>', spend: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M16 15h2"/>',
  security: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', learn: '<path d="M2 8l10-5 10 5-10 5z"/><path d="M6 10v5c3 3 9 3 12 0v-5"/>',
  longterm: '<path d="M3 20h18"/><path d="M4 16l5-5 4 3 7-8"/><circle cx="20" cy="6" r="1"/>', execution: '<path d="M4 6h10M4 12h16M4 18h7"/><path d="M17 3l3 3-3 3"/>',
  workspace: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="5" rx="1"/><rect x="13" y="10" width="8" height="11" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/>',
  accounts: '<rect x="2" y="7" width="20" height="13" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M2 13h20"/>',
  'admin-system': '<path d="M3 12h4l3-7 4 14 3-7h4"/>', 'admin-analytics': '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  private: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  money: '<path d="M3 10h18M5 10V20M9 10v10M15 10v10M19 10v10M3 20h18M12 3l9 5H3z"/>',
  luach: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/><path d="M12 12l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z"/>',
  brief: '<path d="M5 3h10l4 4v14H5z"/><path d="M14 3v5h5M8 12h8M8 16h6"/>', taxpilot: '<path d="M12 3v18M17 7.5c0-1.9-2.2-3-5-3s-5 1.1-5 3 2.2 2.7 5 3.3 5 1.4 5 3.5-2.2 3.2-5 3.2-5-1.3-5-3.2"/>',
  'admin-brokerage': '<path d="M3 10l9-6 9 6M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18"/>',
  'admin-email': '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  'admin-comms': '<path d="M4 5h16v11H8l-4 4z"/><path d="M8 9h8M8 12h5"/>',
  'admin-sections': '<rect x="3" y="5" width="18" height="6" rx="3"/><circle cx="18" cy="8" r="1.2"/><rect x="3" y="13" width="18" height="6" rx="3"/><circle cx="6" cy="16" r="1.2"/>', 'admin-hosting': '<rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/><path d="M7 7.5h.01M7 16.5h.01"/>', 'admin-strategies': '<path d="M12 3v18M5 8h14M7 13h10M9 18h6"/>', 'admin-seo': '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5M8 12l2-2 2 2 2-3"/>', 'admin-agents': '<path d="M8 8l-5 4 5 4M16 8l5 4-5 4"/><circle cx="12" cy="12" r="1.5"/>', 'admin-data': '<path d="M3 12h4l3-7 4 14 3-7h4"/><circle cx="12" cy="12" r="0.5"/>', 'admin-trust': '<path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6z"/><path d="M9 12l2 2 4-4"/>',
  invest: '<path d="M4 19h16M6 16V9M10 16V5M14 16v-6M18 16V7"/>',
  rules: '<path d="M4 6h16M4 12h10M4 18h6"/><path d="M17 14l2 2 3-4"/>',
  start: '<path d="M5 21V4h11l-2 4 2 4H5"/>',
  earn: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
  android: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>', inbox: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  values: '<path d="M12 21s-7-4.4-9.3-9A5.4 5.4 0 0 1 12 6a5.4 5.4 0 0 1 9.3 6c-2.3 4.6-9.3 9-9.3 9z"/>', star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
};
// A page without its own picture gets the picture of the section it belongs to (a tab), or a compass: never an empty gap.
const icon = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k] || ICONS[String(k).split('/').pop()] || ICONS[String(k).split('/')[0]] || ICONS.compass}</svg>`;
const isPaid = u => u && ((u.role === 'admin' && !u.previewPlan) || (['pro', 'elite', 'ultimate'].includes(u.plan) && ['active', 'trialing', null, undefined].includes(u.planStatus)));
const routes = {};
// Readable names for the security log.
const EVENT_LABELS = {
  register: 'Account created', login: 'Signed in', login_failed: 'Failed sign-in', mfa_failed: 'Wrong two-factor code', password_changed: 'Password changed',
  password_reset: 'Password reset', password_reset_requested: 'Password reset requested', email_verified: 'Email verified', phone_verified: 'Phone verified',
  totp_enabled: 'Two-factor login turned on', totp_disabled: 'Two-factor login turned off', google_linked: 'Google sign-in linked', account_deleted: 'Account deleted',
  brokerage_link_started: 'Broker sign-in started', brokerage_link_unfinished: 'Broker sign-in not finished', alpaca_connected: 'Alpaca keys connected', alpaca_oauth_connected: 'Alpaca connected', alpaca_oauth_failed: 'Alpaca sign-in not finished', alpaca_oauth_disconnected: 'Alpaca disconnected', brokerage_connected: 'Brokerage connected', brokerage_disconnected: 'Brokerage disconnected',
  broker_account_created: 'Brokerage application sent', broker_account_updated: 'Brokerage contact details changed', broker_documents_uploaded: 'Identity documents uploaded',
  ach_linked: 'Bank account linked', admin_user_update: 'Admin user update', transfer: 'Bank transfer', order: 'Order', alpaca_order: 'Order', alpaca_order_replaced: 'Order changed', alpaca_cancel_all: 'All orders cancelled',
  position_closed: 'Position closed', positions_closed_all: 'All positions closed', account_config: 'Account settings changed', checkout_started: 'Checkout started',
  sms_command: 'Text command', hotline_command: 'Phone command', hotline_ai: 'Phone AI request', hotline_pin_failed: 'Wrong phone PIN', ledger_update: 'Balance update',
};
// Live streams and timers belong to the page that opened them; they stop on navigation.
const cleanups = [];
const onLeave = fn => cleanups.push(fn);
// quiet: the same page drawn again in the background with fresh data (live refresh); the page on
// screen stays until the new one is ready, then they swap at the same scroll position.
// Reloads the signed-in user (plan, settings) after a change saved on any page.
// The switched-off sections, asked for again at most every 3 minutes while the app stays open.
let hideAt = Date.now();
function freshHide() {
  if (Date.now() - hideAt < 180e3) return;
  const at = hideAt = Date.now();
  api('/auth/me').then(r => { if (ME && r.user) { ME.beta = r.user.beta; betaBanner(); }
    if (ME && r.user && JSON.stringify(ME.hide) !== JSON.stringify(r.user.hide)) { ME.hide = r.user.hide; if (!userBusySince(at)) render({ quiet: true }); } }).catch(() => {});
}
const refreshMe = async () => { ME = (await api('/auth/me')).user; noticeBanners(); };
// The page's outline shown while a new page loads (it keeps the footer at the bottom too).
// Beginner guides ("How this page works") on the more advanced pages: the small text file loads once
// in the background, then each page adds its guide before it is shown.
// Notes about how the site is set up (a missing key, "not set up on this server", "Admin → Keys")
// are for the owner. For everyone else such a line becomes one plain sentence, wherever it appears.
const SETUP_NOTE = /\b[A-Z][A-Z0-9]{2,}_(?:[A-Z0-9]+_)*(?:KEY|SECRET|TOKEN|ID|URL|FROM)\b|Admin\s*→|(?<!not )\bon (?:this|the) server\b(?! at)|\bthe owner (?:adds|needs|sets)\b/;
let setupTimer = null;
function hideSetupNotes() {
  if (!ME || ME.role === 'admin') return;
  for (const el of $$('#view p, #view li, #view small, #view .banner, #view .mu, #view .err')) {
    if (el.dataset.setup || el.closest('pre, code, [data-keep-setup]')) continue;
    const t = el.textContent; if (t.length < 12 || t.length > 700 || !SETUP_NOTE.test(t)) continue;
    if (el.querySelector('input, select, textarea, button, form, p, li, table')) continue;
    // Only the sentences about the setup go; the rest of the paragraph stays (a line with its own link is replaced whole).
    const rest = el.querySelector('a, details') ? '' : t.trim().split(/(?<=[.!?])\s+/).filter(x => !SETUP_NOTE.test(x)).join(' ');
    el.dataset.setup = '1'; el.textContent = rest || 'This is not available yet.';
  }
}
new MutationObserver(() => { clearTimeout(setupTimer); setupTimer = setTimeout(hideSetupNotes, 60); }).observe(document.body, { childList: true, subtree: true });
let GUIDES = null;
const guidesP = import('./pages/guides.js').then(m => (GUIDES = m)).catch(() => null);
// Page help: the round "i" next to the title (and its gear) opens the page's guide (pages/guides.js).
// A page that redraws its own title (live pages) gets its "i" back from the watcher below.
let INFO_ROUTE = null, infoTimer = null;
function addInfo(view, route) {
  INFO_ROUTE = { view, route };
  const opts = { practice: state.account === 'paper' };
  if (GUIDES) return GUIDES.addInfo(view, route, opts);
  guidesP.then(m => m && view.isConnected && m.addInfo(view, route, opts));
}
const addGuide = addInfo; // older name
new MutationObserver(() => {
  clearTimeout(infoTimer);
  infoTimer = setTimeout(() => { const c = INFO_ROUTE; if (!c || !GUIDES || !c.view.isConnected || c.view.style.visibility === 'hidden') return; /* a redraw still swapping in: its i comes once it is shown */ const h1 = $('.pagehead h1', c.view) || $('h1', c.view); if (h1 && !h1.querySelector('.pinfo')) GUIDES.addInfo(c.view, c.route, { practice: state.account === 'paper' }); }, 80);
}).observe(document.body, { childList: true, subtree: true });
const SKELETON = '<div class="skel"><div class="h1"></div><div class="box"></div><div class="w60"></div><div></div><div class="box"></div></div>';
async function render(opts) {
  const quiet = opts?.quiet === true;
  swrOn = !quiet; // a normal draw may use remembered data (see api); a quiet redraw always fetches
  const began = Date.now();
  if (!quiet) render.startedAt = began;
  noticeBanners();
  while (cleanups.length) { try { cleanups.pop()(); } catch {} }
  const [route, q] = (location.hash.slice(2) || 'dashboard').split('?');
  // A page that was merged into another: its old address opens its tab there (bookmarks keep working).
  if (route === 'chart/workspace') { location.replace('#/workspace'); return; } // its address until WS-01
  { const [h, t] = route.split('/'); if (t && HUBS[h] && pageOf(route) === route && (HUBS[t] || MERGED_INTO[t])) { location.replace(`#/${t}${q !== undefined ? '?' + q : ''}`); return; } } // a tab that moved to another page (accounts/brokers, BROK-01)
  if (MERGED_INTO[route]) { location.replace(`#/${MERGED_INTO[route]}/${route}${q !== undefined ? '?' + q : ''}`); return; }
  const page = pageOf(route), entry = entryOf(route);
  if (ME && !PREFETCH) freshHide();
  if (ME && ME.role !== 'admin' && HUBS[route] && pageOff(route) && !entryOff(route)) { location.replace(hubHref(route, firstOn(route))); return; }
  if (PREFETCH && route === 'pf-wait') return; // the hidden copy waits until it is told to start
  // Each render gets a fresh container: requests still in flight from the previous page then
  // write into a detached element instead of overwriting the page the user moved to.
  if (!render.ver) render.ver = (CFG ? Promise.resolve(CFG) : api('/config').catch(() => null)).then(c => { BETA_CFG = c?.beta || null; betaBanner(); const v = c?.version; if (v && $('#siteVer')) $('#siteVer').textContent = 'Brightolio ' + v; });
  const view = document.createElement('div');
  // Re-drawing the same page (after pressing a button, saving, switching a tab) keeps the page on
  // screen until the new one is ready, at the same scroll position: nothing flashes empty and the
  // footer never jumps up. Moving to another page shows the loading outline at once and fades in.
  const samePage = route === render.last && !!$('#view').firstElementChild;
  // Only the newest redraw is ever shown: an older one that finishes later is dropped.
  const mine = render.seq = (render.seq || 0) + 1;
  const swap = quiet || samePage;
  if (route !== render.last) { view.className = 'enter'; render.last = route; if (!PREFETCH) { countVisit(page); keepLast(route); savedNote.failed = false; if (!savedNote.n) $('#savedNote')?.remove(); } }
  const keepY = scrollY;
  if (swap) { $('#view').style.position = 'relative'; view.style.cssText = 'visibility:hidden;position:absolute;left:0;right:0;top:0'; $('#view').append(view); }
  else {
    view.innerHTML = SKELETON;
    $('#view').replaceChildren(view);
    if (!PREFETCH) guardRender(view, { retry: () => render() });
    // A new page starts at the top instead of keeping the previous page's scroll position.
    scrollTo(0, 0);
  }
  if (!ME && !['login', 'login-phone', 'register', 'mfa', 'forgot', 'reset', 'verify', 'open-account'].includes(route)) { if (route === 'assist' || route === 'chart' || (route === 'brokers' && sessionStorage.getItem('qp_snap'))) keepNext(); location.hash = '#/login'; return; }
  // EMAIL-01: a new member enters the emailed code before anything else opens.
  if (ME?.confirmEmail && !['confirm', 'verify', 'reset'].includes(route)) { if (!PREFETCH) location.hash = '#/confirm'; return; }
  if (!ME && route === 'open-account') keepNext(); // a link from a text message: back here after signing in
  // Signed in, the legal links live at the bottom of the menu: the page has no footer that could move.
  document.body.classList.toggle('signedin', !!ME); document.body.classList.toggle('signedout', !ME);
  // W-01: the sign-in and sign-up pages stand alone, also for someone still signed in; nothing of an earlier
  // visit (email, balance) stays in the page once signed out.
  const solo = !ME || AUTH_PAGES.has(route);
  document.body.classList.toggle('authpage', AUTH_PAGES.has(route)); authTop(solo && AUTH_PAGES.has(route));
  if (!ME) { $('#nav').replaceChildren(); render.navKey = null; $('#topPnl').replaceChildren(); $('#viewAs').replaceChildren(); }
  $('#top').hidden = solo; $('#nav').hidden = solo; $('#tabs').hidden = solo; $('#closeAllBtn').hidden = solo;
  document.body.classList.toggle('confirming', !!ME?.confirmEmail);
  $('#inboxBtn').hidden = !ME; if (ME && !PREFETCH) inboxCount();
  // Owner: switch between the full owner view and the view of each plan.
  const va = $('#viewAs'); va.hidden = ME?.role !== 'admin';
  if (!va.hidden) {
    CFG ||= await api('/config').catch(() => ({ plans: {} }));
    const cur = ME.previewPlan ? 'plan:' + ME.previewPlan : ME.previewAdviser === true ? 'mode:adviser' : ME.previewAdviser === false ? 'mode:software' : '';
    va.innerHTML = `<option value="">Owner view</option><optgroup label="Plans">` + Object.entries(CFG.plans || {}).map(([k, p]) => `<option value="plan:${k}" ${cur === 'plan:' + k ? 'selected' : ''}>View as ${esc(p.name)}</option>`).join('')
      + `</optgroup><optgroup label="Business mode"><option value="mode:software" ${cur === 'mode:software' ? 'selected' : ''}>View as software only</option><option value="mode:adviser" ${cur === 'mode:adviser' ? 'selected' : ''}>View as registered adviser</option></optgroup>`;
    va.classList.toggle('on', !!cur);
    // Previews need the password and a confirmation; going back to the owner view does not.
    va.onchange = async () => {
      const [kind, val] = va.value.split(':'), label = va.selectedOptions[0]?.textContent || '';
      let body = { plan: null };
      if (va.value) {
        const ok = await secureConfirm({ admin: true, title: label, okText: 'Start preview', html: `<p class="mu">${kind === 'mode' ? 'Pages show the site as it looks in this business mode (fees, wording, what strategies may do). It is a preview for you only: users and real trading keep the current mode.' : 'Menus, limits and upgrade prompts as a user on this plan sees them. Only for you.'} Choose "Owner view" to stop.</p>` });
        if (!ok) { va.value = cur; return; }
        body = { ...(kind === 'plan' ? { plan: val } : { adviser: val === 'adviser' }), confirmed: true, password: ok.password, confirm: ok.confirm };
      }
      try { await api('/admin/preview-plan', { method: 'PUT', body }); } catch (e) { alert(e.message); va.value = cur; return; }
      ME = (await api('/auth/me')).user; CFG = null; render();
    };
  }
  if (!quiet) setMenu(false); // a background refresh leaves an open phone menu open
  if (ME) { TB.mark(page, entry, pageOff); if (pageOff('inbox')) $('#inboxBtn').hidden = true; if (!PREFETCH && !quiet) TB.tell({ onBack: () => { const v = DP.set({ bar: 'home' }); TB.mark(page, entry, pageOff); api('/prefs/display', { method: 'PUT', body: { value: v } }).catch(() => {}); } }); }
  if (ME) {
    // Signing in for the Android app: back to the app once signed in here.
    if (sessionStorage.getItem('qp_next') === 'handoff') { sessionStorage.removeItem('qp_next'); location.href = '/api/auth/app-handoff'; return; }
    { const n = sessionStorage.getItem('qp_next_page'); if (n && (route === '' || route === 'dashboard' || route === 'start')) { sessionStorage.removeItem('qp_next_page'); if (nextOk(n)) return void location.replace(n); } }
    await Promise.all([accounts(), loadPrefs(), loadExtras()]); await defaultAccount();
    // Signed out meanwhile (another tab, an expired session): the 401 handler already went to sign-in.
    if (!ME) return;
    const groups = ME.role === 'admin' ? [adminNav(), ...NAV] : NAV;
    if (EXTRAS.voice || $('#voiceBtn')) import('./pages/extras.js').then(m => m.voiceButton(shared)).catch(() => {});
    // Groups start folded; their arrow opens them (remembered). The group holding the current page opens.
    const opened = [...navOpen(), ...$$('#nav .grp.sec[aria-expanded="true"]').map(b => b.dataset.g)];
    const START = await import('./pages/start.js').then(m => m.startDone()).catch(() => true);
    // The menu is built again only when something in it changes (page, plan, add-ons, trading mode):
    // a background refresh of the page never rebuilds it, so a tap on the menu is never lost.
    const navKey = JSON.stringify([route === 'start', ME.role, ME.plan, ME.planStatus, ME.previewPlan, ME.previewAdviser, ME.addons, ME.email, ME.trialUsed, ME.hide, START, state.account, TOOL_KEYS.some(k => EXTRAS[k])]);
    if (render.navKey !== navKey || !$('#nav').firstElementChild) {
    render.navKey = navKey;
    const link = ([k, t]) => k == null ? `<div class="navsub">${esc(t)}</div>` : `<a href="${hubHref(k, firstOn(k))}" data-e="${k}" class="${k === entry ? 'on' : ''}">${icon(k)}${t}</a>`;
    const core = [...menuItems(CORE).filter(([k]) => k !== 'start' || ((!START || route === 'start') && helpOn())), ...(TOOL_KEYS.some(k => EXTRAS[k]) && !pageOff('extras') ? [['extras', 'My tools']] : [])];
    $('#nav').innerHTML = `<div class="navcore">${core.map(link).join('')}</div>` + groups.map(([g, items]) => { const list = menuItems(items).filter(([k]) => !(ADDON_PAGES[k] && ME.addons?.[ADDON_PAGES[k]] === false)), open = opened.includes(g) || list.some(([k]) => k === entry);
      if (!list.length) return '';
      if (list.length === 1 && list[0][0] != null) return `<div class="navone">${link([list[0][0], g])}</div>`;
      return `<button type="button" class="grp sec" data-g="${esc(g)}" aria-expanded="${open}"><span class="chev" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></span><span class="gname">${g}</span><span class="gcount" aria-hidden="true">${list.filter(([k]) => k != null).length}</span></button><div class="grpbody" ${open ? '' : 'hidden'}>${list.map(link).join('')}</div>`; }).join('')
      + (isPaid(ME) ? '' : `<a href="#/funding" class="upsell">${icon('star')}${ME.trialUsed ? 'Upgrade to Pro' : 'Try Pro free for 14 days'}</a>`)
      + `<div class="grp">${esc(ME.email)}</div><a href="#" id="navLogout">${icon('account')}Sign out</a>`
      // No legal links or disclaimer here: the page <footer> in app.html is the only copy (D-FOOT-1).
      ;
    drawModeBtn();
    $('#navLogout').onclick = e => { e.preventDefault(); $('#logout').click(); };
    }
    // Moving to another page only moves the highlight and opens its group: the menu is not rebuilt (PERF-03).
    for (const a of $$('#nav a[href^="#/"]:not(.upsell)')) a.classList.toggle('on', a.dataset.e === entry);
    drawTools($('#nav'), entry, route, new URLSearchParams(q), { esc, off: hrefOff });
    const curBody = $('#nav a.on')?.closest('.grpbody');
    if (curBody?.hidden) { curBody.hidden = false; curBody.previousElementSibling?.setAttribute('aria-expanded', 'true'); }
    updateBadge(); refreshTopPnl();
  }
  if (ME && !PREFETCH && (route === 'login' || route === 'login-phone' || route === 'register')) { alreadyIn(view); if (swap) { for (const c of [...$('#view').children]) if (c !== view) c.remove(); view.style.cssText = ''; } return; }
  const show = () => { for (const c of [...$('#view').children]) if (c !== view) c.remove(); view.style.cssText = ''; scrollTo(0, keepY); };
  try {
    await loadPrefs();
    // The page's "i" joins its title as soon as the title is drawn (the observer above adds it), not
    // only once the page has loaded all its data: on a slow phone that could take many seconds.
    if (!PREFETCH && ME && (ME.role === 'admin' || !pageOff(page))) INFO_ROUTE = { view, route: ownerOnly(page) || !routes[page] ? 'dashboard' : page };
    // A section that is off: a short page instead. Admins can still open it by its address.
    if (ME && ME.role !== 'admin' && pageOff(page)) { view.innerHTML = OFF_PAGE; document.title = 'Brightolio'; if (swap) show(); return; }
    // Owner pages open only for admins (the server refuses their data to anyone else too).
    try { await (routes[ownerOnly(page) ? 'dashboard' : page] || routes.dashboard)(view, new URLSearchParams(q)); if (render.seq === mine && view.isConnected) { if (page === 'trade') CMD.prefillTicket(view, new URLSearchParams(q)); addHubTabs(view, page); addSteps(view, page, new URLSearchParams(q), { esc, off: hrefOff }); addRelated(view, page); addDayChip(view, page); addGear(view, page); TB.point(view, page); { const t = pageTitle(view, page); document.title = t ? `${t} · Brightolio` : 'Brightolio'; } if (render.tracked !== page) { render.tracked = page; api('/a/track', { body: { route: page } }).catch(() => {}); } } } finally { if (render.seq === mine) swrOn = false; }
    if (!PREFETCH && !quiet && ME?.role === 'admin' && /^admin/.test(page)) import('./pages/admin-ask.js').then(m => m.questionCard(view, api, page === 'admin-security')).catch(() => {});
    if (!PREFETCH && ME) addGuide(view, ownerOnly(page) || !routes[page] ? 'dashboard' : page);
    if (swap) {
      if (!view.isConnected) return; // the user moved to another page meanwhile
      if (render.seq !== mine) { view.remove(); return; } // a newer redraw is on its way
      // A background redraw is dropped when the user typed or clicked while it loaded: swapping the page
      // now would throw away what they typed (the check before it started is not enough).
      if (quiet && userBusySince(began)) { view.remove(); return; }
      show();
    }
  }
  catch (e) {
    window.qpReport?.(e); // ERR-02: a mistake in a page's code is reported, not only shown
    if (quiet) { view.remove(); return; }
    if (swap && (!view.isConnected || render.seq !== mine)) { view.remove(); return; }
    // The server stayed busy through the quiet retries: a calm note with a way to try again, not an error.
    view.innerHTML = e.shed ? `<div class="card" role="status"><p class="mu" style="margin:0">${esc(SHED_TEXT)}</p><button class="small ghost" style="margin-top:8px" data-shed-retry>Try again</button></div>` : `<div class="card err">${esc(e.message)}</div>`;
    view.querySelector('[data-shed-retry]')?.addEventListener('click', () => render());
    if (swap) show();
  }
  finally { if (PREFETCH) parent.postMessage({ qpRendered: route }, location.origin); }
}
// Back from "Confirm with Google" (Admin → Keys): say what happened once, then drop it from the address.
function unlockNote() {
  const [h, q] = location.hash.split('?'); const m = new URLSearchParams(q || '').get('unlock');
  if (m === null || PREFETCH) return;
  history.replaceState(null, '', location.pathname + location.search + h);
  if (m !== 'ok' && m !== 'code') setTimeout(() => alert(m), 50);
}
unlockNote();
window.addEventListener('hashchange', () => { unlockNote(); render(); });
// A redraw a page asks for a moment after a save (render.soon(800)): it happens only if that page is
// still the one showing. Before, the timer redrew whatever page the user had moved to, and threw away
// what they were typing there (the end-to-end check lost a question sent on #/ai half a second after
// saving a strategy's rules).
render.soon = ms => { const at = location.hash; setTimeout(() => { if (location.hash === at) render(); }, ms); };
if (!PREFETCH) startFreezeGuard({ signedIn: () => !!ME });
// In-page jumps in "Related" rows (data-go="#bt"): scroll to that part of the page without changing the address.
// A jump to a form (the trade ticket from Get started) also puts the cursor in its first field.
addEventListener('click', e => { const b = e.target.closest?.('#view [data-go]'); if (!b) return; e.preventDefault(); const t = $(b.dataset.go, b.closest('#view')); if (!t) return; t.scrollIntoView({ behavior: 'smooth', block: 'start' }); if (t.matches('form')) t.querySelector('input:not([type=hidden]), select')?.focus({ preventScroll: true }); });
// Menu groups open and close from one listener on the menu, so it works even right after a rebuild.
$('#nav').addEventListener('click', e => {
  const b = e.target.closest('.grp.sec'); if (!b) return;
  const open = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', open); b.nextElementSibling.hidden = !open;
  const set = new Set(navOpen()); open ? set.add(b.dataset.g) : set.delete(b.dataset.g);
  try { localStorage.setItem('qp_nav_open2', JSON.stringify([...set])); } catch {}
});

// ---------- loading every section in the background ----------
// A few seconds after the app opens, a hidden copy of it opens every section of the menu once, one
// after another; everything they read lands in this app's memory, so each section then opens at
// once. A small card of our own (a ring that fills, with the percentage) shows the progress. The
// copy can only read (no orders, no saving); it runs at most once every 3 minutes, and it stops
// when the tab is hidden.
// The hidden copy is opened together with the app itself, while the app is still opening, and then
// waits: moving it from section to section later never shows the browser's own loading line (it
// only shows while a page opens, and the copy is already open by then).
// Pages behind the owner's password again (adminUnlocked) are never loaded in the background: the hidden copy can't
// ask for it, so it only got a 403 and a console error (FIX-10).
const PF_SKIP = new Set(['start', 'code', 'quantconnect', 'android', 'leaders', 'admin-agents', 'admin-upgrades', 'admin-seo', 'admin-keys', 'admin-prices', 'admin-security', 'admin-database']);
addEventListener('message', e => {
  if (e.origin !== location.origin || PREFETCH) return;
  const d = e.data?.qpData; if (!d) return;
  const [path, data, asked = Date.now()] = d, json = JSON.stringify(data); if (asked <= changedAt) return;
  SWR.set(path, { at: Date.now(), used: SWR.get(path)?.used, data, json, ok: true, p: Promise.resolve(data) }); keepSave();
});
let pfQuietUntil = 0;
for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, () => { pfQuietUntil = Date.now() + 2000; }, { capture: true, passive: true });
// Pages a person opens most are remembered on this device (page names only), so a slow or
// metered connection loads just those in the background instead of every section.
function countVisit(route) {
  try { const v = JSON.parse(localStorage.getItem('qp_visits') || '{}'); v[route] = (v[route] || 0) + 1; localStorage.setItem('qp_visits', JSON.stringify(v)); } catch {}
}
function topVisited(n) {
  try { return Object.entries(JSON.parse(localStorage.getItem('qp_visits') || '{}')).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k); } catch { return []; }
}
// Data Saver on, or a slow mobile connection: background loading stays small.
function lightData() {
  const c = navigator.connection; if (!c) return false;
  return !!c.saveData || /^(slow-2g|2g|3g)$/.test(c.effectiveType || '');
}
function pfFrameEarly() {
  if (PREFETCH || location.pathname !== '/app' || $('#pfFrame')) return;
  let known = false; try { known = !!localStorage.getItem('qp_me'); } catch {}
  if (!known && lightData()) return; // a first visit on a slow or metered connection skips it
  // Not when this tab already loaded everything in the last 3 minutes (it would only sit idle).
  try { if (Date.now() - +sessionStorage.getItem('qp_pf') < 180e3) return; } catch {}
  const frame = Object.assign(document.createElement('iframe'), { id: 'pfFrame', title: 'Background loading', tabIndex: -1, src: '/app?prefetch=1#/pf-wait' });
  frame.setAttribute('aria-hidden', 'true'); document.body.append(frame);
}
// The waiting copy starts on the first section when told to (and reads who is signed in again, for
// a sign-in that happened after it opened).
if (PREFETCH) addEventListener('message', async e => {
  if (e.origin !== location.origin || e.source !== parent || !e.data?.qpGo) return;
  if (!ME) await refreshMe().catch(() => {});
  location.hash = '#/' + e.data.qpGo;
});
function prefetchAll() {
  const frame = $('#pfFrame');
  if (PREFETCH || !frame || frame.dataset.used) return;
  // Every way out without loading removes the hidden copy, so it never runs a second app for nothing.
  const skip = () => { frame.remove(); };
  if (!ME || document.hidden) return skip();
  try { if (Date.now() - +sessionStorage.getItem('qp_pf') < 180e3) return skip(); sessionStorage.setItem('qp_pf', Date.now()); } catch {}
  const groups = ME.role === 'admin' ? [adminNav(), ...NAV] : NAV;
  const light = lightData();
  if (light && navigator.connection?.saveData && !topVisited(1).length) return skip();
  const all = light ? [...EVERYDAY, ...topVisited(6)] : [...EVERYDAY, ...[...CORE, ...groups.flatMap(g => g[1])].map(([k]) => k)];
  const list = [...new Set(all)].filter(k => routes[k] && !PF_SKIP.has(k) && !pageOff(k) && !(ADDON_PAGES[k] && ME.addons?.[ADDON_PAGES[k]] === false));
  if (!list.length) return skip();
  frame.dataset.used = '1';
  const bar = document.createElement('div'); bar.id = 'pfbar'; bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-label', 'Loading your data'); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100');
  // r = 15.9155 makes the ring's length 100, so the filled part is simply the percentage.
  bar.innerHTML = '<svg viewBox="0 0 36 36" aria-hidden="true"><circle class="pf-track" cx="18" cy="18" r="15.9155"/><circle class="pf-fill" cx="18" cy="18" r="15.9155" pathLength="100"/></svg><span class="pf-t">Loading your data...</span><b class="pf-n">0%</b>';
  // Shown from the first finished section on: a ring sitting at 0% while the first one loads looked stuck.
  let i = 0, timer = null;
  const set = () => { if (i > 0 && !bar.isConnected) document.body.append(bar); const pct = Math.round(i / list.length * 100); bar.querySelector('.pf-fill').style.strokeDasharray = `${pct} 100`; bar.querySelector('.pf-n').textContent = pct + '%'; bar.setAttribute('aria-valuenow', pct); };
  const finish = () => { clearTimeout(timer); removeEventListener('message', onMsg); frame.remove(); i = list.length; set(); bar.classList.add('done'); setTimeout(() => bar.remove(), 900); };
  const next = () => {
    i++; set();
    if (i >= list.length || document.hidden) return finish();
    clearTimeout(timer); timer = setTimeout(next, 10000); // a section that never finishes is skipped
    try { frame.contentWindow.postMessage({ qpGo: list[i] }, location.origin); } catch { finish(); }
  };
  const later = () => setTimeout(() => (Date.now() < pfQuietUntil ? later() : next()), Math.max(120, pfQuietUntil - Date.now()));
  const onMsg = e => { if (e.origin === location.origin && e.source === frame.contentWindow && e.data?.qpRendered === list[i]) later(); };
  addEventListener('message', onMsg);
  timer = setTimeout(next, 15000);
  try { frame.contentWindow.postMessage({ qpGo: list[0] }, location.origin); } catch { finish(); }
  set();
}

// ---------- live pages: account pages refresh themselves while they are open ----------
// Prices stream live everywhere; balances, positions, orders and similar pages are drawn again
// with fresh data every 20 seconds (and when you come back to the tab), but never while you are
// typing, clicking, have a dialog or a section open, or the tab is hidden.
const LIVE_PAGES = new Set(['dashboard', 'positions', 'orders', 'accounts', 'account', 'money', 'bots', 'schedule', 'signals', 'fleet', 'riskview', 'insights', 'admin', 'admin-users', 'admin-hosting', 'admin-system']);
let lastTouch = Date.now(), hiddenAt = 0, liveBusy = false;
// The user has used the page since it opened (tapped, typed, has a dialog or a field in use): a
// background refresh then leaves the page alone, so nothing they are doing is wiped.
// Busy: touched since the redraw began, a dialog is open, a field has focus, or the page was typed on (data-dirty,
// set below): a question just sent from the AI chat left focus on Send, and a cache refresh then redrew the chat away.
const userBusySince = t => lastTouch > (t || 0) || !!document.querySelector('dialog[open], #view > div[data-dirty]') || !!document.activeElement?.closest?.('#view input, #view textarea, #view select');
for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'input']) addEventListener(ev, () => (lastTouch = Date.now()), { passive: true, capture: true });
// A page where the user typed or picked something is never redrawn under them (it would lose it).
addEventListener('input', e => { const v = e.target?.closest?.('#view > div'); if (v) v.dataset.dirty = '1'; }, true);
addEventListener('change', e => { const v = e.target?.closest?.('#view > div'); if (v) v.dataset.dirty = '1'; }, true);
// Nothing a redraw could wipe: no typing, no open box, no touch for a moment. The sections of the positions list
// (details.pg-sec) remember by themselves whether they are open, so they never hold a refresh back.
function pageIdle(ms) {
  if (liveBusy || Date.now() - lastTouch < ms || document.querySelector('#view > div[data-dirty], dialog[open], #view details[open]:not(.pg-sec), #view .userMore:not([hidden])')) return false;
  const a = document.activeElement; return !(a && a.matches('input, textarea, select, [contenteditable="true"]'));
}
// POS-08: the row of a closed position goes at once (held-watch.js); the page's other figures follow with a quiet redraw
// as soon as the person is not in the middle of something.
let settleT = null;
function redrawWhenIdle() {
  const at = location.hash; clearInterval(settleT); refreshTopPnl(true);
  settleT = setInterval(() => {
    if (location.hash !== at) return clearInterval(settleT);
    if (document.hidden || !pageIdle(1500)) return;
    clearInterval(settleT); liveBusy = true; render({ quiet: true }).finally(() => { liveBusy = false; });
  }, 400);
}
/** Takes closed positions out of the list in `el` right away. o: { shown, onGone, onChange } (held-watch.js); before() runs
 *  ahead of the quiet redraw. */
function watchPositions(el, accounts, o = {}) {
  if (PREFETCH) return;
  HELD.watchHeld({ api, el, accounts, ...o, onChange: gone => {
    SWR.clear(); // the remembered lists still hold it
    o.before?.(); if (o.onChange) o.onChange(gone); else if (gone.length || PREFS.live !== false) redrawWhenIdle();
  } });
}
async function liveRefresh() {
  const route = pageOf((location.hash.slice(2) || 'dashboard').split('?')[0]);
  if (liveBusy || !ME || document.hidden || !LIVE_PAGES.has(route) || PREFS.live === false) return;
  if (!pageIdle(8000)) return;
  liveBusy = true;
  try { await render({ quiet: true }); } finally { liveBusy = false; }
}
setInterval(liveRefresh, 20e3);
document.addEventListener('visibilitychange', () => { if (document.hidden) hiddenAt = Date.now(); else if (hiddenAt && Date.now() - hiddenAt > 15e3) liveRefresh(); });

// ---------- news pop-ups: today's headlines about the stocks in the open account ----------
const newsToasts = { list: [], at: 0, acct: null, timer: null, shown: new Set(JSON.parse(sessionStorage.getItem('qp_news_seen') || '[]')) };
const toastsOn = () => { try { return localStorage.getItem('qp_news_toasts') !== '0'; } catch { return true; } };
async function nextNewsToast() {
  if (!ME || !toastsOn() || document.hidden || document.querySelector('.newstoast')) return;
  if (newsToasts.acct !== state.account || Date.now() - newsToasts.at > 10 * 60e3) {
    newsToasts.acct = state.account; newsToasts.at = Date.now();
    newsToasts.list = await api('/wealth/holdings-news?account=' + state.account).catch(() => []);
  }
  const n = newsToasts.list.find(x => !newsToasts.shown.has(x.id));
  if (!n) return;
  newsToasts.shown.add(n.id); try { sessionStorage.setItem('qp_news_seen', JSON.stringify([...newsToasts.shown].slice(-200))); } catch {}
  const t = document.createElement('div'); t.className = 'newstoast'; t.setAttribute('role', 'status');
  t.innerHTML = `<div class="nt-top"><span class="nt-syms" data-no-tr>${n.symbols.map(esc).join(' · ')}</span><span class="mu">${esc(n.source || '')} · ${new Date(n.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span><button class="nt-x" aria-label="Close">×</button></div>
    <a href="${esc(n.url || '#/news')}" target="_blank" rel="noopener" class="nt-head" data-no-tr>${esc(n.headline)}</a>
    <div class="nt-foot"><a href="#/news" class="mu">More news</a><button class="nt-off ghost small">Turn off pop-ups</button></div>`;
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  const close = () => { t.classList.remove('in'); setTimeout(() => t.remove(), 400); };
  t.querySelector('.nt-x').onclick = close;
  t.querySelector('.nt-off').onclick = () => { try { localStorage.setItem('qp_news_toasts', '0'); } catch {} close(); };
  let hide = setTimeout(close, 12000);
  t.onmouseenter = () => clearTimeout(hide); t.onmouseleave = () => (hide = setTimeout(close, 5000));
}
// Sponsored news (free plan only): a paid announcement from a listed company, with its "paid
// promotion" disclosure and a link to the stock. Only upgrading turns these off.
async function sponsoredToast() {
  if (!ME || isPaid(ME) || document.hidden || document.querySelector('.newstoast')) return false;
  const { ad } = await api('/sponsored/next').catch(() => ({}));
  if (!ad) return false;
  const t = document.createElement('div'); t.className = 'newstoast sponsored'; t.setAttribute('role', 'status');
  t.innerHTML = `<div class="nt-top"><span class="pill">Sponsored</span><span class="nt-syms" data-no-tr>${esc(ad.symbol)}</span><span class="mu" data-no-tr>${esc(ad.company || '')}${ad.exchange ? ' · ' + esc(ad.exchange) : ''}</span><button class="nt-x" aria-label="Close">×</button></div>
    <b class="nt-head" data-no-tr>${esc(ad.headline)}</b>${ad.body ? `<p class="nt-body" data-no-tr>${esc(ad.body)}</p>` : ''}
    <div class="nt-foot"><a href="#/trade?symbol=${encodeURIComponent(ad.symbol)}" class="nt-buy"><button type="button" class="small">Buy ${esc(ad.symbol)}</button></a>${ad.url ? `<a href="${esc(safeUrl(ad.url))}" target="_blank" rel="noopener sponsored" class="mu">Read more</a>` : ''}<a href="#/funding" class="mu">Hide sponsored news: upgrade</a></div>
    <p class="nt-disc mu" data-no-tr>${esc(ad.disclosure)}</p>`;
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  const close = () => { t.classList.remove('in'); setTimeout(() => t.remove(), 400); };
  t.querySelector('.nt-x').onclick = close;
  t.querySelectorAll('.nt-buy, a[rel~=sponsored]').forEach(a => a.addEventListener('click', () => { api('/sponsored/' + ad.id + '/click', { body: {} }).catch(() => {}); close(); }));
  let hide = setTimeout(close, 15000);
  t.onmouseenter = () => clearTimeout(hide); t.onmouseleave = () => (hide = setTimeout(close, 6000));
  return true;
}
let toastTick = 0;
const nextToast = async () => { if (++toastTick % 4 === 0 && await sponsoredToast()) return; nextNewsToast(); };
if (!PREFETCH) setTimeout(() => { nextToast(); newsToasts.timer = setInterval(nextToast, 45000); }, 8000);
// Phone layout: the sidebar becomes a drawer opened from the header or the bottom "Menu" tab.
function setMenu(open) {
  $('#nav').classList.toggle('open', open); $('#scrim').hidden = !open;
  $('#menuBtn').setAttribute('aria-expanded', open); document.body.classList.toggle('noscroll', open);
}
const narrowLayout = matchMedia('(max-width: 900px)');
const viewport = document.querySelector('meta[name="viewport"]');
const automaticViewport = viewport.content;
const layoutSwitch = $('#layoutSwitch');
let desktopLayout = false;
try { desktopLayout = localStorage.getItem('brightolio.desktopLayout') === '1'; } catch {}
function updateLayoutSwitch() {
  layoutSwitch.hidden = !desktopLayout && !narrowLayout.matches;
  layoutSwitch.textContent = desktopLayout ? 'Use automatic layout' : 'Desktop view';
  if (!narrowLayout.matches) setMenu(false);
}
function applyLayoutPreference() {
  setMenu(false);
  viewport.content = desktopLayout ? 'width=1280, viewport-fit=cover' : automaticViewport;
  updateLayoutSwitch();
}
layoutSwitch.onclick = () => {
  desktopLayout = !desktopLayout;
  try { localStorage.setItem('brightolio.desktopLayout', desktopLayout ? '1' : '0'); } catch {}
  applyLayoutPreference();
};
narrowLayout.addEventListener('change', updateLayoutSwitch);
applyLayoutPreference();
$('#menuBtn').onclick = () => setMenu(!$('#nav').classList.contains('open'));
TB.setup();
$('#moreTab').onclick = e => { e.preventDefault(); setMenu(!$('#nav').classList.contains('open')); };
$('#scrim').onclick = () => setMenu(false);
addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });

// On phones, tables render as stacked cards. Each cell gets its column name as a label; a
// MutationObserver keeps labels on tables that pages re-render (e.g. auto-refreshing orders).
function labelTables(root) {
  for (const t of root.querySelectorAll('table:not(.chain):not(.heat):not(.nostack):not([data-labeled])')) {
    // A row that starts with its own heading (a name and its value) is not the header row. A table with only
    // such rows is already readable on a phone, so it stays a table.
    const ths = r => r.querySelectorAll('th').length, named = r => ths(r) === 1 && r.querySelector('td') && r.cells[0].tagName === 'TH';
    const head = [...t.rows].find(r => ths(r) && !named(r));
    if (!head) { if ([...t.rows].some(named)) { t.dataset.labeled = '1'; t.classList.add('rowhead'); } continue; }
    const names = [];
    for (const th of head.cells) for (let i = 0; i < (th.colSpan || 1); i++) names.push(th.textContent.trim());
    for (const r of t.rows) {
      if (r === head) { r.classList.add('head'); continue; }
      let i = 0;
      for (const td of r.cells) { if (names[i]) td.dataset.label = names[i]; i += td.colSpan || 1; }
    }
    t.classList.add('stack'); t.dataset.labeled = '1';
  }
}
// Company logos next to tickers on every page: in tables, trade links and scan rows. A ticker is
// text that is only a symbol (AAPL, BRK.B, BTC/USD) in a place that holds symbols; common words that
// look like tickers are left alone.
const NOT_TICKERS = new Set(['AI', 'ETF', 'ETFS', 'IPO', 'ITM', 'ATM', 'OTM', 'USD', 'CSV', 'PDF', 'API', 'PIN', 'SMS', 'LIVE', 'NEW', 'BUY', 'SELL', 'YES', 'NO', 'OK', 'IRA', 'IV', 'RSI', 'MACD', 'SMA', 'EMA', 'ATR', 'NAV', 'P', 'L', 'PL', 'FAQ', 'KYC', 'ACH', 'CEO', 'GDP', 'CPI', 'FOMC', 'SEC', 'FINRA', 'SIPC', 'NYSE', 'CME', 'CBOT', 'NYMEX', 'COMEX', 'OCC', 'DAY', 'GTC', 'IOC', 'FOK', 'MOC', 'LOC', 'TWR', 'DCA', 'ID', 'UTC', 'ET', 'EST', 'AM', 'PM', 'ALL', 'MAX', 'MIN', 'TOTAL']);
const TICK = /^[A-Z]{1,5}(\.[A-Z])?$|^[A-Z]{2,5}\/USD$/;
function attachLogos(root) {
  if (!root || document.body.classList.contains('nologos')) return;
  const cands = root.querySelectorAll('a[href*="symbol="]:not([data-logo]), td > b:not([data-logo]), td > a:not([data-logo]), td[data-no-tr]:not([data-logo]), td > [data-no-tr]:not([data-logo]), [data-sym] > b:not([data-logo]), h2 > [data-no-tr]:not([data-logo]), .lb-sym:not([data-logo])');
  for (const el of cands) {
    el.dataset.logo = '1';
    if (el.querySelector('img, svg, input, button') || el.closest('.chain, .optchain, .tlogo, svg, [data-nologo]') || el.parentElement?.querySelector(':scope > .tlogo-btn')) continue;
    const t = el.textContent.trim();
    if (!TICK.test(t) || NOT_TICKERS.has(t)) continue;
    if (el.tagName === 'A') { const m = /symbol=([^&]+)/.exec(el.getAttribute('href') || ''); if (!m || decodeURIComponent(m[1]).toUpperCase() !== t) continue; }
    // ASSET-01: the logo is the "About" button that opens the asset profile drawer (pages/assetprofile.js). It sits just
    // before a ticker link (a button inside a link is not valid HTML) or at the start of a ticker cell; a logo that does
    // not load becomes the ticker's first letter, so the button is always there.
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'tlogo-btn'; btn.dataset.profile = t; btn.setAttribute('aria-label', `About ${t}`); btn.title = `About ${t}`;
    const img = document.createElement('img');
    img.className = 'tlogo'; img.alt = ''; img.loading = 'lazy'; img.width = 18; img.height = 18; img.decoding = 'async';
    img.src = '/logo/' + encodeURIComponent(t.replace('/', '-'));
    img.onerror = () => { const i = document.createElement('span'); i.className = 'tlogo tlogo-i'; i.textContent = t[0]; i.setAttribute('aria-hidden', 'true'); img.replaceWith(i); };
    btn.append(img);
    if (el.tagName === 'A') el.before(btn); else el.prepend(btn);
  }
}
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-profile]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  import('./pages/assetprofile.js').then(m => m.openAssetProfile(shared, b.dataset.profile, b));
});
new MutationObserver(() => { labelTables($('#view')); attachLogos($('#view')); if (helpOn()) attachGlossary($('#view')); }).observe($('#view'), { childList: true, subtree: true });
// Shows which Alpaca account trading goes to (sandbox, paper or live).
let badgeAt = 0;
// pnlTotals: today's and the total unrealized P&L of a list of holdings (the positions pages, Home and the header).
function pnlTotals(positions = [], equity = 0) {
  let today = 0, todayKnown = false, total = 0, cost = 0;
  for (const p of positions) {
    if (p.dayPl != null) { today += +p.dayPl; todayKnown = true; }
    total += +(p.pnl ?? 0); cost += Math.abs(+(p.avgPrice ?? 0) * +(p.qty ?? 0));
  }
  const start = equity - today;
  return { today: todayKnown ? today : null, todayPct: todayKnown && start > 0 ? today / start * 100 : null, total, totalPct: cost > 0 ? total / cost * 100 : null };
}
// The header figure (owner request): the total value (holdings plus cash) of what the member chose, with today's change.
// The choice: the account in view, all Alpaca accounts, or one of the member's groups (Accounts page), kept on the
// device. hdrFigure turns an /account or /combined answer into { label, value, today, todayPct }.
function hdrFigure(scope, d, label) {
  if (!d) return null;
  if (scope === 'view') {
    const eq = +d.equity || 0, last = +d.lastEquity || 0;
    let today = last ? eq - last : null, pct = last ? (eq - last) / last * 100 : null;
    if (today == null) { const t = pnlTotals(d.positions || [], eq); today = t.today; pct = t.todayPct; }
    return { label, value: eq, today, todayPct: pct };
  }
  const t = d.totals || {}, prev = (+t.equity || 0) - (+t.dayPl || 0);
  return { label, value: +t.equity || 0, today: t.dayPl ?? null, todayPct: t.dayPl != null && prev > 0 ? t.dayPl / prev * 100 : null };
}
let topPnlAt = 0, topPnlAcct = null, hdrGroups = null;
const hdrScope = () => { try { return localStorage.getItem('qp_hdr_scope') || 'view'; } catch { return 'view'; } };
async function refreshTopPnl(force) {
  const el = $('#topPnl'); if (!el || !ME) return;
  const scope = hdrScope(), key = scope + '|' + state.account;
  if (!force && topPnlAcct === key && Date.now() - topPnlAt < 30e3) return;
  topPnlAt = Date.now(); topPnlAcct = key;
  try {
    let f;
    if (scope === 'view') {
      const list = await accounts(false, true).catch(() => []), acc = list.find(x => x.id === state.account);
      f = hdrFigure('view', await api('/account?light=1&account=' + encodeURIComponent(state.account)), acc ? acctLabel(acc) : 'This account');
    } else {
      const d = await api('/combined?view=' + encodeURIComponent(scope) + '&history=0');
      hdrGroups = d.groups || hdrGroups;
      f = hdrFigure(scope, d, scope === 'all' ? 'All accounts' : d.group?.name || 'Group');
    }
    if (!f) { el.hidden = true; return; }
    const sgn = x => (x > 0 ? '+' : x < 0 ? '−' : ''), m = x => sgn(x) + money(Math.abs(x)).replace(/^-/, '');
    el.innerHTML = `<span class="tp-lbl">${esc(f.label)}</span><b class="tp-val">${money(f.value)}</b>${f.today == null ? '' : `<span class="tp-day ${cls(f.today)}">${m(f.today)}${f.todayPct == null ? '' : `<small> ${sgn(f.todayPct)}${Math.abs(f.todayPct).toFixed(2)}%</small>`}</span>`}<span class="tp-caret" aria-hidden="true">▾</span><span class="sr-only">: total value${f.today == null ? '' : ' and today\'s change'}. Choose what this shows</span>`;
    // The accessible name starts with the visible text (WCAG 2.5.3, label in name); no aria-label.
    el.removeAttribute('aria-label');
    el.hidden = false;
  } catch { if (scope !== 'view') { try { localStorage.setItem('qp_hdr_scope', 'view'); } catch {} return refreshTopPnl(true); } el.hidden = true; }
}
// The chip's menu: what the header shows, and a link to Positions.
async function toggleHdrPop() {
  let pop = $('#hdrPop'); const b = $('#topPnl');
  if (pop) { pop.remove(); b.setAttribute('aria-expanded', 'false'); return; }
  const alp = (await accounts().catch(() => [])).filter(x => /^alpaca/.test(x.id) && x.connected);
  if (hdrGroups == null && alp.length) hdrGroups = await api('/combined/groups').catch(() => []);
  const cur = hdrScope(), opt = (k, t, sub = '') => `<button type="button" role="menuitemradio" aria-checked="${cur === k}" class="${cur === k ? 'on' : ''}" data-scope="${esc(k)}"><b>${esc(t)}</b>${sub ? `<small class="mu">${esc(sub)}</small>` : ''}</button>`;
  pop = document.createElement('div'); pop.id = 'hdrPop'; pop.className = 'hdrpop'; pop.setAttribute('role', 'menu');
  pop.innerHTML = `<p class="mu small-print" style="margin:0 0 6px">Show in the header: total value (holdings and cash) and today's change</p>
    ${opt('view', 'The account in view', 'follows the account you switch to')}
    ${alp.length ? opt('all', 'All accounts', `${alp.length} Alpaca account${alp.length === 1 ? '' : 's'}; real and test money never mixed`) : ''}
    ${(hdrGroups || []).map(g => opt('g:' + g.id, g.name, `group · ${g.accounts.length} account${g.accounts.length === 1 ? '' : 's'}`)).join('')}
    <div class="row" style="justify-content:space-between;margin-top:6px;gap:8px"><a href="#/positions">Open Positions →</a><a href="#/accounts">Make a group</a></div>`;
  b.after(pop); b.setAttribute('aria-expanded', 'true');
  pop.querySelectorAll('[data-scope]').forEach(x => (x.onclick = () => { try { localStorage.setItem('qp_hdr_scope', x.dataset.scope); } catch {} pop.remove(); b.setAttribute('aria-expanded', 'false'); refreshTopPnl(true); }));
  pop.querySelectorAll('a').forEach(x => (x.onclick = () => { pop.remove(); b.setAttribute('aria-expanded', 'false'); }));
  setTimeout(() => document.addEventListener('click', function off(e) { if (!pop.contains(e.target) && e.target !== b && !b.contains(e.target)) { pop.remove(); b.setAttribute('aria-expanded', 'false'); document.removeEventListener('click', off); } }), 0);
}
if ($('#topPnl')) $('#topPnl').onclick = e => { e.stopPropagation(); toggleHdrPop(); };
setInterval(() => { if (document.visibilityState === 'visible') refreshTopPnl(true); }, 60e3);
async function updateBadge(force) {
  if (!force && Date.now() - badgeAt < 60e3) return;
  badgeAt = Date.now();
  // Any brokerage the user connected (Alpaca, Schwab, tastytrade, Tradier, TradeStation).
  const list = (await api('/accounts?all=1').catch(() => [])).filter(a => a.id !== 'paper' && a.connected), b = $('#connBadge');
  b.onclick = () => { location.hash = '#/brokers'; }; b.style.cursor = 'pointer'; b.title = 'Choose your brokerage';
  if (!list.length) { b.textContent = 'No brokerage connected'; b.className = 'pill'; return; }
  const live = list.some(a => a.live), first = list.find(a => a.live) || list[0];
  b.innerHTML = `<span class="long">${esc(first.name)}${list.length > 1 ? ` +${list.length - 1}` : ''} · </span>${live ? 'LIVE' : 'Test money'}`;
  b.className = 'pill' + (live ? ' warn' : '');
}
// "Close all positions", on every page: the account in view, after a typed confirmation.
$('#closeAllBtn').onclick = async () => {
  if (!ME) return;
  await accounts();
  const acct = (ACCTS?.list || []).find(a => a.id === state.account) || { id: state.account, name: state.account };
  const live = !!acct.live;
  const what = await OK.closeAllList(api, acct.id);
  const ok = await secureConfirm({ title: 'Close all positions', word: 'CLOSE', okText: 'Close all positions',
    html: `<p>This sells <b>everything</b> in <b>${esc(acct.name || acct.id)}</b> at the market price and cancels its open orders.${live ? ' <b class="warn">This is a real-money account.</b>' : ''}</p><p class="mu">To freeze your account instead, use Lock under Security &amp; help.</p>${what}` });
  if (!ok) return;
  try {
    const r = await api('/positions/close-all', { body: { account: acct.id, confirmWord: ok.typed, password: ok.password, confirm: ok.confirm } });
    alert(`${r.closed} position${r.closed === 1 ? '' : 's'} closed in ${r.account}.${r.failed.length ? ` Not closed: ${r.failed.map(f => `${f.symbol} (${f.error || 'refused'})`).join(', ')}.` : ''}`);
    render();
  } catch (e) { alert(e.message); }
};
// Calm mode (default on): no flashing prices or celebratory effects.
const setCalm = on => { document.body.classList.toggle('calm', on); try { localStorage.setItem('qp_calm', on ? '1' : '0'); } catch {} };
// Off unless the user turned it on (owner, 2026-12-04: live prices flash by default).
setCalm((() => { try { return localStorage.getItem('qp_calm') === '1'; } catch { return false; } })());
// INBOX-01: the bell in the top bar opens #/inbox and shows how many messages are unread. The count
// is asked at most once a minute (and when a page opens), only while the tab is visible.
async function inboxCount(force) {
  if (!ME || (!force && Date.now() - (inboxCount.at || 0) < 60e3)) return;
  inboxCount.at = Date.now();
  const n = (await api('/inbox/count').catch(() => null))?.unread;
  if (typeof n !== 'number') return;
  const b = $('#inboxCount'); b.hidden = !n; b.textContent = n > 99 ? '99+' : String(n);
  $('#inboxBtn').setAttribute('aria-label', n ? `Inbox, ${n} unread` : 'Inbox');
}
$('#inboxBtn').onclick = () => { location.hash = '#/inbox'; };
addEventListener('qp:inbox', () => inboxCount(true));
if (!PREFETCH) setInterval(() => { if (document.visibilityState === 'visible') inboxCount(); }, 60e3);
$('#logout').onclick = async () => { keepClear(); try { indexedDB.deleteDatabase('bo-open'); } catch { /* none kept */ } await api('/auth/logout', { body: {} }); ME = null; location.href = '/'; };

// Paper or live, chosen once in the side panel for every page. "Live" is the brokerage account
// (Alpaca, or another connected broker picked in the list under it).
function modeSwitch() {
  const live = (ACCTS?.list || []).filter(a => a.id !== 'paper' && (a.connected || a.id === 'alpaca'));
  const isLive = state.account !== 'paper';
  return `<div class="modeswitch"><div class="seg" id="modeSeg"><button class="${isLive ? '' : 'on'}" data-mode="paper">Paper</button><button class="${isLive ? 'on live' : ''}" data-mode="live">Live</button></div>
    ${isLive && live.filter(a => a.connected).length > 1 ? `<select id="liveAcct" aria-label="Live account">${live.filter(a => a.connected).map(a => `<option value="${a.id}" ${a.id === state.account ? 'selected' : ''}>${esc(a.name)}${a.viewOnly ? ' (view only)' : ''}</option>`).join('')}</select>` : ''}</div>`;
}
// The switch lives behind a small Paper / Live button in the header and opens when tapped, so it
// is there on every page without taking room in the menu.
function drawModeBtn() {
  const b = $('#modeBtn'); if (!b) return;
  // Three states, said plainly (UX-02 trust): our paper account, a brokerage account with test money
  // (a sandbox or broker paper account), and real money. Only real money is called "Live".
  const acct = (ACCTS?.list || []).find(a => a.id === state.account);
  const broker = state.account !== 'paper', real = broker && !!acct?.live;
  // The broker's name rides along on wide screens ("Alpaca · Test money"); phones keep the one word.
  const who = broker && acct?.name ? `<span class="long">${esc(String(acct.name).replace(/\s*\(.*\)$/, ''))} · </span>` : '';
  const text = who + (broker && acct?.viewOnly ? 'View<span class="long"> only</span>' : real ? 'Live' : broker ? 'Test<span class="long"> money</span>' : 'Paper');
  b.innerHTML = `<i class="mdot ${acct?.viewOnly ? 'test' : real ? 'live' : broker ? 'test' : ''}" aria-hidden="true"></i><span>${text}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;
  b.classList.toggle('live', real && !acct.viewOnly);
  $('#closeAllBtn').hidden = !ME || !!acct?.viewOnly; // nothing can be closed from here
  b.title = acct?.viewOnly ? 'View only: orders can\'t be sent to this account' : real ? 'Live: orders use real money in your brokerage account' : broker ? 'Your brokerage account, with test money' : 'Paper: practice money';
  b.onclick = e => { e.stopPropagation(); toggleModePop(); };
}
function toggleModePop(force) {
  let pop = $('#modePop'); const b = $('#modeBtn');
  if (pop && force !== true) { pop.remove(); b.setAttribute('aria-expanded', 'false'); return; }
  if (!pop) { pop = document.createElement('div'); pop.id = 'modePop'; pop.className = 'modepop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Trading mode'); document.body.append(pop); }
  pop.innerHTML = `<div class="grp">Trading mode</div>${modeSwitch()}<p class="mu small-print">Paper is practice money. Live sends orders to your brokerage account.</p><a href="#/brokers" class="small-print">Brokers →</a>`;
  const r = b.getBoundingClientRect();
  pop.style.top = `${r.bottom + 8}px`; pop.style.insetInlineStart = `${Math.max(8, Math.min(innerWidth - 268, document.dir === 'rtl' ? innerWidth - r.right : r.left))}px`;
  b.setAttribute('aria-expanded', 'true');
  wireModeSwitch();
  pop.querySelector('a').onclick = () => toggleModePop();
}
document.addEventListener('click', e => { if ($('#modePop') && !e.target.closest('#modePop, #modeBtn')) toggleModePop(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modePop')) toggleModePop(); });
function setAccount(id) { if ($('#modePop')) toggleModePop(); state.account = id; try { localStorage.setItem('qp_account', id); if (id !== 'paper') localStorage.setItem('qp_live_account', id); } catch {} render(); }
function wireModeSwitch() {
  $$('#modeSeg button').forEach(b => (b.onclick = () => {
    if (b.dataset.mode === 'paper') return setAccount('paper');
    let last = 'alpaca'; try { last = localStorage.getItem('qp_live_account') || 'alpaca'; } catch {}
    setAccount((ACCTS?.list || []).some(a => a.id === last && a.connected) ? last : 'alpaca');
  }));
  if ($('#liveAcct')) $('#liveAcct').onchange = e => setAccount(e.target.value);
}

// ---------- auth ----------
const AUTH_PAGES = new Set(['login', 'login-phone', 'register', 'mfa', 'forgot', 'reset']);
// The logo and the way back, above every sign-in page.
function authTop(on) {
  let el = $('#authTop');
  if (!on) { el?.remove(); return; }
  if (el) return;
  el = document.createElement('div'); el.id = 'authTop';
  el.innerHTML = '<a class="brand" href="/" data-no-tr><img src="/favicon.svg" alt="" width="30" height="30"><b>Bright<span>olio</span></b></a><a class="authhome" href="/">Back to the home page</a>';
  $('#shell').before(el);
}
// Opened a sign-in page while still signed in: no form, and no email on screen (it may be a shared phone).
function alreadyIn(view) {
  document.title = 'Sign in · Brightolio';
  view.innerHTML = `<div class="card auth" id="alreadyIn"><h1 class="auth-h">You're already signed in</h1><p class="mu">On a shared phone or computer, sign out when you're done.</p>
    <a class="btnlike" href="#/dashboard"><button type="button" tabindex="-1">Open Brightolio</button></a><button type="button" class="ghost" id="otherAcct" style="width:100%;margin-top:8px">Sign out and use another account</button></div>`;
  $('#otherAcct', view).onclick = async () => { const to = location.hash; keepClear(); try { indexedDB.deleteDatabase('bo-open'); } catch { /* none kept */ } await api('/auth/logout', { body: {} }).catch(() => {}); ME = null; location.hash = to; render(); };
}
// "Continue with Google" (shown only when the server has Google sign-in set up).
const G_LOGO = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
const GH_LOGO = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z"/></svg>';
// Google and GitHub buttons, each shown only when the server has it set up.
async function oauthButtons(verb) {
  CFG ||= await api('/config').catch(() => null);
  let ref = null; try { ref = localStorage.getItem('qp_ref'); } catch {}
  const q = ref ? '?ref=' + encodeURIComponent(ref) : '';
  const b = [CFG?.google ? `<a class="gbtn" href="/auth/google${q}">${G_LOGO}<span>${verb} with Google</span></a>` : '', CFG?.github ? `<a class="gbtn ghbtn" href="/auth/github${q}">${GH_LOGO}<span>${verb} with GitHub</span></a>` : ''].join('');
  return b ? `<div class="oauth">${b}</div><div class="or"><span>or</span></div>` : '';
}
routes.login = async (view, q) => {
  const g = await oauthButtons('Continue');
  view.innerHTML = `
  <form class="card auth"><h1 class="auth-h">Sign in</h1>${g}
    <label>Email<input name="email" type="email" autocomplete="username" required></label>
    <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
    <button>Sign in</button><div class="err"></div>
    ${window.PublicKeyCredential ? '<button type="button" class="ghost" id="pkLogin" style="width:100%;margin-top:8px">Sign in with a passkey</button>' : ''}
    <p class="mu"><a href="#/forgot">Forgot password?</a> · New here? <a href="#/register">Create an account</a></p></form>`;
  if (q.get('error')) $('.err', view).textContent = q.get('error');
  if ($('#pkLogin', view)) act($('#pkLogin', view), async () => {
    const o = await api('/auth/passkey/options', { body: {} });
    const response = await getPasskey(o);
    ME = (await api('/auth/passkey/verify', { body: { challengeId: o.challengeId, response } })).user; location.hash = '#/dashboard';
  });
  act($('button', view), async () => {
    const r = await api('/auth/login', { body: form(view) });
    if (r.mfaRequired) { location.hash = '#/mfa'; return; }
    ME = r.user; location.hash = '#/dashboard';
  });
};
routes.register = async (view, q) => {
  const g = await oauthButtons('Sign up');
  CFG ||= await api('/config').catch(() => ({}));
  const days = CFG?.trialDays || 14;
  // A short, factual reminder of what the free account is (from the plan data and the risk pages).
  view.innerHTML = `<div class="authwrap">
  <form class="card auth"><h1 class="auth-h">Create your account</h1>
    ${g ? g.replace('<div class="or">', '<p class="mu small-print">By continuing with Google or GitHub you agree to the <a href="/terms" target="_blank">Terms</a> and <a href="/privacy" target="_blank">Privacy Policy</a> and have read the <a href="/risk" target="_blank">Risk Disclosure</a>.</p><div class="or">') : ''}
    <label>Language<select id="regLang" aria-label="Language" data-no-tr>${Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${k === currentLang() ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>
    <label>Email<input name="email" type="email" autocomplete="username" required></label>
    <label>Password (10+ chars, upper, lower, digit)<input name="password" type="password" autocomplete="new-password" required></label>
    <label><input type="checkbox" name="agree" style="width:auto"> I agree to the <a href="/terms" target="_blank">Terms</a> and <a href="/privacy" target="_blank">Privacy Policy</a> and have read the <a href="/risk" target="_blank">Risk Disclosure</a>.</label>
    <button>Create account</button><div class="err"></div>
    <p class="mu">You start with a $100,000 paper account. <a href="#/login">Sign in instead</a></p></form>
  <aside class="card auth-side" aria-label="About your account"><h2>What you get, free</h2>
    <ul class="ticks"><li>$100,000 in practice money with real market prices</li><li>No card needed for the free plan</li><li>Paid plans start with a ${days}-day free trial; cancel anytime</li><li>Two-factor login and passkeys to protect your account</li></ul>
    <p class="mu small-print"><a href="/risk" target="_blank">Read the risk disclosure</a> · <a href="/security" target="_blank">How we protect your account</a></p></aside></div>`;
  if (q.get('email')) { view.querySelector('[name=email]').value = q.get('email'); view.querySelector('[name=password]').focus(); }
  // ONB-01: the language is chosen on the sign-up form itself and applies at once (kept in this browser).
  const rl = $('#regLang', view); if (rl) rl.onchange = async () => { const keep = form(view); await setLangHere(rl.value); routes.register(view, new URLSearchParams(keep.email ? { email: keep.email } : {})); };
  act($('button', view), async () => {
    const f = form(view);
    if (!f.agree) throw new Error('Please accept the Terms to continue');
    let ref = null; try { ref = localStorage.getItem('qp_ref'); } catch {}
    ME = (await api('/auth/register', { body: { ...f, ref } })).user; location.hash = '#/start';
  });
};
// Sign in with a code sent by text message to a verified phone number.
routes['login-phone'] = view => {
  let phone = '';
  view.innerHTML = `<form class="card auth" id="ph"><h2>Sign in by text message</h2><p class="mu">For accounts with a verified phone number (Settings → Phone).</p>
    <label>Phone number<input name="phone" type="tel" autocomplete="tel" inputmode="tel" placeholder="845 555 1234" required></label>
    <button>Text me a code</button><div class="err"></div><p class="mu"><a href="#/login">Back to sign in</a></p></form>
    <form class="card auth" id="pc" hidden><h2>Enter the code</h2><p class="mu" id="pcNote">We sent a 6-digit code if this number has an account.</p>
    <label>Code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label>
    <button>Sign in</button><div class="err"></div></form>`;
  act($('#ph button', view), async () => {
    phone = form($('#ph', view)).phone;
    const r = await api('/auth/phone/start', { body: { phone } });
    $('#ph', view).hidden = true; $('#pc', view).hidden = false;
    if (r.devCode) $('#pcNote', view).textContent = `Test mode (texts are off): your code is ${r.devCode}`;
    $('#pc [name=code]', view).focus();
  });
  act($('#pc button', view), async () => {
    const r = await api('/auth/phone/verify', { body: { phone, code: form($('#pc', view)).code } });
    if (r.mfaRequired) { location.hash = '#/mfa'; return; }
    ME = r.user; location.hash = '#/dashboard';
  });
};
routes.forgot = view => {
  view.innerHTML = `<form class="card auth" id="fe"><h2>Reset your password</h2><p class="mu">Enter your email and we will send you a reset link.</p>
    <label>Email<input name="email" type="email" autocomplete="username" required></label>
    <button>Send reset link</button><div class="err"></div>
    <p class="mu">No email? <a href="#" id="byPhone">Get a code by text message</a> (for accounts with a verified phone). · <a href="#/login">Back to sign in</a></p></form>
    <form class="card auth" id="fp" hidden><h2>Reset by text message</h2>
    <label>Phone number<input name="phone" type="tel" autocomplete="tel" inputmode="tel" placeholder="845 555 1234" required></label>
    <button>Text me a code</button><div class="err"></div>
    <div id="fpCode" hidden><label>Code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label>
      <label>New password (10+ chars, upper, lower, digit)<input name="password" type="password" autocomplete="new-password"></label>
      <button type="button" id="fpSave">Save password</button><div class="err"></div></div>
    <p class="mu"><a href="#/login">Back to sign in</a></p></form>`;
  const fe = $('#fe', view), fp = $('#fp', view);
  $('#byPhone', view).onclick = e => { e.preventDefault(); fe.hidden = true; fp.hidden = false; };
  act($('button', fe), async () => {
    const r = await api('/auth/forgot', { body: { email: fe.email.value } });
    if (r.unavailable) throw new Error('Reset emails are not available right now. Use a text message code, or write to support from the Contact page.');
    return 'If that email has an account, a reset link is on its way. Check your spam folder too.';
  });
  act($('button', fp), async () => {
    const r = await api('/auth/forgot', { body: { phone: fp.phone.value } });
    if (r.unavailable) throw new Error('Text messages are not available right now. Use the email link instead.');
    $('#fpCode', fp).hidden = false; fp.code.focus();
    return r.devCode ? `Test mode (texts are off): your code is ${r.devCode}` : 'If that number belongs to an account, a code is on its way.';
  });
  act($('#fpSave', fp), async () => {
    await api('/auth/reset', { body: { phone: fp.phone.value, code: fp.code.value, password: fp.password.value } });
    setTimeout(() => (location.hash = '#/login'), 1500);
    return 'Password changed. You can sign in now.';
  });
};
routes.reset = (view, q) => {
  view.innerHTML = `<form class="card auth"><h2>Choose a new password</h2>
    <label>New password (10+ chars, upper, lower, digit)<input name="password" type="password" autocomplete="new-password" required></label>
    <button>Save password</button><div class="err"></div></form>`;
  act($('button', view), async () => { await api('/auth/reset', { body: { ...form(view), token: q.get('token') } }); setTimeout(() => (location.hash = '#/login'), 1500); return 'Password changed. You can sign in now.'; });
};
routes.confirm = async (view, q) => (await import('./pages/confirm-email.js')).confirm(view, q, { $, api, act, esc, done: async () => { ME = (await api('/auth/me')).user; location.hash = '#/start'; } });
routes.verify = async (view, q) => {
  try { await api('/auth/verify', { body: { token: q.get('token') } }); if (ME) ME.emailVerified = true; view.innerHTML = `<div class="card auth"><h2>Email confirmed</h2><p><a href="#/dashboard">Continue</a></p></div>`; }
  catch (e) { view.innerHTML = `<div class="card auth"><h2>Link problem</h2><p class="err">${esc(e.message)}</p></div>`; }
};
// The second step after the password: the authenticator code, a one-time recovery code (XXXXX-XXXXX, made when
// two-factor was set up; it needs letters, so it gets its own text field), or a passkey, which is two-factor by itself.
routes.mfa = view => {
  view.innerHTML = `<form class="card auth"><h2>Two-factor code</h2><p class="mu" id="mfaHint">Open your authenticator app.</p>
    <label><span id="mfaLbl">6-digit code</span><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label>
    <button>Verify</button><div class="err"></div>
    ${window.PublicKeyCredential ? '<button type="button" class="ghost" id="mfaPk" style="width:100%;margin-top:8px">Use a passkey instead</button>' : ''}
    <p class="mu"><button type="button" class="link" id="mfaRec" aria-pressed="false">Lost your authenticator? Use a recovery code</button></p></form>`;
  const inp = $('input[name=code]', view);
  $('#mfaRec', view).onclick = e => {
    const rec = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(rec));
    Object.assign(inp, { maxLength: rec ? 11 : 6, inputMode: rec ? 'text' : 'numeric', autocomplete: rec ? 'off' : 'one-time-code', value: '' });
    inp.setAttribute('autocapitalize', rec ? 'characters' : 'off');
    $('#mfaLbl', view).textContent = rec ? 'Recovery code' : '6-digit code';
    $('#mfaHint', view).textContent = rec ? 'Type one of the ten codes you saved when you set up two-factor, like AB12C-3D4E5. Each works once.' : 'Open your authenticator app.';
    e.currentTarget.textContent = rec ? 'Use the authenticator code' : 'Lost your authenticator? Use a recovery code';
    inp.focus();
  };
  if ($('#mfaPk', view)) act($('#mfaPk', view), async () => {
    const o = await api('/auth/passkey/options', { body: {} });
    const response = await getPasskey(o);
    ME = (await api('/auth/passkey/verify', { body: { challengeId: o.challengeId, response } })).user; location.hash = '#/dashboard';
  });
  act($('button', view), async () => { ME = (await api('/auth/mfa', { body: form(view) })).user; location.hash = '#/dashboard'; });
};

// ---------- portfolio ----------
// For changes that matter (upgrades, "View as"): the password (or email, for Google/GitHub
// sign-ins), a tick box and, for upgrades, the word UPGRADE. Resolves with the fields or null.
// onOpen({ dialog, ok }) lets a caller keep its part of the dialog up to date (Equalize positions);
// the password, the tick box and the buttons stay the same for every caller.
// risk: { symbol, side, qty | notional, price?, stop?, target? } adds the costs, buying power, risk and checks (U-06).
// tap: a ticket that may skip this review on practice money, when the member turned that on (EXEC-01).
async function reviewOrder({ account, title, rows = [], note = '', okText = 'Send the order', html = '', risk = null, look = [], tap = false }) {
  if (tap && canTap(await OK.loadMine(api), (await accounts(false, true).catch(() => [])).find(a => a.id === account), look)) return true;
  // P-07: the connection to the brokerage is opened while the member reads.
  if (/^alpaca/.test(account || '')) api('/orders/warm?account=' + encodeURIComponent(account)).catch(() => {});
  if (risk) html += riskSlot(api, { account, ...risk });
  const acct = (ACCTS?.list || []).find(a => a.id === account);
  const live = !!acct?.live;
  return new Promise(resolve => {
    const d = document.createElement('dialog'); d.className = 'secure orderreview';
    d.setAttribute('aria-labelledby', 'orH');
    d.innerHTML = `<form method="dialog"><h2 id="orH">${esc(title)}</h2>
      ${live ? '<p class="warn"><b>Real-money account.</b> This order uses real money at your brokerage.</p>' : ''}
      <div class="tablewrap"><table>${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td data-no-tr>${esc(v)}</td></tr>`).join('')}
        <tr><th scope="row">Account</th><td data-no-tr>${esc(acct?.name || account || '')}</td></tr></table></div>
      ${html}
      ${OK.lookHtml(look, { offer: true })}
      ${note ? `<p class="mu small-print">${esc(note)}</p>` : ''}
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="ghost" value="no" formnovalidate>Cancel</button><button value="yes"${/place|send/i.test(okText) ? ' class="fx-beam fx-big fx-on"' : ''}>${esc(okText)}</button></div></form>`;
    document.body.append(d);
    d.onclose = () => { const yes = d.returnValue === 'yes', m = d.querySelector('[name=mute]:checked'); if (yes && m) OK.keepMute(api, m.value); resolve(yes); d.remove(); };
    OK.reviewKeys(d); d.showModal();
    d.querySelector(`button[value=${live || look.some(w => w.level === 'stop') ? 'no' : 'yes'}]`).focus(); // practice money: Enter sends
  });
}
// admin: an admin action, where being signed in as the admin is enough.
function secureConfirm({ title, html = '', word = null, okText = 'Confirm', className = '', onOpen = null, admin = false }) {
  return new Promise(resolve => {
    const d = document.createElement('dialog'); d.className = 'secure' + (className ? ' ' + className : '');
    const pw = ME?.hasPassword !== false && !admin;
    d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${html}
      ${pw ? '<label>Your password<input type="password" name="password" autocomplete="current-password" required></label>' : ''}
      ${word ? `<label>Type <b>${esc(word)}</b> to confirm<input name="typed" autocomplete="off" required pattern="${esc(word)}|${esc(word.toLowerCase())}"></label>` : ''}
      <label class="check"><input type="checkbox" name="ok" required> I understand what this changes</label>
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button class="ghost" value="no" formnovalidate>Cancel</button><button value="yes">${esc(okText)}</button></div></form>`;
    document.body.append(d);
    d.onclose = () => { const f = form(d.querySelector('form')); resolve(d.returnValue === 'yes' ? { password: f.password, confirm: f.confirm, typed: f.typed } : null); d.remove(); };
    d.showModal();
    if (onOpen) onOpen({ dialog: d, ok: d.querySelector('button[value=yes]') });
  });
}
// Ready-made strategies waiting for the user's approval today ("Approve each trade").
// Monthly statement (PDF) for the account in view.
function statementRow(account) {
  const ym = new Date().toISOString().slice(0, 7);
  return `<form class="row statement" id="stmt" style="margin-top:10px;align-items:flex-end;gap:8px"><label style="max-width:180px">Monthly statement<input type="month" name="month" value="${ym}" max="${ym}"></label>
    <a id="stmtGo" href="/api/statement?account=${encodeURIComponent(account)}&month=${ym}" download><button type="button" class="ghost small">Download PDF</button></a></form>`;
}
function wireStatement(view, account) {
  const f = $('#stmt', view); if (!f) return;
  f.month.onchange = () => { $('#stmtGo', view).href = `/api/statement?account=${encodeURIComponent(account)}&month=${f.month.value}`; };
  f.onsubmit = e => e.preventDefault();
}
// Strategies waiting for the user's approval: one line each (Home puts them in "Action needed").
async function approvalItems() {
  const p = await api('/library/pending').catch(() => []);
  return p.map(x => `<span><b>${esc(x.name)}</b> is ready: ${x.orders.slice(0, 3).map(o => `${o.side.toUpperCase()} ${o.qty} <span data-no-tr>${esc(o.ticker)}</span>`).join(', ')}${x.orders.length > 3 ? '…' : ''} <a href="#/strategy?id=${x.id}">Review and approve</a></span>`).join('');
}
async function approvalsBanner() { const items = await approvalItems(); return items ? `<div class="banner approvals">${items}</div>` : ''; }
// Home: one row of boxes (value, today, total P/L, cash) for every Alpaca account and every group
// of accounts the user made, and the total of all of them. Filled in after the page shows.
async function accountBoxes(box) {
  if (!box) return;
  const list = (await accounts()).filter(x => /^alpaca/.test(x.id) && x.connected);
  const groups = list.length ? await api('/combined/groups').catch(() => []) : [];
  if (list.length < 2 && !groups.length) return;
  const d = await api('/combined?view=all&history=0').catch(() => null);
  if (!d || !box.isConnected) return;
  const sum = ids => { const rs = d.accounts.filter(a => a.counted && ids.includes(a.id)); return { equity: rs.reduce((t, a) => t + (a.equity || 0), 0), dayPl: rs.reduce((t, a) => t + (a.dayPl || 0), 0), unrealized: rs.reduce((t, a) => t + (a.unrealized || 0), 0), cash: rs.reduce((t, a) => t + (a.cash || 0), 0), n: rs.length }; };
  const tile = (title, sub, v, href, dim = '') => `<a class="acctbox ${dim}" href="${href}"><div class="ab-head"><b>${esc(title)}</b><span class="mu small-print">${esc(sub)}</span></div>
    <div class="ab-stats"><div><span>Value</span><b>${money(v.equity)}</b></div><div><span>Today</span><b class="${cls(v.dayPl)}">${v.dayPl == null ? '-' : money(v.dayPl)}</b></div><div><span>Total P/L</span><b class="${cls(v.unrealized)}">${money(v.unrealized)}</b></div><div><span>Cash</span><b>${money(v.cash)}</b></div></div></a>`;
  const t = d.totals, canEq = d.accounts.filter(a => a.counted).length >= 2;
  // Equalize now: the same mix in every chosen account (settings on All accounts).
  box.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Your accounts</h2><div class="row" style="gap:10px;align-items:center">${canEq ? '<button type="button" class="small" id="eqNow" title="Give every chosen account the same mix of holdings and cash">Equalize now</button>' : ''}<a href="#/accounts">All accounts →</a></div></div>
    <div id="eqNowOut"></div>
    <div class="acctboxes">
      ${tile('All accounts', `${t.count} counted · ${d.live ? 'real money' : 'test money'}`, { equity: t.equity, dayPl: t.dayPl, unrealized: t.unrealized, cash: t.cash }, '#/accounts', 'total')}
      ${groups.map(g => { const v = sum(g.accounts); return tile(g.name, `group · ${v.n} account${v.n === 1 ? '' : 's'}`, v, `#/accounts?view=g:${g.id}`); }).join('')}
      ${d.accounts.map(a => tile(a.label, a.counted ? (a.number || a.id) : (a.why || 'not added'), { equity: a.equity, dayPl: a.dayPl, unrealized: a.unrealized, cash: a.cash }, `#/accounts`, a.counted ? '' : 'dim')).join('')}
    </div></div>`;
  const eb = $('#eqNow', box);
  if (eb) eb.onclick = async () => { eb.disabled = true; try { await (await import('./pages/combined.js')).equalizeNow(shared, $('#eqNowOut', box)); } finally { eb.disabled = false; } };
}
// A live clock on Home: the time here to the second, and the time at the New York exchange with
// the market's state. The state comes from the shared market calendar (market-calendar.js, the same
// file the server uses: weekends, NYSE holidays, 1 PM early closes, pre-market and after hours) right
// away, and /desk/session corrects it when it answers (for example an unscheduled closure). It never
// shows "open" or "pre-market" on a weekend or holiday while the server has not answered.
// There is only ever one clock in the document and one timer (CLOCK).
const CLOCK = { timer: null, el: null };
function stopClock() { clearTimeout(CLOCK.timer); CLOCK.timer = null; CLOCK.el = null; }
function homeClock(view) {
  if (!view) return;
  // One clock in the whole document: drop any earlier one (another render, a wrapper) and its timer.
  stopClock(); document.querySelectorAll('#homeClock').forEach(x => x.remove());
  const el = document.createElement('div'); el.id = 'homeClock'; el.className = 'homeclock'; el.setAttribute('role', 'timer'); el.setAttribute('aria-label', 'Current time'); el.dataset.noFig = ''; // a live clock and the market status for today, not a figure (page gate)
  el.innerHTML = '<b class="hc-time" dir="ltr"></b><span class="hc-date"></span><span class="hc-ny" dir="auto"></span>';
  // In the title row, right after the title (part of the Home layout).
  const h1 = $('h1', view); h1 ? h1.after(el) : view.prepend(el);
  CLOCK.el = el;
  const t = el.querySelector('.hc-time'), d = el.querySelector('.hc-date'), ny = el.querySelector('.hc-ny');
  // The server's answer holds until the next open or close; then it is asked again.
  let sess = null, asking = false;
  const ask = () => {
    if (asking) return; asking = true;
    api('/desk/session').then(r => {
      const now = Date.now(), until = Math.min(...[r.nextOpen, r.nextClose].filter(x => x > now), now + 600e3);
      sess = { status: r.status, label: r.label || marketStatus(now).label, until };
    }).catch(() => {}).finally(() => { asking = false; });
  };
  ask();
  const tick = () => {
    if (!el.isConnected || CLOCK.el !== el) return;
    const n = new Date();
    t.textContent = n.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
    const day = n.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }); if (d.textContent !== day) d.textContent = day;
    if (sess && n.getTime() >= sess.until) { sess = null; ask(); }
    const m = marketState(n.getTime(), sess);
    const txt = 'New York ' + n.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', second: '2-digit' }) + ' · ' + m.label;
    if (ny.textContent !== txt) ny.textContent = txt;
    ny.classList.toggle('open', m.status === 'open');
  };
  // Each tick lands just after the second changes, so the seconds never skip or lag.
  const loop = () => { tick(); if (CLOCK.el === el && el.isConnected) CLOCK.timer = setTimeout(loop, 1000 - Date.now() % 1000 + 5); };
  loop(); onLeave(() => { if (CLOCK.el === el) stopClock(); });
}
// ---------- Home (every account type: practice, Alpaca and the other brokerages) ----------
// Top to bottom: title row (account pill, clock, account switcher); "Action needed" when there is
// something to do; the welcome card for a brand-new practice user; the chart with its time ranges and
// the statement; one even row of key numbers; the main grid (positions and recent orders on the
// left, the quick ticket, My day and Why my P/L changed on the right); then Get started, the page
// guide, the other-accounts boxes and the practice-account card. Cards that arrive later fill fixed
// slots that hold a skeleton of their size, so nothing below them moves. Each account type gives the
// same shape of data (homeBasic, homeAlpaca); drawHome builds the page from it.
const HOME_RANGES = [['1D', '1D'], ['1W', '1W'], ['1M', '1M'], ['3M', '3M'], ['6M', '6M'], ['1A', '1Y'], ['all', 'All']];
const RANGE_DAYS = { '1D': 1, '1W': 7, '1M': 31, '3M': 92, '6M': 183, '1A': 366, all: Infinity };
// A difference of less than half a cent is zero (float leftovers showed as "-$0.00").
const cent = x => (Math.abs(x) < 0.005 ? 0 : x);
const homeRange = q => { const r = q.get('period') || (() => { try { return localStorage.getItem('qp_period'); } catch { return null; } })(); return RANGE_DAYS[r] ? r : '1M'; };
// Practice account and the other brokerages: one call has the account, its positions and its daily history.
async function homeBasic() {
  const a = await api('/account?account=' + state.account).catch(e => ({ error: e.message }));
  if (a.error) return { error: a.error };
  const base = a.startCash ?? a.history[0]?.equity ?? a.equity;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const prevOf = b => b.lastEquity || [...(b.history || [])].reverse().find(x => x.day < today)?.equity;
  const nums = b => {
    let prev = prevOf(b), day = prev ? cent(b.equity - prev) : null; const pl = cent(b.equity - base);
    if (day == null) { const t = pnlTotals(b.positions || [], +b.equity || 0); if (t.today != null) { day = cent(t.today); prev = b.equity - t.today; } } // UX-02: no saved value from yesterday yet
    return { equity: b.equity, cash: b.cash, bp: b.buyingPower ?? b.cash, prev, day, pl, plPct: base ? pl / base * 100 : 0 };
  };
  // The chart: the daily snapshots in the chosen range (1D compares with the day before).
  const history = async range => {
    const days = RANGE_DAYS[range], h = a.history || [];
    const from = days === Infinity ? '' : new Date(Date.now() - days * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    let pts = h.filter(x => x.day >= from); const before = h.filter(x => x.day < from).at(-1);
    if (before && pts.length < 2) pts = [before, ...pts];
    return { values: pts.map(x => x.equity), dates: pts.map(x => x.day), base, time: false };
  };
  return {
    a, live: !!a.live, paper: state.account === 'paper', acct: state.account,
    pill: a.viewOnly ? '<span class="pill viewonly">View only</span>' : a.live ? '<span class="pill warn">LIVE MONEY</span>' : state.account === 'paper' ? '<span class="pill">Paper</span>' : '<span class="pill">Live account, test money</span>',
    n: nums(a), plTitle: 'Profit or loss since the account started',
    priceInfo: a.priceInfo,
    positions: a.positions.map(p => ({ symbol: p.symbol, qty: p.qty, avg: p.avgPrice, price: p.price, value: p.value, day: p.dayPl ?? null, pl: p.pnl, plPct: p.avgPrice && p.qty ? p.pnl / Math.abs(p.avgPrice * p.qty) * 100 : null })),
    history, tick: async () => { const b = await api('/account?account=' + state.account).catch(() => null); return b && !b.error ? nums(b) : null; },
    alerts: [], side: '',
  };
}
// Alpaca: the account (with margin), positions with today's change, and intraday history by range.
async function homeAlpaca(view) {
  const s = await alpacaReady(view); if (!s) return null; // the "connect Alpaca" notice is on the page
  const A = (p, o) => api('/alpaca' + p, o);
  const [a, ps] = await Promise.all([A('/account'), A('/positions')]);
  const pl = ps.reduce((t, p) => t + (p.unrealizedPl || 0), 0), cost = ps.reduce((t, p) => t + Math.abs(p.costBasis || 0), 0);
  const nums = b => ({ equity: b.equity, cash: b.cash, bp: b.buyingPower, prev: b.lastEquity, day: b.lastEquity ? cent(b.equity - b.lastEquity) : null, pl: cent(pl), plPct: cost ? cent(pl) / cost * 100 : 0 });
  const usd = x => (x == null || !isFinite(x) ? '-' : money(x));
  return {
    a: { ...a, live: a.connection.live }, live: a.connection.live, paper: false, acct: 'alpaca',
    pill: a.connection.live ? '<span class="pill warn">LIVE MONEY</span>' : `<span class="pill">${a.connection.type === 'broker' ? 'Sandbox' : 'Paper'}</span>`,
    n: nums(a), plTitle: 'Unrealized profit or loss on what you hold now',
    priceInfo: { source: 'Alpaca', label: 'Valued by your brokerage', at: Date.now() },
    positions: ps.map(p => ({ symbol: p.symbol, qty: p.qty, avg: p.avgEntry, price: p.price, value: p.marketValue, day: p.todayPl, pl: p.unrealizedPl, plPct: p.unrealizedPlPct })),
    history: async range => { const h = await A('/portfolio/history?period=' + range).catch(() => ({ points: [] })), pts = h.points || []; return { values: pts.map(p => p.equity), dates: pts.map(p => p.t), base: h.baseValue || pts[0]?.equity, time: ['1D', '1W'].includes(range) }; },
    tick: async () => { const b = await A('/account').catch(() => null); return b ? nums(b) : null; },
    alerts: a.tradingBlocked ? ['<span><b>Trading is blocked on this account.</b> Check your brokerage account status.</span>'] : [],
    side: `<div class="card"><h2>Balances & margin</h2><div class="kv">
      <span>Long market value</span><span>${usd(a.longMarketValue)}</span><span>Short market value</span><span>${usd(a.shortMarketValue)}</span>
      <span>Reg T buying power</span><span>${usd(a.regtBuyingPower)}</span><span>Day-trading buying power</span><span>${usd(a.daytradingBuyingPower)}</span>
      <span>Non-marginable buying power</span><span>${usd(a.nonMarginableBuyingPower)}</span><span>Options buying power</span><span>${usd(a.optionsBuyingPower)}</span>
      <span>Initial margin</span><span>${usd(a.initialMargin)}</span><span>Maintenance margin</span><span>${usd(a.maintenanceMargin)}</span>
      <span>Margin multiplier</span><span>${a.multiplier ?? '-'}x</span><span>Day trades (5 days)</span><span>${a.daytradeCount ?? 0}</span>
      <span>Options level</span><span>${a.optionsLevel ?? '-'}</span><span>Crypto</span><span>${esc(a.cryptoStatus || '-')}</span></div></div>`,
  };
}
// The account switcher in the title row: every account you can trade, and (with several Alpaca
// accounts) all of them together and your groups, which open the All accounts page.
async function homeSwitcher() {
  const list = (await accounts(false, true)).filter(a => a.id === 'paper' || a.connected);
  const alp = list.filter(a => /^alpaca/.test(a.id));
  const groups = alp.length > 1 ? await api('/combined/groups').catch(() => []) : [];
  const opts = list.map(a => `<option value="${esc(a.id)}" ${a.id === state.account ? 'selected' : ''}>${esc(acctLabel(a))}</option>`).join('')
    + (alp.length > 1 ? `<optgroup label="Together"><option value="view:">All accounts</option>${groups.map(g => `<option value="view:g:${esc(g.id)}">${esc(g.name)}</option>`).join('')}</optgroup>` : '');
  return list.length > 1 || alp.length > 1 ? `<label class="dash-acct"><select id="homeAcct" aria-label="Account">${opts}</select></label>` : '';
}
// Positions, largest first; the column headers sort (remembered in this browser).
// Six columns so the table fits the wide column without scrolling: the quantity and average cost sit
// under the symbol, and the P/L percentage under the P/L.
const POS_COLS = [['symbol', 'Symbol'], ['price', 'Price'], ['value', 'Value'], ['weight', '% of portfolio'], ['day', 'Today'], ['pl', 'Total P/L']];
function positionsTable(rows, equity, sort) {
  const list = rows.map(p => ({ ...p, weight: equity ? Math.abs(p.value) / equity * 100 : null }));
  const k = sort.k, dir = sort.dir === 'asc' ? 1 : -1;
  list.sort((x, y) => (k === 'symbol' ? x.symbol.localeCompare(y.symbol) : (x[k] ?? -Infinity) - (y[k] ?? -Infinity)) * dir || y.value - x.value);
  // Every position, always (owner, 2026-12-11): the Home card no longer stops at the first 10.
  const shown = list, nc = c => (c === 'symbol' ? '' : ' class="num"');
  const head = POS_COLS.map(([c, t]) => `<th${nc(c)} aria-sort="${c === k ? (dir === 1 ? 'ascending' : 'descending') : 'none'}"><button type="button" class="sortbtn${c === k ? ' on' : ''}" data-sort="${c}">${t}<span aria-hidden="true">${c === k ? (dir === 1 ? '▲' : '▼') : ''}</span></button></th>`).join('');
  const body = shown.map(p => `<tr><td data-c="symbol"><a href="#/trade?symbol=${encodeURIComponent(p.symbol)}" data-no-tr><b>${esc(p.symbol)}</b></a><small class="mu pos-sub">${Number.isInteger(+p.qty) ? (+p.qty).toLocaleString('en-US') : num(p.qty, 4)} · avg ${money(p.avg)}</small></td><td class="num" data-c="price">${money(p.price)}</td><td class="num" data-c="value">${money(p.value)}</td>
    <td class="num" data-c="weight">${p.weight == null ? '-' : pct(p.weight, 1).replace(/^\+/, '')}</td><td class="num ${cls(p.day)}" data-c="day">${p.day == null ? '-' : money(p.day)}</td><td class="num ${cls(p.pl)}" data-c="pl">${money(p.pl)}${p.plPct == null ? '' : `<small class="mu pos-sub">${pct(p.plPct, 2)}</small>`}</td></tr>`).join('');
  return `<div class="tablewrap"><table class="postable dash-pt"><tr>${head}</tr>${body || `<tr><td colspan="${POS_COLS.length}"><div class="empty"><b>No positions yet.</b><a href="#/dashboard" data-go="#ticket">${state.account === 'paper' ? 'Place a practice trade' : 'Place a trade with the ticket'}</a></div></td></tr>`}</table></div>
    ${list.length > shown.length ? `<p class="mu small-print" style="margin:8px 0 0"><a href="#/positions">All ${list.length} positions →</a></p>` : ''}`;
}
// GROW-02: after the first practice trade, one quiet card about the free trial, for free members who have not
// used it. The price comes from Admin → Prices; no countdown, shown until "Not now" (then never again here).
function trialAfterFirstTrade(src) {
  let hidden = false; try { hidden = !!localStorage.getItem('qp_trialcard_hidden'); } catch {}
  const p = CFG?.plans?.pro;
  if (hidden || !src.paper || !src.positions.length || !ME || ME.plan !== 'free' || ME.trialUsed || !CFG?.stripe || !(p?.monthly > 0)) return '';
  const days = CFG.trialDays || 14;
  return `<div class="card dash-trial" id="trialCard"><h2>Your first practice trade is in</h2>
    <p class="mu" style="margin-top:0">${esc(p.name)} adds: ${esc((p.features || []).filter(f => !/^Everything in/.test(f)).slice(0, 2).join('; ') || 'more tools')}. It is ${money0(p.monthly, p.currency)}/month after a ${days}-day free trial; cancel anytime from Manage billing. Your paper account stays free either way.</p>
    <div class="row"><a href="#/funding"><button type="button">Compare plans</button></a><button type="button" class="ghost" id="trialLater">Not now</button></div></div>`;
}
routes.dashboard = async (view, q) => {
  await accounts();
  const src = state.account === 'alpaca' ? await homeAlpaca(view) : await homeBasic();
  if (!src) return;
  if (src.error) { view.innerHTML = `<h1>Portfolio</h1><div class="card"><p class="err">${esc(src.error)}</p><a href="#/settings">Open Settings</a></div>`; return; }
  const P = PREFS.portfolio, range = homeRange(q), a = src.a, n = src.n;
  const [approvals, switcher, since, START, homeCards] = await Promise.all([approvalItems().catch(() => ''), homeSwitcher().catch(() => ''),
    P.mode !== 'live' ? sinceLastLook(src.acct, n.equity).then(sinceStat) : '', import('./pages/start.js').then(m => m.startDone()).catch(() => true), api('/prefs/home').catch(() => null)]);
  const fresh = !START && state.account === 'paper' && src.positions.length === 0;
  // Toward the first trade, then the first strategy: the trade step jumps to the ticket on this page.
  const steps = [[src.positions.length > 0 || state.account !== 'paper', 'Place your first paper trade', '#/dashboard', '#ticket'], [!!localStorage.getItem('qp_seen_strategies'), 'Try a ready-made strategy', '#/strategies'],
    [!!sessionStorage.getItem('qp_strategy'), 'Backtest a strategy', '#/strategies/backtest'], [ME.totpEnabled, 'Turn on two-factor login', '#/settings'], [ME.phoneVerified && ME.hasPin, 'Add your phone and PIN for SMS', '#/settings']].filter(s => !hrefOff(s[2]));
  const hidden = P.onboardHidden || !!localStorage.getItem('qp_onboard_done');
  const trialCard = trialAfterFirstTrade(src);
  const done = steps.filter(x => x[0]).length, todo = !fresh && steps.length - done > 1 && !hidden;
  const action = approvals || src.alerts.length ? `<div class="banner dash-action" role="status"><b class="da-h">Action needed</b>${approvals}${src.alerts.join('')}</div>` : '';
  const sort = (() => { try { return JSON.parse(localStorage.getItem('qp_home_sort')) || { k: 'value', dir: 'desc' }; } catch { return { k: 'value', dir: 'desc' }; } })();
  // A tile: the figure large, and for changes the percentage as a small chip under it (one line each).
  const tile = (k, label, val, c = '', title = '', sub = null) => `<div class="stat"${title ? ` title="${esc(title)}"` : ''}><span>${label}</span><b data-k="${k}" class="${c}">${val}</b>${sub == null ? '' : `<small data-k="${k}-pct" class="kpi-pct ${c}">${sub}</small>`}</div>`;
  const dayTxt = x => (x.day == null ? '-' : money(x.day)), dayPct = x => (x.day == null || !x.prev ? '' : pct(x.day / x.prev * 100, 2));
  const plTxt = x => money(x.pl), plPct = x => (x.plPct == null ? '' : pct(x.plPct, 2));
  const kpis = [tile('eq', 'Total value', money(n.equity)), P.hideToday ? '' : tile('day', 'Today', dayTxt(n), cls(n.day), '', dayPct(n)), tile('pnl', 'Total P/L', plTxt(n), cls(n.pl), src.plTitle, plPct(n)),
    tile('bp', 'Buying power', money(n.bp)), tile('cash', 'Cash', money(n.cash)), since].filter(Boolean);
  const mydaySlot = EXTRAS.myday ? '<div class="dash-slot" data-slot="myday"><div class="card skelcard" aria-hidden="true"><div class="skel"><div class="h1"></div><div></div><div></div><div class="w60"></div></div></div></div>' : '';
  view.innerHTML = `<div class="row dash-title"><h1>Portfolio ${src.pill}</h1>${switcher}</div>
  <div class="dash">
  ${action}
  ${fresh ? `<div class="card onboard welcome-hero"><div><h2>Welcome</h2><p class="mu" style="margin:0">Take two minutes to set up and buy your first stock with practice money.</p></div><a href="#/start"><button type="button">Start the guided setup</button></a></div>` : ''}
  <div class="stats dash-kpis" style="--n:${kpis.length}">${kpis.join('')}</div>
  <section class="card dash-chart" aria-label="Portfolio value over time">
    <div class="chips dash-ranges" id="periods" role="group" aria-label="Time range">${HOME_RANGES.map(([k, t]) => `<button type="button" data-p="${k}" class="${k === range ? 'on' : ''}" aria-pressed="${k === range}">${t}</button>`).join('')}</div>
    <canvas id="eqc"></canvas>
    ${statementRow(src.acct)}
    <p class="mu small-print" id="eqUpdated" style="margin:6px 0 0;text-align:end" aria-live="off" ${P.mode === 'since' ? 'hidden' : ''}>Updated ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>
  </section>
  <div class="dash-main">
    <div class="dash-col">
      <div class="card dash-positions"><div class="dash-ch"><h2>Positions <span class="pill count" aria-label="${src.positions.length} open positions">${src.positions.length}</span></h2><a href="#/positions">All positions →</a></div><div id="posBox">${positionsTable(src.positions, n.equity, sort)}</div>
        ${src.positions.length ? OD.priceLine(src.priceInfo) : ''}
        ${src.paper && src.positions.length && !localStorage.getItem('qp_seen_strategies') ? '<p class="empty dash-next"><b>Next step: try a ready-made strategy</b><a href="#/strategies">Open the strategy library</a></p>' : ''}</div>
      ${trialCard}
      <div class="card dash-orders"><div class="dash-ch"><h2>Recent orders</h2><a href="#/orders">All orders →</a></div><div class="tablewrap" id="orders"><div class="skel" role="status" aria-label="Loading"><div></div><div></div><div></div><div class="w60"></div></div></div></div>
    </div>
    <div class="dash-col">
      ${ticketHtml(a, 'SPY', { tools: true })}
      ${mydaySlot}
      <div class="dash-slot" data-slot="pnlwhy"><div class="card skelcard" aria-hidden="true"><div class="skel"><div class="h1"></div><div></div><div></div><div></div><div class="w60"></div></div></div></div>
      ${src.side ? `<div data-card="side">${src.side}</div>` : ''}
    </div>
  </div>
  ${todo ? `<div class="ob-wrap" id="onboard"><button type="button" class="ghost small ob-hide" id="hideOnboard" title="Hide this list for good">Hide</button><details class="card onboard" open><summary class="ob-head"><div><h2>Get started</h2><p class="mu">${done} of ${steps.length} done</p></div></summary>
    <div class="ob-bar"><i style="width:${Math.round(done / steps.length * 100)}%"></i></div>
    <div class="ob-list">${steps.map(([d, t, href, go]) => `<a class="ob-item${d ? ' done' : ''}" href="${href}"${go ? ` data-go="${go}"` : ''}><span class="ob-check" aria-hidden="true"></span><span class="ob-t">${t}</span><span class="ob-go" aria-hidden="true">→</span></a>`).join('')}</div></details></div>` : ''}
  <div id="acctBoxes"></div>
  ${src.paper ? '<div class="card dash-paper"><div class="dash-ch"><h2>Paper account</h2></div><p class="mu" style="margin-top:0">Practice money: start again from $100,000 at any time. Your orders and positions in the paper account are cleared.</p><button class="ghost small" id="reset">Reset paper account</button></div>' : ''}
  </div>`;
  homeClock(view); // the one clock, in the title row
  if (homeCards) HC.setup(view, homeCards.value, shared); // MB-07
  const sw = $('#homeAcct', view);
  if (sw) sw.onchange = () => { const v = sw.value; if (v.startsWith('view:')) { location.hash = '#/accounts' + (v.length > 5 ? '?view=' + encodeURIComponent(v.slice(5)) : ''); return; } setAccount(v); };
  if ($('#trialLater', view)) $('#trialLater', view).onclick = () => { try { localStorage.setItem('qp_trialcard_hidden', '1'); } catch {} $('#trialCard', view)?.remove(); };
  if ($('#hideOnboard', view)) $('#hideOnboard', view).onclick = async e => {
    e.preventDefault(); e.stopPropagation(); try { localStorage.setItem('qp_onboard_done', '1'); } catch {}
    $('#onboard', view)?.remove();
    PREFS.portfolio = (await api('/prefs/portfolio', { method: 'PUT', body: { value: { ...PREFS.portfolio, onboardHidden: true } } }).catch(() => ({ value: { ...PREFS.portfolio, onboardHidden: true } }))).value;
  };
  // The chart: the chosen range, redrawn in place (the range is remembered in this browser).
  let cur = range, hist = await src.history(range);
  const canvas = $('#eqc', view), draw = () => { canvas.closest('.dash-chart')?.classList.toggle('nodata', (hist.values || []).length < 2); drawChart(canvas, hist.values, { base: hist.base, dates: hist.dates, time: hist.time, legend: false }); };
  draw(); addEventListener('qp:homeresize', draw); onLeave(() => removeEventListener('qp:homeresize', draw));
  $$('#periods button', view).forEach(b => (b.onclick = async () => {
    cur = b.dataset.p; try { localStorage.setItem('qp_period', cur); } catch {}
    $$('#periods button', view).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    hist = await src.history(cur); if (cur === b.dataset.p && canvas.isConnected) draw();
  }));
  wireStatement(view, src.acct); accountBoxes($('#acctBoxes', view)).catch(() => {});
  // Sorting the positions keeps the rest of the page as it is.
  const wireSort = () => $$('[data-sort]', view).forEach(b => (b.onclick = () => {
    const k = b.dataset.sort; sort.dir = sort.k === k ? (sort.dir === 'desc' ? 'asc' : 'desc') : k === 'symbol' ? 'asc' : 'desc'; sort.k = k;
    try { localStorage.setItem('qp_home_sort', JSON.stringify(sort)); } catch {}
    $('#posBox', view).innerHTML = positionsTable(src.positions, n.equity, sort); wireSort(); $(`[data-sort="${k}"]`, view)?.focus();
  }));
  wireSort();
  watchPositions($('#posBox', view), [src.acct], { shown: () => src.positions, onGone: rows => {
    src.positions = src.positions.filter(p => !rows.includes(p));
    $('#posBox', view).innerHTML = positionsTable(src.positions, n.equity, sort); wireSort();
    const c = $('.dash-positions .count', view); c.textContent = src.positions.length; c.setAttribute('aria-label', `${src.positions.length} open positions`);
  } });
  // Live mode: the numbers update quietly every minute (never the whole page), and the chart redraws
  // only when its data changed. Nothing updates while a finger or the mouse is on the chart.
  if (P.mode !== 'since') {
    let holding = false;
    canvas.addEventListener('pointerenter', () => (holding = true)); canvas.addEventListener('pointerleave', () => (holding = false));
    canvas.addEventListener('touchstart', () => (holding = true), { passive: true }); canvas.addEventListener('touchend', () => setTimeout(() => (holding = false), 4000), { passive: true });
    const set = (k, txt, c) => { const el = $(`.dash-kpis [data-k=${k}]`, view); if (el && el.textContent !== txt) { if (/^(eq|pnl|day)$/.test(k)) FX.countTo(el, txt); else el.textContent = txt; } if (el && c !== undefined) el.className = c; };
    const t = setInterval(async () => {
      if (document.hidden || holding || !$('[data-k=eq]', view)) return;
      const b = await src.tick(); if (!b) return;
      set('eq', money(b.equity)); set('pnl', plTxt(b), cls(b.pl)); set('pnl-pct', plPct(b), 'kpi-pct ' + cls(b.pl)); set('cash', money(b.cash)); set('bp', money(b.bp));
      if (b.day != null) { set('day', dayTxt(b), cls(b.day)); set('day-pct', dayPct(b), 'kpi-pct ' + cls(b.day)); }
      const h2 = await src.history(cur).catch(() => null);
      if (h2 && JSON.stringify(h2.values) !== JSON.stringify(hist.values) && canvas.isConnected) { hist = h2; draw(); }
      if ($('#eqUpdated', view)) $('#eqUpdated', view).textContent = 'Updated ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }, 60000);
    onLeave(() => clearInterval(t));
  }
  wireQuickTicket($('#ticket', view), view, a);
  if (pageOff('trade')) $('#ticket', view)?.classList.add('secoff'); // SECT-01
  if ($('#reset', view)) act($('#reset', view), async () => { if (confirm('Reset paper account to $100,000?')) { await api('/paper/reset', { body: {} }); render(); } });
  const orders = (await api('/orders?account=' + state.account).catch(() => [])).slice(0, 10);
  if (!$('#orders', view)) return;
  $('#orders', view).innerHTML = `<table class="dash-ot"><tr><th>Time</th><th>Symbol</th><th>Side</th><th>Qty</th><th>Price</th><th>Status</th><th>Source</th></tr>${orders.map(o => `<tr><td data-c="time">${date(o.at)}</td><td data-c="symbol">${o.spread ? `${o.spread > 1 ? `${o.spread}-leg` : 'Options'} spread` : esc(o.symbol)}</td><td data-c="side">${o.side || '-'}</td><td data-c="qty">${o.qty ? num(o.qty, 4) : money(o.notional)}</td><td data-c="price">${o.price ? money(o.price) : '-'}</td><td data-c="status">${OK.pill(o.status)}${o.orderId && state.account === 'paper' ? ` <button class="small ghost" data-pedit="${o.orderId}">Change</button> <button class="small ghost" data-pcancel="${o.orderId}">Cancel</button>` : ''}</td><td data-c="source">${esc(o.source || '')}</td></tr>`).join('') || `<tr><td colspan="7"><div class="empty"><b>No orders yet.</b><a href="#/dashboard" data-go="#ticket">${state.account === 'paper' ? 'Place a practice trade' : 'Place a trade with the ticket'}</a></div></td></tr>`}</table>`;
  $$('[data-pedit]', view).forEach(b => (b.onclick = async () => { const o = orders.find(x => String(x.orderId) === b.dataset.pedit); if (await OK.editOrder(api, 'paper', { ...o, id: o.orderId })) render(); }));
  $$('[data-pcancel]', view).forEach(b => act(b, async () => { await api('/paper/orders/' + b.dataset.pcancel, { method: 'DELETE' }); render(); return ''; }));
};

// The company card shown before a buy (ticket, Trade page, Equalize, Playbooks, bots): what the
// company does, sector, size, P/E vs its sector, earnings, dividend, 52-week range, headlines, one
// strength and one risk. It loads on its own with a skeleton and never holds up the order; the
// member can hide it for a symbol. Cached per symbol for the visit.
const CARD_CACHE = new Map();
function preBuyCard(box, symbol, { compact = false } = {}) {
  if (!box) return;
  symbol = String(symbol || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(symbol)) { box.innerHTML = ''; return; }
  if (box.dataset.sym === symbol && box.firstElementChild) return;
  box.dataset.sym = symbol;
  box.innerHTML = `<div class="precard skel-card" aria-busy="true"><div class="skel"><div class="w60"></div><div></div></div></div>`;
  const draw = c => {
    if (box.dataset.sym !== symbol) return;
    if (!c || c.hidden || c.error) { box.innerHTML = c?.hidden ? '' : ''; return; }
    const m = v => (v == null ? '-' : v >= 1e12 ? `$${(v / 1e12).toFixed(2)}T` : v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : `$${(v / 1e6).toFixed(0)}M`);
    const ne = c.nextEarnings ? `${esc(c.nextEarnings.date)}${c.nextEarnings.estimated ? ' (estimated)' : ''}` : '-';
    box.innerHTML = `<aside class="precard" aria-label="About ${esc(symbol)}"><div class="pc-head"><b data-no-tr>${esc(symbol)}</b> <span>${esc(c.name || '')}</span><button type="button" class="link small pc-hide" title="Don't show this card for ${esc(symbol)}">Don't show for this stock</button></div>
      ${c.about ? `<p class="pc-about">${esc(c.about)}</p>` : ''}
      ${c.category || c.today ? `<p class="pc-today">${c.category ? `<a class="pill" href="#/categories?c=${encodeURIComponent(c.category)}">${esc(c.category)}</a> ` : ''}${c.today ? `<b>Today:</b> ${esc(c.today.text.replace(/^\S+ /, ''))}${c.today.news ? ` <a href="${esc(safeUrl(c.today.news.url))}" target="_blank" rel="noopener">${esc(c.today.news.source || 'News')} ↗</a>` : ''}` : ''}</p>` : ''}
      ${c.etf ? '' : `<div class="pc-facts"><span><em>Market value</em> ${m(c.marketCap)}</span><span><em>P/E</em> ${c.pe ?? '-'}${c.sectorPE ? ` <small>vs sector ${c.sectorPE}</small>` : ''}</span><span><em>Dividend</em> ${c.dividendYield ? c.dividendYield + '%' : 'none'}</span>
        <span><em>52-week</em> ${c.range52 ? `${money(c.range52.low)}–${money(c.range52.high)}` : '-'}</span><span><em>Last earnings</em> ${esc(c.lastEarnings || '-')}</span><span><em>Next earnings</em> ${ne}</span></div>`}
      ${c.rates ? `<p class="pc-rates"><em>Rates</em> 10-year Treasury ${c.rates.tenYear}%${c.rates.fed != null ? ` · Fed funds ${c.rates.fed}%` : ''}. ${esc(c.rates.text)} <a href="#/research/rates">Rates vs stocks →</a></p>` : ''}
      ${!compact && (c.strength || c.risk) ? `<p class="pc-sr">${c.strength ? `<span class="pos">+ ${esc(c.strength)}</span>` : ''}${c.risk ? `<span class="neg">− ${esc(c.risk)}</span>` : ''}</p>` : ''}
      ${!compact && c.headlines?.length ? `<ul class="pc-news">${c.headlines.map(h => `<li><a href="${esc(safeUrl(h.url))}" target="_blank" rel="noopener">${esc(h.title)}</a></li>`).join('')}</ul>` : ''}
      <p class="pc-note">${esc(c.note || '')} <a href="#/analyze?symbol=${encodeURIComponent(symbol)}">Full stock page →</a></p></aside>`;
    box.querySelector('.pc-hide').onclick = async () => { box.innerHTML = ''; CARD_CACHE.set(symbol, { hidden: true }); await api('/stock/card/hidden', { body: { symbol } }).catch(() => {}); };
  };
  if (CARD_CACHE.has(symbol)) return draw(CARD_CACHE.get(symbol));
  api(`/stock/${encodeURIComponent(symbol)}/card`).then(c => { CARD_CACHE.set(symbol, c); draw(c); }, () => draw(null));
}

// The order ticket used on Home and on the simple Trade page (paper and the other brokerages).
// An account linked to view only has no ticket (SNAP-02).
const viewOnlyCard = `<div class="card viewonly-card" id="ticket"><h2>View only</h2><p>You see this account here, but orders can't be sent to it. Trade in your broker's own app, or pick another account.</p><p class="mu">Some brokers allow trading from here: link the account again and choose "View and trade".</p><a href="#/brokers"><button type="button" class="ghost">Linked brokers</button></a></div>`;
const ticketHtml = (a, symbol = 'SPY', { tools = false } = {}) => a.viewOnly ? viewOnlyCard : `<form class="card ticket" id="ticket"><h2>Trade</h2>
      <div id="deskStrip"></div>
      <div class="row"><label>Symbol<input name="symbol" value="${esc(symbol)}" required autocomplete="off" dir="ltr"></label>
        <label>Order type<select name="type">${['market', 'limit', 'stop', 'stop_limit', ...(OK.canEdit(state.account) ? ['trailing_stop'] : [])].map(t => `<option value="${t}">${OD.ORDER_TYPES[t].name}</option>`).join('')}</select></label></div>
      <div class="seg" id="qSide"><button type="button" class="buy on" data-s="buy">Buy</button><button type="button" class="sell" data-s="sell">Sell</button></div><input type="hidden" name="side" value="buy">
      ${OK.presetSlot()}
      <p class="tkovn" id="qOvn" aria-live="polite"></p><div id="qHold"></div>
      <div class="row"><label>Shares<input name="qty" type="number" step="any" min="0"></label><label class="qnot">or Dollars${OD.amountField('step="any" min="0"')}</label></div>${OD.fracChips()}<p class="mu small-print amtnote" id="qMaxNote" aria-live="polite"></p>${OK.sizeHtml()}
      <div class="row qpx"><label class="qlim" hidden>Limit price<input name="limit_price" type="number" step="any" min="0"></label><label class="qstp" hidden>Stop price<input name="stop_price" type="number" step="any" min="0"></label><label class="qtrl" hidden>Trail %<input name="trail_percent" type="number" step="any" min="0" placeholder="5"></label><label class="qtrl" hidden>or Trail $<input name="trail_price" type="number" step="any" min="0"></label><label class="qtif" hidden>Good for<select name="time_in_force"><option value="day">Today (Day)</option><option value="gtc">Until cancelled (GTC)</option></select></label></div>
      <label class="check qext" hidden><input type="checkbox" name="extended_hours"> Also trade before the open and after the close</label><p class="mu small-print qextn" hidden>Fewer people trade then, so prices can jump and the gap between buying and selling is wider. It fills only at your limit or better.${state.account === 'paper' ? ' From 4 AM to 8 PM New York time, whole shares. A day order ends at 8 PM.' : ''}</p>
      ${OK.priceChips()}
      ${bracketHtml()}
      <label class="check qshort" hidden><input type="checkbox" name="allow_short"> ${state.account === 'paper' ? 'Sell short (practice money: no minimum balance)' : 'Sell short (I do not own it; margin account with $2,000+ needed)'}</label>
      <div id="qGuide"></div><div id="qCost"></div><div id="qLook" aria-live="polite"></div><div id="qChecks" aria-live="polite"></div><div id="qBear"></div>
      ${whenHtml({ locked: isPaid(ME) ? '' : 'Scheduled orders · ' + unlockLabel('Scheduled trades') })}
      <div id="qCard" class="qcard"></div>
      <button id="qPlace">Review order</button> ${stageButton()} <button type="button" class="ghost" id="quote">Quote</button><div class="err"></div>${stageSlot()}
      ${a.live ? '<p class="warn">This sends a real order with real money.</p>' : ''}
      ${HK.hintHtml()}
      ${tools ? OD.toolsStrip(symbol) : ''}
    </form>`;
// The quick ticket: order types, the desk strip, a guide to the chosen type, costs, what the
// account holds (with "Sell all") and, for sells of something not held, the alternatives.
function wireQuickTicket(t, view, a) {
  if (!t?.elements) return; // view only: a card, not a form
  const st = { side: 'buy', type: 'market', last: null };
  FX.wireTicket(t, FX.orderReady); // the ticket glows while in use and when the order is ready
  let tmr = null, seq = 0;
  // E-10: the member's own starting size for this symbol, only into an empty ticket; it leaves with the symbol.
  const startSize = sym => {
    if (st.sizeSym === sym) return; const mineNow = `${t.qty.value}|${t.notional.value}`; if (st.sized && st.sized === mineNow) t.qty.value = t.notional.value = '';
    st.sizeSym = sym; st.sized = null; const z = OK.sizeFor(sym); if (!z || +t.qty.value > 0 || +t.notional.value > 0) return;
    if (z.qty) t.qty.value = z.qty; else if (!$('.qnot', t).hidden) t.notional.value = z.notional; else return;
    st.sized = `${t.qty.value}|${t.notional.value}`; $('#qMaxNote', t).textContent = `Your starting size for ${sym}.`; schedule();
  };
  const refresh = async () => {
    await OK.loadMine(api); if (!t.isConnected) return;
    const f = form(t), sym = f.symbol.trim().toUpperCase(); if (!sym) return;
    for (const l of $$('.tkstrip a[data-sym]', t)) l.href = l.dataset.base + encodeURIComponent(sym); // the tools follow the symbol
    const my = ++seq;
    // Buying: the company card above the button. It loads on its own and never holds up the order.
    const qc = $('#qCard', t); if (qc) { if (st.side === 'buy') preBuyCard(qc, sym); else { qc.innerHTML = ''; delete qc.dataset.sym; } }
    const d = await api(`/desk/quote/${encodeURIComponent(sym)}?account=${state.account}&side=${st.side}&type=${st.type}&qty=${+f.qty || (f.notional && st.last ? f.notional / st.last : 0)}&price=${+f.limit_price || +f.stop_price || ''}`).catch(e => ({ error: e.message }));
    if (my !== seq || !$('#qGuide', t)) return;
    if (d.error) { $('#deskStrip', t).innerHTML = `<p class="err">${esc(d.error)}</p>`; return; }
    // A price filled in for the last symbol never stays for the next one.
    if (st.auto && st.auto !== sym) { if (st.type === 'limit') t.limit_price.value = OK.startPrice(d) ?? ''; else t.limit_price.value = ''; st.auto = sym; f.limit_price = t.limit_price.value; }
    st.last = d.price; st.hold = d.holding; st.desk = { ...d, at: Date.now(), sym }; st.stale = false; startSize(sym);
    $('#deskStrip', t).innerHTML = OD.deskStrip(d, { session: !t.closest('#view')?.querySelector('#homeClock') });
    $('#qHold', t).innerHTML = OD.holdingLine(d.holding, sym, st.side);
    const ov = $('#qOvn', t); if (ov && ov.dataset.k !== sym + '|' + state.account) { ov.dataset.k = sym + '|' + state.account; ov.innerHTML = ''; OD.fillOvernight(ov, api, sym, state.account); }
    $('#qGuide', t).innerHTML = OD.guide(st.type, st.side, d.price, f.limit_price, f.stop_price);
    $('#qCost', t).innerHTML = OD.costBox(d.costs, st.side, d.brokerFees);
    OK.drawPriceChips($('.okpx', t), ['limit', 'stop_limit'].includes(st.type) ? st.desk : null, p => { t.limit_price.value = p; st.auto = null; schedule(); }); $('.okpx', t).hidden = !['limit', 'stop_limit'].includes(st.type);
    drawLook(); size();
    $('#qBear', t).innerHTML = st.side === 'sell' && !(d.holding?.qty > 0) ? OD.bearishAlternatives(sym) : '';
    const all = $('#sellAll', t); if (all) all.onclick = () => { t.qty.value = d.holding.available ?? d.holding.qty; t.notional.value = ''; schedule(); };
    B.refresh();
  };
  // U-06: cost, buying power, risk and checks above the button while the order is typed.
  const checks = liveChecks($('#qChecks', t), api, () => { const f = form(t), br = B.on() ? B.fields() : null; if (!f.symbol?.trim() || !(+f.qty > 0 || +f.notional > 0)) return null; return { account: state.account, symbol: f.symbol.trim().toUpperCase(), side: st.side, ...(+f.qty > 0 ? { qty: +f.qty } : { notional: +f.notional }), price: +f.limit_price || +f.stop_price || undefined, ...(br ? { stop: br.stop_loss?.stop_price, target: br.take_profit?.limit_price } : {}) }; });
  // E-01 to E-05: the wide spread, the closed market, a stop on the wrong side… before the review, and a limit order instead.
  const lookNow = () => { const f = form(t), sym = f.symbol?.trim().toUpperCase(); return st.desk?.sym === sym ? OK.lookOf({ ...f, symbol: sym, side: st.side, type: st.type }, st.desk, { account: state.account }) : []; };
  const drawLook = () => { const f = form(t); OK.drawLook($('#qLook', t), +f.qty > 0 || +f.notional > 0 || st.type !== 'market' ? lookNow() : [], { type: B.on() ? '' : st.type, desk: st.desk, onLimit: p => { const n = +t.notional.value; t.type.value = st.type = 'limit'; layout(); t.limit_price.value = p; if (n > 0 && !(+t.qty.value > 0)) t.qty.value = Math.floor(n / p) || ''; schedule(); t.limit_price.focus(); } }); };
  // X-02: shares from the money at risk and a stop.
  const size = OK.wireSize(t, () => { const f = form(t); return { side: st.side, entry: +f.limit_price || (['stop', 'stop_limit'].includes(st.type) && st.side === 'buy' ? +f.stop_price : 0) || st.last, stop: +f.brk_sl || (st.side === 'sell' && +f.stop_price) || (st.type === 'trailing_stop' && st.last ? trailStop({ side: st.side, water: st.last, pct: +f.trail_percent, amount: +f.trail_price }, f.symbol) : null), equity: +a.equity || 0, power: +(a.buyingPower ?? a.cash) || 0, guard: st.desk?.guard, held: st.hold?.qty || 0, step: 1 }; },
    (qty, stop) => { t.qty.value = qty; t.notional.value = ''; if (st.side === 'buy' && ['market', 'limit'].includes(st.type) && !t.querySelector('.qbrk').hidden) { t.brk_sl.value = stop; if (t.brk_on.checked) B.refresh(); } schedule(); });
  const schedule = () => { clearTimeout(tmr); st.stale = true; tmr = setTimeout(refresh, 300); checks(); };
  // The target and the stop sent with a buy, and the saved templates (BRKT-01).
  const B = wireBracket(t, { api, account: () => state.account, side: () => st.side, type: () => st.type, price: () => st.last, equity: () => +a.equity || 0, money: () => +a.cash || 0, onFill: () => schedule(), onLayout: () => layout() });
  // E-13, E-14: a plain limit order for a stock can also trade outside regular hours, on the practice account and at Alpaca.
  const extBox = () => { const on = st.type === 'limit' && !B.on() && (state.account === 'paper' || /^alpaca(:|$)/.test(state.account)) && !t.symbol.value.includes('/'); $('.qext', t).hidden = !on; if (!on) t.extended_hours.checked = false; $('.qextn', t).hidden = !t.extended_hours.checked; };
  const layout = () => {
    const ty = st.type, lim = ty === 'limit' || ty === 'stop_limit', stp = ty === 'stop' || ty === 'stop_limit';
    $('.qlim', t).hidden = !lim; $('.qstp', t).hidden = !stp;
    if (!lim) { t.limit_price.value = ''; st.auto = null; } if (!stp) t.stop_price.value = ''; // a price for another type never counts
    const trl = ty === 'trailing_stop'; $$('.qtrl', t).forEach(x => (x.hidden = !trl)); if (!trl) t.trail_percent.value = t.trail_price.value = '';
    if (ty === 'limit' && !t.limit_price.value && st.desk?.sym === t.symbol.value.trim().toUpperCase()) { t.limit_price.value = OK.startPrice(st.desk) ?? ''; st.auto = st.desk.sym; } // E-02: starts at the middle of the bid and ask
    B.refresh(); const br = B.on();
    $('.qtif', t).hidden = ty === 'market' || br; $('.qnot', t).hidden = ty !== 'market' || br;
    if (ty !== 'market' || br) t.notional.value = '';
    extBox(); if ($('.qshort', t)) $('.qshort', t).hidden = st.side !== 'sell';
    $('#qPlace', t).className = st.side === 'sell' ? 'danger' : '';
  };
  $$('#qSide button', t).forEach(b => (b.onclick = () => { st.side = b.dataset.s; t.side.value = st.side; $$('#qSide button', t).forEach(x => x.classList.toggle('on', x === b)); layout(); schedule(); }));
  t.type.onchange = () => { st.type = t.type.value; layout(); schedule(); };
  t.oninput = e => { extBox(); if (e.target.name === 'limit_price') st.auto = null; if (e.target.name === 'trail_percent' && e.target.value) t.trail_price.value = ''; if (e.target.name === 'trail_price' && e.target.value) t.trail_percent.value = ''; if (e.target.name !== 'type') schedule(); if (e.target.name === 'notional' || e.target.name === 'qty') $('#qMaxNote', t).textContent = ''; B.refresh(); };
  OD.wireMax(t, { api, account: () => state.account, side: () => st.side, hold: () => st.hold, price: () => st.last, note: $('#qMaxNote', t),
    onFill: v => { t.qty.value = ''; t.notional.value = v.toFixed(2); schedule(); } });
  OK.wirePresets($('.okpre', t), api, () => { const f = form(t); return { side: st.side, type: st.type, qty: f.qty, notional: f.notional, trail: f.trail_percent, tif: B.on() ? f.brk_tif : f.time_in_force, ...(B.percents() || {}), canWalk: state.account === 'paper' }; }, async p => {
    const say = x => { $('#qMaxNote', t).textContent = x; }, sym = t.symbol.value.trim().toUpperCase(); say('');
    if (p.walk) { if (state.account !== 'paper') return say(`"${p.name}" walks its price, which works on the practice account only.`); if (await (await import('./pages/walk.js')).walkOrder({ esc, money, api }, { symbol: sym, side: p.side, qty: p.qty })) { t.dispatchEvent(new CustomEvent('qp:placed')); render.soon(900); } return; }
    if (p.stopPct && !canBracket(state.account)) return say(`"${p.name}" has a stop and a target, which this account can't take from here. Nothing was filled in.`);
    if (p.stopPct && st.desk?.sym !== sym) await refresh();
    t.brk_on.checked = false; $(`#qSide [data-s="${p.side}"]`, t).click(); if (![...t.type.options].some(o => o.value === p.type)) return; t.type.value = st.type = p.type; layout();
    t.qty.value = p.qty || ''; t.notional.value = p.notional || ''; if (p.trail) t.trail_percent.value = p.trail; if (p.tif) t.time_in_force.value = p.tif;
    if (p.stopPct) { // E-18: the stop and the target from today's price
      t.brk_on.checked = true; if (p.tif) t.brk_tif.value = p.tif; layout(); const plan = B.use(p);
      say(!plan ? 'Waiting for a price. Tap it again in a moment.' : !p.riskPct ? '' : plan.qty == null ? 'The size of this account is not known here. Enter the shares.' : plan.qty === 0 ? `There is not enough money for one share with ${p.riskPct}% at risk.` : plan.capped ? `${plan.qty} shares: all your cash allows, less than ${p.riskPct}% at risk.` : `${plan.qty} shares: about ${p.riskPct}% of the account at risk.`);
      if (!plan) { t.brk_on.checked = false; layout(); }
    }
    schedule();
  }, () => t.symbol.value);
  const word = () => { if (t.isConnected) $('#qPlace', t).textContent = W.isNow() && canTap(OK.mine(), { live: !!a.live }) ? `${st.side === 'sell' ? 'Sell' : 'Buy'} now` : 'Review order'; else document.removeEventListener('qp:orderprefs', word); };
  OK.loadMine(api).then(word); document.addEventListener('qp:orderprefs', word); t.addEventListener('click', () => setTimeout(word)); t.addEventListener('change', () => setTimeout(word));
  layout(); refresh();
  // When: now, or scheduled (at a time, before the close, at the next open, after a delay).
  const W = wireWhen(t, { api, order: () => { const f = form(t); return { account: state.account, symbol: f.symbol.trim().toUpperCase(), side: st.side, qty: +f.qty || undefined, notional: +f.notional || undefined, orderType: st.type, limitPrice: +f.limit_price || undefined }; } });
  // The ticket's order as it would be sent, for the order list (STAGE-01).
  const stagedOrder = async () => {
    if (st.stale) { clearTimeout(tmr); await refresh(); }
    if (!W.isNow()) throw new Error('A scheduled order can\'t go in the list. Set "When" to now, or use the Scheduled trades page.');
    const f = form(t); for (const k of ['brk_on', 'brk_tp', 'brk_sl', 'brk_tif']) delete f[k];
    return { ...f, type: st.type, side: st.side, allow_short: st.side === 'sell' && !!f.allow_short, ...(B.on() ? B.fields() : {}) };
  };
  wireStage(t, { api, account: () => state.account, reviewOrder, order: stagedOrder, onSent: r => { if (r.sent && !r.refused) render.soon(2500); } });
  act($('#qPlace', t), async () => {
    if (st.stale) { clearTimeout(tmr); await refresh(); } // the review shows the costs of this order, not of the one typed before
    const f = form(t); for (const k of Object.keys(f)) if (f[k] === '' || f[k] === false) delete f[k];
    f.symbol = f.symbol.trim().toUpperCase(); f.type = st.type; f.side = st.side;
    for (const k of ['brk_on', 'brk_tp', 'brk_sl', 'brk_tif']) delete f[k];
    const br = B.on() ? B.fields() : null; if (br) Object.assign(f, br);
    if (!(+f.qty > 0) && !(+f.notional > 0)) throw new Error('Enter shares or dollars');
    if (st.type === 'trailing_stop' && !(+f.trail_percent > 0) && !(+f.trail_price > 0)) throw new Error('Enter the trail as a percent or a dollar amount');
    if (!W.isNow()) {
      if (br) throw new Error('To schedule a bracket, use the Scheduled trades page.');
      if (!['market', 'limit'].includes(st.type)) throw new Error('Only market and limit orders can be scheduled from here.');
      const what = `${f.side.toUpperCase()} ${f.qty ? f.qty + ' shares of' : money(+f.notional) + ' of'} ${f.symbol} · ${OD.ORDER_TYPES[st.type].name}${f.limit_price ? (st.type === 'limit' ? ' ' : ' limit ') + money(+f.limit_price) : ''}`;
      const msg = await reviewAndSchedule(api, W, { account: state.account, symbol: f.symbol, side: st.side, qty: +f.qty || undefined, notional: +f.notional || undefined, orderType: st.type, limitPrice: +f.limit_price || undefined, extended: !!f.extended_hours }, { what, live: a.live });
      return msg;
    }
    if (st.side === 'sell' && !f.allow_short && st.hold && +f.qty > (st.hold.available ?? st.hold.qty) + 1e-9) throw new Error(st.hold.qty > 0 ? `You can sell up to ${st.hold.available ?? st.hold.qty} ${f.symbol}` : `You do not own ${f.symbol} in this account`);
    const what = `${f.side.toUpperCase()} ${f.qty ? f.qty + ' shares of' : money(+f.notional) + ' of'} ${f.symbol} · ${OD.ORDER_TYPES[st.type].name}${f.limit_price ? (st.type === 'limit' ? ' ' : ' limit ') + money(+f.limit_price) : ''}${f.stop_price ? ' stop ' + money(+f.stop_price) : ''}${f.trail_percent ? ` trail ${+f.trail_percent}%` : f.trail_price ? ' trail ' + money(+f.trail_price) : ''}${st.type !== 'market' || br ? ' · ' + (f.time_in_force === 'gtc' ? 'GTC' : 'Day') : ''}${f.extended_hours ? ' · also outside regular hours' : ''}`;
    // A dialog of ours, not the browser's confirm, so the costs, fees and price source sit next to the button.
    const look = lookNow();
    if (!(await reviewOrder({ account: state.account, title: 'Review order', rows: [['Order', what], ...(br ? [['Target', money(br.take_profit.limit_price)], ['Stop', money(br.stop_loss.stop_price)]] : []), ['Mode', a.live ? 'Live: real money' : state.account === 'paper' ? 'Paper: practice money' : 'Test money at your brokerage']], html: OD.reviewCosts(st.desk?.sym === f.symbol ? st.desk : null, st.side) + riskSlot(api, { account: state.account, symbol: f.symbol, side: st.side, qty: +f.qty || undefined, notional: +f.qty ? undefined : +f.notional || undefined, price: +f.limit_price || +f.stop_price || undefined, ...(br ? { stop: br.stop_loss.stop_price, target: br.take_profit.limit_price } : {}) }), okText: 'Place order', look, tap: true }))) return '';
    Object.assign(f, OK.ticked(look));
    if (f.allow_short) { f.allowShort = true; f.allow_short = true; }
    let r;
    if (st.type !== 'market' && !br && state.account === 'alpaca') r = await api('/alpaca/orders', { body: { ...f, time_in_force: f.time_in_force || 'day' } });
    // Limit orders go to every brokerage; stop orders only where they are supported here.
    else if (!['market', 'limit'].includes(st.type) && state.account !== 'paper' && !a.stops) throw new Error('Stop orders on this account: use the brokerage\'s own app for now. Market and limit orders work here.');
    else r = await api('/orders', { body: { ...f, account: state.account } });
    t.dispatchEvent(new CustomEvent('qp:placed')); render.soon(900);
    return `${(r.side || f.side) === 'sell' ? 'Sell' : 'Buy'} ${r.symbol || f.symbol}: ${r.status}${r.price ? ' @ ' + money(r.price) : r.fillPrice ? ' @ ' + money(r.fillPrice) : ''}`;
  });
  act($('#quote', t), async () => { await refresh(); return st.last ? `${form(t).symbol.toUpperCase()} ${money(st.last)}` : ''; });
}

// EXEC-01: a small ticket over any page, for the account in use: #qSheet. Any button with data-qo="SYMBOL" opens it.
async function quickOrder(symbol, side = 'buy') {
  if (document.querySelector('dialog[open]')) return; const d = document.createElement('dialog'), done = () => { if (d.open) d.close(); }; d.className = 'secure qsheet'; d.id = 'qSheet'; d.setAttribute('aria-label', 'Quick order');
  d.innerHTML = `<div class="qs-head"><b class="mu" id="qsAcct"></b><button type="button" class="ghost small" id="qsX">Close</button></div><div id="qsBody"><p class="mu">Loading…</p></div>`;
  document.body.append(d); d.onclose = () => { removeEventListener('hashchange', done); d.remove(); }; $('#qsX', d).onclick = done; addEventListener('hashchange', done); d.showModal();
  try {
    const [a, list] = await Promise.all([api('/account?account=' + encodeURIComponent(state.account)), accounts(false, true)]), acct = list.find(x => x.id === state.account); if (!d.open) return;
    $('#qsAcct', d).textContent = `${acct ? acctLabel(acct) : 'Paper account'}`; $('#qsBody', d).innerHTML = ticketHtml(a, symbol); const t = $('#ticket', d); wireQuickTicket(t, d, a);
    if (t.elements) { if (side === 'sell') $('#qSide [data-s="sell"]', t).click(); t.qty.focus(); t.addEventListener('qp:placed', () => setTimeout(done, 60)); }
  } catch (e) { const b = $('#qsBody', d); if (b) b.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
if (!PREFETCH) document.addEventListener('click', e => { const b = e.target.closest?.('[data-qo]'); if (b) { e.preventDefault(); quickOrder(b.dataset.qo, b.dataset.qs); } });

// ---------- admin ----------
// Owner pages: one route per section so each has its own place in the menu.
// The owner's pages, in four groups (each its own menu section; the tab row shows its group).
const ADMIN_GROUPS = [
  ['Owner: people', [['admin', 'Overview'], ['admin-users', 'Users'], ['admin-admins', 'Admins'], ['admin-support', 'Support inbox'], ['admin-brokerage', 'Brokerage accounts'], ['admin-email', 'Email'], ['admin-comms', 'Calls, texts & email'], ['admin-phone', 'Phone line'], ['admin-phoneaccts', 'Phone & text accounts']]],
  ['Owner: money', [['admin-money', 'Money & fees'], ['admin-prices', 'Prices'], ['admin-giving', 'Giving'], ['admin-sponsored', 'Sponsored news'], ['admin-upgrades', 'Upgrades']]],
  ['Owner: site & content', [['admin-readme', 'Overview'], ['admin-sections', 'Sections'], ['admin-seo', 'SEO'], ['admin-strategies', 'Original strategies'], ['admin-trust', 'Trust']]],
  ['Owner: technical', [['admin-agents', 'AI team'], ['admin-ai', 'AI & privacy'], ['admin-routing', 'Routing'], ['admin-keys', 'Keys'], ['admin-security', 'Security'], ['admin-data', 'Market data'], ['admin-hosting', 'Hosting'], ['admin-database', 'Database'], ['admin-analytics', 'Analytics'], ['admin-setup', 'Setup']]],
];
const ADMIN_TABS = ADMIN_GROUPS.flatMap(([, t]) => t);
// The menu shows all of the owner's pages in one Admin section (only for admins), with a small
// heading for each group: people, money, site, technical and the business books.
const ownerOnly = k => !['bizbank', 'bizinvest'].includes(k) && ME?.role !== 'admin' && [...ADMIN_GROUPS, BIZ_NAV].some(([, t]) => t.some(([x]) => x === k));
const adminNav = () => ['Admin', [...ADMIN_GROUPS, BIZ_NAV].flatMap(([g, items]) => [[null, g.replace(/^Owner: /, '')], ...items])];
const adminGroup = k => (ADMIN_GROUPS.find(([, t]) => t.some(([x]) => x === k)) || ADMIN_GROUPS[0])[1];
// Pages with their own module (owner.js, protect.js) draw themselves under the same tabs.
const adminTabs = current => `<div class="chips admintabs">${adminGroup(current).map(([k, t]) => `<a href="#/${k}"><button type="button" class="${k === current ? 'on' : ''}">${t}</button></a>`).join('')}</div>`;
for (const [k] of ADMIN_TABS.filter(([k]) => !['admin-system', 'admin-analytics', 'admin-trust', 'admin-data', 'admin-comms', 'admin-email', 'admin-brokerage', 'admin-upgrades', 'admin-admins', 'admin-keys', 'admin-sections'].includes(k))) routes[k] = view => (ME?.role === 'admin' ? adminPage(view, k) : routes.dashboard(view, new URLSearchParams()));

lazyRoutes(() => import('./pages/strategies.js'), 'registerStrategies', { accounts, accountOptions, acctLabel, $, $$, esc, money, cls, date, api, form, act, render, drawChart, onLeave, me: () => ME }, ["strategies", "strategy"]);
lazyRoutes(() => import('./pages/sp500.js'), 'registerSp500', { accounts, accountOptions, acctLabel, $, $$, esc, money, cls, api, form, act, render, drawChart, me: () => ME }, ["sp500"]);
lazyRoutes(() => import('./pages/pairs.js'), 'registerPairs', { accounts, accountOptions, acctLabel, $, $$, esc, money, cls, api, form, act, render, drawChart, me: () => ME, secureConfirm, onLeave, related: (items, here) => relatedHtml(items, here || '') }, ["pairs", "statarb", "livepairs"]);
lazyRoutes(() => import('./pages/signals.js'), 'registerSignals', { accounts, accountOptions, acctLabel, $, $$, esc, money, date, api, form, act, render, me: () => ME }, ["signals"]);
// Page code loads when a page is first opened (one small file per area), not with the app: the
// app itself downloads much less, and nobody downloads pages they cannot open (owner pages, the
// business books). Each area's file is cached by the browser after the first time.
// The page to open after signing in: only these two, so a link can't choose another.
const NEXT_OK = /^#\/(assist|open-account|brokers)(\?[\w=&-]{0,80})?$/, SHARED_OK = /^#\/chart\?script=[\w-]{22}$/, nextOk = h => NEXT_OK.test(h) || SHARED_OK.test(h); // C-10: a shared indicator opens after signing in
function keepNext() { if (nextOk(location.hash)) sessionStorage.setItem('qp_next_page', location.hash); }
function lazyRoutes(load, fn, helpers, keys) {
  let loading = null; const own = {};
  const ensure = () => (loading ||= load().then(m => {
    m[fn](own, helpers);
    // Only this area's pages are swapped in (a page another area took over stays with it).
    for (const k of keys) if (routes[k]?.lazyOf === fn) routes[k] = own[k];
  }).catch(e => { loading = null; throw e; }));
  // The module's own page is called (not routes[k]): a wrapper added later around routes[k] (Settings, Android)
  // holds this function, and calling routes[k] from here would call that wrapper again.
  for (const k of keys) routes[k] = Object.assign(async (view, q) => { await ensure(); return own[k](view, q); }, { lazyOf: fn });
}
// Trading pages (pages/trading.js, 120 KB) load the first time one opens (APP-01). Home asks it whether
// Alpaca is connected through alpacaReady below, which loads it and gives it the same helpers first.
const TRADING_KIT = { paid: () => isPaid(ME), safeUrl, evidenceHtml, reviewOrder, pnlTotals, accountBoxes, preBuyCard, secureConfirm, accounts, $, $$, esc, money, pct, num, cls, date, api, form, act, drawChart, approvalsBanner, statementRow, wireStatement, prefs: () => PREFS.portfolio, sinceLastLook, sinceStat, onLeave, render, updateBadge, me: () => ME, refreshMe, state, watchPositions, followOrder: followSent };
lazyRoutes(() => import('./creators.js'), 'registerCreators', TRADING_KIT, ['creators']); // GROW-08
lazyRoutes(() => import('./assist.js'), 'registerAssist', TRADING_KIT, ['assist']); // ASSIST-01
lazyRoutes(() => import('./pages/trading.js'), 'registerTrading', TRADING_KIT, ["account", "open-account", "portfolio", "trade", "orders", "positions", "markets", "options", "optionschain", "calendar"]);
lazyRoutes(() => import('./pages/watchlists.js'), 'registerWatchlists', TRADING_KIT, ["watchlists"]); // A-08
async function alpacaReady(view) { const m = await import('./pages/trading.js'); m.registerTrading({}, TRADING_KIT); return m.alpacaReady(view); }
// Trade, Positions and Orders follow the account chosen in the side panel: the full screens for an
// Alpaca account, simple pages (pages/simple.js) for practice money and the other brokerages.
for (const k of ['trade', 'positions', 'orders']) {
  const full = routes[k];
  routes[k] = async (view, q) => {
    await accounts(); const bar = import('./pages/brokerbar.js'), all = k !== 'trade' && (q.get('broker') === 'all' || (k === 'positions' && !q.has('broker') && (ACCTS?.list || []).filter(a => a.connected && a.id !== 'paper').length > 1 && await (await import('./pages/posgroup.js')).startsWithAll(shared))); // BROK-01: the broker picker, and all brokers in one list
    if (all) await (await bar)[k === 'orders' ? 'allOrders' : 'allPositions'](view, q, shared);
    else await (/^alpaca/.test(state.account) ? full(view, q) : (await import('./pages/simple.js'))[k](view, q, { ...shared, ticketHtml, wireQuickTicket }));
    await (await bar).brokerBar(view, k, shared, all).catch(() => {});
  };
}
// The tabs on top of every Marketplace page.
const marketTabs = on => hubTabs(on); // the Marketplace tabs are a merged page's tabs (HUBS.marketplace)
// The line under every AI answer: how sure it is, what it was built on, and that it promises nothing
// (src/ai/ai-evidence.js, registry A-19).
const evidenceHtml = ev => (ev ? `<p class="mu small-print evidence">${esc(ev.confidenceText)}${ev.basis?.length ? ` Based on: ${esc(ev.basis.join(', '))}.` : ''} ${esc(ev.notAdvice)}</p>` : '');
const shared = { reviewOrder, quickOrder, setTheme: t => setTheme(t), pnlTotals, evidenceHtml, adminUnlocked, safeUrl, preBuyCard, upgrade: feature => showUpgrade(feature), related: (items, here) => relatedHtml(items, here || ''), extras: () => EXTRAS, setExtras: on => { EXTRAS = on; render.navKey = null; }, marketTabs, $, $$, esc, money, pct, num, cls, date, api, form, act, drawChart, onLeave, render, refreshMe, accounts, accountOptions, acctLabel, state, adminTabs, adminPage, secureConfirm, me: () => ME, paid: () => isPaid(ME), showRecoveryCodes, watchPositions };
// APP-01: pages moved out of this file, loaded the first time they open. KIT is what they use from here;
// ME, CFG and the theme change while the app runs, so they are read through functions.
const KIT = { routes, shared, me: () => ME, cfg: () => CFG, setCfg: v => (CFG = v), theme: () => theme, $, $$, EVENT_LABELS, LANGS, PREFS, R, RICH_STATES, accountOptions, accounts, act, adminGroup, api, chartSeen, cls, currentLang, date, drawChart, esc, form, helpOn, isPaid, money, money0, num, pct, preBuyCard, refreshMe, render, reviewAndSchedule, secureConfirm, setCalm, setLang, setTheme, showRecoveryCodes, state, subscribed, toastsOn, unlockLabel, whenHtml, wireWhen };
lazyRoutes(() => import('./pages/taxes.js'), 'registerTaxes', KIT, ["tax"]);
lazyRoutes(() => import('./pages/labs.js'), 'registerLabs', KIT, ["backtest", "bots", "quantconnect"]);
lazyRoutes(() => import('./pages/schedule.js'), 'registerSchedule', KIT, ["schedule", "hotline", "text", "android", "referrals"]);
lazyRoutes(() => import('./pages/billing.js'), 'registerBilling', KIT, ["funding", "billing"]);
lazyRoutes(() => import('./pages/settings.js'), 'registerSettings', KIT, ["settings"]);
// The owner's main admin tabs (pages/admin-main.js).
async function adminPage(view, tab) { const m = await import('./pages/admin-main.js'); m.setup(KIT); return m.adminPage(view, tab); }
lazyRoutes(() => import('./pages/workspace.js'), 'registerWorkspace', shared, ["workspace"]);
lazyRoutes(() => import('./pages/studio.js'), 'registerStudio', shared, ["ai", "agents", "code"]);
lazyRoutes(() => import('./pages/aichat.js'), 'registerAiChat', shared, ["admin-aichat"]);
lazyRoutes(() => import('./pages/tradetools.js'), 'registerTradeTools', shared, ["tradetools"]);
lazyRoutes(() => import('./pages/build.js'), 'registerBuild', shared, ["scanner", "portfolios", "fleet", "marketplace", "aimarket", "sharedstrategies", "sharedportfolios", "signalchannels"]);
lazyRoutes(() => import('./pages/analytics.js'), 'registerAnalytics', shared, ["insights", "risk", "values", "halal", "institutions", "spend", "news"]);
lazyRoutes(() => import('./chart.js'), 'registerChart', shared, ["chart"]);
lazyRoutes(() => import('./pages/optionslab.js'), 'registerOptionsLab', shared, ["optionslab"]);
lazyRoutes(() => import('./pages/optionsdesk.js'), 'registerOptionsDesk', shared, ["options"]);
lazyRoutes(() => import('./pages/aitools.js'), 'registerAiTools', shared, ["aitools"]);
registerProtect(routes, shared);
lazyRoutes(() => import('./pages/owner.js'), 'registerOwner', shared, ["admin-upgrades", "admin-prices", "admin-business", "admin-alpaca", "admin-money", "admin-phone", "admin-phoneaccts", "admin-ai", "admin-readme", "admin-admins", "admin-keys", "admin-security"]);
lazyRoutes(() => import('./pages/alts.js'), 'registerAlts', shared, ["private"]);
lazyRoutes(() => import('./pages/money.js'), 'registerMoney', shared, ["money"]);
lazyRoutes(() => import('./pages/brokers.js'), 'registerBrokers', shared, ["brokers"]); // BROK-01
lazyRoutes(() => import('./pages/allbrokers.js'), 'registerAllBrokers', shared, ["allbrokers", "brightcash"]); // BTOOL-01
lazyRoutes(() => import('./pages/rules.js'), 'registerRules', shared, ["rules"]);
lazyRoutes(() => import('./pages/trust-admin.js'), 'registerTrustAdmin', shared, ["admin-trust"]);
lazyRoutes(() => import('./pages/luach.js'), 'registerLuach', shared, ["luach"]);
registerAddons(routes, shared);
lazyRoutes(() => import('./pages/instruments.js'), 'registerInstruments', shared, ["invest"]);
registerStart(routes, shared);
lazyRoutes(() => import('./pages/analytics-admin.js'), 'registerAnalyticsAdmin', shared, ["admin-analytics"]);
lazyRoutes(() => import('./pages/giving-admin.js'), 'registerGivingAdmin', shared, ['admin-giving']); // Daffy (src/wealth/daffy.js)
lazyRoutes(() => import('./pages/brokerage-admin.js'), 'registerBrokerageAdmin', shared, ['admin-brokerage']); // ACCT-01
lazyRoutes(() => import('./pages/admin-ops.js'), 'registerAdminOps', shared, ["admin-data", "admin-comms", "admin-email", "admin-strategies", "admin-seo", "admin-agents", "admin-hosting", "admin-database"]);
lazyRoutes(() => import('./pages/sections.js'), 'registerSections', { ...shared, redrawMenu: () => { render.navKey = null; render({ quiet: true }); } }, ['admin-sections']); // SECT-01
watchLinks(hrefOff, () => !!ME?.hide?.length);
// Search lists every tab of a merged page too, under its new address and "Group › Entry".
initSearch({ ...shared, hrefOff, uid: () => ME?.id, settings: () => [...new Set([...SET_SECTIONS.flatMap(x => x[2]), 'When the app opens'])].filter(n => n !== 'Settings in their own pages').map(n => ({ name: n, url: MOVED[n] ? `#/${MOVED[n][0]}` : `#/settings?find=${encodeURIComponent(n)}`, where: MOVED[n]?.[1] || 'Settings' })) }, [['Main', [...CORE, ['extras', 'My tools'], ['speedlab', 'Speed lab']]], ...NAV.flatMap(([g, items]) => [[g, items.filter(([k]) => !HUBS[k])],
  ...items.filter(([k]) => HUBS[k]).map(([k, t]) => [`${g} › ${t}`, HUBS[k][1].map(([x, xt]) => [hubHref(k, x).slice(2), x === k ? t : xt])])])]);
// My tools: the optional features that have a page.
routes.extras = async (view, q) => (await import('./pages/extras.js')).page(view, q, shared);
// Home: the My day card, when switched on.
{ const home = routes.dashboard; routes.dashboard = async (view, q) => { await home(view, q); if (EXTRAS.myday && view.isConnected) (await import('./pages/extras.js')).myDayCard(shared, view).catch(() => {}); }; }
// Home: the AI's read of why the P/L moved today (on unless the owner switched it off).
{ const home = routes.dashboard; routes.dashboard = async (view, q) => { await home(view, q); if (pageOff('ai')) $('[data-slot=pnlwhy]', view)?.remove(); else if (view.isConnected) (await import('./pages/pnlwhy.js')).pnlWhyCard(shared, view).catch(() => {}); }; }
// Home on the paper account: "Share my paper results" (GROW-06), a picture and a link marked paper, percentages unless the member chooses dollars.
{ const home = routes.dashboard; routes.dashboard = async (view, q) => { await home(view, q); if (!view.isConnected || state.account !== 'paper' || view.querySelector('.sharebtn')) return;
  const h1 = view.querySelector('h1'); if (!h1) return; const m = await import('./sharecard.js'); const row = document.createElement('div'); row.className = 'sharerow'; row.append(m.shareButton(shared, 'Share my paper results', { kind: 'paper' })); h1.after(row); }; }
// Settings in sections: optional features first, then how it looks, trading and taxes, sign-in
// and security, connections, your data. Each card keeps its form and its buttons; only its place changes.
const SET_SECTIONS = [
  ['look', 'Display and language', ['Settings in their own pages', 'Theme', 'Text size, spacing and contrast', 'Help for beginners', 'Page guides', 'News pop-ups', 'Portfolio numbers', 'Chart colors', 'Calm mode', 'Language', 'The same on all your devices']],
  ['trade', 'Trading and taxes', ['Order entry', 'Taxes', 'Add-ons']],
  ['signin', 'Sign-in and security', ['Password', 'Add a password', 'Two-factor authentication', 'Passkeys', 'Phone for SMS & hotline']],
  ['history', 'Sessions and security log', ['Active sessions', 'Security log']],
  ['links', 'Connections', ['Your brokerage', 'QuantConnect']],
  ['data', 'Your data', ['Your data']],
];
// Settings that belong to one area live in that area, behind a gear in the page header; the
// Settings page lists where they went. The gear opens the very same cards, so they work the same.
const GEAR = {
  dashboard: ['Portfolio numbers', 'News pop-ups', 'Calm mode'], portfolio: ['Portfolio numbers', 'News pop-ups', 'Calm mode'],
  chart: ['Chart colors'], tax: ['Taxes'], taxpilot: ['Taxes'], quantconnect: ['QuantConnect'], brokers: ['Your brokerage'], accounts: ['Your brokerage'],
  money: ['Add-ons'], private: ['Add-ons'], brief: ['Add-ons'], text: ['Phone for SMS & hotline'], hotline: ['Phone for SMS & hotline', 'Add-ons'], news: ['News pop-ups'],
};
const MOVED = { 'Portfolio numbers': ['dashboard', 'Home'], 'Chart colors': ['chart', 'Chart'], 'Taxes': ['tax', 'Taxes'], 'QuantConnect': ['developers/quantconnect', 'Cloud algorithms'], 'Your brokerage': ['accounts/brokers', 'Choose your brokerage'], 'News pop-ups': ['research/news', 'News & sentiment'] };
const GEAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';
function addGear(view, route) {
  const want = GEAR[route]; if (!want || $('.pgear', view)) return;
  const h1 = $('.pagehead h1', view) || $('h1', view); if (!h1) return;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'ghost pgear'; b.title = 'Settings for this page'; b.setAttribute('aria-label', 'Settings for this page'); b.innerHTML = GEAR_SVG;
  h1.append(b);
  b.onclick = async () => {
    const old = $('#gearDlg'); if (old) old.remove();
    const dlg = document.createElement('dialog'); dlg.id = 'gearDlg'; dlg.className = 'geardlg';
    dlg.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Settings for this page</h2><button type="button" class="ghost small" data-x aria-label="Close">✕</button></div><div class="gearbody"><p class="mu">Loading…</p></div><p class="mu small-print"><a href="#/settings">All settings →</a></p>`;
    document.body.append(dlg); dlg.showModal();
    dlg.querySelector('[data-x]').onclick = () => dlg.close();
    dlg.addEventListener('close', () => dlg.remove());
    dlg.querySelector('a').onclick = () => dlg.close();
    // The settings page draws into a box that is not shown; the cards this page needs move into the dialog.
    const box = document.createElement('div'); box.dataset.gear = '1'; box.hidden = true; document.body.append(box);
    try {
      await routes.settings(box, new URLSearchParams());
      const cards = $$('.card', box).filter(c => want.includes((c.querySelector('h2')?.textContent || '').trim()));
      const body = dlg.querySelector('.gearbody'); body.innerHTML = '';
      for (const c of cards) body.append(c);
      if (!cards.length) body.innerHTML = '<p class="mu">Nothing to set here yet.</p>';
    } catch (e) { dlg.querySelector('.gearbody').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
    box.remove();
  };
}

{ const base = routes.settings; routes.settings = async (view, q) => {
  await base(view, q);
  if (!view.isConnected || $('.set-sec', view)) return;
  // Drawn for a page's gear: the cards are taken from here as they are.
  if (view.dataset?.gear) return;
  // Settings that moved to their own page: a short list of where they are now.
  const movedCards = $$('.card', view).filter(c => MOVED[(c.querySelector('h2')?.textContent || '').trim()]);
  if (movedCards.length) {
    const note = document.createElement('div'); note.className = 'card';
    note.innerHTML = `<h2>Settings in their own pages</h2><p class="mu" style="margin-top:0">These are set where you use them: open the page and tap the gear next to its title.</p><ul class="plain movedlist">${movedCards.filter(c => !hrefOff(MOVED[c.querySelector('h2').textContent.trim()][0])).map(c => { const t = c.querySelector('h2').textContent.trim(), [k, n] = MOVED[t]; return `<li><a href="#/${k}">${esc(t)}</a> <span class="mu">on ${esc(n)}</span></li>`; }).join('')}</ul>`;
    movedCards.forEach(c => c.remove());
    (movedCards[0]?.parentElement || view).prepend(note);
    view.prepend(note);
  }
  // U-09: the whole app's text size, spacing, contrast and motion, next to the theme.
  if (!$('#displayCard', view)) { const dc = DP.displayCard({ esc, onChange: v => api('/prefs/display', { method: 'PUT', body: { value: v } }).catch(() => {}) }), th = $('#themeCard', view); th ? th.after(dc) : view.prepend(dc); dc.insertAdjacentHTML('afterend', '<div class="card" id="orderCard"><h2>Order entry</h2><p class="mu" style="margin-top:0">One-tap orders on practice money, the notices you see before an order, and your saved orders.</p><button type="button" class="small ghost">Order settings</button></div>'); $('#orderCard button', view).onclick = () => OK.settings(api); if (!$('#syncCard', view)) dc.after(SYNC.syncCard({ esc, api, act })); }
  const cards = $$('.card', view).filter(c => !c.classList.contains('pguide') && (c.parentElement === view || (c.parentElement.classList.contains('grid') && c.parentElement.parentElement === view)));
  const title = c => (c.querySelector('h2')?.textContent || '').trim();
  const secs = [['extras', 'Optional features', []], ...SET_SECTIONS.map(([id, t, names]) => [id, t, cards.filter(c => names.includes(title(c)))])];
  const placed = new Set(secs.flatMap(x => x[2])), rest = cards.filter(c => !placed.has(c));
  if (rest.length) secs.push(['more', 'More', rest]);
  const frag = document.createDocumentFragment(), nav = document.createElement('nav');
  nav.className = 'chips set-nav'; nav.setAttribute('aria-label', 'Sections');
  nav.innerHTML = secs.filter(x => x[0] === 'extras' || x[2].length).map(([id, t]) => `<button type="button" data-sec="set-${id}">${t}</button>`).join('');
  frag.append(nav);
  for (const [id, t, list] of secs) {
    if (id !== 'extras' && !list.length) continue;
    const sec = document.createElement('section'); sec.className = 'set-sec'; sec.id = 'set-' + id;
    sec.innerHTML = `<h2 class="set-h">${t}</h2><div class="${id === 'extras' ? 'set-extras' : id === 'history' ? 'set-stack' : list.length > 1 ? 'grid masonry' : 'set-one'}"></div>`;
    for (const c of list) sec.lastElementChild.append(c);
    frag.append(sec);
  }
  $$(':scope > .grid', view).forEach(g => { if (!g.children.length) g.remove(); });
  view.append(frag);
  $$('[data-sec]', nav).forEach(b => (b.onclick = () => $('#' + b.dataset.sec, view)?.scrollIntoView({ behavior: 'smooth', block: 'start' })));
  await (await import('./pages/extras.js')).settingsCard(shared, $('#set-extras .set-extras', view)).catch(e => console.warn('extras', e));
}; }
// Search → a setting (#/settings?find=Theme): the card scrolls into view and is marked for a moment.
function findSetting(view, name) {
  if (!name) return;
  const c = $$('.card', view).find(x => (x.querySelector('h2')?.textContent || '').trim() === name); if (!c) return;
  c.classList.add('foundcard'); c.tabIndex = -1; c.scrollIntoView({ block: 'start' }); c.focus({ preventScroll: true }); setTimeout(() => c.classList.remove('foundcard'), 2500);
}
startBell(shared);
FX.watchAlerts(api, { enabled: () => !!ME && !PREFETCH });
if (!PREFETCH) HK.startHotkeys(shared); // trading hotkeys, off until turned on (#/active)
// SMS and voice drawer (only for users who were given a number): the server is asked once per sign-in and
// nothing is downloaded unless it says yes. Signing out removes the drawer and this browser's copy of the texts.
const commsBoot = () => {
  if (!ME || commsFor === ME.id) return;
  commsFor = ME.id;
  fetch('/api/comms/status', { headers: { 'X-Requested-With': 'qp' } }).then(r => (r.ok ? r.json() : null))
    .then(st => st?.enabled && import('./pages/comms.js').then(m => m.startComms({ userId: ME.id, status: st }))).catch(() => {});
};
addEventListener('hashchange', commsBoot); setTimeout(commsBoot, 2500);
lazyRoutes(() => import('./pages/wealth.js'), 'registerWealth', shared, ["wealth"]);
lazyRoutes(() => import('./pages/tools.js'), 'registerTools', shared, ["alpaca-tools", "alpaca-dev"]);
lazyRoutes(() => import('./pages/riskpages.js'), 'registerRiskPages', shared, ["riskview", "research", "tokenized", "protection"]);
lazyRoutes(() => import('./pages/retirement.js'), 'registerRetirement', shared, ["retirement"]);
lazyRoutes(() => import('./pages/playbooks.js'), 'registerPlaybooks', shared, ["playbooks", "playbook", "developers"]);
lazyRoutes(() => import('./pages/breakout.js'), 'registerBreakout', shared, ["breakout"]);
lazyRoutes(() => import('./pages/levorb.js'), 'registerLevorb', shared, ["levorb"]);
lazyRoutes(() => import('./pages/inbox.js'), 'registerInbox', { $, $$, esc, api }, ["inbox"]);
// Settings → Developer API: personal API keys (the same card as the Developer API page).
{ const base = routes.settings; routes.settings = async (view, q) => {
  await base(view, q);
  const el = document.createElement('div'); el.className = 'card'; el.id = 'devKeys'; view.append(el);
  const m = await import('./pages/playbooks.js'); m.registerPlaybooks({}, shared);
  await m.keysCard(el).catch(e => { el.innerHTML = `<p class="err">${esc(e.message)}</p>`; });
}; }
// This device: push notifications in Settings and the install guide on the Apps page (pages/push.js, APP-02).
{ const base = routes.settings; routes.settings = async (view, q) => {
  await base(view, q);
  const el = document.createElement('div'); el.className = 'card'; el.id = 'pushCard'; view.append(el);
  (await import('./pages/push.js')).notificationsCard(el, shared).catch(e => { el.innerHTML = `<p class="err">${esc(e.message)}</p>`; });
}; }
{ const base = routes.android; routes.android = async (view, q) => {
  await base(view, q);
  const el = document.createElement('div'); el.className = 'card'; el.id = 'installGuide'; view.append(el);
  (await import('./pages/push.js')).installGuide(el, shared);
}; }
// Which emails to get (MAIL-01, pages/mailchoices.js).
{ const base = routes.settings; routes.settings = async (view, q) => {
  await base(view, q);
  const el = document.createElement('div'); el.className = 'card'; el.id = 'mailChoices'; view.append(el);
  (await import('./pages/mailchoices.js')).mailChoices(el, shared).catch(e => { el.innerHTML = `<p class="err">${esc(e.message)}</p>`; });
}; }
// Offline: say so once, and that watchlists show what was saved on the last visit (public/sw.js).
{ const note = () => { let n = document.getElementById('offlineNote'); if (navigator.onLine) { n?.remove(); return; }
    if (!n) { n = document.createElement('div'); n.id = 'offlineNote'; n.className = 'banner'; n.setAttribute('role', 'status'); n.textContent = "You're offline. Watchlists, boards and charts show what was saved on your last visit, with its time. Trading and changes need a connection."; document.body.prepend(n); } };
  addEventListener('offline', note); addEventListener('online', note); }
lazyRoutes(() => import('./pages/insiders.js'), 'registerInsiders', shared, ["insiders"]);
lazyRoutes(() => import('./pages/categories.js'), 'registerCategories', shared, ["categories"]);
lazyRoutes(() => import('./pages/earn.js'), 'registerEarn', shared, ["earn"]);
lazyRoutes(() => import('./pages/combined.js'), 'registerCombined', shared, ["accounts"]);
lazyRoutes(() => import('./pages/business.js'), 'registerBusiness', shared, ["currencies", "business", "invoices", "books", "bank", "inventory", "payroll", "bizreports", "bizbooks", "bizbank", "bizinvest", "bizpending"]);
lazyRoutes(() => import('./pages/social.js'), 'registerSocial', shared, ["traders", "robo"]);
lazyRoutes(() => import('./pages/sponsored.js'), 'registerSponsored', shared, ["admin-sponsored"]);
lazyRoutes(() => import('./pages/aitrade.js'), 'registerAiTrade', shared, ["agenthub", "aibots", "aisignals", "intel"]);
lazyRoutes(() => import('./pages/invest.js'), 'registerInvest', shared, ["analyze", "lowcost", "earnings", "leaders", "short", "margin", "aifunds"]);
lazyRoutes(() => import('./pages/stock.js'), 'registerStock', shared, ["compare", "valuescan", "rates"]);
lazyRoutes(() => import('./pages/aimanager.js'), 'registerAimanager', shared, ['aimanager']); // AIM-01
lazyRoutes(() => import('./pages/highdiv.js'), 'registerHighdiv', shared, ["highdiv"]);
lazyRoutes(() => import('./pages/divscan.js'), 'registerDivscan', shared, ["divscan"]);
lazyRoutes(() => import('./pages/divreceived.js'), 'registerDivreceived', shared, ["divreceived"]);
lazyRoutes(() => import('./pages/regime.js'), 'registerRegime', shared, ["regime"]);
lazyRoutes(() => import('./pages/momentum.js'), 'registerMomentum', shared, ["momentum"]);
lazyRoutes(() => import('./pages/congress.js'), 'registerCongress', shared, ["congress"]);
lazyRoutes(() => import('./pages/daytrader.js'), 'registerDayTrader', KIT, ["daytrader"]);
lazyRoutes(() => import('./pages/levtrio.js'), 'registerLevTrio', KIT, ["levtrio"]);
lazyRoutes(() => import('./pages/marketreplay.js'), 'registerMarketReplay', shared, ['marketreplay']); // REPLAY-01
lazyRoutes(() => import('./pages/debitcard.js'), 'registerDebitCard', shared, ['debitcard']); // CARD-01
lazyRoutes(() => import('./pages/ofilab.js'), 'registerOfiLab', shared, ["ofi"]);
lazyRoutes(() => import('./pages/speedlab.js'), 'registerSpeedLab', shared, ['speedlab']); // HOME-02F
lazyRoutes(() => import('./pages/growth.js'), 'registerGrowth', shared, ["diversify", "newspicks", "intraday", "dividends", "passive", "active"]);

// Settings: open on the page used last, or always on Home.
{ const base = routes.settings; routes.settings = async (view, q) => {
  await base(view, q);
  const el = document.createElement('div'); el.className = 'card'; el.id = 'openOn';
  el.innerHTML = `<h2>When the app opens</h2><label class="chk"><input type="checkbox" ${localStorage.getItem('qp_home_first') === '1' ? '' : 'checked'}> Open the page I used last</label><p class="mu">On this device, for 12 hours. Otherwise it opens on Home.</p>`;
  el.querySelector('input').onchange = e => { try { e.target.checked ? localStorage.removeItem('qp_home_first') : localStorage.setItem('qp_home_first', '1'); } catch {} };
  ($('.set-sec .set-one, .set-sec .grid', view) || view).append(el);
  findSetting(view, q?.get('find'));
}; }
// Static files are cached for instant repeat visits (sw.js); pages and data always come fresh.
if (!PREFETCH && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});
// The hidden copy opens with the app; a few seconds later it starts loading every section.
if (!PREFETCH) { SYNC.start({ api, signedIn: () => !!ME && !ME.confirmEmail, forget: forgetTopic }); wireQuickAdd(shared); }
if (!PREFETCH) { pfFrameEarly(); setTimeout(() => prefetchAll(), 3000); }

(async () => {
  // Remember an invite code from a referral link (/app?ref=CODE) for sign-up.
  const ref = new URLSearchParams(location.search).get('ref');
  if (ref && /^[a-z0-9]{6,12}$/.test(ref)) { try { localStorage.setItem('qp_ref', ref); } catch {} }
  // Back from linking a broker (SNAP-01): the Brokerages page finishes it.
  if (location.search.includes('snap=')) await import('./pages/snap.js').then(m => m.takeReturn()).catch(() => {});
  // Language: chosen in Settings → Language.
  await startI18n().catch(e => console.warn('i18n', e));
  // Signed in: the language saved to the account wins over this device's choice (it is saved there whenever it changes).
  if (localStorage.getItem('qp_me')) fetch('/api/prefs/lang', { headers: { 'X-Requested-With': 'qp' } }).then(r => (r.ok ? r.json() : null)).then(r => { const v = r?.value; if (v && v !== currentLang() && LANGS[v]) setLangHere(v).then(() => render()); }).catch(() => {});
  // A new device starts with the display choices saved to the account; a choice made on this device wins.
  if (localStorage.getItem('qp_me') && !DP.hasOwn()) fetch('/api/prefs/display', { headers: { 'X-Requested-With': 'qp' } }).then(r => (r.ok ? r.json() : null)).then(r => { if (r?.value && !DP.hasOwn()) DP.set(r.value); }).catch(() => {});
  let me = null;
  const known = (() => { try { return JSON.parse(localStorage.getItem('qp_me') || 'null'); } catch { return null; } })();
  const getMe = () => fetch('/api/auth/me', { headers: { 'X-Requested-With': 'qp' } }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const knownId = known && (known.email || known.phone);
  // On a sign-in page nothing remembered is drawn before the server says who is signed in.
  if (knownId && !AUTH_PAGES.has(location.hash.slice(2).split('?')[0])) {
    // Signed in last time: the page draws at once from what this browser remembers, while the
    // server confirms the sign-in (signed out elsewhere: back to the sign-in page).
    ME = known; keepLoad(knownId); render();
    getMe().then(fresh => {
      if (!fresh) return; // server still waking up: the next request retries
      if (!fresh.user) { keepClear(); ME = null; if (fresh.mfaPending) location.hash = '#/mfa'; render(); return; }
      try { localStorage.setItem('qp_me', JSON.stringify(fresh.user)); } catch {}
      // Never redrawn under a user who already started typing or clicking (a message just sent would vanish).
      if (JSON.stringify(fresh.user) !== JSON.stringify(known)) { ME = fresh.user; if (!userBusySince(render.startedAt)) render({ quiet: true }); }
    });
  } else {
    // A server that is waking up (free hosting sleeps) answers late or with an error: keep trying
    // for a while instead of sending a signed-in user back to the sign-in page.
    for (let i = 0; i < 8 && !me; i++) {
      me = await getMe();
      if (!me) { $('#view').innerHTML = '<div class="card auth"><p class="mu">Connecting to Brightolio…</p></div>'; await new Promise(r => setTimeout(r, 1500 * (i + 1))); }
    }
    me ||= {};
    ME = me.user;
    if (!ME && knownId) keepClear();
    try { if (ME) localStorage.setItem('qp_me', JSON.stringify(ME)); } catch {}
    if (!ME && me.mfaPending) location.hash = '#/mfa';
    render();
  }
  // Redraw the simulator chart only when the width really changes (not on scrollbar or zoom
  // noise), and only if that page is still showing when the debounce fires.
  let lastW = innerWidth;
  window.addEventListener('resize', () => {
    clearTimeout(window.__rt);
    const hash = location.hash;
    window.__rt = setTimeout(() => { if (Math.abs(innerWidth - lastW) > 40 && location.hash === hash && /^#\/(dashboard)?$/.test(hash)) { lastW = innerWidth; dispatchEvent(new Event('qp:homeresize')); } }, 300); // Home redraws its chart, not the page
  });
})();
