# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 Tim Samshuijzen
#
# check.py - python check.py f4studio.mp4: counts the frames, and shows where the picture jumps (a cut or a flicker).
# The window of VIBE opens and closes at once, so two large jumps are right.
import subprocess, sys, numpy as np
name, W, H = sys.argv[1], 480, 270
ask = lambda what: subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', what, '-of', 'csv=p=0', name], capture_output=True, text=True, check=True).stdout.strip()
size, rate, length = ask('stream=width,height'), ask('stream=r_frame_rate'), float(ask('format=duration')); a, b = map(int, rate.split('/')); fps = a/b
data = subprocess.run(['ffmpeg', '-v', 'error', '-i', name, '-vf', f'scale={W}:{H},format=gray', '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
f = np.frombuffer(data, np.uint8).reshape(-1, H, W); step = np.array([0]+[np.abs(f[i].astype(np.int16)-f[i-1]).mean() for i in range(1, len(f))])
print(f'{size}, {fps:g} frames a second, {len(f)} frames, {length:.2f} s')
assert abs(len(f)/fps-length) < 2/fps, 'frames are missing'
assert f[:-int(2*fps)].reshape(-1, H*W).mean(1).min() > 10, 'a black picture before the end'
if fps >= 30: print('jumps at:', ', '.join(f'{i/fps:.2f} s ({step[i]:.0f})' for i in range(2, len(f)-2) if step[i] > 4*max(step[i-1], step[i+1], .25)))
