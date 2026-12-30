// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// vibe_answers.js - pastes five answers of an AI (answers/) in VIBE, and tries the programs. The AI got the prompt of
// VIBE and nothing else, so this also shows that the prompt tells enough.
//
//   node vibe_answers.js
'use strict';
const fs = require('fs');
const { ok, test } = require('./browser.js');

const paste = (text) =>
  `(()=>{const d=new DataTransfer();d.setData('text/plain',${JSON.stringify(text)});(document.activeElement??document.body).dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))})()`;

test(85, {}, async (c) => {
  const out = () => c.eval("[...$('output').children].map(x=>x.textContent)");
  const lights = () =>
    c.eval(
      "[...document.querySelectorAll('#keys > *')].map(k=>k.style.getPropertyValue('--c')+' '+Number(k.style.getPropertyValue('--l')).toFixed(2))",
    );
  const press = async (i, mm, ms) => {
    await c.eval(`press(${i}, ${mm})`);
    await c.sleep(ms);
    await c.eval(`release(${i})`);
    await c.sleep(120);
  };

  await c.running();
  for (const name of ['game', 'timer', 'video', 'music', 'lights']) {
    await c.click('#vibe-open');
    await c.eval(paste(fs.readFileSync(`${__dirname}/answers/${name}.md`, 'utf8')));
    await c.sleep(50);
    ok(`${name}: the window closes`, !(await c.eval("$('vibe').open")), 0);
    await c.until("['Running'].includes($('status').textContent) || $('status').classList.contains('bad')", 20000);
    await c.sleep(300);
    ok(`${name}: runs`, (await c.eval("$('status').textContent")) === 'Running', await out());
    if (name === 'game') {
      await press(0, 2, 100);
      await c.sleep(11500);
      ok('score in the output', /\d/.test((await out()).slice(1).join()), await out());
      await c.shot('game.png');
    }
    if (name === 'timer') {
      await press(3, 2, 100);
      const at = [await lights()];
      await c.eval('press(1, 3.5)');
      await c.sleep(3500);
      at.push(await lights());
      await c.eval('release(1)');
      await press(2, 2, 100);
      at.push(await lights());
      ok(
        'all lights at the start, fewer when time goes fast, another colour in the pause',
        at[0].every((x) => x === '#00ff00 1.00') && at[1].some((x) => x === '#00ff00 0.00') && at[2].every((x) => x.startsWith('#ffc000')),
        at,
      );
    }
    if (name === 'video') {
      await c.eval("$('clear').click()");
      await press(0, 2, 60);
      await press(1, 2, 60);
      await press(2, 1.9, 60);
      await press(2, 3.4, 60);
      await press(3, 2, 60);
      await c.sleep(200);
      ok('the keys for video', (await c.sent()).join() === 'Ctrl+Z,Ctrl+B,Right,Left', await c.sent());
      await c.eval("$('clear').click()");
      await press(1, 3.4, 1000);
      await c.sleep(100);
      ok('a key that you hold repeats', /^Right×\d\d$/.test((await c.sent()).join()), await c.sent());
    }
    if (name === 'music') {
      await c.eval("$('clear').click()");
      await press(2, 2, 2800);
      const notes = async () => (await c.sent()).filter((x) => x.startsWith('Note')).map((x) => /Note (.+),/.exec(x)[1]).reverse().join(' ');
      ok('Für Elise', /^E5 D♯5 E5 D♯5 E5 B4 D5 C5 (A4 A2|A2 A4) E3 A3 C4/.test(await notes()), await notes());
      await press(2, 2, 100);
      await c.eval("$('clear').click()");
      await c.sleep(1000);
      ok('the same key stops it', (await c.sent()).length === 0, await c.sent());
    }
    if (name === 'lights') {
      await c.eval("$('clear').click()");
      await press(0, 3.3, 60);
      const waves = [];
      for (let i = 0; i < 6; i++) {
        waves.push((await lights()).join());
        await c.sleep(90);
      }
      ok('the lights move', new Set(waves).size === 6, waves);
      await c.eval('for(let i=0;i<4;i++)press(i,3)');
      await c.sleep(300);
      ok(
        'all keys: white',
        (await lights()).every((x) => x.startsWith('#ffffff')),
        await lights(),
      );
      await c.eval('releaseAll()');
      ok('sends nothing', (await c.sent()).length === 0, await c.sent());
    }
  }
});
