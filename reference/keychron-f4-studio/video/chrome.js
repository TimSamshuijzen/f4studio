// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// chrome.js - for the video: a small web server, and a headless Chrome of its own. Chrome is somewhere else than below? Set CHROME.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs'), http = require('http'), path = require('path');
const CHROME = process.env.CHROME ?? { win32: 'C:/Program Files/Google/Chrome/Application/chrome.exe', darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }[process.platform] ?? 'google-chrome';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.gz': 'application/gzip', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function serve(root, extra = {}) {
  const server = http.createServer((q, a) => {
    const name = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html');
    if (q.method === 'POST' && extra.post) {
      const parts = []; q.on('data', (d) => parts.push(d)); q.on('end', () => { extra.post(name, Buffer.concat(parts)); a.end('ok'); });
      return;
    }
    const file = extra.files?.[name] ?? root + name;
    if (name === '/favicon.ico') { a.statusCode = 204; return a.end(); }
    if (name.includes('..') || !fs.existsSync(file)) { a.statusCode = 404; return a.end('no'); }
    a.setHeader('content-type', TYPES[path.extname(file)] ?? 'application/octet-stream');
    a.setHeader('content-length', fs.statSync(file).size);
    fs.createReadStream(file).pipe(a);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return server;
}

async function chrome({ args = [], bind = {}, log = true } = {}) {
  const profile = fs.mkdtempSync(path.join(process.cwd(), 'profile-'));
  const p = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`, ...args, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  process.on('exit', () => p.kill());
  const port = await new Promise((r) => { let t = ''; p.stderr.on('data', (d) => { t += d; const m = /127\.0\.0\.1:(\d+)/.exec(t); if (m) r(m[1]); }); });
  let tab;
  while (!tab) tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(({ type }) => type === 'page');
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  const waiting = new Map(); let n = 0; const errors = [];
  const send = (method, params = {}) => new Promise((res, rej) => {
    waiting.set(++n, ({ error, result }) => (error ? rej(new Error(`${method}: ${error.message}`)) : res(result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  ws.onmessage = ({ data }) => {
    const { id, method, params, ...answer } = JSON.parse(data);
    if (id) { waiting.get(id)(answer); waiting.delete(id); }
    else if (method === 'Runtime.bindingCalled') bind[params.name](params.payload);
    else if (method === 'Runtime.exceptionThrown') { errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text); if (log) console.log('PAGE ERROR', errors.at(-1)); }
    else if (method === 'Runtime.consoleAPICalled' && log) console.log('page:', ...params.args.map((x) => x.value ?? x.description));
    else if (method === 'Log.entryAdded' && params.entry.level === 'error' && log) console.log('PAGE LOG', params.entry.text);
  };
  for (const name of Object.keys(bind)) await send('Runtime.addBinding', { name });
  for (const d of ['Runtime', 'Log', 'Page']) await send(`${d}.enable`);
  const c = {
    send, sleep, errors, profile,
    async eval(expression) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    async until(expression, ms = 30000) { const s = Date.now(); while (!(await c.eval(expression))) { if (Date.now() - s > ms) throw new Error('waited too long: ' + expression); await sleep(30); } },
    async close() {
      await Promise.race([send('Browser.close').catch(() => {}), sleep(2000)]);
      if (p.exitCode === null) await Promise.race([new Promise((r) => p.on('exit', r)), sleep(3000).then(() => p.kill())]);
      await sleep(300);
      try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch {}
    },
  };
  return c;
}
module.exports = { serve, chrome, sleep };
