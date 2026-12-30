// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// inpage.js - runs in the page, and in the chat, before their own code: a clock that the film moves, frame by frame, and a made-up F4.
// It has Keychron's firmware at first. With the Studio firmware, it answers behind WebHID as the real one does (the commands of
// loader/f4_loader.c) and runs the program that the page compiled. Its bootloader is the one of the page tests: usb.js.
(() => {
  const real = { now: performance.now.bind(performance), setTimeout: setTimeout.bind(window), Worker, setInterval: setInterval.bind(window) };
  // ---- The clock. `clock` is also the start of each worker ----
  const clock = function (scope, now0) {
    let now = now0, id = 1; const list = new Map();
    const add = (work, ms, args, every) => { list.set(id, { at: now + Math.max(0, +ms || 0), work, args, every: every ? Math.max(1, +ms || 1) : 0, id }); return id++; };
    scope.setTimeout = (work, ms, ...args) => add(work, ms, args, false);
    scope.setInterval = (work, ms, ...args) => add(work, ms, args, true);
    scope.clearTimeout = scope.clearInterval = (n) => { list.delete(n); };
    scope.performance.now = () => now;
    return {
      get now() { return now; },
      next(until) { let best; for (const t of list.values()) if (t.at <= until && (!best || t.at < best.at || (t.at === best.at && t.id < best.id))) best = t; return best; },
      fire(t) { now = Math.max(now, t.at); if (t.every) t.at += t.every; else list.delete(t.id); t.work(...t.args); },
      to(t) { now = t; },
      set(t) { for (const x of list.values()) x.at = Math.round(x.at + t - now); now = t; },
    };
  };
  const main = clock(window, real.now());
  const film = window.film = { held: false, workers: new Set(), waiting: [], delay: { sim: 380, f4: 620 }, dirty: true, clock: main };
  const settle = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
  real.setInterval(() => { if (film.held) return; const t = real.now(); let n; while ((n = main.next(t))) main.fire(n); main.to(t); }, 4);

  const PREFIX = `{ const real = { now: performance.now.bind(performance), setInterval: setInterval.bind(self) }; const c = (${clock})(self, 0); let held = false, start = real.now();
    let s = 20261228; crypto.getRandomValues = (a) => { for (let i = 0; i < a.length; i++) { s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0; a[i] = s; } return a; };
    const to = (t) => { let n; while ((n = c.next(t))) c.fire(n); c.to(t); };
    real.setInterval(() => { if (!held) to(real.now() - start); }, 4);
    addEventListener('message', (e) => { const f = e.data?.film; if (!f) return; e.stopImmediatePropagation(); if (f.hold) { if (!held) { held = true; } } if (f.ms) to(c.now + f.ms); postMessage({ film: 'ack' }); }); }\n`;
  window.Worker = class {
    constructor(url) {
      this.w = new real.Worker(URL.createObjectURL(new Blob([PREFIX + `importScripts(${JSON.stringify(url)});`], { type: 'text/javascript' })));
      this.w.onmessage = (e) => { if (e.data?.film) return this.ack?.(); this.take(e); };
      this.w.onerror = (e) => this.onerror?.(e);
      film.workers.add(this);
      if (film.held) this.w.postMessage({ film: { hold: true } }), this.acks = 1;
    }
    // An answer of the compiler arrives when its time has come. There are two kinds: a program for the simulator, and one for the F4.
    take(e) {
      const { id, forF4 = false, made } = e.data ?? {};
      if (id && !forF4 && made) film.made = made.slice();
      const job = this.jobs?.find((one) => !one.answer && one.forF4 === forF4);
      if (job && film.held && (id || forF4)) { job.answer = e; job.arrived?.(); } else this.onmessage?.(e);
    }
    postMessage(data) {
      const forF4 = Boolean(data?.forF4);
      if (film.held && (data?.id || forF4)) this.jobs = [...this.jobs ?? [], { forF4, due: main.now + (forF4 ? film.delay.f4 : film.delay.sim) }].sort((a, b) => a.due - b.due);
      this.w.postMessage(data);
    }
    terminate() { film.workers.delete(this); this.w.terminate(); this.ack?.(); }
    async jobsUntil(t) { while (this.jobs?.[0] && this.jobs[0].due <= t) { const job = this.jobs[0]; if (!job.answer) await new Promise((r) => { job.arrived = r; }); this.jobs.shift(); this.onmessage?.(job.answer); await settle(); } }
    step(ms) { return new Promise((r) => { let left = 1 + (this.acks ?? 0); this.acks = 0; this.ack = () => { if (!--left) { this.ack = null; r(); } }; this.w.postMessage({ film: { hold: true, ms } }); }); }
  };

  film.hold = () => { film.held = true; main.set(1e6); };  // always the same time, so that each film is exactly the same
  const seen = new WeakMap();
  film.animate = (ms) => {  // CSS transitions and animations follow the same clock
    let busy = false;
    for (const a of document.getAnimations()) {
      busy = true;
      if (!seen.has(a)) { seen.set(a, 0); a.pause(); a.currentTime = 0; continue; }
      const t = seen.get(a) + ms, end = a.effect.getComputedTiming().endTime; seen.set(a, t);
      if (t >= end) a.finish(); else a.currentTime = t;
    }
    if (busy) film.dirty = true;
  };
  film.step = async (ms) => {
    const until = main.now + ms; let n;
    for (const w of film.workers) await w.jobsUntil(until);
    while ((n = main.next(until))) { main.fire(n); if (film.quick !== n.work) await settle(); }
    main.to(until); await settle();
    await Promise.all([...film.workers].map((w) => w.jobs === undefined && !w.compiler ? w.step(ms) : null));
    await settle();
    film.animate(ms); film.caret?.();
  };
  addEventListener('DOMContentLoaded', () => {
    new MutationObserver(() => { film.dirty = true; }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    for (const name of ['input', 'focus', 'blur', 'scroll', 'selectionchange', 'close', 'toggle']) document.addEventListener(name, () => { film.dirty = true; }, true);
  });

  // ---- The clipboard: only in this page. carry() of film.js takes it to the other window ----
  film.clip = '';
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { film.clip = t; }, readText: async () => film.clip } });

  // ---- The F4: the commands of f4_loader.c, and the program as the simulator runs it ----
  const f4 = window.f4real = { lights: [0, 1, 2, 3].map(() => [0, 0]), travel: [0, 0, 0, 0], state: 0, power: true, saved: [], random: [], log: [], press: [[], [], [], []] };
  const memory = new Uint8Array(56 * 1024); let program = null, text = [], seed = 77;
  // Without a program, both firmwares show the same: all lights go through the colours, the right ones a little later (CYCLE_LEFT_RIGHT of QMK)
  const rainbow = (right) => { const h = (((main.now - f4.since) / 5600 - right * .047 + 9.62) % 1) * 6, c = [5, 3, 1].map((n) => Math.round(255 * Math.min(1, Math.max(0, Math.abs((h + n) % 6 - 3) - 1)))); return [c[0] << 16 | c[1] << 8 | c[2], 215]; };
  f4.shown = () => (!f4.power ? f4.lights.map(() => [0, 0]) : program ? f4.lights : [0, 1, 0, 1].map(rainbow));
  const crc32 = (bytes) => { let crc = -1; for (const b of bytes) { crc ^= b; for (let i = 0; i < 8; i++) crc = crc >>> 1 ^ (crc & 1 ? 0xEDB88320 : 0); } return ~crc >>> 0; };
  const halt = () => { f4.state = 0; program = null; f4.lights = f4.lights.map(() => [0, 0]); };
  const begin = () => {
    const read = (at, n) => new Uint8Array(program.memory.buffer, at, n).slice();
    program = new WebAssembly.Instance(new WebAssembly.Module(film.made), { f4: {
      keys: (m, at) => f4.log.push(['keys', m, ...read(at, 6)]), media: () => {}, mouse: () => {}, midi: () => {},
      light: (k, c, l) => { f4.lights[k] = [c, l]; }, text: (at, n) => text.push(...read(at, n), 10),
      random: () => (f4.random.length ? f4.random.shift() : (seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 0x9e3779b9 | 0)), save: (s, v) => { f4.saved[s] = v; }, load: (s) => f4.saved[s] ?? 0,
    } }).exports;
    text = []; f4.state = 1; program.start();
  };
  // a finger: down in 75 ms, up in 110 ms. press[key]: [when, how deep, how long]
  const work = () => { const t = main.now; for (let k = 0; k < 4; k++) { let mm = 0; for (const [at, deep, hold] of f4.press[k]) { const s = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); }; mm = Math.max(mm, deep * s((t - at) / 75) * (1 - s((t - at - 75 - hold) / 110))); } f4.travel[k] = mm < .02 ? 0 : mm; } program?.ms(...f4.travel); };
  film.quick = work; setInterval(work, 1);
  const device = {
    vendorId: 0x3434, productId: 0x0464, productName: 'Keychron F4 Studio', collections: [{ usagePage: 0xff60, usage: 0x61 }],
    async open() {},
    async sendReport(id, d) {
      const a = d.slice(), v = new DataView(a.buffer); let wait = 1;
      switch (d[1]) {
        case 1: a[2] = 1; a[3] = f4.state; a[4] = 0; a[5] = text.length > 0; a[6] = 0; a[7] = 1; break;
        case 2: halt(); break;
        case 3: memory.set(d.subarray(4), (d[2] | d[3] << 8) * 28); return;
        case 4: { const size = v.getUint32(4, true), good = size % 4 === 0 && new DataView(memory.buffer).getUint32(0, true) === 0x31503446 && crc32(memory.subarray(0, size)) === v.getUint32(8, true); a[2] = good ? 0 : 1; wait = 230; f4.size = size; f4.good = good; if (good) setTimeout(begin, wait - 5); break; }
        case 5: halt(); break;
        case 7: { const part = text.splice(0, 29); a[2] = part.length; a.set(part, 3); break; }
      }
      setTimeout(() => device.oninputreport?.({ data: new DataView(a.buffer) }), wait);
    },
  };
  const before = { ...device, productName: 'Keychron F4 HE 8K' }, tell = {};
  Object.assign(f4, { since: 0, device: before });
  Object.defineProperty(navigator, 'hid', { value: { addEventListener(name, work) { tell[name] = work; }, getDevices: async () => [before] } });
  f4.unplug = () => { f4.power = false; tell.disconnect({ device: f4.device }); };
  // Plugged in while the button is down: its bootloader starts. The transfers take some time, so that the page shows how far it is.
  f4.plug = () => {
    usb.flash = new Uint8Array(262144).fill(255);
    for (let at = 0; at < 110000; at++) usb.flash[at] = at * 7 ^ at >> 8;
    usb.flash.set([0x12, 1, 0, 2, 0, 0, 0, 64, 0x34, 0x34, 0x64, 0x04], 0x17d58);
    new Uint16Array(usb.flash.buffer, 0x17d1a, 18).set([...'Keychron F4 HE 8K\0'].map((c) => c.charCodeAt()));
    usb.plug();
    for (const name of ['controlTransferIn', 'controlTransferOut']) { const real = usb.device[name]; usb.device[name] = async (...a) => { await new Promise((r) => setTimeout(r, a[0].request < 3 ? 6 : 0)); return real.apply(usb.device, a); }; }
    // when the page is done, the bootloader starts the firmware
    const { unplug } = usb; usb.unplug = () => { unplug(); Object.assign(f4, { power: true, since: main.now, device }); };
  };
})();
