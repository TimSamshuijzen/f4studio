```c
// Resolve edit keys
// Back keys: step one frame back or forward. Hold to repeat, deeper is faster (up to 40 frames a second).
// Front left: press to cut (Ctrl+B), press deep to undo (Ctrl+Z). Front right: play and stop (space).

#include "f4.h"

#define PRESS 1.7f          // mm, a normal press
#define DEEP 3.0f           // mm, a deep press
#define FULL_SPEED 3.3f     // mm, the fastest repeat
#define REPEAT_DELAY 300    // ms, a key held this long starts to repeat
#define SLOW_RATE 5.0f      // frames a second at a normal press
#define FAST_RATE 40.0f     // frames a second at full depth
#define FLASH 150           // ms, the white flash after a cut

static float clamp01(float x) {
  return fminf(fmaxf(x, 0.0f), 1.0f);
}

// a back key: one arrow tap at once, then repeats while it is held
static void step_key(int key, int code) {
  static uint32_t pressed_at[F4_KEYS], last_tap[F4_KEYS];
  uint32_t now = f4_ms();

  if (f4_pushed(key, PRESS)) {
    f4_tap(code);
    pressed_at[key] = now;
    last_tap[key] = now;
  } else if (f4_down(key) && now - pressed_at[key] >= REPEAT_DELAY) {
    float depth = clamp01((f4_travel(key) - PRESS) / (FULL_SPEED - PRESS));
    float rate = SLOW_RATE + (FAST_RATE - SLOW_RATE) * depth;
    if ((float)(now - last_tap[key]) >= 1000.0f / rate) {
      f4_tap(code);
      last_tap[key] = now;
    }
  }
}

// dim at rest, brighter the deeper the key is
static void show(int key, int colour) {
  float depth = clamp01((f4_travel(key) - 0.3f) / (FULL_SPEED - 0.3f));
  f4_light(key, colour, 0.12f + 0.88f * depth);
}

void loop(void) {
  static int cut_state = 0;        // 0: up, 1: pressed, not yet deep, 2: undo sent
  static uint32_t cut_at = 0;
  static bool flash = false;

  step_key(BACK_LEFT, KEY_LEFT);
  step_key(BACK_RIGHT, KEY_RIGHT);

  // front left: the cut waits until the key comes up, so a deep press only undoes
  if (cut_state == 0 && f4_down(FRONT_LEFT)) cut_state = 1;
  if (cut_state == 1 && f4_travel(FRONT_LEFT) >= DEEP) {
    f4_tap(CTRL + KEY_Z);
    cut_state = 2;
  }
  if (cut_state != 0 && !f4_down(FRONT_LEFT)) {
    if (cut_state == 1) {
      f4_tap(CTRL + KEY_B);
      cut_at = f4_ms();
      flash = true;
    }
    cut_state = 0;
  }
  if (flash && f4_ms() - cut_at >= FLASH) flash = false;

  // front right: play and stop
  if (f4_pushed(FRONT_RIGHT, PRESS)) f4_tap(KEY_SPACE);

  show(BACK_LEFT, BLUE);
  show(BACK_RIGHT, GREEN);
  if (flash) f4_light(FRONT_LEFT, WHITE, 1.0f);
  else show(FRONT_LEFT, cut_state == 2 ? RED : ORANGE);
  show(FRONT_RIGHT, PURPLE);
}
```

What each key does:
- Back left (blue): one frame back. Hold to repeat, deeper is faster, up to 40 frames a second.
- Back right (green): the same, forward.
- Front left (orange): press and let go to cut at the playhead (white flash). Press deep to undo (turns red), with no cut.
- Front right (purple): play and stop.

The repeat starts after holding for 0.3 seconds, so a short press is exactly one frame. Click in the Resolve timeline first so it gets the keys.
