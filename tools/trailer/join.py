"""Puts the frames in order. Where a frame has several exposures they become one blurred one, with what is written on the
glass laid over it, sharp."""
import json, os, shutil, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
from smear import read, smear

FILM, W, H = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); HZ = 30; SEQ = os.path.join(FILM, 'seq')

def one(job):
    out, src = job; glass = [f for f in src if f.endswith('-g.png')]; src = [f for f in src if f not in glass]
    if len(src) == 1 and Image.open(src[0]).size == (W, H): shutil.copyfile(src[0], out); return
    a = smear(src, (W, H)) if len(src) > 1 else read(src[0], (W, H))
    if glass: g = np.asarray(Image.open(glass[0]).convert('RGBA').resize((W, H), Image.LANCZOS)).astype(np.float32); k = g[..., 3:] / 255; a = (a * (1 - k) + g[..., :3] * k + 0.5).astype(np.uint8)
    Image.fromarray(a).save(out, quality=97, subsampling=0)

if __name__ == '__main__':
    shots = json.load(open(os.path.join(FILM, 'list.json')))['shots']; shutil.rmtree(SEQ, ignore_errors=True); os.makedirs(SEQ); jobs = []; n = round(max(s['at'] + s['len'] for s in shots) * HZ)
    for s in shots:
        d = os.path.join(FILM, 'frames', s['id']); have = {}
        for f in sorted(os.listdir(d)) if os.path.isdir(d) else []: have.setdefault(int(f[:4]), []).append(os.path.join(d, f))
        for i in range(round(s['len'] * HZ)):
            if i not in have: print('missing', s['id'], i); continue
            jobs.append((os.path.join(SEQ, f'{round(s["at"] * HZ) + i:05d}.jpg'), have[i]))
    with ProcessPoolExecutor(4) as x: list(x.map(one, jobs, chunksize=8))
    out = os.path.join(FILM, 'trailer.mp4'); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(HZ), '-i', os.path.join(SEQ, '%05d.jpg'), '-i', os.path.join(FILM, 'sound', 'mix.wav'), '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', os.environ.get('CRF', '17'), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', out], check=True); print(len(jobs), 'of', n, 'frames;', round(os.path.getsize(out) / 1e6, 1), 'MB')
