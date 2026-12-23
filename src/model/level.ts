/* From level data to a plot, and from a list of steps to a solved one. */

import { MACHINES } from '../sim/defs.ts';
import { solvePlot, tally } from '../sim/flatten.ts';
import { LEVELS, levelById, type End, type Level, type Step } from '../data/levels.ts';
import { connect, fork, instance, place, type Attempt, type Handle, forkCount } from './edit.ts';
import { nearest } from './path.ts';
import { BOX_IN } from '../sim/defs.ts';
import { emptyPlot, entById, type Ent, type Plot } from './types.ts';

/** golden plots leave this much of themselves for the box */
export const SLOT = { x: 17, z: 6.5, rot: 3 };

export function openLevel(L: Level): Plot {
  const p = emptyPlot(L.w, L.h);
  p.name = L.title;
  if (L.golden) {
    p.golden = true;
    p.slot = { ...SLOT };
  }
  p.nodes = (L.nodes || []).map(([item, rate, x, z], i) => ({ id: 'n' + (i + 1), item, rate, x, z }));
  p.rocks = (L.rocks || []).map(([x, z, w, h, look]) => ({ x, z, w, h, look: look || 'rock' }));
  (L.lamps || []).forEach(([item, rate, x, z, name], i) =>
    p.ents.push({
      id: 'in' + (i + 1),
      type: 'source',
      item,
      rate,
      x,
      z,
      rot: 0,
      fixed: true,
      recipe: null,
      index: i,
      ...(L.golden ? { wall: 0 } : {}),
      ...(name ? { name } : {}),
    }),
  );
  L.bells.forEach(([item, rate, x, z, inMax], i) =>
    p.ents.push({
      id: 'b' + (i + 1),
      type: 'bell',
      item,
      rate,
      x,
      z,
      rot: 0,
      fixed: true,
      recipe: null,
      index: i,
      inMax: inMax || 3,
      ...(L.golden ? { wall: 0 } : {}),
      ...(L.id === 'self' ? { free: true } : {}),
    }),
  );
  p.seq = 10;
  return p;
}

/** a new, empty box: one way in on the left, one way out on the right */
export function openBox(name = 'Box'): Plot {
  const p = emptyPlot(BOX_IN.w, BOX_IN.h);
  p.name = name;
  p.ents.push(
    { id: 'i1', type: 'termIn', x: 0.5, z: 6.5, rot: 0, wall: 3, index: 0, recipe: null },
    { id: 'o1', type: 'termOut', x: 20.5, z: 6.5, rot: 0, wall: 1, index: 0, recipe: null },
  );
  p.seq = 10;
  return p;
}

/** A finished level, folded up small enough to carry. */
export function foldLevel(p: Plot): Plot {
  const q = instance(fork(p));
  q.ents.forEach((e) => {
    delete (e as any).rt;
  });
  q.links.forEach((l) => {
    delete (l as any).rt;
  });
  return q;
}

const handle = (p: Plot, e: End): Handle => {
  if (typeof e === 'string') {
    const [id, port] = e.split('.');
    if (!entById(p, id)) throw new Error(`no such thing: ${e}`);
    return port == null ? { k: 'ent', id } : { k: 'ent', id, port: +port };
  }
  const j = p.ents.find((q) => q.type === 'junction' && Math.hypot(q.x - e[0], q.z - e[1]) < 0.3);
  if (j) return { k: 'ent', id: j.id };
  let best = Infinity,
    id = '';
  for (const l of p.links) {
    const n = nearest(l.path, e[0], e[1]);
    if (n.d < best) {
      best = n.d;
      id = l.id;
    }
  }
  if (best > 1) throw new Error(`no belt at ${e}`);
  return { k: 'link', id, x: e[0], z: e[1] };
};

export interface Replay {
  plot: Plot;
  designs: Record<string, Plot>;
}
/** Carry out steps. Used by the tests, by hints, and by the trailer. */
export function replay(p0: Plot, steps: Step[], upto = Infinity, designs: Record<string, Plot> = {}): Replay {
  let p = p0;
  const take = (a: Attempt, s: Step) => {
    if (!a.ok) throw new Error(`${JSON.stringify(s)}: ${a.why}`);
    a.carry.forEach((f) => f());
    p = a.plot;
    solvePlot(p);
  };
  steps.slice(0, upto).forEach((s) => {
    switch (s[0]) {
      case 'put':
        take(place(p, { type: s[1], id: s[2], x: s[3], z: s[4], rot: s[5] || 0, recipe: s[6] }), s);
        break;
      case 'belt':
        take(connect(p, handle(p, s[1]), handle(p, s[2]), { tier: s[3] || 1, stroke: s[4] }), s);
        break;
      case 'box': {
        const inner = replay(openBox(s[1]), s[6], Infinity, designs).plot;
        designs[s[1]] = inner;
        take(place(p, { type: 'box', id: s[2], x: s[3], z: s[4], rot: s[5], def: instance(inner), design: s[1], name: s[1] }), s);
        break;
      }
      case 'copy':
        take(
          place(p, {
            type: 'box',
            id: s[2],
            x: s[3],
            z: s[4],
            rot: s[5] || 0,
            def: instance(designs[s[1]]),
            design: s[1],
            name: s[1],
          }),
          s,
        );
        break;
      case 'fold':
        take(
          place(p, { type: 'box', id: s[2], x: 17, z: 6.5, def: foldLevel(solved(s[1]).plot), name: levelById(s[1]).title }),
          s,
        );
        break;
      case 'self':
        take(place(p, { type: 'box', id: s[1], x: 17, z: 6.5, self: true, name: 'This page' }), s);
        break;
    }
  });
  return { plot: p, designs };
}

const cache = new Map<string, Replay>(),
  others = new Map<string, Level>();
/** a page that is not in the book, but is still a page */
export const alsoKnow = (l: Level) => {
  others.set(l.id, l);
};
export function solved(id: string): Replay {
  if (!cache.has(id)) {
    const L = others.get(id) || levelById(id);
    cache.set(id, replay(openLevel(L), L.solution));
  }
  return cache.get(id)!;
}

/** belts are priced by the metre, and by the grade */
export function beltCost(root: Plot): number {
  const visit = (p: Plot, scale: number, depth: number): number => {
    let s = 0;
    for (const l of p.links) s += (l.length || 0) * (l.tier || 1) * scale;
    for (const e of p.ents)
      if (e.type === 'box' && e.def && !e.self && depth < 6)
        s += visit(e.def, scale * (e.def.golden ? 13 / 21 : MACHINES.box.w / e.def.w), depth + 1);
    return s;
  };
  return Math.round(visit(root, 1, 0) * 10) / 10;
}
/** `machines` are forks, on the pages that have no machines: something has to be counted, and that is all there is */
export interface Score {
  machines: number;
  belt: number;
  ore: number;
}
export function score(p: Plot): Score {
  const t = tally(p);
  return { machines: t.machines || forkCount(p), belt: beltCost(p), ore: t.ore };
}
/** what a page takes, in one word */
export const taken = (l: Level) => {
  const k = new Set([...(l.nodes || []), ...(l.lamps || [])].map(([i]) => (i === 'cuore' ? 'ore' : i)));
  return k.size > 1 ? (l.nodes?.length ? 'dug' : 'parts') : [...k][0];
};
const pars = new Map<string, Score>();
export function par(id: string): Score {
  if (!pars.has(id)) pars.set(id, score(solved(id).plot));
  return pars.get(id)!;
}

/** what a plot delivers, against what is asked */
export function verdict(p: Plot): { ok: boolean; bells: { e: Ent; got: number; want: number }[] } {
  const bells = p.ents
    .filter((e) => e.type === 'bell')
    .map((e) => ({ e, got: (e.avail && e.avail[e.item!]) || 0, want: e.rate || 0 }));
  return { ok: bells.length > 0 && bells.every((b) => b.got >= b.want - 0.01), bells };
}
export { LEVELS };
