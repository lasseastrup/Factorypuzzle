/* The flow solver. Pure maths: no geometry, no rendering, no DOM.

   A plot is a directed graph. Sources push, machines convert, junctions divide evenly among
   whatever will accept, belts have a ceiling, and anything that cannot be delivered backs up.
   We want the rates that settle.

   Two quantities live on every link and are relaxed against each other until they agree:

     flow  how much moves, computed forwards from the sources
     lim   how much the far end will take, computed backwards from the bells

   The prototype did the same with a topological sweep, which is exact for trees but has no
   answer for a cycle. Return belts are half of this game (§5, levels 14 onward) and the ending
   is nothing but one, so links that close a loop simply use the previous sweep's value. A loop
   that sheds anything on each lap is a contraction, so this converges geometrically.

   Starting optimistic matters. An assembler waiting for plates AND screws asks for neither while
   both are absent, and would sit at zero for ever; so loops are first charged with every belt
   accepting, and only then is backpressure allowed to pull things down. */

import { MACHINES, recipeOf, type ItemId, type MachineType, type Rates } from './defs.ts';

export type State = 'running' | 'starved' | 'throttled' | 'blocked' | 'stopped' | 'idle' | 'passive';

/** What the solver needs to know about a machine. */
export interface SEnt {
  id: string;
  type: MachineType;
  recipe?: string | null;
  /** drills and sources */
  rate?: number;
  item?: ItemId | null;
  /* ---- written by solve() ---- */
  f?: number;
  fIn?: number;
  fOut?: number;
  fPot?: number;
  state?: State;
  avail?: Rates;
  deficits?: Rates;
  isRoot?: boolean;
  blame?: SLink | null;
  mixed?: boolean;
}
export interface SLink {
  id: string;
  from: string;
  to: string;
  fromPort?: number;
  cap: number;
  /* ---- written by solve() ---- */
  item?: ItemId | null;
  flow?: number;
  want?: number;
  drain?: number;
  pot?: number;
  lim?: number;
  saturated?: boolean;
  over?: boolean;
  wrong?: boolean;
}
export interface Net<E extends SEnt = SEnt, L extends SLink = SLink> {
  ents: E[];
  links: L[];
}
export interface Solution {
  output: Record<string, Rates>;
  choke: SLink[];
  sweeps: number;
}

const EPS = 1e-9;
const MAX_SWEEPS = 900;

/** Share `total` evenly among branches, each with its own ceiling; what one cannot take, the
    others are offered. Round-robin with backpressure. */
export function waterfill(total: number, caps: number[]): number[] {
  const out = caps.map(() => 0);
  let left = total;
  let live: number[] = [];
  for (let i = 0; i < caps.length; i++) if (caps[i] > EPS) live.push(i);
  while (left > EPS && live.length) {
    const share = left / live.length;
    let moved = 0;
    const next: number[] = [];
    for (const i of live) {
      const give = Math.min(share, caps[i] - out[i]);
      out[i] += give;
      moved += give;
      if (out[i] < caps[i] - EPS) next.push(i);
    }
    left -= moved;
    if (moved <= EPS) break;
    live = next;
  }
  return out;
}

const passive = (t: MachineType) => {
  const k = MACHINES[t].kind;
  return k === 'junction' || k === 'term';
};

/** Which item each link carries. Follows material out of the sources, through forks and
    terminals, letting machines that adapt to their input do so on the way. */
export function inferItems(net: Net): void {
  const byId = new Map(net.ents.map((e) => [e.id, e]));
  const ins = new Map<string, SLink[]>(),
    outs = new Map<string, SLink[]>();
  for (const e of net.ents) {
    ins.set(e.id, []);
    outs.set(e.id, []);
    e.mixed = false;
  }
  for (const l of net.links) {
    l.item = null;
    l.wrong = false;
    ins.get(l.to)?.push(l);
    outs.get(l.from)?.push(l);
  }
  const carried = new Map<string, ItemId>(); // what a passive node carries

  for (let pass = 0; pass < net.ents.length + 3; pass++) {
    let changed = false;
    const set = (l: SLink, item: ItemId | null) => {
      if (item && l.item !== item) {
        l.item = item;
        changed = true;
      }
    };
    for (const e of net.ents) {
      const def = MACHINES[e.type];
      const o = outs.get(e.id)!;
      if (def.kind === 'drill' || def.kind === 'source') {
        for (const l of o) set(l, e.item || null);
        continue;
      }
      if (passive(e.type)) {
        if (!carried.has(e.id)) {
          const first = ins.get(e.id)!.find((l) => l.item);
          if (first) {
            carried.set(e.id, first.item!);
            changed = true;
          } else if (e.item) {
            carried.set(e.id, e.item);
            changed = true;
          }
        }
        const it = carried.get(e.id);
        if (it) for (const l of o) set(l, it);
        continue;
      }
      if (def.kind !== 'machine') continue;
      if (def.auto) {
        const arriving = ins.get(e.id)!.find((l) => l.item);
        const r = arriving && def.recipes.find((x) => x.in[arriving.item!] != null);
        if (r && e.recipe !== r.id) {
          e.recipe = r.id;
          changed = true;
        }
        if (!e.recipe) {
          e.recipe = def.recipes[0].id;
          changed = true;
        }
      }
      const r = recipeOf(e.type, e.recipe);
      if (!r) continue;
      const products = Object.keys(r.out) as ItemId[];
      for (const l of o) set(l, products[l.fromPort || 0] || products[0]);
    }
    if (!changed) break;
  }

  /* a belt whose contents the far end has no use for does not move */
  for (const l of net.links) {
    const d = byId.get(l.to);
    if (!d || !l.item) continue;
    if (passive(d.type)) {
      if (carried.has(d.id) && carried.get(d.id) !== l.item) {
        l.wrong = true;
        d.mixed = true;
      }
      continue;
    }
    const kind = MACHINES[d.type].kind;
    if (kind === 'bell') {
      if (d.item && d.item !== l.item) l.wrong = true;
      continue;
    }
    const r = recipeOf(d.type, d.recipe);
    if (!r || r.in[l.item] == null) l.wrong = true;
  }
}

export function solve(net: Net, opts: { roomy?: (l: SLink) => boolean } = {}): Solution {
  const roomy = opts.roomy || (() => false);
  inferItems(net);

  const { ents, links } = net;
  const n = ents.length,
    m = links.length;
  const idx = new Map<string, number>();
  ents.forEach((e, i) => idx.set(e.id, i));

  const from = new Int32Array(m),
    to = new Int32Array(m);
  const inL: number[][] = ents.map(() => []),
    outL: number[][] = ents.map(() => []);
  links.forEach((l, k) => {
    const a = idx.get(l.from),
      b = idx.get(l.to);
    from[k] = a == null ? -1 : a;
    to[k] = b == null ? -1 : b;
    if (a == null || b == null) return;
    outL[a].push(k);
    inL[b].push(k);
  });

  const kind = ents.map((e) => MACHINES[e.type].kind);
  const rec = ents.map((e) => recipeOf(e.type, e.recipe));
  const order = sweepOrder(n, outL, to, inL);

  const cap = links.map((l) => (l.wrong ? 0 : l.cap));
  const room = links.map((l) => !l.wrong && roomy(l));

  /* input link per ingredient, output link per product */
  const inOf = ents.map((_, i) => {
    const r = rec[i];
    if (!r || kind[i] !== 'machine') return null;
    return (Object.keys(r.in) as ItemId[]).map((it) => ({
      it,
      need: r.in[it]!,
      ls: inL[i].filter((k) => links[k].item === it && !links[k].wrong),
    }));
  });
  const outOf = ents.map((_, i) => {
    const r = rec[i];
    if (!r || kind[i] !== 'machine') return null;
    return (Object.keys(r.out) as ItemId[]).map((it) => ({
      it,
      make: r.out[it]!,
      ls: outL[i].filter((k) => links[k].item === it),
    }));
  });

  const flow = new Float64Array(m),
    lim = new Float64Array(m),
    want = new Float64Array(m);
  const f = new Float64Array(n),
    fIn = new Float64Array(n),
    fOut = new Float64Array(n);
  const sum = (a: Float64Array, ks: number[]) => {
    let s = 0;
    for (const k of ks) s += a[k];
    return s;
  };

  const forward = (ceil: Float64Array | number[], useBack: boolean): number => {
    let delta = 0;
    const put = (k: number, v: number) => {
      delta = Math.max(delta, Math.abs(v - flow[k]));
      flow[k] = v;
    };
    for (const i of order) {
      const outs = outL[i];
      switch (kind[i]) {
        case 'drill':
        case 'source': {
          const rate = ents[i].rate || 0;
          fIn[i] = 1;
          fOut[i] = outs.length && rate > 0 ? Math.min(1, sum(ceil as any, outs) / rate) : 0;
          f[i] = fOut[i];
          for (const k of outs) {
            want[k] = rate;
            put(k, (rate * f[i]) / outs.length);
          }
          break;
        }
        case 'machine': {
          const ins = inOf[i],
            prods = outOf[i];
          let a = ins && ins.length ? 1 : 0;
          if (ins) for (const x of ins) a = Math.min(a, sum(flow, x.ls) / x.need);
          fIn[i] = Math.min(1, a);
          let b = prods && prods.length ? 1 : 0;
          if (prods) for (const p of prods) b = Math.min(b, p.ls.length ? sum(ceil as any, p.ls) / p.make : 0);
          fOut[i] = Math.min(1, b);
          f[i] = useBack ? Math.min(fIn[i], fOut[i]) : fIn[i];
          if (prods)
            for (const p of prods)
              for (const k of p.ls) {
                want[k] = p.make * fIn[i];
                put(k, Math.min((ceil as any)[k], p.make * f[i]));
              }
          break;
        }
        case 'junction':
        case 'term': {
          const total = sum(
            flow,
            inL[i].filter((k) => !links[k].wrong),
          );
          fIn[i] = 1;
          f[i] = total > EPS ? 1 : 0;
          if (!outs.length) break;
          const caps = outs.map((k) => (ceil as any)[k] as number);
          const got = waterfill(total, caps);
          let used = 0;
          for (const g of got) used += g;
          outs.forEach((k, q) => {
            want[k] = Math.max(total / outs.length, total - (used - got[q]));
            put(k, got[q]);
          });
          break;
        }
        default:
          f[i] = 1;
          fIn[i] = 1;
      }
    }
    return delta;
  };

  const backward = (): number => {
    let delta = 0;
    const put = (k: number, v: number) => {
      const x = room[k] ? cap[k] : Math.max(0, Math.min(cap[k], v));
      delta = Math.max(delta, Math.abs(x - lim[k]));
      lim[k] = x;
    };
    for (let q = order.length - 1; q >= 0; q--) {
      const i = order[q],
        ins = inL[i];
      if (!ins.length) continue;
      switch (kind[i]) {
        case 'bell':
          for (const k of ins) put(k, cap[k]);
          break;
        case 'machine': {
          const need = inOf[i],
            prods = outOf[i];
          for (const k of ins) if (links[k].wrong) put(k, 0);
          if (!need) break;
          let b = prods && prods.length ? 1 : 0;
          if (prods) for (const p of prods) b = Math.min(b, p.ls.length ? sum(lim, p.ls) / p.make : 0);
          for (const x of need) {
            /* never ask for more than the scarcest OTHER ingredient can keep up with */
            let g = b;
            for (const y of need) if (y !== x) g = Math.min(g, sum(want, y.ls) / y.need);
            const T = x.need * Math.max(0, Math.min(1, g));
            const w = x.ls.map((k) => want[k]);
            const a = waterfill(T, w);
            let used = 0;
            for (const v of a) used += v;
            x.ls.forEach((k, z) => put(k, a[z] + (T - used)));
          }
          break;
        }
        case 'junction':
        case 'term': {
          const T = sum(lim, outL[i]);
          const good = ins.filter((k) => !links[k].wrong);
          const a = waterfill(
            T,
            good.map((k) => want[k]),
          );
          let used = 0;
          for (const v of a) used += v;
          good.forEach((k, z) => put(k, a[z] + (T - used)));
          for (const k of ins) if (links[k].wrong) put(k, 0);
          break;
        }
        default:
          for (const k of ins) put(k, 0);
      }
    }
    return delta;
  };

  /* ---- potential: no ceilings at all. Exists so diagnostics can say where it went wrong. ---- */
  const open = links.map((l) => (l.wrong ? 0 : 1e6));
  let sweeps = 0;
  for (let k = 0; k < 400; k++) {
    sweeps++;
    if (forward(open, false) < 1e-9) break;
  }
  for (let k = 0; k < m; k++) links[k].pot = flow[k];
  for (let i = 0; i < n; i++) ents[i].fPot = fIn[i];

  /* ---- charge the loops with every belt accepting ---- */
  flow.fill(0);
  for (let k = 0; k < m; k++) lim[k] = cap[k];
  for (let k = 0; k < 400; k++) {
    sweeps++;
    if (forward(lim, false) < 1e-10) break;
  }

  /* ---- then let backpressure in ---- */
  for (let k = 0; k < MAX_SWEEPS; k++) {
    sweeps++;
    const d = Math.max(backward(), forward(lim, true));
    if (d < 1e-10) break;
  }

  /* ---- results ---- */
  const output: Record<string, Rates> = {};
  const choke: SLink[] = [];
  for (let k = 0; k < m; k++) {
    const l = links[k];
    l.flow = flow[k] < 1e-7 ? 0 : flow[k];
    l.lim = lim[k];
    l.want = want[k];
    l.saturated = l.flow >= l.cap - 1e-4;
    l.over = (l.pot || 0) > l.cap + 1e-4;
    if (l.saturated && l.over) choke.push(l);
    /* What the far end really removes. A belt accumulates at flow minus drain; getting this
       wrong either evaporates material or invents it. */
    const i = to[k];
    if (i < 0) {
      l.drain = 0;
      continue;
    }
    if (kind[i] === 'bell') l.drain = l.wrong ? 0 : l.flow;
    else if (kind[i] === 'machine') {
      const x = inOf[i] && inOf[i]!.find((y) => y.it === l.item);
      const T = x ? x.need * f[i] : 0;
      const tot = x ? sum(flow, x.ls) : 0;
      l.drain = tot > EPS ? Math.min(l.flow, T * (l.flow / tot)) : 0;
    } else {
      const gin = sum(flow, inL[i]),
        gout = sum(flow, outL[i]);
      l.drain = gin > EPS ? (l.flow / gin) * Math.min(gin, gout) : 0;
    }
  }

  for (let i = 0; i < n; i++) {
    const e = ents[i];
    e.f = f[i] < 1e-9 ? 0 : f[i];
    e.fIn = fIn[i];
    e.fOut = fOut[i];
    e.isRoot = false;
    e.blame = null;
    e.avail = {};
    e.deficits = {};
    for (const k of inL[i])
      if (links[k].item && !links[k].wrong) e.avail[links[k].item!] = (e.avail[links[k].item!] || 0) + links[k].flow!;
    const r = rec[i];
    if (r && kind[i] === 'machine')
      for (const it of Object.keys(r.in) as ItemId[]) {
        const short = r.in[it]! - (e.avail[it] || 0);
        if (short > 1e-3) e.deficits[it] = short;
      }
    e.state = classify(
      kind[i],
      r != null,
      f[i],
      fIn[i],
      fOut[i],
      e.fPot || 0,
      outL[i].map((k) => links[k]),
    );
    if (kind[i] === 'bell') output[e.id] = { ...e.avail };
  }

  /* Attribute blame. A throttle spreads until every machine truthfully reports itself starved and
     the culprit is invisible, so walk outwards from each choked belt and let the affected machines
     name it. */
  if (choke.length) {
    const seen = new Map<number, SLink>();
    const q: number[] = [];
    for (const l of choke) {
      const s = idx.get(l.from)!;
      if (!seen.has(s)) {
        seen.set(s, l);
        q.push(s);
        ents[s].isRoot = true;
      }
    }
    while (q.length) {
      const i = q.shift()!;
      for (const k of outL[i])
        if (!seen.has(to[k])) {
          seen.set(to[k], seen.get(i)!);
          q.push(to[k]);
        }
      for (const k of inL[i])
        if (!seen.has(from[k])) {
          seen.set(from[k], seen.get(i)!);
          q.push(from[k]);
        }
    }
    for (const [i, l] of seen) {
      const e = ents[i];
      if (e.f! > 0.9999 || e.state === 'passive') continue;
      e.blame = l;
      if (!e.isRoot && e.state !== 'stopped' && e.state !== 'idle') e.state = 'throttled';
    }
  }
  return { output, choke, sweeps };
}

/* The diagnostic vocabulary. A machine whose own output is what is wrong says so; starvation comes
   last, because most starvation in a factory is somebody else's blockage. */
function classify(kind: string, hasRecipe: boolean, f: number, fIn: number, fOut: number, fPot: number, outs: SLink[]): State {
  if (kind === 'junction' || kind === 'term' || kind === 'bell' || kind === 'box') return 'passive';
  if (kind === 'machine' && !hasRecipe) return 'idle';
  if (kind === 'drill' || kind === 'source') {
    if (!outs.length) return 'idle';
    return f > 0.9999 ? 'running' : 'blocked';
  }
  if (f <= 1e-7) return fPot > 1e-7 && fOut <= 1e-7 ? 'blocked' : 'stopped';
  if (f > 0.9999) return 'running';
  if (outs.some((l) => l.saturated && l.over) || fOut < fIn - 1e-6) return 'blocked';
  return 'starved';
}

/** Reverse postorder from the sources: every node before its successors, except across the links
    that close a loop. */
function sweepOrder(n: number, outL: number[][], to: Int32Array, inL: number[][]): number[] {
  const seen = new Uint8Array(n),
    post: number[] = [];
  const visit = (root: number) => {
    if (seen[root]) return;
    const stack: [number, number][] = [[root, 0]];
    seen[root] = 1;
    while (stack.length) {
      const top = stack[stack.length - 1];
      const outs = outL[top[0]];
      if (top[1] < outs.length) {
        const nxt = to[outs[top[1]++]];
        if (nxt >= 0 && !seen[nxt]) {
          seen[nxt] = 1;
          stack.push([nxt, 0]);
        }
      } else {
        post.push(top[0]);
        stack.pop();
      }
    }
  };
  for (let i = 0; i < n; i++) if (!inL[i].length) visit(i);
  for (let i = 0; i < n; i++) visit(i);
  return post.reverse();
}
