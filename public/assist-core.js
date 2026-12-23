// Brightolio Assist (ASSIST-01): what it knows about Alpaca's pages. Used by the website panel, by the server for
// plain-word answers, and as the reference for the Android app (docs/ASSIST.md). No DOM, no network.
const A = 'https://app.alpaca.markets';
export const JUMPS = [
  { id: 'signup', name: 'Sign up', url: A + '/signup', about: 'Start or continue your application' },
  { id: 'deposit', name: 'Deposit', url: A + '/brokerage/funding/deposit/ach', about: 'Move money from your bank' },
  { id: 'connect', name: 'Connect', route: '#/account', about: 'Link the account to Brightolio' },
];
// Alpaca's steps in order. mine: what Assist can hand over. yours: what only the member does.
export const STEPS = [
  { id: 'signup', name: 'Create your login', about: 'An email, a new password and your country of tax residence. This opens a free practice account first.', mine: ['email'], yours: ['Choose the password'], terms: ['tax residence', 'practice account'] },
  { id: 'mfa', name: 'Protect the sign-in', about: 'Alpaca asks for a second proof that it is you, usually a code from an app.', mine: [], yours: ['Enter the sign-in code'], terms: ['two-factor'] },
  { id: 'type', name: 'Account type', about: 'Individual is an account for yourself. Business is for a company.', mine: [], yours: ['Pick individual or business'], terms: ['individual account'] },
  { id: 'basic', name: 'Basic info', about: 'Your legal name, home address and date of birth, as on your ID.', mine: ['givenName', 'familyName', 'phone', 'dob', 'street', 'unit', 'city', 'state', 'zip'], yours: ['Type your Social Security number or ITIN'], terms: ['US tax resident', 'SSN', 'ITIN'] },
  { id: 'employment', name: 'Employment', about: 'Brokers have to ask what you do for work.', mine: ['employment', 'employer', 'jobTitle'], yours: [], terms: ['why brokers ask'] },
  { id: 'financial', name: 'Money', about: 'Ranges, not exact numbers: income, net worth, liquid assets and where the money comes from.', mine: ['income', 'worth', 'liquid', 'source'], yours: [], terms: ['annual income', 'net worth', 'liquid assets', 'funding source'] },
  { id: 'disclosures', name: 'Disclosures and agreements', about: 'Whether you or your family work for a broker, run a public company or hold a senior political office. Then the agreements.', mine: [], yours: ['Answer the disclosures', 'Read and tick the agreements'], terms: ['affiliated person', '10% shareholder', 'politically exposed', 'customer agreement', 'margin'] },
  { id: 'identity', name: 'Identity check', about: 'Alpaca asks for your consent, then takes a live selfie. It may ask for your ID too.', mine: [], yours: ['Give consent', 'Take the selfie', 'Press Submit'], terms: ['identity check', 'biometric consent'] },
  { id: 'deposit', name: 'Add money', about: 'Choose your bank, enter the amount and confirm. Later, once Alpaca approves the account.', mine: ['amount'], yours: ['Sign in to your bank', 'Press Confirm'], terms: ['ACH', 'Plaid', 'instant deposit', 'wire'] },
  { id: 'connect', name: 'Connect Brightolio', about: 'Tick the account to use here, then allow it.', mine: [], yours: ['Press Allow'], terms: ['Alpaca Connect'] },
];
export const LABELS = { givenName: 'Legal first name', familyName: 'Legal last name', email: 'Email', phone: 'Mobile phone', dob: 'Date of birth', street: 'Home address', unit: 'Apartment or unit', city: 'City', state: 'State', zip: 'ZIP code', employer: 'Employer', jobTitle: 'Job title', employment: 'Employment', income: 'Yearly income', worth: 'Net worth', liquid: 'Liquid assets', source: 'Funding source', amount: 'Deposit amount' };
const PICK = ['employment', 'income', 'worth', 'liquid', 'source'];
// The member's saved details (alpaca-open.js) as Assist's values. Only these keys can ever be handed over.
export function valuesOf(v = {}, amount = null) {
  const q = v?.q || {}, o = { givenName: v?.givenName, familyName: v?.familyName, email: v?.email, phone: v?.phone, dob: v?.dob, street: v?.street, unit: v?.unit, city: v?.city, state: v?.state, zip: v?.zip, employer: v?.employer, jobTitle: v?.job, employment: q.job, income: q.income, worth: q.worth, liquid: q.liquid, source: q.source, amount };
  return Object.fromEntries(Object.entries(o).filter(([, x]) => x != null && x !== '').map(([k, x]) => [k, String(x)]));
}
export const forStep = (step, values) => (STEPS.find(s => s.id === step)?.mine || []).filter(k => values[k]).map(k => ({ k, label: LABELS[k], value: k === 'dob' ? values[k].replace(/^(\d{4})-(\d\d)-(\d\d)$/, '$2/$3/$1') : values[k], pick: PICK.includes(k) }));

export const TERMS = {
  'tax residence': 'The country where you pay income tax. For most people living in the US it is the United States.',
  'practice account': 'An account with pretend money, also called a paper account. You can try trades and nothing real is at stake.',
  'two-factor': 'A second step when you sign in, usually a 6-digit code from an app on your phone. It protects you if someone learns your password. Never share the code, not even with Brightolio.',
  'individual account': 'An account that belongs to one person: you.',
  'US tax resident': 'Citizens, green card holders and most people who live in the US most of the year. If you are not sure, the IRS explains the rules, or ask a tax adviser.',
  SSN: 'Your Social Security number. By law a broker must collect it to check who you are and to report taxes. Type it only on Alpaca\'s page. Brightolio never sees it.',
  ITIN: 'An Individual Taxpayer Identification Number. The IRS gives it to people who must file US taxes but cannot get a Social Security number.',
  'why brokers ask': 'US rules make every broker ask about your work and finances. It helps them know their customer and notice fraud.',
  'annual income': 'What you earn in a year before taxes: pay, business income, pensions and so on. A range is enough.',
  'net worth': 'Everything you own (home, savings, investments) minus everything you owe (mortgage, loans, cards).',
  'liquid assets': 'Money you could use within days: cash, savings and investments you can sell quickly. Your home or car does not count.',
  'funding source': 'Where the money you will invest comes from, such as your job or savings.',
  'affiliated person': 'Someone who works for a stockbroker, an exchange or FINRA, or lives with someone who does. Their employer usually has to approve the account.',
  '10% shareholder': 'Someone who owns at least 10% of a company on the stock market, or is one of its top managers. Special trading rules apply to them.',
  'politically exposed': 'Someone with a senior public job, such as a minister, judge or general, and their close family. Brokers check these accounts more closely.',
  'customer agreement': 'The contract between you and Alpaca: how the account works, the fees and what happens in a dispute. Read it before you tick it.',
  margin: 'Borrowing money from the broker to buy more. It makes gains and losses bigger, costs interest, and you can lose more than you put in.',
  'identity check': 'Alpaca compares your selfie, and sometimes your ID, with your details, so nobody can open an account in your name.',
  'biometric consent': 'Permission to measure your face in the selfie to check that it is you. Alpaca\'s page says how long the data is kept.',
  ACH: 'A normal bank transfer in the US. It is free at Alpaca and usually takes 1 to 3 business days.',
  Plaid: 'A company that links your bank to other services. You sign in to your bank in its window. Neither Brightolio nor Alpaca sees your bank password.',
  'instant deposit': 'Alpaca may let you trade with part of a deposit before it fully arrives. You still can\'t withdraw the money for about 6 to 7 business days.',
  wire: 'A faster kind of bank transfer. Your bank may charge a fee for it.',
  'Alpaca Connect': 'Alpaca\'s own way to let an app use your account. You sign in at Alpaca and press Allow. Brightolio never gets your password, and you can disconnect any time.',
  'authenticator app': 'A free phone app that shows a new 6-digit code every 30 seconds. It is safer than codes by text message.',
  'recovery code': 'A code you save once and use only if you lose your phone. Whoever has it can get past your second step, so keep it private.',
  ACATS: 'The system US brokers use to move an account between them. Your shares move as they are, so nothing has to be sold.',
  'full or partial transfer': 'Full moves everything and usually closes the old account. Partial moves only the holdings you choose.',
  'DTC number': 'A short number that identifies a broker, so shares reach the right place. It is public, not a secret.',
  'cost basis': 'What you paid for your shares, including fees. Tax is counted on the difference between this and the sale price.',
  '1099': 'The family of tax forms that report money you received other than a salary. The IRS gets a copy too.',
  '1099-B': 'Lists what you sold: dates, sale price and what you paid. It decides your taxable gains and losses.',
  '1099-DIV': 'Lists dividends. "Qualified" dividends are taxed at a lower rate than ordinary ones.',
  '1099-INT': 'Lists interest, for example on your uninvested cash.',
  '1099-MISC': 'Lists other income, such as rewards or payments in place of dividends when your shares were lent out.',
  '1099-DA': 'Lists sales of crypto and other digital assets. Brokers send it for sales from 2025 on.',
  '1042-S': 'For people who are not US tax residents. It shows US income and the tax held back.',
  'wash sale': 'Selling at a loss and buying the same stock within 30 days before or after. The loss doesn\'t count now; it is added to the price of the new shares.',
  'call and put': 'A call gains when the price rises. A put gains when it falls. Each normally covers 100 shares.',
  'options level': 'How much a broker lets you do with options. Higher levels allow trades with more ways to lose money.',
  'covered call': 'Selling someone the right to buy shares you already own. You keep the payment but give up gains above the set price.',
  spread: 'Buying one option and selling another at the same time. It limits both what you can lose and what you can gain.',
  SIPC: 'A fund that replaces missing stocks and cash, within limits, if a US broker fails. It doesn\'t cover losses from falling prices, or crypto.',
};
const words = s => String(s || '').toLowerCase().replace(/(\d)-([a-z])/g, '$1$2').replace(/[^a-z0-9% ]+/g, ' ').replace(/\s+/g, ' ').trim();
const ALSO = { ACATS: ['acat', 'move my account', 'transfer my account'], 'wash sale': ['wash sales'], 'cost basis': ['purchase price'], 'call and put': ['call', 'put', 'calls', 'puts'], '1099': ['tax form', 'tax forms'], 'recovery code': ['backup code', 'lost my phone'], SSN: ['social security', 'ssn'], ITIN: ['itin'], 'two-factor': ['two factor', '2fa', 'mfa', 'authenticator', 'sign in code', 'verification code'], 'liquid assets': ['liquid'], 'annual income': ['income', 'salary'], ACH: ['ach', 'bank transfer', 'how long does a deposit'], Plaid: ['plaid', 'link my bank'], 'politically exposed': ['political', 'pep'], 'affiliated person': ['affiliated', 'finra', 'work for a broker'], 'practice account': ['paper account', 'paper'], 'biometric consent': ['biometric', 'face'], 'identity check': ['selfie', 'photo id', 'why do they need my id'], 'instant deposit': ['instant', 'withdraw'], 'customer agreement': ['agreement'], 'why brokers ask': ['why do they ask', 'why does alpaca ask', 'why brokers'], 'US tax resident': ['tax resident'], 'tax residence': ['tax residence', 'country of tax'], '10% shareholder': ['10%', 'shareholder'], 'individual account': ['individual', 'account type'], 'Alpaca Connect': ['connect', 'authorize'] };
export function lookUp(q) {
  const t = ' ' + words(q) + ' '; let best = null;
  for (const k of Object.keys(TERMS)) for (const w of [k, ...(ALSO[k] || [])]) { const n = words(w); if (t.includes(` ${n} `) && (!best || n.length > best.n)) best = { term: k, n: n.length, text: TERMS[k] }; }
  return best && { term: best.term, text: best.text };
}
// Nothing personal leaves the page with a question: long numbers and email addresses are cut first.
export const scrub = s => String(s || '').replace(/[^\s@]+@[^\s@]+/g, '[email]').replace(/\d(?:[\s().-]?\d){3,}/g, '[number]').trim().slice(0, 200);
