/* Where a belt goes. A* over the half-metre lattice, with the direction of travel in the state so that
   turns can be priced: a belt should look laid by somebody who cared.

   A line drawn by hand is an instruction and not a request. The belt keeps within a lane either side of it,
   which leaves it free to be straight where the hand shook; and if the best way would leave the line
   altogether, to cut a corner or skip a loop, it is made to go by way of the line's own corners. */

import { DIRS, footprint, type Plot } from './types.ts';

export interface Cand {
  x: number;
  z: number;
  d: number;
  c: number;
  tag?: any;
}
export interface Route {
  way: number[];
  start: Cand;
  goal: Cand;
  cost: number;
}

const CLEAR = 0.34; // from the edge of a machine to the middle of a belt
const TURN = 1.0,
  CRAMP = 2.2,
  CROSS = 1.3,
  HUG = 0.22;

/** What already stands on the plot, as the router sees it. */
export class Field {
  nx: number;
  nz: number;
  block: Uint8Array; // 1: inside something
  run: [Uint8Array, Uint8Array]; // a belt runs through here along z / along x
  hard: Uint8Array; // corners, ports, forks: may not be crossed
  near: Uint8Array; // beside a machine: allowed, slightly discouraged
  constructor(p: Plot, skipLinks?: Set<string>, skipEnts?: Set<string>) {
    const nx = (this.nx = Math.round(p.w * 2) + 1),
      nz = (this.nz = Math.round(p.h * 2) + 1),
      n = nx * nz;
    this.block = new Uint8Array(n);
    this.hard = new Uint8Array(n);
    this.near = new Uint8Array(n);
    this.run = [new Uint8Array(n), new Uint8Array(n)];
    for (let i = 0; i < nx; i++) {
      this.block[i] = 1;
      this.block[(nz - 1) * nx + i] = 1;
    }
    for (let j = 0; j < nz; j++) {
      this.block[j * nx] = 1;
      this.block[j * nx + nx - 1] = 1;
    }
    const rect = (x: number, z: number, w: number, h: number) => {
      const i0 = Math.ceil((x - w / 2 - 1) * 2),
        i1 = Math.floor((x + w / 2 + 1) * 2);
      const j0 = Math.ceil((z - h / 2 - 1) * 2),
        j1 = Math.floor((z + h / 2 + 1) * 2);
      for (let j = Math.max(0, j0); j <= Math.min(nz - 1, j1); j++)
        for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) {
          const dx = Math.abs(i / 2 - x) - w / 2,
            dz = Math.abs(j / 2 - z) - h / 2;
          if (dx < CLEAR && dz < CLEAR) this.block[j * nx + i] = 1;
          else if (dx < 0.6 && dz < 0.6) this.near[j * nx + i] = 1;
        }
    };
    for (const e of p.ents) {
      if (skipEnts && skipEnts.has(e.id)) continue;
      if (e.type === 'junction') {
        this.hard[this.at(e.x, e.z)] = 1;
        continue;
      }
      const f = footprint(e);
      rect(e.x, e.z, f.w, f.h);
    }
    for (const r of p.rocks) rect(r.x, r.z, r.w, r.h);
    for (const nd of p.nodes) if (!p.ents.some((e) => e.node === nd.id)) rect(nd.x, nd.z, 2, 2);
    for (const l of p.links) if (!skipLinks || !skipLinks.has(l.id)) this.belt(l.way);
  }
  at(x: number, z: number) {
    return Math.round(z * 2) * this.nx + Math.round(x * 2);
  }
  belt(way: number[]) {
    const m = way.length / 2;
    for (let i = 0; i + 1 < m; i++) {
      const ax = Math.round(way[2 * i] * 2),
        az = Math.round(way[2 * i + 1] * 2),
        bx = Math.round(way[2 * i + 2] * 2),
        bz = Math.round(way[2 * i + 3] * 2);
      const dx = Math.sign(bx - ax),
        dz = Math.sign(bz - az),
        n = Math.max(Math.abs(bx - ax), Math.abs(bz - az)),
        r = this.run[dx ? 1 : 0];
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
  d: Float32Array;
  s: number[];
  nx: number;
  constructor(s: number[], nx: number, n: number) {
    this.s = s;
    this.nx = nx;
    this.d = new Float32Array(n).fill(-1);
  }
  cost(c: number, pull: number) {
    return pull * this.at(c);
  }
  at(c: number): number {
    if (this.d[c] >= 0) return this.d[c];
    const x = (c % this.nx) / 2,
      z = Math.floor(c / this.nx) / 2,
      s = this.s;
    let best = Infinity;
    if (s.length === 2) best = Math.hypot(x - s[0], z - s[1]);
    for (let i = 0; i + 3 < s.length; i += 2) {
      const ax = s[i],
        az = s[i + 1],
        vx = s[i + 2] - ax,
        vz = s[i + 3] - az,
        L = vx * vx + vz * vz;
      const t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L)) : 0;
      best = Math.min(best, Math.hypot(ax + vx * t - x, az + vz * t - z));
    }
    return (this.d[c] = Math.min(4, best));
  }
}

/** What it costs to be off a line somebody drew. Where it runs with the lattice it is taken at its word; where it
    runs across, the belt cannot follow in any case, and is let go in longer strides instead of shaking after it. */
class HandField {
  d: Float32Array;
  s: number[];
  nx: number;
  lane: number[] = [];
  constructor(raw: number[], nx: number, n: number) {
    const m = raw.length,
      s = (this.s = [raw[0], raw[1], ...bends(raw, 40, 0.45).flat(), raw[m - 2], raw[m - 1]]);
    this.nx = nx;
    this.d = new Float32Array(n).fill(-1);
    for (let i = 0; i + 3 < s.length; i += 2) {
      const a = Math.atan2(s[i + 3] - s[i + 1], s[i + 2] - s[i]);
      this.lane.push(0.4 + 1.1 * Math.abs(Math.sin(2 * a)) ** 1.5);
    }
  }
  cost(c: number, _pull = 1): number {
    if (this.d[c] >= 0) return this.d[c];
    const x = (c % this.nx) / 2,
      z = Math.floor(c / this.nx) / 2,
      s = this.s;
    let best = Infinity;
    for (let i = 0; i + 3 < s.length; i += 2) {
      const ax = s[i],
        az = s[i + 1],
        vx = s[i + 2] - ax,
        vz = s[i + 3] - az,
        L = vx * vx + vz * vz,
        t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L)) : 0,
        d = Math.min(4, Math.hypot(ax + vx * t - x, az + vz * t - z)),
        w = this.lane[i >> 1];
      best = Math.min(best, d < w ? d * 0.2 : w * 0.2 + (d - w) * 1.4);
    }
    return (this.d[c] = best);
  }
}

export interface RouteOpts {
  stroke?: number[];
  pull?: number;
  tight?: boolean;
  /** the stroke is somebody's hand, just now */
  hand?: boolean;
}
const STRAY = 1.6,
  GATE = 0.75;

/** how far a line wanders from another, leaving out the bits that are on top of what it joins */
function strays(F: Field, s: number[], way: number[]): number {
  const w = new StrokeField(way, F.nx, F.nx * F.nz),
    n = way.length;
  let most = 0;
  for (let i = 0; i < s.length; i += 2) {
    const x = Math.max(0, Math.min((F.nx - 1) / 2, s[i])),
      z = Math.max(0, Math.min((F.nz - 1) / 2, s[i + 1])),
      c = F.at(x, z);
    if (F.block[c] || Math.hypot(x - way[0], z - way[1]) < 1.2 || Math.hypot(x - way[n - 2], z - way[n - 1]) < 1.2) continue;
    most = Math.max(most, w.at(c));
  }
  return most;
}
/** the corners a line could not do without, leaving out its ends */
export function bends(s: number[], most = 8, eps = 1.2): [number, number][] {
  for (let e = eps; ; e *= 1.35) {
    const keep: number[] = [],
      split = (a: number, b: number) => {
        const ax = s[a],
          az = s[a + 1],
          vx = s[b] - ax,
          vz = s[b + 1] - az,
          L = vx * vx + vz * vz;
        let far = e,
          at = -1;
        for (let i = a + 2; i < b; i += 2) {
          const t = L > 0 ? Math.max(0, Math.min(1, ((s[i] - ax) * vx + (s[i + 1] - az) * vz) / L)) : 0,
            d = Math.hypot(ax + vx * t - s[i], az + vz * t - s[i + 1]);
          if (d > far) {
            far = d;
            at = i;
          }
        }
        if (at >= 0) {
          split(a, at);
          keep.push(at);
          split(at, b);
        }
      };
    split(0, s.length - 2);
    if (keep.length <= most) return keep.map((i) => [s[i], s[i + 1]]);
  }
}

export function route(F: Field, starts: Cand[], goals: Cand[], o: RouteOpts = {}): Route | null {
  const r = find(F, starts, goals, o),
    s = o.stroke;
  if (!r || !o.hand || !s || s.length < 6) return r;
  const was = strays(F, s, r.way);
  if (was <= STRAY) return r;
  /* it has left the line */
  const gates: number[][] = [];
  for (const [x, z] of bends(s)) {
    let best: number[] = [];
    for (const reach of [GATE, GATE * 2]) {
      for (let j = Math.ceil((z - reach) * 2); j <= (z + reach) * 2; j++)
        for (let i = Math.ceil((x - reach) * 2); i <= (x + reach) * 2; i++) {
          if (i < 1 || j < 1 || i >= F.nx - 1 || j >= F.nz - 1 || Math.hypot(i / 2 - x, j / 2 - z) > reach) continue;
          const c = j * F.nx + i;
          if (!F.block[c] && !F.hard[c]) best.push(c);
        }
      if (best.length) break;
    }
    if (best.length) gates.push(best);
  }
  if (!gates.length) return r;
  const q = find(F, starts, goals, o, gates);
  return q && strays(F, s, q.way) < was - 0.4 && !touching(q.way) ? q : r;
}
/** a belt that runs along beside itself */
function touching(way: number[]): boolean {
  const at = new Map<string, number>();
  let n = 0;
  const cells: [number, number][] = [];
  for (let i = 0; i + 3 < way.length; i += 2) {
    const dx = Math.sign(way[i + 2] - way[i]),
      dz = Math.sign(way[i + 3] - way[i + 1]),
      m = Math.round(Math.max(Math.abs(way[i + 2] - way[i]), Math.abs(way[i + 3] - way[i + 1])) * 2);
    for (let k = i ? 1 : 0; k <= m; k++) {
      const x = Math.round(way[i] * 2) + dx * k,
        z = Math.round(way[i + 1] * 2) + dz * k;
      cells.push([x, z]);
      at.set(x + ',' + z, n++);
    }
  }
  return cells.some(([x, z], i) =>
    DIRS.some(([a, b]) => {
      const j = at.get(x + a + ',' + (z + b));
      return j != null && Math.abs(j - i) > 2;
    }),
  );
}

function find(F: Field, starts: Cand[], goals: Cand[], o: RouteOpts, gates: number[][] = []): Route | null {
  if (!starts.length || !goals.length) return null;
  const { nx, nz } = F,
    L = nx * nz * 8,
    G = gates.length,
    S = L * (G + 1);
  const g = new Float32Array(S).fill(Infinity),
    prev = new Int32Array(S).fill(-1),
    shut = new Uint8Array(S);
  const seeds = new Map<number, Cand>(),
    ends = new Map<number, Cand>();
  let gx0 = Infinity,
    gx1 = -Infinity,
    gz0 = Infinity,
    gz1 = -Infinity;
  for (const q of goals) {
    const c = F.at(q.x, q.z),
      k = c * 4 + q.d,
      had = ends.get(k);
    if (!had || had.c > q.c) ends.set(k, q);
    gx0 = Math.min(gx0, q.x);
    gx1 = Math.max(gx1, q.x);
    gz0 = Math.min(gz0, q.z);
    gz1 = Math.max(gz1, q.z);
  }
  const goalCell = new Set(goals.map((q) => F.at(q.x, q.z)));
  const last = (x: number, z: number) => Math.max(0, gx0 - x, x - gx1) + Math.max(0, gz0 - z, z - gz1);
  /* what has to be gone through on the way, in order: a layer of the map for each */
  const inGate = gates.map((q) => new Set(q)),
    mid = gates.map((q) => {
      let x = 0,
        z = 0;
      for (const c of q) {
        x += (c % nx) / 2;
        z += Math.floor(c / nx) / 2;
      }
      x /= q.length;
      z /= q.length;
      return { x, z, r: Math.max(...q.map((c) => Math.abs((c % nx) / 2 - x) + Math.abs(Math.floor(c / nx) / 2 - z))) };
    });
  const rest = new Array(G + 1).fill(0);
  for (let i = G - 1; i >= 0; i--) {
    const a = mid[i],
      b = mid[i + 1];
    rest[i] = rest[i + 1] + Math.max(0, b ? Math.abs(a.x - b.x) + Math.abs(a.z - b.z) - a.r - b.r : last(a.x, a.z) - a.r);
  }
  const h = (c: number, w: number) => {
    const x = (c % nx) / 2,
      z = Math.floor(c / nx) / 2,
      m = mid[w];
    return m ? Math.max(0, Math.abs(x - m.x) + Math.abs(z - m.z) - m.r) + rest[w] : last(x, z);
  };
  const stroke =
      o.stroke && o.stroke.length >= 2
        ? o.hand && o.stroke.length >= 4
          ? new HandField(o.stroke, nx, nx * nz)
          : new StrokeField(o.stroke, nx, nx * nz)
        : null,
    pull = o.pull ?? 1.0;
  const heap = new Heap();
  for (const s of starts) {
    const c = F.at(s.x, s.z),
      k = (c * 4 + s.d) * 2;
    if (s.c < g[k]) {
      g[k] = s.c;
      seeds.set(k, s);
      heap.push(s.c + h(c, 0), k);
    }
  }
  let best = Infinity,
    bestK = -1,
    bestEnd: Cand | null = null;
  while (heap.n) {
    const f = heap.topF(),
      k = heap.pop();
    if (f >= best) break;
    if (shut[k]) continue;
    shut[k] = 1;
    const w = (k / L) | 0,
      k0 = k - w * L,
      settled = k0 & 1,
      sd = k0 >> 1,
      c = sd >> 2,
      d = sd & 3,
      x = c % nx,
      z = (c / nx) | 0;
    const isSeed = prev[k] < 0;
    const onBelt = !isSeed && (F.run[0][c] || F.run[1][c]);
    for (let t = 0; t < 3; t++) {
      const e = t === 0 ? d : (d + (t === 1 ? 1 : 3)) & 3;
      if (t && (isSeed || onBelt)) continue; // leave squarely; never turn on top of another belt
      const X = x + DIRS[e][0],
        Z = z + DIRS[e][1];
      if (X < 0 || Z < 0 || X >= nx || Z >= nz) continue;
      const q = Z * nx + X,
        axis = e & 1;
      let step = 0.5;
      if (t) step += settled ? TURN : TURN + CRAMP;
      if (stroke) step += 0.5 * stroke.cost(q, pull);
      const end = w === G ? ends.get(q * 4 + e) : undefined;
      if (end) {
        const total = g[k] + step + end.c;
        if (total < best) {
          best = total;
          bestK = k;
          bestEnd = end;
        }
        if (F.block[q] || goalCell.has(q)) continue;
      } else if (goalCell.has(q)) continue;
      if (F.block[q]) continue;
      if (F.run[axis][q] || F.hard[q]) continue;
      if (F.run[axis ^ 1][q]) step += CROSS + (isSeed ? 3 : 0);
      if (F.near[q]) step += HUG;
      /* running alongside another belt, close enough to touch it */
      const px = DIRS[(e + 1) & 3][0],
        pz = DIRS[(e + 1) & 3][1],
        a = (Z + pz) * nx + X + px,
        b = (Z - pz) * nx + X - px;
      if (F.run[axis][a] || F.run[axis][b]) {
        if (!o.tight) continue;
        step += 5;
      }
      if (F.hard[a] || F.hard[b]) step += 0.6;
      let u = w;
      while (u < G && inGate[u].has(q)) u++;
      const nk = u * L + (((q * 4 + e) << 1) | (t ? 0 : 1)),
        ng = g[k] + step;
      if (ng < g[nk] - 1e-6) {
        g[nk] = ng;
        prev[nk] = k;
        heap.push(ng + h(q, u), nk);
      }
    }
  }
  if (!bestEnd) return o.tight === undefined ? find(F, starts, goals, { ...o, tight: true }, gates) : null;
  const pts: number[] = [bestEnd.x, bestEnd.z];
  let k = bestK,
    first = k;
  while (k >= 0) {
    const c = (k % L) >> 3;
    pts.push((c % nx) / 2, ((c / nx) | 0) / 2);
    first = k;
    k = prev[k];
  }
  const way: number[] = [],
    been = new Set<number>();
  for (let i = pts.length - 2; i >= 0; i -= 2) {
    const c = F.at(pts[i], pts[i + 1]);
    if (been.has(c)) return null; // tied itself in a knot: only happens where there is no sensible way
    been.add(c);
    way.push(pts[i], pts[i + 1]);
  }
  return { way: corners(way), start: seeds.get(first)!, goal: bestEnd, cost: best };
}

/** drop every point that is not a corner */
export function corners(p: number[]): number[] {
  const out = [p[0], p[1]];
  for (let i = 2; i < p.length - 2; i += 2) {
    const ax = p[i] - out[out.length - 2],
      az = p[i + 1] - out[out.length - 1],
      bx = p[i + 2] - p[i],
      bz = p[i + 3] - p[i + 1];
    if (Math.abs(ax * bz - az * bx) > 1e-9 || ax * bx + az * bz < 0) out.push(p[i], p[i + 1]);
  }
  out.push(p[p.length - 2], p[p.length - 1]);
  return out;
}

class Heap {
  n = 0;
  f = new Float32Array(1024);
  k = new Int32Array(1024);
  topF() {
    return this.f[0];
  }
  push(f: number, k: number) {
    if (this.n === this.f.length) {
      const F = new Float32Array(this.n * 2),
        K = new Int32Array(this.n * 2);
      F.set(this.f);
      K.set(this.k);
      this.f = F;
      this.k = K;
    }
    let i = this.n++;
    while (i) {
      const p = (i - 1) >> 1;
      if (this.f[p] <= f) break;
      this.f[i] = this.f[p];
      this.k[i] = this.k[p];
      i = p;
    }
    this.f[i] = f;
    this.k[i] = k;
  }
  pop(): number {
    const top = this.k[0],
      f = this.f[--this.n],
      k = this.k[this.n];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.n) break;
      if (c + 1 < this.n && this.f[c + 1] < this.f[c]) c++;
      if (this.f[c] >= f) break;
      this.f[i] = this.f[c];
      this.k[i] = this.k[c];
      i = c;
    }
    this.f[i] = f;
    this.k[i] = k;
    return top;
  }
}
