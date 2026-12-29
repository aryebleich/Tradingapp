import { fontPx } from '../display.js';
import { unlockLabel } from '../paid-controls.js';
import { freshBadge } from '../fresh.js';
import * as TM from '../treemap.js';
import { openHelper, clearDetails } from '../alpaca-open.js';
import { contactAlpacaButton, ALP_MARK, connectPanel, wireConnect, connectBanner } from '../alpaca-ui.js';
// Alpaca trading pages: brokerage account & KYC, portfolio, trade ticket, orders, positions,
// markets & news, option chains, watchlists, calendar & corporate actions.
import { canvasNote } from '../i18n.js';
import * as OD from './orderdesk.js';
import { riskSlot, liveChecks } from '../riskpreview.js';
import { stageButton, stageSlot, wireStage } from './staging.js';
import { templateRow, outcomeLine } from './brackets.js';
import * as OK from '../orderkit.js';
import { trailStop } from '../order-core.js';
import * as FX from '../fx.js';
import * as LD from './ladder.js';
import * as TP from './tape.js';
import { hintHtml as hotkeyHint } from './hotkeys.js';
import { tradingSession } from '../market-calendar.js';
import { whenHtml, wireWhen, reviewAndSchedule, closeLater, scheduledFor, scheduledCells, wireScheduled, SCHEDULED_NOTE } from './when.js';
import { profileCard } from './profile.js';
import * as LP from '../live-prices.js';
let H; // helpers from app.js

export function registerTrading(routes, helpers) {
  H = helpers;
  // The options desk (pages/optionsdesk.js) takes the Options page; this chain with its multi-leg
  // order builder stays as the spread builder.
  Object.assign(routes, { account, 'open-account': openAccount, portfolio, trade, orders, positions, markets, options, optionschain: options, watchlists, calendar });
}

// ---------- shared helpers ----------
const A = (path, opts) => H.api('/alpaca' + path, opts);
const fmt = (x, d = 2) => (x == null || !isFinite(x) ? '-' : (+x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
const fmtInt = x => (x == null || !isFinite(x) ? '-' : Math.round(+x).toLocaleString('en-US'));
const usd = x => (x == null || !isFinite(x) ? '-' : H.money(x));
const isCrypto = s => s.includes('/');
const isOption = s => /^[A-Z]{1,6}\d{6}[CP]\d{8}$/.test(s);
const safeUrl = u => (/^https?:\/\//i.test(u || '') ? u : '#');
const ago = t => { const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : new Date(t).toLocaleDateString(); };
const SK = '<span class="fx-sk"></span>'; // a shimmering placeholder while a number loads
const OPEN_STATUSES = ['new', 'accepted', 'pending_new', 'partially_filled', 'held', 'accepted_for_bidding', 'pending_replace', 'calculated'];

// Live quotes over the tab's one shared stream (public/live-prices.js); let go when the page changes.
// onState(true|false): connected or not (the live dot on the ticker tape).
function live(symbols, onUpdate, onState = () => {}) {
  const sub = LP.hub.subscribe(symbols, onUpdate, onState);
  H.onLeave(sub.stop);
  return sub;
}
// A list of rows: only the ones on screen (and a screen above and below) stay live.
const liveRows = (rows, symOf, sub) => { if (rows.length) H.onLeave(LP.followVisible(rows, symOf, sub)); };
// Re-run a drawing function when the window width changes, for as long as the page is open.
function onResize(fn) {
  let t, w = innerWidth;
  const h = () => { clearTimeout(t); t = setTimeout(() => { if (Math.abs(innerWidth - w) > 20) { w = innerWidth; fn(); } }, 200); };
  addEventListener('resize', h); H.onLeave(() => { removeEventListener('resize', h); clearTimeout(t); });
}
function every(ms, fn) { const t = setInterval(() => { if (!document.hidden) fn(); }, ms); H.onLeave(() => clearInterval(t)); }
// Green when the price rose, red when it fell, nothing when it did not change (public/fx.js).
const flash = (el, next, prev) => FX.flash(el, next, prev);

// Shown instead of an Alpaca trading page when no Alpaca account is connected.
async function needConnection(view, title) {
  const s = await A('/status');
  if (s.active && !(s.active.type === 'broker' && s.broker.account?.status !== 'ACTIVE')) return s;
  const pending = s.broker.account && s.broker.account.status !== 'ACTIVE';
  // Practice money and the other brokerages trade from the order ticket on Home.
  view.innerHTML = `<h1>${title}</h1><div class="card"><h2>${pending ? 'Your account is being reviewed' : 'This page works with an Alpaca account'}</h2>
    <p class="mu">${pending ? `Application status: <b>${H.esc(s.broker.account.status)}</b>. Trading opens once it is ACTIVE.` : 'The full trading screen (charts, every order type, options) runs on Alpaca accounts for now. With practice money or any other brokerage you connected (Schwab, tastytrade, Tradier, TradeStation), trade from the order ticket on Home.'}</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><a href="#/dashboard"><button type="button">Trade from Home</button></a><a href="${pending ? '#/account' : '#/brokers'}"><button type="button" class="ghost">${pending ? 'Check status' : 'Choose your brokerage'}</button></a>${pending ? contactAlpacaButton() : ''}</div></div>`;
  return null;
}

// Modal confirm with HTML body; resolves true/false.
// look: what order-core.js found worth a second look; its serious lines ask for a tick first.
function confirmBox(title, html, okText = 'Confirm', danger = false, look = []) {
  if (look.length) return OK.ask({ title, html: html + OK.lookHtml(look, { ticks: true }), ok: okText, danger }).then(Boolean);
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.innerHTML = `<h2>${H.esc(title)}</h2><div>${html}</div><div class="row" style="justify-content:flex-end;margin-top:14px"><button class="ghost" value="no">Cancel</button><button class="${danger ? 'danger' : ''}${/^place/i.test(okText) ? ' fx-beam fx-big fx-on' : ''}" value="yes">${H.esc(okText)}</button></div>`;
    document.body.append(d);
    d.querySelectorAll('button').forEach(b => (b.onclick = () => d.close(b.value)));
    d.onclose = () => { resolve(d.returnValue === 'yes'); d.remove(); };
    d.showModal();
  });
}
// Small form dialog; resolves with the field values or null.
function formBox(title, fieldsHtml, okText = 'Save') {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.innerHTML = `<form method="dialog"><h2>${H.esc(title)}</h2>${fieldsHtml}<div class="row" style="justify-content:flex-end;margin-top:14px"><button class="ghost" value="no" formnovalidate>Cancel</button><button value="yes">${H.esc(okText)}</button></div></form>`;
    document.body.append(d);
    d.onclose = () => { resolve(d.returnValue === 'yes' ? H.form(d) : null); d.remove(); };
    d.showModal();
  });
}

// Candlestick chart with volume and a hover read-out.
function drawCandles(canvas, bars, tipEl) {
  const dpr = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const g = canvas.getContext('2d'); g.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement), C = k => css.getPropertyValue(k).trim();
  if (!bars.length) { g.fillStyle = C('--mu'); canvasNote(g, 'No price data for this range.'); return; }
  const volH = h * 0.18, ph = h - volH - 16, padR = 56;
  let lo = Math.min(...bars.map(b => b.l)), hi = Math.max(...bars.map(b => b.h)); if (hi === lo) { hi += 1; lo -= 1; }
  const vmax = Math.max(...bars.map(b => b.v || 0)) || 1, cw = (w - padR) / bars.length;
  const X = i => i * cw + cw / 2, Y = v => 6 + (1 - (v - lo) / (hi - lo)) * (ph - 12);
  g.font = `${fontPx(11)}px system-ui`; g.fillStyle = C('--mu'); g.strokeStyle = C('--bd'); g.lineWidth = 1;
  for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, y = Y(v); g.beginPath(); g.moveTo(0, y); g.lineTo(w - padR, y); g.stroke(); g.fillText(fmt(v, v < 10 ? 3 : 2), w - padR + 4, y + 4); }
  bars.forEach((b, i) => {
    const up = b.c >= b.o, col = up ? C('--gr') : C('--rd'), x = X(i), bw = Math.max(1, cw * 0.7);
    g.strokeStyle = col; g.fillStyle = col;
    g.beginPath(); g.moveTo(x, Y(b.h)); g.lineTo(x, Y(b.l)); g.stroke();
    const y1 = Y(Math.max(b.o, b.c)), y2 = Y(Math.min(b.o, b.c));
    g.fillRect(x - bw / 2, y1, bw, Math.max(1, y2 - y1));
    g.globalAlpha = 0.35; g.fillRect(x - bw / 2, h - (b.v || 0) / vmax * volH, bw, (b.v || 0) / vmax * volH); g.globalAlpha = 1;
  });
  if (tipEl) canvas.onmousemove = e => {
    const r = canvas.getBoundingClientRect(), i = Math.floor((e.clientX - r.left) / cw), b = bars[i];
    if (!b) { tipEl.hidden = true; return; }
    tipEl.hidden = false; tipEl.style.left = Math.min(e.clientX - r.left + 12, w - 190) + 'px'; tipEl.style.top = '8px';
    tipEl.innerHTML = `${new Date(b.t).toLocaleString()}<br>O ${fmt(b.o)} H ${fmt(b.h)} L ${fmt(b.l)} C <b>${fmt(b.c)}</b><br>Vol ${fmt(b.v, 0)}`;
  };
  if (tipEl) canvas.onmouseleave = () => (tipEl.hidden = true);
}

// 1D looks back 5 days and keeps only the latest session, so weekends and holidays still show a chart.
const RANGES = { '1D': ['5Min', 5], '5D': ['15Min', 7], '1M': ['1Hour', 31], '6M': ['1Day', 183], '1Y': ['1Day', 366], '5Y': ['1Week', 1830] };

// =====================================================================
// Brokerage account: connection, onboarding (KYC), configuration, banking
// =====================================================================
const STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
const COUNTRIES = [['USA', 'United States'], ['CAN', 'Canada'], ['GBR', 'United Kingdom'], ['ISR', 'Israel'], ['MEX', 'Mexico'], ['IND', 'India'], ['DEU', 'Germany'], ['FRA', 'France'], ['AUS', 'Australia'], ['BRA', 'Brazil']];

async function account(view, q) {
  // Back from Alpaca to the account-opening assistant (ACCT-03).
  try { if (sessionStorage.getItem('oas')) { sessionStorage.removeItem('oas'); if (q.get('connected')) return location.replace('#/open-account' + (H.me()?.role === 'admin' ? '?assistant=1' : '')); } } catch { /* no storage */ }
  const s = await A('/status');
  const me = H.me();
  const banner = connectBanner(q, { connected: s.oauth.connected });
  const conn = s.active, assist = me?.role === 'admin' || (H.cfg?.() || await H.api('/config').catch(() => null))?.openAssistant;
  const label = { broker: 'Brokerage account opened here', oauth: 'Alpaca account', keys: 'Alpaca API keys' };
  const mine = !!s.broker.account, apply = s.broker.enabled && !mine;
  view.innerHTML = `<div class="pagehead"><div><h1>Alpaca account</h1><p class="mu">Link your Alpaca account to trade with your own money or on Alpaca's paper account.</p></div></div>${banner}
  <div class="acct-flow">
  ${mine ? '<div id="brokerBox"></div>' : ''}
  ${connectPanel(s.oauth, { date: H.date })}
  ${conn && (conn.type !== 'oauth' || s.available.length > 1) ? `<div class="card acct-line"><div><span class="mu">Orders go to</span> <b>${label[conn.type]}</b> <span class="pill ${conn.live ? 'warn' : ''}">${conn.live ? 'LIVE MONEY' : conn.type === 'broker' ? 'Sandbox' : 'Paper'}</span></div>
    ${s.available.length > 1 ? `<div class="chips" id="connPick" role="group" aria-label="Send orders to">${s.available.map(t => `<button type="button" data-t="${t}" class="${conn?.type === t ? 'on' : ''}" aria-pressed="${conn?.type === t}">${label[t]}</button>`).join('')}</div>` : ''}</div>` : ''}
  ${mine || s.oauth.connected ? '' : '<div class="card acct-line"><div><b>No Alpaca account yet?</b><br><span class="mu">Open one at Alpaca Securities LLC, member FINRA/SIPC. No commission on US stocks and ETFs.</span></div><a href="#/open-account"><button type="button" class="ghost">Open an account</button></a></div>'}
  ${apply ? '<details class="card acct-more" id="applyBox"><summary>Apply inside Brightolio</summary><div id="brokerBox"></div></details>' : ''}
  <details class="card acct-more" id="keysBox"><summary>Connect with API keys${s.keys.connected ? ` <span class="pill">Saved · ${s.keys.live ? 'live' : 'paper'}</span>` : ''}</summary>
    <form id="keysForm"><p class="mu">${s.keys.connected ? 'Enter new keys to replace the saved ones.' : 'For advanced users: make keys in the Alpaca dashboard. They are stored encrypted.'}</p>
      <div class="row"><label>API key ID<input name="keyId" autocomplete="off" required></label><label>Secret key<input name="secret" type="password" autocomplete="off" required></label></div>
      <label class="check"><input type="checkbox" name="live"> These are live (real money) keys</label>
      <button>Save keys</button><div class="err"></div></form></details>
  <div id="configBox"></div>
  ${assist ? '<a class="card acct-line" href="#/assist"><div><b>Brightolio Assist</b><br><span class="mu">Guided help with bank links, transfers, tax forms, statements and settings.</span></div><button type="button" class="ghost" tabindex="-1">Open</button></a>' : ''}
  <div class="acct-foot"><p class="mu">Questions about your Alpaca account (approval, transfers, statements) go to Alpaca. Use another broker? <a href="#/brokers">See the other brokerages</a>.</p>${contactAlpacaButton()}</div></div>`;
  H.$$('#connPick button', view).forEach(b => (b.onclick = async () => { await A('/connection', { body: { type: b.dataset.t } }); H.updateBadge(true); H.render(); }));
  wireConnect(view, H);
  H.act(H.$('#keysForm button', view), async () => { const r = await A('/keys', { body: H.form(H.$('#keysForm', view)) }); H.updateBadge(true); H.render.soon(900); return 'Connected. Equity ' + usd(r.equity); });

  const box = H.$('#brokerBox', view);
  if (mine) await renderBrokerAccount(box); else if (apply) renderOnboarding(box, me);
  if (conn && !(conn.type === 'broker' && s.broker.account?.status !== 'ACTIVE')) renderConfig(H.$('#configBox', view));
}

// ---------- account opening (Broker API, POST /v1/accounts via our server) ----------
// Five steps in the order Alpaca's KYC needs them. Nothing here talks to Alpaca directly: the
// browser sends the form to /api/alpaca/broker/accounts and the server signs the request.
const DOC_KINDS = [['passport', 'Passport'], ['drivers_license', "Driver's license"], ['national_id_card', 'National ID card'], ['state_id', 'State ID']];
const MAX_DOC = 5 * 1024 * 1024;
const FUNDING = [['employment_income', 'Employment income'], ['investments', 'Investments'], ['inheritance', 'Inheritance'], ['business_income', 'Business income'], ['savings', 'Savings'], ['family', 'Family']];
const DISCLOSURES = [
  ['isControlPerson', 'Are you a 10% shareholder, director or officer of a public company? (control person)'],
  ['isAffiliated', 'Are you affiliated with a stock exchange or FINRA?'],
  ['isPoliticallyExposed', 'Are you a senior political figure (politically exposed person)?'],
  ['familyExposed', 'Is an immediate family member a senior political figure?'],
];
// Like H.form, but radio groups give the checked value.
const collect = el => Object.fromEntries(H.$$('[name]', el).filter(i => i.type !== 'radio' || i.checked).filter(i => i.type !== 'file').map(i => [i.name, i.type === 'checkbox' ? i.checked : i.value]));
const readFile = file => new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => fail(new Error('Could not read ' + file.name)); r.readAsDataURL(file); });
async function pickDocs(input, kind, list) {
  for (const f of input.files) {
    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(f.type)) throw new Error(`${f.name}: use a JPG, PNG or PDF`);
    if (f.size > MAX_DOC) throw new Error(`${f.name} is larger than 5 MB`);
    if (list.length >= 4) throw new Error('Upload at most 4 documents');
    list.push({ subType: kind, mimeType: f.type, content: await readFile(f), name: f.name, size: f.size });
  }
  input.value = '';
}
const docList = list => list.map((d, i) => `<div class="doc"><span>${H.esc(DOC_KINDS.find(k => k[0] === d.subType)?.[1] || d.subType)}: ${H.esc(d.name)} <span class="mu">(${Math.ceil(d.size / 1024)} KB)</span></span><button type="button" class="small ghost" data-rm="${i}">Remove</button></div>`).join('');

const collectTest = ({ docKind, documents, ssn, ...rest }) => rest;
// test (ACCT-01), { data, send }: made-up details and no file upload.
function renderOnboarding(box, me, test = null) {
  const data = { email: me.email, citizenship: 'USA', countryOfBirth: 'USA', taxResidence: 'USA', fundingSource: 'employment_income', employmentStatus: 'EMPLOYED', docKind: 'passport', documents: [] };
  for (const [k] of DISCLOSURES) data[k] = 'no';
  if (test) Object.assign(data, test.data);
  let step = 0;
  const STEPS = ['Contact', 'Identity', 'Disclosures', 'Agreements', 'Documents'];
  const sel = (name, opts) => `<select name="${name}">${opts.map(([v, t]) => `<option value="${v}" ${data[name] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const val = k => H.esc(data[k] ?? '');
  const yes = k => (data[k] ? 'checked' : '');
  const yn = (k, q) => `<div class="yn"><span>${q}</span><span class="seg" role="radiogroup"><label><input type="radio" name="${k}" value="no" ${data[k] !== 'yes' ? 'checked' : ''}> No</label><label><input type="radio" name="${k}" value="yes" ${data[k] === 'yes' ? 'checked' : ''}> Yes</label></span></div>`;
  const pages = [
    () => `<div class="row"><label>Email<input name="email" type="email" value="${val('email')}" required autocomplete="email"></label><label>Mobile phone<input name="phone" type="tel" value="${val('phone')}" required placeholder="+17185551234" autocomplete="tel"></label></div>
      <div class="row"><label style="flex:3">Street address<input name="street" value="${val('street')}" required autocomplete="address-line1"></label><label>Apt / unit<input name="unit" value="${val('unit')}" autocomplete="address-line2"></label></div>
      <div class="row"><label>City<input name="city" value="${val('city')}" required autocomplete="address-level2"></label><label>State${sel('state', STATES.map(x => [x, x]))}</label><label>ZIP code<input name="postalCode" value="${val('postalCode')}" required inputmode="numeric" pattern="\\d{5}(-\\d{4})?" autocomplete="postal-code"></label></div>`,
    () => `<div class="row"><label>First name<input name="givenName" value="${val('givenName')}" required autocomplete="given-name"></label><label>Middle name<input name="middleName" value="${val('middleName')}" autocomplete="additional-name"></label><label>Last name<input name="familyName" value="${val('familyName')}" required autocomplete="family-name"></label></div>
      <div class="row"><label>Date of birth<input name="dateOfBirth" type="date" value="${val('dateOfBirth')}" required autocomplete="bday"></label>
      <label>Social Security number<input name="ssn" value="${val('ssn')}" required inputmode="numeric" autocomplete="off" placeholder="123-45-6789" pattern="\\d{3}-?\\d{2}-?\\d{4}"></label></div>
      <div class="row"><label>Country of citizenship${sel('citizenship', COUNTRIES)}</label><label>Country of birth${sel('countryOfBirth', COUNTRIES)}</label><label>Tax residence${sel('taxResidence', COUNTRIES)}</label></div>
      <label>Main source of funds${sel('fundingSource', FUNDING)}</label>
      <p class="mu" style="font-size:var(--t-sm)">Required by law to verify your identity (KYC). Your SSN goes to Alpaca over an encrypted connection and is not stored by Brightolio.</p>`,
    () => `<fieldset><legend>Disclosures</legend>${DISCLOSURES.map(([k, q]) => yn(k, q)).join('')}</fieldset>
      <details><summary>Employment (optional)</summary><div class="row"><label>Employment${sel('employmentStatus', [['EMPLOYED', 'Employed'], ['UNEMPLOYED', 'Unemployed'], ['STUDENT', 'Student'], ['RETIRED', 'Retired']])}</label>
      <label>Employer<input name="employerName" value="${val('employerName')}"></label><label>Position<input name="employmentPosition" value="${val('employmentPosition')}"></label></div></details>`,
    () => `<fieldset><legend>Account features</legend>
        <label class="check"><input type="checkbox" name="margin" ${yes('margin')}> Apply for a margin account (Margin Agreement)</label>
        <label class="check"><input type="checkbox" name="options" ${yes('options')}> Enable options trading (Options Agreement)</label>
        <label class="check"><input type="checkbox" name="crypto" ${yes('crypto')}> Enable crypto trading (Crypto Agreement)</label></fieldset>
      <fieldset><legend>Agreements</legend>
        <p style="font-size:var(--t-base)">Read the <a href="https://alpaca.markets/disclosures" target="_blank" rel="noopener">Alpaca Customer Agreement and disclosures</a>${data.margin ? ', the Margin Agreement' : ''}${data.options ? ', the Options Agreement' : ''}${data.crypto ? ', the Crypto Agreement' : ''}.</p>
        <label class="check"><input type="checkbox" name="agreeCustomer" ${yes('agreeCustomer')} required> I have read and agree to the Alpaca agreements above and the Brightolio Terms. I certify the information I provided is true.</label>
        <p class="mu" style="font-size:var(--t-xs)">Your agreement is recorded with the time you submit and your IP address, as Alpaca requires.</p></fieldset>`,
    () => `${test ? '<p class="mu">Customers can add a photo of their ID here. The test sends no file.</p><div id="docs"></div>' : `<p class="mu">Optional: adding a photo of your ID now can speed up approval. You can also upload later if Alpaca asks for it.</p>
      <div class="row"><label>Document${sel('docKind', DOC_KINDS)}</label><label>File (JPG, PNG or PDF, up to 5 MB)<input type="file" id="docFile" accept="image/jpeg,image/png,application/pdf" multiple></label></div>
      <div id="docs">${docList(data.documents)}</div>`}
      <h3>Review</h3><div class="kv">
        <span>Name</span><span>${val('givenName')} ${val('familyName')}</span><span>Date of birth</span><span>${val('dateOfBirth')}</span>
        <span>SSN</span><span>•••-••-${H.esc(String(data.ssn || '').replace(/\D/g, '').slice(-4))}</span><span>Address</span><span>${val('street')}, ${val('city')} ${val('state')} ${val('postalCode')}</span>
        <span>Email / phone</span><span>${val('email')} · ${val('phone')}</span>
        <span>Disclosures</span><span>${DISCLOSURES.filter(([k]) => data[k] === 'yes').length ? DISCLOSURES.filter(([k]) => data[k] === 'yes').length + ' answered yes' : 'None apply'}</span>
        <span>Agreements</span><span>Customer${data.margin ? ', Margin' : ''}${data.options ? ', Options' : ''}${data.crypto ? ', Crypto' : ''}</span></div>`,
  ];
  const last = STEPS.length - 1;
  const draw = () => {
    box.innerHTML = `<form class="card" id="onb" novalidate><h2>Open a brokerage account</h2>
      <p class="mu">Takes about 3 minutes. Accounts are held by Alpaca Securities LLC, member FINRA/SIPC.</p>
      <div class="steps">${STEPS.map((t, i) => `<div class="${i < step ? 'done' : i === step ? 'cur' : ''}">${t}</div>`).join('')}</div>
      <p class="mu stepof">Step ${step + 1} of ${STEPS.length}: <b>${STEPS[step]}</b></p>
      ${pages[step]()}
      <div class="row" style="justify-content:space-between;margin-top:10px">${step ? '<button type="button" class="ghost" id="back">Back</button>' : '<span></span>'}<button id="next">${step === last ? 'Submit application' : 'Continue'}</button></div><div class="err" id="onbErr"></div></form>`;
    const f = H.$('#onb', box);
    const save = () => Object.assign(data, collect(f));
    if (H.$('#back', box)) H.$('#back', box).onclick = () => { save(); step--; draw(); };
    H.$$('input[name=options],input[name=margin],input[name=crypto]', f).forEach(i => (i.onchange = () => { save(); draw(); }));
    const file = H.$('#docFile', f);
    if (file) file.onchange = async () => {
      const err = H.$('#onbErr', box); err.textContent = '';
      try { save(); await pickDocs(file, data.docKind, data.documents); } catch (e) { err.textContent = e.message; }
      draw();
    };
    H.$$('[data-rm]', f).forEach(b => (b.onclick = () => { save(); data.documents.splice(+b.dataset.rm, 1); draw(); }));
    H.act(H.$('#next', box), async () => {
      const bad = [...f.querySelectorAll('input:not([type=file]),select')].find(i => !i.checkValidity());
      if (bad) { bad.focus(); throw new Error(`Check "${bad.closest('label')?.textContent.trim().split('\n')[0] || bad.name}"`); }
      save();
      if (step < last) { step++; draw(); return; }
      if (test) return test.send(collectTest(data));
      if (!(await confirmBox('Submit application?', '<p>Your information will be sent to Alpaca for identity verification.</p>', 'Submit'))) return;
      const { docKind, documents, ...body } = data;
      await A('/broker/accounts', { body: { ...body, documents: documents.map(({ subType, mimeType, content }) => ({ subType, mimeType, content })) } });
      H.updateBadge(true); H.render();
    }, H.$('#onbErr', box));
  };
  draw();
}

// Status dashboard: where the application stands, what to do next, and its history. Changes
// arrive live from /broker/events/stream (relayed from Alpaca's event feed); a slow poll is the backup.
const KYC_TRACK = [['SUBMITTED', 'Submitted'], ['REVIEW', 'Under review'], ['APPROVED', 'Approved'], ['ACTIVE', 'Active']];
const trackPos = s => (s === 'ACTIVE' ? 3 : s === 'APPROVED' ? 2 : ['APPROVAL_PENDING', 'REAPPROVAL_PENDING', 'ACTION_REQUIRED', 'RESUBMITTED', 'AML_REVIEW', 'KYC_SUBMITTED'].includes(s) ? 1 : 0);
async function renderBrokerAccount(box) {
  const a = await A('/broker/account');
  const info = a.info, pos = trackPos(a.status), final = ['ACTIVE', 'REJECTED', 'ACCOUNT_CLOSED', 'DISABLED'].includes(a.status);
  const bad = info.tone === 'bad';
  box.innerHTML = `<div class="card kycstat ${info.tone}" id="kycStatus"><div class="row" style="justify-content:space-between;align-items:flex-start">
      <div><div class="mu" style="font-size:var(--t-sm)">Brokerage account ${H.esc(a.accountNumber || '')}</div><h2 style="margin:4px 0">${H.esc(info.title)}</h2></div>
      <span class="pill ${info.tone === 'ok' ? '' : 'warn'}">${H.esc(a.status)}</span></div>
    <p>${H.esc(info.detail)}${a.kyc?.summary && bad ? ' Result: ' + H.esc(a.kyc.summary) + '.' : ''}${info.action === 'support' ? ' <a href="/contact">Contact support</a>.' : ''}</p>
    <div class="steps">${KYC_TRACK.map(([, t], i) => `<div class="${bad ? '' : pos > i || a.status === 'ACTIVE' ? 'done' : pos === i ? 'cur' : ''}">${t}</div>`).join('')}</div>
    ${final ? '' : `<p class="mu live-note"><span class="dot ${a.live ? 'on' : ''}"></span> ${a.live ? 'Live: this page updates the moment Alpaca decides.' : 'This page checks for updates automatically.'}</p>`}
  </div>
  ${info.action === 'documents' ? `<form class="card" id="docForm"><h2>Upload documents</h2><p class="mu">A clear photo or scan of a government ID. JPG, PNG or PDF, up to 5 MB each.</p>
    <div class="row"><label>Document<select name="docKind">${DOC_KINDS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label><label>File<input type="file" id="docFile" accept="image/jpeg,image/png,application/pdf" multiple></label></div>
    <div id="docs"></div><button>Upload</button><div class="err"></div></form>` : ''}
  <div class="grid">
    <div class="card"><h2>Account details</h2><div class="kv"><span>Name</span><span>${H.esc(a.name || '')}</span><span>Account number</span><span>${H.esc(a.accountNumber || '-')}</span><span>Crypto</span><span>${H.esc(a.cryptoStatus || 'not enabled')}</span><span>Enabled assets</span><span>${H.esc((a.enabledAssets || []).join(', '))}</span><span>Agreements</span><span>${H.esc((a.agreements || []).map(x => x.replace('_agreement', '')).join(', '))}</span><span>Opened</span><span>${H.date(a.createdAt)}</span></div>
      <details style="margin-top:10px"><summary>Update contact details</summary><form id="contactForm">
      <div class="row"><label>Email<input name="email" value="${H.esc(a.contact?.email_address || '')}"></label><label>Phone<input name="phone" value="${H.esc(a.contact?.phone_number || '')}"></label></div>
      <div class="row"><label style="flex:3">Street<input name="street" value="${H.esc(a.contact?.street_address?.[0] || '')}"></label><label>Unit<input name="unit" value="${H.esc(a.contact?.unit || '')}"></label></div>
      <div class="row"><label>City<input name="city" value="${H.esc(a.contact?.city || '')}"></label><label>State<input name="state" value="${H.esc(a.contact?.state || '')}"></label><label>ZIP<input name="postalCode" value="${H.esc(a.contact?.postal_code || '')}"></label></div>
      <button>Save changes</button><div class="err"></div></form></details></div>
    <div class="card"><h2>Application history</h2><ol class="timeline">${(a.history || []).slice().reverse().map(e => `<li><b>${H.esc(e.status_to)}</b>${e.reason ? ` <span class="mu">${H.esc(e.reason)}</span>` : ''}<div class="mu">${new Date(e.at).toLocaleString()} · ${e.source === 'sse' ? 'Alpaca event' : e.source === 'created' ? 'Application sent' : 'Status check'}</div></li>`).join('') || '<li class="mu">No updates yet</li>'}</ol></div>
  </div>
  ${a.status === 'ACTIVE' ? '<div class="grid"><div class="card" id="achBox"></div><div class="card" id="trBox"></div></div>' : ''}`;
  H.act(H.$('#contactForm button', box), async () => { await A('/broker/account', { body: H.form(H.$('#contactForm', box)), method: 'PATCH' }); return 'Saved'; });
  const df = H.$('#docForm', box);
  if (df) {
    const docs = [], file = H.$('#docFile', df), list = H.$('#docs', df);
    const redraw = () => { list.innerHTML = docList(docs); H.$$('[data-rm]', list).forEach(b => (b.onclick = () => { docs.splice(+b.dataset.rm, 1); redraw(); })); };
    file.onchange = async () => { const err = H.$('.err', df); err.textContent = ''; try { await pickDocs(file, df.docKind.value, docs); } catch (e) { err.textContent = e.message; } redraw(); };
    H.act(H.$('button:not([data-rm])', df), async () => {
      if (!docs.length) throw new Error('Choose a file to upload');
      await A('/broker/documents', { body: { documents: docs.map(({ subType, mimeType, content }) => ({ subType, mimeType, content })) } });
      H.render();
    });
  }
  if (!final) {
    // Live updates; the stream closes when the user leaves the page.
    let es = null;
    try {
      es = new EventSource('/api/alpaca/broker/events/stream');
      const refresh = () => { es.close(); H.updateBadge(true); H.render(); };
      es.addEventListener('status', refresh);
      // A change between loading this page and the stream connecting would otherwise be missed.
      es.addEventListener('hello', e => { try { if (JSON.parse(e.data).status !== a.status) refresh(); } catch {} });
    } catch {}
    const t = setInterval(() => { if (!document.hidden) H.render(); }, a.live ? 60000 : 15000);
    H.onLeave(() => { clearInterval(t); es?.close(); });
  }
  if (a.status === 'ACTIVE') await renderBanking(H.$('#achBox', box), H.$('#trBox', box));
}

// ALP-SIGNUP: the account is opened on Alpaca's own site, then linked back with Connect (no
// application data passes through Brightolio).
const ALPACA_SIGNUP = 'https://app.alpaca.markets/signup';
function alpacaSteps(view, { me, s, preview = false, assistant = false }) {
  const linked = s?.oauth?.connected;
  const back = me ? connectBanner(new URLSearchParams(), { connected: linked }) : '';
  const login = `<section class="card"><h2>Create your Brightolio login</h2><form class="auth" id="oaReg" style="max-width:none">
        <label>Email<input name="email" type="email" autocomplete="username" required></label>
        <label>Password (10+ chars, upper, lower, digit)<input name="password" type="password" autocomplete="new-password" required></label>
        <label><input type="checkbox" name="agree" style="width:auto"> I agree to the <a href="/terms" target="_blank">Terms</a> and <a href="/privacy" target="_blank">Privacy Policy</a> and have read the <a href="/risk" target="_blank">Risk Disclosure</a></label>
        <button>Create my Brightolio login</button><div class="err"></div>
        <p class="mu">Already have a login? <a href="#/login">Sign in</a>, then come back to this page.</p></form></section>`;
  view.innerHTML = `${preview ? '<p class="banner">Preview: this is the page a new customer sees. Nothing is created here.</p>' : ''}${back}
    <div class="pagehead"><div><h1>Open a brokerage account</h1><p class="mu">US stocks and ETFs with no commission, at Alpaca Securities LLC (member FINRA/SIPC), Brightolio's broker partner. Two steps: open the account at Alpaca, then link it here.</p></div></div>
    <ol class="acct-flow oa-steps">
      <li><section class="card" id="alpOpen">${assistant ? `<h2>Open your brokerage account with Alpaca</h2><p class="mu">About 5 minutes, and Brightolio's assistant helps the whole way. Create your login first; it starts right after.</p>` : ''}</section></li>
      <li>${me ? connectPanel(s?.oauth, { date: H.date, title: 'Link it to Brightolio' }) : login}</li></ol>
    <div class="acct-foot"><p class="mu">Questions about your Alpaca account (approval, transfers, statements) go to Alpaca.</p>${contactAlpacaButton()}</div>`;
  if (!assistant) (linked ? clearDetails() : Promise.resolve()).then(() => openHelper(H.$('#alpOpen', view), H, { url: ALPACA_SIGNUP, email: me?.email, button: `<button type="button" class="alpbtn">${ALP_MARK}<span>Open an account at Alpaca</span></button>`, next: () => H.$('.oa-steps > li:last-child', view).scrollIntoView({ block: 'start', behavior: 'smooth' }) }));
  if (H.$('#oaReg button', view)) H.act(H.$('#oaReg button', view), async () => {
    if (preview) return 'Preview only: no login was created.';
    const f = H.form(H.$('#oaReg', view));
    if (!f.agree) throw new Error('Please accept the Terms to continue');
    let ref = null; try { ref = localStorage.getItem('qp_ref'); } catch {}
    await H.api('/auth/register', { body: { ...f, ref } });
    await H.refreshMe(); H.render();
  });
  wireConnect(view, H);
}

// The application form for the test page (public/pages/brokerage-admin.js).
async function testApplication(view) { (await import('./brokerage-admin.js')).testForm(view, H, (box, test) => renderOnboarding(box, H.me(), test)); }

// Public page for new customers: create the Brightolio login (if needed), then the application.
async function openAccount(view, q) {
  const me = H.me();
  if (me?.role === 'admin' && q?.get('test')) return testApplication(view);
  if (me?.role === 'admin' && q?.get('preview')) return alpacaSteps(view, { me: null, s: null, preview: true });
  const cfg = H.cfg?.() || await H.api('/config').catch(() => null);
  if (me && (cfg?.openAssistant || (me.role === 'admin' && q?.get('assistant')))) {
    const s = await A('/status');
    if (!s.broker.account) return (await import('../open-assistant.js')).openAssistant(view, H, { url: ALPACA_SIGNUP, status: s });
  }
  if (cfg?.alpacaSignup !== false) {
    const s = me ? await A('/status').catch(() => null) : null;
    // A member whose application went through Brightolio's own form keeps seeing it here.
    if (!s?.broker?.account) return alpacaSteps(view, { me, s, assistant: !me && !!cfg?.openAssistant });
  }
  if (!me) {
    view.innerHTML = `<div class="hero"><h1>Open a brokerage account</h1><p class="mu">Commission-free US stocks and ETFs, plus options and crypto, at Alpaca Securities LLC (member FINRA/SIPC). Apply in about 3 minutes, all from Brightolio.</p></div>
      <form class="card auth" id="oaReg"><h2>1. Create your Brightolio login</h2>
      <label>Email<input name="email" type="email" autocomplete="username" required></label>
      <label>Password (10+ chars, upper, lower, digit)<input name="password" type="password" autocomplete="new-password" required></label>
      <label><input type="checkbox" name="agree" style="width:auto"> I agree to the <a href="/terms" target="_blank">Terms</a> and <a href="/privacy" target="_blank">Privacy Policy</a> and have read the <a href="/risk" target="_blank">Risk Disclosure</a>.</label>
      <button>Continue to application</button><div class="err"></div>
      <p class="mu">Already have a login? <a href="#/login">Sign in</a>, then open Account → Alpaca account.</p></form>`;
    H.act(H.$('#oaReg button', view), async () => {
      const f = H.form(H.$('#oaReg', view));
      if (!f.agree) throw new Error('Please accept the Terms to continue');
      let ref = null; try { ref = localStorage.getItem('qp_ref'); } catch {}
      await H.api('/auth/register', { body: { ...f, ref } });
      await H.refreshMe(); H.render(); // signed in now; the page draws again on the application
    });
    return;
  }
  const s = await A('/status');
  if (!s.broker.enabled) { view.innerHTML = '<h1>Open a brokerage account</h1><div class="card"><p>Opening a new brokerage account here is not available yet. You can still <a href="#/account">connect an existing Alpaca account</a>.</p></div>'; return; }
  view.innerHTML = '<h1>Open a brokerage account</h1><div id="brokerBox"></div>';
  const box = H.$('#brokerBox', view);
  if (s.broker.account) await renderBrokerAccount(box); else renderOnboarding(box, me);
}

// Plaid Link in the browser (ACH-02): loaded only when the member clicks.
async function plaidLink(token) {
  if (!window.Plaid) await new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js'; sc.onload = ok; sc.onerror = () => no(new Error('Could not load Plaid')); document.head.append(sc); });
  return new Promise((ok, no) => window.Plaid.create({
    token, onSuccess: (pt, meta) => ok({ publicToken: pt, accountId: meta?.accounts?.[0]?.id || meta?.account_id }),
    onExit: err => (err ? no(new Error(err.display_message || err.error_message || 'Linking stopped')) : ok(null)),
  }).open());
}
const TR_STATUS = { QUEUED: 'Queued', PENDING: 'Pending', APPROVAL_PENDING: 'Waiting for approval', SENT_TO_CLEARING: 'Sent to the bank', APPROVED: 'Approved', COMPLETE: 'Complete', REJECTED: 'Rejected', CANCELED: 'Canceled', RETURNED: 'Returned by the bank' };
async function renderBanking(achBox, trBox) {
  const [rels, trs, st] = await Promise.all([A('/broker/ach'), A('/broker/transfers'), A('/status').catch(() => ({}))]);
  const plaidOn = !!st?.broker?.plaid, newKey = () => (crypto.randomUUID?.() || String(Date.now()) + Math.random().toString(36).slice(2)).slice(0, 36);
  let key = newKey(); // one per transfer: the same on a retry, a new one when the form changes
  achBox.innerHTML = `<h2>Bank accounts (ACH)</h2>
    ${rels.map(r => `<div class="row" style="justify-content:space-between"><span>${H.esc(r.nickname || r.bank_account_type)} ${H.esc(r.bank_account_number || '')} <span class="pill">${H.esc(r.status)}</span></span><button class="small ghost" data-del="${H.esc(r.id)}">Remove</button></div>`).join('') || '<p class="mu">No bank linked yet.</p>'}
    ${plaidOn ? `<p><button type="button" id="achPlaid">Link a bank with Plaid</button><span class="err"></span></p><p class="mu small-print" style="margin-top:0">Sign in to your bank in Plaid's window; Brightolio never sees your bank password. The name on the bank account must match your brokerage account.</p>` : ''}
    <details ${rels.length || plaidOn ? '' : 'open'}><summary>${plaidOn ? 'Or enter the bank numbers' : 'Link a bank account'}</summary><form id="achForm">
      <label>Account holder name<input name="ownerName" required autocomplete="name"></label>
      <div class="row"><label>Routing number<input name="routingNumber" required inputmode="numeric" pattern="\\d{9}"></label><label>Account number<input name="accountNumber" required inputmode="numeric"></label></div>
      <div class="row"><label>Type<select name="accountType"><option>CHECKING</option><option>SAVINGS</option></select></label><label>Nickname<input name="nickname" placeholder="My checking"></label></div>
      <button>Link bank</button><div class="err"></div><p class="mu" style="font-size:var(--t-xs)">Sandbox accepts test numbers, e.g. routing 121000358.</p></form></details>`;
  H.act(H.$('#achForm button', achBox), async () => { await A('/broker/ach', { body: H.form(H.$('#achForm', achBox)) }); H.render(); });
  if (H.$('#achPlaid', achBox)) H.act(H.$('#achPlaid', achBox), async () => {
    const { linkToken } = await A('/broker/ach/plaid-token', { body: {} }), pick = await plaidLink(linkToken);
    if (!pick) return '';
    await A('/broker/ach/plaid', { body: pick }); H.render(); return 'Linked';
  }, H.$('#achPlaid', achBox).nextElementSibling);
  H.$$('[data-del]', achBox).forEach(b => (b.onclick = async () => { if (await confirmBox('Remove bank account?', '<p>Pending transfers may be cancelled.</p>', 'Remove', true)) { await A('/broker/ach/' + b.dataset.del, { method: 'DELETE' }); H.render(); } }));
  const approved = rels.filter(r => r.status === 'APPROVED');
  trBox.innerHTML = `<h2>Transfers</h2>
    ${approved.length ? `<form id="trForm"><div class="row"><label>Direction<select name="direction"><option value="INCOMING">Deposit to brokerage</option><option value="OUTGOING">Withdraw to bank</option></select></label>
      <label>Bank<select name="relationshipId">${approved.map(r => `<option value="${H.esc(r.id)}">${H.esc(r.nickname || r.bank_account_type)} ${H.esc(r.bank_account_number || '')}</option>`).join('')}</select></label><label>Amount (USD)<input name="amount" type="number" min="1" max="50000" step="0.01" required></label></div>
      <button>Submit transfer</button><div class="err"></div></form>` : '<p class="mu">Link and approve a bank account first.</p>'}
    <div class="tablewrap"><table><tr><th>Date</th><th>Direction</th><th class="num">Amount</th><th>Status</th><th></th></tr>
    ${trs.map(t => `<tr><td>${H.date(t.created_at)}</td><td>${t.direction === 'INCOMING' ? 'Deposit' : 'Withdrawal'}</td><td class="num">${usd(+t.amount)}</td><td>${H.esc(TR_STATUS[t.status] || t.status)}${t.reason ? `<br><small class="mu">${H.esc(t.reason)}</small>` : ''}</td><td>${['QUEUED', 'PENDING', 'SENT_TO_CLEARING', 'APPROVAL_PENDING'].includes(t.status) ? `<button class="small ghost" data-cx="${H.esc(t.id)}">Cancel</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="mu">No transfers yet</td></tr>'}</table></div>`;
  H.$('#trForm', trBox)?.addEventListener('input', () => { key = newKey(); });
  if (H.$('#trForm', trBox)) H.act(H.$('#trForm button', trBox), async () => {
    const f = H.form(H.$('#trForm', trBox));
    if (!(await confirmBox('Confirm transfer', `<p>${f.direction === 'INCOMING' ? 'Deposit' : 'Withdraw'} <b>${usd(+f.amount)}</b>?</p>`))) return;
    await A('/broker/transfers', { body: { ...f, idempotencyKey: key } }); H.render();
  });
  H.$$('[data-cx]', trBox).forEach(b => (b.onclick = async () => { await A('/broker/transfers/' + b.dataset.cx, { method: 'DELETE' }); H.render(); }));
}

async function renderConfig(box) {
  const c = await A('/account/config').catch(() => null);
  if (!c) return;
  const opt = (name, vals) => `<select name="${name}">${vals.map(([v, t]) => `<option value="${v}" ${String(c[name]) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  box.innerHTML = `<form class="card" id="cfg"><h2>Account settings</h2>
    <div class="row"><label>Day-trade buying power check${opt('dtbp_check', [['entry', 'On entry'], ['exit', 'On exit'], ['both', 'Both']])}</label>
      <label>Max margin${opt('max_margin_multiplier', [['1', '1x (cash)'], ['2', '2x'], ['4', '4x']])}</label>
      <label>Trade confirmations${opt('trade_confirm_email', [['all', 'Email every fill'], ['none', 'None']])}</label>
      ${c.max_options_trading_level !== undefined ? `<label>Max options level${opt('max_options_trading_level', [['0', '0 (disabled)'], ['1', '1 (covered)'], ['2', '2 (long)'], ['3', '3 (spreads)']])}</label>` : ''}</div>
    <label class="check"><input type="checkbox" name="fractional_trading" ${c.fractional_trading ? 'checked' : ''}> Fractional shares</label>
    <label class="check"><input type="checkbox" name="no_shorting" ${c.no_shorting ? 'checked' : ''}> Disable short selling</label>
    <label class="check"><input type="checkbox" name="suspend_trade" ${c.suspend_trade ? 'checked' : ''}> Suspend all trading (kill switch)</label>
    <button>Save settings</button><div class="err"></div></form>`;
  H.act(H.$('#cfg button', box), async () => { await A('/account/config', { body: H.form(H.$('#cfg', box)), method: 'PATCH' }); return 'Saved'; });
}

// =====================================================================
// Portfolio: balances, margin, equity history, positions summary
// =====================================================================
// Home for an Alpaca account is the same page as for every account type (routes.dashboard in
// public/app.js). Before it loads, this shows the "connect Alpaca" notice when no account is ready
// (and returns null); #/portfolio stays as an old address of Home.
export const alpacaReady = view => needConnection(view, 'Portfolio');
async function portfolio() { location.replace('#/dashboard'); }

// =====================================================================
// Trade: search, live quote, candlestick chart, news, order ticket
// =====================================================================
async function trade(view, q) {
  const s = await needConnection(view, 'Trade');
  if (!s) return;
  const symbol = (q.get('symbol') || localStorage.getItem('qp_symbol') || 'AAPL').toUpperCase();
  try { localStorage.setItem('qp_symbol', symbol); } catch {}
  const range = q.get('range') || '6M';
  const kind = isOption(symbol) ? 'option' : isCrypto(symbol) ? 'crypto' : 'stock';
  view.innerHTML = `<h1>Trade</h1>
    ${FX.tapeHtml()}
    <form id="search" class="tsearch" role="search" autocomplete="off"><div class="tsbox"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/></svg>
      <input name="q" placeholder="Search a stock, ETF or coin" aria-label="Symbol or company" role="combobox" aria-expanded="false" aria-controls="symList" aria-autocomplete="list" spellcheck="false" dir="ltr" autocomplete="off">
      <button type="button" class="ghost tsclear" id="tsClear" aria-label="Clear" hidden>×</button><kbd class="tskey" aria-hidden="true">/</kbd>
      <button type="submit">Go</button></div><ul id="symList" class="tslist" role="listbox" hidden></ul></form>
  <div class="cols tradegrid">
      <div class="card" id="chartCard"><div class="quote"><h2 style="margin:0">${H.esc(symbol)}</h2><span class="px" id="px">-</span><span id="chg"></span><span class="mu" id="ba"></span><span class="mu" id="assetName"></span><span id="ovnHead"></span></div>
        ${kind === 'option' ? '' : `<div class="chips" id="ranges" style="margin:10px 0">${Object.keys(RANGES).map(r => `<button data-r="${r}" class="${r === range ? 'on' : ''}">${r}</button>`).join('')}</div>
        <div class="chartbox fx-loading"><canvas id="candles" style="height:340px"></canvas><div class="tip" id="tip" hidden></div></div>`}
      </div>
      <div class="card ticket" id="ticket"></div>
      ${kind === 'stock' ? '<div class="card" id="profileCard"></div>' : ''}
      <div class="card" id="ordersCard"><div class="row" style="justify-content:space-between"><h2>Open orders for ${H.esc(symbol)}</h2><a href="#/orders">All orders →</a></div><div id="symOrders" class="tablewrap"></div></div>
      ${OD.toolsCard(symbol)}
      ${kind === 'option' ? '' : '<div class="card news" id="newsCard"><h2>News</h2><div id="news"><p class="mu">Loading…</p></div></div>'}
      ${kind === 'option' ? '' : LD.ladderCard(symbol)}
      ${kind === 'option' ? '' : TP.tapeCard(symbol)}
  </div>
  <div class="actionbar" id="tradeBar" hidden><button type="button" id="toTicket">Trade ${H.esc(symbol)} ↓</button></div>`;

  // Symbol search: tickers and company names (stocks, ETFs, crypto), arrow keys and Enter, recent picks.
  const sf = H.$('#search', view), list = H.$('#symList', view), inp = sf.q;
  const RKEY = 'qp_recent_syms', recent = () => { try { return JSON.parse(localStorage.getItem(RKEY) || '[]'); } catch { return []; } };
  const remember = s => { try { localStorage.setItem(RKEY, JSON.stringify([s, ...recent().filter(x => x !== s)].slice(0, 6))); } catch {} };
  let items = [], sel = -1, tmr, seq = 0;
  const go = s => { s = String(s || '').trim().toUpperCase(); if (!s) return; remember(s); location.hash = '#/trade?symbol=' + encodeURIComponent(s); };
  const POPULAR = [['AAPL', 'Apple', 'Stock'], ['NVDA', 'NVIDIA', 'Stock'], ['MSFT', 'Microsoft', 'Stock'], ['TSLA', 'Tesla', 'Stock'], ['AMZN', 'Amazon', 'Stock'], ['SPY', 'S&P 500 ETF', 'ETF'], ['QQQ', 'Nasdaq-100 ETF', 'ETF'], ['BTC/USD', 'Bitcoin', 'Crypto']];
  const ETFS = /^(SPY|QQQ|VOO|VTI|IVV|DIA|IWM|VEA|VWO|BND|AGG|TLT|IEF|GLD|SLV|XL[A-Z]|ARK[A-Z]|SCHD|VIG|VYM|JEPI|SOXL|TQQQ|SQQQ|SMH|SOXX|VXUS|VNQ|HYG|LQD|EEM|EFA|SPLG|RSP)$/;
  const typeOf = r => r.kind === 'Crypto' || String(r.symbol).includes('/') ? 'Crypto' : ETFS.test(r.symbol) || /\bETF\b|Fund|Trust/i.test(r.name || '') ? 'ETF' : r.kind === 'Recent' ? 'Recent' : 'Stock';
  const hl = (text, q) => { const t = H.esc(text || ''); if (!q) return t; const i = String(text || '').toLowerCase().indexOf(q.toLowerCase()); return i < 0 ? t : H.esc(text.slice(0, i)) + '<mark>' + H.esc(text.slice(i, i + q.length)) + '</mark>' + H.esc(text.slice(i + q.length)); };
  const initials = r => H.esc(String(r.symbol).replace('/USD', '').slice(0, 2));
  const row = (r, i, q) => `<li role="option" id="ts${i}" data-i="${i}" class="${i === sel ? 'on' : ''}" aria-selected="${i === sel}"><i class="tsav t-${typeOf(r).toLowerCase()}" aria-hidden="true">${initials(r)}</i><b data-no-tr>${hl(r.symbol, q)}</b><span>${hl(r.name || '', q)}</span><em>${typeOf(r)}${r.exchange ? ' · ' + H.esc(r.exchange) : ''}</em></li>`;
  const show = (groups, q = '') => {
    // groups: [[heading, rows], ...]
    items = groups.flatMap(([, rows]) => rows); sel = items.length ? 0 : -1;
    let i = 0;
    list.innerHTML = groups.filter(([, rows]) => rows.length).map(([h, rows]) => (h ? `<li class="tshead" role="presentation">${h}</li>` : '') + rows.map(r => row(r, i++, q)).join('')).join('')
      || `<li class="tshead" role="presentation">No match for "${H.esc(q)}". Press Enter to open it anyway.</li>`;
    list.hidden = false; inp.setAttribute('aria-expanded', 'true');
    H.$$('li[data-i]', list).forEach(li => (li.onmousedown = e => { e.preventDefault(); go(items[+li.dataset.i].symbol); }));
  };
  const hide = () => { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); };
  const mark = () => H.$$('li[data-i]', list).forEach((li, i) => { li.classList.toggle('on', i === sel); li.setAttribute('aria-selected', i === sel); if (i === sel) { li.scrollIntoView({ block: 'nearest' }); inp.setAttribute('aria-activedescendant', li.id); } });
  const start = () => show([['Recent', recent().map(x => ({ symbol: x, kind: 'Recent' }))], ['Popular', POPULAR.filter(([x]) => !recent().includes(x)).map(([symbol, name, kind]) => ({ symbol, name, kind }))]]);
  inp.onfocus = () => { if (!inp.value.trim()) start(); };
  // A click on the box when it already has focus (after the page redraws) fires no focus event: open the list then too.
  inp.onclick = () => { if (!inp.value.trim() && list.hidden) start(); };
  inp.onblur = () => setTimeout(hide, 120);
  const clear = H.$('#tsClear', sf);
  if (clear) clear.onclick = () => { inp.value = ''; clear.hidden = true; inp.focus(); start(); };
  // "/" anywhere on the page jumps to the search box.
  const slash = e => { if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement?.tagName || '')) { e.preventDefault(); inp.focus(); } };
  addEventListener('keydown', slash); H.onLeave(() => removeEventListener('keydown', slash));
  const cache = new Map();
  // Exact ticker, then tickers that start with it, then names that start with it, then the rest.
  const rank = (r, v) => { const s = r.symbol.toUpperCase(), n = String(r.name || '').toUpperCase(), q = v.toUpperCase(); return s === q || s === q + '/USD' ? 0 : s.startsWith(q) ? 1 : n.startsWith(q) ? 2 : n.split(/\s+/).some(w => w.startsWith(q)) ? 3 : 4; };
  inp.oninput = () => {
    // Typing drops the old list at once, so Enter never picks a stale suggestion.
    clearTimeout(tmr); items = []; sel = -1; const v = inp.value.trim();
    if (clear) clear.hidden = !v;
    if (!v) { start(); return; }
    list.innerHTML = '<li class="tshead" role="presentation">Searching…</li>'; list.hidden = false;
    tmr = setTimeout(async () => {
      const my = ++seq;
      const key = v.toUpperCase();
      const got = cache.get(key) || await Promise.all([H.api('/search?q=' + encodeURIComponent(v)).catch(() => ({ symbols: [] })), A('/assets/search?q=' + encodeURIComponent(v) + (v.includes('/') ? '&class=crypto' : '')).catch(() => [])]);
      cache.set(key, got);
      if (my !== seq) return;
      const [g, a] = got, seen = new Set(), rows = [];
      for (const r of [...(g.symbols || []).filter(x => /trade/.test(x.url || '')), ...a.map(x => ({ symbol: x.symbol, name: x.name, kind: x.class === 'crypto' ? 'Crypto' : 'Stock', exchange: x.class === 'crypto' ? '' : x.exchange || '' }))]) {
        if (!r.symbol || seen.has(r.symbol)) continue; seen.add(r.symbol); rows.push(r);
      }
      rows.sort((x, y) => rank(x, v) - rank(y, v));
      show([['', rows.slice(0, 10)]], v);
    }, 150);
  };
  inp.onkeydown = e => {
    const open = !list.hidden && items.length;
    if (e.key === 'Enter') { e.preventDefault(); go(open && sel >= 0 ? items[sel].symbol : inp.value); return; }
    if (!open) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % items.length; mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % items.length; mark(); }
    else if (e.key === 'Escape') hide();
  };
  sf.onsubmit = e => { e.preventDefault(); go(inp.value); };
  remember(symbol);

  // Quote header from a snapshot, then live updates.
  let last = null;
  const showPx = (p, prev) => {
    const el = H.$('#px', view); if (!el || p == null) return;
    if (last != null) flash(el, p, last);
    last = p; el.textContent = usd(p);
    if (prev) { const c = p - prev; H.$('#chg', view).innerHTML = `<b class="${H.cls(c)}">${c >= 0 ? '+' : ''}${fmt(c)} (${H.pct(c / prev * 100, 2)})</b>`; }
  };
  let prevClose = null, livePx = false;
  if (kind !== 'option') {
    // The live price comes from the same quote the order ticket and the portfolio use (the fastest
    // working data source), refreshed every 15 seconds; streaming updates replace it in between.
    const deskQuote = () => H.api(`/desk/quote/${encodeURIComponent(symbol)}?account=${encodeURIComponent(H.state?.account || 'paper')}`).then(d => {
      // Only a real live source replaces the feed's price; a "last known price" fallback does not.
      if (!H.$('#px', view) || !(d.price > 0) || !d.sourceId || /no live source/i.test(d.source || '')) return;
      livePx = true; showPx(d.price, prevClose);
      H.$('#ba', view).innerHTML = `${d.bid && d.ask ? `Bid ${fmt(d.bid)} · Ask ${fmt(d.ask)} · ` : ''}${freshBadge(d.freshness, d.source)}`;
    }).catch(() => {});
    // Stocks and ETFs; crypto keeps its own live stream and snapshot.
    if (kind === 'stock') {
      OD.fillOvernight(H.$('#ovnHead', view), H.api, symbol, 'alpaca');
      deskQuote();
      const pxTimer = setInterval(() => { if (!document.hidden) deskQuote(); }, 15000);
      H.onLeave?.(() => clearInterval(pxTimer));
    }
    A('/data/snapshots?symbols=' + encodeURIComponent(symbol)).then(snap => {
      const sn = snap[symbol]; if (!sn) return;
      prevClose = sn.prevDailyBar?.c;
      if (!livePx) showPx(sn.price ?? sn.latestTrade?.p, prevClose); else if (last != null) showPx(last, prevClose);
    }).catch(() => {});
    live([symbol], u => { if (u.price != null) showPx(u.price, prevClose); if (u.bid != null) H.$('#ba', view).textContent = `Bid ${fmt(u.bid)} · Ask ${fmt(u.ask)}`; });
    const [tf, days] = RANGES[range];
    A(`/data/bars?symbols=${encodeURIComponent(symbol)}&timeframe=${tf}&start=${new Date(Date.now() - days * 86400e3).toISOString()}`).then(b => {
      let bars = b[symbol] || [];
      if (range === '1D' && bars.length) { const lastDay = bars[bars.length - 1].t.slice(0, 10); bars = bars.filter(x => x.t.slice(0, 10) === lastDay); }
      const draw = () => H.$('#candles', view) && drawCandles(H.$('#candles', view), bars, H.$('#tip', view));
      H.$('.chartbox', view)?.classList.remove('fx-loading'); draw(); onResize(draw);
      if (last == null && !livePx && bars.length) showPx(bars[bars.length - 1].c, prevClose);
    }).catch(e => { H.$('.chartbox', view)?.classList.remove('fx-loading'); const c = H.$('#candles', view); if (c) c.replaceWith(Object.assign(document.createElement('p'), { className: 'err', textContent: e.message })); });
    H.$$('#ranges button', view).forEach(b => (b.onclick = () => (location.hash = `#/trade?symbol=${encodeURIComponent(symbol)}&range=${b.dataset.r}`)));
    A('/data/news?limit=8&symbols=' + encodeURIComponent(symbol.replace('/', ''))).then(n => (H.$('#news', view).innerHTML = newsHtml(n))).catch(() => (H.$('#news', view).innerHTML = '<p class="mu">News unavailable.</p>'));
    A('/assets/search?q=' + encodeURIComponent(symbol) + (kind === 'crypto' ? '&class=crypto' : '')).then(r => { const a = r.find(x => x.symbol === symbol); if (a) H.$('#assetName', view).textContent = `${a.name} · ${a.exchange}${a.tradable ? '' : ' · not tradable'}`; }).catch(() => {});
  } else {
    const [, root] = /^([A-Z]+)/.exec(symbol);
    H.$('#assetName', view).innerHTML = `Option on <a href="#/options?underlying=${root}">${root}</a>`;
  }

  profileCard(H.$('#profileCard', view), symbol, H);
  const acct = await A('/account').catch(() => null);
  const symSched = schedCache(H.state?.account || 'alpaca', symbol);
  const loadOrders = async (force) => {
    const [os, sc] = await Promise.all([A('/orders?status=open&symbols=' + encodeURIComponent(symbol)).catch(() => []), symSched(force === true)]);
    const el = H.$('#symOrders', view); if (!el) return;
    el.innerHTML = os.length || sc.length ? ordersTable(os, sc) + (sc.length ? `<p class="mu small-print">${SCHEDULED_NOTE}</p>` : '') : '<p class="mu">None</p>';
    wireOrderActions(el, loadOrders); wireScheduled(el, H.api, () => loadOrders(true));
  };
  renderTicket(H.$('#ticket', view), symbol, kind, acct, () => last, q, () => setTimeout(() => loadOrders(true), 800));
  FX.wireTicket(H.$('#ticket', view), FX.orderReady); // glows while in use and when the order is ready
  if (kind !== 'option') LD.wireLadder(H.$('#ladderCard', view), { api: H.api, symbol, account: H.state?.account || 'alpaca', crypto: kind === 'crypto', ticket: () => H.$('#ticket', view), onLeave: H.onLeave });
  // Time and sales (TAPE-01): stops by itself when the page changes (the card leaves the page).
  if (kind !== 'option') TP.wireTape(H.$('#tapeCard', view), { api: H.api, symbol, crypto: kind === 'crypto' });
  FX.wireTape(H.$('.fx-tape', view), { api: H.api, symbols: [...FX.TAPE, symbol].filter(x => !isOption(x)), live: (syms, on, st) => live(syms, on, st) });
  // Phones: a "Trade" button stays on screen until the order form itself is visible.
  const bar = H.$('#tradeBar', view), tk = H.$('#ticket', view);
  if ('IntersectionObserver' in window) {
    // Hidden once at least half of the order form is on screen (its Review button is then reachable).
    const io = new IntersectionObserver(([e]) => (bar.hidden = e.intersectionRatio >= 0.5 || innerWidth > 900), { threshold: [0, 0.25, 0.5, 0.75, 1] });
    io.observe(tk); H.onLeave(() => io.disconnect());
  }
  // One button on phones: it brings the order form into view; buy or sell is chosen there only.
  H.$('#toTicket', bar).onclick = () => tk.scrollIntoView({ behavior: 'smooth', block: 'start' });
  loadOrders();
  every(5000, loadOrders);
}

// The session an order would trade in (TREND-02): a chip with the label, and outside the regular
// session the limit-only rule and the risk note. Stocks only; crypto trades around the clock.
export function sessionHtml(type, t = Date.now()) {
  const s = tradingSession(t);
  if (s.session === 'regular') return `<p class="tksession"><span class="pill ok">${s.label}</span></p>`;
  const wait = type === 'limit' ? 'Tick "Trade outside regular hours" below to let it trade in this session.' : 'A market order waits for the next regular open; to trade now, pick Limit.';
  return `<div class="tksession"><span class="pill ${s.session === 'overnight' ? 'warn' : ''}">${s.label}</span><p class="mu small-print">${s.note}${s.limitOnly ? ' ' + wait : ''}</p></div>`;
}

function renderTicket(box, symbol, kind, acct, lastPx, q, onPlaced) {
  const st = { side: q.get('side') === 'sell' ? 'sell' : 'buy', type: 'market', mode: 'qty', cls: 'simple' };
  // A plan with a stop and a target (GAP-01) opens the ticket as a bracket, for today only.
  if (kind === 'stock' && st.side === 'buy' && +q.get('stop') > 0 && +q.get('target') > 0) { st.cls = 'bracket'; st.fill = { p: { qty: +q.get('qty') || '', stop: +q.get('stop'), target: +q.get('target') }, limit: '', qty: '', tif: 'day' }; }
  const typesFor = { stock: [['market', 'Market'], ['limit', 'Limit'], ['stop', 'Stop'], ['stop_limit', 'Stop limit'], ['trailing_stop', 'Trailing stop']], crypto: [['market', 'Market'], ['limit', 'Limit'], ['stop_limit', 'Stop limit']], option: [['market', 'Market'], ['limit', 'Limit']] }[kind];
  const tifFor = { stock: [['day', 'Day'], ['gtc', 'Good till cancelled'], ['opg', 'Market on open'], ['cls', 'Market on close'], ['ioc', 'Immediate or cancel'], ['fok', 'Fill or kill']], crypto: [['gtc', 'Good till cancelled'], ['ioc', 'Immediate or cancel']], option: [['day', 'Day']] }[kind];
  const draw = () => {
    const t = st.type, needLimit = t === 'limit' || t === 'stop_limit', needStop = t === 'stop' || t === 'stop_limit';
    const dollars = kind !== 'option' && t === 'market' && st.cls === 'simple';
    if (!dollars) st.mode = 'qty';
    box.innerHTML = `<h2>${st.side === 'buy' ? 'Buy' : 'Sell'} ${H.esc(symbol)}</h2>
      <div class="seg" id="sideSeg"><button type="button" class="buy ${st.side === 'buy' ? 'on' : ''}" data-s="buy">Buy</button><button type="button" class="sell ${st.side === 'sell' ? 'on' : ''}" data-s="sell">Sell</button></div>
      <form id="tk">
        <div id="tkDesk"></div>${kind === 'stock' ? sessionHtml(t) : ''}${kind === 'stock' ? '<p class="tkovn" id="tkOvn" aria-live="polite"></p>' : ''}
        <label>Order type<select name="type">${typesFor.map(([v, n]) => `<option value="${v}" ${v === t ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <div id="tkGuide">${kind === 'option' ? '' : OD.guide(t, st.side, lastPx())}</div><div id="tkHold"></div>
        ${dollars ? `<div class="chips" style="margin-top:8px"><button type="button" data-m="qty" class="${st.mode === 'qty' ? 'on' : ''}">${kind === 'crypto' ? 'Quantity' : 'Shares'}</button><button type="button" data-m="notional" class="${st.mode === 'notional' ? 'on' : ''}">Dollars</button></div>` : ''}
        ${st.mode === 'notional' ? `<label>Amount (USD)${OD.amountField('min="1" step="0.01" required')}</label>${OD.fracChips()}<p class="mu small-print amtnote" id="tkMaxNote" aria-live="polite"></p>` : `<label>${kind === 'option' ? 'Contracts' : kind === 'crypto' ? 'Quantity' : 'Shares'}${kind === 'option' ? `<input name="qty" type="number" min="0" step="1" value="${+q.get('qty') > 0 ? +q.get('qty') : ''}" required>` : OD.qtyField('min="0" step="any" required', +q.get('qty') > 0 ? +q.get('qty') : '')}</label>${kind === 'option' ? '' : OD.fracChips()}<p class="mu small-print amtnote" id="tkMaxNote" aria-live="polite"></p>`}${st.mode === 'qty' ? OK.sizeHtml() : ''}
        ${needLimit ? '<label>Limit price<input name="limit_price" type="number" step="any" min="0" required></label>' + OK.priceChips() : ''}
        ${needStop ? '<label>Stop price<input name="stop_price" type="number" step="any" min="0" required></label>' : ''}
        ${t === 'trailing_stop' ? '<div class="row"><label>Trail %<input name="trail_percent" type="number" step="any" min="0"></label><label>or Trail $<input name="trail_price" type="number" step="any" min="0"></label></div>' : ''}
        <label>Time in force<select name="time_in_force">${tifFor.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label>
        ${kind === 'stock' ? `<h3 class="brkh">Bracket templates</h3><div id="tkTpl"></div>` : ''}
        ${kind === 'stock' ? `<details ${st.cls !== 'simple' ? 'open' : ''}><summary class="mu" style="margin-top:10px;cursor:pointer">Advanced: bracket, OCO, OTO, extended hours</summary>
          <label>Order class<select name="order_class">${[['simple', 'Simple'], ['bracket', 'Bracket (entry + take-profit + stop-loss)'], ['oco', 'OCO (one cancels other)'], ['oto', 'OTO (one triggers other)']].map(([v, n]) => `<option value="${v}" ${v === st.cls ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          ${st.cls !== 'simple' ? `<div class="row"><label>Take-profit limit<input name="take_profit_price" type="number" step="any" min="0"></label><label>Stop-loss stop<input name="stop_loss_price" type="number" step="any" min="0"></label></div>
            <label>Stop-loss limit (optional)<input name="stop_loss_limit_price" type="number" step="any" min="0"></label>${st.cls === 'bracket' ? '<p class="mu small-print" id="tkBrk" aria-live="polite"></p>' : ''}` : ''}
          ${t === 'limit' ? '<label class="check" style="margin-top:8px"><input type="checkbox" name="extended_hours"> Trade outside regular hours: pre-market, after hours and overnight (Day orders)</label>' : ''}
        </details>` : ''}
        ${kind === 'option' ? `<label>Position intent<select name="position_intent"><option value="">Automatic</option><option value="${st.side}_to_open">${st.side === 'buy' ? 'Buy' : 'Sell'} to open</option><option value="${st.side}_to_close">${st.side === 'buy' ? 'Buy' : 'Sell'} to close</option></select></label>` : ''}
        ${kind === 'stock' && st.side === 'sell' ? `<label class="check"><input type="checkbox" name="allow_short" ${q.get('short') === '1' ? 'checked' : ''}> ${H.state?.account === 'paper' ? 'Sell short (needs margin switched on)' : 'Sell short (needs margin switched on and approved by the brokerage)'} · <a href="#/short">Short-selling desk</a></label>` : ''}
        <div id="tkCost"></div><div id="tkBear"></div>${kind === 'option' ? '' : '<div id="tkLook" aria-live="polite"></div><div id="tkChecks" aria-live="polite"></div>'}
        <div class="kv" style="margin-top:12px"><span>Estimated ${st.side === 'buy' ? 'cost' : 'proceeds'}</span><span id="est">-</span>
          ${acct ? `<span>Buying power</span><span>${usd(kind === 'option' ? acct.optionsBuyingPower ?? acct.buyingPower : kind === 'crypto' ? acct.nonMarginableBuyingPower ?? acct.cash : acct.buyingPower)}</span>` : ''}</div>
        ${kind === 'stock' ? whenHtml({ locked: !H.paid() ? 'Scheduled orders · ' + unlockLabel('Scheduled trades') : '' }) : ''}
        ${st.side === 'buy' && kind === 'stock' ? '<div id="tkCard" class="qcard"></div>' : ''}
        <button style="width:100%;margin-top:12px" class="${st.side === 'sell' ? 'danger' : 'buyact'}" id="review">${st.side === 'sell' ? 'Review sell order' : 'Review buy order'}</button>${kind === 'stock' ? `<div class="stage-add">${stageButton()}</div>` : ''}<div class="err" id="tkErr"></div>${kind === 'stock' ? stageSlot() : ''}
        ${hotkeyHint()}
        ${OD.toolsStrip(symbol)}
      </form>`;
    if (kind === 'stock') OD.fillOvernight(H.$('#tkOvn', box), H.api, symbol, 'alpaca');
    const f = H.$('#tk', box);
    // Buying a stock: the company card above the review button (loads on its own, never holds up the order).
    if (H.$('#tkCard', box)) H.preBuyCard?.(H.$('#tkCard', box), symbol);
    H.$$('#sideSeg button', box).forEach(b => (b.onclick = () => { st.side = b.dataset.s; draw(); }));
    H.$$('[data-m]', box).forEach(b => (b.onclick = () => { st.mode = b.dataset.m; draw(); }));
    f.type.onchange = () => { st.type = f.type.value; draw(); };
    if (f.order_class) f.order_class.onchange = () => { st.cls = f.order_class.value; draw(); };
    // One tap on a saved template (BRKT-01) turns the ticket into a bracket and fills it.
    const side = () => st.side, entryPx = () => (st.type === 'limit' ? +f.limit_price?.value || null : lastPx());
    if (H.$('#tkTpl', box)) templateRow(H.$('#tkTpl', box), { api: H.api, context: () => ({ entry: entryPx(), side: side(), equity: +acct?.equity || 0, money: Math.max(0, Math.min(+acct?.cash || 0, +acct?.buyingPower || 0)) }), onPick: p => {
      st.fill = { p, limit: f.limit_price?.value || '', qty: f.qty?.value || '', tif: f.time_in_force.value };
      st.cls = 'bracket'; st.mode = 'qty'; if (!['market', 'limit'].includes(st.type)) st.type = 'market'; draw();
    } });
    if (st.fill) { const { p, limit, qty, tif } = st.fill; st.fill = null; if (f.limit_price) f.limit_price.value = limit; f.qty.value = p.qty || qty; if (['day', 'gtc'].includes(tif)) f.time_in_force.value = tif; f.take_profit_price.value = p.target; f.stop_loss_price.value = p.stop; }
    const est = () => {
      if (H.$('#tkBrk', box)) H.$('#tkBrk', box).textContent = outcomeLine({ entry: entryPx(), side: side(), stop: +f.stop_loss_price.value, target: +f.take_profit_price.value, qty: +f.qty?.value });
      const px = +f.limit_price?.value || +f.stop_price?.value || lastPx(), mult = kind === 'option' ? 100 : 1;
      H.$('#est', box).textContent = st.mode === 'notional' ? usd(+f.notional.value || 0) : px && +f.qty?.value ? `~${usd(px * f.qty.value * mult)}` : '-';
    };
    // The second look, price buttons and size from risk (E-01 to E-05, X-02).
    const lookNow = () => (st.desk && f.order_class?.value !== 'oco' ? OK.lookOf({ ...H.form(f), symbol, side: st.side, type: st.type }, st.desk, { account: H.state?.account }) : []);
    const look = () => { if (H.$('.okpx', box)) OK.drawPriceChips(H.$('.okpx', box), st.desk, p => { f.limit_price.value = p; f.oninput(); }); OK.drawLook(H.$('#tkLook', box), lookNow(), { type: st.type, desk: st.desk, onLimit: st.cls === 'simple' || st.cls === 'bracket' ? p => { const q0 = +f.qty?.value || Math.floor((+f.notional?.value || 0) / p) || ''; st.type = 'limit'; st.mode = 'qty'; draw(); const n = H.$('#tk', box); n.limit_price.value = p; n.qty.value = q0; n.oninput(); } : null }); };
    const size = OK.wireSize(box, () => ({ side: st.side, entry: +f.limit_price?.value || (st.side === 'buy' && +f.stop_price?.value) || lastPx(), stop: +f.stop_loss_price?.value || (st.side === 'sell' && +f.stop_price?.value) || (st.type === 'trailing_stop' && lastPx() ? trailStop({ side: st.side, water: lastPx(), pct: +f.trail_percent.value, amount: +f.trail_price.value }, symbol) : null), equity: +acct?.equity || 0, power: +(kind === 'option' ? acct?.optionsBuyingPower ?? acct?.buyingPower : acct?.buyingPower) || 0, guard: st.desk?.guard, held: st.hold?.qty || 0, mult: kind === 'option' ? 100 : 1, step: kind === 'crypto' ? 0.0001 : 1, unit: kind === 'option' ? 'contract' : kind === 'crypto' ? 'coin' : 'share' }), (n, stop) => { f.qty.value = n; if (f.stop_loss_price && st.cls !== 'simple') f.stop_loss_price.value = stop; f.oninput(); });
    // The desk: source and speed of the price, what the account holds, costs, guide.
    let dt = null, dseq = 0;
    const desk = async () => {
      if (kind !== 'stock') return;
      const my = ++dseq, qty = +f.qty?.value || (+f.notional?.value && lastPx() ? f.notional.value / lastPx() : 0);
      const d = await H.api(`/desk/quote/${encodeURIComponent(symbol)}?account=alpaca&side=${st.side}&type=${st.type}&qty=${qty}&price=${+f.limit_price?.value || +f.stop_price?.value || ''}`).catch(() => null);
      if (!d || my !== dseq || !H.$('#tkDesk', box)) return;
      st.hold = d.holding; st.desk = { ...d, at: Date.now() };
      H.$('#tkDesk', box).innerHTML = OD.deskStrip(d);
      H.$('#tkHold', box).innerHTML = OD.holdingLine(d.holding, symbol, st.side);
      H.$('#tkGuide', box).innerHTML = OD.guide(st.type, st.side, d.price, f.limit_price?.value, f.stop_price?.value);
      if (f.limit_price && !f.limit_price.value && document.activeElement !== f.limit_price && st.preset !== st.type) { st.preset = st.type; f.limit_price.value = OK.startPrice(d) ?? ''; est(); } // E-02: starts at the middle
      look(); size();
      H.$('#tkCost', box).innerHTML = OD.costBox(d.costs, st.side);
      H.$('#tkBear', box).innerHTML = st.side === 'sell' && kind === 'stock' && !(d.holding?.qty > 0) ? OD.bearishAlternatives(symbol) : '';
      const all = H.$('#sellAll', box); if (all) all.onclick = () => { st.mode = 'qty'; if (f.qty) { f.qty.value = d.holding.available ?? d.holding.qty; est(); desk(); } };
    };
    // U-06: buying power, risk at the stop and the checks above the review button, while the order is typed.
    const checks = H.$('#tkChecks', box) ? liveChecks(H.$('#tkChecks', box), H.api, () => { const qty = +f.qty?.value, notional = +f.notional?.value; if (f.order_class?.value === 'oco' || !(qty > 0 || notional > 0)) return null; return { account: H.state?.account || 'alpaca', symbol, side: st.side, ...(qty > 0 ? { qty } : { notional }), price: +f.limit_price?.value || +f.stop_price?.value || undefined, stop: +f.stop_loss_price?.value || undefined, target: +f.take_profit_price?.value || undefined }; }) : () => {};
    f.oninput = e => { est(); checks(); look(); size(); clearTimeout(dt); dt = setTimeout(desk, 350); if (/^(notional|qty)$/.test(e?.target?.name || '') && H.$('#tkMaxNote', box)) H.$('#tkMaxNote', box).textContent = ''; }; est(); desk();
    OD.wireMax(box, { api: H.api, account: () => H.state?.account || 'alpaca', side: () => st.side, hold: () => st.hold, price: lastPx, note: H.$('#tkMaxNote', box),
      onFill: v => {
        if (f.notional) f.notional.value = v.toFixed(2);
        else if (f.qty) { const n = OD.maxShares(v, +st.desk?.price || lastPx(), { side: st.side, hold: st.hold, fractional: kind === 'crypto' || (kind === 'stock' && st.type === 'market' && st.cls === 'simple') }); if (n > 0) f.qty.value = n; }
        est(); checks(); clearTimeout(dt); dt = setTimeout(desk, 350); } });
    // When: now, or scheduled through the Scheduled trades engine (market and limit orders).
    const account = H.state?.account || 'alpaca';
    const sched = kind === 'stock' ? wireWhen(box, { api: H.api, order: () => ({ account, symbol, side: st.side, qty: +f.qty?.value || undefined, notional: +f.notional?.value || undefined, orderType: st.type, limitPrice: +f.limit_price?.value || undefined }) }) : null;
    if (kind === 'stock') wireStage(f, { api: H.api, account: () => account, reviewOrder: H.reviewOrder, onSent: () => onPlaced(),
      order: () => {
        const bad = [...f.querySelectorAll('input,select')].find(i => !i.checkValidity()); if (bad) { bad.focus(); throw new Error('Fill in the highlighted field'); }
        if (sched && !sched.isNow()) throw new Error('A scheduled order can\'t go in the list. Set "When" to now, or use the Scheduled trades page.');
        return { ...H.form(f), symbol, side: st.side, order_class: f.order_class?.value || 'simple' };
      } });
    H.act(H.$('#review', box), async () => {
      const bad = [...f.querySelectorAll('input,select')].find(i => !i.checkValidity()); if (bad) { bad.focus(); throw new Error('Fill in the highlighted field'); }
      const o = { ...H.form(f), symbol, side: st.side, order_class: f.order_class?.value || 'simple' };
      for (const k of Object.keys(o)) if (o[k] === '' || o[k] === false) delete o[k];
      if (sched && !sched.isNow()) {
        if (!['market', 'limit'].includes(o.type) || o.order_class !== 'simple') throw new Error('Only simple market and limit orders can be scheduled for now.');
        const live = !!H.$('.pill.warn', document.getElementById('top'));
        const what = `${o.side.toUpperCase()} ${o.notional ? usd(+o.notional) + ' of' : o.qty} ${H.esc(symbol)} · ${o.type}${o.limit_price ? ' @ ' + o.limit_price : ''}`;
        const msg = await reviewAndSchedule(H.api, sched, { account, symbol, side: o.side, qty: +o.qty || undefined, notional: +o.notional || undefined, orderType: o.type, limitPrice: +o.limit_price || undefined, extended: !!o.extended_hours }, { what, live });
        if (msg) onPlaced();
        return msg;
      }
      if (o.side === 'sell' && kind === 'stock' && !o.allow_short && st.hold && +o.qty > (st.hold.available ?? st.hold.qty) + 1e-9) throw new Error(st.hold.qty > 0 ? `You can sell up to ${st.hold.available ?? st.hold.qty} ${symbol}; use "Sell all" or tick "Sell short".` : `You do not own ${symbol} in this account. Tick "Sell short" only if you mean to short it.`);
      if (o.order_class === 'bracket' && lastPx()) o.ref_price = o.limit_price || lastPx();
      const live = H.$('.pill.warn', document.getElementById('top')) ? '<p class="warn"><b>This is a LIVE order with real money.</b></p>' : '';
      const desc = `${o.side.toUpperCase()} ${o.notional ? usd(+o.notional) + ' of' : o.qty} ${H.esc(symbol)} · ${o.type.replace('_', ' ')}${o.limit_price ? ' @ ' + o.limit_price : ''}${o.stop_price ? ' stop ' + o.stop_price : ''}${o.trail_percent ? ' trail ' + o.trail_percent + '%' : o.trail_price ? ' trail $' + o.trail_price : ''} · ${o.time_in_force.toUpperCase()}`;
      const extra = o.order_class !== 'simple' ? `<p>${o.order_class.toUpperCase()}${o.take_profit_price ? ' · take-profit ' + o.take_profit_price : ''}${o.stop_loss_price ? ' · stop-loss ' + o.stop_loss_price : ''}</p>` : '';
      const seen = lookNow();
      if (!(await confirmBox('Review order', `${live}<p><b>${desc}</b></p>${extra}<p class="mu">Estimated: ${H.esc(H.$('#est', box).textContent)}</p>${kind === 'stock' ? OD.reviewCosts(st.desk, st.side) : ''}${kind === 'option' || o.order_class === 'oco' ? '' : riskSlot(H.api, { account, symbol, side: st.side, qty: +o.qty || undefined, notional: +o.notional || undefined, price: +o.limit_price || +o.stop_price || undefined, stop: +o.stop_loss_price || undefined, target: +o.take_profit_price || undefined })}`, 'Place order', st.side === 'sell', seen))) return;
      Object.assign(o, OK.ticked(seen));
      const r = await A('/orders', { body: o });
      onPlaced();
      return `Order ${r.status}. ID ${String(r.id).slice(0, 8)}…`;
    }, H.$('#tkErr', box));
  };
  draw();
}

function newsHtml(items) {
  return items.map(n => `<div class="item"><a href="${H.esc(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer">${H.esc(n.headline)}</a>
    <div class="mu" style="font-size:var(--t-sm)">${H.esc(n.source || '')} · ${ago(n.created_at)} ${(n.symbols || []).slice(0, 5).map(s => `<a class="pill" href="#/trade?symbol=${encodeURIComponent(s)}" style="font-weight:400">${H.esc(s)}</a>`).join(' ')}</div>
    ${n.summary ? `<div style="font-size:var(--t-base)">${H.esc(n.summary.slice(0, 220))}</div>` : ''}</div>`).join('') || '<p class="mu">No recent news.</p>';
}

// =====================================================================
// Orders: view, modify, cancel one or all (bracket children nested)
// =====================================================================
function orderRow(o, sub) {
  const open = OPEN_STATUSES.includes(o.status);
  const what = o.order_class === 'mleg' ? `${(o.legs || []).length}-leg spread` : `<a href="#/trade?symbol=${encodeURIComponent(o.symbol)}">${H.esc(o.symbol)}</a>`;
  const px = [o.limit_price && 'L ' + fmt(+o.limit_price), o.stop_price && 'S ' + fmt(+o.stop_price), o.trail_percent && 'T ' + o.trail_percent + '%', o.trail_price && 'T $' + o.trail_price].filter(Boolean).join(' ');
  return `<tr class="${sub ? 'sub' : ''}"><td>${sub ? '↳ ' : ''}${H.date(o.submitted_at || o.created_at)}</td><td>${what}</td><td class="${o.side === 'buy' ? 'pos' : 'neg'}">${H.esc(o.side || '')}</td>
    <td>${H.esc((o.type || '').replace('_', ' '))}${o.order_class && o.order_class !== 'simple' && !sub ? ` <span class="pill">${H.esc(o.order_class)}</span>` : ''}</td>
    <td class="num">${o.qty ? fmt(+o.qty, +o.qty % 1 ? 4 : 0) : o.notional ? usd(+o.notional) : '-'}${+o.filled_qty ? ` <span class="mu">(${fmt(+o.filled_qty, +o.filled_qty % 1 ? 4 : 0)} filled${o.filled_avg_price ? ' @ ' + fmt(+o.filled_avg_price) : ''})</span>` : ''}</td>
    <td>${px || '-'}</td><td>${H.esc((o.time_in_force || '').toUpperCase())}</td><td>${OK.pill(o.status, +o.filled_qty, +o.qty)}</td>
    <td><span class="okacts">${open ? `${o.order_class === 'mleg' ? '' : `<button class="small ghost" data-mod="${H.esc(o.id)}" data-type="${H.esc(o.type)}">Change</button> `}<button class="small ghost" data-cancel="${H.esc(o.id)}">Cancel</button>` : ''} <button class="small ghost" data-steps="${H.esc(o.id)}">Steps</button></span></td></tr>`;
}
// A scheduled order (it runs later on the server) as a row of the same table, marked Scheduled.
function scheduledRow(o) {
  const c = scheduledCells(o);
  return `<tr class="schedrow"><td>Runs ${H.esc(c.when)}</td><td><a href="#/trade?symbol=${encodeURIComponent(c.symbol)}">${H.esc(c.symbol)}</a></td><td class="${c.side === 'buy' ? 'pos' : 'neg'}">${c.side}</td>
    <td><span class="pill">Scheduled</span> ${H.esc(c.note)}</td><td class="num">${H.esc(c.amount)}</td><td>${H.esc(c.price || '-')}</td><td>-</td><td><span class="pill ${c.paused ? '' : 'warn'}">${H.esc(c.status)}</span></td>
    <td><a class="small" href="#/schedule">Edit</a> <button class="small ghost" data-scancel="${H.esc(c.id)}">Cancel</button></td></tr>`;
}
// Scheduled orders change rarely: read again at most every 30 s while the list refreshes every 5 s.
function schedCache(account, symbol) {
  let at = 0, rows = [];
  return async (force) => { if (force || Date.now() - at > 30e3) { rows = await scheduledFor(H.api, account, symbol); at = Date.now(); } return rows; };
}
function ordersTable(list, sched = []) {
  const rows = sched.map(scheduledRow).join('') + list.map(o => orderRow(o) + (o.legs || []).map(l => orderRow(l, true)).join('')).join('');
  return `<table><tr><th>Submitted</th><th>Symbol</th><th>Side</th><th>Type</th><th class="num">Qty</th><th>Prices</th><th>TIF</th><th>Status</th><th></th></tr>${rows}</table>`;
}
// The account these pages act on: the Alpaca account chosen in the side panel.
const alpAcct = () => (/^alpaca/.test(H.state?.account || '') ? H.state.account : 'alpaca');
function wireOrderActions(el, reload, list = []) {
  const all = list.flatMap(o => [o, ...(o.legs || [])]), of = id => all.find(o => String(o.id) === id);
  H.$$('[data-steps]', el).forEach(b => (b.onclick = () => OK.showSteps(H.api, alpAcct(), b.dataset.steps)));
  H.$$('[data-cancel]', el).forEach(b => (b.onclick = async () => { b.disabled = true; try { await A('/orders/' + b.dataset.cancel, { method: 'DELETE' }); } catch (e) { alert(e.message); } reload(); }));
  H.$$('[data-mod]', el).forEach(b => (b.onclick = async () => {
    const o = of(b.dataset.mod); if (!o) return; // sent to the brokerage as a change, not as a cancel and a new order (X-04)
    if (await OK.editOrder(H.api, alpAcct(), { id: o.id, symbol: o.symbol, side: o.side, type: o.type, qty: +o.qty, limitPrice: +o.limit_price || null, stopPrice: +o.stop_price || null, trailPct: +o.trail_percent || null, trailPrice: +o.trail_price || null, tif: o.time_in_force })) reload();
  }));
}

async function orders(view, q) {
  const s = await needConnection(view, 'Orders');
  if (!s) return;
  const status = q.get('status') || 'open';
  view.innerHTML = `<div class="row" style="justify-content:space-between"><h1>Orders</h1><div class="row">
    <div class="chips" id="orderTabs">${[['open', 'Open'], ['closed', 'Filled & closed'], ['all', 'All'], ['fills', 'Fills']].map(([k, t]) => `<button data-k="${k}" class="${k === status ? 'on' : ''}">${t}</button>`).join('')}</div>
    <select id="cancelSym" aria-label="Cancel the open orders of one symbol" hidden></select><button class="danger small" id="cancelAll">Cancel all open</button></div></div>
    <div class="card tablewrap" id="list"><p class="mu">Loading…</p></div>`;
  H.$$('#orderTabs button', view).forEach(b => (b.onclick = () => (location.hash = '#/orders?status=' + b.dataset.k)));
  if (status === 'fills') { H.$('#cancelAll', view).hidden = true; return OK.fillsView(H.$('#list', view), H.api, alpAcct()); } // E-17
  const symSel = H.$('#cancelSym', view); symSel.onchange = async () => {
    const s = symSel.value; symSel.value = ''; if (!s || !(await confirmBox(`Cancel the open orders for ${s}?`, '<p>Every open order for this symbol on this account will be cancelled.</p>', 'Cancel them', true))) return;
    try { await H.api('/orders/cancel', { body: { account: alpAcct(), symbol: s } }); } catch (e) { alert(e.message); } load();
  };
  // Open and All also list this account's scheduled orders, marked Scheduled, at the top.
  const sched = schedCache(H.state?.account || 'alpaca');
  const load = async (force) => {
    const [list, sc] = await Promise.all([A('/orders?status=' + status + '&limit=200'), status === 'closed' ? [] : sched(force === true)]);
    const el = H.$('#list', view); if (!el) return;
    el.innerHTML = list.length || sc.length ? ordersTable(list, sc) + (sc.length ? `<p class="mu small-print">${SCHEDULED_NOTE}</p>` : '') : '<div class="empty"><b>No orders here.</b><a href="#/trade">Place a trade</a></div>';
    wireOrderActions(el, load, list); wireScheduled(el, H.api, () => load(true));
    // A red button with nothing to cancel only invites a mistake: shown when there is something to cancel.
    const ca = H.$('#cancelAll', view); if (ca) ca.hidden = status === 'closed' || (status === 'open' && !list.length);
    const syms = [...new Set(list.filter(o => OPEN_STATUSES.includes(o.status) && o.symbol).map(o => o.symbol))], k = syms.join(); if (symSel.dataset.k !== k) { symSel.dataset.k = k; symSel.hidden = syms.length < 2; symSel.innerHTML = '<option value="">Cancel one symbol…</option>' + syms.map(s => `<option>${H.esc(s)}</option>`).join(''); }
  };
  await load();
  every(5000, load);
  H.$('#cancelAll', view).onclick = async () => {
    if (!(await confirmBox('Cancel all open orders?', '<p>Every open order on this account will be cancelled.</p>', 'Cancel all', true))) return;
    const r = await A('/orders', { method: 'DELETE' }); alert(`Cancelling ${r.length} order(s).`); load();
  };
}

// =====================================================================
// Positions: live P/L, close full or partial, close all, exercise
// =====================================================================
async function positions(view) {
  // The account in view is the one chosen in the side panel (else the main Alpaca account, else the
  // first other Alpaca account connected).
  const alp = (await H.accounts()).filter(a => /^alpaca/.test(a.id) && a.connected);
  const acct = alp.some(a => a.id === H.state.account) ? H.state.account : (alp.find(a => a.id === 'alpaca') || alp[0])?.id || 'alpaca';
  const acctName = alp.find(a => a.id === acct)?.name || 'Alpaca';
  if (acct === 'alpaca' && !(await needConnection(view, 'Positions'))) return;
  const qs = acct === 'alpaca' ? '' : `acct=${encodeURIComponent(acct)}`;
  const ps = await A('/positions' + (qs ? '?' + qs : ''));
  const longs = ps.filter(p => p.assetClass !== 'us_option' && p.side === 'long').length;
  // The Total box and the sortable, filterable table come from posbox.js (shared with the other Positions page).
  // Cash and buying power come from the account when it answers; without them the box shows the holdings only.
  const PB = await import('./posbox.js');
  const M0 = await import('./posgroup.js'), grpP = M0.loadStrategies(H, acct, ps);
  const ac = await A('/account' + (qs ? '?' + qs : '')).catch(() => null);
  const optMult = p => (p.assetClass === 'us_option' ? 100 : 1);
  const rows = ps.map(p => ({ symbol: p.symbol, qty: (p.side === 'short' ? -1 : 1) * Math.abs(+p.qty), avg: +p.avgEntry, mult: optMult(p), price: +p.price, value: +p.marketValue || 0, day: p.todayPl ?? null, pl: +p.unrealizedPl || 0, side: p.side, kind: p.assetClass, qtyAvailable: p.qtyAvailable }));
  const cash = ac?.cash == null ? null : +ac.cash;
  const t = PB.summarize(rows, { cash, equity: ac?.equity == null ? null : +ac.equity });
  view.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h1>Positions</h1>
    <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap">${alp.length > 1 ? `<span class="pill" id="posAcct">${H.esc(acctName)}</span>` : ''}
    ${longs ? `<div class="pos-tools" role="toolbar" aria-label="Portfolio actions"><div class="tgrp">
      <button type="button" class="small" id="sprBuy" aria-pressed="false" title="Split your cash evenly across your holdings (a percentage or a dollar amount)"><span class="ti" aria-hidden="true">＋</span>Add cash evenly</button>
      <button type="button" class="small" id="sprSell" aria-pressed="false" title="Sell a percentage or a dollar amount of all your holdings evenly"><span class="ti" aria-hidden="true">−</span>Trim all</button>
      ${longs >= 2 ? '<button type="button" class="small" id="eqPos" aria-pressed="false" title="Put the same dollar amount in every holding of this account"><span class="ti" aria-hidden="true">⇌</span>Equalize positions</button>' : ''}</div>` : '<div class="pos-tools">'}${ps.length ? '<button class="danger small" id="closeAll">Close all positions</button>' : ''}${M0.gearHtml}</div></div></div>
  <div id="eqPosBox"></div>
  ${PB.totalBox(H, t, { bp: ac?.buyingPower ?? null })}
  <div class="card" id="posList"></div>${ps.length ? OD.priceLine(ac?.priceInfo) : ''}
  <div class="card" id="posHist"><h2 style="margin:0">Value over time</h2><p class="mu" style="margin-bottom:0">Loading…</p></div>`;
  // Crypto positions are reported as BTCUSD; the price stream uses BTC/USD.
  const streamSym = p => (p.assetClass === 'crypto' && !p.symbol.includes('/') ? p.symbol.replace(/(USDT|USDC|USD|BTC)$/, '/$1') : p.symbol);
  const back = Object.fromEntries(ps.filter(p => p.assetClass !== 'us_option').map(p => [streamSym(p), p.symbol]));
  live(Object.keys(back).slice(0, LP.MAX), u => {
    const cell = H.$(`tr[data-sym="${CSS.escape(back[u.symbol] || u.symbol)}"] [data-px]`, view);
    if (cell && u.price != null) { const old = +cell.textContent.replace(/,/g, ''); cell.textContent = fmt(u.price); flash(cell, u.price, old); }
  });
  const closeLine = s => { const p = rows.find(x => x.symbol === s); return p?.price ? `<div class="kv"><span>${p.qty < 0 ? 'Buying back all of it' : 'Selling all of it'}</span><span><b>${fmt(Math.abs(p.qty), p.qty % 1 ? 4 : 0)} at about ${usd(p.price)}</b></span><span>Worth about</span><span>${usd(Math.abs(p.qty) * p.price * (p.mult || 1))}</span></div>` : ''; }; // X-09
  const wire = () => {
    H.$$('[data-close]', view).forEach(b => (b.onclick = async () => {
      const f = await formBox(`Close ${b.dataset.close}`, `${closeLine(b.dataset.close)}<p class="mu">Available: ${b.dataset.qty}</p>
        <label>How much<select name="mode"><option value="all">Entire position</option><option value="qty">A quantity</option><option value="percentage">A percentage</option></select></label>
        <label>Quantity or percent (for partial)<input name="amount" type="number" step="any" min="0"></label>`, 'Close position');
      if (!f) return;
      const q2 = [f.mode === 'qty' ? 'qty=' + f.amount : f.mode === 'percentage' ? 'percentage=' + f.amount : '', qs].filter(Boolean).join('&');
      try { await A('/positions/' + encodeURIComponent(b.dataset.close) + (q2 ? '?' + q2 : ''), { method: 'DELETE' }); } catch (e) { return alert(e.message); }
      H.render.soon(1200);
    }));
    H.$$('[data-later]', view).forEach(b => (b.onclick = async () => {
      const msg = await closeLater(H.api, { account: H.state?.account || 'alpaca', symbol: b.dataset.later, qty: +b.dataset.qty, live: !!H.$('.pill.warn', document.getElementById('top')) });
      if (msg) alert(msg);
    }));
    H.$$('[data-ex]', view).forEach(b => (b.onclick = async () => {
      if (!(await confirmBox('Exercise option?', `<p>Exercise <b>${H.esc(b.dataset.ex)}</b> now?</p>`, 'Exercise'))) return;
      try { await A('/positions/' + encodeURIComponent(b.dataset.ex) + '/exercise' + (qs ? '?' + qs : ''), { body: {} }); H.render(); } catch (e) { alert(e.message); }
    }));
  };
  H.api('/account?account=' + encodeURIComponent(acct)).then(x => { const el = H.$('#posHist', view); if (el) PB.mountHistory(H, el, x.history || [], { key: 'qp_pos_range_alp' }); }, () => { const el = H.$('#posHist', view); if (el) el.hidden = true; });
  const raw = Object.fromEntries(ps.map(p => [p.symbol, p]));
  const mopts = { key: 'qp_pos_view_alp', cash: cash || 0, file: 'positions-' + acct, bind: wire, priceAttr: 'data-px',
    sub: p => `${p.side === 'short' ? ' · short' : ''}${p.kind && p.kind !== 'us_equity' ? ` · ${H.esc(p.kind === 'us_option' ? 'option' : p.kind)}` : ''}`,
    empty: 'No open positions. <a href="#/trade">Place a trade</a>',
    actions: p => { const r = raw[p.symbol]; return `${M0.detailBtn(H, p.symbol)} <button class="small ghost" data-close="${H.esc(p.symbol)}" data-qty="${r.qtyAvailable}">Close</button>${r.assetClass === 'us_option' ? '' : ` <button class="small ghost" data-later="${H.esc(p.symbol)}" data-qty="${r.side === 'short' ? -Math.abs(r.qtyAvailable) : r.qtyAvailable}">Close later</button>`}${r.assetClass === 'us_option' && r.side === 'long' ? ` <button class="small ghost" data-ex="${H.esc(p.symbol)}">Exercise</button>` : ''}`; } };
  // Positions grouped by strategy (POS-03): the gear switches the view; Details moves a position.
  M0.mountWithStrategies(H, view, { rows, mopts, mount: PB.mountPositions, grp: await grpP, account: acct, acctName, live: !!alp.find(a => a.id === acct)?.live });
  if (H.$('#closeAll', view)) H.$('#closeAll', view).onclick = async () => {
    if (!(await confirmBox('Close ALL positions?', '<p>Market orders will be sent to close every position, and open orders will be cancelled.</p>', 'Close everything', true))) return;
    await A('/positions' + (qs ? '?' + qs : ''), { method: 'DELETE' }); H.render.soon(1500);
  };
  // The toolbar: one panel open at a time under the header; its button shows as pressed.
  const tools = ['#sprBuy', '#sprSell', '#eqPos'].map(s => H.$(s, view)).filter(Boolean);
  const press = b => tools.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  H.$('#eqPosBox', view).addEventListener('spr-close', () => press(null));
  // Add cash evenly / Trim all positions (POS-02): posactions.js.
  for (const [id, side] of [['#sprBuy', 'buy'], ['#sprSell', 'sell']]) {
    const b = H.$(id, view); if (!b) continue;
    b.onclick = async () => {
      const box = H.$('#eqPosBox', view);
      if (b.getAttribute('aria-pressed') === 'true') { box.innerHTML = ''; return press(null); }
      press(b);
      (await import('./posactions.js')).openSpread(H, box, { side, acct, name: acctName, done: () => H.render.soon(4000) });
      box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
  }
  // Equalize positions: the same dollar amount in every stock and fund this account holds.
  const eb = H.$('#eqPos', view);
  if (eb) eb.onclick = async () => {
    const box = H.$('#eqPosBox', view);
    if (eb.getAttribute('aria-pressed') === 'true') { box.innerHTML = ''; return press(null); }
    press(eb);
    box.innerHTML = `<form class="card" id="eqPosF"><h2 style="margin-top:0">Equalize positions in ${H.esc(acctName)}</h2>
      <p class="mu" style="margin-top:0">Every stock and fund in this account gets the same dollar amount. Options and short positions stay as they are.</p>
      <div class="row"><label>Cash to keep %<input name="cashPct" type="number" min="0" max="90" step="0.5" placeholder="same as now"></label><label>Smallest trade $<input name="minTrade" type="number" min="1" step="1" value="5"></label></div>
      <label class="chk"><input type="checkbox" name="wholeShares"> Whole shares only</label>
      <div class="row" style="gap:8px;margin-top:8px"><button>Preview and confirm</button><button type="button" class="ghost" id="eqPosX">Cancel</button></div><div id="eqPosOut"></div></form>`;
    const f = H.$('#eqPosF', box);
    H.$('#eqPosX', box).onclick = () => { box.innerHTML = ''; press(null); };
    f.onsubmit = async e => {
      e.preventDefault();
      const v = H.form(f), btn = H.$('button', f); btn.disabled = true;
      try {
        const m = await import('./combined.js');
        if (await m.equalizePositions(H, acct, H.$('#eqPosOut', f), { cashPct: v.cashPct, minTrade: v.minTrade, wholeShares: !!v.wholeShares })) H.render.soon(4000);
      } finally { btn.disabled = false; }
    };
  };
}

// =====================================================================
// Markets: overview, most active, movers, news
// =====================================================================
const OVERVIEW = ['SPY', 'QQQ', 'DIA', 'IWM', 'BTC/USD', 'ETH/USD'];
// Market overview: the session, indexes, sectors, crypto, your watchlist, movers and news. Every
// price says where it came from and whether it is real-time, delayed or the last close.
async function markets(view, q) {
  const by = q.get('by') === 'trades' ? 'trades' : 'volume', mk = q.get('market') === 'crypto' ? 'crypto' : 'stocks';
  const d = await H.api('/market/overview');
  const s = d.session, until = t => { const m = Math.max(0, Math.round((t - Date.now()) / 60000)); return m >= 1440 ? `${Math.floor(m / 1440)}d ${Math.floor(m % 1440 / 60)}h` : `${Math.floor(m / 60)}h ${m % 60}m`; };
  const STATUS = { open: ['Open', 'pos'], 'pre-market': ['Pre-market', 'warn'], 'after-hours': ['After hours', 'warn'], closed: ['Closed', ''] };
  // The same wording as the Home clock and the order desk (the shared calendar's label).
  const [stT, stC] = [s.label ? s.label.split(' · ')[0] : (STATUS[s.status] || [s.status])[0], (STATUS[s.status] || ['', ''])[1]];
  const badge = r => (r.price == null ? '' : freshBadge(r.freshness, r.source || ''));
  const chg = r => (r.price == null ? '<span class="mu small-print">No price yet</span>' : r.changePct == null ? '<span class="mu">-</span>' : `<span class="${H.cls(r.changePct)}">${r.change >= 0 ? '+' : ''}${fmt(r.change)} (${H.pct(r.changePct, 2)})</span>`);
  // The symbol once: a name only when there is one that differs from the symbol (FIX-04: watchlist tiles read "AAPL AAPL").
  const tileName = r => (r.name && r.name.toUpperCase() !== String(r.symbol).toUpperCase() ? `${H.esc(r.name)} <b class="mu" data-no-tr>${H.esc(r.symbol)}</b>` : `<b data-no-tr>${H.esc(r.symbol)}</b>`);
  const tile = r => `<a class="stat mtile" href="#/trade?symbol=${encodeURIComponent(r.symbol)}" data-s="${H.esc(r.symbol)}"><span>${tileName(r)}</span><b data-px${r.price == null ? ' class="mu"' : ''}>${r.price == null ? '—' : fmt(r.price)}</b><span data-chg>${chg(r)}</span>${badge(r)}</a>`;
  const maxAbs = Math.max(1, ...d.sectors.map(x => Math.abs(x.changePct || 0)));
  view.innerHTML = `<h1>Market overview</h1>
  <div class="card mstatus"><div class="row" style="gap:14px;align-items:center;flex-wrap:wrap"><span class="pill ${stC}" style="font-size:var(--t-base)">${stT}</span>
    <span>${s.open ? `Closes in <b>${until(s.nextClose)}</b>${s.earlyClose ? ' (early close today, 1 PM New York)' : ''}` : `Opens in <b>${until(s.nextOpen)}</b> (${new Date(s.nextOpen).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })})`}</span>
    <span class="mu">US stocks trade 9:30 AM to 4 PM New York time, Monday to Friday. Crypto trades all the time.</span></div></div>
  <h2 class="sec2">Indexes</h2><div class="stats mtiles" id="ov">${d.indexes.map(tile).join('')}${d.crypto.map(tile).join('')}</div>
  ${(() => { const r = [...d.indexes, ...d.crypto].find(x => x.price != null); return r ? OD.priceLine({ source: r.source, label: r.freshness?.label || 'Last known price', at: r.at }) : '<p class="mu small-print pos-src">Prices: no data source answered just now. The tiles fill in when one does; nothing here is a live quote.</p>'; })()}
  <div class="grid" style="margin-top:12px">
    <div class="card"><h2>Sectors today</h2><div class="sectors">${d.sectors.map(x => `<a class="secrow" href="#/trade?symbol=${encodeURIComponent(x.symbol)}"><span>${H.esc(x.name)} <span class="mu" data-no-tr>${H.esc(x.symbol)}</span></span><span class="secbar"><i class="${(x.changePct || 0) >= 0 ? 'up' : 'dn'}" style="width:${Math.round(Math.abs(x.changePct || 0) / maxAbs * 100)}%"></i></span><span class="num">${x.changePct == null ? '-' : H.pct(x.changePct, 2)}</span></a>`).join('')}</div>
      <p class="mu small-print">Sector funds (SPDR) as a stand-in for each part of the market.</p></div>
    <div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">My watchlist</h2></div>
      <form id="wf" class="row" style="gap:8px;margin:10px 0"><input name="s" placeholder="Add a symbol, e.g. AMZN" style="flex:1" dir="ltr" autocomplete="off"><button class="small">Add</button></form><div class="err" id="wErr"></div>
      <div class="tablewrap"><table class="slim" id="wt">${d.watch.map(r => `<tr data-s="${H.esc(r.symbol)}"><td><a href="#/trade?symbol=${encodeURIComponent(r.symbol)}"><b data-no-tr>${H.esc(r.symbol)}</b></a></td><td class="num" data-px>${r.price == null ? '-' : fmt(r.price)}</td><td class="num" data-chg>${chg(r)}</td><td>${badge(r)}</td><td><button class="small ghost" data-rm="${H.esc(r.symbol)}" aria-label="Remove ${H.esc(r.symbol)}">×</button></td></tr>`).join('') || '<tr><td class="mu">Add symbols to follow them here.</td></tr>'}</table></div></div>
  </div>
  <div class="grid" style="margin-top:12px">
    <div class="card"><div class="row" style="justify-content:space-between"><h2>Top movers</h2><div class="chips" id="mk"><button data-v="stocks" class="${mk === 'stocks' ? 'on' : ''}">Stocks</button><button data-v="crypto" class="${mk === 'crypto' ? 'on' : ''}">Crypto</button></div></div><div id="movers"><p class="mu">Loading…</p></div></div>
    <div class="card"><div class="row" style="justify-content:space-between"><h2>Most active</h2><div class="chips" id="by"><button data-v="volume" class="${by === 'volume' ? 'on' : ''}">Volume</button><button data-v="trades" class="${by === 'trades' ? 'on' : ''}">Trades</button></div></div><div id="active"><p class="mu">Loading…</p></div></div>
  </div>
  <div class="card news"><div class="row" style="justify-content:space-between"><h2>News</h2><form id="nf" class="row"><input name="symbols" placeholder="Filter: AAPL, TSLA, BTCUSD" style="max-width:240px"><button class="small">Filter</button></form></div><div id="news"><p class="mu">Loading…</p></div></div>
  <details class="card"><summary><b>What the price labels mean</b></summary><ul class="freshlist">${Object.entries(d.labels).map(([k, v]) => `<li>${freshBadge(k)} ${H.esc(v)}</li>`).join('')}<li><span class="fresh live">Live</span> Updated by a live stream the moment a trade happens.</li></ul></details>`;
  // Two late cards, each in its own slot at the end, in a fixed order: "why it moved", then the leveraged ETFs.
  const whySlot = document.createElement('div'), sectSlot = document.createElement('div'), letfSlot = document.createElement('div'), mapSlot = document.createElement('div'), worldSlot = document.createElement('div'); view.append(whySlot, letfSlot, sectSlot, mapSlot, worldSlot);
  // Sectors in detail (SECT-01): each sector's fund and its six largest companies with the day's move. A symbol
  // already on this page (the watchlist tiles above) isn't repeated here.
  H.api('/market/categories').then(C => {
    if (!C?.categories?.length || !view.isConnected) return;
    // The market map (UX-03, S-19): every large company by sector, sized by market value, coloured by today's move.
    if (!H.$('#tmapCard', view) && TM.sectorsFor(C.categories).length) {
      const card = document.createElement('div'); card.className = 'card'; card.id = 'tmapCard';
      card.innerHTML = `<div class="row" style="justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:6px"><h2 style="margin:0">Market map</h2><span class="mu small-print">Size: market value · colour: today's move</span></div>
        <div class="tmap" id="tmap" role="group" aria-label="Market map: the largest US companies by sector"></div>${TM.legendHtml()}
        <p class="mu small-print">The ${C.categories.reduce((a, c) => a + c.companies.filter(x => x.marketCap > 0).length, 0)} largest US companies with a known market value (shares outstanding from SEC filings × today's price). Not the S&amp;P 500 itself: its exact weights are licensed. Information, not advice. Tap a box to trade it.</p>`;
      mapSlot.replaceWith(card);
      const box = H.$('#tmap', card);
      const draw = () => { const w = box.clientWidth; if (!w) return; const h = Math.round(Math.max(380, Math.min(560, w * (w < 600 ? 1.25 : 0.55)))); box.style.height = h + 'px'; box.innerHTML = TM.treemapHtml(C.categories, w, h); box.dataset.w = w; };
      draw();
      const ro = new ResizeObserver(() => { if (+box.dataset.w !== box.clientWidth) draw(); }); ro.observe(box); H.onLeave(() => ro.disconnect());
    }
    if (H.$('#sectDetail', view)) return;
    const shown = new Set((d.watch || []).map(w => w.symbol)), pc2 = x => (x == null ? '-' : (x >= 0 ? '+' : '') + (+x).toFixed(2) + '%');
    const el = document.createElement('div'); el.className = 'card'; el.id = 'sectDetail';
    el.innerHTML = `<h2>Sectors in detail</h2><p class="mu" style="margin-top:0">Each sector's fund and its largest companies today.${shown.size ? ' Your watchlist symbols are in the tiles above.' : ''}</p>
      <div class="sectgrid">${C.categories.map(c => { const cos = c.companies.filter(x => !shown.has(x.symbol)).slice(0, 6); return `<section class="sectbox"><div class="row" style="justify-content:space-between;align-items:baseline"><h3 style="margin:0"><a href="#/categories?c=${encodeURIComponent(c.name)}">${H.esc(c.name)}</a></h3>${c.etf ? `<span class="small-print"><span data-no-tr>${H.esc(c.etf)}</span> <b class="${H.cls(c.etfChangePct)}">${pc2(c.etfChangePct)}</b></span>` : ''}</div>
        <ul class="catlist">${cos.map(x => `<li><a class="cl-co" href="#/trade?symbol=${encodeURIComponent(x.symbol)}"><b data-no-tr>${H.esc(x.symbol)}</b><span class="mu">${H.esc(x.name === x.symbol ? '' : x.name)}</span></a><span class="cl-px">${x.price == null ? '-' : fmt(x.price)}</span><span class="cl-chg ${H.cls(x.changePct)}">${pc2(x.changePct)}</span><span></span></li>`).join('')}</ul></section>`; }).join('')}</div>
      <p class="mu small-print">${H.esc(C.note || '')}</p>`;
    sectSlot.replaceWith(el);
  }).catch(() => {});
  // Leveraged ETFs (LETF-01): by type, with the multiple, the underlying index, the day's move and each price's source
  // and time, under a risk note. Added at the end, so nothing above it moves while it loads.
  H.api('/market/overview/leveraged').then(L => {
    if (!L?.groups?.length || !view.isConnected || H.$('#letf', view)) return;
    const lev = x => `${x < 0 ? '−' : ''}${Math.abs(x)}×${x < 0 ? ' inverse' : ''}`, tm = t => (t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
    const el = document.createElement('div'); el.className = 'card'; el.id = 'letf';
    // Ranked by today's move (the default), or grouped by type; the choice is kept on this device.
    let mode = 'move'; try { mode = localStorage.getItem('qp_letf') === 'type' ? 'type' : 'move'; } catch {}
    const byMove = (a, b) => (b.changePct ?? -1e9) - (a.changePct ?? -1e9);
    const item = f => `<li>
        <button type="button" class="tlogo-btn" data-profile="${H.esc(f.symbol)}" aria-label="About ${H.esc(f.symbol)}"><img class="tlogo" alt="" width="18" height="18" loading="lazy" src="/logo/${encodeURIComponent(f.symbol)}"></button><a class="lf-fund" href="#/trade?symbol=${encodeURIComponent(f.symbol)}"><b data-no-tr>${H.esc(f.symbol)}</b><span class="mu">${H.esc(f.name)}</span></a>
        <span class="lf-lev pill ${f.leverage < 0 ? 'neg' : ''}">${lev(f.leverage)}</span>
        <span class="lf-chg ${H.cls(f.changePct)}">${f.changePct == null ? '-' : (f.changePct >= 0 ? '+' : '') + f.changePct.toFixed(2) + '%'}</span>
        <span class="lf-meta mu small-print">${mode === 'move' ? `${H.esc(f.group)} · ` : ''}Tracks ${H.esc(f.underlying)}${f.price == null ? '' : ` · ${fmt(f.price)} · ${freshBadge(f.freshness, f.source || '')} <span data-no-fig>${tm(f.at)}</span>`}</span></li>`;
    const ranked = () => L.groups.flatMap(g => g.funds.map(f => ({ ...f, group: g.name }))).sort(byMove);
    const draw = () => {
      el.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h2 style="margin:0">Leveraged ETFs</h2>
        <div class="chips" role="tablist" aria-label="Order">${[['move', "By today's move"], ['type', 'By type']].map(([k, t]) => `<button type="button" role="tab" aria-selected="${mode === k}" class="${mode === k ? 'on' : ''}" data-lfm="${k}">${t}</button>`).join('')}</div></div>
        <p class="banner warn" role="note"><b>High risk.</b> ${H.esc(L.risk)}</p>
        ${mode === 'move' ? `<ul class="letflist" aria-label="Leveraged ETFs by today's move">${ranked().map(item).join('')}</ul>`
          : L.groups.map(g => `<h3>${H.esc(g.name)}</h3><ul class="letflist" aria-label="${H.esc(g.name)} leveraged ETFs">${g.funds.map(f => ({ ...f, group: g.name })).sort(byMove).map(item).join('')}</ul>`).join('')}`;
      H.$$('[data-lfm]', el).forEach(b => (b.onclick = () => { mode = b.dataset.lfm; try { localStorage.setItem('qp_letf', mode); } catch {} draw(); }));
    };
    draw();
    letfSlot.replaceWith(el);
  }).catch(() => {});
  // World markets, rates and the dollar, commodities (UX-03): funds that follow each, in tiles like the indexes above.
  H.api('/market/overview/world').then(Wd => {
    if (!Wd?.groups?.length || !view.isConnected || H.$('#worldCard', view)) return;
    const el = document.createElement('div'); el.className = 'card'; el.id = 'worldCard';
    // Compact rows (a list, not tiles): name and fund, price, today's move, the price's label; two columns on wide screens.
    const wrow = r => `<li><a class="wl-row" href="#/trade?symbol=${encodeURIComponent(r.symbol)}" data-s="${H.esc(r.symbol)}"><span class="wl-n">${H.esc(r.name)} <b class="mu" data-no-tr>${H.esc(r.symbol)}</b></span><b class="wl-px num${r.price == null ? ' mu' : ''}" data-px>${r.price == null ? '—' : fmt(r.price)}</b><span class="wl-c num" data-chg>${chg(r)}</span><span class="wl-f">${badge(r)}</span></a></li>`;
    el.innerHTML = `<h2>World markets, rates and commodities</h2>${Wd.groups.map(g => `<h3 class="sec3">${H.esc(g.name)}</h3><ul class="wlist" aria-label="${H.esc(g.name)}">${g.funds.map(wrow).join('')}</ul>`).join('')}
      <p class="mu small-print">${H.esc(Wd.note)}</p>`;
    worldSlot.replaceWith(el);
  }).catch(() => {});
  // Why the market moved today (MOVE-01): the large companies whose market value changed most, and their news. Added at
  // the end, so nothing above it moves while it loads.
  H.api('/market/why').then(w => {
    if (!w || w.off || !view.isConnected || H.$('#whyMoved', view)) return;
    const el = document.createElement('div'); el.className = 'card'; el.id = 'whyMoved';
    el.innerHTML = `<h2>Why the market moved today</h2><p><b>${H.esc(w.headline)}</b></p><p class="mu">${H.esc(w.summary || '')}</p>
      ${(w.lines || []).length ? `<ul class="pw-hl">${w.lines.map(l => `<li><b data-no-tr>${link(l.symbol)}</b> <span class="${H.cls(l.changePct)}">${l.changePct >= 0 ? '+' : ''}${(+l.changePct).toFixed(2)}%</span> ${H.esc(l.text.replace(/^\S+ /, ''))}${l.news ? ` <a class="pw-news" href="${H.esc(H.safeUrl(l.news.url))}" target="_blank" rel="noopener">${H.esc(l.news.source || 'News')} ↗</a>` : ''}</li>`).join('')}</ul>` : '<p class="mu">Not enough data on the largest companies right now.</p>'}
      <p class="mu small-print">${H.esc(w.note)}</p>${H.evidenceHtml ? H.evidenceHtml(w.evidence) : ''}`;
    whySlot.replaceWith(el);
  }).catch(() => {});
  const link = sym => `<a href="#/trade?symbol=${encodeURIComponent(sym)}">${H.esc(sym)}</a>`;
  const need = '<p class="mu">Movers and most active need a market-data connection (an Alpaca account or the server\'s Alpaca data key).</p>';
  A('/data/most-actives?top=15&by=' + by).then(x => (H.$('#active', view).innerHTML = `<table><tr><th>Symbol</th><th class="num">Volume</th><th class="num">Trades</th></tr>${(x.most_actives || []).map(a => `<tr><td>${link(a.symbol)}</td><td class="num">${fmtInt(a.volume)}</td><td class="num">${fmtInt(a.trade_count)}</td></tr>`).join('')}</table>`)).catch(() => (H.$('#active', view).innerHTML = need));
  A('/data/movers?top=8&market=' + mk).then(x => (H.$('#movers', view).innerHTML = `<div class="movers">${[['Gainers', x.gainers], ['Losers', x.losers]].map(([t, l]) => `<div><h3>${t}</h3><table><tr><th>Symbol</th><th class="num">Price</th><th class="num">Change</th></tr>${(l || []).map(m => `<tr><td>${link(m.symbol)}</td><td class="num">${fmt(m.price)}</td><td class="num ${H.cls(m.percent_change)}">${H.pct(m.percent_change, 2)}</td></tr>`).join('')}</table></div>`).join('')}</div>`)).catch(() => (H.$('#movers', view).innerHTML = need));
  const loadNews = syms => A('/data/news?limit=25' + (syms ? '&symbols=' + encodeURIComponent(syms) : '')).then(n => (H.$('#news', view).innerHTML = newsHtml(n))).catch(() => (H.$('#news', view).innerHTML = '<p class="mu">News needs a market-data connection.</p>'));
  loadNews();
  H.$('#nf', view).onsubmit = e => { e.preventDefault(); loadNews(H.form(e.target).symbols.replace(/\s/g, '').toUpperCase()); };
  H.$$('#by button', view).forEach(b => (b.onclick = () => (location.hash = `#/markets?by=${b.dataset.v}&market=${mk}`)));
  H.$$('#mk button', view).forEach(b => (b.onclick = () => (location.hash = `#/markets?by=${by}&market=${b.dataset.v}`)));
  // Watchlist: add and remove.
  const syms = d.watch.map(r => r.symbol);
  const saveWatch = async list => { await H.api('/market/overview/watch', { method: 'PUT', body: { symbols: list } }); H.render(); };
  H.$('#wf', view).onsubmit = async e => { e.preventDefault(); const v = e.target.s.value.trim().toUpperCase(); if (!v) return; try { await saveWatch([...syms.filter(x => x !== v), v]); } catch (err) { H.$('#wErr', view).textContent = err.message; } };
  H.$$('[data-rm]', view).forEach(b => (b.onclick = () => saveWatch(syms.filter(x => x !== b.dataset.rm))));
  // Live: every followed price updates from the stream and is marked Live.
  const prev = Object.fromEntries([...d.indexes, ...d.crypto, ...d.watch].map(r => [r.symbol, r.prevClose]));
  live([...new Set([...d.indexes, ...d.crypto, ...d.watch].map(r => r.symbol))], u => {
    if (u.price == null) return;
    for (const el of H.$$(`[data-s="${CSS.escape(u.symbol)}"]`, view)) {
      const px = H.$('[data-px]', el), old = +px.dataset.v; px.textContent = fmt(u.price); px.dataset.v = u.price; px.classList.remove('mu'); flash(px, u.price, old);
      const pc = prev[u.symbol]; if (pc) { const c = u.price - pc; H.$('[data-chg]', el).innerHTML = `<span class="${H.cls(c)}">${c >= 0 ? '+' : ''}${fmt(c)} (${H.pct(c / pc * 100, 2)})</span>`; } else if (H.$('[data-chg] .small-print', el)) H.$('[data-chg]', el).innerHTML = '<span class="mu">-</span>';
      const f = H.$('[data-fresh]', el); if (f) { f.className = 'fresh live'; f.textContent = 'Live'; f.title = `Live stream${u.source ? ' · ' + u.source : ''}`; }
    }
  });
}

// =====================================================================
// Options: chain with Greeks/IV, single-leg and multi-leg order builder
// =====================================================================
async function options(view, q) {
  // This builder runs on an Alpaca account; the Options desk works with practice money too.
  if (!(await A('/status').catch(() => null))?.active) { location.replace('#/options' + (q.get('underlying') ? '?underlying=' + encodeURIComponent(q.get('underlying')) : '')); return; }
  const s = await needConnection(view, 'Options chain');
  if (!s) return;
  const und = (q.get('underlying') || 'AAPL').toUpperCase();
  view.innerHTML = `<div class="row" style="justify-content:space-between"><h1>Spread builder</h1>
    <form id="uf" class="row"><label>Underlying<input name="u" value="${H.esc(und)}" style="max-width:120px"></label><label>Expiration<select name="exp" id="exp"><option>Loading…</option></select></label><button>Load</button></form></div>
  <p class="mu" id="spot"></p>
  <div class="cols"><div class="card tablewrap" id="chain"><p class="mu">Loading…</p></div>
    <div class="card" id="builder"></div></div>
  <div class="actionbar" id="legBar" hidden><button id="legGo"></button></div>`;
  const legs = [];
  let spot = null;
  A('/data/snapshots?symbols=' + und).then(sn => { spot = sn[und]?.price; if (spot) H.$('#spot', view).innerHTML = `${H.esc(und)} last <b>${fmt(spot)}</b> <span class="${H.cls(sn[und].changePct)}">${H.pct(sn[und].changePct, 2)}</span>. Click a bid to sell or an ask to buy; add 2-4 legs for a spread.`; }).catch(() => {});
  const all = await A('/data/options/' + encodeURIComponent(und)).catch(e => ({ error: e.message }));
  if (all.error) { H.$('#chain', view).innerHTML = `<p class="err">${H.esc(all.error)}</p>`; return; }
  const sel = H.$('#exp', view);
  const exp = q.get('exp') && all.expirations.includes(q.get('exp')) ? q.get('exp') : all.expirations[0];
  sel.innerHTML = all.expirations.map(e => `<option ${e === exp ? 'selected' : ''}>${e}</option>`).join('') || '<option value="">No contracts in the next 75 days</option>';
  H.$('#uf', view).onsubmit = e => { e.preventDefault(); const f = H.form(e.target); location.hash = `#/optionschain?underlying=${encodeURIComponent(f.u.toUpperCase())}${f.u.toUpperCase() === und && f.exp ? '&exp=' + f.exp : ''}`; };
  sel.onchange = () => (location.hash = `#/optionschain?underlying=${und}&exp=${sel.value}`);
  if (!exp) { H.$('#chain', view).innerHTML = '<p class="mu">No option contracts found.</p>'; return; }
  const chain = all.contracts.some(c => c.expiration === exp && c.greeks) ? all : await A(`/data/options/${encodeURIComponent(und)}?expiration=${exp}`);
  const rows = {};
  for (const c of chain.contracts.filter(c => c.expiration === exp)) (rows[c.strike] ||= {})[c.type] = c;
  const g = (c, k, d = 2) => (c?.greeks?.[k] != null ? fmt(c.greeks[k], d) : '-');
  const half = (c, t) => !c ? `<td colspan="5" class="mu ${t}">-</td>` :
    `<td class="num pick ${t}" data-sym="${c.symbol}" data-side="sell" title="Sell at bid">${fmt(c.bid)}</td><td class="num pick ${t}" data-sym="${c.symbol}" data-side="buy" title="Buy at ask">${fmt(c.ask)}</td><td class="num ${t}">${c.iv != null ? fmt(c.iv * 100, 1) + '%' : '-'}</td><td class="num ${t}">${g(c, 'delta')}</td><td class="num ${t}">${g(c, 'theta', 3)}</td>`;
  H.$('#chain', view).innerHTML = `<table class="chain"><tr><th colspan="5" style="text-align:center">Calls</th><th></th><th colspan="5" style="text-align:center">Puts</th></tr>
    <tr><th class="num">Bid</th><th class="num">Ask</th><th class="num">IV</th><th class="num">Δ</th><th class="num">Θ</th><th style="text-align:center">Strike</th><th class="num">Bid</th><th class="num">Ask</th><th class="num">IV</th><th class="num">Δ</th><th class="num">Θ</th></tr>
    ${Object.keys(rows).map(Number).sort((a, b) => a - b).map(k => `<tr class="${spot && k < spot ? 'itm' : ''} ${spot && k > spot ? 'itmp' : ''}">${half(rows[k].call, 'call')}<td class="strike">${fmt(k)}</td>${half(rows[k].put, 'put')}</tr>`).join('')}</table>
    <p class="mu" style="font-size:var(--t-xs)">Shaded cells are in the money. Greeks and IV from Alpaca's options data feed.</p>`;
  const byS = Object.fromEntries(chain.contracts.map(c => [c.symbol, c]));
  const drawBuilder = () => {
    const b = H.$('#builder', view), lb = H.$('#legBar', view);
    lb.hidden = !legs.length || innerWidth > 1100;
    H.$('#legGo', view).textContent = `${legs.length} leg${legs.length === 1 ? '' : 's'} selected · Review order ↓`;
    H.$('#legGo', view).onclick = () => b.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const net = legs.reduce((a, l) => a + (l.side === 'buy' ? 1 : -1) * l.ratio * ((byS[l.symbol]?.bid + byS[l.symbol]?.ask) / 2 || 0), 0);
    b.innerHTML = `<h2>Order builder</h2>${legs.length ? '' : '<p class="mu">Click a bid or ask in the chain to add a leg.</p>'}
      ${legs.map((l, i) => { const c = byS[l.symbol]; return `<div class="row" style="align-items:center;margin-bottom:6px"><span class="${l.side === 'buy' ? 'pos' : 'neg'}" style="flex:1">${l.side.toUpperCase()} ${l.ratio}× ${c ? `${c.expiration} ${fmt(c.strike)} ${c.type}` : H.esc(l.symbol)}</span><input type="number" min="1" step="1" value="${l.ratio}" data-ratio="${i}" style="width:60px;margin:0"><button class="small ghost" data-rm="${i}">✕</button></div>`; }).join('')}
      ${legs.length ? `<form id="of"><div class="row"><label>${legs.length > 1 ? 'Spreads' : 'Contracts'}<input name="qty" type="number" min="1" step="1" value="1" required></label><label>Type<select name="type"><option value="limit">Limit</option><option value="market">Market</option></select></label></div>
        <label>Limit price ${legs.length > 1 ? '(net; negative = credit)' : ''}<input name="limit_price" type="number" step="0.01" value="${(legs.length > 1 ? net : Math.abs(net)).toFixed(2)}"></label>
        <p class="mu" style="font-size:var(--t-sm)">Mid ${net >= 0 ? 'debit' : 'credit'} ≈ ${usd(Math.abs(net) * 100)} per ${legs.length > 1 ? 'spread' : 'contract'}</p>
        <button style="width:100%">Review order</button><div class="err"></div></form>` : ''}`;
    H.$$('[data-rm]', b).forEach(x => (x.onclick = () => { legs.splice(+x.dataset.rm, 1); drawBuilder(); }));
    H.$$('[data-ratio]', b).forEach(x => (x.onchange = () => { legs[+x.dataset.ratio].ratio = Math.max(1, Math.trunc(+x.value || 1)); drawBuilder(); }));
    const of = H.$('#of', b);
    if (of) H.act(H.$('button', of), async () => {
      const f = H.form(of);
      const body = legs.length === 1
        ? { symbol: legs[0].symbol, side: legs[0].side, qty: f.qty * legs[0].ratio, type: f.type, limit_price: f.type === 'limit' ? f.limit_price : undefined, time_in_force: 'day' }
        : { order_class: 'mleg', qty: f.qty, type: f.type, limit_price: f.type === 'limit' ? f.limit_price : undefined, legs: legs.map(l => ({ symbol: l.symbol, side: l.side, ratio_qty: l.ratio })) };
      const desc = legs.map(l => `${l.side} ${l.ratio}× ${H.esc(l.symbol)}`).join('<br>');
      const { optionCheck, checkHtml } = await import('../option-check.js'), check = await optionCheck(H.api, legs.map(l => ({ symbol: l.symbol, side: l.side, qty: l.ratio * f.qty })));
      if (!(await confirmBox('Review options order', `<p>${desc}</p>${checkHtml(check)}<p><b>${f.qty} × ${f.type}${f.type === 'limit' ? ' @ ' + f.limit_price : ''}</b> · DAY</p><p class="mu">Options can expire worthless. Max loss on long options is the premium paid.</p>`, 'Place order'))) return;
      const r = await A('/orders', { body });
      legs.length = 0; setTimeout(drawBuilder, 1500);
      return `Order ${r.status}`;
    });
  };
  H.$('#chain', view).onclick = e => {
    const td = e.target.closest('td.pick'); if (!td) return;
    if (legs.length >= 4) return alert('Up to 4 legs');
    const ex = legs.find(l => l.symbol === td.dataset.sym);
    if (ex) ex.side = td.dataset.side; else legs.push({ symbol: td.dataset.sym, side: td.dataset.side, ratio: 1 });
    drawBuilder();
  };
  drawBuilder();
}

// =====================================================================
// Watchlists: create, rename, delete; add/remove symbols; live prices
// =====================================================================
// Lists kept on Brightolio work with every account (src/market/watchlists.js); with an Alpaca account connected, the
// lists saved there show beside them.
async function watchlists(view, q) {
  const [own, alp] = await Promise.all([H.api('/watchlists'), A('/status').then(s => (s.active ? A('/watchlists') : [])).catch(() => [])]);
  const lists = [...own, ...(alp || [])], id = lists.some(w => w.id === q.get('id')) ? q.get('id') : lists[0].id;
  const mine = own.some(w => w.id === id), base = (mine ? '/watchlists/' : '/alpaca/watchlists/') + encodeURIComponent(id), fixed = id === 'main';
  view.innerHTML = `<div class="row" style="justify-content:space-between"><h1>Watchlists</h1><form id="nw" class="row"><input name="name" placeholder="New watchlist name" aria-label="New watchlist name" maxlength="64" required style="max-width:220px"><button class="small">Create</button></form></div>
    <div class="err" id="nwErr"></div>
    <div class="chips" style="margin-bottom:12px">${lists.map(w => `<button type="button" data-id="${H.esc(w.id)}" class="${w.id === id ? 'on' : ''}" aria-pressed="${w.id === id}">${H.esc(w.name)}${w.own ? '' : ' · Alpaca'}</button>`).join('')}</div>
    <div id="wl"></div>`;
  H.$('#nw', view).onsubmit = async e => { e.preventDefault(); try { const w = await H.api('/watchlists', { body: H.form(e.target) }); location.hash = '#/watchlists?id=' + w.id; } catch (err) { H.$('#nwErr', view).textContent = err.message; } };
  H.$$('.chips [data-id]', view).forEach(b => (b.onclick = () => (location.hash = '#/watchlists?id=' + encodeURIComponent(b.dataset.id))));
  const w = mine ? own.find(x => x.id === id) : await H.api(base);
  const syms = (w.assets || []).map(a => a.symbol);
  const box = H.$('#wl', view);
  box.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between"><h2>${H.esc(w.name)}</h2>${fixed ? '<span class="mu small-print">Also on Market overview</span>' : '<div class="row"><button class="small ghost" id="ren">Rename</button><button class="small danger" id="del">Delete</button></div>'}</div>
    <form id="add" class="row"><input name="symbol" placeholder="Add symbol (AAPL, BTC/USD)" aria-label="Add a symbol" autocomplete="off" required style="max-width:240px"><button class="small">Add</button></form><div class="err" id="wlErr"></div>
    ${syms.length ? `<div class="tablewrap"><table class="wltable"><tr><th>Symbol</th><th class="num">Last</th><th class="num">Today</th><th>30 days</th><th>Price source</th><th></th></tr>
    ${syms.map(s => `<tr data-s="${H.esc(s)}"><td><a href="#/trade?symbol=${encodeURIComponent(s)}"><b data-no-tr>${H.esc(s)}</b></a></td><td class="num" data-px>${SK}</td><td class="num" data-chg>${SK}</td><td class="fx-sparkcell" data-spark><span class="fx-sk wide"></span></td><td data-src>${SK}</td>
      <td><a class="btnlink" href="#/chart?symbol=${encodeURIComponent(s)}">Chart</a> <a class="btnlink" href="#/trade?symbol=${encodeURIComponent(s)}">Trade</a> <button type="button" class="small ghost" data-rm="${H.esc(s)}" aria-label="Remove ${H.esc(s)}">Remove</button></td></tr>`).join('')}</table></div>`
      : '<div class="empty"><b>This list is empty.</b> <span class="mu">Add a symbol above, or find one with a</span> <a href="#/scanner">scanner →</a></div>'}</div>`;
  const row = sym => H.$(`tr[data-s="${CSS.escape(sym)}"]`, box), prev = {};
  const change = (r, pct) => { const c = H.$('[data-chg]', r); c.textContent = pct == null ? '-' : H.pct(pct, 2); c.className = 'num ' + H.cls(pct); };
  // Every price carries its source and how fresh it is; without one the row says so instead of showing a number.
  const put = d => d.forEach(p => { const r = row(p.symbol); if (!r) return; prev[p.symbol] = p.prevClose;
    H.$('[data-px]', r).textContent = p.price == null ? '-' : fmt(p.price); change(r, p.price == null ? null : p.changePct);
    H.$('[data-src]', r).innerHTML = p.error || p.price == null ? `<span class="mu small-print">${H.esc(p.error || 'No price yet')}</span>` : freshBadge(p.freshness, p.source || '');
    if (p.closes) H.$('[data-spark]', r).innerHTML = FX.sparkline(p.closes, { label: `${p.symbol}, last 30 days` }) || '<span class="mu">-</span>'; });
  const prices = async () => {
    if (mine) return put(await H.api(base + '/prices'));
    put(await H.api('/market/overview/quotes?symbols=' + encodeURIComponent(syms.slice(0, 30).join(','))));
    const b = await A(`/data/bars?symbols=${encodeURIComponent(syms.join(','))}&timeframe=1Day&start=${new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10)}`).catch(() => ({}));
    for (const s of syms) { const c = H.$('[data-spark]', row(s)); if (c) c.innerHTML = FX.sparkline((b[s] || []).slice(-30).map(x => x.c), { label: `${s}, last 30 days` }) || '<span class="mu">-</span>'; }
  };
  if (syms.length) {
    prices().catch(e => { H.$('#wlErr', box).textContent = e.message; }).finally(() => { for (const c of box.querySelectorAll('td .fx-sk')) c.replaceWith('-'); });
    const wlLive = live(syms.slice(0, LP.MAX), u => { const r = row(u.symbol); if (!r || u.price == null) return; const el = H.$('[data-px]', r), old = +el.textContent.replace(/,/g, ''); el.textContent = fmt(u.price); flash(el, u.price, old); if (prev[u.symbol]) change(r, (u.price / prev[u.symbol] - 1) * 100); });
    liveRows(syms.map(row).filter(Boolean), r => r.dataset.s, wlLive);
  }
  H.$('#add', box).onsubmit = async e => { e.preventDefault(); try { await H.api(base + '/assets', { body: H.form(e.target) }); H.render(); } catch (err) { H.$('#wlErr', box).textContent = err.message; } };
  H.$$('[data-rm]', box).forEach(b => H.act(b, async () => { await H.api(`${base}/assets/${encodeURIComponent(b.dataset.rm)}`, { method: 'DELETE' }); H.render(); return ''; }));
  if (fixed) return;
  H.$('#ren', box).onclick = async () => { const f = await formBox('Rename watchlist', `<label>Name<input name="name" value="${H.esc(w.name)}" required></label>`); if (f) { await H.api(base, { body: f, method: 'PUT' }); H.render(); } };
  H.$('#del', box).onclick = async () => { if (await confirmBox('Delete watchlist?', `<p>Delete <b>${H.esc(w.name)}</b>?</p>`, 'Delete', true)) { await H.api(base, { method: 'DELETE' }); location.hash = '#/watchlists'; } };
}

// =====================================================================
// Calendar & events: clock, trading days, corporate actions
// =====================================================================
async function calendar(view, q) {
  const ym = /^\d{4}-\d{2}$/.test(q.get('m') || '') ? q.get('m') : new Date().toISOString().slice(0, 7);
  const sym = (q.get('symbol') || '').toUpperCase();
  const mon = await H.api('/events/month?ym=' + ym).catch(e => ({ error: e.message, ipos: [], earnings: [], actions: [] }));
  const conn = await A('/status').then(s => !!(s.active && !(s.active.type === 'broker' && s.broker.account?.status !== 'ACTIVE'))).catch(() => false);
  const [clock, days, ann] = conn ? await Promise.all([A('/clock').catch(() => null), A('/calendar').catch(() => []), A('/announcements' + (sym ? '?symbol=' + encodeURIComponent(sym) : '')).catch(e => ({ error: e.message }))]) : [null, [], null];
  const shift = k => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + k, 1)); return d.toISOString().slice(0, 7); };
  const held = new Set(mon.held || []);
  // Everything on each day of the month.
  const byDay = {};
  const add = (d, e) => { (byDay[d] ||= []).push(e); };
  (mon.earnings || []).forEach(e => add(e.date, { k: held.has(e.symbol) ? 'earn held' : 'earn', t: e.symbol, d: `${e.symbol} earnings${e.when ? ' ' + e.when : ''}${e.epsEstimate != null ? ` · EPS est. $${(+e.epsEstimate).toFixed(2)}` : ''}`, link: e.symbol }));
  (mon.ipos || []).forEach(i => add(i.date, { k: 'ipo', t: i.symbol || i.name, d: `IPO: ${i.name}${i.symbol ? ` (${i.symbol})` : ''}${i.exchange ? ' on ' + i.exchange : ''}${i.price ? ' · $' + i.price : ''}${i.status ? ' · ' + i.status : ''}`, link: i.symbol }));
  (mon.actions || []).forEach(a => add(a.date, { k: a.type === 'dividend' || /div/i.test(a.type) ? 'div' : 'split', t: a.symbol, d: `${a.symbol} ${a.type}${a.detail ? ' ' + a.detail : ''} (ex-date)`, link: a.symbol }));
  const open = mon.tradingDays ? new Map(mon.tradingDays.map(d => [d.date, d])) : null;
  const first = new Date(ym + '-01T12:00:00Z'), lead = first.getUTCDay(), last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const today = new Date().toLocaleDateString('en-CA');
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<div class="cal-d out"></div>');
  for (let d = 1; d <= last; d++) {
    const ds = `${ym}-${String(d).padStart(2, '0')}`, wd = (lead + d - 1) % 7, ev = byDay[ds] || [];
    const tday = open && open.get(ds), closed = open && wd > 0 && wd < 6 && !tday, early = tday && tday.close < '16:00';
    cells.push(`<button type="button" class="cal-d${wd === 0 || wd === 6 ? ' wkend' : ''}${ds === today ? ' today' : ''}${closed ? ' closed' : ''}" data-day="${ds}"><span class="n">${d}</span>
      ${closed ? '<span class="tag hol">Closed</span>' : early ? '<span class="tag early">Early close</span>' : ''}
      ${ev.slice(0, 3).map(e => `<span class="ev ${e.k}" data-no-tr>${H.esc(e.t)}</span>`).join('')}${ev.length > 3 ? `<span class="more">+${ev.length - 3}</span>` : ''}</button>`);
  }
  const title = new Date(ym + '-15T12:00:00Z').toLocaleDateString([], { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const early = d => d.close && d.close < '16:00';
  view.innerHTML = `<div class="pagehead"><div><h1>📅 Calendar & events</h1><p class="mu" style="margin:4px 0 0">Earnings, IPOs, dividends, splits and market holidays for the month.</p></div></div>
  <div class="card">
    <div class="row cal-head"><a href="#/calendar?m=${shift(-1)}"><button type="button" class="ghost small" aria-label="Previous month">‹</button></a><h2 style="margin:0;min-width:180px;text-align:center">${H.esc(title)}</h2><a href="#/calendar?m=${shift(1)}"><button type="button" class="ghost small" aria-label="Next month">›</button></a>
      ${ym !== today.slice(0, 7) ? `<a href="#/calendar"><button type="button" class="ghost small">Today</button></a>` : ''}</div>
    <div class="cal-legend"><span><i class="ev earn held"></i>Earnings (you own it)</span><span><i class="ev earn"></i>Earnings</span><span><i class="ev ipo"></i>IPO</span><span><i class="ev div"></i>Dividend</span><span><i class="ev split"></i>Split or other action</span></div>
    ${mon.enabled === false ? `<p class="banner">${H.me()?.role === 'admin' ? 'Earnings dates and IPOs appear once FINNHUB_API_KEY is in Admin → Keys.' : 'Earnings dates and IPOs are not available right now.'}</p>` : mon.error ? `<p class="err">${H.esc(mon.error)}</p>` : ''}
    <div class="cal" dir="ltr">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<div class="cal-w">${d}</div>`).join('')}${cells.join('')}</div>
    <div id="calDay"></div>
    ${!conn ? '<p class="mu" style="font-size:var(--t-xs)">Connect an Alpaca account to add market holidays, early closes, dividends and splits.</p>' : ''}</div>
  ${conn && clock ? `<div class="card"><div class="stats"><div class="stat"><span>Market</span><b class="${clock.is_open ? 'pos' : ''}">${clock.is_open ? 'Open' : 'Closed'}</b></div>
    <div class="stat"><span>Next open</span><b style="font-size:var(--t-md)">${new Date(clock.next_open).toLocaleString()}</b></div><div class="stat"><span>Next close</span><b style="font-size:var(--t-md)">${new Date(clock.next_close).toLocaleString()}</b></div></div></div>
  <div class="grid">
    <div class="card tablewrap"><h2>Trading days (next 30 days)</h2><table><tr><th>Date</th><th>Open</th><th>Close</th><th></th></tr>
      ${days.map(d => `<tr><td>${new Date(d.date + 'T12:00:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}</td><td>${H.esc(d.open)}</td><td>${H.esc(d.close)}</td><td>${early(d) ? '<span class="pill warn">Early close</span>' : ''}</td></tr>`).join('')}</table>
      <p class="mu" style="font-size:var(--t-xs)">Days not listed are market holidays or weekends. Times are New York time.</p></div>
    <div class="card tablewrap"><div class="row" style="justify-content:space-between"><h2>Corporate actions</h2><form id="cf" class="row"><input name="symbol" value="${H.esc(sym)}" placeholder="Symbol" style="max-width:110px"><button class="small">Filter</button></form></div>
      ${ann?.error ? `<p class="err">${H.esc(ann.error)}</p>` : `<table><tr><th>Symbol</th><th>Type</th><th>Ex-date</th><th>Payable</th><th>Details</th></tr>
      ${(ann || []).map(a => `<tr><td><a href="#/trade?symbol=${encodeURIComponent(a.initiating_symbol || a.target_symbol || '')}">${H.esc(a.initiating_symbol || a.target_symbol || '')}</a></td><td>${H.esc(a.ca_type)}${a.ca_sub_type ? ' · ' + H.esc(a.ca_sub_type) : ''}</td><td>${H.esc(a.ex_date || '-')}</td><td>${H.esc(a.payable_date || '-')}</td>
        <td>${a.cash ? '$' + H.esc(a.cash) + '/sh' : a.new_rate && a.old_rate ? H.esc(a.new_rate) + ':' + H.esc(a.old_rate) : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="mu">No announcements in this window.</td></tr>'}</table>`}
      <p class="mu" style="font-size:var(--t-xs)">Dividends, splits, mergers and spinoffs announced from 30 days ago to 60 days ahead.</p></div>
  </div>` : ''}`;
  const showDay = ds => {
    const ev = byDay[ds] || [];
    H.$$('.cal-d', view).forEach(c => c.classList.toggle('sel', c.dataset.day === ds));
    H.$('#calDay', view).innerHTML = `<h3 style="margin:16px 0 6px">${new Date(ds + 'T12:00:00Z').toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })}</h3>${ev.length ? `<ul class="cal-list">${ev.map(e => `<li><i class="ev ${e.k}"></i><span data-no-tr>${H.esc(e.d)}</span>${e.link ? ` <a href="#/trade?symbol=${encodeURIComponent(e.link)}">Trade</a>` : ''}</li>`).join('')}</ul>` : '<p class="mu">Nothing scheduled.</p>'}`;
  };
  H.$$('.cal-d[data-day]', view).forEach(c => (c.onclick = () => showDay(c.dataset.day)));
  const firstEv = Object.keys(byDay).filter(d => d >= today).sort()[0];
  if (ym === today.slice(0, 7)) showDay(today); else if (firstEv) showDay(firstEv);
  if (H.$('#cf', view)) H.$('#cf', view).onsubmit = e => { e.preventDefault(); location.hash = '#/calendar?symbol=' + encodeURIComponent(H.form(e.target).symbol.trim()); };
}
