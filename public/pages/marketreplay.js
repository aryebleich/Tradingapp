// REPLAY-01: Market replay (Trade tools → Chart → Market replay, #/chart/marketreplay). A past day plays bar by bar
// and the member practices with pretend money, or one of their own closed trades is shown on its chart (?trade=<id>).
// Data: src/trading/marketreplay.js. The practice numbers stay in this page (public/replay-core.js).
import { fontPx } from '../display.js';
import { fresh, buy, sell, score, worth } from '../replay-core.js';
import { isTradingDay, nyParts } from '../market-calendar.js';
let H;
export function registerMarketReplay(routes, helpers) { H = helpers; routes.marketreplay = page; }
const ny = (t, o) => new Date(t).toLocaleString('en-US', { timeZone: 'America/New_York', ...o });
const clock = t => ny(t, { hour: 'numeric', minute: '2-digit' }), day = t => ny(t, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const pct = v => `${v > 0 ? '+' : ''}${v.toFixed(2)}%`, FROM = 5;
// The last day the market was open before today (weekends and holidays left out).
const pastDay = () => { let t = Date.now(), d; do { t -= 864e5; d = nyParts(t).day; } while (!isTradingDay(d)); return d; };

async function page(view, q) {
  const { esc } = H, trade = q?.get?.('trade') || '';
  view.innerHTML = `<div class="pagehead"><div><h1>Market replay</h1><p class="mu" style="margin:4px 0 0">${trade ? 'Your own trade on the chart of its time.' : 'Trade a real past day, bar by bar, with pretend money.'}</p></div></div>
    ${trade ? '<p><a href="#/insights?tab=journal">Back to the journal</a> · <a href="#/chart/marketreplay">Practice on a past day</a></p>' : `<form class="card rpform" id="mrForm"><label>Symbol<input name="symbol" value="${esc(q?.get?.('symbol') || 'SPY')}" maxlength="7" autocapitalize="characters" autocomplete="off" data-no-tr></label>
      <label>Day<input name="day" type="date" max="${pastDay()}" value="${esc(q?.get?.('day') || pastDay())}"></label><button type="submit">Load the day</button><button type="button" class="ghost" id="mrRnd">Surprise me</button>
      <p class="mu small-print">Surprise me picks a well-known stock and a day, and hides both until the end.</p></form>`}<div class="err" id="mrErr" role="alert"></div><div id="mrOut"></div>`;
  const out = H.$('#mrOut', view), err = H.$('#mrErr', view); let no = 0;
  const load = async path => {
    const mine = ++no; err.textContent = ''; out.innerHTML = '<div class="card"><p class="mu">Loading the prices…</p></div>';
    try { const d = await H.api('/market-replay' + path); if (mine === no && out.isConnected) (d.trade ? mineView : practice)(out, d, () => load('/surprise')); } catch (e) { if (mine === no) { out.innerHTML = ''; err.textContent = e.message; } }
  };
  if (trade) return load('/trade/' + encodeURIComponent(trade));
  const f = H.$('#mrForm', view);
  f.onsubmit = e => { e.preventDefault(); load(`?symbol=${encodeURIComponent(f.symbol.value.trim().toUpperCase())}&day=${encodeURIComponent(f.day.value)}`); };
  H.$('#mrRnd', view).onclick = () => load('/surprise');
  if (q?.get?.('symbol') && q?.get?.('day')) return load(`?symbol=${encodeURIComponent(q.get('symbol').toUpperCase())}&day=${encodeURIComponent(q.get('day'))}`);
}

/** Candles up to bar i, with marks [{ i, side, price }] and an optional dashed level. */
function draw(cv, bars, i, { marks = [], level = null } = {}) {
  const w = cv.clientWidth, h = cv.clientHeight; if (!w) return;
  const k = Math.min(3, devicePixelRatio || 1); if (cv.width !== Math.round(w * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); }
  const g = cv.getContext('2d'), css = getComputedStyle(document.documentElement), C = v => css.getPropertyValue(v).trim(); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
  const seen = bars.slice(0, i + 1), slots = bars.length, pr = 58, step = (w - pr - 6) / slots, bw = Math.max(1, Math.min(12, step * 0.65));
  let lo = Math.min(...seen.map(b => b.l)), hi = Math.max(...seen.map(b => b.h)); if (level) { lo = Math.min(lo, level); hi = Math.max(hi, level); }
  for (const m of marks) if (m.i <= i) { lo = Math.min(lo, m.price); hi = Math.max(hi, m.price); }
  const pad = (hi - lo || hi * 0.01) * 0.12; lo -= pad; hi += pad;
  const y = p => 8 + (hi - p) / (hi - lo) * (h - 32), x = n => 4 + step * (n + 0.5);
  g.font = `${fontPx(11)}px system-ui, sans-serif`; g.textBaseline = 'middle'; g.lineWidth = 1;
  for (let n = 0; n <= 4; n++) { const p = lo + (hi - lo) * n / 4; g.strokeStyle = C('--bd'); g.beginPath(); g.moveTo(0, y(p)); g.lineTo(w - pr, y(p)); g.stroke(); g.fillStyle = C('--mu'); g.fillText(p.toFixed(p < 10 ? 3 : 2), w - pr + 6, y(p)); }
  if (level) { g.setLineDash([5, 4]); g.strokeStyle = C('--mu'); g.beginPath(); g.moveTo(0, y(level)); g.lineTo(w - pr, y(level)); g.stroke(); g.setLineDash([]); }
  seen.forEach((b, n) => {
    const up = b.c >= b.o; g.strokeStyle = g.fillStyle = C(up ? '--gr' : '--rd');
    g.beginPath(); g.moveTo(x(n), y(b.h)); g.lineTo(x(n), y(b.l)); g.stroke();
    const a = y(Math.max(b.o, b.c)), z = y(Math.min(b.o, b.c)); g.fillRect(x(n) - bw / 2, a, bw, Math.max(1, z - a));
  });
  for (const m of marks) if (m.i <= i) { // a triangle under a buy, over a sell, with a letter: never color alone
    const up = m.side === 'buy', b = bars[m.i], yy = up ? y(Math.min(b.l, m.price)) + 12 : y(Math.max(b.h, m.price)) - 12, d = up ? 7 : -7; g.fillStyle = C('--ac');
    g.beginPath(); g.moveTo(x(m.i), yy - d); g.lineTo(x(m.i) - 6, yy + d * 0.6); g.lineTo(x(m.i) + 6, yy + d * 0.6); g.closePath(); g.fill();
    g.fillStyle = C('--tx'); g.textAlign = 'center'; g.fillText(up ? 'B' : 'S', x(m.i), Math.max(8, Math.min(h - 30, yy + d * 1.9))); g.textAlign = 'start';
  }
}
/** Play, pause and step for one chart. It stops by itself when the page is left. */
function player(root, { from, to, start, onBar }) {
  let i = start, timer = null; const $ = s => H.$(s, root), play = $('[data-play]'), speed = $('[data-speed]');
  const stop = () => { clearInterval(timer); timer = null; play.textContent = 'Play'; };
  const go = n => { i = Math.max(from, Math.min(to, n)); if (i === to) stop(); $('[data-back]').disabled = i <= from; $('[data-next]').disabled = play.disabled = i >= to; onBar(i); };
  const run = () => { clearInterval(timer); play.textContent = 'Pause'; timer = setInterval(() => (root.isConnected ? go(i + 1) : stop()), +speed.value); };
  play.onclick = () => (timer ? stop() : run()); speed.onchange = () => { if (timer) run(); };
  $('[data-next]').onclick = () => { stop(); go(i + 1); }; $('[data-back]').onclick = () => { stop(); go(i - 1); };
  const ro = new ResizeObserver(() => (root.isConnected ? onBar(i) : ro.disconnect())); ro.observe($('canvas'));
  return { go, stop, at: () => i };
}
const bar = back => `<div class="rpctl"><button type="button" class="ghost" data-back ${back ? '' : 'hidden'}>Back</button><button type="button" data-play>Play</button><button type="button" class="ghost" data-next>Next bar</button>
  <label class="rpspeed">Speed<select data-speed><option value="1200">Slow</option><option value="500" selected>Normal</option><option value="150">Fast</option></select></label></div>`;

function practice(out, d, again) {
  const { esc, money, cls } = H, last = d.bars.length - 1; let s = fresh(), done = false;
  const name = d.mystery ? 'Mystery stock' : d.symbol, when = d.mystery ? 'a hidden day' : day(d.bars[0].t);
  out.innerHTML = `<section class="card rpcard"><div class="rphead"><h2 data-no-tr>${esc(name)}</h2><span class="mu">${esc(when)}</span><b class="rpprice" data-price></b></div>
    <canvas class="rpcv" role="img" aria-label="Price chart of the replayed day"></canvas><p class="mu rpnow" data-now></p>${bar(false)}
    <div class="rptrade"><button type="button" data-buy="0.5">Buy with half</button><button type="button" data-buy="1">Buy with all</button><button type="button" class="ghost" data-sell>Sell all</button><button type="button" class="ghost" data-end>End the day</button></div>
    <dl class="rpstats"><div><dt>Pretend account</dt><dd data-val></dd></div><div><dt>Gain or loss</dt><dd data-pnl></dd></div><div><dt>You hold</dt><dd data-qty></dd></div></dl>
    <div data-result role="status"></div><p class="mu small-print">You start with ${money(10000)} of pretend money. Buys and sells fill at the last price shown, without costs. Real orders fill at other prices. No order is placed and nothing here changes your accounts.</p></section>`;
  const root = H.$('.rpcard', out), $ = q => H.$(q, root), cv = $('canvas');
  const show = i => {
    const px = d.bars[i].c, v = worth(s, px), g = v - 10000;
    draw(cv, d.bars, i, { marks: s.trades, level: d.prevClose });
    $('[data-price]').textContent = money(px); $('[data-now]').textContent = `${clock(d.bars[i].t + d.minutes * 60e3)} New York time · bar ${i + 1} of ${last + 1}${d.prevClose ? ' · dashed line: the close the day before' : ''}`;
    $('[data-val]').textContent = money(v); $('[data-pnl]').textContent = `${money(g)} (${pct(g / 100)})`; $('[data-pnl]').className = cls(g);
    $('[data-qty]').textContent = s.qty ? `${s.qty.toFixed(2)} shares at ${money(s.avg)}` : 'Nothing';
    H.$$('[data-buy]', root).forEach(b => { b.disabled = done || i >= last || s.cash < 1; }); $('[data-sell]').disabled = done || i >= last || !s.qty; $('[data-end]').disabled = done;
    if (i >= last && !done) end();
  };
  const p = player(root, { from: FROM, to: last, start: Math.min(FROM, last - 1), onBar: show });
  function end() {
    done = true; H.$$('.rptrade, .rpcard > .rpctl', out).forEach(x => { x.hidden = true; }); const r = score(s, d.bars, FROM, last), diff = r.pct - r.hold;
    $('[data-result]').innerHTML = `<div class="rpres"><h3>${d.mystery ? `It was ${esc(d.symbol)} on ${esc(day(d.bars[0].t))}` : 'The day is over'}</h3><p>You ended with <b>${money(r.value)}</b>, <span class="${cls(r.pnl)}">${pct(r.pct)}</span>. Buying at the start and holding would have made <span class="${cls(r.hold)}">${pct(r.hold)}</span>.</p>
      <p class="mu">${!r.buys ? 'You didn\'t buy. Staying out is a choice too.' : Math.abs(diff) < 0.05 ? 'That is about the same as holding.' : diff > 0 ? 'You did better than holding on this day. One day says little about skill; try several.' : 'Holding did better on this day. Look at where you bought and sold on the chart.'}</p>
      <div class="rpctl"><button type="button" data-again>Same day again</button><button type="button" class="ghost" data-new>Another surprise day</button></div></div>`;
    $('[data-again]').onclick = () => practice(out, { ...d, mystery: false }, again); $('[data-new]').onclick = again;
  }
  H.$$('[data-buy]', root).forEach(b => { b.onclick = () => { s = buy(s, d.bars[p.at()].c, +b.dataset.buy, p.at()); show(p.at()); }; });
  $('[data-sell]').onclick = () => { s = sell(s, d.bars[p.at()].c, p.at()); show(p.at()); };
  $('[data-end]').onclick = () => { p.stop(); p.go(last); };
  p.go(p.at());
}

function mineView(out, d) {
  const { esc, money, cls } = H, t = d.trade, last = d.bars.length - 1, intraday = d.minutes < 1440, stamp = x => (intraday ? `${day(x)}, ${clock(x)}` : day(x));
  const marks = [{ i: d.entryBar, side: 'buy', price: d.adjusted ? d.bars[d.entryBar].c : t.entry }, { i: d.exitBar, side: 'sell', price: d.adjusted ? d.bars[d.exitBar].c : t.exit }];
  out.innerHTML = `<section class="card rpcard"><div class="rphead"><h2 data-no-tr>${esc(t.symbol)}</h2><span class="mu">${+t.qty} bought at ${money(t.entry)}, sold at ${money(t.exit)}</span><b class="rpprice ${cls(t.pnl)}">${money(t.pnl)}</b></div>
    <canvas class="rpcv" role="img" aria-label="Price chart with your buy and your sell"></canvas><p class="mu rpnow" data-now></p>${bar(true)}
    <dl class="rpstats"><div><dt>Bought</dt><dd>${esc(stamp(t.openedAt))}</dd></div><div><dt>Sold</dt><dd>${esc(stamp(t.closedAt))}</dd></div>${d.during ? `<div><dt>Best moment while you held it</dt><dd class="${cls(d.during.bestPnl)}">${money(d.during.bestPnl)}</dd></div><div><dt>Worst moment</dt><dd class="${cls(d.during.worstPnl)}">${money(d.during.worstPnl)}</dd></div>` : ''}</dl>
    <p class="mu small-print">${d.adjusted ? 'The chart is adjusted for splits and dividends since then, so your prices don\'t match it. The marks show the time of your buy and sell. ' : ''}B is your buy, S is your sell. ${intraday ? 'Each bar is 5 minutes, New York time.' : 'Each bar is one day.'} Best and worst use the highest and lowest price of each bar.</p></section>`;
  const root = H.$('.rpcard', out), now = H.$('[data-now]', root);
  const p = player(root, { from: Math.min(1, last), to: last, start: last, onBar: i => { draw(H.$('canvas', root), d.bars, i, { marks }); now.textContent = `${intraday ? stamp(d.bars[i].t) : ny(d.bars[i].t + 12 * 3600e3, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} · ${money(d.bars[i].c)}`; } });
  // The whole trade shows first. Play starts again a few bars before the buy.
  const play = H.$('[data-play]', root), start = play.onclick; p.go(last); play.disabled = false; play.textContent = 'Play';
  play.onclick = () => { if (p.at() >= last) p.go(Math.max(Math.min(1, last), d.entryBar - 5)); start(); };
}
