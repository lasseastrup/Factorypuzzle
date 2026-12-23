/* The game: what is where, what happens each frame, and what happens when something is asked for.
   Scenes are in director.ts, hands in hands.ts, words in story.ts. */

import * as THREE from 'three';
import { LEVELS, WORLDS, levelById, type Level } from '../data/levels.ts';
import { BELTS, ITEMS, MACHINES, marksPerTurn, type ItemId } from '../sim/defs.ts';
import { openLevel, par, solved, verdict, type Score } from '../model/level.ts';
import { pack, unpack } from '../model/pack.ts';
import type { Attempt, Handle } from '../model/edit.ts';
import { connect, fork, place } from '../model/edit.ts';
import { solvePlot } from '../sim/flatten.ts';
import { pointAt, type Pt } from '../model/path.ts';
import { boxPorts, entById, footprint, type Ent, type Link, type Plot } from '../model/types.ts';
import { rtOfEnt, rtOfLink } from '../sim/transport.ts';
import type { Engine } from '../render/engine.ts';
import { beltShow } from '../render/belts.ts';
import { type DrawArgs, type Ghost, type PlotView } from '../render/factory.ts';
import type { Icons } from '../render/icons.ts';
import { clamp, smooth } from '../render/land.ts';
import { FX } from '../render/fx.ts';
import { type PagePrint } from '../render/page.ts';
import { CROSS, Stage, type Shot } from '../render/stage.ts';
import { GLASS_R, PAGE_Y, World, childOf, parentOf, type Slot } from '../render/world.ts';
import { ORDER } from '../render/worlds.ts';
import type { Sound } from '../audio/sound.ts';
import type { UI, TagInfo } from '../ui/ui.ts';
import { spread } from '../ui/spread.ts';
import type { Edges } from '../ui/aside.ts';
import { fmt } from '../ui/ui.ts';
import { Desk, shares, type TrayCard } from './desk.ts';
import { Director } from './director.ts';
import { Hands } from './hands.ts';
import type { Done, Store } from './save.ts';
import { Story } from './story.ts';
import { HINTS } from '../data/hints.ts';

export const START = [0, 6, 12, 18, 22, 23];
export const NUMERAL = ['I', 'II', 'III', 'IV', 'V'],
  ORDINAL = ['First', 'Second', 'Third', 'Fourth', 'Fifth'];
const PITCH = 0.98,
  WIDE = 0.74,
  TAU = Math.PI * 2,
  EYE = new THREE.PerspectiveCamera();
/** a page that is not one of the twenty-three */
export interface Extra {
  level: Level;
  kind: 'daily' | 'visit';
  day: string;
  brief?: string;
  hint?: string;
  plot?: Plot;
  of?: string; /* the page it is a copy of */
}

export class Game {
  engine: Engine;
  stage: Stage;
  ui: UI;
  icons: Icons;
  store: Store;
  sound: Sound;
  story: Story;
  director: Director;
  hands: Hands;
  canvas: HTMLCanvasElement;
  /** seconds since the machines were started. Every page in every world keeps the same time. */
  clock = 0;
  speed = 1;
  speedTo = 1;
  desk: Desk | null = null;
  slot = -1;
  home: Shot | null = null;
  extra: Extra | null = null;
  /** a scene is playing and the camera is spoken for */
  cine = false;
  select: string | null = null;
  hover: string | null = null;
  armed: TrayCard | null = null;
  rot = 0;
  tier = 1;
  ghosts: Ghost[] = [];
  skip: string | null = null;
  hint = new Map<string, number>();
  rates = false;
  photo = false;
  closing = 0;
  glory = 0;
  shutAt = -1;
  health = 0;
  worldId = 'meadow';
  portrait = false;
  private turned = false;
  private look = { yaw: 0, pitch: 0 };
  private uiT = 0;
  private seen = false;
  frameNo = 0;
  private labelled: number[] = [];

  constructor(o: { engine: Engine; ui: UI; icons: Icons; store: Store; sound: Sound; canvas: HTMLCanvasElement }) {
    Object.assign(this, o);
    this.engine = o.engine;
    this.ui = o.ui;
    this.icons = o.icons;
    this.store = o.store;
    this.sound = o.sound;
    this.canvas = o.canvas;
    this.stage = new Stage(this.engine, (id) => this.build(id));
    this.story = new Story(this);
    this.director = new Director(this);
    this.hands = new Hands(this);
    this.stage.drawSlot = (w, i, s, ppu) => this.drawSlot(w, i, s, ppu);
    this.stage.mayLeave = (id) => this.mayLeave(id);
    this.stage.mayEnter = (id) => this.mayEnter(id);
    this.stage.onCross = (from, to) => this.crossed(from, to);
    this.ui.on = (k, v, e) => this.ask(k, v, e);
    this.ui.leaf = () => this.leaf();
    this.rates = this.store.data.settings.rates;
    this.ui.btns({ rates: this.rates });
  }

  /* ------------------------------------------------------------------------ how far along */

  get S() {
    return this.store.data;
  }
  done(id: string): Done | null {
    return this.S.done[id] || null;
  }
  /** the first page that is not finished, or null */
  current(): Level | null {
    return LEVELS.find((l) => !this.S.done[l.id]) || null;
  }
  open(l: Level) {
    return this.S.settings.all || !!this.S.done[l.id] || this.current()?.id === l.id;
  }
  worldIndex(id = this.worldId) {
    return ORDER.indexOf(id);
  }
  levelsOf(id: string) {
    const k = this.worldIndex(id);
    return LEVELS.slice(START[k], START[k + 1]);
  }
  finishedWorld(id: string) {
    return this.levelsOf(id).every((l) => this.S.done[l.id]);
  }
  get ended() {
    return !!this.S.flags.ended;
  }
  mayLeave(id: string) {
    if (this.photo) return false;
    if (id === 'void') return this.ended && (!this.director.busy || this.director.pulling);
    return this.finishedWorld(id) || this.S.settings.all;
  }
  mayEnter(id: string) {
    if (this.photo) return false;
    if (id === 'void') return this.ended || (this.S.settings.all && this.worldId === 'meadow');
    return true;
  }

  /* ------------------------------------------------------------------------ worlds and pages */

  get world(): World {
    return this.stage.main;
  }
  get view(): PlotView | null {
    return this.slot < 0 ? null : this.world.slots[this.slot]?.view || null;
  }
  get level(): Level | null {
    return this.desk?.level || null;
  }
  levelAt(world: string, slot: number): Level | null {
    return this.levelsOf(world)[slot] || null;
  }

  private build(id: string): World {
    const L = this.levelsOf(id),
      sizes = L.map((l) => ({ w: l.w, h: l.h }));
    if (id === 'void') sizes.push({ w: ATELIER.w, h: ATELIER.h });
    if (id === 'meadow') sizes.push({ w: 26, h: 17 });
    const w = new World(this.engine, id, sizes);
    w.landed = () => {
      if (w === this.stage.main && this.stage.shake < 0.3 && !this.S.settings.calm) this.stage.shake = 0.3;
    };
    w.clock = this.clock;
    L.forEach((l, i) => {
      if (this.open(l)) this.lay(w, i, l, true);
    });
    if (id === 'void' && (this.ended || this.S.settings.all)) this.lay(w, 1, ATELIER, true);
    if (id === 'meadow' && this.extra) this.lay(w, 6, this.extra.level, true);
    if (this.finishedWorld(id)) w.lifeAll = 1;
    if (w.glassU && id === 'meadow') w.glassU.uDark.value = this.ended ? 0 : 1;
    return w;
  }
  printOf(l: Level): PagePrint {
    const n = LEVELS.indexOf(l),
      k = l.world;
    if (n < 0) return { title: l.title, folio: '', movement: '', law: l.law || 'No box may contain itself.', golden: l.golden };
    return {
      title: l.title,
      folio: String(n + 1),
      movement: `${ORDINAL[k]} movement`,
      law: 'No box may contain itself.',
      golden: l.golden,
      slot: !!l.golden && l.tray.some((c) => c.fold || c.self),
    };
  }
  plotOf(l: Level): Plot {
    if (this.extra?.plot && this.extra.level === l) return this.extra.plot;
    const s = this.S.plots[l.id];
    return (s && Desk.load(l, s)) || openLevel(l);
  }
  /** put a page on the ground, or have it rise out of it */
  lay(w: World, i: number, l: Level, raised: boolean) {
    const p = this.desk && this.desk.level === l && w === this.stage.main && this.slot === i ? this.desk.root : this.plotOf(l);
    w.open(i, p, this.printOf(l), raised);
    if (this.S.done[l.id] || l === ATELIER) w.wake(i, true);
  }

  /** take a page in hand */
  take(i: number, fly = true, ease = 0.55) {
    const l =
      i === 6 && this.extra ? this.extra.level : this.worldId === 'void' && i === 1 ? ATELIER : this.levelAt(this.worldId, i);
    if (!l) return;
    const w = this.world;
    if (!w.slots[i].view) {
      this.lay(w, i, l, i !== 6);
      if (i === 6) this.sound.scene('rise');
    }
    if (this.desk && this.slot === i && this.desk.level === l) {
      this.dress();
      if (fly) this.frame(ease);
      return;
    }
    this.drop();
    this.slot = i;
    const root = w.slots[i].plot!;
    const d = new Desk(l, root, (id) => {
      const o = this.S.won[id];
      return o ? Desk.load(levelById(id), o) : null;
    });
    d.onChange = (why) => this.changed(why);
    this.desk = d;
    w.edit(i, d.root);
    this.tier = l.tiers[0];
    this.rot = 0;
    this.seen = false;
    this.shutAt = -1;
    this.right = 0;
    this.inside = '';
    this.ui.forgetCards();
    this.S.last = l.id;
    this.store.touch();
    for (const q of this.S.designs[l.id] ? Object.entries(this.S.designs[l.id]) : []) {
      const p = unpack(q[1]);
      if (p && !d.designs[q[0]]) d.designs[q[0]] = p;
    }
    this.dress();
    if (fly) this.frame(ease); /* in that order: how much room there is depends on the dials */
  }
  /** let go of whatever is in hand */
  drop() {
    this.director.settle();
    this.unarm();
    this.pick(null);
    this.hover = null;
    this.ghosts = [];
    this.skip = null;
    this.desk = null;
    this.slot = -1;
    this.home = null;
    this.hands.cancel();
    this.ui.won(null);
    this.ui.toast(null);
    this.ui.point(null);
    this.ui.hand(null);
    this.ui.nudgeBelt(0);
    this.wind(false);
    this.auto = 0;
    this.hush = 0;
    this.thin = { at: 0, ids: null };
  }

  /** the words and dials for the page in hand */
  dress() {
    const d = this.desk,
      page = !!d && !this.cine && !this.photo;
    if (d) {
      const l = d.level,
        n = LEVELS.indexOf(l),
        inBox = d.path.length,
        b = inBox ? d.boxAt(d.path) : null;
      this.ui.page(
        inBox
          ? n >= 0
            ? `Inside, on page ${n + 1}`
            : l === ATELIER
              ? 'Inside, in the Atelier'
              : 'Inside, on somebody else\u2019s page'
          : n >= 0
            ? `Page ${n + 1}`
            : this.extra && l === this.extra.level
              ? this.extra.day
              : 'No page',
        inBox ? (b?.self ? l.title : b?.name || 'Box') : l.title,
        inBox ? (d.sealed ? 'Folded pages are only for looking at.' : 'Every copy changes together.') : l.law || '',
        inBox
          ? n >= 0
            ? `Inside, page ${n + 1}`
            : 'Inside'
          : this.extra && l === this.extra.level
            ? this.extra.brief
            : undefined,
      );
      this.ui.setDials(
        d.root.ents.filter((e) => e.type === 'bell').map((e) => ({ item: e.item!, want: e.rate!, free: !!e.free })),
      );
      this.cards(true);
      this.buttons();
    }
    this.ui.hud({
      page,
      tray: page && !d!.sealed && !this.ui.wonOpen,
      labels: !d && !this.cine && !this.photo && !this.ui.titleOpen,
      menu: !this.cine && !this.photo && !this.ui.titleOpen,
    });
    if (!d && !this.cine && !this.ui.titleOpen) this.label();
    else if (d || this.ui.titleOpen) this.ui.setPlacard(null);
  }
  /** what there is to choose from. This page is not mentioned until it is needed, and boxes only go so deep. */
  tray() {
    const d = this.desk!,
      own = this.director.offered || !!this.hint.get('self') || !!this.S.done.self;
    return d.sealed
      ? []
      : d
          .cards()
          .filter((c) => !(c.self && !own) && !(c.type === 'box' && !c.design && !c.fold && !c.self && d.path.length >= 3))
          .map((c) => ({
            ...c,
            unmet:
              !c.design &&
              !this.S.flags['met.' + c.key] &&
              !LEVELS.some(
                (l) =>
                  this.S.done[l.id] &&
                  l.tray.some((t) => t.type === c.type && t.recipe === c.recipe && t.fold === c.fold && !t.self === !c.self),
              ),
          }));
  }
  /** it has been used: there is no more need to say what it does */
  private meet(e: Ent) {
    const F = this.S.flags,
      d = this.desk!,
      c = d
        .cards()
        .find((q) =>
          e.type === 'box'
            ? e.self
              ? q.self
              : e.def?.golden
                ? q.fold && q.name === e.name
                : !q.design && !q.fold && !q.self && q.type === 'box'
            : q.type === e.type && (!q.recipe || q.recipe === e.recipe),
        );
    if (c && !F['met.' + c.key]) {
      F['met.' + c.key] = 1;
      this.store.touch();
    }
  }
  cards(force = false) {
    const d = this.desk;
    if (d) this.ui.cards(this.tray(), d.sealed ? [] : d.level.tiers, this.tier, force);
  }
  buttons() {
    const d = this.desk;
    if (d)
      this.ui.btns({
        undo: d.canUndo,
        redo: d.canRedo,
        hint: (this.hint.get(d.level.id) || 0) > 0,
        rates: this.rates,
        wind: this.speedTo > 1,
      });
  }

  /** a page that has been earned stands there, however the one before it was left */
  raise() {
    const w = this.world;
    this.levelsOf(this.worldId).forEach((l, i) => {
      if (this.open(l) && !w.slots[i].view) {
        this.lay(w, i, l, false);
        this.sound.scene('rise');
      }
    });
  }
  /** names over the pages, seen from above */
  label() {
    const id = this.worldId,
      k = this.worldIndex(),
      L = this.levelsOf(id),
      cur = this.current(),
      w = this.world;
    this.labelled = [];
    this.raise();
    const list = L.flatMap((l, i) => {
      if (!w.slots[i].view) return [];
      this.labelled.push(i);
      const d = this.S.done[l.id];
      return [{ i, title: l.title, folio: String(START[k] + i + 1), jewels: d ? d.jewels : null, next: cur === l }];
    });
    if (id === 'void' && w.slots[1]?.view) {
      this.labelled.push(1);
      list.push({ i: 1, title: ATELIER.title, folio: '', jewels: null, next: false });
    }
    if (w.slots[6]?.view && this.extra) {
      this.labelled.push(6);
      list.push({ i: 6, title: this.extra.level.title, folio: this.extra.day, jewels: null, next: false });
    }
    this.ui.labels(list);
    this.ui.setPlacard(`${ORDINAL[k]} movement`, WORLDS[k].movement, WORLDS[k].name);
  }

  /* ------------------------------------------------------------------------ where to stand */

  /** The closest the camera can be with the whole of a plot in the clear part of the window. */
  fit(
    M: THREE.Matrix4,
    w: number,
    h: number,
    o: {
      pitch?: number;
      yaw?: number;
      ins?: { top: number; bottom: number; side: number };
      pad?: number[];
      tall?: number;
      fov?: number;
      far?: number;
    } = {},
  ): Shot {
    const s = new THREE.Vector3().setFromMatrixColumn(M, 0).length(),
      W = this.stage.cssW,
      H = this.stage.cssH,
      I = o.ins || this.ui.insets(),
      sq = Math.min(1, (H * 0.55) / Math.max(1, I.top + I.bottom)),
      ins = { top: I.top * sq, bottom: I.bottom * sq, side: Math.min(I.side, W * 0.16) },
      base = Math.atan2(-M.elements[2], M.elements[0]),
      pad = o.pad || [0.7, 0.9, 0.7, 0.7],
      tall = o.tall ?? 1.5;
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(M),
      pts = [
        V(-pad[3], 0, -pad[0]),
        V(w + pad[1], 0, -pad[0]),
        V(w + pad[1], 0, h + pad[2]),
        V(-pad[3], 0, h + pad[2]),
        V(0, tall, 0),
        V(w, tall, 0),
        V(0, tall, h),
        V(w, tall, h),
      ];
    const x0 = -1 + (2 * ins.side) / W,
      x1 = -x0,
      y1 = 1 - (2 * ins.top) / H,
      y0 = -1 + (2 * ins.bottom) / H,
      fov = o.fov ?? 24,
      cam = new THREE.PerspectiveCamera(fov, W / H, 1, 1e5),
      c = V(w / 2, 0, h / 2);
    const tryYaw = (yaw: number) => {
      const at: Shot = { x: c.x, y: c.y, z: c.z, dist: 1, pitch: o.pitch ?? PITCH, yaw: base + yaw, fov, roll: 0, aperture: 0.5 };
      let lo = 2 * s,
        hi = (o.far ?? 230) * s;
      const settle = (d: number) => {
        at.dist = d;
        at.x = c.x;
        at.y = c.y;
        at.z = c.z;
        let ok = false;
        for (let i = 0; i < 5; i++) {
          this.stage.pose(cam, at);
          let a = 1e9,
            b = -1e9,
            p = 1e9,
            q = -1e9;
          for (const v of pts) {
            const n = v.clone().project(cam);
            if (n.z > 1) return false;
            /* some of it is behind the eye, where projecting it means nothing */
            a = Math.min(a, n.x);
            b = Math.max(b, n.x);
            p = Math.min(p, n.y);
            q = Math.max(q, n.y);
          }
          ok = b - a <= x1 - x0 && q - p <= y1 - y0;
          const g = (nx: number, ny: number) => {
            const r = new THREE.Raycaster();
            r.setFromCamera(new THREE.Vector2(clamp(nx, -0.98, 0.98), clamp(ny, -0.98, 0.98)), cam);
            const t = (c.y - r.ray.origin.y) / r.ray.direction.y;
            return r.ray.at(Number.isFinite(t) && t > 0 ? t : d, new THREE.Vector3());
          };
          const e = g((a + b) / 2, (p + q) / 2).sub(g((x0 + x1) / 2, (y0 + y1) / 2));
          at.x += e.x;
          at.z += e.z;
        }
        return ok;
      };
      for (let i = 0; i < 20; i++) {
        const m = Math.sqrt(lo * hi);
        if (settle(m)) hi = m;
        else lo = m;
      }
      settle(hi);
      return { ...at };
    };
    if (o.yaw != null) return tryYaw(o.yaw);
    const a = tryYaw(0);
    if (W >= H) return a;
    const b = tryYaw(Math.PI / 2);
    this.portrait = b.dist < a.dist * 0.87;
    return this.portrait ? b : a;
  }
  /** the plot in hand, as it will be once it has finished rising */
  frameMatrix(path = this.desk?.path || []): THREE.Matrix4 {
    const w = this.world,
      s = w.slots[this.slot],
      v = s.view!;
    if (!path.length) return new THREE.Matrix4().makeTranslation(s.x - s.w / 2, PAGE_Y, s.z - s.h / 2);
    return v.frameOf(path);
  }
  /** how far the eye would be from the middle of the world */
  private high(s: Shot) {
    this.stage.pose(EYE, s);
    return EYE.position.length();
  }
  frame(ease = 0.5) {
    const d = this.desk;
    if (!d || this.slot < 0) return;
    const p = d.plot,
      box = d.path.length > 0;
    this.look.yaw = this.look.pitch = 0;
    const fit = (fov: number) =>
      this.fit(this.frameMatrix(), p.w, p.h, {
        fov,
        pad: box
          ? [0.4, 0.3, 0.3, 0.3]
          : [
              this.stage.cssW < this.stage.cssH ? 1.5 : 0.7,
              0.6,
              d.level.tray.some((c) => c.self) ? 1.55 : this.stage.cssW < this.stage.cssH ? 1.3 : 0.9,
              0.6,
            ],
      });
    let f = 24;
    this.home = fit(f);
    while (this.high(this.home) > CROSS * 0.88 && f < 80) this.home = fit((f += 6));
    this.stage.go({ ...this.home }, ease);
  }
  /** where the eye is when it is only looking at the page */
  rest(): Shot {
    if (!this.home) this.frame();
    return this.home!;
  }
  /** above everything */
  above(id = this.worldId, ease = 0.9, least = 0) {
    const tall = this.stage.cssW < this.stage.cssH,
      w = this.stage.get(id),
      B = [-14, 14, -12, 12];
    for (const s of w.slots)
      if (s.view && s.goal > 0) {
        B[0] = Math.min(B[0], s.x - s.w / 2 - 2);
        B[1] = Math.max(B[1], s.x + s.w / 2 + 2);
        B[2] = Math.min(B[2], s.z - s.h / 2 - 3);
        B[3] = Math.max(B[3], s.z + s.h / 2 + 2);
      }
    /* on a narrow screen the lens gets wider rather than the camera higher, or it would go out through the glass */
    const v = id === 'void',
      held = !v || this.ended,
      turned = (this.turned = tall && (!v || !!w.slots[1]?.view)),
      fit = (fov: number) =>
        this.fit(new THREE.Matrix4().makeTranslation(B[0], 0, B[2]), B[1] - B[0], B[3] - B[2], {
          pitch: WIDE,
          yaw: turned ? Math.PI / 2 : 0,
          fov,
          far: 230,
          tall: 0,
          pad: [0, 0, 0, 0],
          ins: { top: tall ? 150 : 168, bottom: 24, side: tall ? 12 : 24 },
        });
    let f = tall ? 46 : v ? 26 : 30,
      at = fit(f);
    at.dist = Math.max(at.dist, least, v ? 50 : 104);
    while (held && this.high(at) > CROSS * 0.92 && f < 84) at = fit((f += 5));
    for (let i = 0; i < 60 && held && this.high(at) > CROSS * 0.92; i++) at.dist *= 0.96;
    this.stage.go({ ...at, aperture: 0.25 }, ease);
  }

  /** back out by one: from inside a box to the page, from the page to the world, from the world to the one it stands in */
  back() {
    if (this.cine) return;
    const d = this.desk;
    if (this.ui.sheetOpen) {
      this.ui.closeSheet();
      return;
    }
    if (d && d.path.length) {
      this.unarm();
      this.pick(null);
      d.leave();
      this.sound.ui('leave');
      return;
    }
    if (d) {
      this.leavePage();
      return;
    }
    if (this.mayLeave(this.worldId)) void this.director.stepOut();
  }
  leavePage() {
    if (this.director.coaching) this.director.stopCoach();
    this.director.quit();
    if (this.director.closing()) return;
    this.drop();
    this.raise();
    this.above();
    this.sound.ui('out');
    this.dress();
  }
  enterBox(id: string) {
    const d = this.desk!;
    if (this.director.busy || !d.enter(id)) return false;
    this.unarm();
    this.pick(null);
    this.sound.ui('enter');
    return true;
  }

  /** is the glass under this point of the window? It may well be standing on a hill. `more`: how generous to be. */
  overGlass(px: number, py: number, more = 1.2, shot: Shot | null = null): boolean {
    const w = this.world,
      g = w.glass;
    if (!g || !w.def.dome) return false;
    let cam = this.stage.cam;
    if (shot) {
      this.stage.pose(EYE, shot);
      EYE.aspect = this.stage.cssW / this.stage.cssH;
      EYE.updateProjectionMatrix();
      cam = EYE;
    }
    const r = this.stage.ray(px, py, cam),
      d = new THREE.Vector3(0, GLASS_R * 0.45, 0).add(g.position).sub(r.origin),
      t = d.dot(r.direction);
    return t > 0 && d.addScaledVector(r.direction, -t).length() < GLASS_R * more;
  }
  /** wheel and pinch: everything between the inside of a box and the next world out is one movement */
  zoom(k: number, px: number, py: number) {
    if (this.cine || this.ui.titleOpen) return;
    this.director.settle();
    const T = this.stage.to,
      d = this.desk;
    this.stage.ease = 0.16;
    if (d && this.home) {
      const lo = this.home.dist * 0.2,
        hi = this.home.dist * 1.55,
        want = T.dist * k;
      if (k > 1 && (want > hi || this.high({ ...T, dist: want }) > CROSS * 0.94)) {
        this.back();
        return;
      }
      if (k < 1 && want < lo * 1.6) {
        const h = this.hands.at(px, py),
          e = h.ent && d.ent(h.ent);
        if (e && e.type === 'box' && (e.def || e.self) && this.enterBox(e.id)) return;
      }
      this.zoomAt(clamp(want, lo, hi), px, py, this.frameY());
      this.hold();
      return;
    }
    const w = this.world,
      D = w.def.dome,
      near = D ? Math.hypot(T.x - D.x, T.z - D.z) : 1e9,
      out = this.mayLeave(this.worldId);
    let want = T.dist * k;
    const inDome = D && this.mayEnter(D.world) && (near < 12 || this.overGlass(px, py, 1.5, T));
    if (k > 1 && want > 176 && !out) want = 176;
    if (k < 1) want = Math.max(want, inDome ? 3 : 26);
    this.zoomAt(want, px, py, inDome ? w.glass!.position.y + 1.2 : 0.5);
    if (k < 1 && inDome && T.dist < 60) {
      const q = smooth(60, 9, T.dist) * 0.5;
      T.x += (D!.x - T.x) * q;
      T.z += (D!.z - T.z) * q;
      T.y += (w.glass!.position.y + 1.4 - T.y) * q;
    } else if (T.dist > 40) T.y += (0 - T.y) * 0.2;
    this.roam();
    if (k < 1) this.settle(px, py);
  }
  private frameY() {
    const M = this.frameMatrix();
    return M.elements[13] + 0.2 * new THREE.Vector3().setFromMatrixColumn(M, 0).length();
  }
  private zoomAt(want: number, px: number, py: number, y: number) {
    const T = this.stage.to,
      g = this.stage.ground(px, py, y, T),
      f = want / T.dist;
    if (g) {
      T.x = g.x + (T.x - g.x) * f;
      T.z = g.z + (T.z - g.z) * f;
    }
    T.dist = want;
  }
  /** close enough over a page to be working on it? */
  private settle(px: number, py: number) {
    const T = this.stage.to,
      g = this.stage.ground(px, py, 0.5, T);
    if (!g) return;
    const w = this.world;
    w.slots.forEach((s, i) => {
      if (!s.view || s.goal < 1 || this.desk) return;
      if (
        Math.abs(g.x - s.x) < s.w / 2 + 2 &&
        Math.abs(g.z - s.z) < s.h / 2 + 2 &&
        T.dist < this.fit(new THREE.Matrix4().makeTranslation(s.x - s.w / 2, PAGE_Y, s.z - s.h / 2), s.w, s.h).dist * 1.35
      )
        this.go(i, 0.4);
    });
  }
  /** visit a page, from wherever */
  go(i: number, ease = 0.6) {
    if (this.cine) return;
    this.sound.ui('in');
    const l = this.levelAt(this.worldId, i);
    this.take(i, true, ease);
    if (l && !this.S.done[l.id]) this.director.greet(l);
    else if (this.worldId === 'void' && i === 1) this.director.greetAtelier();
  }
  /** drag the ground */
  pan(x0: number, y0: number, x1: number, y1: number) {
    if (this.cine) return;
    this.director.settle();
    const T = this.stage.to,
      y = this.desk ? this.frameY() : 0.5,
      a = this.stage.ground(x0, y0, y, T),
      b = this.stage.ground(x1, y1, y, T);
    if (!a || !b) return;
    this.stage.ease = 0.07;
    T.x += clamp(a.x - b.x, -T.dist, T.dist);
    T.z += clamp(a.z - b.z, -T.dist, T.dist);
    if (this.desk) this.hold();
    else this.roam();
  }
  /** lean and turn a little; it springs back when you leave */
  orbit(dx: number, dy: number) {
    if (this.cine) return;
    this.director.settle();
    const T = this.stage.to;
    this.stage.ease = 0.1;
    this.look.yaw = clamp(this.look.yaw - dx * 0.005, -0.9, 0.9);
    T.yaw = (this.home && this.desk ? this.home.yaw : 0) + this.look.yaw;
    T.pitch = clamp(T.pitch + dy * 0.004, 0.36, 1.45);
  }
  private hold() {
    const T = this.stage.to,
      d = this.desk!,
      M = this.frameMatrix(),
      k = new THREE.Vector3().setFromMatrixColumn(M, 0).length(),
      p = d.plot,
      c = new THREE.Vector3(p.w / 2, 0, p.h / 2).applyMatrix4(M),
      R = Math.max(p.w, p.h) * 0.62 * k;
    T.x = clamp(T.x, c.x - R, c.x + R);
    T.z = clamp(T.z, c.z - R, c.z + R);
  }
  private roam() {
    const T = this.stage.to,
      R = this.mayLeave(this.worldId) ? 90 : 78,
      r = Math.hypot(T.x, T.z);
    if (r > R) {
      T.x *= R / r;
      T.z *= R / r;
    }
    if (T.dist > 120) {
      const q = smooth(120, 170, T.dist) * 0.25;
      T.x *= 1 - q;
      T.z *= 1 - q;
    }
    T.pitch += (WIDE - T.pitch) * 0.2;
  }

  private crossed(from: string, to: string) {
    this.worldId = to;
    this.ui.world(to);
    this.stage.main.apply();
    this.sound.scene('cross', ORDER.indexOf(to));
    if (this.director.crossed(from, to)) return;
    this.story.bark('bark.cross', true);
    this.dress();
    if (this.stage.to.dist < 30 && this.stage.to.dist > 4) {
      /* carry on outward: come to rest where the glass can be seen for what it is */
      if (parentOf(from) === to) this.stage.go({ dist: Math.max(this.stage.to.dist, 30) }, 0.7);
    }
    setTimeout(() => this.stage.prune(), 3000);
    this.warmSoon();
  }
  /** what will be wanted next, made ready while nothing much is happening */
  warmSoon() {
    const id = this.worldId,
      k = childOf(id);
    if (k && k !== 'void' && !this.stage.worlds.has(k)) this.stage.get(k);
  }

  /* ------------------------------------------------------------------------ things asked for */

  ask(k: string, v?: any, e?: Event) {
    const d = this.desk;
    if (k !== 'wind' && k !== 'skip') this.sound.unlock();
    switch (k) {
      case 'home':
        this.back();
        break;
      case 'undo':
        if (d && !this.hands.busy) {
          this.sound.ui(d.undo() ? 'undo' : 'no');
          this.pick(null);
        }
        break;
      case 'redo':
        if (d && !this.hands.busy) {
          this.sound.ui(d.redo() ? 'redo' : 'no');
          this.pick(null);
        }
        break;
      case 'wind':
        this.wind(this.speedTo === 1);
        break;
      case 'rates':
        this.rates = !this.rates;
        this.S.settings.rates = this.rates;
        this.store.touch();
        this.sound.ui('tick');
        this.buttons();
        break;
      case 'hint':
        this.nextHint();
        break;
      case 'menu':
        this.sound.ui('open');
        this.director.menu();
        break;
      case 'card':
        this.hands.lift(v, e as PointerEvent);
        break;
      case 'cardkey':
        this.arm(this.armed?.key === v.key ? null : v);
        break;
      case 'tier':
        this.tier = v;
        this.sound.ui('tick', v);
        this.ui.nudgeBelt(0);
        this.cards(true);
        break;
      case 'retier':
        if (d && this.select) {
          const a = d.tier(this.select, v);
          this.sound.ui(a.ok ? 'tick' : 'no', v);
          this.tier = v;
          this.ui.nudgeBelt(0);
          this.cards(true);
        }
        break;
      case 'recipe':
        if (d && this.select) {
          this.sound.ui('tick');
          d.recipe(this.select, v);
        }
        break;
      case 'act':
        this.act(v);
        break;
      case 'fan':
        this.hands.fanned(v);
        break;
      case 'go':
        this.go(v);
        break;
      case 'skip':
        if (!this.director.skip()) this.story.hurry();
        break;
      default:
        this.director.ask(k);
    }
  }
  act(k: string) {
    const d = this.desk,
      id = this.select;
    if (!d || !id) return;
    const e = d.ent(id);
    if (k === 'bin') {
      const a = d.remove(id);
      this.pick(null);
      if (a.ok) this.sound.ui('remove');
      else this.no(a.why);
    } else if (k === 'turn') {
      const a = d.turn(id);
      if (a && !a.ok) this.no(a.why || 'There is not enough room to turn it.');
      else this.sound.ui('turn');
    } else if (k === 'copy' && e) {
      const c = d
        .cards()
        .find((q) => (e.type === 'box' ? q.design === e.design : q.type === e.type && (!q.recipe || q.recipe === e.recipe)));
      if (c && c.left !== 0) {
        this.pick(null);
        this.arm(c);
        this.rot = e.rot;
      } else this.no(c?.left === 0 ? 'There are no more of those.' : '');
    } else if (k === 'open' && e) this.enterBox(e.id);
    else if (k === 'split' && e) {
      const a = d.separate(id);
      if (a.ok) {
        this.sound.ui('turn');
        this.ui.toast('This one goes its own way now.');
        this.cards(true);
      } else this.no(a.why);
    } else if (k === 'pen' && e) this.director.nameBox(e);
  }
  no(why?: string) {
    this.sound.ui('no');
    if (why)
      this.ui.toast(
        why +
          (/room|way through|Too close|in the way/.test(why) &&
          !this.store.flag('moved') &&
          this.desk?.root.ents.some((e) => !e.fixed && e.type !== 'junction')
            ? ' Hold a machine to move it.'
            : ''),
        true,
        3400,
      );
  }
  arm(c: TrayCard | null) {
    if (c && c.left === 0) {
      this.no(c.fold || c.self ? 'It is already on the page.' : 'There are no more of those.');
      return;
    }
    this.armed = c;
    this.ghosts = [];
    this.skip = null;
    this.hands.renew();
    this.ui.note(null);
    this.desk?.forget();
    if (c) {
      this.pick(null);
      this.sound.ui('lift');
    }
    this.ui.arm(c ? c.key : null);
  }
  unarm() {
    if (this.armed) this.arm(null);
  }
  pick(id: string | null) {
    if (this.select === id) return;
    this.select = id;
    if (id) this.sound.ui('pick');
    else this.ui.tag(null);
  }
  /** Wind the clock on. The game does it by itself when a page is right and there is nothing left to do but wait,
      unless it has been told not to. */
  wind(on: boolean, itself = false) {
    this.auto = itself ? 1 : !on && this.auto === 1 ? 2 : 0;
    const was = this.speedTo;
    this.speedTo = on ? (itself ? 4 : 6) : 1;
    if (was > 1 !== on || !on) this.sound.scene('wind', on ? 1 : 0);
    this.buttons();
  }
  private auto: 0 | 1 | 2 = 0;
  private brink = 0;
  private shutFor = 0;

  /** put something down, and if it was asked for by a belt, join it up in the same breath */
  putDown(a: Attempt | null, why = 'place'): boolean {
    const d = this.desk!;
    if (!a || !a.ok) return false;
    const e = a.ent,
      ok = d.commit(a, why);
    if (ok && e) {
      d.learn(e);
      this.meet(e);
      this.cards(true);
      this.sound.ui(e.type === 'box' ? 'box' : 'place', this.panOf(e));
      this.thud(e);
    }
    return ok;
  }
  /** it lands: dust, and a little shake */
  thud(e: Ent) {
    const v = this.view;
    if (!v) return;
    v.drop(e);
    const M = v.frameOf(this.desk!.path),
      k = new THREE.Vector3().setFromMatrixColumn(M, 0).length(),
      f = footprint(e);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU,
        p = new THREE.Vector3(e.x + (Math.cos(a) * f.w) / 2, 0.05, e.z + (Math.sin(a) * f.h) / 2).applyMatrix4(M);
      this.world.fx.add(
        FX.dust,
        p.x,
        p.y,
        p.z,
        Math.cos(a) * 1.1 * k,
        0.35 * k,
        Math.sin(a) * 1.1 * k,
        0.2 * k,
        0.8,
        0.62,
        0.57,
        0.5,
        0.34,
        { grow: 2, drag: 2.4 },
      );
    }
    if (this.stage.shake < 0.25 && !this.S.settings.calm) this.stage.shake = 0.25;
  }
  panOf(e: { x: number; z: number }) {
    const v = this.view;
    if (!v) return 0;
    const p = v.toWorld(e.x, 0, e.z).project(this.stage.cam);
    return clamp(p.x, -1, 1);
  }
  /** a machine chosen for the loose end of a belt */
  answer(from: Handle, c: TrayCard, x: number, z: number, stroke: number[]): boolean {
    const d = this.desk!;
    let last = '';
    const f = d.fits(c.type, this.rot),
      s = stroke.slice(),
      n = s.length,
      dx = n >= 4 ? s[n - 2] - s[Math.max(0, n - 8)] : 1,
      dz = n >= 4 ? s[n - 1] - s[Math.max(1, n - 7)] : 0,
      l = Math.hypot(dx, dz) || 1;
    for (const [ox, oz] of [
      [(dx / l) * (f.w + 0.3), (dz / l) * (f.h + 0.3)],
      [0, 0],
      [f.w, 0],
      [0, f.h],
      [0, -f.h],
      [f.w * 2, 0],
      [-f.w, 0],
    ]) {
      const a = d.do((p) => {
        const q = place(p, d.args(c, x + ox, z + oz, this.rot));
        if (!q.ok || !q.ent) return q;
        const b = connect(q.plot, from, { k: 'ent', id: q.ent.id }, { tier: this.tier, stroke: s, rules: d.rules, hand: 1 });
        if (!b.ok) return b;
        b.carry.unshift(...q.carry);
        b.ent = q.ent;
        return b;
      }, 'answer');
      if (a.ok) {
        if (a.ent) {
          d.learn(d.ent(a.ent.id));
          this.meet(a.ent);
          this.thud(a.ent);
        }
        this.cards(true);
        this.sound.ui('place');
        return true;
      }
      last ||= a.why || '';
    }
    this.no(last);
    return false;
  }

  /** the plot is not what it was */
  private changed(why: string) {
    const d = this.desk!;
    const w = this.world;
    w.edit(this.slot, d.root);
    this.ghosts = [];
    this.skip = null;
    if (this.select && !d.ent(this.select) && !d.link(this.select)) this.pick(null);
    this.hover = null;
    /* undoing may go through the side of a box */
    const at = d.path.join('/');
    if (at !== this.inside || why === 'enter' || why === 'leave') {
      this.inside = at;
      this.dress();
      this.frame(0.5);
    }
    this.drawing.key = '';
    if (why === 'enter' || why === 'leave') this.hands.elsewhere();
    if (why === 'undo' || why === 'redo' || why === 'clear') {
      this.hands.cancel();
      if (this.armed?.design && !d.designs[this.armed.design]) this.unarm();
    }
    if (d.path.length === 0 && this.stage.to.dist < 6) this.frame(0.5);
    if (this.extra?.kind === 'visit' && d.level === this.extra.level) this.extra.plot = d.root;
    else {
      this.S.plots[d.level.id] = d.save();
      if (Object.keys(d.designs).length) {
        const o: any = {};
        for (const k in d.designs) o[k] = pack(d.designs[k]);
        this.S.designs[d.level.id] = o;
      }
      this.store.touch();
    }
    this.cards();
    this.buttons();
    if (why !== 'enter' && why !== 'leave') {
      if (this.thin.ids?.length) this.ui.nudgeBelt(0);
      this.thin = { at: 0, ids: null };
      this.shutAt = -1;
      this.right = 0;
      this.seen = false;
      this.waits = 0;
      if (this.auto === 1) this.wind(false);
      this.auto = 0;
      if (this.ui.wonOpen) {
        this.director.settle();
        this.ui.won(null);
        this.dress();
      }
    }
    if (why === 'undo' && d.undos === 12) this.story.bark('bark.undo');
    this.director.edited(why);
  }

  /* ------------------------------------------------------------------------ help */

  nextHint() {
    const d = this.desk;
    if (!d) return;
    const id = d.level.id,
      h = HINTS[id] || (this.extra?.level === d.level ? this.extra.hint : '');
    if (!h) {
      this.ui.toast('This page has no answer. That is the point of it.');
      return;
    }
    this.pick(null);
    let n = Math.min(3, (this.hint.get(id) || 0) + 1);
    this.hint.set(id, n);
    /* everything may be standing already, or there may be nothing that has to */
    if (n === 2 && !d.sealed && !this.blueprint().ghosts.length) this.hint.set(id, (n = 3));
    this.sound.ui('hint');
    this.cards();
    this.buttons();
    const B = this.blueprint(),
      wide = B.plan && d.level.tiers.length > 1 ? B.plan.links.filter((l) => (l.tier || 1) > 1).map((l) => String(l.cap)) : [];
    if (n === 1) this.ui.toast(h, false, 6500);
    else if (d.sealed) this.ui.toast('It is drawn on the page. This is only for looking at.');
    else if (n === 2) this.ui.toast('Where the machines go.');
    else if (!B.plan)
      this.ui.toast(
        B.ghosts.length
          ? 'Where the machines go.'
          : d.verdict().ok
            ? 'It is all there. It only needs time.'
            : 'It is all there, and something besides. That may be what is in the way.',
        false,
        4200,
      );
    else
      this.ui.toast(
        `${B.ghosts.length ? 'Where the machines go, and how' : 'How'} they join up.${wide.length ? ` Where it says ${[...new Set(wide)].sort().join(' or ')}, it has to be the wider belt.` : ''}`,
        false,
        wide.length ? 5200 : 2600,
      );
  }
  /** what is still to be done, from the reference solution, drawn in blue */
  private drawing: { key: string; ghosts: Ghost[]; plan: Plot | null } = { key: '', ghosts: [], plan: null };
  private blueprint() {
    const d = this.desk!,
      n = this.hint.get(d.level.id) || 0,
      key = `${d.level.id},${n},${d.edits},${d.path.join('/')}`,
      B = this.drawing;
    if (B.key === key) return B;
    B.key = key;
    B.ghosts = [];
    B.plan = null;
    if (n < 2) return B;
    const S = solved(d.level.id);
    let q: Plot | null = S.plot;
    if (d.path.length) {
      const b = d.boxAt(d.path);
      if (d.sealed || !b?.design) return B;
      const s = S.plot.ents.find((e) => e.type === 'box' && e.def && !e.def.golden);
      q = s ? (s.def as Plot) : null;
    }
    if (!q) return B;
    /* who here is who there */
    const p = d.plot,
      who = new Map<string, string>();
    for (const e of q.ents) {
      const o = p.ents.find((o) => o.type === e.type && Math.hypot(o.x - e.x, o.z - e.z) < 1.1);
      if (o) who.set(e.id, o.id);
      else if (!e.fixed && e.type !== 'junction' && MACHINES[e.type].kind !== 'term')
        B.ghosts.push({
          type: e.type,
          x: e.x,
          z: e.z,
          rot: e.rot,
          item: e.recipe as ItemId,
          def: e.def as Plot,
          self: e.self,
          ok: true,
          blue: true,
          a: 0.8,
        });
    }
    if (n >= 3) {
      const left = q.links.filter(
        (l) =>
          !p.links.some(
            (k) =>
              k.from === who.get(l.from) &&
              k.to === who.get(l.to) &&
              /* wide enough for what will be on it */
              (k.cap || 60) >= (l.flow || 0) - 0.05,
          ),
      );
      if (left.length) B.plan = { ...q, links: left };
    }
    return B;
  }

  /* ------------------------------------------------------------------------ what a thing is up to */

  private tagOf(id: string): { t: TagInfo; x: number; y: number; z: number } | null {
    const d = this.desk!,
      e = d.ent(id);
    if (e) return this.entTag(e);
    const l = d.link(id);
    return l ? this.linkTag(l) : null;
  }
  private entTag(e: Ent) {
    const d = this.desk!,
      m = MACHINES[e.type],
      kind = m.kind,
      r = m.recipes.find((q) => q.id === e.recipe) || (m.recipes.length === 1 ? m.recipes[0] : null),
      sealed = d.sealed,
      io: TagInfo['io'] = [],
      acts: TagInfo['acts'] = [],
      p = d.plot;
    let state = '',
      bad = false;
    const inOf = (i: ItemId) => p.links.filter((l) => l.to === e.id && l.item === i).reduce((a, l) => a + (l.flow || 0), 0),
      outOf = (i: ItemId) => p.links.filter((l) => l.from === e.id && l.item === i).reduce((a, l) => a + (l.flow || 0), 0);
    if (r) {
      for (const i in r.in) {
        const got = inOf(i as ItemId),
          want = (r.in as any)[i];
        io.push({ item: i as ItemId, got, want, low: got < want - 0.05 });
      }
      for (const i in r.out) io.push({ item: i as ItemId, got: outOf(i as ItemId), want: (r.out as any)[i], out: true });
      const fed = Object.keys(r.in).every((i) => p.links.some((l) => l.to === e.id && l.item === i));
      const miss = Object.keys(r.in).filter((i) => inOf(i as ItemId) < 0.05) as ItemId[],
        low = Object.keys(r.in).filter((i) => inOf(i as ItemId) < (r.in as any)[i] - 0.05) as ItemId[],
        into = (i: ItemId) => p.links.filter((l) => l.to === e.id && l.item === i),
        tight = low.filter((i) => into(i).some((l) => l.saturated && l.over)),
        dry = low.filter((i) => into(i).every((l) => !rtOfLink(l).backed)),
        brim = p.links.find((l) => l.from === e.id && l.saturated && l.over),
        idle = Object.keys(r.out).filter((i) => !p.links.some((l) => l.from === e.id && l.item === i)) as ItemId[],
        f = e.f || 0;
      if (fed && idle.length && f < 0.05) {
        /* one of the things it makes is in the way of the other */
        const n = idle.map((i) => ITEMS[i].plural),
          many = idle.length > 1 || (/s$/.test(n[0]) && !/^(glass|bellows)$/.test(n[0]));
        state = `Full of ${list(n)}. ${many ? 'They have' : 'It has'} nowhere to go.`;
        bad = true;
        for (const q of io) if (q.out && idle.includes(q.item)) q.stuck = true;
      } else if (miss.length) {
        state = `Waiting for ${list(miss.map((i) => ITEMS[i].plural))}.`;
        bad = true;
      } else if (tight.length) {
        state = `Could do with more ${list(tight.map((i) => ITEMS[i].plural))}. The belt is full.`;
        bad = true;
      } else if (brim && f > 0.05) {
        state = this.wider(brim)
          ? 'Making more than its belt can carry. There is a wider one.'
          : 'Making more than its belt can carry.';
        bad = true;
      } else if ((e.state === 'blocked' || e.state === 'throttled') && (f < 0.05 || !dry.length || dry.length === low.length)) {
        state = f < 0.05 ? "It's not broken. It's full." : 'Making more than is being taken away.';
        bad = f < 0.05;
      } else if (low.length) {
        state = `Could do with more ${list((dry.length ? dry : low).map((i) => ITEMS[i].plural))}.`;
        bad = f < 0.5;
      } else state = 'Running at full speed.';
    } else if (kind === 'machine') {
      state = m.recipes.length > 1 ? 'It has not decided what to make.' : '';
    } else if (kind === 'drill' || kind === 'source') {
      const got = outOf(e.item!) || p.links.filter((l) => l.from === e.id).reduce((a, l) => a + (l.flow || 0), 0);
      io.push({ item: e.item!, got, want: e.rate!, out: true });
      state =
        got < 0.05
          ? 'Nothing is taking what it gives.'
          : got < e.rate! - 0.05
            ? 'It could give more.'
            : kind === 'drill'
              ? 'The ore does not mind.'
              : 'All of it is being used.';
      bad = got < 0.05;
    } else if (kind === 'bell') {
      const got = (e.avail && e.avail[e.item!]) || 0;
      io.push({ item: e.item!, got, want: e.rate! });
      const lit = this.view?.litOf(rootOf(d, e)) || 0,
        n = marksPerTurn(e.rate!);
      state =
        got >= e.rate! - 0.01
          ? lit >= n || e.free
            ? 'The shape has closed.'
            : `${lit} of ${n} strokes.`
          : got > 0.05
            ? `${fmt(e.rate! - got)} a minute short.`
            : `It wants ${ITEMS[e.item!].plural}.`;
      bad = got > 0.05 && got < e.rate! - 0.01;
      if (e.inMax === 1 && got < e.rate! - 0.01) state += ' It takes one belt.';
    } else if (kind === 'junction') {
      const n = p.links.filter((l) => l.from === e.id).length,
        k = p.links.filter((l) => l.to === e.id).length;
      state = n > 1 && k > 1 ? 'Joins, then shares out evenly.' : n > 1 ? `Shares evenly, ${n} ways.` : 'Brings belts together.';
      const i = p.links.find((l) => l.from === e.id && l.item)?.item;
      if (i)
        io.push({
          item: i,
          got: p.links.filter((l) => l.from === e.id).reduce((a, l) => a + (l.flow || 0), 0),
          want: p.links.filter((l) => l.from === e.id).reduce((a, l) => a + (l.cap || 0), 0),
          out: true,
        });
    } else if (kind === 'box') {
      const n = d.root.ents.filter((q) => q.design === e.design && e.design).length;
      state = e.self
        ? 'It is this page.'
        : e.def?.golden
          ? `A finished page, folded. What goes in comes out as ${shares(e.def).join(' and ')}.`
          : n > 1
            ? `One of ${n}. They change together.`
            : 'Larger on the inside.';
      for (const i of new Set(
        p.links
          .filter((l) => l.to === e.id)
          .map((l) => l.item)
          .filter(Boolean) as ItemId[],
      ))
        io.push({
          item: i,
          got: inOf(i),
          want: p.links.filter((l) => l.to === e.id && l.item === i).reduce((a, l) => a + (l.cap || 0), 0),
        });
      for (const i of new Set(
        p.links
          .filter((l) => l.from === e.id)
          .map((l) => l.item)
          .filter(Boolean) as ItemId[],
      ))
        io.push({
          item: i,
          got: outOf(i),
          want: p.links.filter((l) => l.from === e.id && l.item === i).reduce((a, l) => a + (l.cap || 0), 0),
          out: true,
        });
    } else if (kind === 'term') state = e.type === 'termIn' ? 'What comes in from outside.' : 'What goes out again.';
    if (kind === 'box') {
      acts.push({ k: 'open', icon: 'open', label: e.def?.golden || e.self ? 'Look in' : 'Open' });
      if (!e.self && !e.def?.golden && !sealed) {
        acts.push({ k: 'pen', icon: 'pen', label: 'Name' });
        if (d.root.ents.filter((q) => q.design === e.design).length > 1)
          acts.push({ k: 'split', icon: 'split', label: 'Separate' });
      }
    }
    if (!e.fixed && !sealed && kind !== 'junction') {
      const golden = e.self || e.def?.golden;
      if (kind === 'machine' || (kind === 'box' && !golden))
        acts.push({ k: 'turn', icon: 'turn', label: 'Turn' }, { k: 'copy', icon: 'copy', label: 'Another' });
      if (kind !== 'term' || p.ents.filter((q) => q.type === e.type).length > 1)
        acts.push({ k: 'bin', icon: 'bin', label: 'Remove' });
    } else if (kind === 'junction' && !sealed) acts.push({ k: 'bin', icon: 'bin', label: 'Remove' });
    const title = e.name || (kind === 'bell' ? 'Bell' : m.name),
      up = e.type === 'box' ? 0.9 : kind === 'bell' ? 1.6 : kind === 'junction' ? 0.6 : 2.2;
    const t: TagInfo = {
      id: e.id,
      title,
      tip:
        !this.store.flag('moved') && !e.fixed && !sealed && kind !== 'junction' && !e.self && !e.def?.golden
          ? this.ui.touch
            ? 'Hold it, and it can be moved.'
            : 'Drag it, and it can be moved.'
          : undefined,
      pct: r && kind === 'machine' ? `${Math.round((e.f || 0) * 100)}%` : undefined,
      state,
      bad,
      io,
      acts,
      recipes:
        m.recipes.length > 1 && !m.auto && !sealed && !d.level.tray.some((c) => c.recipe && c.type === e.type)
          ? m.recipes.map((q) => ({ id: q.id, label: q.label, on: q.id === e.recipe }))
          : undefined,
    };
    return { t, x: e.x, y: up, z: e.z };
  }
  private wider(l: Link) {
    return this.desk!.level.tiers.some((t) => t > (l.tier || 1));
  }
  private linkTag(l: Link) {
    const d = this.desk!,
      cap = l.cap || 60,
      full = (l.flow || 0) >= cap - 0.05,
      rt = rtOfLink(l);
    pointAt(l.path, l.path.len / 2, PT);
    const state = l.wrong
      ? 'It does not want these.'
      : !l.item
        ? 'Empty.'
        : full
          ? l.saturated && l.over
            ? 'As much as it can carry, and there is more.'
            : 'As much as it can carry.'
          : rt.backed
            ? "It's not broken. It's full."
            : (l.flow || 0) < 0.05
              ? 'Nothing is moving.'
              : `Room for ${fmt(cap - (l.flow || 0))} more.`;
    const t: TagInfo = {
      id: l.id,
      title: 'Belt',
      state,
      bad: !!l.wrong,
      io: l.item ? [{ item: l.item, got: l.flow || 0, want: cap }] : [],
      acts: d.sealed ? [] : [{ k: 'bin', icon: 'bin', label: 'Remove' }],
      tiers: d.sealed || d.level.tiers.length < 2 ? undefined : { list: d.level.tiers, on: l.tier || 1 },
    };
    return { t, x: PT.x, y: 0.7, z: PT.z };
  }
  /** a point on the plot in hand, in window pixels */
  toScreen(x: number, y: number, z: number) {
    const v = this.view!,
      M = this.desk!.path.length ? v.frameOf(this.desk!.path) : v.M;
    return this.stage.project(new THREE.Vector3(x, y, z).applyMatrix4(M));
  }
  /** the page, as it will lie behind the glass once the eye has come to rest */
  private leaf(): Edges | null {
    const p = this.view && this.desk?.plot;
    if (!p) return null;
    const M = this.frameMatrix(),
      at = (x: number, z: number) => this.stage.project(new THREE.Vector3(x, 0.3, z).applyMatrix4(M), this.stage.to),
      c = [at(0, 0), at(p.w, 0), at(p.w, p.h), at(0, p.h)],
      X = c.map((q) => q.x),
      Y = c.map((q) => q.y);
    /* so near that some of it is behind us: it is everywhere, then */
    if (c.some((q) => q.z > 1)) return [0, 0, this.stage.cssW, this.stage.cssH];
    return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)];
  }

  /* ------------------------------------------------------------------------ frames */

  private drawSlot(w: World, i: number, s: Slot, ppu: number) {
    const v = s.view!,
      mine = w === this.stage.main && i === this.slot && !!this.desk,
      o: DrawArgs = { ppu, fx: w.fx };
    if (!mine) {
      v.draw(o);
      return;
    }
    const d = this.desk!;
    v.plot = d.view;
    o.path = d.path.length ? d.path.join('/') + '/' : '';
    const quiet = this.cine || this.photo;
    if (quiet) o.quiet = this.photo;
    if (!quiet) {
      o.hover = this.hover;
      o.select = this.select;
      o.fresh = d.trial?.ok ? d.trial.fresh : null;
      o.skip = this.skip;
      const lit = new Map<string, number>(),
        focus = this.select || this.hover;
      if (focus) for (const l of d.plot.links) if (l.from === focus || l.to === focus) lit.set(l.id, this.select ? 0.5 : 0.25);
      if (!d.path.length)
        for (const id of this.thin.ids || []) lit.set(id, Math.max(lit.get(id) || 0, 0.55 + 0.45 * Math.sin(this.clock * 4)));
      o.lit = lit;
      o.ghosts = this.ghosts;
      if (this.hint.size) {
        const B = this.blueprint();
        if (B.ghosts.length) o.ghosts = [...this.ghosts, ...B.ghosts];
        o.plan = B.plan;
      }
      v.G.copy(d.path.length ? v.frameOf(d.path) : v.M);
      this.director.draw(v);
      if (this.hands.wire) {
        const q = this.hands.wire;
        v.ringAt(q.x, 0.4, q.z, 0.42 + 0.05 * Math.sin(this.clock * 6), q.ok ? [1.2, 0.95, 0.5] : [1.8, 0.25, 0.15], 0.9);
      }
    }
    v.draw(o);
    v.plot = d.root;
  }

  tick(dt: number) {
    dt = Math.min(dt, 0.12);
    this.frameNo++;
    const st = this.stage;
    this.speed += (this.speedTo - this.speed) * (1 - Math.exp(-dt * 5));
    if (Math.abs(this.speed - this.speedTo) < 0.01) this.speed = this.speedTo;
    const sdt = dt * this.speed;
    this.hands.step(dt);
    this.director.step(dt);
    this.story.step(dt);
    /* every world that exists keeps running, watched or not */
    const cam = st.cam.position,
      main = st.main;
    for (const w of st.worlds.values()) {
      const loudest = w === main;
      if (!loudest && w !== st.portal && this.frameNo % 3 && this.speed === 1) {
        w.owed = (w.owed || 0) + sdt;
        continue;
      }
      const k = sdt + (w.owed || 0);
      w.owed = 0;
      w.simulate(k, loudest ? this.slot : -1, (i, v) => {
        if (!v.sim.events.length) return;
        this.hear(w, i, v, cam, loudest);
      });
    }
    this.clock += sdt;
    this.judge(dt);
    if (!this.cine && !this.photo) this.narrow(dt);
    st.step(dt);
    this.sound.frame(dt, {
      world: this.worldId,
      dist: st.at.dist,
      health: this.health,
      closing: this.closing,
      glory: this.glory,
      title: this.ui.titleOpen ? 1 : 0,
      night: this.worldId === 'snow' || this.worldId === 'void' ? 1 : 0,
      speed: this.speed,
      clock: this.clock,
      level: this.cine && !this.desk ? null : this.level?.id || null,
      paused: false,
      life: this.life(main),
      ticks: !!this.S.done.escapement,
    });
    this.chrome(dt);
  }
  private life(w: World) {
    if (w.lifeAll) return w.lifeAll;
    const L = this.levelsOf(w.id);
    return L.filter((l) => this.S.done[l.id]).length / Math.max(1, L.length);
  }
  private hear(w: World, i: number, v: PlotView, cam: THREE.Vector3, main: boolean) {
    const s = w.slots[i];
    if (!main) {
      const g = this.stage.main.glass,
        near = g ? smooth(60, 8, cam.distanceTo(g.position)) * 0.4 : 0;
      if (near > 0.02 && this.stage.main.def.dome?.world === w.id) this.sound.hear(v.sim.events, v, near, 0, this.clock);
      return;
    }
    const d = Math.hypot(
        Math.max(0, Math.abs(this.stage.at.x - s.x) - s.w / 2),
        Math.max(0, Math.abs(this.stage.at.z - s.z) - s.h / 2),
      ),
      near = i === this.slot ? 1 : smooth(60, 0, d) * smooth(170, 40, this.stage.at.dist) * (this.slot >= 0 ? 0.12 : 0.6);
    if (near < 0.015) return;
    const p = new THREE.Vector3(s.x, 0, s.z).project(this.stage.cam);
    this.sound.hear(v.sim.events, v, near, i === this.slot ? 0 : clamp(p.x, -1, 1) * 0.8, this.clock);
  }
  /** is it done? */
  private judge(dt: number) {
    const d = this.desk,
      v = this.view;
    if (!d || !v) {
      this.closing += (0 - this.closing) * Math.min(1, dt * 2);
      this.health += (0.6 - this.health) * Math.min(1, dt);
      this.glory += (0 - this.glory) * Math.min(1, dt);
      return;
    }
    const bells = d.root.ents.filter((e) => e.type === 'bell'),
      ver = d.verdict();
    let c = 1,
      all = bells.length > 0;
    /* An answer can be right by reckoning and still keep dropping a beat, if belts happen to meet in step. Two and a half minutes of nearly is enough. */
    this.right = ver.ok && this.shutAt < 0 ? this.right + dt * this.speed : ver.ok ? this.right : 0;
    const nearly = this.right > 150;
    bells.forEach((e, i) => {
      const free = !!e.free,
        n = free ? Math.floor(e.rate! / 5) : marksPerTurn(e.rate!),
        lit = free ? rtOfEnt(e).marks.filter((m) => m.t <= v.sim.t && m.t > v.sim.t - 12).length : v.litOf(e),
        got = (e.avail && e.avail[e.item!]) || 0,
        ok = got >= e.rate! - 0.01 && (free ? !!d.root.ents.find((q) => q.self) : true),
        full = lit >= n || (nearly && lit >= n * 0.6);
      c = Math.min(c, full ? 1 : clamp(lit / n));
      if (!ok || !full) all = false;
      this.ui.dial(i, got, e.rate!, free ? 0 : full ? n : lit, ok);
    });
    this.closing += (c - this.closing) * Math.min(1, dt * 3);
    const M = d.root.ents.filter((e) => MACHINES[e.type].kind === 'machine' || MACHINES[e.type].kind === 'drill'),
      run = M.length ? M.reduce((a, e) => a + clamp(e.f ?? (rtOfEnt(e).duty || 0)), 0) / M.length : 0;
    this.health += (run - this.health) * Math.min(1, dt * 0.8);
    if (all && ver.ok) {
      if (this.shutAt < 0) this.shutAt = this.clock;
    } else this.shutAt = -1;
    this.glory += ((this.shutAt >= 0 ? 1 : 0) - this.glory) * Math.min(1, dt * 1.2);
    /* Right, but still filling up. Early on that is worth listening to; later there is nothing to do but wait, so the
       clock is wound on, and let go of again just before the shape closes. */
    const l = d.level,
      n = LEVELS.indexOf(l),
      done = this.extra?.level === l ? !!this.S.daily[l.id] : !!this.S.done[l.id] || l === ATELIER,
      waiting = ver.ok && this.shutAt < 0 && !this.seen && !done;
    this.waits = waiting ? this.waits + dt : 0;
    if (waiting && !this.auto && this.speedTo === 1 && n !== 0 && n !== 1 && this.waits > 7 && (c < 0.8 || this.waits > 14)) {
      this.wind(true, true);
      if (this.store.once('told.wind')) this.ui.toast('That is right. It only needs time to fill.', false, 5000);
    }
    if (this.auto === 1) {
      this.brink = c > 0.84 ? this.brink + dt : 0;
      if (!waiting) {
        this.wind(false);
        this.auto = 0;
      } else {
        const to = this.brink > 0 && this.brink < 5 ? 1 : 4;
        if (to !== this.speedTo) {
          this.speedTo = to;
          this.sound.scene('wind', to > 1 ? 1 : 0);
          this.buttons();
        }
      }
    }
    this.ui.nudge('wind', waiting && !this.auto && this.waits > 16 && this.speedTo === 1);
    /* A page can be finished from inside a box, but it has to be seen from outside. */
    if (this.shutAt < 0 || this.seen || this.hands.busy || this.photo || this.cine || this.ui.sheetOpen) {
      if (this.shutAt < 0) this.shutFor = 0;
      return;
    }
    this.shutFor += dt;
    if (!d.path.length || done || (this.extra?.level === l && this.extra.kind === 'visit')) {
      if (this.shutFor > this.hush) {
        this.hush = 0;
        this.seen = true;
        this.director.closed(l);
      }
    } else if (!this.director.busy && this.shutFor > (this.armed ? 4 : 1.2)) {
      this.unarm();
      this.pick(null);
      while (d.path.length) d.leave();
      this.sound.ui('leave');
      this.hush = this.shutFor + 0.7;
    }
  }
  /** Belts that hold a bell up for no other reason than being narrow. Nobody can see that by looking, so when nothing has been
      done for a while they start to glow, and it is said once to a page. */
  private thin: { at: number; ids: string[] | null } = { at: 0, ids: null };
  private narrow(dt: number) {
    const d = this.desk,
      T = this.thin;
    if (
      !d ||
      T.ids ||
      d.level.tiers.length < 2 ||
      d.path.length ||
      this.hands.busy ||
      this.armed ||
      this.director.busy ||
      this.story.speaking ||
      this.ui.sheetOpen
    )
      return;
    T.at += dt;
    if (T.at < 9) return;
    T.ids = [];
    const p = d.root,
      G = d.level.tiers,
      up = (t: number) => G.find((q) => q > t),
      full = p.links.filter((l) => l.saturated && l.over && up(l.tier || 1)).map((l) => l.id);
    if (!full.length || d.verdict().ok) return;
    const heard = (ids: string[]) => {
        const q = fork(p);
        for (const l of q.links)
          if (ids.includes(l.id)) {
            l.tier = up(l.tier || 1)!;
            l.cap = BELTS[l.tier - 1].cap;
          }
        solvePlot(q);
        return verdict(q).bells.reduce((a, b) => a + Math.min(b.got, b.want), 0);
      },
      now = heard([]),
      best = heard(full);
    if (best > now + 0.5) {
      const need = full.filter((i) => heard(full.filter((j) => j !== i)) < best - 0.5);
      T.ids = need.length ? need : full;
    }
    solvePlot(p);
    if (!T.ids.length) return;
    this.ui.nudgeBelt(up(d.root.links.find((l) => l.id === T.ids![0])!.tier || 1)!);
    if (this.store.once('told.thin.' + d.level.id))
      this.ui.toast(
        `${T.ids.length > 1 ? 'Those belts are' : 'That belt is'} full, and there is more to come. ${this.ui.touch ? 'Tap' : 'Click'} ${T.ids.length > 1 ? 'one' : 'it'} to make it wider.`,
        false,
        5200,
      );
  }
  private waits = 0;
  private right = 0;
  private inside = '';
  private hush = 0;
  /** write down how it went, and say what is new about it */
  record(l: Level, into: Record<string, Done> = this.S.done): { d: Done; fresh: boolean[]; first: boolean; score: Score } {
    const s = this.desk!.score(),
      p = par(l.id),
      j: [boolean, boolean, boolean] = [s.machines <= p.machines, s.belt <= p.belt + 0.05, s.ore <= p.ore + 0.05],
      was = into[l.id];
    const d: Done = was
      ? {
          ...was,
          jewels: was.jewels.map((q, i) => q || j[i]) as any,
          best: {
            machines: Math.min(was.best.machines, s.machines),
            belt: Math.min(was.best.belt, s.belt),
            ore: Math.min(was.best.ore, s.ore),
          },
        }
      : { at: into === this.S.done ? 0 : Date.now(), jewels: j, best: s, edits: this.desk!.edits, undos: this.desk!.undos };
    into[l.id] = d;
    if (into === this.S.done && (!was || j.some((q, i) => q && !was.jewels[i]))) this.S.won[l.id] = this.desk!.save();
    this.S.plots[l.id] = this.desk!.save();
    this.store.touch();
    return { d, fresh: j.map((q, i) => q && !(was && was.jewels[i])), first: !was, score: s };
  }

  /** everything on the glass that follows something in the world */
  private chrome(dt: number) {
    const ui = this.ui,
      d = this.desk;
    this.uiT += dt;
    if (this.cine || this.photo) {
      ui.tag(null);
      ui.setRates([]);
      ui.ports([]);
      beltShow.value.x = 0;
      return;
    }
    beltShow.value.x += ((this.rates && d ? 1 : 0) - beltShow.value.x) * Math.min(1, dt * 8);
    if (d && this.view) {
      this.sockets();
      if (this.select && !this.hands.busy && !this.armed) {
        const q = this.tagOf(this.select);
        if (q) {
          const s = this.toScreen(q.x, q.y, q.z),
            e = d.ent(this.select),
            f = e && footprint(e),
            c = f && [-1, 1].flatMap((i) => [-1, 1].map((k) => this.toScreen(q.x + (i * f.w) / 2, 0, q.z + (k * f.h) / 2)));
          ui.tag(
            q.t,
            s.x,
            s.y,
            c ? [Math.min(...c.map((p) => p.x)), Math.max(...c.map((p) => p.x)), Math.max(...c.map((p) => p.y))] : undefined,
          );
        } else ui.tag(null);
      } else ui.tag(null);
      ui.setRates(this.rates ? this.figures(d.plot, dt) : []);
    } else {
      ui.setRates([]);
      ui.ports([]);
      if (!ui.titleOpen)
        this.labelled.forEach((i, k) => {
          const s = this.world.slots[i],
            n = this.stage.cssW < 620,
            up = n ? 0 : 1.9,
            p = this.stage.project(
              new THREE.Vector3(s.x - (this.turned && up ? s.w / 2 + up : 0), 0.5, s.z - (this.turned || !up ? 0 : s.h / 2 + up)),
            );
          ui.labelAt(
            k,
            p.x,
            p.y,
            p.z < 1 &&
              p.x > -80 &&
              p.x < this.stage.cssW + 80 &&
              p.y > 40 &&
              p.y < this.stage.cssH - 10 &&
              this.stage.at.dist < 190 &&
              this.stage.at.dist > 14,
          );
        });
    }
  }
  /** How much is on every belt, and how busy every machine is. The labels of belts slide along them out of each other's way:
      where to is only thought about when something has changed, or been come nearer to. From far off, or on a small glass, only
      what matters most is said, and smaller. */
  private figures(p: Plot, dt: number) {
    const T = this.stage.at,
      m = [-1, 1].map((q) => this.toScreen(p.w / 2 + q, 0, p.h / 2)),
      small = Math.hypot(m[0].x - m[1].x, m[0].y - m[1].y) < 46,
      k = (this.S.settings.scale || 1) * (small ? 0.86 : 1),
      S = this.seats;
    const L = p.links.filter((l) => l.path.len >= (small ? 1.9 : 1.4) && l.item),
      text = (l: Link) => (small ? fmt(l.flow || 0) : `${fmt(l.flow || 0)}/${l.cap}`),
      at = (l: Link, u: number) => {
        pointAt(l.path, l.path.len * u, PT);
        return this.toScreen(PT.x, 0.7, PT.z);
      },
      cls = small ? ' small' : '';
    const busy = p.ents
      .filter((e) => MACHINES[e.type].kind === 'machine' && !(small && (e.f || 0) > 0.995))
      .map((e) => {
        const s = this.toScreen(e.x, 0.4, e.z + footprint(e).h / 2 + 0.15);
        return { x: s.x, y: s.y, text: `${Math.round((e.f || 0) * 100)}%`, cls: 'mac' + cls };
      });
    const key = [
      small,
      L.map((l) => l.id + text(l).length + l.path.len.toFixed(1)).join(),
      Math.round(Math.log(T.dist) * 9),
      Math.round(T.pitch * 9),
      Math.round(T.yaw * 9),
      this.stage.cssW,
    ].join('|');
    if (key !== S.key) {
      S.key = key;
      const h = 21 * k,
        spots = L.map((l) =>
          [0, -h - 1, h + 1].flatMap((up) =>
            [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.12, 0.88]
              .filter((u) => u === 0.5 || Math.min(u, 1 - u) * l.path.len >= 0.55)
              .map((u) => ({ u, up })),
          ),
        );
      const got = spread(
        busy.map((b) => ({ x: b.x, y: b.y, w: (20 + b.text.length * 8) * k, h: 20 * k })),
        L.map((l, i) => ({
          w: (small ? 19 : 26) + (6 + text(l).length * 7.4) * k,
          h,
          at: spots[i].map(({ u, up }) => {
            const s = at(l, u);
            return { x: s.x, y: s.y + up, c: up ? 200 : 0 };
          }),
        })),
      );
      const was = S.at;
      S.at = new Map(
        L.map((l, i) => {
          const to = spots[i][got[i]],
            old = was.get(l.id);
          return [l.id, { to, u: old?.u ?? to.u, up: old?.up ?? to.up }];
        }),
      );
    }
    const e = Math.min(1, dt * 7);
    return [
      ...L.map((l) => {
        const q = S.at.get(l.id)!;
        q.u += (q.to.u - q.u) * e;
        q.up += (q.to.up - q.up) * e;
        const s = at(l, q.u);
        return {
          x: s.x,
          y: s.y + q.up,
          item: l.item,
          text: text(l),
          cls: ((l.flow || 0) >= (l.cap || 0) - 0.05 || rtOfLink(l).backed ? 'full' : '') + cls,
        };
      }),
      ...busy,
    ];
  }
  private seats: { key: string; at: Map<string, { to: { u: number; up: number }; u: number; up: number }> } = {
    key: '',
    at: new Map(),
  };
  /** which side of a folded page is which */
  private sockets() {
    const d = this.desk!,
      out: { x: number; y: number; text: string }[] = [],
      show = (e: Ent, def: Plot) => {
        const S = shares(def);
        if (S.length > 1)
          for (const q of boxPorts(e, d.plot)) {
            const a = (q.side * Math.PI) / 2,
              s = this.toScreen(q.x + Math.sin(a) * 0.55, 0.75, q.z - Math.cos(a) * 0.55);
            out.push({ x: s.x, y: s.y, text: q.way === 'in' ? 'in' : S[q.index] });
          }
      };
    for (const e of d.plot.ents)
      if (e.type === 'box' && e.id !== this.skip && (e.self || e.def?.golden)) show(e, e.self ? d.root : e.def!);
    for (const g of this.ghosts)
      if (g.type === 'box' && (g.self || g.def?.golden))
        show({ id: '', type: 'box', x: g.x, z: g.z, rot: g.rot, def: g.def, self: g.self } as Ent, g.self ? d.root : g.def!);
    /* and in a hint, which of the belts has to be a wide one */
    const plan = this.hint.size && d.level.tiers.length > 1 ? this.blueprint().plan : null;
    if (plan)
      for (const l of plan.links)
        if ((l.tier || 1) > 1) {
          pointAt(l.path, l.path.len * 0.5, PT);
          const s = this.toScreen(PT.x, 0.5, PT.z);
          out.push({ x: s.x, y: s.y, text: String(l.cap) });
        }
    this.ui.ports(out);
  }
  render(to: THREE.WebGLRenderTarget | null = null) {
    this.stage.render(to);
  }
  /** a picture, developed at any size */
  async still(w: number, h: number, type = 'image/png'): Promise<string> {
    const e = this.engine,
      st = this.stage,
      W = st.cssW,
      H = st.cssH,
      gl = e.gl,
      a = W / H;
    h = Math.round(w / a);
    const k = e.q;
    e.q = { ...k, dpr: 1, scale: 1 };
    gl.setPixelRatio?.(1);
    const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
    st.cssW = w;
    st.cssH = h;
    e.size(w, h, 1);
    st.render(t);
    st.render(t);
    const px = new Uint8Array(w * h * 4);
    gl.readRenderTargetPixels(t, 0, 0, w, h, px);
    gl.setRenderTarget(null);
    t.dispose();
    e.q = k;
    st.cssW = W;
    st.cssH = H;
    e.size(W, H);
    st.render();
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d')!,
      im = x.createImageData(w, h);
    for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    x.putImageData(im, 0, 0);
    return URL.createObjectURL(await new Promise<Blob>((r) => c.toBlob((b) => r(b!), type)));
  }
  resize(w: number, h: number) {
    this.stage.resize(w, h);
    this.ui.fitDials();
    if (this.desk && !this.cine) this.frame(0.2);
    this.ui.turned();
  }
}
const PT: Pt = { x: 0, y: 0, z: 0, tx: 0, tz: 1, slope: 0 };
const list = (a: string[]) => (a.length < 2 ? a[0] || '' : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
/** marks live on the page's own bells */
const rootOf = (d: Desk, e: Ent) => entById(d.root, e.id) || e;

/** the page with nothing on it */
export const ATELIER: Level = {
  id: 'atelier',
  world: 4,
  title: 'Atelier',
  w: 34,
  h: 21,
  nodes: [
    ['ore', 60, 3, 3],
    ['ore', 60, 3, 7],
    ['cuore', 60, 3, 12],
    ['sand', 50, 3, 16.5],
  ],
  bells: [
    ['escape', 10, 31, 3],
    ['bellows', 10, 31, 8],
    ['lens', 10, 31, 13],
    ['screw', 90, 31, 18],
  ],
  tray: [
    'drill',
    'furnace',
    'press',
    'mill',
    'lathe',
    'crucible',
    'tumbler',
    'bench:escape',
    'bench:bellows',
    'bench:lens',
    'box',
  ].map((s) => {
    const [type, recipe] = s.split(':');
    return { type: type as any, ...(recipe ? { recipe } : {}) };
  }),
  tiers: [1, 2, 3],
  boxes: true,
  solution: [],
};
