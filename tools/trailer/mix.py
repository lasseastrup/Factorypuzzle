"""Puts the reels of sound together: every shot's machines where the shot is, the score under them, and room for
whoever is speaking. Then as loud as a trailer should be, and no louder."""
import json, os, re, subprocess, sys
import numpy as np

FILM = sys.argv[1]; SR = 48000; D = os.path.join(FILM, 'sound')
shots = json.load(open(os.path.join(FILM, 'list.json'))); LENGTH = max(s['at'] + s['len'] for s in shots); N = int((LENGTH + 0.02) * SR)

def reel(name):
    p = os.path.join(D, name + '.wav')
    if not os.path.exists(p): print('  no reel:', name); return np.zeros((SR, 2), np.float32)
    return np.fromfile(p, np.float32, offset=44).reshape(-1, 2)

def lay(bed, x, at, gain=1.0, fade=0.004):
    x = x.copy(); f = int(fade * SR); x[:f] *= np.linspace(0, 1, f)[:, None]; e = int(0.4 * SR); x[-e:] *= np.linspace(1, 0, e)[:, None]
    i = int(round(at * SR)); n = min(len(x), len(bed) - i); bed[i:i + n] += x[:n] * gain

def smooth(x, up, down):
    """an envelope that is quick to rise and slow to fall, a hundred times a second"""
    h = SR // 100; e = np.sqrt(np.convolve((x ** 2).mean(1), np.ones(h) / h, 'same')[::h]); o = np.zeros_like(e); v = 0.0
    for i, a in enumerate(e): v += (a - v) * (1 - np.exp(-0.01 / (up if a > v else down))); o[i] = v
    return np.interp(np.arange(len(x)) / h, np.arange(len(o)), o)

LOUD = {'ore': 1.0, 'drill': 1.5, 'furnace': 1.5, 'line': 1.5, 'rolling': 1.6, 'strike': 1.9, 'dial': 1.9, 'wave': 1.1, 'three-two': 1.0, 'back': 0.8, 'organ': 0.9, 'title': 0.35, 'fox': 1.6, 'law': 0.5, 'fall': 0.6}
mach, music, voice, air = (np.zeros((N, 2)) for _ in range(4))
for s in shots: lay(mach, reel('machines-' + s['id']), s['at'], LOUD.get(s['id'], 1.4 if s['id'].startswith('bell-') else 0.8))
lay(music, reel('music'), 0); lay(voice, reel('voice'), 0); lay(air, reel('air'), 0)

talk = np.clip(smooth(voice, 0.05, 0.35) / 0.03, 0, 1)[:, None]
music *= 1 - 0.52 * talk; mach *= 1 - 0.38 * talk
t = np.arange(N) / SR
dark = np.interp(t, [0, 71.985, 72.06, 74, 77.9, 78], [1, 1, 0.34, 0.2, 0.0, 1])[:, None]  # and then nothing
out = (music + mach + air * 1.2) * dark + voice * 1.55
out *= np.interp(t, [0, LENGTH - 0.5, LENGTH - 0.05], [1, 1, 0])[:, None]

def save(x, p): x = np.clip(x, -1, 1); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'pcm_s24le', p], input=x.astype(np.float32).tobytes(), check=True)
def loudness(p): r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', p, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr; r = r[r.rindex('Summary'):]; return float(re.search(r'I:\s+(-?[\d.]+) LUFS', r)[1]), float(re.search(r'LRA:\s+([\d.]+)', r)[1]), float(re.search(r'Peak:\s+(-?[\d.]+|-inf) dBFS', r)[1])
def limit(x, ceil=0.89):
    """looks five thousandths of a second ahead"""
    w = int(0.005 * SR); need = np.minimum(1, ceil / np.maximum(1e-9, np.abs(x).max(1))); low = need.copy(); k = 1
    while k < w: s = min(k, w - k); low[:-s] = np.minimum(low[:-s], low[s:]); k += s
    g = np.empty_like(low); v = 1.0; r = np.exp(-1 / (0.09 * SR))
    for i in range(len(low)): a = low[i]; v = a if a < v else 1 - (1 - v) * r if 1 - (1 - v) * r < a else a; g[i] = v
    g = np.convolve(g, np.ones(w) / w, 'full')[:len(g)]; g = np.minimum(g, np.minimum(1, need) + 0.0) if False else g
    return np.roll(x, w, 0) * g[:, None] if w else x

raw = os.path.join(D, 'raw.wav'); peak = np.abs(out).max(); save(out / max(1, peak), raw); I, _, _ = loudness(raw); gain = 10 ** ((-14.5 - I) / 20) / max(1, peak)
mix = limit(out * gain); p = os.path.join(D, 'mix.wav'); save(mix, p); I, LRA, P = loudness(p); print(f'mix: {I} LUFS, range {LRA} LU, peak {P} dBFS')
for name, x in (('music', music), ('machines', mach), ('voice', voice), ('air', air)): print(f'  {name:9}', ' '.join(f'{20 * np.log10(max(1e-6, np.sqrt((x[int(a * SR):int((a + 6) * SR)] ** 2).mean()))) :6.1f}' for a in range(0, int(LENGTH), 6)))
