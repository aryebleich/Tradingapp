// The day trading hub (#/daytrader, DAY-01, docs/research/daytrader-pains.md): the tilt meter, the day plan
// (optionally enforced on buys), the pattern-day-trader counter, the end-of-day review, achievements for
// discipline, and the ten problems day traders report most with what Brightolio does about each.
// Data: GET/PUT /api/daycoach (src/trading/daycoach.js).
import { readyHtml } from '../riskpreview.js';
let H;
export function registerDayTrader(routes, helpers) { H = helpers; Object.assign(routes, { daytrader }); }

// The ten problems, each with what the site does about it and where.
export const PAINS = [
  ['Most day traders lose money', 'Large studies found that the great majority of day traders lose money after costs (Brazil: 97% of those who kept at it for 300 days; Taiwan: losses every year for 15 years).', 'Practice on the free paper account first, and see your own record honestly: win rate, average win and loss, results after costs.', [['#/insights', 'Your performance'], ['#/insights?tab=coach', 'Journal coach']]],
  ['Revenge trading after a loss', 'Jumping straight back in, bigger, to win the money back.', 'The tilt meter on this page watches for quick re-entries and bigger size after a loss. Risk controls add a cool-down after a losing trade.', [['#/risk', 'Risk controls']]],
  ['Overtrading', 'Far more trades than planned, each paying the spread.', 'Set a most-trades number in your day plan and turn on "Hold me to this plan": buys stop when you reach it. Selling always works.', []],
  ['A bad day turns into a disaster', 'No line where the day ends.', 'A daily loss limit stops new buys for the day; the kill switch stops everything at once.', [['#/risk', 'Daily loss limit']]],
  ['Margin and buying-power surprises', 'The $25,000 pattern-day-trader rule ended on June 4, 2026, but brokers now apply intraday margin rules: day-trading buying power can shrink during the day, and a margin call can still stop new trades.', 'The day-trades card shows your recent day trades on each real account, and the active desk shows the buying power your broker reports. A daily loss limit keeps one bad day from turning into a margin call.', [['#/active', 'Active trading desk'], ['#/margin', 'Margin center']]],
  ['Hidden costs', 'Spreads, slippage and fees that the screen never adds up.', 'Execution & routing shows the price you got against the quote, and every plan price is shown before you pay.', [['#/execution', 'Execution & routing']]],
  ['Trading without a plan', 'No stop, no size rule, no setup.', 'The day plan on this page (setups, the one rule, when to stop), the position size calculator, and guardian stops that sell at your level.', [['#/tradetools', 'Position size calculator']]],
  ['Slow or frozen apps at the open', 'The moment that matters most is when apps fail.', 'Hotkeys and a price ladder on the active desk, a live status page, and a queue that keeps automated orders instead of losing them when a broker is briefly down.', [['#/active', 'Active trading desk'], ['/status', 'System status']]],
  ['Hype and noise', 'Finfluencer tips and headlines with no context.', 'News with plain-language AI summaries, and the morning picks with their reasons and risks shown side by side.', [['#/newspicks', 'AI morning picks'], ['#/research', 'Research & news']]],
  ['Learning alone, with no feedback', 'The same mistakes, week after week.', 'The end-of-day review on this page, the journal with moods and notes, the weekly habits coach, mistake replay and the learning center.', [['#/insights?tab=journal', 'Journal'], ['#/learn', 'Learning center']]],
];

const LEVEL = { calm: ['Calm', 'pos'], warm: ['Warming up', 'warn'], hot: ['Tilt risk high', 'neg'] };

async function daytrader(view) {
  view.innerHTML = `<div class="pagehead"><div><h1>Day trading hub</h1><p class="mu" style="margin:4px 0 0">Plan the day, notice tilt before it costs you, know your day trades left, and review the day. Everything here is about your process; nothing predicts the market.</p></div></div>
    <div id="dtOut"><div class="card"><div class="skel"><div class="h1"></div><div></div><div class="box"></div></div></div></div>`;
  let d; try { d = await H.api('/daycoach'); } catch (e) { H.$('#dtOut', view).innerHTML = `<div class="card"><p class="err">${H.esc(e.message)}</p></div>`; return; }
  const out = H.$('#dtOut', view); if (!out) return;
  const esc = H.esc, t = d.tilt, [lv, tone] = LEVEL[t.level] || LEVEL.calm, p = d.plan || {};
  const money = v => (H.money ? H.money(v) : `$${(+v).toFixed(2)}`);
  out.innerHTML = `<div class="dt-grid">
    <section class="card dt-tilt dt-${t.level}" aria-labelledby="dtTiltH"><h2 id="dtTiltH">Tilt meter</h2>
      <div class="dt-meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${t.score}" aria-label="Tilt score ${t.score} of 100"><span style="width:${t.score}%"></span></div>
      <p class="dt-level"><b class="${tone}">${lv}</b> <span class="mu">${t.score} of 100</span></p>
      <p>${esc(t.advice)}</p>
      ${t.signs.length ? `<ul class="dt-signs">${t.signs.map(s => `<li>${esc(s.text)}</li>`).join('')}</ul>` : '<p class="mu">No warning signs today.</p>'}
      <p class="mu dt-today">Today: ${t.today.trades} buy${t.today.trades === 1 ? '' : 's'}, ${t.today.closed} closed (${t.today.wins} won, ${t.today.losses} lost), ${t.today.pnl >= 0 ? '' : '−'}${money(Math.abs(t.today.pnl))} realized${t.typical ? ` · usual day: ${t.typical} buys` : ''}.</p>
      ${t.level === 'hot' && !d.limits.kill ? '<p><a class="btn small" href="#/risk">Open risk controls (kill switch, cool-down)</a></p>' : ''}
    </section>
    <section class="card" aria-labelledby="dtPdtH"><h2 id="dtPdtH">${d.pdtEnded ? 'Day trades' : 'Day trades left'}</h2>
      ${d.pdt.length ? `<ul class="dt-pdt">${d.pdt.map(a => `<li><b data-no-tr>${esc(a.account)}</b> ${d.pdtEnded ? `${a.used} in the last 5 trading days` : a.exempt ? `<span class="pos">no limit: at or above ${money(d.pdtEquity)}</span>` : `<span class="${a.left ? '' : 'neg'}">${a.left} of ${a.max} left</span> <span class="mu">(${a.used} used in the last 5 trading days)</span>`}</li>`).join('')}</ul>`
        : '<p class="mu">No real-account trades yet. The paper account has no day-trade limit.</p>'}
      <p class="mu small">${d.pdtEnded ? `${esc(d.pdtText)} Cash accounts still follow settlement rules: money from a sale can be used again once it settles.` : `The pattern-day-trader rule (FINRA 4210): a margin account under ${money(d.pdtEquity)} may make 3 day trades in any 5 trading days. Cash accounts follow settlement rules instead. Your broker's count is the official one.`}</p>
    </section>
  </div>
  <section class="card" aria-labelledby="dtPlanH"><h2 id="dtPlanH">Today's plan</h2>
    ${d.block ? `<p class="banner warn">${esc(d.block)}</p>` : ''}
    <form id="dtPlan" class="grid2" style="gap:10px">
      <label>Most trades today <small class="mu">(0 = no limit)</small><input name="maxTrades" type="number" min="0" max="200" inputmode="numeric" value="${+p.maxTrades || 0}"></label>
      <label>Stop after this many losing trades <small class="mu">(0 = off)</small><input name="maxLosers" type="number" min="0" max="50" inputmode="numeric" value="${+p.maxLosers || 0}"></label>
      <label>No new buys after <small class="mu">(New York time)</small><input name="stopAt" type="time" value="${esc(p.stopAt || '')}"></label>
      <label>Setups I trade today<input name="setups" maxlength="200" value="${esc(p.setups || '')}" placeholder="e.g. opening range breakout, VWAP reclaim"></label>
      <label style="grid-column:1/-1">My one rule<input name="rule" maxlength="200" value="${esc(p.rule || '')}" placeholder="e.g. every trade has a stop before I enter"></label>
      <label class="chk2" style="grid-column:1/-1"><input type="checkbox" name="hold" ${p.hold ? 'checked' : ''}> Hold me to this plan: block new buys when I reach my limits (selling always works)</label>
      <div><button>${d.planSaved ? 'Update plan' : 'Save plan'}</button> <span id="dtPlanMsg" class="mu" role="status"></span></div>
    </form>
    ${d.limits.maxDailyLossUsd ? `<p class="mu small">Your daily loss limit is ${money(d.limits.maxDailyLossUsd)} (Risk controls).</p>` : '<p class="mu small">Tip: set a daily loss limit in <a href="#/risk">Risk controls</a> so a bad day has an end.</p>'}
  </section>
  <section class="card" aria-labelledby="dtRevH"><h2 id="dtRevH">End-of-day review</h2>
    <form id="dtReview">
      <fieldset class="dt-stars"><legend>How well did you follow your plan today?</legend>${[1, 2, 3, 4, 5].map(n => `<label><input type="radio" name="score" value="${n}" ${d.review?.score === n ? 'checked' : ''}> ${n}</label>`).join('')}</fieldset>
      <label class="chk2"><input type="checkbox" name="kept" ${d.review?.kept ? 'checked' : ''}> I kept my plan today</label>
      <label>One lesson for tomorrow<input name="lesson" maxlength="300" value="${esc(d.review?.lesson || '')}" placeholder="e.g. waited for my setup instead of chasing"></label>
      <div><button>${d.review ? 'Update review' : 'Save review'}</button> <span id="dtRevMsg" class="mu" role="status"></span></div>
    </form>
  </section>
  <section class="card" aria-labelledby="dtReadyH"><h2 id="dtReadyH">Before real money</h2><div id="dtReady"><p class="mu">Loading your checklist…</p></div></section>
  <section class="card" aria-labelledby="dtBadgeH"><h2 id="dtBadgeH">Achievements</h2>
    <p class="mu">Earned for good habits only: planning, reviewing, staying cool, practicing. Never for the number of trades, profit or risk.</p>
    <p class="dt-streak">${d.badges.streak ? `🔥 <b>${d.badges.streak}</b> day${d.badges.streak === 1 ? '' : 's'} in a row with a plan kept` : 'Start a streak: write a plan, then review the day and say you kept it.'} · <b>${d.badges.earned}</b> of ${d.badges.list.length} earned</p>
    <ul class="dt-badges">${d.badges.list.map(b => `<li class="${b.earned ? 'on' : ''}"><span class="dt-ic" aria-hidden="true">${b.icon}</span><b>${esc(b.name)}</b><small class="mu">${b.earned ? 'Earned' : esc(b.how)}</small></li>`).join('')}</ul>
  </section>
  <section class="card" aria-labelledby="dtPainH"><h2 id="dtPainH">The 10 problems day traders have, and what helps</h2>
    <ol class="dt-pains">${PAINS.map(([title, pain, fix, links]) => `<li><b>${esc(title)}</b><p class="mu">${esc(pain)}</p><p>${esc(fix)}</p>${links.length ? `<p class="dt-links">${links.map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join('')}</p>` : ''}</li>`).join('')}</ol>
    <p class="mu small">Day trading is risky and most people who try it lose money. Practice on paper first. Not investment advice.</p>
  </section>`;
  H.api('/daycoach/ready').then(r => readyHtml(r, { links: true }), e => `<p class="err">${esc(e.message)}</p>`).then(h => { const el = H.$('#dtReady', view); if (el) el.innerHTML = h; });
  const say = (id, msg, err) => { const el = H.$(id, view); if (el) { el.textContent = msg; el.className = err ? 'err' : 'mu'; } };
  H.$('#dtPlan', view).onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target), body = { maxTrades: f.get('maxTrades'), maxLosers: f.get('maxLosers'), stopAt: f.get('stopAt'), setups: f.get('setups'), rule: f.get('rule'), hold: f.get('hold') === 'on' };
    try { await H.api('/daycoach/plan', { method: 'PUT', body }); say('#dtPlanMsg', 'Saved.'); daytrader(view); } catch (err) { say('#dtPlanMsg', err.message, true); }
  };
  H.$('#dtReview', view).onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target), body = { score: f.get('score'), kept: f.get('kept') === 'on', lesson: f.get('lesson') };
    try { await H.api('/daycoach/review', { method: 'PUT', body }); say('#dtRevMsg', 'Saved. Nice work reviewing the day.'); daytrader(view); } catch (err) { say('#dtRevMsg', err.message, true); }
  };
}
