# The Keychron F4 HE 8K

What is inside this keypad, how to open it, how to make a backup of its firmware, and how to put other firmware on it.

You do not need this page to use [F4 Studio](https://f4stud.io). Its Firmware button makes a backup, installs the Studio
firmware, and can put the backup back, all in the browser. Only the [driver for Windows](#make-a-backup) is the same.
Keychron Launcher does not work with the Studio firmware. With the backup back on the F4, it works again.

- [The chip](#the-chip)
- [Open the keypad](#open-the-keypad)
- [Start the bootloader](#start-the-bootloader)
- [Make a backup](#make-a-backup)
- [Restore a backup](#restore-a-backup)
- [Pins](#pins)
- [Options for new firmware](#options-for-new-firmware)
- [A QMK build](#a-qmk-build)
- [Still unknown](#still-unknown)

## The chip

The keypad has one main chip, an Artery AT32F405RCT7-7. The CPU and the memory are both inside it.

| Item  | Value                                    | Where this comes from                                  |
| ----- | ---------------------------------------- | ------------------------------------------------------ |
| Chip  | Artery AT32F405                          | Bootloader USB ID, and the text `AT32F405` in firmware |
| Model | AT32F405RCT7-7                           | Keychron's specifications; the 64-pin package fits     |
| CPU   | ARM Cortex-M4F, up to 216 MHz            | [Artery][artery]                                       |
| Flash | 256 KB, as 128 blocks of 2 KB            | Reported by the chip's own bootloader                  |
| SRAM  | 102 KB (96 + 6 KB)                       | [Artery][artery]                                       |
| USB   | High speed, for polling at up to 8000 Hz | [Artery][artery] and Keychron's specifications         |

There is no printed marking on the chip. The firmware can also use a small external memory chip (see [Pins](#pins)), but
no such chip was recognised on the boards.

## Open the keypad

This is only needed to look at the boards. For a backup or other firmware, the keypad can stay closed.

1. Unplug the keypad.
2. Pull off the keycaps and the switches. The metal plate has no screws on top. The three round marks on it are the
   heads of threaded posts.
3. Peel off the rubber pad on the bottom, and take the boards out of the case.
4. Unplug the two boards from each other. Two plug-in connectors join them: JP1 with 6 pins and JP2 with 8 pins.

![The two boards of the keypad, unplugged and side by side on a table](photos/keychron-f4-he.jpg)

The board on the right has the main chip, and four pads for a debug probe, labelled `V`, `GND`, `SWDIO` and `SWCLK`. The
board on the left has the four lights and the sensors, and is fixed to the metal plate.

## Start the bootloader

The bootloader is a small program in the chip that can read and write its flash over USB. According to the
[QMK documentation][qmk-docs], it cannot be changed or erased. So you can always go back to it, also when the firmware
does not work.

1. Unplug the keypad.
2. Hold the reset button with a wooden toothpick. It is under the small hole in the plate, between the two front keys
   (`LD3` and `LD4`).
3. Plug the keypad in, and let go of the button.

The keys do not work now. The USB ID shows in which mode the keypad is:

| Mode       | USB ID      | Name                |
| ---------- | ----------- | ------------------- |
| Normal     | `3434:0464` | `Keychron F4 HE 8K` |
| Bootloader | `2E3C:DF11` | `DFU in FS Mode`    |

`2E3C:DF11` is the ID of the factory bootloader in Artery's AT32 chips. This is also how the chip was identified.

To go back to normal mode, unplug the keypad and plug it in again without the reset button.

With the Studio firmware or the [QMK build](#a-qmk-build), you can hold the back left key in place of the reset button.
This also clears the settings of that firmware.

## Make a backup

These steps are for Windows. The commands only read the chip, which is not locked against reading.

1. [Start the bootloader](#start-the-bootloader).
2. The first time, install the WinUSB driver for `2E3C:DF11` with [Zadig 2.9][zadig]. This driver only affects
   bootloader mode.
3. In PowerShell, set where `dfu-util` is, and list the memory of the chip. This is the copy of `dfu-util` that comes
   with the Arduino IDE.

   ```powershell
   $dfu = "$env:LOCALAPPDATA\Arduino15\packages\arduino\tools\dfu-util\0.10.0-arduino1\dfu-util.exe"
   & $dfu -d 2E3C:DF11 -l
   ```

4. Copy the whole flash twice, and compare the two copies. Their hashes must be the same.

   ```powershell
   & $dfu -d 2E3C:DF11 -a 0 -s 0x08000000:262144 -U f4-he-8k-full-flash-256KB.bin
   & $dfu -d 2E3C:DF11 -a 0 -s 0x08000000:262144 -U second-copy.bin
   Get-FileHash f4-he-8k-full-flash-256KB.bin, second-copy.bin
   ```

5. Copy the option bytes, which hold the chip's configuration. They are for reference only.

   ```powershell
   & $dfu -d 2E3C:DF11 -a 1 -s 0x1FFFF800:512 -U f4-he-8k-option-bytes.bin
   ```

### The backup of this project

The notes about it are in [keychron-f4-he-8k-backup](keychron-f4-he-8k-backup/). The two `.bin` files are not in this
repository, because they hold Keychron's firmware.

| File                            | Contents                                           |
| ------------------------------- | -------------------------------------------------- |
| `f4-he-8k-full-flash-256KB.bin` | The whole flash, from `0x08000000` to `0x0803FFFF` |
| `f4-he-8k-option-bytes.bin`     | The option bytes, for reference only               |
| `README.txt`                    | Short restore notes                                |

SHA-256 of the full flash file: `E0C19343644914AC9614CD45AFECAE10047FCAFB4A81934A10BB1014C51A0E32`. The file also has
the saved settings, so the hash of another keypad is different.

What the flash contains:

| Offset                 | Size   | Contents                                          |
| ---------------------- | ------ | ------------------------------------------------- |
| `0x00000` to `0x197FF` | 102 KB | The firmware, with build date 2026-08-04 12:22:16 |
| `0x1E800` to `0x1FFFF` | 6 KB   | The saved settings                                |
| Everything else        | 148 KB | Empty                                             |

## Restore a backup

Before you start:

- Use a backup only for the keypad that it came from.
- Do not write the option bytes back.
- Do not use the `unprotect` or `mass-erase` options of `dfu-util`. They erase the flash.

[Start the bootloader](#start-the-bootloader), then run this in the folder of the backup:

```powershell
$dfu = "$env:LOCALAPPDATA\Arduino15\packages\arduino\tools\dfu-util\0.10.0-arduino1\dfu-util.exe"
& $dfu -d 2E3C:DF11 -a 0 -s 0x08000000:leave -D f4-he-8k-full-flash-256KB.bin
```

This was tested on a keypad that still had its original firmware. The backup was written without errors, and the flash
was read back and was identical to the file. The keypad then started in normal mode, and all four keys and lights
worked.

The backup has also replaced other firmware: the page of F4 Studio put it back in place of the Studio firmware, and read
it back without differences. The keypad started by itself with the original firmware. A copy that the page then made was
identical to the backup.

## Pins

These pins come from reading the firmware. They have not been measured on the boards, but the keys and lights work with
the [QMK build](#a-qmk-build), which uses the sensor pins and the two light pins from these tables.

They were found in three steps:

1. The firmware from the backup was disassembled with `arm-none-eabi-objdump`, which also comes with the Arduino IDE.
2. The code was compared with Keychron's published source for its other magnetic keyboards, in
   [Keychron's version of QMK][qmk]. The firmware of the F4 is built from much of the same code.
3. Every pin that the firmware sets up was listed.

The keys form a grid of 2 by 2. Left and right are as seen from the side with the Keychron logo, and the front row is
the one nearest to the logo.

| Key         | Row, column | Light     | Sensor pin | ADC1 channel | Default key |
| ----------- | ----------- | --------- | ---------- | ------------ | ----------- |
| Back left   | 0, 0        | 0 (`LD1`) | `PB0`      | 8            | Keypad 1    |
| Back right  | 0, 1        | 1 (`LD2`) | `PA3`      | 3            | Keypad 2    |
| Front left  | 1, 0        | 2 (`LD3`) | `PA5`      | 5            | Keypad 3    |
| Front right | 1, 1        | 3 (`LD4`) | `PA4`      | 4            | Keypad 4    |

Each sensor has its own pin, so the firmware does not have to switch between rows or columns.

| Function              | Pins                      | Details                                                                  |
| --------------------- | ------------------------- | ------------------------------------------------------------------------ |
| Light data            | `PA7`                     | Four WS2812-type lights in one chain, order green-red-blue, sent by SPI1 |
| Light power           | `PB3`                     | High is on, low is off                                                   |
| External memory (I2C) | `PA8` clock, `PC9` data   | I2C3, address `0x51`, addresses of 2 bytes                               |
| External memory lock  | `PA9`                     | Low while writing                                                        |
| Unclear               | `PB12` to `PB15`          | Outputs, always low                                                      |
| Unclear               | `PC6`, `PC7`, `PC8`       | Outputs for the Windows, Mac and Caps Lock lights on other keyboards     |
| Debug                 | `PA13` data, `PA14` clock | The standard pins for `SWDIO` and `SWCLK`; not set up by the firmware    |

In Keychron's published code, the external memory holds the calibration of the sensors, with a second copy in the saved
settings. The backup does not include the external memory.

## Options for new firmware

| Option                           | Notes                                                                                                            |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Studio firmware                  | The [QMK build](#a-qmk-build) below, with a loader for programs. The page of [F4 Studio][f4-studio] installs it. |
| [Keychron Launcher][launcher]    | Changes keys, macros and switch settings in the browser. Needs Keychron's own firmware.                          |
| [Keychron's version of QMK][qmk] | Supports the AT32F405 and magnetic switches. See [below](#a-qmk-build).                                          |
| [libhmk][libhmk]                 | Supports the AT32F405 at 8000 Hz, but not the lights.                                                            |
| Own firmware                     | With Artery's tools or TinyUSB.                                                                                  |

[MKF][mkf], Keychron's open-source firmware for magnetic keyboards, is not an option. It is made for a different family
of chips.

## A QMK build

The F4 is not in Keychron's version of QMK, so a version for it was made. The files are in
[keychron-f4-he-8k-qmk](keychron-f4-he-8k-qmk/).

| File                         | Contents                                                         |
| ---------------------------- | ---------------------------------------------------------------- |
| `f4_he_8k`                   | The code for the F4. The keys are in `keymaps/default/keymap.c`. |
| `keychron-shared-code.patch` | Three small changes that the F4 needs in Keychron's shared code  |
| `build.sh`                   | Compiles the firmware in WSL. It does not touch the keypad.      |
| `f4_he_8k/keymaps/studio/`   | The same keys, with MIDI: only for the firmware of F4 Studio.    |
| `f4-he-8k-qmk.bin`           | The compiled firmware, 76 KB                                     |

Keychron's code reads the sensors through a shift register, which the F4 does not use. The new code in `sensors.c` reads
the four pins directly.

The keys:

| Key         | Sends       | Use                                       |
| ----------- | ----------- | ----------------------------------------- |
| Back left   | Esc         | Stop                                      |
| Back right  | Shift + Tab | Switch the permission mode in Claude Code |
| Front left  | Windows + H | Start dictation in Windows                |
| Front right | Enter       | Accept                                    |

Differences from the original:

- It has no game controller mode.
- It does not have the newer switch modes of the original, because Keychron has not published their code.
- It does not have the original's shortcuts for holding two keys for 3 seconds (lights on or off, and factory reset).
- Holding the back left key while plugging in clears the settings of this build and starts the bootloader.
- It reads the calibration from the external memory, but never writes to it.
- It saves its settings in the last 6 KB of the flash. The saved settings of the original stay where they are.

### Put it on the keypad

Before you start:

- [Make a backup](#make-a-backup), so that you can go back. You do this at your own risk.
- This firmware is only for the F4 HE 8K.

[Start the bootloader](#start-the-bootloader), then run this in the folder of the build:

```powershell
$dfu = "$env:LOCALAPPDATA\Arduino15\packages\arduino\tools\dfu-util\0.10.0-arduino1\dfu-util.exe"
& $dfu -d 2E3C:DF11 -a 0 -s 0x08000000:leave -D f4-he-8k-qmk.bin
```

To go back to the original, [restore the backup](#restore-a-backup).

To change the keys, edit `keymap.c`, run `build.sh` and put the new file on the keypad. This time, start the bootloader
with the back left key, not with the reset button. The build also keeps the keys in its settings, and only replaces them
when the build date is another day. Holding the back left key clears those settings.

### What was checked

Before it was put on the keypad:

- The chip's clock, the lights, the sensor converter and the external memory are set up in the same way as in the
  original.
- The USB name is `Keychron F4 HE 8K QMK`. The USB ID is the same as in the original, and so are the descriptions of the
  keyboard, mouse, Launcher and console interfaces.
- The code for the sensors was run on a PC with simulated sensor values. Each key worked alone and together with the
  others, and was pressed at about 1.7 mm.

On the keypad:

- The flash was read back, and was identical to the file.
- It starts, and Windows shows it as `Keychron F4 HE 8K QMK`.
- With no key pressed, the four sensors give values from 3051 to 3092. The original firmware expects about 3059.
- All four keys and lights work.

These checks were done with the first version, in which the keys sent keypad 1 to 4. The version with the keys above was
also read back and was identical, and all four new keys work.

## Still unknown

- Whether the Keychron Launcher accepts the QMK build.
- Whether the external memory chip is on the boards. The QMK build found no calibration in it.
- Where Keychron publishes the source code or a firmware file for the F4. Neither was found in its GitHub repositories
  or on its [firmware page][firmware-page].

[artery]: https://www.arterychip.com/en/product/AT32F405.jsp
[f4-studio]: https://f4stud.io
[firmware-page]: https://www.keychron.com/pages/firmware-and-json-files-of-the-keychron-he-series-keyboards
[launcher]: https://launcher.keychron.com
[libhmk]: https://github.com/peppapighs/libhmk
[mkf]: https://github.com/Keychron/MKF
[qmk]: https://github.com/Keychron/qmk_firmware
[qmk-docs]: https://github.com/qmk/qmk_firmware/blob/master/docs/flashing.md
[zadig]: https://github.com/pbatard/libwdi/releases
