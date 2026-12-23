/* The instruments. Nothing here is recorded: bells and bars are sums of ringing modes, strings are
   Karplus and Strong's, and everything that holds a note is drawn as a spectrum and turned into sound by
   an inverse transform (Paul Nasca's PADsynth), which is why it loops without a seam.

   Pure functions of their arguments, so they can be run in a worker, on the page, or in a test. */

export interface Tone {
  sr: number;
  ch: Float32Array[];
  midi: number;
  loop?: boolean;
}
const TAU = Math.PI * 2;
export const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const rng = (s: string) => {
  let a = 2166136261;
  for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r());

/* ------------------------------------------------------------------------------- small tools */

/** one ringing mode, added in: a two-pole resonator that has been struck */
function mode(o: Float32Array, sr: number, f: number, a: number, t60: number, ph = 0, at = 0) {
  if (f > sr * 0.46 || f < 8 || a === 0) return;
  const w = (TAU * f) / sr,
    r = 10 ** (-3 / (t60 * sr)),
    c = 2 * r * Math.cos(w),
    d = -r * r;
  let y1 = a * Math.sin(ph),
    y0 = a * r * Math.sin(ph + w);
  const s = Math.max(0, Math.floor(at * sr)),
    n = Math.min(o.length, s + Math.ceil(t60 * sr * 1.25));
  if (s < n) o[s] += y1;
  if (s + 1 < n) o[s + 1] += y0;
  for (let i = s + 2; i < n; i++) {
    const y = c * y0 + d * y1;
    y1 = y0;
    y0 = y;
    o[i] += y;
  }
}
/** second-order filters, in place */
type FT = 'lp' | 'hp' | 'bp' | 'peak' | 'shelf';
function filt(x: Float32Array, sr: number, type: FT, f: number | ((t: number) => number), q = 0.707, db = 0) {
  let b0 = 1,
    b1 = 0,
    b2 = 0,
    a1 = 0,
    a2 = 0,
    x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  const mv = typeof f === 'function';
  const set = (fr: number) => {
    const w = TAU * Math.min(0.49, Math.max(1e-4, fr / sr)),
      c = Math.cos(w),
      al = Math.sin(w) / (2 * q),
      A = 10 ** (db / 40);
    let a0 = 1 + al;
    if (type === 'lp') {
      b0 = b2 = (1 - c) / 2;
      b1 = 1 - c;
      a1 = -2 * c;
      a2 = 1 - al;
    } else if (type === 'hp') {
      b0 = b2 = (1 + c) / 2;
      b1 = -(1 + c);
      a1 = -2 * c;
      a2 = 1 - al;
    } else if (type === 'bp') {
      b0 = al;
      b1 = 0;
      b2 = -al;
      a1 = -2 * c;
      a2 = 1 - al;
    } else if (type === 'peak') {
      a0 = 1 + al / A;
      b0 = 1 + al * A;
      b1 = a1 = -2 * c;
      b2 = 1 - al * A;
      a2 = 1 - al / A;
    } else {
      const s = 2 * Math.sqrt(A) * al;
      a0 = A + 1 - (A - 1) * c + s;
      b0 = A * (A + 1 + (A - 1) * c + s);
      b1 = -2 * A * (A - 1 + (A + 1) * c);
      b2 = A * (A + 1 + (A - 1) * c - s);
      a1 = 2 * (A - 1 - (A + 1) * c);
      a2 = A + 1 - (A - 1) * c - s;
    }
    b0 /= a0;
    b1 /= a0;
    b2 /= a0;
    a1 /= a0;
    a2 /= a0;
  };
  if (!mv) set(f as number);
  for (let i = 0; i < x.length; i++) {
    if (mv && (i & 63) === 0) set((f as any)(i / sr));
    const v = x[i],
      y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = y;
    x[i] = y;
  }
  return x;
}
const make = (sr: number, s: number) => new Float32Array(Math.ceil(sr * s));
function white(sr: number, s: number, r: () => number) {
  const o = make(sr, s);
  for (let i = 0; i < o.length; i++) o[i] = r() * 2 - 1;
  return o;
}
function env(x: Float32Array, sr: number, f: (t: number) => number) {
  for (let i = 0; i < x.length; i++) x[i] *= f(i / sr);
  return x;
}
const mix = (a: Float32Array, b: Float32Array, k = 1, at = 0, sr = 1) => {
  const s = Math.floor(at * sr);
  for (let i = 0; i < b.length && i + s < a.length; i++) a[i + s] += b[i] * k;
  return a;
};
function peak(ch: Float32Array[], to = 0.9) {
  let m = 0;
  for (const c of ch) for (let i = 0; i < c.length; i++) m = Math.max(m, Math.abs(c[i]));
  if (m > 0) for (const c of ch) for (let i = 0; i < c.length; i++) c[i] *= to / m;
  return ch;
}
/** no click at either end */
function ends(x: Float32Array, sr: number, a = 0.0004, b = 0.03) {
  const n = Math.floor(a * sr),
    m = Math.floor(b * sr);
  for (let i = 0; i < n; i++) x[i] *= i / n;
  for (let i = 0; i < m && i < x.length; i++) x[x.length - 1 - i] *= i / m;
  return x;
}
/** make a stretch of anything loop, by folding its end over its beginning */
function loopify(x: Float32Array, sr: number, over = 1): Float32Array {
  const n = Math.floor(over * sr),
    L = x.length - n,
    o = x.slice(0, L);
  for (let i = 0; i < n; i++) {
    const k = i / n;
    o[i] = x[i] * Math.sqrt(k) + x[L + i] * Math.sqrt(1 - k);
  }
  return o;
}
const one = (sr: number, x: Float32Array, midi: number, to = 0.9): Tone => ({ sr, ch: peak([ends(x, sr)], to), midi });

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  const cs = new Float64Array(n / 2),
    sn = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cs[i] = Math.cos((TAU * i) / n);
    sn[i] = Math.sin((TAU * i) / n);
  }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1,
      st = n / len;
    for (let i = 0; i < n; i += len)
      for (let j = 0, k = 0; j < h; j++, k += st) {
        const a = i + j,
          b = a + h,
          wr = cs[k],
          wi = sn[k],
          xr = re[b] * wr - im[b] * wi,
          xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
  }
}
interface Pad {
  sr?: number;
  bits?: number;
  amp: (k: number, f: number) => number;
  cents: number;
  spread?: number;
  ratio?: (k: number) => number;
  max?: number;
  air?: number;
  wide?: number;
  ranks?: number[];
}
/** a held note, as many players as you like */
function pad(name: string, midi: number, o: Pad): Tone {
  const sr = o.sr || 32000,
    N = 1 << (o.bits || 17),
    r = rng(name + midi),
    f0 = hz(midi),
    A = new Float64Array(N / 2),
    re = new Float64Array(N),
    im = new Float64Array(N),
    wide = o.wide ?? 0.8;
  for (const rank of o.ranks || [0])
    for (let k = 1; k <= (o.max || 60); k++) {
      const f = f0 * (o.ratio ? o.ratio(k) : k) * 2 ** (rank / 1200);
      if (f > sr * 0.44) break;
      const a = o.amp(k, f);
      if (a < 1e-5) continue;
      const bw = Math.max(0.35, (2 ** (o.cents / 1200) - 1) * f0 * k ** (o.spread ?? 1)),
        c = (f / sr) * N,
        w = Math.max(0.6, (bw / sr) * N),
        p = a / Math.sqrt(w);
      for (let i = Math.max(1, Math.floor(c - 4 * w)); i < Math.min(N / 2 - 1, c + 4 * w); i++)
        A[i] += p * Math.exp(-(((i - c) / w) ** 2));
    }
  if (o.air) {
    const c = (f0 / sr) * N;
    for (let i = Math.floor(c * 0.7); i < Math.min(N / 2 - 1, c * 7); i++) {
      const q = i / c;
      A[i] += (o.air * Math.exp(-((Math.log2(q) - 0.3) ** 2) * 0.9)) / Math.sqrt(c);
    }
  }
  for (let i = 1; i < N / 2 - 1; i++) {
    const a = A[i];
    if (a < 1e-7) continue;
    const pl = r() * TAU,
      w = (i / N) * sr < 180 ? 0 : wide,
      pr = pl + (r() - 0.5) * TAU * w,
      lr = a * Math.cos(pl),
      li = a * Math.sin(pl),
      rr = a * Math.cos(pr),
      ri = a * Math.sin(pr);
    re[i] = lr - ri;
    im[i] = li + rr;
    re[N - i] = lr + ri;
    im[N - i] = rr - li;
  }
  fft(re, im);
  const L = new Float32Array(N),
    R = new Float32Array(N);
  let e = 0;
  for (let i = 0; i < N; i++) e += re[i] * re[i] + im[i] * im[i];
  const g = 0.2 / Math.sqrt(e / (2 * N));
  for (let i = 0; i < N; i++) {
    L[i] = re[i] * g;
    R[i] = im[i] * g;
  }
  return { sr, ch: [L, R], midi, loop: true };
}
/** resonances of a throat or a wooden box, as gain at a frequency */
const formants = (f: number, F: [number, number, number][]) =>
  F.reduce((a, [c, w, g]) => a + g * Math.exp(-((Math.log2(f / c) / w) ** 2)), 0);

/* ------------------------------------------------------------------------------- things that are struck */

const SR = 44100;
/** [ratio, loudness, seconds] */
type Modes = [number, number, number][];
function struck(
  name: string,
  midi: number,
  M: Modes,
  o: { len?: number; ref?: number; hit?: number; tone?: number; knock?: number; beat?: number } = {},
): Tone {
  const f = hz(midi),
    r = rng(name + midi),
    k = (hz(o.ref ?? 74) / f) ** 0.45,
    len = Math.min(o.len ?? 6, Math.max(...M.map((m) => m[2])) * k * 0.95),
    x = make(SR, len);
  for (const [q, a, t] of M) {
    mode(x, SR, f * q, a, t * k, 0);
    if (o.beat) mode(x, SR, f * q * (1 + o.beat * (0.6 + r())), a * 0.38, t * k * 0.93, r() * 1.5);
  }
  const n = white(SR, 0.03, r);
  filt(n, SR, 'lp', o.tone ?? 5000);
  env(n, SR, (t) => Math.exp(-t * 420));
  mix(x, n, o.hit ?? 0.25);
  if (o.knock) {
    mode(x, SR, 780 + r() * 60, o.knock, 0.045);
    mode(x, SR, 1930, o.knock * 0.6, 0.03);
  }
  return one(SR, x, midi);
}
const BELL: Modes = [
  [0.5, 0.12, 5.5],
  [1, 1, 5],
  [2, 0.42, 2.9],
  [3, 0.3, 2],
  [4.02, 0.13, 1.1],
  [5.43, 0.1, 0.7],
  [6.8, 0.06, 0.42],
  [8.21, 0.045, 0.3],
  [10.4, 0.03, 0.18],
];
const CHURCH: Modes = [
  [0.5, 0.5, 8],
  [1, 0.8, 5.5],
  [1.2, 0.34, 4],
  [1.5, 0.22, 3],
  [2, 0.7, 3.4],
  [2.51, 0.18, 1.7],
  [2.67, 0.12, 1.5],
  [3.01, 0.26, 1.6],
  [4.03, 0.16, 1],
  [5.2, 0.08, 0.6],
  [6.6, 0.05, 0.4],
];
const VIBES: Modes = [
  [1, 1, 5.5],
  [4, 0.2, 1.5],
  [10.1, 0.05, 0.3],
  [2, 0.03, 2],
];
const CELESTA: Modes = [
  [1, 1, 3],
  [2, 0.09, 1.8],
  [4, 0.26, 1.1],
  [5.98, 0.05, 0.6],
  [9.3, 0.05, 0.22],
];
const LIGHT: Modes = [
  [1, 1, 6],
  [2, 0.16, 4.5],
  [3, 0.1, 3],
  [4, 0.04, 2.2],
  [5, 0.025, 1.5],
];
const BAR: Modes = [
  [1, 1, 1.5],
  [3.93, 0.2, 0.35],
  [9.4, 0.07, 0.09],
];
const ANVIL: Modes = [
  [1, 0.7, 0.9],
  [1.52, 0.42, 0.7],
  [2.24, 0.5, 0.55],
  [2.91, 0.3, 0.42],
  [3.63, 0.24, 0.32],
  [4.7, 0.2, 0.22],
  [5.9, 0.16, 0.16],
  [7.6, 0.1, 0.1],
];

function pluck(
  name: string,
  midi: number,
  o: { bright?: number; keep?: number; pos?: number; len?: number; body?: boolean } = {},
): Tone {
  const f = hz(midi),
    r = rng(name + midi),
    P = SR / f,
    S = 0.5,
    whole = Math.floor(P - S - 0.1),
    fr = P - S - whole,
    ap = (1 - fr) / (1 + fr),
    x = make(SR, o.len ?? 3.2),
    buf = new Float32Array(whole),
    ex = new Float32Array(whole);
  let lp = 0;
  const br = o.bright ?? 0.45;
  for (let i = 0; i < whole; i++) {
    lp += (r() * 2 - 1 - lp) * br;
    ex[i] = lp;
  }
  let mean = 0;
  for (const v of ex) mean += v / whole;
  const pp = Math.max(1, Math.floor((o.pos ?? 0.14) * whole));
  for (let i = 0; i < whole; i++) buf[i] = ex[i] - mean - (ex[(i - pp + whole) % whole] - mean) * 0.9;
  const keep = (o.keep ?? 0.9965) ** ((110 / Math.max(110, f)) * 2 + 0.35);
  let prev = 0,
    a0 = 0,
    a1 = 0,
    j = 0;
  for (let i = 0; i < x.length; i++) {
    const y = buf[j];
    x[i] = y;
    const s = (y + prev) * 0.5;
    prev = y;
    const z = ap * s + a0 - ap * a1;
    a0 = s;
    a1 = z;
    buf[j] = z * keep;
    if (++j >= whole) j = 0;
  }
  if (o.body !== false) {
    filt(x, SR, 'peak', 130, 1.4, 5);
    filt(x, SR, 'peak', 260, 1.6, 4);
    filt(x, SR, 'peak', 520, 1.2, 2);
  }
  filt(x, SR, 'hp', 60);
  env(x, SR, (t) => Math.min(1, t / 0.0012));
  const n = white(SR, 0.02, r);
  filt(n, SR, 'bp', 1800, 0.8);
  env(n, SR, (t) => Math.exp(-t * 500));
  mix(x, n, 0.12);
  return one(SR, x, midi);
}
function piano(midi: number): Tone {
  const f = hz(midi),
    r = rng('piano' + midi),
    x = make(SR, 5),
    B = 0.00035 * (f / 220) ** 1.4,
    t = 7 * (220 / f) ** 0.5;
  for (let k = 1; k < 16; k++) {
    const q = k * Math.sqrt(1 + B * k * k),
      a = k ** -1.75 * Math.abs(Math.sin(Math.PI * k * 0.121)) * 3.2,
      d = t / (1 + 0.42 * k);
    for (const c of [-0.55, 0.45, 0.1]) mode(x, SR, f * q * 2 ** (c / 1200), a / 3, d * (c === 0.1 ? 1.35 : 0.8), 0);
  }
  env(x, SR, (s) => 1 - Math.exp(-s / 0.0035));
  const n = white(SR, 0.09, r);
  filt(n, SR, 'lp', 420);
  env(n, SR, (s) => Math.exp(-s * 70));
  mix(x, n, 0.16);
  filt(x, SR, 'lp', 2600 + f * 2, 0.6);
  return one(SR, x, midi);
}
function bass(midi: number): Tone {
  const f = hz(midi),
    x = make(SR, 2.6);
  [
    [1, 1, 2.6],
    [2, 0.42, 1.5],
    [3, 0.16, 0.9],
    [4, 0.07, 0.5],
    [5, 0.03, 0.3],
  ].forEach(([k, a, t]) => mode(x, SR, f * k, a, t));
  env(x, SR, (t) => 1 - Math.exp(-t / 0.006));
  const n = white(SR, 0.03, rng('bass'));
  filt(n, SR, 'lp', 900);
  env(n, SR, (t) => Math.exp(-t * 200));
  mix(x, n, 0.14);
  return one(SR, x, midi);
}
function drum(kind: 'low' | 'frame' | 'boom'): Tone {
  const r = rng(kind),
    s = kind === 'boom' ? 3.4 : kind === 'frame' ? 1 : 0.8,
    x = make(SR, s),
    f1 = kind === 'boom' ? 42 : kind === 'frame' ? 92 : 73.4,
    f0 = f1 * (kind === 'boom' ? 1.9 : 1.55),
    d = kind === 'boom' ? 2.4 : kind === 'frame' ? 7 : 6.5;
  let p = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR;
    p += (TAU * (f1 + (f0 - f1) * Math.exp(-t * 26))) / SR;
    x[i] = Math.sin(p) * Math.exp(-t * d) * Math.min(1, t / 0.002);
  }
  const n = white(SR, 0.25, r);
  filt(n, SR, 'lp', kind === 'frame' ? 1500 : 420);
  env(n, SR, (t) => Math.exp(-t * (kind === 'frame' ? 45 : 60)));
  mix(x, n, kind === 'frame' ? 0.5 : 0.35);
  if (kind === 'frame') {
    mode(x, SR, 211, 0.3, 0.3);
    mode(x, SR, 338, 0.16, 0.2);
  }
  return one(SR, x, 38);
}

/* ------------------------------------------------------------------------------- things that are not notes */

function noise(name: string): Tone {
  const r = rng(name),
    N = (s: number) => white(SR, s, r),
    out = (x: Float32Array, to = 0.9) => one(SR, x, 60, to);
  let x: Float32Array;
  switch (name) {
    case 'shaker':
      x = N(0.09);
      filt(x, SR, 'hp', 5200);
      env(x, SR, (t) => Math.min(1, t / 0.012) * Math.exp(-t * 60));
      return out(x);
    case 'brush':
      x = N(0.3);
      filt(x, SR, 'bp', 3400, 0.6);
      env(x, SR, (t) => Math.min(1, t / 0.05) * Math.exp(-t * 14));
      return out(x);
    case 'tick':
      x = make(SR, 0.07);
      mode(x, SR, 2310, 0.7, 0.028);
      mode(x, SR, 3890, 0.5, 0.02);
      mode(x, SR, 6120, 0.3, 0.012);
      mode(x, SR, 930, 0.4, 0.03);
      return out(x);
    case 'tock':
      x = make(SR, 0.08);
      mode(x, SR, 1540, 0.8, 0.034);
      mode(x, SR, 2780, 0.4, 0.02);
      mode(x, SR, 640, 0.5, 0.036);
      return out(x);
    case 'wood':
      x = make(SR, 0.3);
      mode(x, SR, 412, 0.8, 0.11);
      mode(x, SR, 1013, 0.5, 0.06);
      mode(x, SR, 176, 0.9, 0.14);
      mix(
        x,
        env(filt(N(0.03), SR, 'lp', 3000), SR, (t) => Math.exp(-t * 260)),
        0.4,
      );
      return out(x);
    case 'knock':
      x = make(SR, 0.3);
      mode(x, SR, 148, 1, 0.13);
      mode(x, SR, 231, 0.6, 0.09);
      mix(
        x,
        env(filt(N(0.05), SR, 'lp', 700), SR, (t) => Math.exp(-t * 120)),
        0.6,
      );
      return out(x);
    case 'thump':
      x = make(SR, 0.45);
      mode(x, SR, 58, 1, 0.3);
      mode(x, SR, 96, 0.5, 0.18);
      mix(
        x,
        env(filt(N(0.12), SR, 'lp', 520), SR, (t) => Math.exp(-t * 55)),
        0.8,
      );
      return out(x);
    case 'click':
      x = make(SR, 0.05);
      mode(x, SR, 3150, 0.7, 0.014);
      mode(x, SR, 5200, 0.4, 0.008);
      mix(
        x,
        env(N(0.004), SR, (t) => Math.exp(-t * 1400)),
        0.3,
      );
      return out(x);
    case 'latch':
      x = make(SR, 0.22);
      for (const [t, k] of [
        [0, 0.6],
        [0.045, 0.8],
        [0.095, 1],
      ]) {
        mode(x, SR, 1880, 0.5 * k, 0.05, 0, t);
        mode(x, SR, 3320, 0.4 * k, 0.03, 0, t);
        mode(x, SR, 720, 0.6 * k, 0.05, 0, t);
        mode(x, SR, 5480, 0.2 * k, 0.018, 0, t);
      }
      return out(x);
    case 'ratchet': {
      x = make(SR, 1);
      for (let i = 0; i < 16; i++) {
        const t = i / 16 + (r() - 0.5) * 0.006,
          k = 0.7 + r() * 0.3;
        mode(x, SR, 2100 + r() * 200, 0.4 * k, 0.022, 0, Math.max(0, t));
        mode(x, SR, 3600 + r() * 300, 0.3 * k, 0.014, 0, Math.max(0, t));
        mode(x, SR, 820, 0.3 * k, 0.03, 0, Math.max(0, t));
      }
      peak([x]);
      return { sr: SR, ch: [x], midi: 60, loop: true };
    }
    case 'paper':
      x = N(0.42);
      filt(x, SR, 'bp', (t) => 1900 + 3800 * Math.min(1, t / 0.3), 0.7);
      {
        let g = 0;
        env(x, SR, (t) => {
          g += (r() - g) * 0.02;
          return Math.min(1, t / 0.03) * Math.exp(-Math.max(0, t - 0.12) * 11) * (0.35 + g);
        });
      }
      return out(x);
    case 'leaf': {
      x = make(SR, 0.95);
      const a = N(0.95);
      filt(a, SR, 'bp', (t) => 900 + 3600 * Math.sin(Math.min(1, t / 0.6) * Math.PI) ** 1.2, 0.55);
      let g = 0;
      env(a, SR, (t) => {
        g += (r() - g) * 0.013;
        return Math.sin(Math.min(1, t / 0.66) * Math.PI) ** 1.5 * (0.3 + g * 1.2);
      });
      mix(x, a);
      mix(
        x,
        env(filt(N(0.1), SR, 'lp', 900), SR, (t) => Math.exp(-t * 48)),
        0.5,
        0.6,
        SR,
      );
      return out(x);
    }
    case 'whoosh':
      x = N(1.5);
      filt(x, SR, 'bp', (t) => 260 + 1500 * Math.sin(Math.min(1, t / 1.4) * Math.PI) ** 2, 0.8);
      env(x, SR, (t) => Math.sin(Math.min(1, t / 1.45) * Math.PI) ** 2);
      return out(x);
    case 'pop': {
      x = make(SR, 0.16);
      let p = 0;
      for (let i = 0; i < x.length; i++) {
        const t = i / SR;
        p += (TAU * (300 + 900 * Math.exp(-t * 60))) / SR;
        x[i] = Math.sin(p) * Math.exp(-t * 32);
      }
      return out(x);
    }
    case 'rumble': {
      x = N(3.4);
      filt(x, SR, 'lp', 150);
      filt(x, SR, 'lp', 210);
      let g = 0;
      env(x, SR, (t) => {
        g += (r() - g) * 0.0008;
        return Math.min(1, t / 0.5) * Math.exp(-Math.max(0, t - 1.4) * 1.9) * (0.6 + g);
      });
      peak([x]);
      const s = N(3.4);
      filt(s, SR, 'bp', 700, 0.6);
      let q = 0;
      env(s, SR, (t) => {
        q += (r() - q) * 0.01;
        return Math.min(1, t / 0.4) * Math.exp(-Math.max(0, t - 1.2) * 2.4) * q;
      });
      peak([s]);
      mix(x, s, 0.16);
      return out(x);
    }
    case 'swell': {
      x = N(4);
      filt(x, SR, 'hp', 3000);
      filt(x, SR, 'bp', (t) => 4000 + 1500 * t, 0.5);
      env(x, SR, (t) => Math.min(1, t / 3.2) ** 2.6 * (t < 3.2 ? 1 : Math.exp(-(t - 3.2) * 5)));
      return out(x);
    }
    case 'shine': {
      x = make(SR, 3.6);
      for (let i = 0; i < 70; i++) mode(x, SR, 2600 + 7800 * r(), 0.4 * r(), 0.5 + 2 * r(), 0, r() * 0.35);
      const n = N(1.4);
      filt(n, SR, 'hp', 6000);
      env(n, SR, (t) => Math.min(1, t / 0.01) * Math.exp(-t * 3.4));
      peak([x], 0.5);
      mix(x, n, 0.18);
      return out(x);
    }
    case 'glassting': {
      x = make(SR, 5);
      [
        [1, 1, 5],
        [2.32, 0.5, 3],
        [4.25, 0.3, 1.6],
        [6.63, 0.16, 0.8],
        [9.38, 0.08, 0.4],
      ].forEach(([q, a, t]) => {
        mode(x, SR, 1174.7 * q, a, t);
        mode(x, SR, 1174.7 * q * 1.0021, a * 0.5, t * 0.9, 1);
      });
      return one(SR, x, 86);
    }
    case 'crackle': {
      x = make(SR, 6);
      const h = N(6);
      filt(h, SR, 'bp', 2600, 0.4);
      mix(x, h, 0.035);
      for (let i = 0; i < 90; i++) {
        const t = r() * 5.9,
          a = 0.15 + r() ** 4;
        mode(x, SR, 1400 + 3000 * r(), a * 0.6, 0.004 + 0.006 * r(), 0, t);
      }
      peak([x]);
      return { sr: SR, ch: [x], midi: 60, loop: true };
    }
    case 'breath':
      x = N(1.6);
      filt(x, SR, 'bp', (t) => 420 + 260 * Math.sin(Math.min(1, t / 1.2) * Math.PI), 1.1);
      filt(x, SR, 'lp', 1500);
      env(x, SR, (t) => Math.sin((Math.min(1, t / 0.5) * Math.PI) / 2) ** 2 * Math.exp(-Math.max(0, t - 0.35) * 4));
      return out(x);
    case 'rain': {
      x = make(SR, 2);
      const P = [86, 88, 90, 93, 95, 98, 100, 102];
      for (let i = 0; i < 22; i++) {
        const m = P[Math.floor(r() * P.length)],
          t = r() ** 1.4 * 1.15;
        mode(x, SR, hz(m), 0.25 + 0.5 * r(), 0.16 + 0.2 * r(), 0, t);
        mode(x, SR, hz(m) * 2.76, 0.12 * r(), 0.05, 0, t);
      }
      const n = N(1.2);
      filt(n, SR, 'hp', 3500);
      env(n, SR, (t) => Math.exp(-t * 4.5) * Math.min(1, t / 0.05));
      mix(x, n, 0.05);
      return out(x);
    }
    case 'shutter':
      x = make(SR, 0.2);
      for (const t of [0, 0.075]) {
        mix(
          x,
          env(filt(N(0.05), SR, 'bp', 2600, 0.7), SR, (q) => Math.exp(-q * 150)),
          0.9,
          t,
          SR,
        );
        mode(x, SR, 940, 0.3, 0.03, 0, t);
      }
      return out(x);
    case 'yip': {
      x = make(SR, 0.5);
      for (const [t0, f] of [
        [0, 760],
        [0.17, 900],
      ]) {
        let p = 0;
        for (let i = 0; i < SR * 0.12; i++) {
          const t = i / SR;
          p += (TAU * (f + 520 * Math.sin((t / 0.12) * Math.PI))) / SR;
          x[Math.floor(t0 * SR) + i] +=
            (Math.sin(p) + 0.4 * Math.sin(2 * p) + 0.2 * Math.sin(3 * p)) * Math.sin((t / 0.12) * Math.PI) ** 1.5;
        }
      }
      filt(x, SR, 'bp', 1500, 0.6);
      return out(x);
    }
  }
  return out(make(SR, 0.01));
}
/** birds: a few glides and trills each */
function chirp(n: number): Tone {
  const r = rng('bird' + n),
    x = make(SR, 1.7);
  let t0 = 0.02;
  const kind = n % 6,
    notes = [3, 6, 2, 9, 4, 5][kind];
  for (let k = 0; k < notes; k++) {
    const d = kind === 3 ? 0.05 : 0.07 + 0.09 * r(),
      f0 = (kind === 2 ? 1900 : 3000) + 1900 * r(),
      f1 = f0 * (0.72 + 0.62 * r()),
      tr = kind === 1 ? 26 : 0;
    let p = 0;
    for (let i = 0; i < d * SR; i++) {
      const u = i / (d * SR),
        f = f0 + (f1 - f0) * u * u + (tr ? 240 * Math.sin(TAU * tr * (i / SR)) : 0);
      p += (TAU * f) / SR;
      const j = Math.floor(t0 * SR) + i;
      if (j < x.length)
        x[j] += (Math.sin(p) + 0.12 * Math.sin(2 * p)) * Math.sin(u * Math.PI) ** 1.3 * (0.6 + 0.4 * r() * 0 + 0.4);
    }
    t0 += d + (kind === 3 ? 0.035 : 0.05 + 0.12 * r());
  }
  return one(SR, x, 60);
}
/** weather, as loops */
function air(name: string): Tone {
  const sr = 24000,
    len = name === 'surf' ? 19 : 13,
    r = rng(name),
    ch = [0, 1].map((c) => {
      const x = white(sr, len + 2, r),
        sl = (p: number, t: number, q = 0) => 0.5 + 0.5 * Math.sin((TAU * t) / p + q + c * 0.5);
      if (name === 'wind') {
        filt(x, sr, 'bp', (t) => 260 + 320 * sl(6.5, t) * sl(13, t, 1), 0.55);
        filt(x, sr, 'lp', 1400);
        env(x, sr, (t) => 0.35 + 0.65 * sl(13, t, 2) * sl(4.33, t));
      } else if (name === 'moor') {
        filt(x, sr, 'bp', (t) => 190 + 240 * sl(13, t), 1.1);
        const y = white(sr, len + 2, r);
        filt(y, sr, 'bp', (t) => 520 + 330 * sl(6.5, t, 1), 5);
        env(x, sr, (t) => 0.4 + 0.6 * sl(6.5, t));
        mix(x, y, 0.8);
      } else if (name === 'brook') {
        filt(x, sr, 'bp', 900, 0.5);
        let g = 0;
        env(x, sr, () => {
          g += (r() - 0.5 - g) * 0.02;
          return 0.5 + g * 6;
        });
        for (let i = 0; i < 900; i++) mode(x, sr, 500 + 1500 * r() ** 2, 0.16 * r(), 0.03 + 0.05 * r(), 0, r() * (len + 1.9));
      } else if (name === 'surf') {
        const w = (t: number, p: number, q: number) => {
          const u = ((t + q + c * 0.35) % p) / p;
          return u < 0.32 ? Math.sin(((u / 0.32) * Math.PI) / 2) ** 2 : Math.exp(-(u - 0.32) * 4.2);
        };
        filt(x, sr, 'lp', (t) => 380 + 3400 * w(t, 9.5, 0) + 900 * w(t, 6.333, 3), 0.4);
        env(x, sr, (t) => 0.2 + 0.8 * w(t, 9.5, 0) + 0.35 * w(t, 6.333, 3));
      } else if (name === 'still') {
        filt(x, sr, 'bp', (t) => 1500 + 500 * sl(13, t), 9);
        const y = white(sr, len + 2, r);
        filt(y, sr, 'lp', 240);
        env(y, sr, (t) => 0.4 + 0.6 * sl(6.5, t));
        env(x, sr, (t) => 0.5 * sl(13, t, 1) ** 2);
        mix(x, y, 0.7);
      }
      return loopify(x, sr, 2);
    });
  peak(ch, 0.8);
  return { sr, ch, midi: 60, loop: true };
}
/** the shape of a room. It has to be cut to the measure of whatever is playing it. */
export function room(name: string, sr = 44100): Tone {
  const S: Record<string, [number, number, number, number, number[][]]> = {
    meadow: [
      1.7,
      6500,
      1700,
      0.012,
      [
        [0.019, 0.5],
        [0.031, 0.4],
        [0.047, 0.3],
      ],
    ],
    highlands: [
      3.6,
      5200,
      900,
      0.03,
      [
        [0.043, 0.4],
        [0.37, 0.32],
        [0.66, 0.2],
      ],
    ],
    sea: [
      3,
      7800,
      1800,
      0.022,
      [
        [0.027, 0.4],
        [0.061, 0.3],
      ],
    ],
    snow: [
      4.8,
      5200,
      1100,
      0.026,
      [
        [0.033, 0.35],
        [0.071, 0.25],
      ],
    ],
    void: [7, 7000, 700, 0.04, [[0.05, 0.3]]],
  };
  const [t60, f0, f1, pre, taps] = S[name] || S.meadow,
    r = rng('room' + name),
    len = t60 * 1.05 + pre;
  const ch = [0, 1].map((c) => {
    const x = make(sr, len),
      p = Math.floor((pre + c * 0.0007) * sr);
    let y = 0,
      y2 = 0;
    for (let i = p; i < x.length; i++) {
      const t = (i - p) / sr,
        fc = f1 + (f0 - f1) * Math.exp((-3.2 * t) / t60),
        a = 1 - Math.exp((-TAU * fc) / sr);
      y += (gauss(r) - y) * a;
      y2 += (y - y2) * Math.min(1, a * 1.6);
      x[i] = y2 * 10 ** ((-3 * t) / t60) * Math.min(1, t / 0.012 + 0.12);
    }
    for (const [t, a] of taps) {
      const n = Math.floor(t * (c ? 1.07 : 1) * sr),
        L = Math.floor(0.004 * sr);
      for (let i = 0; i < L; i++) if (n + i < x.length) x[n + i] += gauss(r) * a * (1 - i / L) * 0.5;
    }
    filt(x, sr, 'hp', 140);
    return x;
  });
  let e = 0;
  for (const c of ch) for (const v of c) e += v * v;
  const g = 1 / Math.sqrt(e / 2);
  for (const c of ch) for (let i = 0; i < c.length; i++) c[i] *= g;
  return { sr, ch, midi: 60 };
}

/* ------------------------------------------------------------------------------- the cupboard */

const str = (k: number, f: number) =>
  (1 / k) *
  (0.25 +
    formants(f, [
      [260, 0.55, 0.9],
      [480, 0.5, 0.9],
      [1050, 0.7, 0.8],
      [2600, 0.6, 0.8],
    ]));
const HELD: Record<string, { at: number[]; pad: Pad }> = {
  warm: {
    at: [43, 50, 56, 62, 68, 74],
    pad: { amp: (k, f) => k ** -1.7 * Math.exp(-f / 1900), cents: 34, spread: 0.9, max: 24 },
  },
  strings: { at: [43, 50, 57, 64, 71, 78, 85], pad: { amp: (k, f) => str(k, f) * Math.exp(-f / 5200), cents: 30, spread: 0.95 } },
  choir: {
    at: [50, 56, 62, 68, 74, 80],
    pad: {
      amp: (k, f) =>
        k ** -0.85 *
        (0.03 +
          formants(f, [
            [430, 0.45, 1],
            [820, 0.4, 0.55],
            [2700, 0.28, 0.12],
            [3400, 0.25, 0.07],
          ])),
      cents: 36,
      spread: 0.85,
      air: 0.012,
    },
  },
  aah: {
    at: [50, 56, 62, 68, 74, 80],
    pad: {
      amp: (k, f) =>
        k ** -0.7 *
        (0.03 +
          formants(f, [
            [720, 0.42, 1],
            [1180, 0.34, 0.75],
            [2850, 0.28, 0.3],
            [3600, 0.25, 0.16],
          ])),
      cents: 38,
      spread: 0.85,
      air: 0.02,
    },
  },
  reed: {
    at: [43, 50, 57, 64, 71, 78],
    pad: {
      amp: (k, f) =>
        k ** -0.95 *
        (k % 2 ? 1 : 0.62) *
        Math.exp(-f / 2600) *
        (0.4 +
          formants(f, [
            [520, 0.6, 0.8],
            [1500, 0.5, 0.5],
          ])),
      cents: 7,
      spread: 0.6,
      ranks: [-5, 5],
      wide: 0.55,
    },
  },
  glass: {
    at: [62, 69, 76, 83, 90],
    pad: { amp: (k) => [0, 1, 0.2, 0.09, 0.03, 0.012][k] || 0, cents: 6, spread: 0.7, max: 5, air: 0.006, ranks: [0, 3] },
  },
  flute: {
    at: [62, 68, 74, 80, 86],
    pad: {
      amp: (k, f) => ([0, 1, 0.42, 0.2, 0.07, 0.035, 0.015][k] || 0) * Math.exp(-f / 7000),
      cents: 7,
      spread: 0.6,
      max: 6,
      air: 0.075,
      wide: 0.25,
    },
  },
  cello: { at: [45, 52, 59, 66, 73], pad: { amp: (k, f) => str(k, f) * Math.exp(-f / 3600), cents: 11, spread: 0.7, wide: 0.3 } },
};
const HIT: Record<string, { at: number[]; f: (m: number) => Tone }> = {
  bell: { at: [62, 70, 78, 86, 94], f: (m) => struck('bell', m, BELL, { beat: 0.0016, hit: 0.2, knock: 0.05 }) },
  church: {
    at: [50, 58, 66, 74, 82],
    f: (m) => struck('church', m, CHURCH, { beat: 0.0012, hit: 0.22, tone: 3200, knock: 0.08, len: 7 }),
  },
  vibes: { at: [62, 70, 78, 86, 94], f: (m) => struck('vibes', m, VIBES, { hit: 0.1, tone: 2400 }) },
  celesta: { at: [62, 70, 78, 86, 94], f: (m) => struck('celesta', m, CELESTA, { hit: 0.14, tone: 3800, knock: 0.05 }) },
  light: { at: [62, 70, 78, 86, 94], f: (m) => struck('light', m, LIGHT, { beat: 0.0011, hit: 0.05, tone: 2500, len: 7 }) },
  bar: { at: [45, 53, 61, 69], f: (m) => struck('bar', m, BAR, { ref: 57, hit: 0.3, tone: 1200 }) },
  anvil: { at: [69, 78], f: (m) => struck('anvil', m, ANVIL, { hit: 0.5, tone: 7000, len: 1.2 }) },
  pluck: { at: [50, 57, 64, 71, 78, 85], f: (m) => pluck('pluck', m) },
  harp: { at: [50, 57, 64, 71, 78, 85], f: (m) => pluck('harp', m, { bright: 0.3, keep: 0.9984, pos: 0.32, len: 4.5 }) },
  pizz: { at: [43, 52, 61], f: (m) => pluck('pizz', m, { bright: 0.35, keep: 0.975, pos: 0.2, len: 1 }) },
  piano: { at: [50, 58, 66, 74, 82], f: piano },
  bass: { at: [33, 40, 47], f: bass },
  low: { at: [38], f: () => drum('low') },
  frame: { at: [38], f: () => drum('frame') },
  boom: { at: [38], f: () => drum('boom') },
};
export const NOISES =
  'shaker brush tick tock wood knock thump click latch ratchet paper leaf whoosh pop rumble swell shine glassting crackle breath rain shutter yip'.split(
    ' ',
  );
export const AIRS = 'wind moor brook surf still'.split(' ');
/** every sample there is, as "name:n" */
export function list(name: string): string[] {
  if (HELD[name]) return HELD[name].at.map((m) => `${name}:${m}`);
  if (HIT[name]) return HIT[name].at.map((m) => `${name}:${m}`);
  if (name === 'bird') return [0, 1, 2, 3, 4, 5, 6, 7].map((n) => `bird:${n}`);
  return [`${name}:0`];
}
export function build(id: string): Tone {
  const [name, s] = id.split(':'),
    m = +s;
  if (name === 'room') {
    const [r, sr] = s.split('@');
    return room(r, +sr || undefined);
  }
  if (HELD[name]) return pad(name, m, HELD[name].pad);
  if (HIT[name]) return HIT[name].f(m);
  if (name === 'bird') return chirp(m);
  if (AIRS.includes(name)) return air(name);
  return noise(name);
}
