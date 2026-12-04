# First flash: putting Brightolio on a blank board

For the owner. Board: ESP32-2432S028R ("Cheap Yellow Display"), 2.8 inch. Your board is blank: only the red
power LED lights and the screen stays dark. That is normal for a board with no firmware; it is not broken.
Everything here is paper mode: the board never places a real-money order.

## What you need

- The board, and a USB cable that carries data (a charge-only cable is the most common reason nothing works).
- One of: an Android phone with Chrome and a USB-OTG adapter, or a computer with Chrome or Edge.
- On the 2-USB board (it has a USB-C port too), use the micro-USB port, or a USB-A to USB-C cable.

## Option A: from Admin, no software to install

Admin → Devices → **Flash a board** (Chrome or Edge on a computer; Web Serial with the vendored esptool-js 0.7.1):
1. Once per build: open **Builds**, add the `cyd-merged.bin` (original board) or `cyd2usb-merged.bin` (2-USB board)
   from the "Device firmware" workflow's artifact, with its version, and paste its line from `SHA256SUMS`. The server
   refuses a file whose SHA-256 differs. New builds are **Beta**; **Make stable** when the bench test passes.
2. Plug the board in, pick the board and the build, and press **Connect the board**. Pick the "USB Serial" (CH340)
   port. The page shows the chip and the MAC address and refuses anything that is not an ESP32. If it does not
   connect, hold BOOT, press Connect again, then let go.
3. Press **Write and verify** and confirm. The page checks the download's SHA-256 before writing anything, writes the
   image unchanged at address 0, reads the board back and checks the SHA-256 again, then restarts the board.
4. **Recover** (when a board is stuck or half-written): erases the whole board, Wi-Fi setup and key included, then
   writes the newest stable build the same way.
5. Every write, its result, the chip and the MAC go to the audit log (Admin → Security). Then docs/device/bench-test.md.

## Option B: from a computer (today)

1. Download the firmware: on GitHub, Actions → **Device firmware** → the newest green run on `ai/task-device` → the artifact **brightolio-cyd-firmware**. Unzip it. `SHA256SUMS` lists each file's hash.
2. Check the hashes: on a Mac or Linux `shasum -a 256 -c SHA256SUMS`; on Windows `certutil -hashfile cyd-firmware.bin SHA256` and compare.
3. Install esptool (`pip install esptool`), then with the board plugged in:

   ```
   esptool.py --chip esp32 --baud 460800 write_flash \
     0x1000 cyd-bootloader.bin 0x8000 cyd-partitions.bin 0xe000 boot_app0.bin 0x10000 cyd-firmware.bin
   ```

   Use the `cyd2usb-` files instead for the 2-USB board.
4. If esptool says it can't connect: hold **BOOT**, press and release **RST**, release **BOOT** (download mode), and run it again.
5. Press **RST**. The LED blinks red, green, blue and the colour test appears.

## Recover a board that stopped working

Any board that won't start can be flashed again the same way: download mode (step 4), then step 3 with the
bring-up files. Nothing on the board can be damaged by flashing it again. Admin → Devices → Recover will do
the same from the browser.

Screenshots will be added here once the Admin flashing page is live.
