// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// script.js - the sequence of the film. Times are in seconds, places in the pixels of the page (1536 by 864). The window of the
// AI chat (chat.html) stands to the right of it.
const fs = require('fs'), path = require('path');
const ANSWER = fs.readFileSync(path.join(__dirname, '../page-tests/answers/lights.md'), 'utf8').replace(/\r\n/g, '\n');
const KEY = (n) => `.key:nth-child(${n + 1}) .ruler`;
const CHAT = { x: 1916, width: 1120 };
module.exports = async (a) => {
  const WIDE = [768, 432, 1.0];
  const { page, chat } = a.windows;
  // ---- 1. The F4, as you buy it, and back to the whole page ----
  page.away = true;
  a.f4('full', 0, { view: 'front' }); a.cam(...WIDE, 0);
  a.say('This is a Keychron F4, with Keychron’s own firmware.', 4.3, .35);
  await a.wait(1.35); await a.press(1, { hold: 210 }); await a.wait(.95); await a.press(2, { hold: 210 }); await a.wait(1.6);
  page.away = false;
  a.f4('button', 1.45);
  a.say('In F4 Studio, you write your own programs for it.', 4.1, .55);
  await a.wait(2.7);
  // ---- 2. The simulator ----
  a.cam(1300, 330, 1.95, 2.6, .4);
  await a.move([KEY(0), .55, .02], 1.9);
  a.say('The simulator is an F4 on your screen. It shows how deep each key is.', 7.0, -.2);
  await a.wait(.25); await a.down('thock-soft');
  await a.wait(.35);
  await a.move([KEY(0), .6, .97], 1.7, 0); await a.wait(.35); await a.move([KEY(0), .5, .35], .7, 0); await a.move([KEY(0), .55, .97], .6, 0); await a.wait(.15);
  await a.up('thack-soft');
  await a.move([KEY(3), .4, .1], .55); await a.down('thock-soft'); await a.move([KEY(3), .5, .95], .7, 0); await a.wait(.15); await a.up('thack-soft');
  await a.move([KEY(2), .6, .15], .4); await a.down('thock-soft'); await a.move([KEY(2), .5, .95], .6, 0); await a.wait(.12); await a.up('thack-soft');
  await a.wait(.15);
  // ---- 3. The code: a new line, a mistake, and the correction ----
  a.cam(470, 372, 1.72, 2.4);
  const end = await a.eval("(() => { const m = $('paint').getBoundingClientRect(); return [m.x + 14 + 57 * 7.92, m.y + 12 + 9.5 * 21]; })()");
  a.say('Write your program in C, right in the browser.', 5.6, .9);
  await a.move(end, 1.5); await a.wait(.1); await a.click();
  await a.eval("(() => { const s = $('source'), at = s.value.lastIndexOf(';') + 1; s.setSelectionRange(at, at); })()");
  await a.wait(.35);
  await a.type('\nif (f4_pushed(BACK_LEFT, 3)) f4_type("Hello from the F4! ")', 17);
  await a.wait(.35);
  a.cam(768, 450, 1.13, 2.0);  // the code, the output and Run, until it is correct
  await a.click('#run', 1.25);
  a.say('An error shows its line. Click it to go there.', 4.6, .5);
  await a.until("$('status').textContent === '1 error'");
  await a.wait(.6);
  await a.click(['#output .error button', .3, .5], 1.15);
  await a.wait(.7); await a.type(';', 12); await a.wait(.45);
  await a.click('#run', 1.2);
  await a.until("$('status').textContent === 'Running'");
  a.say('The simulator shows what the F4 sends to the computer.', 5, .1);
  a.cam(1270, 470, 1.36, 2.2);
  await a.move([KEY(0), .5, .1], .75); await a.wait(.05); await a.down('thock-soft'); await a.move([KEY(0), .52, .97], .5, 0); await a.wait(.4); await a.up('thack-soft');
  await a.wait(.35); await a.down('thock-soft'); await a.wait(.2); await a.up('thack-soft'); await a.wait(1.2);
  // ---- 4. The examples ----
  a.cam(508, 280, 1.72, 2.2);  // near the examples
  a.say('Or start from an example.', 4.6, .9);
  await a.move(['#examples button:nth-child(2)', .5, .6], 1.8); await a.wait(.35);
  for (const k of [3, 4, 5, 6, 7, 8, 9, 10, 11]) { await a.move([`#examples button:nth-child(${k})`, .5, .55 + .06 * (k % 2)], .3, 0); await a.wait(.08); }
  a.cam(768, 432, 1.05, 2.2, .3);  // the examples and the simulator together
  await a.click(['#examples button:nth-child(9)', .5, .55], .6);
  await a.until("$('status').textContent === 'Running'");
  await a.wait(1.7);
  // ---- 5. The real F4 still has Keychron's firmware ----
  a.cam(420, 600, 1.42, 2.2);
  a.say('The real F4 still has Keychron’s firmware. It cannot run your programs.', 5.5, .7);
  await a.move(['#f4-status', .5, .6], 1.5);
  a.f4('button', 0, { view: 'front' }); a.f4('pip', .95);
  await a.wait(1.3);
  await a.move(['#f4-run', .55, .6], .7); await a.wait(1.3);
  a.f4('gone', .5);
  await a.move('#f4-firmware', .7); a.cam(768, 452, 1.42, 1.7); await a.wait(.5); await a.click();
  a.say('With the Studio firmware, your programs work. Keychron’s Launcher app does not.', 6.0, .3);
  await a.wait(.9); a.cam(780, 440, 1.52, 8);
  await a.move(['#firmware tbody tr:nth-child(2) td:nth-child(3)', .36, .6], 1.1); await a.wait(1.6);
  await a.move(['#firmware tbody tr:nth-child(1) td:nth-child(3)', .5, .6], .6); await a.wait(1.7);
  a.say('Later, you can go back to Keychron’s firmware.', 3.8, .3);
  await a.move(['#firmware-to-keychron', .5, .6], 1.0); await a.wait(1.4);
  await a.move('#firmware-to-studio', .9); a.cam(800, 372, 1.72, 2.1); await a.wait(.4); await a.click();
  await a.move(['#firmware li[data-step="choose"]', .62, .75], 1.1); await a.wait(1.0);
  // ---- 6. The drawing becomes the F4 on the table. The three steps are beside it: see STEPS in pictures.js ----
  a.f4('drawing', 0, { view: 'top' }); a.f4('full', 1.7, { after: .35 });
  await a.wait(1.75); a.cue('steps'); await a.wait(.4); page.away = true;
  await a.wait(1.1);
  a.cue('unplug'); await a.wait(.13); await a.eval('f4real.unplug()'); await a.wait(1.5);
  a.cue('toothpick'); a.f4('hole', 1.9); await a.wait(2.1 + 2.7);
  a.f4('full', 1.6); await a.wait(.5); a.cue('plug'); await a.wait(1.0); await a.eval('f4real.plug()'); await a.wait(1.5);
  a.cue('away'); await a.wait(1.9);
  // ---- 7. The installation: the window at the left, and the F4 beside it ----
  const box = await a.eval("(({ x, y }) => ({ x, y }))($('firmware').getBoundingClientRect())");
  const near = (zoom, y, d, after = 0) => a.cam(box.x + (960 - 38) / 1.07 / zoom, y, zoom, d, after, true);
  near(1.33, 388, 0);
  page.away = false; a.cue('steps end');
  a.f4('side', 1.7);
  await a.move(['#firmware li[data-step="choose"]:nth-of-type(3)', .5, .6], 1.6);
  a.say('The first time, Windows needs a driver: see step 2.', 4.3, -.3);
  await a.wait(3.2);
  near(1.3, 392, 1.7);
  a.say('Choose the F4. In this list, its name is “DFU in FS Mode”.', 4.8, .6);
  await a.click('#firmware-choose', 1.1); await a.wait(.9);
  await a.click(['#film-list .row', .3, .55], 1.0); await a.wait(.2); await a.click('#film-list .yes', .7);
  near(1.42, 470, 1.8, .1);
  await a.move(['#firmware-text', .3, .5], 1.0);
  await a.until("!$('firmware-save').disabled");
  a.say('Save a copy. With that file, you can go back.', 4.4, .1);
  await a.wait(.5); await a.click('#firmware-save', .7); await a.wait(1.0);
  await a.click('#film-save .yes', .9); await a.wait(1.0);
  a.say('The page builds the firmware, writes it, and checks it.', 5.0, .3);
  await a.click('#firmware-install', .8);
  near(1.5, 540, 2.6, .1);
  await a.move(['#firmware-text', .62, 1.12], 1.1);   // just below the text
  await a.until("$('firmware-text').textContent.startsWith('Done')");
  a.cue('lights');
  near(1.42, 500, 1.4, .1);
  a.say('Done: the F4 has the Studio firmware.', 4.6, .2);
  await a.wait(1.9);
  await a.move('#firmware-close', .8);
  a.f4('full', 1.5); a.cue('room', { to: .5, light: 1.5, d: 1.6 }); await a.wait(.15); await a.click();   // the lights are on again: first a good look
  await a.wait(1.45); page.away = true; a.cam(774, 440, 1.16, 0, 0, true); await a.wait(1.5);
  page.away = false; a.cue('room', { to: 1, light: 1, d: 1.6 });
  a.f4('full', 0, { view: 'turn', fade: 0 }); a.f4('corner', 1.8); a.f4('corner', 0, { view: 'front', fade: 0, after: 1.8 });   // on the way, the camera goes around it to the front
  a.say('Connect it once: for the browser, it is a new device.', 4.6, .8);
  await a.wait(1.0);
  await a.click('#f4-connect', 1.3); await a.wait(.5);
  await a.click(['#film-list .row', .3, .55], .95); await a.wait(.15); await a.click('#film-list .yes', .6);
  await a.until("$('f4-status').textContent === 'Ready'"); await a.wait(.3);
  // ---- 8. Run on F4: the memory game ----
  a.cam(520, 560, 1.32, 2.2);
  a.say('Run on F4 sends your program to the real keypad.', 4.4, .1);
  await a.eval('f4real.random = [3, 0, 1, 2]');  // the order of the lights in the game
  await a.move('#f4-run', 1.3); await a.wait(.6); await a.click();
  a.f4('pip', 1.1);
  await a.until("$('f4-status').textContent === 'Running'");
  a.cam(505, 575, 1.4, 9, .6);
  await a.move([640, 806], 1.0);
  await a.wait(.9);
  a.say('It is a memory game: repeat the lights.', 4.4, -.5);
  await a.press(1); await a.wait(.1 + 1.0 + .45);                 // start: light 3
  await a.press(3); await a.wait(.1 + 2.0 + .4);                  // right: lights 3, 0
  a.say('What the program prints comes back here.', 4.0, .2);
  await a.press(3); await a.press(0, { after: .42 }); await a.move(['#output', .32, .5], 1.0); await a.wait(2.92);  // right: lights 3, 0, 1
  a.say('A wrong key: game over.', 2.7, .75);
  await a.press(3); await a.press(0, { after: .4 }); await a.press(2, { after: .85 });    // and a wrong one
  await a.wait(.85 + 2.5);
  // ---- 9. VIBE ----
  a.f4('gone', .5);
  a.cam(720, 428, 1.3, 2.2);
  a.say('No idea how to write it? VIBE makes a prompt for an AI.', 5.4, .7);
  await a.move('#vibe-open', 1.35); a.cam(768, 432, 1.17, 1.8, .1); await a.wait(.6); await a.click();
  await a.wait(.7);
  await a.click('#vibe-ideas button:nth-child(6)', .9); await a.wait(.9);
  a.cam(768, 445, 1.24, 3);
  await a.click('#vibe-copy', 1.0);
  await a.wait(.45); await a.carry('page', 'chat');
  // ---- 10. To the AI chat, and back with its answer ----
  const middle = CHAT.x + CHAT.width / 2;
  chat.asleep = chat.away = false;
  a.cue('to chat');
  a.cam(middle, 411, 1.08, 1.8); a.cam(middle, 402, 1.5, 1.7, 1.9);  // first the whole window
  a.say('Paste the prompt into an AI chat.', 4.0, .9);
  await a.move(['chat: #ask', .8, .62], 1.9); await a.wait(.25); await a.click();
  page.away = true;
  await a.wait(.65); await a.paste(); await a.wait(1.35);
  await a.click('chat: #send', .7);
  a.say('The AI writes the program.', 6.2, .5);
  a.cam(middle, 330, 1.55, 1.6, .2);
  await a.move([middle + 470, 560], .9);
  await a.until("chat.state === 'typing'", 5, 'chat');
  a.cam(middle, 455, 1.42, 2.1, .35);
  const typing = a.t();
  await a.until("chat.state === 'done'", 20, 'chat');
  for (let s = typing; s < a.t(); s += .07) a.sound('ai', s - a.t());
  a.cam(middle - 60, 520, 1.62, 1.7, -.2);
  a.say('Copy its answer.', 2.5, .1);
  await a.wait(.35); await a.click('chat: #copy', 1.15);
  await a.wait(.75); await a.carry('chat', 'page');
  page.away = false;
  a.cue('to page');
  a.cam(768, 440, 1.1, 1.9); a.cam(768, 445, 1.22, 1.5, .9);
  a.say('Paste the answer. Your program runs.', 4.6, 1.1);
  await a.move('#vibe-paste', 1.9);
  chat.asleep = chat.away = true;
  await a.wait(.4); await a.click();
  a.cam(1130, 390, 1.3, 2.2, .1);  // the simulator shows it first
  await a.until("$('status').textContent === 'Running'");
  await a.move([KEY(1), .5, .1], .9); await a.down('thock-soft'); await a.move([KEY(1), .5, .97], .2, 0); await a.wait(.25); await a.up('thack-soft'); await a.wait(.9);
  // ---- 11. On the F4 again, and to the end ----
  a.cam(560, 520, 1.3, 2.4);
  await a.move('#f4-run', 1.6); await a.wait(.2); await a.click();
  a.f4('button', 0, { view: 'front', after: .6 }); a.f4('pip', .95, { after: .6 });   // the memory game has stopped then
  a.say('Your idea, on the real F4.', 4.0, 1.2);
  await a.until("$('f4-status').textContent === 'Running'");
  await a.move([905, 806], .9);
  await a.wait(.7);
  await a.press(2, { hold: 130 }); await a.wait(1.5);
  a.cue('last'); a.cue('room', { to: .3, light: 2.1, d: 3.6 }); a.f4('full', 2.3); a.dark = a.t() + 2.4;  // from here the F4 fills the picture
  await a.press(1, { hold: 130, after: .6 }); await a.wait(2.4);
  await a.press(3, { hold: 140 }); await a.wait(.95);
  await a.press(0, { hold: 140 }); await a.wait(.55);
  await a.press(2, { hold: 140 }); await a.wait(.5);
  a.cue('title');
  await a.press(1, { hold: 140 }); await a.wait(1.9);
  // all four: fireworks. The program asks for a number for each key, each millisecond; here a key flashes at calm moments, one after the other
  await a.eval("f4real.random = Array.from({ length: 6400 }, (_, n) => ([[30, 0], [390, 3], [750, 1], [1110, 2], [1440, 0]].some(([ms, key]) => n === 4 * ms + key) ? 0 : 500))");
  for (const k of [0, 1, 2, 3]) await a.press(k, { hold: 1500, after: k * .012 });
  await a.wait(3.0);
  await a.wait(2.2);
  a.cue('end');
};
Object.assign(module.exports, { ANSWER, CHAT });
