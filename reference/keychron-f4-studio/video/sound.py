# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Tim Samshuijzen
#
# sound.py - python sound.py take sound.wav: clicks and keys at the moments of the film, and quiet chords. All sound is
# calculated here; there are no recordings.
import sys, json, numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
SR = 48000; F = json.load(open(sys.argv[1]+'/film.json')); END = len(F['frames'])/F['fps']; N = int(END*SR); rng = np.random.default_rng(4)
near, bed = np.zeros((N+SR*4, 2)), np.zeros((N+SR*4, 2))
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
    m = more[0] if more else {}; j = 1+rng.normal(0, .035); fr = F['frames'][min(len(F['frames'])-1, int(t*60))]; x = fr['x']; pan = (x/W-.5 if x < 1636 else (x-1736)/1120-.5)*.5   # the second window is the AI chat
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
for c in F['cues']:
    if c.get('name') == 'f4 in': air(c['t']+.05, .95, .055)
    if c.get('name') == 'f4 out': air(c['t'], .6, .035, False)
    if c.get('name') in ('to chat', 'to page'): air(c['t']+.2, 1.6, .03, c['name'] == 'to chat')
    if c.get('name') == 'f4 full': air(c['t'], 2.3, .075)
full = [c['t'] for c in F['cues'] if c.get('name') == 'f4 full'][0]; title = [c['t'] for c in F['cues'] if c.get('name') == 'title'][0]
# ---- The chords: 84 beats a minute, a chord for each 8 beats ----
B = 60/84; hz = lambda m: 440*2**((m-69)/12)
CH = [[38, 57, 61, 64, 66], [35, 54, 57, 62, 66], [31, 55, 59, 62, 66], [33, 52, 57, 59, 64]]   # Dmaj9, Bm7, Gmaj7, A sus2/6
def pad(m, d, bright):
    t = np.arange(int(SR*(d+1.6)))/SR; x = np.zeros((len(t), 2))
    for c, det in enumerate((-.0016, .0016)):
        for h in range(1, 7): x[:, c] += np.sin(2*np.pi*hz(m)*(1+det)*h*t+rng.random()*6.28)*bright**(h-1)/h
    e = np.minimum(1, t/1.3)**1.5*np.minimum(1, np.maximum(0, (d+1.6-t)/1.9))**1.5; return x*e[:, None]
def pluck(m, v):   # an electric piano: a sine that bends another one
    t = np.arange(int(SR*2.6))/SR; f = hz(m); x = np.sin(2*np.pi*f*t+1.1*v*np.exp(-t/.35)*np.sin(2*np.pi*f*t))*np.exp(-t/.85)+.12*np.sin(2*np.pi*4*f*t)*np.exp(-t/.05)
    x *= np.minimum(1, t/.004); x[-4800:] *= np.linspace(1, 0, 4800); return x
bars = int(np.ceil(END/(8*B)))
RIFF = [(0, 3), (1.5, 2), (2.5, 4), (4, 1), (5.5, 3), (6.5, 2)]
for b in range(bars):
    c = CH[b % 4]; t = b*8*B; late = t > full-3
    for i, m in enumerate(c):
        x = pad(m, 8*B, .42 if late else .33); k = int(t*SR); e = min(len(bed), k+len(x)); bed[k:e] += x[:e-k]*(.040 if i else .046)
    if b >= 1:
        for (beat, i) in RIFF if b % 2 == 0 or late else RIFF[::2]: put(bed, t+beat*B, pluck(c[i]+12, .6), .060*(1.25 if late else 1), .35*np.sin(b*2.1+beat))
# ---- A small room, and the mix ----
ir = rng.normal(0, 1, (int(SR*1.9), 2)); tt = np.arange(len(ir))/SR; ir = np.stack([low(ir[:, c], 5200) for c in (0, 1)], -1)*np.exp(-tt/.38)[:, None]; ir[:int(.012*SR)] = 0; ir /= np.sqrt((ir**2).sum(0))
wet = lambda x: np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in (0, 1)], -1)
# the bed goes down a little when something is heard near
env = np.abs(near).max(1); env = low(np.maximum(env, 0), 6, 1); duck = 1-.35*np.clip(env/.03, 0, 1)
bed = np.stack([low(bed[:, c], 3800) for c in (0, 1)], -1); bed = (bed+.35*wet(bed))*duck[:, None]
mix = (near+.10*wet(near))*1.45+bed*.60
t = np.arange(len(mix))/SR; mix *= (np.minimum(1, t/.8)**.7*np.clip((END-t)/1.3, 0, 1)**1.2)[:, None]; mix = mix[:N]
mix = np.tanh(mix*1.5)/1.5; peak = np.abs(mix).max(); mix *= min(1, .8/peak) if peak > .8 else 1
wavfile.write(sys.argv[2], SR, (mix*32767).astype(np.int16)); r = lambda x: 20*np.log10(np.sqrt((x**2).mean())+1e-9)
print(f'{END:.1f} s, peak {20*np.log10(np.abs(mix).max()):.1f} dB, all {r(mix):.1f} dB, bed {r(bed[:N]*.60):.1f} dB, near {r(near[:N]):.1f} dB')
