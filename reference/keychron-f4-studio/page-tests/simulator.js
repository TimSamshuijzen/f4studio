// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// simulator.js - the keys of the simulator, the editor, and programs that go wrong.
//
//   node simulator.js
'use strict';
const { ok, test } = require('./browser.js');
const { FOUR_KEYS } = require('../page.js');

const MUSIC = `#include "f4.h"
void loop(void) {
  f4_control(74, f4_travel(0) / F4_FULL_TRAVEL * 127);
  if (f4_pushed(0, 1)) f4_bend(0.5);
  if (f4_pushed(0, 2)) f4_midi(0x92, 61, 90);
  if (f4_released(0, 2)) f4_midi(0x82, 61, 0);
}
`;
const HEARS = `#include "f4.h"
void loop(void) {
  int status, data1, data2;
  while (f4_midi_in(&status, &data1, &data2)) f4_print("%d %d %d (%d)", status, data1, data2, f4_note_in(66) + f4_note_in(65) + f4_note_in(67));
}
`;

test(95, {}, async (c) => {
  // The page says Running when it sends the program to its worker. On a busy computer, the worker starts later: when it
  // answers, the program runs, and a short press is not lost.
  const started = async () => {
    await c.running();
    await c.eval("new Promise((done) => { simulator.addEventListener('message', ({ data }) => data.pong && done()); simulator.postMessage({ ping: true }); })");
  };
  const example = (name) => c.eval(`load(EXAMPLES.find((e) => e.name === '${name}').code, '${name}')`);
  console.log(`       running after ${await c.running()} ms`);
  await c.sleep(200);
  await c.shot('start.png');
  await c.eval(`load(${JSON.stringify(FOUR_KEYS)}, 'x')`);
  await started();
  await c.sleep(200);
  const k = await c.eval(
    "[...document.querySelectorAll('.ruler')].map(r=>{const b=r.getBoundingClientRect(), k=r.parentNode.getBoundingClientRect();return {x:k.x+k.width/2,y:b.y,h:b.height}})",
  );
  const at = (i, mm) => [k[i].x, k[i].y + (k[i].h * (mm - 0.5)) / 3];
  await c.mouse('mousePressed', ...at(3, 2));
  await c.sleep(150);
  ok(
    'press shows the depth',
    /^2\.0 mm$/.test(await c.eval("document.querySelectorAll('.depth')[3].textContent")),
    await c.eval("document.querySelectorAll('.depth')[3].textContent"),
  );
  await c.shot('press.png');
  await c.mouse('mouseMoved', ...at(3, 3.3));
  await c.sleep(100);
  ok('deeper', (await c.eval('target[3]')).toFixed(1) === '3.3', await c.eval('target'));
  await c.mouse('mouseReleased', ...at(3, 3.3));
  await c.sleep(150);
  ok('Enter sent', JSON.stringify(await c.sent()) === '["Enter"]', await c.sent());
  await c.mouse('mousePressed', ...at(1, 2));
  await c.mouse('mouseReleased', ...at(1, 2));
  await c.sleep(300);
  ok('a very short click', (await c.sent())[0] === 'Shift+Tab', await c.sent());
  for (const [key, vk] of [
    ['q', 81],
    ['a', 65],
  ]) {
    await c.key('keyDown', key, 'Key' + key.toUpperCase(), vk);
    await c.sleep(100);
    await c.key('keyUp', key, 'Key' + key.toUpperCase(), vk);
    await c.sleep(120);
  }
  ok('Q and A', (await c.sent()).slice(0, 2).join() === 'Win+H,Esc', await c.sent());
  // MIDI: a note is lit while it is on, and a control has one item with its last value
  await c.eval(`$('clear').click(); load(${JSON.stringify(MUSIC)}, 'x')`);
  await started();
  await c.key('keyDown', 'q', 'KeyQ', 81);
  await c.sleep(250);
  const list = () => c.eval("[...$('sent').children].map((item) => item.textContent + (item.classList.contains('down') ? ' (on)' : ''))");
  ok('a note, a bend and a control', JSON.stringify(await list()) === '["Note C♯4, 90, channel 3 (on)","Bend0.50","Control 74127"]', await list());
  await c.key('keyUp', 'q', 'KeyQ', 81);
  await c.sleep(250);
  ok('the note stops, the control goes back', JSON.stringify(await list()) === '["Note C♯4, 90, channel 3","Bend0.50","Control 740"]', await list());

  // MIDI from the computer: the small piano and the control
  const off = () => c.eval("$('midi-in').disabled");
  ok('a program that does not receive MIDI: off', await off());
  await c.eval(`load(${JSON.stringify(HEARS)}, 'x')`);
  await started();
  const said = async () => {
    await c.sleep(150);
    return c.eval("[...document.querySelectorAll('#output li')].map((line) => line.textContent).slice(1).join()");
  };
  ok('a program that receives MIDI: on', !(await off()));
  const note = await c.box('#midi-notes [data-note="66"]');
  await c.mouse('mousePressed', note.x + note.width / 2, note.y + 4);
  ok('a note starts', (await said()) === '144 66 100 (100)', await said());
  ok('its key is lit', (await c.eval("[...document.querySelectorAll('#midi-notes .on')].map((key) => key.dataset.note).join()")) === '66');
  await c.shot('midi-in.png');
  await c.mouse('mouseReleased', note.x + note.width / 2, note.y + 90);
  ok('and stops', (await said()) === '144 66 100 (100),128 66 0 (0)', await said());
  await c.eval('clearOutput(); print("x")');
  await c.mouse('mousePressed', note.x + note.width / 2, note.y + 15);
  await c.mouse('mouseReleased', note.x + note.width / 2, note.y + 15);
  await c.sleep(150);
  ok('a very short click is a note too', /^144 6[57] 100 \(100\),128 6[57] 0 \(0\)$/.test(await said()), await said());
  await c.eval('clearOutput(); print("x")');
  const slider = await c.box('#midi-slider');
  await c.mouse('mousePressed', slider.x + slider.width / 2, slider.y + slider.height / 2);
  await c.mouse('mouseReleased', slider.x + slider.width / 2, slider.y + slider.height / 2);
  const middle = Number(await c.eval("$('midi-value').value"));
  ok('the slider', middle > 55 && middle < 72 && (await said()) === `176 20 ${middle} (0)`, [middle, await said()]);
  ok('after a click it does not keep the focus', !(await c.eval("document.activeElement.matches('input')")));
  await c.eval('clearOutput(); print("x")');
  const write = async (id, text) => {
    await c.eval(`$('${id}').focus(); $('${id}').select()`);
    for (const letter of text) await c.tap(letter, `Digit${letter}`, letter.charCodeAt(0), letter);
  };
  await write('midi-value', '2');
  ok('a value from the keyboard', (await said()) === '176 20 2 (0)' && (await c.eval("$('midi-slider').value")) === '2', await said());
  await c.key('keyDown', 's', 'KeyS', 83, 0, 's');
  await c.sleep(200);
  ok('Q W A S still press the keys', (await c.eval('target[3]')) === 3.5, await c.eval('target'));
  await c.key('keyUp', 's', 'KeyS', 83);
  await write('midi-value', '200');
  await c.enter();
  ok('no value above 127', (await c.eval("$('midi-value').value")) === '20' && !(await said()).includes('200'), [await c.eval("$('midi-value').value"), await said()]);
  await write('midi-number', '7');
  ok('another control has its own value', (await c.eval("$('midi-value').value + $('midi-slider').value")) === '00');
  await write('midi-number', '20');
  ok('and the first one still has it', (await c.eval("$('midi-value').value + $('midi-slider').value")) === '2020');
  await c.click('#run');
  await started();
  ok('a new start: 0 again, as on the F4', (await c.eval("$('midi-value').value + $('midi-slider').value")) === '00' && !(await off()));
  await c.click('#stop');
  ok('stopped: off', await off());
  // the same in the example: F sharp is for the front left key, in cyan
  await c.eval("cards.find((card) => card.textContent === 'MIDI lights').click()");
  await started();
  const lightOfKey = () => c.eval("['--c', '--l'].map((name) => keys[2].key.style.getPropertyValue(name)).join()");
  await c.mouse('mousePressed', note.x + note.width / 2, note.y + 4);
  await c.sleep(150);
  const bright = await lightOfKey();
  await c.mouse('mouseReleased', note.x + note.width / 2, note.y + 4);
  await c.sleep(1500);
  ok('MIDI lights: a note lights its key, and the light fades out', /^#00ffff,0\.8/.test(bright) && /,0$/.test(await lightOfKey()), [bright, await lightOfKey()]);

  // examples

  await c.eval("cards.find((card) => card.textContent === 'Prompts').click()");
  const ms = await c.until("$('status').textContent === 'Running'");
  console.log(`       the example runs after ${ms} ms`);
  await started();
  await c.sleep(100);
  await c.eval("$('clear').click()");
  await c.mouse('mousePressed', ...at(0, 3.5));
  await c.sleep(400);
  await c.mouse('mouseReleased', ...at(0, 3.5));
  await c.sleep(150);
  ok('typed', (await c.text('typed')) === 'Explain this code in simple words. \n', await c.text('typed'));
  await c.shot('prompts.png');
  await c.eval("$('clear').click()");
  await example('Mouse');
  await started();
  await c.sleep(100);
  await c.mouse('mousePressed', ...at(3, 3));
  await c.sleep(500);
  await c.mouse('mouseReleased', ...at(3, 3));
  await c.sleep(150);
  ok('mouse moves right', /^Mouse → \d+$/.test((await c.sent())[0]) && (await c.eval('pointer.x')) > 100, await c.sent());
  await c.shot('mouse.png');
  await example('Scroll and volume');
  await started();
  await c.sleep(100);
  await c.mouse('mousePressed', ...at(1, 3));
  await c.sleep(500);
  await c.mouse('mouseReleased', ...at(1, 3));
  await c.sleep(120);
  await c.mouse('mousePressed', ...at(2, 3.5));
  await c.sleep(500);
  await c.mouse('mouseReleased', ...at(2, 3.5));
  await c.sleep(200);
  ok(
    'scroll and volume',
    (await c.sent()).some((x) => /^Volume down×[5-9]|^Volume down×\d\d/.test(x)) && (await c.sent()).some((x) => x.startsWith('Scroll ↓')),
    await c.sent(),
  );
  // the ASCII art: the whole cat appears, with straight lines, and the buttons and keys stay in their place
  await c.eval("$('clear').click()");
  await example('ASCII art');
  await started();
  await c.sleep(200);
  const light = () => c.eval("keys[2].key.style.getPropertyValue('--c')");
  const places = () => c.eval("['#run', '#stop', '#clear', '#boards', '.key:nth-child(3) .cap'].map((x) => { const b = document.querySelector(x).getBoundingClientRect(); return [b.x, b.y]; }).join()");
  const before = await places();
  ok('the front left key is red', (await light()) === '#ff0000', await light());
  await c.mouse('mousePressed', ...at(2, 3));
  await c.sleep(150);
  await c.mouse('mouseReleased', ...at(2, 3));
  ok('green while it types', (await light()) === '#00ff00', await light());
  await c.until("keys[2].key.style.getPropertyValue('--c') === '#ff0000'", 20000); // it types slowly, for Notepad
  await c.sleep(50);
  ok('the cat is typed, and the key is red again', await c.eval("$('typed').textContent === /R\"\\(([^]*)\\)\"/.exec(code)[1] && $('typed').textContent.length > 700"), await c.text('typed'));
  ok('one line on the screen for each line of the cat', await c.eval("Math.round($('typed').getBoundingClientRect().height / parseFloat(getComputedStyle($('typed')).lineHeight)) === $('typed').textContent.trimEnd().split('\\n').length"), 0);
  ok('the column scrolls, and nothing moved', (await c.eval("(({ scrollHeight, clientHeight }) => scrollHeight > clientHeight)(document.querySelector('.try'))")) && before === (await places()), [before, await places()]);
  await c.shot('cat.png');
  // keep PC awake: off at the start. The front left key turns it on: the mouse goes a little to the right, and back
  await c.eval("$('clear').click()");
  await example('Keep PC awake');
  await started();
  await c.sleep(300);
  ok('off: red, and the mouse stands still', (await light()) === '#ff0000' && (await c.text('sent')) === '', [await light(), await c.sent()]);
  const press = async () => {
    await c.mouse('mousePressed', ...at(2, 3));
    await c.sleep(150);
    await c.mouse('mouseReleased', ...at(2, 3));
  };
  // where the mouse is on the screen of the page, in each picture that the browser shows. It can miss the farthest pixels
  await c.eval(`window.seen = []; (function look() { if (!$('pointer').hasAttribute('hidden')) seen.push($('pointer').getBoundingClientRect().x); if (seen.length < 100) requestAnimationFrame(look); })()`);
  await press();
  await c.sleep(100);
  await c.shot('awake.png');
  await c.until("$('sent').textContent === 'Mouse there and back' && seen.length === 100");
  const seen = await c.eval('seen'), start = seen.at(-1);
  ok('on: you see the mouse move 50 pixels, and back', Math.max(...seen) - start > 45 && Math.max(...seen) - start < 51 && new Set(seen).size > 10 && Math.min(...seen) === start, seen);
  ok('then green, and nothing is typed', (await light()) === '#00ff00' && (await c.text('typed')) === '', await light());
  await press();
  ok('off again: red', (await light()) === '#ff0000', await light());
  // typing code, with errors
  await c.eval(
    "$('source').focus(); $('source').setSelectionRange(0, code.length); document.execCommand('insertText', false, '#include \"f4.h\"\\n\\nvoid loop(void) {')",
  );
  const chars = async (t) => {
    for (const x of t)
      await c.key('keyDown', x === '\n' ? 'Enter' : x, '', x === '\n' ? 13 : 0, 0, x === '\n' ? '\r' : x),
        await c.key('keyUp', x === '\n' ? 'Enter' : x, '', x === '\n' ? 13 : 0);
  };
  await chars('\nif (f4_pushed(FRONT_LEFT, 1)) {\nf4_type("Hi!")\n}\n}');
  ok(
    'indent',
    (await c.eval('code')) === '#include "f4.h"\n\nvoid loop(void) {\n  if (f4_pushed(FRONT_LEFT, 1)) {\n    f4_type("Hi!")\n  }\n}',
    await c.eval('code'),
  );
  ok('letters in the editor press no key', (await c.eval('target.join()')) === '0,0,0,0', 0);
  await c.key('keyDown', 'Enter', 'Enter', 13, 2);
  await c.until("$('status').classList.contains('bad')");
  await c.sleep(50);
  await c.shot('error.png');
  ok('error', (await c.text('status')) === '1 error' && /^Line 5: expected ';' after expression$/.test(await c.text('output')), [
    await c.text('status'),
    await c.text('output'),
  ]);
  await c.eval("document.querySelector('#output button').click()");
  await chars(';');
  ok('go to the error and fix it', (await c.eval('code')).includes('f4_type("Hi!");'), await c.eval('code'));
  await c.eval("$('clear').click()");
  await c.click('#run');
  await started();
  await c.sleep(100);
  await c.mouse('mousePressed', ...at(2, 2));
  await c.sleep(150);
  await c.mouse('mouseReleased', ...at(2, 2));
  await c.sleep(120);
  ok('own program', (await c.text('typed')) === 'Hi!', await c.text('typed'));
  // the meters beside the main chip
  const memory = () => c.eval("['flash', 'ram'].map((name) => $(`memory-${name}`).textContent + $(`memory-${name}`).className).join()");
  const load = async (code) => {
    await c.eval(`load(${JSON.stringify(code)}, 'x')`);
    await c.sleep(1000);
    return memory();
  };
  const small = await load('#include "f4.h"\nvoid loop(void) {}\n');
  ok('the memory of a small program', /^Flash3\.\d of 60 KB,RAM12\.\d of 56 KB$/.test(small), small);
  const big = await load('#include "f4.h"\nint big[15000];\nvoid loop(void) { big[f4_random(15000)]++; }\n');
  ok('too big for the F4: red', /^Flash\d\.\d of 60 KB,RAM7\d\.\d of 56 KBbad$/.test(big), big);
  const wrong = await load('#include "f4.h"\nvoid loop(void) { x }\n');
  ok('no numbers for a program with a mistake', wrong === 'Flash–,RAM–', wrong);
  // an example in the place of own code
  await example('Prompts');
  await c.until("$('status').textContent === 'Running'");
  ok('an example after own code', (await c.text('output')) === 'Loaded: Prompts.', await c.text('output'));
  // programs that go wrong
  await c.eval(`load('#include "f4.h"\\nvoid loop(void) { if (f4_ms() > 200) while (true) f4_ms(); }', 'x')`);
  await c.until("$('status').textContent === 'Running'");
  const t = await c.until("$('status').textContent === 'Stopped'", 6000);
  ok('a hanging program stops after ' + t, /hangs/.test(await c.text('output')), await c.text('output'));
  await c.mouse('mousePressed', ...at(0, 3));
  await c.sleep(120);
  ok('the keys still move', /3\.0/.test(await c.eval("document.querySelector('.depth').textContent")), 0);
  await c.mouse('mouseReleased', ...at(0, 3));
  await c.eval(`load('#include "f4.h"\\nvolatile int zero;\\nvoid loop(void) { f4_print("%d", f4_ms() / zero); }', 'x')`);
  await c.until("$('status').textContent === 'Stopped'", 6000);
  ok('a division by zero', (await c.text('output')).endsWith('The program stopped: divide by zero.'), await c.text('output'));
  await c.eval(`load('#include "f4.h"\\nvoid loop(void) { f4_print("line %u", f4_ms()); }', 'x')`);
  await started();
  await c.sleep(1500);
  ok('many lines', (await c.eval("$('output').childElementCount")) === 300, await c.eval("$('output').childElementCount"));
  await c.eval(`load('#include "f4.h"\\n', 'x')`);
  await c.until("$('status').classList.contains('bad')");
  ok('a program without loop()', (await c.text('output')).includes('main.c has no function loop()'), await c.text('output'));
  await c.eval(`load('#include "f4.h"\\nvoid help(void);\\nvoid loop(void) { int q; help(); }', 'x')`);
  await c.until("$('output').textContent.includes('help()')"); // the status is still that of the program before
  ok(
    'a warning and an error',
    /warning: Line 3: unused variable 'q' \| error: There is no function help\(\)\.$/.test(
      await c.eval("[...$('output').children].map(x=>x.className+': '+x.textContent).join(' | ')"),
    ),
    await c.text('output'),
  );
  // kept: the best score and the code
  await c.eval(
    `load('#include "f4.h"\\nvoid setup(void) { f4_print("kept %d", f4_load(3)); f4_save(3, f4_load(3) + 5); }\\nvoid loop(void) { }', 'x')`,
  );
  await started();
  await c.sleep(100);
  await c.eval('run()');
  await started();
  await c.sleep(100);
  ok('numbers stay', (await c.text('output')) === 'kept 5', await c.text('output'));
  const readOnly = () => c.eval("getComputedStyle(document.querySelector('.read-only')).visibility === 'visible'");
  ok('main.c does not say READ ONLY', !(await readOnly()), 0);
  await c.click('#tab-api');
  await c.sleep(100);
  await c.shot('api.png');
  ok('f4.h is read only', await c.eval("$('source').readOnly && $('source').value.startsWith('// f4.h')"), 0);
  ok('and says so', await readOnly(), 0);
});
