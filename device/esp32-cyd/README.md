# Brightolio device: ESP32-2432S028R ("Cheap Yellow Display")

Bring-up firmware for the 2.8 inch CYD board, in paper mode only. Research: docs/device/board-research.md.
Owner steps: docs/device/bench-test.md (and docs/device/first-flash.md once the Admin flashing page is in).

- `include/board.h`: every pin, in one place.
- `include/lgfx_cyd.h`: the board for LovyanGFX (ILI9341, or ST7789 with `-DCYD_PANEL_ST7789`).
- `include/test_pattern.h`: pure logic (the colour test), tested on the computer.
- `include/touch_cal.h`: pure logic (the touch calibration fit and its check), tested on the computer.
- `src/main.cpp`: step 1, the blink test (RGB LED, backlight, colour bars, serial log at 115200); step 2, the touch test (tap the colour screen) with a 4-point calibration saved on the board.

Build: `pio run -e cyd` (original board) or `pio run -e cyd2usb` (2-USB board). Tests: `pio test -e native`.
- `include/app_logic.h`: pure logic of the app (money text, the watchlist, the buy flow with its confirm step, the serial setup commands, the touch layout), tested on the computer.
- `include/roots.h`: the root certificates the app trusts (Let's Encrypt ISRG X1 and X2, ZeroSSL's USERTrust RSA and ECC), made by `tools/make_roots.sh` from the computer's Mozilla CA store with their SHA-256 fingerprints. There is no insecure mode.
- `src/app.cpp`: the app (firmware 0.2.0): home with the paper value, cash and 5 watchlist prices (refreshed every 30 seconds), tap a symbol for "Buy 1 share", then a confirm screen; only the confirm screen sends, once.

## Set up the app

1. On Brightolio, open Settings → Devices and add a device. Copy its key (it starts with `bdv_`); it is shown once, and you can revoke it there at any time.
2. Connect the board by USB and open a serial monitor at 115200 baud (`pio device monitor`, or the Admin flashing page once it is in).
3. Type, one line at a time:
   - `wifi "Your network" yourpassword` (a 2.4 GHz network; the ESP32 has no 5 GHz)
   - `token bdv_...`
   - optional: `server https://app.brightolio.com` (https only)
4. The board restarts into the app. `show` prints the setup (lengths only for the password and key), `test` tries one HTTPS call, `forget` removes the Wi-Fi and the key.

Hold a finger on the screen while powering on to open the bring-up tests (colours, touch, calibration) again.
Paper only: the server fixes the device to the practice account, and the device has no other order.
