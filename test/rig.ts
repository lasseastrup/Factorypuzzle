/* The game, played without a screen. Game, Director, Hands, Desk, Story and the camera are the real ones; only the
   drawing, the glass and the sound are stand-ins. What is done here is done with a pointer and keys, by way of the
   same events a browser would send, because a page that can be solved is not yet a page that can be played. */

import * as THREE from 'three';
import { Engine } from '../src/render/engine.ts';

export const SIZE = { w: 1280, h: 800 };
class Target {
  on: Record<string, ((e: any) => void)[]> = {};
  addEventListener(k: string, f: (e: any) => void) {
    (this.on[k] ||= []).push(f);
  }
  removeEventListener() {}
  fire(k: string, e: any = {}) {
    e.preventDefault ||= () => {};
    e.target ||= canvas;
    for (const f of this.on[k] || []) f(e);
  }
}
export const win = new Target(),
  disk = new Map<string, string>(),
  log: string[] = [];
export const canvas: any = Object.assign(new Target(), {
  style: {},
  setPointerCapture() {},
  matches: () => false,
  closest: () => null,
});
const doc: any = new Target(),
  world: any = globalThis;
const element = (): any => ({
  style: { setProperty() {} },
  classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  dataset: {},
  append() {},
  remove() {},
  setAttribute() {},
  addEventListener() {},
  replaceChildren() {},
  querySelectorAll: () => [],
  querySelector: () => element(),
  focus() {},
  select() {},
  getContext: () => null,
  firstElementChild: null,
  lastChild: {},
  offsetWidth: 0,
  offsetHeight: 0,
});
Object.assign(doc, {
  hidden: false,
  activeElement: null,
  documentElement: element(),
  elementFromPoint: () => canvas,
  createElement: element,
  createElementNS: element,
  createTextNode: element,
});
Object.assign(world, {
  window: world,
  innerWidth: SIZE.w,
  innerHeight: SIZE.h,
  devicePixelRatio: 1,
  addEventListener: win.addEventListener.bind(win),
  matchMedia: () => ({ matches: false }),
  localStorage: {
    getItem: (k: string) => disk.get(k) ?? null,
    setItem: (k: string, v: string) => {
      disk.set(k, v);
    },
    removeItem: (k: string) => {
      disk.delete(k);
    },
  },
  history: {
    replaceState() {
      world.location.hash = '';
    },
  },
  location: { hash: '', pathname: '/', search: '', href: 'http://x/', reload() {} },
});
Object.defineProperty(world, 'document', { value: doc, configurable: true });
Object.defineProperty(world, 'navigator', {
  value: { vibrate() {}, clipboard: { writeText: async () => {} } },
  configurable: true,
});

const { Game, ATELIER } = await import('../src/game/game.ts'),
  { Store } = await import('../src/game/save.ts'),
  { World } = await import('../src/render/world.ts'),
  { WORLD_DEFS } = await import('../src/render/worlds.ts'),
  { PlotView, Shop, heatOf } = await import('../src/render/factory.ts'),
  { Silence } = await import('../src/audio/sound.ts');
const { LEVELS } = await import('../src/data/levels.ts'),
  { boxPorts } = await import('../src/model/types.ts'),
  { nearest } = await import('../src/model/path.ts');
export { Store, LEVELS, ATELIER, PlotView, heatOf };
const ORDER = ['meadow', 'highlands', 'sea', 'snow', 'void'];

/** a landscape with nothing in it but its pages */
function ground(engine: any, id: string, sizes: { w: number; h: number }[]) {
  const w: any = Object.create((World as any).prototype),
    def = (WORLD_DEFS as any)[id];
  Object.assign(w, {
    engine,
    id,
    def,
    q: engine.q,
    sizes,
    scene: new THREE.Scene(),
    shop: new (Shop as any)(),
    fx: { add() {}, clear() {}, step() {}, mesh: null },
    look: {},
    t: 0,
    slots: [],
    lu: { uPageUp: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) } },
    life: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, -100, 9)),
    lifeAll: 0,
    on: new Float32Array(16),
    waves: [],
    ticks: [],
    lamps: [],
    motes: [],
    fox: null,
    focus: new THREE.Vector3(),
    eye: new THREE.Vector3(),
    glass: null,
    glassU: null,
    domeAt: new THREE.Matrix4(),
    dist: 60,
    clock: 0,
    owed: 0,
    turn: 0,
    shown: null,
    drawn: 0,
    prepare() {} /* there are no shaders here */,
  });
  def.spots.forEach(([x, z]: number[], i: number) =>
    w.slots.push({
      view: null,
      page: null,
      furniture: null,
      up: 0,
      goal: 0,
      x,
      z,
      w: sizes[i]?.w || 21,
      h: sizes[i]?.h || 13,
      print: null,
      plot: null,
      rings: [],
    }),
  );
  if (def.dome) {
    w.domeAt.makeTranslation(def.dome.x, def.dome.y, def.dome.z);
    w.glass = { position: new THREE.Vector3(def.dome.x, def.dome.y, def.dome.z) };
    w.glassU = { uDark: { value: id === 'meadow' ? 1 : 0 } };
  }
  w.apply = w.bare = w.dispose = () => {};
  w.open = (i: number, plot: any, print: any, raised = true) => {
    const s = w.slots[i];
    w.close(i);
    s.w = plot.w;
    s.h = plot.h;
    s.plot = plot;
    s.print = print;
    s.up = raised ? 1 : 0;
    s.goal = 1;
    s.view = new (PlotView as any)(w.shop, plot, w.matrix(i), w.clock);
    w.lift(i);
    return s.view;
  };
  return w;
}

/** the glass, which only remembers what it was told */
function glass() {
  const s: any = {
    won_: null,
    title_: false,
    sheet_: null,
    fan_: null,
    cards_: [],
    note_: null,
    touch: false,
    on: () => {},
    el: element(),
    tagEl: new Target(),
    page_: [],
  };
  const f: any = {
    won: (w: any) => {
      s.won_ = w;
    },
    title: (t: any) => {
      s.title_ = !!t;
    },
    sheet: (t: string) => {
      s.sheet_ = t;
      return element();
    },
    closeSheet: () => {
      s.sheet_ = null;
    },
    fan: (c: any[]) => {
      s.fan_ = c.length ? c : null;
    },
    closeFan: () => {
      s.fan_ = null;
    },
    page: (...a: any[]) => {
      s.page_ = a;
    },
    toast: (t: any) => {
      if (t) log.push(t);
    },
    say: (t: any) => {
      if (t) log.push('“' + t + '”');
    },
    note: (t: any) => {
      s.note_ = t;
    },
    cards: (l: any[]) => {
      s.cards_ = l;
    },
    insets: () => ({ top: 84, bottom: 134, side: 26 }),
    cardAt: () => ({ left: 600, top: 700, width: 60, height: 60 }),
  };
  return new Proxy(s, {
    get: (_t, k: string) =>
      k === 'wonOpen'
        ? !!s.won_
        : k === 'titleOpen'
          ? s.title_
          : k === 'sheetOpen'
            ? s.sheet_
            : k === 'fanOpen'
              ? !!s.fan_
              : k in f
                ? f[k]
                : k in s
                  ? s[k]
                  : () => element(),
    set: (_t, k: string, v) => {
      s[k] = v;
      return true;
    },
  });
}

export interface Start {
  done?: string[];
  keep?: boolean;
  w?: number;
  h?: number;
}
export function game(o: Start = {}): any {
  if (!o.keep) disk.clear();
  win.on = {};
  doc.on = {};
  canvas.on = {};
  log.length = 0;
  world.innerWidth = o.w || SIZE.w;
  world.innerHeight = o.h || SIZE.h;
  const store: any = new (Store as any)(),
    engine: any = {
      q: { name: 'low', shadow: 512, grass: 0, scale: 1, portal: 0.5, msaa: false },
      time: 0,
      size() {},
      gl: null,
      past: { scene: null, time: 0, view: new THREE.Matrix4() },
      carry: Engine.prototype.carry,
    };
  for (const id of o.done || [])
    store.data.done[id] = { at: 0, jewels: [true, true, true], best: { machines: 1, belt: 1, ore: 1 }, edits: 0, undos: 0 };
  if (o.done?.length) store.data.flags.begun = 1;
  const g: any = new (Game as any)({ engine, ui: glass(), icons: {}, store, sound: new (Silence as any)(), canvas }),
    real = g.build.bind(g);
  void real;
  g.build = (id: string) => {
    const L = g.levelsOf(id),
      sizes = L.map((l: any) => ({ w: l.w, h: l.h }));
    if (id === 'void') sizes.push({ w: ATELIER.w, h: ATELIER.h });
    if (id === 'meadow') sizes.push({ w: 26, h: 17 });
    const w = ground(engine, id, sizes);
    w.clock = g.clock;
    L.forEach((l: any, i: number) => {
      if (g.open(l)) g.lay(w, i, l, true);
    });
    if (id === 'void' && g.ended) g.lay(w, 1, ATELIER, true);
    if (id === 'meadow' && g.extra) g.lay(w, 6, g.extra.level, true);
    if (g.finishedWorld(id)) w.lifeAll = 1;
    return w;
  };
  g.stage.resize(world.innerWidth, world.innerHeight);
  return g;
}
/** everything a frame works out before it is painted */
const look = (g: any) => {
  const w = g.stage.main,
    s = w.slots[g.slot];
  if (g.slot < 0 || !s.view) return;
  s.view.draw = () => {};
  try {
    g.drawSlot(w, g.slot, s, 20);
  } finally {
    delete s.view.draw;
  }
};
/** some time passes, and scenes get on with things */
export async function wait(g: any, secs: number, hz = 30) {
  for (let i = 0; i < Math.round(secs * hz); i++) {
    g.tick(1 / hz);
    look(g);
    for (let k = 0; k < 4; k++) await null;
  }
}
export async function until(g: any, f: () => boolean, most = 60) {
  for (let t = 0; t < most && !f(); t += 0.5) await wait(g, 0.5);
  return f();
}
export const before = (id: string) =>
  LEVELS.slice(
    0,
    LEVELS.findIndex((l) => l.id === id),
  ).map((l) => l.id);
/** sit down at a page */
export async function sit(id: string, o: Start = {}) {
  const l = LEVELS.find((q) => q.id === id)!,
    g = game({ done: before(id), ...o });
  g.worldId = ORDER[l.world];
  g.stage.enter(g.worldId);
  g.take(g.levelsOf(g.worldId).indexOf(l), false);
  g.frame(0.01);
  g.stage.cut({ ...g.stage.to });
  await wait(g, 0.3);
  return g;
}

type XY = [number, number];
/** A hand. Places are given in metres on the page in front of it. */
export class Hand {
  g: any;
  touch: boolean;
  private id = 1;
  constructor(g: any, touch = false) {
    this.g = g;
    this.touch = touch;
  }
  px(x: number, z: number): XY {
    const s = this.g.toScreen(x, 0.3, z);
    return [s.x, s.y];
  }
  private ev([x, y]: XY, o = {}) {
    return {
      pointerId: this.id,
      pointerType: this.touch ? 'touch' : 'mouse',
      button: 0,
      clientX: x,
      clientY: y,
      target: canvas,
      ...o,
    };
  }
  move(p: XY) {
    win.fire('pointermove', this.ev(p));
  }
  down(p: XY, o = {}) {
    if (this.touch) this.id++;
    canvas.fire('pointerdown', this.ev(p, o));
  }
  up(p: XY, o = {}) {
    win.fire('pointerup', this.ev(p, o));
  }
  click(p: XY) {
    if (!this.touch) this.move(p);
    this.down(p);
    this.up(p);
  }
  wheel(d: number, [x, y]: XY = [640, 400]) {
    canvas.fire('wheel', { deltaY: d, deltaMode: 0, clientX: x, clientY: y });
  }
  /** two fingers on a trackpad, as Safari tells it: how far apart they are, against how they began */
  pinch(scales: number[], [x, y]: XY = [640, 400]) {
    const say = (k: string, scale: number) => doc.fire(k, { scale, clientX: x, clientY: y, target: canvas });
    say('gesturestart', 1);
    for (const s of scales) say('gesturechange', s);
  }
  key(k: string, o = {}) {
    win.fire('keydown', { key: k, target: canvas, ...o });
    win.fire('keyup', { key: k, target: canvas });
  }
  /** press, follow a line across the page, let go */
  async drag(way: number[], last = true) {
    const P: number[][] = [[way[0], way[1]]];
    for (let i = 0; i + 3 < way.length; i += 2) {
      const n = Math.max(1, Math.ceil(Math.hypot(way[i + 2] - way[i], way[i + 3] - way[i + 1]) / 0.45));
      for (let k = 1; k <= n; k++)
        P.push([way[i] + ((way[i + 2] - way[i]) * k) / n, way[i + 1] + ((way[i + 3] - way[i + 1]) * k) / n]);
    }
    if (!this.touch) {
      this.move(this.px(P[0][0], P[0][1]));
      await wait(this.g, 0.07);
    }
    this.down(this.px(P[0][0], P[0][1]));
    for (const [x, z] of P.slice(1)) {
      this.move(this.px(x, z));
      await wait(this.g, 1 / 30);
    }
    if (last) {
      const q = P[P.length - 1];
      this.up(this.px(q[0], q[1]));
      await wait(this.g, 0.07);
    }
  }
  /** take a card from the tray to a place on the page: with a mouse it is clicked and carried, with a finger it is pulled out */
  async put(pick: (c: any) => boolean, x: number, z: number, rot = 0): Promise<any> {
    const g = this.g,
      c = g.ui.cards_.find(pick);
    if (!c) throw new Error('it is not in the tray');
    const was = new Set(g.desk.plot.ents.map((e: any) => e.id));
    if (this.touch) {
      const [a, b] = this.px(x, z);
      this.id++;
      g.ask('card', c, this.ev([640, 760]));
      for (let i = 1; i <= 6; i++) {
        this.move([640 + ((a - 640) * i) / 6, 760 + ((b + 54 - 760) * i) / 6]);
        await wait(g, 1 / 30);
        while (i === 5 && g.rot % 4 !== rot) this.key('r');
      }
      this.up([a, b + 54]);
    } else {
      g.ask('card', c, this.ev([640, 760]));
      this.up([640, 760]);
      this.move(this.px(x, z));
      await wait(g, 0.05);
      /* it stays turned the way the last one was */
      while (g.rot % 4 !== rot) this.key('r');
      await wait(g, 0.05);
      this.click(this.px(x, z));
    }
    await wait(g, 0.1);
    const e = g.desk.plot.ents.find((q: any) => !was.has(q.id) && q.type !== 'junction');
    if (!e) throw new Error(`it would not go at ${x},${z}: ${log.at(-1)}`);
    return e;
  }

  /** carry out a reference answer, the way a person would */
  async perform(steps: any[]) {
    const g = this.g,
      names = new Map<string, string>(),
      designs = new Map<string, string>();
    const place = (h: any, way: 'in' | 'out'): number[] => {
      const d = g.desk;
      if (Array.isArray(h)) {
        /* wherever that is on the belt that was really laid */
        let best: any = null;
        for (const l of d.plot.links) {
          const q = nearest(l.path, h[0], h[1]);
          if (!best || q.d < best.d) best = { d: q.d, p: l.path };
        }
        if (!best || best.d < 0.01 || best.d > 2.5) return h;
        let at = h,
          m = Infinity;
        for (let i = 0; i < best.p.n; i++) {
          const k = Math.hypot(best.p.x[i] - h[0], best.p.z[i] - h[1]);
          if (k < m) {
            m = k;
            at = [best.p.x[i], best.p.z[i]];
          }
        }
        return at;
      }
      const [name, port] = String(h).split('.'),
        e = d.ent(names.get(name) || name);
      if (!e) throw new Error('there is no ' + h);
      const u = port != null && boxPorts(e, d.plot).find((q: any) => q.way === way && q.index === +port);
      return u ? [e.x + (u.x - e.x) * 0.85, e.z + (u.z - e.z) * 0.85] : [e.x, e.z];
    };
    for (const s of steps)
      switch (s[0]) {
        case 'put':
          names.set(
            s[2],
            (await this.put((c) => c.type === s[1] && (!c.recipe || c.recipe === s[6]) && !c.design, s[3], s[4], s[5] || 0)).id,
          );
          break;
        case 'belt': {
          const n = g.desk.plot.links.length;
          if (g.tier !== (s[3] || 1)) g.ask('tier', s[3] || 1);
          const a = place(s[1], 'out'),
            b = place(s[2], 'in');
          await this.drag(s[4] ? [...a, ...s[4].slice(2, -2), ...b] : [...a, ...b]);
          if (g.desk.plot.links.length <= n) throw new Error(`no belt from ${s[1]} to ${s[2]}: ${log.at(-1)}`);
          break;
        }
        case 'box': {
          const e = await this.put((c) => c.type === 'box' && !c.design && !c.fold && !c.self, s[3], s[4], s[5] || 0);
          names.set(s[2], e.id);
          designs.set(s[1], e.design);
          const p = this.px(e.x, e.z);
          this.click(p);
          await wait(g, 0.1);
          this.click(p);
          await wait(g, 1.6);
          if (!g.desk.path.length) throw new Error('it does not open');
          await this.perform(s[6]);
          this.key('Escape');
          await wait(g, 1.3);
          if (g.desk.path.length) throw new Error('it does not close');
          break;
        }
        case 'copy':
          names.set(s[2], (await this.put((c) => c.design === designs.get(s[1]), s[3], s[4], s[5] || 0)).id);
          break;
        case 'fold':
          names.set(s[2], (await this.put((c) => !!c.fold, 17, 6.5)).id);
          break;
        case 'self':
          names.set(s[1], (await this.put((c) => !!c.self, 17, 6.5)).id);
          break;
      }
  }
}
