// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
// A path tracer. Each pixel keeps five pictures: one with the light of the room, and one for the light below each key.
struct U {
  size: vec2u, origin: vec2u,          // the whole picture, and where this part starts
  part: vec2u, sample: u32, bounces: u32,
  eye: vec4f, right: vec4f, up: vec4f, ahead: vec4f,   // eye.w: the lens, right.w and up.w: half sizes at the focus, ahead.w: the focus
  travel: vec4f,
  row: vec4u,                          // rows of this dispatch
  opt: vec4f,
  pick: array<vec4f, 3>,               // the toothpick: its own directions x, y and z, and in w: its place
  more: vec4u,                         // the first nodes of the cable and of the toothpick, what to do (see below), and the keyboard. 0: not there
  open: vec4u,                         // for AGAIN: a part of the picture, from (x, y) to (z, w)
  board: vec4f,                        // x: how far the keyboard is to the right of its place
};
const DARK = 1u;                       // the F4 has no power: no light below the keys. In the place of those pictures come:
                                       // the light of what moves; how much of the pixel that is (the keyboard: 2), the number of samples, the distance; the colour; the normal
const AGAIN = 2u;                      // only pixels in which something moves, and the part `open`
const PLUG_STILL = 4u;                 // the plug does not move, only the toothpick
struct Node { lo: vec3f, a: u32, hi: vec3f, n: u32 };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> nodes: array<Node>;
@group(0) @binding(2) var<storage, read> tri: array<vec4f>;
@group(0) @binding(3) var<storage, read> att: array<f32>;
@group(0) @binding(4) var<storage, read_write> acc: array<f32>;
@group(0) @binding(5) var tex: sampler;
@group(0) @binding(6) var wood: texture_2d<f32>;
@group(0) @binding(7) var print: texture_2d<f32>;
@group(0) @binding(8) var screen: texture_2d<f32>;
@group(0) @binding(9) var logo: texture_2d<f32>;

const PI = 3.14159265;
const CAP_Y = 16.7;

// ---- Random numbers: Sobol points, scrambled for each pixel ----
var<private> seed: u32; var<private> dim: u32; var<private> point_index: u32;
fn hash(x0: u32) -> u32 { var x = x0; x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return x; }
fn scramble(x0: u32, s: u32) -> u32 { var x = reverseBits(x0); x += s; x ^= x * 0x6c50b47cu; x ^= x * 0xb82f1e52u; x ^= x * 0xc7afe638u; x ^= x * 0x8d22f6e6u; return reverseBits(x); }
fn rand2() -> vec2f {
  dim++; let s = hash(seed ^ (dim * 0x9e3779b9u)); let i = scramble(point_index, s);
  var y = 0u; var v = 0x80000000u; for (var k = i; k != 0u; k >>= 1u) { if ((k & 1u) != 0u) { y ^= v; } v ^= v >> 1u; }
  return vec2f(f32(scramble(reverseBits(i), hash(s ^ 1u)) >> 8), f32(scramble(y, hash(s ^ 2u)) >> 8)) * 5.9604645e-8;
}
fn rand() -> f32 { return rand2().x; }

// ---- The triangles ----
struct Hit { t: f32, id: u32, b: vec2f, key: i32 };  // key: 0 to 3, 4: the cable, 5: the toothpick, 6: the keyboard, -1: all that stands still, -2: nothing
fn box(lo: vec3f, hi: vec3f, o: vec3f, inv: vec3f, far: f32) -> f32 {
  let a = (lo - o) * inv; let b = (hi - o) * inv; let n = min(a, b); let f = max(a, b);
  let t0 = max(max(n.x, n.y), max(n.z, 0.0)); let t1 = min(min(f.x, f.y), min(f.z, far));
  return select(1e30, t0, t0 <= t1);
}
fn key_place(k: i32) -> vec3f { return vec3f(select(-9.695, 9.705, (k & 1) == 1), CAP_Y - u.travel[k], select(-9.82, 9.88, k > 1)); }
fn pick_place() -> vec3f { return vec3f(u.pick[0].w, u.pick[1].w, u.pick[2].w); }
fn to_pick(v: vec3f) -> vec3f { return vec3f(dot(v, u.pick[0].xyz), dot(v, u.pick[1].xyz), dot(v, u.pick[2].xyz)); }
fn from_pick(v: vec3f) -> vec3f { return u.pick[0].xyz * v.x + u.pick[1].xyz * v.y + u.pick[2].xyz * v.z; }
fn search(o: vec3f, d0: vec3f, far: f32, any_hit: bool) -> Hit {  // first all that stands still, then the four keycaps, the cable and the toothpick
  var h = Hit(far, 0u, vec2f(), -2);
  var d = d0; var inv = 1.0 / select(d, vec3f(1e-9), abs(d) < vec3f(1e-9));
  var stack: array<u32, 40>;
  for (var part = 0; part < 8; part++) {
    var start = o; var at = 0u; var top = 0u;
    if (part > 0 && part < 5) { start = o - key_place(part - 1); at = u.row.z; }
    if (part == 5) { at = u.more.x; }
    if (part == 6) { at = u.more.w; if (at == 0u) { continue; } start = o - vec3f(u.board.x, 0.0, 0.0); }
    if (part == 7) {
      at = u.more.y; if (at == 0u) { break; }
      start = to_pick(o - pick_place()); d = to_pick(d0); inv = 1.0 / select(d, vec3f(1e-9), abs(d) < vec3f(1e-9));
    }
    var busy = box(nodes[at].lo, nodes[at].hi, start, inv, h.t) < 1e29;
    while (busy) {
      let node = nodes[at]; var pop = true;
      if (node.n > 0u) {
        for (var i = node.a; i < node.a + node.n; i++) {
          let v = tri[i * 3u].xyz; let e = tri[i * 3u + 1u].xyz; let f = tri[i * 3u + 2u].xyz;
          let p = cross(d, f); let det = dot(e, p); let q = start - v; let r = cross(q, e);
          let x = dot(q, p) / det; let y = dot(d, r) / det; let t = dot(f, r) / det;
          if (abs(det) > 1e-12 && x >= 0.0 && y >= 0.0 && x + y <= 1.0 && t > 1e-4 && t < h.t) { h = Hit(t, i, vec2f(x, y), select(select(part - 1, 6, part == 6), 5, part == 7)); }
        }
        if (any_hit && h.key != -2) { return h; }
      } else {
        let l = box(nodes[node.a].lo, nodes[node.a].hi, start, inv, h.t); let r = box(nodes[node.a + 1u].lo, nodes[node.a + 1u].hi, start, inv, h.t);
        let near_right = r < l;
        if (min(l, r) < 1e29) {
          if (max(l, r) < 1e29) { stack[top] = select(node.a + 1u, node.a, near_right); top++; }
          at = select(node.a, node.a + 1u, near_right); pop = false;
        }
      }
      if (pop) { if (top == 0u) { busy = false; } else { top--; at = stack[top]; } }
    }
  }
  return h;
}
fn trace(o: vec3f, d: vec3f, far: f32) -> Hit { return search(o, d, far, false); }
fn blocked(o: vec3f, d: vec3f, far: f32) -> bool { return search(o, d, far, true).key != -2; }

// ---- The light of the room: a window at the left, a lamp at the right, and the screen behind the F4 ----
struct Quad { c: vec3f, x: vec3f, y: vec3f, e: vec3f };  // the middle, two half sides, and how bright
const LIGHTS = 3;
fn quad(k: i32) -> Quad {
  if (k == 0) { return Quad(vec3f(-560.0, 520.0, -330.0), vec3f(170.0, 0.0, -290.0), vec3f(-150.0, 210.0, 95.0) * 0.95, vec3f(0.84, 0.95, 1.13) * 7.6); }
  if (k == 1) { return Quad(vec3f(420.0, 430.0, 190.0), vec3f(70.0, 0.0, 90.0), vec3f(-50.0, 70.0, 40.0), vec3f(1.50, 0.88, 0.44) * 7.0); }
  return Quad(vec3f(-60.0, 284.0, -245.8), vec3f(296.0, 0.0, 0.0), vec3f(0.0, 166.0, 0.0), vec3f(1.0) * 2.6);
}
fn quad_light(k: i32, at: vec2f) -> vec3f {  // at: -1 to 1
  let q = quad(k);
  if (k == 2) { let c = textureSampleLevel(screen, tex, vec2f(at.x, -at.y) * 0.5 + 0.5, 1.0).rgb; return c * q.e * vec3f(0.93, 0.98, 1.08); }
  let soft = smoothstep(vec2f(1.0), vec2f(0.72), abs(at));
  let bar = select(1.0, 0.25 + 0.75 * smoothstep(0.0, 0.035, abs(at.x) - 0.012), k == 0);
  return q.e * (0.15 + 0.85 * soft.x * soft.y) * bar;
}
fn hit_quad(k: i32, o: vec3f, d: vec3f) -> vec4f {  // the distance, the place, and the cosine
  let q = quad(k); let n = normalize(cross(q.x, q.y)); let c = dot(d, n); if (abs(c) < 1e-6) { return vec4f(-1.0); }
  let t = dot(q.c - o, n) / c; if (t < 1e-3) { return vec4f(-1.0); }
  let p = o + d * t - q.c; let a = vec2f(dot(p, q.x) / dot(q.x, q.x), dot(p, q.y) / dot(q.y, q.y));
  if (abs(a.x) > 1.0 || abs(a.y) > 1.0) { return vec4f(-1.0); }
  return vec4f(t, a, abs(c));
}
fn quad_area(k: i32) -> f32 { let q = quad(k); return 4.0 * length(cross(q.x, q.y)); }
fn sky(d: vec3f) -> vec3f { return mix(vec3f(0.115, 0.095, 0.080), vec3f(0.30, 0.29, 0.28), smoothstep(-0.2, 0.9, d.y)) * (0.8 + 0.35 * d.z) * u.opt.x; }
fn pick(k: i32) -> f32 { return select(select(0.18, 0.34, k == 1), 0.48, k == 0); }

// ---- The materials ----
struct Mat { base: vec3f, rough: f32, metal: f32, trans: f32, f0: f32, n: vec3f };
fn h3(p: vec3f) -> f32 { let q = vec3i(floor(p)); var x = (u32(q.x) * 73856093u) ^ (u32(q.y) * 19349663u) ^ (u32(q.z) * 83492791u); return f32(hash(x) >> 8) * 5.9604645e-8; }
fn noise(p: vec3f) -> f32 {
  let i = floor(p); let f0 = fract(p); let f = f0 * f0 * (3.0 - 2.0 * f0);
  return mix(mix(mix(h3(i), h3(i + vec3f(1, 0, 0)), f.x), mix(h3(i + vec3f(0, 1, 0)), h3(i + vec3f(1, 1, 0)), f.x), f.y),
             mix(mix(h3(i + vec3f(0, 0, 1)), h3(i + vec3f(1, 0, 1)), f.x), mix(h3(i + vec3f(0, 1, 1)), h3(i + vec3f(1, 1, 1)), f.x), f.y), f.z);
}
fn rough_skin(p: vec3f, n: vec3f, size: f32, amount: f32) -> vec3f {
  let q = p / size; let e = 0.35; let c = noise(q);
  let g = vec3f(noise(q + vec3f(e, 0, 0)) - c, noise(q + vec3f(0, e, 0)) - c, noise(q + vec3f(0, 0, e)) - c) / e;
  return normalize(n - amount * (g - n * dot(g, n)));
}
fn wood_at(p: vec2f) -> vec3f { return textureSampleLevel(wood, tex, p, 0.0).rgb; }
fn material(id: u32, p: vec3f, q: vec3f, uv: vec2f, n: vec3f, key: i32, far: f32) -> Mat {  // q: the place on the keycap itself
  var m = Mat(vec3f(0.5), 0.5, 0.0, 0.0, 0.04, n);
  switch (id) {
    case 0u: {
      let a = 0.10; let s = vec2f(p.x * cos(a) - p.z * sin(a), p.x * sin(a) + p.z * cos(a)); let w = vec2f(s.x / 250.0 + 0.36, s.y / 202.0 + 0.43);
      let c = wood_at(w); let l = dot(c, vec3f(0.3, 0.5, 0.2));
      m.base = mix(vec3f(l), pow(c, vec3f(1.12)), 0.84) * vec3f(0.78, 0.74, 0.68);
      m.rough = clamp(0.50 - 0.9 * (l - 0.14), 0.30, 0.62) + 0.05 * (noise(vec3f(p.xz / 9.0, 3.0)) - 0.5);
      let e = vec2f(0.0005, 0.0); let gx = dot(wood_at(w + e.xy) - c, vec3f(0.33)); let gz = dot(wood_at(w + e.yx) - c, vec3f(0.33));
      let fade = 1.0 / (1.0 + far / 500.0); m.n = normalize(vec3f(-gx * 1.7 * fade, 1.0, -gz * 1.7 * fade));
    }
    case 1u: {
      m.base = vec3f(0.80, 0.79, 0.765); m.rough = 0.36 + 0.05 * noise(p / 7.0); m.n = rough_skin(p, n, 0.16, 0.035);
      if (n.z > 0.9 && p.z > 22.0) {
        let a = vec2f(p.x / 15.0 + 0.5, 0.5 - (p.y - 8.6) / 3.75);
        if (all(a > vec2f(0.0)) && all(a < vec2f(1.0))) { m.base = mix(m.base, vec3f(0.235, 0.23, 0.225), textureSampleLevel(logo, tex, a, 0.0).r); }
      }
    }
    case 2u: {
      m.base = vec3f(0.835, 0.825, 0.80); m.trans = 0.20; m.rough = 0.44 + 0.06 * noise(q / 3.0 + f32(key) * 9.0); m.n = rough_skin(q, n, 0.13, 0.075);
      if (q.y > 7.0 && n.y > 0.7 && all(uv > vec2f(0.0)) && all(uv < vec2f(1.0))) {
        let ink = textureSampleLevel(print, tex, (uv + vec2f(f32(key & 1), f32(key >> 1u))) * 0.5, 0.0).r;
        m.base = mix(m.base, vec3f(0.285, 0.285, 0.295), ink); m.trans = mix(m.trans, 0.11, ink); m.rough = mix(m.rough, 0.38, ink);
      }
    }
    case 3u: { m.base = vec3f(0.80, 0.80, 0.78); m.trans = 0.35; }
    case 4u: { m.base = vec3f(0.62, 0.62, 0.60); m.rough = 0.38; m.metal = 1.0;
      let r = length(p.xz - vec2f(0.0, 9.63)); let ring = smoothstep(1.45, 1.25, r) * smoothstep(0.9, 1.05, r);  // the hole of the button, with a soft edge
      m.n = normalize(m.n - vec3f(p.x, 0.0, p.z - 9.63) / max(r, 0.01) * ring * 0.55); m.base = mix(m.base, vec3f(0.92), ring); m.rough = mix(m.rough, 0.22, ring);
      if (r < 0.97) { m.base = vec3f(0.006); m.metal = 0.0; m.f0 = 0.0; m.rough = 0.9; m.n = n; } }
    case 5u: { m.base = vec3f(0.78, 0.79, 0.80); m.trans = 0.3; m.rough = 0.3; }
    case 6u: { let g = noise(vec3f(uv * 4.0, 0.0)); m.base = mix(vec3f(0.70, 0.69, 0.67), vec3f(0.80, 0.79, 0.77), g); m.rough = 0.62; m.f0 = 0.03; m.n = rough_skin(vec3f(uv, 0.0), n, 0.07, 0.12); }
    case 7u: { m.base = vec3f(0.03); m.rough = 0.7; }
    case 8u: { m.base = vec3f(0.79, 0.78, 0.76); m.rough = 0.42; m.n = rough_skin(vec3f(uv, 0.0), n, 0.14, 0.05); }
    case 9u: { m.base = vec3f(0.055, 0.057, 0.062); m.rough = 0.42; m.metal = 0.0; m.n = rough_skin(q, n, 0.16, 0.05); }
    case 10u: { m.base = vec3f(0.075, 0.08, 0.088); m.rough = 0.5; }
    case 11u: { m.base = vec3f(0.36, 0.33, 0.30); m.rough = 0.9; m.f0 = 0.02; }
    case 12u: { m.base = vec3f(0.10, 0.17, 0.185) * (0.9 + 0.2 * noise(p / 5.0)); m.rough = 0.16; m.f0 = 0.05; }
    case 13u: { m.base = vec3f(0.035, 0.016, 0.008); m.rough = 0.05; }
    case 14u: { m.base = vec3f(0.02); m.rough = 0.35; }
    case 15u: { m.base = vec3f(0.30, 0.30, 0.31); m.rough = 0.34; m.metal = 1.0; }
    case 17u: { m.base = vec3f(0.80, 0.79, 0.77); m.rough = 0.27; m.metal = 1.0; }
    case 18u: {  // birch: long, thin threads
      let a = noise(q * vec3f(5.0, 0.22, 5.0)); let b = noise(q * vec3f(17.0, 0.6, 17.0) + 40.0); let c = noise(q * vec3f(2.0, 0.05, 2.0) + 9.0);
      m.base = mix(vec3f(0.74, 0.47, 0.22), vec3f(0.93, 0.70, 0.40), clamp(0.15 + 0.55 * a + 0.35 * b, 0.0, 1.0)) * (0.86 + 0.26 * c);
      m.rough = 0.62; m.f0 = 0.035; let g = q * vec3f(14.0, 0.5, 14.0); m.n = normalize(n + vec3f(noise(g) - 0.5, 0.0, noise(g + 70.0) - 0.5) * 0.32);
    }
    case 19u: { m.base = vec3f(0.90, 0.68, 0.34); m.rough = 0.3; m.metal = 1.0; }
    default: {}
  }
  return m;
}

fn basis(n: vec3f) -> mat3x3f { let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a; return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n); }
fn cosine(r: vec2f) -> vec3f { let a = 2.0 * PI * r.x; let s = sqrt(r.y); return vec3f(s * cos(a), s * sin(a), sqrt(max(0.0, 1.0 - r.y))); }
fn schlick(f0: vec3f, c: f32) -> vec3f { return f0 + (1.0 - f0) * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
fn ggx(a: f32, c: f32) -> f32 { let b = c * c * (a * a - 1.0) + 1.0; return a * a / (PI * b * b); }
fn lambda1(a: f32, c: f32) -> f32 { return 2.0 * c / (c + sqrt(a * a + (1.0 - a * a) * c * c)); }
fn visible_normal(v0: vec3f, a: f32, r: vec2f) -> vec3f {
  let v = normalize(vec3f(a * v0.xy, v0.z)); let phi = 2.0 * PI * r.x; let z = (1.0 - r.y) * (1.0 + v.z) - v.z; let s = sqrt(clamp(1.0 - z * z, 0.0, 1.0));
  let h = vec3f(s * cos(phi), s * sin(phi), z) + v; return normalize(vec3f(a * h.xy, max(1e-6, h.z)));
}
struct Look { m: Mat, f0: vec3f, a: f32, ps: f32, v: vec3f, ng: vec3f };
// The light that goes from l to v, times the cosine; w: how likely it is that sample() gives l.
fn shine(k: Look, l: vec3f) -> vec4f {
  let nv = max(1e-4, dot(k.m.n, k.v)); let nl = dot(k.m.n, l); let front = dot(k.ng, l) > 0.0;
  let kd = (1.0 - schlick(k.f0, nv)) * (1.0 - k.m.metal) * k.m.base;
  if (!front) { let c = max(0.0, -nl); return vec4f(kd * k.m.trans * c / PI, (1.0 - k.ps) * k.m.trans * c / PI); }
  if (nl <= 0.0) { return vec4f(0.0); }
  let h = normalize(k.v + l); let nh = max(0.0, dot(k.m.n, h)); let D = ggx(k.a, nh); let g = lambda1(k.a, nv);
  let F = schlick(k.f0, dot(k.v, h));
  let spec = F * D * g * lambda1(k.a, nl) / (4.0 * nv);
  return vec4f(kd * (1.0 - k.m.trans) * nl / PI * (1.0 - schlick(vec3f(k.m.f0), nl).x) + spec, k.ps * D * g / (4.0 * nv) + (1.0 - k.ps) * (1.0 - k.m.trans) * nl / PI);
}
fn power(a: f32, b: f32) -> f32 { return a * a / max(1e-20, a * a + b * b); }

// A place on the housing of a switch, which spreads the light of the LED below it.
struct Spot { p: vec3f, n: vec3f, e: f32, pdf: f32 };
fn key_light(k: i32, r: vec2f, s: f32) -> Spot {
  let c = key_place(k); let h = 5.5; let low = 11.4; let high = 16.45;
  if (s < 0.6) { let q = (r * 2.0 - 1.0) * 5.2; return Spot(vec3f(c.x + q.x, high, c.z + q.y), vec3f(0, 1, 0), 0.35 + 1.5 * exp(-(q.x * q.x + (q.y + 3.2) * (q.y + 3.2)) / 14.0), 0.6 / (10.4 * 10.4)); }
  let side = i32((s - 0.6) * 10.0) & 3; let n = array<vec3f, 4>(vec3f(1, 0, 0), vec3f(-1, 0, 0), vec3f(0, 0, 1), vec3f(0, 0, -1))[side];
  let along = vec3f(n.z, 0, n.x) * (r.x * 2.0 - 1.0) * h; let y = mix(low, high, r.y);
  return Spot(vec3f(c.x, y, c.z) + n * 6.75 + along * 1.1, n, select(0.22, 0.42, side == 3), 0.1 / (2.0 * h * (high - low)) / 1.1);
}

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let px = vec2u(g.x, g.y + u.row.x); if (px.x >= u.part.x || px.y >= min(u.part.y, u.row.y)) { return; }
  let full = px + u.origin; let at = (px.x + px.y * u.part.x) * 15u;
  if ((u.more.z & AGAIN) != 0u && acc[at + 6u] <= 0.0 && (any(full < u.open.xy) || any(full >= u.open.zw))) { return; }
  seed = hash(full.x + full.y * 8192u + u32(u.opt.w) * 77777u); dim = 0u; point_index = u.sample;
  // the camera: a lens with seven blades
  let j = rand2(); let soft = vec2f(select(1.0 - sqrt(2.0 - 2.0 * j.x), sqrt(2.0 * j.x) - 1.0, j.x < 0.5), select(1.0 - sqrt(2.0 - 2.0 * j.y), sqrt(2.0 * j.y) - 1.0, j.y < 0.5)) * 0.95;
  let s = ((vec2f(full) + 0.5 + soft) / vec2f(u.size) * 2.0 - 1.0) * vec2f(1.0, -1.0);
  let lr = rand2(); let ang = lr.x * 2.0 * PI; let blade = cos(PI / 7.0) / cos(fract(lr.x * 7.0) * 2.0 * PI / 7.0 - PI / 7.0); let lens = sqrt(lr.y) * u.eye.w * mix(1.0, blade, 0.75);
  let aim = u.eye.xyz + u.ahead.xyz * u.ahead.w + u.right.xyz * u.right.w * s.x + u.up.xyz * u.up.w * s.y;
  var o = u.eye.xyz + (u.right.xyz * cos(ang) + u.up.xyz * sin(ang)) * lens; var d = normalize(aim - o);

  var sum: array<vec3f, 5>; var moves = false; var thr = vec3f(1.0); var pdf = -1.0;
  for (var bounce = 0u; bounce < u.bounces; bounce++) {
    let h = trace(o, d, 1e5);
    var near = h.t; var lit = -1; var qh = vec4f();
    for (var k = 0; k < LIGHTS; k++) { let q = hit_quad(k, o, d); if (q.x > 0.0 && q.x < near) { near = q.x; lit = k; qh = q; } }
    if (lit >= 0) {
      if (lit == 2 && d.z > 0.0) { break; }
      var w = 1.0; if (pdf > 0.0) { w = power(pdf, pick(lit) * qh.x * qh.x / (quad_area(lit) * qh.w)); }
      if (bounce == 0u && lit != 2) { break; }
      sum[0] += thr * quad_light(lit, qh.yz) * w; break;
    }
    if (h.key == -2) { sum[0] += thr * sky(d); break; }
    let p = o + d * h.t;
    let T = h.id * 3u; let A = h.id * 16u; let w0 = 1.0 - h.b.x - h.b.y;
    var ng = normalize(cross(tri[T + 1u].xyz, tri[T + 2u].xyz));
    var n = normalize(vec3f(att[A], att[A + 1u], att[A + 2u]) * w0 + vec3f(att[A + 3u], att[A + 4u], att[A + 5u]) * h.b.x + vec3f(att[A + 6u], att[A + 7u], att[A + 8u]) * h.b.y);
    let uv = vec2f(att[A + 9u], att[A + 10u]) * w0 + vec2f(att[A + 11u], att[A + 12u]) * h.b.x + vec2f(att[A + 13u], att[A + 14u]) * h.b.y;
    if (h.key == 5) { ng = from_pick(ng); }
    if (dot(n, ng) < 0.0 && h.key != 5) { n = -n; }
    var place = p; if (h.key >= 0 && h.key < 4) { place = p - key_place(h.key); }
    let v = -d;
    if (h.key == 5) { place = to_pick(p - pick_place()); }
    if (h.key == 6) { place.x -= u.board.x; }
    if (dot(ng, v) < 0.0) { ng = -ng; if (h.key != 5) { n = -n; } }
    var m = material(u32(tri[T].w), p, place, uv, n, h.key, length(p - u.eye.xyz));
    if (h.key == 5) { m.n = normalize(from_pick(m.n)); if (dot(m.n, ng) < 0.0) { m.n = -m.n; } }
    if (dot(m.n, v) < 0.02) { m.n = normalize(m.n + v * (0.03 - dot(m.n, v))); }
    let f0 = mix(vec3f(m.f0), m.base, m.metal); let fv = schlick(f0, dot(m.n, v)); let fm = max(fv.x, max(fv.y, fv.z));
    let look = Look(m, f0, max(0.02, m.rough * m.rough), select(clamp(fm * 3.0, 0.2, 0.85), 1.0, m.metal > 0.5), v, ng);

    // the lights of the room
    { var k = 0; var c = rand2(); if (c.x > 0.48) { k = 1; if (c.x > 0.82) { k = 2; } }
      let r = rand2() * 2.0 - 1.0; let q = quad(k); let to = q.c + q.x * r.x + q.y * r.y - p; let dist = length(to); let l = to / dist;
      let cosine_l = abs(dot(l, normalize(cross(q.x, q.y)))); let f = shine(look, l);
      if (f.w > 0.0 && !(k == 2 && l.z > 0.0)) {
        let pl = pick(k) * dist * dist / (quad_area(k) * max(1e-5, cosine_l)); let side = select(-1.0, 1.0, dot(l, ng) > 0.0);
        let c2 = thr * f.rgb * quad_light(k, r) / pl * power(pl, f.w);
        if (max(c2.x, max(c2.y, c2.z)) > 1e-6 && !blocked(p + ng * side * 0.004, l, dist - 0.02)) { sum[0] += c2; }
      } }
    if (bounce == 0u && (u.more.z & DARK) != 0u) { moves = h.key > 3 && (h.key != 4 || (u.more.z & PLUG_STILL) == 0u); sum[2] = vec3f(select(select(0.0, 1.0, moves), 2.0, h.key == 6), 1.0, h.t); sum[3] = m.base; sum[4] = m.n; }
    // the light below one of the keys
    if ((u.more.z & DARK) == 0u) { var ws = vec4f(); var total = 0.0; for (var k = 0; k < 4; k++) { let c = key_place(k) - p; ws[k] = 1.0 / (60.0 + dot(c, c)); if (h.key == k) { ws[k] *= 4.0; } total += ws[k]; }
      ws = ws / total * 0.88 + 0.03; let c = rand2(); var k = 0; var x = c.x; for (; k < 3; k++) { if (x < ws[k]) { break; } x -= ws[k]; }
      let q = key_light(k, rand2(), c.y); let to = q.p - p; let dist = max(0.05, length(to)); let l = to / dist; let cl = -dot(l, q.n);
      if (cl > 0.0) { let f = shine(look, l); if (f.w > 0.0) {
        let c2 = min(thr * f.rgb * q.e * cl / (dist * dist * q.pdf * ws[k]), vec3f(u.opt.y)); let side = select(-1.0, 1.0, dot(l, ng) > 0.0);
        if (max(c2.x, max(c2.y, c2.z)) > 1e-7 && !blocked(p + ng * side * 0.004, l, dist - 0.06)) { sum[k + 1] += c2; }
      } } }
    // go on
    let c = rand2(); let r = rand2(); let B = basis(m.n); var l: vec3f;
    if (c.x < look.ps) { let lv = transpose(B) * v; let hh = B * visible_normal(lv, look.a, r); l = reflect(-v, hh); if (dot(l, ng) <= 0.0) { break; } }
    else { l = B * cosine(r); if (c.y < m.trans) { l = -l; if (dot(l, ng) >= 0.0) { break; } } else if (dot(l, ng) <= 0.0) { break; } }
    let f = shine(look, l); if (f.w <= 1e-9) { break; }
    thr *= f.rgb / f.w; pdf = f.w;
    o = p + ng * select(-1.0, 1.0, dot(l, ng) > 0.0) * 0.004; d = l;
    if (bounce > 1u) { let q = clamp(max(thr.x, max(thr.y, thr.z)), 0.05, 0.97); if (rand() > q) { break; } thr /= q; }
  }
  let limit = u.opt.z;
  if ((u.more.z & DARK) != 0u) {
    var c = sum[0]; if (!(c.x + c.y + c.z < 1e9)) { c = vec3f(0.0); } c = min(c, vec3f(limit)); if (moves) { sum[1] = c; } sum[0] = c;
    for (var k = 0u; k < 5u; k++) { for (var j = 0u; j < 3u; j++) { acc[at + k * 3u + j] += sum[k][j]; } }
    return;
  }
  for (var k = 0u; k < 5u; k++) { var c = sum[k]; if (!(c.x + c.y + c.z < 1e9)) { c = vec3f(0.0); } c = min(c, vec3f(select(limit * 0.12, limit, k == 0u))); acc[at + k * 3u] += c.x; acc[at + k * 3u + 1u] += c.y; acc[at + k * 3u + 2u] += c.z; }
}
