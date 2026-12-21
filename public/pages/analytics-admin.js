// Admin → Analytics: overview, website, sections of the app, phone line, texts, profit and loss,
// and (its own tab) system health.
let H;
export const ANALYTICS_TABS = [['overview', 'Overview'], ['web', 'Website & traffic'], ['sections', 'Section usage'], ['voice', 'Phone line'], ['sms', 'Text messages'], ['pnl', 'P&L'], ['business', 'Business'], ['funnel', 'Funnel'], ['health', 'System health']];
export const analyticsNav = (tab, days = 30) => `<div class="chips antabs">${ANALYTICS_TABS.map(([k, n]) => `<a href="${k === 'health' ? '#/admin-system' : `#/admin-analytics?tab=${k}&days=${days}`}"><button type="button" class="${k === tab ? 'on' : ''}">${n}</button></a>`).join('')}</div>`;
export function registerAnalyticsAdmin(routes, helpers) { H = helpers; routes['admin-analytics'] = page; }

const n0 = v => Math.round(+v || 0).toLocaleString('en-US');
const st = (k, v, sub = '') => `<div class="stat"><span>${k}</span><b>${v}</b>${sub ? `<small class="mu">${sub}</small>` : ''}</div>`;
// Daily bars (no library): each day a bar, the tallest day full height.
function bars(list, label) {
  const max = Math.max(1, ...list.map(x => x.n));
  return `<div class="anbars" role="img" aria-label="${H.esc(label)}">${list.map(x => `<i style="height:${Math.max(2, x.n / max * 100).toFixed(1)}%" title="${x.day}: ${x.n}"></i>`).join('')}</div><div class="anaxis mu"><span>${list[0]?.day.slice(5) || ''}</span><span>${list.at(-1)?.day.slice(5) || ''}</span></div>`;
}
const table = (rows, a, b) => (rows.length ? `<table class="slim"><tr><th>${a}</th><th class="num">${b}</th></tr>${rows.map(r => `<tr><td data-no-tr>${H.esc(r.key || r.event)}</td><td class="num">${n0(r.n)}</td></tr>`).join('')}</table>` : '<p class="mu">Nothing recorded yet.</p>');
// Page names as the menu shows them (the key itself for pages not in the menu).
const SECTION_NAMES = () => Object.fromEntries([...document.querySelectorAll('#nav a[href^="#/"]')].map(a => [a.getAttribute('href').slice(2).split('?')[0], a.textContent.trim()]));

async function page(view, q) {
  const tab = q.get('tab') || 'overview', days = [7, 30, 90, 365].includes(+q.get('days')) ? +q.get('days') : 30;
  view.innerHTML = `<h1>Admin</h1>${H.adminTabs('admin-analytics')}<div class="row" style="justify-content:space-between;align-items:center"><h2 style="margin:0">Analytics</h2>
    <label class="inline">Period <select id="andays">${[7, 30, 90, 365].map(d => `<option value="${d}" ${d === days ? 'selected' : ''}>Last ${d} days</option>`).join('')}</select></label></div>${analyticsNav(tab, days)}<div id="ano"><p class="mu card">Loading…</p></div>`;
  H.$('#andays', view).onchange = e => (location.hash = `#/admin-analytics?tab=${tab}&days=${e.target.value}`);
  if (tab === 'business') { await business(H.$('#ano', view), days); return; }
  if (tab === 'funnel') { await funnel(H.$('#ano', view), days); return; }
  let d; try { d = await H.api('/a/admin?days=' + days); } catch (x) { H.$('#ano', view).innerHTML = `<p class="err card">${H.esc(x.message)}</p>`; return; }
  const o = H.$('#ano', view), O = d.overview;
  if (tab === 'overview') {
    o.innerHTML = `<div class="card"><div class="stats">${st('Users', n0(O.users), `+${n0(O.newUsers)} in ${days} days`)}${st('Paying', n0(O.paying))}${st('Monthly revenue (MRR)', H.money(O.mrr))}${st('Active today', n0(O.activeToday))}${st(`Active in ${days} days`, n0(O.activeRange))}${st('Website visits', n0(O.webVisits), `${n0(O.uniqueVisitors)} unique a day, added up`)}${st('Calls', n0(O.calls))}${st('Text messages', n0(O.texts))}</div></div>
      <div class="grid"><div class="card"><h3>New sign-ups a day</h3>${bars(O.signups, 'Sign-ups a day')}</div><div class="card"><h3>Website visits a day</h3>${bars(d.web.visits, 'Visits a day')}</div><div class="card"><h3>Pages opened in the app a day</h3>${bars(d.sections.views, 'App page views a day')}</div></div>`;
  } else if (tab === 'web') {
    o.innerHTML = `<div class="grid"><div class="card"><h3>Visits a day</h3>${bars(d.web.visits, 'Visits a day')}</div><div class="card"><h3>Unique visitors a day</h3>${bars(d.web.unique, 'Unique visitors a day')}</div></div>
      <div class="grid"><div class="card"><h3>Pages</h3>${table(d.web.pages, 'Page', 'Visits')}</div><div class="card"><h3>Where visitors come from</h3>${table(d.web.referrers, 'Site', 'Visits')}</div></div>
      <p class="mu small-print">Counted on this server without cookies or outside trackers: a visitor is one browser a day (a one-way hash that changes every day). Search engines and bots are left out.</p>`;
  } else if (tab === 'sections') {
    const names = SECTION_NAMES(), max = Math.max(1, ...d.sections.top.map(x => x.n));
    o.innerHTML = `<div class="card"><h3>Pages opened a day</h3>${bars(d.sections.views, 'App page views a day')}</div>
      <div class="card"><h3>Most used sections</h3>${d.sections.top.length ? `<div class="anrank">${d.sections.top.map(r => `<div><span>${H.esc(names[r.key] || r.key)}</span><i style="width:${(r.n / max * 100).toFixed(1)}%"></i><b>${n0(r.n)}</b></div>`).join('')}</div>` : '<p class="mu">Nothing recorded yet.</p>'}</div>`;
  } else if (tab === 'voice') {
    o.innerHTML = `<div class="card"><div class="stats">${st('Calls in', n0(d.voice.inbound))}${st('Calls out', n0(d.voice.outbound))}${st('Minutes', n0(d.voice.minutes))}</div>${bars(d.voice.days, 'Calls a day')}</div>
      <div class="card"><h3>What callers did</h3>${table(d.voice.events.map(e => ({ key: e.event.replace(/^hotline_?/, '').replace(/_/g, ' ') || 'call', n: e.n })), 'Action', 'Times')}<p class="mu small-print">Full call log: Admin → Phone line.</p></div>`;
  } else if (tab === 'sms') {
    o.innerHTML = `<div class="card"><div class="stats">${st('Texts in', n0(d.sms.inbound))}${st('Texts out', n0(d.sms.outbound))}</div>${bars(d.sms.days, 'Texts a day')}</div>
      <div class="card"><h3>Text events</h3>${table(d.sms.events.map(e => ({ key: e.event.replace(/_/g, ' '), n: e.n })), 'Event', 'Times')}<p class="mu small-print">Every message: Admin → Calls, texts &amp; email.</p></div>`;
  } else if (tab === 'pnl') {
    const U = d.pnl.users, uc = (k, x) => (x ? st(k, `<span class="${H.cls(x.pnl)}">${H.money(x.pnl)}</span>`, `${x.pct != null ? H.pct(x.pct) : ''} on ${H.money(x.start)}`) : st(k, '-', 'no history yet'));
    o.innerHTML = `<div class="card"><h3>The business</h3><div class="stats">${st('Monthly revenue (MRR)', H.money(d.pnl.mrr))}${st('Credit packs sold', n0(d.pnl.creditPacks.n), `${n0(d.pnl.creditPacks.credits)} credits`)}</div>
      ${d.pnl.ledger.length ? `<table class="slim"><tr><th>Kind</th><th>Status</th><th class="num">Count</th><th class="num">Total</th></tr>${d.pnl.ledger.map(r => `<tr><td>${H.esc(r.kind.replace(/_/g, ' '))}</td><td>${H.esc(r.status)}</td><td class="num">${n0(r.n)}</td><td class="num">${H.money(r.total)}</td></tr>`).join('')}</table>` : '<p class="mu">No payments in this period.</p>'}</div>
      <div class="card"><h3>Users' accounts</h3><div class="stats">${uc('Real-money accounts', U.live)}${uc('Practice accounts', U.paper)}</div><p class="mu small-print">All accounts added up, from the daily snapshots: the first day of the period against the latest. Deposits and withdrawals count as changes too.</p></div>`;
  }
}

// Business (MEAS-01, src/admin/measures.js): the four numbers of the growth plan, each with what it counts.
async function business(o, days) {
  let m; try { m = await H.api('/admin/measures?days=' + days); } catch (x) { o.innerHTML = `<p class="err card">${H.esc(x.message)}</p>`; return; }
  const pc = v => (v == null ? '-' : v + '%'), C = m.conversion, A = m.attach, X = m.churn, S = m.surprise;
  o.innerHTML = `<div class="card"><div class="stats">
      ${st('Free to paid', pc(C.pct), `${n0(C.converted)} of ${n0(C.signups)} who signed up in ${days} days pay now (or are in a paid trial)`)}
      ${st('AI credit attach rate', pc(A.pct), `${n0(A.bought)} of ${n0(A.paying)} paying members bought AI credits (${n0(A.anyBought)} members in all)`)}
      ${st('Churn', pc(X.pct), `${n0(X.cancelled)} of about ${n0(X.start)} paying at the start went back to free`)}
      ${st('Surprise-charge messages', S.per100 == null ? '-' : S.per100 + ' per 100', `${n0(S.tickets)} of ${n0(S.messages)} support messages mention an unexpected charge`)}
    </div>
    <p class="mu small-print">From this server's own tables for the last ${days} days. Churn counts only paid changes (Stripe), not plans you grant in Admin. Plan changes are recorded from ${H.esc(m.recordedSince)}${m.planHistoryFrom ? ` (first one ${H.esc(new Date(m.planHistoryFrom).toLocaleDateString())})` : ', none yet'}, so churn before that is unknown. The surprise-charge count matches words like "charged", "refund" or "didn't expect": a signal to read those messages in Admin → Support, not a verdict.</p></div><div id="churnMonths"></div>`;
  churnMonths(H.$('#churnMonths', o)).catch(x => { H.$('#churnMonths', o).innerHTML = `<p class="err card">${H.esc(x.message)}</p>`; });
}
// Churn by month, why members cancelled and who is paused (GROW-07, src/billing/retention.js).
async function churnMonths(el) {
  const c = await H.api('/admin/churn?months=12');
  const pc = v => (v == null ? '-' : v + '%');
  el.innerHTML = `<div class="card"><h3>Churn by month</h3><div class="tablewrap" tabindex="0" role="region" aria-label="Churn by month"><table class="slim"><tr><th>Month</th><th class="num">Paying at start</th><th class="num">New paid</th><th class="num">Went back to free</th><th class="num">Churn</th></tr>
    ${c.months.map(m => m.unknown ? `<tr><td>${H.esc(m.month)}</td><td colspan="4" class="mu">Not recorded (plan changes are kept from MEAS-01 on)</td></tr>`
      : `<tr><td>${H.esc(m.month)}${m.partial ? ' <span class="mu">(so far)</span>' : ''}</td><td class="num">${n0(m.start)}</td><td class="num">${n0(m.newPaid)}</td><td class="num">${n0(m.cancelled)}</td><td class="num"><b>${pc(m.pct)}</b></td></tr>`).join('')}</table></div>
    <p class="mu small-print">${n0(c.payingNow)} paying now · paused: ${n0(c.paused.now)} now, ${n0(c.paused.scheduled)} starting at the end of their paid period. Paused members are not counted as churn. Typical for trading apps: 5–7% a month (docs/research/growth-channels.md).</p>
    <h3>Why members cancelled (last ${c.days} days)</h3>
    ${c.reasons.length ? `<div class="funnel wide">${c.reasons.map(r => `<div class="bar"><span>${H.esc(r.label)}</span><i style="width:${Math.max(2, r.pct || 0)}%"></i><b>${n0(r.n)} · ${pc(r.pct)}</b></div>`).join('')}</div>` : '<p class="mu">No reasons given yet.</p>'}
    <p class="mu small-print">${n0(c.skipped)} skipped the question. The question is optional and asked at most once in 30 days; Stripe's own cancel feedback is included.</p>
    ${c.notes.length ? `<details><summary>Their words (${c.notes.length})</summary><ul class="plain small-print">${c.notes.map(n => `<li><b>${H.esc(n.reason)}:</b> ${H.esc(n.note)} <span class="mu">${new Date(n.at).toLocaleDateString()}</span></li>`).join('')}</ul></details>` : ''}</div>`;
}
// Funnel (GROW-02, src/admin/funnel.js): the members who signed up in the period, step by step, and the drop to fix first.
async function funnel(o, days) {
  let f; try { f = await H.api('/a/funnel?days=' + days); } catch (x) { o.innerHTML = `<p class="err card">${H.esc(x.message)}</p>`; return; }
  const pc = v => (v == null ? '-' : v + '%'), top = Math.max(1, f.steps[1].n), worst = f.biggestDrop?.key;
  const rows = f.steps.map((s, i) => `<div class="bar${s.key === worst ? ' worst' : ''}"><span>${H.esc(s.name)}</span><i style="width:${i ? Math.min(100, Math.max(1, s.n / top * 100)).toFixed(1) : 100}%"></i><b>${n0(s.n)}${i ? ` · ${pc(s.rate)}` : ''}</b></div>`).join('');
  o.innerHTML = `<div class="card"><h3>From a first visit to a paid plan</h3>
    <div class="funnel wide">${rows}</div>
    ${f.biggestDrop ? `<div class="banner" role="status"><b>Fix first: ${H.esc(f.biggestDrop.name)}</b> (${pc(f.biggestDrop.rate)} of the step before). ${H.esc(f.biggestDrop.fix)}</div>` : '<p class="mu">Not enough sign-ups in this period to find the biggest drop.</p>'}
    ${f.referred ? `<p>${n0(f.referred.n)} of the ${n0(f.steps[1].n)} sign-ups came through a member's invite link${f.referred.pct == null ? '' : ` (${pc(f.referred.pct)})`}. The growth plan's step 3 asks for a third (Admin → Money).</p>` : ''}
    <p class="mu small-print">Members who signed up in the last ${days} days, followed through each step; each rate is the share of the step before it. Visits count one visitor per address and browser a day, so the sign-up rate (${pc(f.visitRate)}) is a floor and is not ranked. A member can start a trial without a practice trade, so a rate can pass 100%. Paying means on a paid plan now, past the trial. From this server's own tables; no outside tracker.</p></div>`;
}
