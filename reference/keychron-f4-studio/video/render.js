// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// render.js - renders the F4 with the graphics chip, in Chrome: node render.js [quick]. It continues where it stopped.
// Each picture is in layers/<name>.f32: five pictures of three floats for each pixel, the light of the room and the light
// below each key. So compose.py can give the lights any colour later.
'use strict';
const { serve, chrome } = require('./chrome.js'), fs = require('fs'), path = require('path');
const quick = process.argv[2] === 'quick';
const LOOK = { size: [1920, 1080], sky: 0.42, clampAll: 6, clampKey: 30, cam: { at: [13, 13, -7], az: 15, el: 36, dist: 340, width: 142, lens: 4.6, focus: [0, 22, 3] } };
const jobs = [{ ...LOOK, name: 'idle', samples: quick ? 12 : 1400, rows: 60 }];
// a key that is pressed (k0 to k3), and all four together (a), at 1, 2, 3 and 3.5 mm: only the part around the keys
for (const depth of [35, 20, 10, 30])
  for (const key of ['k0', 'k1', 'k2', 'k3', 'a']) {
    const number = key === 'a' ? 0 : +key[1], travel = [0, 1, 2, 3].map((k) => (key === 'a' || k === number ? depth / 10 : 0));
    jobs.push({ ...LOOK, name: `${key}_${depth}`, part: [400, 230, 744, 536], travel, samples: quick ? 12 : 520, rows: 134, seed: number + 2 });
  }
(async () => {
  fs.mkdirSync('layers', { recursive: true });
  const post = (name, data) => fs.writeFileSync(`layers/${path.basename(name)}.f32`, data);
  const server = await serve(path.join(__dirname, 'f4'), { post, files: { '/wood.png': 'wood.png', '/screen.png': 'screen.png' } });
  const c = await chrome({ args: ['--enable-unsafe-webgpu', '--disable-gpu-watchdog'] });
  await c.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/render.html` });
  await c.until("typeof init === 'function'");
  await c.eval('init()');
  for (const job of jobs) {
    if (fs.existsSync(`layers/${job.name}.json`)) continue;
    for (const file of fs.readdirSync('layers')) if (file.endsWith('-clean.npy') && (job.name === 'idle' || file.startsWith(`${job.name}-`))) fs.rmSync(`layers/${file}`);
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
