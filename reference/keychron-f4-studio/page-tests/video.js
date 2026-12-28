// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// video.js - the button Video and its window: the video plays, stops when the window closes, and fits in the page.
//
//   node video.js
'use strict';
const { ok, test } = require('./browser.js');

test(60, {}, async (c) => {
  const isOpen = () => c.eval("$('video').open");
  const plays = (from = 0) => c.until(`!$('player').paused && $('player').currentTime > ${from}`, 10000);
  const stopped = () => c.until("!$('video').open && $('player').paused", 2000);

  await c.running();
  const order = await c.eval("[...document.querySelectorAll('nav > *')].map((one) => one.textContent).join()");
  ok('Video is left of About', order === 'Video,About,GitHub', order);
  const asked = () => c.eval("performance.getEntriesByType('resource').filter((one) => one.name.endsWith('.mp4')).length");
  ok('the page does not load the video by itself', (await c.eval("$('player').networkState === HTMLMediaElement.NETWORK_IDLE")) && !(await asked()), await asked());

  await c.click('#video-open');
  await plays();
  ok('a click opens the window, and the video plays', await isOpen(), 0);
  ok('with sound, and with the buttons of the browser', await c.eval("$('player').controls && !$('player').muted && $('player').volume === 1"), 0);
  const [width, height, seconds] = await c.eval("[$('player').videoWidth, $('player').videoHeight, $('player').duration]");
  ok('it is the whole video', width === 1920 && height === 1080 && seconds > 160 && seconds < 180, [width, height, seconds]);
  ok('the keyboard is for the video', await c.eval("document.activeElement === $('player')"), await c.eval('document.activeElement.id'));
  await c.tap(' ', 'Space', 32, ' ');
  await c.until("$('player').paused", 2000);
  await c.tap(' ', 'Space', 32, ' ');
  await plays();
  ok('the space bar stops it, and starts it again', await isOpen(), 0);
  await c.key('keyDown', 'q', 'KeyQ', 81);
  await c.sleep(50);
  ok('Q presses no key of the F4 here', (await c.eval('target.join()')) === '0,0,0,0', await c.eval('target.join()'));
  await c.key('keyUp', 'q', 'KeyQ', 81);

  for (const [w, h, mobile] of [
    [2560, 1440],
    [1920, 1080],
    [1440, 900],
    [1366, 650],
    [1024, 640],
    [844, 390, true],
    [390, 844, true],
    [320, 640, true],
  ]) {
    await c.size(w, h, mobile);
    await c.sleep(150);
    const now = await c.eval(`(() => {
      const box = $('video').getBoundingClientRect(), film = $('player').getBoundingClientRect(), close = document.querySelector('#video [data-close]').getBoundingClientRect();
      return { left: box.left, top: box.top, right: innerWidth - box.right, bottom: innerHeight - box.bottom, shape: film.width / film.height, width: film.width,
        scrolls: $('video').scrollHeight > $('video').clientHeight || $('video').scrollWidth > $('video').clientWidth, close: close.right < box.right && close.bottom <= film.top };
    })()`);
    const good = Math.min(now.left, now.top, now.right, now.bottom) >= 10 && Math.abs(now.shape - 16 / 9) < 0.01 && !now.scrolls && now.close;
    ok(`${w} x ${h}: fits, ${Math.round(now.width)} px wide`, good, now);
    await c.shot(`${w}.png`);
  }
  await c.size(1440, 900);

  await c.click('#video [data-close]');
  await stopped();
  ok('Close stops it', true);
  const place = await c.eval("$('player').currentTime");
  ok('the button has no focus then', await c.eval('document.activeElement === document.body'), await c.eval('document.activeElement.id'));
  await c.enter();
  ok('Enter does not open it again', !(await isOpen()), 0);
  await c.click('#video-open');
  await plays(place);
  ok('the next time, it goes on from there', place > 0, place);
  await c.escape();
  await stopped();
  ok('Esc stops it', true);
  await c.click('#video-open');
  await plays(place);
  await c.mouse('mousePressed', 12, 450);
  await c.mouse('mouseReleased', 12, 450);
  await stopped();
  ok('a click beside it stops it', true);
  await c.eval("$('video-open').click(); $('video').close()");
  await stopped();
  ok('closed before it plays', true);

  await c.click('#video-open');
  await plays();
  await c.eval(`(() => { const data = new DataTransfer(); data.setData('text/plain', '// Mine\\n#include "f4.h"\\nvoid loop(void) { }');
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); })()`);
  await stopped();
  ok('a program that you paste closes the window', (await c.eval('code')).startsWith('// Mine'), await c.eval('code'));
});
