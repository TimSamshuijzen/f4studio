// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// script.js - the sequence of the film. Times are in seconds, places in the pixels of the page (1536 by 864). The window of the
// AI chat (chat.html) stands to the right of it.
const fs = require('fs'), path = require('path');
const ANSWER = fs.readFileSync(path.join(__dirname, '../page-tests/answers/lights.md'), 'utf8').replace(/\r\n/g, '\n');
const KEY = (n) => `.key:nth-child(${n + 1}) .ruler`;
const CHAT = { x: 1736, width: 1120 };
module.exports = async (a) => {
  const WIDE = [768, 432, 1.0];
  // ---- 1. The title, and back to the whole page ----
  a.cue('start');
  a.cam(300, 92, 2.75, 0); a.cam(330, 100, 2.6, 3); a.cam(...WIDE, 3.6, 1.5);
  await a.wait(3.6);
  // ---- 2. The simulator ----
  a.cam(1300, 330, 1.95, 2.6, .4);
  await a.move([KEY(0), .55, .02], 1.9);
  a.say('Four magnetic keys. Your program knows how deep each one is.', 7.2, -.2);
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
  a.say('Write your own in C, right in the browser.', 5.6, .9);
  await a.move(end, 1.5); await a.wait(.1); await a.click();
  await a.eval("(() => { const s = $('source'), at = s.value.lastIndexOf(';') + 1; s.setSelectionRange(at, at); })()");
  await a.wait(.35);
  await a.type('\nif (f4_pushed(BACK_LEFT, 3)) f4_type("Hello from the F4! ")', 17);
  await a.wait(.35);
  a.cam(740, 470, 1.12, 1.9);
  await a.click('#run', 1.25);
  a.say('Mistakes appear with their line. Click one to go there.', 4.6, .5);
  await a.until("$('status').textContent === '1 error'");
  a.cam(560, 560, 1.5, 2.2, .1);
  await a.wait(.55);
  await a.click(['#output .error button', .3, .5], 1.15);
  a.cam(500, 420, 1.72, 1.9);
  await a.wait(.75); await a.type(';', 12); await a.wait(.4);
  a.cam(1210, 450, 1.24, 2.3);
  await a.click('#run', 1.15);
  await a.until("$('status').textContent === 'Running'");
  a.say('The simulator shows what the F4 sends to the computer.', 5, .1);
  a.cam(1270, 470, 1.36, 3);
  await a.move([KEY(0), .5, .1], .75); await a.wait(.05); await a.down('thock-soft'); await a.move([KEY(0), .52, .97], .5, 0); await a.wait(.4); await a.up('thack-soft');
  await a.wait(.35); await a.down('thock-soft'); await a.wait(.2); await a.up('thack-soft'); await a.wait(1.1);
  // ---- 4. The examples ----
  a.cam(420, 236, 1.8, 2.5);
  a.say('Or start from an example.', 4.2, 1.1);
  await a.move(['#examples button:nth-child(2)', .5, .6], 1.5); await a.wait(.25);
  for (const k of [3, 4, 5, 6, 7, 8]) { await a.move([`#examples button:nth-child(${k})`, .5, .55 + .06 * (k % 2)], .27, 0); await a.wait(.03); }
  a.cam(560, 330, 1.45, 2.2, -.5);
  await a.click(['#examples button:nth-child(9)', .5, .55], .4);
  await a.until("$('status').textContent === 'Running'");
  await a.wait(.8);
  // ---- 5. Run on F4: the memory game ----
  a.cam(520, 560, 1.32, 2.2);
  a.say('Run on F4 sends your program to the real keypad.', 5.2, .5);
  await a.eval('f4real.random = [3, 0, 1, 2]');  // the order of the lights in the game
  await a.move('#f4-run', 1.5); await a.wait(.3); await a.click();
  a.cue('f4 in');
  await a.until("$('f4-status').textContent === 'Running'");
  a.cam(505, 575, 1.4, 9, .6);
  await a.move([905, 806], 1.0);
  await a.wait(1.1);
  await a.press(1); await a.wait(.1 + 1.0 + .45);                 // start: light 3
  a.say('It runs on the F4 itself. What it prints comes back here.', 6.4, .2);
  await a.press(3); await a.wait(.1 + 2.0 + .4);                  // right: lights 3, 0
  await a.press(3); await a.press(0, { after: .42 }); await a.wait(.42 + .1 + 3.0 + .4);  // right: lights 3, 0, 1
  await a.press(3); await a.press(0, { after: .4 }); await a.press(2, { after: .85 });    // and a wrong one
  await a.wait(.85 + 1.9);
  // ---- 6. VIBE ----
  a.cue('f4 out');
  a.cam(720, 428, 1.3, 2.2);
  a.say('No idea how to write it? VIBE makes a prompt for an AI.', 5.4, .7);
  await a.move('#vibe-open', 1.35); await a.wait(.45); await a.click();
  a.cam(768, 432, 1.17, 2.2);
  await a.wait(.7);
  await a.click('#vibe-ideas button:nth-child(4)', .9); await a.wait(.9);
  a.cam(768, 445, 1.24, 3);
  await a.click('#vibe-copy', 1.0);
  await a.wait(.45); await a.carry('page', 'chat');
  // ---- 7. To the AI chat, and back with its answer ----
  const { page, chat } = a.windows, middle = CHAT.x + CHAT.width / 2;
  chat.asleep = chat.away = false;
  a.cue('to chat');
  a.cam(middle, 411, 1.08, 1.8); a.cam(middle, 402, 1.5, 1.7, 1.9);  // first the whole window
  a.say('Paste the prompt in an AI chat.', 4.0, .9);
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
  a.cam(768, 432, 1.02, 2.6, .1);
  await a.until("$('status').textContent === 'Running'");
  await a.wait(.5);
  // ---- 8. On the F4 again, and to the end ----
  a.cam(560, 520, 1.3, 2.4, .2);
  await a.move('#f4-run', 1.5); await a.wait(.2); await a.click();
  a.cue('f4 in');
  await a.until("$('f4-status').textContent === 'Running'");
  await a.move([905, 806], .9);
  await a.wait(.7);
  await a.press(2, { hold: 130 }); await a.wait(1.5);
  a.cue('f4 full'); a.dark = a.t() + 2.4;  // from here the F4 fills the picture
  await a.press(1, { hold: 130, after: .6 }); await a.wait(2.4);
  await a.press(3, { hold: 140 }); await a.wait(.95);
  await a.press(0, { hold: 140 }); await a.wait(.55);
  await a.press(2, { hold: 140 }); await a.wait(.5);
  a.cue('title');
  await a.press(1, { hold: 140 }); await a.wait(1.9);
  for (const k of [0, 1, 2, 3]) await a.press(k, { hold: 1500, after: k * .012 });  // all four: fireworks
  await a.wait(3.0);
  await a.wait(2.2);
  a.cue('end');
};
Object.assign(module.exports, { ANSWER, CHAT });
