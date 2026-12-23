"""Four exposures are not a blur, they are four pictures. Between two of them everything is somewhere on the way, so this
finds the way (optical flow, both directions) and fills it in, and adds it all up as light, which is how a shutter does it.
Without OpenCV (pip install opencv-python-headless) they are simply added up."""
import numpy as np
from PIL import Image
try:
    import cv2; cv2.setNumThreads(1)
except ImportError: cv2 = None

LUT = ((np.arange(256) / 255.0) ** 2.2).astype(np.float32); SHUTTER, STEP, MOST = 0.62, 2.0, 24  # open for this much of the frame; a picture every so many pixels, but no more than this
def film(light): return (np.clip(light, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)
def read(f, size): im = Image.open(f).convert('RGB'); return np.asarray(im if im.size == size else im.resize(size, Image.LANCZOS))

def smear(files, size):
    E = [read(f, size) for f in files]; L = [LUT[a] for a in E]
    if cv2 is None or len(E) == 1: return film(sum(L) / len(L))
    (W, H), n = size, len(E); small = [cv2.createCLAHE(3.0, (8, 8)).apply(cv2.resize(cv2.cvtColor(a, cv2.COLOR_RGB2GRAY), (W // 2, H // 2), interpolation=cv2.INTER_AREA)) for a in E]
    X, Y = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32)); flow = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); flow.setUseSpatialPropagation(True)
    def way(a, b): return cv2.resize(cv2.medianBlur(flow.calc(a, b, None), 5), (W, H), interpolation=cv2.INTER_LINEAR) * 2
    def moved(a, w, t): return cv2.remap(a, X - w[..., 0] * t, Y - w[..., 1] * t, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    out, total = np.zeros((H, W, 3), np.float32), 0.0
    for k in range(min(n - 1, int(np.ceil(SHUTTER * n)))):
        there, back = way(small[k], small[k + 1]), way(small[k + 1], small[k]); m = int(np.clip(np.ceil(np.percentile(np.hypot(there[..., 0], there[..., 1]), 97) / STEP), 1, MOST))
        for t in ((np.arange(m) + 0.5) / m).tolist():
            if k + t > SHUTTER * n: break
            out += (moved(L[k], there, t) * (1 - t) + moved(L[k + 1], back, 1 - t) * t) / m; total += 1 / m
    return film(out / total)
