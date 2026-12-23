/* Boxes have no behaviour. Before solving, each one is replaced by a copy of what is inside it, so the
   solver and the transport see a single flat graph and need no notion of hierarchy.

   A box may not contain itself — with one exception (docs/design.md §3). An entity flagged `self` stands
   for the very plot it is standing on. That plot is expanded SELF_DEPTH copies deep; the innermost copy
   has nothing left to put in the gap, so a plain fork stands there instead. The answer moves by less than
   a ten-millionth between 14 copies and 15. */

import { MACHINES, recipeOf, type ItemId, type MachineType } from './defs.ts';
import { solve, type SEnt, type SLink, type Solution, type State } from './solver.ts';

export interface HPlot {
  ents: HEnt[];
  links: HLink[];
  w: number;
  h: number;
  golden?: boolean;
}
export interface HEnt extends SEnt {
  index?: number;
  def?: HPlot | null;
  self?: boolean;
  /** a bell with no beat of its own: things land when they land (the last level) */
  free?: boolean;
  /** boxes: what each way out is carrying, and how many machines are inside */
  portItems?: Record<number, ItemId>;
  inner?: number;
  share?: number;
}
export interface HLink extends SLink {
  toPort?: number;
  length?: number;
  tier?: number;
}

export interface FEnt extends SEnt {
  src: HEnt;
  plot: HPlot;
  depth: number;
  deep: number;
  path: string;
}
export interface FLink extends SLink {
  src: HLink;
  plot: HPlot;
  depth: number;
  deep: number;
  length: number;
  tier: number;
}
export interface Flat {
  ents: FEnt[];
  links: FLink[];
  error?: string;
}

export const MAX_NESTING = 9;
export const SELF_DEPTH = 14;

/** The ways in and out of a plot when it is used as a box: terminals, or — for a level folded whole —
    its lamp and its bells. */
export function ioOf(p: HPlot): { ins: HEnt[]; outs: HEnt[] } {
  const by = (a: HEnt, b: HEnt) => (a.index || 0) - (b.index || 0);
  return {
    ins: p.ents.filter((e) => e.type === 'termIn' || e.type === 'source').sort(by),
    outs: p.ents.filter((e) => e.type === 'termOut' || e.type === 'bell').sort(by),
  };
}

export function flatten(root: HPlot, selfDepth = SELF_DEPTH): Flat {
  const ents: FEnt[] = [],
    links: FLink[] = [];

  /** Returns, for the plot visited, which flat node answers to each port. */
  const visit = (plot: HPlot, path: string, depth: number, deep: number, asBox: boolean, chain: HPlot[]) => {
    const local = new Map<string, { id: string } | { ins: string[]; outs: string[] }>();
    const io = ioOf(plot);
    for (const e of plot.ents) {
      if (e.type === 'box') {
        if (e.self) {
          if (deep >= selfDepth) {
            const id = path + e.id;
            ents.push({ ...bare(e), id, type: 'junction', src: e, plot, depth, deep: deep + 1, path });
            local.set(e.id, { ins: [id, id, id, id], outs: [id, id, id, id] });
          } else {
            local.set(e.id, visit(plot, path + e.id + '/', depth + 1, deep + 1, true, chain));
          }
          continue;
        }
        if (!e.def) continue;
        if (chain.includes(e.def)) throw new Error('No box may contain itself.');
        if (depth + 1 > MAX_NESTING) throw new Error('That is too many boxes deep.');
        local.set(e.id, visit(e.def, path + e.id + '/', depth + 1, deep, true, chain.concat([e.def])));
        continue;
      }
      let type: MachineType = e.type;
      if (asBox && type === 'source') type = 'termIn';
      if (asBox && type === 'bell') type = 'termOut';
      const f: FEnt = { ...bare(e), id: path + e.id, type, src: e, plot, depth, deep, path };
      if (asBox && MACHINES[type].kind === 'term') f.item = null;
      ents.push(f);
      local.set(e.id, { id: f.id });
    }
    for (const l of plot.links) {
      const a = local.get(l.from),
        b = local.get(l.to);
      if (!a || !b) continue;
      const from = 'id' in a ? a.id : a.outs[l.fromPort || 0];
      const to = 'id' in b ? b.id : b.ins[l.toPort || 0];
      if (!from || !to) continue;
      links.push({
        id: path + l.id,
        from,
        to,
        fromPort: 'id' in a ? l.fromPort : 0,
        cap: l.cap,
        src: l,
        plot,
        depth,
        deep,
        length: l.length || 1,
        tier: l.tier || 1,
      });
    }
    return { ins: io.ins.map((e) => path + e.id), outs: io.outs.map((e) => path + e.id) };
  };
  visit(root, '', 0, 0, false, [root]);
  return { ents, links };
}

const bare = (e: HEnt): SEnt => ({ id: e.id, type: e.type, recipe: e.recipe, rate: e.rate, item: e.item });

const RANK: Record<State, number> = { running: 0, passive: 0, idle: 1, starved: 2, throttled: 3, blocked: 4, stopped: 5 };

export interface Solved extends Solution {
  flat: Flat;
  error?: string;
}

/** Flatten, solve, and copy the answers back onto the objects the player actually placed. Nested boxes
    own their contents outright, so every object in the hierarchy gets its own result. */
export function solvePlot(root: HPlot, opts: { roomy?: (l: FLink) => boolean; selfDepth?: number; flat?: Flat } = {}): Solved {
  let flat = opts.flat;
  if (!flat) {
    try {
      flat = flatten(root, opts.selfDepth);
    } catch (err: any) {
      return { output: {}, choke: [], sweeps: 0, flat: { ents: [], links: [] }, error: err.message };
    }
  }
  const res = solve(flat as any, { roomy: opts.roomy as any });
  writeBack(flat);
  return { ...res, flat };
}

function writeBack(flat: Flat) {
  const srcOf = new Map(flat.links.map((l) => [l.id, l]));
  for (const e of flat.ents) {
    if (e.deep) continue;
    const s = e.src;
    if (s.type === 'box') continue;
    s.f = e.f;
    s.fIn = e.fIn;
    s.fOut = e.fOut;
    s.fPot = e.fPot;
    s.state = e.state;
    s.avail = e.avail;
    s.deficits = e.deficits;
    s.isRoot = e.isRoot;
    s.mixed = e.mixed;
    s.blame = e.blame ? srcOf.get(e.blame.id)?.src || null : null;
    if (e.recipe && MACHINES[e.type].auto) s.recipe = e.recipe;
  }
  for (const l of flat.links) {
    if (l.deep) continue;
    const s = l.src;
    s.flow = l.flow;
    s.want = l.want;
    s.drain = l.drain;
    s.item = l.item;
    s.pot = l.pot;
    s.lim = l.lim;
    s.saturated = l.saturated;
    s.over = l.over;
    s.wrong = l.wrong;
  }
  /* a box reports the worst of what is inside it, and what each way out carries */
  const boxes = new Map<string, HEnt>();
  const visit = (plot: HPlot, path: string, seen: number) => {
    for (const e of plot.ents)
      if (e.type === 'box') {
        boxes.set(path + e.id + '/', e);
        e.f = 1;
        e.state = 'running';
        e.inner = 0;
        e.portItems = {};
        if (e.def && !e.self && seen < MAX_NESTING) visit(e.def, path + e.id + '/', seen + 1);
      }
  };
  if (flat.ents.length) visit(flat.ents[0].plot, '', 0);
  if (!boxes.size) return;
  for (const e of flat.ents) {
    let cut = e.path.length;
    while (cut > 0) {
      const box = boxes.get(e.path.slice(0, cut));
      if (box && !(box.self && e.deep > 1)) {
        if (MACHINES[e.type].cost) box.inner = (box.inner || 0) + 1;
        const k = MACHINES[e.type].kind;
        if (k === 'machine') {
          if (RANK[e.state!] > RANK[box.state!]) box.state = e.state;
          box.f = Math.min(box.f!, e.f || 0);
        }
        if (e.type === 'termOut' && e.path.length === cut) {
          const l = flat.links.find((x) => x.to === e.id && x.item);
          if (l) box.portItems![e.src.index || 0] = l.item!;
        }
      }
      cut = e.path.lastIndexOf('/', cut - 2) + 1;
    }
  }
}

/** Cost of a plot: machines at any depth count, and belts inside a box are as long as they look. */
export interface Tally {
  machines: number;
  belt: number;
  ore: number;
}
export function tally(root: HPlot): Tally {
  const t = { machines: 0, belt: 0, ore: 0 };
  const visit = (p: HPlot, scale: number, depth: number) => {
    for (const l of p.links) t.belt += (l.length || 0) * scale;
    for (const e of p.ents) {
      t.machines += MACHINES[e.type].cost;
      if (e.type === 'drill' || (e.type === 'source' && depth === 0)) t.ore += (e.rate || 0) * (e.f == null ? 1 : e.f);
      if (e.type === 'box' && e.def && !e.self && depth < MAX_NESTING) {
        const s = e.def.golden ? 13 / 21 : MACHINES.box.w / (e.def.w || 21);
        visit(e.def, scale * s, depth + 1);
      }
    }
  };
  visit(root, 1, 0);
  return { machines: t.machines, belt: Math.round(t.belt * 10) / 10, ore: Math.round(t.ore * 10) / 10 };
}

export { recipeOf };
