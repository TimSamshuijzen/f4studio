// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// firmware.js - installs the firmware from the page, on the made-up bootloader of usb.js. Nothing goes to a real F4.
//
//   node firmware.js install|wrong|again|look
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { crc32 } = require('zlib');
const { TEMPORARY, ok, test } = require('./browser.js');

const part = process.argv[2];
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

// What is on the F4 before: the backup of a real one if it is on this computer (it is not in the repository), and otherwise
// something made up, with the USB ID and the name of an F4. MADE_UP=1 always takes the second one.
const BACKUP = path.join(__dirname, '../../keychron-f4-he-8k-backup/f4-he-8k-full-flash-256KB.bin');
function madeUp() {
  const flash = Buffer.alloc(262144, 0xff);
  for (let at = 0; at < 110000; at += 32) crypto.createHash('sha256').update(`${at}`).digest().copy(flash, at);
  Buffer.from('120100020000004034346404', 'hex').copy(flash, 0x17d58); // the description of the USB device, where the real one is: after the part that the Studio firmware takes
  Buffer.from('Keychron F4 HE 8K\0', 'utf16le').copy(flash, 0x17d1a);
  return flash;
}
const original = fs.existsSync(BACKUP) && !process.env.MADE_UP ? fs.readFileSync(BACKUP) : madeUp();
const COPY = path.join(TEMPORARY, `original-${part}.bin`);

// The Studio firmware. The page builds it once (`install` always does), and then it stays in the temporary folder for the other parts.
const FIRMWARE = path.join(TEMPORARY, 'firmware.bin');
let firmware;
const installed = (from) => {
  const x = Buffer.from(from);
  x.fill(255, 0, Math.ceil(firmware.length / 2048) * 2048);
  firmware.copy(x);
  return x;
};
const withSettings = (from) => {
  const x = Buffer.from(from);
  for (let at = 0x3f400; at < 0x3fa00; at++) x[at] = at * 7;
  return x;
};

test(100, { setup: fs.readFileSync(`${__dirname}/usb.js`, 'utf8') }, async (c) => {
  const downloads = path.join(c.profile, 'downloads of the test');
  fs.mkdirSync(downloads);
  fs.writeFileSync(COPY, original);
  await c.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads, eventsEnabled: true });
  const text = () => c.text('firmware-text');
  const buttons = () => c.eval("['choose','install','restore','close'].filter(x=>!$('firmware-'+x).disabled).join()");
  const says = (s, ms = 9000) =>
    c
      .until(`$('firmware-text').textContent.includes(${JSON.stringify(s)}) && !$('firmware-close').disabled`, ms)
      .catch(async () => ok('text: ' + s, false, await text()));
  const flash = (bytes) => c.eval(`usb.flash = Uint8Array.from(atob('${bytes.toString('base64')}'), (x) => x.charCodeAt(0)); usb.plug(); 1`);
  const inFlash = async () =>
    Buffer.from(await c.eval("(()=>{let s='';for(const x of usb.flash)s+=String.fromCharCode(x);return btoa(s)})()"), 'base64');
  const choose = async () => {
    if ((await c.eval("$('firmware-choose').disabled")) && (await buttons()) === 'close') {
      await c.click('#firmware-close');
      await c.click('#f4-firmware');
    }
    await c.click('#firmware-choose');
  };
  // After a write that did not finish. The text depends on the name of the copy, and that name has the time in minutes.
  const chooseAgain = async () => {
    await choose();
    await c.until("!$('firmware-install').disabled", 9000);
    ok('found again', /Keep it|use the copy from before that: f4-copy-/.test(await text()), await text());
  };
  const file = async (name) => {
    const { root } = await c.send('DOM.getDocument');
    const { nodeId } = await c.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#firmware-file' });
    await c.send('DOM.setFileInputFiles', { nodeId, files: [name] });
  };
  const copies = async (n) => {
    for (let i = 0; i < 60; i++) {
      const l = fs.readdirSync(downloads).filter((x) => x.endsWith('.bin'));
      if (l.length >= n) return l;
      await c.sleep(50);
    }
    return fs.readdirSync(downloads);
  };
  const same = async (name) =>
    ok(
      name + ' | ' + (await text()),
      (await c.eval('usb.erases + usb.writes')) === 0 &&
        (await buttons()) === 'choose,close' &&
        (await c.eval("!$('firmware-steps').classList.contains('done')")) &&
        (await text()).includes('Nothing on the F4 was changed'),
      [await text(), await buttons()],
    );

  const useFirmware = async () => {
    if (!fs.existsSync(FIRMWARE) || sha(fs.readFileSync(FIRMWARE)) !== (await c.eval('FIRMWARE'))) {
      const made = await c.eval(
        "buildFirmware(() => {}).then((made) => { let s = ''; for (const x of made) s += String.fromCharCode(x); return btoa(s); })",
      );
      fs.writeFileSync(`${FIRMWARE}-${part}`, Buffer.from(made, 'base64'));
      fs.renameSync(`${FIRMWARE}-${part}`, FIRMWARE);
    }
    firmware = fs.readFileSync(FIRMWARE);
    await c.eval(
      `(()=>{const f = Uint8Array.from(atob('${firmware.toString('base64')}'), (x) => x.charCodeAt(0)); window.realBuild = buildFirmware; buildFirmware = async (show) => { show(.5); return f; }; })()`,
    );
  };
  // The same flash with a kept program, as f4_loader.c writes it: "F4PK", the size, the CRC-32, 0, and the program.
  const keep = async (from) => {
    const x = Buffer.from(from),
      size = 9000;
    crypto.createHash('shake256', { outputLength: size }).update('a program').digest().copy(x, 0x20010);
    [0x4b503446, size, crc32(x.subarray(0x20010, 0x20010 + size)), 0].forEach((value, i) => x.writeUInt32LE(value, 0x20000 + i * 4));
    return x;
  };
  await c.running();
  await flash(original);
  ok('the button is there', await c.eval("!$('f4-firmware').hidden && !$('f4-firmware').disabled"));
  if (part === 'install') {
    await c.shot('row.png');
    await c.click('#f4-run');
    await c.until("$('firmware').open");
    ok(
      'Run on F4 with other firmware: the window opens',
      (await c.eval('hidmock.asked')) === 1 && (await buttons()) === 'choose,close',
      await buttons(),
    );
    ok('and Run on F4 is ready again', (await c.text('f4-status')) === 'Not connected' && !(await c.eval('f4Busy')));
    await c.shot('steps.png');
    const places = [];
    const place = async () =>
      places.push(
        await c.eval(
          "['choose','install','restore','close'].map(x=>{const b=$('firmware-'+x).getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(Math.round)}).join(' ')",
        ),
      );
    await place();
    const t0 = Date.now();
    await choose();
    await says('Keep it');
    console.log('       read in', Date.now() - t0, 'ms;', await c.eval('usb.filter'));
    ok('found', (await text()).startsWith('This F4 has the firmware “Keychron F4 HE 8K”.') && (await buttons()) === 'install,restore,close', [
      await text(),
      await buttons(),
    ]);
    await c.shot('found.png');
    await place();
    const [copy] = await copies(1);
    await c.sleep(200);
    ok('the copy: ' + copy, fs.readFileSync(path.join(downloads, copy)).equals(original) && /^f4-copy-\d{4}-\d\d-\d\d-\d\d-\d\d\.bin$/.test(copy));
    ok('nothing written yet', (await c.eval('usb.erases + usb.writes')) === 0);
    await c.eval(
      '{ const build = buildFirmware; buildFirmware = async (show) => { const made = await build(show); buildFirmware.size = made.length; return made; }; }',
    );
    const t = Date.now();
    await c.click('#firmware-install');
    await c.sleep(3000);
    await c.shot('building.png');
    await place();
    await c.until('usb.writes > 20', 60000);
    const t2 = Date.now();
    ok('no Close during the work', (await buttons()) === '', await buttons());
    await c.shot('writing.png');
    await place();
    await says('Done', 60000);
    console.log('       built in', t2 - t, 'ms, written and checked after', Date.now() - t2, 'ms');
    await c.shot('done.png');
    await place();
    firmware = (await inFlash()).subarray(0, await c.eval('buildFirmware.size'));
    ok('exactly the firmware, and the rest as it was', sha(firmware) === (await c.eval('FIRMWARE')) && (await inFlash()).equals(installed(original)));
    console.log('      ', await c.eval("usb.erases + ' erases, ' + usb.writes + ' writes, left ' + usb.left"), '|', await text());
    fs.writeFileSync(FIRMWARE, firmware);
    ok('left the bootloader', (await c.eval('usb.left')) === 1);
    ok('no button moved', new Set(places).size === 1, [...new Set(places)]);
    await c.click('#firmware-close');
    ok('closed', !(await c.eval("$('firmware').open")));
  } else if (part === 'wrong') {
    await useFirmware();
    await c.click('#f4-firmware');
    await c.until("$('firmware').open");
    await c.eval('usb.choose = false');
    await choose();
    await c.sleep(150);
    ok('nothing chosen', (await buttons()) === 'choose,close' && (await text()) === '', await text());
    await c.eval('usb.choose = true');
    await c.eval('usb.fault = { open: true }');
    await choose();
    await says('driver');
    await same('no driver');
    await c.shot('driver.png');
    await c.eval('usb.fault = {}');
    await c.eval("usb.plug({ name: '@Internal Flash   /0x08000000/512*002Kg' })");
    await choose();
    await says('memory');
    await same('another chip');
    const other = Buffer.from(original);
    for (let at; (at = other.indexOf(Buffer.from('34346404', 'hex'))) >= 0; ) other.writeUInt16LE(0x0ba0, at + 2);
    await flash(other);
    await choose();
    await says('another keyboard');
    await same('another keyboard');
    await flash(original);
    await c.eval('usb.reads = 0; usb.fault = { unplugReading: 40 }');
    await choose();
    await says('changed');
    await same('unplugged while reading');
    await c.eval('usb.fault = {}');
    ok('no copy of all this', c.downloads.length === 0, c.downloads);
    await c.eval('usb.plug({ state: 10 })');
    await choose();
    await says('Keep it');
    ok('the bootloader had an error before: goes on', true);
    await c.eval('usb.unplug()');
    await says('was unplugged');
    ok('unplugged while the window waits', (await buttons()) === 'choose,close', await buttons());
    await c.eval('usb.plug()');
    await choose();
    await says('Keep it');
    await file(FIRMWARE);
    await says('is not a copy');
    ok('a wrong file | ' + (await text()), (await c.eval('usb.erases')) === 0 && (await buttons()) === 'install,restore,close');
    await c.shot('file.png');
    for (const n of [1, 20, 43, 45]) {
      await flash(original);
      await c.eval(`usb.fault = { unplug: ${n} }; usb.writes = 0`);
      if (n === 1) await c.eval('bootloader = null; firmwareStart()');
      await chooseAgain();
      await c.click('#firmware-install');
      await says('not complete');
      ok('the name of the good copy stays', (await c.eval("store.get('good-copy')")) === (await c.eval('copyName')));
      if (n === 20) {
        console.log('      ', await text());
        await c.shot('half.png');
      }
      await c.eval('usb.fault = {}; usb.plug()');
      await chooseAgain();
      await c.click('#firmware-install');
      await says('Done');
      ok(`unplugged after ${n} sectors, and again: good`, (await inFlash()).equals(installed(original)));
      await c.eval('usb.plug()');
      await c.click('#firmware-close');
      await c.click('#f4-firmware');
    }
  } else if (part === 'again') {
    await useFirmware();
    await c.click('#f4-firmware');
    await c.until("$('firmware').open");
    await flash(original);
    await c.eval('usb.writes = 0; usb.fault = { wrong: 9 }');
    await choose();
    await says('Keep it');
    await c.click('#firmware-install');
    await says('exactly');
    ok('a wrong byte is found | ' + (await text()), (await c.eval('usb.device.opened')) === false);
    await c.eval('usb.fault = {}');
    await c.eval('usb.plug()');
    await chooseAgain();
    await c.eval('usb.writes = usb.erases = 0');
    await c.click('#firmware-install');
    await says('Done');
    ok(
      'only the wrong sector again',
      (await c.eval('usb.erases')) === 1 && (await inFlash()).equals(installed(original)),
      await c.eval('usb.erases'),
    );
    await flash(Buffer.alloc(262144, 255));
    await choose();
    await says('no complete firmware');
    ok('empty', true);
    console.log('      ', await text());
    await file(COPY);
    await says('Done');
    ok('an empty F4: the copy goes back', (await inFlash()).equals(original));
    const studio = withSettings(installed(original));
    await flash(studio);
    await choose();
    await says('Keychron F4 Studio');
    await c.eval('usb.erases = 0');
    await file(COPY);
    await says('Done');
    ok('from the Studio firmware to the original | ' + (await text()), (await inFlash()).equals(original));
    console.log('      ', await c.eval('usb.erases'), 'erases');
    await flash(studio);
    await choose();
    await says('Keep it');
    await c.eval('usb.erases = 0');
    await c.click('#firmware-install');
    await says('already had');
    ok(
      'the same firmware again: writes nothing | ' + (await text()),
      (await c.eval('usb.erases')) === 0 && (await text()).startsWith('The F4 already had') && (await text()).includes('Its keys are now'),
    );
    const kept = await keep(studio);
    await flash(kept);
    await choose();
    await says('Keep it');
    await c.click('#firmware-install');
    await says('already had');
    ok('with a kept program | ' + (await text()), (await text()).includes('that you kept') && (await inFlash()).equals(kept));
    await c.shot('kept.png');
    const older = Buffer.from(kept);
    older[5000] ^= 1;
    await flash(older);
    await choose();
    await says('Keep it');
    await c.click('#firmware-install');
    await says('Done');
    ok('other firmware, with a kept program: the program stays', (await text()).includes('that you kept') && (await inFlash()).equals(kept));
    await flash(original);
    await choose();
    await says('Keep it');
    await c.eval("usb.erases = usb.writes = 0; window.fetch = async () => new Response('no', { status: 404 }); buildFirmware = realBuild");
    await c.click('#firmware-install');
    await says('changed');
    await same('no source on the server');
  } else {
    await c.click('#f4-firmware');
    for (const [w, h, m] of [
      [1024, 700, false],
      [390, 844, true],
      [360, 560, true],
    ]) {
      await c.size(w, h, m, m ? 2 : 1);
      await c.sleep(150);
      const b = await c.box('#firmware');
      ok(
        `${w} x ${h}: fits`,
        b.x >= 0 &&
          b.x + b.width <= w &&
          b.y >= 0 &&
          b.y + b.height <= h &&
          (await c.eval("$('firmware').scrollWidth <= $('firmware').clientWidth && document.documentElement.scrollWidth <= innerWidth")),
        b,
      );
      const drawing = await c.eval(`(() => {
        const svg = document.querySelector('#firmware svg'), { x, y, right, bottom } = svg.getBoundingClientRect();
        const inside = [...svg.querySelectorAll('circle, text, #clip')].map((one) => one.getBoundingClientRect()).every((one) => one.x >= x && one.y >= y && one.right <= right && one.bottom <= bottom);
        const words = document.createTreeWalker($('firmware'), NodeFilter.SHOW_TEXT), range = document.createRange(), under = [];
        while (words.nextNode()) {
          range.selectNodeContents(words.currentNode);
          const on = [...range.getClientRects()].some((one) => one.right > x && one.x < right && one.bottom > y && one.y < bottom);
          if (on && !svg.contains(words.currentNode)) under.push(words.currentNode.data);
        }
        return { inside, under };
      })()`);
      ok(`${w} x ${h}: the drawing is whole, and not on the words`, drawing.inside && !drawing.under.length, drawing);
      if (w > 820) ok(`${w} x ${h}: no scrolling`, await c.eval("$('firmware').scrollHeight <= $('firmware').clientHeight"));
      await c.shot(`look-${w}.png`);
    }
    await c.size(1440, 900);
    await c.escape();
    await c.sleep(100);
    ok('Esc closes the window', !(await c.eval("$('firmware').open")));
    for (const w of [821, 1024, 1920]) {
      await c.size(w, 900);
      await c.sleep(100);
      ok(`${w}: the row fits`, await c.eval("$('f4-bar').scrollWidth <= $('f4-bar').clientWidth"), 0);
      await c.shot(`row-${w}.png`);
    }
    await c.eval("f4 = {}; f4State = RUNNING; showF4('Running', 'on'); f4 = {}");
    await c.size(1024, 900);
    await c.sleep(50);
    await c.shot('row-on.png');
    ok('the full row fits', await c.eval("$('f4-bar').scrollWidth <= $('f4-bar').clientWidth"));
  }

  ok('nothing that the bootloader refuses', (await c.eval('usb.bad')).length === 0, await c.eval('usb.bad'));
  ok(
    'no other downloads',
    c.downloads.every((one) => one.startsWith('f4-copy-')),
    c.downloads,
  );
});
