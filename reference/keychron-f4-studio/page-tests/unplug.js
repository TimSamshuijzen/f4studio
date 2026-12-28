// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// unplug.js - the F4 is unplugged between a question of the page and its answer.
//
//   node unplug.js
'use strict';
const { ok, test } = require('./browser.js');

const HID =
  "window.on = {}; Object.defineProperty(navigator, 'hid', { value: { addEventListener(n, f) { on[n] = f; }, async getDevices() { return []; }, async requestDevice() { return []; } } })";
test(55, { setup: HID }, async (c) => {
  await c.running();
  const plug =
    "window.asked = 0; window.device = f4 = { async sendReport() { asked++; if (window.gone) throw new Error('gone'); } }; f4State = RUNNING; f4Keeps = false; f4Busy = false;";
  const answer = 'f4Answer(new Uint8Array([0xF4, STATUS, 1, RUNNING, 1, 0, 0, ...Array(25).fill(0)]))';
  const state = () => c.eval("[$('f4-status').textContent, $('f4-stop').disabled, f4State, f4 === null].join()");

  await c.eval(`${plug} window.looking = lookAtF4(); ${answer}; looking`);
  ok('plugged in: Running', (await state()) === 'Running,false,1,false', await state());
  await c.eval(`${plug} window.looking = lookAtF4(); on.disconnect({ device }); ${answer}; looking.catch(() => {})`);
  ok('an answer after unplugging', (await state()) === 'Not connected,true,0,true', await state());
  await c
    .eval(`${plug} f4Looking = false; window.gone = true; window.ended = inTurn(lookAtF4).catch(showNoAnswer); on.disconnect({ device }); ended`)
    .catch(() => {});
  ok('no answer after unplugging', (await state()) === 'Not connected,true,0,true', await state());
  await c.eval(`${plug} window.gone = true; inTurn(lookAtF4).catch(showNoAnswer)`).catch(() => {});
  ok('no answer, but still plugged in', (await c.eval("$('f4-status').textContent")) === 'No answer', await state());

  // on its way to the F4: the program arrives, but the F4 does not say that it runs
  await c.eval(`${plug} window.gone = false; device.sendReport = async (id, data) => {
    if (data[1] === BEGIN) setTimeout(() => f4Answer(new Uint8Array([0xF4, BEGIN, ...Array(30).fill(0)])));
    if (data[1] === START) window.arrived = true;
  }; $('f4-keep').click()`);
  await c.until('window.arrived');
  const bar = () => c.eval("['f4-run', 'f4-keep'].map((id) => $(id).querySelector('.progress')?.style.getPropertyValue('--done') ?? '-').join()");
  ok('the bar waits for the answer', (await bar()) === '-,0.9', await bar());
  await c.eval('on.disconnect({ device })');
  await c.until('!f4Busy', 1000);
  ok('unplugged on its way', (await state()) === 'Not connected,true,0,true' && (await c.text('output')).includes('the F4 was unplugged'), await c.text('output'));
  await c.sleep(1200);
  ok('then the bar is gone', (await bar()) === '-,-', await bar());
});
