# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Tim Samshuijzen
#
# compose.py - the edit: puts the camera, the pointer, the captions and the F4 over the filmed page.
# python compose.py take master.mp4 [from second] [to second] [every nth frame]. With a name that ends in .png: only the
# first of these frames; in .jpg: a sheet with all of them.
import sys, json, os, subprocess, functools, numpy as np
from multiprocessing import Pool
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, median_filter
sys.dont_write_bytecode = True  # no folder with a cache here
import look
TAKE, OUT = sys.argv[1], sys.argv[2]
A, B, STEP = float(sys.argv[3] if len(sys.argv) > 3 else 0), float(sys.argv[4] if len(sys.argv) > 4 else 1e9), int(sys.argv[5] if len(sys.argv) > 5 else 1)
W, H, FPS, D = 1920, 1080, 60, 2.5
F = json.load(open(f'{TAKE}/film.json', encoding='utf8')); FR, CUES = F['frames'], F['cues']; END = len(FR)/FPS
K = 1.07            # how large the page is at zoom 1
PADX, PADY, BAR = 760, 620, 110   # in the pixels of the filmed page (2.5 for each pixel of the page)
WINDOWS = {'page': (0, 1536), 'chat': (1916, 1120)}   # where each window starts, and its width, in pixels of the page. See CHAT in script.js
def ease(x): x = min(1, max(0, x)); return x*x*x*(x*(6*x-15)+10)
def out(x): x = min(1, max(0, x)); return 1-(1-x)**4
def cue(name): return [c['t'] for c in CUES if c.get('name') == name]
def way(t, moves):  # each move is added to the ones before it, so moves can overlap without a jerk: [start, values, how long]
    p = np.array(moves[0][1], float); last = p.copy()
    for t0, to, d in moves[1:]: to = np.array(to, float); p = p + (to-last)*(ease((t-t0)/d) if d else t >= t0); last = to
    return p

# ---- The camera ----
def aim(x, y, z, free=False):  # not much more than the window itself: a small edge around it, and below it room for the caption
    s = z*K; w, h = W/2/s, H/2/s
    if free: return x, y, np.log(s)
    x0, width = WINDOWS['page' if x < 1700 else 'chat']
    x = x0+width/2 if 2*w > width+88 else min(max(x, x0+w-44), x0+width+44-w)
    y = 438 if 2*h > 908+90 else min(max(y, h-68), 864+74-h)
    return x, y, np.log(s)
CAMS = [(c['t'], aim(*c['cam'], c['free']), c['d']) for c in sorted((c for c in CUES if 'cam' in c), key=lambda c: c['t'])]
def camera(t):
    p = way(t, CAMS)
    s = float(np.exp(p[2])); return p[0], p[1], s*(1+.004*np.sin(t*.55))   # it is never completely still

# ---- The F4. There are two views of it: from the front, and from above (top). In `turn`, the camera goes from top to front ----
STEPS = [0, 10, 20, 30, 35]; PX, PY, PW, PH = 400, 230, 744, 536
def clean(x):  # single pixels that are much too bright
    for k in range(x.shape[2]):
        l = x[:, :, k].mean(-1); m = median_filter(l, 3); bad = l > m*1.5 + .0015*(1 if k else 6)
        if bad.any():
            for c in range(3): ch = x[:, :, k, c]; ch[bad] = median_filter(ch, 3)[bad]
    return x
@functools.lru_cache(None)
def layer(name): return np.load(f'layers/{name}.npy', mmap_mode='r')
@functools.lru_cache(None)
def feather():
    m = np.ones((PH, PW), np.float32); r = np.linspace(0, 1, 24, dtype=np.float32); m[:24] *= r[:, None]; m[-24:] *= r[::-1, None]; m[:, :24] *= r; m[:, -24:] *= r[::-1]; return m[..., None]
MOVES = json.load(open('layers/moves.json')); MOVED = [(c['t'], *MOVES['spans'][c['name']]) for c in CUES if c.get('name') in MOVES['spans']]
def moved(t):  # the plug and the toothpick: which picture of the four moves, or None when all is at rest
    for t0, first, count in reversed(MOVED):
        k = int((t-t0)*MOVES['fps']+1e-6)
        if k >= 0: return None if (t0, first, count) == MOVED[-1] and k >= count else first+min(k, count-1)
POWER, EXPOSURE = 22., 3.3
ROOM = [(0, (1., 1.), 0)]+[(c['t'], (c['to'], c['light']), c['d']) for c in CUES if c.get('name') == 'room']   # how light the room is, and how bright the lights of the F4 look in it
TURN = [c['t'] for c in CUES if c.get('view') == 'turn']
def f4_picture(fr, view, crop, size, t):
    x = layer({'front': 'idle-clean', 'top': 'top-clean'}.get(view) or f"turn_{min(MOVES['turn']['count']-1, int((t-TURN[0])*MOVES['fps']+1e-6)):04d}"); full = x.shape[1]
    x0, y0, w, h = [v*full/W for v in crop]; X0, Y0, X1, Y1 = max(0, int(x0)-24), max(0, int(y0)-24), min(full, int(x0+w)+25), min(x.shape[0], int(y0+h)+25)
    room, bright = way(t, ROOM)
    lights = [look.colour([(c >> 16 & 255)/255, (c >> 8 & 255)/255, (c & 255)/255])*(l/255)*POWER*bright if c or l else np.zeros(3, np.float32) for c, l in fr['lights']]
    im = x[Y0:Y1, X0:X1, 0].astype(np.float32)
    def add(part, px, py, weight=1.):
        ax, ay = px-X0, py-Y0; bx, by = max(0, ax), max(0, ay); ex, ey = min(im.shape[1], ax+part.shape[1]), min(im.shape[0], ay+part.shape[0])
        if ex > bx and ey > by: im[by:ey, bx:ex] += part[by-ay:ey-ay, bx-ax:ex-ax]*weight
    if view == 'top' and moved(t) is not None: add(np.load(f'layers/move_{moved(t):04d}.npy', mmap_mode='r'), *MOVES['part'][:2])
    im *= room
    for k in range(4):
        if lights[k].any(): im += x[Y0:Y1, X0:X1, k+1]*lights[k]
    down = [('k%d' % k, mm) for k, mm in enumerate(fr['travel']) if mm >= .02] if view == 'front' else []
    if len(down) > 1:  # keys hide each other, so more than one at a time has its own pictures: all four together
        assert t > cue('title')[0], ('two keys at once', t); down = [('a', sum(fr['travel'])/4)]
    for k, mm in down:
        a = max(i for i, s in enumerate(STEPS[:-1]) if mm*10 >= s); f = (mm*10-STEPS[a])/(STEPS[a+1]-STEPS[a])
        for i, wt in ((a, 1-f), (a+1, f)):  # what changes when key k is s/10 mm deep, for example 'k0'; 'a' is all four
            if not i or wt < 1e-3: continue
            d = layer(f'{k}_{STEPS[i]}-clean'); part = d[:, :, 0].copy()
            glow = sum((d[:, :, q+1]*lights[q] for q in range(4) if lights[q].any()), 0.)
            add(part*room+glow, PX, PY, wt)
    v = look.develop(look.bloom(np.maximum(im, 0), 1.3), EXPOSURE)
    im = Image.fromarray((v*255+.5).astype(np.uint8)).resize(size, Image.LANCZOS, box=(x0-X0, y0-Y0, x0-X0+w, y0-Y0+h))
    a = np.asarray(im, np.float32); g = np.random.default_rng(int(t*60)).normal(0, 1, (size[1], size[0], 1)).astype(np.float32)
    yy, xx = np.mgrid[0:size[1], 0:size[0]].astype(np.float32); r2 = ((xx/size[0]-.5)**2 + (yy/size[1]-.5)**2)
    return np.clip(a*(1-.42*r2[..., None]) + g*.8, 0, 255)

# Where the picture of the F4 can be: the middle and the size on the screen; the middle of what it shows of the render, and how
# many pixels of the render go in one of the screen; 1 for a picture that fills the screen; how much of it you see.
SVG = (901, 195.5, 220, 240)   # the drawing in the Firmware window: x, y, width, height in the page. The middle of its F4 is at 968, 323.5
BX, BY, BW, BH = MOVES['body']; TOP = (BX+BW/2, BY+BH/2)   # the F4 in the view from above
def place(name, view, cam):
    at = lambda x, y: (W/2+(x-cam[0])*cam[2], H/2+(y-cam[1])*cam[2])
    if name == 'full': return [W/2, H/2, W, H, W/2, H/2, 0., 1., 1.]
    if name == 'hole': return [W/2, H/2, W, H, BX+.525*BW+150, BY+.763*BH-90, np.log(.84), 1., 1.]
    if name == 'pip': return [1452, 286, 860, 484, 760, 550, np.log(1400/860), 0., 1.]
    if name == 'corner': return [1514, 252, 740, 416, 760, 550, np.log(1400/740), 0., 1.]   # smaller, beside the list of the browser
    if name == 'button': return [*at(105, 727), 103, 58, 760, 550, np.log(1400/103), 0., 1.]
    if name == 'side': return [1566, 372, 632, 556, TOP[0]+20, TOP[1]-40, np.log(1.5), 0., 1.]   # beside the Firmware window
    if name == 'drawing':
        x, y, w, h = SVG; k = BW/120   # the F4 in the picture is as large as the one in the drawing, and in the same place
        return [*at(x+w/2, y+h/2), w*cam[2], h*cam[2], TOP[0]+(x+w/2-968)*k, TOP[1]+(y+h/2-323.5)*k, np.log(k/cam[2]), 0., 1.]
F4S = []
for c in CUES:
    if 'f4' not in c: continue
    if 'view' in c: F4S.append((c['view'], [], F4S[-1][2] if c.get('fade') == 0 else c['t'], c.get('fade', .3)))   # fade 0: the view before it goes on in this one
    F4S[-1][1].append((c['t'], c['f4'], c['d']))

# ---- The window, and what is behind it ----
def rounded(w, h, r, s=4):
    m = Image.new('L', (w*s, h*s), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, w*s-1, h*s-1), r*s, fill=255); return m.resize((w, h), Image.LANCZOS)
class S: pass
def picture(name, shot): return Image.open(f'{TAKE}/{name}-{shot:05d}.png').convert('RGB')
# A window in the page opens or closes in one frame, or shows another part. Here that becomes soft.
WINDOW, SOFT = [c for c in CUES if c.get('name') == 'window'][::-1], .4
@functools.lru_cache(2)
def before(shot): return picture('page', shot)
def soft(change, shot, q):
    old, new, q = before(FR[round(change['t']*FPS)-1]['shot']), picture('page', shot), 1-(1-q)**3
    if change.get('was') and change.get('now'): return Image.blend(old, new, q)
    opens = bool(change.get('now')); a = q if opens else 1-q; page, window = (old, new) if opens else (new, old)
    if change['dark']: page = Image.blend(page, Image.new('RGB', page.size, (12, 14, 15)), .7216*a)   # dialog::backdrop of the page
    x, y, w, h = change['now'] if opens else change['was']; m = 36; box = [max(0, x-m)*D, max(0, y-m)*D, min(1536, x+w+m)*D, min(864, y+h+m)*D]; box = [int(v) for v in box]
    bw, bh = box[2]-box[0], box[3]-box[1]; z = .955+.045*a; size = (round(bw*z), round(bh*z))
    mask = Image.new('L', (bw//8, bh//8), 0); ImageDraw.Draw(mask).rectangle((9, 9, bw//8-10, bh//8-10), fill=round(255*min(1, a*1.25))); mask = mask.filter(ImageFilter.GaussianBlur(3)).resize(size, Image.BILINEAR)
    page = page.copy(); page.paste(window.crop(box).resize(size, Image.BILINEAR), (box[0]+(bw-size[0])//2, box[1]+(bh-size[1])//2+round(26*(1-a))), mask); return page
def setup():
    x, w = WINDOWS['chat']; S.world = Image.new('RGB', (int((x+w)*D)+2*PADX, 2160+BAR+2*PADY)); S.mask = Image.new('L', S.world.size, 0); S.shot = {}
    for name, bar in (('page', 'bar'), ('chat', 'bar-chat')):
        x, w = [int(v*D) for v in WINDOWS[name]]; S.world.paste(Image.open(f'art/{bar}.png').convert('RGB'), (PADX+x, PADY))
        m = Image.new('L', (w, 2160+BAR), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, w-1, 2160+BAR-1), 30, fill=255); S.mask.paste(m, (PADX+x, PADY))
    small = S.mask.resize((S.world.width//8, S.world.height//8), Image.BILINEAR); S.shadow = small.filter(ImageFilter.GaussianBlur(16))
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); u, v = xx/W, yy/H; b = np.zeros((H, W, 3), np.float32)+np.array([23, 26, 29])
    for (cx, cy, col, r) in [(.0, .0, (70, 22, 24), .55), (1., .0, (70, 48, 8), .5), (.0, 1., (16, 34, 78), .6), (1., 1., (8, 56, 28), .55)]: b += np.array(col, np.float32)*np.exp(-(((u-cx)*1.5)**2+(v-cy)**2)/r**2*1.6)[..., None]*.62
    S.back = b + np.random.default_rng(1).normal(0, .7, (H, W, 1))
    S.steps = [np.asarray(Image.open(f'art/step{k}.png'), np.float32) for k in range(3)]; S.shade = (np.clip((np.arange(W)-1000)/420, 0, 1)**1.2)[None, :, None].astype(np.float32)   # the steps beside the F4
    S.point = {n: Image.open(f'art/{n}.png') for n in ('arrow', 'hand', 'beam')}
    S.says = [np.asarray(Image.open(f'art/say{k}.png'), np.float32) for k in range(len(json.load(open('art/says.json', encoding='utf8'))))]
    S.title = [np.asarray(Image.open(f'art/title{k}.png'), np.float32) for k in (1, 2, 3, 4)]; S.chip, S.off, S.keys = [np.asarray(Image.open(f'art/{name}.png'), np.float32) for name in ('chip', 'chip-off', 'keys')]
def over(im, art, x, y, alpha=1.0):  # art: with alpha; x and y can be between two pixels
    if alpha <= .003: return
    ix, iy = int(np.floor(x)), int(np.floor(y)); fx, fy = x-ix, y-iy
    if fx or fy:
        p = np.pad(art*np.concatenate([np.repeat(art[..., 3:]/255, 3, -1), np.ones_like(art[..., 3:])], -1), ((1, 1), (1, 1), (0, 0)))
        p = (p[1:, 1:]*(1-fx)*(1-fy) + p[1:, :-1]*fx*(1-fy) + p[:-1, 1:]*(1-fx)*fy + p[:-1, :-1]*fx*fy)
    else: p = art*np.concatenate([np.repeat(art[..., 3:]/255, 3, -1), np.ones_like(art[..., 3:])], -1)
    h, w = p.shape[:2]; x0, y0, x1, y1 = max(0, ix), max(0, iy), min(W, ix+w), min(H, iy+h)
    if x0 >= x1 or y0 >= y1: return
    p = p[y0-iy:y1-iy, x0-ix:x1-ix]*alpha; im[y0:y1, x0:x1] = im[y0:y1, x0:x1]*(1-p[..., 3:]/255) + p[..., :3]
SAYS = sorted((c['t'], c['d']) for c in CUES if 'say' in c)
SAYS = [(t0, min(d, (SAYS[i+1][0]-.05-t0) if i+1 < len(SAYS) else d)) for i, (t0, d) in enumerate(SAYS)]
CLICKS = [(i/FPS, FR[i]['x'], FR[i]['y']) for i in range(1, len(FR)) if FR[i]['down'] and not FR[i-1]['down']]
# the pointer is not there while someone types
HIDE = []; h = 0
for f in FR: h += ((1 if f.get('typing') else 0)-h)*.22; HIDE.append(h)
def f4_place(t, cam):  # the view, where it is now, and since when it is there
    shows = [f for f in F4S if t >= f[1][0][0]]
    if not shows: return
    view, moves, since, fade = shows[-1]; t0, before, _ = moves[0]; p = np.array(place(before, view, cam), float)
    if t0 > 0 and fade: p[8] = min(1, (t-t0)/fade)
    for (t1, name, d) in moves[1:]:
        if t < t1: break
        if name == 'gone': q = ease((t-t1)/d); p[1] += 26*q; p[2:4] *= 1-.1*q; p[6] -= np.log(1-.1*q); p[8] *= 1-q; continue
        q = (out if name == 'pip' and before == 'button' else ease)((t-t1)/d); to = np.array(place(name, view, cam)); p[:8] += (to[:8]-p[:8])*q; before = name
        if name == 'button': p[8] *= 1-ease((q-.72)/.28)   # it goes into the button
    if p[8] <= .002: return
    p[6] += np.log(1-.05*(1-np.exp(-(t-since)/9)))   # it always comes a little nearer
    return view, p, since
def show_f4(im, fr, view, p, t0, t):
    mx, my, w, h, cx, cy, z, big, alpha = p; z = min(np.exp(z), W/w, H/h); cw, ch = w*z, h*z
    c = [min(max(cx-cw/2, 0), W-cw), min(max(cy-ch/2, 0), H-ch), cw, ch]
    ix, iy, iw, ih = int(round(mx-w/2)), int(round(my-h/2)), max(8, int(round(w))), max(8, int(round(h)))
    if big < 1:
        r = 20*(1-big)*min(1, w/500+.3); P = 60; box = np.zeros((ih+2*P, iw+2*P), np.float32); box[P:P+ih, P:P+iw] = 1; sh = np.asarray(Image.fromarray((box*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(24)), np.float32)
        art = np.zeros((*box.shape, 4), np.float32); art[..., 3] = sh*.72; over(im, art, ix-P, iy-P+18, alpha*(1-big))
    pic = f4_picture(fr, view, c, (iw, ih), t); art = np.concatenate([pic, np.full((ih, iw, 1), 255, np.float32)], -1)
    if big < 1:
        m = rounded(iw, ih, r); art[..., 3] = np.asarray(m, np.float32)
        line = np.asarray(m, np.float32)-np.pad(np.asarray(rounded(iw-4, ih-4, max(1, r-2)), np.float32), 2); art[..., :3] += (np.array([235, 232, 226])-art[..., :3])*(np.clip(line, 0, 255)[..., None]/255*.42*(1-big))
    over(im, art, ix, iy, alpha)
    over(im, S.chip if fr['on'] else S.off, mx-w/2+20, my-h/2+18, ease((t-t0-.9)/.4)*alpha*(1-min(1, big*4))*min(1, max(0, w/200-2)))
def frame(n):
    t = n/FPS; fr = FR[n]; cx, cy, s = camera(t); k = s/D
    f4 = f4_place(t, (cx, cy, s))
    if not f4 or f4[1][7] < 1 or f4[1][8] < 1:
        X, Y = PADX+cx*D, PADY+BAR+cy*D; box = (X-W/2/k, Y-H/2/k, X+W/2/k, Y+H/2/k)
        assert box[0] >= 0 and box[1] >= 0 and box[2] <= S.world.width and box[3] <= S.world.height, (t, box)
        for name, shot in (('page', fr['shot']), ('chat', fr['chat'])):   # the windows that the camera sees
            x, w = [v*D for v in WINDOWS[name]]
            if box[2] < PADX+x-4 or box[0] > PADX+x+w+4: continue
            assert shot >= 0, (t, name, 'was not filmed')
            change = next((c for c in WINDOW if name == 'page' and 0 <= t-c['t'] < SOFT), None)
            if change or S.shot.get(name) != shot: S.world.paste(soft(change, shot, (t-change['t'])/SOFT) if change else picture(name, shot), (PADX+int(x), PADY+BAR)); S.shot[name] = None if change else shot
        page = np.asarray(S.world.resize((W, H), Image.LANCZOS, box=box, reducing_gap=None), np.float32)
        inside = box[1] > PADY+40 and box[3] < PADY+BAR+2120 and any(box[0] > PADX+x*D+40 and box[2] < PADX+(x+w)*D-40 for x, w in WINDOWS.values())
        if inside: im = page.copy()
        else:
            m = np.asarray(S.mask.resize((W, H), Image.LANCZOS, box=box), np.float32)[..., None]/255; off = 26/k
            sh = np.asarray(S.shadow.resize((W, H), Image.BILINEAR, box=tuple(v/8 for v in (box[0], max(0, box[1]-off), box[2], box[3]-off))), np.float32)[..., None]/255
            im = S.back*(1-.72*sh); im = im*(1-m) + page*m
        # a soft ring where the mouse clicks, and the pointer
        for (tc, x, y) in CLICKS:
            q = (t-tc)/.42
            if 0 <= q < 1:
                px, py = W/2+(x-cx)*s, H/2+(y-cy)*s; r = (6+20*out(q))*s**.7; R = int(r+6); yy, xx = np.mgrid[-R:R+1, -R:R+1].astype(np.float32); ix, iy = int(px), int(py)
                d = np.abs(np.hypot(xx-(px-ix), yy-(py-iy))-r); ring = np.clip(1.9-d, 0, 1)*(1-q)**1.5*.75; art = np.zeros((2*R+1, 2*R+1, 4), np.float32)+255; art[..., 3] = ring*255; over(im, art, ix-R, iy-R)
        shape = {'text': 'beam', 'pointer': 'hand'}.get(fr['shape'], 'arrow'); size = 1.42*s**.62*(.93 if fr['down'] else 1); a = S.point[shape]; w = max(8, round(48*size))
        art = np.asarray(a.resize((w, w), Image.LANCZOS, reducing_gap=3), np.float32); over(im, art, W/2+(fr['x']-cx)*s-w/6-(.0 if shape != 'beam' else 0), H/2+(fr['y']-cy)*s-w/6, 1-HIDE[n])
        for t0 in cue('keys'):   # Ctrl+V, beside the pointer
            q = ease((t-t0+.1)/.22)*(1-ease((t-t0-1.05)/.35)); over(im, S.keys, W/2+(fr['x']-cx)*s+34, H/2+(fr['y']-cy)*s-150+10*(1-q), q)
    else: im = np.zeros((H, W, 3), np.float32)
    # ---- the F4 ----
    if f4: show_f4(im, fr, *f4, t)
    # ---- the three steps, and the captions ----
    for t0, t1 in zip(cue('steps'), cue('steps end')):
        a = ease((t-t0)/.6)*(1-ease((t-t1+.15)/.45))
        if a <= .003: continue
        im = im*(1-S.shade*.5*a); begins = [t0, *(cue(name)[0]-.35 for name in ('toothpick', 'plug')), 1e9]
        for k, y in enumerate((330, 452, 606)):   # the step of this moment is bright
            now = ease((t-begins[k])/.45)*(1-ease((t-begins[k+1])/.45)); over(im, S.steps[k], 1262, y+14*(1-ease((t-t0-.12*k)/.7)), a*ease((t-t0-.12*k)/.6)*(.42+.58*now))
    for i, (t0, d) in enumerate(SAYS):
        a = ease((t-t0)/.45)*(1-ease((t-t0-d+.4)/.4))
        over(im, S.says[i], (W-1500)/2, 966+12*(1-ease((t-t0)/.55)), a)
    tt = cue('title')
    if tt and t > tt[0]:
        for i, (y, d) in enumerate([(596, 0), (732, .28), (846, .56), (914, .84)]): q = (t-tt[0]-d)/1.0; over(im, S.title[i], 1216, y+22*(1-out(q)), ease(q*1.1))
    im = im*(1-ease((t-END+.95)/.9))
    return (np.clip(im, 0, 255)+.5).astype(np.uint8).tobytes()
if __name__ == '__main__':
    for name in ('idle', 'top'):
        if not os.path.exists(f'layers/{name}-clean.npy'): np.save(f'layers/{name}-clean.npy', clean(look.layers(name)[0]))
    base = layer('idle-clean')[PY:PY+PH, PX:PX+PW]
    for k in ('k0', 'k1', 'k2', 'k3', 'a'):
        for s in STEPS[1:]:
            f = f'layers/{k}_{s}'
            if not os.path.exists(f+'-clean.npy'): np.save(f+'-clean.npy', (clean(look.layers(f'{k}_{s}')[0])-base)*feather()[..., None])
    ns = list(range(int(A*FPS), max(int(A*FPS)+1, min(len(FR), int(B*FPS))), STEP))
    if OUT.endswith('.jpg'):
        setup(); cols = 3; w, h = 853, 480; sheet = Image.new('RGB', (cols*w, -(-len(ns)//cols)*h))
        for i, n in enumerate(ns): p = Image.frombytes('RGB', (W, H), frame(n)).resize((w, h), Image.LANCZOS); ImageDraw.Draw(p).text((6, 464), f'{n/FPS:.2f}', fill='yellow'); sheet.paste(p, (i%cols*w, i//cols*h))
        sheet.save(OUT, quality=90); sys.exit()
    if OUT.endswith('.png'): setup(); Image.frombytes('RGB', (W, H), frame(ns[0])).save(OUT); sys.exit()
    enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', f'{FPS}/{STEP}', '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '8', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', OUT], stdin=subprocess.PIPE)
    import time; t = time.time()
    with Pool(int(os.environ.get('JOBS', 6)), setup) as p:
        for i, b in enumerate(p.imap(frame, ns, chunksize=4)):
            enc.stdin.write(b)
            if i % 600 == 599: print(f'{(i+1)/len(ns):.0%}, {time.time()-t:.0f} s', flush=True)
    enc.stdin.close(); enc.wait(); print(len(ns), 'frames', round(time.time()-t), 's')
