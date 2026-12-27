// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// hid.js - a made-up F4 behind a made-up WebHID. f4.js runs this file in the page, in place of navigator.hid. What the
// page sends goes to toF4(), and the answer comes back with mock.answer().
{
  const listeners = {};
  let device;
  const mock = (window.mock = {
    name: 'Keychron F4 Studio',
    choose: true, // false: the user closes the window of the browser without a choice
    granted: false, // true: the user chose this F4 before
    asked: 0, // how often the page asked for an F4
    drop: 0, // this part of a program gets lost on its way: 1 is the next one
    get device() {
      return device;
    },
    plug() {
      device = {
        vendorId: 0x3434,
        productId: 0x0464,
        productName: mock.name,
        collections: [{ usagePage: 0xff60, usage: 0x61 }],
        opened: false,
        async open() {
          this.opened = true;
        },
        async sendReport(id, data) {
          if (!mock.plugged || this !== device) throw new Error('gone');
          if (id !== 0 || data.length !== 32) throw new Error('wrong report');
          if (data[1] === 3 && mock.drop && !--mock.drop) return;
          toF4([...data].map((byte) => byte.toString(16).padStart(2, '0')).join(''));
        },
      };
      mock.plugged = true;
      listeners.connect?.({ device });
    },
    unplug() {
      mock.plugged = false;
      listeners.disconnect?.({ device });
    },
    answer(hex) {
      device.oninputreport?.({ data: new DataView(Uint8Array.from(hex.match(/../g), (byte) => parseInt(byte, 16)).buffer) });
    },
  });
  mock.plug();
  Object.defineProperty(navigator, 'hid', {
    value: {
      addEventListener(name, listener) {
        listeners[name] = listener;
      },
      async requestDevice(options) {
        mock.asked++;
        mock.filter = JSON.stringify(options);
        if (!mock.choose) return [];
        mock.granted = true;
        return [device];
      },
      async getDevices() {
        return mock.granted && mock.plugged ? [device] : [];
      },
    },
  });
}
