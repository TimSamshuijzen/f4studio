// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// start.js - what the page starts with, and that it stores no code and no idea.
//
//   node start.js
'use strict';
const { ok, test } = require('./browser.js');

test(75, {}, async (c) => {
  const stored = () => c.eval('({ ...localStorage })');
  const isEmpty = async (name) => ok(name, Object.keys(await stored()).length === 0, await stored());

  const again = async () => {
    await c.send('Page.reload');
    await c.sleep(400);
    await c.running();
    await c.sleep(60);
  };
  const atStart = async (name) =>
    ok(
      name,
      (await c.eval(
        "code === EXAMPLES[0].code && EXAMPLES[0].name === 'My program' && $('source').value === code && cards[0].getAttribute('aria-pressed') === 'true'" +
          " && $('vibe-idea').value === '' && ideaButtons[0].getAttribute('aria-pressed') === 'true'",
      )) && (await c.text('output')) === '',
      [await c.eval('code'), await c.eval("$('vibe-idea').value"), await c.text('output')],
    );
  const type = async (letter) => {
    await c.key('keyDown', letter, `Key${letter.toUpperCase()}`, letter.toUpperCase().charCodeAt(0), 0, letter);
    await c.key('keyUp', letter, `Key${letter.toUpperCase()}`, letter.toUpperCase().charCodeAt(0));
  };

  const own = '#include "f4.h"\nvoid setup(void) { f4_print("kept %d", f4_load(3)); f4_save(3, f4_load(3) + 5); }\nvoid loop(void) { }\n';

  await c.running();
  await atStart('a new visitor: My program');
  ok(
    'the order',
    (await c.eval('EXAMPLES.map(x=>x.name).join()')) ===
      'My program,Copy and paste,Prompts,Scroll and volume,Mouse,Rapid trigger,MIDI pads,MIDI lights,MIDI song,Memory game,ASCII art,Keep PC awake',
    0,
  );
  await c.click('.card:nth-child(5)');
  await c.running();
  await isEmpty('a chosen example is not stored');
  await again();
  await atStart('after a reload: My program');

  // own code
  await c.eval("$('source').focus(); $('source').setSelectionRange(0,0)");
  await type('x');
  ok('own code in the editor', (await c.eval('code')).startsWith('x// My program'), await c.eval('code'));
  await isEmpty('it is not stored');
  await c.eval("$('source').blur()");
  // The status can still be that of the program before it, so wait for the line that it prints.
  const prints = (line) => c.until(`$('output').textContent.trim().endsWith('${line}')`, 10000).catch(() => {});
  await c.eval(`load(${JSON.stringify(own)}, 'own')`);
  await prints('kept 0');
  await c.eval('run()');
  await prints('kept 5');
  ok('the numbers of f4_save() stay when it runs again', /kept 5$/.test(await c.text('output')), await c.text('output'));
  await isEmpty('nothing of a loaded program is stored');
  await c.click('.card:nth-child(2)');
  await c.running();
  await c.sleep(50);
  ok('an example after own code', (await c.text('output')) === 'Loaded: Copy and paste.' && !(await c.eval("document.querySelector('#output button')")), await c.text('output'));

  // the idea in VIBE
  await c.click('#vibe-open');
  await c.click('#vibe-ideas button:nth-child(1)');
  await type('y');
  ok('an own idea', (await c.text('vibe-mark')) === 'y', await c.text('vibe-mark'));
  await isEmpty('it is not stored');
  await again();
  await atStart('after a reload: My program and no idea');
});
