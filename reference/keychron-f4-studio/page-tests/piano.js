// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// piano.js - you hear the MIDI of a program in the simulator, as a piano. The test records what the page plays, and looks for
// the notes in it.
//
//   node piano.js
'use strict';
const { ok, test } = require('./browser.js');

const program = (code) => `#include "f4.h"\n${code}\n`;
const note = (key) => 440 * 2 ** ((key - 69) / 12); // Hz

test(60, {}, async (c) => {
  await c.running();
  const load = async (code) => {
    await c.eval(`load(${JSON.stringify(code)}, 'x')`);
    await c.running();
    await c.sleep(300);
  };
  const press = async (key, ms) => {
    await c.key('keyDown', key, `Key${key.toUpperCase()}`, key.toUpperCase().charCodeAt(0));
    await c.sleep(ms);
    await c.key('keyUp', key, `Key${key.toUpperCase()}`, key.toUpperCase().charCodeAt(0));
  };
  ok('a program without MIDI starts no sound', (await c.eval('sound')) === null);

  await c.click('.card:nth-child(7)'); // MIDI pads. A real click: without it, the browser permits no sound
  await c.until("sound?.state === 'running'");
  await c.running();
  ok('MIDI pads: the sound is ready before the first note', true);
  // From here, window.heard keeps the last seconds of the left side
  await c.eval(`(async () => {
    const recorder = "registerProcessor('recorder', class extends AudioWorkletProcessor { process([[left]]) { if (left) this.port.postMessage(left.slice()); return true; } });";
    await sound.audioWorklet.addModule(URL.createObjectURL(new Blob([recorder], { type: 'text/javascript' })));
    const node = new AudioWorkletNode(sound, 'recorder');
    window.heard = [];
    node.port.onmessage = ({ data }) => { heard.push(data); if (heard.length > 1400) heard.shift(); };
    (await piano).connect(node).connect(sound.destination);
  })()`);
  // the loudness in the last ms, and how strong one frequency is in it
  const heard = (ms) => c.eval(`heard.slice(-Math.round(${ms} * 44.1 / 128)).flatMap((block) => [...block])`);
  const level = (sound) => Math.sqrt(sound.reduce((sum, x) => sum + x * x, 0) / sound.length);
  const strength = (sound, hz) => {
    let a = 0,
      b = 0;
    sound.forEach((x, i) => {
      const window = 1 - Math.cos((2 * Math.PI * i) / sound.length);
      a += x * window * Math.cos((2 * Math.PI * hz * i) / 44100);
      b += x * window * Math.sin((2 * Math.PI * hz * i) / 44100);
    });
    return Math.hypot(a, b) / sound.length;
  };
  const loudest = (sound, keys) => keys.reduce((one, other) => (strength(sound, note(other)) > strength(sound, note(one)) ? other : one));
  const around = (key) => [-3, -2, -1, 0, 1, 2, 3].map((step) => key + step);

  await c.sleep(300);
  ok('silent before a key is pressed', level(await heard(200)) < 1e-4, level(await heard(200)));
  await press('q', 700);
  let part = await heard(400);
  ok('the back left key plays C4', level(part) > 0.003 && loudest(part, around(60)) === 60, [level(part), loudest(part, around(60))]);
  await c.sleep(1800);
  ok('and it stops', level(await heard(200)) < level(part) / 50, [level(part), level(await heard(200))]);

  // two notes and a bend, and then the program stops while they ring
  await load(program('void setup(void) { f4_note_on(57, 100); f4_note_on(64, 100); }\nvoid loop(void) { f4_bend(f4_travel(0) > 2 ? 1 : 0); }'));
  part = await heard(250);
  ok('A3 and E4 at once', loudest(part, around(57)) === 57 && loudest(part, around(64)) === 64, [loudest(part, around(57)), loudest(part, around(64))]);
  await c.key('keyDown', 'q', 'KeyQ', 81);
  await c.sleep(700);
  part = await heard(400);
  ok('the bend: two notes higher', loudest(part, around(57)) === 59 && loudest(part, around(64)) === 66, [loudest(part, around(57)), loudest(part, around(64))]);
  await c.key('keyUp', 'q', 'KeyQ', 81);
  await c.click('#stop');
  await c.sleep(1800);
  ok('Stop ends the notes', level(await heard(200)) < level(part) / 50, [level(part), level(await heard(200))]);

  // a note each 100 ms, while the page is busy: the rhythm stays
  await load(program('void loop(void) { if (f4_ms() % 100 == 0) { f4_note_off(96); f4_note_on(96, 110); } }'));
  await c.sleep(700);
  await c.eval('new Promise((done) => { let times = 0; const timer = setInterval(() => { for (const end = performance.now() + 15; performance.now() < end; ); if (++times === 100) { clearInterval(timer); done(); } }, 20); })');
  part = await heard(1900);
  const steps = []; // the loudness in each ms
  for (let ms = 0; (ms + 1) * 44.1 <= part.length; ms++) steps.push(level(part.slice(Math.floor(ms * 44.1), Math.floor((ms + 1) * 44.1))));
  const starts = steps.flatMap((now, ms) => (ms > 5 && now > 0.03 && now > 2 * steps[ms - 3] && !(steps[ms - 1] > 2 * steps[ms - 4]) ? [ms] : []));
  const gaps = starts.slice(1).map((ms, i) => ms - starts[i]);
  ok('the rhythm is exact while the page is busy', gaps.length >= 15 && gaps.every((ms) => Math.abs(ms - 100) <= 4), gaps);

  await c.click('.card:nth-child(2)');
  await c.running();
  await c.until('heard.at(-1).every((x) => x === 0)', 6000);
  ok('the next program ends the sound, also the last of the echo', true);
});
