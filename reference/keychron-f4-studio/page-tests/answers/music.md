```c
// Für Elise
// Plays Für Elise by Beethoven as MIDI notes, for a music program on the computer.
// Front left: starts the song from the beginning, and stops it. The song repeats until you stop it.
// Its light flashes green with the music, and pulses slowly in red when the song does not play.
// The other keys do nothing, and their lights are off.

#include "f4.h"

#define STEP_MS 220         // the time of one step: smaller is faster
#define GAP_MS 30           // a note of the right hand stops this long before the next one
#define RIGHT_VELOCITY 62   // how hard the right hand plays: 1 to 127
#define LEFT_VELOCITY 46    // how hard the left hand plays
#define PULSE_MS 3000       // the time of one slow red pulse
#define BAR_STEPS 6

// The notes as MIDI numbers. An s is a sharp: Ds5 is D#5.
enum {
  E2 = 40, G2 = 43, A2 = 45,
  C3 = 48, E3 = 52, G3 = 55, Gs3 = 56, A3 = 57, B3 = 59,
  C4 = 60, E4 = 64, F4 = 65, G4 = 67, Gs4 = 68, A4 = 69, B4 = 71,
  C5 = 72, D5 = 74, Ds5 = 75, E5 = 76, F5 = 77,
  E6 = 88
};

// The bars of the song. 0 is a step without a new note.
static const uint8_t RIGHT[][BAR_STEPS] = {
  // Part A: bars 0 to 7
  {E5, Ds5, E5, B4, D5, C5},
  {A4, 0, 0, C4, E4, A4},
  {B4, 0, 0, E4, Gs4, B4},
  {C5, 0, 0, E4, E5, Ds5},
  {E5, Ds5, E5, B4, D5, C5},
  {A4, 0, 0, C4, E4, A4},
  {B4, 0, 0, E4, C5, B4},
  {A4, 0, 0, 0, E5, Ds5},
  // The other last bar of part A, which goes to part B: bar 8
  {A4, 0, 0, B4, C5, D5},
  // Part B: bars 9 to 14
  {E5, 0, 0, G4, F5, E5},
  {D5, 0, 0, F4, E5, D5},
  {C5, 0, 0, E4, D5, C5},
  {B4, 0, E4, E4, E5, E4},
  {E5, E5, E6, Ds5, E5, Ds5},
  {E5, Ds5, E5, Ds5, E5, Ds5}
};

static const uint8_t LEFT[][BAR_STEPS] = {
  // Part A: bars 0 to 7
  {0, 0, 0, 0, 0, 0},
  {A2, E3, A3, 0, 0, 0},
  {E2, E3, Gs3, 0, 0, 0},
  {A2, E3, A3, 0, 0, 0},
  {0, 0, 0, 0, 0, 0},
  {A2, E3, A3, 0, 0, 0},
  {E2, E3, Gs3, 0, 0, 0},
  {A2, E3, A3, 0, 0, 0},
  // The other last bar of part A: bar 8
  {A2, E3, A3, 0, 0, 0},
  // Part B: bars 9 to 14
  {C3, G3, C4, 0, 0, 0},
  {G2, G3, B3, 0, 0, 0},
  {A2, E3, A3, 0, 0, 0},
  {E2, E3, 0, 0, 0, 0},
  {0, 0, 0, 0, 0, 0},
  {0, 0, 0, 0, 0, 0}
};

// The order of the bars: A, A with the other last bar, B, A.
static const uint8_t ORDER[] = {
  0, 1, 2, 3, 4, 5, 6, 7,
  0, 1, 2, 3, 4, 5, 6, 8,
  9, 10, 11, 12, 13, 14,
  0, 1, 2, 3, 4, 5, 6, 7
};

#define SONG_STEPS ((int)sizeof(ORDER) * BAR_STEPS)

// The song starts with E5 D#5. These are also the last two steps of the last bar, so it starts there.
#define FIRST_STEP (SONG_STEPS - 2)

static bool playing;
static int step;                      // the step that plays now: 0 to SONG_STEPS - 1
static uint32_t step_start;           // when this step started
static int right_note;                // the note of the right hand that sounds now, or 0
static int left_notes[BAR_STEPS];     // the notes of the left hand that sound now
static int left_count;                // how many there are

static void stop_right(void) {
  if (right_note) f4_note_off(right_note);
  right_note = 0;
}

static void stop_left(void) {
  for (int i = 0; i < left_count; i++) f4_note_off(left_notes[i]);
  left_count = 0;
}

// Starts the new notes of this step.
static void play_step(void) {
  int bar = ORDER[step / BAR_STEPS];
  int place = step % BAR_STEPS;

  if (place == 0) stop_left();        // the left hand rings until the end of the bar

  int note = RIGHT[bar][place];
  if (note) {
    stop_right();
    f4_note_on(note, RIGHT_VELOCITY);
    right_note = note;
  }

  note = LEFT[bar][place];
  if (note) {
    f4_note_on(note, LEFT_VELOCITY);
    left_notes[left_count++] = note;
  }
}

static void start_song(uint32_t now) {
  f4_midi(0xC0, 0, 0);                // program change 0: the piano
  playing = true;
  step = FIRST_STEP;
  step_start = now;
  play_step();
}

static void stop_song(void) {
  stop_right();
  stop_left();
  playing = false;
}

static void continue_song(uint32_t now) {
  uint32_t time = now - step_start;
  int next = (step + 1) % SONG_STEPS;

  if (time >= STEP_MS) {
    step = next;
    step_start += STEP_MS;            // not "now", so the song keeps its exact speed
    play_step();
  } else if (time >= STEP_MS - GAP_MS && RIGHT[ORDER[next / BAR_STEPS]][next % BAR_STEPS]) {
    stop_right();                     // a new note comes, so this one stops a little earlier
  }
}

static void show_light(uint32_t now) {
  if (playing) {
    f4_light(FRONT_LEFT, GREEN, step % 2 == 0 ? 1.0f : 0.0f);
  } else {
    float turn = (float)(now % PULSE_MS) / PULSE_MS;
    float wave = 0.5f - 0.5f * cosf(turn * 2.0f * (float)M_PI);
    f4_light(FRONT_LEFT, RED, 0.1f + 0.9f * wave);
  }
}

void setup(void) {
  for (int key = 0; key < F4_KEYS; key++) f4_light(key, WHITE, 0);
}

void loop(void) {
  uint32_t now = f4_ms();

  if (f4_pushed(FRONT_LEFT, 1.7f)) {
    if (playing) stop_song();
    else start_song(now);
  } else if (playing) {
    continue_song(now);
  }

  show_light(now);
}
```

What each key does:

- **Front left:** a press starts Für Elise from the beginning, and the next press stops it at once. The light flashes green while the song plays: on for one step, off for the next. It pulses slowly in red when the song does not play.
- **Back left, back right, front right:** nothing, and their lights are off.

The F4 makes no sound itself. On a real F4, open a music program, choose the F4 as its MIDI input, and use a piano sound. Some music programs ignore the program change, and then you choose the piano there yourself.

To change the speed or how loud each hand plays, change `STEP_MS`, `RIGHT_VELOCITY` and `LEFT_VELOCITY` at the top. I have not compiled or run the program, so if the Output panel shows an error, send me the text.
