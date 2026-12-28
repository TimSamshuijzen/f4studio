// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// film.js - films F4 Studio and the AI chat as one take: node film.js [folder] [from second] [to second] [every nth frame]
// Each pixel of a page is 2.5 pixels in the pictures; film.json has the pointer, the camera, the sounds and the F4 for each frame.
// Three programs (or FILMS) do this at the same time. Each plays the whole film, but makes only the pictures of its own pieces of 10 seconds.
const { serve, chrome, sleep } = require('./chrome.js'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const OUT = process.argv[2] ?? 'take', FROM = +(process.argv[3] ?? 0), TO = +(process.argv[4] ?? 1e9), NTH = +(process.argv[5] ?? 1);
const [PART, PARTS] = (process.argv[6] ?? '').split('/').map(Number), PIECE = 10;
const FPS = 60, MS = 1000 / FPS, SRC = path.join(__dirname, '../../../src');
const script = require('./script.js'), { CHAT } = script;

async function all(jobs) {  // starts the programs, and puts their parts together
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const codes = await Promise.all(Array.from({ length: jobs }, (_, k) => new Promise((r) => spawn(process.execPath, [__filename, OUT, FROM, TO, NTH, `${k}/${jobs}`], { stdio: 'inherit' }).on('close', r))));
  if (codes.some(Boolean)) return 1;
  const parts = codes.map((_, k) => JSON.parse(fs.readFileSync(`${OUT}/film-${k}.json`, 'utf8'))), same = ({ frames, cues, sounds }) => JSON.stringify([cues, sounds, frames.map(({ shot, chat, ...rest }) => rest)]);
  if (parts.some((part) => same(part) !== same(parts[0]))) { console.log('FAILED: the programs did not play the same film'); return 1; }
  fs.writeFileSync(`${OUT}/film.json`, JSON.stringify({ ...parts[0], frames: parts[0].frames.map((_, n) => parts[Math.floor(n / FPS / PIECE) % jobs].frames[n]) }));
  return 0;
}

async function part() {
  const server = await serve(SRC, { files: { '/chat.html': path.join(__dirname, 'chat.html') } });
  const open = async (width, name, ...scripts) => {
    const c = await chrome({ args: ['--disable-gpu', '--force-color-profile=srgb', '--font-render-hinting=none'] });
    await c.send('Emulation.setDeviceMetricsOverride', { width, height: 864, deviceScaleFactor: 2.5, mobile: false });
    await c.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    for (const file of scripts) await c.send('Page.addScriptToEvaluateOnNewDocument', { source: fs.readFileSync(path.join(__dirname, file), 'utf8') });
    await c.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/${name}` });
    return c;
  };
  const c = await open(1536, '', '../page-tests/usb.js', 'inpage.js', 'windows.js'), chat = await open(CHAT.width, 'chat.html', 'inpage.js');
  await chat.until("typeof chat === 'object' && document.readyState === 'complete'");
  await chat.eval("film.reply = " + JSON.stringify(script.ANSWER) + "; film.hold(); film.step(16)");
  await c.until("typeof $ === 'function' && $('status').textContent === 'Running' && $('f4-status').textContent === 'Keychron firmware'");
  // compile once for the F4, so that its library is ready: only the first program waits for that
  await c.eval("new Promise((r) => { f4Build = () => r(); compiler.postMessage({ forF4: true, text: code }); })");
  // build the firmware now, as the page does it. In the film this takes 2 s
  await c.eval(`buildFirmware(() => {}).then((made) => { buildFirmware = async (show) => { for (let k = 0; k <= 65; k++) { await sleep(18 + 30 * (k * 7 % 5 === 0)); show(k / 65); } return made; }; })`);
  await c.eval(`{
    const s = document.createElement('style'); s.textContent = '#source { caret-color: transparent !important; } #film-caret { position: absolute; width: 1.6px; height: 18px; background: #fff; pointer-events: none; }'; document.head.append(s);
    const caret = document.createElement('div'); caret.id = 'film-caret'; caret.hidden = true; document.querySelector('.text').append(caret);
    const x = document.createElement('canvas').getContext('2d'); x.font = getComputedStyle($('source')).font; const w = x.measureText('0'.repeat(100)).width / 100; let moved = 0, last = '';
    film.caret = () => { const box = $('source'), on = document.activeElement === box && !box.readOnly && box.selectionStart === box.selectionEnd, before = box.value.slice(0, box.selectionStart).split('\\n'), at = before.length + ':' + before.at(-1).length;
      if (at !== last) { last = at; moved = film.clock.now; } const show = on && (film.clock.now - moved) % 1060 < 560;
      if (caret.hidden === show) caret.hidden = !show; const left = 14 + before.at(-1).length * w - .5 + 'px', top = 12 + (before.length - 1) * 21 + 1.5 + 'px'; if (caret.style.left !== left) caret.style.left = left; if (caret.style.top !== top) caret.style.top = top; };
    document.documentElement.style.setProperty('scrollbar-color', 'initial'); film.hold(); }`);
  await c.eval('film.step(16)');

  // the two windows. The chat stands beside F4 Studio; asleep: nothing happens in it; away: the camera does not see it
  const windows = { page: { c, x: 0, width: 1536, shot: -1, under: '', force: true }, chat: { c: chat, x: CHAT.x, width: CHAT.width, shot: -1, under: '', force: true, asleep: true, away: true } };
  let n = 0, shots = 0, shown = {};
  const mouse = { x: 1100, y: 1000, down: false, shape: 'default' }, frames = [], cues = [], sounds = [];
  const t = () => n / FPS, wallStart = Date.now();
  async function frame() {
    const here = at(); mouse.shape = 'default';
    await Promise.all(Object.entries(windows).map(async ([name, w]) => {
      if (w.asleep) return;
      await w.c.eval(`film.step(${MS})`);
      const s = JSON.parse(await w.c.eval(`JSON.stringify((() => { const e = ${w === here} ? document.elementFromPoint(${mouse.x - w.x}, ${mouse.y}) : null; const chain = []; for (let x = e; x; x = x.parentElement) chain.push(x.id || x.className?.baseVal || x.className || x.tagName); const d = film.dirty; film.dirty = false; return { d, u: chain.slice(0, 4).join('>'), c: e ? getComputedStyle(e).cursor : 'default' }; })())`));
      if (s.u !== w.under) { w.under = s.u; w.force = true; }
      if (w === here) mouse.shape = s.c;
      if (Math.floor(t() / PIECE) % PARTS === PART && t() >= FROM && t() <= TO && n % NTH === 0 && !w.away && !(a.dark && t() > a.dark)) {
        if (s.d || w.force || w.shot < 0) {
          const { data } = await w.c.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
          fs.writeFileSync(`${OUT}/${name}-${String(n).padStart(5, '0')}.png`, Buffer.from(data, 'base64')); w.shot = n; shots++;
        }
        w.force = false;
      } else w.force = w.force || s.d;
    }));
    const s = JSON.parse(await c.eval(`JSON.stringify({ lights: f4real.shown(), travel: f4real.travel.map((x) => +x.toFixed(3)), state: f4real.state, power: f4real.power, st: $('status').textContent, fs: $('f4-status').textContent,
      open: Object.fromEntries([...document.querySelectorAll('dialog[open]')].map((d) => { const { x, y, width, height } = d.getBoundingClientRect(); return [d.id, { box: [x, y, width, height], part: d.id === 'firmware' ? $('firmware-choice').className : '', dark: !d.classList.contains('film') }]; })) })`));
    // a window that opens, closes or shows another part: the edit makes that soft
    for (const id of new Set([...Object.keys(shown), ...Object.keys(s.open)])) { const was = shown[id], now = s.open[id]; if (was?.part !== now?.part) cues.push({ t: t(), name: 'window', was: was?.box, now: now?.box, dark: (now ?? was).dark }); }
    shown = s.open;
    frames.push({ shot: windows.page.shot, chat: windows.chat.shot, x: +mouse.x.toFixed(2), y: +mouse.y.toFixed(2), down: mouse.down, shape: mouse.shape, typing: mouse.typing, lights: s.lights, travel: s.travel, on: s.power });
    n++;
    if (n % 600 === 0) console.log(`${PART + 1}: ` + `${t().toFixed(1)} s, ${shots} pictures, ${Math.round((Date.now() - wallStart) / 1000)} s of work | ${s.st} | ${s.fs}`);
  }
  const at = () => (mouse.x >= CHAT.x - 100 ? windows.chat : windows.page);  // the window of the mouse
  const point = async (target) => {  // a selector (in the chat: 'chat: ...'), a selector with a place in it, or a place
    if (Array.isArray(target) && typeof target[0] === 'number') return target;
    const [what, fx = .5, fy = .5] = [].concat(target), w = what.startsWith('chat: ') ? windows.chat : windows.page, sel = what.replace('chat: ', '');
    const b = await w.c.eval(`(({ x, y, width, height }) => ({ x, y, width, height }))(document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect())`);
    return [w.x + b.x + b.width * fx, b.y + b.height * fy];
  };
  const jerk = (k) => k * k * k * (k * (6 * k - 15) + 10);
  const send = (type) => at().c.send('Input.dispatchMouseEvent', { type, x: mouse.x - at().x, y: mouse.y, button: type === 'mouseMoved' && !mouse.down ? 'none' : 'left', buttons: mouse.down ? 1 : 0, clickCount: 1 });
  const a = {
    t, c, eval: c.eval, chat: chat.eval, point, windows,
    async carry(from, to) { await windows[to].c.eval(`film.clip = ${JSON.stringify(await windows[from].c.eval('film.clip'))}`); },
    async wait(s) { for (let k = Math.round(s * FPS); k > 0; k--) await frame(); },
    async until(e, s = 20, w = 'page') { const end = t() + s; while (!(await windows[w].c.eval(e))) { if (t() > end) throw new Error('waited too long in the film: ' + e); await frame(); } },
    async move(target, s, bow = .05) {
      const [x1, y1] = await point(target); mouse.typing = false; const { x: x0, y: y0 } = mouse, dx = x1 - x0, dy = y1 - y0;
      s ??= Math.min(1.3, .35 + Math.hypot(dx, dy) / 1500);
      const count = Math.max(1, Math.round(s * FPS));
      for (let k = 1; k <= count; k++) { const p = jerk(k / count), b = Math.sin(Math.PI * p) * bow; mouse.x = x0 + dx * p - dy * b; mouse.y = y0 + dy * p + dx * b; await send('mouseMoved'); await frame(); }
    },
    async down(sound = 'click') { mouse.down = true; sounds.push([t(), sound]); await send('mousePressed'); at().force = true; await frame(); },
    async up(sound = 'unclick') { sounds.push([t(), sound]); mouse.down = false; await send('mouseReleased'); at().force = true; await frame(); },
    async click(target, s) { if (target) { await a.move(target, s); await a.wait(.12); } await a.down(); await a.wait(.08); await a.up(); },
    async type(text, speed = 15) {
      mouse.typing = true; let r = 9; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
      for (const ch of text) {
        if (ch === '\n') { const k = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }; await c.send('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...k }); await c.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k }); }
        else await c.send('Input.insertText', { text: ch });
        sounds.push([t(), ch === ' ' || ch === '\n' ? 'space' : 'type']);
        for (let k = Math.max(2, Math.round(FPS / speed * (.55 + .9 * rnd()) * (/[(",;]/.test(ch) ? 1.5 : 1))); k > 0; k--) await frame();
      }
    },
    async paste() {  // Ctrl+V in the window of the mouse. The film shows these keys
      cues.push({ t: t(), name: 'keys' }); sounds.push([t(), 'type'], [t() + .13, 'type']); await a.wait(.14);
      const k = { key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: 2 };
      for (const type of ['rawKeyDown', 'keyUp']) await at().c.send('Input.dispatchKeyEvent', { type, ...k });
      await frame();
    },
    // for the edit: what the camera does, the captions, and the picture of the F4
    cam(cx, cy, s, d, after = 0, free = false) { cues.push({ t: t() + after, cam: [cx, cy, s], d, free }); },  // free: it can look beside the window
    say(text, d, after = 0) { cues.push({ t: t() + after, say: text, d }); },
    cue(name, more = {}) { cues.push({ t: t(), name, ...more }); },
    f4(to, d = 0, { after = 0, ...more } = {}) { cues.push({ t: t() + after, f4: to, d, ...more }); },  // the picture of the F4 goes to a place: see PLACES in compose.py
    sound(name, after = 0, more = {}) { sounds.push([t() + after, name, more]); },
    async press(key, { deep = 3.5, hold = 70, after = 0 } = {}) { await c.eval(`f4real.press[${key}].push([film.clock.now + ${after * 1000}, ${deep}, ${hold}])`); sounds.push([t() + after + .05, 'thock', { key, deep }]); sounds.push([t() + after + (75 + hold + 60) / 1000, 'thack', { key }]); },
  };
  let failed;
  try { await script(a); } catch (e) { failed = e; console.log('FAILED at', t().toFixed(2), e.message); }
  fs.writeFileSync(`${OUT}/film-${PART}.json`, JSON.stringify({ fps: FPS, frames, cues, sounds }));
  console.log(`${PART + 1}: ${n} frames, ${t().toFixed(1)} s, ${shots} pictures, ${Math.round((Date.now() - wallStart) / 1000)} s of work, errors: ${c.errors.length + chat.errors.length}`);
  const said = cues.filter((one) => one.say).sort((p, q) => p.t - q.t);
  if (PART === 0) for (const [k, { t: from, d, say }] of said.entries()) { const seen = Math.min(d, (said[k + 1]?.t ?? 1e9) - .05 - from), needs = say.length / 15 + .5; if (seen < needs) console.log(`Too short to read: ${seen.toFixed(1)} s of ${needs.toFixed(1)} s: ${say}`); }
  const refused = await c.eval('usb.bad'); if (refused.length) { failed ??= refused; console.log('FAILED: the bootloader refuses', refused); }
  await Promise.all([c.close(), chat.close()]); server.close(); server.closeAllConnections(); process.exit(failed ? 1 : 0);
}
if (PARTS) part(); else all(+(process.env.FILMS ?? 3)).then((code) => process.exit(code));
