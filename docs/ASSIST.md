# Brightolio Assist (ASSIST-01)

Assist walks a member through Alpaca's own pages. The member always presses the final buttons and types everything private.

## Where it runs

| | Website | Android app |
| --- | --- | --- |
| Alpaca's page | A window beside Brightolio (a new tab on a phone) | A browser screen inside the app |
| Answers | Copy buttons | Typed into Alpaca's fields after one tap to allow |
| Step | The member picks it | Recognised from the page |
| Files | public/assist.js, public/assist-core.js | public/assist-page.js, bundled in the APK |

A website can't type into another company's page; browsers forbid it. That is why typing is in the app only.

## Switches (Admin → Brokerage accounts, both off by default)

- **Account-opening assistant** opens Assist to members.
- **Assist may type** lets the app type. Turn it on only with Alpaca's written OK for a helper that types on its sign-up and deposit pages. `GET /api/open-assistant` returns it as `fill`.

## Contract for the Android app

1. Add `BrightolioAssist/1` to the web view's user agent once the screen exists. The website shows "Allow and open Alpaca" only with it, and only when `fill` is true.
2. That tap sets `window.brightolioAssist = { v: 1, go, values }` on Brightolio's page and opens `brightolio-assist://open?go=signup|deposit|connect`. Accept that address only from the app's own Brightolio web view, not from other apps. Read the object once with `evaluateJavascript`, delete it, and keep the values in memory only, until the screen closes.
3. Open the matching address in a second web view with its own screen: `/signup` or `/brokerage/funding/deposit/ach` on `https://app.alpaca.markets`. **Connect** and Google sign-in open in the phone's browser tab as today, never in this web view.
4. After each page load or change, call `(script)({op:'look'})`. When the member taps "Fill in", call `(script)({op:'fill', values})`. `script` is public/assist-page.js copied into the APK when it is built. Never load it from the network.
5. Show the returned step with the texts of public/assist-core.js (`STEPS`, `TERMS`), what was filled, and what is `left` for the member.

6. `look` also returns `pause`. While it is true the page asks for a sign-in code: show "Your turn: enter your code", hide "Fill in", and don't read messages or notifications for the code. `fill` answers `code-page` and types nothing. See docs/ASSIST_PLAN.md.
7. The website's guides are at `#/assist?g=<id>` (twofa, bank, deposit, transfer, tax, statement, options, crypto, support, schwab, tradestation), and the application steps at `#/assist?g=open`. The app can link to them; there is nothing to copy into the APK.

Rules for that web view:
- No `addJavascriptInterface`; answers come back only as the result of `evaluateJavascript`.
- Run the script only when the address is https and the host is exactly `app.alpaca.markets`. The script checks again.
- No other script, no reading of page content, no screenshots or logs of the page, no saved passwords or form data, `FLAG_SECURE` on, debugging off in release builds.
- Pages from other companies (Plaid, the selfie check) are never touched.
- The camera is granted only when Alpaca's page asks and the member allows it in Android's own prompt.
- Show the page's real address at the top, so the member can see that it is Alpaca.

## What the script never does

It has no code that presses, ticks, submits, sends or stores. Private fields (Social Security number, ITIN, password, sign-in code, ID, signature, card, files, tick boxes) are only counted. It writes only into empty fields, and leaves a list alone when no single option clearly fits. test/assist.test.js checks the code; test/e2e/run.mjs checks it on a page in a real browser.

## Open questions for Alpaca

- Is a helper that types into the sign-up and deposit pages, in the member's own session and at their request, allowed?
- Is signing in to Alpaca inside another company's app allowed? If not, the app keeps the browser tab and Copy buttons.
