```c
// Focus timer
// 25 minutes of work, shown by four green lights that fade out one after the other.
// Then a 5 minute break (blue breathing), then blue blinking until you push a key.
// Front left pauses, deep back left starts again, holding back right makes time go faster.

#include "f4.h"

#define WORK_MS  (25 * 60 * 1000)
#define BREAK_MS (5 * 60 * 1000)

enum { READY, WORK, BREAK, DONE };

static int state = READY;
static bool paused = false;
static int left_ms = 0;          // time left of the work or the break
static float part_ms = 0.0f;     // parts of a millisecond not yet counted
static uint32_t last_ms = 0;
static uint32_t done_at = 0;

// the order in which the lights go out: clockwise, starting back left
static const int order[F4_KEYS] = { BACK_LEFT, BACK_RIGHT, FRONT_RIGHT, FRONT_LEFT };

// a slow wave between 0 and 1
static float breathe(uint32_t ms, uint32_t period) {
  float turn = (float)(ms % period) / (float)period;
  return 0.5f - 0.5f * cosf(turn * 2.0f * (float)M_PI);
}

static void all_lights(int colour, float level) {
  for (int key = 0; key < F4_KEYS; key++) f4_light(key, colour, level);
}

static void start_work(void) {
  state = WORK;
  paused = false;
  left_ms = WORK_MS;
  part_ms = 0.0f;
}

// 1 when the key is up, up to 300 near the bottom
static float speed(void) {
  float t = (f4_travel(BACK_RIGHT) - 0.3f) / 3.0f;
  t = fminf(fmaxf(t, 0.0f), 1.0f);
  return powf(300.0f, t);
}

void loop(void) {
  uint32_t now = f4_ms();
  uint32_t passed = now - last_ms;
  last_ms = now;

  bool push_bl = f4_pushed(BACK_LEFT, 1.7f);
  bool push_br = f4_pushed(BACK_RIGHT, 1.7f);
  bool push_fl = f4_pushed(FRONT_LEFT, 1.7f);
  bool push_fr = f4_pushed(FRONT_RIGHT, 1.7f);
  bool deep_bl = f4_pushed(BACK_LEFT, 3.0f);

  // count the time down
  if ((state == WORK || state == BREAK) && !paused) {
    float step = (float)passed * speed() + part_ms;
    int whole = (int)step;
    part_ms = step - (float)whole;
    left_ms -= whole;

    if (left_ms <= 0) {
      if (state == WORK) {
        state = BREAK;
        left_ms = BREAK_MS;
        f4_print("Work done. Break of 5 minutes.");
      } else {
        state = DONE;
        done_at = now;
        f4_print("Break over. Push a key.");
      }
    }
  }

  // the keys
  if (deep_bl) {
    start_work();
  } else if (state == DONE) {
    if (push_bl || push_br || push_fl || push_fr) state = READY;
  } else if (state == READY) {
    if (push_fr) start_work();
  } else if (push_fl) {
    paused = !paused;
  }

  // the lights
  if (state == READY) {
    all_lights(GREEN, 0.0f);
    f4_light(FRONT_RIGHT, GREEN, 0.1f + 0.6f * breathe(now, 4000));
  } else if (state == DONE) {
    bool on = (now - done_at) % 800 < 400;
    all_lights(BLUE, on ? 1.0f : 0.0f);
  } else if (state == BREAK) {
    if (paused) all_lights(YELLOW, 0.5f);
    else all_lights(BLUE, 0.08f + 0.92f * breathe(now, 5000));
  } else {
    float quarters = (float)left_ms / (float)(WORK_MS / 4);  // 4 down to 0
    for (int i = 0; i < F4_KEYS; i++) {
      float level = quarters - (float)(3 - i);
      level = fminf(fmaxf(level, 0.0f), 1.0f);
      if (level > 0.0f) level = 0.05f + 0.95f * level;  // still visible when almost gone
      f4_light(order[i], paused ? YELLOW : GREEN, level);
    }
  }
}
```

What each key does:
- **Front right:** starts 25 minutes of work (it breathes green while the timer is ready).
- **Front left:** pauses and goes on, in work and in the break. The lights that are on turn yellow.
- **Back left, pressed deep (3 mm):** starts a new 25 minutes of work at any time. A normal press does nothing.
- **Back right, held:** time goes faster, from normal speed to 300 times at 3.3 mm.
- **After the break:** the lights blink blue. Any key stops this, and front right then starts the next round.

The lights go out clockwise, starting back left. Each one stands for 6¼ minutes.
