// Claude Code
// The keys are for Claude Code: stop (back left), switch mode (back right), dictate (front left) and accept (front right).
// The computer tells with MIDI control 20 what Claude does. 1, it works: the lights go around in blue. 2, it waits for you:
// the front right key flashes orange. 3, it is ready: all lights are green, until you press a key.
#include "f4.h"

enum { WORKS = 1, WAITS, READY };

void loop(void) {
  static const int codes[] = {KEY_ESC, SHIFT + KEY_TAB, WIN + KEY_H, KEY_ENTER};
  static const float place[] = {0, 0.25f, 0.75f, 0.5f};  // of each key, when you go around the F4
  static bool seen;  // you pressed a key since the last news from the computer

  int status, number, value;
  while (f4_midi_in(&status, &number, &value)) if (number == 20) seen = false;
  int now = f4_control_in(20);

  for (int key = 0; key < F4_KEYS; key++) {
    f4_key(key, codes[key]);
    if (f4_pushed(key, 1.7f)) seen = true;

    float turn = f4_ms() / 1500.0f + place[key];
    turn -= floorf(turn);
    if (now == WORKS) f4_light(key, BLUE, 0.1f + 0.7f * (1 - turn) * (1 - turn));
    else if (now == WAITS && !seen) f4_light(key, ORANGE, key == FRONT_RIGHT && f4_ms() % 600 < 300 ? 1 : 0);
    else if (now == READY && !seen) f4_light(key, GREEN, 0.6f);
    else f4_light(key, WHITE, 0.1f);
  }
}
