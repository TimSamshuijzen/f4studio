// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// moves.js - the F4 from above, and what happens there: the plug comes out, a toothpick pushes the button in the hole, the plug
// goes in again, and the toothpick leaves. Millimetres and seconds; see scene.js for the directions.
'use strict';
const SIZE = [1920, 1080];
const CAMERA = { at: [11.5, 8, -1.5], az: -5, el: 60, dist: 430, width: 177, lens: 1.5, focus: [0, 13, 4] };
const HOLE = [-.48, 10.6, 9.63];  // the toothpick stands almost straight up. It goes through the middle between the two keys: the room there is only 1 mm

// A smooth line through [time, value], without waves (PCHIP).
function line(points) {
  const n = points.length, h = [], d = [], m = Array(n).fill(0);
  for (let k = 0; k < n - 1; k++) { h.push(points[k + 1][0] - points[k][0]); d.push((points[k + 1][1] - points[k][1]) / h[k]); }
  for (let k = 1; k < n - 1; k++) if (d[k - 1] * d[k] > 0) { const a = 2 * h[k] + h[k - 1], b = h[k] + 2 * h[k - 1]; m[k] = (a + b) / (a / d[k - 1] + b / d[k]); }
  return (t) => {
    if (t <= points[0][0]) return points[0][1];
    if (t >= points[n - 1][0]) return points[n - 1][1];
    let k = 0; while (t > points[k + 1][0]) k++;
    const s = (t - points[k][0]) / h[k], s2 = s * s, s3 = s2 * s;
    return points[k][1] * (2 * s3 - 3 * s2 + 1) + h[k] * m[k] * (s3 - 2 * s2 + s) + points[k + 1][1] * (3 * s2 - 2 * s3) + h[k] * m[k + 1] * (s3 - s2);
  };
}

// The plug. out: how far it is out of the F4; down: from the hole in the F4 (0) to the table (1)
const plugAt = (out, down) => ({ x: 1.2 * down, y: -4.15 * down, z: -out, turn: 8 * down });
const unplug = { out: line([[0, 0], [.08, .3], [.2, 3.8], [.38, 11.5], [.58, 16.4], [.74, 17.8], [.9, 17.7]]), down: line([[.24, 0], [.42, .3], [.6, .93], [.68, 1], [.9, 1]]) };
const plug = { out: line([[0, 17.7], [.12, 17.9], [.36, 13.4], [.52, 8.4], [.66, 5], [.78, 1.6], [.84, 0], [1, 0]]), down: line([[0, 1], [.1, .97], [.3, .3], [.44, .02], [.5, 0]]) };

// The toothpick. far: from outside the picture (1) to above the hole (0); slide: how far it must still go into the hole
const toothpickAt = (far, slide, spin) => {
  const lean = [.08 + .72 * far, 1, .2 * far], long = Math.hypot(...lean), deep = 3.9;
  return { at: HOLE.map((x, j) => x - lean[j] * deep + lean[j] / long * slide + [122, 16, 30][j] * far), lean, spin };
};
const toothpick = {
  far: line([[-.15, 1.15], [0, 1], [.22, .58], [.46, .19], [.66, .035], [.8, 0]]),
  slide: line([[0, 40], [.5, 34], [.74, 25], [1.02, 6], [1.16, 2.0], [1.26, 1.75], [1.4, .02], [1.44, 0], [1.5, .04]]),
  spin: line([[0, 1.4], [1.1, 0]]),
};
const away = {
  far: line([[0, 0], [.32, .002], [.46, .1], [.7, .56], [.88, 1.1], [1, 1.3]]),
  slide: line([[0, .04], [.1, .9], [.26, 12], [.44, 29], [.7, 40]]),
  spin: line([[.3, 0], [1, .8]]),
};

const seconds = { unplug: .9, toothpick: 1.5, plug: 1, away: .9 };
const place = {
  unplug: (t) => plugAt(unplug.out(t), unplug.down(t)),
  toothpick: (t) => toothpickAt(toothpick.far(t), toothpick.slide(t), toothpick.spin(t)),
  plug: (t) => plugAt(plug.out(t), plug.down(t)),
  away: (t) => toothpickAt(away.far(t), away.slide(t), away.spin(t)),
};
const heard = { unplug: { pull: .14, table: .64 }, toothpick: { plate: 1.14, click: 1.38 }, plug: { table: .06, click: .83 }, away: { click: .09 } };  // for the sound: seconds after the start of the move

// Where a place is in the picture, in pixels.
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); }, sub = (a, b) => a.map((x, j) => x - b[j]), dot = (a, b) => a.reduce((s, x, j) => s + x * b[j], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function pixel(q) {
  const { at, az, el, dist, width } = CAMERA, A = az * Math.PI / 180, E = el * Math.PI / 180;
  const eye = [at[0] + dist * Math.sin(A) * Math.cos(E), at[1] + dist * Math.sin(E), at[2] + dist * Math.cos(A) * Math.cos(E)];
  const ahead = norm(sub(at, eye)), right = norm(cross(ahead, [0, 1, 0])), up = cross(right, ahead), v = sub(q, eye), far = dot(v, ahead), scale = SIZE[0] / width * dist / far;
  return [SIZE[0] / 2 + dot(v, right) * scale, SIZE[1] / 2 - dot(v, up) * scale];
}
// The part of the picture around these places, and around their shadows on the table: on the other side of the window and of the lamp.
function around(places, edge, inside, shadows = true) {
  const all = [...places];
  if (shadows) for (const q of places) for (const l of [[-560, 520, -330], [420, 430, 190]]) { const k = Math.min(q[1], 30) / l[1]; all.push([q[0] - l[0] * k, 0, q[2] - l[2] * k]); }
  const p = all.map(pixel), [X, Y, W, H] = inside, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const x0 = clamp(Math.floor(Math.min(...p.map((v) => v[0]))) - edge, X, X + W - 64), y0 = clamp(Math.floor(Math.min(...p.map((v) => v[1]))) - edge, Y, Y + H - 64);
  const x1 = clamp(Math.ceil(Math.max(...p.map((v) => v[0]))) + edge, x0 + 64, X + W), y1 = clamp(Math.ceil(Math.max(...p.map((v) => v[1]))) + edge, y0 + 64, Y + H);
  return [x0, y0, x1 - x0, y1 - y0];
}
const ends = ({ at, lean }) => { const l = Math.hypot(...lean); return [at, at.map((x, j) => x + lean[j] / l * 63)]; };

if (typeof module === 'object') module.exports = { SIZE, CAMERA, seconds, place, heard, pixel, around, ends };
