// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// browser.js - for the page tests: starts a server for src/ and a headless Chrome of its own, and gives a small set of
// actions. Chrome is somewhere else than below? Set CHROME. To test another version of the page, set INDEX to that file.
// The pictures, the profile of Chrome and all other files of the tests go to a temporary folder.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const SRC = path.join(__dirname, '../../../src');
const TEMPORARY = path.join(os.tmpdir(), 'f4studio-tests');
const CHROME =
  process.env.CHROME ??
  { win32: 'C:/Program Files/Google/Chrome/Application/chrome.exe', darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }[
    process.platform
  ] ??
  'google-chrome';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.gz': 'application/gzip', '.mp4': 'video/mp4' };
const RUNNING = "typeof $ === 'function' && $('status').textContent === 'Running'"; // in the page: the program runs in the simulator

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// unpacks: the server says that the .gz files are compressed answers, as Azure does. The browser then unpacks them itself.
async function startServer(unpacks) {
  const server = http.createServer((request, answer) => {
    const name = decodeURIComponent(request.url.split('?')[0]).replace(/\/$/, '/index.html');
    const file = (name === '/index.html' && process.env.INDEX) || SRC + name;
    if (name.includes('..') || !fs.existsSync(file)) {
      answer.statusCode = 404;
      return answer.end('no');
    }
    answer.setHeader('content-type', TYPES[path.extname(file)] ?? 'application/octet-stream');
    if (unpacks && file.endsWith('.gz')) answer.setHeader('content-encoding', 'gzip');
    else answer.setHeader('content-length', fs.statSync(file).size);
    fs.createReadStream(file).pipe(answer);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
}

// setup: a script that runs before the page. bind: functions that the page can call, by name, with one text. They also get
// these actions, because the page can call them before it is complete.
async function open({ width = 1440, height = 900, mobile = false, unpacks = false, setup = '', bind = {} } = {}) {
  const server = await startServer(unpacks);
  fs.mkdirSync(TEMPORARY, { recursive: true });
  const profile = fs.mkdtempSync(path.join(TEMPORARY, 'profile-'));
  const chrome = spawn(
    CHROME,
    ['--headless=new', '--remote-debugging-port=0', '--no-first-run', '--mute-audio', '--hide-scrollbars=false', `--user-data-dir=${profile}`, 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  process.on('exit', () => chrome.kill()); // also when a test takes too long
  const port = await new Promise((resolve, reject) => {
    let text = '';
    chrome.on('error', reject);
    chrome.stderr.on('data', (data) => {
      text += data;
      const found = /127\.0\.0\.1:(\d+)/.exec(text);
      if (found) resolve(found[1]);
    });
  });
  let tab;
  while (!tab) tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(({ type }) => type === 'page');
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve) => {
    socket.onopen = resolve;
  });

  const errors = []; // everything that the console shows as an error
  const downloads = []; // the name and the address of each, after Browser.setDownloadBehavior with eventsEnabled
  const waiting = new Map();
  let number = 0;
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      waiting.set(++number, ({ error, result }) => (error ? reject(new Error(`${method}: ${error.message}`)) : resolve(result)));
      socket.send(JSON.stringify({ id: number, method, params }));
    });
  socket.onmessage = ({ data }) => {
    const { id, method, params, ...answer } = JSON.parse(data);
    if (id) {
      waiting.get(id)(answer);
      waiting.delete(id);
    } else if (method === 'Runtime.bindingCalled') bind[params.name](params.payload, c);
    else if (method === 'Browser.downloadWillBegin') downloads.push(`${params.suggestedFilename} ${params.url}`);
    else if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    else if (method === 'Log.entryAdded' && params.entry.level === 'error') errors.push(`${params.entry.text} ${params.entry.url}`);
    else if (method === 'Runtime.consoleAPICalled' && params.type === 'error') errors.push(JSON.stringify(params.args));
  };

  const c = {
    errors,
    downloads,
    profile, // the folder of this Chrome: close() deletes it, with everything in it
    send,
    sleep,
    async eval(expression) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    async until(expression, ms = 15000) {
      // gives how long it took
      const start = Date.now();
      while (!(await c.eval(expression))) {
        if (Date.now() - start > ms) throw new Error(`waited too long: ${expression}`);
        await sleep(30);
      }
      return Date.now() - start;
    },
    running: (ms = 25000) => c.until(RUNNING, ms),
    text: (id) => c.eval(`$('${id}').textContent`),
    sent: () => c.eval("[...document.querySelectorAll('#sent li')].map((x) => x.textContent)"), // the last one is first
    box: (selector) =>
      c.eval(`(({ x, y, width, height }) => ({ x, y, width, height }))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`),
    mouse: (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }),
    async click(selector) {
      const { x, y, width, height } = await c.box(selector);
      await c.mouse('mousePressed', x + width / 2, y + height / 2);
      await c.mouse('mouseReleased', x + width / 2, y + height / 2);
    },
    key: (type, key, code, windowsVirtualKeyCode, modifiers = 0, text) =>
      send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode, modifiers, ...(text && type === 'keyDown' ? { text } : {}) }),
    async tap(key, code, number, text) {
      await c.key('keyDown', key, code, number, 0, text);
      await c.key('keyUp', key, code, number);
    },
    enter: () => c.tap('Enter', 'Enter', 13, '\r'),
    escape: () => c.tap('Escape', 'Escape', 27),
    size: (width, height, mobile = false, deviceScaleFactor = mobile ? 2 : 1) =>
      send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile }),
    async shot(name, clip) {
      // a picture, with the name of the test before it
      const { data } = await send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: Boolean(clip),
        ...(clip ? { clip: { ...clip, scale: 1 } } : {}),
      });
      const test = [path.basename(process.argv[1], '.js'), ...process.argv.slice(2).filter((part) => /^\w+$/.test(part))].join('-');
      fs.writeFileSync(path.join(TEMPORARY, `${test}-${name}`), Buffer.from(data, 'base64'));
    },
    async close() {
      await Promise.race([send('Browser.close').catch(() => {}), sleep(2000)]);
      server.close();
      server.closeAllConnections();
      if (chrome.exitCode === null) await Promise.race([new Promise((resolve) => chrome.on('exit', resolve)), sleep(3000).then(() => chrome.kill())]);
      await sleep(300);
      try {
        fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
      } catch {
        /* Chrome still has a file open */
      }
    },
  };
  for (const name of Object.keys(bind)) await send('Runtime.addBinding', { name });
  for (const domain of ['Runtime', 'Log', 'Page']) await send(`${domain}.enable`);
  await c.size(width, height, mobile);
  if (setup) await send('Page.addScriptToEvaluateOnNewDocument', { source: setup });
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  await c.until('document.readyState === "complete"');
  return c;
}

let failures = 0;
function ok(name, good, got) {
  if (!good) failures++;
  console.log(`${good ? 'ok    ' : 'FAILED'} ${name}${good ? '' : `: ${JSON.stringify(got)}`}`);
}

// Opens the page, runs a test on it, and ends the program: with 0 when all is good. Each test also fails when the
// console has an error, or when it takes too long. finish: what to do after the test, also when it stopped halfway.
async function test(seconds, options, run, finish = () => {}) {
  setTimeout(() => {
    console.log(`FAILED: longer than ${seconds} seconds`);
    process.exit(1);
  }, seconds * 1000);
  const c = await open(options);
  try {
    await run(c);
    ok('no errors in the console', c.errors.length === 0, c.errors);
  } catch (error) {
    ok('the test', false, [error.message, ...c.errors]);
    await c.shot('failed.png').catch(() => {});
  }
  await finish();
  await c.close();
  console.log(failures ? `${failures} FAILED` : 'All good');
  process.exit(failures ? 1 : 0);
}

module.exports = { SRC, TEMPORARY, RUNNING, sleep, ok, test };
