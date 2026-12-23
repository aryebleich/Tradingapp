# Brightolio Assist: the two-factor plan and the ten helpers (ASSIST-03)

Assist guides; the member acts. It never moves money, signs, confirms, or handles a password or code. Everything below sits behind the account-opening assistant switch (Admin → Brokerage accounts), which starts off.

## Two-factor (2FA) in the guided browser

| Moment | Assist does | Only the member does |
| --- | --- | --- |
| Before | Explains authenticator apps and why they beat text messages | Installs one |
| Turning it on | Shows the way: Profile, Security, Two-Factor Authentication, Activate | Scans the code, types the 6 digits |
| Recovery code | Says what it is for and where not to keep it | Saves it |
| Signing in later | Sees that a code is asked for and stops | Types the code |
| Phone lost | Explains the recovery code and the support route, and writes the letter | Sends it, proves who they are |

Rules, in code and in tests:
- The website has no field for a code, a setup key or a recovery code.
- In the app, the page script answers `pause: true` on a page that asks for a code. Until that page is gone it types nothing, whatever the app asks (`why: 'code-page'`).
- The app must not read the notification or text that holds the code, offer to fill it, or take a screenshot of the setup page.
- Nobody at Brightolio asks for a code. The guide says so.

Phases: (1) the guide on the website, done. (2) The pause in the page script, done. (3) The app screen shows "Your turn: enter your code" while `pause` is true (ASSIST-02, Android). (4) Passkeys at the broker, once Alpaca offers them.

## The ten helpers

| # | Helper | What it does | Where |
| --- | --- | --- | --- |
| 1 | Guided bank linking | Explains each Plaid screen; the member types the bank login at the bank | `#/assist?g=bank` |
| 2 | Recurring deposit coach | Reminder on payday; one press copies the amount and opens the deposit page | `#/assist?g=deposit` |
| 3 | Tax document finder | Where the forms are, what each means, a yearly reminder, a banner from Jan 20 to Apr 15 | `#/assist?g=tax` |
| 4 | Statement explainer | A month from the linked account, or pasted statement text read on the device | `#/assist?g=statement` |
| 5 | Broker switcher | ACATS transfer, step by step | `#/assist?g=transfer` |
| 6 | Setting helper | Options and crypto: what they mean, the risks, where to apply | `#/assist?g=options`, `?g=crypto` |
| 7 | Support helper | Writes the letter on the device; the member sends it | `#/assist?g=support` |
| 8 | Multi-broker assist | Schwab and TradeStation | `#/assist?g=schwab`, `?g=tradestation` |
| 9 | Text-message start | OPEN replies with one link into the assistant (needs the OPEN switch too) | src/alpaca/signup.js |
| 10 | Drop-off rescue | One message the next day, back to the exact step | src/alpaca/assist-care.js |

**Texts** need all four: the "Assist may text" switch (off at first), a verified phone, the member's own tick, and no STOP. Otherwise the message goes to the inbox and push. Payday and tax reminders also go by email, since the member asked for them. All are sent between 9:00 and 20:00 New York time.

**Kept on the server:** the reminder (amount, payday), the steps done and when, and the texting tick. **Never sent:** statement text, the support letter, answers for Alpaca's form.

## Not confirmed from public pages

- Alpaca, Schwab and TradeStation don't publish every button name. The guides say what to look for and tell the member to follow the broker's page if it differs.
- Alpaca lists an email address for support; we found no web form that can be opened with the text filled in.
- Alpaca's list of states for crypto and its current refund of transfer fees: the guides send the member to check.

## Sources

- Two-factor: https://alpaca.markets/learn/guide-to-multi-factor-authentication-mfa-account-security-for-alpaca-builders
- Deposits: https://alpaca.markets/learn/deposits-transfers/ and https://plaid.com/docs/auth/partnerships/alpaca/
- Transfers: https://alpaca.markets/support/how-does-portfolio-transfer-acats-work
- Tax: https://alpaca.markets/support/tax-documents
- Options and crypto: https://docs.alpaca.markets/us/docs/options-trading-overview and https://docs.alpaca.markets/us/docs/crypto-trading-1
- Options booklet: https://www.theocc.com/Company-Information/Documents-and-Archives/Options-Disclosure-Document
- Schwab: https://www.schwab.com/open-an-account · TradeStation: https://www.tradestation.com
