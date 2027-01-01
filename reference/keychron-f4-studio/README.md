# F4 Studio: compiler and firmware build

F4 Studio (`src/`) compiles C programs for the F4 in the page. This folder has the scripts that make its compiler, and the firmware that runs these programs on the F4.

The compiler is LLVM 23.1.5 (Clang, `ld.lld` and `wasm-ld`) as one WebAssembly program. It can make two kinds of programs:

- **ARM**, for the chip in the F4 (Cortex-M4F): the firmware, and the programs that the page sends to the F4.
- **WebAssembly**, for the simulator in the page.

## Files

| File | What it does |
|---|---|
| `build_compiler.sh` | Builds the compiler in WSL, in `~/.cache/f4studio`. Takes about half an hour. |
| `build_compiler.sh site` | Puts the compiler in `src/compiler/`, compressed. |
| `make_arm_math.js` | Makes `src/compiler/arm-math.c`: calculations with `double` and 64-bit numbers, which the chip has no instructions for. |
| `make_platform.sh` | Collects the source files, headers and options of the firmware, and adds the program loader. The QMK folder is only read. |
| `make_platform.sh site` | Also packs them for the page: `src/firmware/source.tar.gz`. |
| `source-readme.txt` | The README in that archive. |
| `loader/` | The program loader: see below. |
| `clang.patch` | Small changes in four files that Clang and its linker need. |
| `f4_libc.c` | The few C library functions that the firmware uses. |
| `build_firmware.js` | Builds the firmware in Node, with the compiler and the worker of the page: `f4.bin` and `f4.elf`. |
| `test_examples.js` | Compiles the examples of the page, for the simulator and for the F4, and tries most of them in the simulator. |
| `test_loader.js` | Runs the program loader in an emulator, without the F4. |
| `page-tests/` | Tests the page itself in Chrome: see [Test the page](#test-the-page). |
| `to-f4.ps1` | Sends a MIDI control from Windows to the program on the F4: see [MIDI](#midi). |
| `claude_code.c` | A program for the F4 that shows with its lights what Claude Code does. |
| `video/` | Makes the video of F4 Studio: see [The video](#the-video). |
| `page.js` | For `test_examples.js`, `test_loader.js` and `build_firmware.js`: takes the text blocks and the compiler worker out of the page. |

## The page

`src/index.html` has the editor, the compiler and the simulator. Its parts are text blocks in that file:

- `f4.h`: the functions that a program can use.
- `f4_runtime.c` and `libc.c`: the code behind these functions, compiled together with each program. They need only nine functions from outside, `f4_host_...`. The simulator has them, and `f4_device.c` has them for the F4.
- `f4_link.h` and `f4.ld`: the memory that a program and the firmware share, and the places of a program in memory. `f4_link.h` is a copy of `loader/f4_link.h`: change both.
- The examples, and the workers of the compiler and the simulator.
- `piano.js`: plays the MIDI of a program in the simulator, in the audio thread of the browser. It is the piano example of FM-1 Studio in JavaScript, without its settings and its free strings. Each message has the time in the program, and sounds 30 ms after it, so the rhythm does not depend on how busy the page is.
- `vibe-rules-text`: the part of the VIBE prompt that is the same for each idea. After it, the page adds all of `f4.h`.

Each example also has a picture in the gallery: the icons and the lights of its keys. That is `LOOKS` in the script of the page, by the name of the example.

The first example, My program, is the code of the user: all code that is not one of the other examples. The page keeps it until it is closed or loaded again.

Test the examples with `node test_examples.js`.

### Test the page

The tests in `page-tests/` open the page in a Chrome without a window, click and type as a user does, and check what happens. They need Node 22 and Chrome. Nothing goes to a real F4.

```bash
node page-tests/all.js
```

This runs all tests, two at a time, and takes about four minutes. You can also run one: `node page-tests/f4.js run`.

| Test | What it checks |
|---|---|
| `simulator.js` | The keys of the simulator, MIDI to the program, the editor, and programs that go wrong. |
| `piano.js` | You hear the MIDI of the simulator: the right notes, the bend, a steady rhythm while the page is busy, and silence after the program. |
| `start.js` | What the page starts with, and that it stores no code and no idea in the browser. |
| `vibe.js` | The gallery, About, VIBE, a file that you drop on the page, and Copy in Output. It also checks that the flow chart in About has the same steps as the Firmware window, and that its words and drawings fit in their boxes. |
| `video.js` | The button Video and its window: the video plays, stops when the window closes, and fits in the page. |
| `vibe_answers.js` | Five programs that an AI wrote with the prompt of VIBE (`answers/`). |
| `f4.js run`, `wrong`, `keep`, `enter` | Run on F4 and Keep on F4, with the real program loader in an emulator. `run`: also MIDI in both directions, and an F4 with an older Studio firmware. `enter`: the Enter key of the F4 must not press a button of the page again. |
| `unplug.js` | The F4 is unplugged between a question of the page and the answer, also while a program is on its way. |
| `firmware.js install`, `wrong`, `again`, `look` | The Firmware window, with a made-up bootloader that is as strict as the real one, and a made-up window for saving a file. `look` also checks the drawing of the reset button. |
| `buttons.js` | No button moves or changes its size, in 19 states and at 8 sizes of the window. The bar in Run on F4 and Keep on F4 fits, and so does the text in Your F4. |
| `look.js desk`, `phone`, `broken`, `nohid` | Everything fits, a phone with two fingers, no compiler, and a browser without WebHID. |
| `flood.js` | How busy the page is when a program prints 1000 lines a second. |
| `live.js https://f4stud.io` | The page online is the same as `src/`, and works. Not part of `all.js`. |

- The four parts of `f4.js` need QEMU and the loader of [Test the loader without the F4](#test-the-loader-without-the-f4). They look for QEMU in `~/.cache/f4studio/qemu/qemu.sh`, in WSL. For another place, set `QEMU`, for example to `qemu-system-arm`.
- The pictures that the tests make are in the folder `f4studio-tests` in the temporary folder of the computer.
- To test another version of the page, set `INDEX` to that `index.html`.

## The video

`src/video/f4studio.mp4` shows F4 Studio in one long take of more than two and a half minutes. The button **Video** of the page plays it. It starts with an F4 that has Keychron's firmware, and shows how the Studio firmware is installed on it. The scripts in `video/` make it:

```bash
node video/make.js
```

This takes about four hours, most of it for drawing the F4. Three programs film at the same time, each a part of the film; for another number, set `FILMS`. It needs Node 22, Chrome with WebGPU, FFmpeg, and Python with `numpy`, `scipy`, `numba` and `pillow`. The captions use the font Segoe UI, so make the video on Windows.

- `node video/make.js quick` makes a rough version with 2 frames a second, to try a change.
- `node video/make.js film edit` does only these steps. The steps are `pictures`, `wood`, `f4`, `moves`, `film`, `edit`, `sound`, `video` and `check`.
- `node video/make.js site` puts the video in `src/video/`.

Everything else goes to the folder `f4studio-video` in the temporary folder of the computer. This needs about 28 GB there.

What you see in the video:

- **The page is the real one**, with its compiler and simulator, in a Chrome without a window. The clock of the page moves one frame at a time, so the video is smooth on a slow computer too. The compiler seems to need about half a second: that time is set in `inpage.js`.
- **The connected F4 is made up.** At first it has Keychron's firmware. With the Studio firmware, it answers the page as the program loader does, checks the program that arrives, and runs the WebAssembly version of it. The keys go down at the moments in `script.js`, which also has the random numbers for the programs: the order of the lights in the game, and calm sparks at the end. Nothing goes to a real F4.
- **The installation is the one of the page**, on the made-up bootloader of the page tests (`usb.js`). It is faster than on a real F4: the page builds the real firmware before the film starts, and the film shows that in two seconds.
- **The list of the browser and the window that saves the copy are drawn** (`windows.js`), because a Chrome without a window does not show them.
- **The windows of the page open and close softly** only in the video: `compose.py` does that.
- **The picture of the F4 is a 3D rendering**, from the front and from above. Its lights follow the program. Without a program, they go through the colours, as QMK does. The table comes from the photo in [reference/photos](../photos/).
- **The AI chat is made up** (`chat.html`), and looks like no real product. No AI answers while the film is made. What the chat types is `page-tests/answers/lights.md`, which an AI wrote before with the prompt of VIBE. The prompt that is pasted is the one that the page copies.

| File | What it does |
|---|---|
| `make.js` | Does all steps. |
| `script.js` | The sequence: what the mouse does, the camera, the captions, and the keys of the F4. |
| `film.js`, `inpage.js` | Film the page and the chat, move their clocks, and play the F4. |
| `windows.js` | The two windows that are not of the page. |
| `chat.html` | The AI chat, in a window to the right of F4 Studio. |
| `render.js`, `f4/`, `wood.py` | Draw the F4 on the table with a path tracer. `f4/moves.js` has the moves of the plug and the toothpick. |
| `moves.py` | Takes the noise out of the pictures of these moves, and of the camera that goes around the F4. |
| `pictures.js` | Draws the captions, the three steps beside the F4, the pointers, the title and the frame of the window. |
| `compose.py`, `look.py` | The edit: put the camera, the captions and the F4 over the filmed page. |
| `sound.py` | Calculates the sound: clicks, keys, and slow music without a beat. |
| `check.py` | Counts the frames, and shows where the picture jumps. |
| `chrome.js` | Starts Chrome and a small web server. |

## Programs on the F4

The page sends a program to the F4 over WebHID, so this works in Chrome and Edge on a computer. The connection is the raw HID connection that VIA uses too. The page only talks to a keypad with the USB name "Keychron F4 Studio": that is the firmware with the program loader. Of an F4 with another name, it only shows which firmware it has. **Run on F4** and **Keep on F4** are then disabled, and **Firmware** is the white button, because that is the next step.

A browser gives a page only the devices that the user chose, and Chrome knows them by their serial number. The F4 has another serial number with the Studio firmware than with Keychron's: the same one, with eight zeros after it. So the user chooses the same F4 once with each firmware, with **Connect**. After that, the page sees it by itself.

- **Run on F4**: the program runs from RAM, until you stop it or unplug the F4.
- **Keep on F4**: the F4 also keeps the program in flash, and starts it when you plug it in. Hold the front right key while you plug in the F4 to skip this once.
- A bar in the button that you clicked shows the steps: compile, send, and the answer of the F4. With **Run on F4**, most programs are there in about a tenth of a second. The bar moves more slowly, so that you can see it, but nothing waits for it.
- While a program runs, the normal key layout and lights are off. After **Stop** they are back.

| Memory | For |
|---|---|
| RAM, first 32 KB | the firmware |
| RAM, 8 KB and 56 KB after that | the stack of the program, and the program with its data |
| Flash, first 128 KB | the firmware |
| Flash, from 128 KB | the kept program |
| Flash, 2 KB from 188 KB | the numbers of `f4_save()`, written at most once in 10 seconds and when a program stops |
| Flash, last 6 KB | the settings of QMK |

Beside the main chip, the simulator shows how much of the 60 KB of flash and of the 56 KB of RAM the program fills. After each build for the simulator, the page also builds the program for the F4, and the linker counts both (`--print-memory-usage`).

A mistake in a program cannot harm the firmware. The program runs in the unprivileged mode of the chip, and the memory protection unit gives it only its own 64 KB of RAM, and the flash to read. When it breaks a rule, divides by zero, or takes longer than half a second in `setup()` or `loop()`, the firmware stops it, releases all keys, and the page tells why.

Any program on the computer that can use the raw HID connection can also send a program to the F4, in the same way as VIA can change the key layout.

### The depth of the keys

Keychron's own code rounds the depth of a key to steps of 1/60 mm, and ignores small changes. That is enough for keys, but not for programs. So the firmware keeps that way for its own keys, and has a second one for programs:

- `sensors.c` measures each sensor eight times in each scan, in place of once. This takes 100 µs, and Keychron's code takes 117 µs for one measurement and a pause.
- Each millisecond, a program gets the average of all measurements since the last one, about 40, without rounding.
- When a key turns back, the depth changes only after 2 steps of the converter: 0.02 mm at the top and 0.003 mm at the bottom. So a key that is held still gives a steady depth.

The firmware calibrates a key by itself when it goes to the bottom and up again. Keychron's code took a key as up after 8 measurements without a rise, which is about 1 ms. A key that only slowed down on its way up could get a wrong zero point. Now it takes 200 measurements, 33 ms (`CAL_SAMPL_CNT`). It can still go wrong when a key goes to the bottom, and is then held very still at less than about 1.6 mm. After two normal presses, or when you plug in the F4 again, the zero point is right again.

These changes are in `loader/loader.patch`. The page ignores the first 0.3 mm of each key (`REST` in `f4_runtime.c`).

### MIDI

For music programs on the computer, the F4 is also a USB MIDI instrument. The loader sends the messages of a program itself, not through QMK:

- A program can send at most 64 messages in one `loop()`. They go to the computer at once, 15 in a packet.
- When no program on the computer listens, the computer takes no packets. The loader then forgets the messages that wait, so that they do not come much later. It never waits for the computer.
- The loader remembers which notes are on. When a program stops, crashes or is replaced, it ends these notes, and resets the controls of the channels that were used. It does the same when the computer starts to listen again.
- The loader also reads what the computer sends, and gives a program at most 64 of these messages before each `loop()`. More than that waits in the two USB buffers of 512 bytes. When these are full, the computer waits, so no message is lost.
- QMK does not read these messages any more. Its own queue has room for only 192 bytes, and loses the rest.
- Without a program, or with a program of before this, the loader reads the messages and forgets them. A program tells in `news` at its start that it has room for them (`F4_HEARS_MIDI`).
- The packets are 512 bytes with high-speed USB, and 64 bytes when the F4 is on an old hub. USB allows no other sizes.

The page can see in the answer to `F4_STATUS` which Studio firmware an F4 has: without MIDI (0), one that sends MIDI (1), one that also receives it (2), or one that also measures the depth finer (3). Older programs run on this firmware too, and new programs run on an older firmware, but then some MIDI messages do not arrive, or the steps of the depth are larger. The page tells the user that the firmware is older, and **Firmware** can then update the F4.

A script on the computer can use this too. In Windows, `to-f4.ps1` gives a MIDI control a value, and the program on the F4 reads it with `f4_control_in()`:

```powershell
.\to-f4.ps1 20 2
```

With the program `claude_code.c` on the F4, control 20 tells what Claude Code does: 1 is that it works, 2 that it waits for you, and 3 that it is ready. Nothing in this repository makes Claude Code send that.

The files in `loader/`:

| File | What it does |
|---|---|
| `f4_loader.c` | The commands of the page, the kept program, the numbers, and the connection with QMK. |
| `f4_sandbox.c` | Runs a function of the program without rights, and always comes back. |
| `f4_link.h` | The memory that a program and the firmware share. |
| `loader.patch` | Small changes in the firmware: 32 KB of RAM, two functions with another name, the USB name, the size of the MIDI packets, and the finer depth of the keys. |
| `test_main.c` | Runs the loader in an emulator: only for `test_loader.js`. |

## Install the firmware from the page

The button **Firmware** opens a window that first compares the two firmwares: Keychron Launcher works only with Keychron's, and programs only with the Studio firmware. From there, it goes to the steps to install the Studio firmware, or to go back. The flow chart in About shows both ways, with the same names for the steps. This uses WebUSB, and the bootloader that is in the chip (`2E3C:DF11`). On Windows, that bootloader needs the WinUSB driver once: see [Make a backup](../keychron-f4-he-8k.md#make-a-backup).

To install:

1. The page reads all 256 KB of the flash. It looks for the USB ID `3434:0464` in what it read, and refuses another keyboard with the same chip. An F4 with incomplete firmware may have no ID: then the page says that it cannot see what it is.
2. The user saves a copy of these 256 KB, for example `f4-keychron-firmware-2026-12-28.bin`. The page reads the file again and compares it. Install does not work before that copy is good. An F4 that already has the Studio firmware needs no copy.
3. It builds the firmware from `firmware/source.tar.gz`, with up to four workers, and checks its SHA-256. This takes about 15 seconds. The archive is the complete source, with the licences.
4. It writes only the sectors of 2 KB that are different, reads all 256 KB again, and compares every byte. The settings and a kept program stay.
5. It starts the firmware.

To go back, the user chooses the copy first. The page shows which firmware is in it, and refuses a copy with the Studio firmware. Then it reads the F4, and does steps 4 and 5 with the copy.

The page never uses the second part of the bootloader (the option bytes of the chip), and never erases the whole chip or unlocks it. When something goes wrong while it writes, the F4 does not start, but its bootloader still works: do the steps again. The browser remembers the name of the good copy until then, and nothing else. What is on the F4 at that moment is saved as `f4-incomplete-firmware-….bin`, and only if the user wants that.

Tested with a simulated bootloader (unplugging at several moments, a wrong byte, another keyboard, a wrong file, a copy that is not good, no driver). Reading, building, writing and checking were also tested on the real F4 in Chrome on Windows. The page put the original firmware of Keychron back, and then installed the Studio firmware on it. The copy that it made in between was identical to the original backup. Not tested: the window of the browser that saves the copy, macOS, Linux, and Edge.

## Build the firmware

First run `../keychron-f4-he-8k-qmk/build.sh studio` (the GCC build with MIDI) and `build_compiler.sh`. Then, in WSL:

```bash
./make_platform.sh site
node build_firmware.js ~/.cache/f4studio/firmware
```

This takes 20 to 30 seconds with 4 workers. These scripts do not write to the keypad.

`build_firmware.js` shows the SHA-256 of the firmware. The page only installs a firmware with the SHA-256 in `FIRMWARE` in `index.html`, so change it there, but only after a test on a real F4.

### Test the loader without the F4

`test_loader.js` needs `qemu-system-arm`. Build the loader with `loader/test_main.c` in place of the rest of the firmware, and run it:

```bash
P=~/.cache/f4studio; OS=lib/chibios/os/common
rm -rf $P/platform-test; cp -r $P/platform $P/platform-test; cp loader/*.[ch] $P/platform-test/w/loader/
printf '%s\n' $OS/startup/ARMCMx/compilers/GCC/{crt0_v7m.S,vectors.S,crt1.c} $OS/ports/ARMv7-M/compilers/GCC/chcoreasm.S $OS/ports/ARMv7-M/chcore.c loader/{f4_loader,f4_sandbox,test_main}.c > $P/platform-test/sources
node build_firmware.js $P/firmware-test 4 $P/platform-test
node test_loader.js qemu-system-arm $P/firmware-test/f4.elf
```

The test sends all examples and a program with 60,000 characters of calculations to the emulator, and compares what they do with the simulator. It also runs 26 programs with mistakes, and tests the transfer, the kept program, the numbers, that no MIDI note stays on, and that MIDI from the computer arrives. The four parts can run at the same time: add `same`, `mistakes`, `keep` or `midi` to the command. The loader, the start-up code and the interrupt code are the real ones. The keys, the USB connection, the lights and the flash are not.

## Results

| | GCC 14.2 | Clang in WebAssembly | with the program loader | and that sends MIDI | and that receives MIDI | and with finer depth |
|---|---|---|---|---|---|---|
| Firmware size | 76,196 bytes | 87,776 bytes | 93,104 bytes | 96,140 bytes | 96,368 bytes | 97,716 bytes |
| RAM for data | 9,664 bytes | 9,204 bytes | 11,388 bytes | 15,416 bytes | 15,416 bytes | 17,048 bytes |
| Deepest stack in an interrupt | 104 bytes | 88 bytes | 88 bytes | not measured | not measured | not measured |
| Deepest stack in the main loop | 644 bytes | 600 bytes | 600 bytes | not measured | not measured | not measured |

The stack numbers follow direct calls only, not calls through function pointers.

The build without the program loader, compared with the GCC build:

- The interrupt tables have the same handlers in the same places.
- All tables and variables with the same name start with the same data. This includes the key layout and the USB descriptions.
- 113 sizes, alignments and positions of data structures are the same, including those of the saved settings.
- There are no double-precision calculations, and nothing unlocks the option bytes of the chip.

The build without the program loader was flashed to the keypad and read back without differences. It starts, Windows sees all its parts, the key layout and the four sensors read correctly, and all four keys and the lights work.

The build with the program loader was also flashed, and read back without differences. Programs run on the real chip: 9,592 bytes arrive in about 60 ms, and ten programs with mistakes were all stopped, as in the emulator. A first build had a fault that all Clang builds before it had too (see "Good to know"): sometimes a `float` changed when an interrupt came. The build of 93,104 bytes has the correction. On the real chip, it gave the right 62,679 characters of calculations in three of three runs. All four keys, the lights, and running and keeping a program from the page work.

The build that sends MIDI, 96,140 bytes, was flashed and read back without differences too. Windows 11 shows it as the MIDI device Keychron F4 Studio, and all other parts are still there. A program that sent 1000 messages a second for 6 seconds lost none. Stop during a chord ended the notes, and after 3 seconds without a listener, no old messages came. The example MIDI pads played with soft and hard presses, and no note stayed on. It also works in a music program.

The build that also receives MIDI, 96,368 bytes, was flashed and read back without differences. A program that sent back everything that it received got 5000 messages at 1000 a second, and 4000 messages that Windows sent in 0.18 seconds: all came back, in the right order. One message there and back takes 1 to 1.5 ms. Without a program, the computer does not wait. A program of before this still ran, and so did a program that was kept before. `to-f4.ps1` changed the lights of `claude_code.c`. The example MIDI lights followed the notes, the chords and control 20 of a script in Windows.

The build with finer depth, 97,716 bytes, was flashed and read back without differences. This is the one that the page installs. A press of 0.65 seconds gave 588 different depths, most of them 0.004 mm apart. Before, a slow press gave about 85, in a simulation with the same code. At rest, the depth of the four keys changed by 0.002 mm at most, and not at all when a key was held still halfway. MIDI, a program of before this, and the kept program work as before. The zero points of all four keys were right after presses with slow releases. In a first build without the change in the calibration, one key got a wrong one.

Not tested: macOS, Linux, an old USB hub, lights that follow a music program, other F4 keypads, and installing this build with the page on a real F4.

## Good to know

- `-fshort-enums` is necessary. GCC gives an enum the smallest type that fits, and Clang does not do that by itself. Without it, the layout of data structures is different.
- `-fno-math-errno` is necessary for programs on the F4. Without it, Clang does not use the square root of the chip alone, but calls `sqrtf()`. In `math.h` of the page that is the same function, so it calls itself, and the result was 0. `test_loader.js same` compares `sqrtf()` on both sides now.
- Clang starts a second program for assembly files, and a page cannot do that. `build_firmware.js` therefore does those files in two runs: first `-E`, then the assembly.
- Clang leaves out `(void) __get_FPSCR();`, because nothing uses the result. ChibiOS does that at the end of each interrupt to make the chip save its FPU registers. Without it, they come back with other values. `clang.patch` has an instruction in its place that Clang keeps. `test_loader.js` finds this fault, because most interrupts in `test_main.c` do not use the FPU.
- QMK compiles `board.c` with an option of its own (`init_hooks.h`). `make_platform.sh` copies it.
