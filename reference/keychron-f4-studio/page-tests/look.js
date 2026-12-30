// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// look.js - does everything fit, at many sizes of the window? It also makes pictures.
//
//   node look.js desk|phone|broken|nohid
'use strict';
const { RUNNING, ok, test } = require('./browser.js');

const part = process.argv[2];
const HID =
  "Object.defineProperty(navigator, 'hid', { value: { addEventListener() {}, async getDevices() { return []; }, async requestDevice() { return []; } } });";
const tooWide = 'document.documentElement.scrollWidth - innerWidth';
const tooHigh = 'document.documentElement.scrollHeight - innerHeight';
const column = "((e) => e.scrollHeight - e.clientHeight)(document.querySelector('.try'))"; // the right column: how far it scrolls
const rowFits = "$('f4-bar').offsetWidth > 0 && $('f4-bar').scrollWidth <= $('f4-bar').clientWidth";

const parts = {
  async desk(c) {
    // and the server unpacks the compiler itself, as Azure does
    await c.running();
    const names = `cards.map((card) => {
      const range = document.createRange();
      range.selectNodeContents(card.querySelector('b'));
      const text = range.getBoundingClientRect(), box = card.getBoundingClientRect();
      return [card.textContent, box.width, text.height < 36 && text.bottom <= box.bottom && text.width <= box.width - 2];
    })`;
    for (const [width, height, mobile] of [
      [1920, 1080],
      [1440, 900],
      [1366, 768],
      [1024, 640],
      [900, 700],
      [821, 700],
      [768, 1024, true],
      [390, 844, true],
      [320, 640, true],
    ]) {
      await c.size(width, height, mobile);
      await c.sleep(200);
      const now =
        await c.eval(`({ tooWide: ${tooWide}, tooHigh: ${tooHigh}, column: ${column}, header: document.querySelector('.banner').offsetHeight, rowFits: ${rowFits},
        free: document.querySelector('.banner nav').getBoundingClientRect().left - Math.max(...[...document.querySelectorAll('.banner :is(h1, p)')].map((x) => x.getBoundingClientRect().right)) })`);
      const good =
        now.tooWide <= 0 && now.header === 50 && now.free > 0 && now.rowFits && (mobile || now.tooHigh <= 0) && (width < 1366 || now.column <= 0);
      ok(`${width} x ${height}: fits`, good, now);
      const cards = await c.eval(names);
      ok('  eleven cards, and their names fit in two lines', cards.length === 11 && cards.every(([, , fits]) => fits), cards);
      if (width >= 1366) {
        const gallery = await c.eval("[$('examples').scrollWidth, $('examples').clientWidth]");
        ok('  all cards in view', gallery[0] <= gallery[1], [gallery, cards[0][1]]);
      }
      if (width === 1920) ok('  they are 82 px wide', cards.every(([, wide]) => wide === 82), cards);
      await c.shot(`${width}.png`);
    }
    await c.size(1440, 900, false, 2);
    await c.sleep(150);
    const { x, y } = await c.box('.f4');
    await c.shot('keypad.png', { x: x - 20, y: y - 10, width: 400, height: 410 });
    await c.shot('cards.png', { x: 0, y: 44, width: 920, height: 170 });
  },
  async phone(c) {
    await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await c.running();
    await c.eval("load(EXAMPLES.find((e) => e.name === 'Mouse').code, 'Mouse')");
    await c.running();
    ok('fits', (await c.eval(tooWide)) <= 0, await c.eval(tooWide));
    const rules = await c.eval(
      "[matchMedia('(pointer: coarse)').matches, getComputedStyle($('source')).fontSize, getComputedStyle(document.querySelector('.letter')).display].join()",
    );
    ok('the rules for touch: 16 px in the editor, so the phone does not zoom in, and no letters on the keys', rules === 'true,16px,none', rules);
    await c.shot('all.png', { x: 0, y: 0, width: 390, height: await c.eval('document.documentElement.scrollHeight') });
    await c.eval("document.querySelector('.f4').scrollIntoView({ block: 'center' })");
    await c.sleep(100);
    const keys = await c.eval(
      "[...document.querySelectorAll('.cap')].map((x) => { const b = x.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height * .7 }; })",
    );
    await c.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { ...keys[2], id: 1 },
        { ...keys[3], id: 2 },
      ],
    });
    await c.sleep(250);
    const target = await c.eval('target');
    ok('two fingers push two keys', target[0] === 0 && target[1] === 0 && target[2] > 2 && target[3] > 2, target);
    await c.shot('touch.png');
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await c.sleep(200);
    ok('let go', (await c.eval('target.join()')) === '0,0,0,0', await c.eval('target'));
  },
  async broken(c) {
    await c.until("typeof $ === 'function' && $('status').classList.contains('bad')");
    ok(
      'without the compiler: a message, and Run does not work',
      await c.eval("$('output').textContent.length > 20 && $('run').disabled"),
      await c.text('output'),
    );
    console.log(`       ${await c.text('status')} | ${await c.text('output')}`);
    c.errors.length = 0; // the browser itself reports the file that is not there
  },
  async nohid(c) {
    await c.running();
    ok(
      'without WebHID: the row is hidden, and a line tells why',
      await c.eval(
        "$('f4-bar').hidden && !$('f4-bar').offsetHeight && document.querySelector('footer').innerText.includes('open this page in Chrome or Edge')",
      ),
      await c.eval("document.querySelector('footer').innerText"),
    );
    await c.shot('page.png');
  },
};

const NO_COMPILER = `if (typeof document !== 'undefined') {
  const Old = Worker;
  window.Worker = class extends Old { postMessage(m) { super.postMessage(m?.url ? { ...m, url: m.url.replace('compiler/', 'nothing/') } : m); } };
}`;
test(
  70,
  {
    desk: { unpacks: true, setup: HID },
    phone: { width: 390, height: 844, mobile: true },
    broken: { setup: NO_COMPILER },
    nohid: { setup: "Object.defineProperty(Navigator.prototype, 'hid', { value: undefined })" },
  }[part],
  parts[part],
);
