# Brightolio device: ESP32-2432S028R ("Cheap Yellow Display")

Bring-up firmware for the 2.8 inch CYD board, in paper mode only. Research: docs/device/board-research.md.
Owner steps: docs/device/bench-test.md (and docs/device/first-flash.md once the Admin flashing page is in).

- `include/board.h`: every pin, in one place.
- `include/lgfx_cyd.h`: the board for LovyanGFX (ILI9341, or ST7789 with `-DCYD_PANEL_ST7789`).
- `include/test_pattern.h`: pure logic (the colour test), tested on the computer.
- `src/main.cpp`: step 1, the blink test (RGB LED, backlight, colour bars, serial log at 115200).

Build: `pio run -e cyd` (original board) or `pio run -e cyd2usb` (2-USB board). Tests: `pio test -e native`.
Next steps: the touch test with calibration, then the minimum app (portfolio value, a 5-symbol watchlist, a paper "Buy 1 share" with a confirm step).
