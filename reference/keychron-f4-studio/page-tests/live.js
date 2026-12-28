// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// live.js - is the page online the same as src/, and does it work? It also builds the firmware in the page, but nothing
// goes to an F4.
//
//   node live.js https://f4stud.io
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const { gunzipSync } = require('zlib');
const { SRC, ok, test } = require('./browser.js');

const site = process.argv[2];
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

test(100, { width: 1366, height: 768 }, async (c) => {
  for (const name of [
    'index.html',
    'error.html',
    'compiler/llvm.js',
    'compiler/llvm.wasm.gz',
    'compiler/arm-math.c',
    'firmware/source.tar.gz',
    'compiler/licences/LLVM-LICENSE.TXT',
  ]) {
    const answer = await fetch(`${site}/${name === 'index.html' ? '' : name}`);
    const got = Buffer.from(await answer.arrayBuffer()),
      here = fs.readFileSync(`${SRC}/${name}`);
    const unpacked = answer.headers.get('content-encoding') === 'gzip' && name.endsWith('.gz'); // fetch has done that
    ok(name, answer.status === 200 && sha(got) === sha(unpacked ? gunzipSync(here) : here), answer.status);
  }
  const nothing = await fetch(`${site}/nothing/here`);
  ok('an unknown address: 404, with the error page', nothing.status === 404 && (await nothing.text()).includes('Page not found'), nothing.status);

  const film = await fetch(`${site}/video/f4studio.mp4`, { headers: { range: 'bytes=0-99' } });
  const facts = [film.status, film.headers.get('content-type'), film.headers.get('content-range')];
  ok('the video: in parts, as a video, and with the right size', facts.join() === `206,video/mp4,bytes 0-99/${fs.statSync(`${SRC}/video/f4studio.mp4`).size}`, facts);

  c.errors.length = 0;
  await c.send('Page.navigate', { url: `${site}/` });
  await c.sleep(500);
  console.log(`       first start: ${await c.running(60000)} ms`);
  ok('a secure page, with WebHID and WebUSB', await c.eval("isSecureContext && !!navigator.hid && !!navigator.usb && !$('f4-bar').hidden"));
  for (let card = 1; card <= (await c.eval('cards.length')); card++) {
    await c.click(`.card:nth-child(${card})`);
    await c.running();
    await c.sleep(80);
    ok(`${await c.eval(`EXAMPLES[${card - 1}].name`)}: starts`, !(await c.eval("document.querySelector('#output .error')")), await c.text('output'));
  }
  await c.shot('page.png');
  ok('builds the firmware that was tested', await c.eval('buildFirmware(() => {}).then((made) => made.length > 90000)'));
});
