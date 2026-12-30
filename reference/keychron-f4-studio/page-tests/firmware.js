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

// The window of the browser that asks where to save a file. The file goes to a private folder of the page.
const SAVER = `window.saver = { choose: true, fault: '', names: [] };
window.showSaveFilePicker = async ({ suggestedName }) => {
  if (!navigator.userActivation.isActive) throw new DOMException('Must be handling a user gesture.', 'SecurityError');
  if (!saver.choose) throw new DOMException('The user aborted a request.', 'AbortError');
  const file = await (await navigator.storage.getDirectory()).getFileHandle(suggestedName, { create: true });
  if (saver.fault === 'full') file.createWritable = async () => { throw new DOMException('There is no room left.', 'QuotaExceededError'); };
  if (saver.fault === 'wrong') file.getFile = async () => new Blob([new Uint8Array(262144)]);
  saver.names.push(suggestedName);
  return file;
};`;

test(100, { setup: fs.readFileSync(`${__dirname}/usb.js`, 'utf8') + SAVER }, async (c) => {
  fs.writeFileSync(COPY, original);
  await c.send('Browser.setDownloadBehavior', { behavior: 'deny', eventsEnabled: true });
  const text = () => c.text('firmware-text');
  const buttons = () => c.eval("['copy','choose','save','install','put','back','close'].filter((x) => $('firmware-' + x).checkVisibility({ visibilityProperty: true }) && !$('firmware-' + x).disabled).join()");
  const says = (s, ms = 9000) =>
    c
      .until(`$('firmware-text').textContent.includes(${JSON.stringify(s)}) && !$('firmware-close').disabled`, ms)
      .catch(async () => ok('text: ' + s, false, await text()));
  const flash = (bytes) => c.eval(`usb.flash = Uint8Array.from(atob('${bytes.toString('base64')}'), (x) => x.charCodeAt(0)); usb.plug(); 1`);
  const inFlash = async () =>
    Buffer.from(await c.eval("(()=>{let s='';for(const x of usb.flash)s+=String.fromCharCode(x);return btoa(s)})()"), 'base64');
  // Opens the window at the steps to one firmware: 'studio' or 'keychron'.
  const begin = async (goal) => {
    if (!(await c.eval("$('firmware').open"))) await c.click('#f4-firmware');
    if (await c.eval("goal !== ''")) await c.click('#firmware-back');
    await c.click(`#firmware-to-${goal}`);
    await c.until(`goal === '${goal}'`, 1000);
  };
  const choose = () => c.click('#firmware-choose');
  const ready = (name) => c.until(`!$('firmware-${name}').disabled`, 9000).catch(async () => ok('ready: ' + name, false, await text()));
  const save = async () => {
    await c.click('#firmware-save');
    await ready('install');
  };
  // From the start to the button that installs.
  const toInstall = async () => {
    await begin('studio');
    await choose();
    await ready('save');
    await save();
  };
  const saved = async (name) =>
    Buffer.from(
      await c.eval(`(async () => {
        const file = await (await (await navigator.storage.getDirectory()).getFileHandle(${JSON.stringify(name)})).getFile();
        let s = ''; for (const x of new Uint8Array(await file.arrayBuffer())) s += String.fromCharCode(x); return btoa(s);
      })()`),
      'base64',
    );
  const file = async (name) => {
    const { root } = await c.send('DOM.getDocument');
    const { nodeId } = await c.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#firmware-file' });
    await c.send('DOM.setFileInputFiles', { nodeId, files: [name] });
  };
  const same = async (name) =>
    ok(
      name + ' | ' + (await text()),
      (await c.eval('usb.erases + usb.writes')) === 0 &&
        (await buttons()) === 'choose,back,close' &&
        (await c.eval('bootloader === null')) &&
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
      'Run on F4 with other firmware: first the choice, and the F4 has the firmware of Keychron now',
      (await c.eval("hidmock.asked === 1 && goal === '' && $('has-keychron').textContent !== '' && $('has-studio').textContent === '' && $('firmware-to-keychron').disabled")) &&
        (await buttons()) === '',
      await buttons(),
    );
    ok('and Run on F4 now waits for the Studio firmware', (await c.text('f4-status')) === 'Keychron firmware' && (await c.eval("!f4Busy && $('f4-run').disabled")), await c.text('f4-status'));
    await c.shot('choice.png');
    const closeAt = () => c.eval("[...$('firmware').querySelectorAll('button')].filter((x) => x.textContent === 'Close' && x.checkVisibility({ visibilityProperty: true })).map((x) => { const b = x.getBoundingClientRect(); return [b.x, b.y].map(Math.round).join(); }).join(' ')");
    const closes = [await closeAt()];
    const places = [];
    const place = async () => {
      places.push(
        await c.eval(
          "['choose','save','install','back','close'].map(x=>{const b=$('firmware-'+x).getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(Math.round)}).join(' ')",
        ),
      );
      closes.push(await closeAt());
    };
    await c.enter();
    ok('Enter of the F4 presses nothing in the window', (await c.eval("goal === '' && $('firmware').open")) === true);
    await begin('studio');
    ok('the steps', (await buttons()) === 'choose,back,close' && (await text()) === '', await buttons());
    await c.shot('steps.png');
    await place();
    const t0 = Date.now();
    await choose();
    await ready('save');
    console.log('       read in', Date.now() - t0, 'ms;', await c.eval('usb.filter'));
    ok('found, and no Install without a copy', (await text()).startsWith('This F4 has Keychron’s firmware.') && (await buttons()) === 'save,back,close', [
      await text(),
      await buttons(),
    ]);
    await c.shot('found.png');
    await place();
    await save();
    const copyFile = await c.eval('copyName');
    ok('the copy: ' + copyFile, (await saved(copyFile)).equals(original) && /^f4-keychron-firmware-\d{4}-\d\d-\d\d\.bin$/.test(copyFile));
    ok('now Install | ' + (await text()), (await buttons()) === 'install,back,close' && (await text()).includes(copyFile), await buttons());
    await place();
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
    ok('no Close and no Back during the work', (await buttons()) === '', await buttons());
    await c.escape();
    ok('and no Esc', await c.eval("$('firmware').open"));
    await c.shot('writing.png');
    await place();
    await says('Done', 60000);
    console.log('       built in', t2 - t, 'ms, written and checked after', Date.now() - t2, 'ms');
    await c.shot('done.png');
    await place();
    firmware = (await inFlash()).subarray(0, await c.eval('buildFirmware.size'));
    ok('exactly the firmware, and the rest as it was', sha(firmware) === (await c.eval('FIRMWARE')) && (await inFlash()).equals(installed(original)));
    console.log('      ', await c.eval("usb.erases + ' erases, ' + usb.writes + ' writes, left ' + usb.left"), '|', await text());
    ok('it tells what changed, and the way back', /Keychron Launcher does not work with it/.test(await text()) && (await text()).includes(copyFile), await text());
    fs.writeFileSync(FIRMWARE, firmware);
    ok('left the bootloader', (await c.eval('usb.left')) === 1);
    ok('no button moved', new Set(places).size === 1, [...new Set(places)]);
    await c.eval('usb.plug(); f4Other = null; showNoF4()');
    await begin('keychron');
    closes.push(await closeAt());
    ok('Close is in the same place on all screens', new Set(closes).size === 1, [...new Set(closes)]);
    await c.click('#firmware-close');
    ok('closed', !(await c.eval("$('firmware').open")));
    await c.click('#f4-firmware');
    ok('and the next time, it starts with the choice', await c.eval("goal === ''"));
  } else if (part === 'wrong') {
    await useFirmware();
    await begin('studio');
    await c.eval('usb.choose = false');
    await choose();
    await c.sleep(150);
    ok('nothing chosen', (await buttons()) === 'choose,back,close' && (await text()) === '', await text());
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
    await c.eval('usb.plug({ state: 10 })');
    await choose();
    await ready('save');
    ok('the bootloader had an error before: goes on', true);
    await c.eval('usb.unplug()');
    await says('was unplugged');
    ok('unplugged while the window waits', (await buttons()) === 'choose,back,close', await buttons());

    // The copy must be good before Install works.
    await c.eval('usb.plug()');
    await choose();
    await ready('save');
    await c.eval('saver.choose = false');
    await c.click('#firmware-save');
    await c.sleep(150);
    ok('no place chosen: no Install', (await buttons()) === 'save,back,close' && (await text()).startsWith('This F4 has'), [await buttons(), await text()]);
    await c.eval('saver.choose = true');
    for (const [fault, words] of [
      ['full', 'no room left'],
      ['wrong', 'not the same'],
    ]) {
      await c.eval(`saver.fault = '${fault}'`);
      await c.click('#firmware-save');
      await says(words);
      ok(`a copy that is not good (${fault}): no Install | ${await text()}`, (await buttons()) === 'save,back,close', await buttons());
    }
    await c.shot('copy.png');
    await c.eval("saver.fault = ''; saver.picker = showSaveFilePicker; delete window.showSaveFilePicker; window.showSaveFilePicker = undefined");
    await c.click('#firmware-save');
    await says('use Chrome or Edge');
    ok('a browser that cannot save: no Install', (await buttons()) === 'save,back,close', await buttons());
    await c.eval('window.showSaveFilePicker = saver.picker');
    await save();
    await c.click('#firmware-back');
    ok('Back: lets go of the F4', await c.eval("goal === '' && bootloader === null && !usb.device.opened"));
    ok('nothing written by all this', (await c.eval('usb.erases + usb.writes')) === 0);

    // To go back: the file comes first.
    await begin('keychron');
    ok('first the copy', (await buttons()) === 'copy,back,close', await buttons());
    await file(FIRMWARE);
    await says('is not a copy');
    ok('a wrong file | ' + (await text()), (await buttons()) === 'copy,back,close', await buttons());
    await c.shot('file.png');
    fs.writeFileSync(`${COPY}.studio`, installed(original));
    await file(`${COPY}.studio`);
    await says('has the Studio firmware');
    ok('a copy of the Studio firmware | ' + (await text()), (await buttons()) === 'copy,back,close', await buttons());
    fs.unlinkSync(`${COPY}.studio`);
    const half = path.join(TEMPORARY, 'f4-incomplete-firmware-test.bin');
    fs.writeFileSync(half, original);
    await file(half);
    await says('Careful');
    ok('a copy from after an installation that did not finish | ' + (await text()), (await buttons()) === 'copy,choose,back,close', await buttons());
    fs.unlinkSync(half);
    await file(COPY);
    await says('Good');
    ok('the right one | ' + (await text()), (await buttons()) === 'copy,choose,back,close', await buttons());

    for (const n of [1, 20, 43, 45]) {
      await flash(original);
      await c.eval(`usb.fault = { unplug: ${n} }; usb.writes = 0`);
      await toInstall();
      const good = await c.eval('copyName');
      await c.click('#firmware-install');
      await says('not complete');
      ok('the name of the good copy stays', (await c.eval("store.get('good-copy')")) === good && (await text()).includes(good), await text());
      if (n === 20) {
        console.log('      ', await text());
        await c.shot('half.png');
      }
      await c.eval('usb.fault = {}; usb.plug()');
      await choose();
      await ready('install');
      ok('found again: the good copy is that one', (await text()).includes(`still good: ${good}`) && (await buttons()) === 'save,install,back,close', [
        await text(),
        await buttons(),
      ]);
      if (n === 20) {
        await c.shot('again.png');
        await c.click('#firmware-save');
        await says('keep both files');
        ok('what is on it now can be saved too, with another name | ' + (await text()), /^f4-incomplete-firmware-/.test(await c.eval('copyName')) && (await text()).includes(good));
      }
      await c.click('#firmware-install');
      await says('Done');
      ok(`unplugged after ${n} sectors, and again: good`, (await inFlash()).equals(installed(original)) && !(await c.eval("store.get('good-copy')")));
      ok('it still names the good copy', (await text()).includes(`use your copy ${good}`), await text());
      await c.eval('usb.plug()');
    }
  } else if (part === 'again') {
    await useFirmware();
    await flash(original);
    await c.eval('usb.writes = 0; usb.fault = { wrong: 9 }');
    await toInstall();
    await c.click('#firmware-install');
    await says('exactly');
    ok('a wrong byte is found | ' + (await text()), (await c.eval('usb.device.opened')) === false);
    await c.eval('usb.fault = {}');
    await c.eval('usb.plug()');
    await choose();
    await ready('install');
    await c.eval('usb.writes = usb.erases = 0');
    await c.click('#firmware-install');
    await says('Done');
    ok(
      'only the wrong sector again',
      (await c.eval('usb.erases')) === 1 && (await inFlash()).equals(installed(original)),
      await c.eval('usb.erases'),
    );

    await flash(Buffer.alloc(262144, 255));
    await begin('studio');
    await choose();
    await ready('save');
    ok('empty | ' + (await text()), (await text()).startsWith('There is no complete firmware'));
    const back = async () => {
      await begin('keychron');
      await file(COPY);
      await says('Good');
      await choose();
      await ready('put');
    };
    await back();
    await c.click('#firmware-put');
    await says('Done');
    ok('an empty F4: the copy goes back', (await inFlash()).equals(original));

    const studio = withSettings(installed(original));
    const kept = await keep(studio);
    await flash(kept);
    await c.eval('usb.erases = 0');
    await back();
    ok('a kept program goes away: it says so before | ' + (await text()), (await text()).includes('goes away') && (await c.eval('usb.erases')) === 0, await text());
    await c.shot('back.png');
    await c.click('#firmware-put');
    await says('Done');
    ok('from the Studio firmware to the original | ' + (await text()), (await inFlash()).equals(original) && (await text()).includes('Keychron Launcher works with it again'));
    console.log('      ', await c.eval('usb.erases'), 'erases');
    await c.shot('original.png');

    await flash(studio);
    await c.eval('usb.writes = 0; usb.fault = { unplug: 10 }');
    await back();
    await c.click('#firmware-put');
    await says('not complete');
    const good = path.basename(COPY);
    ok('unplugged on the way back | ' + (await text()), (await c.eval("store.get('good-copy')")) === good && (await buttons()) === 'copy,choose,back,close', await buttons());
    await c.eval('usb.fault = {}; usb.plug()');
    await begin('studio');
    await choose();
    await ready('install');
    ok('then the other firmware: it still knows the good copy', (await text()).includes(`still good: ${good}`), await text());
    await back();
    ok('again', (await text()).startsWith('The last time did not finish'), await text());
    await c.click('#firmware-put');
    await says('Done');
    ok('and now it is good', (await inFlash()).equals(original) && !(await c.eval("store.get('good-copy')")));

    // An F4 that has the Studio firmware already: it needs no copy.
    const install = async () => {
      await begin('studio');
      await choose();
      await ready('install');
    };
    await flash(studio);
    await install();
    ok('it has the Studio firmware already: no copy | ' + (await text()), (await buttons()) === 'install,back,close' && (await text()).includes('the newest version'), await buttons());
    await c.eval('usb.erases = 0');
    await c.click('#firmware-install');
    await says('already had');
    ok('the same firmware again: writes nothing | ' + (await text()), (await c.eval('usb.erases')) === 0);
    await flash(kept);
    await install();
    await c.click('#firmware-install');
    await says('already had');
    ok('with a kept program | ' + (await text()), (await text()).includes('that you kept') && (await inFlash()).equals(kept));
    await c.shot('kept.png');
    const older = Buffer.from(kept);
    older[5000] ^= 1;
    await flash(older);
    await install();
    await c.click('#firmware-install');
    await says('Done');
    ok('older Studio firmware, with a kept program: the program stays', (await text()).includes('that you kept') && (await inFlash()).equals(kept));

    const qmk = Buffer.from(original);
    for (let at = -1; (at = qmk.indexOf(Buffer.from('Keychron F4 HE 8K\0', 'utf16le'), at + 1)) >= 0; ) Buffer.from('Keychron F4 Other\0', 'utf16le').copy(qmk, at);
    await flash(qmk);
    await toInstall();
    ok('another firmware: a copy with another name', /^f4-other-firmware-/.test(await c.eval('copyName')), await c.eval('copyName'));

    await flash(original);
    await toInstall();
    await c.eval("usb.erases = usb.writes = 0; window.fetch = async () => new Response('no', { status: 404 }); buildFirmware = realBuild");
    await c.click('#firmware-install');
    await says('changed');
    await same('no source on the server');
  } else {
    await c.click('#f4-firmware');
    const longest = 'Done: the F4 has the Studio firmware. The program that you kept on it still runs. Keychron Launcher does not work with it. To go back, click Firmware, and use your copy f4-keychron-firmware-2026-12-28.bin. ';
    for (const goal of ['', 'studio', 'keychron']) {
      await c.eval(`showGoal('${goal}'); ${goal ? `showWork('choose', ${JSON.stringify(longest)} + TO_CONNECT)` : ''}`);
      const name = goal || 'choice';
      for (const [w, h, m] of [
        [1024, 640, false],
        [821, 700, false],
        [390, 844, true],
        [360, 560, true],
      ]) {
        await c.size(w, h, m, m ? 2 : 1);
        await c.sleep(150);
        const b = await c.box('#firmware');
        ok(
          `${name}, ${w} x ${h}: fits`,
          b.x >= 0 &&
            b.x + b.width <= w &&
            b.y >= 0 &&
            b.y + b.height <= h &&
            (await c.eval("$('firmware').scrollWidth <= $('firmware').clientWidth && document.documentElement.scrollWidth <= innerWidth")) &&
            !(await c.eval("[...$('firmware').querySelectorAll('.button')].some((x) => x.scrollWidth > x.clientWidth)")),
          b,
        );
        if (w > 820) ok(`${name}, ${w} x ${h}: no scrolling`, await c.eval("$('firmware').scrollHeight <= $('firmware').clientHeight"));
        if (goal) {
          const drawing = await c.eval(`(() => {
            const svg = document.querySelector('#firmware svg'), { x, y, right, bottom } = svg.getBoundingClientRect();
            const inside = [...svg.querySelectorAll('circle, text, #toothpick')].map((one) => one.getBoundingClientRect()).every((one) => one.x >= x && one.y >= y && one.right <= right && one.bottom <= bottom);
            const words = document.createTreeWalker($('firmware-work'), NodeFilter.SHOW_TEXT), range = document.createRange(), under = [];
            while (words.nextNode()) {
              range.selectNodeContents(words.currentNode);
              const on = [...range.getClientRects()].some((one) => one.right > x && one.x < right && one.bottom > y && one.y < bottom);
              if (on && !svg.contains(words.currentNode)) under.push(words.currentNode.data);
            }
            return { inside, under };
          })()`);
          ok(`${name}, ${w} x ${h}: the drawing is whole, and not on the words`, drawing.inside && !drawing.under.length, drawing);
        }
        await c.shot(`${name}-${w}.png`);
      }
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
  ok('no downloads', c.downloads.length === 0, c.downloads);
});
