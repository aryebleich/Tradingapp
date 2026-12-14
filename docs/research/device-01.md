# DEVICE-01: the Brightolio trading terminal, hardware and compliance plan

Owner item 2. Status: research plus a paper-only prototype behind an Admin switch that is off by default. **needs-legal-review** for anything that moves money or handles card data. Nothing in this note is live. Written 2026-12-14 by Claude (taken over from Codex, whose branch had only the task note). The hardware tracks are in BRIGHTOLIO_DEVELOPMENT_CONTEXT.md §2 (Track A: a 4.0" RK3568 Android 16 terminal; Track B: a 3.1" mini POS).

## 1. What the terminal is

A single-purpose Android device that opens only Brightolio:
- the portfolio, a watchlist and quick paper orders;
- each order approved with the fingerprint;
- later, funding the brokerage cash from a debit card, and AI that watches the account in the background.

The software is the same web app (one code base, DECISIONS.md MP-6), in a kiosk shell, with a screen built for 480×800 and 720×1280.

## 2. Approving trades with a fingerprint

**Recommended: passkeys (FIDO2 / WebAuthn), which the app already supports (src/core/security.js).**
- On Android 9 and later, a passkey stored on the device is unlocked by BiometricPrompt. On the Track A board that is the Class 3 (strong) fingerprint sensor.
- The server never receives a fingerprint. It receives only a signature from a key that stays in the phone's secure hardware (TEE or StrongBox).
- This keeps Brightolio out of biometric-data storage rules, such as Illinois BIPA, Texas CUBI and GDPR Art. 9, because no biometric template or identifier is collected. The privacy notice should still say how approval works.

**Per-order approval ("transaction confirmation"):**
- The server makes a one-time challenge tied to the exact order: account, symbol, side, quantity, type and limit.
- The user approves with the fingerprint (`userVerification: "required"`).
- The server checks the signature and the user-verified flag, then places that order once. A changed order needs a new approval.
- This is stronger than a session-wide step-up: a stolen session can't place an order without the finger.

**Face recognition is out.** Neither hardware track has a face sensor that meets Android's Class 3 (Track A excludes it). Phone cameras are Class 1 or 2 at best and can't unlock keys.

**Fallback:**
- the device PIN, which Android allows for passkeys;
- an Admin-set limit above which a second device or the password is also needed (later).

## 3. Funding the brokerage cash with a debit card

This is the part with real legal weight.

| Way | Who holds the money | What it needs | Verdict |
| --- | --- | --- | --- |
| A. The broker's own funding (Alpaca: ACH through Plaid, wires, instant funding where offered) | The broker | Already in the broker's terms; Brightolio only starts it | **Use this first.** The terminal shows "Add cash", which starts the broker's own transfer |
| B. Brightolio charges the card through a processor (Stripe, Adyen) and sends the money to the broker | Brightolio, in between | Money transmitter licences in most US states and FinCEN MSB registration (receiving money to send on to a third party), plus card-network rules on funding securities accounts (merchant category restrictions), and Reg E disputes | **Avoid.** It makes Brightolio a money transmitter |
| C. A broker or bank partner that accepts debit-card deposits, with the terminal as their certified card reader | The partner | A PCI PTS POI certified reader with P2PE (point-to-point encryption), the partner's EMV L2 kernel and certification, and a partner agreement | **Later, only with a partner.** Keeps card data and money out of Brightolio |
| D. Tap to Pay on Android (SoftPOS) | The processor | An MPoC-certified SDK from the processor; the device must pass its attestation | Possible on Track A (NFC with EMV contactless), but same money-flow problem as B unless the merchant is the broker |

**Card data rules (for C and D):**
- Card data must never touch Brightolio's servers or the app's own code.
- Use a certified module with P2PE, or the processor's certified SDK.
- That keeps Brightolio's PCI DSS scope to SAQ P2PE or less.

Track A's "mount + cable for a buyer-supplied PCI PTS-certified module" fits C.

**Prototype rule:** card funding is a simulated screen on paper only. It adds paper cash and says plainly that no card is charged. No real card is read. The legal gate `deviceCardFunding` stays off; it is listed in Admin → Security → Legal gates as needs-legal-review.

## 4. The kiosk shell

- **Dedicated-device mode:**
  - Android Device Owner, provisioned at setup by QR code or zero-touch;
  - Lock Task Mode, so only the Brightolio app runs;
  - the Android Management API, or an EMM, for remote lock, wipe and updates.
- **Integrity:**
  - verified boot and key attestation (the passkey's attestation shows a hardware-backed key);
  - Play Integrity where Google services exist, which the RK3568 BSP may lack: ask the manufacturer for GMS certification or plan for an AOSP-only device without it;
  - security patches: insist on a BSP with a monthly patch path (BRIGHTOLIO_DEVELOPMENT_CONTEXT.md: Android 13 no longer gets updates).
- **The app:**
  - the existing Android wrapper (android/), pointed at `#/terminal`, full screen;
  - the screen stays on while charging (setting), and auto-locks after idle.

## 5. Background AI

- Runs on the server, not the device: the existing AI assistant, alerts and strategies (paper by default).
- The device shows notifications and asks for the fingerprint before any order the AI suggests. The AI never places a real order by itself.
- An on-device model (RK3568 NPU, about 1 TOPS) is only good for small tasks, such as wake words or summarising alerts offline. It is not worth it for the first prototype.

## 6. Certifications and paperwork for the device itself

- **Radio:** FCC Part 15 and 22/24/27 (LTE), CE RED, plus the carriers' approval for LTE.
- **Battery:** UN38.3 (already asked of the manufacturer) and the shipping rules for lithium batteries.
- **Card reading (way C only):**
  - PCI PTS POI for the reader module (the module vendor's);
  - EMV L1 (contact or contactless hardware) and L2 (kernel);
  - the processor's or acquirer's L3.
- **Securities:** the terminal is a client of the connected broker, like the web app. No change to the broker relationship, and no new order types.

## 7. The paper prototype (this task)

`#/terminal`: one screen for 480–720 px wide, with:
- the account value and day change;
- a watchlist of big tiles;
- quick Buy and Sell, approved with a passkey for each order, tied to the order as in §2;
- "Add cash" simulated on paper;
- the kill switch.

Rules:
- Paper account only.
- Off until Admin turns on the "Trading terminal (paper prototype)" switch.
- The passkey check uses the existing passkeys table, so a member registers a passkey under Security first.

## 8. Decisions for the owner (none blocks the prototype)

1. Funding: way A first (the broker's own transfers). Way C only with a partner; never way B.
2. Ask the manufacturer for: GMS certification or not, the monthly security-patch commitment, and Device Owner provisioning support.
3. Legal review before any real card or money feature: money transmission, the card networks' rules on funding securities accounts, and Reg E.
