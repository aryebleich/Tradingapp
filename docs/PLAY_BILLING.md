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
- Products, exactly (owner, 2026-12-31):

| Product ID | Base plan ID | Price | Offer |
| --- | --- | --- | --- |
| `pro_month` | `monthly` (auto-renewing, 1 month) | $9.00 | 14-day free trial, new customers only |
| `pro_year` | `yearly` (auto-renewing, 1 year) | $90.00 | 14-day free trial, new customers only |

- One without a price in Admin → Prices is left out, so `pro_year` appears once the owner saves $90.00 there ("Fill in $90.00" next to Pro, yearly). A purchase of another base plan is refused.
- **One free trial per person.** `products[].trial` is 14, or 0 when the member's trial is used, on the website or through Google Play. With 0 the app must offer the plain base plan (the offer without a free phase). An app that does so asks `GET /api/billing/play/config?trial=1`. Without `trial=1` a member whose trial is used gets `on: false` and the website's Plans & billing, because Android up to 4.47 always picks the offer with the trial. `/verify` refuses a trial for that member (409, `trialUsed: true`) and does not acknowledge it, so Google ends it uncharged. A trial started through Google Play counts on the website too. Changing plans inside Google Play during a trial is fine.
- `on` needs the service account key. Admins get `on: true` before the switch is on, for the test purchase. A member who pays on the website gets `on: false`.
- A purchase the server refuses is not acknowledged, so Google refunds it by itself within three days.
- Answers of `/verify`: 200 `{ "plan": "pro" }`; 400 unknown purchase or product; 403 another account's, or payments are off; 409 payment pending, ended, or a plan already paid on the website; 503 Google did not answer, send it again.
- A job reads each purchase again when it is due to renew and at least once a day, so a lost notification changes nothing. During an outage at Google the plan stays on, for at most a week past its end.
- A Google Play payer can't start a second plan on the website; Manage billing there links to Google Play. Deleting the account cancels the subscription at Google.

The contract:

`GET /api/billing/play/config` (signed in):

```json
{ "on": true, "account": "<an opaque id for this member, at most 64 characters>",
  "products": [{ "id": "pro_month", "plan": "pro", "interval": "month", "basePlan": "monthly", "name": "Pro", "trial": 14 }],
  "note": "optional small print" }
```

`on` follows an Admin switch, off by default. `account` is passed to Google as the obfuscated account id, so the server can tie a purchase to the member.

`POST /api/billing/play/verify` with `{ productId, purchaseToken, orderId }`:
- check the token with the Google Play Developer API (purchases.subscriptionsv2.get) for package `com.brightolio.app`, and that the obfuscated account id is this member's;
- acknowledge it (purchases.subscriptions.acknowledge), set the member's plan, store the token, answer `{ "plan": "pro" }`;
- the same token sent twice changes nothing.

Renewals, cancellations and refunds are read from Google by the job (`playbilling`, every 15 minutes).

## Real-time notifications (src/billing/playpush.js, test/play-push.test.js)

`POST https://app.brightolio.com/webhooks/google-play`, called by a Google Cloud Pub/Sub push subscription.
- Each call must carry Google's signed OIDC token: RS256 with Google's current keys, issuer accounts.google.com, audience exactly this address, in date, and the verified email of the service account in `PLAY_SERVICE_ACCOUNT_KEY`. Anything else gets 401. Without that key saved, everything gets 401.
- The message only says which purchase to look at. The server then reads that purchase from Google, so a false or repeated message changes nothing.
- 204: taken (also for an unknown purchase, another app or a message type we don't use). 503: Google's keys could not be read; Pub/Sub sends it again.

## What only the owner can do

1. Play Console → Monetize → Subscriptions: the two products in the table above, each with its base plan and a free-trial offer for new customers.
2. Google Cloud: a service account with the Google Play Android Developer API on, invited in Play Console → Users and permissions (view financial data, manage orders and subscriptions). Make a JSON key; in Admin → Keys press Add next to `PLAY_SERVICE_ACCOUNT_KEY`, choose the file (works on a phone) and press Test.
3. Notifications, in the same Google Cloud project: a Pub/Sub topic where `google-play-developer-notifications@system.gserviceaccount.com` is a Pub/Sub Publisher; a **push** subscription on it to `https://app.brightolio.com/webhooks/google-play` with **Enable authentication** on, the same service account, and the audience left empty (or the same address). Then Play Console → Monetization setup → Real-time developer notifications: the topic name, and Send test notification.
4. Admin → Prices: Pro, yearly at $90.00.
5. A purchase in the app with your admin account, which is also a licence tester. Then Admin → Security → Legal gates → Check Google Play: when every line says Works, turn the switch on.
