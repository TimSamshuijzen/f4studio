// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// test_examples.js - takes f4.h, the library and the examples out of the page (src/index.html), compiles them
// with the compiler of the page, for the simulator and for the chip of the F4, and tries most of the examples.
//
//   node test_examples.js
'use strict';
const { examples, FOUR_KEYS, startCompiler, check, finish } = require('./page.js');

// Runs a program, as the simulator worker does, and keeps the reports to the computer.
class F4 {
  constructor(made) {
    this.sent = [];
    this.lights = [];
    this.travel = [0, 0, 0, 0];
    const bytes = (at, length) => new Uint8Array(this.program.memory.buffer, at, length);
    this.program = new WebAssembly.Instance(new WebAssembly.Module(made), { f4: {
      keys: (modifiers, at) => this.sent.push([modifiers, ...bytes(at, 6)].filter((value, index) => !index || value).join(' ')),
      media: (usage) => this.sent.push(`media ${usage}`),
      mouse: (buttons, right, down, scroll) => this.sent.push(`mouse ${buttons} ${right} ${down} ${scroll}`),
      light: (key, colour, level) => { this.lights[key] = [colour, level]; },
      text: () => {}, random: () => 0, save: () => {}, load: () => 0,
    } }).exports;
    this.program.start();
  }
  run(ms, target) {
    for (; ms > 0; ms--) {
      this.travel = this.travel.map((mm, key) => mm + Math.sign(target[key] - mm) * Math.min(0.06, Math.abs(target[key] - mm)));
      this.program.ms(...this.travel);
    }
  }
  press(key, mm) {  // gives what was sent
    this.sent = [];
    this.run(150, [0, 1, 2, 3].map((one) => (one === key ? mm : 0)));
    this.run(100, [0, 0, 0, 0]);
    return this.sent;
  }
}

(async () => {
  const compile = await startCompiler();
  const programs = {};
  for (const { name, text } of examples) {
    for (const forF4 of [false, true]) {
      const { messages, made } = await compile(text, forF4);
      check(`${name}, for the ${forF4 ? 'F4' : 'simulator'}`, [messages, Boolean(made)], [[], true]);
      if (!forF4) programs[name] = made;
    }
  }
  const { made, memory: { flash, ram } } = await compile(examples[0].text, true);
  check('the linker counts the flash and the RAM', [flash[0], flash[1], ram[0] > flash[0], ram[1]], [made.length, 60 * 1024 - 16, true, 56 * 1024]);
  const big = await compile('#include "f4.h"\nint big[15000];\nvoid loop(void) { big[f4_random(15000)]++; }\n', true);
  check('too big for the F4', [big.made, big.memory.ram[0] > 60000, big.memory.flash[0] > 0], [null, true, true]);
  let f4 = new F4((await compile(FOUR_KEYS)).made);
  check('Esc', f4.press(0, 3.5), ['0 41', '0']);
  check('Shift+Tab', f4.press(1, 3.5), ['2 43', '0']);
  check('Win+H', f4.press(2, 3.5), ['8 11', '0']);
  check('Enter', f4.press(3, 3.5), ['0 40', '0']);
  check('nothing at 1.6 mm', f4.press(3, 1.6), []);
  f4 = new F4(programs['Copy and paste']);
  check('Ctrl+Z, X, C and V', [0, 1, 2, 3].map((key) => f4.press(key, 3.5)), [29, 27, 6, 25].map((code) => [`1 ${code}`, '0']));
  f4.sent = [];
  f4.run(2000, [3.5, 0, 0, 0]);
  check('undo stays down as long as you hold it', [f4.sent, f4.lights[0]], [['1 29'], [0xFFC000, 255]]);
  f4 = new F4(programs['Scroll and volume']);
  check('volume up', f4.press(3, 3.5).slice(0, 2), ['media 233', 'media 0']);
  f4 = new F4(programs['Prompts']);
  check('a sentence', f4.press(3, 2).length, 2 * 'Continue with the next step. '.length);
  const art = examples.find(({ name }) => name === 'ASCII art').text;
  const picture = /R"\(([^]*)\)"/.exec(art)[1], rows = picture.trim().split('\n');
  check('the picture has straight sides', rows.filter((row) => row.length !== rows[0].length || !/^[|+].*[|+]$/.test(row)), []);
  // Some editors add a second bracket or quote, and with US-International the keys ' " ` ~ ^ wait for the next key.
  check('and only characters that each editor takes as they are', picture.match(/[^-+|/\\_.,=OY \n]/g), null);
  f4 = new F4(programs['ASCII art']);
  f4.run(10, [0, 0, 0, 0]);
  check('it waits with a red light', f4.lights.map(([colour]) => colour)[2], 0xFF0000);
  f4.press(2, 3.5);
  check('green while it types', f4.lights[2][0], 0x00FF00);
  let ms = 250;  // of press()
  for (; f4.lights[2][0] === 0x00FF00 && ms < 20000; ms++) f4.run(1, [0, 0, 0, 0]);
  f4.run(5, [0, 0, 0, 0]);
  check('red again after the last character', [f4.lights[2][0], f4.sent.length], [0xFF0000, 2 * picture.length]);
  check('slow enough for Notepad: 16 ms for each character', Math.round(ms / picture.length), 16);
  f4.run(1000, [0, 0, 0, 0]);
  check('and then it types nothing more', f4.sent.length, 2 * picture.length);
  f4 = new F4(programs['Keep PC awake']);
  const NONE = [0, 0, 0, 0], ROUND = [...Array(50).fill('mouse 0 1 0 0'), ...Array(50).fill('mouse 0 -1 0 0')];
  const levels = [];
  for (let ms = 0; ms < 120 * 1000; ms++) {
    f4.run(1, NONE);
    levels.push(f4.lights[2][1]);
  }
  check('off at the start: it sends nothing', f4.sent, []);
  check('with a red light', f4.lights[2][0], 0xFF0000);
  check('that pulses, without jumps', [Math.min(...levels), Math.max(...levels), levels.some((level, ms) => ms && Math.abs(level - levels[ms - 1]) > 2)], [0, 255, false]);
  check('on: the mouse goes right at once, with a white light', [f4.press(2, 3.5).every((one) => one === ROUND[0]), f4.lights[2][0]], [true, 0xFFFFFF]);
  f4.run(800, NONE);
  check('and back, and then the light is green', [f4.sent, f4.lights[2][0]], [ROUND, 0x00FF00]);
  f4.run(13500, NONE);
  check('then nothing is sent', f4.sent.length, 100);
  f4.run(1500, NONE);
  check('until 15 seconds later', f4.sent, [...ROUND, ...ROUND]);
  f4.run(3600 * 1000, NONE);
  check('240 times an hour, and only the mouse', [f4.sent.length, [...new Set(f4.sent)]], [100 * (2 + 240), [ROUND[0], ROUND[50]]]);
  check('off again: nothing, with a red light', [f4.press(2, 3.5), f4.lights[2][0]], [[], 0xFF0000]);
  f4.run(120 * 1000, NONE);
  check('and it stays off', f4.sent, []);
  finish();
})();
