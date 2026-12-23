/* Everything the player can do to a plot.

   Plots are never modified. Each command returns a new one, sharing whatever did not change, together
   with whether it is legal and why not. What is shown while dragging is therefore the very thing that
   will be committed — not an estimate of it — and undo is just an old value. */

import { BELTS, MACHINES, recipeOf, type ItemId, type MachineType } from '../sim/defs.ts';
import { JAM, riding, type LinkRT } from '../sim/transport.ts';
import { buildPath, nearest, relevel } from './path.ts';
import { Field, corners, route, type Cand, type Route } from './route.ts';
import { DIRS, boxPorts, entById, footprint, linkById, snap, type Ent, type Link, type Plot } from './types.ts';

export type Handle =
  | { k: 'ent'; id: string; port?: number }
  | { k: 'link'; id: string; x: number; z: number }
  | { k: 'point'; x: number; z: number };

export interface Attempt {
  ok: boolean;
  why?: string;
  hush?: string; // why not, but only worth saying once it has been let go of
  plot: Plot;
  fresh: Set<string>; // belts whose course is new
  ent?: Ent;
  link?: Link;
  swapped?: boolean; // drawn backwards
  again?: boolean; // not a new belt: one that was there, drawn over
  carry: (() => void)[]; // hand items across where a belt was cut or joined. Run once, on commit.
  crossings?: number;
}
export interface Rules {
  maxForks?: number;
  /** ways out of one fork */
  maxOut?: number;
  tiers?: number[];
}

/* ------------------------------------------------------------------------------- small helpers */

export const fork = (p: Plot): Plot => ({ ...p, ents: p.ents.map((e) => ({ ...e })), links: p.links.map((l) => ({ ...l })) });
const start = (p0: Plot): Attempt => ({ ok: true, plot: fork(p0), fresh: new Set(), carry: [] });
const fail = (a: Attempt, why: string): Attempt => {
  a.ok = false;
  a.why = why;
  return a;
};
/** something that is not even tried */
export const refuse = (p: Plot, why: string): Attempt => ({ ok: false, why, plot: p, fresh: new Set(), carry: [] });
const nid = (p: Plot, c: string): string => {
  for (;;) {
    const id = c + p.seq++;
    if (!p.ents.some((e) => e.id === id) && !p.links.some((l) => l.id === id)) return id;
  }
};
const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** boxes have names of their own, and folded pages have titles */
const THE = (e: Ent) =>
  e.type !== 'box' ? 'the ' + low(MACHINES[e.type].name) : e.self ? 'this page' : e.name ? `“${e.name}”` : 'the box';
const itemName = (i: ItemId) => ITEM_WORDS[i];
const ITEM_WORDS: Record<ItemId, string> = {
  ore: 'iron ore',
  ingot: 'iron ingots',
  plate: 'plates',
  rod: 'rods',
  screw: 'screws',
  escape: 'escapements',
  cuore: 'copper ore',
  cuingot: 'copper ingots',
  pipe: 'pipes',
  bellows: 'bellows',
  sand: 'sand',
  glass: 'glass',
  slag: 'slag',
  lens: 'lenses',
  light: 'light',
  memory: 'memory',
};

function lay(l: Link, way: number[]) {
  l.way = way;
  l.path = buildPath(way);
  l.length = l.path.len;
}
export function makeLink(p: Plot, from: string, to: string, way: number[], tier: number, fromPort = 0, toPort = 0): Link {
  const l = { id: nid(p, 'l'), from, to, fromPort, toPort, tier, cap: BELTS[tier - 1].cap, seq: p.seq } as Link;
  lay(l, way);
  return l;
}
const linksOf = (p: Plot, id: string) => p.links.filter((l) => l.from === id || l.to === id);

/** direction of travel of the first / last stretch of a belt */
const dirOf = (dx: number, dz: number) => (dz > 0 ? 0 : dx > 0 ? 1 : dz < 0 ? 2 : 3);
export const outDir = (w: number[]) => dirOf(Math.sign(w[2] - w[0]), Math.sign(w[3] - w[1]));
export const inDir = (w: number[]) => {
  const n = w.length;
  return dirOf(Math.sign(w[n - 2] - w[n - 4]), Math.sign(w[n - 1] - w[n - 3]));
};

/** which of a fork's four sides are taken */
function sides(p: Plot, id: string, skip?: Set<string>): boolean[] {
  const s = [false, false, false, false];
  for (const l of p.links) {
    if (skip && skip.has(l.id)) continue;
    if (l.from === id) s[outDir(l.way)] = true;
    if (l.to === id) s[(inDir(l.way) + 2) % 4] = true;
  }
  return s;
}

/** every lattice point of a belt, with how far along it is and which ways it is used */
interface Bead {
  x: number;
  z: number;
  at: number;
  used: number[];
}
function beads(way: number[]): Bead[] {
  const out: Bead[] = [];
  let at = 0;
  for (let i = 0; i + 3 < way.length; i += 2) {
    const dx = way[i + 2] - way[i],
      dz = way[i + 3] - way[i + 1],
      n = Math.round(Math.max(Math.abs(dx), Math.abs(dz)) * 2),
      d = dirOf(Math.sign(dx), Math.sign(dz));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      const last = k === n && i + 5 < way.length;
      const nd = last ? dirOf(Math.sign(way[i + 4] - way[i + 2]), Math.sign(way[i + 5] - way[i + 3])) : d;
      out.push({ x: way[i] + (dx * k) / n, z: way[i + 1] + (dz * k) / n, at: at + k * 0.5, used: [(d + 2) % 4, nd] });
    }
    at += n * 0.5;
  }
  return out;
}

/* ------------------------------------------------------------------------------- what goes where */

/** Items something could give. undefined: nothing ever comes out. null: could be anything. */
export function gives(p: Plot, h: Handle): Set<ItemId> | null | undefined {
  if (h.k === 'point') return null;
  if (h.k === 'link') {
    const l = linkById(p, h.id);
    return l && l.item ? new Set([l.item]) : null;
  }
  const e = entById(p, h.id);
  if (!e) return undefined;
  switch (MACHINES[e.type].kind) {
    case 'drill':
    case 'source':
      return e.item ? new Set([e.item]) : null;
    case 'bell':
      return undefined;
    case 'term':
      if (e.type === 'termOut') return undefined;
      return e.item ? new Set([e.item]) : null;
    case 'junction': {
      const l = linksOf(p, e.id).find((x) => x.item);
      return l ? new Set([l.item!]) : null;
    }
    case 'box': {
      const ports = boxPorts(e, p).filter((x) => x.way === 'out');
      if (!ports.length) return undefined;
      const known = ports.filter((x) => h.port == null || x.index === h.port).map((x) => x.item);
      return known.length && known.every(Boolean) ? new Set(known as ItemId[]) : null;
    }
    default: {
      const fed = p.links.some((l) => l.to === e.id && l.item),
        r = recipeOf(e.type, e.recipe);
      if (r && (fed || !MACHINES[e.type].auto)) return new Set(Object.keys(r.out) as ItemId[]);
      return new Set(MACHINES[e.type].recipes.flatMap((x) => Object.keys(x.out)) as ItemId[]);
    }
  }
}
/** Items something could take. */
export function takes(p: Plot, h: Handle): Set<ItemId> | null | undefined {
  if (h.k === 'point') return null;
  if (h.k === 'link') {
    const l = linkById(p, h.id);
    return l && l.item ? new Set([l.item]) : null;
  }
  const e = entById(p, h.id);
  if (!e) return undefined;
  switch (MACHINES[e.type].kind) {
    case 'drill':
    case 'source':
      return undefined;
    case 'bell':
      return e.item ? new Set([e.item]) : null;
    case 'term':
      return e.type === 'termIn' ? undefined : null;
    case 'junction': {
      const l = linksOf(p, e.id).find((x) => x.item);
      return l ? new Set([l.item!]) : null;
    }
    case 'box':
      return boxPorts(e, p).some((x) => x.way === 'in') ? null : undefined;
    default: {
      const fed = p.links.some((l) => l.to === e.id && l.item && !l.wrong),
        r = recipeOf(e.type, e.recipe);
      if (r && (fed || !MACHINES[e.type].auto)) return new Set(Object.keys(r.in) as ItemId[]);
      return new Set(MACHINES[e.type].recipes.flatMap((x) => Object.keys(x.in)) as ItemId[]);
    }
  }
}
const meet = (a: Set<ItemId> | null | undefined, b: Set<ItemId> | null | undefined): boolean => {
  if (a === undefined || b === undefined) return false;
  if (!a || !b) return true;
  for (const x of a) if (b.has(x)) return true;
  return false;
};
const sameThing = (a: Handle, b: Handle) => a.k === 'ent' && b.k === 'ent' && a.id === b.id;

/** Can material go this way? A sentence if not. */
function objection(p: Plot, from: Handle, to: Handle): string | null {
  const g = gives(p, from),
    t = takes(p, to);
  if (g === undefined)
    return from.k === 'ent' ? `Nothing comes out of ${THE(entById(p, from.id)!)}.` : 'Nothing comes out of that.';
  if (t === undefined) return to.k === 'ent' ? `Nothing goes into ${THE(entById(p, to.id)!)}.` : 'Nothing goes into that.';
  if (meet(g, t)) return null;
  const what = [...g!].map(itemName).join(' or ');
  if (to.k === 'ent') {
    const e = entById(p, to.id)!;
    return e.type === 'bell'
      ? `This bell is waiting for ${itemName(e.item!)}, not ${what}.`
      : `${THE(e).replace(/^t/, 'T')} has no use for ${what}.`;
  }
  return 'A belt carries one kind of thing.';
}

/* ------------------------------------------------------------------------------- where belts can meet things */

const HOOD = 1.0; // room a fork needs from the end of a belt
type Tag = { ent?: string; port?: number; cut?: string };

/** points around a machine, leaving squarely */
function faces(p: Plot, e: Ent, way: 'in' | 'out', skip?: Set<string>, port?: number | null, near?: [number, number]): Cand[] {
  if (e.type === 'junction') {
    const used = sides(p, e.id, skip);
    return [0, 1, 2, 3]
      .filter((d) => !used[d])
      .map((d) => ({ x: e.x, z: e.z, d: way === 'out' ? d : (d + 2) % 4, c: 0, tag: { ent: e.id } as Tag }));
  }
  if (e.type === 'box') {
    const taken = new Set(
      p.links
        .filter((l) => !skip?.has(l.id))
        .flatMap((l) => (way === 'out' ? (l.from === e.id ? [l.fromPort || 0] : []) : l.to === e.id ? [l.toPort || 0] : [])),
    );
    return boxPorts(e, p)
      .filter((q) => q.way === way && !taken.has(q.index) && (port == null || q.index === port))
      .map((q) => ({
        x: q.x,
        z: q.z,
        d: way === 'out' ? q.side : (q.side + 2) % 4,
        c: near ? Math.hypot(q.x - near[0], q.z - near[1]) * 0.6 : 0,
        tag: { ent: e.id, port: q.index } as Tag,
      }));
  }
  const f = footprint(e),
    used: [number, number][] = [];
  for (const l of p.links) {
    if (skip?.has(l.id)) continue;
    if (l.from === e.id) used.push([l.way[0], l.way[1]]);
    if (l.to === e.id) used.push([l.way[l.way.length - 2], l.way[l.way.length - 1]]);
  }
  const out: Cand[] = [];
  for (let s = 0; s < 4; s++) {
    if (e.wall != null && s !== (e.wall + 2) % 4) continue; // terminals face inwards
    const [nx, nz] = DIRS[s],
      span = s % 2 === 0 ? f.w : f.h,
      lim = Math.max(0, span / 2 - 0.5);
    for (let u = -lim; u <= lim + 1e-9; u += 0.5) {
      const x = e.x + (s % 2 === 0 ? u : (nx * f.w) / 2),
        z = e.z + (s % 2 === 0 ? (nz * f.h) / 2 : u);
      if (Math.abs(x * 2 - Math.round(x * 2)) > 1e-6 || Math.abs(z * 2 - Math.round(z * 2)) > 1e-6) continue;
      if (used.some((q) => Math.hypot(q[0] - x, q[1] - z) < 0.9)) continue;
      out.push({ x, z, d: way === 'out' ? s : (s + 2) % 4, c: Math.abs(u) * 0.35, tag: { ent: e.id } as Tag });
    }
  }
  return out;
}

/** points on a belt where a fork could stand */
function taps(p: Plot, l: Link, way: 'in' | 'out', near?: [number, number], reach = 1.6): Cand[] {
  const bs = beads(l.way),
    total = bs[bs.length - 1].at,
    out: Cand[] = [];
  const others = p.links.filter((x) => x !== l).flatMap((x) => beads(x.way));
  for (const b of bs) {
    if (b.at < HOOD - 1e-6 || b.at > total - HOOD + 1e-6) continue;
    const away = near ? Math.hypot(b.x - near[0], b.z - near[1]) : 0;
    if (near && away > reach) continue;
    if (others.some((o) => Math.abs(o.x - b.x) + Math.abs(o.z - b.z) < 0.6)) continue; // not on, or right beside, a crossing
    for (let d = 0; d < 4; d++)
      if (!b.used.includes(d))
        out.push({ x: b.x, z: b.z, d: way === 'out' ? d : (d + 2) % 4, c: 0.2 + away * 1.1, tag: { cut: l.id } as Tag });
  }
  return out;
}

/** anywhere on the run that arrives somewhere */
const joinRun = (p: Plot, last: Link, at?: [number, number]): Cand[] => [
  ...taps(p, last, 'in', at, Infinity),
  ...forksBy(p, last, 'in', at || [last.way[last.way.length - 2], last.way[last.way.length - 1]], Infinity).map((c) => ({
    ...c,
    c: c.c * 0.3,
  })),
];
/** anywhere on the run that leaves a machine's output */
function tapRun(p: Plot, first: Link): Cand[] {
  const out: Cand[] = [],
    seen = new Set<string>(),
    q = [first];
  while (q.length) {
    const l = q.shift()!;
    if (seen.has(l.id)) continue;
    seen.add(l.id);
    out.push(...taps(p, l, 'out'));
    const j = entById(p, l.to);
    if (j && j.type === 'junction') {
      out.push(...faces(p, j, 'out'));
      q.push(...p.links.filter((x) => x.from === j.id));
    }
  }
  return out;
}

/* ------------------------------------------------------------------------------- forks */

const rtOf = (l: Link): LinkRT | undefined => (l as any).rt;
const newRT = (on: Pick<LinkRT, 'it' | 'born'>, item: any, stamp: number): LinkRT => ({
  ...on,
  tok: 1,
  sent: 0,
  backed: false,
  stamp,
  item,
  since: null,
});

/** Cut a belt in two at a lattice point and stand a fork there. The two halves keep exactly the course
    the whole one had. */
function cut(a: Attempt, l: Link, x: number, z: number): Ent {
  const p = a.plot,
    w = l.way;
  const j: Ent = { id: nid(p, 'j'), type: 'junction', x, z, rot: 0, recipe: null };
  let i = 0;
  for (; i + 3 < w.length; i += 2) {
    const inX = (x - w[i]) * (x - w[i + 2]) <= 1e-9,
      inZ = (z - w[i + 1]) * (z - w[i + 3]) <= 1e-9;
    if (inX && inZ) break;
  }
  const A = corners(
    [...w.slice(0, i + 2), x, z].filter(
      (_, k, arr) => !(k >= 2 && k === arr.length - 2 && arr[k] === arr[k - 2] && arr[k + 1] === arr[k - 1]),
    ),
  );
  const B = [x, z, ...w.slice(i + 2)];
  const clean = (q: number[]) => {
    const o = [q[0], q[1]];
    for (let k = 2; k < q.length; k += 2) if (q[k] !== o[o.length - 2] || q[k + 1] !== o[o.length - 1]) o.push(q[k], q[k + 1]);
    return corners(o);
  };
  const old = rtOf(l),
    oldLen = l.path.len;
  const l2: Link = { ...l, id: nid(p, 'l'), from: j.id, fromPort: 0 };
  delete (l2 as any).rt;
  l.to = j.id;
  l.toPort = 0;
  lay(l, clean(A));
  lay(l2, clean(B));
  p.ents.push(j);
  p.links.push(l2);
  a.fresh.add(l.id);
  a.fresh.add(l2.id);
  const l1len = l.length!,
    l2len = l2.length!;
  a.carry.push(() => {
    if (!old) return;
    const k = oldLen / (l1len + l2len); // rounding a corner differently changes the length a little
    const ahead = riding(old, (s) => (s / k > l1len ? s / k - l1len : null));
    (l2 as any).rt = newRT(ahead, old.item, old.stamp);
    Object.assign(
      old,
      riding(old, (s) => (s / k <= l1len ? s / k : null)),
    );
  });
  return j;
}

/** A fork with one way in and one way out is not a fork. */
function tidy(a: Attempt) {
  const p = a.plot;
  for (let again = true; again;) {
    again = false;
    for (const j of p.ents) {
      if (j.type !== 'junction') continue;
      const ins = p.links.filter((l) => l.to === j.id),
        outs = p.links.filter((l) => l.from === j.id);
      const drop = (ls: Link[]) => {
        p.links = p.links.filter((l) => !ls.includes(l));
        p.ents = p.ents.filter((e) => e !== j);
      };
      if (ins.length + outs.length <= 1) {
        drop([...ins, ...outs]);
        again = true;
        break;
      }
      if (ins.length === 1 && outs.length === 1) {
        const A = ins[0],
          B = outs[0];
        if (A === B) {
          drop([A]);
          again = true;
          break;
        }
        const ra = rtOf(A),
          rb = rtOf(B),
          la = A.path.len;
        lay(A, corners([...A.way, ...B.way.slice(2)]));
        A.to = B.to;
        A.toPort = B.toPort;
        const t = Math.max(A.tier!, B.tier!);
        A.tier = t;
        A.cap = BELTS[t - 1].cap;
        a.fresh.add(A.id);
        const len = A.path.len;
        a.carry.push(() => {
          if (ra && rb) {
            ra.it = [...rb.it.map((s) => Math.min(len, s + la)), ...ra.it];
            ra.born = [...rb.born, ...ra.born];
            for (let i = 1; i < ra.it.length; i++) ra.it[i] = Math.min(ra.it[i], ra.it[i - 1] - JAM);
          }
        });
        drop([B]);
        again = true;
        break;
      }
    }
  }
}
export const forkCount = (p: Plot) => p.ents.filter((e) => e.type === 'junction').length;

/** Forks already standing at either end of a belt, as places to begin or arrive. The nearest wins, so this only
    matters to somebody who was all but on the fork already, or who has no more forks to make. */
function forksBy(p: Plot, l: Link, way: 'in' | 'out', at: [number, number], reach: number): Cand[] {
  return [l.from, l.to].flatMap((id) => {
    const j = entById(p, id);
    if (j?.type !== 'junction') return [];
    const away = Math.hypot(j.x - at[0], j.z - at[1]);
    return away > reach ? [] : faces(p, j, way).map((c) => ({ ...c, c: away * 1.1 }));
  });
}

/* ------------------------------------------------------------------------------- belts */

export interface ConnectOpts {
  tier: number;
  stroke?: number[];
  rules?: Rules;
  /** drawn by somebody, just now, and how unsteadily: a finger is broader than a mouse */
  hand?: number;
}

/** Every way that things already go from one place to another, by nothing but belts and forks. */
function runs(p: Plot, from: Handle, to: Handle, port?: number): Link[][] {
  if (from.k === 'point' || to.k === 'point') return [];
  const out: Link[][] = [],
    there = (l: Link) => (to.k === 'link' ? l.id === to.id : l.to === to.id && (to.port == null || (l.toPort || 0) === to.port));
  const go = (l: Link, before: Link[]) => {
    if (out.length > 24 || before.includes(l)) return;
    const s = [...before, l];
    if (there(l)) {
      out.push(s);
      return;
    }
    if (entById(p, l.to)?.type === 'junction') for (const n of p.links) if (n.from === l.to) go(n, s);
  };
  for (const l of p.links)
    if (from.k === 'link' ? l.id === from.id : l.from === from.id && (port == null || (l.fromPort || 0) === port)) go(l, []);
  return out;
}
/** Was this line drawn along belts that are there already? How much of it was, in metres; or -1 if it was not. */
function traced(p: Plot, ls: Link[], s: number[], slack: number): number {
  const ends = [entById(p, ls[0].from), entById(p, ls[ls.length - 1].to)].filter((e) => e && e.type !== 'junction') as Ent[];
  let n = 0,
    close = 0,
    long = 0;
  for (let i = 0; i + 3 < s.length; i += 2) {
    const L = Math.hypot(s[i + 2] - s[i], s[i + 3] - s[i + 1]),
      m = Math.max(1, Math.ceil(L / 0.25));
    for (let k = i ? 1 : 0; k <= m; k++) {
      const x = s[i] + ((s[i + 2] - s[i]) * k) / m,
        z = s[i + 1] + ((s[i + 3] - s[i + 1]) * k) / m;
      if (
        ends.some((e) => {
          const f = footprint(e);
          return Math.abs(x - e.x) < f.w / 2 + 0.5 && Math.abs(z - e.z) < f.h / 2 + 0.5;
        })
      )
        continue;
      const d = Math.min(...ls.map((l) => nearest(l.path, x, z).d));
      if (d > 1.25 * slack) return -1;
      n++;
      long += L / m;
      if (d < 0.75 * slack) close++;
    }
  }
  return close >= n * 0.8 ? long : -1;
}
const THERE = 'That belt is already there.';
/** A belt drawn where there is one already is that belt again: in the grade that was chosen, and by the way it was
    drawn. Null if this is something new. */
function redraw(a: Attempt, from: Handle, to: Handle, s: number[] | undefined, o: ConnectOpts): Attempt | null {
  const p = a.plot,
    slack = o.hand || 1,
    port = (h: Handle) => (h.k === 'ent' ? h.port : undefined),
    there = runs(p, from, to, port(from)),
    all = [...there, ...(from.k === 'link' || to.k === 'link' ? runs(p, to, from, port(to)) : [])];
  if (!all.length) return null;
  const same = from.k === 'link' && to.k === 'link' && from.id === to.id;
  const grade = (ls: Link[], quiet: boolean): Attempt => {
    const n = ls.filter((l) => (l.tier || 1) !== o.tier);
    if (!n.length) {
      a.hush = THERE;
      return fail(a, quiet ? '' : THERE);
    }
    for (const l of n) {
      l.tier = o.tier;
      l.cap = BELTS[o.tier - 1].cap;
      a.fresh.add(l.id);
    }
    a.link = ls[ls.length - 1];
    a.again = true;
    return a;
  };
  /* along it */
  if (s && s.length >= 4) {
    let best: Link[] | null = null,
      long = -1;
    for (const ls of all) {
      const d = traced(p, ls, s, slack);
      if (d >= 0 && (!best || ls.length < best.length)) {
        best = ls;
        long = d;
      }
    }
    /* against the way it runs, and nothing to change about it: then it is not that belt that is meant, but one that comes back */
    if (
      best &&
      !there.includes(best) &&
      long > 1.5 &&
      best.every((l) => (l.tier || 1) === o.tier) &&
      (best.length > 1 || from.k === 'ent' || to.k === 'ent')
    )
      return null;
    if (best) {
      const whole = from.k === 'ent' && to.k === 'ent',
        len = best.reduce((q, l) => q + l.length!, 0);
      return whole || long > Math.min(1.5, len * 0.5) ? grade(best, !whole) : fail(a, '');
    }
  }
  /* by another way. A mouth only has one belt to give, so a second one to the same place could only be the first */
  if (from.k !== 'ent' || to.k !== 'ent' || same) return null;
  const A = entById(p, from.id)!,
    B = entById(p, to.id)!,
    l = all.find((q) => q.length === 1)?.[0];
  if (!l || A.type === 'junction') return null;
  if (B.type === 'box' && to.port == null && faces(p, B, 'in').length) return null;
  if (!s || s.length < 4) return grade([l], false);
  const skip = new Set([l.id]),
    r = route(
      new Field(p, skip),
      faces(p, A, 'out', skip, A.type === 'box' ? l.fromPort : null),
      faces(p, B, 'in', skip, B.type === 'box' ? l.toPort : null),
      { stroke: s, hand: true },
    );
  if (!r) return grade([l], false);
  const was = l.length!;
  l.tier = o.tier;
  l.cap = BELTS[o.tier - 1].cap;
  lay(l, r.way);
  a.fresh.add(l.id);
  a.link = l;
  a.again = true;
  const rt = rtOf(l),
    k = l.length! / was;
  a.carry.push(() => {
    if (rt) {
      rt.it = rt.it.map((q) => q * k);
      for (let i = 1; i < rt.it.length; i++) rt.it[i] = Math.min(rt.it[i], rt.it[i - 1] - JAM);
    }
  });
  a.crossings = relevel(p.links).length;
  return a;
}

/** Draw a belt. Either end may be a machine, a belt or a fork; a belt grows a fork where it is met.
    Drawn backwards is fine, if only one direction makes sense. */
export function connect(p0: Plot, h1: Handle, h2: Handle, o: ConnectOpts): Attempt {
  const a = start(p0),
    p = a.plot;
  let from = h1,
    to = h2,
    stroke = o.stroke;
  if (sameThing(h1, h2)) return fail(a, '');
  let no = objection(p, from, to);
  if (no && !objection(p, to, from)) {
    [from, to] = [to, from];
    a.swapped = true;
    no = null;
    if (stroke) {
      const r: number[] = [];
      for (let i = stroke.length - 2; i >= 0; i -= 2) r.push(stroke[i], stroke[i + 1]);
      stroke = r;
    }
  }
  if (no) return fail(a, no);
  /* let go nearer to a way out than to a way in: then the box is meant, and not that mouth */
  const mouth = (h: Handle, way: 'in' | 'out'): Handle =>
    h.k === 'ent' && h.port != null && !boxPorts(entById(p, h.id)!, p).some((q) => q.way === way && q.index === h.port)
      ? { ...h, port: undefined }
      : h;
  from = mouth(from, 'out');
  to = mouth(to, 'in');
  if (o.hand) {
    const r = redraw(a, from, to, stroke, o);
    if (r) return r;
  }

  /* once there are as many forks as there may be, the ones that stand are the only ones to be had */
  const most = o.rules?.maxForks,
    full = most != null && forkCount(p) >= most,
    all = most === 1 ? 'One fork is all there is.' : `Only ${most} forks.`;
  const open = (c: Cand[]) => (full ? c.filter((q) => !(q.tag as Tag | undefined)?.cut) : c);
  /* and one that has split as often as a fork may here has nothing more to give */
  const wide = o.rules?.maxOut,
    spent = (id?: string) =>
      wide != null && !!id && entById(p, id)?.type === 'junction' && p.links.filter((l) => l.from === id).length >= wide,
    enough = `A fork splits in ${['none', 'one', 'two', 'three'][wide || 3]} here. That one has.`;
  const fresh = (c: Cand[]) => c.filter((q) => !spent((q.tag as Tag | undefined)?.ent));
  const along = (l: Link, way: 'in' | 'out', at: [number, number]) => {
    const c = open([...taps(p, l, way, at), ...forksBy(p, l, way, at, full ? 3.2 : 1.6)]);
    return way === 'out' ? fresh(c) : c;
  };

  /* where it can leave */
  const near = stroke && stroke.length ? ([stroke[0], stroke[1]] as [number, number]) : undefined;
  const far = stroke && stroke.length ? ([stroke[stroke.length - 2], stroke[stroke.length - 1]] as [number, number]) : undefined;
  let starts: Cand[] = [],
    fromPort = 0;
  if (from.k === 'point') starts = [0, 1, 2, 3].map((d) => ({ x: snap(from.x), z: snap(from.z), d, c: 0 }));
  else if (from.k === 'link') {
    const l = linkById(p, from.id);
    if (l) starts = along(l, 'out', [from.x, from.z]);
    if (!starts.length) return fail(a, full ? all : 'There is no room for a fork there.');
  } else {
    const e = entById(p, from.id)!;
    if (e.type === 'junction') {
      if (spent(e.id)) return fail(a, enough);
      starts = faces(p, e, 'out');
      if (!starts.length) return fail(a, 'A fork has four sides. Those are all taken.');
    } else if (e.type === 'box') {
      starts = faces(p, e, 'out', undefined, from.port, near);
      if (!starts.length)
        for (const l of p.links.filter((x) => x.from === e.id && (from.port == null || x.fromPort === from.port)))
          starts.push(...fresh(open(tapRun(p, l))));
      if (!starts.length && full) return fail(a, all);
    } else {
      const r = recipeOf(e.type, e.recipe),
        want = takes(p, to);
      if (r) {
        const products = Object.keys(r.out) as ItemId[];
        const fits = products.map((_, i) => i).filter((i) => !want || want.has(products[i]));
        const free = fits.filter((i) => !p.links.some((l) => l.from === e.id && (l.fromPort || 0) === i));
        fromPort = free.length ? free[0] : fits.length ? fits[0] : 0;
      }
      /* one mouth per product: once it is in use, branch the belt instead */
      const busy = p.links.find((l) => l.from === e.id && (l.fromPort || 0) === fromPort);
      starts = busy ? fresh(open(tapRun(p, busy))) : faces(p, e, 'out');
      if (!starts.length)
        return fail(a, busy ? (full ? all : 'There is no room for a fork on that belt.') : `There is no free side on ${THE(e)}.`);
    }
  }
  /* and where it can arrive */
  let goals: Cand[] = [];
  /* to join a belt just before it comes to a fork is to join the fork, and may be easier */
  const upstream = () =>
    to.k !== 'ent'
      ? []
      : open(
          p.links
            .filter((l) => l.to === (to as any).id && !(from.k === 'link' && l.id === from.id))
            .flatMap((l) => {
              const e = entById(p, l.to)!;
              return taps(p, l, 'in', [e.x, e.z], 2.1);
            }),
        );
  if (to.k === 'point') goals = [0, 1, 2, 3].map((d) => ({ x: snap(to.x), z: snap(to.z), d, c: 0 }));
  else if (to.k === 'link') {
    const l = linkById(p, to.id);
    if (l) goals = along(l, 'in', [to.x, to.z]);
    if (!goals.length) return fail(a, full ? all : 'There is no room to join there.');
  } else {
    const e = entById(p, to.id)!;
    if (e.type === 'bell' && e.inMax && p.links.filter((l) => l.to === e.id).length >= e.inMax)
      return fail(
        a,
        e.inMax === 1
          ? 'This bell takes one belt. Bring them together first.'
          : `This bell takes ${['no', 'one', 'two', 'three', 'four'][e.inMax] || e.inMax} belts.`,
      );
    goals = faces(p, e, 'in', undefined, to.port, far);
    /* a way in that is taken can still be shared, by joining what goes there already */
    if (!goals.length && e.type !== 'junction') {
      const g = gives(p, from);
      for (const l of p.links)
        if (
          l.to === e.id &&
          (e.type !== 'box' || to.port == null || (l.toPort || 0) === to.port) &&
          l.from !== (from.k === 'ent' ? from.id : '') &&
          !(from.k === 'link' && l.id === from.id) &&
          (!l.item || !g || g.has(l.item))
        )
          goals.push(...open(joinRun(p, l, e.type === 'box' ? far : undefined)));
      if (!goals.length && full) return fail(a, all);
    }
    if (!goals.length && e.type === 'junction') goals = upstream();
    if (!goals.length)
      return fail(
        a,
        e.type === 'junction'
          ? 'A fork has four sides. Those are all taken.'
          : e.type === 'box'
            ? 'Every way in is already in use.'
            : `There is no free side on ${THE(e)}.`,
      );
  }

  /* a loop from a belt back to itself has to go somewhere first */
  if (from.k === 'link' && to.k === 'link' && from.id === to.id)
    goals = goals.filter((g) => !starts.some((s) => s.x === g.x && s.z === g.z));
  let r = route(new Field(p), starts, goals, { stroke, hand: !!o.hand });
  if (!r && to.k === 'ent' && entById(p, to.id)?.type === 'junction') {
    goals = upstream();
    r = goals.length ? route(new Field(p), starts, goals, { stroke, hand: !!o.hand }) : null;
  }
  if (!r) return fail(a, 'There is no way through.');

  /* what did it touch? */
  const land = (c: Cand): { id: string; port: number } => {
    const t = (c.tag || {}) as Tag;
    if (t.cut) {
      /* the belt may already have been cut by the other end of this one */
      const l = p.links.find(
        (x) => (x.id === t.cut || a.fresh.has(x.id)) && beads(x.way).some((b) => b.x === c.x && b.z === c.z && b.at > 0.1),
      )!;
      return { id: cut(a, l, c.x, c.z).id, port: 0 };
    }
    return { id: t.ent || '', port: t.port || 0 };
  };
  if (from.k === 'point' || to.k === 'point') {
    /* only a preview: nothing to attach to yet */
    const l = makeLink(p, r.start.tag?.ent || '', r.goal.tag?.ent || '', r.way, o.tier, fromPort);
    p.links.push(l);
    a.link = l;
    a.fresh.add(l.id);
    a.crossings = relevel(p.links).length;
    return a;
  }
  const A = land(r.start),
    B = land(r.goal);
  if (most != null && forkCount(p) > most && forkCount(p) > forkCount(p0)) return fail(a, all);
  if (A.id === B.id) return fail(a, '');
  const l = makeLink(p, A.id, B.id, r.way, o.tier, A.port || fromPort, B.port);
  if (from.k === 'link' || to.k === 'link')
    l.item = ((from.k === 'link' ? linkById(p, from.id) : linkById(p, (to as any).id)) || {}).item;
  p.links.push(l);
  a.link = l;
  a.fresh.add(l.id);
  a.crossings = relevel(p.links).length;
  return a;
}

/** has the course been altered since the path was last built from it? */
const stale = (l: Link) => {
  const p = l.path,
    w = l.way,
    n = w.length;
  return Math.hypot(p.x[0] - w[0], p.z[0] - w[1]) > 1e-3 || Math.hypot(p.x[p.n - 1] - w[n - 2], p.z[p.n - 1] - w[n - 1]) > 1e-3;
};

/** Find a new course for belts that have to move, each keeping as close to its old one as it can. */
function relay(a: Attempt, ids: string[], pull = 0.22): boolean {
  const p = a.plot,
    skip = new Set(ids);
  const order = ids
    .map((id) => linkById(p, id)!)
    .filter(Boolean)
    .sort((x, y) => x.seq - y.seq);
  for (const l of order) {
    const A = entById(p, l.from),
      B = entById(p, l.to);
    if (!A || !B) return false;
    const r: Route | null = route(
      new Field(p, skip),
      faces(p, A, 'out', skip, A.type === 'box' ? l.fromPort : null),
      faces(p, B, 'in', skip, B.type === 'box' ? l.toPort : null),
      { stroke: l.way, pull },
    );
    if (!r) return false;
    if (stale(l) || r.way.length !== l.way.length || r.way.some((v, i) => v !== l.way[i])) {
      lay(l, r.way);
      a.fresh.add(l.id);
    }
    skip.delete(l.id);
  }
  return true;
}

/* ------------------------------------------------------------------------------- machines */

export interface PlaceArgs {
  type: MachineType;
  x: number;
  z: number;
  rot?: number;
  recipe?: string | null;
  def?: Plot | null;
  design?: string;
  self?: boolean;
  name?: string;
  id?: string;
}

const GAP = 1.0;
const clear = (ax: number, az: number, aw: number, ah: number, bx: number, bz: number, bw: number, bh: number, gap: number) =>
  Math.abs(ax - bx) >= (aw + bw) / 2 + gap - 1e-6 || Math.abs(az - bz) >= (ah + bh) / 2 + gap - 1e-6;

/** Why a machine cannot stand somewhere, or null. */
export function spot(p: Plot, e: Ent): string | null {
  const f = footprint(e);
  const gold = e.type === 'box' && (e.self || e.def?.golden);
  if (e.wall != null) {
    /* set into the wall */
  } else if (
    (e.x - f.w / 2 < 0.5 - 1e-6 && !gold) ||
    (e.x + f.w / 2 > p.w - 0.5 + 1e-6 && !gold) ||
    (e.z - f.h / 2 < 0.5 - 1e-6 && !gold) ||
    (e.z + f.h / 2 > p.h - 0.5 + 1e-6 && !gold)
  )
    return 'That is off the edge of the page.';
  for (const o of p.ents) {
    if (o.id === e.id) continue;
    const g = footprint(o);
    if (o.type === 'junction') {
      /* as near as a fork may be drawn to a machine, a machine may stand to a fork */
      if (!clear(e.x, e.z, f.w, f.h, o.x, o.z, 0, 0, 0.5)) return 'There is a fork there.';
      continue;
    }
    const tight = gold || (o.type === 'box' && (o.self || o.def?.golden));
    if (!clear(e.x, e.z, f.w, f.h, o.x, o.z, g.w, g.h, tight ? 0.4 : e.wall != null && o.wall != null ? 0.5 : GAP))
      return `Too close to ${THE(o)}.`;
  }
  for (const r of p.rocks)
    if (!clear(e.x, e.z, f.w, f.h, r.x, r.z, r.w, r.h, 0))
      return r.look === 'water' ? 'That is water.' : 'Something is already growing there.';
  for (const n of p.nodes)
    if (e.node !== n.id && !clear(e.x, e.z, f.w, f.h, n.x, n.z, 2, 2, 0)) return 'That would bury the seam.';
  if (p.slot && !gold && !clear(e.x, e.z, f.w, f.h, p.slot.x, p.slot.z, 8, 13, 0)) return 'Something else goes there.';
  return null;
}

function touches(l: Link, e: Ent): boolean {
  const f = footprint(e),
    own = l.from === e.id || l.to === e.id;
  return beads(l.way).some(
    (b, i, all) =>
      !(own && (i === 0 || i === all.length - 1)) && Math.abs(b.x - e.x) < f.w / 2 + 0.34 && Math.abs(b.z - e.z) < f.h / 2 + 0.34,
  );
}

function seat(p: Plot, e: Ent, x: number, z: number): string | null {
  e.x = snap(x);
  e.z = snap(z);
  if (e.type === 'drill') {
    let best = 3.2,
      hit = null as null | Plot['nodes'][0];
    for (const n of p.nodes) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < best && !p.ents.some((o) => o.id !== e.id && o.node === n.id)) {
        best = d;
        hit = n;
      }
    }
    if (!hit) {
      e.node = undefined;
      return 'A drill goes on a seam.';
    }
    e.x = hit.x;
    e.z = hit.z;
    e.node = hit.id;
    e.item = hit.item;
    e.rate = hit.rate;
  }
  if (MACHINES[e.type].kind === 'term') {
    /* into whichever wall is nearest */
    const d = [p.h - z, p.w - x, z, x],
      w = d.indexOf(Math.min(...d)),
      u = (v: number, n: number) => Math.max(1.5, Math.min(n - 1.5, snap(v)));
    e.wall = w;
    e.x = w % 2 ? (w === 1 ? p.w - 0.5 : 0.5) : u(x, p.w);
    e.z = w % 2 ? u(z, p.h) : w === 0 ? p.h - 0.5 : 0.5;
  }
  if (e.type === 'box' && (e.self || e.def?.golden)) {
    if (!p.slot) return 'It does not fit anywhere here.';
    if (Math.hypot(p.slot.x - x, p.slot.z - z) > 7) {
      e.rot = p.slot.rot;
      return 'There is a gap it would fit.';
    }
    e.x = p.slot.x;
    e.z = p.slot.z;
    e.rot = p.slot.rot;
  }
  return null;
}

export function place(p0: Plot, q: PlaceArgs): Attempt {
  const a = start(p0),
    p = a.plot,
    def = MACHINES[q.type];
  /* a page dropped into a gap that already has one in it takes its place, belts and all */
  if (q.type === 'box' && (q.self || q.def?.golden) && p.slot && Math.hypot(p.slot.x - q.x, p.slot.z - q.z) <= 7) {
    const had = p.ents.find((e) => e.type === 'box' && (e.self || e.def?.golden));
    if (had) {
      if (!!had.self === !!q.self && had.name === q.name) return fail(a, 'It is already there.');
      had.def = q.def || null;
      had.self = q.self || undefined;
      had.name = q.name;
      delete (had as any).rt;
      delete had.portItems;
      a.ent = had;
      return a;
    }
  }
  const e: Ent = {
    id: q.id || nid(p, 'm'),
    type: q.type,
    x: q.x,
    z: q.z,
    rot: q.rot || 0,
    recipe: q.recipe ?? (def.recipes.length === 1 ? def.recipes[0].id : null),
    def: q.def || null,
  };
  if (q.design) e.design = q.design;
  if (q.self) e.self = true;
  if (q.name) e.name = q.name;
  if (def.kind === 'term') e.index = p.ents.filter((o) => o.type === q.type).reduce((m, o) => Math.max(m, (o.index || 0) + 1), 0);
  a.ent = e;
  const no = seat(p, e, q.x, q.z);
  /* dropped on a belt it belongs in: put it in the line */
  const line = !no && (def.kind === 'machine' || def.kind === 'box') ? p.links.filter((l) => touches(l, e)) : [];
  const why = no || spot(p, e);
  p.ents.push(e);
  if (why) return fail(a, why);
  if (line.length) {
    const mid = line
      .map((l) => ({ l, d: Math.min(...beads(l.way).map((b) => Math.hypot(b.x - e.x, b.z - e.z))) }))
      .sort((x, y) => x.d - y.d)[0];
    const f = footprint(e),
      me: Handle = { k: 'ent', id: e.id },
      L = mid.l;
    const inOK = meet(gives(p, { k: 'link', id: L.id, x: 0, z: 0 }), takes(p, me)),
      tail: Handle = { k: 'ent', id: L.to };
    if (mid.d < Math.min(f.w, f.h) / 2 - 0.2 && inOK && meet(gives(p, me), takes(p, tail)) && takes(p, me) !== undefined) {
      const bs = beads(L.way),
        k = bs.reduce((m, b, i) => (Math.hypot(b.x - e.x, b.z - e.z) < Math.hypot(bs[m].x - e.x, bs[m].z - e.z) ? i : m), 0);
      const L2: Link = {
        ...L,
        id: nid(p, 'l'),
        from: e.id,
        fromPort: 0,
        way: corners(bs.slice(k).flatMap((b) => [b.x, b.z])),
        seq: p.seq,
        item: null,
      };
      delete (L2 as any).rt;
      if (L2.way.length < 4) L2.way = L.way.slice(-4);
      const head = corners(bs.slice(0, k + 1).flatMap((b) => [b.x, b.z]));
      L.to = e.id;
      L.toPort = 0;
      L.way = head.length >= 4 ? head : L.way.slice(0, 4);
      p.links.push(L2);
      const others = line.filter((l) => l !== L).map((l) => l.id);
      if (!relay(a, [L.id, L2.id, ...others], 0.4)) return fail(a, 'There is not enough room to put it in the line.');
      const rt = rtOf(L),
        len = L.length!;
      a.carry.push(() => {
        if (rt)
          Object.assign(
            rt,
            riding(rt, (s) => (s < len - 0.2 ? s : null)),
          );
      });
      relevel(p.links);
      return a;
    }
    if (
      !relay(
        a,
        line.map((l) => l.id),
      )
    )
      return fail(a, 'There is a belt in the way.');
  }
  relevel(p.links);
  return a;
}

export function move(p0: Plot, id: string, x: number, z: number, rot?: number): Attempt {
  const a = start(p0),
    p = a.plot,
    e = entById(p, id);
  if (!e) return fail(a, '');
  a.ent = e;
  if (e.fixed) return fail(a, 'That belongs to the page.');
  if (rot != null) e.rot = rot;
  const was = { x: e.x, z: e.z, node: e.node };
  const why = seat(p, e, x, z) || spot(p, e);
  if (why) return fail(a, why);
  const mine = linksOf(p, id),
    ids = new Set(mine.map((l) => l.id));
  for (const l of p.links) if (!ids.has(l.id) && touches(l, e)) ids.add(l.id);
  /* let the ends of attached belts follow, so the old course is a guide and not an anchor */
  const dx = e.x - was.x,
    dz = e.z - was.z;
  if (dx || dz)
    for (const l of mine) {
      const w = [...l.way],
        n = w.length;
      if (l.from === id) {
        w[0] += dx;
        w[1] += dz;
      }
      if (l.to === id) {
        w[n - 2] += dx;
        w[n - 1] += dz;
      }
      l.way = w;
    }
  if (!relay(a, [...ids], 0.16)) return fail(a, 'The belts cannot follow it there.');
  if (e.type === 'drill') for (const l of mine) if (l.from === id) l.item = e.item;
  relevel(p.links);
  return a;
}

export function remove(p0: Plot, id: string): Attempt {
  const a = start(p0),
    p = a.plot;
  const l = linkById(p, id),
    e = entById(p, id);
  if (l) p.links = p.links.filter((x) => x !== l);
  else if (e) {
    if (e.fixed) return fail(a, 'That belongs to the page.');
    p.links = p.links.filter((x) => x.from !== id && x.to !== id);
    p.ents = p.ents.filter((x) => x !== e);
  } else return fail(a, '');
  tidy(a);
  relevel(p.links);
  return a;
}

export function setTier(p0: Plot, id: string, tier: number): Attempt {
  const a = start(p0),
    l = linkById(a.plot, id);
  if (!l) return fail(a, '');
  l.tier = tier;
  l.cap = BELTS[tier - 1].cap;
  a.link = l;
  a.fresh.add(id);
  return a;
}
export function setRecipe(p0: Plot, id: string, recipe: string): Attempt {
  const a = start(p0),
    e = entById(a.plot, id);
  if (!e || !recipeOf(e.type, recipe)) return fail(a, '');
  e.recipe = recipe;
  (e as any).rt = undefined;
  a.ent = e;
  return a;
}
export function rename(p0: Plot, id: string, name: string): Attempt {
  const a = start(p0),
    e = entById(a.plot, id);
  if (!e) return fail(a, '');
  e.name = name;
  a.ent = e;
  return a;
}
export function setDef(p0: Plot, id: string, def: Plot): Attempt {
  const a = start(p0),
    e = entById(a.plot, id);
  if (!e) return fail(a, '');
  e.def = def;
  a.ent = e;
  /* ways in or out may have moved or gone */
  const ports = boxPorts(e, a.plot),
    has = (w: string, i: number) => ports.some((q) => q.way === w && q.index === i);
  a.plot.links = a.plot.links.filter(
    (l) => !(l.from === id && !has('out', l.fromPort || 0)) && !(l.to === id && !has('in', l.toPort || 0)),
  );
  const ids = linksOf(a.plot, id)
    .filter((l) => {
      const q =
        l.from === id
          ? ports.find((x) => x.way === 'out' && x.index === (l.fromPort || 0))!
          : ports.find((x) => x.way === 'in' && x.index === (l.toPort || 0))!;
      const w = l.way,
        n = w.length;
      return l.from === id ? w[0] !== q.x || w[1] !== q.z : w[n - 2] !== q.x || w[n - 1] !== q.z;
    })
    .map((l) => l.id);
  if (ids.length && !relay(a, ids)) a.plot.links = a.plot.links.filter((l) => !ids.includes(l.id));
  tidy(a);
  relevel(a.plot.links);
  return a;
}

/* ------------------------------------------------------------------------------- going inside */

export const plotAt = (root: Plot, path: string[]): Plot | null => {
  let p: Plot | null | undefined = root;
  for (const id of path) {
    const e: Ent | undefined = p && entById(p, id);
    p = e && (e.self ? p : e.def);
    if (!p) return null;
  }
  return p || null;
};

/** Replace a plot somewhere inside a box. Every other box made from the same design follows suit. */
export function putAt(root: Plot, path: string[], next: Plot): Plot {
  if (!path.length) return next;
  const e = entById(root, path[0]);
  if (!e || !e.def) return root;
  const inner = putAt(e.def, path.slice(1), next),
    a = setDef(root, e.id, inner);
  a.carry.forEach((f) => f());
  let out = a.plot;
  /* the design that changed may be used anywhere, at any depth: also inside another copy of the box it is in */
  const b = entById(plotAt(root, path.slice(0, -1))!, path[path.length - 1]);
  if (b?.design) out = follow(out, b.design, next, path.length === 1 ? e.id : undefined);
  return out;
}
/** make every other instance of a design match */
export function follow(root: Plot, design: string, def: Plot, except?: string): Plot {
  let p = root;
  for (const e of root.ents) {
    if (e.type !== 'box' || !e.def || e.self) continue;
    if (e.design === design && e.id !== except) {
      const a = setDef(p, e.id, instance(def, e.def));
      a.carry.forEach((f) => f());
      p = a.plot;
    } else if (e.design !== design) {
      const inner = follow(e.def, design, def);
      if (inner !== e.def) {
        const a = setDef(p, e.id, inner);
        a.carry.forEach((f) => f());
        p = a.plot;
      }
    }
  }
  return p;
}
/** A copy that owns its contents. Anything the old copy had in progress stays in progress. */
export function instance(def: Plot, old?: Plot | null): Plot {
  const was = new Map<string, any>();
  if (old) {
    for (const e of old.ents) was.set(e.id, e);
    for (const l of old.links) was.set(l.id, l);
  }
  return {
    ...def,
    ents: def.ents.map((e) => {
      const o = was.get(e.id),
        c: any = { ...e, rt: o?.rt };
      if (!c.rt) delete c.rt;
      if (e.def && !e.self) c.def = instance(e.def, o?.def);
      return c;
    }),
    links: def.links.map((l) => {
      const c: any = { ...l, rt: was.get(l.id)?.rt };
      if (!c.rt) delete c.rt;
      return c;
    }),
  };
}
