import { BOX_IN, MACHINES, boxSize, type ItemId, type MachineType } from '../sim/defs.ts';
import { ioOf, type HEnt, type HLink, type HPlot } from '../sim/flatten.ts';
import type { Path } from './path.ts';

/** 0 +z (towards the viewer), 1 +x, 2 -z, 3 -x. A side of a machine and a direction of travel share
    this numbering; turning a machine by `rot` adds rot to its sides. */
export const DIRS = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
] as const;
/** everything sits on a half-metre lattice that is never shown */
export const LATTICE = 0.5;
export const snap = (v: number) => Math.round(v / LATTICE) * LATTICE;

export interface OreNode {
  id: string;
  x: number;
  z: number;
  item: ItemId;
  rate: number;
}
/** things in the way */
export interface Rock {
  x: number;
  z: number;
  w: number;
  h: number;
  look: 'rock' | 'tree' | 'water' | 'ruin';
}

export interface Ent extends HEnt {
  x: number;
  z: number;
  rot: number;
  fixed?: boolean; // belongs to the level
  node?: string; // drills: the seam it stands on
  inMax?: number; // bells: how many belts it will take
  wall?: number; // terminals: which wall they are set into
  name?: string;
  design?: string;
  def?: Plot | null;
}
export interface Link extends HLink {
  way: number[];
  seq: number;
  path: Path;
}
export interface Plot extends HPlot {
  ents: Ent[];
  links: Link[];
  nodes: OreNode[];
  rocks: Rock[];
  seq: number;
  name?: string;
  /** golden plots: where the box goes */
  slot?: { x: number; z: number; rot: number } | null;
}

export const emptyPlot = (w = BOX_IN.w, h = BOX_IN.h): Plot => ({ w, h, ents: [], links: [], nodes: [], rocks: [], seq: 1 });

/** footprint before turning */
export function baseSize(e: { type: MachineType; def?: Plot | null; self?: boolean }) {
  if (e.type === 'box') return e.self ? { w: 13, h: 8 } : boxSize(e.def);
  return { w: MACHINES[e.type].w, h: MACHINES[e.type].h };
}
/** footprint as it stands */
export function footprint(e: { type: MachineType; rot: number; def?: Plot | null; self?: boolean }) {
  const s = baseSize(e);
  return e.rot % 2 ? { w: s.h, h: s.w } : s;
}

export interface Port {
  way: 'in' | 'out';
  index: number;
  x: number;
  z: number;
  side: number;
  item?: ItemId | null;
}

/** Where the ways in and out of a box come through its casing. Follows from where the terminals stand
    inside, so a box looks from outside like what it is. */
export function boxPorts(e: Ent, plot?: Plot | null): Port[] {
  const def = e.self ? plot : e.def;
  if (!def) return [];
  const io = ioOf(def),
    size = baseSize(e);
  const raw: { way: 'in' | 'out'; index: number; side: number; u: number }[] = [];
  const add = (t: Ent, way: 'in' | 'out', index: number) => {
    const side = t.wall != null ? t.wall : way === 'in' ? 3 : 1;
    const along = side % 2 === 0 ? (t.x / def.w - 0.5) * size.w : (t.z / def.h - 0.5) * size.h;
    raw.push({ way, index, side, u: snap(along) });
  };
  (io.ins as Ent[]).forEach((t, i) => add(t, 'in', i));
  (io.outs as Ent[]).forEach((t, i) => add(t, 'out', i));
  const out: Port[] = [];
  for (let side = 0; side < 4; side++) {
    const here = raw.filter((r) => r.side === side).sort((a, b) => a.u - b.u);
    if (!here.length) continue;
    const span = side % 2 === 0 ? size.w : size.h,
      lim = span / 2 - 0.5;
    /* at least a metre apart, and off the corners */
    for (let i = 0; i < here.length; i++) here[i].u = Math.max(here[i].u, i ? here[i - 1].u + 1 : -lim);
    for (let i = here.length - 1; i >= 0; i--) here[i].u = Math.min(here[i].u, i < here.length - 1 ? here[i + 1].u - 1 : lim);
    for (const r of here) {
      const [nx, nz] = DIRS[side];
      const lx = side % 2 === 0 ? r.u : (nx * size.w) / 2,
        lz = side % 2 === 0 ? (nz * size.h) / 2 : r.u;
      const p = turn(lx, lz, e.rot);
      out.push({
        way: r.way,
        index: r.index,
        side: (side + e.rot) % 4,
        x: e.x + p[0],
        z: e.z + p[1],
        item: r.way === 'out' ? e.portItems?.[r.index] || null : null,
      });
    }
  }
  return out;
}

/** turn a local offset by quarter turns, matching three.js rotation.y = rot * PI/2 */
export function turn(x: number, z: number, rot: number): [number, number] {
  switch (((rot % 4) + 4) % 4) {
    case 1:
      return [z, -x];
    case 2:
      return [-x, -z];
    case 3:
      return [-z, x];
    default:
      return [x, z];
  }
}
export const entById = (p: Plot, id: string): Ent | undefined => p.ents.find((e) => e.id === id);
export const linkById = (p: Plot, id: string): Link | undefined => p.links.find((l) => l.id === id);
