// SPDX-License-Identifier: GPL-2.0-or-later
#pragma once

/* A MIDI buffer is 512 bytes. The program loader sends one packet at a time, so two buffers are enough. */
#define MIDI_STREAM_IN_CAPACITY 2
#define MIDI_STREAM_OUT_CAPACITY 2
