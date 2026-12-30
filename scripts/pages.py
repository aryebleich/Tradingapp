# Generates the static marketing pages in public/ from one shared layout.
# Run: python3 scripts/pages.py   (output is committed; the server just serves files)
import os, sys, html
sys.path.insert(0, os.path.dirname(__file__))
OUT = os.path.join(os.path.dirname(__file__), '..', 'public')
UPDATED = 'December 23, 2026'

from home import layout, index, PLATFORM, PLATFORM_IDS
from home_en import index_en

def doc(title, desc, content, dated=True):
    return layout(f'{title} | Brightolio', desc, f'<article class="doc"><h1>{title}</h1>' + (f'<p class="mu">Last updated {UPDATED}</p>' if dated else '') + f'{content}</article>')

TERMS = '''
<p>These Terms of Service ("Terms") govern your use of the Brightolio website, apps, SMS and voice services (together, the "Service"). By creating an account you agree to these Terms.</p>
<h2>1. What Brightolio is</h2>
<p>Brightolio is software for researching, testing and automating trading strategies. We are not a broker-dealer, bank or custodian, and we do not hold customer securities. Live trading happens in your own brokerage account with the brokerage you choose (such as Alpaca Securities LLC, Charles Schwab, tastytrade, Tradier or TradeStation) under your separate agreement with that broker.</p>
<h2>2. No investment advice</h2>
<p>Content, backtests, projections, templates and AI-generated rules are for information and education. They are not a recommendation to buy or sell any security. You decide which strategies to run and are responsible for every order placed from your account, including orders placed by bots, schedules, SMS or voice commands you set up.</p>
<h2>3. Eligibility and accounts</h2>
<p>You must be at least 18 years old and able to form a binding contract. Keep your password, PIN and two-factor device secure. You are responsible for activity under your account. Tell us immediately about any unauthorized use.</p>
<h2>4. Plans, fees and payments</h2>
<ul>
<li>Paid plans are billed monthly in advance through Stripe and renew automatically until cancelled.</li>
<li>Performance fees are calculated monthly at your plan's rate on account value above a high-water mark, adjusted for deposits and withdrawals. No performance fee is charged while an account is below its high-water mark.</li>
<li>Card deposits are accepted from debit cards only and are subject to verification and processing times before they are available in your brokerage account.</li>
<li>Fees are non-refundable except where required by law.</li>
</ul>
<h2>5. Acceptable use</h2>
<p>Do not misuse the Service: no unlawful activity, market manipulation, attempts to access other accounts, scraping, reverse engineering, or overloading our systems. We may suspend accounts that violate these Terms.</p>
<h2>6. Third-party services</h2>
<p>The Service connects to Alpaca, QuantConnect, Twilio, Telnyx, Vonage, Stripe and other providers. Their terms govern your use of their services, and we are not responsible for their availability or actions.</p>
<h2>7. Data and availability</h2>
<p>Market data may be delayed, incomplete or inaccurate. Automated features run on a best-effort basis and may be delayed or fail to run, for example during outages or market closures. Do not rely on the Service as your only way to manage positions.</p>
<h2>8. Disclaimers</h2>
<p>The Service is provided "as is" without warranties of any kind. Past performance and hypothetical results do not guarantee future results.</p>
<h2>9. Limitation of liability</h2>
<p>To the maximum extent permitted by law, Brightolio is not liable for trading losses, lost profits, or indirect or consequential damages. Our total liability for any claim is limited to the fees you paid us in the three months before the claim.</p>
<h2>10. Termination</h2>
<p>You may close your account at any time from Settings. We may suspend or end access for violations or legal reasons. Sections that by their nature should survive termination will survive.</p>
<h2>11. Changes</h2>
<p>We may update these Terms. Material changes will be announced by email or in the app before they take effect.</p>
<h2>12. Text messages (SMS)</h2>
<p>Brightolio texts are for members. When you add and verify your mobile number in Settings → Phone, you agree to get texts from Brightolio: sign-in and verification codes, the price alerts you set, and replies to the commands you text us (prices, charts, news, your watchlist, balances and practice orders). If you also choose text reminders while you open a brokerage account, we text you account-setup reminders, such as the step where you stopped. Texting our number is also how you ask for a reply. We do not send marketing texts. Message frequency varies with how you use the Service. Message and data rates may apply. Reply HELP for help or STOP to stop texts at any time; reply START to turn them back on. Carriers are not liable for delayed or undelivered messages. Consent to texts is not a condition of any purchase. Texts are information only, not investment advice.</p>
<h2>13. Contact</h2>
<p>Questions? Use the <a href="contact.html">contact page</a>.</p>
'''
PRIVACY = '''
<p>This policy explains what personal information Brightolio collects, why, and the choices you have.</p>
<div class="callout"><b>At a glance:</b> we do not sell your personal information; we use no advertising or tracking cookies; your Social Security number and bank numbers go straight to the broker and are not stored by us; you can download or delete everything from Settings at any time.</div>
<h2>What we collect</h2>
<ul>
<li><b>Account data:</b> email address, a hashed password, optional phone number, a hashed PIN, two-factor settings, and tax-rate preferences. If you sign in with Google, Google shares your email address and an account identifier with us; we do not receive your Google password.</li>
<li><b>Webhooks:</b> the alerts you send to your webhook URLs and the resulting orders, kept in your signal log.</li>
<li><b>Brokerage application data:</b> when you open a brokerage account we collect your legal name, date of birth, Social Security number, citizenship, address, phone, employment and regulatory disclosures. This is sent directly to Alpaca Securities LLC for identity verification (KYC) and account opening. Brightolio does not store your Social Security number; we keep only your Alpaca account ID, account number and status.</li>
<li><b>Bank details:</b> bank routing and account numbers you link for transfers are sent to Alpaca; we do not store them.</li>
<li><b>Trading data:</b> strategies, paper and synced live orders, positions, scheduled trades, alerts and the ledger of fees and deposits.</li>
<li><b>Connected services:</b> brokerage and QuantConnect keys and access tokens, encrypted with AES-256-GCM.</li>
<li><b>Messages to the assistant:</b> texts and spoken requests you send to our phone number, used to answer you and kept in your security log.</li>
<li><b>Security data:</b> IP address, browser type and a log of sign-ins and sensitive actions.</li>
<li><b>Payments:</b> handled by Stripe. We never see or store full card numbers.</li>
</ul>
<h2>How we use it</h2>
<p>To provide the Service, open and maintain your brokerage account with the broker you choose, secure your account, process payments and fees, send messages you request (such as SMS replies, alerts and password resets), comply with law, and improve the product. We do not sell personal information.</p>
<h2>Who we share it with</h2>
<p>Service providers that run parts of the Service on our behalf: hosting and database (Oracle Cloud), brokerages you choose to connect (Alpaca, Charles Schwab, tastytrade, Tradier, TradeStation), research (QuantConnect), messaging (Twilio, Telnyx, Vonage, Resend), payments (Stripe, Helcim), sign-in (Google, if you use it) and AI (Anthropic: for the strategy builder, and for messages you send to the text and phone assistant). We may disclose information when required by law.</p>
<h2>AI and your data</h2>
<p>When you use AI features, the text needed for that request is sent to the AI provider set up for the Service. Email addresses, phone numbers, Social Security and account numbers, and access keys are removed before anything is sent, and account balances are shared only with providers the site owner allows. If you do not want AI to see a request, do not use the AI features for it; everything else works without them.</p>
<h2>Cookies</h2>
<p>We use one essential, HttpOnly session cookie to keep you signed in. We do not use advertising or tracking cookies.</p>
<h2>Retention</h2>
<p>We keep your data while your account is open. When you delete your account we delete your data from our systems, except where we must keep records by law.</p>
<h2>Your choices</h2>
<p>From Settings you can download all your data (export) or permanently delete your account. You can also disconnect integrations and stop SMS at any time by replying STOP.</p>
<p>Text messages: we share your mobile number only with the messaging providers that deliver your texts. We do not sell or share your mobile number, or your consent to receive texts, with third parties or affiliates for their marketing.</p>
<h2>Security</h2>
<p>Passwords and PINs are hashed with scrypt, API keys are encrypted, connections use HTTPS, and two-factor authentication is available. No system is perfectly secure, so please use a unique password and enable two-factor authentication.</p>
<h2>Children</h2>
<p>The Service is not for anyone under 18.</p>
<h2>Contact</h2>
<p>Privacy questions or requests: use the <a href="contact.html">contact page</a>.</p>
'''
RISK = '''
<div class="callout">Please read this before trading.</div>
<h2>Trading involves risk</h2>
<p>Investing in stocks and ETFs involves risk, including the possible loss of your entire investment. Automated and frequent trading can magnify losses and increase costs and taxes.</p>
<h2>Hypothetical results</h2>
<p>Backtests and projections are hypothetical. They are calculated with the benefit of hindsight, do not reflect actual trading, and may not account for slippage, liquidity, fees, taxes or market impact. Projected annual returns are statistical ranges built by resampling past returns. They are not forecasts or promises. Actual results will differ, possibly by a lot.</p>
<h2>Automation risk</h2>
<p>Bots, scheduled trades, SMS and voice commands can fail, run late, run more than once, or act on bad data. Speech recognition can mishear a command. Always monitor your account and keep the ability to act directly with your broker.</p>
<h2>AI-generated strategies</h2>
<p>The AI builder turns descriptions into rules automatically and can misunderstand you. Always review and backtest rules before using them.</p>
<h2>No one can guarantee returns, including AI</h2>
<p>No person, tool, bot or AI can promise profits or "guaranteed" returns. Brightolio's AI assistant, forecasts, agents and strategy builder can be wrong, and past results do not predict future results. The SEC, FINRA and state securities regulators (NASAA) have warned investors together about <a href="https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-alerts/artificial-intelligence-fraud" rel="noopener">AI and investment fraud</a>, and FINRA explains the warning signs in <a href="https://www.finra.org/investors/insights/artificial-intelligence-and-investment-fraud" rel="noopener">Artificial Intelligence (AI) and Investment Fraud</a>. Promises of high returns with little or no risk, or claims that AI can guarantee results, are classic signs of fraud, here or anywhere else. You can report possible fraud to the SEC at <a href="https://www.sec.gov/tcr" rel="noopener">sec.gov/tcr</a>.</p>
<h2>Check who you are dealing with</h2>
<p>Before you send money anywhere, check that the firm is registered: brokers on <a href="https://brokercheck.finra.org/" rel="noopener">FINRA BrokerCheck</a>, investment advisers on the <a href="https://adviserinfo.sec.gov/" rel="noopener">SEC's Investment Adviser Public Disclosure</a> site, and futures firms on <a href="https://www.nfa.futures.org/basicnet/" rel="noopener">NFA BASIC</a>. Unregistered investment platforms are a common source of fraud. Brightolio is software: it is not a broker-dealer, and your money and securities are held by the broker you choose. Learn more at <a href="https://www.investor.gov/" rel="noopener">Investor.gov</a>.</p>
<h2>Price data</h2>
<p>Prices are labeled real-time, delayed (up to about 15 minutes late) or previous close. Free real-time stock data may come from a single exchange (IEX) and can differ from the price you get. Your broker's confirmation is the price that counts.</p>
<h2>Crypto and tokenized securities</h2>
<p>Crypto is not covered by SIPC and can lose most of its value quickly. Tokenized securities (shares or funds recorded on a blockchain) are still securities. They carry the risks of the underlying asset plus the risks of the issuer, the custodian holding the real shares, the blockchain and the platform; many are not offered to US residents, and a token may trade above or below the value of what it represents.</p>
<h2>Leveraged and inverse funds</h2>
<p>Leveraged and inverse ETFs reset every day. Held for more than a day they can lose money even when the index moves the way you expected, and they can fall very fast.</p>
<h2>Estimates and scenarios</h2>
<p>Portfolio risk numbers, "what if the market fell" scenarios, stress tests and practice (paper) results are estimates from past prices. Real losses can be larger, and paper trading does not include the emotions, slippage or partial fills of real trading.</p>
<h2>Brokerage</h2>
<p>Brokerage services are provided by the broker you choose (for example Alpaca, Charles Schwab, tastytrade, Tradier or TradeStation), each a FINRA member broker-dealer with SIPC coverage. Brightolio is not a broker-dealer and is not affiliated with any of these brokers, QuantConnect, Twilio or Stripe. SIPC protection does not cover market losses.</p>
<h2>Margin and short selling</h2>
<p>Brightolio strategies are long-only by default. If your brokerage account has margin enabled, losses can exceed your deposits.</p>
<h2>No advice</h2>
<p>Nothing in the Service is investment, legal or tax advice. Tax estimates are approximate. Your broker's Form 1099-B is the official record. Consult qualified professionals.</p>
'''
# Who runs Brightolio, the company and the address come from Admin → SEO; the server fills them in, or leaves them out.
ABOUT = '''
<p class="lead">Brightolio is software for people who invest and trade on their own brokerage account, and for people who want to learn with practice money first.</p>
<div data-about="who" hidden></div>
<h2>What we make</h2>
<p>One place to research companies and funds, test a strategy on past prices, place trades and set limits. It works in a browser and as an Android app. Everyone starts with a $100,000 paper account.</p>
<h2>What we don't do</h2>
<ul>
<li>We are not a broker, a bank or an investment adviser. Your money and your shares stay at the broker you choose.</li>
<li>We don't promise returns. Tests on past prices are hypothetical, and we show the losses next to the gains.</li>
<li>We don't sell your personal information.</li>
</ul>
<h2>How we earn money</h2>
<p>The free plan is free for as long as you want it. We charge a monthly price for Pro, shown on the <a href="index.html#pricing">pricing section</a>, and you can cancel it in the app.</p>
<h2>Talk to us</h2>
<p>Write to <a data-about="email" href="mailto:info@brightolio.com">info@brightolio.com</a> or use the <a href="contact.html">contact form</a>. We usually reply within one business day.</p>
<p>More to read: <a href="security.html">security</a>, <a href="risk.html">risk disclosure</a> and <a href="terms.html">terms</a>.</p>
'''

CONTACT = '''
<p>We usually reply within one business day.</p>
<p>Email <a data-about="email" href="mailto:info@brightolio.com">info@brightolio.com</a>, or send the form below.</p>
<div data-about="who" hidden></div>
<form id="contactForm" style="max-width:560px">
  <label>Your name<input name="name" autocomplete="name"></label>
  <label>Email<input name="email" type="email" required autocomplete="email"></label>
  <label>Subject<select name="subject"><option>General question</option><option>Account or billing</option><option>Technical support</option><option>Security report</option><option>Privacy request</option></select></label>
  <label>Message<textarea name="body" required></textarea></label>
  <button class="btn" style="margin-top:14px">Send message</button>
  <p class="mu">To help us find a problem, your message also tells us the type of device and the page you came from.</p>
  <div class="err" id="contactErr"></div>
</form>
<p class="mu" style="margin-top:30px">Urgent account security issue? Sign in and use Settings &gt; Active sessions to sign out other devices, change your password, and text <b>PAUSE &lt;PIN&gt;</b> to stop all automation.</p>
'''
NOTFOUND = '''<!doctype html><html lang="en" class="lv2"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Page not found | Brightolio</title>
<link rel="stylesheet" href="/layout.css"><script type="module" src="/layout.js"></script>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:#0b1324;color:#e7ecf5;text-align:center;padding:16px}a{color:#8fb2ff}h1{font-size:64px;margin:0}</style></head>
<body><div><h1>404</h1><p>We could not find that page.</p><p><a href="/">Go to the home page</a></p></div></body></html>
'''

STATUS = '''
<p>Is Brightolio working right now? This page checks the website, the database, the trading connection, bots and messages every 5 minutes, and shows any problem we are working on.</p>
<div id="trustStatus" data-trust="status"><p class="mu">Loading the latest checks…</p></div>
<script type="module" src="trust-page.js"></script>
'''
SECURITY = '''
<p>Your money stays at your own broker and bank. Brightolio is software: it cannot withdraw money, and every protection below is on by default or one tap away.</p>
<h2>Independent audit (SOC 2)</h2>
<div id="trustSoc2" data-trust="soc2"><p class="mu">Loading…</p></div>
<h2>How your account is protected</h2>
<ul>
<li><b>Passwords</b> are stored only as a scrypt hash; nobody at Brightolio can read them.</li>
<li><b>Two-step sign-in</b> with an authenticator app, or a <b>passkey</b> (Face ID, fingerprint or a security key) instead of a password.</li>
<li><b>Broker keys and bank links</b> are encrypted with AES-256-GCM before they are saved.</li>
<li><b>Bank and card links are read-only</b> (through Plaid): we see balances and transactions, never your bank password, and cannot move money. Crypto wallets are added by public address only: never keys or seed words.</li>
<li><b>Account lock</b> stops all orders and withdrawals at once; text <b>PAUSE</b> with your PIN to stop every bot from your phone.</li>
<li><b>Active sessions</b>: see every signed-in device and sign the others out.</li>
<li><b>Tamper-evident audit log</b>: every order and sign-in is recorded in a hash-chained log, so a changed entry shows.</li>
<li><b>Nothing big happens silently</b>: large orders ask you to confirm first, and trades from rules across accounts wait for your approval.</li>
</ul>
<h2>How the service is run</h2>
<ul>
<li>All traffic is encrypted (HTTPS only), with protection against cross-site request forgery and rate limits on sign-in.</li>
<li>Every change to the code is tested automatically before it goes live, with automatic dependency updates and a weekly security scan.</li>
<li>Order handling keeps working through broker outages: orders wait in a queue and are retried safely, without placing them twice.</li>
</ul>
<div id="trustPen" data-trust="pentest"></div>
<h2>Found a security problem?</h2>
<p>Please tell us first and give us time to fix it: use the <a href="contact.html">contact page</a> and pick "Security report"<span data-trust="contact"></span>. We do not take action against good-faith research.</p>
<script type="module" src="trust-page.js"></script>
'''
INSURANCE = '''
<p>Brightolio never holds your money or your investments. They stay in accounts in your own name, at firms with their own protection.</p>
<h2>Your brokerage account</h2>
<p>Stocks and cash are held by your broker, for example Alpaca Securities LLC, a member of FINRA and <a href="https://www.sipc.org" rel="noopener">SIPC</a>. If a SIPC-member brokerage fails, SIPC protects the securities and cash in your account up to $500,000, of which up to $250,000 can be cash.</p>
<p class="mu">SIPC does not protect against investment losses when prices fall, and it does not cover crypto. Ask your broker whether it carries extra ("excess SIPC") coverage.</p>
<h2>Your bank accounts</h2>
<p>Banks you link stay at your bank. Deposits at an FDIC-insured bank are insured up to $250,000 per depositor, per bank, for each account ownership category. Linking a bank to Brightolio is read-only and does not change that.</p>
<h2>Crypto</h2>
<p>Crypto is not covered by SIPC or FDIC. Wallets you add to Brightolio are watched by public address only; Brightolio never holds crypto or keys.</p>
<h2>Brightolio's own insurance</h2>
<div id="trustIns" data-trust="insurance"><p class="mu">Loading…</p></div>
<p class="mu" style="margin-top:24px">This page explains general protections and is not legal advice. See the official <a href="https://www.sipc.org/for-investors/what-sipc-protects" rel="noopener">SIPC</a> and <a href="https://www.fdic.gov/resources/deposit-insurance" rel="noopener">FDIC</a> pages for the full rules.</p>
<script type="module" src="trust-page.js"></script>
'''

# WEB-02: one short section per homepage platform tile (PLATFORM, same order): what it does, a
# screenshot where there is one, the risk line, and a way to try it on the paper account.
SHOTS = {'scanners': ('shot-scanner.webp', 'The scanner listing leveraged ETFs by volume, with the risk note'),
         'order-desk': ('shot-trade.webp', 'The order desk: a limit order for 10 AAPL shares on the paper account')}
DETAILS = {
 'scanners': (['One-tap scans: unusual volume, 52-week highs, range breakouts, momentum and penny stocks.',
               'New leaders, growth at a reasonable price, dividends and a momentum ranking, each with the reason a stock matched.',
               'Every leveraged ETF the app knows, sorted by volume, with its volume against the usual for the time of day and an alert at 3&times; normal.',
               'Saved scanners run around the clock (stocks in market hours, crypto any time) and alert you, or place the order you set.'],
              'A scan finds candidates; it never says what to buy. Leveraged and inverse ETFs are high risk: they reset daily and can lose value fast, so they are never a safe holding.'),
 'order-desk': (['Where each price comes from and how fresh it is, before you click.',
                 'Market, limit, stop and stop-limit orders, each explained with a small picture of where it fills.',
                 'Shares or dollars, quick 25%, 50% and 75% sizes, and how long the order stays open.',
                 'A receipt on your phone and in your inbox for every real-money order, saying who sent it.'],
                'New accounts start on the $100,000 paper account. Real money needs your own connected broker and your confirmation.'),
 'options': (['Option chains with the Greeks, and orders with several legs, such as spreads.',
              'Option income bots you can test on paper first.',
              'Futures on the paper account, to practise before risking money.'],
             'Options and futures can lose money quickly; a bought option can lose its whole price. Practise on paper first.'),
 'ai': (['Ask in plain words about your positions, a price, a chart or a company filing.',
         'Answers say how sure they are and what they were based on.',
         'The assistant explains and prepares; every order still needs your approval.'],
        'AI answers can be wrong and are not investment advice.'),
 'reality-check': (['Each running strategy is compared with its own backtest every day.',
                    'A strategy that drifts too far is flagged and its size is cut back automatically.',
                    'Rebalancing plans are checked for drift weekly between their scheduled dates.'],
                   'Backtests are hypothetical: they show what a set of rules would have done, never what it will do.'),
 'funds': (['What a fund holds, from its latest report to the SEC: top holdings, kinds and countries.',
            'How much two funds overlap before you buy both.',
            'A Portfolio X-ray: the companies under every fund you own, by sector, kind and country.'],
           'Holdings come from public filings and can be a few months old.'),
 'guardrails': (['Limits per ticker and per order, and a daily loss stop that pauses trading.',
                 'A kill switch and a one-tap account lock.',
                 'An inbox that keeps every alert and receipt, even with notifications off.'],
                'Guardrails reduce mistakes; they cannot remove market risk.'),
 'brokers': (['Connect the broker you already use, or open a commission-free account.',
              'Brightolio sends the orders; your cash and shares stay at your broker.',
              'Live trading stays off until you turn it on; the paper account is always there.'],
             'Brightolio is software: it sends your orders to your broker and gives no personal investment advice. Your broker holds and protects your account.'),
 'leveraged-etfs': (['Leveraged ETF trio: each trading day three leveraged ETFs are picked by the day\'s dollar volume, the move so far and the trend (above VWAP, one fund per index), bought at 9:35 AM and sold at 3:30 PM New York time.',
                     'A trailing stop (7%, or 5% or 10%) that Brightolio checks every minute. A stop sells that fund, takes it out for the day and buys a different one; at 3:30 PM every stop is cancelled first, then the positions are closed.',
                     'The leveraged ETF opening breakout: one 3&times; index fund a day from the pre-market gap and early volume, with an opening-range stop.',
                     'Run it by hand any time, see the picks before they are bought, and keep every day\'s log. Real money only after 20 paper days and your password.'],
                    'Leveraged and inverse ETFs are high risk: they reset daily, move two or three times the index and can lose value fast. They are never a safe holding. A stop checked once a minute can sell below its price when the market gaps. Past paper results do not predict future results.'),
 'margin': (['The margin center: your equity, the loan, buying power with and without margin, and the price at which each position would get a margin call.',
             'The rules in plain words: $2,000 to open margin, 50% initial (Reg T), 25% maintenance plus the broker\'s house rule, interest charged daily. The pattern-day-trader rule ended on June 4, 2026; brokers now use intraday margin.',
             'Switch margin on for the paper account to buy up to 2&times; your equity, and sell short with no minimum, before trying it with real money.',
             'The short desk: a short plan with the borrow status and cost, the Reg T margin it needs and the price that would trigger a margin call. On a brokerage account, margin is on only once your broker approves it.'],
            'Margin multiplies gains and losses. You can lose more than you deposit, the broker can sell your positions without asking when equity falls below maintenance, and borrowed money costs interest. Short losses have no limit.'),
}
def feature_section(n):
    icon, kicker, title, desc, route = PLATFORM[n]; fid = PLATFORM_IDS[n]
    pts, risk = DETAILS[fid]
    shot = SHOTS.get(fid)
    img = f'<figure class="feat-shot"><img src="{shot[0]}" width="1600" height="1000" alt="{shot[1]}" loading="lazy" decoding="async"><figcaption>Illustrative paper-trading account</figcaption></figure>' if shot else ''
    return (f'<section class="feat" id="{fid}"><span class="kicker">{kicker}</span><h2>{title}</h2><p class="lead">{desc}</p>'
            f'<ul>{"".join(f"<li>{p}</li>" for p in pts)}</ul>{img}<p class="mu feat-risk">{risk}</p>'
            f'<p><a class="btn" data-app="{route}" href="app">Try it on the paper account &rarr;</a></p></section>')
FEATURES = ('<p class="lead">Ten parts of one platform. Every one of them works on the free $100,000 paper account, so you can try it before any real money is involved.</p>'
  + '<nav class="feat-nav" aria-label="On this page">' + ''.join(f'<a href="#{PLATFORM_IDS[n]}">{PLATFORM[n][1]}</a>' for n in range(len(PLATFORM))) + '</nav>'
  + ''.join(feature_section(n) for n in range(len(PLATFORM)))
  + '<p class="mu" style="margin-top:32px">Before trading with real money, read the <a href="risk.html">risk disclosure</a>.</p>')

files = {
 'index.html': index_en(),
 'yi.html': index('yi').replace('&rarr;', '&larr;'),
 'terms.html': doc('Terms of Service', 'The terms that govern your use of Brightolio.', TERMS),
 'privacy.html': doc('Privacy Policy', 'What Brightolio collects, why, and your choices.', PRIVACY),
 'risk.html': doc('Risk Disclosure', 'Important information about trading risk, backtests and automation.', RISK),
 'contact.html': doc('Contact & support', 'Get in touch with Brightolio support.', CONTACT),
 'about.html': doc('About Brightolio', 'What Brightolio is, how it earns money, and how to reach us.', ABOUT, dated=False),
 'status.html': doc('System status', 'Live status of the Brightolio website, trading connection, bots and messages.', STATUS, dated=False),
 'security.html': doc('Security', 'How Brightolio protects your account and data, and its audit status.', SECURITY),
 'features.html': doc('The platform', 'What Brightolio does: scanners, the order desk, options, the AI assistant, Reality Check, fund research, guardrails, your broker, leveraged ETF strategies and margin trading.', FEATURES, dated=False),
 'insurance.html': doc('Insurance and protection', 'How your money and investments are protected: SIPC, FDIC and more.', INSURANCE),
 '404.html': NOTFOUND,
}
# The site's own address is the original of every page. The copy of these files on GitHub Pages
# points search engines there, so the two addresses never compete; the app's server replaces this
# tag with its own (from PUBLIC_URL) when it serves the pages.
SITE = 'https://app.brightolio.com'
PATHS = {'index.html': '/', 'yi.html': '/yi'}
def canonical(name, text):
    if name == '404.html': return text
    url = SITE + PATHS.get(name, '/' + name[:-5])
    return text.replace('<meta name="description"', f'<link rel="canonical" href="{url}">\n<meta property="og:url" content="{url}">\n<meta name="description"', 1)
for name, text in files.items():
    with open(os.path.join(OUT, name), 'w') as f: f.write(canonical(name, text))
print('wrote', ', '.join(files))
