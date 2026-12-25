// Speed lab (#/speedlab, HOME-02F): why high-frequency trading doesn't work from home, shown with a
// market maker simulated on made-up prices (public/speedlab-core.js). It never places orders.
import { FIELDS, NOTE, clean, compare, raceLoss, simulate } from '../speedlab-core.js';

let H;
export function registerSpeedLab(routes, helpers) { H = helpers; routes.speedlab = speedlab; }

const usd = v => `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const cls = v => (Math.round(v) > 0 ? 'pos' : Math.round(v) < 0 ? 'neg' : '');
export const speedName = ms => (ms < 1 ? `${+(ms * 1000).toFixed(1)} µs` : ms < 1000 ? `${+ms.toFixed(1)} ms` : `${+(ms / 1000).toFixed(1)} s`);
const PRESETS = [
  ['home', 'From home', { latency: 200, share: 30, fee: 0 }],
  ['server', 'Rented server', { latency: 5, share: 30, fee: 0 }],
  ['pro', 'At the exchange', { latency: 0.005, share: 60, fee: -0.2 }],
];
const LABELS = {
  latency: ['Your speed (ms to change a quote)', 'any'], rival: ['Fastest rivals (ms)', 'any'], half: ['Half the spread (cents)', '0.1'],
  orders: ['Everyday orders a minute', '1'], share: ['Share that reaches you (%)', '1'], jumps: ['Price jumps a minute', '0.1'], jump: ['Average jump (cents)', '0.1'],
  fee: ['Fee a share (cents, minus for a rebate)', '0.01'], size: ['Shares per quote', '1'], cap: ['Most shares held', '1'], days: ['Days', '1'],
};
const inputs = keys => keys.map(k => { const [v, lo, hi] = FIELDS[k], [t, step] = LABELS[k]; return `<label>${t}<input name="${k}" type="number" inputmode="decimal" min="${lo}" max="${hi}" step="${step}" value="${v}" required></label>`; }).join('');

function chart(series) {
  const W = 700, h = 190, vals = series.flatMap(s => s.ys).concat(0), lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const y = v => (h - 6 - (v - lo) / span * (h - 12)).toFixed(1), path = ys => ys.map((v, i) => `${i ? 'L' : 'M'}${(i / (ys.length - 1) * W).toFixed(1)},${y(v)}`).join('');
  return `<figure class="ofi-fig"><svg class="ofi-chart" viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" role="img" aria-label="Simulated profit and loss added up over the days"><line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" class="hl"/>${series.map(s => `<path d="${path(s.ys)}" class="ln ${s.cls}" vector-effect="non-scaling-stroke"/>`).join('')}</svg>
    <figcaption class="legend">${series.map(s => `<span><i class="sw ${s.cls}"></i>${s.name}: ${usd(s.ys.at(-1))}</span>`).join('')}</figcaption></figure>`;
}

function speedlab(view) {
  view.innerHTML = `<div class="pagehead"><h1>Speed lab</h1><p class="mu" style="margin:4px 0 0">High-frequency trading firms earn tiny amounts, thousands of times a day, by being faster than everyone else. Set your own speed and see what the same strategy earns.</p></div>
    <div class="banner warn" role="note"><b>${NOTE}</b></div>
    <form class="card" id="slF" novalidate><h2>Your setup</h2>
      <div class="chips" role="group" aria-label="Starting points">${PRESETS.map(([k, t]) => `<button type="button" class="chip" data-preset="${k}" aria-pressed="${k === 'home'}">${t}</button>`).join('')}</div>
      <div class="row">${inputs(['latency', 'half', 'fee'])}</div>
      <details><summary>The market and your limits</summary><div class="row">${inputs(['rival', 'orders', 'share', 'jumps', 'jump', 'size', 'cap', 'days'])}</div></details>
      <p><button>Run</button> <button type="button" class="ghost" id="slNew">Try different days</button></p><div class="err" role="alert"></div></form>
    <div id="slOut" aria-live="polite"></div>
    <div class="card"><h2>How the strategy works</h2><ol><li>You offer to buy just under the fair price and to sell just over it.</li><li>Everyday orders trade with you, and you keep half the spread each time.</li><li>When news moves the price, your old offer is wrong for a moment. If a faster trader gets there before you change it, you lose the difference.</li></ol>
      <p class="mu small-print">Left out, and most of it would make a slow trader's result worse: your place in the line at each price, orders filled in part, data that arrives late, and price moves that keep going the same way.</p></div>
    <div class="card"><h2>What works without speed</h2><p>Nobody at home wins a race measured in millionths of a second. Slower styles don't have to:</p><ul><li><b>Hold longer.</b> Over days or months, a fraction of a second costs almost nothing.</li><li><b>Use limit orders,</b> so you choose the price instead of paying the spread.</li><li><b>Trade less.</b> Every trade pays the spread again.</li><li><b>Test first</b> with costs included, then on the practice account.</li></ul>
      <p class="mu small-print">Most people who day trade lose money. In a study of Brazilian futures traders, 97% of those who kept at it for more than 300 days lost money (<a href="https://papers.ssrn.com/sol3/papers.cfm?abstract_id=3423101" target="_blank" rel="noopener">Chague, De-Losso and Giovannetti</a>).</p></div>
    ${H.related([['pairs/ofi', 'Order flow (OFI) lab'], ['strategies/backtest', 'Backtest with costs'], ['daytrader', 'Day trading hub'], ['pairs', 'Pairs trading']])}`;
  const f = H.$('#slF', view), out = H.$('#slOut', view), err = H.$('.err', f);
  let seed = 1;
  const mark = k => H.$$('[data-preset]', f).forEach(b => { const on = b.dataset.preset === k; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); });
  const run = () => {
    err.textContent = '';
    const bad = [...f.elements].find(x => x.name && !x.checkValidity());
    if (bad) { const [, lo, hi] = FIELDS[bad.name]; const d = bad.closest('details'); if (d) d.open = true; err.textContent = `${LABELS[bad.name][0]}: enter a number from ${lo.toLocaleString('en-US')} to ${hi.toLocaleString('en-US')}.`; bad.focus(); return; }
    const o = clean({ ...H.form(f), seed }), me = simulate(o), rows = compare(o), a = me.avg, best = rows[0];
    const lostPct = a.races ? Math.round(a.lost / a.races * 100) : 0;
    const line = (t, v, note) => `<tr><td>${t}<br><span class="mu small-print">${note}</span></td><td class="num nowrap ${cls(v)}">${usd(v)}</td></tr>`;
    out.innerHTML = `<div class="card"><h2>At ${speedName(o.latency)}: <span class="${cls(a.total)}">${usd(a.total)}</span> on an average day</h2>
        <p>${a.races ? `The price jumped past your offer ${Math.round(a.races)} times a day, and a faster trader got there first ${lostPct}% of the time.` : 'The price never jumped past your offer, so speed made no difference.'} ${me.won} of ${o.days} simulated days made money. The worst day was ${usd(me.worst)}.</p>
        ${chart(best.latency === o.latency ? [{ name: `You (${speedName(o.latency)})`, ys: me.curve, cls: 's1' }] : [{ name: `You (${speedName(o.latency)})`, ys: me.curve, cls: 's1' }, { name: `The same days at ${speedName(best.latency)}`, ys: best.curve, cls: 's2' }])}
        <p class="mu small-print">Simulated profit and loss added up over ${o.days} made-up days.</p></div>
      <div class="grid" style="margin-bottom:16px"><div class="card"><h2>Where the money goes, per day</h2><table class="slim"><tbody>${line('Spread earned', a.spread, `${Math.round(a.fills)} everyday orders`)}${line('Lost to faster traders', a.picked, `${Math.round(a.lost)} of ${Math.round(a.races)} races`)}${line('Shares you were holding', a.held, 'their price moved while you held them')}${line(o.fee < 0 ? 'Rebates' : 'Fees', a.fees, 'on every share traded')}${line('Closing out at the end of the day', a.close, 'nothing is held overnight')}${line('Total', a.total, 'average day')}</tbody></table></div>
        <div class="card"><h2>The same days at other speeds</h2><p class="mu small-print" style="margin-top:0">Only the speed changes. Everything else stays as you set it.</p><div class="tablewrap" tabindex="0" role="region" aria-label="Results by speed"><table class="slim"><thead><tr><th>Speed</th><th class="num">Races lost</th><th class="num">Average day</th><th class="num">Good days</th></tr></thead><tbody>${rows.map(r => `<tr${r.latency === o.latency ? ' aria-current="true"' : ''}><td class="nowrap"><b>${speedName(r.latency)}</b>${r.latency === o.latency ? ' <span class="pill">you</span>' : ''}</td><td class="num">${Math.round(raceLoss(r.latency, o.rival) * 100)}%</td><td class="num ${cls(r.avg.total)}">${usd(r.avg.total)}</td><td class="num">${Math.round(r.won / o.days * 100)}%</td></tr>`).join('')}</tbody></table></div>
        <p class="mu small-print">Good days are the ones that made money. µs is a millionth of a second, ms a thousandth. In a study of London stocks, a typical race lasted 5 to 10 µs, about one a minute in each large stock (<a href="https://www.nber.org/papers/w29011" target="_blank" rel="noopener">Aquilina, Budish and O'Neill</a>). The other numbers are our assumptions, and you can change them.</p></div></div>`;
  };
  f.onsubmit = e => { e.preventDefault(); run(); };
  f.oninput = () => mark(null);
  H.$('#slNew', view).onclick = () => { seed++; run(); };
  H.$$('[data-preset]', f).forEach(b => (b.onclick = () => { for (const [k, v] of Object.entries(PRESETS.find(p => p[0] === b.dataset.preset)[2])) f.elements[k].value = v; mark(b.dataset.preset); run(); }));
  mark('home'); run();
}
