# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Tim Samshuijzen
#
# wood.py - makes wood.png, a large piece of table for the 3D scene, from the free parts of the photo of the F4: its two
# full-width strips, turned around and joined along the grain.
import os, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
src = Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../src/img/keychron-f4-he.jpg')).convert('RGB')
K = src.width / 2501
im = (np.asarray(src, np.float32) / 255) ** 2.2
free = np.ones(im.shape[:2], np.float32)
for x0, y0, x1, y1 in [(520, 385, 1240, 1190), (1365, 465, 1960, 1090)]: free[int(y0*K):int(y1*K), int(x0*K):int(x1*K)] = 0
s = 260
lum = im.mean(-1)
slow = gaussian_filter(lum*free, s) / np.maximum(gaussian_filter(free, s), 1e-3)
mean = lum[free > 0].mean()
flat = im / slow[..., None] * mean
top, bottom = flat[4:int(383*K)], flat[int(1196*K):-4]
tone = np.array([.255, .118, .056])
def even(p):  # one tone for all strips: the slow part of each colour, and how strong the grain is
    l = np.log(np.maximum(p, 1e-3)); q = np.pad(l, ((200, 200), (200, 200), (0, 0)), mode='reflect')
    slow = np.stack([gaussian_filter(q[..., c], 85) for c in range(3)], -1)[200:-200, 200:-200]
    d = l - slow; d *= .30 / d.std() ; d = d*.8 + d.mean(-1, keepdims=True)*.2
    return np.exp(np.log(tone) + d + .25*(slow - slow.mean((0, 1))).mean(-1, keepdims=True))
top, bottom = even(top), even(bottom)
print(top.shape, bottom.shape)
strips = [top, bottom[:, ::-1], top[::-1], bottom[::-1], top[:, ::-1], bottom, top[::-1, ::-1], bottom[::-1, ::-1]]
O = 110
def cut(err):  # the cheapest way from left to right
    c = err.T.copy()
    for i in range(1, len(c)):
        p = np.pad(c[i-1], 1, constant_values=1e9); c[i] += np.minimum(np.minimum(p[:-2], p[1:-1]), p[2:])
    m = np.zeros_like(c); j = int(c[-1].argmin())
    for i in range(len(c)-1, -1, -1):
        m[i, j:] = 1
        if i: lo = max(0, j-1); j = lo + int(c[i-1, lo:j+2].argmin())
    return m.T
out = strips[0]
for p in strips[1:]:
    m = gaussian_filter(cut(((p[:O]-out[-O:])**2).sum(-1)), 2.5)[..., None]
    out = np.concatenate([out[:-O], out[-O:]*(1-m) + p[:O]*m, p[O:]])
out = np.clip(out, 0, 1) ** (1/2.2)
print(out.shape)
i = Image.fromarray((out*255).astype(np.uint8)); i.save('wood.png')
