# The English homepage (HOME-03): short sections in plain words. The Yiddish page keeps its own text (home.index('yi')).
# Keep it short: test/homepage.test.js counts the words and refuses the stock phrases people read as machine-written.
import json, html, re
from home import layout, ic, gbtn, ghbtn, pricing_parts, LANG, LIBRARY, RISK

ANDROID = 'https://app.brightolio.com/download/android'

# What you can do: (icon, title, text, section of features.html)
DO = [
 ('chart', 'Place trades', 'Stocks, ETFs, options and crypto. You see the price, the spread and the estimated cost before you send an order.', 'order-desk'),
 ('radar', 'Find ideas', 'Scan the market for dividends, value, growth or heavy volume, and see why each stock made the list.', 'scanners'),
 ('list', 'Follow a strategy', 'Pick one with published rules, test it on past prices and run it on paper first.', 'reality-check'),
 ('up', 'Invest every month', 'Choose an amount and a day, and an S&amp;P 500 fund is bought for you.', 'funds'),
 ('shield', 'Set your limits', 'Cap what goes into one stock or what you can lose in a day. Orders over the limit don&rsquo;t go out.', 'guardrails'),
 ('msg', 'Ask a question', 'Type it, text it or call. The assistant can explain your account and prepare an order, but you approve it.', 'ai'),
]
STEPS = [
 ('Sign up', 'Use Google, GitHub or your email. We don&rsquo;t ask for a card.'),
 ('Practice', 'You start with $100,000 of practice money at real market prices.'),
 ('Connect your broker', 'When you&rsquo;re ready, link Alpaca, Schwab, tastytrade, Tradier or TradeStation. Or stay on paper as long as you like.'),
]
DIFFERENT = [
 ('eye', 'We don&rsquo;t promise returns', 'Most active strategies do worse than an index fund after costs. We show what a strategy lost as well as what it made.'),
 ('bolt', 'We don&rsquo;t push you to trade', 'No countdowns, no fake scarcity and no rewards for trading more.'),
 ('list', 'You can leave in a minute', 'Cancel in the app. Download or delete your data in Settings.'),
]
TRUST = [
 ('bank', 'Your money stays at your broker', 'Brightolio sends the orders. It never holds your cash or shares.'),
 ('lock', 'Your sign-in is protected', 'Use a passkey or a code from your phone. Broker keys are encrypted and never reach your browser.'),
 ('shield', 'You can stop everything', 'One button locks the account, cancels open orders and pauses every bot.'),
]
FAQ = [
 ('Will I make money?', 'Nobody can promise that. Prices fall as well as rise, and most active strategies trail a plain index fund after costs. Start on paper and see how you do.'),
 ('Do I need a brokerage account?', 'Not to start. Every account comes with $100,000 of practice money. To trade real money, link a broker you already use or open an Alpaca account.'),
 ('Which brokers work?', 'Alpaca, Charles Schwab, tastytrade, Tradier and TradeStation.'),
 ('Is it free?', 'Starter is free for as long as you want it, and you can place your own live orders on it. Pro adds automatic trading on real accounts and higher limits.'),
 ('How does the trial work?', 'Pro is free for 14 days. Cancel before it ends and you pay nothing.'),
 ('Can I cancel any time?', 'Yes, in the app under <b>Manage billing</b>. You keep Pro until the end of the period you paid for.'),
 ('What is Reality Check?', 'It compares how a strategy is doing now with how it did in its backtest. If the two drift apart, we tell you, and you can have its size cut automatically.'),
 ('Can I send alerts from my charts?', 'Yes. Make a webhook under <b>Alerts to trades</b> and paste its address into your charting tool. Your limits apply to every order it sends.'),
 ('Is trading by text safe?', 'Texts only work from the phone number you verified, and every order needs your PIN.'),
 ('What are credits?', 'They cover extras that cost us money to run, like AI messages past your daily limit or phone calls. Every plan includes some each month, and the ones you buy don&rsquo;t expire.'),
]

def cards(items, cls=''):
    return f'<div class="features {cls}">' + ''.join(f'<div class="feature"><div class="ic">{ic(i)}</div><h3>{t}</h3><p>{d}</p></div>' for i, t, d in items) + '</div>'

def index_en():
    LANG['cur'] = 'en'
    plans, matrix, heads = pricing_parts()
    strip = lambda h: html.unescape(re.sub(r'<[^>]+>', '', h)).strip()
    ld = lambda o: '<script type="application/ld+json">' + json.dumps(o, ensure_ascii=False).replace('</', '<\\/') + '</script>'
    ldjson = ld({'@context': 'https://schema.org', '@type': 'Organization', 'name': 'Brightolio', 'url': 'https://app.brightolio.com/', 'logo': 'https://app.brightolio.com/icon-512.png'}) + ld({
        '@context': 'https://schema.org', '@type': 'FAQPage', 'inLanguage': 'en',
        'mainEntity': [{'@type': 'Question', 'name': strip(q), 'acceptedAnswer': {'@type': 'Answer', 'text': strip(a)}} for q, a in FAQ]})
    do = ''.join(f'<a class="feature" href="features.html#{h}"><div class="ic">{ic(i)}</div><h3>{t}</h3><p>{d}</p></a>' for i, t, d, h in DO)
    steps = ''.join(f'<li><span class="n">{n}</span><h3>{t}</h3><p>{d}</p></li>' for n, (t, d) in enumerate(STEPS, 1))
    lib = ''.join(f'<li><b>{n}</b><span class="risk {RISK[r]}">{r} risk</span></li>' for n, _, _, r in LIBRARY)
    faq = ''.join(f'<details><summary>{q}</summary><p>{a}</p></details>' for q, a in FAQ)
    body = f'''
<section class="hero"><div class="wrap hero-grid">
  <div>
    <h1>Trade and invest <span>in one place.</span></h1>
    <p class="lead">Brightolio works with the brokerage account you already have. No account yet? Start with $100,000 of practice money.</p>
    <div class="cta">{gbtn()}{ghbtn()}<a class="btn outline lg fx-beam fx-on" data-app="#/register" href="app">Start free with email</a></div>
    <p class="demolink">Free to start, no card. <a href="#demo">Try the demo first</a></p>
    <p class="applink"><a class="btn outline" href="{ANDROID}" rel="noopener">{ic('phone', 18)} Get the Android app</a></p>
    <p class="phoneline hero-phone" data-phone hidden>{ic('msg', 16)} Text or call us: <a data-phone-link dir="ltr"></a></p>
  </div>
  <figure class="shot" data-live><div class="frame"><i></i><i></i><i></i><span class="livetag" hidden><b></b>LIVE</span></div><img src="hero-brightolio.webp" width="1600" height="1000" alt="Brightolio portfolio page with the account value, positions and an order form" decoding="async"><img class="shot-alt" data-shot="1" src="shot-scanner.webp" width="1600" height="1000" alt="Brightolio scanner listing leveraged ETFs by volume, with the risk note" loading="lazy" decoding="async" hidden><img class="shot-alt" data-shot="2" src="shot-trade.webp" width="1600" height="1000" alt="Brightolio order page: a limit order for 10 AAPL shares on the paper account" loading="lazy" decoding="async" hidden>
    <div class="shot-tabs" role="tablist" aria-label="Screens" hidden><button type="button" role="tab" aria-selected="true" data-shot="0">Portfolio</button><button type="button" role="tab" aria-selected="false" data-shot="1">Scanner</button><button type="button" role="tab" aria-selected="false" data-shot="2">Orders</button></div>
    <figcaption>Illustrative paper-trading account<span class="shot-note" data-shot="1" hidden> · Leveraged ETFs are high risk and reset daily; never a safe holding.</span></figcaption></figure>
</div>
<div class="wrap"><div class="logos"><span>Works with <b>Alpaca</b> · <b>Schwab</b> · <b>tastytrade</b> · <b>Tradier</b> · <b>TradeStation</b></span></div></div>
</section>

<section id="platform"><div class="wrap">
  <h2 class="sec">What you can do here</h2>
  <div class="features do">{do}</div>
  <p class="more"><a href="features.html">See everything it does</a></p>
</div></section>

<section class="alt" id="how"><div class="wrap">
  <h2 class="sec">How it works</h2>
  <ol class="steps3">{steps}</ol>
</div></section>

<section id="strategies"><div class="wrap split">
  <div>
    <h2 class="sec">Strategies you can read</h2>
    <p class="sub">There are seven in the library. Each one lists its rules, so you can see why it bought something, change a number and test it again.</p>
    <p class="sub" id="reality">Good backtests often fall apart with real money. One strategy in our library shows 922% a year in its backtest. It lost 27% in its first three months live. That&rsquo;s why Reality Check compares every strategy with its backtest each trading day.</p>
    <a class="btn" data-app="#/strategies" href="app">Look at the strategies</a>
  </div>
  <div><ul class="liblist">{lib}</ul><p class="fine">Several of these hold leveraged ETFs, which can lose money very fast. Run them on paper first.</p></div>
</div></section>

<section class="alt" id="sp500"><div class="wrap split">
  <div>
    <h2 class="sec">Or keep it simple</h2>
    <p class="sub">Put a set amount into the S&amp;P 500 every month. Pick VOO, SPLG, IVV or SPY, pick a day, and it&rsquo;s done for you. It&rsquo;s free on the practice account; real accounts need Pro.</p>
    <a class="btn" data-app="#/sp500" href="app">Set up a monthly plan</a>
  </div>
  <form class="calc" id="spcalc">
    <h3>What could it grow to?</h3>
    <div class="cgrid"><label>Every month ($)<input name="m" type="number" min="0" value="300"></label><label>Years<input name="y" type="number" min="1" max="50" value="20"></label></div>
    <div class="cout" dir="ltr"><div><span>You put in</span><b data-k="put">$72,000</b></div><div><span>At 6% a year</span><b data-k="r6">-</b></div><div><span>At 8% a year</span><b data-k="r8">-</b></div><div class="hi"><span>At 10% a year</span><b data-k="r10">-</b></div></div>
    <p class="fine">The S&amp;P 500 has averaged roughly 10% a year since 1957 with dividends reinvested, but some years fell more than 35%. Examples, not a promise.</p>
  </form>
</div></section>

<section id="demo"><div class="wrap">
  <h2 class="sec">Test a strategy now</h2>
  <p class="sub">Type a ticker and see how a simple rule would have done since 2015.</p>
  <div class="demo">
    <form id="demoForm">
      <label>Ticker<input name="symbol" value="SPY" maxlength="8" autocomplete="off"></label>
      <label>Strategy<select name="preset"><option>SMA cross</option><option>RSI dip in uptrend</option><option>Bollinger revert</option><option>Breakout</option><option>MACD trend</option><option>Momentum 12m</option></select></label>
      <button class="btn" style="margin-top:14px;width:100%">Run it</button>
      <div class="err" id="demoErr"></div>
      <p class="mu" style="font-size:13px" id="demoSrc"></p>
    </form>
    <div dir="ltr">
      <canvas id="demoChart" aria-label="Equity curve"></canvas>
      <div class="stats" id="demoStats"></div>
    </div>
  </div>
</div></section>

<section class="alt" id="different"><div class="wrap">
  <h2 class="sec">What we won&rsquo;t do</h2>
  {cards(DIFFERENT, 'three')}
</div></section>

<section id="trust"><div class="wrap">
  <h2 class="sec">Your money and your data</h2>
  {cards(TRUST, 'three')}
  <p class="more"><a href="security.html">More about security</a></p>
</div></section>

<section class="alt" id="pricing"><div class="wrap">
  <h2 class="sec center">Pricing</h2>
  <p class="sub center">Start free. If you want Pro, try it for 14 days first.</p>
  <div class="plans two">{plans}</div>
  <details class="matrix"><summary>Compare the plans</summary>
    <div class="mxwrap"><table><thead><tr><th scope="col">Feature</th>{heads}</tr></thead><tbody>{matrix}</tbody></table></div>
  </details>
  <div class="credits">
    <div><h3>Need more credits?</h3>
      <p>Every plan includes credits each month for extras like AI messages past your daily limit, text alerts and phone calls. You can buy more, and those don&rsquo;t expire.</p></div>
    <ul class="cpacks" dir="ltr"><li data-pack="c500"><b>500</b><span>credits</span><em>—</em></li><li class="hi" data-pack="c3000"><b>3,000</b><span>credits</span><em>—</em></li><li data-pack="c12000"><b>12,000</b><span>credits</span><em>—</em></li></ul>
  </div>
  <div class="honest" id="cancel">
    <p><b>Brightolio is software, not a broker.</b> Your money and trades stay at your own brokerage.</p>
    <p><b>Cancel anytime, without a call or a fee:</b> in the app, Plans &amp; billing &rarr; Manage billing &rarr; Cancel plan. You keep the plan until the end of the period you paid for.</p>
    <p><b>A small account?</b> Starter and Pro cover what most small accounts need. A subscription comes out of your returns, so weigh it against the size of your account.</p>
  </div>
  <p class="fine">Checkout is by Stripe. Trading involves risk; see the <a href="risk.html">Risk Disclosure</a>.</p>
</div></section>

{ldjson}
<section id="faq"><div class="wrap faq" style="max-width:860px">
  <h2 class="sec center">Questions people ask</h2>
  <div class="qs">{faq}</div>
</div></section>

<section><div class="wrap"><div class="band final">
  <div><h2>Try it with practice money</h2><p>You can link a real account later, or never.</p></div>
  <div class="startbox">
    {gbtn('Sign up with Google', 'wide')}{ghbtn('Sign up with GitHub', 'wide')}
    <div class="or" data-oauth hidden><span>or</span></div>
    <a class="btn light wide" href="{ANDROID}" rel="noopener" style="margin-top:10px">{ic('phone', 18)} Get the Android app</a>
    <form id="startForm"><input type="email" name="email" placeholder="Email address" autocomplete="email" aria-label="Email address" required dir="ltr"><button class="btn light">Start free</button></form>
    <p class="fine riskline">Investing involves risk, including possible loss of principal. <a href="risk.html">Risk Disclosure</a>.</p>
  </div>
</div></div></section>
<div class="stickycta"><a class="btn lg" data-app="#/register" href="app">Start free</a></div>
'''
    return layout('Brightolio: trade and invest on your own brokerage account',
                  'Trade stocks, ETFs, options and crypto on your own brokerage account, invest every month, and practice first with $100,000 of paper money.', body)
