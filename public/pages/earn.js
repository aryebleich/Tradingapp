// How investing can earn money (UX-01: the "how to earn" path, #/earn, next to Get started). The honest ways
// money is made with investments, each with its risks in plain words and a link to try it on the practice
// account first. No promised returns and no return figures: past results don't predict future ones.
let H;
export function registerEarn(routes, helpers) { H = helpers; routes.earn = earn; }

export const WAYS = [
  { id: 'growth', title: 'Company growth (the share price rises)', how: 'You own a small part of a company. When it earns more over the years, investors usually pay more for its shares.', risk: 'Prices fall too, sometimes for years, and a single company can fail. Holding many companies spreads that risk.', try: [['categories', 'Browse companies by category'], ['analyze', 'Read a company\'s overview']] },
  { id: 'index', title: 'Owning the whole market (index funds)', how: 'An index fund holds hundreds of companies at once, for a small yearly fee. You get roughly what the market does, not what one company does.', risk: 'When the whole market falls, the fund falls with it. It is a long-term choice.', try: [['sp500', 'The S&P 500 plan'], ['diversify', 'Check how spread out you are']] },
  { id: 'dividends', title: 'Dividends (a share of the profits, paid in cash)', how: 'Many established companies pay part of their profit to shareholders every quarter. You can take the cash or reinvest it.', risk: 'A company can cut or stop its dividend, and a very high yield is often a warning sign.', try: [['dividends', 'Dividend stocks and safety scores']] },
  { id: 'interest', title: 'Interest (lending your money)', how: 'Bonds and Treasury bills pay interest for lending to a government or a company. Short-term ones change little in price.', risk: 'Rising rates lower the price of long-term bonds, and inflation can eat the interest.', try: [['rates', 'Rates and what they do to stocks']] },
  { id: 'time', title: 'Time and steady investing', how: 'Investing a set amount every month (dollar-cost averaging) and reinvesting what it earns lets gains build on gains over many years.', risk: 'It doesn\'t prevent losses, and money you need soon shouldn\'t be in stocks.', try: [['wealth', 'Long-term plans'], ['sp500', 'A monthly index plan']] },
  { id: 'trading', title: 'Trading (buying and selling more often)', how: 'Strategies try to profit from shorter moves. You can test a rule on years of history before using it.', risk: 'Most short-term traders lose money after costs. Test on paper first, and remember a backtest is not a forecast.', try: [['strategies', 'Ready-made strategies'], ['backtest', 'Test a rule on history']] },
];

async function earn(view) {
  view.innerHTML = `<div class="pagehead"><h1>How investing can earn money</h1><p class="mu" style="margin:4px 0 0">The honest ways money is made with investments, what can go wrong with each, and where to try it. Start on the practice account: it uses pretend money, so nothing here costs you anything.</p></div>
    <div class="earnlist">${WAYS.map((w, i) => `<section class="card earnway" id="earn-${w.id}"><h2><span class="earnno">${i + 1}</span> ${H.esc(w.title)}</h2>
      <p>${H.esc(w.how)}</p><p class="mu"><b>What can go wrong:</b> ${H.esc(w.risk)}</p>
      <p class="row" style="gap:8px;flex-wrap:wrap">${w.try.map(([r, t]) => `<a class="chip" href="#/${r}">${H.esc(t)} →</a>`).join('')}</p></section>`).join('')}</div>
    <div class="card"><h2>Before real money</h2><ul><li>Try each idea on the practice account first; every strategy and AI tool works there on any plan.</li><li>Keep money you need in the next few years out of stocks.</li><li>Spread it out: many companies, more than one kind of investment.</li><li>Know the costs: fund fees, trading costs and taxes all come out of what you earn.</li></ul>
    <p class="mu small-print">Education, not advice. Investing involves risk, including the loss of what you put in. Past results don't predict future ones, and nothing here promises a return.</p></div>`;
}
