/* One page, being worked on. What is on it, what was on it before, how deep inside a box we are, and
   what is allowed. No drawing and no DOM, so the whole of play can be tested in node. */

import type { Card, Level } from '../data/levels.ts';
import { levelById } from '../data/levels.ts';
import { MACHINES, type ItemId, type MachineType, type Recipe } from '../sim/defs.ts';
import { solvePlot } from '../sim/flatten.ts';
import {
  connect,
  follow,
  fork,
  instance,
  move,
  place,
  plotAt,
  putAt,
  refuse,
  remove,
  rename,
  setRecipe,
  setTier,
  type Attempt,
  type Handle,
  type PlaceArgs,
  type Rules,
} from '../model/edit.ts';
import { foldLevel, openBox, openLevel, score, solved, verdict } from '../model/level.ts';
import { pack, unpack } from '../model/pack.ts';
import { entById, footprint, linkById, type Ent, type Plot } from '../model/types.ts';

export interface TrayCard extends Card {
  key: string;
  name: string;
  note?: string;
  left?: number | null;
  design?: string;
  def?: Plot | null;
  count?: number;
  /** what it makes of what, on this page */
  does?: Recipe[];
  blurb?: string;
  /** how a folded page shares out what goes into it */
  share?: string[];
  /** never put down by this player yet */
  unmet?: boolean;
}
interface Snap {
  root: Plot;
  path: string[];
  designs: Record<string, Plot>;
}

export class Desk {
  level: Level;
  root: Plot;
  path: string[] = [];
  designs: Record<string, Plot> = {};
  past: Snap[] = [];
  future: Snap[] = [];
  /** something being considered but not done */
  trial: Attempt | null = null;
  private shown: Plot;
  /** where finished levels are kept, so they can be folded up and carried */
  finished: (id: string) => Plot | null;
  onChange: (why: string) => void = () => {};
  edits = 0;
  undos = 0;

  constructor(level: Level, saved: Plot | null = null, finished: (id: string) => Plot | null = () => null) {
    this.level = level;
    this.finished = finished;
    this.root = saved || openLevel(level);
    solvePlot(this.root);
    this.shown = this.root;
    this.gather(this.root);
  }
  private gather(p: Plot) {
    for (const e of p.ents)
      if (e.type === 'box' && e.def && !e.self) {
        if (e.design && !this.designs[e.design]) this.designs[e.design] = e.def;
        if (!e.def.golden) this.gather(e.def);
      }
  }

  /** the plot under the cursor: the page, or the inside of whichever box is open */
  get plot(): Plot {
    return plotAt(this.root, this.path) || this.root;
  }
  /** what should be on screen: the plan if there is one, otherwise the fact */
  get view(): Plot {
    return this.shown;
  }
  get rules(): Rules {
    return { maxForks: this.path.length ? undefined : this.level.maxForks, maxOut: this.level.maxOut, tiers: this.level.tiers };
  }
  ent(id: string) {
    return entById(this.plot, id);
  }
  link(id: string) {
    return linkById(this.plot, id);
  }

  /* ------------------------------------------------------------------------ considering */

  consider(f: (p: Plot) => Attempt): Attempt {
    const a = this.within(f(this.plot));
    this.trial = a;
    if (a.ok) {
      this.shown = this.path.length ? putAt(this.root, this.path, a.plot) : a.plot;
      solvePlot(this.shown);
    } else this.shown = this.root;
    return a;
  }
  forget() {
    const was = this.trial?.ok;
    this.trial = null;
    this.shown = this.root;
    /* boxes are shared with whatever was being tried */
    if (was) solvePlot(this.root);
  }
  /** rules a level adds to those of the workshop */
  private within(a: Attempt): Attempt {
    const s = this.level.stock;
    if (!a.ok || !s) return a;
    const next = this.path.length ? putAt(this.root, this.path, a.plot) : a.plot;
    for (const t in s)
      if (this.used(next, t as MachineType) > s[t as MachineType]!) {
        a.ok = false;
        a.why = `There are ${['no', 'one', 'two', 'three', 'four'][s[t as MachineType]!]} ${MACHINES[t as MachineType].name.toLowerCase()}s. That is all there are.`;
      }
    return a;
  }
  /** how many of a machine there are; what is in a box counts once however often the box is used */
  used(root: Plot, type: MachineType): number {
    const seen = new Set<string>();
    let n = 0;
    const visit = (p: Plot) => {
      for (const e of p.ents) {
        if (e.type === type) n++;
        if (e.type === 'box' && e.def && !e.self) {
          if (e.design) {
            if (seen.has(e.design)) continue;
            seen.add(e.design);
          }
          visit(e.def);
        }
      }
    };
    visit(root);
    return n;
  }

  /* ------------------------------------------------------------------------ doing */

  private snap(): Snap {
    return { root: this.root, path: [...this.path], designs: { ...this.designs } };
  }
  commit(a: Attempt | null = this.trial, why = 'edit'): boolean {
    this.trial = null;
    if (!a || !a.ok) {
      this.shown = this.root;
      return false;
    }
    this.past.push(this.snap());
    if (this.past.length > 200) this.past.shift();
    this.future = [];
    this.edits++;
    a.carry.forEach((f) => f());
    this.adopt(this.path.length ? putAt(this.root, this.path, a.plot) : a.plot);
    if (this.path.length) {
      const b = this.boxAt(this.path);
      if (b?.design && b.def) {
        this.designs[b.design] = b.def;
        /* and any design that has one of these in it */
        for (const k in this.designs) if (k !== b.design) this.designs[k] = follow(this.designs[k], b.design, b.def);
      }
    }
    this.onChange(why);
    return true;
  }
  private adopt(root: Plot) {
    this.root = root;
    solvePlot(root);
    this.shown = root;
    while (this.path.length && !plotAt(root, this.path)) this.path.pop();
  }
  do(f: (p: Plot) => Attempt, why = 'edit'): Attempt {
    if (this.sealed) return this.not('Folded pages are only for looking at.');
    const a = this.within(f(this.plot));
    if (a.ok) this.commit(a, why);
    else this.forget();
    return a;
  }
  private not(why: string): Attempt {
    this.forget();
    return refuse(this.plot, why);
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  undo() {
    const s = this.past.pop();
    if (!s) return false;
    this.future.push(this.snap());
    this.undos++;
    this.back(s);
    this.onChange('undo');
    return true;
  }
  redo() {
    const s = this.future.pop();
    if (!s) return false;
    this.past.push(this.snap());
    this.back(s);
    this.onChange('redo');
    return true;
  }
  private back(s: Snap) {
    this.trial = null;
    this.path = s.path;
    this.designs = s.designs;
    this.adopt(s.root);
  }
  clear() {
    const p = openLevel(this.level);
    this.past.push(this.snap());
    this.future = [];
    this.path = [];
    this.trial = null;
    this.adopt(p);
    this.onChange('clear');
  }

  /** lay a whole plot down at once */
  fill(p: Plot) {
    const q = unpack(pack(p));
    if (!q) return false;
    this.past.push(this.snap());
    this.future = [];
    this.path = [];
    this.trial = null;
    this.edits++;
    this.adopt(q);
    this.gather(q);
    this.onChange('fill');
    return true;
  }

  /** `hand`: how broad whatever drew it is, against a mouse */
  connect(a: Handle, b: Handle, tier: number, stroke?: number[], hand = 1) {
    return connect(this.plot, a, b, { tier, stroke, rules: this.rules, hand });
  }
  place(q: PlaceArgs) {
    return place(this.plot, q);
  }
  move(id: string, x: number, z: number, rot?: number) {
    return move(this.plot, id, x, z, rot);
  }
  remove(id: string) {
    const t = this.ent(id)?.type;
    if ((t === 'termIn' || t === 'termOut') && this.plot.ents.filter((e) => e.type === t).length < 2)
      return this.not('A box needs a way in and a way out.');
    return this.do((p) => remove(p, id), 'remove');
  }
  tier(id: string, t: number) {
    return this.do((p) => setTier(p, id, t), 'tier');
  }
  recipe(id: string, r: string) {
    return this.do((p) => setRecipe(p, id, r), 'recipe');
  }
  turn(id: string) {
    const e = this.ent(id);
    if (!e) return null;
    for (let i = 1; i < 4; i++) {
      const r = this.do((p) => move(p, id, e.x, e.z, (e.rot + i) % 4), 'turn');
      if (r.ok) return r;
      if (i === 3) return r;
    }
    return null;
  }

  /* ------------------------------------------------------------------------ boxes */

  boxAt(path: string[]): Ent | null {
    if (!path.length) return null;
    const p = plotAt(this.root, path.slice(0, -1));
    return (p && entById(p, path[path.length - 1])) || null;
  }
  enter(id: string): boolean {
    const e = this.ent(id);
    if (!e || e.type !== 'box' || (!e.def && !e.self)) return false;
    this.trial = null;
    this.shown = this.root;
    this.path.push(id);
    this.onChange('enter');
    return true;
  }
  leave(): boolean {
    if (!this.path.length) return false;
    this.trial = null;
    this.shown = this.root;
    this.path.pop();
    this.onChange('leave');
    return true;
  }
  /** a finished page, folded, is for looking at */
  get sealed(): boolean {
    return this.path.some((_, i) => {
      const b = this.boxAt(this.path.slice(0, i + 1));
      return !!b && (!!b.self || !!b.def?.golden);
    });
  }
  freshName(): string {
    for (let i = 1; ; i++) {
      const n = 'Box ' + i;
      if (!this.designs[n]) return n;
    }
  }
  renameDesign(id: string, name: string) {
    const e = this.ent(id);
    name = name.trim().slice(0, 24);
    if (!e || !name || !e.design || e.design === name) return;
    const plain = name;
    for (let i = 2; this.designs[name]; i++) name = `${plain} ${i}`;
    const old = e.design;
    this.past.push(this.snap());
    this.future = [];
    const visit = (p: Plot): Plot => {
      const q = fork(p);
      for (const x of q.ents)
        if (x.type === 'box' && x.def && !x.self) {
          if (x.design === old) {
            x.design = name;
            x.name = name;
          }
          x.def = visit(x.def);
        }
      return q;
    };
    this.designs[name] = this.designs[old];
    delete this.designs[old];
    /* some of the others may have one of these in them */
    for (const k in this.designs) this.designs[k] = visit(this.designs[k]);
    this.adopt(visit(this.root));
    this.onChange('rename');
  }
  /** stop following the others */
  separate(id: string) {
    const n = this.freshName();
    return this.do((p) => {
      const a = rename(p, id, n),
        e = a.ent;
      if (!e) return a;
      e.design = n;
      if (e.def) {
        const q = (e.def = instance(e.def, e.def));
        a.carry.push(() => {
          this.designs[n] = q;
        });
      }
      return a;
    }, 'separate');
  }

  /* ------------------------------------------------------------------------ the tray */

  cards(): TrayCard[] {
    const out: TrayCard[] = [],
      p = this.root;
    for (const c of this.level.tray) {
      if (c.fold) {
        const L = levelById(c.fold);
        const there = p.ents.some((e) => e.type === 'box' && !e.self && e.name === L.title);
        const def = this.folded(c.fold);
        out.push({
          ...c,
          key: 'fold:' + c.fold,
          name: L.title,
          left: there ? 0 : 1,
          def,
          share: shares(def),
          blurb: 'A finished page, folded.',
        });
        continue;
      }
      if (c.self) {
        out.push({
          ...c,
          key: 'self',
          name: 'This page',
          left: p.ents.some((e) => e.type === 'box' && e.self) ? 0 : 1,
          share: shares(p),
          blurb: 'There is one law.',
        });
        continue;
      }
      const m = MACHINES[c.type],
        s = this.level.stock?.[c.type];
      let left: number | null = s != null ? s - this.used(p, c.type) : null;
      if (c.type === 'drill') left = this.path.length ? 0 : p.nodes.length - p.ents.filter((e) => e.type === 'drill').length;
      const r = c.recipe ? m.recipes.find((q) => q.id === c.recipe) : null;
      out.push({
        ...c,
        key: c.type + (c.recipe ? ':' + c.recipe : ''),
        name: m.name,
        left,
        note: r ? r.label : undefined,
        does: this.does(c),
        blurb: m.blurb,
      });
    }
    /* not the boxes we are in, nor any that has one of those in it: nothing may end up inside itself by way of something else */
    const open = this.path.map((_, i) => this.boxAt(this.path.slice(0, i + 1))?.design),
      holds = (q: Plot): boolean => q.ents.some((e) => !!e.def && (open.includes(e.design) || holds(e.def)));
    if (this.level.boxes)
      for (const n of Object.keys(this.designs)) {
        if (this.path.length && (open.includes(n) || holds(this.designs[n]))) continue;
        out.push({
          type: 'box',
          key: 'design:' + n,
          name: n,
          design: n,
          def: this.designs[n],
          count: p.ents.filter((e) => e.design === n).length,
          blurb: 'Change one, and they all change.',
        });
      }
    return out;
  }
  private can: Set<string> | null = null;
  /** everything that could ever be on a belt here */
  private get reach(): Set<string> {
    if (this.can) return this.can;
    const s = new Set<string>(this.root.nodes.map((n) => n.item as string));
    for (const e of this.root.ents) if (e.type === 'source' && e.item) s.add(e.item);
    for (let n = -1; n !== s.size;) {
      n = s.size;
      for (const c of this.level.tray)
        for (const r of MACHINES[c.type].recipes)
          if ((!c.recipe || c.recipe === r.id) && Object.keys(r.in).every((i) => s.has(i)))
            Object.keys(r.out).forEach((i) => s.add(i));
    }
    return (this.can = s);
  }
  private does(c: Card): Recipe[] {
    const all = MACHINES[c.type].recipes.filter((r) => !c.recipe || c.recipe === r.id),
      here = all.filter((r) => Object.keys(r.in).every((i) => this.reach.has(i as ItemId)));
    return here.length ? here : all;
  }
  private folds = new Map<string, Plot>();
  /** A finished page, folded up: the player's own, if it will do. An answer that leans on a full belt may share out
      differently when less comes in, and then this page could not be finished with it, so it is tried first. */
  folded(id: string): Plot {
    const was = this.folds.get(id);
    if (was) return was;
    let f = foldLevel(solved(id).plot);
    const own = this.finished(id);
    if (own) {
      solvePlot(own);
      if (verdict(own).ok) {
        const mine = foldLevel(own),
          t = instance(solved(this.level.id).plot),
          b = t.ents.find((e) => !!e.def?.golden);
        if (b) {
          b.def = mine;
          solvePlot(t);
        }
        if (!b || verdict(t).ok) f = mine;
      }
    }
    this.folds.set(id, f);
    return f;
  }
  /** what placing a card would mean */
  args(c: TrayCard, x: number, z: number, rot = 0): PlaceArgs {
    const q: PlaceArgs = { type: c.type, x, z, rot, recipe: c.recipe ?? null };
    if (c.type === 'box') {
      if (c.self) {
        q.self = true;
        q.name = 'This page';
      } else if (c.fold) {
        q.def = instance(this.folded(c.fold));
        q.name = c.name;
      } else if (c.design) {
        q.def = instance(this.designs[c.design]);
        q.design = c.design;
        q.name = c.design;
      } else {
        const n = this.freshName();
        q.def = openBox(n);
        q.design = n;
        q.name = n;
      }
    }
    return q;
  }
  /** after a new box has been put down, its design is one that can be used again */
  learn(e?: Ent) {
    if (e?.type === 'box' && e.design && e.def && !this.designs[e.design]) this.designs[e.design] = e.def;
  }

  /** where a machine's middle would be if one of its near edges stood here */
  fits(type: MachineType, rot: number) {
    const f = footprint({ type, rot });
    return { w: f.w / 2, h: f.h / 2 };
  }
  /** cards that would do something with what this belt is carrying */
  wanted(from: Handle): TrayCard[] {
    const p = this.plot;
    const items = (() => {
      if (from.k === 'ent') {
        const e = entById(p, from.id);
        if (!e) return null;
        if (e.type === 'drill' || e.type === 'source') return e.item ? [e.item] : null;
        const m =
          MACHINES[e.type].recipes.find((r) => r.id === e.recipe) ||
          (MACHINES[e.type].recipes.length === 1 ? MACHINES[e.type].recipes[0] : null);
        if (m) return Object.keys(m.out);
        const f = p.links.find((l) => l.from === e.id && l.item);
        return f ? [f.item as string] : null;
      }
      if (from.k === 'link') {
        const l = linkById(p, from.id);
        return l?.item ? [l.item] : null;
      }
      return null;
    })();
    return this.cards().filter(
      (c) =>
        (c.left == null || c.left > 0) &&
        (c.type === 'box'
          ? !c.fold && !c.self
          : MACHINES[c.type].kind === 'machine' &&
            (!items ||
              MACHINES[c.type].recipes.some((r) => (!c.recipe || c.recipe === r.id) && items.some((i) => (r.in as any)[i])))),
    );
  }

  /* ------------------------------------------------------------------------ how it is going */

  verdict() {
    return verdict(this.root);
  }
  score() {
    return score(this.root);
  }
  save() {
    return pack(this.root);
  }
  static load(level: Level, o: any): Plot | null {
    const p = unpack(o);
    if (!p) return null;
    const q = openLevel(level);
    /* the page itself comes from the game, never from the file */
    if (
      p.w !== q.w ||
      p.h !== q.h ||
      q.ents.some((e) => {
        const f = entById(p, e.id);
        return !f || f.type !== e.type || f.x !== e.x || f.z !== e.z;
      })
    )
      return null;
    p.nodes = q.nodes;
    p.rocks = q.rocks;
    p.slot = q.slot;
    p.golden = q.golden;
    p.name = q.name;
    for (const e of q.ents) {
      const f = entById(p, e.id)!;
      Object.assign(f, {
        fixed: true,
        item: e.item,
        rate: e.rate,
        inMax: e.inMax,
        index: e.index,
        wall: e.wall,
        free: e.free,
        name: e.name,
      });
    }
    return p;
  }
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** the parts a page deals its goods out in, one for each way out: 2/3 and 1/3, or something that will not come out even */
export function shares(p: Plot): string[] {
  const b = p.ents.filter((e) => e.type === 'bell').sort((x, y) => (x.index || 0) - (y.index || 0)),
    all = b.reduce((a, e) => a + (e.rate || 0), 0);
  if (b.length < 2 || !all) return [];
  if (b.some((e) => e.free)) return b.map((e) => ((e.rate || 0) / all).toFixed(3) + '\u2026');
  const n = b.reduce((a, e) => gcd(a, Math.round(e.rate || 0)), 0);
  return b.map((e) => `${Math.round(e.rate! / n)}/${Math.round(all / n)}`);
}
