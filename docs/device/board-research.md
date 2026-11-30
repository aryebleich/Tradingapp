# ESP32-2432S028R ("Cheap Yellow Display") board research

Written 2026-11-30 by Claude (device stream, branch `ai/task-device`). Sources at the end, read on 2026-11-30.
Where they disagree, the note says so; the bench test (docs/device/bench-test.md) settles it on the owner's board.

## What the board is

| Part | Value | Confidence |
| --- | --- | --- |
| Module | ESP32-WROOM-32 (ESP32-D0WD, dual-core Xtensa LX6, 240 MHz, Wi-Fi and Bluetooth) | All sources agree |
| Flash | 4 MB (no PSRAM) | All sources agree |
| USB-serial chip | CH340 (CH340C on most boards) | Most sources; a few sellers' listings name a CP2102. Bench test step 1 reads it from the computer's device list |
| USB connector | Micro-USB on the original board. A newer "2-USB" revision has both a micro-USB and a USB-C port | Agreed. The 2-USB board's USB-C port reportedly has no CC resistors, so it is powered only by a USB-A to USB-C cable, not C-to-C |
| Buttons | BOOT (GPIO 0) and RST (EN) | Agreed |
| Display | 2.8 inch, 240 × 320, ILI9341 on the original board; ST7789 on the 2-USB revision (needs colour inversion) | Agreed that the controller depends on the revision |
| Touch | Resistive, XPT2046 | Agreed for the ...028R ("R" = resistive) |

## Pins (original micro-USB board)

| Function | GPIO | Bus |
| --- | --- | --- |
| Display SCLK / MOSI / MISO | 14 / 13 / 12 | HSPI |
| Display CS / DC / RST | 15 / 2 / not wired (tied to EN) | HSPI |
| Backlight | 21 (PWM) | — |
| Touch CLK / MOSI / MISO | 25 / 32 / 39 | its own SPI (VSPI in most examples) |
| Touch CS / IRQ | 33 / 36 | — |
| SD card SCK / MOSI / MISO / CS | 18 / 23 / 19 / 5 | VSPI |
| RGB LED red / green / blue | 4 / 16 / 17, active low (LOW = on) | — |
| Light sensor (LDR) | 34 (analog) | — |
| Speaker connector | 26 | — |

**Disagreements to test on the board**
- Backlight: every reference above gives GPIO 21; one forum report found GPIO 27 on a board sold as a CYD. The firmware's first screen says which pin it used, and bench test step 2 covers a dark screen.
- The 2-USB revision: some sources say the pins are the same as the original and only the controller differs; one says the connections changed. The firmware has a second build (`cyd2usb`) with the ST7789 and inversion; if the colour test shows wrong colours or a garbled image on one build, flash the other.
- Touch and SD both appear on "VSPI" in examples, with different pins. One hardware SPI host can't serve both pin sets at once, so the bring-up firmware uses touch on VSPI and leaves the SD card for later.

## Library choice

| | LovyanGFX | TFT_eSPI | The common CYD examples |
| --- | --- | --- | --- |
| Setup | The board is described in code (one config class); nothing to edit inside the library | Pins go in the library's own User_Setup.h, which is easy to lose on an update | TFT_eSPI with a copied User_Setup.h |
| Touch | XPT2046 built in, on its own SPI pins, with calibration helpers | Its touch code expects touch on the display's SPI bus; on the CYD a second library (XPT2046_Touchscreen) is used | TFT_eSPI + XPT2046_Touchscreen |
| Speed | DMA transfers, fast fills and sprites | Fast, DMA on ESP32 too | Same as TFT_eSPI |
| Both display revisions | Choose Panel_ILI9341 or Panel_ST7789 and inversion in the config | A different User_Setup per revision | A separate setup file per revision |
| License | FreeBSD (BSD-2-Clause style) | Mostly FreeBSD, some parts MIT and BSD | Varies per example |

**Recommendation: LovyanGFX.** The whole board description lives in our own code (device/esp32-cyd/include/board.h and the LGFX class), touch works on its separate pins without a second library, the two display revisions are a one-line difference, and the license is permissive. TFT_eSPI is a fine fallback if a later feature needs one of its examples.

## Restoring the factory firmware

- There is no official factory image for the ESP32-2432S028R from Espressif; the boards are made by Sunton (Shenzhen Jingcai Intelligent) and resold under many names. Some sellers ship a demo `.bin` set (bootloader at 0x1000, partitions at 0x8000, boot_app0 at 0xe000, the app at 0x10000), as Elecrow documents for its similar 2.8 inch board. If the owner's seller offers one, it can be written the same way as our firmware.
- The owner's board is blank (no image at all: only the power LED lights, the screen stays dark), so there is nothing to "restore"; the board needs its first image. Our bring-up firmware is that image, and Admin → Devices → Recover writes it again on a broken board.
- The standard way to write any image: put the ESP32 in download mode (hold BOOT, press and release RST, release BOOT; the CH340's DTR/RTS lines usually do this automatically), then write with esptool (`esptool.py --chip esp32 --baud 460800 write_flash 0x1000 bootloader.bin 0x8000 partitions.bin 0xe000 boot_app0.bin 0x10000 firmware.bin`), Espressif's Flash Download Tool, or a browser tool built on esptool-js (what Admin → Devices → Flash will use).

## Sources (read 2026-11-30)

- Random Nerd Tutorials, "ESP32 Cheap Yellow Display (CYD) Pinout (ESP32-2432S028R)": https://randomnerdtutorials.com/esp32-cheap-yellow-display-cyd-pinout-esp32-2432s028r/
- Random Nerd Tutorials, "Getting Started with ESP32 Cheap Yellow Display Board": https://randomnerdtutorials.com/cheap-yellow-display-esp32-2432s028r/
- Mischianti, "ESP32-2432S028 (Cheap Yellow Display): pinout, datasheet, schema and specs": https://mischianti.org/esp32-2432s028-cheap-yellow-display-high-resolution-pinout-datasheet-schema-and-specs
- witnessmenow, ESP32-Cheap-Yellow-Display (community documentation and examples), via its docs index: https://docsearch.algolia.com/mcp/docs/repo/witnessmenow/esp32-cheap-yellow-display
- atomic14, "ESP32 Cheap Yellow Display (CYD)": https://www.atomic14.com/esp32/boards/esp32-2432s028r/
- Larry Bank (bitbank), "More CYDs (Cheap Yellow Displays), Less Frustration" (the revisions and their controllers): https://bitbanksoftware.blogspot.com/2024/06/more-cyds-cheap-yellow-displays-less.html
- rzeldent, platformio-espressif32-sunton (board definitions for Sunton boards): https://github.com/rzeldent/platformio-espressif32-sunton
- Apache NuttX, ESP32-2432S028 board page: https://nuttx.apache.org/docs/13.0.0/platforms/xtensa/esp32/boards/esp32-2432S028/index.html
- Arduino forum, "TZT ESP32 2.4\" LCD w/ touchscreen" (the backlight on GPIO 27 report): https://forum.arduino.cc/t/tzt-esp32-2-4-lcd-w-touchscreen/1270830
- Elecrow forum, installing the factory demo with the Flash Download Tool (file offsets): https://forum.elecrow.com/discussion/510/how-to-install-the-factory-demo-firmware-with-flash-download-tool
- Espressif, Flash Download Tool user guide: https://docs.espressif.com/projects/esp-test-tools/en/latest/esp32/production_stage/tools/flash_download_tool.html
- Espressif FAQ, firmware update: https://docs.espressif.com/projects/esp-faq/en/latest/development-environment/firmware-update.html
- LovyanGFX: https://github.com/lovyan03/LovyanGFX · TFT_eSPI: https://github.com/Bodmer/TFT_eSPI
