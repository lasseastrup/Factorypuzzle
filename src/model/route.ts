/* Where a belt goes. A* over the half-metre lattice, with the direction of travel in the state so that
   turns can be priced: a belt should look laid by somebody who cared. */

import { DIRS, footprint, type Plot } from './types.ts';

export interface Cand { x: number; z: number; d: number; c: number; tag?: any }
export interface Route { way: number[]; start: Cand; goal: Cand; cost: number }

const CLEAR = 0.34;                         // from the edge of a machine to the middle of a belt
const TURN = 1.0, CRAMP = 2.2, CROSS = 1.3, HUG = 0.22;

/** What already stands on the plot, as the router sees it. */
export class Field {
  nx: number; nz: number;
  block: Uint8Array;                        // 1: inside something
  run: [Uint8Array, Uint8Array];            // a belt runs through here along z / along x
  hard: Uint8Array;                         // corners, ports, forks: may not be crossed
  near: Uint8Array;                         // beside a machine: allowed, slightly discouraged
  constructor(p: Plot, skipLinks?: Set<string>, skipEnts?: Set<string>) {
    const nx = this.nx = Math.round(p.w * 2) + 1, nz = this.nz = Math.round(p.h * 2) + 1, n = nx * nz;
    this.block = new Uint8Array(n); this.hard = new Uint8Array(n); this.near = new Uint8Array(n);
    this.run = [new Uint8Array(n), new Uint8Array(n)];
    for (let i = 0; i < nx; i++) { this.block[i] = 1; this.block[(nz - 1) * nx + i] = 1; }
    for (let j = 0; j < nz; j++) { this.block[j * nx] = 1; this.block[j * nx + nx - 1] = 1; }
    const rect = (x: number, z: number, w: number, h: number) => {
      const i0 = Math.ceil((x - w / 2 - 1) * 2), i1 = Math.floor((x + w / 2 + 1) * 2);
      const j0 = Math.ceil((z - h / 2 - 1) * 2), j1 = Math.floor((z + h / 2 + 1) * 2);
      for (let j = Math.max(0, j0); j <= Math.min(nz - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) {
        const dx = Math.abs(i / 2 - x) - w / 2, dz = Math.abs(j / 2 - z) - h / 2;
        if (dx < CLEAR && dz < CLEAR) this.block[j * nx + i] = 1;
        else if (dx < 0.6 && dz < 0.6) this.near[j * nx + i] = 1;
      }
    };
    for (const e of p.ents) {
      if (skipEnts && skipEnts.has(e.id)) continue;
      if (e.type === 'junction') { this.hard[this.at(e.x, e.z)] = 1; continue; }
      const f = footprint(e); rect(e.x, e.z, f.w, f.h);
    }
    for (const r of p.rocks) rect(r.x, r.z, r.w, r.h);
    for (const nd of p.nodes) if (!p.ents.some((e) => e.node === nd.id)) rect(nd.x, nd.z, 2, 2);
    for (const l of p.links) if (!skipLinks || !skipLinks.has(l.id)) this.belt(l.way);
  }
  at(x: number, z: number) { return Math.round(z * 2) * this.nx + Math.round(x * 2); }
  belt(way: number[]) {
    const m = way.length / 2;
    for (let i = 0; i + 1 < m; i++) {
      const ax = Math.round(way[2 * i] * 2), az = Math.round(way[2 * i + 1] * 2), bx = Math.round(way[2 * i + 2] * 2), bz = Math.round(way[2 * i + 3] * 2);
      const dx = Math.sign(bx - ax), dz = Math.sign(bz - az), n = Math.max(Math.abs(bx - ax), Math.abs(bz - az)), r = this.run[dx ? 1 : 0];
      for (let k = 0; k <= n; k++) {
        const c = (az + dz * k) * this.nx + ax + dx * k;
        r[c] = 1;
        if (k === 0 || k === n) this.hard[c] = 1;
      }
    }
  }
}

/** Distance from every lattice point to a drawn line, filled in as it is asked for. */
class StrokeField {
  d: Float32Array; s: number[]; nx: number;
  constructor(s: number[], nx: number, n: number) { this.s = s; this.nx = nx; this.d = new Float32Array(n).fill(-1); }
  at(c: number): number {
    if (this.d[c] >= 0) return this.d[c];
    const x = (c % this.nx) / 2, z = Math.floor(c / this.nx) / 2, s = this.s;
    let best = Infinity;
    if (s.length === 2) best = Math.hypot(x - s[0], z - s[1]);
    for (let i = 0; i + 3 < s.length; i += 2) {
      const ax = s[i], az = s[i + 1], vx = s[i + 2] - ax, vz = s[i + 3] - az, L = vx * vx + vz * vz;
      const t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L)) : 0;
      best = Math.min(best, Math.hypot(ax + vx * t - x, az + vz * t - z));
    }
    return (this.d[c] = Math.min(4, best));
  }
}

export interface RouteOpts { stroke?: number[]; pull?: number; tight?: boolean }

export function route(F: Field, starts: Cand[], goals: Cand[], o: RouteOpts = {}): Route | null {
  if (!starts.length || !goals.length) return null;
  const { nx, nz } = F, S = nx * nz * 8;
  const g = new Float32Array(S).fill(Infinity), prev = new Int32Array(S).fill(-1), shut = new Uint8Array(S);
  const seeds = new Map<number, Cand>(), ends = new Map<number, Cand>();
  let gx0 = Infinity, gx1 = -Infinity, gz0 = Infinity, gz1 = -Infinity;
  for (const q of goals) {
    const c = F.at(q.x, q.z), k = c * 4 + q.d, had = ends.get(k);
    if (!had || had.c > q.c) ends.set(k, q);
    gx0 = Math.min(gx0, q.x); gx1 = Math.max(gx1, q.x); gz0 = Math.min(gz0, q.z); gz1 = Math.max(gz1, q.z);
  }
  const goalCell = new Set(goals.map((q) => F.at(q.x, q.z)));
  const h = (c: number) => {
    const x = (c % nx) / 2, z = Math.floor(c / nx) / 2;
    return Math.max(0, gx0 - x, x - gx1) + Math.max(0, gz0 - z, z - gz1);
  };
  const stroke = o.stroke && o.stroke.length >= 2 ? new StrokeField(o.stroke, nx, nx * nz) : null, pull = o.pull ?? 1.0;
  const heap = new Heap();
  for (const s of starts) {
    const c = F.at(s.x, s.z), k = (c * 4 + s.d) * 2;
    if (s.c < g[k]) { g[k] = s.c; seeds.set(k, s); heap.push(s.c + h(c), k); }
  }
  let best = Infinity, bestK = -1, bestEnd: Cand | null = null;
  while (heap.n) {
    const f = heap.topF(), k = heap.pop();
    if (f >= best) break;
    if (shut[k]) continue;
    shut[k] = 1;
    const settled = k & 1, sd = k >> 1, c = sd >> 2, d = sd & 3, x = c % nx, z = (c / nx) | 0;
    const isSeed = prev[k] < 0;
    const onBelt = !isSeed && (F.run[0][c] || F.run[1][c]);
    for (let t = 0; t < 3; t++) {
      const e = t === 0 ? d : (d + (t === 1 ? 1 : 3)) & 3;
      if (t && (isSeed || onBelt)) continue;            // leave squarely; never turn on top of another belt
      const X = x + DIRS[e][0], Z = z + DIRS[e][1];
      if (X < 0 || Z < 0 || X >= nx || Z >= nz) continue;
      const q = Z * nx + X, axis = e & 1;
      let step = 0.5;
      if (t) step += settled ? TURN : TURN + CRAMP;
      if (stroke) step += pull * 0.5 * stroke.at(q);
      const end = ends.get(q * 4 + e);
      if (end) {
        const total = g[k] + step + end.c;
        if (total < best) { best = total; bestK = k; bestEnd = end; }
        if (F.block[q] || goalCell.has(q)) continue;
      } else if (goalCell.has(q)) continue;
      if (F.block[q]) continue;
      if (F.run[axis][q] || F.hard[q]) continue;
      if (F.run[axis ^ 1][q]) step += CROSS + (isSeed ? 3 : 0);
      if (F.near[q]) step += HUG;
      /* running alongside another belt, close enough to touch it */
      const px = DIRS[(e + 1) & 3][0], pz = DIRS[(e + 1) & 3][1], a = (Z + pz) * nx + X + px, b = (Z - pz) * nx + X - px;
      if ((F.run[axis][a] || F.run[axis][b])) { if (!o.tight) continue; step += 5; }
      if (F.hard[a] || F.hard[b]) step += 0.6;
      const nk = ((q * 4 + e) << 1) | (t ? 0 : 1), ng = g[k] + step;
      if (ng < g[nk] - 1e-6) { g[nk] = ng; prev[nk] = k; heap.push(ng + h(q), nk); }
    }
  }
  if (!bestEnd) return o.tight === undefined ? route(F, starts, goals, { ...o, tight: true }) : null;
  const pts: number[] = [bestEnd.x, bestEnd.z];
  let k = bestK, first = k;
  while (k >= 0) { const c = k >> 3; pts.push((c % nx) / 2, ((c / nx) | 0) / 2); first = k; k = prev[k]; }
  const way: number[] = [], been = new Set<number>();
  for (let i = pts.length - 2; i >= 0; i -= 2) {
    const c = F.at(pts[i], pts[i + 1]);
    if (been.has(c)) return null;                       // tied itself in a knot: only happens where there is no sensible way
    been.add(c); way.push(pts[i], pts[i + 1]);
  }
  return { way: corners(way), start: seeds.get(first)!, goal: bestEnd, cost: best };
}

/** drop every point that is not a corner */
export function corners(p: number[]): number[] {
  const out = [p[0], p[1]];
  for (let i = 2; i < p.length - 2; i += 2) {
    const ax = p[i] - out[out.length - 2], az = p[i + 1] - out[out.length - 1], bx = p[i + 2] - p[i], bz = p[i + 3] - p[i + 1];
    if (Math.abs(ax * bz - az * bx) > 1e-9 || ax * bx + az * bz < 0) out.push(p[i], p[i + 1]);
  }
  out.push(p[p.length - 2], p[p.length - 1]);
  return out;
}

class Heap {
  n = 0; f = new Float32Array(1024); k = new Int32Array(1024);
  topF() { return this.f[0]; }
  push(f: number, k: number) {
    if (this.n === this.f.length) { const F = new Float32Array(this.n * 2), K = new Int32Array(this.n * 2); F.set(this.f); K.set(this.k); this.f = F; this.k = K; }
    let i = this.n++;
    while (i) { const p = (i - 1) >> 1; if (this.f[p] <= f) break; this.f[i] = this.f[p]; this.k[i] = this.k[p]; i = p; }
    this.f[i] = f; this.k[i] = k;
  }
  pop(): number {
    const top = this.k[0], f = this.f[--this.n], k = this.k[this.n];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.n) break;
      if (c + 1 < this.n && this.f[c + 1] < this.f[c]) c++;
      if (this.f[c] >= f) break;
      this.f[i] = this.f[c]; this.k[i] = this.k[c]; i = c;
    }
    this.f[i] = f; this.k[i] = k;
    return top;
  }
}
