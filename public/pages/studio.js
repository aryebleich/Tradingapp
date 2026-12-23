// AI studio: the AI assistant (chat or voice, live market tools, strategy drafts you can backtest,
// save and deploy), forecasts and trainable AI agents, and the Python code lab.

import { periodHtml } from '../period-check.js';
import { statArbPython } from './pairs.js';
import * as WW from '../watchwords.js';
import { SETUP_ASK, setupSteps, setupCardHtml } from '../setup-assistant.js';
import { LANGS, current as currentLang, setLang, langSaved } from '../i18n.js';
import { startDone, startState } from './start.js';
let H;
export function registerStudio(routes, helpers) {
  H = helpers;
  Object.assign(routes, { ai: assistant, agents, code: codeLab });
}
const pc = (v, d = 1) => (v == null || !Number.isFinite(+v) ? '-' : `${v > 0 ? '+' : ''}${(+v).toFixed(d)}%`);

// Minimal Markdown for assistant replies: escaped text with bold, code, links, lists and tables.
// Its own escaping, so the README page can use md() before the studio page has ever been opened.
const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function md(src) {
  const inline = s => escHtml(String(s).replace(/^\[ \] /, '☐ ').replace(/^\[x\] /i, '☑ ')).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const out = [], lines = String(src || '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*<!--.*-->\s*$/.test(l)) continue; // section markers kept by the code, not for reading
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || '')) {
      const row = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const head = row(l); i += 2; const body = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) body.push(row(lines[i++]));
      i--; out.push(`<div class="tablewrap"><table><tr>${head.map(h => `<th>${inline(h)}</th>`).join('')}</tr>${body.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</table></div>`);
    } else if (/^\s*[-*] /.test(l)) {
      const items = []; while (i < lines.length && /^\s*[-*] /.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*] /, '')); i--;
      out.push(`<ul>${items.map(x => `<li>${inline(x)}</li>`).join('')}</ul>`);
    } else if (/^#{1,4} /.test(l)) out.push(`<p class="mdh" data-h="${l.match(/^#+/)[0].length}"><b>${inline(l.replace(/^#+ /, ''))}</b></p>`); // a heading, drawn as a bold line; data-h is its level
    else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  return out.join('');
}

// ---------- AI assistant ----------
const SUGGEST = ['Help me set up my account', 'What is the price of AAPL right now?', 'How did SPY move this year?', 'Buy 1 share of AAPL with practice money', 'Did my practice orders fill? What is my buying power?', 'What do I hold in my real account?', 'How does NVDA look technically?', 'Build a strategy that buys QQQ dips in an uptrend', 'Explain the Sharpe ratio simply'];
async function assistant(view) {
  const [st, accts] = await Promise.all([H.api('/ai/status'), H.accounts()]);
  let msgs = []; try { msgs = JSON.parse(sessionStorage.getItem('qp_chat') || '[]'); } catch {}
  let draft = null, speak = false;
  try { speak = localStorage.getItem('qp_speak') === '1'; } catch {}
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  view.innerHTML = `<div class="pagehead"><h1>AI assistant</h1><p class="mu" style="margin:4px 0 0">Ask in plain words: prices right now, how a price moved, practice trades (you press the button to send them), whether your orders filled, your buying power, and your real account's balances. It can also explain ideas or design a strategy with you. ${st.ai ? '' : '<b>Basic mode:</b> set a free AI key on the server (GROQ_API_KEY or GEMINI_API_KEY) for the full assistant.'}</p></div>
  <div class="chatwrap"><div class="card chat"><div id="log" class="chatlog"></div>
    <div class="chips" id="sugg">${SUGGEST.map(s => `<button type="button">${H.esc(s)}</button>`).join('')}</div>
    <form id="ask" class="chatin fx-beam fx-focus"><textarea name="q" rows="2" placeholder="Ask anything, or describe a strategy..." aria-label="Message"></textarea>
      <div class="chatbtns">${Rec ? '<button type="button" class="ghost" id="mic" title="Speak">🎤</button>' : ''}<button type="button" class="ghost ${speak ? 'on' : ''}" id="spk" title="Read answers aloud">🔊</button><button id="send">Send</button></div></form>
    <div class="err" id="chatErr"></div><p class="mu small-print">Information and education, not investment advice. It never places real-money orders. Practice orders are sent only when you press the button.</p></div>
    <div id="orderBox"></div><div id="draftBox"></div><div id="liveSet"></div></div>`;
  const log = H.$('#log', view), box = H.$('#draftBox', view), ta = H.$('textarea', view);
  const save = () => { try { sessionStorage.setItem('qp_chat', JSON.stringify(msgs.slice(-30))); } catch {} };
  const draw = () => {
    log.innerHTML = msgs.length ? msgs.map(m => `<div class="msg ${m.role}">${m.setup ? setupHtml() : m.role === 'user' ? H.esc(m.content) : md(m.content)}${m.sources?.length ? `<div class="mu srcs">Sources: ${m.sources.map(s => `<a href="${H.esc(H.safeUrl(s.url))}" target="_blank" rel="noopener">${H.esc(s.title || new URL(s.url).hostname)}</a>`).join(' · ')}</div>` : ''}${m.role === 'assistant' ? H.evidenceHtml(m.evidence) : ''}</div>`).join('')
      : '<div class="mu" style="padding:12px">Start with a question, or tap a suggestion.</div>';
    log.scrollTop = log.scrollHeight;
    // The setup card's language picker changes the language at once (ONB-01).
    H.$$('.setup-lang', log).forEach(s => (s.onchange = async () => { await setLang(s.value); draw(); }));
  };
  // The setup assistant (ONB-01, public/setup-assistant.js): a checklist card in the chat, worked out here.
  const setupHtml = () => setupCardHtml(setupSteps({ me: H.me(), start: startState(), langSaved: langSaved() }), { esc: H.esc, langs: LANGS, current: currentLang() });
  if (!msgs.length && !startDone()) msgs.push({ role: 'assistant', setup: true, content: 'Setup checklist' });
  const say = text => { if (!speak || !window.speechSynthesis) return; const u = new SpeechSynthesisUtterance(text.replace(/[*`#|]/g, '').slice(0, 1500)); speechSynthesis.cancel(); speechSynthesis.speak(u); };
  const showDraft = () => {
    if (!draft) { box.innerHTML = ''; return; }
    box.innerHTML = `<div class="card draft"><h2>Strategy draft</h2><div class="kv"><span>Name</span><span>${H.esc(draft.name)}</span><span>Symbol</span><span>${H.esc(draft.symbol)}</span>
      <span>Enter when</span><span><code>${H.esc(draft.entry).replace(/\n/g, '<br>')}</code></span><span>Exit when</span><span><code>${H.esc(draft.exit).replace(/\n/g, '<br>')}</code></span>
      <span>Stop / target / trail</span><span>${draft.sl || 0}% / ${draft.tp || 0}% / ${draft.ts || 0}%</span></div><p class="mu">${H.esc(draft.explanation || '')}</p>
      <div class="row"><button id="dBt" class="ghost">Backtest</button><button id="dSave">Save as bot</button></div><div class="err"></div><div id="dOut"></div></div>`;
    H.act(H.$('#dBt', box), async () => {
      const r = await H.api('/backtest', { body: { symbol: draft.symbol, entry: draft.entry, exit: draft.exit, sl: draft.sl, tp: draft.tp, ts: draft.ts } });
      H.$('#dOut', box).innerHTML = `<div class="stats"><div class="stat"><span>Return</span><b class="${H.cls(r.m.ret)}">${pc(r.m.ret)}</b></div><div class="stat"><span>Buy & hold</span><b>${pc(r.m.bh)}</b></div><div class="stat"><span>Max drawdown</span><b class="neg">-${r.m.dd.toFixed(1)}%</b></div><div class="stat"><span>Trades</span><b>${r.m.trades}</b></div></div><canvas class="chart" id="dCh" style="height:180px"></canvas>`;
      H.$('#dOut', box).insertAdjacentHTML('beforeend', periodHtml(r.curve.map(p => p.eq), { bench: r.curve.map(p => p.bh), dates: r.curve.map(p => p.d) }));
      H.drawChart(H.$('#dCh', box), r.curve.map(p => p.eq), { compare: r.curve.map(p => p.bh) });
    });
    H.act(H.$('#dSave', box), async () => {
      const s = await H.api('/strategies', { body: { name: draft.name, symbol: draft.symbol, entry: draft.entry, exit: draft.exit, sl: draft.sl, tp: draft.tp, ts: draft.ts } });
      H.$('#dOut', box).innerHTML = `<form id="dDep" class="row" style="margin-top:10px"><label>Run on<select name="account">${H.accountOptions(accts, 'paper')}</select></label>
        <label>Check<select name="freq"><option value="daily">Daily, near the close</option><option value="1Hour">Every hour</option><option value="15Min">Every 15 minutes</option></select></label><button>Deploy</button></form><div class="err"></div>`;
      H.act(H.$('#dDep button', box), async () => { await H.api(`/strategies/${s.id}/deploy`, { body: H.form(H.$('#dDep', box)) }); return 'Deployed. Manage it under Bots.'; });
      return 'Saved under Bots.';
    });
  };
  // A practice order the assistant prepared: sent only when the user presses the button.
  const obox = H.$('#orderBox', view);
  const showOrder = o => {
    if (o.live) return showLive(o);
    obox.innerHTML = `<div class="card draft paperorder"><h2>Practice order</h2><p style="font-size:16px;margin:4px 0 10px">${H.esc(o.summary)}</p>
      <div class="kv"><span>Symbol</span><span data-no-tr>${H.esc(o.symbol)}</span><span>Kind</span><span>${H.esc(o.assetClass)}</span><span>Side</span><span>${o.side === 'buy' ? 'Buy' : 'Sell'}</span>
      <span>Amount</span><span>${o.dollars ? H.money(o.dollars) : H.esc(String(o.qty))}</span><span>Order type</span><span>${H.esc(o.type.replace('_', ' '))}${o.limit_price ? ' · limit ' + H.money(o.limit_price) : ''}${o.stop_price ? ' · stop ' + H.money(o.stop_price) : ''}</span></div>
      <div class="row" style="gap:8px;margin-top:10px"><button type="button" id="poGo">Place paper order</button><button type="button" class="ghost" id="poNo">Cancel</button></div><div class="err"></div>
      <p class="mu small-print">Practice money only (${H.esc(o.destination)}). Nothing is sent until you press the button.</p></div>`;
    H.$('#poNo', obox).onclick = () => { obox.innerHTML = ''; };
    H.act(H.$('#poGo', obox), async () => {
      const r = await H.api('/ai/paper-order', { body: o });
      const done = `Sent to ${r.destination}: ${r.status}${r.filledQty ? `, ${r.filledQty} filled` : ''}${r.avgPrice ? ` at ${H.money(r.avgPrice)}` : ''}.`;
      msgs.push({ role: 'assistant', content: done }); save(); draw();
      obox.innerHTML = `<div class="card"><p class="ok" style="margin:0">${H.esc(done)} Ask "did my order fill?" any time.</p></div>`;
      return '';
    });
  };
  // A REAL-MONEY order (Pro, turned on below): one tap, then one confirmation.
  const showLive = o => {
    obox.innerHTML = `<div class="card draft liveorder"><h2>Real-money order <span class="pill warn">LIVE MONEY</span></h2><p style="font-size:16px;margin:4px 0 10px">${H.esc(o.summary)}</p>
      <div class="kv"><span>Account</span><span>${H.esc(o.destination)}</span><span>Symbol</span><span data-no-tr>${H.esc(o.symbol)}</span><span>Side</span><span>${o.side === 'buy' ? 'Buy' : 'Sell'}</span>
      <span>Amount</span><span>${o.dollars ? H.money(o.dollars) : H.esc(String(o.qty))}</span><span>Order type</span><span>${H.esc(o.type.replace('_', ' '))}${o.limit_price ? ' · limit ' + H.money(o.limit_price) : ''}${o.stop_price ? ' · stop ' + H.money(o.stop_price) : ''}</span><span>Your limit</span><span>${H.money(o.maxOrder)} per order</span></div>
      <div class="row" style="gap:8px;margin-top:10px"><button type="button" class="danger" id="loGo">Place real order</button><button type="button" class="ghost" id="loNo">Cancel</button></div><div class="err"></div>
      <p class="mu small-print">This uses real money. Your risk limits and the usual checks apply. Nothing is sent until you press the button and confirm.</p></div>`;
    H.$('#loNo', obox).onclick = () => { obox.innerHTML = ''; };
    H.act(H.$('#loGo', obox), async () => {
      if (!confirm(`Place this REAL order?\n\n${o.summary}\n\nThis uses real money in ${o.destination}.`)) return '';
      const r = await H.api('/ai/live-order', { body: o });
      const done = `Real order sent to ${r.destination}: ${r.status}${r.filledQty ? `, ${r.filledQty} filled` : ''}${r.avgPrice ? ` at ${H.money(r.avgPrice)}` : ''}.`;
      msgs.push({ role: 'assistant', content: done }); save(); draw();
      obox.innerHTML = `<div class="card"><p class="ok" style="margin:0">${H.esc(done)}</p></div>`;
      return '';
    });
  };
  // Settings: real-money orders from the chat (Pro plan).
  const lsBox = H.$('#liveSet', view);
  const drawLive = async () => {
    const ls = await H.api('/ai/live-settings').catch(() => null); if (!ls || !lsBox) return;
    lsBox.innerHTML = `<details class="card" ${ls.enabled ? 'open' : ''}><summary><b>Real-money orders by chat</b> ${ls.enabled ? '<span class="pill warn">On</span>' : '<span class="pill">Off</span>'} <span class="mu">Pro plan</span></summary>
      ${ls.allowed ? `<p class="mu">When this is on, you can ask the assistant to buy or sell in your real account. It prepares the order as a red card; it is sent only when you press <b>Place real order</b> and confirm. Each order must be under your limit, and your risk limits and kill switch still apply.</p>
        <form id="lsForm"><label class="chk2"><input type="checkbox" name="enabled" ${ls.enabled ? 'checked' : ''}> Let the assistant prepare real-money orders</label>
        <div class="row"><label>Limit per order ($)<input name="maxOrder" type="number" min="10" step="10" value="${ls.maxOrder}"></label>
        <label>Account<select name="account"><option value="">${ls.accounts.length ? 'First connected' : 'No real account connected'}</option>${ls.accounts.map(a => `<option value="${H.esc(a.id)}" ${a.id === ls.account ? 'selected' : ''}>${H.esc(a.name)}</option>`).join('')}</select></label></div>
        <button>Save</button><div class="err"></div><p class="mu small-print">Turning it on or raising the limit asks for your password.</p></form>`
      : '<p class="mu">Place real-money orders just by asking, with a one-tap confirmation. Part of the Pro plan.</p><a href="#/funding"><button type="button" class="small">See the Pro plan</button></a>'}</details>`;
    const f = H.$('#lsForm', lsBox); if (!f) return;
    H.act(H.$('button', f), async () => {
      const v = H.form(f), body = { enabled: !!v.enabled, maxOrder: +v.maxOrder, account: v.account || null };
      if ((body.enabled && !ls.enabled) || body.maxOrder > ls.maxOrder) {
        const ok = await H.secureConfirm({ title: 'Real-money orders by chat', html: `<p>${body.enabled ? 'The assistant will be able to prepare real-money orders' : 'Raise the limit'} (up to ${H.money(body.maxOrder)} per order). You still confirm every order.</p>`, okText: 'Turn on' });
        if (!ok) return '';
        Object.assign(body, { password: ok.password, confirm: ok.confirm });
      }
      await H.api('/ai/live-settings', { method: 'PUT', body }); setTimeout(drawLive, 300); return 'Saved';
    });
  };
  drawLive();
  const send = async text => {
    if (!text.trim()) return;
    msgs.push({ role: 'user', content: text.trim() }); save(); draw(); ta.value = '';
    // "Help me set up" is answered here with the checklist: no AI call, no credit.
    if (SETUP_ASK.test(text) && text.length < 120) { msgs.push({ role: 'assistant', setup: true, content: 'Setup checklist' }); save(); draw(); return; }
    log.insertAdjacentHTML('beforeend', '<div class="msg assistant typing"><span></span><span></span><span></span></div>'); log.scrollTop = log.scrollHeight;
    const askBox = H.$('#ask', view); askBox?.classList.add('fx-busy'); // the input's border turns faster while the AI answers
    try {
      const r = await H.api('/ai/chat', { body: { messages: msgs.filter(m => !m.setup).map(({ role, content }) => ({ role, content })) } });
      msgs.push({ role: 'assistant', content: r.reply || '(no answer)', sources: r.sources, evidence: r.evidence });
      if (r.draft) { draft = r.draft; showDraft(); }
      if (r.order) showOrder(r.order);
      say(r.reply || '');
    } catch (e) { msgs.pop(); H.$('#chatErr', view).textContent = e.message; }
    finally { askBox?.classList.remove('fx-busy'); }
    save(); draw();
  };
  H.$('#ask', view).onsubmit = e => { e.preventDefault(); send(ta.value); };
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(ta.value); } };
  H.$$('#sugg button', view).forEach(b => (b.onclick = () => send(b.textContent)));
  H.$('#spk', view).onclick = e => { speak = !speak; e.currentTarget.classList.toggle('on', speak); try { localStorage.setItem('qp_speak', speak ? '1' : '0'); } catch {} if (!speak) speechSynthesis?.cancel(); };
  if (Rec) H.$('#mic', view).onclick = e => {
    const r = new Rec(); r.lang = document.documentElement.lang === 'yi' ? 'yi' : 'en-US'; r.interimResults = false;
    e.currentTarget.classList.add('on'); r.onresult = ev => send(ev.results[0][0].transcript); r.onend = () => H.$('#mic', view)?.classList.remove('on'); r.start();
  };
  H.onLeave(() => window.speechSynthesis?.cancel());
  draw();
}

// ---------- forecasts and AI agents ----------
// Watch agents in plain words (AITOOLS-06, public/watchwords.js): the words become a price alert or a one-symbol
// scanner that only alerts. What was understood is shown first; Save sends it to the existing endpoints, which
// check it again. Alerts only, never orders. At the end of the page so nothing above it moves.
function watchCard(view) {
  const el = document.createElement('div'); el.className = 'card'; el.id = 'watchw';
  el.innerHTML = `<h2>Watch in plain words</h2><p class="mu small-print">Tell it what to watch for; it messages you when it happens. It only alerts, it never trades.</p>
    <form id="wwf" class="row" style="gap:8px;align-items:end;flex-wrap:wrap"><label style="flex:1 1 280px">What should it watch?<input name="text" maxlength="200" placeholder="e.g. tell me if NVDA closes under its 50-day average"></label><button>Read it</button></form>
    <div id="wwOut" aria-live="polite"></div>`;
  view.append(el);
  const f = H.$('#wwf', el), out = H.$('#wwOut', el);
  f.onsubmit = e => {
    e.preventDefault();
    const w = WW.parseWatch(f.text.value);
    if (w.error) { out.innerHTML = `<p class="mu">${H.esc(w.error)}</p>`; return; }
    out.innerHTML = `<p><b>Understood as:</b> tell me when ${H.esc(w.label)}.</p><p class="mu small-print">${w.kind === 'price' ? 'A price alert: checked every few minutes in market hours; it fires once.' : `A saved scanner on ${H.esc(w.symbol)} with the rule <code data-no-tr>${H.esc(w.rules)}</code>, checked every hour on daily bars; it alerts at most once a day. The free plan has 2 scanners.`}</p>
      <p><button type="button" id="wwSave">Save this watch</button> <span class="ok"></span></p><div class="err"></div>`;
    H.act(H.$('#wwSave', out), async () => {
      if (w.kind === 'price') await H.api('/alerts', { body: { symbol: w.symbol, op: w.op, price: w.price } });
      else await H.api('/scanners', { body: { name: `Watch: ${w.label}`.slice(0, 60), universe: w.symbol, rules: w.rules, everyMin: 60, action: 'alert' } });
      return w.kind === 'price' ? 'Saved. See it under Alerts.' : 'Saved. See it under Scanner → My scanners.';
    }, H.$('.err', out));
  };
}
async function agents(view, q) {
  const [meta, list, accts] = await Promise.all([H.api('/ml/features'), H.api('/ml/agents'), H.accounts()]);
  const sym = (q.get('symbol') || 'SPY').toUpperCase();
  view.innerHTML = `<div class="pagehead"><h1>Forecasts & AI agents</h1><p class="mu" style="margin:4px 0 0">Train a model on a symbol's history: it learns from indicator features how often prices were higher N days later, is tested on the years it never saw, and gives today's odds. Save it as an agent to trade it automatically.</p></div>
  <form class="card" id="fc"><div class="row"><label>Symbol<input name="symbol" value="${H.esc(sym)}" required></label><label>Days ahead<select name="horizon">${[1, 5, 10, 20].map(n => `<option ${n === 5 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Buy when the chance is above<select name="threshold">${[0.52, 0.55, 0.6, 0.65].map(n => `<option value="${n}" ${n === 0.55 ? 'selected' : ''}>${Math.round(n * 100)}%</option>`).join('')}</select></label><label>Years of history<select name="years">${[5, 8, 12].map(n => `<option ${n === 8 ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <details><summary>Features the model can use</summary><div class="chips feats">${Object.entries(meta.features).map(([k, v]) => `<label class="check"><input type="checkbox" name="f_${k}" checked> ${H.esc(v)}</label>`).join('')}</div></details>
    <button>Train and forecast</button><div class="err"></div></form>
  <div id="fcOut"></div>
  <div class="card tablewrap"><h2>My agents</h2><table><tr><th>Agent</th><th>Out-of-sample</th><th>Today</th><th>Account</th><th>Status</th><th>Last action</th><th></th></tr>
    ${list.map(a => `<tr><td><b>${H.esc(a.name)}</b><div class="mu">${H.esc(a.symbol)} · ${a.config.horizon}-day · buy above ${Math.round(a.config.threshold * 100)}%</div></td>
      <td>${a.metrics ? `${a.metrics.accuracy}% right · ${pc(a.metrics.strategyReturn)} vs ${pc(a.metrics.buyHoldReturn)}` : '-'}</td><td>${a.metrics?.forecast ? `${a.metrics.forecast.probUp}% up · ${H.esc(a.metrics.forecast.signal)}` : '-'}</td>
      <td>${H.esc(H.acctLabel(accts.find(x => x.id === a.account) || { id: a.account, name: a.account }))}</td><td>${a.deployed ? '<span class="pill pos">Trading</span>' : '<span class="pill">Off</span>'}</td><td class="mu">${H.esc(a.last_action || '-')}</td>
      <td><button class="small ${a.deployed ? 'ghost' : ''}" data-dep="${a.id}" data-on="${a.deployed ? 0 : 1}">${a.deployed ? 'Stop' : 'Start'}</button> <button class="small ghost" data-del="${a.id}">Delete</button></td></tr>`).join('') || '<tr><td colspan="7" class="mu">No agents yet. Train a forecast above, then save it.</td></tr>'}</table><div class="err" id="agErr"></div>
    <p class="mu small-print">Agents decide once a day (stocks in the last half hour of the session, crypto at any time) and retrain weekly. Past patterns can stop working; the out-of-sample test shows how it did on data it never trained on.</p></div>`;
  const body = () => { const f = H.form(H.$('#fc', view)); return { symbol: f.symbol, horizon: +f.horizon, threshold: +f.threshold, years: +f.years, features: Object.keys(meta.features).filter(k => f['f_' + k]) }; };
  H.act(H.$('#fc button', view), async () => {
    const r = await H.api('/ml/forecast', { body: body() }), m = r.metrics, f = r.forecast;
    H.$('#fcOut', view).innerHTML = `<div class="card"><div class="row" style="justify-content:space-between"><h2>${H.esc(r.symbol)}: ${f.probUp}% chance of being higher in ${m.horizon} days</h2><span class="pill ${f.signal === 'buy' ? 'pos' : f.signal === 'avoid' ? 'neg' : ''}">${H.esc(f.signal)}</span></div>
      <div class="stats"><div class="stat"><span>Typical move at these odds</span><b>${pc(f.expectedMovePct, 2)}</b></div><div class="stat"><span>Right on unseen data</span><b>${m.accuracy}%</b></div><div class="stat"><span>Up days base rate</span><b>${m.baseRate}%</b></div><div class="stat"><span>AUC</span><b>${m.auc ?? '-'}</b></div>
        <div class="stat"><span>Model trading (test)</span><b class="${H.cls(m.strategyReturn)}">${pc(m.strategyReturn)}</b></div><div class="stat"><span>Buy & hold (test)</span><b>${pc(m.buyHoldReturn)}</b></div><div class="stat"><span>Max drawdown</span><b class="neg">-${m.maxDrawdown}%</b></div><div class="stat"><span>Sharpe</span><b>${m.sharpe ?? '-'}</b></div></div>
      <canvas class="chart" id="fcCh" style="height:200px"></canvas><p class="mu small-print">Test period ${H.esc(m.testFrom)} to ${H.esc(m.testTo)} (${m.testDays} days the model never saw). ${r.dataSource === 'synthetic' ? '<b>Simulated prices:</b> no market data source is set.' : ''}</p>
      <h3>What drives it</h3><div class="funnel">${r.importance.map(x => `<div class="bar"><span>${H.esc(x.label)}</span><i style="width:${Math.min(100, Math.abs(x.weight) / Math.abs(r.importance[0].weight || 1) * 100)}%;${x.weight < 0 ? 'background:var(--rd)' : ''}"></i><b>${x.weight > 0 ? '+' : ''}${x.weight}</b></div>`).join('')}</div>
      <form id="sv" class="row" style="margin-top:14px"><label>Agent name<input name="name" value="${H.esc(r.symbol)} ${m.horizon}-day agent"></label><label>Trade on<select name="account">${H.accountOptions(accts, 'paper')}</select></label><label>Size (% of cash)<input name="size" type="number" min="1" max="100" value="25"></label><button>Save as agent</button><span class="mu small-print" id="svCost" hidden></span></form><div class="err"></div></div>`;
    H.drawChart(H.$('#fcCh', view), r.curve.map(p => p.eq), { base: 1, compare: r.curve.map(p => p.bh) });
    import('../credit-cost.js').then(CC => CC.showCost(H.$('#svCost', view), H.api, 'agent')); // training an agent costs credits (PRICE-02)
    H.act(H.$('#sv button', view), async () => { const s = H.form(H.$('#sv', view)); const a = await H.api('/ml/agents', { body: { ...body(), name: s.name, account: s.account, size: +s.size } }); if (s.account) await H.api(`/ml/agents/${a.id}/deploy`, { body: { account: s.account, size: +s.size } }); H.render(); });
  });
  H.$$('[data-dep]', view).forEach(b => (b.onclick = async () => { try { await H.api(`/ml/agents/${b.dataset.dep}/deploy`, { body: { on: b.dataset.on === '1' } }); H.render(); } catch (e) { H.$('#agErr', view).textContent = e.message; } }));
  H.$$('[data-del]', view).forEach(b => (b.onclick = async () => { await H.api('/ml/agents/' + b.dataset.del, { method: 'DELETE' }); H.render(); }));
  watchCard(view);
}

// ---------- code lab ----------
const TEMPLATES = {
  'SMA crossover (one symbol)': `# symbols: SPY
# Return a list with your position for each day: 1 = invested, 0 = in cash (fractions are fine).
def signals(close):
    fast, slow = 20, 100
    out = []
    for i in range(len(close)):
        if i < slow:
            out.append(0)
            continue
        f = sum(close[i - fast + 1:i + 1]) / fast
        s = sum(close[i - slow + 1:i + 1]) / slow
        out.append(1 if f > s else 0)
    return out
`,
  'RSI dip buyer': `# symbols: QQQ
def rsi(close, n=14):
    gains, losses, out = 0.0, 0.0, [None] * len(close)
    for i in range(1, len(close)):
        d = close[i] - close[i - 1]
        g, l = max(d, 0), max(-d, 0)
        if i <= n:
            gains += g; losses += l
            if i == n: out[i] = 100 - 100 / (1 + gains / max(losses, 1e-9))
        else:
            gains = (gains * (n - 1) + g) / n; losses = (losses * (n - 1) + l) / n
            out[i] = 100 - 100 / (1 + gains / max(losses, 1e-9))
    return out

def signals(close):
    r, pos, out = rsi(close), 0, []
    for v in r:
        if v is not None and v < 30: pos = 1
        elif v is not None and v > 60: pos = 0
        out.append(pos)
    return out
`,
  'Momentum rotation (several symbols)': `# symbols: SPY, QQQ, TLT, GLD
# Return weights per symbol per day. Each day the weights should add up to 1 or less.
def portfolio(prices):
    syms = list(prices)
    n = len(prices[syms[0]]['close'])
    w = {s: [0.0] * n for s in syms}
    for i in range(126, n):
        if i % 21: # rebalance monthly, keep weights in between
            for s in syms: w[s][i] = w[s][i - 1]
            continue
        mom = {s: prices[s]['close'][i] / prices[s]['close'][i - 126] - 1 for s in syms}
        best = sorted(syms, key=lambda s: mom[s], reverse=True)[:2]
        for s in best:
            if mom[s] > 0: w[s][i] = 0.5
    return w
`,
  'Statistical arbitrage (numpy, several symbols)': statArbPython(['KO', 'PEP', 'PG', 'CL', 'KMB', 'MDLZ'], { window: 60, entry: 1.25, exit: 0.5 }),
  'QuantConnect algorithm': `# Runs on QuantConnect, not in the browser: use "Send to QuantConnect".
from AlgorithmImports import *

class SmaCross(QCAlgorithm):
    def initialize(self):
        self.set_start_date(2018, 1, 1)
        self.set_cash(10000)
        self.spy = self.add_equity("SPY", Resolution.DAILY).symbol
        self.fast = self.sma(self.spy, 20, Resolution.DAILY)
        self.slow = self.sma(self.spy, 100, Resolution.DAILY)
        self.set_warm_up(100)

    def on_data(self, data):
        if self.is_warming_up: return
        if self.fast.current.value > self.slow.current.value and not self.portfolio.invested:
            self.set_holdings(self.spy, 1)
        elif self.fast.current.value < self.slow.current.value and self.portfolio.invested:
            self.liquidate(self.spy)
`,
};
let pyodide = null;
async function loadPython(status) {
  if (pyodide) return pyodide;
  status('Loading Python (first run downloads about 10 MB)...');
  if (!window.loadPyodide) await new Promise((ok, fail) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/pyodide/v0.26.2/full/pyodide.js'; s.onload = ok; s.onerror = () => fail(new Error('Could not load Python')); document.head.appendChild(s); });
  pyodide = await window.loadPyodide({ indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.26.2/full/' });
  return pyodide;
}
// Daily equity from per-day positions (position decided on day i earns day i+1's return).
export function equityFrom(prices, weights) {
  const syms = Object.keys(weights), n = Math.min(...syms.map(s => prices[s].close.length));
  let eq = 1, peak = 1, dd = 0; const curve = [1], rets = [];
  for (let i = 0; i < n - 1; i++) {
    let r = 0; for (const s of syms) { const w = +weights[s][i] || 0; r += w * (prices[s].close[i + 1] / prices[s].close[i] - 1); }
    eq *= 1 + r; rets.push(r); curve.push(eq); peak = Math.max(peak, eq); dd = Math.max(dd, 1 - eq / peak);
  }
  const m = rets.reduce((a, b) => a + b, 0) / (rets.length || 1), sd = Math.sqrt(rets.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, rets.length - 1));
  const first = syms[0], bh = prices[first].close.slice(0, n).map(x => x / prices[first].close[0]);
  return { curve, bh, stats: { totalReturn: (eq - 1) * 100, cagr: (eq ** (252 / Math.max(1, rets.length)) - 1) * 100, maxDrawdown: dd * 100, sharpe: sd ? m / sd * Math.sqrt(252) : null, buyHold: (bh.at(-1) - 1) * 100 } };
}
async function codeLab(view) {
  const scripts = await H.api('/code/scripts');
  let cur = scripts[0] || { id: null, name: 'SMA crossover', code: TEMPLATES['SMA crossover (one symbol)'] };
  // A script handed over from another page (Statistical arbitrage → "Run it in Python").
  try { const d = JSON.parse(sessionStorage.getItem('qp_code_draft') || 'null'); if (d?.code) { cur = { id: null, name: d.name, code: d.code }; sessionStorage.removeItem('qp_code_draft'); } } catch {}
  view.innerHTML = `<div class="pagehead"><h1>Code lab</h1><p class="mu" style="margin:4px 0 0">Write strategies in Python and backtest them on daily prices. Your code runs in your browser (Pyodide), not on the server. Send QuantConnect algorithms to your QuantConnect account to run them on their engine.</p></div>
  <div class="codegrid"><div class="card"><div class="row" style="justify-content:space-between;align-items:center"><input id="cname" value="${H.esc(cur.name)}" aria-label="Script name" style="max-width:280px;margin:0">
      <span class="row" style="gap:6px"><select id="tpl" aria-label="Templates"><option value="">Start from a template...</option>${Object.keys(TEMPLATES).map(t => `<option>${H.esc(t)}</option>`).join('')}</select>
      <select id="open" aria-label="My scripts"><option value="">My scripts (${scripts.length})</option>${scripts.map(s => `<option value="${s.id}">${H.esc(s.name)}</option>`).join('')}</select></span></div>
    <div class="editor"><pre class="gutter" id="gut" aria-hidden="true"></pre><textarea id="src" spellcheck="false" aria-label="Python code" data-no-tr>${H.esc(cur.code)}</textarea></div>
    <div class="row"><label>Start date<input id="start" type="date" value="2016-01-01"></label><button id="runPy">Run backtest</button><button class="ghost" id="saveCode">Save</button><button class="ghost" id="qcSend">Send to QuantConnect</button><button class="ghost danger" id="delCode" ${cur.id ? '' : 'hidden'}>Delete</button></div>
    <div class="err" id="codeErr"></div></div>
    <div class="card"><h2>Results</h2><div id="codeOut" class="mu">Run the script to see its equity curve and statistics.</div><pre id="stdout" class="stdout" data-no-tr hidden></pre></div></div>
  <div class="card"><h2>How scripts work</h2><ul class="mu"><li>The first line <code># symbols: SPY, QQQ</code> chooses the daily prices you get.</li><li>Define <code>signals(close)</code> for one symbol: return a position (0 to 1) for each day.</li><li>Or define <code>portfolio(prices)</code>: <code>prices[sym]['close']</code> and <code>['dates']</code>; return weights per symbol per day.</li><li>A position decided on a day earns the next day's return, so there is no look-ahead. <code>print()</code> output is shown under the results.</li></ul></div>`;
  const src = H.$('#src', view), gut = H.$('#gut', view), err = H.$('#codeErr', view);
  const lines = () => { gut.textContent = Array.from({ length: src.value.split('\n').length }, (_, i) => i + 1).join('\n'); gut.scrollTop = src.scrollTop; };
  src.oninput = lines; src.onscroll = () => (gut.scrollTop = src.scrollTop); lines();
  src.onkeydown = e => { if (e.key === 'Tab') { e.preventDefault(); const s = src.selectionStart; src.setRangeText('    ', s, src.selectionEnd, 'end'); lines(); } };
  H.$('#tpl', view).onchange = e => { if (!e.target.value) return; src.value = TEMPLATES[e.target.value]; H.$('#cname', view).value = e.target.value; cur = { id: null }; lines(); };
  H.$('#open', view).onchange = e => { const s = scripts.find(x => x.id === +e.target.value); if (s) { cur = s; src.value = s.code; H.$('#cname', view).value = s.name; H.$('#delCode', view).hidden = false; lines(); } };
  const out = H.$('#codeOut', view), so = H.$('#stdout', view);
  H.act(H.$('#runPy', view), async () => {
    const code = src.value;
    if (/QCAlgorithm/.test(code)) throw new Error('This is a QuantConnect algorithm: use "Send to QuantConnect".');
    const syms = ((code.match(/^#\s*symbols:\s*(.+)$/m) || [])[1] || 'SPY').split(/[\s,]+/).filter(Boolean).slice(0, 10).map(s => s.toUpperCase());
    const prices = await H.api(`/code/prices?symbols=${encodeURIComponent(syms.join(','))}&start=${H.$('#start', view).value}`);
    const py = await loadPython(m => (out.textContent = m)); out.textContent = 'Running...';
    await py.loadPackagesFromImports(code); // numpy, pandas, scipy... are downloaded the first time they are imported
    let printed = ''; py.setStdout({ batched: s => (printed += s + '\n') }); py.setStderr({ batched: s => (printed += s + '\n') });
    py.globals.set('__prices_json', JSON.stringify(prices));
    await py.runPythonAsync('import json\nprices = json.loads(__prices_json)\n' + code + `
__out = None
if 'portfolio' in globals():
    __out = portfolio(prices)
elif 'signals' in globals():
    __first = list(prices)[0]
    __out = {__first: signals(prices[__first]['close'])}
__result = json.dumps(__out)`);
    const weights = JSON.parse(py.globals.get('__result'));
    if (!weights) throw new Error('Define signals(close) or portfolio(prices).');
    const r = equityFrom(prices, weights), s = r.stats;
    out.innerHTML = `<div class="stats"><div class="stat"><span>Total return</span><b class="${H.cls(s.totalReturn)}">${pc(s.totalReturn)}</b></div><div class="stat"><span>Per year</span><b>${pc(s.cagr)}</b></div><div class="stat"><span>Max drawdown</span><b class="neg">-${s.maxDrawdown.toFixed(1)}%</b></div><div class="stat"><span>Sharpe</span><b>${s.sharpe?.toFixed(2) ?? '-'}</b></div><div class="stat"><span>Buy & hold ${H.esc(syms[0])}</span><b>${pc(s.buyHold)}</b></div></div>
      <canvas class="chart" id="pyCh" style="height:220px"></canvas><p class="mu small-print">${Object.values(prices).some(p => p.source === 'synthetic') ? 'Simulated prices (no market data source is set). ' : ''}Grey line: buy and hold ${H.esc(syms[0])}.</p>`;
    H.drawChart(H.$('#pyCh', view), r.curve, { base: 1, compare: r.bh });
    so.hidden = !printed; so.textContent = printed;
  }, err);
  H.act(H.$('#saveCode', view), async () => { const r = await H.api('/code/scripts', { body: { id: cur.id, name: H.$('#cname', view).value, code: src.value } }); cur = { ...cur, id: r.id }; H.$('#delCode', view).hidden = false; return 'Saved'; }, err);
  H.act(H.$('#qcSend', view), async () => { const r = await H.api('/qc/projects', { body: { name: H.$('#cname', view).value, code: src.value } }); return `Created QuantConnect project ${r.id}. Open the QuantConnect page to backtest it.`; }, err);
  H.$('#delCode', view).onclick = async () => { if (cur.id && confirm('Delete this script?')) { await H.api('/code/scripts/' + cur.id, { method: 'DELETE' }); H.render(); } };
}
