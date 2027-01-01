// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// buttons.js - every button in every state, at eight sizes of the window: does one move, or change its size?
//
//   node buttons.js
'use strict';
const { ok, test } = require('./browser.js');

const HID =
  "Object.defineProperty(navigator, 'hid', { value: { addEventListener() {}, async getDevices() { return []; }, async requestDevice() { return []; } } })";
test(70, { setup: HID }, async (c) => {
  await c.running();
  const states = {
    'at the start': '',
    running: "setStatus('Running','on')",
    stopped: "$('stop').onclick()",
    'a program that receives MIDI': "$('midi-in').disabled=false;$('midi-number').value=$('midi-value').value=127",
    loading: "setStatus('Loading the compiler…','busy')",
    'long status': "setStatus('12 errors, and a long text that does not fit in there at all, not on a phone and not on a desk','bad')",
    connected: "f4={};f4State=0;f4Keeps=false;showF4('Ready','ready')",
    'runs on F4': "f4={};f4State=RUNNING;showF4('Running','on')",
    'can remove': "f4={};f4State=0;f4Keeps=true;showF4('Ready','ready')",
    'an older Studio firmware': "f4Keeps=false;f4Level=0;showF4('Ready','ready')",
    busy: "f4Level=3;showF4('Compiling…','busy')",
    'on its way to the F4': "for (const id of ['f4-run', 'f4-keep']) startBar($(id)).show(.7)",
    'long F4 status': "showF4('Not connected, with a very long text in this place that cannot fit','bad')",
    'not connected': "f4=null;f4State=0;f4Keeps=false;showNoF4()",
    'the firmware of Keychron': "f4Other={productName:KEYCHRON_NAME};showNoF4()",
    'other firmware': "f4Other={productName:'x'};showNoF4()",
    'unplugged again': 'f4Other=null;showNoF4()',
    'f4.h': 'showFile(true)',
    'another example': "load(EXAMPLES[4].code, 'x');cards[4].blur()",
    'own code': "code='x';paint();print('Line 1: wrong','error')",
    'many keys sent':
      "for(let i=0;i<30;i++){const li=document.createElement('li');li.textContent='Ctrl+Shift+Alt+Page down '+i;$('sent').append(li)}",
  };

  for (const [w, h, m] of [
    [1920, 1080],
    [1440, 900],
    [1366, 768],
    [1024, 640],
    [900, 700],
    [821, 700],
    [390, 844, true],
    [360, 640, true],
  ]) {
    await c.size(w, h, !!m, m ? 2 : 1);
    await c.sleep(120);
    let first;
    const names = [];
    const notes = []; // the texts below the title of Your F4 that are too long
    for (const [name, code] of Object.entries(states)) {
      if (code) await c.eval(code + ';1');
      await c.sleep(30);
      const now = await c.eval(
        "JSON.stringify([...document.querySelectorAll('.bar button:not(#firmware *), #f4-connect, #f4-firmware, #run, #stop, #midi-in, #midi-in :is(svg, input), #status, #f4-status, .tabs button, .f4, #boards, .memory p, #clear, .card, nav > *, #output-copy')].map(b=>{const r=b.getBoundingClientRect();return [b.id||b.className.baseVal,Math.round(r.x*4)/4,Math.round((r.y+scrollY)*4)/4,Math.round(r.width*4)/4,Math.round(r.height*4)/4]}))",
      );
      if (await c.eval("$('f4-note').scrollHeight > $('f4-note').clientHeight")) notes.push(name);
      first ??= now;
      if (now !== first) {
        names.push(
          name +
            ' ' +
            JSON.parse(now)
              .filter((x, i) => x + '' !== JSON.parse(first)[i] + '')
              .join(' / '),
        );
      }
    }
    const fit = await c.eval(
      "({wide:Math.max(...[document.documentElement, document.querySelector('.tabs')].map(e=>e.scrollWidth-e.clientWidth)), cut:[...document.querySelectorAll('.bar .button, .small, #midi-in, #midi-in :is(div, span, input)')].filter(b=>b.scrollWidth>b.clientWidth&&b.offsetWidth).map(b=>b.id), right:[...document.querySelectorAll('.bar .button:not(#firmware *)')].map(b=>Math.round(b.getBoundingClientRect().right)).reduce((a,b)=>Math.max(a,b))})",
    );
    ok(`${w} x ${h}: nothing moves`, !names.length, names);
    // 4: the box of the words is larger than the letters
    const bars = await c.eval(`['f4-run', 'f4-keep'].map((id) => {
      const words = document.createRange(), button = $(id).getBoundingClientRect(), bar = $(id).querySelector('.progress').getBoundingClientRect();
      words.selectNodeContents([...$(id).childNodes].find((one) => one.nodeType === 3));
      return bar.top - words.getBoundingClientRect().bottom + 4 > 0 && bar.bottom < button.bottom && bar.left > button.left && bar.right < button.right;
    })`);
    ok(`${w} x ${h}: the bar is below the words, in the button`, bars.every(Boolean), bars);
    ok(`${w} x ${h}: everything fits`, fit.wide <= 0 && !fit.cut.length && !notes.length && fit.right <= w - 8, [fit, notes]);
    await c.shot(`${w}.png`);
  }
});
