// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// film.js - films the page as one take: node film.js [folder] [from second] [to second] [every nth frame]
// Each picture has 3840 by 2160 pixels; film.json has the pointer, the camera, the sounds and the F4 for each frame.
const { serve, chrome, sleep } = require('./chrome.js'), fs = require('fs'), path = require('path');
const OUT = process.argv[2] ?? 'take', FROM = +(process.argv[3] ?? 0), TO = +(process.argv[4] ?? 1e9), NTH = +(process.argv[5] ?? 1);
const FPS = 60, MS = 1000 / FPS, SRC = path.join(__dirname, '../../../src');
const script = require('./script.js');
(async () => {
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const server = await serve(SRC);
  const c = await chrome({ args: ['--disable-gpu', '--force-color-profile=srgb', '--font-render-hinting=none'] });
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1536, height: 864, deviceScaleFactor: 2.5, mobile: false });
  await c.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await c.send('Page.addScriptToEvaluateOnNewDocument', { source: fs.readFileSync(path.join(__dirname, 'inpage.js'), 'utf8') });
  await c.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  await c.until("typeof $ === 'function' && $('status').textContent === 'Running' && $('f4-status').textContent === 'Connected'");
  // compile once for the F4, so that its library is ready: only the first program waits for that
  await c.eval("new Promise((r) => { f4Build = () => r(); compiler.postMessage({ forF4: true, text: code }); })");
  await c.eval(`{
    const s = document.createElement('style'); s.textContent = '#source { caret-color: transparent !important; } #film-caret { position: absolute; width: 1.6px; height: 18px; background: #fff; pointer-events: none; }'; document.head.append(s);
    const caret = document.createElement('div'); caret.id = 'film-caret'; caret.hidden = true; document.querySelector('.text').append(caret);
    const x = document.createElement('canvas').getContext('2d'); x.font = getComputedStyle($('source')).font; const w = x.measureText('0'.repeat(100)).width / 100; let moved = 0, last = '';
    film.caret = () => { const box = $('source'), on = document.activeElement === box && !box.readOnly && box.selectionStart === box.selectionEnd, before = box.value.slice(0, box.selectionStart).split('\\n'), at = before.length + ':' + before.at(-1).length;
      if (at !== last) { last = at; moved = film.clock.now; } const show = on && (film.clock.now - moved) % 1060 < 560;
      if (caret.hidden === show) caret.hidden = !show; const left = 14 + before.at(-1).length * w - .5 + 'px', top = 12 + (before.length - 1) * 21 + 1.5 + 'px'; if (caret.style.left !== left) caret.style.left = left; if (caret.style.top !== top) caret.style.top = top; };
    document.documentElement.style.setProperty('scrollbar-color', 'initial'); film.hold(); }`);
  await c.eval('film.step(16)');

  let n = 0, shots = 0, lastShot = -1, under = '', force = true;
  const mouse = { x: 1100, y: 1000, down: false, shape: 'default' }, frames = [], cues = [], sounds = [];
  const t = () => n / FPS, wallStart = Date.now();
  async function frame() {
    await c.eval(`film.step(${MS})`);
    const s = JSON.parse(await c.eval(`JSON.stringify((() => { const e = document.elementFromPoint(${mouse.x}, ${mouse.y}); const chain = []; for (let x = e; x; x = x.parentElement) chain.push(x.id || x.className?.baseVal || x.className || x.tagName); const d = film.dirty; film.dirty = false; return { d, u: chain.slice(0, 4).join('>'), c: e ? getComputedStyle(e).cursor : 'default', lights: f4real.lights, travel: f4real.travel.map((x) => +x.toFixed(3)), state: f4real.state, st: $('status').textContent, fs: $('f4-status').textContent }; })())`));
    if (s.u !== under) { under = s.u; force = true; }
    mouse.shape = s.c;
    if (t() >= FROM && t() <= TO && n % NTH === 0 && !(a.dark && t() > a.dark)) {
      if (s.d || force || lastShot < 0) {
        const { data } = await c.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
        fs.writeFileSync(`${OUT}/${String(shots).padStart(5, '0')}.png`, Buffer.from(data, 'base64')); lastShot = shots++;
      }
      force = false;
    } else force = force || s.d;
    frames.push({ shot: lastShot, x: +mouse.x.toFixed(2), y: +mouse.y.toFixed(2), down: mouse.down, shape: s.c, typing: mouse.typing, lights: s.lights, travel: s.travel, on: s.state });
    n++;
    if (n % 300 === 0) console.log(`${t().toFixed(1)} s, ${shots} pictures, ${Math.round((Date.now() - wallStart) / 1000)} s of work | ${s.st} | ${s.fs}`);
  }
  const point = async (target) => {  // a selector, a selector with a place in it, or a place
    if (Array.isArray(target) && typeof target[0] === 'number') return target;
    const [sel, fx = .5, fy = .5] = [].concat(target);
    const b = await c.eval(`(({ x, y, width, height }) => ({ x, y, width, height }))(document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect())`);
    return [b.x + b.width * fx, b.y + b.height * fy];
  };
  const jerk = (k) => k * k * k * (k * (6 * k - 15) + 10);
  const send = (type) => c.send('Input.dispatchMouseEvent', { type, x: mouse.x, y: mouse.y, button: type === 'mouseMoved' && !mouse.down ? 'none' : 'left', buttons: mouse.down ? 1 : 0, clickCount: 1 });
  const a = {
    t, c, eval: c.eval, point,
    async wait(s) { for (let k = Math.round(s * FPS); k > 0; k--) await frame(); },
    async until(e, s = 20) { const end = t() + s; while (!(await c.eval(e))) { if (t() > end) throw new Error('waited too long in the film: ' + e); await frame(); } },
    async move(target, s, bow = .05) {
      const [x1, y1] = await point(target); mouse.typing = false; const { x: x0, y: y0 } = mouse, dx = x1 - x0, dy = y1 - y0;
      s ??= Math.min(1.3, .35 + Math.hypot(dx, dy) / 1500);
      const count = Math.max(1, Math.round(s * FPS));
      for (let k = 1; k <= count; k++) { const p = jerk(k / count), b = Math.sin(Math.PI * p) * bow; mouse.x = x0 + dx * p - dy * b; mouse.y = y0 + dy * p + dx * b; await send('mouseMoved'); await frame(); }
    },
    async down(sound = 'click') { mouse.down = true; sounds.push([t(), sound]); await send('mousePressed'); force = true; await frame(); },
    async up(sound = 'unclick') { sounds.push([t(), sound]); mouse.down = false; await send('mouseReleased'); force = true; await frame(); },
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
    async key(key, code, num, text) { const k = { key, code, windowsVirtualKeyCode: num }; await c.send('Input.dispatchKeyEvent', { type: 'keyDown', ...(text ? { text } : {}), ...k }); await c.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k }); },
    // for the edit: what the camera does, the captions, and the picture of the F4
    cam(cx, cy, s, d, after = 0) { cues.push({ t: t() + after, cam: [cx, cy, s], d }); },
    say(text, d, after = 0) { cues.push({ t: t() + after, say: text, d }); },
    cue(name, more = {}) { cues.push({ t: t(), name, ...more }); },
    sound(name, after = 0, more = {}) { sounds.push([t() + after, name, more]); },
    async press(key, { deep = 3.5, hold = 70, after = 0 } = {}) { await c.eval(`f4real.press[${key}].push([film.clock.now + ${after * 1000}, ${deep}, ${hold}])`); sounds.push([t() + after + .05, 'thock', { key, deep }]); sounds.push([t() + after + (75 + hold + 60) / 1000, 'thack', { key }]); },
  };
  let failed;
  try { await script(a); } catch (e) { failed = e; console.log('FAILED at', t().toFixed(2), e.message); }
  fs.writeFileSync(`${OUT}/film.json`, JSON.stringify({ fps: FPS, frames, cues, sounds }));
  console.log(`${n} frames, ${t().toFixed(1)} s, ${shots} pictures, ${Math.round((Date.now() - wallStart) / 1000)} s of work, errors: ${c.errors.length}`);
  await c.close(); server.close(); server.closeAllConnections(); process.exit(failed ? 1 : 0);
})();
