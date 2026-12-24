# Publishing Brightolio on Google Play

Once the app is on Google Play, people install it like any other app (no "unknown sources" step), and it
updates itself: the app also shows "A new version is ready · Restart" when Play has downloaded an update.

The "Android app" workflow (`.github/workflows/android.yml`) already builds the Play file
(`brightolio.aab`, an Android App Bundle) on every push to `android/**`. Everything below is the one-time
work only the owner can do. Allow about an hour, plus Google's review (usually 1 to 7 days).

## What is ready in this folder

| Play Console field | File | Limit |
| --- | --- | --- |
| App name | `listing/en-US/title.txt` ("Brightolio: Invest & Trade") | 30 characters |
| Short description | `listing/en-US/short-description.txt` | 80 characters |
| Full description | `listing/en-US/full-description.txt` | 4,000 characters |
| App icon (512 × 512) | `icon-512.png` | 32-bit PNG, 512 × 512, full square (Play rounds the corners) |
| Feature graphic (1024 × 500) | `feature-graphic.png` | PNG/JPEG, no transparency |
| Phone screenshots (1080 × 2160) | `screenshots/*.png` (use 1, 2, 3, 8, 5, 4, 9, 6 in that order) | 2 to 8, 9:16 up to 1:2 |
| Release notes | `whatsnew/whatsnew-en-US` | 500 characters |

The screenshots show made-up example data on a paper account. They are drawn from the real screens by
`gradle -Pshots testDebugUnitTest --tests '*Shots*'` in `android/` (Robolectric, a local fake API); run it
again after a design change to refresh them.

**Other names you could use for the listing title** (the brand stays Brightolio; only the store title
changes): "Brightolio: Invest & Trade" (chosen), "Brightolio – Stocks & Crypto", "Brightolio: Paper Trading",
"Brightolio – Smart Investing". Google does not allow words like "best", "#1", "free" or prices in the title.

## Step by step

### 1. Create a Google Play developer account (once)
1. Go to https://play.google.com/console and sign in with the Google account that should own the app.
2. Choose **Organization** if Brightolio has a company with a D-U-N-S number (free at dnb.com, takes a
   few days). Otherwise choose **Personal**.
3. Pay the one-time $25 fee and finish the identity check (a photo ID; an organization also needs its
   D-U-N-S number and a website).
4. **Personal accounts only:** before an app can go to Production, Google requires a **closed test with at
   least 12 testers who stay opted in for 14 days in a row**. Plan for this (step 6). Organization accounts
   skip it.

### 2. Keep one signing key (once)
1. In GitHub → the repository → Settings → Secrets and variables → Actions, add the secret
   `ANDROID_KEY_PASSWORD` (any long password; keep a copy in your password manager) if it is not there.
2. Run the **Android app** workflow once (Actions → Android app → Run workflow). It creates
   `android/release.keystore`, signs with it, and commits it. That key is the Play **upload key**.
3. In Play Console you will let Google hold the real app-signing key (**Play App Signing**, the default).
   If the upload key is ever lost, Google can reset it; the app itself keeps updating.

### 2b. Turn on "Continue with Google" in the app (once, 5 minutes)
The app signs in with Google through the phone's own account picker, with no browser. Google only
allows that for an app it knows:
1. Open Google Cloud Console → **APIs & Services → Credentials**, in the same project as the website's
   Google sign-in (the one that holds `GOOGLE_CLIENT_ID`).
2. **Create credentials → OAuth client ID → Android**. Package name `com.brightolio.app`; SHA-1: open
   Actions → the latest "Android app" run → "Signing key" step → the line "Signing certificate SHA-1".
   Do this only after the `ANDROID_KEY_PASSWORD` secret is set (step 2): without it every build has a
   new one-time key, so the SHA-1 changes each time.
3. Once the app is on Google Play, add a second Android client with the **App signing key** SHA-1 from
   Play Console → Test and release → App integrity.
Nothing else changes: the website's client ID stays the same. Until this is done, "Continue with Google"
says it isn't available, and email, phone and the other ways still work.

### 3. Create the app in Play Console
1. **Create app** → App name "Brightolio: Invest & Trade" → Default language English (US) → **App** →
   **Free** → tick the declarations → Create.
2. The package name comes from the first upload: `com.brightolio.app` (it can never change after the
   first upload). Builds before version 3.1 used `com.brightfolio.app`; anyone who installed one of those
   downloads installs this as a new app and can remove the old one.

### 4. Fill in "Set up your app" (Dashboard)
Work down the list on the Dashboard:
- **Privacy policy:** `https://app.brightolio.com/privacy`
- **App access:** "All or some functionality is restricted" → add a reviewer login: a test account's email
  and password on a **paper** account (create one just for Google's reviewers; never a real-money account).
- **Ads:** No ads.
- **Content rating:** fill in the questionnaire (category "Utility, productivity, communication, or other";
  no violence, no gambling, no user-to-user chat in the app). Expect rating "Everyone" / "3+".
- **Target audience:** 18 and over only.
- **News app:** No (it shows market headlines, but it is not a news publisher).
- **Data safety** (what the app sends to Brightolio's server):
  - Personal info → **Email address** (account management; required) and **Phone number** (optional:
    sign-in with a text code). Google sign-in shares only the email address
    (the app never stores the name or photo).
  - Financial info → **Purchase history / other financial info** (orders, positions, paper balances; app
    functionality; required).
  - App activity → **Other user-generated content** (watchlist and price alerts; app functionality).
  - Data is **encrypted in transit** (HTTPS only), it is **not sold** and **not shared** for advertising.
  - Users **can delete their account and data**: in the app, Account → Settings (the website's settings
    open inside the app) → Delete account; or on the web at `https://app.brightolio.com/app#/settings`.
    Give that web address as the "delete account" link Google asks for.
  - Fingerprint / face unlock is done by Android; the app never receives biometric data.
- **Financial features:** declare **Stock trading / investment apps (via third-party brokers)**.
  Brightolio is not the broker; orders go to the brokerage account the member connects (or the paper
  account). Have the broker names ready (for example Alpaca). Depending on the countries you publish in,
  Google may ask for licence information; publish first in the countries where the connected broker is
  licensed (for Alpaca: the United States).
- **Government apps:** No. **Health:** No.

### 5. Store listing (Grow → Store presence → Main store listing)
Copy the texts from `listing/en-US/`, upload the icon, `feature-graphic.png` and the screenshots (see the
table above). Category: **Finance**. Tags: Investing, Stocks, Finance. Contact email: the support address
on the website.

### 6. First upload by hand (Google requires it)
1. Download `brightolio.aab` from the GitHub release **android-latest**
   (`https://github.com/aryebleich/Tradingapp/releases/tag/android-latest`).
2. Play Console → Test and release → Testing → **Internal testing** → Create new release → upload the
   `.aab` → paste `whatsnew/whatsnew-en-US` as the release notes → Save → Review → **Start rollout**.
3. Add yourself as a tester (Testers tab, a Google Group or email list), open the opt-in link on your phone
   and install from Play. Check sign-in, a paper trade, alerts and the app lock.
4. **Personal account:** create a **Closed testing** track the same way and invite at least 12 testers
   (friends, family, early members). They must accept the invite and keep the app for 14 days. Then
   Dashboard → "Apply for production access" and answer Google's questions about the test.

### 7. Automatic uploads from GitHub
Do this once. It works in Chrome on an Android phone (menu ⋮ → Desktop site makes the pages easier to use).
Step 6 has to be done first: Google takes the first upload only by hand.
1. **Turn on the API:** open https://console.cloud.google.com/apis/library/androidpublisher.googleapis.com,
   pick your project (or create one) and tap **Enable**.
2. **Make the service account:** open https://console.cloud.google.com/iam-admin/serviceaccounts →
   **Create service account** → name it `play-upload` → Create → skip the optional roles → Done.
   Copy its email address.
3. **Get its key:** tap the account → **Keys** → Add key → Create new key → **JSON**. A file downloads to
   the phone. Treat it like a password: don't send it to anyone or paste it in a chat.
4. **Let it in:** Play Console → **Users and permissions** → Invite new user → paste the email → App
   permissions → add Brightolio → tick **Release apps to testing tracks** (and "View app information") → Invite.
5. **Save it on GitHub:** open the file, copy all of it, then open
   https://github.com/aryebleich/Tradingapp/settings/secrets/actions → **New repository secret** → name
   `PLAY_SERVICE_ACCOUNT_JSON` → paste → Add secret. Then delete the file from the phone.

`ANDROID_KEY_PASSWORD` must be set too (step 2). From then on every new release on `main` goes to
**Internal testing** by itself, with the notes in `whatsnew/whatsnew-en-US` and a new version code.
- Pushes never go further than internal testing. To send a build to another track, set the repository
  variable `PLAY_TRACK` (`beta` or `production`) and run Actions → Android app with **Upload to Google Play** ticked.
- While the app is still a draft in Play Console, Google takes only draft releases: set the variable
  `PLAY_STATUS` to `draft`, and remove it once the app is approved.
- To stop the automatic uploads, set the variable `PLAY_AUTO` to `off`.

### 8. Go to production
Play Console → Production → Create new release → **Add from library** (pick the tested build) → rollout to
20 % first, watch Android vitals (crashes, ANRs) for a day or two, then 100 %.

### 9. After it is live
1. **Show the Play button on the site:** set `ANDROID_PLAY=1` in Admin → Keys (or `ANDROID_PLAY_URL` to
   the listing address). The site's Android page then shows "Get it on Google Play".
2. **Sign-in links:** Play re-signs the app with Google's key. Copy the "App signing key certificate"
   SHA-256 from Play Console → Test and release → **App integrity**, and set `ANDROID_CERT_SHA256` in
   Admin → Keys to `<that fingerprint>,<the one in android/cert-sha256.txt>`, so Google / GitHub / phone
   sign-in comes back into the app for both the Play and the downloaded versions.
3. Reply to reviews in Play Console, and keep `whatsnew/whatsnew-en-US` current with each release.

## Common reasons Google rejects a finance app, and how this app answers them
- *Misleading claims:* the listing promises no returns and repeats the risk disclosure.
- *Login needed to review:* give a paper-account reviewer login under App access (step 4).
- *Financial features declaration missing:* step 4.
- *Target API level:* the app targets Android 16 (API 36), which Play requires for new apps and updates
  from 31 August 2026. Google raises this every August: raise `compileSdk` and `targetSdk` in
  `android/app/build.gradle.kts` (and the Android Gradle plugin in `android/build.gradle.kts` if needed).
- *Screenshots that don't match the app:* the screenshots are drawn from the real screens.
