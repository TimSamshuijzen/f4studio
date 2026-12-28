// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// usb.js - a strict bootloader (DfuSe), as the one in the AT32F405. firmware.js runs this file in the page, in place of
// navigator.usb. It writes down everything that the real one would refuse, in usb.bad.
{
  const S = 2048,
    SIZE = 262144;
  const listeners = {};
  const gone = () => new DOMException('The device was disconnected.', 'NotFoundError');
  const usb = (window.usb = { bad: [], erases: 0, writes: 0, reads: 0, asked: 0, choose: true, left: 0, flash: null, fault: {}, device: null });
  const bad = (text) => {
    usb.bad.push(text);
  };
  usb.plug = ({ state = 2, name = '@Internal Flash   /0x08000000/128*002Kg' } = {}) => {
    let error = state === 10 ? 10 : 0,
      pointer = 0,
      job = null,
      until = 0,
      plugged = true,
      claimed = false,
      alternate = -1;
    const fail = (code) => {
      state = 10;
      error = code;
      job = null;
    };
    const check = (s) => {
      if (!plugged) throw gone();
      if (!d.opened || !claimed) bad('not open');
      if (alternate !== 0) bad('alternate ' + alternate);
      if (s.requestType !== 'class' || s.recipient !== 'interface' || s.index !== 0) bad('request ' + JSON.stringify(s));
    };
    const d = {
      vendorId: 0x2e3c,
      productId: 0xdf11,
      productName: 'DFU in FS Mode',
      opened: false,
      configuration: {
        interfaces: [
          {
            interfaceNumber: 0,
            alternates: [
              { alternateSetting: 0, interfaceName: name },
              { alternateSetting: 1, interfaceName: '@Option byte   /0x1FFFF800/01*512g' },
            ],
          },
        ],
      },
      async open() {
        if (!plugged) throw gone();
        if (usb.fault.open) throw new DOMException('Access denied.', 'SecurityError');
        this.opened = true;
      },
      async close() {
        this.opened = false;
        claimed = false;
      },
      async selectConfiguration() {
        bad('configuration');
      },
      async claimInterface(n) {
        if (n) bad('interface');
        claimed = true;
      },
      async selectAlternateInterface(i, a) {
        if (i || a) bad('alternate');
        alternate = a;
      },
      async controlTransferOut(s, data) {
        check(s);
        data = Uint8Array.from(data);
        await 0;
        if (s.request === 1) {
          if (state !== 2 && state !== 5) {
            bad('download in state ' + state);
            fail(15);
            return { status: 'stall' };
          }
          if (s.value === 0) {
            const at = data[1] + data[2] * 256 + data[3] * 65536 + data[4] * 16777216 - 0x08000000;
            if (data.length !== 5 || ![0x21, 0x41].includes(data[0])) {
              bad('command ' + [...data]);
              return { status: 'stall' };
            }
            if (at < 0 || at >= SIZE || at % S) {
              bad('address ' + at);
              fail(8);
              return { status: 'ok' };
            }
            job =
              data[0] === 0x21
                ? {
                    time: 0,
                    run: () => {
                      pointer = at;
                    },
                  }
                : {
                    time: 12,
                    run: () => {
                      usb.erases++;
                      usb.flash.fill(255, at, at + S);
                    },
                  };
          } else if (s.value >= 2) {
            const at = pointer + (s.value - 2) * S;
            if (!data.length) job = { leave: true };
            else {
              if (data.length > S || at + data.length > SIZE) bad('too long');
              if (usb.flash.subarray(at, at + data.length).some((x) => x !== 255)) bad('not erased ' + at);
              job = {
                time: 5,
                run: () => {
                  usb.writes++;
                  data.forEach((x, i) => {
                    usb.flash[at + i] &= x;
                  });
                  if (usb.fault.wrong === usb.writes) usb.flash[at + 7] ^= 1;
                },
              };
            }
          } else {
            bad('block ' + s.value);
            return { status: 'stall' };
          }
          state = 3;
          if (usb.fault.unplug && usb.fault.unplug === usb.writes) usb.unplug();
          return { status: 'ok' };
        }
        if (s.request === 4) {
          if (state !== 10) bad('clear in state ' + state);
          state = 2;
          error = 0;
          return { status: 'ok' };
        }
        if (s.request === 6) {
          if (![2, 5, 9].includes(state)) bad('abort in state ' + state);
          state = 2;
          return { status: 'ok' };
        }
        bad('request ' + s.request);
        return { status: 'stall' };
      },
      async controlTransferIn(s, length) {
        check(s);
        await 0;
        const give = (bytes) => ({ status: 'ok', data: new DataView(Uint8Array.from(bytes).buffer) });
        if (s.request === 3) {
          if (length !== 6 || s.value) bad('status');
          let time = 0;
          if (state === 3) {
            if (job.leave) {
              state = 7;
              usb.left++;
              setTimeout(usb.unplug, 5);
            } else {
              state = 4;
              time = job.time;
              until = performance.now() + time;
            }
          } else if (state === 4) {
            if (performance.now() < until - 2) {
              bad('asked too early');
              time = 5;
            } else {
              job.run();
              job = null;
              state = 5;
            }
          }
          return give([error, time & 255, time >> 8, 0, state, 0]);
        }
        if (s.request === 2) {
          if (state !== 2 && state !== 9) {
            bad('upload in state ' + state);
            fail(15);
            return { status: 'stall' };
          }
          if (s.value < 2 || length !== S) bad('upload ' + s.value + ' ' + length);
          state = 9;
          usb.reads++;
          if (usb.fault.unplugReading === usb.reads) {
            usb.unplug();
            throw gone();
          }
          const at = pointer + (s.value - 2) * S;
          return give(usb.flash.subarray(at, at + length));
        }
        bad('request in ' + s.request);
        return { status: 'stall' };
      },
    };
    usb.unplug = () => {
      if (!plugged) return;
      plugged = false;
      d.opened = false;
      listeners.disconnect?.({ device: d });
    };
    usb.device = d;
  };
  Object.defineProperty(navigator, 'usb', {
    value: {
      addEventListener: (n, f) => {
        listeners[n] = f;
      },
      async requestDevice(o) {
        usb.asked++;
        usb.filter = JSON.stringify(o);
        if (!usb.choose) throw new DOMException('No device selected.', 'NotFoundError');
        return usb.device;
      },
    },
  });
  const hid = (window.hidmock = {
    asked: 0,
    device: {
      vendorId: 0x3434,
      productId: 0x0464,
      productName: 'Keychron F4 HE 8K',
      collections: [{ usagePage: 0xff60, usage: 0x61 }],
      async open() {
        usb.bad.push('hid opened');
      },
    },
  });
  Object.defineProperty(navigator, 'hid', {
    configurable: true, // the video has an F4 of its own
    value: {
      addEventListener() {},
      async getDevices() {
        return [];
      },
      async requestDevice() {
        hid.asked++;
        return [hid.device];
      },
    },
  });
}
