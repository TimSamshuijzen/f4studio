// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// start.js - what the page starts with, and what it stores.
//
//   node start.js
'use strict';
const { ok, test } = require('./browser.js');

test(75, {}, async (c) => {
  const stored = () => c.eval('Object.fromEntries(Object.entries(localStorage).map(([k,v])=>[k.slice(9),v]))');

  const again = async (seed = '') => {
    if (seed) await c.eval(seed);
    await c.send('Page.reload');
    await c.sleep(400);
    await c.running();
    await c.sleep(60);
  };
  const atStart = async (name, line) =>
    ok(
      name,
      (await c.eval(
        "code === EXAMPLES[0].code && EXAMPLES[0].name === 'My program' && $('source').value === code && cards[0].getAttribute('aria-pressed') === 'true'",
      )) && (await c.text('output')) === line,
      [await c.eval('code'), await c.text('output')],
    );

  const own = '#include "f4.h"\nvoid setup(void) { f4_print("kept %d", f4_load(3)); f4_save(3, f4_load(3) + 5); }\nvoid loop(void) { }\n';

  await c.running();
  await atStart('a new visitor: My program', '');
  ok(
    'the order',
    (await c.eval('EXAMPLES.map(x=>x.name).join()')) ===
      'My program,AI coding keys,AI prompts,Deep Enter,Two in one,Scroll and volume,Mouse,Rapid trigger, for games,Memory game',
    0,
  );
  await c.click('.card:nth-child(6)');
  await c.running();
  const s = await stored();
  ok('a chosen example is not stored', !Object.values(s).some((x) => x.includes('#include')) && !('code' in s) && !('saved' in s) && !('id' in s), s);
  await again();
  await atStart('after a reload: My program', '');
  await c.eval("$('source').focus(); $('source').setSelectionRange(0,0)");
  await c.key('keyDown', 'x', 'KeyX', 88, 0, 'x');
  await c.key('keyUp', 'x', 'KeyX', 88);
  ok('own code is stored', (await stored()).mine?.startsWith('x// My program'), await stored());
  await c.eval("document.execCommand('undo')");
  ok('undone: no longer', (await stored()).mine === '', await stored());
  await c.eval("$('source').blur()");
  await c.eval(`load(${JSON.stringify(own)}, 'own')`);
  await c.running();
  await c.sleep(100);
  await c.eval('run()');
  await c.running();
  await c.sleep(100);
  ok('the numbers of f4_save() stay when it runs again', /kept 5$/.test(await c.text('output')), await c.text('output'));
  await again();
  await atStart('own code: still starts with My program', 'Bring back my code');
  await c.click('#output button');
  await c.running();
  await c.sleep(100);
  ok('it comes back, and starts with new numbers', (await c.eval('code')) === own && /kept 0$/.test(await c.text('output')), await c.text('output'));
  await c.click('.card:nth-child(2)');
  await c.running();
  await c.sleep(50);
  ok('also after an example', (await c.text('output')) === 'Loaded: AI coding keys. Bring back my code', await c.text('output'));
  await again();
  await atStart('and after a reload then', 'Bring back my code');
  await again(
    `localStorage.clear(); localStorage.setItem('f4studio.code', EXAMPLES[3].code); localStorage.setItem('f4studio.saved', '{"3":5}'); localStorage.setItem('f4studio.id', '7')`,
  );
  await atStart('stored by the page before: an example', '');
  ok('that is gone', !['code', 'saved', 'id'].some((x) => x in s), s);
  const left = await stored();
  ok('nothing old is left', !('code' in left) && !('saved' in left) && !('id' in left) && !left.mine, left);
  await again(`localStorage.clear(); localStorage.setItem('f4studio.code', ${JSON.stringify(own)}); localStorage.setItem('f4studio.mine', 'older')`);
  await atStart('stored by the page before: own code', 'Bring back my code');
  await c.click('#output button');
  ok('it comes back', (await c.eval('code')) === own && (await stored()).mine === own, await stored());
});
