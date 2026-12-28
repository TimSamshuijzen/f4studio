// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// render.js - renders the F4 with the graphics chip, in Chrome: node render.js [quick] [name...]. It continues where it stopped.
// Each picture is in layers/<name>.f32: five pictures of three floats for each pixel, the light of the room and the light
// below each key. So compose.py can give the lights any colour later.
// The second view is from above (top), with the plug and the toothpick that move: see f4/moves.js. Those pictures have no light
// below the keys, but what moves.py needs to take the noise away.
// Then the camera goes from the second view to the first (turn_0000 and more), around the F4.
'use strict';
const { serve, chrome } = require('./chrome.js'), fs = require('fs'), path = require('path');
const { SIZE, CAMERA, seconds, place, heard, pixel, around, ends } = require('./f4/moves.js');
const quick = process.argv[2] === 'quick', only = process.argv.slice(quick ? 3 : 2);
const LIGHT = { size: SIZE, sky: 0.42, clampAll: 6, clampKey: 30 };
const LOOK = { ...LIGHT, cam: { at: [13, 13, -7], az: 15, el: 36, dist: 340, width: 142, lens: 4.6, focus: [0, 22, 3] } };
const jobs = [{ ...LOOK, name: 'idle', samples: quick ? 12 : 1400, rows: 60 }];
// a key that is pressed (k0 to k3), and all four together (a), at 1, 2, 3 and 3.5 mm: only the part around the keys
for (const depth of [35, 20, 10, 30])
  for (const key of ['k0', 'k1', 'k2', 'k3', 'a']) {
    const number = key === 'a' ? 0 : +key[1], travel = [0, 1, 2, 3].map((k) => (key === 'a' || k === number ? depth / 10 : 0));
    jobs.push({ ...LOOK, name: `${key}_${depth}`, part: [400, 230, 744, 536], travel, samples: quick ? 12 : 520, rows: 134, seed: number + 2 });
  }

// From above. `top`: at rest. `low`: the same, with as few samples as the moves. They have the same random numbers, so what is
// different between `low` and a move is only what moves, and its shadow. The toothpick comes when the plug is out (`low_out`), and the
// plug goes in when the toothpick is in the hole (`low_in`, and `move_held` with more samples).
const FPS = quick ? 6 : 60, PART = [330, 0, 1590, 1080], ABOVE = { ...LIGHT, cam: CAMERA, light: 1.15, keyboard: false, seed: 9 }, REST = { x: 0, y: 0, z: 0, turn: 0 };
const few = quick ? 8 : 32, FEW = { ...ABOVE, dark: true, samples: few, rows: 120 }, CABLE = around([[-9, 12, -24], [12, 12, -24], [30, 4, -75], [-9, 12, -75]], 30, [330, 0, 1100, 1080]);
const OPEN = around([[-6.5, 10.6, -22.5], [6.5, 10.6, -22.5], [11, 7, -72], [-3, 7, -72]], 4, CABLE, false);  // where the plug and the cable are at rest: the table comes into sight there
jobs.push({ ...ABOVE, name: 'top', plug: REST, samples: quick ? 12 : 1800, rows: 60 }, { ...FEW, name: 'low', plug: REST, part: PART });
const out = place.unplug(seconds.unplug), held = place.toothpick(seconds.toothpick);
jobs.push({ ...FEW, name: 'low_out', plug: out, part: PART }, { ...FEW, name: 'low_in', plug: REST, pick: [held], part: PART });
jobs.push({ ...FEW, name: 'move_held', plug: REST, plugStill: true, pick: [held], part: around(ends(held), 40, PART), again: quick ? 16 : 600 });
const spans = {};
let first = 0;
for (const [name, long] of Object.entries(seconds)) {
  const count = Math.round(long * FPS);
  spans[name] = [first, count];
  for (let k = 0; k < count; k++) {
    const t = (k + 1) / FPS, still = k === count - 1 && name !== 'away', job = { ...FEW, name: `move_${String(first + k).padStart(4, '0')}`, again: quick ? 16 : still ? 600 : 120 };
    if (name === 'plug' || name === 'unplug') jobs.push({ ...job, part: CABLE, open: OPEN, plug: place[name](t), pick: name === 'plug' ? [held] : null });
    else {  // the toothpick moves while the camera takes the picture: half of the time
      const pick = Array.from({ length: 32 }, (_, n) => place[name](still ? t : t + (n / 31 - .5) / FPS / 2));
      const seen = pick.flatMap(ends).filter((q) => q[1] >= 0);
      jobs.push({ ...job, part: around(seen, 40, PART), plug: name === 'toothpick' ? out : REST, plugStill: true, pick });
    }
  }
  first += count;
}

// The camera goes around the F4, from above to the front, as fast as the picture becomes small in compose.py (ease). It takes each
// picture in half of the time. The keyboard is not there in the view from above: it comes in from the left. The *_see pictures have
// the colour, the direction and the distance of what the camera sees: with these, moves.py finds the same place in the other pictures.
const TURN = Math.round(1.8 * FPS), BLUR = 16, ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (6 * x - 15) + 10); };
const mix = (a, b, e) => (Array.isArray(a) ? a.map((v, j) => mix(v, b[j], e)) : a + (b - a) * e), from = { ...CAMERA, board: -60 }, to = { ...LOOK.cam, board: 0 };
const camera = (x) => Object.fromEntries(Object.keys(to).map((key) => [key, mix(from[key], to[key], ease(x))]));
const SEE = { dark: true, bounces: 1, rows: 240, samples: quick ? 16 : 64 };
jobs.push({ ...ABOVE, ...SEE, name: 'top_see', plug: REST }, { ...LOOK, ...SEE, name: 'idle_see', plug: REST });
for (let k = 0; k < TURN; k++) {
  const x = (k + 1) / TURN, e = ease(x), width = quick ? 960 : 32 * Math.round((1280 + Math.abs(2 * e - 1) * (e < .5 ? 640 : 320)) / 32), near = Math.min(k, TURN - 1 - k) < 14;
  const cams = Array.from({ length: BLUR }, (_, n) => camera(k === TURN - 1 ? 1 : x + (n / (BLUR - 1) - .5) / TURN / 2)), samples = quick ? 16 : near ? 24 : 48;
  const job = { ...LIGHT, name: `turn_${String(k).padStart(4, '0')}`, plug: REST, size: [width, width * 9 / 16], cam: camera(x), cams, light: mix(ABOVE.light, 1, e), samples, rows: 120, seed: 9 };
  jobs.push(job, { ...job, ...SEE, samples, name: `${job.name}_see` });
}

(async () => {
  fs.mkdirSync('layers', { recursive: true });
  // the top of the F4 in the picture, as if it stands straight: for the change from the drawing to this picture
  const [p, q, r] = [[-1, -1], [1, -1], [-1, 1]].map(([x, z]) => pixel([x * 22.47, 18.2, z * 22.47])), middle = pixel([0, 18.2, 0]), w = Math.hypot(q[0] - p[0], q[1] - p[1]), h = Math.hypot(r[0] - p[0], r[1] - p[1]);
  const body = [middle[0] - w / 2, middle[1] - h / 2, w, h].map(Math.round);
  fs.writeFileSync('layers/moves.json', JSON.stringify({ fps: FPS, part: PART, spans, heard, body, turn: { count: TURN } }));
  const post = (name, data) => fs.writeFileSync(`layers/${path.basename(name)}.f32`, data);
  const server = await serve(path.join(__dirname, 'f4'), { post, files: { '/wood.png': 'wood.png', '/screen.png': 'screen.png' } });
  const c = await chrome({ args: ['--enable-unsafe-webgpu', '--disable-gpu-watchdog'] });
  await c.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/render.html` });
  await c.until("typeof init === 'function'");
  await c.eval('init()');
  for (const job of jobs) {
    if (fs.existsSync(`layers/${job.name}.json`) || (only.length && !only.some((name) => job.name.startsWith(name)))) continue;
    for (const file of fs.readdirSync('layers')) if (file.endsWith('-clean.npy') && ((job.name === 'idle' && !file.startsWith('top')) || file.startsWith(`${job.name}-`))) fs.rmSync(`layers/${file}`);
    const { ms } = await c.eval(`render(${JSON.stringify(job)})`);
    fs.writeFileSync(`layers/${job.name}.json`, JSON.stringify(job));
    console.log(`${job.name}: ${Math.round(ms / 1000)} s`);
  }
  await c.close();
  process.exit(0);
})().catch((error) => {
  console.log('FAILED', error.message);
  process.exit(1);
});
