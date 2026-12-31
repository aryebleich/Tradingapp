// Marketing pages: app links, live demo backtest and the contact form.
// window.QP.api is '' when served by the app itself, or the app's URL on the GitHub Pages copy.
// HOME-01: nothing is imported up front. A file that fails to download once (a restart, a weak signal) would otherwise stop the whole
// page: no sign-up buttons, no prices. The demo brings its own files when it runs, and the small requests are tried again.
import('./error-report.js').catch(() => {}); // ERR-02
let backtest, projectAnnual, warmupFor, PRESETS, rng, CHART_STATES, chartStates;
const demoFiles = async () => { ({ backtest, projectAnnual, warmupFor, PRESETS, rng } = await import('./engine.js')); ({ CHART_STATES, chartStates } = await import('./chartstates.js')); };
const getJson = async (url, waits = [800, 2500, 6000]) => {
  for (let i = 0; ; i++) {
    try { const r = await fetch(url); if (r.ok) return await r.json(); if (r.status < 500 || i >= waits.length) return null; } catch (e) { if (i >= waits.length) throw e; }
    await new Promise(done => setTimeout(done, waits[i]));
  }
};

const API = (window.QP && window.QP.api) ?? '';
const standalone = window.QP?.standalone && !API;
const $ = s => document.querySelector(s);

// Referral links (/?ref=CODE) carry the code into sign-up, also across to the app's own domain.
let ref = new URLSearchParams(location.search).get('ref');
if (ref && /^[a-z0-9]{6,12}$/.test(ref)) { try { localStorage.setItem('qp_ref', ref); } catch {} }
else { try { ref = localStorage.getItem('qp_ref'); } catch { ref = null; } }
// Server-only pages (/stocks): on the static Pages copy they fall back to the features page.
for (const a of document.querySelectorAll('a[data-srv]')) if (!standalone) a.href = `${API}${a.dataset.srv}`;
for (const a of document.querySelectorAll('a[data-app]')) a.href = standalone ? 'contact.html' : `${API || '.'}/app${ref ? '?ref=' + ref : ''}${a.dataset.app}`;

async function post(path, body) {
  const r = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'qp' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Request failed');
  return d;
}
const pct = x => (isFinite(x) ? (x > 0 ? '+' : '') + x.toFixed(1) + '%' : '-');
const cls = x => (x > 0 ? 'pos' : x < 0 ? 'neg' : '');

// Same colors and meaning as the app's equity chart (see chartstates.js).
const YI_STATES = { high: 'נייער שפיץ', pullback: 'געווינס, אונטער זיין שפיץ', recover: 'פארלוסט, ערהוילט זיך', loss: 'פארלוסט, פאלט' };
function draw(canvas, series, base, compare) {
  const dpr = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const g = canvas.getContext('2d'); g.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement), C = k => css.getPropertyValue(k).trim();
  const vals = [...series, ...compare, base];
  let lo = Math.min(...vals), hi = Math.max(...vals); if (hi === lo) hi += 1;
  const X = i => 6 + (i / (series.length - 1)) * (w - 12), Y = v => 6 + (1 - (v - lo) / (hi - lo)) * (h - 12), yb = Y(base);
  g.strokeStyle = C('--mu'); g.globalAlpha = 0.6; g.beginPath(); compare.forEach((v, i) => (i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)))); g.stroke(); g.globalAlpha = 1;
  const states = chartStates(series, base), runs = [];
  for (let i = 1; i < series.length; i++) { const r = runs[runs.length - 1]; if (r && r.st === states[i]) r.to = i; else runs.push({ st: states[i], from: i - 1, to: i }); }
  for (const r of runs) {
    const col = CHART_STATES[r.st].color;
    g.beginPath(); g.moveTo(X(r.from), yb); for (let i = r.from; i <= r.to; i++) g.lineTo(X(i), Y(series[i])); g.lineTo(X(r.to), yb); g.closePath(); g.fillStyle = col + '24'; g.fill();
    g.beginPath(); for (let i = r.from; i <= r.to; i++) (i === r.from ? g.moveTo(X(i), Y(series[i])) : g.lineTo(X(i), Y(series[i]))); g.lineWidth = 2; g.lineJoin = 'round'; g.strokeStyle = col; g.stroke();
  }
  let el = canvas.nextElementSibling;
  if (!el?.classList.contains('chartlegend')) { el = document.createElement('div'); el.className = 'chartlegend'; canvas.after(el); }
  const yi = document.documentElement.lang === 'yi', used = new Set(states.slice(1));
  el.innerHTML = Object.entries(CHART_STATES).filter(([k]) => used.has(k)).map(([k, v]) => `<span><i style="background:${v.color}"></i>${yi ? YI_STATES[k] : v.label}</span>`).join('');
}

// Offline fallback: seeded random-walk prices so the demo always works.
function synthetic(symbol) {
  const seed = [...symbol].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0, rand = rng(seed);
  const p = []; let px = 100, mu = 0.0004, vol = 0.012;
  for (let i = 0; i < 2600; i++) {
    if (i % 250 === 0) { mu = 0.0004 + (rand() - 0.5) * 0.0016; vol = 0.008 + rand() * 0.015; }
    px *= Math.exp(mu + vol * Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand()));
    p.push(px);
  }
  return p;
}

// The demo writes its own labels; on the Yiddish page they come from here.
const DEMO_YI = {
  'Strategy return': 'סטראטעגיע רעזולטאט', 'Buy & hold': 'קויפן און האלטן', 'Max drawdown': 'גרעסטער אראפגאנג', 'Sharpe': 'Sharpe',
  'Typical year (projected)': 'א טיפישער יאר (פראיעקטירט)', 'Chance of a losing year': 'שאנס פון א פארלוסט יאר',
  'Simulated prices (live data unavailable). Grey line: buy & hold.': 'סימולירטע פרייזן (לייוו דאטן נישט צו באקומען). גרויע ליניע: קויפן און האלטן.',
  '{s} daily data since 2015. Grey line: buy & hold. Hypothetical results.': '{s} טעגליכע דאטן זינט 2015. גרויע ליניע: קויפן און האלטן. היפאטעטישע רעזולטאטן.',
};
const L = s => (document.documentElement.lang === 'yi' && DEMO_YI[s]) || s;
async function runDemo(e) {
  e?.preventDefault();
  const f = new FormData($('#demoForm')), symbol = String(f.get('symbol') || 'SPY').toUpperCase(), preset = f.get('preset');
  const btn = $('#demoForm button'); btn.disabled = true; $('#demoErr').textContent = '';
  let r;
  try { await demoFiles(); } catch { $('#demoErr').textContent = 'The example did not load. Refresh the page to try again.'; btn.disabled = false; return; }
  try {
    if (standalone) throw new Error('offline');
    r = await post('/api/public/backtest', { symbol, preset });
  } catch (err) {
    if (err.message !== 'offline' && !/fetch|network|Failed/i.test(err.message)) { $('#demoErr').textContent = err.message; btn.disabled = false; return; }
    const p = synthetic(symbol), cfg = { ...PRESETS[preset], capital: 10000 }, b = backtest(p, cfg, warmupFor(cfg), p.length);
    const step = Math.max(1, Math.floor(b.eq.length / 200));
    r = { symbol, source: 'synthetic', m: b.m, projection: projectAnnual(b.eq), curve: b.eq.filter((_, i) => i % step === 0), bh: b.bh.filter((_, i) => i % step === 0) };
  }
  if ($('#demoOut')) $('#demoOut').hidden = false;
  draw($('#demoChart'), r.curve, 10000, r.bh);
  const m = r.m, p = r.projection || {};
  $('#demoStats').innerHTML = [
    ['Strategy return', `<b class="${cls(m.ret)}">${pct(m.ret)}</b>`], ['Buy & hold', `<b class="${cls(m.bh)}">${pct(m.bh)}</b>`],
    ['Max drawdown', `<b class="neg">-${m.dd.toFixed(1)}%</b>`], ['Sharpe', `<b>${isFinite(m.sharpe) ? m.sharpe.toFixed(2) : '-'}</b>`],
    ['Typical year (projected)', `<b class="${cls(p.median)}">${pct(p.median)}</b>`], ['Chance of a losing year', `<b>${isFinite(p.probLoss) ? p.probLoss.toFixed(0) + '%' : '-'}</b>`],
  ].map(([k, v]) => `<div class="stat"><span>${L(k)}</span>${v}</div>`).join('');
  $('#demoSrc').textContent = r.source === 'synthetic' ? L('Simulated prices (live data unavailable). Grey line: buy & hold.') : L('{s} daily data since 2015. Grey line: buy & hold. Hypothetical results.').replace('{s}', r.symbol);
  btn.disabled = false;
}
if ($('#demoForm')) { $('#demoForm').addEventListener('submit', runDemo); if (!('wait' in $('#demoForm').dataset)) runDemo(); } // a company page waits for the button

const cf = $('#contactForm');
if (cf) cf.addEventListener('submit', async e => {
  e.preventDefault();
  const out = $('#contactErr'), btn = cf.querySelector('button');
  btn.disabled = true; out.className = 'err'; out.textContent = '';
  try {
    let page = location.pathname; try { const r = new URL(document.referrer); if (r.origin === location.origin) page = r.pathname; } catch { /* opened directly */ } // the page before this one, without anything after the address
    await post('/api/public/contact', { ...Object.fromEntries(new FormData(cf)), page });
    cf.reset(); out.className = 'ok'; out.textContent = 'Thanks, your message was sent. We will reply by email.';
  } catch (err) { out.textContent = standalone ? 'Messaging is not available yet. Please try again soon.' : err.message; }
  btn.disabled = false;
});

// Prices: only what the owner entered in Admin → Prices (/api/public/prices). Without a price a card says so.
const priceText = p => new Intl.NumberFormat('en-US', { style: 'currency', currency: p.currency }).format(p.amount);
if (document.querySelector('.plan .price[data-plan], .cpacks [data-pack]')) getJson(API + '/api/public/prices').then(d => {
  const yearlyOn = () => document.querySelector('#billing button.on')?.dataset.i === 'y';
  document.querySelectorAll('.plan .price[data-plan]').forEach(el => {
    const p = d?.plans?.[el.dataset.plan], m = p?.month, y = p?.year;
    el.dataset.m = m ? priceText(m) : '—'; el.dataset.y = y ? priceText(y) : '—';
    el.firstChild.textContent = yearlyOn() ? el.dataset.y : el.dataset.m;
    if (!m && !y) el.title = 'Price not set yet';
  });
  document.querySelectorAll('.cpacks [data-pack]').forEach(li => { const p = d?.packs?.find(x => x.id === li.dataset.pack)?.price; li.hidden = !p; if (p) { li.querySelector('em').textContent = priceText(p); li.closest('.credits').hidden = false; } });
}).catch(() => {});

// Pricing: monthly / yearly switch.
const billing = $('#billing');
if (billing) billing.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const yearly = b.dataset.i === 'y';
  billing.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.plan .price[data-m]').forEach(p => {
    p.firstChild.textContent = yearly ? p.dataset.y : p.dataset.m;
    const s = p.querySelector('small'); s.textContent = yearly ? s.dataset.y : s.dataset.m;
  });
});

// Phones: the sticky "Start free trial" bar appears once the hero's own buttons are off screen.
const sticky = document.querySelector('.stickycta'), heroCta = document.querySelector('.hero .cta');
if (sticky && heroCta && 'IntersectionObserver' in window)
  new IntersectionObserver(([e]) => sticky.classList.toggle('show', !e.isIntersecting && e.boundingClientRect.top < 0)).observe(heroCta);

// Tabs: the "What do you want to do?" picker, use cases (with previous / next) and FAQ topics.
for (const box of document.querySelectorAll('[data-tabs]')) {
  const tabs = [...box.querySelectorAll('[role=tab]')], panels = [...box.querySelectorAll('[role=tabpanel]')], count = box.querySelector('[data-count]');
  const current = () => Math.max(0, tabs.findIndex(t => t.getAttribute('aria-selected') === 'true'));
  const show = (i, focus) => {
    tabs.forEach((t, j) => { t.setAttribute('aria-selected', String(i === j)); t.tabIndex = i === j ? 0 : -1; t.classList.toggle('on', i === j); });
    panels.forEach((p, j) => (p.hidden = i !== j));
    if (count) count.textContent = `${i + 1} / ${tabs.length}`;
    // Keep the chosen tab visible in a sideways-scrolling row without moving the page.
    const row = tabs[i].parentElement;
    if (row.scrollWidth > row.clientWidth) row.scrollTo({ left: tabs[i].offsetLeft - row.clientWidth / 2 + tabs[i].offsetWidth / 2, behavior: 'smooth' });
    if (focus) tabs[i].focus();
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => show(i));
    t.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); show((i + d + tabs.length) % tabs.length, true); } });
  });
  box.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => show((current() + +b.dataset.step + tabs.length) % tabs.length)));
  show(current());
}

// What the app has set up: Google sign-in buttons, the company's text/call number, and the
// Yiddish translation credit.
if (!standalone) {
  getJson(API + '/api/public/features').then(f => {
    if (!f) return;
    if (f.google) document.querySelectorAll('[data-google]').forEach(el => { el.hidden = false; if (el.tagName === 'A') el.href = `${API}/auth/google${ref ? '?ref=' + ref : ''}`; });
    if (f.github) document.querySelectorAll('[data-github]').forEach(el => { el.hidden = false; el.href = `${API}/auth/github${ref ? '?ref=' + ref : ''}`; });
    if (f.google || f.github) document.querySelectorAll('[data-oauth]').forEach(el => { el.hidden = false; });
    // BETA-01: the beta notice, while it is switched on.
    if (f.beta) { const b = document.createElement('div'), t = document.createElement('div'); b.className = 'beta-bar'; b.setAttribute('role', 'status'); t.textContent = f.beta.text; b.append(t); document.body.prepend(b); }
    // Registered-adviser mode shows the performance fee on the plans.
    if (f.adviser) document.querySelectorAll('[data-adviser]').forEach(el => { el.hidden = false; });
    if (f.phone) document.querySelectorAll('[data-phone]').forEach(el => {
      el.hidden = false;
      const a = el.querySelector('[data-phone-link]');
      if (a) { a.textContent = f.phone; a.href = 'sms:' + f.phone; }
    });
  }).catch(() => {});
}

// S&P 500 calculator: monthly amount growing at 6%, 8% and 10% a year.
const calc = $('#spcalc');
if (calc) {
  const fmt = v => '$' + Math.round(v).toLocaleString('en-US');
  const fv = (m, years, r) => { const i = (1 + r) ** (1 / 12) - 1, n = years * 12; return i ? m * (((1 + i) ** n - 1) / i) * (1 + i) : m * n; };
  const draw = () => {
    const m = Math.max(0, +calc.m.value || 0), y = Math.min(50, Math.max(1, +calc.y.value || 1));
    calc.querySelector('[data-k=put]').textContent = fmt(m * 12 * y);
    for (const r of [6, 8, 10]) calc.querySelector(`[data-k=r${r}]`).textContent = fmt(fv(m, y, r / 100));
  };
  calc.addEventListener('input', draw); calc.addEventListener('submit', e => e.preventDefault()); draw();
}
// Remember the language chosen on the site for the app too.
document.querySelectorAll('a[data-lang]').forEach(a => a.addEventListener('click', () => { try { localStorage.setItem('qp_lang', a.dataset.lang); } catch {} }));
try { if (document.documentElement.lang === 'yi') localStorage.setItem('qp_lang', 'yi'); } catch {}

// "Start free" with an email: opens sign-up with the address filled in.
const start = $('#startForm');
if (start) start.addEventListener('submit', e => {
  e.preventDefault();
  const email = String(new FormData(start).get('email') || '').trim();
  location.href = standalone ? 'contact.html' : `${API || '.'}/app${ref ? '?ref=' + ref : ''}#/register?email=${encodeURIComponent(email)}`;
});

// Phones: the section links open as a full-height menu under the header (W-03).
const top = document.querySelector('header.top'), mnav = top?.querySelector('.mnav');
if (mnav) {
  const menu = top.querySelector('.links');
  const setNav = open => { top.classList.toggle('open', open); mnav.setAttribute('aria-expanded', String(open)); mnav.setAttribute('aria-label', open ? 'Close menu' : 'Menu'); document.documentElement.classList.toggle('navopen', open); if (open) { menu.style.setProperty('--navtop', `${Math.round(top.getBoundingClientRect().bottom)}px`); menu.querySelector('a')?.focus(); } };
  mnav.addEventListener('click', () => setNav(!top.classList.contains('open')));
  menu.addEventListener('click', e => { if (e.target.closest('a')) setNav(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && top.classList.contains('open')) { setNav(false); mnav.focus(); } });
  matchMedia('(min-width: 861px)').addEventListener('change', e => { if (e.matches) setNav(false); });
}

// /stocks: the list narrows as you type; Enter opens the first match.
const find = $('#stockFind');
if (find) {
  const items = [...document.querySelectorAll('ul.tickers li')].map(li => ({ li, t: li.querySelector('b').textContent.toLowerCase(), s: li.textContent.toLowerCase() }));
  const run = () => {
    const q = $('#sfq').value.trim().toLowerCase(); let n = 0;
    for (const x of items) { const ok = !q || x.s.includes(q); x.li.hidden = !ok; if (ok) n++; }
    document.querySelectorAll('ul.tickers').forEach(ul => { const none = !ul.querySelector('li:not([hidden])'); ul.hidden = none; for (let h = ul.previousElementSibling; h && h.tagName !== 'UL' && h.id !== 'stockFind'; h = h.previousElementSibling) h.hidden = none; });
    $('#sfNone').hidden = n > 0;
  };
  $('#sfq').addEventListener('input', run); run();
  find.addEventListener('submit', e => { e.preventDefault(); const q = $('#sfq').value.trim().toLowerCase(); if (!q) return; const hit = items.find(x => x.t === q) || items.find(x => !x.li.hidden); if (hit) location.href = hit.li.querySelector('a').href; });
}

// ---------- Hero: a live portfolio that streams upward (an illustration of a practice account) ----------
// Replaces the still screenshot once the page runs; the screenshot stays for no script, and for people
// who asked for less motion (they see the same dashboard, drawn once).
(() => {
  const fig = document.querySelector('.shot[data-live]'); if (!fig) return;
  const still = fig.querySelector('img'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const yi = document.documentElement.lang === 'yi';
  const L = yi ? { pf: 'פארטפאליא', paper: 'פראקטיק', eq: 'ווערט', day: 'היינט', tot: 'זינט אנהייב', pos: 'פאזישאנס' } : { pf: 'Portfolio', paper: 'Paper', eq: 'Equity', day: 'Today', tot: 'Since start', pos: 'Positions' };
  const POS = [['AAPL', 231.4, 40], ['NVDA', 142.8, 60], ['SPY', 598.2, 25], ['MSFT', 438.9, 18], ['BTC/USD', 91250, 0.15]];
  const box = document.createElement('div'); box.className = 'livedash'; box.setAttribute('role', 'img'); box.setAttribute('aria-label', still.alt);
  box.innerHTML = `<div class="ld-top"><b>${L.pf}</b><em>${L.paper}</em></div>
    <div class="ld-stats"><div><span>${L.eq}</span><b data-k="eq"></b></div><div><span>${L.day}</span><b data-k="day" class="up"></b></div><div><span>${L.tot}</span><b data-k="tot" class="up"></b></div></div>
    <canvas></canvas><div class="ld-pos"><span class="ld-h">${L.pos}</span>${POS.map(([s]) => `<div data-s="${s}"><b dir="ltr">${s}</b><span data-p dir="ltr"></span><span data-c dir="ltr"></span></div>`).join('')}</div>`;
  still.after(box); still.hidden = true; fig.querySelector('.livetag').hidden = calm;
  // WEB-02: tabs under the hero switch between the live portfolio and two screenshots of the
  // paper account (the scanner and the order desk). Without a script only the first screen shows.
  const tabs = fig.querySelector('.shot-tabs');
  if (tabs) {
    tabs.hidden = false;
    const show = n => {
      box.hidden = n !== 0;
      // The LIVE tag and its Pause button belong to the live portfolio only; the screenshots are still.
      fig.querySelectorAll('.livetag, .ld-pause').forEach(el => { el.style.visibility = n === 0 ? '' : 'hidden'; });
      fig.querySelectorAll('.shot-alt').forEach(im => { im.hidden = im.dataset.shot !== String(n); });
      fig.querySelectorAll('.shot-note').forEach(el => { el.hidden = el.dataset.shot !== String(n); });
      tabs.querySelectorAll('[role=tab]').forEach(b => { const on = b.dataset.shot === String(n); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
    };
    tabs.addEventListener('click', e => { const b = e.target.closest('[role=tab]'); if (b) show(Number(b.dataset.shot)); });
    tabs.addEventListener('keydown', e => {
      const list = [...tabs.querySelectorAll('[role=tab]')], i = list.indexOf(document.activeElement);
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d === undefined || i < 0) return;
      e.preventDefault(); const n = (i + d + list.length) % list.length; list[n].focus(); show(n);
    });
    show(0);
  }
  const cv = box.querySelector('canvas'), g = cv.getContext('2d');
  const start = 100000, N = 140, pts = [];
  let v = start * 1.085, t = 0;
  for (let i = 0; i < N; i++) { v *= 1 + 0.0006 + (Math.sin(i * 0.37) + Math.sin(i * 0.11)) * 0.0011; pts.push(v); }
  const open = pts[N - 40], px = POS.map(p => ({ s: p[0], p: p[1], o: p[1], q: p[2] }));
  const fmt = (x, d = 2) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const set = (k, txt) => { const el = box.querySelector(`[data-k="${k}"]`); if (el.textContent !== txt) el.textContent = txt; };
  const draw = () => {
    const w = cv.clientWidth, h = cv.clientHeight, dpr = devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const lo = Math.min(...pts) * 0.998, hi = Math.max(...pts) * 1.002, X = i => i / (N - 1) * w, Y = y => h - 6 - (y - lo) / (hi - lo) * (h - 14);
    for (let k = 1; k < 4; k++) { g.strokeStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.moveTo(0, h * k / 4); g.lineTo(w, h * k / 4); g.stroke(); }
    const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, 'rgba(96,165,250,.32)'); grad.addColorStop(1, 'rgba(34,211,238,0)');
    g.beginPath(); pts.forEach((y, i) => (i ? g.lineTo(X(i), Y(y)) : g.moveTo(X(i), Y(y)))); g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fillStyle = grad; g.fill();
    const line = g.createLinearGradient(0, 0, w, 0); line.addColorStop(0, '#60a5fa'); line.addColorStop(1, '#22d3ee');
    g.beginPath(); pts.forEach((y, i) => (i ? g.lineTo(X(i), Y(y)) : g.moveTo(X(i), Y(y)))); g.strokeStyle = line; g.lineWidth = 2.2; g.stroke();
    const ly = Y(pts[N - 1]); g.fillStyle = '#22d3ee'; g.beginPath(); g.arc(w - 3, ly, 4 + (calm ? 0 : Math.sin(t / 6) * 1.2), 0, 7); g.fill();
    const last = pts[N - 1];
    set('eq', '$' + fmt(last)); set('day', `+$${fmt(last - open)}`); set('tot', `+${fmt((last / start - 1) * 100)}%`);
    for (const p of px) { const row = box.querySelector(`[data-s="${p.s}"]`), c = (p.p / p.o - 1) * 100; row.querySelector('[data-p]').textContent = fmt(p.p, p.p > 1000 ? 0 : 2); const ce = row.querySelector('[data-c]'); ce.textContent = `${c >= 0 ? '+' : ''}${fmt(c)}%`; ce.className = c >= 0 ? 'up' : 'down'; }
  };
  const step = () => {
    t++;
    // A new point every frame batch: an upward drift with small swings, so the line keeps climbing.
    if (t % 9 === 0) { const prev = pts[N - 1]; pts.shift(); pts.push(prev * (1 + 0.00075 + (Math.random() - 0.42) * 0.0022)); for (const p of px) p.p *= 1 + (Math.random() - 0.4) * 0.0012; }
    draw();
  };
  draw();
  if (calm) return;
  let on = false, raf = 0, paused = false, seen = false;
  const loop = () => { if (!on || paused) return; step(); raf = requestAnimationFrame(loop); };
  // WCAG 2.2.2: anything that moves for more than 5 seconds can be paused.
  const pb = document.createElement('button');
  pb.type = 'button'; pb.className = 'ld-pause'; pb.setAttribute('aria-pressed', 'false');
  const label = () => { pb.textContent = paused ? (yi ? '▶ שפילט' : '▶ Play') : (yi ? '❚❚ פויזע' : '❚❚ Pause'); pb.setAttribute('aria-label', paused ? (yi ? 'שפילט די אנימאציע' : 'Play the animation') : (yi ? 'פויזירט די אנימאציע' : 'Pause the animation')); };
  label(); fig.querySelector('.frame').append(pb);
  pb.onclick = () => { paused = !paused; pb.setAttribute('aria-pressed', String(paused)); label(); cancelAnimationFrame(raf); if (!paused && on) loop(); };
  new IntersectionObserver(es => { seen = es[0].isIntersecting; on = seen && !document.hidden; cancelAnimationFrame(raf); if (on) loop(); }).observe(fig);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { on = false; cancelAnimationFrame(raf); } });
  addEventListener('resize', draw, { passive: true });
})();

// Homepage v2: count clicks on its buttons (the button name only).
document.addEventListener("click", e => { const a = e.target.closest?.("[data-cta]"); if (a) fetch(API + "/api/a/cta", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", "X-Requested-With": "qp" }, body: JSON.stringify({ cta: a.dataset.cta }) }).catch(() => {}); });

// Product tour (WEB-03): steps on its own every 5 s, pausable; with reduced motion it starts paused.
const tour = document.querySelector('[data-tour]');
if (tour) {
  const tabs = [...tour.querySelectorAll('[data-step]')], scenes = [...tour.querySelectorAll('[data-scene]')];
  const play = tour.querySelector('[data-tour-play]');
  const lang = document.documentElement.lang === 'yi';
  const words = lang ? ['פויזע', 'שפיל'] : ['Pause', 'Play'];
  let at = 0, timer = null;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const show = i => {
    at = (i + tabs.length) % tabs.length;
    tabs.forEach((t, n) => t.setAttribute('aria-selected', String(n === at)));
    scenes.forEach((s, n) => s.classList.toggle('on', n === at));
  };
  const arm = () => { clearTimeout(timer); if (!paused) timer = setTimeout(() => { show(at + 1); arm(); }, 5000); };
  const sync = () => { tour.classList.toggle('paused', paused); play.textContent = paused ? words[1] : words[0]; play.setAttribute('aria-pressed', String(paused)); };
  tabs.forEach((t, n) => t.addEventListener('click', () => { show(n); arm(); }));
  tour.querySelector('[role=tablist]').addEventListener('keydown', e => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (d) { e.preventDefault(); show(at + d); tabs[at].focus(); arm(); }
  });
  play.addEventListener('click', () => { paused = !paused; sync(); arm(); });
  // Only run while the tour is on screen, so it doesn't change behind the reader's back.
  new IntersectionObserver(([e]) => { if (e.isIntersecting) arm(); else clearTimeout(timer); }).observe(tour);
  sync();
}
