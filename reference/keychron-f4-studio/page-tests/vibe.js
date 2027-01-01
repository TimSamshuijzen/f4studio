// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// vibe.js - the gallery, About and its flow chart, VIBE, a file that you drop on the page, and Copy in Output.
//
//   node vibe.js
'use strict';
const { ok, test } = require('./browser.js');

const paste = (text, to = 'document.activeElement') =>
  `(()=>{const d=new DataTransfer();d.setData('text/plain',${JSON.stringify(text)});return ${to}.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))})()`;
const program = (n) => `// Test ${n}\r\n#include "f4.h"\r\n\r\nvoid loop(void) {\r\n  f4_key(0, KEY_A);\r\n}`;

test(80, {}, async (c) => {
  const code = () => c.eval('code');
  const isOpen = (id) => c.eval(`$('${id}').open`);
  const lit = () => c.eval("cards.map((x,i)=>x.getAttribute('aria-pressed')==='true'?i:'').join('')");
  const clean = (n) => program(n).replace(/\r/g, '') + '\n';

  await c.send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  await c.running();
  // the gallery
  ok('twelve cards, the first is lit', (await c.eval('cards.length')) === 12 && (await lit()) === '0', await lit());
  ok('each card has its own look', (await c.eval('EXAMPLES.every(x => LOOKS[x.name])')) && (await c.eval('Object.keys(LOOKS).length')) === 12, 0);
  ok('each icon exists', await c.eval('[...Object.values(LOOKS).flat().map(x=>x[0]), ...IDEAS.map(x=>x[1])].every(n => !n || ICONS[n])'), 0);
  await c.click('.card:nth-child(3)');
  await c.running();
  ok('a card loads and runs', (await lit()) === '2' && (await c.text('output')) === `Loaded: ${await c.eval('EXAMPLES[2].name')}.`, await c.text('output'));
  ok('and has no focus after a click', await c.eval('document.activeElement === document.body'), 0);
  // My program: all code that is not one of the other examples
  const change = async () => {
    await c.eval("$('source').focus(); $('source').setSelectionRange(0,0)");
    await c.tap(' ', 'Space', 32, ' ');
  };
  const card = async (number) => {
    await c.click(`.card:nth-child(${number})`);
    await c.running();
  };
  const shows = (number, text) => c.eval(`$('source').value === ${text} && code === ${text}`).then(async (same) => same && (await lit()) === String(number - 1));
  await change();
  ok('a changed example is My program', await shows(1, "' ' + EXAMPLES[2].code"), await lit());
  await c.eval("document.execCommand('undo')");
  ok('undo makes it the example again', await shows(3, 'EXAMPLES[2].code'), await lit());
  await c.eval("$('source').blur()");
  await card(1);
  ok('and My program is still the start program', await shows(1, 'EXAMPLES[0].code'), await lit());
  await change();
  await card(4);
  ok('another example after own code', await shows(4, 'EXAMPLES[3].code'), await lit());
  await card(5);
  await card(1);
  ok('My program gives the own code back', (await shows(1, "' ' + EXAMPLES[0].code")) && (await c.text('output')).startsWith('Loaded: My program.'), await code());
  await card(1);
  ok('also when it is in the editor already', await shows(1, "' ' + EXAMPLES[0].code"), await code());
  await card(3);
  await change();
  await c.eval("document.execCommand('undo')");
  await card(1);
  ok('an example that was changed and put back does not replace it', await shows(1, "' ' + EXAMPLES[0].code"), await code());
  await card(3);
  await change();
  await c.click('#tab-api');
  ok('it stays My program behind f4.h', (await lit()) === '0', await lit());
  await card(2);
  ok('an example is never changed itself', await shows(2, 'EXAMPLES[1].code'), await lit());
  await card(1);
  ok('a changed example replaces it', await shows(1, "' ' + EXAMPLES[2].code"), await code());
  await c.eval('cards[5].focus()');
  await c.enter();
  ok('a card works with the keyboard', (await lit()) === '5', await lit());
  await c.running();
  // about
  await c.click('#about-open');
  ok('About opens', await isOpen('about'), 0);
  // the flow chart says the same as the Firmware window, and its words fit in their boxes
  const flow = await c.eval(`(() => {
    const words = (all) => [...all].map((one) => one.textContent).join(' > ');
    const steps = (goal) => ['Click Firmware, then ' + $('firmware-to-' + goal).textContent, ...[...document.querySelectorAll('#firmware li[data-step]:not(#firmware-driver)')]
      .filter((one) => [undefined, goal].includes(one.dataset.goal)).map((one) => one.querySelector('b').textContent)];
    const [head, launcher, programs] = [...document.querySelectorAll('#firmware tr')].map((row) => [...row.children].map((one) => one.firstChild?.data ?? ''));
    const facts = (n) => [head[n], ...[launcher, programs].map((row) => row[0] + ' ' + row[n].toLowerCase())];
    const chart = document.querySelector('.flow'), [down, up] = chart.querySelectorAll(':scope > svg');
    return [[words(down.querySelectorAll('text')), steps('studio').join(' > ')], [words(up.querySelectorAll('text')), steps('keychron').reverse().join(' > ')],
      [words(chart.querySelectorAll(':scope > text')), [...facts(1), ...facts(2)].join(' > ')]];
  })()`);
  for (const [chart, firmware] of flow) ok(`the flow chart: ${chart}`, chart && chart === firmware, firmware);
  for (const [width, height, mobile] of [[320, 640, true], [390, 844, true], [1440, 900]]) {
    await c.size(width, height, mobile);
    const outside = await c.eval(`[...document.querySelectorAll('.flow rect')].flatMap((rect) => {
      const box = rect.getBoundingClientRect(), out = [];
      for (let one = rect.nextElementSibling; one?.tagName === 'text'; one = one.nextElementSibling) {
        const { left, right, top, bottom } = one.getBoundingClientRect();
        if (left < box.left + 2 || right > box.right - 2 || top < box.top || bottom > box.bottom) out.push(one.textContent);
      }
      return out;
    })`);
    ok(`${width} px: the words of the flow chart are in their boxes`, !outside.length, outside);
    const drawings = await c.eval(`[...document.querySelectorAll('.flow use')].map((one) => {
      const step = one.parentNode.previousElementSibling, box = step.previousElementSibling.getBoundingClientRect(), words = step.getBoundingClientRect();
      const { left, right, top, bottom, width } = one.getBoundingClientRect();
      return [step.textContent, width > 60 && left > box.left + 2 && right < box.right - 2 && top > words.bottom && bottom < box.bottom - 2];
    })`);
    ok(`${width} px: the toothpick is at both steps where you need it, and fits`, drawings.length === 2 && drawings.every(([step, fits]) => step === 'Start the F4 for new firmware' && fits), drawings);
  }
  await c.click('#about [data-close]');
  ok('Close closes it', !(await isOpen('about')), 0);
  ok('the button has no focus then', await c.eval('document.activeElement === document.body'), await c.eval('document.activeElement.id'));
  await c.enter();
  ok('Enter does not open it again', !(await isOpen('about')), 0);
  await c.click('#about-open');
  await c.escape();
  ok('Esc closes it', !(await isOpen('about')), 0);
  await c.enter();
  ok('Enter does not open it again', !(await isOpen('about')), 0);
  await c.click('#about-open');
  await c.mouse('mousePressed', 20, 400);
  await c.mouse('mouseReleased', 20, 400);
  ok('a click beside it closes it', !(await isOpen('about')) && (await c.eval('target.join()')) === '0,0,0,0', 0);
  const links = await c.eval("[...document.querySelectorAll('nav a, #about a')].map(a=>[a.href, a.target, a.rel].join(' '))");
  for (const link of links) if (link.startsWith('http://127')) ok('link works ' + link.split('/').pop(), (await fetch(link.split(' ')[0])).ok, 0);
  // vibe
  await c.eval('load(' + JSON.stringify(program('own')) + ", 'own')");
  await c.running();
  ok('a loaded program is My program', (await lit()) === '0', await lit());
  await c.click('#vibe-open');
  ok('VIBE opens', await isOpen('vibe'), 0);
  const chosen = () => c.eval("ideaButtons.filter((x) => x.getAttribute('aria-pressed') === 'true').map((x) => x.querySelector('b').textContent).join()");
  const isBlank = async () => (await chosen()) === 'Your idea' && (await c.eval("$('vibe-idea').value === '' && $('vibe-copy').disabled"));
  ok('with an empty idea of your own', (await isBlank()) && (await c.eval('ideaButtons[0].offsetTop < ideaButtons[1].offsetTop')), await chosen());
  ok('the steps and the note are below the prompt', await c.eval(`(() => {
    const box = (id) => $(id).getBoundingClientRect(), prompt = box('vibe-prompt');
    return prompt.bottom < box('vibe-copy').top && box('vibe-copy').bottom < box('vibe-paste').top && box('vibe-paste').bottom < box('vibe-note').top
      && ['vibe-copy', 'vibe-paste', 'vibe-note'].every((id) => box(id).left === prompt.left);
  })()`), 0);
  await c.click('#vibe-ideas button:nth-child(4)');
  const idea = await c.eval('IDEAS[3][3]');
  ok(
    'an idea',
    (await c.eval("$('vibe-idea').value")) === idea &&
      (await c.text('vibe-mark')) === idea &&
      (await chosen()) === 'Video',
    0,
  );
  await c.click('#vibe [data-close]');
  await c.click('#vibe-open');
  ok('a ready idea is gone when VIBE opens again', await isBlank(), await chosen());
  await c.click('#vibe-ideas button:nth-child(2)');
  await c.click('#vibe-ideas button:nth-child(1)');
  ok('Your idea: empty, and ready to type', (await isBlank()) && (await c.eval("document.activeElement === $('vibe-idea')")), await chosen());
  await c.click('#vibe-ideas button:nth-child(2)');
  await c.click('#vibe-clear');
  ok(
    'Clear',
    await c.eval("$('vibe-idea').value===''&&$('vibe-copy').disabled&&$('vibe-clear').disabled&&document.activeElement===$('vibe-idea')"),
    0,
  );
  await c.shot('empty.png');
  for (const x of 'qwas <b>&') {
    await c.key('keyDown', x, '', 0, 0, x);
    await c.key('keyUp', x, '', 0);
  }
  ok('typing an idea', (await chosen()) === 'Your idea' && (await c.text('vibe-mark')) === 'qwas <b>&' && !(await c.eval("$('vibe-copy').disabled")), await c.text('vibe-mark'));
  ok('it presses no key', (await c.eval('target.join()')) === '0,0,0,0', 0);
  const before = await c.box('#vibe-copy');
  await c.click('#vibe-copy');
  await c.until("$('vibe-copy').textContent === 'Copied'", 2000);
  const after = await c.box('#vibe-copy');
  ok('Copied, at the same place', JSON.stringify(before) === JSON.stringify(after), [before, after]);
  await c.shot('copied.png');
  const clip = (await c.eval('navigator.clipboard.readText()')).replace(/\r/g, '');
  ok(
    'the whole prompt is copied',
    clip === (await c.text('vibe-prompt')) && clip.includes('My idea: qwas <b>&\n') && clip.includes('f4_print(') && /```\n$/.test(clip),
    clip.length,
  );
  await c.key('keyDown', 'q', 'KeyQ', 81);
  await c.sleep(50);
  ok('Q presses no key of the F4 here', (await c.eval('target.join()')) === '0,0,0,0', 0);
  await c.key('keyUp', 'q', 'KeyQ', 81);
  await c.click('#vibe-paste');
  await c.sleep(150);
  ok(
    'the prompt itself is no program',
    (await isOpen('vibe')) && /no program/.test(await c.text('vibe-note')) && (await code()) === clean('own').trimEnd(),
    await c.text('vibe-note'),
  );
  await c.shot('bad.png');
  await c.until("$('vibe-copy').textContent === 'Copy the prompt'", 3000);
  const answer = `Here it is, with a small part first:\r\n\r\n\`\`\`c\r\nint x;\r\n\`\`\`\r\n\r\n\`\`\`c\r\n${program(1)}\r\n\`\`\`\r\n\r\n- Back left: A\r\n`;
  await c.eval(`navigator.clipboard.writeText(${JSON.stringify(answer)})`);
  await c.click('#vibe-paste');
  await c.sleep(150);
  ok('Paste the answer', !(await isOpen('vibe')) && (await code()) === clean(1), await code());
  ok('its name', (await c.text('output')) === 'Loaded: Test 1.', await c.text('output'));
  await c.running();
  ok('no focus on VIBE', await c.eval('document.activeElement === document.body'), await c.eval('document.activeElement.id'));
  const take = async (name, text, wanted, to) => {
    await c.eval("code = ''");
    await c.eval(paste(text, to));
    await c.sleep(40);
    ok(name, (await code()) === wanted, await code());
  };
  await take('Ctrl+V without VIBE', answer, clean(1), 'document.body');
  await take('only code', program(2), clean(2), 'document.body');
  await take(
    'an answer copied from the page, without marks',
    'Here is your program!\n\n' + program(3).replace(/\r/g, '') + '\n\nBack left types an A. Try it (or change it).',
    clean(3),
    'document.body',
  );
  await take('a block that was cut off', '```c\n' + program(4), clean(4), 'document.body');
  await take('a block in a list', '1. Do this\n   ```c\n' + program(5).replace(/\r/g, '') + '\n   ```\n2. Run', clean(5), 'document.body');
  await take('other text does nothing', 'Hello void loop', '', 'document.body');
  await c.running();
  await c.eval('showFile(false)');
  ok(
    'in the code it is normal text',
    (await c.eval("(()=>{$('source').focus();return true})()")) && (await c.eval(paste(program(6), "$('source')"))) === true && (await code()) === '',
    await code(),
  );
  await c.eval("$('source').blur()");
  await c.click('#vibe-open');
  ok(
    'your own idea stays',
    (await c.eval("$('vibe-idea').value")) === 'qwas <b>&' && (await chosen()) === 'Your idea' && !/no program/.test(await c.text('vibe-note')),
    await c.text('vibe-note'),
  );
  ok('normal text goes in the idea', (await c.eval(paste('a new idea', "$('vibe-idea')"))) === true && (await isOpen('vibe')), 0);
  await c.eval(paste('no code', "$('vibe-copy')"));
  ok('beside it, a message', /no program/.test(await c.text('vibe-note')), 0);
  await c.eval(paste(answer, "$('vibe-idea')"));
  ok('an answer in the idea is a program', !(await isOpen('vibe')) && (await code()) === clean(1), 0);
  // drop
  const drop = (name, text) =>
    c.eval(
      `(()=>{const d=new DataTransfer();d.items.add(new File([${JSON.stringify(text)}],'${name}'));const e=new DragEvent('drop',{dataTransfer:d,bubbles:true,cancelable:true});document.body.dispatchEvent(e);return e.defaultPrevented})()`,
    );
  await c.click('#vibe-open');
  ok('drop', (await drop('main.c', program(7))) === true, 0);
  await c.sleep(100);
  ok('a file that you drop opens', (await code()) === clean(7).trimEnd() && !(await isOpen('vibe')), await code());
  await drop('x.png', 'abc');
  await c.sleep(50);
  ok('another file does not', (await code()) === clean(7).trimEnd(), 0);
  // the firmware window
  await c.eval("$('f4-firmware').click()");
  await c.eval(paste(program(8), 'document.body'));
  await drop('main.c', program(8));
  await c.sleep(50);
  ok('not while the firmware window is open', (await code()) === clean(7).trimEnd(), 0);
  await c.eval("$('firmware').close()");
  // copy the output
  await c.eval(`load('#include "f4.h"\\nvoid loop(void) { x; }', 'wrong')`);
  await c.until("$('status').classList.contains('bad')");
  await c.sleep(30);
  ok('Copy in Output works now', !(await c.eval("$('output-copy').disabled")), 0);
  await c.click('#output-copy');
  await c.sleep(100);
  const got = await c.eval('navigator.clipboard.readText()');
  ok('the errors, without the rest', /^Line 2: /.test(got) && !/Loaded/.test(got), got);
  await c.shot('output.png');
  await c.eval('run()');
  await c.eval("load(EXAMPLES[1].code,'x')");
  await c.running();
  await c.sleep(50);
  ok('nothing to copy', await c.eval("$('output-copy').disabled"), 0);
});
