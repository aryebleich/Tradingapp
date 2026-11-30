# Bench test: the steps CI can't run (for the owner, with the board in hand)

Board: ESP32-2432S028R ("Cheap Yellow Display"). Firmware: device/esp32-cyd/ (branch `ai/task-device`).
Before you start: a USB cable that carries data (not a charge-only cable). On the 2-USB board, use the
micro-USB port, or a USB-A to USB-C cable (a C-to-C cable won't power it).

## Step 1: the computer sees the board

1. Plug the board in. The red power LED on the back lights up (it already does on your board).
2. On Windows, Device Manager → Ports should show **USB-SERIAL CH340 (COMx)**; on a Mac `ls /dev/cu.*` shows `cu.usbserial-…` or `cu.wchusbserial…`; on Linux `ls /dev/ttyUSB*`. In Chrome, Admin → Devices → Flash will list it when you press Connect.
3. If nothing appears: try another cable first (most failures are charge-only cables), then install the CH340 driver from the chip maker (WCH). Write down whether it says CH340 or CP210x.

## Step 2: flash the blink test and check the screen

1. Flash the `cyd` build (the original micro-USB board): Admin → Devices → Flash (once that page is live), or from a computer with PlatformIO: `cd device/esp32-cyd && pio run -e cyd -t upload`.
   - If the upload can't connect: hold **BOOT**, press and release **RST**, release **BOOT**, then try again (this is download mode).
2. After it restarts you should see, in this order:
   - the RGB LED on the front blinks **red, green, blue** (about a second);
   - the screen lights up and shows a header "Brightolio bring-up 0.1.0-bringup" and the display type;
   - eight bars, top to bottom: **red, green, blue, white, yellow, cyan, magenta, black**, each with its name.
3. Open the serial monitor at **115200** baud (`pio device monitor`, or Admin → Devices → Flash → Log). It prints the chip, flash size (4194304 bytes), the MAC address, every pin, and "alive" every 5 seconds.

| What you see | What it means | What to do |
| --- | --- | --- |
| Everything as above | The board works | Note the MAC, go on to the touch test |
| LED blinks, serial prints, screen stays dark | The backlight is on another pin | Tell Claude "backlight dark"; the next build tries GPIO 27 |
| Colours wrong (e.g. the "red" bar is cyan) or the picture is noise | Your board is the 2-USB revision (ST7789) | Flash the `cyd2usb` build instead |
| Nothing on serial, no LED | The upload didn't happen | Repeat step 2.1 with download mode |

## What to send back

The display line ("ILI9341" or "ST7789"), which build looked right, the flash size and the first three bytes of the MAC (the rest is not needed). Never send a token or password.

## Step 3: the touch test and calibration

1. On the colour screen, **tap anywhere**. The touch test opens ("Touch test: touch anywhere").
2. Touch and drag: a green line shows `raw x,y` (the touch chip's own numbers) and `screen x,y` (pixels), and a cyan cross follows your finger. The serial log prints the same about four times a second.
3. Tap **Calibrate**. A yellow cross appears near each corner in turn (top-left, top-right, bottom-right, bottom-left): tap its centre, with a fingernail or a stylus for accuracy.
4. After the fourth tap it says **"Calibration saved"** (kept on the board through restarts), or **"Try again"** if a tap was too far off; the old calibration then stays.
5. Check: touch the four corners and the middle; the cross should land under your finger within a few pixels.

| What you see | What it means | What to do |
| --- | --- | --- |
| Nothing happens when you tap | No touch readings | Note it; tell Claude "touch dead" (the touch pins or the IRQ line differ on your board) |
| The cross moves the wrong way (left-right or up-down swapped) | The panel is mounted rotated | Calibrate refuses swapped taps; tell Claude which way it moves |
| "Try again" every time | Taps too far from the cross | Use a stylus and tap the exact centre |

## Step 0 (optional): can your phone flash the board?

Flashing from an Android phone is possible but not proven for this board: Chrome on Android reaches the CH340
through WebUSB (esptool-js with its web-serial-polyfill), and some phones or Chrome versions don't see it.
1. Connect the board to the phone with a USB-OTG adapter and a data cable.
2. Open Admin → Devices → Flash in Chrome (once that page is live) and press Connect.
3. If the phone lists "USB Serial" (or CH340), the phone can flash it. If nothing appears, use a computer with Chrome, or esptool (docs/device/first-flash.md option B), and tell Claude the phone model and Chrome version.
