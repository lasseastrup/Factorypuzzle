/* From a list of corners to something an item can ride along. */

export const BELT_Y = 0.34;
export const RISE = 0.56; // how far one belt climbs to clear another
const DS = 0.1;

export interface Path {
  n: number;
  len: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  tx: Float32Array;
  tz: Float32Array;
}

/** Round the corners and resample evenly. */
export function buildPath(way: number[], rMax = 0.72): Path {
  const px: number[] = [],
    pz: number[] = [];
  const add = (x: number, z: number) => {
    const k = px.length - 1;
    if (k < 0 || Math.hypot(px[k] - x, pz[k] - z) > 1e-5) {
      px.push(x);
      pz.push(z);
    }
  };
  const m = way.length / 2;
  add(way[0], way[1]);
  for (let i = 1; i < m - 1; i++) {
    const ax = way[2 * i - 2],
      az = way[2 * i - 1],
      bx = way[2 * i],
      bz = way[2 * i + 1],
      cx = way[2 * i + 2],
      cz = way[2 * i + 3];
    const la = Math.hypot(bx - ax, bz - az),
      lc = Math.hypot(cx - bx, cz - bz);
    if (la < 1e-6 || lc < 1e-6) continue;
    const ux = (bx - ax) / la,
      uz = (bz - az) / la,
      vx = (cx - bx) / lc,
      vz = (cz - bz) / lc;
    if (Math.abs(ux * vx + uz * vz) > 0.999) {
      add(bx, bz);
      continue;
    }
    const r = Math.min(rMax, i === 1 ? la - 0.06 : la / 2, i === m - 2 ? lc - 0.06 : lc / 2);
    const ox = bx - ux * r + vx * r,
      oz = bz - uz * r + vz * r,
      K = 10;
    for (let k = 0; k <= K; k++) {
      const t = ((k / K) * Math.PI) / 2;
      add(ox - vx * r * Math.cos(t) + ux * r * Math.sin(t), oz - vz * r * Math.cos(t) + uz * r * Math.sin(t));
    }
  }
  add(way[2 * m - 2], way[2 * m - 1]);

  const cum = [0];
  for (let i = 1; i < px.length; i++) cum.push(cum[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]));
  const len = cum[cum.length - 1] || 1e-3;
  const n = Math.max(2, Math.round(len / DS) + 1);
  const p: Path = {
    n,
    len,
    x: new Float32Array(n),
    y: new Float32Array(n),
    z: new Float32Array(n),
    tx: new Float32Array(n),
    tz: new Float32Array(n),
  };
  let k = 0;
  for (let i = 0; i < n; i++) {
    const s = (len * i) / (n - 1);
    while (k < px.length - 2 && cum[k + 1] < s) k++;
    const seg = Math.max(1e-6, cum[k + 1] - cum[k]),
      u = Math.min(1, Math.max(0, (s - cum[k]) / seg));
    p.x[i] = px[k] + (px[k + 1] - px[k]) * u;
    p.z[i] = pz[k] + (pz[k + 1] - pz[k]) * u;
    p.y[i] = BELT_Y;
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1),
      b = Math.min(n - 1, i + 1);
    const dx = p.x[b] - p.x[a],
      dz = p.z[b] - p.z[a],
      d = Math.hypot(dx, dz) || 1;
    p.tx[i] = dx / d;
    p.tz[i] = dz / d;
  }
  return p;
}

export interface Pt {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
  slope: number;
}
export function pointAt(p: Path, s: number, out: Pt): Pt {
  const f = Math.max(0, Math.min(p.n - 1.0001, (s / p.len) * (p.n - 1))),
    i = f | 0,
    u = f - i,
    j = i + 1;
  out.x = p.x[i] + (p.x[j] - p.x[i]) * u;
  out.y = p.y[i] + (p.y[j] - p.y[i]) * u;
  out.z = p.z[i] + (p.z[j] - p.z[i]) * u;
  out.tx = p.tx[i] + (p.tx[j] - p.tx[i]) * u;
  out.tz = p.tz[i] + (p.tz[j] - p.tz[i]) * u;
  out.slope = ((p.y[j] - p.y[i]) * (p.n - 1)) / p.len;
  return out;
}

/** nearest point on a path: distance and arc position */
export function nearest(p: Path, x: number, z: number): { d: number; s: number } {
  let best = Infinity,
    at = 0;
  for (let i = 0; i < p.n; i++) {
    const d = (p.x[i] - x) ** 2 + (p.z[i] - z) ** 2;
    if (d < best) {
      best = d;
      at = i;
    }
  }
  return { d: Math.sqrt(best), s: (at / (p.n - 1)) * p.len };
}

const ramp = (d: number) => (d < 0.4 ? 1 : d > 1.4 ? 0 : 0.5 + 0.5 * Math.cos(((d - 0.4) / 1.0) * Math.PI));
/** between two bridges close together a belt does not come all the way down again: how much of the height it keeps */
const keep = (gap: number) => {
  const t = Math.min(1, Math.max(0, (5 - gap) / 2.2));
  return t * t * (3 - 2 * t);
};

/** Where two belts cross, one of them climbs. The newer one, unless that would leave it climbing into
    the side of a machine. */
export function relevel(links: { way: number[]; seq: number; path: Path }[]) {
  const L = [...links].sort((a, b) => a.seq - b.seq),
    was = L.map((l) => l.path);
  for (const l of L) l.path = { ...l.path, y: new Float32Array(l.path.n).fill(BELT_Y) };
  const cells = L.map((l) => straightCells(l.way));
  const humps: { s: number; h: number }[][] = L.map(() => []),
    over: number[][] = L.map(() => []);
  const crossings: { i: number; j: number; x: number; z: number }[] = [];
  for (let j = 1; j < L.length; j++)
    for (let i = 0; i < j; i++) {
      for (const [key, axis] of cells[j]) {
        const other = cells[i].get(key);
        if (other != null && other !== axis) {
          const [x, z] = key.split(',').map(Number);
          crossings.push({ i, j, x: x / 2, z: z / 2 });
        }
      }
    }
  const shape = (k: number) => {
    const p = L[k].path,
      hs = humps[k].sort((a, b) => a.s - b.s);
    for (let q = 0; q < p.n; q++) {
      const s = (q / (p.n - 1)) * p.len;
      let y = 0;
      for (const h of hs) y = Math.max(y, h.h * ramp(Math.abs(s - h.s)));
      for (let i = 1; i < hs.length; i++) {
        const a = hs[i - 1],
          b = hs[i];
        if (s > a.s && s < b.s && !over[k].some((o) => o > a.s && o < b.s)) y = Math.max(y, Math.min(a.h, b.h) * keep(b.s - a.s));
      }
      const e = Math.min(s, p.len - s),
        g = e < 0.7 ? Math.max(0, e / 0.7) : 1;
      p.y[q] = BELT_Y + y * g * g * (3 - 2 * g);
    }
  };
  for (const c of crossings) {
    const si = nearest(L[c.i].path, c.x, c.z).s,
      sj = nearest(L[c.j].path, c.x, c.z).s;
    const ri = Math.min(si, L[c.i].path.len - si),
      rj = Math.min(sj, L[c.j].path.len - sj);
    const up = rj < 0.95 && ri > rj ? c.i : c.j,
      under = up === c.i ? c.j : c.i;
    const s = up === c.i ? si : sj,
      su = up === c.i ? sj : si;
    over[under].push(su);
    if (humps[under].length > 1) shape(under); // it stays low, to be passed over
    const pu = L[under].path,
      base = pu.y[Math.round((su / pu.len) * (pu.n - 1))] - BELT_Y;
    humps[up].push({ s, h: base + RISE });
    shape(up);
  }
  /* a belt whose course did not change keeps its identity, so nothing downstream rebuilds it */
  L.forEach((l, k) => {
    if (was[k].y.length === l.path.y.length && was[k].y.every((v, q) => Math.abs(v - l.path.y[q]) < 1e-6)) l.path = was[k];
  });
  return crossings.map((c) => ({ x: c.x, z: c.z }));
}

/** lattice points a belt runs straight through, with the axis it runs along (0 z, 1 x) */
function straightCells(way: number[]): Map<string, number> {
  const out = new Map<string, number>();
  for (let i = 0; i + 3 < way.length; i += 2) {
    const ax = Math.round(way[i] * 2),
      az = Math.round(way[i + 1] * 2),
      bx = Math.round(way[i + 2] * 2),
      bz = Math.round(way[i + 3] * 2);
    const dx = Math.sign(bx - ax),
      dz = Math.sign(bz - az),
      n = Math.max(Math.abs(bx - ax), Math.abs(bz - az));
    for (let k = 1; k < n; k++) out.set(`${ax + dx * k},${az + dz * k}`, dx ? 1 : 0);
  }
  return out;
}
