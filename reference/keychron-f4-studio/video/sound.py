# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Tim Samshuijzen
#
# sound.py - python sound.py take sound.wav: clicks and keys at the moments of the film, and quiet, slow music. All sound is
# calculated here; there are no recordings.
import sys, json, numpy as np
from scipy.signal import butter, sosfilt, fftconvolve, resample_poly
from scipy.io import wavfile
SR = 48000; F = json.load(open(sys.argv[1]+'/film.json', encoding='utf8')); END = len(F['frames'])/F['fps']; N = int(END*SR); rng = np.random.default_rng(4)
near = np.zeros((N+SR*4, 2))
def band(x, lo, hi, order=2): return sosfilt(butter(order, [lo, hi], 'band', fs=SR, output='sos'), x)
def low(x, f, order=2): return sosfilt(butter(order, f, fs=SR, output='sos'), x)
def put(buf, t, x, gain, pan=0.):
    i = int(t*SR); a = (pan+1)*np.pi/4; x = np.stack([x*np.cos(a), x*np.sin(a)], -1)*gain*1.414
    if i < 0 or i >= len(buf): return
    e = min(len(buf), i+len(x)); buf[i:e] += x[:e-i]
def tick(f, decay, length=.05, body=0, bodydecay=.02, noise=1.):   # a small noise, and the body that it makes sound
    t = np.arange(int(SR*length))/SR; n = band(rng.normal(0, 1, len(t)), f*.6, min(f*1.7, 20000))*np.exp(-t/decay)*noise
    if body: n = n + np.sin(2*np.pi*body*t*(1-.06*t/length))*np.exp(-t/bodydecay)*.9
    n *= np.minimum(1, t/.0006); n[-240:] *= np.linspace(1, 0, 240); return n/np.abs(n).max()
W = 1536
for (t, name, *more) in F['sounds']:
    m = more[0] if more else {}; j = 1+rng.normal(0, .035); fr = F['frames'][min(len(F['frames'])-1, int(t*60))]; x = fr['x']; pan = (x/W-.5 if x < 1700 else (x-1916)/1120-.5)*.5   # the second window is the AI chat
    if name == 'click': put(near, t, tick(2600*j, .0035, .04, 420*j, .006), .20, pan)
    elif name == 'unclick': put(near, t, tick(3400*j, .0028, .03, 610*j, .004), .11, pan)
    elif name == 'type': put(near, t, tick(1900*j*(1+.25*rng.random()), .006, .06, 235*j, .011, .8), .105*(.8+.4*rng.random()), -.12+.2*rng.random())
    elif name == 'space': put(near, t, tick(1250*j, .008, .07, 165*j, .016, .7), .13, 0)
    elif name == 'ai': put(near, t, tick(3900*j*(1+.2*rng.random()), .0022, .02), .011*(.5+rng.random()), .1*rng.normal())   # the AI writes: very quiet
    elif name == 'thock-soft': put(near, t, tick(1500*j, .007, .08, 190*j, .018, .6), .15, pan)
    elif name == 'thack-soft': put(near, t, tick(2300*j, .005, .05, 330*j, .008, .7), .08, pan)
    elif name == 'thock': put(near, t, tick(1050*j, .010, .14, 138*j*(1+.06*m['key']), .030, .55), .34, [-.18, .18, -.18, .18][m['key']])
    elif name == 'thack': put(near, t, tick(1900*j, .007, .07, 270*j, .012, .7), .15, [-.18, .18, -.18, .18][m['key']])
def air(t, d, gain, up=True):  # the F4 comes and goes
    n = int(d*SR); x = rng.normal(0, 1, n); k = np.linspace(0, 1, n); lo, hi = low(x, 420), band(x, 500, 2400); mix = k if up else 1-k
    put(near, t, (lo*(1-mix)*2.2+hi*mix*.8)*np.sin(np.pi*k)**1.6, gain)
def rub(t, d, lo, hi, gain, pan=0.):   # two things that slide along each other: small grains of noise, close together
    n = int(d*SR); x = band(rng.normal(0, 1, n)*np.repeat(rng.random(n//90+1)**3, 90)[:n], lo, hi)
    put(near, t, x/np.abs(x).max()*np.sin(np.pi*np.linspace(0, 1, n))**.7, gain, pan)
at = {c['name']: c['t'] for c in F['cues'] if 'name' in c}
for c in F['cues']:
    if c.get('f4') == 'pip' and c['d'] < 1: air(c['t']+.05, .95, .055)
    if c.get('f4') == 'pip' and c['d'] > 1 and 'view' not in c: air(c['t'], c['d'], .03, False)
    if c.get('f4') == 'gone': air(c['t'], .6, .035, False)
    if c.get('f4') == 'button' and c['d']: air(c['t'], c['d'], .05, False)
    if c.get('f4') == 'side': air(c['t'], 1.5, .045, False)
    if c.get('name') in ('to chat', 'to page'): air(c['t']+.2, 1.6, .03, c['name'] == 'to chat')
way = [c for c in F['cues'] if 'f4' in c]
for one, c in zip(way, way[1:]):
    if c['f4'] == 'full' and c['d'] and one['f4'] != 'hole': air(c['t'], c['d'], .07)
# the plug and the toothpick
heard = {f'{move} {what}': at[move]+s for move, one in json.load(open('layers/moves.json'))['heard'].items() for what, s in one.items()}
rub(heard['unplug pull']-.10, .16, 900, 5200, .16); put(near, heard['unplug pull'], tick(1700, .006, .08, 240, .016, .8), .30); put(near, heard['unplug table'], tick(700, .012, .12, 150, .025, .8), .07)
rub(heard['toothpick plate']-.14, .30, 1600, 7000, .035, .05); put(near, heard['toothpick plate'], tick(2600, .004, .05, 620, .010, .7), .06, .05); put(near, heard['toothpick click'], tick(3300, .0022, .04, 900, .006), .17, .05)
rub(heard['plug click']-.22, .22, 900, 5200, .13); put(near, heard['plug click'], tick(1500, .007, .09, 205, .020, .8), .36)
put(near, heard['away click'], tick(3700, .002, .03, 1050, .005), .09, .05); rub(heard['away click']+.02, .22, 1600, 7000, .03, .05)

# ---- The music: slow chords that flow into each other. It has no beat, and no tone in it starts suddenly ----
HALF = SR//2; bed = np.zeros((N//2+HALF*12, 2))   # it has no high tones, so half of the samples are enough
hz = lambda m: 440*2**((m-69)/12)
soft = lambda x: np.sin(np.pi/2*np.clip(x, 0, 1))**2
def add(t, x, gain): i = int(t*HALF); bed[i:i+len(x)] += x*gain
def tone(m, d, bright, rise, fall):   # two voices for each ear, a little out of tune, so the sound is never still
    t = np.arange(int(HALF*d))/HALF; x = np.zeros((len(t), 2)); opens = .6+.4*np.sin(2*np.pi*(t/rng.uniform(9, 15)+rng.random()))
    for c in (0, 0, 1, 1):
        p = 2*np.pi*(hz(m)*(1+rng.normal(0, .0011))*t+rng.random())+.3*np.sin(2*np.pi*(t/rng.uniform(5, 9)+rng.random()))
        for h in range(1, 6): x[:, c] += np.sin(h*p)*(bright*opens)**(h-1)/h
    return x*(soft(t/rise)*soft((d-t)/fall))[:, None]
def breath(m, d, rise, fall):   # noise of which only one tone is left, as wind over a glass
    t = np.arange(int(HALF*d))/HALF; x = sosfilt(butter(1, [hz(m)-.5, hz(m)+.5], 'band', fs=HALF, output='sos'), rng.normal(0, 1, (len(t), 2)), 0)
    return x/x.std()*(soft(t/rise)*soft((d-t)/fall))[:, None]
CH = [[38, 45, 57, 61, 64, 66], [35, 47, 57, 62, 64, 66], [31, 43, 55, 59, 62, 66], [33, 45, 57, 59, 62, 64]]   # Dmaj9, Bm11, Gmaj7, A sus
WORK = [[40, 47, 55, 59, 62, 66], [35, 47, 54, 59, 62, 64], [31, 43, 55, 59, 62, 64], [33, 45, 55, 59, 62, 64]]   # Em9, Bm, G6, A9 sus: while the firmware is installed
FAR = [78, 74, 71, 76]   # a high tone far away, one in each chord
# The parts start with the lights, and with the title. A chord takes about 11 seconds; the next one is there before it is gone
for t0, t1 in zip([0, at['lights'], at['title']], [at['lights'], at['title'], END]):
    n = max(1, round((t1-t0)/11)); d = (t1-t0)/n
    for k in range(n):
        t = t0+k*d; work = at['unplug']-8 < t < at['lights']-1; end = t0 == at['title']; loud = .8 if work else 1.25 if end else 1.; start = max(0, t-2); long = t+d+4-start
        for i, m in enumerate((WORK if work else CH)[k % 4]):
            add(start, tone(m, long, .8 if end else .55 if work else .7, 5., 6.), loud*(.0085, .0065, .0085, .0095, .0095, .0095)[i])
            if i > 2: add(start, breath(m+12, long, 5., 6.), loud*.0052)
        high = FAR[k % 4]; add(t+d*.3, tone(high, d*.7+4, .3, 3.5, 5.), loud*(.0035 if work else .0055)); add(t+d*.3, breath(high+12, d*.7+4, 3.5, 5.), loud*.0036)
for k, m in enumerate((62, 69, 74, 78)): add(at['lights']-.3+.25*k, tone(m, 7-.25*k, .3, 1.1, 5.), .0085)   # the lights of the F4 come on
r = rng.normal(0, 1, (HALF*7, 2)); tt = np.arange(len(r))/HALF; r = np.stack([low(r[:, c], 2600)*np.exp(-tt/1.5) for c in (0, 1)], -1)*soft(tt/.06)[:, None]; r /= np.sqrt((r**2).sum(0))   # a large hall
bed = np.stack([low(bed[:, c], 2600)+.8*fftconvolve(bed[:, c], r[:, c])[:len(bed)] for c in (0, 1)], -1); bed = resample_poly(bed, 2, 1)[:len(near)]

# ---- A small room, and the mix ----
ir = rng.normal(0, 1, (int(SR*1.9), 2)); tt = np.arange(len(ir))/SR; ir = np.stack([low(ir[:, c], 5200) for c in (0, 1)], -1)*np.exp(-tt/.38)[:, None]; ir[:int(.012*SR)] = 0; ir /= np.sqrt((ir**2).sum(0))
wet = lambda x: np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in (0, 1)], -1)
mix = (near+.10*wet(near))*1.4+bed*.9
t = np.arange(len(mix))/SR; mix *= (np.minimum(1, t/.8)**.7*np.clip((END-t)/2.4, 0, 1)**1.2)[:, None]; mix = mix[:N]
mix = np.tanh(mix*1.5)/1.5; peak = np.abs(mix).max(); mix *= min(1, .8/peak) if peak > .8 else 1
wavfile.write(sys.argv[2], SR, (mix*32767).astype(np.int16)); r = lambda x: 20*np.log10(np.sqrt((x**2).mean())+1e-9)
print(f'{END:.1f} s, peak {20*np.log10(np.abs(mix).max()):.1f} dB, all {r(mix):.1f} dB, bed {r(bed[:N]*.9):.1f} dB, near {r(near[:N]*1.4):.1f} dB')
