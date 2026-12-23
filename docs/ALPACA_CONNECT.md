# Alpaca Connect (linking a member's own Alpaca account)

The setup at Alpaca (what to switch on and when) is in Admin → Calls, texts & email → "Open an account on Alpaca", for admins only.

## How a sign-in works

1. `GET /api/alpaca/oauth/start` saves a one-time state (table `connect_states`: a hash, the member, live or paper; 10 minutes) and returns Alpaca's address. Admins always may; members only with the switch on.
2. Alpaca returns to `/oauth/alpaca/callback`. The browser must be signed in to Brightolio as the member who started.
3. The code is exchanged for a token. The account is read once; a sign-in that can't open it, or opens the wrong kind, is not saved.
4. The token is stored encrypted (`credentials`, provider `alpaca_oauth`) and becomes the member's trading connection.

- Failures go back as a code only (`#/account?error=denied`); the words are in `public/alpaca-ui.js`. Logs and the audit log hold that code and Alpaca's one-word reason, never a sign-in code, token or secret.
- We found no expiry, refresh token or cancel address in Alpaca's documentation for these tokens. When Alpaca refuses a token, the member is asked to sign in again. Disconnect deletes the token from Brightolio.
- `ALPACA_OAUTH_ENV=paper` makes sign-ins practice accounts; the default is real money.
