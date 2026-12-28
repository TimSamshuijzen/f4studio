# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Tim Samshuijzen
#
# moves.py - after render.js: makes the pictures of the plug and the toothpick ready for compose.py. layers/move_0000.npy is
# what is different from the picture at rest (top-clean.npy), for each frame of the moves in moves.json. layers/turn_0000.npy is the
# whole picture, when the camera goes from above to the front. It makes only what is not there yet.
import functools, json, math, os, sys, numba, numpy as np
from multiprocessing import Pool
from multiprocessing.pool import ThreadPool
from scipy.ndimage import median_filter, uniform_filter
sys.dont_write_bytecode = True
import look
M = json.load(open('layers/moves.json')); X, Y, W, H = M['part']

def clean(x):  # single pixels that are much too bright
    for k in range(x.shape[2]):
        l = x[:, :, k].mean(-1); m = median_filter(l, 3); bad = l > m*1.5 + .0015*(1 if k else 6)
        if bad.any():
            for c in range(3): ch = x[:, :, k, c]; ch[bad] = median_filter(ch, 3)[bad]
    return x
def dark(name):  # the light, the light of what moves, [how much of the pixel that is, 1, the distance], the colour, the normal
    j = json.load(open(f'layers/{name}.json')); x, y, w, h = j.get('part') or [0, 0, *j['size']]
    return np.fromfile(f'layers/{name}.f32', np.float16).astype(np.float32).reshape(h, w, 5, 3), (x, y, w, h), j.get('open')
def smooth(x, *how): return mean(x, uniform_filter(x.sum(-1), 3), *how)
@numba.njit(fastmath=True, nogil=True, cache=False)
def mean(x, light, colour, normal, group, r, near, bend, bright):  # of the pixels around it that look like it: the same colour, direction and light
    h, w = group.shape; out = np.empty_like(x)
    for i in range(h):
        for j in range(w):
            if group[i, j] < 0: out[i, j] = x[i, j]; continue
            total = 0.; a = b = c = 0.
            for k in range(max(0, i-r), min(h, i+r+1)):
                for l in range(max(0, j-r), min(w, j+r+1)):
                    if group[k, l] < 0: continue
                    e = ((k-i)**2+(l-j)**2)*near + (group[k, l]-group[i, j])**2*60
                    for q in range(3): e += (colour[k, l, q]-colour[i, j, q])**2*400 + (normal[k, l, q]-normal[i, j, q])**2*bend
                    d = (light[k, l]-light[i, j])/(abs(light[i, j])+.02); e += d*d*bright
                    if e < 12: v = math.exp(-e); total += v; a += v*x[k, l, 0]; b += v*x[k, l, 1]; c += v*x[k, l, 2]
            out[i, j, 0] = a/total; out[i, j, 1] = b/total; out[i, j, 2] = c/total
    return out
def calm(x, limit):  # a pixel that is very different from the ones around it
    m = np.stack([median_filter(x[:, :, c], 3) for c in range(3)], -1); bad = np.abs((x-m).sum(-1)) > limit*(np.abs(m).sum(-1)+.03)
    return np.where(bad[..., None], m, x)
def difference(name, low='low', before=None):  # low: the same without what moves here; before: how different that already is from the picture at rest
    a, (x, y, w, h), open_part = dark(name); cut = np.s_[y-Y:y-Y+h, x-X:x-X+w]
    rest = np.load('layers/top-clean.npy', mmap_mode='r')[y:y+h, x:x+w, 0]; low = lows(low)[cut]; part = a[:, :, 2, 0]; many = part > 0
    if open_part: i, j, k, l = open_part; many[j-y:j-y+l, i-x:i-x+k] = True
    # where something moves, or moved away: the picture itself. It has enough samples
    paint = np.maximum(a[:, :, 3], .03)
    d = smooth(calm(a[:, :, 0]/paint, .6), a[:, :, 3], a[:, :, 4], np.where(many, part, -1).astype(np.float32), 3, .16, 30., 14.)*paint - rest
    # and next to it: only the shadow, which is soft
    paint = np.maximum(low[:, :, 3], .03); shadow = a[:, :, 0]-low[:, :, 0]
    shadow = smooth(calm(shadow/paint, 2.), low[:, :, 3]*.3, low[:, :, 4], np.where(many, -1, 0).astype(np.float32), 7, .035, 6., 0.)*paint
    out = np.zeros((H, W, 3), np.float32) if before is None else before.copy(); out[cut] = np.where(many[..., None], d, out[cut]+shadow)
    return out
@functools.lru_cache(3)
def lows(name): return dark(name)[0]
@functools.lru_cache(2)
def still(name): return difference(name)
def frame(n):
    name, (first, count) = next((k, v) for k, v in M['spans'].items() if v[0] <= n < v[0]+v[1]); file = f'move_{n:04d}'
    if name == 'toothpick': d = difference(file, 'low_out', still('move_%04d' % (sum(M['spans']['unplug'])-1)))
    elif name == 'plug': d = difference(file, 'low_in', still('move_held'))
    else: d = difference(file)
    np.save(f'layers/{file}.npy', d.astype(np.float16)); return n

# ---- The camera goes around the F4: turn_0000.npy and more, with all five pictures. Each one has few samples, but the pictures before
# and after it, and the two at rest, saw the same places. So first take the light of each place from all of these. ----
class S: pass
NEXT, ANGLE = 4, 2.   # how many pictures before and after it; and how much the camera can turn (degrees), before the light of a place looks different
class Seen:
    def __init__(self, name):
        j = json.load(open(f'layers/{name}.json')); c = j['cam']; w, h = j['size']; a, e = np.radians(c['az']), np.radians(c['el'])
        back = np.array([np.sin(a)*np.cos(e), np.sin(e), np.cos(a)*np.cos(e)]); right = np.array([np.cos(a), 0, -np.sin(a)]); half = c['width']/2/c['dist']
        self.cam = np.stack([c['at']+back*c['dist'], -back, right*half, np.cross(right, -back)*half*h/w])   # where it is, ahead, and half of the picture to the right and up
        self.board, self.light, self.samples = c.get('board', 0), j.get('light', 1), j['samples']
        x = dark(name+'_see')[0]; self.see = np.concatenate([x[:, :, 3], x[:, :, 4], x[:, :, 2, 2:], x[:, :, 2, :1]], -1); self.paint = np.maximum(x[:, :, 3], .03)
        rest = os.path.exists(f'layers/{name}-clean.npy'); x = np.load(f'layers/{name}-clean.npy') if rest else dark(name)[0]
        x[:, :, 0] /= self.light; x /= self.paint[:, :, None]
        self.x = x if rest else np.stack(list(S.threads.map(lambda k: calm(x[:, :, k], 1.), range(5))), 2)
@functools.lru_cache(2*NEXT+3)
def seen(name): return Seen(name)
@numba.njit(fastmath=True, nogil=True, cache=False)
def gather(out, total, i0, i1, see, cam, x, other, to, shift, weight):  # adds the light that another picture (x, other, to) has of the same places
    h, w = total.shape; H, W = other.shape[:2]; p = np.zeros(3); kx = 1/(to[2]**2).sum(); ky = 1/(to[3]**2).sum()
    for i in range(i0, i1):
        for j in range(w):
            z = see[i, j, 6]; a = (j+.5)/w*2-1; b = 1-(i+.5)/h*2; l = 0.
            for q in range(3): p[q] = cam[1, q]+cam[2, q]*a+cam[3, q]*b; l += p[q]**2
            for q in range(3): p[q] = cam[0, q]+p[q]*z/math.sqrt(l)-to[0, q]
            if see[i, j, 7] > 1.5: p[0] += shift
            far = p[0]*to[1, 0]+p[1]*to[1, 1]+p[2]*to[1, 2]; there = math.sqrt(p[0]**2+p[1]**2+p[2]**2)
            if far <= 0: continue
            u = ((p[0]*to[2, 0]+p[1]*to[2, 1]+p[2]*to[2, 2])/far*kx+1)/2*W-.5; v = (1-(p[0]*to[3, 0]+p[1]*to[3, 1]+p[2]*to[3, 2])/far*ky)/2*H-.5
            if not (u > -.5 and v > -.5 and u < W-.5 and v < H-.5): continue
            u = min(max(u, 0.), W-1.001); v = min(max(v, 0.), H-1.001); m = int(v); n = int(u)
            for y in (m, m+1):
                for k in (n, n+1):
                    e = ((other[y, k, 6]-there)/(.002*there))**2+(other[y, k, 7]-see[i, j, 7])**2*4
                    for q in range(3): e += (other[y, k, q]-see[i, j, q])**2*60+(other[y, k, 3+q]-see[i, j, 3+q])**2*20
                    if e > 9: continue
                    f = weight*math.exp(-e)*(1-abs(v-y))*(1-abs(u-k)); total[i, j] += f
                    for r in range(5):
                        for q in range(3): out[i, j, r, q] += f*x[y, k, r, q]
def turn(n):
    one = seen(f'turn_{n:04d}'); out = one.x.copy(); h, w = out.shape[:2]; total = np.ones((h, w), np.float32); rows = range(0, h, 60)
    for name in near(n):
        two = seen(name); angle = np.degrees(np.arccos(min(1, one.cam[1]@two.cam[1]))); weight = two.samples/one.samples*math.exp(-(angle/ANGLE)**2)
        if two is not one and weight > .02: list(S.threads.map(lambda i: gather(out, total, i, min(h, i+60), one.see, one.cam, two.x, two.see, two.cam, two.board-one.board, weight), rows))
    out /= total[..., None, None]; see = one.see
    out = np.stack(list(S.threads.map(lambda k: smooth(out[:, :, k], see[:, :, :3], see[:, :, 3:6], see[:, :, 7], *((5, .07) if k else (3, .16)), 30., 14.), range(5))), 2)*one.paint[:, :, None]
    out[:, :, 0] *= one.light; np.save(f'layers/turn_{n:04d}.npy', out.astype(np.float16))
def near(n): return ['top', 'idle']+[f'turn_{k:04d}' for k in range(max(0, n-NEXT), min(M['turn']['count'], n+NEXT+1))]

def old(name, *sources):  # is it not there, or older than what it is made of?
    file = f'layers/{name}.npy'; return not os.path.exists(file) or any(os.path.getmtime(f'layers/{x}') > os.path.getmtime(file) for x in sources)
if __name__ == '__main__':
    if old('idle-clean', 'idle.f32'): np.save('layers/idle-clean.npy', clean(look.layers('idle')[0]))
    if old('top-clean', 'top.f32', 'low.f32'):
        top = clean(look.layers('top')[0]); low = lows('low'); paint = np.maximum(low[:, :, 3], .03); part = top[Y:Y+H, X:X+W]
        for k in range(1, 5): part[:, :, k] = smooth(part[:, :, k]/paint, low[:, :, 3], low[:, :, 4], np.zeros((H, W), np.float32), 3, .1, 30., 14.)*paint  # the lights below the keys
        np.save('layers/top-clean.npy', top)
    jobs = int(os.environ.get('JOBS', 5)); todo = [n for n in range(sum(M['spans']['away'])) if old(f'move_{n:04d}', f'move_{n:04d}.f32', 'low.f32', 'low_out.f32', 'low_in.f32', 'move_held.f32', 'top-clean.npy')]
    if todo:
        with Pool(jobs) as p: print(len(list(p.imap(frame, todo, chunksize=2))), 'frames of the plug and the toothpick')
    S.threads = ThreadPool(jobs); todo = [n for n in range(M['turn']['count']) if old(f'turn_{n:04d}', *(x+y for x in near(n) for y in ('.f32', '_see.f32')))]
    for n in todo: turn(n)
    if todo: print(len(todo), 'frames of the camera')
