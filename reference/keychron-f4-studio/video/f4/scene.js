// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
'use strict';
// The F4 on a desk, as triangles. Millimetres: x to the right, y up, z to the front. The middle of the F4 is at x = z = 0.
// The sizes of the case, the opening and the keycaps are the ones of the drawing in F4 Studio.

const MAT = { TABLE: 0, CASE: 1, CAP: 2, STEM: 3, PLATE: 4, HOUSING: 5, CABLE: 6, RUBBER: 7, PLUG: 8, BOARD: 9, BOARDCAP: 10, WALL: 11, MUG: 12, COFFEE: 13, BEZEL: 14, METAL: 15, HOLE: 16, USB: 17, WOOD: 18, GOLD: 19 };

class Mesh {
  constructor() { this.p = []; this.n = []; this.uv = []; this.m = []; this.i = []; }
  // rows of points: a surface. Each row has the same number of points; wrap: the row is a closed loop.
  surface(rows, mat, { wrap = false, uv = null, flip = false } = {}) {
    const base = this.p.length / 3, h = rows.length, w = rows[0].length, nrm = new Float64Array(h * w * 3), cols = wrap ? w : w - 1;
    const quads = [];
    for (let r = 0; r < h - 1; r++) for (let c = 0; c < cols; c++) quads.push([r * w + c, r * w + (c + 1) % w, (r + 1) * w + (c + 1) % w, (r + 1) * w + c]);
    const at = (k) => rows[(k / w) | 0][k % w];
    const tris = [];
    for (const [a, b, c, d] of quads) for (const t of [[a, b, c], [a, c, d]]) {
      const [P, Q, R] = (flip ? [t[0], t[2], t[1]] : t).map(at), e = [0, 1, 2].map((k) => Q[k] - P[k]), f = [0, 1, 2].map((k) => R[k] - P[k]);
      const x = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      if (Math.hypot(...x) < 1e-9) continue;
      tris.push(flip ? [t[0], t[2], t[1]] : t);
      for (const k of t) for (let j = 0; j < 3; j++) nrm[k * 3 + j] += x[j];  // by area: a large flat part wins from a small rounding
    }
    for (let k = 0; k < h * w; k++) {
      const q = at(k), l = Math.hypot(nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]) || 1;
      this.p.push(...q); this.n.push(nrm[k * 3] / l, nrm[k * 3 + 1] / l, nrm[k * 3 + 2] / l);
      this.uv.push(...(uv ? uv(q, (k / w) | 0, k % w) : [0, 0]));
    }
    for (const t of tris) { this.i.push(...t.map((k) => k + base)); this.m.push(mat); }
    return this;
  }
  quad(a, b, c, d, mat, uv) { const u = [[0, 0], [1, 0], [0, 1], [1, 1]]; return this.surface([[a, b], [d, c]], mat, { uv: uv ?? ((q, r, k) => u[r * 2 + k]) }); }
  add(other, move = (q) => q) {
    const base = this.p.length / 3;
    for (let k = 0; k < other.p.length; k += 3) this.p.push(...move([other.p[k], other.p[k + 1], other.p[k + 2]]));
    this.n.push(...other.n); this.uv.push(...other.uv); this.m.push(...other.m);
    for (const k of other.i) this.i.push(k + base);
    return this;
  }
}

// A rectangle with round corners, as a loop of points. The same counts give points that belong together.
function loop(hx, hz, r, y, { corner = 10, side = 10, cx = 0, cz = 0, lift = () => 0 } = {}) {
  const out = [], C = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  r = Math.min(r, hx, hz);
  for (let q = 0; q < 4; q++) {
    const [sx, sz] = C[q], start = q * Math.PI / 2;
    for (let k = 0; k <= corner; k++) {
      const a = start + k / corner * Math.PI / 2;
      out.push([sx * (hx - r) + r * Math.cos(a), sz * (hz - r) + r * Math.sin(a)]);
    }
    const [nx, nz] = C[(q + 1) % 4], b = start + Math.PI / 2, from = [sx * (hx - r) + r * Math.cos(b), sz * (hz - r) + r * Math.sin(b)], to = [nx * (hx - r) + r * Math.cos(b), nz * (hz - r) + r * Math.sin(b)];
    for (let k = 1; k < side; k++) out.push([from[0] + (to[0] - from[0]) * k / side, from[1] + (to[1] - from[1]) * k / side]);
  }
  return out.map(([x, z]) => [x + cx, y + lift(x, z), z + cz]);
}

const H = { CASE: 18.2, PLATE: 10.6, CAP: 16.7, HOUSE: 16.4 };
const KEY_AT = [[-9.695, -9.82], [9.705, -9.82], [-9.695, 9.88], [9.705, 9.88]];

// One keycap, with its lower edge at y = 0 and its middle at x = z = 0.
function keycap({ corner = 9, side = 14, wall = 12, tops = 15, mat = MAT.CAP, dish = 0.75, stem = true } = {}) {
  const mesh = new Mesh(), rows = [], h = 9.3, R = 0.75;
  const B = { x: 9.175, z: 9.25, r: 0.75 }, T = { x: 6.45, z: 7.45, r: 1.7 }, back = -0.95;
  const scoop = (x, w) => -dish * w * Math.max(0, 1 - (x / 6.3) ** 2) + 0.16 * w;
  const tilt = (z) => -0.045 * z;
  const lay = (hx, hz, r, y, cz, w) => rows.push(loop(hx, hz, r, y, { corner, side, cz, lift: (x, z) => scoop(x, w) + tilt(z) * w }));
  // a small round lower edge, seen in the gaps between the keys
  for (const [i, y] of [[1.1, 0.0], [0.28, 0.0], [0.1, 0.08], [0, 0.3]]) lay(B.x - i, B.z - i, Math.max(.2, B.r - i * .6), y, 0, 0);
  for (let k = 1; k <= wall; k++) {
    const v = k / wall, bulge = v + 0.05 * Math.sin(Math.PI * v), y = 0.3 + (h - R - 0.3) * v;
    lay(B.x + (T.x - B.x) * v + .05 * (bulge - v), B.z + (T.z - B.z) * v, B.r + (T.r - B.r) * v * v, y, back * v, v ** 6);
  }
  for (let k = 1; k <= 7; k++) { const a = k / 7 * Math.PI / 2 * .97; lay(T.x - R * (1 - Math.cos(a)), T.z - R * (1 - Math.cos(a)), T.r - R * .7 * (1 - Math.cos(a)), h - R + R * Math.sin(a), back, 1); }
  const tx = T.x - R * .953, tz = T.z - R * .953;
  for (let k = 1; k <= tops; k++) { const s = Math.max(1 - (k / tops) ** .9, 1e-4); lay(tx * s, tz * s, (T.r - .5) * s, h, back, 1); }
  mesh.surface(rows, mat, { wrap: true, flip: true, uv: ([x, , z]) => [x / 8 + .5, (z - back) / 8 + .5] });
  if (stem) {
    const ring = (r, y) => Array.from({ length: 20 }, (_, k) => [r * Math.cos(k / 10 * Math.PI), y, r * Math.sin(k / 10 * Math.PI)]);
    mesh.surface([ring(2.75, 8.2), ring(2.75, -.6)], MAT.STEM, { wrap: true });
  }
  return mesh;
}

function spline(points, step) {  // Catmull-Rom, with points at equal distances
  const at = (t) => {
    const k = Math.min(Math.floor(t), points.length - 2), f = t - k, P = (i) => points[Math.max(0, Math.min(points.length - 1, i))], [a, b, c, d] = [P(k - 1), P(k), P(k + 1), P(k + 2)];
    return [0, 1, 2].map((j) => .5 * (2 * b[j] + (c[j] - a[j]) * f + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * f * f + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * f * f * f));
  };
  const fine = Array.from({ length: 4001 }, (_, k) => at(k / 4000 * (points.length - 1))), out = [fine[0]];
  let gone = 0;
  for (let k = 1; k < fine.length; k++) {
    const a = fine[k - 1], b = fine[k], d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    for (gone += d; gone >= step; gone -= step) { const f = (gone - step) / d; out.push([0, 1, 2].map((j) => b[j] + (a[j] - b[j]) * f)); }
  }
  return out;
}

function tube(points, around, radius) {  // radius(angle 0..1, along in steps)
  const rows = [], norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let N = [0, 1, 0];
  points.forEach((q, k) => {
    const T = norm([0, 1, 2].map((j) => points[Math.min(k + 1, points.length - 1)][j] - points[Math.max(k - 1, 0)][j]));
    const B = norm(cross(T, N)); N = cross(B, T);
    rows.push(Array.from({ length: around }, (_, c) => { const a = c / around * 2 * Math.PI, r = radius(c / around, k); return q.map((x, j) => x + r * (Math.cos(a) * N[j] + Math.sin(a) * B[j])); }));
  });
  return rows;
}

// ---- The plug and the cable, and the wooden toothpick: these can move ----
// at: how far the plug is from its place in the F4 (x, y, z), and how much it is turned (in degrees). The threads of the cable
// stay in their place on the cable.
const REST = { x: 0, y: 0, z: 0, turn: 0 };
function buildCable({ x: dx, y: dy, z: dz, turn } = REST) {
  const S = new Mesh(), y = 7.4, c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180);
  const move = ([a, b, d]) => [a * c + (d + 30) * s + dx, b + dy, -a * s + (d + 30) * c - 30 + dz];
  const ends = (z, hx, hy, r) => loop(hx, hy, r, 0, { corner: 8, side: 4 }).map(([a, , b]) => [a, y + b, z]);
  // uv: a place on the surface in millimetres, that moves with the plug and the cable
  const part = (list, mat) => { const rows = list.map((one) => ends(...one)); S.surface(rows.map((row) => row.map(move)), mat, { wrap: true, flip: true, uv: (_, r, k) => [rows[r][k][0] + 1.7 * rows[r][k][1], rows[r][k][2]] }); };
  const list = [[-22.2, 4.3, 1.45, 1.4], [-23.1, 4.3, 1.45, 1.4], [-23.1, 5.1, 2.7, 1.6], [-23.3, 5.5, 3.05, 2]];
  for (const [z, k] of [[-24, 1], [-30, 1], [-30.7, .95], [-31.2, .84]]) list.push([z, 5.65 * k, 3.2 * k, 2.3 * k]);
  for (const [z, r] of [[-31.4, 2.75], [-32.2, 2.7], [-32.35, 2.4], [-32.75, 2.4], [-32.9, 2.6], [-33.7, 2.5], [-33.85, 2.25], [-34.25, 2.25], [-34.4, 2.4], [-35.2, 2.3], [-35.4, 1.7]]) list.push([z, r, r, r]);
  part(list, MAT.PLUG);
  // the metal end, open at the front, with its tongue
  const shell = [[-23.2, 4.17, 1.28, 1.27], [-16.75, 4.17, 1.28, 1.27], [-16.55, 4.12, 1.23, 1.22], [-16.5, 4.02, 1.13, 1.12], [-16.55, 3.92, 1.03, 1.02], [-16.8, 3.87, .98, .97], [-22.4, 3.87, .98, .97]];
  part(shell, MAT.USB);
  part([[-22.4, 3.87, .98, .97], [-22.4, .01, .01, .01]], MAT.BEZEL);
  for (const side of [1, -1]) S.surface([[-22.4, 3.2, .16, .1], [-17.6, 3.2, .16, .1], [-17.5, 3.1, .05, .05]].map(([z, hx, hy, r]) => loop(hx, hy, r, 0, { corner: 2, side: 2 }).map(([a, , b]) => move([a, y + side * .78 + b, z]))), MAT.GOLD, { wrap: true, flip: true });
  // near the plug, the cable moves with it; further away, it stays
  const step = .11, around = 88, soft = (v) => { v = Math.min(1, Math.max(0, v)); return v * v * v * (v * (6 * v - 15) + 10); };
  const rest = spline([[0, y, -35], [0, 7.1, -42], [1.5, 4.6, -54], [7, 2.1, -68], [22, 1.95, -84], [48, 1.95, -97], [86, 1.95, -118], [120, 1.95, -160], [150, 1.95, -230], [190, 1.95, -330]], step);
  const moved = rest.map((q, k) => { const w = soft((k * step - 6) / 150), m = move(q); return [0, 1, 2].map((j) => (j === 1 && k ? Math.max(1.95, m[1] + (q[1] - m[1]) * w) : m[j] + (q[j] - m[j]) * w)); });
  const path = spline(moved, step), cut = Math.round(125 / step);
  const weave = (u, k) => {  // two families of threads, over and under each other
    const p = u * 12, q = k * step / 1.02, a = p + q, b = p - q, ia = Math.floor(a), ib = Math.floor(b), fa = a - ia, fb = b - ib;
    const over = ((ia + ib) % 2 + 2) % 2, across = over ? fa : fb, along = over ? fb : fa;
    const bulge = Math.sqrt(Math.max(0, 1 - (2 * across - 1) ** 2)), thread = .85 + .15 * Math.abs(Math.sin(across * Math.PI * 4));
    return 1.72 + .17 * bulge * thread * (.72 + .28 * Math.sin(Math.PI * along));
  };
  S.surface(tube(path.slice(0, cut), around, weave), MAT.CABLE, { wrap: true, uv: (_, r, k) => [k / around * 11.3, r * step] });
  S.surface(tube(path.slice(cut - 2).filter((_, k) => k % 12 === 0), 20, () => 1.84), MAT.CABLE, { wrap: true });
  return S;
}

// 63 mm of birch, with a point at both ends. It is thin, because the room between two keys is only 1 mm. One point is at 0, and it stands on it.
function buildToothpick() {
  const S = new Mesh(), long = 63, rows = [], R = .82;
  const at = (y) => .17 + (R - .17) * (1 - (1 - Math.min(1, y / 24, (long - y) / 11)) ** 1.15);
  const ring = (y, r) => Array.from({ length: 28 }, (_, k) => { const a = k / 14 * Math.PI, q = r * (1 + .018 * Math.sin(3 * a + y * .11) + .012 * Math.sin(7 * a + 1)); return [q * Math.cos(a) + .05 * Math.sin(y * .07), y, q * Math.sin(a) + .04 * Math.sin(y * .05 + 1)]; });
  rows.push(ring(0, .01), ring(.02, .10), ring(.09, .155));
  for (let y = .2; y < long - .19; y += .4) rows.push(ring(y, at(y)));
  rows.push(ring(long - .09, .155), ring(long - .02, .10), ring(long, .01));
  return S.surface(rows, MAT.WOOD, { wrap: true, flip: true });
}

function buildScene() {
  const S = new Mesh();
  // ---- The case: one surface, from below, over the round edge, to the plate inside ----
  const o = 22.47, rows = [], opts = { corner: 14, side: 10 };
  const lay = (hx, hz, r, y, cz = 0) => rows.push(loop(hx, hz, r, y, { ...opts, cz }));
  lay(o - 6, o - 6, 1, 1.7); lay(o - 1.6, o - 1.6, 3.2, 1.7);
  for (let k = 0; k <= 5; k++) { const a = k / 5 * Math.PI / 2; lay(o - .75 * (1 - Math.sin(a)) - .15, o - .75 * (1 - Math.sin(a)) - .15, 4.35 - .6 * (1 - Math.sin(a)), 1.7 + .75 * (1 - Math.cos(a))); }
  lay(o, o, 4.5, 4.2); lay(o, o, 4.5, 10); lay(o, o, 4.5, H.CASE - .8);
  for (let k = 1; k <= 7; k++) { const a = k / 7 * Math.PI / 2, i = .75 * (1 - Math.cos(a)); lay(o - i, o - i, 4.5 - i, H.CASE - .75 + .75 * Math.sin(a)); }
  const ix = 19.72, iz = 19.8, cz = -.07;
  lay(ix + .75, iz + .75, 2.45, H.CASE, cz);
  for (let k = 0; k <= 5; k++) { const a = k / 5 * Math.PI / 2, i = .35 * Math.sin(a); lay(ix + .35 - i, iz + .35 - i, 2.05 - i, H.CASE - .35 * (1 - Math.cos(a)), cz); }
  lay(ix, iz, 1.7, H.PLATE - .4, cz);
  S.surface(rows, MAT.CASE, { wrap: true, flip: true });
  for (const [x, z] of [[-15, -15], [15, -15], [-15, 15], [15, 15]]) S.surface([loop(3.6, 3.6, 3.6, 1.8, { cx: x, cz: z }), loop(3.6, 3.6, 3.6, .15, { cx: x, cz: z }), loop(3.45, 3.45, 3.45, 0, { cx: x, cz: z })], MAT.RUBBER, { wrap: true });
  S.quad([-ix, H.PLATE, iz], [ix, H.PLATE, iz], [ix, H.PLATE, -iz], [-ix, H.PLATE, -iz], MAT.PLATE);
  for (const [x, z] of KEY_AT) {  // the switches: their housing spreads the light
    const s = (h, y, r = .8) => loop(h, h, r, y, { corner: 3, side: 2, cx: x, cz: z });
    S.surface([s(7, H.PLATE), s(7, H.PLATE + 1), s(6.6, H.PLATE + 1.4), s(5.5, H.HOUSE - .25), s(5.25, H.HOUSE), s(3, H.HOUSE)], MAT.HOUSING, { wrap: true, flip: true });
  }

  // ---- The desk, and what is behind the F4: out of focus ----
  S.quad([-900, 0, 420], [900, 0, 420], [900, 0, -620], [-900, 0, -620], MAT.TABLE);
  S.quad([-2400, -800, -1300], [2400, -800, -1300], [2400, 1900, -1300], [-2400, 1900, -1300], MAT.WALL);
  const B = new Mesh();
  {  // a part of a keyboard, at the left. It is not there in the view from above
    const X = -57, Z = -38, w = 215, d = 118, k = (y, i, r) => loop(w / 2 - i, d / 2 - i, r, y, { corner: 6, side: 2, cx: X - w / 2, cz: Z });
    B.surface([k(1, 3, 4), k(1.6, .6, 6), k(3, 0, 6.5), k(16.2, 0, 6.5), k(17, .8, 6), k(17, 6.5, 2.5), k(11, 6.5, 2.5)], MAT.BOARD, { wrap: true, flip: true });
    B.quad([X - w + 6, 11, Z + d / 2 - 6], [X - 6, 11, Z + d / 2 - 6], [X - 6, 11, Z - d / 2 + 6], [X - w + 6, 11, Z - d / 2 + 6], MAT.BOARD);
    const cap = keycap({ corner: 3, side: 3, wall: 3, tops: 5, mat: MAT.BOARDCAP, stem: false });
    for (let r = 0; r < 5; r++) for (let c = 0; c < 10; c++) B.add(cap, ([x, y, z]) => [x + X - 17.2 - c * 19.6, y + 14, z + Z - 40 + r * 20]);
  }
  {  // a mug
    const X = 66, Z = -150, ring = (r, y) => Array.from({ length: 72 }, (_, k) => [X + r * Math.cos(k / 36 * Math.PI), y, Z + r * Math.sin(k / 36 * Math.PI)]);
    S.surface([[30, 0], [34, .6], [37, 4], [39.5, 12], [40.5, 30], [41, 82], [40.9, 84.2], [39.8, 85.2], [38.4, 84.4], [38, 82], [37.4, 20], [30, 8]].map(([r, y]) => ring(r, y)), MAT.MUG, { wrap: true, flip: true });
    S.surface([ring(38.2, 68), ring(.01, 68)], MAT.COFFEE, { wrap: true, flip: true });
    const a = .5, hold = Array.from({ length: 40 }, (_, k) => { const t = -1.45 + k / 39 * 2.9, r = 41 + 24 * Math.cos(t) - 3; return [X + Math.cos(a) * r, 44 + 25 * Math.sin(t), Z + Math.sin(a) * r]; });
    S.surface(tube(hold, 20, (u) => 4.8 + 1.2 * Math.cos(4 * Math.PI * u)), MAT.MUG, { wrap: true });
  }
  {  // the foot and the lower edge of a screen. Its picture is a light: see the shader
    S.surface([loop(105, 75, 10, 0, { cx: -60, cz: -255 }), loop(105, 75, 10, 5, { cx: -60, cz: -255 }), loop(104, 74, 10, 6, { cx: -60, cz: -255 }), loop(.01, .01, .01, 6, { cx: -60, cz: -255 })], MAT.METAL, { wrap: true, flip: true });
    S.surface([loop(24, 9, 5, 4, { cx: -60, cz: -285 }), loop(24, 9, 5, 260, { cx: -60, cz: -285 })], MAT.METAL, { wrap: true, flip: true });
    const [x0, x1, y0, y1, z0, z1] = [-362, 242, 101, 462, -268, -246];
    S.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], MAT.BEZEL); S.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], MAT.BEZEL);
    S.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], MAT.BEZEL); S.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], MAT.BEZEL);
  }
  return { still: S, keyboard: B, cap: keycap() };
}

// ---- A tree of boxes over the triangles, so that a ray finds them quickly ----
// node0, tri0: where this tree starts in the buffers of the shader. The root is the first node.
function buildTree(m, node0 = 0, tri0 = 0) {
  const T = m.m.length, tri = new Float32Array(T * 12), att = new Float32Array(T * 16), nodes = [];
  let put = 0;
  {
    const n = m.m.length, lo = new Float32Array(n * 3), hi = new Float32Array(n * 3), mid = new Float32Array(n * 3), order = new Uint32Array(n);
    for (let t = 0; t < n; t++) {
      order[t] = t;
      for (let j = 0; j < 3; j++) {
        const a = m.p[m.i[t * 3] * 3 + j], b = m.p[m.i[t * 3 + 1] * 3 + j], c = m.p[m.i[t * 3 + 2] * 3 + j];
        lo[t * 3 + j] = Math.min(a, b, c); hi[t * 3 + j] = Math.max(a, b, c); mid[t * 3 + j] = (lo[t * 3 + j] + hi[t * 3 + j]) / 2;
      }
    }
    nodes.push(null);
    const box = (from, to, A) => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let k = from; k < to; k++) { const t = order[k] * 3; for (let j = 0; j < 3; j++) { b[j] = Math.min(b[j], A ? mid[t + j] : lo[t + j]); b[j + 3] = Math.max(b[j + 3], A ? mid[t + j] : hi[t + j]); } } return b; };
    const area = (b) => { const x = Math.max(0, b[3] - b[0]), y = Math.max(0, b[4] - b[1]), z = Math.max(0, b[5] - b[2]); return x * y + y * z + z * x; };
    const todo = [[0, 0, n]], BINS = 16;
    while (todo.length) {
      const [id, from, to] = todo.pop(), b = box(from, to), count = to - from;
      let best = { cost: count * area(b) };
      if (count > 2) {
        const c = box(from, to, true);
        for (let j = 0; j < 3; j++) {
          const w = c[j + 3] - c[j]; if (w < 1e-7) continue;
          const bins = Array.from({ length: BINS }, () => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9, 0]);
          for (let k = from; k < to; k++) { const t = order[k] * 3, g = bins[Math.min(BINS - 1, ((mid[t + j] - c[j]) / w * BINS) | 0)]; for (let q = 0; q < 3; q++) { if (lo[t + q] < g[q]) g[q] = lo[t + q]; if (hi[t + q] > g[q + 3]) g[q + 3] = hi[t + q]; } g[6]++; }
          const right = Array(BINS); let r = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9, 0];
          const join = (a, g) => [Math.min(a[0], g[0]), Math.min(a[1], g[1]), Math.min(a[2], g[2]), Math.max(a[3], g[3]), Math.max(a[4], g[4]), Math.max(a[5], g[5]), a[6] + g[6]];
          for (let k = BINS - 1; k > 0; k--) { r = join(r, bins[k]); right[k] = r; }
          let l = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9, 0];
          for (let k = 0; k < BINS - 1; k++) { l = join(l, bins[k]); const q = right[k + 1]; if (!l[6] || !q[6]) continue; const cost = area(b) * .8 + area(l) * l[6] + area(q) * q[6]; if (cost < best.cost) best = { cost, j, at: k + 1, c: c[j], w }; }
        }
      }
      if (best.j === undefined && count <= 6) { nodes[id] = [b, tri0 + from, count]; continue; }
      let split;
      if (best.j === undefined) split = (from + to) >> 1;
      else {
        let a = from, z = to - 1;
        while (a <= z) { if (Math.min(BINS - 1, ((mid[order[a] * 3 + best.j] - best.c) / best.w * BINS) | 0) < best.at) a++; else { const x = order[a]; order[a] = order[z]; order[z--] = x; } }
        split = a === from || a === to ? (from + to) >> 1 : a;
      }
      const left = nodes.length; nodes.push(null, null); nodes[id] = [b, node0 + left, 0];
      todo.push([left, from, split], [left + 1, split, to]);
    }
    for (let k = 0; k < n; k++, put++) {
      const t = order[k], [a, b, c] = [0, 1, 2].map((q) => m.i[t * 3 + q]);
      for (let j = 0; j < 3; j++) { tri[put * 12 + j] = m.p[a * 3 + j]; tri[put * 12 + 4 + j] = m.p[b * 3 + j] - m.p[a * 3 + j]; tri[put * 12 + 8 + j] = m.p[c * 3 + j] - m.p[a * 3 + j]; }
      tri[put * 12 + 3] = m.m[t];
      [a, b, c].forEach((v, q) => { for (let j = 0; j < 3; j++) att[put * 16 + q * 3 + j] = m.n[v * 3 + j]; att[put * 16 + 9 + q * 2] = m.uv[v * 2]; att[put * 16 + 10 + q * 2] = m.uv[v * 2 + 1]; });
    }
  }
  const flat = new Float32Array(nodes.length * 8), whole = new Uint32Array(flat.buffer);
  nodes.forEach(([b, a, n], k) => { flat.set(b.slice(0, 3), k * 8); whole[k * 8 + 3] = a; flat.set(b.slice(3), k * 8 + 4); whole[k * 8 + 7] = n; });
  return { tri, att, nodes: flat, triangles: T };
}
