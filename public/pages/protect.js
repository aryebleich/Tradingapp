// Protection & long-term pages: security (passkeys, account lock, support agent), execution and
// routing (audit log with hashes, routing preferences, order queue), lessons, the long-term view
// with stress test and margin watch, the drag-and-drop workspace, and the owner's system health.
import { TERMS } from './glossary.js';
let H;
const later = ms => { const h = location.hash; setTimeout(() => location.hash === h && H.render(), ms); };
export function registerProtect(routes, helpers) {
  H = helpers;
  Object.assign(routes, { security, execution, learn, longterm, workspace, 'admin-system': system });
}
const pc = (v, d = 1) => (v == null || !Number.isFinite(+v) ? '-' : `${v > 0 ? '+' : ''}${(+v).toFixed(d)}%`);
const stat = (k, v, c = '') => `<div class="stat"><span>${k}</span><b class="${c}">${v}</b></div>`;

// ---------- WebAuthn helpers ----------
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
export async function createPasskey(o) {
  const cred = await navigator.credentials.create({ publicKey: { ...o, challenge: unb64u(o.challenge), user: { ...o.user, id: unb64u(o.user.id) }, excludeCredentials: (o.excludeCredentials || []).map(c => ({ ...c, id: unb64u(c.id) })) } });
  return { id: cred.id, rawId: b64u(cred.rawId), type: cred.type, clientExtensionResults: cred.getClientExtensionResults(), response: { clientDataJSON: b64u(cred.response.clientDataJSON), attestationObject: b64u(cred.response.attestationObject), transports: cred.response.getTransports?.() || [] } };
}
export async function getPasskey(o) {
  const a = await navigator.credentials.get({ publicKey: { ...o, challenge: unb64u(o.challenge), allowCredentials: (o.allowCredentials || []).map(c => ({ ...c, id: unb64u(c.id) })) } });
  return { id: a.id, rawId: b64u(a.rawId), type: a.type, clientExtensionResults: a.getClientExtensionResults(), response: { clientDataJSON: b64u(a.response.clientDataJSON), authenticatorData: b64u(a.response.authenticatorData), signature: b64u(a.response.signature), userHandle: a.response.userHandle ? b64u(a.response.userHandle) : undefined } };
}

// ---------- security ----------
async function security(view) {
  const d = await H.api('/security');
  const pk = !!window.PublicKeyCredential;
  view.innerHTML = `<div class="pagehead"><h1>Security</h1><p class="mu">Passkeys, the account lock, and help from our support agent.</p></div>
  <div class="card killcard ${d.lock.on ? 'on' : ''}"><div><h2>Account lock ${d.lock.on ? '<span class="pill warn">LOCKED</span>' : ''}</h2>
    <p class="mu">${d.lock.on ? 'Orders and withdrawals are frozen. Unlock with your password' + (d.twoFactor ? ' and your 2FA code.' : '.') : 'If anything looks wrong, lock the account: all orders and withdrawals freeze at once, open orders are cancelled and automations stop.'}</p></div>
    ${d.lock.on ? `<form class="row" id="unl"><label>Password<input name="password" type="password" autocomplete="current-password"></label>${d.twoFactor ? '<label>2FA code<input name="code" inputmode="numeric"></label>' : ''}<button>Unlock</button></form>` : '<button id="lockNow" class="danger">Lock account</button>'}<div class="err"></div></div>
  <div class="card"><h2>Passkeys</h2><p class="mu">Sign in with Face ID, Touch ID, Windows Hello, your phone, or a hardware security key such as a YubiKey. Passkeys cannot be phished.</p>
    <div class="tablewrap"><table><tr><th>Name</th><th>Added</th><th>Last used</th><th></th></tr>${d.passkeys.map(k => `<tr><td>${H.esc(k.name)}</td><td>${H.date(k.created_at)}</td><td>${k.last_used_at ? H.date(k.last_used_at) : '-'}</td><td><button class="small ghost" data-rm="${k.id}">Remove</button></td></tr>`).join('') || '<tr><td colspan="4" class="mu">No passkeys yet</td></tr>'}</table></div>
    ${pk ? '<div class="row"><label>Name<input id="pkName" value="My device"></label><button id="addPk">Add a passkey</button></div>' : '<p class="mu">This browser does not support passkeys.</p>'}
    <label class="chk"><input type="checkbox" id="pkOnly" ${d.passkeyOnly ? 'checked' : ''} ${d.passkeys.length ? '' : 'disabled'}> Passkey only (turn off password sign-in)</label><div class="err" id="pkErr"></div>
    <p class="mu small-print">Two-factor codes are in <a href="#/settings">Settings</a>.</p></div>
  <div class="card"><h2>Help & support</h2><div class="chatlog" id="slog" style="min-height:120px"></div>
    <form id="sask" class="chatin"><textarea name="q" rows="2" placeholder="What do you need help with?" aria-label="Message"></textarea><div class="chatbtns"><button>Send</button></div></form><div class="err"></div>
    <p class="mu small-print">The support agent never asks for passwords or codes. If you report a hacked account it locks the account and alerts our security team right away.</p></div>`;
  if (H.$('#lockNow', view)) H.act(H.$('#lockNow', view), async () => { if (!confirm('Lock your account now? Orders and withdrawals freeze immediately.')) return; await H.api('/security/lock', { body: { reason: 'locked from the Security page' } }); H.render(); });
  if (H.$('#unl', view)) H.act(H.$('#unl button', view), async () => { const r = await H.api('/security/unlock', { body: H.form(H.$('#unl', view)) }); later(1500); return r.note; });
  if (H.$('#addPk', view)) H.act(H.$('#addPk', view), async () => { const o = await H.api('/security/passkeys/options', { body: {} }); const response = await createPasskey(o); const r = await H.api('/security/passkeys', { body: { response, name: H.$('#pkName', view).value } }); if (r.recoveryCodes) H.showRecoveryCodes?.(r.recoveryCodes); later(600); return 'Passkey added'; }, H.$('#pkErr', view));
  H.$$('[data-rm]', view).forEach(b => (b.onclick = async () => { if (!confirm('Remove this passkey?')) return; try { await H.api('/security/passkeys/' + b.dataset.rm, { method: 'DELETE' }); H.render(); } catch (e) { H.$('#pkErr', view).textContent = e.message; } }));
  H.$('#pkOnly', view).onchange = async e => { try { await H.api('/security/passkey-only', { method: 'PUT', body: { on: e.target.checked } }); } catch (x) { e.target.checked = !e.target.checked; H.$('#pkErr', view).textContent = x.message; } };
  const msgs = [], log = H.$('#slog', view), f = H.$('#sask', view);
  const draw = () => { log.innerHTML = msgs.map(m => `<div class="msg ${m.role}">${H.esc(m.content)}</div>`).join('') || '<div class="mu" style="padding:8px">How can we help?</div>'; log.scrollTop = log.scrollHeight; };
  draw();
  H.act(H.$('button', f), async () => {
    const q = f.q.value.trim(); if (!q) return; msgs.push({ role: 'user', content: q }); f.q.value = ''; draw();
    const r = await H.api('/security/support', { body: { messages: msgs } }); msgs.push({ role: 'assistant', content: r.reply }); draw();
    if (r.actions?.includes('security_escalation')) later(2500);
  });
}

// ---------- execution & routing ----------
async function execution(view) {
  const [d, q] = await Promise.all([H.api('/exec'), H.api('/queue')]), p = d.routing;
  view.innerHTML = `<div class="pagehead"><h1>Execution & routing</h1><p class="mu">Every order records the bid and ask at the moment it was sent, then the fill, in a log that cannot be edited: each entry carries the fingerprint (SHA-256) of the one before.</p></div>
  <form class="card" id="rt"><h2>Smart order routing</h2><p class="mu">Choose "Smart route" as the account on a ticket and buys go to whichever of your connected brokerages scores best on price improvement, fill rate and speed, falling back to the next one if it is down. Sells go to the brokerage holding the shares.</p>
    <div class="row"><label>Price improvement weight<input name="price" type="number" step="0.1" min="0" value="${p.weights.price}"></label><label>Fill rate weight<input name="fillRate" type="number" step="0.1" min="0" value="${p.weights.fillRate}"></label><label>Speed weight<input name="speed" type="number" step="0.1" min="0" value="${p.weights.speed}"></label></div>
    <label class="chk"><input type="checkbox" name="failover" ${p.failover ? 'checked' : ''}> Fall back to my next brokerage if one is down</label>
    <label class="chk"><input type="checkbox" name="directOnly" ${p.directOnly ? 'checked' : ''}> Direct to exchange only: route only to brokerages that send orders straight to public exchanges without payment for order flow${d.directBrokers.length ? ` (${d.directBrokers.map(H.esc).join(', ')})` : ' (none listed yet)'}</label>
    <button>Save routing</button><div class="err"></div></form>
  <div class="card"><h2>Your brokerages, scored</h2><div class="tablewrap"><table><tr><th>Brokerage</th><th>Score</th><th>Price</th><th>Fill rate</th><th>Speed</th><th>Status</th><th>Orders measured</th></tr>
    ${d.venues.map(v => `<tr><td>${H.esc(v.venue)}</td><td><b>${v.score}</b></td><td>${v.priceScore}</td><td>${v.fillScore}</td><td>${v.speedScore}</td><td>${v.breaker === 'open' ? '<span class="pill warn">unavailable</span>' : '<span class="pill ok">ok</span>'}</td><td>${v.basedOn}</td></tr>`).join('') || '<tr><td colspan="7" class="mu">Connect a brokerage to compare</td></tr>'}</table></div>
    <p class="mu small-print">Quotes come from ${d.quoteFeed === 'sip' ? 'the consolidated feed (NBBO)' : "the free IEX feed, one exchange's quote rather than the full NBBO; set ALPACA_STOCK_FEED=sip on the server for the NBBO"}.</p></div>
  <div class="card" id="sp"><h2>What you paid in spread</h2><p class="mu">Loading…</p></div>
  <div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Execution log</h2><span class="row" style="gap:6px"><button class="ghost small" id="ver">Verify chain</button><a href="/api/exec/export"><button type="button" class="ghost small">Download</button></a></span></div><div class="err" id="vOut"></div>
    <div class="tablewrap"><table><tr><th>When</th><th>Event</th><th>Order</th><th>Bid / ask</th><th>Price</th><th>Improvement</th><th>Fingerprint</th></tr>
    ${d.log.map(x => { const v = x.data, qt = v.quote || {}; return `<tr><td>${H.date(x.at)}</td><td>${H.esc(v.event)}</td><td>${H.esc(v.side || '')} ${H.esc(v.symbol || '')} · ${H.esc(v.venue || v.from || '')}${v.reason ? `<div class="mu small-print">${H.esc(v.reason)}</div>` : ''}</td><td>${qt.bid || qt.ask ? `${qt.bid ?? '-'} / ${qt.ask ?? '-'}` : qt.last ? 'last ' + qt.last : '-'}</td><td>${v.price ?? '-'}</td><td>${v.improvementBps != null ? v.improvementBps + ' bps' : '-'}</td><td class="mono" data-no-tr title="${H.esc(x.hash)}">${x.hash.slice(0, 10)}…</td></tr>`; }).join('') || '<tr><td colspan="7" class="mu">No orders yet</td></tr>'}</table></div></div>
  <div class="card"><h2>Order queue</h2><p class="mu">When a brokerage is down or the market is very busy, orders from your bots and alerts wait here for up to two minutes instead of failing.</p>
    <div class="tablewrap"><table><tr><th>When</th><th>Order</th><th>Source</th><th>Status</th><th>Result</th></tr>${q.map(x => { const o = JSON.parse(x.payload); return `<tr><td>${H.date(x.created_at)}</td><td>${H.esc(o.side)} ${H.esc(o.symbol)} · ${H.esc(x.account)}</td><td>${H.esc(x.source)}</td><td>${H.esc(x.status)}</td><td class="small-print">${H.esc(x.result || x.reason || '')}</td></tr>`; }).join('') || '<tr><td colspan="5" class="mu">Nothing queued</td></tr>'}</table></div></div>`;
  H.api('/exec/spread').then(s => spreadCard(H.$('#sp', view), s)).catch(() => H.$('#sp', view)?.remove());
  const f = H.$('#rt', view);
  H.act(H.$('button', f), async () => { const x = H.form(f); await H.api('/exec/routing', { method: 'PUT', body: { directOnly: x.directOnly, failover: x.failover, weights: { price: x.price, fillRate: x.fillRate, speed: x.speed } } }); later(500); return 'Saved'; });
  H.act(H.$('#ver', view), async () => { const r = await H.api('/exec/verify'); if (!r.ok) throw new Error(`Chain broken at entry ${r.brokenAt}`); return `All ${r.entries} entries check out.`; }, H.$('#vOut', view));
}

// EXEC-02: what past orders cost against the middle of the bid and ask when each was sent.
function spreadCard(el, s) {
  if (!el) return;
  const sum = (t, x) => (x.orders ? `<div class="stat"><span>${t}</span><b>${H.money(Math.abs(x.cost))} ${x.cost < 0 ? 'better' : 'worse'}</b><span class="mu">than the middle price, over ${x.orders} ${x.orders === 1 ? 'order' : 'orders'} (${Math.abs(x.bps / 100).toFixed(3)}%)</span></div>` : '');
  const n = s.brokerage.orders + s.practice.orders, off = s.notChecked.reduce((t, x) => t + x.n, 0), px = v => '$' + (+v).toFixed(v < 1 ? 4 : 2);
  el.innerHTML = `<h2>What you paid in spread</h2><p class="mu">The spread is the gap between the bid and the ask. A market order usually pays about half of it. This compares each of your fills with the middle price at the moment you sent the order.</p>
    ${n ? `<div class="stats">${sum('Brokerage orders', s.brokerage)}${sum('Practice orders (simulated)', s.practice)}</div>` : `<p>${s.filled ? 'None of your filled orders could be checked yet.' : 'No filled orders yet. This fills in after your first trade.'}</p>`}
    ${off ? `<p class="mu">${off} of ${s.filled} filled ${s.filled === 1 ? 'order' : 'orders'} could not be checked:</p><ul class="mu">${s.notChecked.map(x => `<li>${x.n}: ${H.esc(x.why)}</li>`).join('')}</ul>` : n ? `<p class="mu">All ${s.filled} filled orders could be checked.</p>` : ''}
    ${s.orders.length ? `<div class="tablewrap"><table><tr><th>When</th><th>Order</th><th>Bid / ask</th><th>You got</th><th>Limit at the middle</th><th>Difference</th></tr>${s.orders.map(x => `<tr><td>${H.date(x.at)}</td><td>${H.esc(x.side)} ${H.esc(x.symbol)} · ${H.esc(x.venue)}</td><td>${px(x.bid)} / ${px(x.ask)}</td><td>${px(x.price)}</td><td>${px(x.mid)}</td><td>${x.cost < 0 ? H.money(-x.cost) + ' better' : x.cost > 0 ? H.money(x.cost) + ' worse' : 'Same'}</td></tr>`).join('')}</table></div>
    <p class="mu small-print">A limit order at the middle price can wait, and it may never fill while the price moves away, so the difference is not a sure saving.${s.partial ? ' Based on your most recent orders.' : ''}</p>` : ''}`;
}

// ---------- lessons ----------
// Learning center: lessons (with quizzes), a searchable glossary, and calculators.
const LTABS = [['lessons', 'Lessons'], ['glossary', 'Glossary'], ['calc', 'Calculators']];
const n$ = v => (+v || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
export const CALCS = {
  growth: { t: 'Compound growth', f: [['start', 'Start amount', 10000], ['monthly', 'Added each month', 500], ['rate', 'Yearly return %', 7], ['years', 'Years', 20]], run: v => { let b = +v.start; const r = +v.rate / 100 / 12; for (let i = 0; i < Math.min(1200, +v.years * 12); i++) b = b * (1 + r) + +v.monthly; const put = +v.start + +v.monthly * 12 * +v.years; return [['Ends at', b], ['You put in', put], ['Growth', b - put]]; } },
  size: { t: 'Position size', f: [['account', 'Account value', 25000], ['risk', 'Risk per trade %', 1], ['entry', 'Entry price', 50], ['stop', 'Stop price', 47]], run: v => { const per = Math.abs(+v.entry - +v.stop), risk = +v.account * +v.risk / 100, sh = per ? Math.floor(risk / per) : 0; return [['Shares', sh], ['Position value', sh * +v.entry], ['Most you lose at the stop', sh * per]]; } },
  breakeven: { t: 'Option breakeven', f: [['strike', 'Strike', 100], ['premium', 'Premium per share', 3], ['contracts', 'Contracts', 1]], run: v => [['Call breaks even at', +v.strike + +v.premium], ['Put breaks even at', +v.strike - +v.premium], ['Cost (100 shares each)', +v.premium * 100 * +v.contracts]] },
  margin: { t: 'Margin interest', f: [['borrowed', 'Borrowed', 10000], ['rate', 'Yearly rate %', 8], ['days', 'Days held', 30]], run: v => [['Interest', +v.borrowed * +v.rate / 100 * +v.days / 360], ['Per day', +v.borrowed * +v.rate / 100 / 360]] },
  dividend: { t: 'Dividend income', f: [['amount', 'Invested', 50000], ['yield', 'Dividend yield %', 3.5], ['growth', 'Dividend growth % a year', 5], ['years', 'Years', 10]], run: v => { const a = +v.amount * +v.yield / 100; return [['Income this year', a], ['Monthly', a / 12], ['Yearly income after the years', a * (1 + +v.growth / 100) ** +v.years]]; } },
  fees: { t: 'What fees cost', f: [['amount', 'Invested', 100000], ['rate', 'Yearly return %', 7], ['fee', 'Yearly fee %', 1], ['years', 'Years', 30]], run: v => { const g = r => +v.amount * (1 + r / 100) ** +v.years, a = g(+v.rate), b = g(+v.rate - +v.fee); return [['Without the fee', a], ['With the fee', b], ['The fee costs you', a - b]]; } },
};
async function learn(view, q) {
  const tab = LTABS.some(([k]) => k === q?.get('tab')) ? q.get('tab') : 'lessons';
  const head = `<div class="pagehead"><h1>Learning center</h1><p class="mu">Lessons, a dictionary of market terms and calculators, all in plain words.</p></div><div class="chips viewtabs">${LTABS.map(([k, t]) => `<a href="#/learn?tab=${k}"><button type="button" class="${k === tab ? 'on' : ''}">${t}</button></a>`).join('')}</div>`;
  if (tab === 'glossary') {
    const terms = Object.entries(TERMS).sort(([a], [b]) => a.localeCompare(b));
    view.innerHTML = `${head}<div class="card"><input id="gq" type="search" placeholder="Search ${terms.length} terms" aria-label="Search terms"><dl class="glossary" id="gl">${terms.map(([k, d]) => `<div data-k="${H.esc((k + ' ' + d).toLowerCase())}"><dt>${H.esc(k[0].toUpperCase() + k.slice(1))}</dt><dd class="mu">${H.esc(d)}</dd></div>`).join('')}</dl></div>`;
    H.$('#gq', view).oninput = e => { const s = e.target.value.trim().toLowerCase(); H.$$('#gl > div', view).forEach(d => (d.hidden = !!s && !d.dataset.k.includes(s))); };
    return;
  }
  if (tab === 'calc') {
    view.innerHTML = `${head}<div class="cards">${Object.entries(CALCS).map(([id, c]) => `<form class="card calc" data-c="${id}"><h2>${c.t}</h2><div class="row">${c.f.map(([k, l, d]) => `<label>${l}<input name="${k}" type="number" step="any" value="${d}"></label>`).join('')}</div><div class="stats out"></div></form>`).join('')}</div><p class="mu small-print">Estimates for learning; real results depend on prices, taxes and fees.</p>`;
    H.$$('form.calc', view).forEach(f => { const go = () => { H.$('.out', f).innerHTML = CALCS[f.dataset.c].run(H.form(f)).map(([k, v]) => `<div class="stat"><span>${k}</span><b>${n$(v)}</b></div>`).join(''); }; f.oninput = go; f.onsubmit = e => e.preventDefault(); go(); });
    return;
  }
  const d = await H.api('/learn');
  view.innerHTML = `${head}<p class="mu">Each high-risk instrument unlocks for real money after its lesson; paper trading is always open.</p>
    <div class="cards">${d.lessons.map(l => `<form class="card lesson" data-id="${l.id}"><h2>${H.esc(l.title)} ${l.done ? '<span class="pill ok">done</span>' : `<span class="pill">${l.minutes} min</span>`}</h2>
      <ul>${l.body.map(b => `<li>${H.esc(b)}</li>`).join('')}</ul>
      ${l.quiz.map((q, i) => `<fieldset><legend>${i + 1}. ${H.esc(q.q)}</legend>${q.a.map((a, j) => `<label class="chk"><input type="radio" name="q${i}" value="${j}"> ${H.esc(a)}</label>`).join('')}</fieldset>`).join('')}
      <button>${l.done ? 'Take it again' : 'Check answers'}</button><div class="err"></div></form>`).join('')}</div>`;
  H.$$('form.lesson', view).forEach(f => H.act(H.$('button', f), async () => {
    const n = H.$$('fieldset', f).length, answers = Array.from({ length: n }, (_, i) => +(H.$(`[name=q${i}]:checked`, f)?.value ?? -1));
    await H.api('/learn/' + f.dataset.id, { body: { answers } }); later(1200); return 'Well done: lesson complete.';
  }));
}

// ---------- long-term view ----------
async function longterm(view, q) {
  const accts = await H.accounts(), account = q.get('account') || 'paper';
  const [d, s, m] = await Promise.all([H.api('/longterm?account=' + account), H.api('/longterm/stress?account=' + account).catch(() => null), account === 'alpaca' ? H.api('/margin').catch(() => null) : null]);
  const you = d.you || {}, sp = d.sp500 || {}, dv = d.diversification;
  view.innerHTML = `<div class="pagehead row" style="justify-content:space-between;align-items:flex-end"><div><h1>Long-term view</h1><p class="mu">Your account over years, not minutes: growth against the S&P 500, risk-adjusted returns and how spread out your money is.</p></div><label class="inline">Account <select id="acct">${H.accountOptions(accts, account)}</select></label></div>
  <div class="card"><h2>Growth since ${H.esc(d.since || '-')}</h2><canvas class="chart" id="ltc"></canvas><p class="mu small-print">Colored line: your account. Grey: the S&P 500 (SPY) over the same days, scaled to your start.</p></div>
  <div class="card"><h2>Risk-adjusted returns</h2><div class="tablewrap"><table><tr><th></th><th>You</th><th>S&P 500</th></tr>
    ${[['Total return', 'totalReturn'], ['Per year', 'cagr'], ['Volatility', 'volatility'], ['Max drawdown', 'maxDrawdown'], ['Sharpe ratio', 'sharpe'], ['Sortino ratio', 'sortino']].map(([k, f]) => `<tr><td>${k}</td><td>${['sharpe', 'sortino'].includes(f) ? (you[f] ?? '-') : pc(f === 'maxDrawdown' && you[f] ? -you[f] : you[f])}</td><td>${['sharpe', 'sortino'].includes(f) ? (sp[f] ?? '-') : pc(f === 'maxDrawdown' && sp[f] ? -sp[f] : sp[f])}</td></tr>`).join('')}</table></div>
    ${d.byYear.length ? `<h3>By year</h3><div class="stats">${d.byYear.map(y => stat(y.year, pc(y.returnPct), H.cls(y.returnPct))).join('')}</div>` : ''}${!d.you ? '<p class="mu">Your history fills in day by day.</p>' : ''}</div>
  <div class="card"><h2>Diversification</h2><div class="stats">${stat('Holdings', dv.positions)}${stat('Largest holding', dv.largestPct + '%')}${stat('Effective independent bets', dv.effectiveBets ?? '-')}${stat('Crypto share', dv.cryptoPct + '%')}</div><p><b>${H.esc(dv.verdict)}</b></p></div>
  ${s ? `<div class="card"><h2>Stress test</h2><p class="mu">Portfolio beta ${s.portfolioBeta}. ${H.esc(s.note)}</p><div class="tablewrap"><table><tr><th>Scenario</th><th>Estimated loss</th><th>Account after</th></tr>${s.scenarios.map(x => `<tr><td>${H.esc(x.name)}</td><td class="neg">${H.money(x.estimatedLoss)} (${x.pctOfEquity}%)</td><td>${H.money(x.equityAfter)}</td></tr>`).join('')}</table></div></div>` : ''}
  ${m?.connected ? `<div class="card"><h2>Margin & liquidity watch</h2>${m.error ? `<p class="err">${H.esc(m.error)}</p>` : `<div class="stats">${stat('Equity', H.money(m.equity))}${stat('Maintenance requirement', H.money(m.maintenance))}${stat('Buying power', H.money(m.buyingPower))}${stat('Leverage', m.leverage + 'x')}${stat('Market drop to a margin call', m.stress.dropToCallPct == null ? '-' : m.stress.dropToCallPct + '%')}${stat('Days to a call at this trend', m.forecast.daysToCall ?? 'not shrinking')}</div>
    <p class="mu small-print">Brokers pass clearinghouse requirements on as your maintenance margin; it is tracked daily so a shrinking cushion shows up days ahead.${m.feed ? ' Includes per-symbol requirements from the margin data feed.' : ''}</p>`}</div>` : ''}`;
  if (d.curve.length > 1) { const k = d.curve[0].equity / d.curve[0].spy; H.drawChart(H.$('#ltc', view), d.curve.map(x => x.equity), { compare: d.curve.map(x => x.spy * k) }); } else H.drawChart(H.$('#ltc', view), []);
  H.$('#acct', view).onchange = e => (location.hash = '#/longterm?account=' + e.target.value);
}

// ---------- workspace ----------
const WIDGETS = { chart: 'Chart', watch: 'Watchlist', ticket: 'Order ticket', positions: 'Positions', news: 'Headlines', risk: 'Risk status' };
async function workspace(view) {
  let layout = (await H.api('/prefs/workspace')).value;
  if (!layout?.length) layout = [{ w: 'chart', size: 2, sym: 'SPY' }, { w: 'ticket', size: 1, sym: 'SPY' }, { w: 'watch', size: 1 }, { w: 'positions', size: 1 }, { w: 'news', size: 1 }];
  const accts = await H.accounts();
  const save = () => H.api('/prefs/workspace', { method: 'PUT', body: { value: layout } }).catch(() => {});
  view.innerHTML = `<div class="pagehead row" style="justify-content:space-between;align-items:flex-end"><div><h1>Workspace</h1><p class="mu">Drag panels to arrange them, make them wide or narrow, add or remove them. Your layout is saved to your account.</p></div>
    <span class="row" style="gap:6px"><select id="addW">${Object.entries(WIDGETS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select><button id="addBtn" class="ghost">Add panel</button></span></div><div class="wsgrid" id="ws"></div>`;
  const ws = H.$('#ws', view);
  const draw = () => {
    ws.innerHTML = layout.map((p, i) => `<div class="card wpanel s${p.size}" draggable="true" data-i="${i}"><div class="whead"><span class="grip" aria-hidden="true">⠿</span><b>${WIDGETS[p.w] || p.w}</b>${['chart', 'ticket'].includes(p.w) ? `<input class="wsym" value="${H.esc(p.sym || 'SPY')}" aria-label="Symbol" data-no-tr>` : ''}<span class="row" style="gap:4px;margin-inline-start:auto"><button class="small ghost" data-size title="Wide or narrow">⇔</button><button class="small ghost" data-del title="Remove">✕</button></span></div><div class="wbody">Loading...</div></div>`).join('');
    H.$$('.wpanel', ws).forEach(el => fill(el, layout[+el.dataset.i]));
  };
  async function fill(el, p) {
    const b = H.$('.wbody', el);
    try {
      if (p.w === 'chart') { const pr = (await H.api(`/code/prices?symbols=${encodeURIComponent(p.sym || 'SPY')}&start=${new Date(Date.now() - 730 * 864e5).toISOString().slice(0, 10)}`))[p.sym || 'SPY']; b.innerHTML = `<canvas class="chart" style="height:220px"></canvas><a href="#/chart?symbol=${encodeURIComponent(p.sym || 'SPY')}">Open full chart</a>`; H.drawChart(H.$('canvas', b), pr.close.slice(-250), { legend: false }); }
      if (p.w === 'watch') { const syms = ['SPY', 'QQQ', 'AAPL', 'MSFT', 'NVDA', 'GLD']; const rows = await Promise.all(syms.map(s => H.api(`/code/prices?symbols=${encodeURIComponent(s)}&start=${new Date(Date.now() - 730 * 864e5).toISOString().slice(0, 10)}`).then(x => x[s]).catch(() => null))); b.innerHTML = `<table>${syms.map((s, i) => { const c = rows[i]?.close || []; const ch = c.length > 1 ? (c.at(-1) / c.at(-2) - 1) * 100 : null; return `<tr><td><a href="#/chart?symbol=${encodeURIComponent(s)}">${H.esc(s)}</a></td><td>${c.length ? c.at(-1).toFixed(2) : '-'}</td><td class="${H.cls(ch)}">${pc(ch, 2)}</td></tr>`; }).join('')}</table>`; }
      if (p.w === 'ticket') { b.innerHTML = `<form class="wt"><div class="row"><select name="side"><option value="buy">Buy</option><option value="sell">Sell</option></select><input name="notional" type="number" min="1" placeholder="$ amount"><select name="account"><option value="smart">Smart route</option>${H.accountOptions(accts, 'paper')}</select></div><button>Review order</button><div class="err"></div></form>`;
        H.act(H.$('button', b), async () => { const f = H.form(H.$('form', b)); if (!confirm(`${f.side} $${f.notional} of ${p.sym || 'SPY'} on ${f.account}?`)) return; const r = await H.api('/orders', { body: { ...f, symbol: p.sym || 'SPY' } }); return `${r.status}${r.routedTo ? ' via ' + r.routedTo : ''}${r.notes ? ' · ' + r.notes.join(' ') : ''}`; }); }
      if (p.w === 'positions') { const a = await H.api('/account?account=paper'); b.innerHTML = `<table>${(a.positions || []).map(x => `<tr><td>${H.esc(x.symbol)}</td><td>${(+x.qty).toFixed(4)}</td><td>${H.money(x.value)}</td></tr>`).join('') || '<tr><td class="mu">No positions</td></tr>'}</table>`; }
      if (p.w === 'news') { const n = await H.api('/news/sentiment?symbols=SPY,AAPL,NVDA'); b.innerHTML = `<ul class="news">${n.items.slice(0, 6).map(i => `<li><a href="${H.esc(H.safeUrl(i.url))}" target="_blank" rel="noopener">${H.esc(i.headline)}</a></li>`).join('') || '<li class="mu">No headlines</li>'}</ul>`; }
      if (p.w === 'risk') { const r = await H.api('/risk'); b.innerHTML = `<p>${r.settings.kill ? '<span class="pill warn">Kill switch ON</span>' : '<span class="pill ok">Trading on</span>'} ${r.ordersToday} buys today</p><a href="#/risk">Risk controls</a>`; }
    } catch (e) { b.innerHTML = `<p class="mu">${H.esc(e.message)}</p>`; }
  }
  let from = null;
  ws.addEventListener('dragstart', e => { from = +e.target.closest('.wpanel')?.dataset.i; e.dataTransfer.effectAllowed = 'move'; });
  ws.addEventListener('dragover', e => { if (e.target.closest('.wpanel')) e.preventDefault(); });
  ws.addEventListener('drop', e => { e.preventDefault(); const to = +e.target.closest('.wpanel')?.dataset.i; if (from == null || Number.isNaN(to) || from === to) return; const [x] = layout.splice(from, 1); layout.splice(to, 0, x); from = null; save(); draw(); });
  ws.addEventListener('click', e => {
    const el = e.target.closest('.wpanel'); if (!el) return; const i = +el.dataset.i;
    if (e.target.closest('[data-del]')) { layout.splice(i, 1); save(); draw(); }
    if (e.target.closest('[data-size]')) { layout[i].size = layout[i].size === 2 ? 1 : 2; save(); draw(); }
  });
  ws.addEventListener('change', e => { if (!e.target.classList.contains('wsym')) return; const i = +e.target.closest('.wpanel').dataset.i; layout[i].sym = e.target.value.trim().toUpperCase() || 'SPY'; save(); draw(); });
  H.$('#addBtn', view).onclick = () => { layout.push({ w: H.$('#addW', view).value, size: 1, sym: 'SPY' }); save(); draw(); };
  draw();
}

// ---------- owner: system health ----------
async function system(view) {
  if (H.me()?.role !== 'admin') { location.hash = '#/dashboard'; return; }
  const d = await H.api('/admin/system');
  const { analyticsNav } = await import('./analytics-admin.js');
  view.innerHTML = `<h1>Admin</h1>${H.adminTabs ? H.adminTabs('admin-analytics') : ''}<h2>Analytics</h2>${analyticsNav('health')}<h3>System health</h3>
  <div class="stats">${stat('Load', Math.round(d.load * 100) + '%', d.load >= d.shedAt ? 'neg' : '')}${stat('Shedding', d.shedding ? 'yes' : 'no')}${stat('Requests in flight', `${d.inflight} / ${d.maxInflight}`)}${stat('Event loop delay (p99)', d.eventLoopP99Ms + ' ms')}${stat('Memory', `${d.heapMb} / ${d.heapLimitMb} MB`)}${stat('Requests refused under load', d.shed)}</div>
  <div class="card"><h2>Capacity plan</h2><p>Recommended replicas: <b>${d.capacity.replicas}</b> (base ${d.capacity.base}, max ${d.capacity.max}) · ${d.capacity.reasons.map(H.esc).join(', ')}</p><p class="mu small-print">On Kubernetes the predictive scaler sets this as the autoscaler floor every 5 minutes (deploy/k8s). Add macro event days in ECONOMIC_EVENT_DATES.</p></div>
  <div class="card"><h2>Brokerage circuit breakers</h2><div class="tablewrap"><table><tr><th>Brokerage</th><th>State</th><th>Recent failures</th><th>Times tripped</th></tr>${d.breakers.map(b => `<tr><td>${H.esc(b.name)}</td><td>${b.state === 'open' ? '<span class="pill warn">open</span>' : H.esc(b.state)}</td><td>${b.recentFailures}</td><td>${b.trips}</td></tr>`).join('') || '<tr><td colspan="4" class="mu">No broker calls yet</td></tr>'}</table></div></div>
  <div class="card"><h2>Order queue</h2><div class="stats">${stat('Pending', d.queue.pending)}${stat('Sent', d.queue.sent)}${stat('Expired', d.queue.expired)}${stat('Failed', d.queue.failed)}${stat('Oldest pending', d.queue.oldestPendingSec == null ? '-' : d.queue.oldestPendingSec + ' s')}</div></div>
  <p class="mu small-print">Uptime ${Math.round(d.uptimeSec / 60)} minutes${d.replicaId ? ' · replica ' + H.esc(d.replicaId) : ''}. Prometheus metrics at /metrics. Run a chaos drill from GitHub Actions ("Chaos drill").</p>`;
  // Problems customers ran into that only the owner can fix (a missing key, a service that is not
  // set up, a server fault). Customers saw one plain sentence instead (src/core/usererrors.js).
  const iss = (await H.api('/admin/issues').catch(() => ({ issues: [] }))).issues;
  const box = document.createElement('div'); box.className = 'card'; box.setAttribute('data-keep-setup', '');
  box.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Setup problems customers ran into</h2>${iss.length ? '<button type="button" class="ghost small" id="issClear">Clear the list</button>' : ''}</div>
    <p class="mu" style="margin:6px 0 10px">Customers only read errors about what they typed. Anything about keys, setup or a server fault is shown to them as "This is not available right now" and listed here for you.</p>
    ${iss.length ? `<div class="tablewrap"><table class="slim"><tr><th>Last seen</th><th>What went wrong</th><th>Where</th><th class="num">Times</th></tr>${iss.map(i => `<tr><td class="nowrap">${new Date(i.at).toLocaleString()}</td><td data-no-tr>${H.esc(i.message)}</td><td class="mono" data-no-tr>${H.esc(i.path || '')}</td><td class="num">${i.count}</td></tr>`).join('')}</table></div>` : '<p class="ok" style="margin:0">Nothing to fix: no customer ran into a setup problem.</p>'}`;
  view.append(box);
  if (H.$('#issClear', box)) H.$('#issClear', box).onclick = async () => { await H.api('/admin/issues', { method: 'DELETE' }); H.render(); };
  // ERR-02: mistakes in the code that members ran into, from browsers and the Android app (src/core/clienterrors.js).
  const errs = (await H.api('/admin/client-errors').catch(() => ({ errors: [] }))).errors, eb = document.createElement('div'); eb.className = 'card'; eb.id = 'clientErrors';
  eb.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Errors on members' screens</h2>${errs.length ? '<button type="button" class="ghost small" id="errClear">Clear the list</button>' : ''}</div>
    <p class="mu" style="margin:6px 0 10px">Pages that broke in a browser or in the Android app, each kind once, kept 30 days. Emails, numbers and tokens are removed first, and members are only counted.</p>
    ${errs.length ? errs.map(g => `<details class="cerr" data-k="${H.esc(g.key)}"><summary><span class="pill${g.fatal ? ' warn' : ''}">${g.source === 'android' ? 'App' : 'Web'}${g.fatal ? ' crash' : ''}</span> <b data-no-tr>${H.esc(g.message)}</b><br><span class="mu small-print">${g.count} ${g.count === 1 ? 'time' : 'times'} · ${g.users} ${g.users === 1 ? 'member' : 'members'} · last ${new Date(g.at).toLocaleString()}</span></summary><p class="mu small-print" data-no-tr>${[g.where, g.version, g.device].filter(Boolean).map(H.esc).join(' · ')}</p>${g.stack ? `<pre class="mono small-print" style="white-space:pre-wrap;overflow-wrap:anywhere" data-no-tr>${H.esc(g.stack)}</pre>` : ''}</details>`).join('') : '<p>No errors reported.</p>'}`;
  const open = system.open ||= new Set(); // which ones are open stays the same through the 15-second refresh
  for (const x of eb.querySelectorAll('.cerr')) { x.open = open.has(x.dataset.k); x.style.cssText = 'padding:10px 0;border-top:1px solid var(--line);overflow-wrap:anywhere'; x.addEventListener('toggle', () => open[x.open ? 'add' : 'delete'](x.dataset.k)); }
  view.append(eb);
  if (H.$('#errClear', eb)) H.$('#errClear', eb).onclick = async () => { await H.api('/admin/client-errors', { method: 'DELETE' }); H.render(); };
  const t = setInterval(() => location.hash === '#/admin-system' && H.render(), 15000); H.onLeave(() => clearInterval(t));
}
