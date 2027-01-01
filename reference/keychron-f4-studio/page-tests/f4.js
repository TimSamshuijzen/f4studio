// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// f4.js - the page with an F4: the real program loader runs in an emulator, and a made-up WebHID connects the page to it.
//
//   node f4.js run|wrong|keep|enter
//
// It needs QEMU and the loader with loader/test_main.c (see the README).
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const { ok, sleep, test } = require('./browser.js');
const { FOUR_KEYS } = require('../page.js');

const part = process.argv[2];
const CACHE = '~/.cache/f4studio'; // on Windows, this is in WSL
const EMULATOR = `${process.env.QEMU ?? `${CACHE}/qemu/qemu.sh`} -M netduinoplus2 -nographic -monitor none -serial none -semihosting-config enable=on,target=native -kernel ${CACHE}/firmware-test/f4.elf`;
const MOCK = `${fs.readFileSync(`${__dirname}/hid.js`, 'utf8')} mock.granted = ${part === 'keep'};`;

(async () => {
  // ---- The emulator ----
  const [command, ...before] = process.platform === 'win32' ? ['wsl.exe', '-d', 'Ubuntu', '--', 'bash'] : ['bash'];
  const q = spawn(command, [...before, '-c', EMULATOR]);
  process.on('exit', () => q.kill());
  let c;
  let downNow = false; // `enter`: the Enter key of the F4 also types in the browser, as the real one does
  const typeIt = async (x) => {
    if (part !== 'enter' || !c) return;
    const m = /^keys (\w\w)(\w\w)/.exec(x);
    if (!m) return;
    const down = m[2] === '28';
    if (down === downNow) return;
    downNow = down;
    const code = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
    await c.send('Input.dispatchKeyEvent', down ? { type: 'keyDown', text: '\r', ...code } : { type: 'keyUp', ...code });
  };
  let rest = '',
    lines = [],
    finished,
    log = [],
    wrong = [];
  const first = new Promise((r) => {
    finished = r;
  });
  const take = (d) => {
    const l = (rest + d).split('\n');
    rest = l.pop();
    for (const x of l)
      if (x === 'done' || x === 'ready') {
        const f = finished,
          got = lines;
        lines = [];
        f?.(got);
      } else {
        lines.push(x);
        typeIt(x);
        if (/^BAD/.test(x)) wrong.push(x);
        if (!/^answer/.test(x)) log.push(x);
      }
  };
  q.stdout.on('data', take);
  q.stderr.on('data', take);
  let started = false;
  const noEmulator = () => {
    if (started) return;
    console.log(`FAILED: the emulator does not start. ${lines.join(' ')} ${rest}`);
    process.exit(1);
  };
  q.on('error', noEmulator);
  q.on('close', noEmulator);
  setTimeout(noEmulator, 20000);
  await first;
  started = true;
  let turn = Promise.resolve();
  const tell = (name, bytes = []) =>
    (turn = turn.then(
      () =>
        new Promise((r) => {
          if (q.stdin.writableEnded) return r([]);
          finished = r;
          q.stdin.write(Uint8Array.from([name.charCodeAt(0), ...bytes]));
        }),
    ));
  let travels = [0, 0, 0, 0],
    last = Date.now(),
    over = false;
  (async () => {
    while (!over) {
      await new Promise((r) => setTimeout(r, 8));
      const ms = Math.min(60000, Date.now() - last);
      last += ms;
      if (!over) await tell('M', [ms & 255, ms >> 8]);
    }
  })();
  const toF4 = async (hex, page) => {
    const got = await tell('H', [...Buffer.from(hex, 'hex')]);
    const a = got.find((x) => x.startsWith('answer '));
    if (a) await page.eval(`mock.answer('${a.slice(7)}')`);
  };

  // ---- The page ----
  await test(
    70,
    { setup: MOCK, bind: { toF4 } },
    async (page) => {
      c = page;
      const shown = () => c.eval("['f4-run','f4-keep','f4-stop'].filter(x=>!$(x).disabled).map(x=>$(x).textContent).join()");
      await c.running();
      await c.eval(`load(${JSON.stringify(FOUR_KEYS)}, 'x')`);
      await c.running();
      const status = (s, ms) => c.until(`$('f4-status').textContent === ${JSON.stringify(s)}`, ms);
      const output = (s) =>
        c.until(`$('output').textContent.includes(${JSON.stringify(s)})`, 15000).catch(async () => ok('output: ' + s, false, await c.text('output')));
      const program = async (body, top = '') => {
        await c.eval(
          `load(${JSON.stringify(`#include "f4.h"\nvolatile int zero;\nunsigned *volatile at;\n${top}\nvoid loop(void) { ${body} }`)}, 'x')`,
        );
        await c.until("$('status').textContent !== 'Compiling…'");
      };
      const go = async (id = 'f4-run') => {
        await c.click('#' + id);
      };
      const press = async (key) => {
        log.length = 0;
        travels = [0, 0, 0, 0];
        travels[key] = 210;
        await tell('T', travels);
        await c.sleep(120);
        await tell('T', [0, 0, 0, 0]);
        await c.sleep(120);
        return log.filter((x) => /^(keys|media)/.test(x)).join();
      };

      if (part === 'enter') {
        await c.eval(
          "window.seen = []; new MutationObserver((l) => l.forEach((m) => { for (const n of m.addedNodes) seen.push('+' + n.className + ': ' + n.textContent); if (m.removedNodes.length) seen.push('cleared'); })).observe($('output'), { childList: true })",
        );
        await c.eval(
          'window.sent = 0; { const post = compiler.postMessage.bind(compiler); compiler.postMessage = (m) => { if (m.forF4) sent++; post(m); }; }',
        );
        for (const [button, wait] of [
          ['f4-run', 'Runs on the F4'],
          ['f4-keep', 'Kept on the F4'],
        ]) {
          await c.eval(`load(${JSON.stringify(FOUR_KEYS)}, 'x')`);
          await c.until("$('status').textContent !== 'Compiling…'");
          await c.sleep(400);
          await c.eval('seen.length = 0; sent = 0');
          await go(button);
          await output(wait);
          await status('Running');
          await c.sleep(200);
          travels = [0, 0, 0, 210];
          log.length = 0;
          await tell('T', travels);
          await c.sleep(2500);
          travels = [0, 0, 0, 0];
          await tell('T', travels);
          await c.sleep(2500);
          ok(`${button}: Enter of the F4 does not press it again`, (await c.eval('sent')) === 1 && log.some((x) => x.startsWith('keys 0028')), [
            await c.eval('sent'),
            log.filter((x) => /^keys/.test(x)),
          ]);
          console.log('   ' + (await c.eval('seen')).join('\n   '));
        }

        await c.eval("sent = 0; $('f4-run').focus()");
        await c.enter();
        await c.sleep(1500);
        await status('Running');
        await press(3);
        await press(3);
        await c.sleep(300);
        ok('started with the keyboard: once', (await c.eval('sent')) === 1, await c.eval('sent'));
        await go('f4-stop');
        await c.until("$('f4-stop').textContent === 'Remove'");
        await tell('K');
        await c.enter();
        await c.sleep(400);
        ok('Enter after Stop does not remove the kept program', await c.eval("$('f4-stop').textContent === 'Remove' && f4Keeps"));
        await c.click('#run');
        await c.sleep(600);
        await c.eval('window.runs = 0; { const old = run; run = (...a) => { runs++; old(...a); }; }');
        await press(3);
        await c.sleep(300);
        ok('the same for Run', (await c.eval('runs')) === 0, await c.eval('runs'));
        await c.click('#examples button:nth-child(2)');
        await c.sleep(600);
        await c.eval("print('mark')");
        await press(3);
        await c.sleep(200);
        ok('and for an example', (await c.eval("$('output').textContent")).includes('mark'));
        for (const name of ['about', 'vibe']) {
          await c.click(`#${name}-open`);
          await c.escape();
          await press(3);
          await c.sleep(200);
          ok('and for ' + name, !(await c.eval(`$('${name}').open`)));
        }
        await c.click('#f4-firmware');
        await c.sleep(200);
        await c.enter();
        await c.sleep(200);
        ok(
          'and in the Firmware window',
          await c.eval("$('firmware').open && goal === '' && location.pathname === '/'"),
        );
        await c.click('#firmware-choice [data-close]');
        const before = await c.eval('code');
        ok('the program in the editor is the same', before === (await c.eval('EXAMPLES[1].code')), before);
      } else if (part === 'run') {
        ok('at the start', (await c.text('f4-status')) === 'Not connected' && (await shown()) === 'Run on F4,Keep on F4', [
          await c.text('f4-status'),
          await shown(),
        ]);
        await c.shot('start.png');
        await c.eval('mock.choose = false');
        await go();
        await c.sleep(300);
        ok(
          'no F4 chosen: nothing happens',
          (await c.text('f4-status')) === 'Not connected' && (await c.eval('mock.asked')) === 1 && !(await c.text('output')).includes('F4:'),
          [await c.text('f4-status'), await c.text('output')],
        );
        const panel = () => c.eval("[$('f4-status').textContent, $('f4-connect').disabled, $('f4-note').textContent].join(' | ')");
        ok('it tells what you need', /^Not connected \| false \| .*needs? the Studio firmware.*Keychron Launcher does not work/.test(await panel()), await panel());
        await c.eval("mock.choose = true; mock.name = 'Keychron F4 HE 8K'; mock.plug()");
        await c.click('#f4-connect');
        await status('Keychron firmware');
        ok('Connect, with the firmware of Keychron: only shows that', (await c.eval("!mock.device.opened && !$('firmware').open")) && /\| true \| Works with Keychron Launcher/.test(await panel()), await panel());
        const next = () => c.eval("[...document.querySelectorAll('#f4-bar .main:enabled')].map((x) => x.textContent).join()"); // the white button
        ok('no Run on F4 and no Keep on F4: Firmware comes first', (await shown()) === '' && (await next()) === 'Firmware', [await shown(), await next()]);
        await go();
        await go('f4-keep');
        ok('a click on them does nothing', await c.eval("!f4Busy && !$('firmware').open"));
        await c.click('#f4-firmware');
        await c.until("$('firmware').open");
        const marks = await c.eval("['has-keychron', 'has-studio'].map((id) => $(id).textContent).join() + ['firmware-to-keychron', 'firmware-to-studio'].map((id) => $(id).disabled)");
        ok('Firmware: first the choice', marks === 'On your F4 now,true,false' && (await c.eval("goal === ''")), marks);
        await c.click('#firmware-choice [data-close]');
        ok(
          'other firmware: not opened, and no second question of the browser',
          (await c.eval('!mock.device.opened && mock.asked === 2')) && (await shown()) === '',
          await c.eval('mock.asked'),
        );
        await c.eval('mock.unplug()');
        ok('unplugged', (await panel()).startsWith('Not connected | false') && (await shown()) === 'Run on F4,Keep on F4' && (await next()) === 'Run on F4', [await panel(), await shown(), await next()]);
        await c.eval('mock.plug()');
        await status('Keychron firmware');
        ok('plugged in: seen by itself', (await shown()) === '', await shown());
        await c.eval("mock.unplug(); mock.name = 'Keychron F4 HE 8K QMK'; mock.plug()");
        await status('Other firmware');
        ok('another firmware', (await panel()).includes('first install the Studio firmware') && (await shown()) === '' && (await next()) === 'Firmware', [await panel(), await shown()]);
        console.log('      ', await c.text('output'));
        await c.shot('other.png');
        await c.eval("mock.unplug(); mock.granted = false; mock.name = 'Keychron F4 Studio'; mock.plug()");
        ok('the same F4 with the Studio firmware: the browser does not give it yet', (await panel()).startsWith('Not connected | false'), await panel());
        const t = Date.now();
        await go();
        await status('Running', 15000);
        ok('the panel says how to go back', /\| true \| Has the Studio firmware.*Keychron Launcher/.test(await panel()), await panel());
        console.log('       the first program runs after', Date.now() - t, 'ms;', await c.eval('mock.filter'));
        ok('runs', (await shown()) === 'Run on F4,Keep on F4,Stop' && (await c.text('output')).startsWith('Runs on the F4'), [
          await shown(),
          await c.text('output'),
        ]);
        await c.shot('running.png');
        ok('Enter from the F4', (await press(3)) === 'keys 00280000000000,keys 00000000000000', log);
        const t2 = Date.now();
        await program('if (f4_pushed(FRONT_LEFT, 2)) f4_print("Hello %d", f4_random(1));');
        await go();
        await status('Running');
        console.log('       the next one after', Date.now() - t2, 'ms');
        await press(2);
        await output('F4: Hello 0');
        await press(2);
        ok('text of the F4', (await c.text('output')).endsWith('F4: Hello 0F4: Hello 0'), await c.text('output'));
        await c.eval('mock.drop = 40');
        await go();
        await status('Sending…').catch(() => {});
        await status('Running');
        await press(2);
        ok(
          'a lost part: sent again',
          (await c.text('output')).endsWith('F4: Hello 0') && !(await c.text('output')).includes('did not'),
          await c.text('output'),
        );
        await go('f4-stop');
        await status('Ready');
        ok('stopped', (await shown()) === 'Run on F4,Keep on F4', await shown());
        await tell('K');
        ok('normal keys', log.at(-1) === 'normal keys 01', log);
        await program('f4_print("line %d", f4_ms());');
        await go();
        await status('Running');
        await c.sleep(1200);
        await go('f4-stop');
        await status('Ready');
        // MIDI, and then the same on older Studio firmwares. Byte 7 of the answer: 0 is no MIDI, 1 is only sending it, 2 also receiving it
        const MUSIC = 'if (f4_pushed(FRONT_LEFT, 2)) f4_note_on(60, 100); if (f4_released(FRONT_LEFT, 1.5)) f4_note_off(60);';
        await program(MUSIC);
        await go();
        await status('Running');
        await press(2);
        const notes = log.filter((x) => x.startsWith('midi')).join();
        ok('MIDI: a note goes to the computer', notes === 'midi 09903c64,midi 08803c00' && !(await c.text('output')).includes('before MIDI'), [notes, await c.text('output')]);
        const HEARS = 'int status, data1, data2; while (f4_midi_in(&status, &data1, &data2)) f4_print("%d %d %d", status, data1, data2);';
        await program(HEARS);
        await go();
        await output('Runs on the F4');
        await tell('N', [2, 9, 0x90, 60, 100, 11, 0xb0, 20, 2]);
        await output('F4: 144 60 100');
        await output('F4: 176 20 2');
        ok('MIDI from the computer reaches the program, without a warning', !(await c.text('output')).includes('too old'), await c.text('output'));
        const older = async (midi) => {
          await c.eval(`window.answerNow ??= mock.answer; mock.answer = (hex) => answerNow(hex.startsWith('f401') ? hex.slice(0, 14) + '0${midi}' + hex.slice(16) : hex); mock.unplug(); mock.plug()`);
          await status('Running');
        };
        await older(2);
        ok('the firmware before the finer depth: the page tells about the update', (await panel()).includes('Has an older Studio firmware'), await panel());
        await go();
        await output('Runs on the F4');
        await c.sleep(300);
        ok('but MIDI programs run without a warning', !/too old|before MIDI/.test(await c.text('output')), await c.text('output'));
        await older(1);
        ok('a firmware that can only send MIDI: the page tells about the update', (await panel()).includes('Has an older Studio firmware'), await panel());
        await go();
        await output('too old for that');
        await program(MUSIC);
        await go();
        await output('Runs on the F4');
        await c.sleep(300);
        ok('but not for a program that only sends it', !/too old|before MIDI/.test(await c.text('output')), await c.text('output'));
        await older(0);
        ok('an older Studio firmware: programs still run, and it tells about the update', /\| true \| Has an older Studio firmware.*click Firmware/.test(await panel()) && (await shown()) === 'Run on F4,Keep on F4,Stop' && (await next()) === 'Run on F4', [await panel(), await shown(), await next()]);
        await go();
        await output('from before MIDI');
        await program('f4_light(0, RED, 1);');
        await go();
        await output('Runs on the F4');
        ok('only a program with MIDI gets that message', !(await c.text('output')).includes('before MIDI'), await c.text('output'));
        await c.click('#f4-firmware');
        await c.until("$('firmware').open");
        const shownOld = await c.eval("['has-keychron', 'has-studio'].map((id) => $(id).textContent).join() + ['firmware-to-keychron', 'firmware-to-studio'].map((id) => $(id).disabled)");
        ok('and the Firmware window can update it', shownOld === ',An older one is on your F4 nowfalse,false', shownOld);
        await c.shot('older.png');
        await c.click('#firmware-choice [data-close]');
        await c.eval('mock.answer = answerNow; mock.unplug(); mock.plug()');
        await status('Running');
        ok('after the update: no word about it', (await panel()).includes('Has the Studio firmware') && (await c.eval("$('firmware-to-studio').disabled")), await panel());
        await go('f4-stop');
        await status('Ready');
        // each answer about the state now has version 9
        await c.eval("{ const answer = mock.answer; mock.answer = (hex) => answer(hex.startsWith('f401') ? 'f40109' + hex.slice(6) : hex); }");
        await c.eval('mock.unplug(); mock.plug()');
        await status('Other firmware');
        ok('the Studio firmware for another version of the page: Firmware comes first', (await shown()) === '' && (await next()) === 'Firmware', [await shown(), await next()]);
      } else if (part === 'wrong') {
        await go();
        await status('Running', 15000);
        for (const [body, text, top] of [
          ['if (f4_ms() == 300) f4_print("%d", 5 / zero);', 'it divided by zero'],
          [
            'if (f4_ms() == 300) zero = deep(1);',
            'its stack is full',
            'int deep(int n) { volatile char room[99]; room[n % 90] = 1; return deep(n + 1) + room[3]; }',
          ],
          ['if (f4_ms() == 300) { at = (unsigned *)0x20000010; *at = 1; }', 'memory that is not its own (address 0x20000010)'],
          ['if (f4_ms() == 300) while (true) zero++;', 'does not return'],
          ['if (f4_ms() == 300) f4_print("%f", big[zero + 9]);', null, 'float big[10];'],
        ]) {
          await program(body, top);
          await go();
          if (text) {
            await output(text);
            await status('Stopped');
            ok(text, (await shown()) === 'Run on F4,Keep on F4', await shown());
            console.log('      ', await c.eval("[...$('output').children].at(-1).textContent"));
          } else {
            await output('F4: 0.000000');
            ok('double in f4_print', true);
          }
          if (/address/.test(text)) await c.shot('crash.png');
        }
        await program('int q = 1', '');
        await go();
        await c.sleep(1500);
        ok('a mistake in the program', /^Line 5: expected ';'/.test(await c.text('output')) && (await c.text('f4-status')) === 'Running', [
          await c.text('output'),
          await c.text('f4-status'),
        ]);
        await program('zero = big[zero];', 'char big[60000];');
        await go();
        await output('more memory than the F4 has');
        ok('too large', true);
        console.log('      ', await c.text('output'));
        await program('help();', 'void help(void);');
        await go();
        await output('help');
        console.log('      ', await c.text('output'));
        await c.eval('mock.plugged = false');
        await program('');
        await go();
        await output('F4: gone');
        ok('no connection', true);
        console.log('      ', await c.text('output'), '|', await c.text('f4-status'));
      } else {
        await status('Ready');
        ok(
          'an F4 that was chosen before: by itself',
          (await c.eval('mock.asked')) === 0 && (await shown()) === 'Run on F4,Keep on F4',
          await shown(),
        );
        await program(
          'if (f4_pushed(3, 2)) { f4_save(2, f4_load(2) + 1); f4_print("saved %d", f4_load(2)); }',
          'void setup(void) { f4_print("start %d", f4_load(2)); }',
        );
        await go('f4-keep');
        await output('Kept on the F4');
        const bars = await c.eval("['f4-run', 'f4-keep'].map((id) => $(id).querySelector('.progress')?.style.getPropertyValue('--done') ?? '-').join()");
        ok('the bar in Keep on F4 is full', bars === '-,1', bars);
        await output('F4: start 0');
        await c.shot('kept.png');
        await press(3);
        await press(3);
        await output('F4: saved 2');
        ok('kept', (await shown()) === 'Run on F4,Keep on F4,Stop', await shown());
        await go('f4-stop');
        await status('Ready');
        await c.until("$('f4-stop').textContent === 'Remove'");
        ok('Remove', true);
        await c.eval('mock.unplug()');
        await tell('P');
        ok('unplugged', (await c.text('f4-status')) === 'Not connected' && (await shown()) === 'Run on F4,Keep on F4', [
          await c.text('f4-status'),
          await shown(),
        ]);
        await c.eval("$('clear').click(); $('output').replaceChildren()");
        await c.sleep(300);
        await c.eval('mock.plug()');
        await status('Running');
        await output('F4: start 2');
        ok('plugged in: connects, and the kept program runs with its number', true);
        await go();
        await output('F4: start 2');
        await status('Running');
        await program('', 'void setup(void) { f4_print("other %d", f4_load(2)); }');
        await go();
        await output('F4: other 0');
        ok('another program has its own numbers', true);
        await go('f4-stop');
        await c.until("$('f4-stop').textContent === 'Remove'");
        await go('f4-stop');
        await c.until("$('f4-stop').disabled");
        ok('removed', (await c.text('f4-status')) === 'Ready', await c.text('f4-status'));
        await c.eval('mock.unplug()');
        await tell('P');
        await c.sleep(300);
        await c.eval('mock.plug()');
        await status('Ready');
        await c.sleep(1500);
        ok('does not start again', (await c.text('f4-status')) === 'Ready', await c.text('f4-status'));
      }

      ok('nothing wrong in the emulator', wrong.length === 0, wrong);
    },
    async () => {
      over = true;
      await turn;
      await sleep(50);
      q.stdin.end();
      q.kill();
    },
  );
})();
