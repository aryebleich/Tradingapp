# ASSUMPTIONS.md

> **Update 2026-11-16:** the feature flag system was removed. `comms_drawer` (B-13) is replaced by the rule that a user sees the drawer once they have a number; every other flag is permanently on. See CHANGELOG_AI.md.

Choices made without asking, with the reason. Project A (Stripe) first, then Project B (SMS and voice). Project B's branch is stacked on Project A's, so this file
is shared.

## Project A: Stripe

| # | Assumption | Reason |
|---|---|---|
| A-1 | The framework is **Express 5 on Node 26 with libSQL** (plain SQL, no ORM), not Next.js with Prisma. New code is ES modules in `src/`, schema changes go in `src/core/db.js` `MIGRATIONS`. | `package.json` and the code say so; the brief says to detect the stack and use the defaults only when the code is unclear. |
| A-2 | The Stripe features audited are the ones the code uses: Checkout (subscriptions, credit packs, deposits), Billing Portal, customer balance credits, refunds, and `POST /webhooks/stripe`. | Found by reading `src/messaging/notify.js`, `src/billing/payments.js`, `src/billing/stripesetup.js` and `server.js`. |
| A-3 | **Stripe's documentation could not be read in this session.** `docs.stripe.com` was added to the environment's allowed hosts (with your approval), but the web-fetch tool still could not resolve it, and a command-line download was refused by the sandbox's safety check, which I did not work around. | Everything that depends on a doc page (API version names, header names, retention of idempotency keys, test card numbers, 3-D Secure test flow, event payloads) is written from memory and is listed in `docs/STRIPE_AUDIT.md` → References as "confirm on the page". I did not invent behavior: where I was not sure of a value (the debit and dispute test cards), the test plan points to the testing page instead of quoting a number. |
| A-4 | **No sandbox run against Stripe was possible.** There are no test keys in the build environment and no outbound access to the Stripe API. Fixes are verified against a local fake of the API; `docs/STRIPE_TEST_PLAN.md` is the manual run for test mode. | Rule 1 (test keys only) and rule 2 (no secrets in code); asking for keys in chat is not allowed. |
| A-5 | The pinned API version stays `2024-06-20`, the value already used for the webhook endpoint, now sent on every request and overridable with `STRIPE_API_VERSION`. | Changing the version changes what Stripe sends and returns; that needs a test-mode regression run (decision D1). I did not pick a newer version name I could not check. |
| A-6 | A live key (`sk_live_`, `rk_live_`) is refused when `NODE_ENV` is not `production`, and always when `STRIPE_TEST_ONLY=1`. | Rule 1. The default keeps production working with no new setting; `STRIPE_TEST_ONLY` is empty in `.env.example` so copying the file cannot switch off live payments by surprise. |
| A-7 | A declined card attempt on a deposit is **a note on the ledger row, not a final state**. `payment_intent.payment_failed` keeps the row `pending`; `checkout.session.expired` is what ends it (`failed`). | Checkout lets the customer try another card on the same session; marking the row failed on the first decline would make the later successful payment be ignored. |
| A-8 | Fulfilment stays on `checkout.session.*` and `invoice.paid`. `payment_intent.succeeded` is recorded, not acted on. | One source of truth, so a payment can never be credited twice. |
| A-9 | A dispute only flags the ledger row `disputed`, writes the audit log, and e-mails the admins. A refund made in Stripe updates the ledger. Nothing moves money, locks an account, or takes back credits. | Hard rule: no change to funds movement, balances or auth logic. These policies are decisions D2 to D4 in the audit. |
| A-10 | Idempotency keys for sessions are hashes of user, plan, interval, trial, price and a **one-minute window**. | A double click gives one session; a retry after a minute gets a fresh session. Stripe refuses the same key with different parameters, so every parameter that matters is in the hash. |
| A-11 | Test-mode rows are marked by a new nullable `ledger.livemode` column; `NULL` (older rows, non-Stripe providers) counts as live. | No change to existing rows or the user model, and reports keep their numbers. Credit-pack purchases (`credit_ledger`) are not tagged (D5). |
| A-12 | Work is on branch `feature/stripe-audit`; nothing is merged or deployed. | Hard rule 6. This overrides the earlier standing instruction to push to main. |
| A-13 | No new dependency was added. | Hard rule 7: the Stripe client is plain `fetch`, as before. |
| A-14 | Jurisdiction: US. Receipts, tax and refund-policy wording for UK/EU are listed for legal review in the go-live checklist, not changed. | Brief default. |

## Project B: SMS and voice module

| # | Assumption | Reason |
|---|---|---|
| B-1 | Same stack as A-1: Express routes in `src/sms-voice/`, libSQL tables in `src/core/db.js`. Real-time is Server-Sent Events. | The brief says to match the existing stack. |
| B-2 | **Telnyx's documentation could not be read** (`developers.telnyx.com` was added to the allowed hosts with your approval, but the fetch tool could not resolve it). Every Telnyx endpoint, header, event and field name (webhook signature headers, Ed25519 over `timestamp|body`, `message.received`, `call.initiated`, Call Control actions, telephony credentials and tokens, the browser SDK calls) is from memory. The webhook samples in the tests are shaped from that memory, not copied from the docs. | Not inventing: each such place says so in the file header, and `docs/COMMS_SETUP.md` marks the steps to verify. The adapter is the only place that would change. |
| B-3 | US traffic. The server accepts E.164 only; the drawer turns a 10-digit number into +1. UK / EU rules are on the legal list, not built. | Brief default. |
| B-4 | Provider is **Telnyx** as the brief says, although the app's existing phone line and business inbox use Twilio (`src/messaging/comms.js`, `src/messaging/hotline.js`, `src/messaging/notify.js`). The existing code is untouched and runs side by side. A Twilio adapter is not written; it would implement the same interface. Asterisk / FreeSWITCH is a stub. | The brief names Telnyx for this module and an adapter interface for others. The new module is per-user; the existing one is the company's own line. |
| B-5 | **Message text is not stored at rest.** An inbound text waits encrypted in `sms_messages.pending_body` until the browser confirms it (at most 72 hours); history is kept in the user's browser and deleted at sign-out; outgoing text is never stored; recordings are never stored. | The brief says to store the minimum and not store content or recordings, yet the drawer must show threads. A delivery buffer plus device-side history satisfies both. Consequences: a new device starts empty, clearing browser data loses history, and regulated users may have archiving duties (legal list item 5). |
| B-6 | The other party's number is stored as a keyed hash (thread key) plus the last four digits, not in full. Call history on a new device shows `••••1234`. | Privacy; same reason as B-5. |
| B-7 | One number per user, assigned by an admin (`PUT /api/admin/sms-voice/numbers`). The module does not buy or release numbers through the provider. Two tables beyond the brief's two (`comms_numbers`, `sms_consent`) plus `comms_webhook_events` exist because inbound routing, consent and replay protection need them. | The brief's `sms_messages` and `call_records` cannot route an inbound text to a user on their own. |
| B-8 | Consent: the sender attests once per recipient (stored with the source); a recipient who texts first counts as consenting to replies; STOP words (`STOP, STOPALL, UNSUBSCRIBE, CANCEL, END, QUIT`) block until `START` or `UNSTOP`; `YES` is not a START word. | Standard carrier keywords; `YES` appears in ordinary conversation. |
| B-9 | Quiet hours use one configured time zone (default New York), not the recipient's, and do not apply to a reply within 24 hours of the recipient's own message or to calls. | The recipient's zone is not known. Legal list item 2. |
| B-10 | Voice uses Telnyx **Call Control** (commands after the webhook), not TeXML. The webhook answer is a plain 200; the "instructions" are the commands sent right after. A call rings the browser softphone only if the user's drawer is open and a softphone address exists; otherwise, or if nobody answers, the caller hears the greeting (there is no voicemail). | Call Control is the provider's own model; no recording storage was asked for. |
| B-11 | The Telnyx browser SDK (`@telnyx/webrtc`) is **not added** to `package.json`: the owner copies its browser build to `public/vendor/telnyx-webrtc.js`. The drawer says so when it is missing. It is the one dependency this module needs, for the softphone only. | Rule 7: no new dependency unless necessary, and it cannot be tested here. |
| B-12 | `Permissions-Policy` changes from `microphone=()` to `microphone=(self)`. This is the only change to existing behaviour outside the module's own routes and the minimal hooks (flag entry, one route mount, three lines in `public/app.js`, a `qp:signout` event in `keepClear`). | The web dialer cannot use the microphone otherwise. Same-origin only; camera and geolocation stay off. |
| B-13 | The flag `comms_drawer` uses the existing flag system (percentage by user id), default off. Off means the webhooks and every `/api/comms/*` route answer 404, except `/status`, which answers `{enabled:false}` for a signed-in user. | Rule 3. |
| B-14 | Rate limits and live streams are in the memory of one server instance. | The app's own limiter is the same; more than one instance needs a shared store (production checklist). |
| B-15 | Metadata is kept 365 days (`COMMS_RETENTION_DAYS`); housekeeping runs every 10 minutes while the server is up. | A default; it is a legal and product choice. |
| B-16 | Emergency calling is not supported, and the dialer says so. | A web dialer on a business number does not meet E911 rules; legal list item 7. |
| B-17 | No credits are charged for texts or calls sent through this module; the app's existing credit costs apply only to its own SMS features. | Pricing is an owner decision. |
| B-18 | Work is on branch `feature/comms-module`, stacked on `feature/stripe-audit`. Not merged, not deployed. | Hard rule 6. |

## AI Portfolio Manager (AIM-01, 2027-01-01)

- **Real money (AIM-02):** the cash it may use is the smallest of Alpaca's cash figures without borrowing. Fills are booked when the order has ended, at the average price Alpaca reports. Broker and exchange fees on sales (fractions of a cent) are not in its figures. Dividends are counted from the published amounts. When it sells a fund the member also holds, the broker decides which shares count as sold for tax.

- Broad funds are VTI or SCHB, VXUS, BND or AGG, and SGOV. Single stocks come from the site's list of about 120 large US companies.
- The mix by risk level and years, the exit price (8% to 20% below, by how much the stock moves), the cost of a trade (0.05%) and the tax rate (15%) are assumptions, shown on the page where they matter.
- An earnings date that is only estimated blocks a purchase for 5 days instead of 2.
- After a stop at -15% that the member approved, the next -15% counts from that day; the page still shows the fall from the true high.
- Most foreign companies in the world fund have no US industry code. 40% of what can't be sorted counts toward every sector, which is more than the largest sector of a broad index fund.
