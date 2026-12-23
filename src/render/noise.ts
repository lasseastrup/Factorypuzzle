/* One tiling noise texture does the work of a texture library.
   R soft clouds, G cells, B fine grain, A long streaks. Everything repeats at 1. */
import * as THREE from 'three';

export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const N = 256;
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

function lattice(px: number, py: number, seed: number) {
  const r = mulberry(seed),
    g = new Float32Array(px * py * 2);
  for (let i = 0; i < px * py; i++) {
    const a = r() * Math.PI * 2;
    g[2 * i] = Math.cos(a);
    g[2 * i + 1] = Math.sin(a);
  }
  return (x: number, y: number) => {
    const X = Math.floor(x),
      Y = Math.floor(y),
      u = x - X,
      v = y - Y;
    const d = (i: number, j: number) => {
      const k = (((Y + j) % py) * px + ((X + i) % px)) * 2;
      return g[k] * (u - i) + g[k + 1] * (v - j);
    };
    const a = fade(u),
      b = fade(v);
    return (d(0, 0) * (1 - a) + d(1, 0) * a) * (1 - b) + (d(0, 1) * (1 - a) + d(1, 1) * a) * b;
  };
}
/** tiling fractal noise in 0..1; also used on the CPU to shape land */
export function fbm(px: number, py: number, oct: number, seed: number) {
  const o = Array.from({ length: oct }, (_, i) => lattice(px << i, py << i, seed + i * 17));
  return (u: number, v: number) => {
    let s = 0,
      a = 0.5;
    for (let i = 0; i < oct; i++) {
      s += a * o[i]((((u % 1) + 1) % 1) * (px << i), (((v % 1) + 1) % 1) * (py << i));
      a *= 0.5;
    }
    return 0.5 + s * 1.05;
  };
}
let tex: THREE.DataTexture | null = null;
export function noiseTexture() {
  if (tex) return tex;
  const d = new Uint8Array(N * N * 4),
    soft = fbm(4, 4, 5, 3),
    fine = fbm(32, 32, 3, 91),
    streak = fbm(3, 64, 3, 47);
  const r = mulberry(7),
    C = 10,
    pts = Array.from({ length: C * C }, () => [r(), r()]);
  const cell = (u: number, v: number) => {
    const x = u * C,
      y = v * C,
      X = Math.floor(x),
      Y = Math.floor(y);
    let a = 9,
      b = 9;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const p = pts[((Y + j + C) % C) * C + ((X + i + C) % C)],
          q = Math.hypot(X + i + p[0] - x, Y + j + p[1] - y);
        if (q < a) {
          b = a;
          a = q;
        } else if (q < b) b = q;
      }
    return Math.min(1, (b - a) * 1.15);
  };
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N,
        v = y / N,
        k = (y * N + x) * 4;
      d[k] = c(0.5 + (soft(u, v) - 0.5) * 1.35);
      d[k + 1] = c(cell(u, v));
      d[k + 2] = c(0.5 + (fine(u, v) - 0.5) * 1.6);
      d[k + 3] = c(0.5 + (streak(u, v) - 0.5) * 1.7);
    }
  tex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
