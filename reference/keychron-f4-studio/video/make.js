// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// make.js - makes the video of F4 Studio, step by step. See "The video" in ../README.md.
//   node make.js                all steps
//   node make.js film edit      only these steps
//   node make.js quick          a rough version with 2 frames a second, to try a change
//   node make.js site           puts the video in src/video/
'use strict';
const { spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const words = process.argv.slice(2), quick = words.includes('quick'), nth = quick ? '30' : '1';
const WORK = path.join(os.tmpdir(), quick ? 'f4studio-video-quick' : 'f4studio-video'), VIDEO = path.join(WORK, 'f4studio.mp4');
const PYTHON = process.env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3');
const own = (name) => path.join(__dirname, name);
const steps = {
  pictures: ['node', own('pictures.js')],
  wood: [PYTHON, own('wood.py')],
  f4: ['node', own('render.js'), ...(quick ? ['quick'] : [])],
  moves: [PYTHON, own('moves.py')],
  film: ['node', own('film.js'), 'take', '0', '1e9', nth],
  edit: [PYTHON, own('compose.py'), 'take', 'master.mp4', '0', '1e9', nth],
  sound: [PYTHON, own('sound.py'), 'take', 'sound.wav'],
  // At a key frame, the grain of the wood changes a little. You do not see that while the picture of the F4 moves, so there are the key frames.
  get video() {
    const { cues } = JSON.parse(fs.readFileSync(path.join(WORK, 'take/film.json'), 'utf8')), moves = cues.filter((c) => c.f4 && c.d).map((c) => (c.t + c.d / 2).toFixed(2));
    return ['ffmpeg', ...'-v error -y -i master.mp4 -i sound.wav -af volume=5dB -c:v libx264 -preset slower -crf 23 -profile:v high -pix_fmt yuv420p'.split(' '),
      '-g', '660', '-force_key_frames', moves.join(','),
      ...'-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -c:a aac -b:a 160k -movflags +faststart -map_metadata -1'.split(' '), '-metadata', 'title=F4 Studio', VIDEO];
  },
  check: [PYTHON, own('check.py'), VIDEO],
};
if (words.includes('site')) {
  const place = path.join(__dirname, '../../../src/video');
  fs.mkdirSync(place, { recursive: true });
  fs.copyFileSync(VIDEO, path.join(place, 'f4studio.mp4'));
  console.log('The video is in src/video/f4studio.mp4');
  process.exit(0);
}
const chosen = words.filter((word) => word !== 'quick'), wrong = chosen.find((word) => !(word in steps));
if (wrong) {
  console.log(`There is no step "${wrong}". The steps: ${Object.keys(steps).join(', ')}`);
  process.exit(1);
}
fs.mkdirSync(WORK, { recursive: true });
for (const name of Object.keys(steps)) {
  if (chosen.length && !chosen.includes(name)) continue;
  console.log(`--- ${name}`);
  const start = Date.now(), [program, ...rest] = steps[name];
  const { status, error } = spawnSync(program, rest, { cwd: WORK, stdio: 'inherit' });
  if (status !== 0) {
    console.log(`FAILED: ${name}${error ? `: ${error.message}` : ''}`);
    process.exit(1);
  }
  console.log(`--- ${name}: ${Math.round((Date.now() - start) / 1000)} s`);
}
console.log(`Everything is in ${WORK}`);
