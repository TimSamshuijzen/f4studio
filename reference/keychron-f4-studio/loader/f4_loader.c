// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// f4_loader.c - runs the programs of Keychron F4 Studio on the F4.
//
// The page sends a program over the raw HID connection that VIA uses too. The F4 runs it from RAM, until it is unplugged
// or the page stops it. A program can also be kept in flash: then it starts when the F4 is plugged in, unless
// the front right key is down at that moment. While a program runs, the normal key layout and lights are off.
//
// All messages are 32 bytes: 0xF4, a command, and the rest. All commands except F4_DATA have an answer: the
// same two bytes, and the result.

#include QMK_KEYBOARD_H
#include "analog_matrix.h"
#include "f4_link.h"
#include "f4_sandbox.h"
#include "qmk_midi.h"
#include "raw_hid.h"
#include "usb_endpoints.h"
#include "usb_main.h"
#include "via.h"

enum { F4_STATUS = 1, F4_BEGIN, F4_DATA, F4_START, F4_STOP, F4_FORGET, F4_TEXT };
#define F4_VERSION 1
#define F4_LEVEL 3  // 0: the first Studio firmware, 1: also sends MIDI, 2: also receives it, 3: also measures the depth finer

// ---- Flash. The firmware is below KEPT, and QMK keeps its settings in the last 6 KB. ----

#define KEPT 0x20000             // the kept program: this heading, and then the program
#define KEPT_MAGIC 0x4B503446    // "F4PK"
#define NUMBERS 0x2F000          // the numbers of f4_save(): one sector with records
#define SECTOR 2048

typedef struct { uint32_t magic, size, crc, spare; } kept_t;
typedef struct { uint32_t id; int32_t saved[16]; uint32_t crc; } record_t;

#define RECORDS (SECTOR / sizeof(record_t))
#define FLASH_DRIVER ((BaseFlash *)&EFLD1)
#define FLASH_AT(offset) ((const void *)(flashGetDescriptor(FLASH_DRIVER)->address + (offset)))
#define kept ((const kept_t *)FLASH_AT(KEPT))
#define kept_program ((const f4_link_t *)(kept + 1))
#define records ((const record_t *)FLASH_AT(NUMBERS))

_Static_assert(KEPT + sizeof(kept_t) + F4_PROGRAM_SIZE <= NUMBERS, "no room for the kept program");

static uint32_t crc32(const void *data, uint32_t size) {
    uint32_t crc = ~0U;
    for (const uint8_t *byte = data; size--; byte++) {
        crc ^= *byte;
        for (int bit = 0; bit < 8; bit++) crc = crc >> 1 ^ (crc & 1 ? 0xEDB88320 : 0);
    }
    return ~crc;
}

static bool erase_flash(uint32_t offset, uint32_t size) {
    for (uint32_t sector = offset / SECTOR; sector * SECTOR < offset + size; sector++) {
        if (flashStartEraseSector(FLASH_DRIVER, sector) != FLASH_NO_ERROR || flashWaitErase(FLASH_DRIVER) != FLASH_NO_ERROR) return false;
    }
    return true;
}

static bool write_flash(uint32_t offset, const void *data, uint32_t size) {
    return flashProgram(FLASH_DRIVER, offset, size, data) == FLASH_NO_ERROR && !memcmp(FLASH_AT(offset), data, size);
}

static bool has_kept;

static bool check_kept(void) {
    return kept->magic == KEPT_MAGIC && kept->size <= F4_PROGRAM_SIZE && kept->crc == crc32(kept_program, kept->size);
}

static bool keep(const void *program, uint32_t size, uint32_t crc) {
    const kept_t heading = {KEPT_MAGIC, size, crc, 0};
    eflStart(&EFLD1, NULL);
    // The heading goes last: without it, a program that is only half there does not count.
    has_kept = erase_flash(KEPT, sizeof heading + size) && write_flash(KEPT + sizeof heading, program, size) && write_flash(KEPT, &heading, sizeof heading);
    eflStop(&EFLD1);
    return has_kept;
}

static void forget(void) {
    eflStart(&EFLD1, NULL);
    erase_flash(KEPT, sizeof(kept_t));
    eflStop(&EFLD1);
    has_kept = false;
}

// ---- The program ----

enum { STOPPED, RUNNING, CRASHED, HANGS };
#define program ((f4_link_t *)F4_PROGRAM)

static uint8_t  state;
static bool     lights_were_on;
static uint32_t step_time;  // of the last step, in ms

// The text of f4_print(), until the page asks for it. When it is full, the oldest lines go.
static char     text[2048];
static uint16_t text_first, text_count;
static bool     text_lost;

static char take_character(void) {
    char character = text[text_first];
    text_first = (text_first + 1) % sizeof text;
    text_count--;
    return character;
}

static void take_text(void) {
    uint32_t length = MIN(program->text_length, sizeof program->text);
    if (program->text_lost) text_lost = true;
    while (text_count + length > sizeof text) {
        while (take_character() != '\n' && text_count) {}
        text_lost = true;
    }
    for (uint32_t i = 0; i < length; i++) text[(text_first + text_count++) % sizeof text] = program->text[i];
    program->text_length = 0;
    program->text_lost   = false;
}

// The numbers of f4_save(). A record has all 16, and the last one of a program counts.
static int32_t  numbers[16];
static uint32_t numbers_id, numbers_time;
static bool     numbers_new;

static const record_t *find_record(uint32_t id) {
    for (int i = RECORDS - 1; i >= 0; i--)
        if (records[i].id == id && records[i].crc == crc32(&records[i], offsetof(record_t, crc))) return &records[i];
    return NULL;
}

static bool is_blank(const record_t *record) {
    for (uint32_t i = 0; i < sizeof *record / 4; i++)
        if (((const uint32_t *)record)[i] != ~0U) return false;
    return true;
}

static void write_numbers(void) {
    if (!numbers_new) return;
    numbers_new  = false;
    numbers_time = timer_read32();
    record_t record = {.id = numbers_id};
    memcpy(record.saved, numbers, sizeof numbers);
    record.crc = crc32(&record, offsetof(record_t, crc));

    uint32_t place = RECORDS;
    while (place && is_blank(&records[place - 1])) place--;
    eflStart(&EFLD1, NULL);
    if (place == RECORDS) {  // full: only the numbers of the kept program stay
        const record_t *other = has_kept && kept_program->id != numbers_id ? find_record(kept_program->id) : NULL;
        record_t        copy;
        if (other) copy = *other;
        erase_flash(NUMBERS, SECTOR);
        place = 0;
        if (other) write_flash(NUMBERS + place++ * sizeof copy, &copy, sizeof copy);
    }
    write_flash(NUMBERS + place * sizeof record, &record, sizeof record);
    eflStop(&EFLD1);
}

// ---- MIDI. The computer takes one packet at a time. When no program there listens, it takes none: then the F4 forgets
// what waits. It remembers which notes are on at the computer, so that it can always stop them. ----

extern usb_endpoint_in_t  usb_endpoints_in[USB_ENDPOINT_IN_COUNT];  // of QMK
extern usb_endpoint_out_t usb_endpoints_out[USB_ENDPOINT_OUT_COUNT];

#define MIDI_PACKET 15  // messages. Not 16: after a full packet of 64 bytes, USB needs an empty one
#define MIDI_WAITING 256

typedef struct { uint8_t kind, status, data1, data2; } midi_message_t;  // as USB sends it

static midi_message_t midi[MIDI_WAITING];
static uint32_t       midi_first, midi_count;
static uint32_t       midi_notes[16][4];  // for each channel, a bit for each note that is on
static uint16_t       midi_changed;       // the channels with a pedal, a bend and so on
static bool           midi_quiet;         // first stop all notes
static uint32_t       midi_time;          // when the computer was ready for a packet

static void stop_midi(void) {
    midi_count = 0;
    midi_quiet = true;
}

static void take_midi(void) {
    for (uint32_t i = 0; i < MIN(program->midi_count, F4_MIDI); i++) {
        const uint8_t *message = program->midi[i], status = message[0];
        if (status < 0x80 || (status >= 0xF0 && status < 0xF8)) continue;  // only for a channel, or the clock
        if (midi_count == MIDI_WAITING) stop_midi();
        midi[(midi_first + midi_count++) % MIDI_WAITING] = (midi_message_t){status >> 4, status, message[1] & 127, message[2] & 127};
    }
    program->midi_count = 0;
}

static void send_midi(void) {
    usb_endpoint_in_t *endpoint = &usb_endpoints_in[USB_ENDPOINT_IN_MIDI];
    if (!usb_endpoint_in_is_inactive(endpoint)) {
        if (timer_elapsed32(midi_time) > 100) stop_midi();
        return;
    }
    midi_time = timer_read32();

    midi_message_t packet[MIDI_PACKET];
    uint32_t       size = 0;
    if (midi_quiet) {
        for (uint32_t note = 0; note < 16 * 128 && size < MIDI_PACKET; note++) {
            uint32_t *notes = &midi_notes[note / 128][note % 128 / 32], bit = 1U << note % 32;
            if (*notes & bit) packet[size++] = (midi_message_t){0x8, 0x80 | note / 128, note % 128, 0};
            *notes &= ~bit;
        }
        for (uint32_t channel = 0; channel < 16 && size < MIDI_PACKET; channel++) {
            if (midi_changed & 1U << channel) packet[size++] = (midi_message_t){0xB, 0xB0 | channel, 121, 0};  // reset all controllers
            midi_changed &= ~(1U << channel);
        }
        midi_quiet = size == MIDI_PACKET;  // then there can be more
    }
    while (!midi_quiet && midi_count && size < MIDI_PACKET) {
        midi_message_t message = packet[size++] = midi[midi_first];
        midi_first = (midi_first + 1) % MIDI_WAITING;
        midi_count--;
        uint32_t channel = message.status & 15, *notes = &midi_notes[channel][message.data1 / 32], bit = 1U << message.data1 % 32;
        if (message.kind == 0x9 && message.data2) *notes |= bit;
        else if (message.kind == 0x8 || message.kind == 0x9) *notes &= ~bit;
        else if (message.kind != 0xC && message.kind != 0xF) midi_changed |= 1U << channel;
    }
    if (size) usb_endpoint_in_send(endpoint, (const uint8_t *)packet, size * sizeof *packet, TIME_IMMEDIATE, false);
}

// Messages from the computer. What does not fit in this step stays in the USB buffers, and when those are full, the
// computer waits. Without a program that hears them, they are read and forgotten, so that the computer never waits long.
static bool hears_midi;

static void hear_midi(void) {
    midi_message_t message;
    uint8_t        count = 0;
    for (int i = 0; i < F4_MIDI && usb_endpoint_out_receive(&usb_endpoints_out[USB_ENDPOINT_OUT_MIDI], (uint8_t *)&message, sizeof message, TIME_IMMEDIATE); i++) {
        if (message.status < 0x80 || (message.status >= 0xF0 && message.status < 0xF8)) continue;  // only for a channel, or the clock
        if (!hears_midi) continue;
        uint8_t *to = program->midi_in[count++];
        to[0] = message.status;
        to[1] = message.data1 & 127;
        to[2] = message.data2 & 127;
    }
    if (hears_midi) program->midi_in_count = count;
}

void keyboard_post_init_user(void) { midi_device_set_pre_input_process_func(&midi_device, NULL); }  // QMK does not read them

static void send_keys(uint8_t modifiers, const uint8_t keys[6]) {
    report_keyboard_t report = {.mods = modifiers};
    if (keys) memcpy(report.keys, keys, 6);
    host_keyboard_send(&report);
}

static void send_mouse(uint8_t buttons, int8_t right, int8_t down, int8_t scroll) {
    report_mouse_t report = {.buttons = buttons, .x = right, .y = down, .v = -scroll};
    host_mouse_send(&report);
}

static void stop(uint8_t new_state) {
    if (state == RUNNING) {
        hears_midi = false;
        send_keys(0, NULL);
        host_consumer_send(0);
        send_mouse(0, 0, 0, 0);
        stop_midi();
        clear_keyboard();
        if (!lights_were_on) rgb_matrix_disable_noeeprom();
        write_numbers();
    }
    state = new_state;
}

static void run(void (*function)(void)) {
    f4_result_t result = f4_sandbox_run(function);
    take_text();
    if (result != F4_RETURNED) {
        stop(result == F4_HANGS ? HANGS : CRASHED);
        return;
    }
    uint32_t news = program->news;
    program->news = 0;
    if (news & F4_NEW_KEYS) send_keys(program->modifiers, program->keys);
    if (news & F4_NEW_MEDIA) host_consumer_send(program->media);
    if (news & F4_NEW_MOUSE) send_mouse(program->buttons, program->right, program->down, program->scroll);
    if (news & F4_NEW_MIDI) take_midi();
    if (news & F4_NEW_SAVED) {
        memcpy(numbers, program->saved, sizeof numbers);
        numbers_new = true;
    }
}

static void start(uint32_t size) {
    memset((char *)program + size, 0, F4_PROGRAM_SIZE - size);
    program->random = DWT->CYCCNT ^ timer_read32() << 16;
    const record_t *record = find_record(program->id);
    if (record) memcpy(program->saved, record->saved, sizeof program->saved);
    numbers_id = program->id;
    text_count = 0;
    text_lost  = false;

    clear_keyboard();
    hears_midi     = program->news & F4_HEARS_MIDI;
    lights_were_on = rgb_matrix_is_enabled();
    if (!lights_were_on) rgb_matrix_enable_noeeprom();
    state = RUNNING;
    step_time  = timer_read32();
    run(program->start);
}

void sensors_get_travels(float travels[4]);  // in sensors.c

static void measure(float travels[4]) {
    sensors_get_travels(travels);
    for (int key = 0; key < 4; key++) {
        if (travels[key] >= BOTTOM_DEAD_ZONE / 10.0f) travels[key] = FULL_TRAVEL_UNIT / 10.0f;  // the sensors stop a little earlier
    }
}

// ---- What QMK calls ----

void housekeeping_task_user(void) {  // all the time
    static bool ready;
    if (USB_DRIVER.state != USB_ACTIVE) {
        step_time = timer_read32();
        return;
    }
    if (!ready && timer_read32() > 1000) {  // just plugged in
        ready    = true;
        has_kept = check_kept();
        float travels[4];
        measure(travels);
        if (state == STOPPED && has_kept && travels[3] < 1) {
            memcpy(program, kept_program, kept->size);
            start(kept->size);
        }
    }
    uint32_t now = timer_read32();
    if (now - step_time > 20) step_time = now - 20;  // the F4 was busy: that time does not count for the program
    while (state == RUNNING && step_time != now && timer_elapsed32(now) < 20) {
        step_time++;
        measure(program->travel);
        hear_midi();
        run(program->step);
    }
    if (state != RUNNING) hear_midi();
    send_midi();
    if (numbers_new && timer_elapsed32(numbers_time) > 10000) write_numbers();  // the flash wears out by writing
}

bool pre_process_record_user(uint16_t keycode, keyrecord_t *record) { return state != RUNNING; }

bool rgb_matrix_indicators_user(void) {
    if (state != RUNNING) return true;
    for (int key = 0; key < 4; key++) {
        uint32_t light = program->light[key], level = light >> 24;
        rgb_matrix_set_color(key, (light >> 16 & 255) * level / 255, (light >> 8 & 255) * level / 255, (light & 255) * level / 255);
    }
    return false;
}

static uint32_t word_at(const uint8_t *data) { return data[0] | data[1] << 8 | data[2] << 16 | (uint32_t)data[3] << 24; }

bool keychron_via_command_kb(uint8_t src, uint8_t *data, uint8_t length);  // Keychron's own, renamed by loader.patch

bool via_command_kb(uint8_t src, uint8_t *data, uint8_t length) {
    if (data[0] != 0xF4) return keychron_via_command_kb(src, data, length);
    switch (data[1]) {
        case F4_STATUS:
            data[2] = F4_VERSION;
            data[3] = state;
            data[4] = has_kept;
            data[5] = text_count > 0;
            data[6] = text_lost;
            data[7] = F4_LEVEL;
            memcpy(&data[8], &f4_crash_cause, 4);
            memcpy(&data[12], &f4_crash_address, 4);
            text_lost = false;
            break;
        case F4_BEGIN:
            stop(STOPPED);
            break;
        case F4_DATA: {  // 28 bytes of the program. data[2] and data[3]: which 28
            uint32_t offset = (data[2] | data[3] << 8) * 28;
            if (state != RUNNING && offset + 28 <= F4_PROGRAM_SIZE) memcpy((char *)program + offset, &data[4], 28);
            return true;
        }
        case F4_START: {  // the size, the CRC-32, and 1 to keep it. The answer is 0, 1: it did not arrive well, or 2: not kept
            uint32_t size = word_at(&data[4]), crc = word_at(&data[8]);
            bool     good = state != RUNNING && size >= sizeof(f4_link_t) && size <= F4_PROGRAM_SIZE && size % 4 == 0;
            good          = good && program->magic == F4_MAGIC && crc32(program, size) == crc;
            data[2]       = !good ? 1 : data[12] == 1 && !keep(program, size, crc) ? 2 : 0;
            if (good) start(size);
            break;
        }
        case F4_STOP:
            stop(STOPPED);
            break;
        case F4_FORGET:
            forget();
            break;
        case F4_TEXT:
            for (data[2] = 0; data[2] < 29 && text_count; data[2]++) data[3 + data[2]] = take_character();
            break;
        default:
            data[1] = 0xFF;
    }
    raw_hid_send(data, length);
    return true;
}
