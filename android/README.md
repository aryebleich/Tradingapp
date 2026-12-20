# Brightolio for Android

A native Android app (Kotlin, Jetpack Compose, Material 3), built and published by
`.github/workflows/android.yml`; the website's download button points to the latest build, and
[play/README.md](play/README.md) is the step-by-step guide to Google Play.

## What is in the app (version 3)

| Tab / screen | What it does | File |
| --- | --- | --- |
| Welcome | A 4-page swipeable tour on first launch | `App.kt` |
| Sign in | Email and password in the app; Google / GitHub / phone code in the browser, which hands the app a one-time code (`/api/auth/app-handoff` → `brightfolio://signin`); two-factor code with its own number pad | `App.kt` |
| Home | Portfolio value (rolls to new values), today and all-time change, a touch chart of the value (1W … All), quick actions, portfolio mix ring, positions, watchlist with live prices and today's line, market news. Pull to refresh; refreshes itself every 30 s | `HomeScreen.kt` |
| Markets | Search, index cards (S&P 500, Nasdaq 100, Dow, Russell, Bitcoin, Ether), today's gainers / losers / most active, Explore (website tools), news | `MarketsScreen.kt` |
| Asset (tap any symbol) | Live price, a touch chart (1D … 5Y), your position, today's open / high / low / volume / bid-ask, the company or fund profile (ASSET-01), news, star to watch, bell to set a price alert, sticky Buy / Sell | `AssetScreen.kt` |
| Trade (centre button) | An order sheet: buy / sell, market / limit, dollars / shares, a large number pad, quick amounts, a review step and **swipe to confirm**. Real money is marked in red | `TradeSheet.kt` |
| Activity | Open orders (cancel), history, price alerts (on / off, delete) | `ActivityScreen.kt` |
| Watchlist, Search | Swipe to remove, reorder; search with recent and popular symbols | `SearchScreen.kt` |
| Account, Settings | Plan, website features, sign out, the legal links and disclaimer (once, `Legal`), theme (system / dark / light), app lock (fingerprint, face or screen lock), hide amounts, haptics | `AccountScreen.kt` |

Shared pieces: `Theme.kt` (colours, Inter, shapes), `Ui.kt` (touch feel, cards, animated numbers, skeletons),
`Charts.kt` (touch chart, sparkline, ring), `Shell.kt` (navigation, bottom bar or side rail on tablets),
`Repo.kt` / `Data.kt` (the API calls and their parsing), `Api.kt` (HTTPS, the encrypted session),
`Net.kt` (the server's "busy" retry, the legal wording), `Prefs.kt` (settings kept on the phone).

The app calls the same API as the website (`/api/account`, `/api/desk/quote`, `/api/orders`, `/api/alerts`,
`/api/asset-profile`, `/api/alpaca/data/*`), so a feature added there can be added here without server work.
Everything else opens the website in a browser tab inside the app.

## Building and testing
- `cd android && gradle testReleaseUnitTest assembleRelease bundleRelease` (needs the Android SDK, platform 36).
  The unit tests cover the number pad, chart maths, formatting, the API parsing, the busy retry and the legal wording.
- Screenshots of the real screens with example data (Robolectric, a local fake API, kept out of CI):
  `gradle -Pshots testDebugUnitTest --tests '*Shots*'` → `play/screenshots/`.
- Release builds are shrunk with R8 (`proguard-rules.pro`), about 3 MB.

## Keys and addresses
- The site address is the `APP_URL` repository variable (built in as `BuildConfig.BASE_URL`).
- `release.keystore` is created by the first build and kept here; its password is only in the
  `ANDROID_KEY_PASSWORD` repository secret. Keep that secret: without it, new versions cannot be
  signed with the same key and phones would have to uninstall the old app first.
- `cert-sha256.txt` is the signing certificate's fingerprint (served at `/.well-known/assetlinks.json`).
- Google Play: every build also makes `brightfolio.aab` (signed with the same key, used as the Play
  upload key). With the `PLAY_SERVICE_ACCOUNT_JSON` secret it is uploaded to Play when the workflow is run
  by hand with "Upload to Google Play" ticked; the one-time owner steps are in `play/README.md`. With Play
  App Signing, add Google's app-signing certificate SHA-256 (Play Console → App integrity) to
  `ANDROID_CERT_SHA256` in Admin → Keys, next to this key's, comma-separated, so sign-in links keep opening the app.
- Fonts: Inter (SIL Open Font License 1.1, https://rsms.me/inter), in `app/src/main/res/font/`.
