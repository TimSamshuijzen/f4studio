```c
// Green Light Reflex
// Push the green key before its light fades out. Do not touch a red key.
// Each hit makes the game faster. You have three lives.
// The score and the best score go to the Output panel.

#include "f4.h"

#define BEST_SLOT   0
#define PRESS_MM    1.7f   // a normal press
#define TOUCH_MM    0.5f   // on a red key, this already counts
#define FAINT       0.06f  // the light of the other keys during a game
#define START_MS    1000   // time to get ready
#define FLASH_MS    500    // the red flash after a mistake
#define OVER_MS     3000   // the show at the end of a game

enum { WAITING, STARTING, GAP, TARGET, FLASH, OVER };

static int state = WAITING;
static uint32_t since;       // when this state started
static int length;           // how long this state takes, in ms
static int score, lives, best;
static int target;           // the key that is lit
static bool red;             // the lit key is red
static int hit_key;          // the key of the last hit, or -1
static bool new_best;

static void go(int next, int ms) {
  state = next;
  since = f4_ms();
  length = ms;
}

static void all_lights(int colour, float level) {
  for (int k = 0; k < F4_KEYS; k++) f4_light(k, colour, level);
}

// 1 at the first hit, and closer to 0 with each hit
static float slowness(void) {
  return powf(0.94f, (float)score);
}

static void next_gap(void) {
  int ms = 250 + (int)(400 * slowness()) + f4_random(150 + (int)(350 * slowness()));
  go(GAP, ms);
}

static void mistake(void) {
  lives--;
  hit_key = -1;
  go(FLASH, FLASH_MS);
}

static void game_over(void) {
  new_best = score > best;
  if (new_best) {
    best = score;
    f4_save(BEST_SLOT, best);
  }
  f4_print("Score: %d   Best: %d%s", score, best, new_best ? "   (new best!)" : "");
  go(OVER, OVER_MS);
}

// Lights a key that no finger is on. If there is none, it tries again later.
static void new_target(void) {
  int free_keys[F4_KEYS];
  int count = 0;
  for (int k = 0; k < F4_KEYS; k++)
    if (f4_travel(k) < TOUCH_MM) free_keys[count++] = k;
  if (count == 0) return;

  bool was_red = red;
  target = free_keys[f4_random(count)];
  red = score >= 2 && !was_red && f4_random(4) == 0;  // never two red in a row

  int ms = 450 + (int)(1150 * slowness());
  if (red) ms = 600 + (int)(600 * slowness());
  hit_key = -1;
  go(TARGET, ms);
}

void setup(void) {
  best = f4_load(BEST_SLOT);
}

void loop(void) {
  uint32_t now = f4_ms();
  int passed = (int)(now - since);

  bool pressed[F4_KEYS];
  bool any = false, wrong = false;
  for (int k = 0; k < F4_KEYS; k++) {
    pressed[k] = f4_pushed(k, PRESS_MM);
    if (pressed[k]) any = true;
    if (pressed[k] && k != target) wrong = true;
  }
  bool touched = false;
  for (int k = 0; k < F4_KEYS; k++)
    if (f4_pushed(k, TOUCH_MM) && k == target) touched = true;

  switch (state) {
    case WAITING: {
      // a slow blue wave that goes round the square
      static const float place[F4_KEYS] = { 0.0f, 0.25f, 0.75f, 0.5f };
      float turn = (float)(now % 3200) / 3200.0f;
      for (int k = 0; k < F4_KEYS; k++) {
        float wave = 0.5f + 0.5f * sinf(2.0f * (float)M_PI * (turn - place[k]));
        f4_light(k, BLUE, 0.04f + 0.7f * wave * wave);
      }
      if (any) {
        score = 0;
        lives = 3;
        red = false;
        hit_key = -1;
        go(STARTING, START_MS);
      }
      break;
    }

    case STARTING:
      // all white, going down: get ready
      all_lights(WHITE, FAINT + 0.8f * (1.0f - (float)passed / length));
      if (passed >= length) next_gap();
      break;

    case GAP:
      all_lights(WHITE, FAINT);
      if (hit_key >= 0 && passed < 120) f4_light(hit_key, CYAN, 1.0f);
      if (any) mistake();
      else if (passed >= length) new_target();
      break;

    case TARGET:
      all_lights(WHITE, FAINT);
      if (red) {
        f4_light(target, RED, 1.0f);
        if (touched || wrong) mistake();
        else if (passed >= length) next_gap();         // well left alone
      } else {
        f4_light(target, GREEN, 1.0f - (float)passed / length);
        if (wrong || passed >= length) mistake();      // wrong key, or too late
        else if (pressed[target]) {
          score++;
          hit_key = target;
          next_gap();
        }
      }
      break;

    case FLASH:
      all_lights(RED, 1.0f);
      if (passed >= length) {
        if (lives > 0) next_gap();
        else game_over();
      }
      break;

    case OVER:
      if (new_best) {
        // a rainbow that turns
        for (int k = 0; k < F4_KEYS; k++)
          f4_light(k, f4_hue(fmodf(passed / 800.0f + k * 0.25f, 1.0f)), 1.0f);
      } else {
        // three slow red breaths
        float breath = 0.5f - 0.5f * cosf(2.0f * (float)M_PI * passed / 1000.0f);
        all_lights(RED, 0.05f + 0.8f * breath);
      }
      if (passed >= length) go(WAITING, 0);
      break;
  }
}
```

All four keys do the same job. Which one matters depends on its light.

- **Blue wave:** push any key to start. All keys glow white and dim while you get ready.
- **Green key:** push it (a normal press) before its light is gone.
- **Red key:** do not touch it. Even a light touch of 0.5 mm counts. Wait until it goes out.
- **Any other key:** pushing it costs a life, also between two targets. All keys flash red.
- **Game over:** red breathing, or a rainbow for a new best score. The blue wave then returns.

The keys send nothing to the computer. The score and best score appear in the Output panel.
