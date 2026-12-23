/* The factory, physically.

   Every item is somewhere. Machines hold stock, belts hold queues, forks hand items across, bells count
   what lands. Nothing here reads the solver: the solver says what the rates should settle to, this is
   what actually happens, and test/physics.test.ts requires the two to agree. (The prototype drove item
   motion from solved rates, and each place where the two could drift apart became a bug — v0.9 §5.6.)

   Times inside a frame are exact. An item that reached the end of its belt 4 ms ago enters the next one
   4 ms along it. That is what keeps a steady line perfectly periodic at any frame rate, and periodicity
   is the entire musical premise.

   Rhythm: whenever a machine starts, it waits the fraction of a second needed for its first stroke to
   fall on the beat. After that nothing has to be quantised, because a balanced period is already a whole
   number of beats. A starved machine keeps stopping and starting, and is heard to. */

import { BELTS, MACHINES, TURN, recipeOf, type ItemId } from './defs.ts';
import type { FEnt, FLink, Flat, HEnt, HLink } from './flatten.ts';

/** closest two items can sit */
export const JAM = 0.42;
const STOCK = 3; // items a machine will hold of each ingredient
const BURST = 2; // how far a belt may run ahead of its rated capacity
const LOOK = 0.13; // how early a stroke is announced, so audio can be scheduled
export const FALL = 0.26; // least time from belt end to bell
const CRADLE = 4.2; // things a bell will keep waiting for the beat

export interface LinkRT {
  it: number[]; // how far along each thing is, the first in the queue first
  born: number[]; // and when each was made. A fork or a box hands this on, so that what is cooling goes on cooling
  tok: number;
  sent: number;
  backed: boolean;
  stamp: number;
  item: ItemId | null;
  since: number | null; /* since when the first in the queue has been standing at the end */
}
export interface EntRT {
  p: number; // progress, in minutes of running
  t: number; // time progress is valid at
  run: boolean;
  wait: 'start' | 'hungry' | 'blocked' | null;
  arr: Record<string, number[]>; // arrival times of held stock
  eaten: Record<string, number>;
  made: Record<string, number>;
  last: number; // time of last stroke
  next: number; // predicted time of next stroke
  told: number; // stroke already announced to audio
  duty: number; // smoothed share of time spent working
  owed: number[];
  hold: { t: number; born: number }[]; // self-box: what is inside
  marks: Mark[];
  lastLand: number;
  total: number; // bells
}
export interface Mark {
  t: number;
  extra: boolean;
  item: ItemId;
  n: number;
  at: number;
  born: number;
  link: HLink;
}

export type SimEvent =
  | { k: 'soon'; ent: HEnt; item: ItemId; t: number; deep: number }
  | { k: 'strike'; ent: HEnt; item: ItemId; t: number; link: HLink | null; deep: number }
  | { k: 'eat'; ent: HEnt; item: ItemId; t: number }
  | { k: 'drop'; ent: HEnt; item: ItemId; t: number; land: number; link: HLink; extra: boolean; n: number };

const linkRT = (l: HLink): LinkRT =>
  ((l as any).rt ||= { it: [], born: [], tok: BURST, sent: 0, backed: false, stamp: 0, item: null, since: null });
export const rtOfLink = linkRT;
/** What is on a belt, when the belt itself is changed: `to` says where each thing is now, or null if it is not on it any more. */
export function riding(rt: LinkRT, to: (s: number) => number | null): Pick<LinkRT, 'it' | 'born'> {
  const on = rt.it.map((s, i) => [to(s), rt.born[i]] as const).filter((q): q is readonly [number, number] => q[0] != null);
  return { it: on.map((q) => q[0]), born: on.map((q) => q[1]) };
}
export const rtOfEnt = (e: HEnt): EntRT =>
  ((e as any).rt ||= {
    p: 0,
    t: 0,
    run: false,
    wait: 'start',
    arr: {},
    eaten: {},
    made: {},
    last: -99,
    next: Infinity,
    told: -1,
    duty: 0,
    owed: [],
    hold: [],
    marks: [],
    lastLand: -99,
    total: 0,
  });

/** The beat a period belongs to. Whole and half seconds sit on the half-second; thirds on the third. */
export function gridOf(period: number): number {
  const fits = (g: number) => Math.abs(period / g - Math.round(period / g)) < 1e-6;
  if (fits(0.5)) return 0.5;
  if (fits(0.25)) return 0.25;
  if (fits(1 / 3)) return 1 / 3;
  if (fits(1 / 12)) return 1 / 12;
  return 0;
}
const ceilTo = (t: number, g: number) => (g ? Math.ceil(t / g - 1e-7) * g : t);

interface Node {
  e: FEnt;
  kind: string;
  ins: Lk[];
  outs: Lk[];
  need: { it: ItemId; r: number; l: Lk | null }[];
  make: { it: ItemId; r: number; l: Lk | null }[];
  rt: EntRT;
}
interface Lk {
  l: FLink;
  rt: LinkRT;
  v: number;
  len: number;
  cap: number;
  to: Node;
  from: Node;
}

export class Transport {
  t = 0;
  nodes: Node[] = [];
  lks: Lk[] = [];
  events: SimEvent[] = [];

  /** Adopt a (re)flattened graph. State lives on the player's own objects, so an edit elsewhere never
      disturbs a line that is still running. */
  load(flat: Flat) {
    const by = new Map<string, Node>();
    this.nodes = [];
    this.lks = [];
    for (const e of flat.ents) {
      if (e.deep > 1 || (e.deep === 1 && MACHINES[e.type].kind !== 'term')) continue;
      const kind = MACHINES[e.type].kind;
      const n: Node = { e, kind, ins: [], outs: [], need: [], make: [], rt: rtOfEnt(e.src) };
      if (e.deep) n.rt = null as any;
      if (e.deep) continue;
      by.set(e.id, n);
      this.nodes.push(n);
    }
    /* the self-containing box is one opaque node: things go in, and come out in proportion */
    const selfNode = new Map<string, Node>();
    for (const e of flat.ents) {
      if (e.deep !== 1) continue;
      const boxPath = e.path; // e.g. "b7/"
      let n = selfNode.get(boxPath);
      if (!n) {
        const box = findBox(flat, boxPath) || e.src;
        n = { e: { ...e, src: box } as FEnt, kind: 'self', ins: [], outs: [], need: [], make: [], rt: rtOfEnt(box) };
        selfNode.set(boxPath, n);
        this.nodes.push(n);
      }
      by.set(e.id, n);
    }
    for (const l of flat.links) {
      if (l.deep) continue;
      const a = by.get(l.from),
        b = by.get(l.to);
      if (!a || !b) continue;
      const tier = BELTS.find((x) => x.id === l.tier) || BELTS[0];
      const rt = linkRT(l.src);
      if (rt.item && l.item && rt.item !== l.item) {
        rt.it = [];
        rt.born = [];
      }
      if (l.item) rt.item = l.item;
      if (!rt.stamp) rt.stamp = this.t;
      const k: Lk = { l, rt, v: tier.speed, len: Math.max(0.5, l.length), cap: l.cap, to: b, from: a };
      this.lks.push(k);
      a.outs.push(k);
      b.ins.push(k);
    }
    for (const n of this.nodes) {
      n.outs.sort((x, y) => (x.l.src.fromPort || 0) - (y.l.src.fromPort || 0));
      if (n.kind !== 'machine') continue;
      const r = recipeOf(n.e.type, n.e.recipe);
      if (!r) continue;
      n.need = (Object.keys(r.in) as ItemId[]).map((it) => ({ it, r: r.in[it]!, l: n.ins.find((k) => k.l.item === it) || null }));
      n.make = (Object.keys(r.out) as ItemId[]).map((it) => ({
        it,
        r: r.out[it]!,
        l: n.outs.find((k) => k.l.item === it) || null,
      }));
    }
    /* downstream first, so room opens ahead before anything behind it moves */
    const order = new Map<Node, number>();
    let c = 0;
    const visit = (n: Node) => {
      if (order.has(n)) return;
      order.set(n, -1);
      for (const k of n.outs) visit(k.to);
      order.set(n, c++);
    };
    this.nodes.forEach(visit);
    this.lks.sort((x, y) => order.get(x.to)! - order.get(y.to)!);
    this.nodes.sort((x, y) => order.get(x)! - order.get(y)!);
  }

  step(dt: number) {
    let left = Math.min(dt, 0.5);
    while (left > 1e-9) {
      const h = Math.min(left, 1 / 30);
      this.sub(h);
      left -= h;
    }
  }

  private sub(dt: number) {
    const t1 = this.t + dt;
    for (const k of this.lks) this.moveBelt(k, dt, t1);
    for (const n of this.nodes) {
      if (n.kind === 'machine' || n.kind === 'drill' || n.kind === 'source') this.work(n, dt, t1);
      else if (n.kind === 'self') this.workSelf(n, t1);
    }
    this.t = t1;
    for (const k of this.lks) {
      const cap = Math.max(1, Math.floor(k.len / JAM)),
        n = k.rt.it.length;
      if (k.rt.backed) {
        if (n <= cap - 2) k.rt.backed = false;
      } else if (n >= cap) k.rt.backed = true;
    }
  }

  /* ---- belts ---- */

  private accepts(k: Lk): boolean {
    if (k.l.wrong && k.rt.it.length > 2) return false;
    const it = k.rt.it;
    return k.rt.tok >= 1 - 1e-6 && (!it.length || it[it.length - 1] >= JAM);
  }
  private put(k: Lk, at: number, born = at) {
    const it = k.rt.it;
    let pos = (k.rt.stamp - at) * k.v;
    if (it.length) pos = Math.min(pos, it[it.length - 1] - JAM);
    it.push(pos);
    k.rt.born.push(born);
    k.rt.tok -= 1;
    k.rt.sent++;
  }

  private moveBelt(k: Lk, dt: number, t1: number) {
    const rt = k.rt,
      it = rt.it;
    rt.tok = Math.min(BURST, rt.tok + (k.cap / 60) * dt);
    rt.stamp = t1;
    const adv = k.v * dt;
    for (let i = 0; i < it.length; i++) {
      let p = it[i] + adv;
      if (i > 0) p = Math.min(p, it[i - 1] - JAM);
      else if (p >= k.len) {
        const ta = Math.min(t1, t1 - (p - k.len) / k.v);
        if (this.handOver(k, it[i] >= k.len - 1e-9 ? t1 : ta)) {
          it.shift();
          rt.born.shift();
          rt.since = null;
          i--;
          continue;
        }
        if (it[i] < k.len - 1e-9 || rt.since == null) rt.since = ta;
        p = k.len;
      }
      it[i] = Math.max(p, it[i]);
    }
  }

  /** An item is at the far end. Returns false if it has to stay there. */
  private handOver(k: Lk, now: number): boolean {
    const n = k.to,
      item = k.rt.item;
    if (!item || k.l.wrong) return false;
    switch (n.kind) {
      case 'junction':
      case 'term': {
        if (!n.outs.length) return false;
        /* whoever has waited longest goes first. Otherwise the same belt always would, and the rest would starve. */
        for (const o of n.ins)
          if (o !== k && !o.l.wrong && o.rt.it.length && o.rt.it[0] >= o.len - 1e-9 && (o.rt.since ?? 0) < (k.rt.since ?? this.t))
            return false;
        let top = 0;
        for (const o of n.outs) top = Math.max(top, o.rt.sent);
        let best: Lk | null = null;
        for (const o of n.outs) {
          /* catching up is allowed, but only a little: a branch that was shut for a minute does not get
             the next minute to itself */
          if (o.rt.sent < top - 2) o.rt.sent = top - 2;
          if (this.accepts(o) && (!best || o.rt.sent < best.rt.sent)) best = o;
        }
        if (!best) return false;
        best.rt.item = item;
        this.put(best, now, k.rt.born[0]);
        return true;
      }
      case 'machine': {
        const x = n.need.find((y) => y.it === item);
        if (!x) return false;
        const q = (n.rt.arr[item] ||= []);
        if (q.length >= STOCK) return false;
        q.push(now);
        this.events.push({ k: 'eat', ent: n.e.src, item, t: now });
        return true;
      }
      case 'self': {
        if (n.rt.hold.length >= 4) return false;
        n.rt.hold.push({ t: now, born: k.rt.born[0] });
        return true;
      }
      case 'bell': {
        this.land(n, k, item, now);
        return true;
      }
    }
    return false;
  }

  /* ---- bells ----
     A bell will not be struck faster than its quota. That one rule makes the dial honest: R/5 marks in a
     turn, never closer than T apart, can only be the regular polygon. Things that arrive early wait their
     turn in a cradle beside the bell; when the cradle is full, surplus lands between beats and does not
     count. An uneven line that runs dry slips a beat later, and is then that much better stocked. */
  private land(n: Node, k: Lk, item: ItemId, now: number) {
    const rt = n.rt,
      rate = n.e.rate || 30,
      T = 60 / rate;
    const free = !!n.e.src.free; // the last dial has no beat
    const g = free ? 0 : gridOf(T);
    let land = ceilTo(now + FALL, g),
      extra = false;
    if (!free) {
      const due = Math.max(land, rt.lastLand + T);
      if (due - now > FALL + Math.max(CRADLE * T, 2.5)) extra = true;
      else {
        land = Math.abs(due - (rt.lastLand + T)) < 0.02 ? rt.lastLand + T : due;
        rt.lastLand = land;
      }
    }
    rt.total++;
    const m: Mark = { t: land, extra, item, n: rt.total, at: now, born: k.rt.born[0], link: k.l.src };
    rt.marks.push(m);
    while (rt.marks.length && rt.marks[0].t < now - TURN * (free ? 24 : 2)) rt.marks.shift();
    this.events.push({ k: 'drop', ent: n.e.src, item, t: now, land, link: k.l.src, extra, n: rt.total });
  }

  /* ---- machines ----
     Progress is continuous; eating and striking are the instants at which it crosses a whole item. */
  private work(n: Node, dt: number, t1: number) {
    const rt = n.rt,
      src = n.kind !== 'machine';
    if (src) {
      const rate = n.e.rate || 0;
      if (!rate || !n.e.item) return;
      if (!n.make.length || n.make[0].r !== rate) n.make = [{ it: n.e.item, r: rate, l: n.outs[0] || null }];
      else n.make[0].l = n.outs[0] || null;
    }
    if (!n.make.length) return;
    let t = Math.max(rt.t, t1 - dt),
      busy = 0,
      guard = 0;
    while (guard++ < 24) {
      /* can it start? */
      if (!rt.run) {
        let from = t,
          ok = true;
        if (rt.wait === 'blocked') {
          for (const m of n.make) if (due(rt, m) && !(m.l && this.accepts(m.l))) ok = false;
        }
        for (const x of n.need)
          if (hungryFor(rt, x)) {
            const q = rt.arr[x.it];
            if (!q || !q.length) ok = false;
            else from = Math.max(from, q[0]);
          }
        if (!ok || from > t1) break;
        if (rt.wait !== 'blocked') {
          /* fall in with the beat */
          const m = n.make[0],
            T = 60 / m.r,
            g = gridOf(T);
          if (g) {
            const eta = from + (((rt.made[m.it] || 0) + 1) / m.r - rt.p) * 60;
            from += ceilTo(eta, g) - eta;
          }
        }
        rt.run = true;
        rt.wait = null;
        t = from;
        if (t > t1) {
          rt.t = t;
          break;
        }
      }
      if (t > t1 + 1e-9) break;
      /* eat whatever this instant calls for */
      let starving = false;
      for (const x of n.need) {
        if (!hungryFor(rt, x)) continue;
        const q = rt.arr[x.it];
        if (q && q.length && q[0] <= t + 1e-4) {
          q.shift();
          rt.eaten[x.it] = (rt.eaten[x.it] || 0) + 1;
        } else starving = true;
      }
      if (starving) {
        rt.run = false;
        rt.wait = 'hungry';
        continue;
      }
      /* strike whatever is finished */
      let stuck = false;
      for (const m of n.make) {
        if (!due(rt, m)) continue;
        if (m.l && this.accepts(m.l)) {
          m.l.rt.item = m.it;
          this.put(m.l, t);
          rt.made[m.it] = (rt.made[m.it] || 0) + 1;
          rt.last = t;
          this.events.push({ k: 'strike', ent: n.e.src, item: m.it, t, link: m.l.l.src, deep: n.e.depth });
        } else stuck = true;
      }
      if (stuck) {
        rt.run = false;
        rt.wait = 'blocked';
        break;
      }
      /* run to the next instant that matters */
      let to = Infinity;
      for (const x of n.need) to = Math.min(to, (rt.eaten[x.it] || 0) / x.r);
      for (const m of n.make) to = Math.min(to, ((rt.made[m.it] || 0) + 1) / m.r);
      const eta = t + (to - rt.p) * 60;
      if (eta > t1) {
        rt.p += (t1 - t) / 60;
        busy += t1 - t;
        t = t1;
        break;
      }
      busy += eta - t;
      rt.p = to;
      t = eta;
    }
    rt.t = Math.max(t, t1);
    rt.duty += (busy / dt - rt.duty) * Math.min(1, dt * 1.6);
    /* wrap, so progress keeps its precision however long the page is left open */
    if (rt.p > 60) {
      const k = 60;
      rt.p -= k;
      for (const x of n.need) rt.eaten[x.it] -= x.r * k;
      for (const m of n.make) rt.made[m.it] -= m.r * k;
    }
    const m = n.make[0];
    rt.next = rt.run ? rt.t + (((rt.made[m.it] || 0) + 1) / m.r - rt.p) * 60 : Infinity;
    if (rt.run)
      for (const q of n.make) {
        const eta = rt.t + (((rt.made[q.it] || 0) + 1) / q.r - rt.p) * 60;
        const key = 'told_' + q.it;
        if (eta - t1 < LOOK && Math.abs(((rt as any)[key] || -1) - eta) > 0.04 && q.l && q.l.rt.tok >= 0.5) {
          (rt as any)[key] = eta;
          this.events.push({ k: 'soon', ent: n.e.src, item: q.it, t: eta, deep: n.e.depth });
        }
      }
  }

  /** The box that is this plot. Each thing that enters leaves by whichever way out is owed most, which
      for a golden share spells out the Fibonacci word: A B A A B A B A … — it never repeats. */
  private workSelf(n: Node, t1: number) {
    const rt = n.rt;
    if (!n.outs.length) return;
    const flows = n.outs.map((k) => k.l.flow || 0);
    const sum = flows.reduce((a, b) => a + b, 0);
    if (sum <= 1e-6) return;
    while (rt.hold.length && t1 >= rt.hold[0].t + 0.5) {
      let best = -1,
        most = -Infinity;
      n.outs.forEach((_, i) => {
        const o = (rt.owed[i] || 0) + flows[i] / sum;
        if (o > most) {
          most = o;
          best = i;
        }
      });
      const k = n.outs[best];
      if (!this.accepts(k)) return;
      n.outs.forEach((_, i) => {
        rt.owed[i] = (rt.owed[i] || 0) + flows[i] / sum;
      });
      rt.owed[best] -= 1;
      const h = rt.hold.shift()!,
        at = Math.min(t1, h.t + 0.5);
      k.rt.item = k.l.item || k.rt.item;
      this.put(k, at, h.born);
      rt.last = at;
      this.events.push({ k: 'strike', ent: n.e.src, item: k.rt.item!, t: at, link: k.l.src, deep: 0 });
    }
  }
}

const hungryFor = (rt: EntRT, x: { it: ItemId; r: number }) => rt.p >= (rt.eaten[x.it] || 0) / x.r - 1e-9;
const due = (rt: EntRT, m: { it: ItemId; r: number }) => rt.p >= ((rt.made[m.it] || 0) + 1) / m.r - 1e-9;

function findBox(flat: Flat, path: string): HEnt | null {
  /* "a/b/c/" -> entity c inside plot at a/b/ */
  const id = path.slice(0, -1).split('/').pop();
  for (const e of flat.ents)
    if (!e.deep && e.path === path.slice(0, path.length - 1 - id!.length)) {
      return e.plot.ents.find((x) => x.id === id) || null;
    }
  return null;
}

/** Marks that currently count towards a bell's shape. */
export function litMarks(e: HEnt, t: number): number {
  const rt = (e as any).rt as EntRT | undefined;
  if (!rt) return 0;
  let n = 0;
  for (const m of rt.marks) if (!m.extra && m.t <= t + 1e-6 && m.t > t - TURN + 1e-3) n++;
  return n;
}
