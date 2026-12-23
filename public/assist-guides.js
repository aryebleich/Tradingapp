// Brightolio Assist's guides (ASSIST-03): what a member can be walked through after opening an account, and at Schwab
// and TradeStation. Words only: no network, nothing personal. Facts come from each broker's public help pages
// (docs/ASSIST_PLAN.md lists them). Where a broker doesn't publish the exact button, the guide says what to look for.
const ALPACA = 'https://app.alpaca.markets', HOME = ALPACA + '/';
const DEPOSIT = ALPACA + '/brokerage/funding/deposit/ach';

// step: name, about, do (what to press, in order), yours (only the member), terms, open: [label, address], tip.
export const GUIDES = [
  { id: 'twofa', group: 'Account and security', name: 'Two-step sign-in', about: 'Protect your Alpaca login with a code from your phone.', time: '3 min', steps: [
    { name: 'Get an authenticator app', about: 'It makes a new 6-digit code every 30 seconds, even without a signal.', do: ['Install Google Authenticator, Microsoft Authenticator, 2FAS or Aegis from your phone\'s app store.', 'Check that your phone sets its time automatically. Codes fail when the clock is off.'], terms: ['two-factor', 'authenticator app'] },
    { name: 'Turn it on at Alpaca', about: 'Alpaca keeps this in your profile, under Security.', do: ['Sign in at Alpaca and open Profile, then Security.', 'Find Two-Factor Authentication and choose Activate.', 'Scan the square code with your authenticator app.', 'Type the 6 digits the app shows.'], yours: ['Scan the code', 'Type the 6 digits. Assist never sees or enters them'], terms: ['two-factor'], open: ['Open Alpaca', HOME] },
    { name: 'Save your recovery code', about: 'It is the way back in if you lose your phone.', do: ['Write the recovery code on paper, or keep it in a password manager.', 'Don\'t store a photo of it on the same phone.'], yours: ['Save the code somewhere only you can reach'], terms: ['recovery code'] },
    { name: 'Protect Brightolio too', about: 'Your Brightolio login can place orders, so give it the same protection.', do: ['Open Security in Brightolio and turn on two-step sign-in or a passkey.'], open: ['Open Brightolio security', '#/security'] },
    { name: 'If you lose your phone', about: 'You can still get back in.', do: ['Use your recovery code.', 'No code? Write to Alpaca\'s support. They check who you are before they reset it, which can take a few days.'], tip: 'Anyone who calls or texts you for a code is a scammer. Brightolio and Alpaca never ask for it.', open: ['Write to support', '#/assist?g=support'] },
  ] },
  { id: 'bank', group: 'Money in', name: 'Link your bank', about: 'Every screen of Plaid, the service Alpaca uses to connect your bank.', time: '4 min', steps: [
    { name: 'Open the deposit page', about: 'You link the bank the first time you deposit.', do: ['Open Alpaca\'s bank deposit page, or choose Banking and then Transfer Money in its menu.', 'Choose to add or link a bank account.'], terms: ['ACH', 'Plaid'], open: ['Open the deposit page', DEPOSIT], tip: 'The bank account must be in your own name. Alpaca compares it with the name on your Alpaca account and refuses the link if they differ.' },
    { name: 'Plaid explains itself', about: 'A Plaid window opens on Alpaca\'s page and says what it will share.', do: ['Read what is shared, then continue.', 'No window? Allow pop-ups for Alpaca and try again.'], terms: ['Plaid'] },
    { name: 'Find your bank', about: 'Search by the name on your card.', do: ['Type the bank\'s name and choose it.', 'Similar names? Match the website address your bank uses.', 'Not listed? Choose the manual or account-number option if Plaid offers one, or ask Alpaca\'s support.'] },
    { name: 'Sign in to your bank', about: 'Large banks open their own site or app. Others ask inside the Plaid window.', yours: ['Type your bank login', 'Enter any code your bank sends'], do: ['Check that the page shows your bank\'s real name and address.'], terms: ['two-factor'], tip: 'Brightolio never sees your bank login.' },
    { name: 'Choose the account', about: 'Pick the checking or savings account the money should come from.', do: ['Tick one account.', 'Agree to share it and finish.'], yours: ['Choose the account', 'Agree'] },
    { name: 'Check that it worked', about: 'You are back at Alpaca, and the bank shows in the From list.', do: ['See your bank under From. The link is done and no money has moved.', 'Ready to deposit? Enter an amount and confirm it yourself.'], yours: ['Press Confirm'], terms: ['instant deposit'], open: ['Plan a regular deposit', '#/assist?g=deposit'] },
  ] },
  { id: 'deposit', group: 'Money in', name: 'Payday deposits', about: 'A reminder on payday, with your usual amount ready to paste.', time: '1 min', tool: 'deposit', open: DEPOSIT },
  { id: 'transfer', group: 'Money in', name: 'Move from another broker', about: 'Bring your stocks to Alpaca without selling them first.', time: '10 min, then about a week', steps: [
    { name: 'Check that it can move', about: 'The transfer is called ACATS. It moves most US stocks and ETFs as they are.', do: ['Your Alpaca account must be approved.', 'The name, tax ID and account type must match at both brokers. An IRA moves only to an IRA of the same type.', 'Fractional shares can\'t move. They are sold and the cash is sent, which can mean tax.', 'Funds that only your old broker sells often can\'t move either.'], terms: ['ACATS', 'full or partial transfer'] },
    { name: 'Know the cost', about: 'Alpaca doesn\'t charge for it. Your old broker may.', do: ['Look up your old broker\'s "ACAT" or "transfer out" fee.', 'Ask Alpaca whether it refunds that fee. It has offered this for larger transfers, with conditions.'], terms: ['cost basis'] },
    { name: 'Get a recent statement', about: 'The transfer form needs details exactly as your old broker writes them.', do: ['Download the newest statement from your old broker.', 'Find the full account number and the exact name on the account.', 'Pay back any margin loan and close options that expire soon.'], yours: ['Keep the statement ready. Don\'t paste the account number into Brightolio'] },
    { name: 'Start it at Alpaca', about: 'You always start at the new broker, never at the old one.', do: ['Sign in at Alpaca and find the portfolio transfer (ACATS) option in your dashboard.', 'Choose your old broker from the list.', 'Type the account number from the statement and choose all or some of the holdings.', 'Asked for Alpaca\'s DTC number? Alpaca lists it as 3021. Check it on Alpaca\'s own page.'], yours: ['Type the account number', 'Sign and submit'], terms: ['ACATS', 'DTC number'], open: ['Open Alpaca', HOME] },
    { name: 'Wait, and leave it alone', about: 'It usually takes about a week. You can follow it in Alpaca\'s dashboard.', do: ['Don\'t buy, sell or withdraw at the old broker meanwhile.', 'You can\'t trade the shares while they move, even if the price falls.', 'Refused? The usual reasons are a mistyped account number or a name that doesn\'t match.'] },
    { name: 'Check what arrived', about: 'Compare the number of shares with your old statement.', do: ['Check every holding and the cash.', 'Purchase prices (cost basis) can arrive some days later. Check them before you sell.', 'Small leftovers may follow by themselves.'], terms: ['cost basis'], open: ['Something is wrong', '#/assist?g=support'] },
  ] },
  { id: 'tax', group: 'Papers', name: 'Find your tax forms', about: 'Where your 1099 is and what each form means.', time: '3 min', tool: 'tax', steps: [
    { name: 'When they come', about: 'Brokers must send most 1099 forms by mid-February. Corrections can follow in March.', do: ['Wait for the form before you file.', 'No sales and hardly any dividends last year? You may get no form at all.'], terms: ['1099'] },
    { name: 'Open your documents', about: 'Alpaca keeps tax forms on the Account tab of its dashboard, for real-money accounts.', do: ['Sign in at Alpaca and switch to your live account.', 'Open Account and look for Documents.', 'Download the tax statement for the year. It is a PDF, sometimes with a CSV for tax software.', 'More than one Alpaca account? Each has its own forms.'], yours: ['Sign in and download'], open: ['Open Alpaca', HOME] },
    { name: 'What each form means', about: 'One PDF usually holds several forms. Tap one to see what it is for.', terms: ['1099-B', '1099-DIV', '1099-INT', '1099-MISC', '1099-DA', '1042-S'] },
    { name: 'Before you file', about: 'Three things people miss.', do: ['Wash sales: a loss may not count if you bought the same stock again within 30 days before or after.', 'Transferred shares: check that the purchase price is there.', 'Crypto is taxed as property. Every sale counts.'], terms: ['wash sale', 'cost basis'], tip: 'This explains the forms. It is not tax advice; a tax professional can look at your own case.', open: ['See Brightolio\'s tax page', '#/tax'] },
  ] },
  { id: 'statement', group: 'Papers', name: 'Understand a statement', about: 'One month\'s fees, dividends and gains in plain words.', time: '2 min', tool: 'statement', open: HOME },
  { id: 'options', group: 'Account and security', name: 'Turn on options', about: 'What each level allows, and what you can lose.', time: '5 min', steps: [
    { name: 'What an option is', about: 'A contract to buy or sell 100 shares at a set price until a set day.', do: ['A bought option can lose everything you paid, and often does.', 'A sold option can lose far more than you received.', 'Practise first: options work in your paper account.'], terms: ['call and put', 'options level'], open: ['Practise in the Options lab', '#/optionslab'] },
    { name: 'Read the official booklet', about: 'Every US broker must give you "Characteristics and Risks of Standardized Options".', do: ['Read at least the chapters on buying and on the main risks.'], yours: ['Decide whether options are for you'], open: ['Open the booklet', 'https://www.theocc.com/Company-Information/Documents-and-Archives/Options-Disclosure-Document'] },
    { name: 'Choose a level', about: 'Alpaca approves a level. You can always choose a lower one.', do: ['Level 1: sell calls on shares you own, and puts with the cash set aside.', 'Level 2: also buy calls and puts.', 'Level 3: also spreads with several contracts at once.'], terms: ['options level', 'covered call', 'spread'] },
    { name: 'Apply at Alpaca', about: 'Look for options trading in your Alpaca account settings.', do: ['Sign in, open Account and look for Configure or Options.', 'Answer the questions about your experience truthfully. They protect you.'], yours: ['Answer the questions', 'Accept the options agreement', 'Submit'], open: ['Open Alpaca', HOME], tip: 'Approval is Alpaca\'s decision. A no, or a lower level, is common for beginners.' },
  ] },
  { id: 'crypto', group: 'Account and security', name: 'Turn on crypto', about: 'How it differs from stocks, before you switch it on.', time: '3 min', steps: [
    { name: 'Know the differences', about: 'Crypto trades day and night, every day.', do: ['Prices can fall by half within weeks, also while you sleep.', 'Crypto is not covered by SIPC or FDIC. If it is lost, no fund pays you back.', 'Every trade has a fee, unlike US stocks at Alpaca.'], terms: ['SIPC'] },
    { name: 'Check your state', about: 'Crypto is not offered everywhere.', do: ['Check Alpaca\'s list of supported states before you start.'], open: ['Open Alpaca\'s support', 'https://alpaca.markets/support'] },
    { name: 'Sign the agreement', about: 'Alpaca turns crypto on once you accept its crypto agreement.', do: ['Sign in, open Account and look for crypto trading.', 'Read the agreement and the fee table.'], yours: ['Accept the crypto agreement'], open: ['Open Alpaca', HOME] },
    { name: 'Start small', about: 'Only use money you can afford to lose.', do: ['Try it in your paper account first.', 'Keep your records. Each sale is taxed.'], terms: ['1099-DA'], open: ['See crypto prices', '#/markets'] },
  ] },
  { id: 'support', group: 'Account and security', name: 'Write to Alpaca\'s support', about: 'We write up the problem. You check it and send it.', time: '2 min', tool: 'support', open: 'https://alpaca.markets/support' },
  { id: 'schwab', group: 'Other brokers', name: 'Charles Schwab', about: 'Open, protect, fund and link a Schwab account.', time: '10 min', broker: 'schwab', steps: [
    { name: 'Have these ready', about: 'Schwab says the application takes about 10 minutes.', do: ['Your Social Security number and driver\'s license.', 'Your employer\'s name and address, if you have one.', 'A statement, if you are moving an account from another broker.'], terms: ['SSN'] },
    { name: 'Apply at Schwab', about: 'A normal account has no minimum and no opening fee.', do: ['Choose the individual brokerage account.', 'Answer the questions about work and money. Ranges are enough.'], yours: ['Type your Social Security number', 'Read and accept the agreements', 'Submit'], terms: ['individual account', 'net worth', 'liquid assets', 'affiliated person'], open: ['Open Schwab', 'https://www.schwab.com/open-an-account'] },
    { name: 'Protect the login', about: 'Turn on two-step sign-in in Schwab\'s security settings.', do: ['Look for Security in your Schwab profile.', 'Choose an app or token if it is offered. It is safer than text messages.'], yours: ['Enter the codes'], terms: ['two-factor'], open: ['Open Schwab', 'https://www.schwab.com/'] },
    { name: 'Add money or move an account', about: 'Link your bank, or bring holdings from another broker.', do: ['For cash, look for transfers and add your bank.', 'For holdings, use Schwab\'s online account transfer tool.'], yours: ['Confirm every transfer'], terms: ['ACH', 'ACATS'], open: ['Open Schwab', 'https://www.schwab.com/'] },
    { name: 'Link it to Brightolio', about: 'You sign in at Schwab and approve. Brightolio never gets your password.', do: ['Choose Charles Schwab on the Brokerages page.', 'Schwab asks you to sign in again every 7 days.'], yours: ['Sign in at Schwab', 'Choose the account and approve'], open: ['Open Brokerages', '#/brokers'], link: true },
  ] },
  { id: 'tradestation', group: 'Other brokers', name: 'TradeStation', about: 'Open, protect, fund and link a TradeStation account.', time: '10 min', broker: 'tradestation', steps: [
    { name: 'Have these ready', about: 'TradeStation asks what every US broker asks.', do: ['Your Social Security number and a photo ID.', 'Your employer, and ranges for income and net worth.'], terms: ['SSN', 'net worth', 'liquid assets'] },
    { name: 'Apply at TradeStation', about: 'Choose an account type, then what you want to trade.', do: ['Choose the individual account and stocks to start with. You can add more later.', 'Check the current fees and minimums on its pricing page.', 'You get an email with your account number once it is approved.'], yours: ['Type your Social Security number', 'Read and accept the agreements', 'Submit'], terms: ['individual account', 'affiliated person', 'margin'], open: ['Open TradeStation', 'https://www.tradestation.com/'] },
    { name: 'Protect the login', about: 'Turn on two-step verification in your account settings.', yours: ['Enter the codes'], terms: ['two-factor'], open: ['Open TradeStation', 'https://www.tradestation.com/'] },
    { name: 'Add money', about: 'The approval email links to the funding page.', do: ['Follow that link, or look for funding after you sign in.'], yours: ['Confirm every transfer'], terms: ['ACH', 'wire'] },
    { name: 'Link it to Brightolio', about: 'You sign in at TradeStation and approve. The simulator works too, with no real money.', do: ['Choose TradeStation on the Brokerages page.'], yours: ['Sign in at TradeStation', 'Approve access'], open: ['Open Brokerages', '#/brokers'], link: true },
  ] },
];
export const GROUPS = ['Account and security', 'Money in', 'Papers', 'Other brokers'];
export const guide = id => GUIDES.find(g => g.id === id) || null;
// Tax time: from late January, when the first forms appear, to the April deadline.
export const taxTime = (t = new Date()) => { const d = (t.getMonth() + 1) * 100 + t.getDate(); return d >= 120 && d <= 415; };

// ---------- the letter to support ----------
export const TOPICS = { deposit: 'A deposit or withdrawal', bank: 'Linking my bank', login: 'Signing in or two-step sign-in', application: 'My application', transfer: 'A transfer from another broker', order: 'An order or a position', tax: 'A tax form or statement', other: 'Something else' };
export const PRIVATE_NUMBER = /\b\d{3}[- ]?\d{2}[- ]?\d{4}\b|\b(?:\d[ -]?){13,19}\b/; // SSN- or card-shaped
export function letter({ topic = 'other', when = '', what = '', want = '', tried = '' }) {
  const t = TOPICS[topic] || TOPICS.other, line = (k, v) => (String(v).trim() ? `${k}\n${String(v).trim()}\n\n` : '');
  return { subject: `Help needed: ${t.toLowerCase().replace(/^(a|an|my) /, '')}`, body: `Hello Alpaca support,\n\nI need help with this: ${t.toLowerCase()}.\n\n${line('What happened:', what)}${line('When:', when)}${line('What I tried:', tried)}${line('What I would like:', want)}I am writing from the email address on my Alpaca account. Please tell me if you need anything else.\n\nThank you` };
}

// ---------- a statement the member pastes; read on this device only ----------
const amounts = s => [...s.matchAll(/(\()?(-)?\$?\s?(-)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{2})(\))?/g)].map(m => (m[1] && m[6] || m[2] || m[3] ? -1 : 1) * +(m[4].replace(/,/g, '') + m[5]));
export const LINES = [
  ['opening', 'Value at the start', /^(beginning|opening|starting|previous|prior)\b.*\b(value|balance|equity)\b/i], ['closing', 'Value at the end', /^(ending|closing|current)\b.*\b(value|balance|equity)\b/i],
  ['fees', 'Fees', /\b(fees?|commissions?)\b/i], ['taxWithheld', 'Tax withheld', /\bwithh(eld|olding)\b/i], ['dividends', 'Dividends', /\bdividends?\b/i], ['interest', 'Interest', /\binterest\b/i],
  ['unrealized', 'Gains not yet sold', /\bunrealized\b/i], ['gains', 'Gains from sales', /\brealized\b/i], ['deposits', 'Deposits', /\b(deposits?|contributions?)\b/i], ['withdrawals', 'Withdrawals', /\bwithdrawals?\b/i],
];
export function readStatement(text) {
  const found = {};
  for (const raw of String(text || '').slice(0, 200000).split(/\r?\n/)) {
    const l = raw.replace(/\s+/g, ' ').trim(), a = amounts(l); if (!a.length || l.length > 300) continue;
    const hit = LINES.find(([, , re]) => re.test(l)); if (!hit) continue;
    // A summary line beats single entries; with several columns the first is normally "this period".
    const total = /\btotal\b/i.test(l), head = total || hit[2].test(l.split(/[\d$(]/)[0].trim().split(' ').slice(0, 3).join(' ')), f = (found[hit[0]] ||= { sum: 0, best: null, columns: false });
    f.sum += a[0]; if (head && (!f.best || (total && !f.best.total))) { f.best = { v: a[0], total }; f.columns = a.length > 1; }
  }
  return LINES.filter(([k]) => found[k]).map(([k, label]) => ({ k, label, amount: Math.round((found[k].best ? found[k].best.v : found[k].sum) * 100) / 100, columns: found[k].columns }));
}
const usd = v => Math.abs(v).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
// The same few sentences for a pasted statement and for the numbers of a linked account.
export function plainWords(n) {
  const out = [], has = k => Number.isFinite(n[k]);
  if (has('opening') && has('closing')) out.push(`Your account went from ${usd(n.opening)} to ${usd(n.closing)}. Deposits and withdrawals are part of that change, so it isn't all profit or loss.`);
  if (has('fees')) out.push(n.fees ? `You paid ${usd(n.fees)} in fees. Small regulatory fees on sales are normal; ask about anything you don't recognise.` : 'You paid no fees.');
  if (has('dividends')) out.push(n.dividends ? `Companies and funds you own paid you ${usd(n.dividends)} in dividends. Dividends count as income for taxes, even if they were reinvested.` : 'No dividends arrived.');
  if (n.taxWithheld) out.push(`${usd(n.taxWithheld)} was held back for tax.`);
  if (n.interest) out.push(n.interest > 0 ? `Your cash earned ${usd(n.interest)} in interest.` : `You paid ${usd(n.interest)} in interest, normally for borrowing (margin).`);
  if (has('gains')) out.push(n.gains > 0 ? `Your sales made ${usd(n.gains)}. This is what gets taxed.` : n.gains < 0 ? `Your sales lost ${usd(n.gains)}. Losses can lower your tax.` : 'Your sales came out even.');
  if (has('unrealized')) out.push(`What you still hold is ${usd(n.unrealized)} ${n.unrealized < 0 ? 'below' : 'above'} what you paid. That changes daily and isn't taxed until you sell.`);
  if (n.deposits) out.push(`You added ${usd(n.deposits)}.`); if (n.withdrawals) out.push(`You took out ${usd(n.withdrawals)}.`);
  return out;
}
