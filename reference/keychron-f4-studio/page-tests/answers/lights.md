```c
// Aurora Waves
// Four lights drift through the colours of the northern lights.
// Press a key to send a wave: deeper is brighter and faster.
// Hold all four keys down for white fireworks. Nothing goes to the computer.

#include "f4.h"

#define START_MM   0.5f   // a press starts here
#define REARM_MM   0.35f  // the key must come back above this before the next press
#define MEASURE_MS 80     // time to see how deep a press goes
#define WAVES      12
#define RISE_MS    50.0f
#define FADE_MS    600.0f

typedef struct {
  bool on;
  int key;          // where it started
  int colour;
  float deepest;    // mm
  uint32_t start;   // ms
} Wave;

static Wave waves[WAVES];
static int newest[F4_KEYS];      // the wave that this key is still measuring
static bool held[F4_KEYS];
static float spark[F4_KEYS];
static float turn = 0.0f;        // colour of the last press

// Steps from one key to another: 0 itself, 1 beside, 2 across
static int steps(int a, int b) {
  int d = a ^ b;
  return (d & 1) + ((d >> 1) & 1);
}

// 0 for a light press, 1 for a deep one
static float strength(float mm) {
  return fminf(1.0f, fmaxf(0.0f, (mm - START_MM) / (3.1f - START_MM)));
}

static void start_wave(int key, uint32_t now) {
  int slot = 0;
  for (int i = 0; i < WAVES; i++) {
    if (!waves[i].on) { slot = i; break; }
    if (now - waves[i].start > now - waves[slot].start) slot = i;  // else the oldest
  }
  turn = fmodf(turn + 0.382f, 1.0f);  // each press gets a clearly new colour
  waves[slot] = (Wave){ true, key, f4_hue(turn), f4_travel(key), now };
  newest[key] = slot;
}

static void read_keys(uint32_t now) {
  for (int k = 0; k < F4_KEYS; k++) {
    float mm = f4_travel(k);
    if (!held[k] && mm >= START_MM) {
      held[k] = true;
      start_wave(k, now);
    } else if (held[k] && mm < REARM_MM) {
      held[k] = false;
    }
    Wave *w = &waves[newest[k]];
    if (held[k] && w->on && w->key == k && now - w->start < MEASURE_MS)
      w->deepest = fmaxf(w->deepest, mm);
  }
}

static void fireworks(void) {
  for (int k = 0; k < F4_KEYS; k++) {
    spark[k] *= 0.985f;
    if (f4_random(1000) < 9) spark[k] = 1.0f;
    f4_light(k, WHITE, 0.06f + 0.94f * spark[k]);
  }
}

static void show(uint32_t now) {
  float t = (float)(now % 3600000u) / 1000.0f;

  for (int k = 0; k < F4_KEYS; k++) {
    // northern lights: between green, blue and purple
    float hue = 0.54f + 0.15f * sinf(t * 0.31f + k * 1.4f) + 0.07f * sinf(t * 0.13f + k * 2.9f);
    float glow = 0.22f + 0.10f * sinf(t * 0.70f + k * 1.9f);
    int sky = f4_hue(hue);

    float r = 0, g = 0, b = 0, cover = 0;
    for (int i = 0; i < WAVES; i++) {
      Wave *w = &waves[i];
      if (!w->on) continue;
      float s = strength(w->deepest);
      int hops = steps(w->key, k);
      float delay = 380.0f - 290.0f * s;  // ms for each step
      float age = (float)(now - w->start);
      if (hops > 0) age -= MEASURE_MS + hops * delay;
      if (age < 0) continue;
      float shape = age < RISE_MS ? 0.3f + 0.7f * age / RISE_MS
                                  : 1.0f - (age - RISE_MS) / FADE_MS;
      if (shape <= 0) continue;
      float a = shape * shape * (0.3f + 0.7f * s) * (1.0f - 0.15f * hops);
      r += a * ((w->colour >> 16) & 255) / 255.0f;
      g += a * ((w->colour >> 8) & 255) / 255.0f;
      b += a * (w->colour & 255) / 255.0f;
      cover = fminf(1.0f, cover + shape);
    }

    float base = glow * (1.0f - cover);
    r += base * ((sky >> 16) & 255) / 255.0f;
    g += base * ((sky >> 8) & 255) / 255.0f;
    b += base * (sky & 255) / 255.0f;

    float top = fmaxf(r, fmaxf(g, b));
    if (top < 0.001f) {
      f4_light(k, sky, 0.05f);
      continue;
    }
    f4_light(k, f4_rgb((int)(255 * r / top), (int)(255 * g / top), (int)(255 * b / top)),
             fminf(1.0f, top));
  }

  // forget waves that are over everywhere
  for (int i = 0; i < WAVES; i++)
    if (waves[i].on && now - waves[i].start > 1600) waves[i].on = false;
}

void loop(void) {
  uint32_t now = f4_ms();
  read_keys(now);

  bool all = true;
  for (int k = 0; k < F4_KEYS; k++)
    if (!f4_down(k)) all = false;

  if (all) {
    fireworks();
  } else {
    for (int k = 0; k < F4_KEYS; k++) spark[k] = 0;
    show(now);
  }
}
```

What each key does (all four work the same way):
- Any key, pressed lightly: a soft, slow wave in a new colour. It goes to the two keys beside it, then to the key across.
- Any key, pressed deeply: a bright, fast wave.
- All four down at once (each at least 1.7 mm): white fireworks while you hold them.
- No key pressed: the northern lights drift. Nothing is sent to the computer.
