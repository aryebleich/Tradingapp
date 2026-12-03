# Daffy: what the API offers and what Brightolio does with it

Claude, 2026-11-30. Daffy is a donor-advised fund (a charitable account): you put money in, it can be invested, and you give it to US charities later. Its public API is at `https://public.daffy.org/v1`, with the key in the `X-Api-Key` header. Keys are made at daffy.org → Settings → Developers. A key is shown once and can be revoked there.

Sources: the Daffy docs as found by web search on 2026-11-30. This environment could not open docs.daffy.org itself, so the request fields below marked "check" must be confirmed against the live docs before giving is switched on.
- [Getting started](https://docs.daffy.org/getting-started)
- [Users](https://docs.daffy.org/ref/users)
- [Balance](https://docs.daffy.org/ref/balance)
- [Donations](https://docs.daffy.org/ref/donations)
- [Contributions](https://docs.daffy.org/ref/contributions)
- [Gifts](https://docs.daffy.org/ref/gifts)
- [Non profits](https://docs.daffy.org/ref/non_profits)
- [Pagination](https://docs.daffy.org/ref/pagination)
- [CLI](https://docs.daffy.org/agents/cli)
- [MCP](https://docs.daffy.org/agents/mcp)
- [Daffy for developers](https://www.daffy.org/developer)

## Everything the API can do

| Endpoint | What it does | Moves money | In Brightolio |
| --- | --- | --- | --- |
| `GET /users/me` | Your profile (name, username, causes) | No | Admin → Giving, the key test in Admin → Keys |
| `GET /users/:username` | Another member's public profile | No | Not used |
| `GET /users/me/balance` | Fund value, available to give, invested, pending deposits | No | Admin → Giving; the device (next) |
| `GET /donations` | Your donations (paged with `?page=`) | No | Admin → Giving |
| `GET /users/:id/donations[/:donation_id]` | A member's public donations | No | Not used |
| `GET /contributions` | Money put into the fund, only those made with this key | No | Admin → Giving |
| `GET /gifts`, `POST /gifts` | Gifts: send someone money to give to charities | `POST` yes | Read only |
| `GET /non_profits?query=` | Search charities by name (optional cause) | No | Admin → Giving search |
| `GET /non_profits/:ein` | One charity by EIN (name, website, city, state, logo) | No | Admin → Giving lookup |
| `POST /donations` | Give from the fund to a charity, at least $10 | Yes | Behind a switch, off by default (below) |
| `DELETE /donations/:id` | Cancel a donation that has not gone out yet | Yes (undoes one) | Not built yet |

## What is built (GIVE-01)

- **Admin → Keys:** `DAFFY_API_KEY` is a secret: only its last 4 characters show, and it has a test call to `/users/me`. `DAFFY_USERNAME` is your public Daffy name, shown as you typed it. A Daffy key added by hand under any other DAFFY name is also treated as a secret, unless it is a name field. Names are kept exactly as entered.
- **src/wealth/daffy.js:**
  - It finds the key under `DAFFY_API_KEY`, or any secret DAFFY name.
  - It reads the profile, balance, donations, contributions, gifts and charities, cached for a minute.
  - The key goes only in the header to public.daffy.org. It is removed from every error and never returned.
- **Admin → Giving:** the fund (value, available, invested, pending), donations, contributions and gifts, and a charity search by name or EIN.
- **Giving from the site:** Admin → Security → Legal gates → "Giving through Daffy from the site" (L-DAFFY, off by default). With it on:
  - a "Give…" button opens an amount and a confirm with your password and the word GIVE;
  - the server also needs the Admin unlock and `confirm: true`, checks at least $10, at most $100,000 and a valid EIN, and writes `daffy_donation` to the audit log.
  - Nothing on the site gives on its own: no AI, test or schedule can.

## Before switching giving on (owner)

1. Check the `POST /donations` body against the live Donations page. Brightolio sends `{ ein, amount, note?, visibility }` with `visibility` `private` unless chosen. If the docs name the fields differently, they need changing in `donationBody` in src/wealth/daffy.js.
2. Decide whether donations from the site are wanted at all; giving on daffy.org works without it.

## Next

- The device: a "Giving" line on the home screen, showing the fund's available balance, read only. The device never gives.
- A member feature: members connect their own Daffy key, stored encrypted per member, to see their fund next to their portfolio. It needs a decision on terms (Daffy's API terms for third-party apps) and is a queue row, not built.
- Cancelling a pending donation, and gifts from the site, both behind the same switch.
