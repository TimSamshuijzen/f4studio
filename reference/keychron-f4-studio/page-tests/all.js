// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// all.js - runs all page tests, two at a time. With three, the tests with time limits (firmware, emulator) can fail.
// It shows one line for each test, and everything that a test says when it fails.
//
//   node all.js
'use strict';
const { spawn } = require('child_process');

// The longest first. Not `firmware wrong` or `firmware again` at the start: `firmware install` makes the firmware that they use.
const TESTS = [
  'firmware install',
  'f4 wrong',
  'simulator',
  'firmware wrong',
  'f4 enter',
  'f4 run',
  'f4 keep',
  'vibe_answers',
  'firmware again',
  'flood',
  'piano',
  'look desk',
  'vibe',
  'buttons',
  'start',
  'video',
  'firmware look',
  'look phone',
  'look broken',
  'look nohid',
  'unplug',
];

const run = (name) =>
  new Promise((resolve) => {
    const [file, ...parts] = name.split(' ');
    const start = Date.now();
    const child = spawn(process.execPath, [`${__dirname}/${file}.js`, ...parts]);
    let output = '';
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (data) => {
        output += data;
      });
    child.on('close', (code) => {
      const good = code === 0 && output.endsWith('All good\n');
      console.log(`${good ? 'ok    ' : 'FAILED'} ${name}: ${Math.round((Date.now() - start) / 1000)} s${good ? '' : `\n${output}`}`);
      resolve(good);
    });
  });

(async () => {
  const tests = [...TESTS],
    results = [];
  await Promise.all(
    [1, 2].map(async () => {
      while (tests.length) results.push(await run(tests.shift()));
    }),
  );
  const failed = results.filter((good) => !good).length;
  console.log(failed ? `${failed} of ${results.length} FAILED` : `All good: ${results.length} tests`);
  process.exitCode = failed ? 1 : 0;
})();
