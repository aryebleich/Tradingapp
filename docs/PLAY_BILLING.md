# Google Play Billing for the Android app (OWN-23)

The owner chose Google Play Billing for plans bought inside the Play Store app (2026-12-30). The website keeps Stripe.

## What the app does (Android 4.45, PlayBilling.kt)

- Account → Manage plan opens the native Plans screen.
- It asks the server `GET /api/billing/play/config`. While that route is missing, or answers `on: false`, the screen only links to the website's Plans & billing, as before.
- With `on: true` it lists the Play products the server names, with Google's own price and free trial in words, and "Paid through Google Play. Renews until you cancel; cancel anytime in Google Play."
- A purchase goes to `POST /api/billing/play/verify`; the app never changes a plan itself. A purchase that wasn't confirmed is sent again the next time Plans opens.
- "Manage in Google Play" opens Google Play's subscriptions page for that product.

## The server (src/billing/play.js, test/play.test.js)

Built with the switch off (Admin → Security → Legal gates → "Google Play payments in the Android app").
- Products: `pro_month` and `pro_year`. One without a price in Admin → Prices is left out.
- `on` needs the service account key. Admins get `on: true` before the switch is on, for the test purchase. A member who pays on the website gets `on: false`.
- A purchase the server refuses is not acknowledged, so Google refunds it by itself within three days.
- Answers of `/verify`: 200 `{ "plan": "pro" }`; 400 unknown purchase or product; 403 another account's, or payments are off; 409 payment pending, ended, or a plan already paid on the website; 503 Google did not answer, send it again.
- A job reads each purchase again when it is due to renew and at least once a day, so the notifications below are optional. During an outage at Google the plan stays on, for at most a week past its end.
- A Google Play payer can't start a second plan on the website; Manage billing there links to Google Play. Deleting the account cancels the subscription at Google.

The contract:

`GET /api/billing/play/config` (signed in):

```json
{ "on": true, "account": "<an opaque id for this member, at most 64 characters>",
  "products": [{ "id": "pro_month", "plan": "pro", "interval": "month", "name": "Pro" }],
  "note": "optional small print" }
```

`on` follows an Admin switch, off by default. `account` is passed to Google as the obfuscated account id, so the server can tie a purchase to the member.

`POST /api/billing/play/verify` with `{ productId, purchaseToken, orderId }`:
- check the token with the Google Play Developer API (purchases.subscriptionsv2.get) for package `com.brightolio.app`, and that the obfuscated account id is this member's;
- acknowledge it (purchases.subscriptions.acknowledge), set the member's plan, store the token, answer `{ "plan": "pro" }`;
- the same token sent twice changes nothing.

Renewals, cancellations and refunds are read from Google by the job (`playbilling`, every 15 minutes).

## What only the owner can do

1. Play Console → Monetize → Subscriptions: create the products (for example `pro_month`, `pro_year`) at the prices in Admin → Prices.
2. Google Cloud: a service account with access to the Play Developer API, invited in Play Console → Users and permissions; its key file saved whole in Admin → Keys as `PLAY_SERVICE_ACCOUNT_KEY`. It needs to view financial data and manage orders and subscriptions.
3. Optional, not built: Real-time developer notifications. They would show a cancellation or refund within seconds instead of within a day.
4. Turn the Admin switch on once a test purchase with a licence-test account works.
