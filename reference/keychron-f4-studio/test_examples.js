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
      midi: (...message) => this.sent.push(`midi ${message.join(' ')}`),
      light: (key, colour, level) => { this.lights[key] = [colour, level]; },
      text: () => {}, random: () => 0, save: () => {}, load: () => 0,
    } }).exports;
    this.program.start();
  }
  run(ms, target, speed = 0.06) {  // mm in each ms
    for (; ms > 0; ms--) {
      this.travel = this.travel.map((mm, key) => mm + Math.sign(target[key] - mm) * Math.min(speed, Math.abs(target[key] - mm)));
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
  // A sensor is not exact when its key is up, so the first 0.3 mm counts as 0.
  f4 = new F4(programs['My program']);
  const light = (mm) => { f4.run(100, [mm, 0, 0, 0]); return f4.lights[0][1]; };
  check('a light is on while its key is down, and not at the top', [0.5, 0.29, 0.5, 0.2, 3.5, 0].map((mm) => light(mm) > 0), [true, true, true, false, true, false]);
  check('nor when the F4 starts with a key at 0.29 mm', light(0.29), 0);
  const noise = new Set();
  for (let ms = 0; ms < 100; ms++) noise.add(light(ms % 2 ? 0.31 : 0.29) > 0);
  check('it does not flicker there', [...noise], [false, true]);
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

  // ---- MIDI: the exact messages ----
  const midi = async (inLoop, ms = 1) => {
    const { made, messages } = await compile(`#include "f4.h"\nvoid loop(void) { ${inLoop} }\n`);
    if (!made) return messages;
    const one = new F4(made);
    one.run(ms, NONE);
    return one.sent.map((message) => message.replace('midi ', ''));
  };
  check('a note, with a velocity of 1 to 127', await midi('f4_note_on(60, 100); f4_note_on(0, 0); f4_note_on(127, 999); f4_note_off(60);'), ['144 60 100', '144 0 1', '144 127 127', '128 60 0']);
  check('no note that does not exist', await midi('f4_note_on(128, 1); f4_note_on(-1, 1); f4_note_off(128);'), []);
  check('a control, only when it changes', await midi('f4_control(1, f4_ms() / 100); f4_control(7, 200); f4_control(7, 127); f4_control(128, 1);', 250), ['176 1 0', '176 7 127', '176 1 1', '176 1 2']);
  check('a bend: all the way down, up, and back', await midi('static const float to[] = {0, 0, -1, -9, 1, 9, 0.5, 0, 0}; f4_bend(to[f4_ms()]);', 8), ['224 0 0', '224 127 127', '224 0 96', '224 0 64']);
  check('other messages', await midi('f4_midi(0xC2, 5, 9); f4_midi(0xD0, 300, 9); f4_midi(0xAF, -4, 9); f4_midi(0xF8, 7, 9); f4_midi(0xFF, 0, 0);'), ['194 5 0', '208 127 0', '175 0 9', '248 0 0', '255 0 0']);
  check('nothing that is not for a channel', await midi('f4_midi(0xF0, 1, 2); f4_midi(0xF7, 1, 2); f4_midi(0x7F, 1, 2); f4_midi(256, 1, 2); f4_midi(-1, 1, 2);'), []);
  check('at most 64 in one loop()', (await midi('for (int i = 0; i < 100; i++) f4_midi(0x90, i, 1);', 3)).length, 3 * 64);

  f4 = new F4((await compile('#include "f4.h"\nvoid loop(void) { int a, b, c, n = 0; while (f4_midi_in(&a, &b, &c)) n++; if (n) f4_midi(0x90, n, f4_note_in(60)); f4_midi(0xB0, f4_control_in(7), f4_note_in(-1) + f4_note_in(128) + f4_control_in(-1) + f4_control_in(128)); }')).made);
  f4.program.midi(0x92, 60, 99);
  f4.program.midi(0xB0, 7, 12);
  f4.run(2, [0, 0, 0, 0]);
  check('messages from the computer: read once, and a note and a control stay', f4.sent, ['midi 144 2 99', 'midi 176 12 0', 'midi 176 12 0']);
  f4.sent = [];
  for (let i = 0; i < 99; i++) f4.program.midi(0x80, 60, 0);
  f4.run(1, [0, 0, 0, 0]);
  check('at most 64 of them in one loop()', f4.sent[0], 'midi 144 64 0');
  f4 = new F4(programs['MIDI pads']);
  f4.run(10, NONE);
  const strike = (key, speed) => {  // a short press, all the way down
    f4.sent = [];
    f4.run(3.5 / speed + 80, NONE.map((_, one) => (one === key ? 3.5 : 0)), speed);
    f4.run(100, NONE);
    return f4.sent;
  };
  const [soft, normal, hard] = [0.03, 0.1, 0.5].map((speed) => strike(0, speed));
  check('a short press: only the note, without vibrato', [soft, normal, hard].map((sent) => [sent.length, sent[0].slice(0, 11), sent[1]]), Array(3).fill([2, 'midi 144 60', 'midi 128 60 0']));
  const velocities = [soft, normal, hard].map((sent) => Number(sent[0].slice(12)));
  check('the faster, the louder', velocities, [37, 66, 127]);
  check('each key has its note', [0, 1, 2, 3].map((key) => strike(key, 0.1)[0].slice(9, 11)), ['60', '64', '67', '72']);
  f4.sent = [];
  f4.run(3000, [3.5, 0, 3.5, 0]);
  const vibrato = f4.sent.filter((one) => one.startsWith('midi 176 1 ')).map((one) => Number(one.slice(11)));
  check('held deep: the vibrato comes slowly, to less than a third', vibrato, Array.from({ length: vibrato.length }, (_, step) => step + 1));
  check('two notes at once', [f4.sent.filter((one) => one.startsWith('midi 144')).length, vibrato.at(-1)], [2, 39]);
  f4.sent = [];
  f4.run(3000, NONE);
  check('and goes away', [f4.sent.at(-1), f4.sent.filter((one) => one.startsWith('midi 128')).length], ['midi 176 1 0', 2]);

  // ---- The lights: C, C# and D are for the first key, and so on ----
  f4 = new F4(programs['MIDI lights']);
  const levelsNow = () => f4.lights.map(([, level]) => level);
  f4.run(100, NONE);
  check('dark at first', levelsNow(), [0, 0, 0, 0]);
  for (const note of [48, 64, 79]) f4.program.midi(0x90, note, 127);
  f4.run(3000, NONE);
  check('the chord of C: three keys, as long as it plays', f4.lights.slice(0, 3), [[0xFF0000, 255], [0x00FF00, 255], [0x007FFF, 255]]);
  check('the fourth stays dark', levelsNow()[3], 0);
  f4.program.midi(0x90, 71, 1);
  f4.run(1, NONE);
  check('a soft note: less light', levelsNow()[3], 53);
  for (const note of [48, 64, 79, 71]) f4.program.midi(0x80, note, 0);
  f4.run(200, NONE);
  check('after the notes, the lights fade', levelsNow()[0] > 80 && levelsNow()[0] < 110, true);
  f4.run(1300, NONE);
  check('and go out', levelsNow(), [0, 0, 0, 0]);
  f4.program.midi(0xB0, 20, 42);
  f4.program.midi(0x90, 60, 100);
  f4.run(1, NONE);
  check('control 20 changes the colours: C is now green, and not red', [f4.lights[0][0] >> 8 & 255, f4.lights[0][0] >> 16 < 10], [255, true]);

  // ---- The song: 35 bars of 16 steps, 122.56 s with the slow end and a short silence ----
  f4 = new F4(programs['MIDI song']);
  f4.run(5000, NONE);
  check('silent at first, with a red light', [f4.sent, f4.lights[2][0]], [[], 0xFF0000]);
  const isOn = (message) => message.startsWith('midi 144'), noteOf = (message) => Number(message.split(' ')[2]);
  const ringing = new Set(), wrong = [];
  const listen = (sent) => {  // each note must stop before it starts again
    for (const message of sent) {
      if (ringing.has(noteOf(message)) === isOn(message) || !/^midi 1(44|28) /.test(message)) wrong.push(message);
      ringing[isOn(message) ? 'add' : 'delete'](noteOf(message));
    }
    return sent;
  };
  const play = (ms) => { f4.sent = []; f4.run(ms, NONE); return listen(f4.sent); };
  const [piano, ...start] = f4.press(2, 3.5);
  check('the key starts it: a piano, and the notes C and E', [piano, listen(start).filter(isOn).map(noteOf)], ['midi 192 0 0', [60, 64]]);
  const flashes = new Set();
  for (let ms = 0; ms < 1000; ms++) { play(1); flashes.add(f4.lights[2].join()); }
  check('the light flashes green', [...flashes].sort(), [`${0x00FF00},0`, `${0x00FF00},255`]);
  const one = play(122560), two = play(122560);
  check('the song repeats, with all its notes', [one.join() === two.join(), one.filter(isOn).length], [true, 549]);
  play(60000);
  const left = ringing.size;
  listen(f4.press(2, 3.5));
  check('the key stops it, and all notes', [left > 3, [...ringing], f4.lights[2][0]], [true, [], 0xFF0000]);
  check('each note stops before it starts again', wrong, []);
  // An instrument that looks at its notes once in a few ms must see that a key came up before it goes down again.
  listen(f4.press(2, 3.5).slice(1));
  const stopped = {}, times = new Set();
  for (let ms = 0; ms < 122560; ms++) {
    for (const message of play(1)) {
      if (!isOn(message)) stopped[noteOf(message)] = ms;
      else if (noteOf(message) in stopped) times.add(ms - stopped[noteOf(message)]);
    }
  }
  check('at least 30 ms before', Math.min(...times), 30);
  listen(f4.press(2, 3.5));
  check('nothing plays on', play(5000), []);
  finish();
})();
