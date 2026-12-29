# Shared layout and the homepage, in English (index.html) and Yiddish (yi.html).
# Every visible string goes through T(); scripts/yi_home.py holds the Yiddish for each one.
import html, hashlib, os
from yi_home import YI

# Each page asks for the stylesheet and script of its own version (?v=<content hash>), so a cache
# (the edge, GitHub Pages, the browser) can never pair a new page with an old stylesheet.
_PUB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
def ver(name):
    with open(os.path.join(_PUB, name), 'rb') as f: return hashlib.sha256(f.read()).hexdigest()[:10]

LANG = {'cur': 'en'}
MISSING = set()
def T(s):
    if LANG['cur'] == 'en': return s
    if s not in YI: MISSING.add(s); return s
    return YI[s]

def layout(title, desc, body, lang='en', home='index.html', banner=''):
    LANG['cur'] = lang
    rtl = lang == 'yi'
    nav = ''.join(f'<a href="{home}#{a}">{T(t)}</a>' for a, t in [('platform', 'Platform'), ('how', 'How it works'), ('strategies', 'Strategies'), ('sp500', 'S&amp;P 500'), ('trust', 'Security'), ('pricing', 'Pricing'), ('faq', 'FAQ')])
    return f'''<!doctype html>
<html lang="{lang}" dir="{'rtl' if rtl else 'ltr'}" class="lv2">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title>
<meta name="description" content="{html.escape(desc)}">
<meta name="theme-color" content="#0b1324">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="icon-512.png">
<link rel="manifest" href="manifest.webmanifest">
<link rel="alternate" hreflang="en" href="index.html"><link rel="alternate" hreflang="yi" href="yi.html">
<meta property="og:type" content="website">
<meta property="og:title" content="{html.escape(title)}">
<meta property="og:description" content="{html.escape(desc)}">
<meta property="og:image" content="og-brightolio.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" as="font" type="font/woff2" href="fonts/inter-latin.woff2" crossorigin>
<link rel="stylesheet" href="site.css?v={ver('site.css')}">
<link rel="stylesheet" href="layout.css?v={ver('layout.css')}">
<script defer src="config.js"></script>
<script type="module" src="site.js?v={ver('site.js')}"></script>
<script type="module" src="layout.js?v={ver('layout.js')}"></script>
</head>
<body>
{f'<div class="topmsg" role="note">{banner}</div>' if banner else ''}<header class="top"><div class="wrap">
  <a class="logo" href="{home}"><img src="favicon.svg" alt=""><b>Bright<span>olio</span></b></a>
  <nav class="links" id="siteMenu">{nav}<span class="mextra"><a data-srv="/stocks" href="features.html">{T('Company profiles')}</a><a href="about.html">{T('About')}</a><a href="contact.html">{T('Contact &amp; support')}</a></span></nav>
  <a class="btn ghost" data-app="#/login" href="app">{T('Sign in')}</a>
  <a class="btn" data-app="#/register" href="app">{T('Start free')}</a>
  <button type="button" class="mnav" aria-label="Menu" aria-expanded="false" aria-controls="siteMenu"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path class="m1" d="M4 7h16"/><path class="m2" d="M4 12h16"/><path class="m3" d="M4 17h16"/></svg></button>
</div></header>
<main>
{body}
</main>
<footer class="site"><div class="wrap">
  <div class="cols">
    <div><a class="logo" href="{home}"><img src="favicon.svg" alt=""><b>Bright<span>olio</span></b></a><p style="max-width:320px">{'Trade and invest on your own brokerage account, from your computer or your phone.' if lang == 'en' else T('Turn alerts and strategies into trades on your own brokerage account, from your browser, your phone, or a text message.')}</p>
      <p class="phoneline" data-phone hidden>{T('Text or call us:')} <a data-phone-link dir="ltr"></a></p></div>
    <div><b>{T('Product')}</b><a href="{home}#how">{T('How it works')}</a><a href="{home}#strategies">{T('Strategies')}</a><a href="{home}#reality">{T('Reality Check')}</a><a href="{home}#sp500">{T('S&amp;P 500')}</a><a href="{home}#pricing">{T('Pricing')}</a><a href="features.html">{T('All features')}</a><a data-srv="/stocks" href="features.html">{T('Company profiles')}</a><a data-app="#/register" href="app">{T('Create account')}</a></div>
    <div><b>{T('Company')}</b><a href="about.html">{T('About')}</a><a href="contact.html">{T('Contact &amp; support')}</a><a href="terms.html">{T('Terms of Service')}</a><a href="privacy.html">{T('Privacy Policy')}</a><a href="risk.html">{T('Risk Disclosure')}</a></div>
    <div><b>{T('Trust')}</b><a href="status.html">{T('System status')}</a><a href="security.html">{T('Security')}</a><a href="insurance.html">{T('Insurance and protection')}</a></div>
  </div>
  <p class="disc">{T('Investing involves risk, including possible loss of principal. Backtests and projections are hypothetical, are built with the benefit of hindsight and do not guarantee future results. Brightolio is a software provider and is not a broker-dealer. Brokerage services are provided by the broker you choose, under your own account agreement. Nothing on this site is an offer, solicitation or recommendation to buy or sell any security.')}</p>
  <p class="disc">© 2026 Brightolio. {T('All rights reserved.')}</p>
</div></footer>
</body>
</html>
'''

# Which brokers can be linked today. The server fills these in from Admin → SEO (src/admin/seo.js publicFacts);
# what is written here is what the static copy of the site shows.
BROKERS_LINE = '<b>Alpaca</b> · <b>tastytrade</b> · <b>Tradier</b> · <b>Schwab</b> <em class="soon">Coming soon</em> · <b>TradeStation</b> <em class="soon">Coming soon</em>'
BROKERS_TEXT = '<span data-brokers="text">Alpaca, tastytrade and Tradier. Charles Schwab and TradeStation are coming soon.</span>'

ICON = {
 'chart': '<path d="M3 3v18h18"/><path d="M7 14l4-4 3 3 5-6"/>',
 'bolt': '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
 'msg': '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
 'doc': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
 'pulse': '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
 'hook': '<path d="M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2"/><path d="m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06"/><path d="m12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8"/>',
 'shield': '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
 'layers': '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
 'grid': '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 'phone': '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
 'bank': '<path d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3"/>',
 'plug': '<path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4"/>',
 'eye': '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
 'list': '<path d="M12 3v18M5 8h14M7 13h10M9 18h6"/>',
 'pair': '<path d="M7 4v16M17 4v16M4 8h6M14 16h6"/>',
 'up': '<path d="M3 17l5-5 4 4 8-9"/><path d="M14 7h6v6"/>',
 'radar': '<circle cx="12" cy="12" r="9"/><path d="M12 12l6-4M12 3v3M12 18v3M3 12h3M18 12h3"/>',
 'lock': '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
 'globe': '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
}
def ic(k, size=20):
    return f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICON[k]}</svg>'
GOOGLE = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>'
def gbtn(label='Sign up with Google', cls='lg'):
    # Shown only when the app has Google sign-in set up (site.js checks and fills in the link).
    return f'<a class="btn google {cls}" data-google hidden href="app#/register">{GOOGLE}<span>{T(label)}</span></a>'

GITHUB = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z"/></svg>'
def ghbtn(label='Sign up with GitHub', cls='lg'):
    # Shown only when the app has GitHub sign-in set up.
    return f'<a class="btn github {cls}" data-github hidden href="app#/register">{GITHUB}<span>{T(label)}</span></a>'

# "What do you want to do?" picker: (id, chip, icon, title, text, bullets)
INTENTS = [
 ('alert', 'Turn my alert into a trade', 'hook', 'Your alert fires. The order goes out.',
  'Paste a private webhook URL into an alert from your charting platform or automation tool. When it fires, Brightolio checks your risk rules and places the order in seconds.',
  ['Strategy and indicator alerts from any platform that sends webhooks', 'JSON, or plain text like <code>buy AAPL 10</code>', 'Every signal logged with its fill, or the reason it was blocked']),
 ('library', 'Copy a ready-made strategy', 'list', 'Seven strategies, ready to run.',
  'Pick a rotation strategy from the library. Every day the app fills in the numbers and walks the rules step by step to show what they hold today. Follow it by hand, or run it automatically on paper.',
  ['Every rule, number and ticker can be changed', 'Type your own values into any box', 'Backtest before you risk a dollar']),
 ('sp500', 'Invest in the S&amp;P 500', 'up', 'The S&amp;P 500, on autopilot.',
  'Choose an amount and a day. Brightolio buys an S&amp;P 500 fund for you every month, so every dollar is invested, and shows the range of outcomes first.',
  ['VOO, SPLG, IVV or SPY', 'Fractional shares from $1', 'Projections from real market history']),
 ('pairs', 'Trade a pair of stocks', 'pair', 'When two stocks drift apart, trade the gap.',
  'Find pairs that move together, see when the gap between them is unusually wide, and let a pair bot trade it every day.',
  ['Hedge ratio, cointegration test and half-life', 'Market-neutral or long-only', 'Scanner for 20 classic pairs']),
 ('broker', 'Connect my broker', 'plug', 'Your own brokerage accounts, connected in minutes.',
  'Alpaca, Charles Schwab, tastytrade, Tradier and TradeStation. Open a new account inside Brightolio, or connect the one you already have.',
  ['Start on paper, switch to live when you are ready', 'Several brokers at once', 'Disconnect at any time']),
 ('multi', 'Trade all my accounts at once', 'layers', 'One signal, many accounts.',
  'Send each alert or strategy to several accounts together: paper and live, or two different brokers, each with its own sizing.',
  ['Pick the accounts for each webhook or strategy', 'Sizing in shares or dollars', 'One log across accounts']),
 ('risk', 'Set my risk rules', 'shield', 'Guardrails before every order.',
  'Limits are checked before anything is sent to your broker, and Reality Check cuts the money a strategy trades when it stops behaving like its backtest.',
  ['Maximum position size and trades per day', 'Trailing stops sized to each ticker', 'Long-only by default']),
 ('review', 'Review my trades', 'eye', 'Every order, fill and signal in one record.',
  'Filter your order history, see why a signal was rejected, and follow realized gains by tax lot.',
  ['Order history with status filters', 'Signal and strategy logs', 'Realized P&amp;L, wash-sale flags and Form 8949 export']),
 ('all', 'See my accounts in one place', 'grid', 'All your accounts, side by side.',
  'Positions, orders, buying power and an equity chart that turns green or red with your P&amp;L, on desktop and on your phone.',
  ['Switch accounts with one tap', 'Live quotes and market news', 'Works on any phone, no app to install']),
 ('text', 'Trade by text or phone', 'msg', 'Your account, from any phone.',
  'Text or call Brightolio and say what you need in plain words. The AI assistant answers questions and turns requests into orders; every trade needs your PIN.',
  ['One number to text or call', 'Answers questions about your account', 'Text PAUSE to stop all automation']),
]

LIBRARY = [
 ('BG Ensemble', 'Hierarchical decision-tree regime rotation', 'Every trading day', 'very high'),
 ('Multi-Model ETF Rotation', '4 independent sleeves × 25%', 'Every trading day', 'high'),
 ('Leveraged ETF Rotation', 'Holds one leveraged ETF at 100%', 'Every trading day', 'very high'),
 ('Gold Miner', 'Gold-miner fade and Nasdaq momentum tree', 'Every trading day', 'very high'),
 ('Large-Cap Momentum', 'One stock: the strongest 12-month momentum', 'Weekly', 'high'),
 ('Large-Cap Pullback', 'Buy the dip in an uptrend, sell the bounce', 'Every trading day', 'medium'),
 ('Macro Rotation', 'Stocks, gold, bonds and bitcoin by predicted return', 'Monthly', 'medium'),
]

USECASES = [
 ('Retail traders', 'Automation on your own account', 'Get reliable alert-to-broker automation without running servers or writing integrations.',
  ['Connect the charting tools you already use', 'Send alerts straight to your own brokerage account', 'Start on paper before going live']),
 ('Chart traders', 'Your strategy, executed', 'Your charting strategy already knows when to buy and sell. Brightolio places those orders for you.',
  ['Copy-and-paste alert message templates', 'Size from the alert or a fixed amount', 'Exits close the whole position']),
 ('Swing traders', 'Set it and walk away', 'Pick your entry, then let bracket orders manage the exit while you are away from the screen.',
  ['Stop-loss and take-profit placed with the entry', 'Good-till-canceled orders', 'Price alerts by text message']),
 ('Quants &amp; developers', 'Code-first trading', 'Run Python strategies in the code lab, backtest rules here, and send orders from any script or AI agent.',
  ['Python code lab with backtests in your browser', 'Webhooks from any language, any tool', 'Risk rules your code cannot bypass']),
 ('Long-term investors', 'Invest on a schedule', 'Automate monthly S&amp;P 500 buys and keep an eye on taxes, without watching the market all day.',
  ['Monthly or weekly automatic buys', 'Tax-loss harvesting ideas', 'An equity curve that shows how you are doing']),
 ('Learners', 'Practice with zero risk', 'Learn how strategies behave with $100,000 in paper money and honest numbers.',
  ['Backtests with drawdowns and losing years', 'Paper trading that works like the real thing', 'Plain-English strategy builder']),
]

FEATURES = [
 ('list', 'Strategy library', 'Seven ready-made rotation strategies, by hand or automatic, every rule editable.'),
 ('radar', 'Reality Check', 'Live results compared with the backtest every day, with automatic throttling.'),
 ('hook', 'Webhook alerts', 'Send orders to your broker from any tool that can call a webhook.'),
 ('pair', 'Pairs trading', 'Cointegration, z-scores, half-life, walk-forward backtests and pair bots.'),
 ('grid', 'Statistical arbitrage', 'A live pair matrix and buy and sell signals for a whole basket of stocks, with a Python version.'),
 ('up', 'S&amp;P 500 autopilot', 'Monthly index-fund buys with projections from real history.'),
 ('msg', 'AI phone assistant', 'Text or call one number; ask questions or trade in plain words.'),
 ('plug', 'Five brokerages', 'Alpaca, Schwab, tastytrade, Tradier and TradeStation, side by side.'),
 ('bolt', 'Paper trading', 'Test everything with $100,000 in paper money before risking real money.'),
 ('shield', 'Risk rules', 'Position limits, trade limits, allowed tickers, trailing stops and brackets.'),
 ('chart', 'Backtesting', 'Years of daily data, costs, drawdowns, walk-forward checks and an optimizer.'),
 ('doc', 'Tax center', 'Gains by lot, wash-sale flags, monthly books, an estimated tax bill and Form 8949 export.'),
 ('up', 'Investing toolkit', 'Index funds, compound growth, automatic monthly investing, dividend reinvestment and rebalancing, each with a tool.'),
 ('bank', 'Bonds &amp; Treasuries', 'Latest bond and T-bill prices and yields by ISIN, next to your stocks and crypto.'),
 ('bolt', 'AI assistants', 'Connect Claude, Cursor or VS Code to your account: ask about your portfolio and practice trades on paper.'),
 ('globe', 'English &amp; Yiddish', 'The whole app and this site in English or Yiddish, right-to-left.'),
]

PLANS = [
 ('Starter', 'Learn and practice', '$0', None, '/forever', None, None,
  ['$100,000 paper account', 'Live trading on your own brokerage (your own orders)', '1 chart per layout, every indicator', 'Strategy library by hand + 1 automatic strategy on paper', 'Unlimited backtests', '1 alert webhook (paper)', '2 scanners, checked hourly', 'AI assistant: 30 messages a day', '100 credits every month'], 'Start free', False),
 ('Pro', 'Automate your real accounts', '—', '—', '/month', '/year', None,
  ['Everything in Starter', 'Automated trading on your connected brokerage', '2-chart layouts', '5 automatic strategies with Reality Check auto-throttle', '10 alert webhooks', 'Scanners every 5 minutes, portfolios &amp; signal mirroring', 'AI assistant: 300 messages a day', 'Optimizer, walk-forward testing &amp; code lab', 'Trading and alerts by text and phone, QuantConnect and bank-card linking', '1,000 credits every month'], 'Start 14-day free trial', True),
 ('Elite', 'For active traders', '—', '—', '/month', '/year', None,
  ['Everything in Pro', '8-chart layouts and pop-out windows', '25 automatic strategies &amp; 25 webhooks', 'Option income bots &amp; multi-leg orders', 'Market-neutral pairs (long + short)', 'Tax-loss harvesting &amp; Schedule D', 'AI assistant: 1,000 messages a day', '3,000 credits every month'], 'Start 14-day free trial', False),
 ('Ultimate', 'For serious capital', '—', '—', '/month', '/year', None,
  ['Everything in Elite', '100 automatic strategies &amp; 100 webhooks', 'Unlimited scanners and AI agents', 'AI assistant: 3,000 messages a day', '10,000 credits every month', 'Priority support'], 'Start 14-day free trial', False),
]
# One paid plan for now (owner, 2026-12-22; src/billing/sale.js): Pro with everything, Elite and Ultimate hidden.
# Its list matches PLANS.pro in src/trading/fees.js. False brings the four plans back.
ONE_PLAN = True
if ONE_PLAN:
    PLANS = [PLANS[0], ('Pro', 'Everything, in one plan', '—', None, '/month', None, None,
      ['Everything in Starter', 'Automated trading on your connected brokerage', '8-chart layouts and pop-out windows', '100 automatic strategies &amp; 100 webhooks', '50 scanners every 5 minutes and 25 AI agents', 'Portfolios &amp; signal mirroring, with Reality Check auto-throttle', 'Option income bots &amp; multi-leg orders', 'Market-neutral pairs (long + short)', 'Tax-loss harvesting &amp; Schedule D', 'AI assistant: 3,000 messages a day', 'Optimizer, walk-forward testing &amp; code lab', 'Trading and alerts by text and phone, QuantConnect and bank-card linking', '10,000 credits every month', 'Priority support'], 'Start 14-day free trial', True)]

# Why it is different: (kind of tool, what it usually leaves out, what Brightolio adds)
DIFFERENT = [
 ('a simple trading app', 'Lets you buy and sell, then leaves the rest to you.', 'Ready-made strategies, backtests, risk rules and automation on the brokerage account you already have.'),
 ('a backtesting-only tool', 'Shows a great backtest and stops there.', 'The same rules trade on paper or live, and Reality Check compares live results with the backtest every day.'),
 ('an AI stock-pick app', 'Tells you what to buy and asks you to trust it.', 'An AI assistant that explains and helps, while every rule is visible, editable and inside your limits.'),
]

# Security and control: (icon, title, text)
TRUST = [
 ('bank', 'Your money stays at your broker', 'Brightolio never holds your money. Orders go to your own brokerage account, and you can disconnect at any time.'),
 ('shield', 'Encrypted keys', 'Broker keys and card links are stored with AES-256 encryption and are only used on our servers, never in your browser.'),
 ('lock', 'Two-factor and passkeys', 'Turn on an authenticator code or sign in with a passkey (Face ID, Touch ID or a security key).'),
 ('bolt', 'One-tap account lock', 'Freeze every order and withdrawal, cancel open orders and stop all automation at once.'),
 ('list', 'Every action on record', 'Every order, signal and change is logged with its time and result, so you can review exactly what happened.'),
 ('msg', 'AI helps, you decide', 'The assistant explains and suggests. Real trades need your PIN and stay inside your risk rules.'),
]

# Plan comparison table: (row, Starter, Pro, Elite, Ultimate). True = included, False = not included.
MATRIX = [
 ('$100,000 paper account', True, True, True, True),
 ('Live trading on your own brokerage', True, True, True, True),
 ('Strategy library and backtests', True, True, True, True),
 ('Automatic strategies', '1 (paper)', '5', '25', '100'),
 ('Alert webhooks', '1 (paper)', '10', '25', '100'),
 ('Charts per layout', '1', '2', '8', '8'),
 ('Scanners', '2, hourly', '50, every 5 minutes', '50, every 5 minutes', '50, every 5 minutes'),
 ('AI assistant messages a day', '30', '300', '1,000', '3,000'),
 ('Credits every month', '100', '1,000', '3,000', '10,000'),
 ('Automation on real accounts', False, True, True, True),
 ('Reality Check auto-throttle', False, True, True, True),
 ('Trading and alerts by text and phone', False, True, True, True),
 ('Optimizer, walk-forward testing &amp; code lab', False, True, True, True),
 ('Option income bots &amp; multi-leg orders', False, False, True, True),
 ('Tax-loss harvesting &amp; Schedule D', False, False, True, True),
 ('Priority support', False, False, False, True),
]
if ONE_PLAN: MATRIX = [(r[0], r[1], r[4]) for r in MATRIX]

# Learn the basics: (icon, title, text). Short, plain explainers.
LEARN = [
 ('bolt', 'Start with paper trading', 'Paper trading uses pretend money with real prices. Run a strategy on paper for a few weeks, size it like you would with real money, and check its results before going live.'),
 ('shield', 'How risk rules work', 'Before any order goes out, Brightolio checks your limits: the most per ticker, trades per day, allowed tickers and loss limits. An order that breaks a rule is blocked and logged with the reason.'),
 ('chart', 'Why a backtest can mislead', 'A backtest shows how rules would have done in the past. Rules tuned too closely to old data often do worse live, which is why Reality Check keeps comparing the two.'),
 ('doc', 'Tax lots, simply', 'Each buy is its own lot with its own price and date. When you sell, the lot decides your gain and whether it is short or long term. The tax center tracks lots and flags wash sales.'),
 ('msg', 'What the AI assistant can and cannot do', 'It can explain your account, look up prices and news, and prepare orders for you to confirm. It cannot promise returns, and it never trades without your PIN or outside your rules.'),
 ('hook', 'From alert to order', 'Your charting tool sends an alert to your private webhook URL. Brightolio reads the ticker, side and size, checks your risk rules and sends the order to the accounts you chose.'),
]

FAQ_AUTO = [
 ('Can I turn my chart alerts into trades?', 'Yes. Create a webhook under <b>Alerts to trades</b>, paste its URL into the alert&rsquo;s <b>Webhook URL</b> field, and use our message template. Strategy alerts can pass the direction and size with <code>{{strategy.order.action}}</code> and <code>{{strategy.order.contracts}}</code>.'),
 ('Where do the ready-made strategies come from?', 'They are rule-based rotation strategies with recorded backtests, the same rules for everyone. We show each backtest next to its live results, and Reality Check keeps watching them for you. A great backtest is not a promise: several of them did much worse live.'),
 ('What is Reality Check?', 'Every trading day we compare a strategy&rsquo;s live result with its backtest. If they drift apart, you get a text or email, and with Auto-throttle on, the money that strategy trades is cut to 50% (Watch) or 0% (Drifting) until it recovers.'),
 ('Can I run one strategy across all my accounts?', 'Yes. Webhooks can send each alert to several accounts at once (paper, Alpaca, Schwab, tastytrade, Tradier, TradeStation), with the same risk rules.'),
 ('Can my AI agent place real trades?', 'Any program that can send an HTTPS request can use a webhook, AI agents included. It can only do what that webhook allows: its accounts, sizes and risk rules. Start on paper.'),
 ('Can I set a swing trade and walk away?', 'Yes. Place a bracket order (entry, stop-loss and take-profit) as good-till-canceled. The exit orders wait at your broker even while you are offline.'),
 ('Can my strategy run fully hands-off?', 'Automatic strategies, pair bots and webhooks run without you. Automation can still fail or act on bad data, so check your account regularly.'),
 ('What happens if my broker or market data has a problem?', 'If a broker keeps failing, orders to it pause for a short cool-down instead of piling up, and you see the error in the app. Market data can be delayed or missing at times, so keep stop-loss orders at your broker for anything important.'),
 ('Can I trigger trades from automation tools?', 'Yes. Any tool that can call a webhook URL works. Use your Brightolio webhook URL with the fields <code>ticker</code>, <code>action</code> and <code>quantity</code>.'),
]
FAQ_ACCOUNT = [
 ('Will I make money?', 'Nobody can promise that. Most active strategies underperform simply holding an index after costs. Brightolio shows how an idea behaved in the past, how it is doing live, and the range of outcomes to expect, so you can decide with your eyes open.'),
 ('Can I try it without linking a broker?', 'Yes. Every account starts with a $100,000 paper account using real market prices. You can test strategies, webhooks and the assistant without connecting anything.'),
 ('Are my broker keys and password safe?', 'Passwords are hashed, broker keys are encrypted with AES-256, and keys are only used on our servers. You can add two-factor sign-in or a passkey, and lock the account with one tap.'),
 ('Is Brightolio for beginners or experienced traders?', 'Both. Beginners can practice on paper and follow ready-made plans like the S&amp;P 500 autopilot. Experienced traders get webhooks, pairs trading, options, the code lab and automation across several brokers.'),
 ('Can I use Brightolio in Yiddish?', 'Yes. In the app, open Settings → Language and choose אידיש (full translation). The whole app switches to Yiddish, written right-to-left.'),
 ('Which brokerages can I connect?', 'Alpaca (you can also open a new account inside Brightolio), Charles Schwab, tastytrade, Tradier and TradeStation. Your money always stays at your broker.'),
 ('Can I sign up with Google?', 'Yes. Choose <b>Sign up with Google</b> and your account is ready in seconds. You can add a password later in Settings.'),
 ('Can I trade with real money on the free plan?', 'Yes. Connect your own brokerage account and place your own orders on any plan, including Starter. Automatic strategies, bots and webhooks on real accounts are part of the paid plans.'),
 ('What are credits?', 'Every plan includes credits each month (100 on Starter up to 10,000 on Pro). An extra AI message or a text alert costs 1 credit, a phone call 3, a filing summary 5 and training an AI agent 10. Monthly credits refill on the 1st of the month; credit packs you buy (from $5) never expire.'),
 ('How does the free trial work?', 'Every paid plan starts with 14 days free. Cancel before the trial ends and you are not charged. The free Starter plan has no time limit.'),
 ('Is texting trades secure?', 'Commands only work from the phone number you verified, every order needs your personal PIN, and phone calls read the order back before it is placed.'),
 ('Can I cancel any time?', 'Yes. Cancel from <b>Manage billing</b> in the app; you keep access until the end of the period you paid for. You can also export or delete all your data from Settings.'),
]

# The platform tour on the homepage (owner, 2026-12-14: "the website for the best trading app in the world").
# Only what the app does today; each tile opens that page. (icon, kicker, title, text, app route)
PLATFORM = [
 ('radar', 'Scanners', 'Scan the whole market in seconds', 'Growth and value, dividends, new leaders, pre-market movers and the most-traded funds by volume. Each result says why it matched.', '#/scanner'),
 ('chart', 'Order desk', 'See the cost before you click', 'Bid and ask, the price source and its speed, the expected slippage and fees. Then market, limit, stop, bracket and trailing orders.', '#/trade'),
 ('layers', 'Options and futures', 'Options, spreads and futures', 'Option chains with the Greeks, multi-leg orders and option income bots, and futures on the paper account.', '#/options'),
 ('msg', 'AI assistant', 'An assistant that knows your account', 'Ask in plain words about your positions, a price or a company filing. It explains; every order still needs your approval.', '#/ai'),
 ('pulse', 'Reality Check', 'Live results against the backtest, every day', 'A strategy that drifts from its backtest is flagged and cut back automatically, before it costs you more.', '#/strategies'),
 ('globe', 'Fund research', 'See inside every fund', 'What a fund holds, from its filings with the SEC, and how much two funds overlap before you buy both.', '#/lowcost'),
 ('shield', 'Guardrails', 'Risk rules on every order', 'Limits per ticker, a daily loss stop, a kill switch and a one-tap account lock, checked before anything goes out.', '#/risk'),
 ('plug', 'Your broker', 'Your money stays at your broker', 'Alpaca, Schwab, tastytrade, Tradier and TradeStation. Brightolio sends the orders; it never holds your cash.', '#/brokers'),
 ('up', 'Leveraged ETF strategies', 'Leveraged ETF strategies with hard stops', 'Three leveraged ETFs a day picked by volume, move and trend, a 7% trailing stop and everything closed by 3:30 PM. Or the opening breakout. Paper first; high risk, never safe.', '#/levtrio'),
 ('bank', 'Margin trading', 'Margin and short selling, explained', 'Borrow up to 2x with Reg T buying power, sell short, and see your margin-call price before it happens. Practise margin on paper first.', '#/margin'),
]
# WEB-02: each platform tile opens its section on features.html (scripts/pages.py FEATURES, same order).
PLATFORM_IDS = ['scanners', 'order-desk', 'options', 'ai', 'reality-check', 'funds', 'guardrails', 'brokers', 'leveraged-etfs', 'margin']
PROOF = [('5', 'brokers to connect'), ('7', 'ready-made strategies'), ('$100,000', 'paper account to practise'), ('2', 'languages: English and Yiddish'), ('$0', 'to start, no card')]
PLEDGE = [
 ('eye', 'No promised returns', 'Every backtest and projection is marked as hypothetical, with its limits next to it.'),
 ('layers', 'Paper first', 'Every account starts on paper. Real money only when you connect your own broker and choose to.'),
 ('bolt', 'No pressure tricks', 'No countdowns, no fake scarcity and no streaks that push you to trade more.'),
 ('list', 'Prices in plain sight', 'One price that stays the same when it renews, and you cancel in the app, without a call.'),
 ('lock', 'Your data stays yours', 'We do not sell personal information. Download or delete everything from Settings at any time.'),
]

def bento_art(n):
    if n == 0:
        rows = [('NVDA', 'New leader', 92), ('KO', 'Dividend', 71), ('AAPL', 'Value', 58)]
        return '<span class="art scanart" aria-hidden="true">' + ''.join(f'<i><em dir="ltr">{s}</em><small>{T(w)}</small><u style="--w:{p}%"></u></i>' for s, w, p in rows) + f'<small class="ex">{T("Example values")}</small></span>'
    if n == 1:
        return f'<span class="art deskart" aria-hidden="true" dir="ltr"><i><small>{T("Bid")}</small><em class="pos">189.42</em></i><i><small>{T("Ask")}</small><em class="neg">189.44</em></i><i><small>{T("Spread")}</small><em>0.02</em></i><small class="ex">{T("Example values")}</small></span>'
    return ''

def checks(items):
    return '<ul class="checks">' + ''.join(f'<li>{T(x)}</li>' for x in items) + '</ul>'
def tab(key, label, first):
    return f'<button role="tab" data-tab="{key}" aria-selected="{"true" if first else "false"}">{label}</button>'
def panel(key, cls, inner, first):
    return f'<div class="{cls}" role="tabpanel" data-panel="{key}"{"" if first else " hidden"}>{inner}</div>'

RISK = {'very high': 'neg', 'high': 'warn', 'medium': ''}

# The plan cards, the comparison rows and its column heads, in the current language.
def pricing_parts():
    cell = lambda v: (f'<td class="y" aria-label="{T("Included")}">&#10003;</td>' if v else f'<td class="n" aria-label="{T("Not included")}">&ndash;</td>') if isinstance(v, bool) else f'<td>{v if v.replace(",", "").isdigit() else T(v)}</td>'
    matrix = ''.join(f'<tr><th scope="row">{T(r)}</th>{"".join(cell(v) for v in vs)}</tr>' for r, *vs in MATRIX)
    plans = ''.join(f'''<div class="plan{' best' if best else ''}">{'<div class="ribbon">' + T('Recommended') + '</div>' if best else ''}<h3>{T(n)}</h3><p class="tag">{T(tg)}</p>
      <div class="price"{f' data-plan="{n.lower()}" data-m="{pm}" data-y="{py or pm}"' if n != 'Starter' else ''}>{pm}<small{f' data-m="{T(sm)}" data-y="{T(sy)}"' if sy else ''}>{T(sm)}</small></div>{f'<p class="renew">{T("Same price each time it renews, until you cancel.")} <a href="#cancel">{T("How to cancel")}</a></p>' if n != 'Starter' else ''}
      <ul>{''.join(f'<li>{T(x)}</li>' for x in feats_)}</ul><a class="btn{'' if best else ' ghost'}" data-app="#/register" href="app">{T(cta)}</a></div>''' for n, tg, pm, py, sm, sy, fee, feats_, cta, best in PLANS)
    return plans, matrix, ''.join(f'<th scope="col">{T(p[0])}</th>' for p in PLANS)

# The Yiddish homepage. The English one is scripts/home_en.py (HOME-03).
def index(lang='yi'):
    LANG['cur'] = lang
    home = 'yi.html' if lang == 'yi' else 'index.html'
    chips = ''.join(tab(i, ic(k, 18) + f'<span>{T(c)}</span>', n == 0) for n, (i, c, k, t, d, b) in enumerate(INTENTS))
    panels = ''.join(panel(i, 'ipanel', f'<div class="ic">{ic(k, 24)}</div><h3>{T(t)}</h3><p>{T(d)}</p>{checks(b)}<a class="btn" data-app="#/register" href="app">{T("Get started free")} &rarr;</a>', n == 0)
                     for n, (i, c, k, t, d, b) in enumerate(INTENTS))
    uc_tabs = ''.join(tab(f'u{n}', T(t), n == 0) for n, (t, h, d, b) in enumerate(USECASES))
    uc_panels = ''.join(panel(f'u{n}', 'ucpanel', f'<span class="kicker">{T(t)}</span><h3>{T(h)}</h3><p>{T(d)}</p><b class="wyg">{T("What you get")}</b>{checks(b)}', n == 0)
                        for n, (t, h, d, b) in enumerate(USECASES))
    feats = ''.join(f'<div class="feature"><div class="ic">{ic(i)}</div><h3>{T(t)}</h3><p>{T(d)}</p></div>' for i, t, d in FEATURES)
    lib = ''.join(f'<div class="libcard"><div class="lh"><b>{n}</b><span class="risk {RISK[r]}">{T(r + " risk")}</span></div><p>{T(tg)}</p><span class="reb">{T(rb)}</span></div>' for n, tg, rb, r in LIBRARY)
    diff = ''.join(f'<div class="diffcard"><span class="kicker">{T("Unlike")} {T(k)}</span><p class="was">{T(w)}</p><p class="now">{ic('up', 16)} {T(n)}</p></div>' for k, w, n in DIFFERENT)
    trust = ''.join(f'<div class="feature"><div class="ic">{ic(i)}</div><h3>{T(t)}</h3><p>{T(d)}</p></div>' for i, t, d in TRUST)
    learn = ''.join(f'<details class="learn"><summary><span class="ic">{ic(i, 18)}</span>{T(t)}</summary><p>{T(d)}</p></details>' for i, t, d in LEARN)
    faq = lambda items: ''.join(f'<details><summary>{T(q)}</summary><p>{T(a)}</p></details>' for q, a in items)
    # Structured data for search engines: only facts already on the page (name, address, logo, the FAQ).
    import json as _json, re as _re
    _strip = lambda h: html.unescape(_re.sub(r'<[^>]+>', '', h)).strip()
    _ld = lambda o: '<script type="application/ld+json">' + _json.dumps(o, ensure_ascii=False).replace('</', '<\\/') + '</script>'
    ldjson = _ld({'@context': 'https://schema.org', '@type': 'Organization', 'name': 'Brightolio', 'url': 'https://app.brightolio.com/', 'logo': 'https://app.brightolio.com/icon-512.png'}) + _ld({
        '@context': 'https://schema.org', '@type': 'FAQPage', 'inLanguage': lang,
        'mainEntity': [{'@type': 'Question', 'name': _strip(T(q)), 'acceptedAnswer': {'@type': 'Answer', 'text': _strip(T(a))}} for q, a in FAQ_AUTO + FAQ_ACCOUNT]})
    plans, matrix, heads = pricing_parts()
    body = f'''
<section class="hero"><div class="wrap hero-grid">
  <div>
    <a class="eyebrow" href="#reality"><span>{T('New')}</span> {T('Reality Check tells you when a strategy stops working')} &rarr;</a>
    <h1>{T('Trade every day. <span>Invest for a lifetime.</span>')}</h1>
    <p class="lead">{T('One platform for both. Trade stocks, options, futures and crypto with a professional order desk, and build long-term wealth with index plans, funds, bonds, savings and private markets, all on your own brokerage account.')}</p>
    <div class="cta">{gbtn()}{ghbtn()}<a class="btn outline lg fx-beam fx-on" data-app="#/register" href="app">{T('Start free with email')}</a></div>
    <ul class="ticks"><li>{T('Set up in 3 minutes')}</li><li>{T('$100,000 paper account')}</li><li>{T('No card needed')}</li></ul>
    <p class="demolink"><a href="#start">{T('New to investing? Start here')} &darr;</a> · <a href="#demo">{T('Try the live demo, no sign-up')} &darr;</a></p>
    <p class="applink"><a class="btn outline" href="https://app.brightolio.com/download/android" rel="noopener">{ic('phone', 18)} {T('Download the Android app')}</a></p>
    <p class="acctlink"><a data-app="#/brokers" href="app">{T('Connect your brokerage')} &rarr;</a> <span>{T('Use the broker you already have, or open a commission-free account (we suggest Alpaca)')}</span></p>
    <p class="phoneline hero-phone" data-phone hidden>{ic('msg', 16)} {T('Text or call us:')} <a data-phone-link dir="ltr"></a></p>
  </div>
  <figure class="shot" data-live><div class="frame"><i></i><i></i><i></i><span class="livetag" hidden><b></b>LIVE</span></div><img src="hero-brightolio.webp" width="1600" height="1000" alt="{T('Brightolio portfolio dashboard with equity chart, positions and order ticket')}" decoding="async"><img class="shot-alt" data-shot="1" src="shot-scanner.webp" width="1600" height="1000" alt="{T('Brightolio scanner listing leveraged ETFs by volume, with the risk note')}" loading="lazy" decoding="async" hidden><img class="shot-alt" data-shot="2" src="shot-trade.webp" width="1600" height="1000" alt="{T('Brightolio order desk: a limit order for 10 AAPL shares on the paper account')}" loading="lazy" decoding="async" hidden>
    <div class="shot-tabs" role="tablist" aria-label="{T('Screens')}" hidden><button type="button" role="tab" aria-selected="true" data-shot="0">{T('Portfolio')}</button><button type="button" role="tab" aria-selected="false" data-shot="1">{T('Scanner')}</button><button type="button" role="tab" aria-selected="false" data-shot="2">{T('Order desk')}</button></div>
    <figcaption>{T('Illustrative paper-trading account')}<span class="shot-note" data-shot="1" hidden> · {T('Leveraged ETFs are high risk and reset daily; never a safe holding.')}</span></figcaption></figure>
</div>
<div class="marquee" aria-hidden="true"><div class="track">{''.join(f'<span>{ic(i, 16)}{T(t)}</span>' for i, t, d in FEATURES if t != 'English &amp; Yiddish') * 2}</div></div>
<div class="wrap"><div class="logos"><span>{T('Brokers:')} <span data-brokers="line">{BROKERS_LINE}</span></span><span>{T('Payments by')} <b>Stripe</b> &amp; <b>Helcim</b></span></div></div>
</section>


<section class="twoways"><div class="wrap">
  <h2 class="sec center">{T('Two ways to grow your money. One place.')}</h2>
  <div class="tw-grid">
    <div class="tw tw-trade"><span class="kicker">{T('For trading')}</span><h3>{T('A professional trading desk')}</h3><ul>{''.join(f'<li>{T(x)}</li>' for x in ['Live order desk: price source and speed, bid and ask, costs and slippage before you send', 'Market, limit, stop and stop-limit orders, explained with a picture', 'Charts with bull and bear market signals and company size', 'Scanners for growth and value stocks, and statistical arbitrage across the market', 'Bots, alerts and rules that trade while you work', 'Practise with $100,000 in paper money, futures included'])}</ul><a class="btn" data-app="#/register" href="app">{T('Start trading free')} &rarr;</a></div>
    <div class="tw tw-invest"><span class="kicker">{T('For investing')}</span><h3>{T('Wealth that builds itself')}</h3><ul>{''.join(f'<li>{T(x)}</li>' for x in ['An S&amp;P 500 plan that invests every month on its own', 'Index funds and ETFs compared by what they cost you each year', 'Bonds, Treasury bills and savings, with today\'s rates where you live', 'One mix for all your accounts, rebalanced with one tap', 'Your whole net worth: banks, crypto and private investments', 'Tax-saving autopilot and a plain-English weekly money brief'])}</ul><a class="btn" data-app="#/register" href="app">{T('Start investing free')} &rarr;</a></div>
  </div>
</div></section>

<section class="tour" id="tour"><div class="wrap">
  <span class="kicker">{T('Product tour')}</span>
  <h2 class="sec">{T('See a trading day in 30 seconds.')}</h2>
  <p class="sub">{T('From practice money to the end-of-day review, on the free paper account.')}</p>
  <div class="tour-grid" data-tour>
    <ol class="tour-steps" role="tablist" aria-label="{T('Tour steps')}">
      <li><button type="button" role="tab" aria-selected="true" data-step="0"><b>1</b><span><strong>{T('Practice first')}</strong><em>{T('Every account starts with $100,000 of paper money.')}</em></span><i class="tour-bar"></i></button></li>
      <li><button type="button" role="tab" aria-selected="false" data-step="1"><b>2</b><span><strong>{T('Find ideas')}</strong><em>{T('Scanners rank the market by volume, move and trend.')}</em></span><i class="tour-bar"></i></button></li>
      <li><button type="button" role="tab" aria-selected="false" data-step="2"><b>3</b><span><strong>{T('Check before you send')}</strong><em>{T('Costs, your limits and your day plan are checked on every order.')}</em></span><i class="tour-bar"></i></button></li>
      <li><button type="button" role="tab" aria-selected="false" data-step="3"><b>4</b><span><strong>{T('Review your day')}</strong><em>{T('A short review, a tilt meter and badges for discipline, never for profit.')}</em></span><i class="tour-bar"></i></button></li>
    </ol>
    <figure class="tour-stage">
      <div class="tour-frame" dir="ltr">
        <div class="tour-scene on" data-scene="0"><div class="ts-card"><span class="ts-k">{T('Paper account')}</span><b class="ts-big">$100,000.00</b><span class="ts-pos">+$0.00 {T('today')}</span><svg viewBox="0 0 300 80" class="ts-spark" aria-hidden="true"><path d="M0 60 L30 55 L60 58 L90 44 L120 48 L150 36 L180 40 L210 28 L240 32 L270 20 L300 24"/></svg><span class="ts-tag">{T('No card needed')}</span></div></div>
        <div class="tour-scene" data-scene="1"><div class="ts-card"><span class="ts-k">{T('Scanner')} · {T('most active')}</span><table class="ts-tab"><tr><td>AAPL</td><td>58M</td><td class="up">+1.2%</td></tr><tr><td>NVDA</td><td>212M</td><td class="up">+2.4%</td></tr><tr><td>MSFT</td><td>21M</td><td class="dn">&minus;0.3%</td></tr><tr><td>AMD</td><td>47M</td><td class="up">+3.1%</td></tr></table><span class="ts-tag">{T('Example values')}</span></div></div>
        <div class="tour-scene" data-scene="2"><div class="ts-card"><span class="ts-k">{T('Order desk')} · {T('paper')}</span><b class="ts-mid">BUY 10 AAPL &middot; {T('limit')} $190.00</b><ul class="ts-checks"><li>{T('Estimated cost')} $1,900.00</li><li>{T('Inside your $5,000 per-ticker limit')}</li><li>{T('Day plan: trade 2 of 4')}</li></ul><span class="ts-btn">{T('Review order')}</span></div></div>
        <div class="tour-scene" data-scene="3"><div class="ts-card"><span class="ts-k">{T('End-of-day review')}</span><div class="ts-meter"><i style="width:22%"></i></div><span class="ts-mu">{T('Tilt: calm')}</span><ul class="ts-checks"><li>{T('Kept my day plan')}</li><li>{T('Used my stop on every trade')}</li></ul><span class="ts-badge">&#9733; {T('Plan kept 5 days in a row')}</span></div></div>
      </div>
      <figcaption><button type="button" class="tour-play" data-tour-play aria-pressed="false">{T('Pause')}</button><span class="tour-cap" aria-live="polite">{T('Illustration with example values on a paper account; not real results.')}</span></figcaption>
    </figure>
  </div>
</div></section>

<section class="platform" id="platform"><div class="wrap">
  <span class="kicker">{T('The platform')}</span>
  <h2 class="sec">{T('Everything a professional desk has. Explained in plain words.')}</h2>
  <p class="sub">{T('Research, trade, automate and invest from one account. Every tool opens with a short guide, and every number says where it comes from.')}</p>
  <div class="bento">{''.join(f'<a class="bt{" big" if n < 2 else " wide" if n > 5 else ""}" href="features.html#{PLATFORM_IDS[n]}"><span class="ic">{ic(i, 20)}</span><span class="bk">{T(k)}</span><b>{T(t)}</b><span class="bd">{T(d)}</span>{bento_art(n)}<span class="go">{T("Learn more")} &rarr;</span></a>' for n, (i, k, t, d, r) in enumerate(PLATFORM))}</div>
  <ul class="proof">{''.join(f'<li><b dir="ltr">{v}</b><span>{T(l)}</span></li>' for v, l in PROOF)}</ul>
</div></section>

<section id="start"><div class="wrap">
  <h2 class="sec center">{T('New to investing? Start here.')}</h2>
  <p class="sub center">{T('Three easy steps. No card, no broker and no risk until you are ready.')}</p>
  <ol class="steps3">
    <li><span class="n">1</span><h3>{T('Create a free account')}</h3><p>{T('Your email or Google. It takes about a minute.')}</p><a class="btn" data-app="#/register" href="app">{T('Create my free account')}</a></li>
    <li><span class="n">2</span><h3>{T('Practice with $100,000 pretend money')}</h3><p>{T('Every account starts with a paper account: real prices, pretend money. Buy a stock, follow a ready-made plan and see what happens.')}</p></li>
    <li><span class="n">3</span><h3>{T('Go live when you feel ready')}</h3><p>{T('Connect your own brokerage account, or open one in the app. Your money stays at your broker, and your risk rules apply to every order.')}</p></li>
  </ol>
  <p class="center tip">{ic('chart', 16)} {T('Not sure what to pick first? Most beginners start with the')} <a href="#sp500">{T('S&amp;P 500 plan')}</a>: {T('one simple investment in 500 large US companies, a little every month.')}</p>
  <div class="basics">
    <h3 class="center">{T('Investing words, in plain language')}</h3>
    <div class="basics-grid">
      <div><b>{T('Stock')}</b><p>{T('A small piece of a company. If the company does well, the piece is usually worth more.')}</p></div>
      <div><b>{T('Index fund')}</b><p>{T('One purchase that owns hundreds of companies at once, for a very small yearly fee.')}</p></div>
      <div><b>{T('Paper trading')}</b><p>{T('Practice with pretend money at real prices. Mistakes cost nothing.')}</p></div>
      <div><b>{T('Market and limit orders')}</b><p>{T('A market order buys right away at the current price; a limit order only at your price or better.')}</p></div>
      <div><b>{T('Diversification')}</b><p>{T('Spreading your money over many investments, so one bad one hurts less.')}</p></div>
      <div><b>{T('Risk')}</b><p>{T('Prices go up and down. Money you need soon is safer in savings than in stocks.')}</p></div>
    </div>
    <p class="center tip">{T('Inside the app, every advanced page opens with a short guide, and a ? next to a word explains it. Ask the AI assistant anything, in plain words.')}</p>
  </div>
  <details class="moregoals"><summary>{T('Already know what you want? Pick a goal')}</summary>
    <div class="intents" data-tabs><div class="ichips" role="tablist" aria-label="{T('What do you want to do?')}">{chips}</div>{panels}</div>
  </details>
</div></section>

<section class="alt" id="different"><div class="wrap">
  <h2 class="sec center">{T('Why Brightolio is different')}</h2>
  <p class="sub center">{T('Test an idea, run it on paper, then automate it on your own brokerage, with honest numbers and risk rules at every step.')}</p>
  <div class="diffs">{diff}</div>
</div></section>

<section id="strategies"><div class="wrap split">
  <div>
    <span class="kicker">{T('Strategy library')}</span>
    <h2 class="sec">{T('Ready-made strategies. Every number in your hands.')}</h2>
    <p class="sub">{T('Seven rule-based rotation strategies, the same published rules for everyone. Every day Brightolio fills in the market numbers and walks the rules step by step to show what they hold today.')}</p>
    <ul class="checks big"><li>{T('<b>By hand:</b> see each step, type your own numbers, place the orders with one click')}</li><li>{T('<b>Automatic on paper:</b> runs by itself at the time you choose; on a real account you approve the orders')}</li><li>{T('<b>Editable:</b> change any rule, threshold or ticker, then backtest it')}</li><li>{T('<b>Honest:</b> backtest and live results side by side')}</li></ul>
    <a class="btn" data-app="#/strategies" href="app">{T('Open the strategy library')} &rarr;</a>
  </div>
  <div class="libgrid2">{lib}</div>
</div></section>

<section class="dark" id="reality"><div class="wrap split">
  <div>
    <span class="kicker light">{T('Built into every strategy')}</span>
    <h2 class="sec">{T('Reality Check: know when a strategy stops working.')}</h2>
    <p class="sub">{T('Most platforms show you a beautiful backtest and stop there. But many strategies with spectacular backtests lose money once they go live. Brightolio compares every strategy&rsquo;s live results with its backtest, every single day.')}</p>
    <ul class="checks big light"><li>{T('A text or email the day a strategy starts to drift')}</li><li>{T('<b>Auto-throttle:</b> 100% while healthy, 50% on Watch, 0% when Drifting')}</li><li>{T('Back to full size automatically when it recovers')}</li></ul>
  </div>
  <div class="rcbox">
    <div class="rcrow"><span class="pill pos">{T('Healthy')}</span><span>{T('Live results match the backtest')}</span><b>100%</b></div>
    <div class="rcrow"><span class="pill warn">{T('Watch')}</span><span>{T('Weaker than expected')}</span><b>50%</b></div>
    <div class="rcrow"><span class="pill neg">{T('Drifting')}</span><span>{T('Far below the backtest')}</span><b>0%</b></div>
    <div class="rcex"><b>{T('Example')}</b>: {T('a strategy with a 922% a year backtest returned &minus;27% in its first three live months. Reality Check would have flagged it and cut it to cash.')}<small>{T('Figures as recorded from the cloud backtest of one of the library strategies.')}</small></div>
  </div>
</div></section>

<section id="how"><div class="wrap">
  <h2 class="sec">{T('How it works')}</h2>
  <p class="sub">{T('Set up your strategy. Send a signal. Orders go to every account you chose, inside your rules.')}</p>
  <div class="how">
    <ol class="howsteps">
      <li><b>{T('Create')}</b><span>{T('Pick a ready-made strategy, or define entries and exits, sizing and risk limits. Use a webhook alert or our JSON templates.')}</span></li>
      <li><b>{T('Connect')}</b><span>{T('Link your brokerage in seconds, or start with the built-in paper account. Choose which accounts each strategy trades.')}</span></li>
      <li><b>{T('Send')}</b><span>{T('Signals fire, orders execute, and fills, P&amp;L and positions update in one place.')}</span></li>
    </ol>
    <div class="term" dir="ltr">
      <div class="bar"><i></i><i></i><i></i><span>{T('Webhook alert')} &rarr; Brightolio</span></div>
<pre><span class="k">POST</span> /hook/&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;
{{
  <span class="s">"ticker"</span>: <span class="v">"NASDAQ:AAPL"</span>,
  <span class="s">"action"</span>: <span class="v">"buy"</span>,
  <span class="s">"quantity"</span>: <span class="v">10</span>
}}</pre>
      <div class="res"><div><i></i>{T('Risk rules passed')} <em>{T('max $5,000 per ticker &middot; 3 of 10 trades today')}</em></div><div><i></i>{T('Paper:')} <b>BUY 10 AAPL</b> {T('filled')}</div><div><i></i>Schwab: <b>BUY 10 AAPL</b> {T('accepted')}</div></div>
      <p class="figcap">{T('Illustration with example values.')}</p>
    </div>
  </div>
</div></section>

<section class="alt" id="sp500"><div class="wrap split">
  <div>
    <span class="kicker">{T('Investment plan')}</span>
    <h2 class="sec">{T('The S&amp;P 500, on autopilot.')}</h2>
    <p class="sub">{T('The 500 largest US companies in one fund. Pick an amount and a day: Brightolio buys it for you every month, in dollars, so every dollar is invested.')}</p>
    <ul class="checks big"><li>{T('VOO, SPLG, IVV or SPY, with their yearly costs shown')}</li><li>{T('A range of outcomes built from real history, crashes included')}</li><li>{T('Free on the paper account; real accounts with Pro')}</li></ul>
    <a class="btn" data-app="#/sp500" href="app">{T('Start my S&amp;P 500 plan')} &rarr;</a>
  </div>
  <form class="calc" id="spcalc">
    <h3>{T('What could it grow to?')}</h3>
    <div class="cgrid"><label>{T('Every month ($)')}<input name="m" type="number" min="0" value="300"></label><label>{T('Years')}<input name="y" type="number" min="1" max="50" value="20"></label></div>
    <div class="cout" dir="ltr"><div><span>{T('You put in')}</span><b data-k="put">$72,000</b></div><div><span>{T('At 6% a year')}</span><b data-k="r6">-</b></div><div><span>{T('At 8% a year')}</span><b data-k="r8">-</b></div><div class="hi"><span>{T('At 10% a year')}</span><b data-k="r10">-</b></div></div>
    <p class="fine">{T('The S&amp;P 500 has averaged roughly 10% a year since 1957 with dividends reinvested, but some years fell more than 35%. Examples, not a promise.')}</p>
  </form>
</div></section>

<section id="assistant"><div class="wrap split">
  <div>
    <span class="kicker">{T('AI assistant')}</span>
    <h2 class="sec">{T('Your account, by text or phone call.')}</h2>
    <p class="sub">{T('One number for everyone. Text or call Brightolio and say what you need in plain words. The AI assistant answers questions and turns requests into orders.')}</p>
    <ul class="checks big"><li>{T('Balances, positions, prices and explanations, any time')}</li><li>{T('Every trade needs your PIN; calls read the order back first')}</li><li>{T('Text PAUSE to stop all automation at once')}</li></ul>
    <p class="phoneline" data-phone hidden>{T('Text or call us:')} <a data-phone-link dir="ltr"></a></p>
  </div>
  <div class="chat" aria-label="{T('Example conversation')}">
    <div class="b me">{T('how much is my account up this week?')}</div>
    <div class="b">{T('Paper: equity $103,240, up $1,180 (+1.2%) since Monday.')}</div>
    <div class="b me">{T('put $200 into the S&amp;P every month')}</div>
    <div class="b">{T('To do that, reply: DCA $200 SPY MONTHLY &lt;your PIN&gt;')}</div>
    <div class="b me">DCA $200 SPY MONTHLY ••••</div>
    <div class="b">{T('Scheduled #12: buy $200 SPY monthly.')}</div>
    <small>{T('Example conversation')}</small>
  </div>
</div></section>

<section class="alt" id="features"><div class="wrap">
  <h2 class="sec">{T('An all-in-one trading automation platform')}</h2>
  <p class="sub">{T('From the first backtest to live orders on every account you own.')}</p>
  <div class="features">{feats}</div>
</div></section>

<section class="dark" id="trust"><div class="wrap">
  <span class="kicker light">{T('Security first')}</span>
  <h2 class="sec">{T('You stay in control.')}</h2>
  <p class="sub">{T('Your money, your broker, your rules. Brightolio does the work, and you can see and stop everything.')}</p>
  <div class="features trust">{trust}</div>
</div></section>

<section id="demo"><div class="wrap">
  <h2 class="sec">{T('Live demo: test a strategy now')}</h2>
  <p class="sub">{T('Pick a ticker and a classic strategy. It runs on the same engine as the app, using market data since 2015.')}</p>
  <div class="demo">
    <form id="demoForm">
      <label>{T('Ticker')}<input name="symbol" value="SPY" maxlength="8" autocomplete="off"></label>
      <label>{T('Strategy')}<select name="preset"><option>SMA cross</option><option>RSI dip in uptrend</option><option>Bollinger revert</option><option>Breakout</option><option>MACD trend</option><option>Momentum 12m</option></select></label>
      <button class="btn" style="margin-top:14px;width:100%">{T('Run backtest')}</button>
      <div class="err" id="demoErr"></div>
      <p class="mu" style="font-size:13px" id="demoSrc"></p>
    </form>
    <div dir="ltr">
      <canvas id="demoChart" aria-label="{T('Equity curve')}"></canvas>
      <div class="stats" id="demoStats"></div>
    </div>
  </div>
</div></section>

<section class="pledge" id="pledge"><div class="wrap">
  <h2 class="sec center">{T('Built to be trusted, not to make you trade more.')}</h2>
  <p class="sub center">{T('Our promise to every member, on every plan.')}</p>
  <div class="pl-grid">{''.join(f'<div class="pl"><span class="ic">{ic(i, 18)}</span><b>{T(t)}</b><p>{T(d)}</p></div>' for i, t, d in PLEDGE)}</div>
</div></section>

<section class="alt" id="pricing"><div class="wrap">
  <h2 class="sec center">{T('Simple pricing. Start free.')}</h2>
  <p class="sub center">{T('Every paid plan starts with a 14-day free trial. One simple monthly price, live trading on every plan, cancel anytime.')}</p>
  {'' if ONE_PLAN else f'''<div class="toggle" id="billing"><button class="on" data-i="m">{T('Monthly')}</button><button data-i="y">{T('Yearly')} <em>{T('2 months free')}</em></button></div>'''}
  <div class="plans{' two' if ONE_PLAN else ''}">{plans}</div>
  <details class="matrix"><summary>{T('Compare all plans')}</summary>
    <div class="mxwrap"><table><thead><tr><th scope="col">{T('Feature')}</th>{heads}</tr></thead><tbody>{matrix}</tbody></table></div>
  </details>
  <div class="credits" hidden>
    <div><span class="kicker">{T('Credits')}</span><h3>{T('Every plan comes with monthly credits.')}</h3>
      <p>{T('Credits pay for the extras that cost us to run: AI messages beyond your daily allowance, text alerts, phone calls, AI summaries of company filings, AI agent training and optimizer runs. Monthly credits refill on the 1st; packs you buy never expire.')}</p></div>
    <ul class="cpacks" dir="ltr"><li hidden data-pack="c500"><b>500</b><span>{T('credits')}</span><em>—</em></li><li hidden class="hi" data-pack="c3000"><b>3,000</b><span>{T('credits')}</span><em>—</em></li><li hidden data-pack="c12000"><b>12,000</b><span>{T('credits')}</span><em>—</em></li></ul>
  </div>
  <div class="honest" id="cancel">
    <p><b>{T('Brightolio is software, not a broker.')}</b> {T('Your money and your trades stay at your own brokerage (or in the practice account); Brightolio never holds your cash.')}</p>
    <p><b>{T('Cancel anytime, without a call or a fee:')}</b> {T('in the app, Plans &amp; billing &rarr; Manage billing &rarr; Cancel plan. You keep the plan until the end of the period you paid for, and it does not renew.')}</p>
    <p><b>{T('A small account?')}</b> {T('Starter and Pro cover what most small accounts need. A subscription is a cost against your returns, so weigh its yearly price against the size of your account.')}</p>
  </div>
  <p class="fine">{T('Secure checkout by Stripe. Cancel anytime. Trading involves risk; see the')} <a href="risk.html">{T('Risk Disclosure')}</a>.</p>
</div></section>

{ldjson}
<section id="faq"><div class="wrap faq" style="max-width:860px">
  <h2 class="sec center">{T('Popular questions')}</h2>
  <div data-tabs>
    <div class="toggle" role="tablist" aria-label="{T('Question topics')}">{tab('fa', T('Automation'), True)}{tab('fb', T('Account &amp; pricing'), False)}</div>
    {panel('fa', 'qs', faq(FAQ_AUTO), True)}{panel('fb', 'qs', faq(FAQ_ACCOUNT), False)}
  </div>
</div></section>

<section><div class="wrap"><div class="band final">
  <div><h2>{T('You&rsquo;re 3 minutes away from your first trade.')}</h2>
    <ul class="ticks"><li>{T('Free version')}</li><li>{T('Set up in 3 minutes')}</li><li>{T('Paper account for testing')}</li></ul></div>
  <div class="startbox">
    {gbtn('Sign up with Google', 'wide')}{ghbtn('Sign up with GitHub', 'wide')}
    <div class="or" data-oauth hidden><span>{T('or')}</span></div>
    <a class="btn light wide" href="https://app.brightolio.com/download/android" rel="noopener" style="margin-top:10px">{ic('phone', 18)} {T('Download the Android app')}</a>
    <form id="startForm"><input type="email" name="email" placeholder="{T('Email address')}" autocomplete="email" aria-label="{T('Email address')}" required dir="ltr"><button class="btn light">{T('Start free')}</button></form>
    <p class="fine riskline">{T('Investing involves risk, including possible loss of principal.')} <a href="risk.html">{T('Risk Disclosure')}</a>.</p>
  </div>
</div></div></section>
<div class="stickycta"><a class="btn lg" data-app="#/register" href="app">{T('Start free')}</a></div>
'''
    title = T('Brightolio: trade and invest from one place')
    desc = T('A professional trading desk and a long-term investing plan on your own brokerage account: stocks, ETFs, options, futures, funds, bonds and savings, with automation and Reality Check. In English and Yiddish.')
    banner = T('<b>Trade today. Build wealth for decades.</b> One platform for both, on your own brokerage account.')
    return layout(title, desc, body, lang, home, banner).replace(f'href="{home}#', 'href="#')
