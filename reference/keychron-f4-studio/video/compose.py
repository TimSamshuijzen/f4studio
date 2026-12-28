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
F = json.load(open(f'{TAKE}/film.json')); FR, CUES = F['frames'], F['cues']; END = len(FR)/FPS
K = 1.07            # how large the page is at zoom 1
PADX, PADY, BAR = 760, 620, 110   # in the pixels of the filmed page (2.5 for each pixel of the page)
WINDOWS = {'page': (0, 1536), 'chat': (1736, 1120)}   # where each window starts, and its width, in pixels of the page. See CHAT in script.js
def ease(x): x = min(1, max(0, x)); return x*x*x*(x*(6*x-15)+10)
def out(x): x = min(1, max(0, x)); return 1-(1-x)**4
def cue(name): return [c['t'] for c in CUES if c.get('name') == name]

# ---- The camera: each move is added to the ones before it, so moves can overlap without a jerk ----
def aim(x, y, z):  # not much more than the window itself: a small edge around it, and below it room for the caption
    s = z*K; w, h = W/2/s, H/2/s
    x0, width = WINDOWS['page' if x < 1636 else 'chat']
    x = x0+width/2 if 2*w > width+88 else min(max(x, x0+w-44), x0+width+44-w)
    y = 438 if 2*h > 908+90 else min(max(y, h-68), 864+74-h)
    return x, y, np.log(s)
CAMS = [(c['t'], *aim(*c['cam']), c['d']) for c in CUES if 'cam' in c]
def camera(t):
    p = np.array(CAMS[0][1:4]); last = p.copy()
    for (t0, x, y, z, d) in CAMS[1:]:
        q = np.array([x, y, z]); p = p + (q-last)*ease((t-t0)/d); last = q
    s = float(np.exp(p[2])); return p[0], p[1], s*(1+.004*np.sin(t*.55))   # it is never completely still

# ---- The F4 ----
STEPS = [0, 10, 20, 30, 35]; PX, PY, PW, PH = 400, 230, 744, 536
PIP = (1022, 44, 860, 484)          # its place in the picture
CROP = (60., 156., 1400., 1400*484/860)   # the part of the render that it shows
def clean(x):  # single pixels that are much too bright
    for k in range(x.shape[2]):
        l = x[:, :, k].mean(-1); m = median_filter(l, 3); bad = l > m*1.5 + .0015*(1 if k else 6)
        if bad.any():
            for c in range(3): ch = x[:, :, k, c]; ch[bad] = median_filter(ch, 3)[bad]
    return x
@functools.lru_cache(None)
def idle(): return np.load('layers/idle-clean.npy', mmap_mode='r')
@functools.lru_cache(None)
def feather():
    m = np.ones((PH, PW), np.float32); r = np.linspace(0, 1, 24, dtype=np.float32); m[:24] *= r[:, None]; m[-24:] *= r[::-1, None]; m[:, :24] *= r; m[:, -24:] *= r[::-1]; return m[..., None]
@functools.lru_cache(None)
def pressed(k, s):  # what changes when key k is s/10 mm deep, for example 'k0'; 'a' is all four
    return np.load(f'layers/{k}_{s}-clean.npy', mmap_mode='r')
POWER, EXPOSURE = 22., 3.3
def f4_picture(fr, crop, size, t):
    x0, y0, w, h = crop; X0, Y0, X1, Y1 = max(0, int(x0)-24), max(0, int(y0)-24), min(W, int(x0+w)+25), min(H, int(y0+h)+25)
    lights = [look.colour([(c >> 16 & 255)/255, (c >> 8 & 255)/255, (c & 255)/255])*(l/255)**1.0*POWER if c or l else np.zeros(3, np.float32) for c, l in fr['lights']]
    x = idle(); im = x[Y0:Y1, X0:X1, 0].copy()
    for k in range(4):
        if lights[k].any(): im += x[Y0:Y1, X0:X1, k+1]*lights[k]
    down = [('k%d' % k, mm) for k, mm in enumerate(fr['travel']) if mm >= .02]
    if len(down) > 1:  # keys hide each other, so more than one at a time has its own pictures: all four together
        assert t > cue('title')[0], ('two keys at once', t); down = [('a', sum(fr['travel'])/4)]
    for k, mm in down:
        a = max(i for i, s in enumerate(STEPS[:-1]) if mm*10 >= s); f = (mm*10-STEPS[a])/(STEPS[a+1]-STEPS[a])
        for i, wt in ((a, 1-f), (a+1, f)):
            d = pressed(k, STEPS[i]) if i else None
            if d is None or wt < 1e-3: continue
            part = d[:, :, 0].copy()
            for q in range(4):
                if lights[q].any(): part += d[:, :, q+1]*lights[q]
            ax, ay = PX-X0, PY-Y0; bx, by = max(0, ax), max(0, ay); ex, ey = min(im.shape[1], ax+PW), min(im.shape[0], ay+PH)
            im[by:ey, bx:ex] += part[by-ay:ey-ay, bx-ax:ex-ax]*wt
    im = np.maximum(im, 0)
    v = look.develop(look.bloom(im, 1.3), EXPOSURE)
    im = Image.fromarray((v*255+.5).astype(np.uint8)).resize(size, Image.LANCZOS, box=(x0-X0, y0-Y0, x0-X0+w, y0-Y0+h))
    a = np.asarray(im, np.float32); g = np.random.default_rng(int(t*60)).normal(0, 1, (size[1], size[0], 1)).astype(np.float32)
    yy, xx = np.mgrid[0:size[1], 0:size[0]].astype(np.float32); r2 = ((xx/size[0]-.5)**2 + (yy/size[1]-.5)**2)
    return np.clip(a*(1-.42*r2[..., None]) + g*1.5, 0, 255)

# ---- The window, and what is behind it ----
def rounded(w, h, r, s=4):
    m = Image.new('L', (w*s, h*s), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, w*s-1, h*s-1), r*s, fill=255); return m.resize((w, h), Image.LANCZOS)
class S: pass
def setup():
    x, w = WINDOWS['chat']; S.world = Image.new('RGB', (int((x+w)*D)+2*PADX, 2160+BAR+2*PADY)); S.mask = Image.new('L', S.world.size, 0); S.shot = {}
    for name, bar in (('page', 'bar'), ('chat', 'bar-chat')):
        x, w = [int(v*D) for v in WINDOWS[name]]; S.world.paste(Image.open(f'art/{bar}.png').convert('RGB'), (PADX+x, PADY))
        m = Image.new('L', (w, 2160+BAR), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, w-1, 2160+BAR-1), 30, fill=255); S.mask.paste(m, (PADX+x, PADY))
    small = S.mask.resize((S.world.width//8, S.world.height//8), Image.BILINEAR); S.shadow = small.filter(ImageFilter.GaussianBlur(16))
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); u, v = xx/W, yy/H; b = np.zeros((H, W, 3), np.float32)+np.array([23, 26, 29])
    for (cx, cy, col, r) in [(.0, .0, (70, 22, 24), .55), (1., .0, (70, 48, 8), .5), (.0, 1., (16, 34, 78), .6), (1., 1., (8, 56, 28), .55)]: b += np.array(col, np.float32)*np.exp(-(((u-cx)*1.5)**2+(v-cy)**2)/r**2*1.6)[..., None]*.62
    S.back = b + np.random.default_rng(1).normal(0, .7, (H, W, 1))
    S.scrim = (np.clip((np.arange(H)-880)/150, 0, 1)**1.3)[:, None, None].astype(np.float32)
    S.point = {n: Image.open(f'art/{n}.png') for n in ('arrow', 'hand', 'beam')}
    S.says = [np.asarray(Image.open(f'art/say{k}.png'), np.float32) for k in range(len(json.load(open('art/says.json'))))]
    S.title = [np.asarray(Image.open(f'art/title{k}.png'), np.float32) for k in (1, 2, 3)]; S.chip, S.keys = [np.asarray(Image.open(f'art/{name}.png'), np.float32) for name in ('chip', 'keys')]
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
def frame(n):
    t = n/FPS; fr = FR[n]; cx, cy, s = camera(t); k = s/D
    full = cue('f4 full')[0]; grown = ease((t-full)/2.3)
    if grown < 1:
        X, Y = PADX+cx*D, PADY+BAR+cy*D; box = (X-W/2/k, Y-H/2/k, X+W/2/k, Y+H/2/k)
        assert box[0] >= 0 and box[1] >= 0 and box[2] <= S.world.width and box[3] <= S.world.height, (t, box)
        for name, shot in (('page', fr['shot']), ('chat', fr['chat'])):   # the windows that the camera sees
            x, w = [v*D for v in WINDOWS[name]]
            if box[2] < PADX+x-4 or box[0] > PADX+x+w+4: continue
            assert shot >= 0, (t, name, 'was not filmed')
            if S.shot.get(name) != shot: S.world.paste(Image.open(f'{TAKE}/{name}-{shot:05d}.png').convert('RGB'), (PADX+int(x), PADY+BAR)); S.shot[name] = shot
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
    # ---- captions ----
    for i, (t0, d) in enumerate(SAYS):
        a = ease((t-t0)/.45)*(1-ease((t-t0-d+.4)/.4))
        if a > .003: im = im*(1-S.scrim*.80*a); over(im, S.says[i], (W-1500)/2, 992+12*(1-ease((t-t0)/.55)), a)
    # ---- the F4 ----
    ins, outs = cue('f4 in'), cue('f4 out')+[1e9]
    for t0, t1 in zip(ins, outs):
        if not (t0 <= t < t1+.6): continue
        g = out((t-t0-.12)/.95); leave = ease((t-t1)/.5); big = grown if t0 == ins[-1] else 0
        bx, by = W/2+(105-cx)*s, H/2+(727-cy)*s   # it comes out of the button
        x, y, w, h = PIP; sc = (.12+.88*g)*(1-.10*leave); alpha = min(1, max(0, (t-t0-.12)/.2))*(1-leave)
        mx, my = bx+(x+w/2-bx)*g, by+(y+h/2-by)*g; w2, h2 = w*sc, h*sc; x2, y2 = mx-w2/2, my-h2/2+26*leave
        x2, y2, w2, h2 = x2*(1-big), y2*(1-big), w2+(W-w2)*big, h2+(H-h2)*big
        slow = 1-.05*(1-np.exp(-(t-t0)/9)); c = [CROP[0]+CROP[2]*(1-slow)/2, CROP[1]+CROP[3]*(1-slow)/2, CROP[2]*slow, CROP[3]*slow]
        push = .055*(1-np.exp(-max(0, t-full)/8)); f = [W*push*.42, H*push*.5, W*(1-push), H*(1-push)]; c = [p*(1-big)+q*big for p, q in zip(c, f)]
        ix, iy, iw, ih = int(round(x2)), int(round(y2)), max(8, int(round(w2))), max(8, int(round(h2)))
        if alpha <= 0: continue
        if big < 1:
            r = 20*(1-big)*min(1, g+.3); P = 60; box = np.zeros((ih+2*P, iw+2*P), np.float32); box[P:P+ih, P:P+iw] = 1; sh = np.asarray(Image.fromarray((box*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(24)), np.float32)
            art = np.zeros((*box.shape, 4), np.float32); art[..., 3] = sh*.72; over(im, art, ix-P, iy-P+18, alpha*(1-big))
        pic = f4_picture(fr, c, (iw, ih), t); art = np.concatenate([pic, np.full((ih, iw, 1), 255, np.float32)], -1)
        if big < 1:
            m = rounded(iw, ih, r); art[..., 3] = np.asarray(m, np.float32)
            line = np.asarray(m, np.float32)-np.pad(np.asarray(rounded(iw-4, ih-4, max(1, r-2)), np.float32), 2); art[..., :3] += (np.array([235, 232, 226])-art[..., :3])*(np.clip(line, 0, 255)[..., None]/255*.42*(1-big))
        over(im, art, ix, iy, alpha)
        over(im, S.chip, x2+20, y2+18, ease((t-t0-.9)/.4)*(1-leave)*(1-min(1, big*4)))
    tt = cue('title')
    if tt and t > tt[0]:
        for i, (y, d) in enumerate([(596, 0), (732, .28), (846, .56)]): q = (t-tt[0]-d)/1.0; over(im, S.title[i], 1216, y+22*(1-out(q)), ease(q*1.1))
    im = im*(1-ease((t-END+.95)/.9))
    return (np.clip(im, 0, 255)+.5).astype(np.uint8).tobytes()
if __name__ == '__main__':
    if not os.path.exists('layers/idle-clean.npy'): np.save('layers/idle-clean.npy', clean(look.layers('idle')[0]))
    base = idle()[PY:PY+PH, PX:PX+PW]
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
