// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// flood.js - how busy is the page when a program prints 1000 lines a second? It shows the part of the time that the main
// thread works: about 1% when nothing happens, and 25 to 35% with all these lines. It fails above 80%.
//
//   node flood.js
'use strict';
const { ok, test } = require('./browser.js');

test(55, {}, async (c) => {
  await c.running();
  await c.send('Performance.enable');
  const metrics = async () => Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value]));
  const measure = async (name) => {
    const before = await metrics();
    await c.sleep(4000);
    const after = await metrics();
    const part = (key) => Math.round(((after[key] - before[key]) / (after.Timestamp - before.Timestamp)) * 100);
    ok(`${name}: ${part('TaskDuration')}% busy, layout ${part('LayoutDuration')}%, script ${part('ScriptDuration')}%`, part('TaskDuration') < 80);
  };
  const fromEnd = () => c.eval("((b) => Math.round(b.scrollHeight - b.clientHeight - b.scrollTop))($('output'))");

  await measure('quiet');
  await c.eval(`load('#include "f4.h"\\nvoid loop(void) { f4_print("line %u", f4_ms()); }', 'x')`);
  await c.running();
  await c.sleep(1500);
  await measure('1000 lines a second');
  ok('shows the last lines', (await fromEnd()) < 40, await fromEnd());
  const { x, y, width, height } = await c.box('#output');
  await c.send('Input.dispatchMouseEvent', { type: 'mouseWheel', deltaX: 0, deltaY: -2500, x: x + width / 2, y: y + height / 2 });
  await c.sleep(300);
  await measure('scrolled up');
  ok('stays where you scrolled to', (await fromEnd()) > 1000, await fromEnd());
});
