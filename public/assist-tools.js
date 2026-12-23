// Brightolio Assist's tools (ASSIST-03): the payday reminder, the tax-form reminder, one month in plain words and
// the letter to support. The letter and a pasted statement stay on this device.
import { copyText, openBeside } from './alpaca-open.js';
import { TOPICS, PRIVATE_NUMBER, letter, readStatement, plainWords } from './assist-guides.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = v => Number(v).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const dayText = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
const textBox = (r, on) => (r.text === 'off' ? '' : r.text === 'phone' ? '<p class="mu small-print">Want a text instead? <a href="#/settings">Verify your phone</a> first.</p>'
  : `<label class="check"><input type="checkbox" name="text" ${on ? 'checked' : ''}> Text me this reminder. Message rates may apply. Reply STOP any time to opt out.</label>`);

async function deposit(el, H, g) {
  let r = await H.api('/open-assistant/reminders');
  const draw = (edit = !r.reminders.deposit) => {
    const d = r.reminders.deposit;
    el.innerHTML = !edit ? `<section class="card as"><h2>${usd(d.amount)}, ${esc((r.repeats[d.repeat] || '').toLowerCase())}</h2><p>Next reminder: <b>${esc(dayText(d.next))}</b>${d.text ? ', by text' : ''}.</p>
        <p class="mu">The button copies your amount and opens Alpaca's deposit page. Paste it, check the bank and confirm. Nothing moves until you do.</p>
        <div class="ao-foot"><button type="button" id="dpGo">Copy ${usd(d.amount)} and open deposit</button></div><p class="mu" data-blocked hidden>Your browser blocked the window. <a href="${esc(g.open)}" target="_blank" rel="noopener">Open the deposit page</a>.</p><p class="mu" id="dpSaid" role="status"></p>
        <div class="as-nav"><button type="button" class="ghost" id="dpEdit">Change</button><button type="button" class="ghost" id="dpOff">Stop reminders</button></div><div class="err"></div></section>`
      : `<form class="card as as-form"><h2>Remind me on payday</h2><p class="mu">We only remind you. You decide each time, and you can stop whenever you like.</p>
        <label>Usual amount in dollars<input name="amount" type="number" inputmode="decimal" min="1" max="50000" step="0.01" required value="${d?.amount ?? ''}"></label>
        <label>How often are you paid?<select name="repeat">${Object.entries(r.repeats).map(([k, v]) => `<option value="${k}" ${k === (d?.repeat || 'biweekly') ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
        <label id="dpDay">Your next payday<input name="payday" type="date" value="${d && d.repeat !== 'twice' ? esc(d.next) : ''}"></label>${textBox(r, d?.text)}
        <div class="ao-foot"><button>Save reminder</button>${d ? '<button type="button" class="ghost" id="dpBack">Back</button>' : ''}</div><div class="err" role="alert"></div>
        <p class="mu small-print">Only deposit what you can leave invested. Keep money for bills and emergencies in your bank.</p></form>`;
    const $ = q => el.querySelector(q), err = $('.err');
    if (!edit) {
      $('#dpGo').onclick = async () => { const p = copyText(String(d.amount)); $('[data-blocked]').hidden = openBeside(g.open); $('#dpSaid').textContent = (await p) ? 'Amount copied. Paste it into Amount.' : `Could not copy. Type ${d.amount} into Amount.`; };
      $('#dpEdit').onclick = () => draw(true);
      H.act($('#dpOff'), async () => { r = { ...r, ...await H.api('/open-assistant/reminders/deposit', { method: 'DELETE' }) }; draw(); return ''; }, err); return;
    }
    const f = $('form'), rep = f.elements.repeat, day = () => { $('#dpDay').hidden = rep.value === 'twice'; }; rep.onchange = day; day(); f.onsubmit = e => e.preventDefault();
    if ($('#dpBack')) $('#dpBack').onclick = () => draw(false);
    H.act($('form button'), async () => {
      r = { ...r, ...await H.api('/open-assistant/reminders/deposit', { method: 'PUT', body: { amount: +f.elements.amount.value, repeat: rep.value, payday: f.elements.payday.value, text: !!f.elements.text?.checked } }) }; draw(); return '';
    }, err);
  };
  draw();
}

async function tax(el, H) {
  let r = await H.api('/open-assistant/reminders');
  const draw = () => {
    const d = r.reminders.tax;
    el.innerHTML = `<section class="card as as-line"><div><b>${d ? `We remind you on ${esc(dayText(d.next))}` : 'Want a reminder when the forms are due?'}</b><p class="mu">${d ? 'Once a year, in mid-February.' : 'One message a year, in mid-February.'}</p>${d ? '' : textBox(r, false)}</div><button type="button" class="ghost">${d ? 'Stop' : 'Remind me'}</button><div class="err"></div></section>`;
    H.act(el.querySelector('button'), async () => { r = { ...r, ...await H.api('/open-assistant/reminders/tax', d ? { method: 'DELETE' } : { method: 'PUT', body: { text: !!el.querySelector('[name=text]')?.checked } }) }; draw(); return ''; }, el.querySelector('.err'));
  };
  draw();
}

async function statement(el, H, g) {
  const now = new Date(), months = Array.from({ length: 13 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })]; });
  el.innerHTML = `<section class="card as"><h2>From your linked account</h2><div class="as-q"><label class="sr-only" for="stM">Month</label><select id="stM">${months.map(([v, n], i) => `<option value="${v}" ${i === 1 ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select><button type="button" id="stGo">Explain this month</button></div><div class="err"></div><div id="stOut" aria-live="polite"></div></section>
    <section class="card as"><h2>From a statement file</h2><p class="mu">Works for any broker. The text stays on this device.</p><ol class="as-do"><li>Open the statement PDF. At Alpaca it is under Account, then Documents.</li><li>Select all the text and copy it.</li><li>Paste it here.</li></ol>
      <div class="ao-foot"><button type="button" class="ghost" id="stOpen">Open Alpaca</button></div><label>Statement text<textarea id="stT" rows="6" autocomplete="off" spellcheck="false"></textarea></label><div class="ao-foot"><button type="button" id="stRead">Explain it</button></div><div id="stOut2" aria-live="polite"></div></section>`;
  const $ = q => el.querySelector(q), said = L => `<ul class="as-said">${L.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  H.act($('#stGo'), async () => {
    const m = await H.api('/open-assistant/month?m=' + $('#stM').value);
    $('#stOut').innerHTML = !m.linked ? '<p class="banner">No Alpaca account is linked yet. <a href="#/account">Link it</a>, or paste a statement below.</p>'
      : `<div class="stats">${[['Fees', Math.abs(m.fees)], ['Dividends', m.dividends], ['Gains from sales', m.gains]].map(([k, v]) => `<div class="stat"><span>${k}</span><b>${v == null ? 'Not known' : usd(v)}</b></div>`).join('')}</div>${said(plainWords({ ...m, gains: m.gains ?? undefined }))}
        <p class="mu small-print">${m.live ? '' : 'Practice account, no real money. '}${m.soFar ? 'This month isn\'t over yet. ' : ''}${m.gains == null ? 'We have no recorded sales or purchases for this month, so we can\'t work out gains. ' : `Gains come from the ${m.trades} trade${m.trades === 1 ? '' : 's'} Brightolio has recorded. `}Your broker's statement is the official record.</p>`;
    return '';
  }, $('.err'));
  $('#stOpen').onclick = () => openBeside(g.open);
  $('#stRead').onclick = () => {
    const L = readStatement($('#stT').value), n = Object.fromEntries(L.map(x => [x.k, x.amount]));
    $('#stOut2').innerHTML = !L.length ? '<p class="banner">We found no fees, dividends or gains in that text. Copy the page with the account summary and try again.</p>'
      : `${said(plainWords(n))}<details><summary>The numbers we read</summary><dl class="oas-sum">${L.map(x => `<div><dt>${esc(x.label)}</dt><dd>${usd(x.amount)}${x.columns ? ' <span class="mu">(first column)</span>' : ''}</dd></div>`).join('')}</dl></details><p class="mu small-print">Read automatically, so check it against the statement. With several columns we take the first, normally this period.</p>`;
  };
}

async function support(el, H, g) {
  const to = 'support@alpaca.markets';
  el.innerHTML = `<form class="card as as-form"><label>What is it about?<select name="topic">${Object.entries(TOPICS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
      <label>What happened?<textarea name="what" rows="4" maxlength="1200" required placeholder="What you saw, and any error message"></textarea></label>
      <label>When?<input name="when" maxlength="80" placeholder="Today at 10:30, New York time"></label><label>What did you try?<input name="tried" maxlength="300"></label><label>What would you like them to do?<input name="want" maxlength="300"></label>
      <p class="mu small-print">Leave out your password, sign-in codes and Social Security number. Support doesn't need them in an email.</p><div class="ao-foot"><button>Write it up</button></div><div class="err" role="alert"></div></form><div id="spOut"></div>`;
  const f = el.querySelector('form'), out = el.querySelector('#spOut'), err = el.querySelector('.err');
  f.onsubmit = e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(f)); err.textContent = '';
    if (!v.what.trim()) return void (err.textContent = 'Say what happened first');
    if (PRIVATE_NUMBER.test(Object.values(v).join(' \n '))) return void (err.textContent = 'That looks like a Social Security or card number. Take it out first.');
    const m = letter(v);
    out.innerHTML = `<section class="card as"><h2>Check it, then send it</h2><label>Subject<input id="spS" value="${esc(m.subject)}"></label><label>Message<textarea id="spB" rows="12">${esc(m.body)}</textarea></label>
      <div class="ao-foot"><button type="button" id="spMail">Open in my email</button><button type="button" class="ghost" id="spCopy">Copy the message</button><button type="button" class="ghost" id="spPage">Open Alpaca's support page</button></div><p class="mu" role="status" id="spSaid"></p>
      <p class="mu small-print">Send it to ${to} from the email address on your Alpaca account. Brightolio doesn't send or keep it.</p></section>`;
    const $ = q => out.querySelector(q);
    $('#spMail').onclick = () => { location.href = `mailto:${to}?subject=${encodeURIComponent($('#spS').value)}&body=${encodeURIComponent($('#spB').value)}`; };
    $('#spCopy').onclick = async () => { $('#spSaid').textContent = (await copyText($('#spB').value)) ? 'Copied. Paste it into the form or an email.' : 'Could not copy. Select the text and copy it yourself.'; };
    $('#spPage').onclick = () => { if (!openBeside(g.open)) $('#spSaid').innerHTML = `Your browser blocked the window. <a href="${esc(g.open)}" target="_blank" rel="noopener">Open the support page</a>.`; };
    out.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
}
export const TOOLS = { deposit, tax, statement, support };
