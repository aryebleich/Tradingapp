// Pins of the ESP32-2432S028R ("Cheap Yellow Display"), from docs/device/board-research.md.
// One place for every pin, so the hardware code and the tests read the same numbers.
#pragma once

namespace board {
// Display (HSPI)
constexpr int TFT_SCLK = 14, TFT_MOSI = 13, TFT_MISO = 12, TFT_CS = 15, TFT_DC = 2, TFT_RST = -1;
constexpr int TFT_BACKLIGHT = 21;          // most sources; one report says 27 (bench test step 2)
constexpr int TFT_WIDTH = 240, TFT_HEIGHT = 320;
// Touch: XPT2046 on its own SPI pins (VSPI)
constexpr int TOUCH_SCLK = 25, TOUCH_MOSI = 32, TOUCH_MISO = 39, TOUCH_CS = 33, TOUCH_IRQ = 36;
// SD card (VSPI pins; not used by the bring-up firmware, see the research note)
constexpr int SD_SCK = 18, SD_MOSI = 23, SD_MISO = 19, SD_CS = 5;
// RGB LED, active low: LOW turns a colour on
constexpr int LED_R = 4, LED_G = 16, LED_B = 17;
constexpr int LDR = 34, SPEAKER = 26, BOOT_BUTTON = 0;
constexpr int SERIAL_BAUD = 115200;
}  // namespace board
