# F4 Studio

[F4 Studio](https://f4stud.io) is a web app for writing small C programs for the Keychron F4 HE 8K, a keypad with four
magnetic keys. A program can send keys, text and mouse movements, react to how deep each key is, and control the light
below each key. The compiler and a simulator run in the page, so you can try a program without the keypad.

[![F4 Studio: examples at the top, the code below them, and the simulator with a pressed key on the right](reference/photos/f4-studio.png)](https://f4stud.io)

## Start

1. Open [f4stud.io](https://f4stud.io), and choose an example at the top. It starts at once.
2. Hold a key of the simulator. The lower you hold it, the deeper it goes.
3. Change the code, and click Run or press Ctrl + Enter.

If you prefer to let an AI write the program, click VIBE. It turns your idea into a prompt for an AI. Copy the answer of
the AI and paste it in the page, and your program starts.

The page does not store your code, and does not send it to a server. To keep it, click Download.

## On a real F4

You need Chrome or Edge on a computer, and the Studio firmware on the F4. The Firmware button installs it, at your own
risk. It first saves a copy of everything that is on the F4, so that you can go back.

- **Run on F4** starts your program, until you stop it or unplug the F4.
- **Keep on F4** also starts it each time you plug in the F4, on any computer.

This was tested on one F4 HE 8K, with Chrome on Windows 11. It was not tested on macOS or Linux.

## Run the page on your own computer

There is nothing to build, but the page needs a web server: it does not work when you open it as a file. For example,
with Python:

```bash
git clone https://github.com/TimSamshuijzen/f4studio.git
cd f4studio
python -m http.server 8000 --directory src
```

Then open <http://localhost:8000>.

## What is in this repository

| Place                                                               | Contents                                                                        |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| [src](src/)                                                         | The app. Every push to `main` puts this folder online.                          |
| [reference/keychron-f4-studio](reference/keychron-f4-studio/)       | How to build the compiler and the firmware, and the tests                       |
| [reference/keychron-f4-he-8k.md](reference/keychron-f4-he-8k.md)    | The keypad itself: its chip and pins, how to open it, make a backup and restore |
| [reference/keychron-f4-he-8k-qmk](reference/keychron-f4-he-8k-qmk/) | A version of the keyboard firmware QMK for the F4                               |

## Licence

The licence of F4 Studio is the [GPL, version 3](LICENSE).

The page also has work of others in it. The compiler is Clang from LLVM, built with Emscripten and musl: see
[their licences](src/compiler/licences/). The Studio firmware uses QMK and ChibiOS, also with the GPL as licence:
[its source](src/firmware/source.tar.gz).

F4 Studio is an independent project. It is not made by Keychron.
