# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Tim Samshuijzen
#
# look.py - for compose.py: develops the light of a render to a picture, as a camera does (AgX), and reads the renders.
import json, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
AGX = np.array([[0.842479062253094, 0.0784335999999992, 0.0792237451477643], [0.0423282422610123, 0.878468636469772, 0.0791661274605434], [0.0423756549057051, 0.0784336, 0.879142973793104]], np.float32)
AGXI = np.linalg.inv(AGX).astype(np.float32)
def develop(x, exposure=1.0, punch=1.32, sat=1.36):
    v = np.maximum(x*exposure, 1e-10) @ AGX.T
    v = np.clip((np.log2(v) + 12.47393) / 16.5, 0, 1)
    v2 = v*v; v4 = v2*v2
    v = 15.5*v4*v2 - 40.14*v4*v + 31.96*v4 - 6.868*v2*v + .4298*v2 + .1191*v - .00232
    v = np.maximum(v, 0) ** punch; l = v @ np.array([.2126, .7152, .0722], np.float32); v = l[..., None] + sat*(v - l[..., None])
    return np.clip(v @ AGXI.T, 0, 1)
def bloom(x, k=1.0):
    h = x.shape[0]
    small = x[:h//4*4, :x.shape[1]//4*4].reshape(h//4, 4, -1, 4, 3).mean((1, 3)); big = np.zeros_like(small)
    for sg, w in [(h/540, .5), (h/170, .3), (h/50, .2)]:
        for c in range(3): big[..., c] += w*gaussian_filter(small[..., c], sg)
    up = np.stack([np.asarray(Image.fromarray(big[..., c]).resize((x.shape[1], h), Image.BICUBIC)) for c in range(3)], -1)
    return x*(1-.055*k) + up*.055*k
def layers(name):
    j = json.load(open(f'layers/{name}.json')); part = j.get('part') or [0, 0, *j['size']]
    return np.fromfile(f'layers/{name}.f32', np.float32).reshape(part[3], part[2], 5, 3), j
def colour(rgb):  # the light of an LED, for a camera
    return np.array(rgb, np.float32) @ np.array([[1.05, -.035, -.03], [-.05, 1.0, -.03], [-.03, .10, 1.35]], np.float32)
