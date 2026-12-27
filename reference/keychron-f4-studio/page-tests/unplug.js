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
});
