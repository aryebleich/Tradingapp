# Google Play Billing for the Android app (OWN-23)

The owner chose Google Play Billing for plans bought inside the Play Store app (2026-12-30). The website keeps Stripe.

## What the app does (Android 4.45, PlayBilling.kt)

- Account → Manage plan opens the native Plans screen.
- It asks the server `GET /api/billing/play/config`. While that route is missing, or answers `on: false`, the screen only links to the website's Plans & billing, as before.
- With `on: true` it lists the Play products the server names, with Google's own price and free trial in words, and "Paid through Google Play. Renews until you cancel; cancel anytime in Google Play."
- A purchase goes to `POST /api/billing/play/verify`; the app never changes a plan itself. A purchase that wasn't confirmed is sent again the next time Plans opens.
- "Manage in Google Play" opens Google Play's subscriptions page for that product.

## What the server needs (the website session)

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

Renewals, cancellations and refunds come from Google's Real-time developer notifications (Pub/Sub) and update the plan.

## What only the owner can do

1. Play Console → Monetize → Subscriptions: create the products (for example `pro_month`, `pro_year`) at the prices in Admin → Prices.
2. Google Cloud: a service account with access to the Play Developer API, invited in Play Console → Users and permissions; its key saved in Admin → Keys.
3. Real-time developer notifications: a Pub/Sub topic in Play Console → Monetization setup, pointed at the server.
4. Turn the Admin switch on once a test purchase with a licence-test account works.
