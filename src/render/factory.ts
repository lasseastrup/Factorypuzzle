/* A running plot, drawn. The simulation decides everything that happens; this decides what it looks
   like, by reading the clock and the queues and describing the scene again from nothing each frame.

   Boxes are drawn by calling the same function with a smaller matrix. So is a box that contains the
   plot it is standing on: the recursion simply stops when it gets smaller than a pixel. */

import * as THREE from 'three';
import { ITEMS, MACHINES, TURN, recipeOf, type ItemId } from '../sim/defs.ts';
import { flatten, solvePlot, type Solved } from '../sim/flatten.ts';
import { Transport, rtOfEnt, rtOfLink, type EntRT, type SimEvent } from '../sim/transport.ts';
import { buildPath, pointAt, type Path, type Pt } from '../model/path.ts';
import { boxPorts, footprint, type Ent, type Link, type Plot } from '../model/types.ts';
import { Batch, local, type PartDef } from './batch.ts';
import { BeltState, beltGeometry, beltMaterial, grade } from './belts.ts';
import { FX, type Particles } from './fx.ts';
import { Kit, MAT, P, glow } from './kit.ts';
import { drawMachine, partGeo, type Anim } from './machines.ts';
import { STYLES, pageMaterial, printPage, sharedSurf } from './page.ts';
import { dress } from './shade.ts';

const TAU = Math.PI * 2;
export const LAND_A = Math.PI / 4; // where on the rim things come down
export const TRAY = { s: 0.205, y: 0.105 },
  GOLDEN = { s: 8 / 13, y: 0.105 };
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/* ------------------------------------------------------------------------------- the shop */

let glowMat: THREE.Material | null = null,
  batchMat: THREE.Material | null = null,
  glassMat: THREE.Material | null = null;
function glowMaterial() {
  return (glowMat ||= new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {},
    vertexShader: `attribute vec4 iCol, iFx; attribute vec2 uv2; varying vec4 c; varying vec2 u; varying vec4 f; void main(){ c = iCol; u = uv2; f = iFx; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec4 c; varying vec2 u; varying vec4 f; void main(){ float a = c.a; if (f.x > .5) a *= smoothstep(1., .55, abs(u.x)); if (f.y > .5) a *= pow(max(1. - length(u), 0.), 2.); gl_FragColor = vec4(c.rgb * a, 1.); }`,
  }));
}
const flatGeo = (pos: number[], uv: number[], idx: number[]) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv2', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
};
function ringGeo(r0: number, r1: number, n = 64) {
  const p: number[] = [],
    u: number[] = [],
    ix: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU,
      s = Math.sin(a),
      c = Math.cos(a);
    p.push(s * r0, 0, c * r0, s * r1, 0, c * r1);
    u.push(-1, 0, 1, 0);
    if (i < n) {
      const k = i * 2;
      ix.push(k, k + 1, k + 3, k, k + 3, k + 2);
    }
  }
  return flatGeo(p, u, ix);
}
const FLAT: Record<string, () => THREE.BufferGeometry> = {
  'g.tri': () => flatGeo([0, 0, 0, 1, 0, 0, 0, 0, 1], [0, 0, 0, 0, 0, 0], [0, 2, 1]),
  'g.quad': () =>
    flatGeo([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], [-1, -1, 1, -1, 1, 1, -1, 1], [0, 2, 1, 0, 3, 2]),
  'g.ring': () => ringGeo(0.94, 1),
  'g.halo': () => ringGeo(0.7, 1.15),
  'g.beam': () => flatGeo([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], [-1, 0, 1, 0, 1, 0.9, -1, 0.9], [0, 1, 2, 0, 2, 3]),
};
const BITS: Record<string, (k: Kit) => void> = {
  jewel: (k) => {
    k.mat(glow(0xffffff, 1.6)).ball(0.055, 12, 6, 0, 1);
    k.mat(MAT.brass).turn(
      [
        [0, -0.01],
        [0.075, -0.01],
        [0.075, 0.012],
        [0.05, 0.02],
      ],
      16,
      0.005,
    );
  },
  bead: (k) => {
    k.mat(MAT.gold).ball(0.06, 12, 8);
  },
  handle: (k) => {
    k.mat(glow(0xffffff, 2)).ball(0.13, 16, 10);
  },
};

let boxMask: THREE.Texture | null = null,
  goldMask: THREE.Texture | null = null;
/** Everything one scene's factories are drawn with. */
export class Shop {
  batch: Batch;
  private own = new Map<string, PartDef>();
  private n = 0;
  /** what folded pages are printed on */
  style = 'void';
  gold: any = null;
  constructor() {
    this.batch = new Batch((k) => this.part(k));
  }
  private part(k: string): PartDef | null {
    const o = this.own.get(k);
    if (o) return o;
    if (FLAT[k]) return { geo: FLAT[k](), mat: glowMaterial(), shadow: false, order: 10 };
    if (k === 'box.page') {
      const plot = { w: 21, h: 13, ents: [], links: [], nodes: [], rocks: [], seq: 0 } as Plot;
      boxMask ||= printPage(plot, { margins: false }, 1024);
      const g = new THREE.PlaneGeometry(21, 13).rotateX(-Math.PI / 2).translate(10.5, 0, 6.5);
      return { geo: g, mat: pageMaterial(STYLES.box, boxMask, 21, 13, 0, 0, { batch: true }), shadow: false };
    }
    if (k === 'box.goldpage') {
      goldMask ||= printPage(
        {
          w: 21,
          h: 13,
          ents: [],
          links: [],
          nodes: [],
          rocks: [],
          seq: 0,
          golden: true,
          slot: { x: 17, z: 6.5, rot: 3 },
        } as Plot,
        { margins: false, golden: true, slot: false },
        2048,
      );
      const g = new THREE.PlaneGeometry(21, 13).rotateX(-Math.PI / 2).translate(10.5, 0, 6.5),
        mat = pageMaterial(STYLES[this.style] || STYLES.void, goldMask, 21, 13, 0, 0, { batch: true });
      this.gold = (mat as any).page;
      return { geo: g, mat, shadow: false };
    }
    if (k === 'box.glass') {
      glassMat ||= dress(
        new THREE.MeshStandardMaterial({
          color: 0x000000,
          roughness: 0.04,
          metalness: 0,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
        { batch: true, key: 'glass' },
      );
      return { geo: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat: glassMat, shadow: false, order: 9 };
    }
    const g = BITS[k]
      ? (() => {
          const q = new Kit();
          BITS[k](q);
          return q.geo();
        })()
      : partGeo(k);
    if (!g) return null;
    batchMat ||= dress(new THREE.MeshStandardMaterial({ vertexColors: true }), { surf: true, batch: true });
    return { geo: g, mat: batchMat };
  }
  /** lend the shop a part under a name of your own */
  lend(k: string, f: (k: Kit) => void) {
    if (!this.own.has(k)) {
      const q = new Kit();
      f(q);
      batchMat ||= dress(new THREE.MeshStandardMaterial({ vertexColors: true }), { surf: true, batch: true });
      this.own.set(k, { geo: q.geo(), mat: batchMat });
    }
    return k;
  }
  /** put one of everything that has a shader of its own on the shelf, before anybody asks for it */
  prime() {
    const st = new BeltState(),
      belt = beltGeometry([{ path: buildPath([0, 0, 1, 0]), tier: 1, i: 0 }]);
    this.batch.begin();
    for (const k of ['bead', 'g.quad', 'box.page', 'box.glass', this.adopt({ geo: belt, mat: beltMaterial(st) })])
      this.batch.draw(k, new THREE.Matrix4());
    this.batch.begin();
    this.batch.end();
  }
  adopt(d: PartDef): string {
    const k = 'own' + this.n++;
    this.own.set(k, d);
    return k;
  }
  /** what a part of your own is made of may still be wanted for the next one */
  release(k: string, all = true) {
    this.batch.drop(k);
    const d = this.own.get(k);
    if (d) {
      d.geo.dispose();
      if (all) d.mat.dispose();
      this.own.delete(k);
    }
  }
}

/* ------------------------------------------------------------------------------- one plot */

interface EV {
  spin: number;
  run: number;
  strokes: number;
  last: number;
  swing: number;
  hit: number;
  vane: number;
  vaneTo: number;
  sent: number[];
  m: THREE.Matrix4;
  s: number;
  done: number;
  flash: number;
  count: number;
  /** seconds since it was put down */
  land: number;
}
const views = new WeakMap<EntRT, EV>();
const viewOf = (rt: EntRT): EV => {
  let v = views.get(rt);
  if (!v)
    views.set(
      rt,
      (v = {
        spin: Math.random() * 6,
        run: 0,
        strokes: 0,
        last: rt.last,
        swing: 0,
        hit: -99,
        vane: 0,
        vaneTo: 0,
        sent: [],
        m: new THREE.Matrix4(),
        s: 1,
        done: 0,
        flash: 0,
        count: 0,
        land: 9,
      }),
    );
  return v;
};
interface Belts {
  key: string;
  mat: THREE.Material;
  paths: Path[];
  tiers: number[];
  state: BeltState;
  seen: number;
  scroll: Float32Array;
}

export interface Ghost {
  type: any;
  x: number;
  z: number;
  rot: number;
  item?: ItemId | null;
  def?: Plot | null;
  self?: boolean;
  ok: boolean;
  a?: number;
  blue?: boolean;
}
export interface DrawArgs {
  ppu: number; // pixels a metre covers at the plot
  hover?: string | null;
  select?: string | null;
  lit?: Map<string, number>; // belts to light up
  ghosts?: Ghost[];
  fx?: Particles | null;
  quiet?: boolean; // no overlays
  path?: string; // which plot is being worked on: '' or 'b3/'
  fresh?: Set<string> | null; // belts that are only being considered
  plan?: Plot | null; // belts that somebody else suggests
  skip?: string | null; // something drawn as a ghost instead
  glory?: number; // the page is finished: a little light on everything
}

const HUES = ['void', 'meadow', 'highlands', 'sea', 'snow', 'void', 'void'];
const pt: Pt = { x: 0, y: 0, z: 0, tx: 0, tz: 1, slope: 0 };
const m1 = new THREE.Matrix4(),
  m2 = new THREE.Matrix4(),
  m3 = new THREE.Matrix4(),
  v1 = new THREE.Vector3(),
  C = new THREE.Color();
const itemCol = new Map<string, [number, number, number]>();
export const colorOf = (i: ItemId | null | undefined): [number, number, number] => {
  if (!i) return [1, 0.8, 0.45];
  let c = itemCol.get(i);
  if (!c) {
    C.set(ITEMS[i].color as any);
    itemCol.set(i, (c = [C.r, C.g, C.b]));
  }
  return c;
};
/** things that leave a machine hot */
const HOT: Partial<Record<ItemId, number>> = {
  ingot: 0.62,
  cuingot: 0.62,
  glass: 0.55,
  slag: 0.6,
  plate: 0.2,
  rod: 0.32,
  pipe: 0.28,
};
/** They cool from the moment they are made, on however many belts, and also while they are standing still. */
export const heatOf = (item: ItemId, age: number) => (HOT[item] || 0) * clamp(1 - age / 3) ** 1.5;

export class PlotView {
  shop: Shop;
  plot: Plot;
  solved!: Solved;
  sim = new Transport();
  M = new THREE.Matrix4();
  inv = new THREE.Matrix4();
  scale = 1;
  private belts = new Map<string, Belts>();
  private frame = 0;
  furniture: THREE.Mesh | null = null;
  /** how many pages this page is itself inside of, for the ending; and whose paper they are on */
  outer = 0;
  hue = 0;
  private echo = 0;
  constructor(shop: Shop, plot: Plot, M: THREE.Matrix4, clock = 0) {
    this.shop = shop;
    this.plot = plot;
    this.sim.t = clock;
    this.place(M);
    this.set(plot);
  }
  place(M: THREE.Matrix4) {
    this.M.copy(M);
    this.inv.copy(M).invert();
    this.scale = v1.setFromMatrixColumn(M, 0).length();
  }
  /** it has just been put down */
  drop(e: Ent) {
    viewOf(rtOfEnt(e)).land = 0;
  }
  toLocal(p: THREE.Vector3) {
    return p.applyMatrix4(this.inv);
  }
  toWorld(x: number, y: number, z: number, out = new THREE.Vector3()) {
    return out.set(x, y, z).applyMatrix4(this.M);
  }

  /** adopt a new state of affairs */
  set(plot: Plot): Solved {
    this.plot = plot;
    let flat;
    try {
      flat = flatten(plot);
    } catch {
      flat = undefined;
    }
    this.solved = solvePlot(plot, { flat });
    if (flat) this.sim.load(flat);
    return this.solved;
  }
  step(dt: number, fx?: Particles | null) {
    this.sim.step(dt);
    for (const e of this.sim.events) this.react(e, fx || null);
    this.life(this.plot, dt, 0);
  }
  /** animation state that outlives a frame */
  private life(p: Plot, dt: number, depth: number) {
    for (const e of p.ents) {
      const rt = rtOfEnt(e),
        v = viewOf(rt);
      v.run += (clamp(rt.duty * 1.05) - v.run) * Math.min(1, dt * 3.2);
      v.spin += dt * v.run;
      v.flash *= Math.exp(-dt * 6);
      v.land += dt;
      if (e.type === 'junction') {
        const outs = p.links.filter((l) => l.from === e.id);
        outs.forEach((l, i) => {
          const s = rtOfLink(l).sent;
          if (v.sent[i] != null && s > v.sent[i]) {
            v.vaneTo = Math.atan2(l.path.tx[0], l.path.tz[0]);
            v.flash = 1;
          }
          v.sent[i] = s;
        });
        let d = v.vaneTo - v.vane;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        v.vane += d * Math.min(1, dt * 22);
      }
      if (e.type === 'box' && e.def && !e.self && depth < 6) this.life(e.def, dt, depth + 1);
    }
  }
  private react(e: SimEvent, fx: Particles | null) {
    const rt = rtOfEnt(e.ent),
      v = viewOf(rt);
    if (e.k === 'strike') {
      v.strokes++;
      v.flash = 1;
      if (fx && v.s > 0.12) this.sparks(e, v, fx);
    }
    if (e.k === 'drop') {
      /* seen when it lands */
    }
  }
  private sparks(e: Extract<SimEvent, { k: 'strike' }>, v: EV, fx: Particles) {
    const s = v.s,
      at = (x: number, y: number, z: number) => v1.set(x, y, z).applyMatrix4(v.m),
      R = Math.random,
      q = (k: number) => (R() - 0.5) * 2 * k * s;
    const smoke = (x: number, y: number, z: number, n: number, size: number, c: number, a: number, up = 0.9) => {
      at(x, y, z);
      /* one long breath: the first of it goes fastest and furthest, the last hangs about */
      for (let i = 0; i < n; i++) {
        const u = n > 1 ? 1 - i / (n - 1) : 0.4;
        fx.add(
          FX.smoke,
          v1.x + q(0.04),
          v1.y,
          v1.z + q(0.04),
          q(0.07) + 0.2 * s,
          up * s * (0.55 + 0.85 * u + R() * 0.2),
          q(0.07),
          size * s * (0.75 + 0.4 * u + R() * 0.25),
          1.9 + u * 0.9 + R() * 1.1,
          c,
          c * 0.98,
          c * 0.95,
          a * (0.6 + 0.4 * u),
          { grow: 2.7, drag: 0.7, wait: (1 - u) * 0.12 * n },
        );
      }
    };
    const spray = (x: number, y: number, z: number, n: number, sp: number, r: number, g: number, b: number) => {
      at(x, y, z);
      for (let i = 0; i < n; i++) {
        const a = R() * TAU,
          u = sp * (0.4 + R());
        fx.add(
          FX.spark,
          v1.x,
          v1.y,
          v1.z,
          Math.cos(a) * u * s,
          (0.6 + R() * 1.7) * s,
          Math.sin(a) * u * s,
          0.035 * s,
          0.25 + R() * 0.35,
          r,
          g,
          b,
          1,
          { gravity: 7 * s, drag: 0.6 },
        );
      }
    };
    switch (e.ent.type) {
      case 'furnace':
        smoke(0, 2.3, 0, 6, 0.2, 0.84, 0.55, 1.15);
        break;
      case 'press':
        spray(0, 0.66, 0, 7, 1.6, 9, 5.5, 2);
        break;
      case 'drill':
        smoke(0, 0.3, 0, 3, 0.17, 0.52, 0.34, 0.35);
        break;
      case 'crucible':
        spray(0, 0.5, 0.9, 5, 0.9, 11, 5, 1.2);
        smoke(0, 1.9, -0.18, 4, 0.24, 0.88, 0.32, 0.8);
        break;
      case 'bench':
        at(0, 0.85, 0);
        fx.add(FX.glint, v1.x, v1.y, v1.z, 0, 0, 0, 0.42 * s, 0.35, 2.2, 1.7, 0.9, 1);
        break;
      case 'loom':
        at(0, 1.3, 0);
        for (let i = 0; i < 6; i++)
          fx.add(
            FX.glint,
            v1.x + q(0.4),
            v1.y + q(0.4),
            v1.z + q(0.4),
            q(0.5),
            0.5 * s,
            q(0.5),
            0.12 * s,
            0.9,
            1.6,
            1.2,
            2.4,
            1,
            { drag: 1 },
          );
        break;
      case 'lathe':
        spray(0.1, 0.9, 0.2, 2, 0.8, 7, 5, 2.4);
        break;
    }
  }

  /* ------------------------------------------------------------------------ drawing */

  draw(o: DrawArgs) {
    this.frame++;
    if (this.outer > 0) this.outward(o);
    else this.plotAt(this.plot, this.M, 1, '', o, !o.path, 0);
    if (o.ghosts?.length) {
      this.G.copy(o.path ? this.frameOf(o.path.split('/').filter(Boolean)) : this.M);
      for (const g of o.ghosts) this.ghost(g, o);
    }
    /* throw away belts nobody drew */
    for (const [k, b] of this.belts)
      if (b.seen < this.frame - 2) {
        this.forget(b);
        this.belts.delete(k);
      }
  }

  /** the same page, inside itself in both directions */
  private outward(o: DrawArgs) {
    const box = this.plot.ents.find((e) => e.self);
    if (!box) {
      this.plotAt(this.plot, this.M, 1, '', o, true, 0);
      return;
    }
    const T = this.frameOf([box.id]).premultiply(this.M.clone().invert()).invert(),
      M = this.M.clone();
    let s = 1;
    for (let i = 0; i < this.outer; i++) {
      M.multiply(T);
      s /= GOLDEN.s;
    }
    this.shop.batch.draw('box.goldpage', M);
    this.plotAt(this.plot, M, s, '', o, false, 0);
    const G = this.shop.gold;
    if (G) {
      const L = HUES,
        i = Math.min(L.length - 2, Math.floor(this.hue)),
        f = this.hue - i,
        a = STYLES[L[i]],
        b = STYLES[L[i + 1]],
        mix = (u: any, x: number, y: number) => {
          u.value.setHex(x).lerp(C.setHex(y), f);
        };
      mix(G.uP1, a.paper, b.paper);
      mix(G.uP2, a.paper2, b.paper2);
      mix(G.uInk, a.ink, b.ink);
      mix(G.uGold, a.gold, b.gold);
      G.uPg.value.set(
        a.rough + (b.rough - a.rough) * f,
        a.metal + (b.metal - a.metal) * f,
        a.inkGlow + (b.inkGlow - a.inkGlow) * f,
        a.goldGlow + (b.goldGlow - a.goldGlow) * f,
      );
    }
  }

  private forget(b: Belts) {
    this.shop.release(b.key);
    b.state.tex.dispose();
  }
  private beltsOf(p: Plot, path: string): Belts | null {
    if (!p.links.length) return null;
    let b = this.belts.get(path);
    const same =
      b && b.paths.length === p.links.length && p.links.every((l, i) => b!.paths[i] === l.path && b!.tiers[i] === (l.tier || 1));
    if (!same) {
      /* the shape is new; what it is made of stays, and so does how far each belt had got */
      const old = b,
        state = old?.state || new BeltState(),
        mat = old?.mat || beltMaterial(state),
        bare = (id: string | null) => {
          const e = p.ents.find((q) => q.id === id);
          return !e || e.type === 'bell';
        },
        geo = beltGeometry(p.links.map((l, i) => ({ path: l.path, tier: l.tier || 1, i, bare: [bare(l.from), bare(l.to)] })));
      if (old) this.shop.release(old.key, false);
      b = {
        key: this.shop.adopt({ geo, mat }),
        mat,
        paths: p.links.map((l) => l.path),
        tiers: p.links.map((l) => l.tier || 1),
        state,
        seen: this.frame,
        scroll: Float32Array.from(p.links, (l, i) => old?.scroll[path === '?' ? i : old.paths.indexOf(l.path)] || 0),
      };
      this.belts.set(path, b);
    }
    b!.seen = this.frame;
    return b!;
  }

  private plotAt(p: Plot, M: THREE.Matrix4, s: number, path: string, o: DrawArgs, top: boolean, deep: number) {
    const B = this.shop.batch,
      px = o.ppu * s;
    /* belts */
    const bs = this.beltsOf(p, path);
    if (bs) {
      p.links.forEach((l, i) => {
        const v = [1.5, 2.25, 3][(l.tier || 1) - 1] || 1.5,
          hot = top ? o.lit?.get(l.id) || 0 : 0,
          stuck = rtOfLink(l).backed ? 0.25 : 1;
        bs.scroll[i] = (bs.scroll[i] + v * stuck * (this.dtDraw || 0)) % 64;
        bs.state.set(
          i,
          bs.scroll[i],
          Math.max(hot, top ? (o.select === l.id ? 1 : o.hover === l.id ? 0.55 : 0) : 0),
          (l.flow || 0) / (l.cap || 60),
          top && o.fresh?.has(l.id) ? 1 : 0,
        );
      });
      bs.state.flush();
      B.draw(bs.key, M);
    }
    if (top && o.plan) {
      const hs = this.beltsOf(o.plan, '?');
      if (hs) {
        o.plan.links.forEach((_, i) => {
          hs.scroll[i] = (hs.scroll[i] + 1.5 * (this.dtDraw || 0)) % 64;
          hs.state.set(i, hs.scroll[i], 0.6, 0, 1);
        });
        hs.state.flush();
        B.draw(hs.key, local(m3, M, 0, 0.04, 0));
      }
    }
    /* what is riding on them */
    if (px > 3.2) for (const l of p.links) this.riders(l, M, o, top);
    for (const e of p.ents) if (!(top && o.skip === e.id)) this.ent(e, p, M, s, path, o, top, deep);
    if (px > 5) for (const l of p.links) this.hoods(l, p, M);
  }
  /** set by the caller: how much time this frame covers */
  dtDraw = 0;

  private riders(l: Link, M: THREE.Matrix4, o: DrawArgs, top: boolean) {
    const rt = rtOfLink(l);
    if (!rt.item || !rt.it.length) return;
    const B = this.shop.batch,
      item = rt.item,
      key = 'item.' + item,
      big = item === 'ore' || item === 'cuore' ? 1.15 : 1.3;
    const lit = top ? o.lit?.get(l.id) || 0 : 0;
    for (let i = 0; i < rt.it.length; i++) {
      const pos = rt.it[i];
      if (pos < 0) continue;
      pointAt(l.path, Math.min(pos, l.path.len), pt);
      local(m1, M, pt.x, pt.y + 0.012, pt.z, -Math.atan(pt.slope), Math.atan2(pt.tx, pt.tz), 0, big);
      B.draw(key, m1, 1, 1, 1, 1, heatOf(item, this.sim.t - rt.born[i]), lit * 0.6);
    }
  }
  private hoods(l: Link, p: Plot, M: THREE.Matrix4) {
    const B = this.shop.batch,
      k = l.path,
      a = p.ents.find((e) => e.id === l.from),
      b = p.ents.find((e) => e.id === l.to),
      g = grade(l.tier),
      w = (g[0] + g[1] * 2) / 0.73;
    if (a && MACHINES[a.type].kind !== 'junction' && a.type !== 'bell') {
      local(m1, M, k.x[0] - k.tx[0] * 0.12, 0, k.z[0] - k.tz[0] * 0.12, 0, Math.atan2(k.tx[0], k.tz[0]), 0, w, 1, 1);
      B.draw('hood', m1);
    }
    const n = k.n - 1;
    if (b && MACHINES[b.type].kind !== 'junction' && b.type !== 'bell') {
      local(m1, M, k.x[n] + k.tx[n] * 0.12, 0, k.z[n] + k.tz[n] * 0.12, 0, Math.atan2(-k.tx[n], -k.tz[n]), 0, w, 1, 1);
      B.draw('hood', m1);
    }
  }

  private anim(e: Ent, rt: EntRT, v: EV): Anim {
    const r = recipeOf(e.type, e.recipe),
      out = r ? (Object.keys(r.out)[0] as ItemId) : e.item || null,
      rate = r ? r.out[out!]! : e.rate || 60,
      T = 60 / rate;
    const t = this.sim.t,
      left = rt.next - t,
      ph = rt.run && Number.isFinite(left) ? clamp(1 - left / T) : v.run > 0.05 ? 0.4 : 0;
    return {
      t,
      ph,
      since: t - rt.last,
      period: T,
      run: v.run,
      spin: v.spin * (e.type === 'mill' || e.type === 'lathe' ? 1 : 1),
      seed: (e.x * 3.7 + e.z * 1.9) % 7,
      f: e.f ?? 0,
      item: out,
      strokes: v.strokes,
    };
  }

  private ent(e: Ent, p: Plot, M: THREE.Matrix4, s: number, path: string, o: DrawArgs, top: boolean, deep: number) {
    const B = this.shop.batch,
      rt = rtOfEnt(e),
      v = viewOf(rt),
      px = o.ppu * s;
    let y = 0,
      tall = 1,
      wide = 1;
    if (v.land < 0.8) {
      /* it has some weight */
      const u = v.land - 0.07;
      if (u < 0) {
        y = 0.55 * (1 - (v.land / 0.07) ** 2);
        tall = 1.06;
        wide = 0.97;
      } else {
        const q = Math.exp(-u * 8) * Math.cos(u * 25);
        tall = 1 - 0.2 * q;
        wide = 1 + 0.1 * q;
      }
    }
    local(m2, M, e.x, y, e.z, 0, (e.rot * Math.PI) / 2, 0, wide, tall, wide);
    if (!this.echo) {
      v.m.copy(m2);
      v.s = s * this.scale;
    }
    const rim = top ? (o.hover === e.id ? 0.75 : 0) + (o.select === e.id ? 1.1 : 0) : 0;
    if (px < 1.2) return;
    const kind = MACHINES[e.type].kind;
    if (kind === 'junction') {
      B.draw('fork', m2, 1, 1, 1, 1, 0, rim, 0);
      local(m1, m2, 0, 0.345, 0, 0, v.vane - (e.rot * Math.PI) / 2, 0);
      B.draw('fork.vane', m1, 1, 1, 1, 1, 0, rim, 0.35 * v.flash);
      return;
    }
    if (kind === 'term') {
      const w = e.wall != null ? e.wall : e.type === 'termIn' ? 3 : 1;
      local(m2, M, e.x, 0, e.z, 0, (((w + 2) % 4) * Math.PI) / 2, 0);
      if (!this.echo) v.m.copy(m2);
      B.draw('term', m2, 1, 1, 1, 1, 0, rim);
      return;
    }
    if (e.type === 'bell') {
      this.bell(e, s, rt, v, o, rim);
      return;
    }
    if (e.type === 'box') {
      this.box(e, p, m2.clone(), s, path, o, deep, rim);
      return;
    }
    if (e.type === 'source' && e.item && (e.item === 'escape' || e.item === 'bellows' || e.item === 'lens') && e.fixed) {
      B.draw('dome.base', m2, 1, 1, 1, 1, 0, rim);
      B.draw('dome.' + e.item, m2, 1, 1, 1, 1, 0, 0, 0.12 * v.flash);
      local(m1, m2, 0, 0.28, 0);
      B.draw('dome.glass', m1);
    } else {
      const a = this.anim(e, rt, v);
      a.rim = rim;
      const dead = e.state === 'idle' || e.state === 'stopped';
      if (dead) {
        a.r = a.g = 0.8;
        a.b = 0.82;
      }
      drawMachine(B, e.type, m2, a);
      if (e.type === 'source') {
        local(m1, m2, 0, 0.62 + 0.03 * Math.sin(this.sim.t * 1.6), 0, 0, this.sim.t * 0.5, 0, 1.6);
        B.draw('item.' + e.item, m1);
      }
    }
    if (MACHINES[e.type].cost && px > 9) {
      const f = MACHINES[e.type],
        st = e.state,
        bl = 0.5 + 0.5 * Math.sin(this.sim.t * 5);
      const c =
        st === 'running'
          ? [0.25, 1, 0.45, 1]
          : st === 'starved' || st === 'throttled'
            ? [1.3, 0.62, 0.05, 0.5 + bl]
            : st === 'blocked'
              ? [1.6, 0.1, 0.06, 0.5 + bl]
              : [0.12, 0.13, 0.15, 0.3];
      local(m1, m2, -f.w / 2 + 0.17, 0.165, f.h / 2 - 0.17);
      B.draw('jewel', m1, c[0] * c[3], c[1] * c[3], c[2] * c[3]);
    }
  }

  private box(e: Ent, p: Plot, m: THREE.Matrix4, s: number, path: string, o: DrawArgs, deep: number, rim: number) {
    const B = this.shop.batch,
      gold = e.self || (e.def as Plot)?.golden,
      k = gold ? GOLDEN : TRAY,
      def = e.self ? p : e.def,
      px = o.ppu * s;
    B.draw(gold ? 'box.gold' : 'box', m, 1, 1, 1, 1, 0, rim);
    if (px > 5)
      for (const q of boxPorts(e, p)) {
        /* rate pips above each way through */
        const share = this.pips(e, p, q.index, q.way),
          a = (q.side - e.rot + 4) % 4,
          yaw = (a * Math.PI) / 2;
        const lx = q.x - e.x,
          lz = q.z - e.z,
          c = Math.cos((-e.rot * Math.PI) / 2),
          n = Math.sin((-e.rot * Math.PI) / 2),
          X = lx * c + lz * n,
          Z = -lx * n + lz * c;
        if (q.way === 'out' && share > 0)
          for (let i = 0; i < share; i++) {
            local(m1, m, X, 0.92, Z, 0, yaw, 0);
            local(m3, m1, (i - (share - 1) / 2) * 0.17, 0, 0.02);
            B.draw('bead', m3, 1, 1, 1, 1, 0, 0, 0.25);
          }
      }
    if (!def) return;
    const inner = k.s;
    if (px * inner < 0.55 || deep > 24) return;
    local(m3, m, (-def.w / 2) * inner, k.y, (-def.h / 2) * inner, 0, 0, 0, inner);
    const I = m3.clone();
    if (def.w === 21 && def.h === 13) B.draw(gold ? 'box.goldpage' : 'box.page', I);
    if (e.self) this.echo++;
    this.plotAt(def as Plot, I, s * inner, path + e.id + '/', o, o.path === path + e.id + '/', deep + 1);
    if (e.self) this.echo--;
    if (!gold && px > 8 && !o.path?.startsWith(path + e.id + '/')) {
      local(m1, m, 0, 0.43, 0, 0, 0, 0, 4.7, 1, 2.7);
      B.draw('box.glass', m1);
    }
  }
  private pips(e: Ent, p: Plot, i: number, way: string) {
    const d = (e.self ? p : e.def) as Plot | null;
    if (!d || way !== 'out' || e.self) return 0;
    const b = d.ents.filter((x) => x.type === 'bell').sort((x, y) => (x.index || 0) - (y.index || 0));
    if (b.length < 2) return 0;
    const g = (a: number, c: number): number => (c ? g(c, a % c) : a),
      n = b.reduce((a, x) => g(a, Math.round(x.rate || 0)), 0);
    return n ? Math.min(8, Math.round((b[i]?.rate || 0) / n)) : 0;
  }

  /* A dial turns once in twelve seconds beneath a fixed point; whatever lands leaves a mark. Regular
     deliveries draw a regular polygon, and nothing else does. */
  private bell(e: Ent, s: number, rt: EntRT, v: EV, o: DrawArgs, rim: number) {
    const B = this.shop.batch,
      t = this.sim.t,
      px = o.ppu * s,
      item = e.item || null,
      col = colorOf(item);
    B.draw('bell.base', m2, 1, 1, 1, 1, 0, rim);
    B.draw('bell.post', m2);
    local(m1, m2, 0, 0, 0, 0, LAND_A, 0);
    B.draw('bell.arm', m1, 1, 1, 1, 1, 0, rim);
    const turn = -(t / TURN) * TAU;
    local(m1, m2, 0, 0.13, 0, 0, turn, 0);
    B.draw('bell.dial', m1);
    const N = Math.max(1, Math.round((e.rate || 30) / 5)),
      R = 1.06,
      y = 0.2,
      marks = rt.marks;
    const base = m2.clone();
    let lit = 0,
      lastHit = -99;
    const angle = (at: number) => LAND_A - ((t - at) / TURN) * TAU;
    if (e.free) {
      /* no beat at all: a sunflower */
      let k = 0;
      for (let i = marks.length - 1; i >= 0; i--) {
        const m = marks[i];
        if (m.t > t) continue;
        const age = k + clamp((t - m.t) * 3),
          r = Math.min(1.26, 0.38 + 0.056 * Math.sqrt(age) * 1.05),
          a = m.n * 2.399963229728653;
        k++;
        lastHit = Math.max(lastHit, m.t);
        if (r > 1.25) continue;
        local(m1, base, Math.sin(a) * r, y - 0.015, Math.cos(a) * r, 0, 0, 0, 0.75 + 0.5 * Math.exp(-(t - m.t) * 2));
        B.draw('bell.pin', m1, 1, 1, 1, 1, 0, 0, 0.35 + 2.5 * Math.exp(-(t - m.t) * 1.6));
        lit++;
      }
    } else {
      const seen: { a: number; at: number }[] = [];
      for (const m of marks)
        if (!m.extra && m.t <= t && m.t > t - TURN - 0.4) {
          seen.push({ a: angle(m.t), at: m.t });
          if (m.t > t - TURN + 1e-3) lit++;
          lastHit = Math.max(lastHit, m.t);
        }
      const whole = lit >= N,
        glory = v.done;
      if (!this.echo) v.done += ((whole ? 1 : 0) - v.done) * 0.06;
      v.count = lit;
      for (let i = 0; i < seen.length; i++) {
        const q = seen[i],
          age = t - q.at,
          old = clamp((q.at - (t - TURN - 0.4)) / 0.9),
          hit = Math.exp(-age * 3.2);
        if (px > 4) {
          local(m1, base, Math.sin(q.a) * R, y - 0.02, Math.cos(q.a) * R, 0, 0, 0, (1.05 + hit) * old);
          B.draw('bell.pin', m1, 1, 1, 1, 1, 0, 0, 0.3 + 3 * hit + glory * 0.8);
        }
        const nx = i + 1 < seen.length ? seen[i + 1] : whole ? seen.find((z) => z.at > t - TURN + 1e-3) || seen[0] : null;
        if (nx && nx !== q)
          this.chord(
            base,
            q.a,
            nx.a,
            R,
            y,
            old * (0.75 + 0.9 * glory + 1.6 * Math.exp(-(t - lastHit) * 4)),
            col,
            0.03 / Math.max(0.35, Math.min(1, px / 16)),
            glory * old * (0.16 + 0.3 * Math.exp(-(t - lastHit) * 2.4)),
          );
      }
    }
    /* waiting its turn, then up and over */
    if (px > 3.2) {
      const q = marks.filter((m) => m.t > t),
        wait = new Map<any, number>();
      for (const m of q) {
        const l = m.link as Link,
          n = l.path.n - 1,
          ex = l.path.x[n] - e.x,
          ez = l.path.z[n] - e.z,
          a0 = Math.atan2(ex, ez),
          i = wait.get(l) || 0;
        wait.set(l, i + 1);
        const fly = Math.min(0.45, m.t - m.at),
          u = clamp(1 - (m.t - t) / fly),
          slot = a0 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.27,
          sx = Math.sin(slot) * 1.42,
          sz = Math.cos(slot) * 1.42;
        const lx = Math.sin(LAND_A) * R * (m.extra ? 0.75 : 1),
          lz = Math.cos(LAND_A) * R * (m.extra ? 0.75 : 1),
          arc = Math.sin(u * Math.PI) * 0.75,
          X = sx + (lx - sx) * u,
          Z = sz + (lz - sz) * u,
          k = clamp((t - m.at) / 0.12 + 0.3);
        local(m1, base, X, 0.3 + arc - 0.1 * u, Z, u * 5, slot + u * 3, 0, 1.15 * (1 - 0.35 * u) * k);
        if (item) B.draw('item.' + m.item, m1, 1, 1, 1, 1, heatOf(m.item, t - m.born), 0, 0.15 * u);
      }
    }
    /* the bell answers */
    const since = t - lastHit,
      hit = since < 6 ? Math.exp(-since * 2.1) : 0,
      sw = 0.24 * hit * Math.sin(since * 9.2);
    local(m1, base, 0, 1.24, 0, sw * 0.7, 0, sw);
    local(m3, m1, 0, -0.74, 0);
    B.draw('bell.bell', m3, 1, 1, 1, 1, 0, rim, 0.28 * hit * hit + 0.12 * v.done);
    if (!o.quiet && since < 1.1 && px > 6) {
      const r = 1.5 + since * 1.8;
      local(m1, base, 0, 0.03, 0, 0, 0, 0, r, 1, r);
      const a = (1 - since / 1.1) ** 2 * 0.8;
      B.draw('g.ring', m1, col[0] + 0.3, col[1] + 0.25, col[2] + 0.2, a);
    }
    if (v.hit !== lastHit && since < 0.1) {
      v.hit = lastHit;
      if (o.fx && v.s > 0.1 && !this.echo) {
        v1.set(Math.sin(LAND_A) * R, y + 0.08, Math.cos(LAND_A) * R).applyMatrix4(base);
        o.fx.add(
          FX.glint,
          v1.x,
          v1.y,
          v1.z,
          0,
          0,
          0,
          0.75 * v.s,
          0.4,
          2.6 * (col[0] + 0.4),
          2.2 * (col[1] + 0.35),
          1.8 * (col[2] + 0.2),
          1,
        );
      }
    }
  }
  private chord(
    m: THREE.Matrix4,
    a: number,
    b: number,
    R: number,
    y: number,
    e: number,
    c: [number, number, number],
    w: number,
    fill: number,
  ) {
    const ax = Math.sin(a) * R,
      az = Math.cos(a) * R,
      bx = Math.sin(b) * R,
      bz = Math.cos(b) * R,
      l = Math.hypot(bx - ax, bz - az);
    if (l < 0.02) return;
    local(m1, m, (ax + bx) / 2, y + 0.012, (az + bz) / 2, 0, Math.atan2(bx - ax, bz - az), 0, w * 2, 1, l);
    const r = 0.55 + c[0] * 0.75,
      g = 0.42 + c[1] * 0.7,
      k = 0.2 + c[2] * 0.7;
    this.shop.batch.draw('g.quad', m1, r, g, k, e * 1.7, 1);
    if (fill > 0.005) {
      m3.set(ax, 0, bx, 0, 0, 1, 0, y + 0.006, az, 0, bz, 0, 0, 0, 0, 1);
      m1.multiplyMatrices(m, m3);
      this.shop.batch.draw('g.tri', m1, r, g, k, fill);
    }
  }

  /* ------------------------------------------------------------------------ not there yet */

  private ghost(g: Ghost, o: DrawArgs) {
    const B = this.shop.batch,
      a = g.a ?? 1,
      e = { type: g.type, rot: g.rot, def: g.def, self: g.self } as Ent;
    local(m2, this.G, g.x, 0.02, g.z, 0, (g.rot * Math.PI) / 2, 0);
    const c = g.blue ? [0.35, 0.75, 1.2] : g.ok ? [0.75, 0.95, 1.1] : [1.4, 0.28, 0.2],
      pulse = 0.75 + 0.25 * Math.sin(this.sim.t * 5);
    const an: Anim = {
      t: this.sim.t,
      ph: 0,
      since: 99,
      period: 1,
      run: 0,
      spin: 0,
      seed: 0,
      f: 0,
      item: g.item,
      rim: (g.ok ? 0.5 : 1.1) * pulse * a,
      r: c[0],
      g: c[1],
      b: c[2],
    };
    if (g.blue) {
      B.veil = 0.5;
      an.r = an.g = an.b = 1;
      an.rim = 0;
    }
    if (g.type === 'box') {
      const gold = !!g.self || !!g.def?.golden,
        k = gold ? GOLDEN : TRAY,
        d = g.self ? this.plot : g.def;
      B.draw(gold ? 'box.gold' : 'box', m2, c[0], c[1], c[2], 1, 0, an.rim);
      /* with what is in it, so that it can be told from any other */
      if (d && d.w === 21 && d.h === 13) {
        B.draw(gold ? 'box.goldpage' : 'box.page', local(m3, m2, -10.5 * k.s, k.y, -6.5 * k.s, 0, 0, 0, k.s));
        if (d.ents.length) {
          this.echo++;
          this.plotAt(d, m3.clone(), k.s, `ghost${g.blue ? '+' : ''}/`, { ppu: o.ppu, quiet: true }, false, g.self ? 22 : 1);
          this.echo--;
        }
      }
      local(m2, this.G, g.x, 0.02, g.z, 0, (g.rot * Math.PI) / 2, 0);
    } else if (g.type === 'junction') B.draw('fork', m2, c[0], c[1], c[2], 1, 0, an.rim);
    else drawMachine(B, g.type, m2, an);
    B.veil = 1;
    const f = footprint(e);
    this.frameRect(g.x, g.z, f.w, f.h, g.blue ? [0.3, 0.8, 1.4] : g.ok ? [0.9, 0.75, 0.4] : [1.6, 0.2, 0.12], 0.9 * a);
  }
  /** a bright outline on the page */
  frameRect(x: number, z: number, w: number, h: number, c: number[], a: number) {
    const B = this.shop.batch,
      l = 0.07,
      y = 0.03;
    for (const [X, Z, W, H] of [
      [x, z - h / 2, w + l, l],
      [x, z + h / 2, w + l, l],
      [x - w / 2, z, l, h - l],
      [x + w / 2, z, l, h - l],
    ]) {
      local(m1, this.G, X, y, Z, 0, 0, 0, W, 1, H);
      B.draw('g.quad', m1, c[0], c[1], c[2], a);
    }
  }
  ringAt(x: number, y: number, z: number, r: number, c: number[], a: number) {
    local(m1, this.G, x, y, z, 0, 0, 0, r, 1, r);
    this.shop.batch.draw('g.ring', m1, c[0], c[1], c[2], a);
  }
  /** a soft light lying on the page, and past the edge of it */
  glowStrip(x: number, z: number, hw: number, hh: number, c: number[]) {
    local(m1, this.G, x, 0.03, z, 0, 0, 0, hw * 2.6, 1, hh * 3.4);
    this.shop.batch.draw('g.quad', m1, c[0], c[1], c[2], 1, 0, 1);
  }
  beam(x: number, z: number, w: number, h: number, c: number[], a: number, yaw = 0) {
    for (const q of [0, Math.PI / 2]) {
      local(m1, this.G, x, 0.02, z, 0, yaw + q, 0, w, h, w);
      this.shop.batch.draw('g.beam', m1, c[0], c[1], c[2], a, 1, 1);
    }
  }

  /** the frame overlays are drawn in */
  G = new THREE.Matrix4();
  /** the frame of a plot inside a box inside a box */
  frameOf(path: string[], out = new THREE.Matrix4()): THREE.Matrix4 {
    out.copy(this.M);
    let p: Plot = this.plot;
    for (const id of path) {
      const e = p.ents.find((x) => x.id === id);
      if (!e || e.type !== 'box') break;
      const def = (e.self ? p : e.def) as Plot | null;
      if (!def) break;
      const k = e.self || def.golden ? GOLDEN : TRAY;
      local(out, out, e.x, 0, e.z, 0, (e.rot * Math.PI) / 2, 0);
      local(out, out, (-def.w / 2) * k.s, k.y, (-def.h / 2) * k.s, 0, 0, 0, k.s);
      p = def;
    }
    return out;
  }
  /** where in the world an entity is, `up` metres above its base */
  anchor(e: Ent, up = 0) {
    return this.toWorld(e.x, up, e.z);
  }
  matrixOf(e: Ent) {
    return viewOf(rtOfEnt(e)).m;
  }
  /** how many strokes of the dial are filled just now */
  litOf(e: Ent) {
    const t = this.sim.t,
      m = rtOfEnt(e).marks;
    let n = 0;
    for (let i = m.length - 1; i >= 0; i--) {
      if (m[i].t <= t - TURN + 1e-3) break;
      if (m[i].t <= t && !m[i].extra) n++;
    }
    return n;
  }
  dispose() {
    for (const b of this.belts.values()) this.forget(b);
    this.belts.clear();
    if (this.furniture) {
      this.furniture.geometry.dispose();
      this.furniture.removeFromParent();
    }
  }

  /** seams, stones and whatever else the page was laid around */
  furnish(world: string): THREE.Mesh {
    const k = new Kit(),
      p = this.plot;
    for (const n of p.nodes) seam(k, n.x, n.z, n.item);
    for (const r of p.rocks) obstacle(k, r, world);
    const m = new THREE.Mesh(k.pos.length ? k.geo() : new THREE.BufferGeometry(), sharedSurf());
    m.castShadow = m.receiveShadow = true;
    m.visible = k.pos.length > 0;
    m.matrixAutoUpdate = false;
    m.matrix.copy(this.M);
    m.matrixWorldNeedsUpdate = true;
    this.furniture = m;
    return m;
  }
}

const rnd = (x: number, z: number, i: number) => {
  const v = Math.sin(x * 12.9898 + z * 78.233 + i * 37.719) * 43758.5453;
  return v - Math.floor(v);
};
function seam(k: Kit, x: number, z: number, item: ItemId) {
  const c =
    item === 'ore'
      ? [0x8d6852, 0xb7744c, 0x6b4a3a]
      : item === 'cuore'
        ? [0x4f8d78, 0xd07a4a, 0x3a6658]
        : [0xe6cf9a, 0xf2e2b8, 0xc9b07a];
  k.push().move(x, 0, z);
  k.mat({ c: 0x2a211c, m: 0, r: 0.95, p: P.stone }).turn(
    [
      [1.12, 0.012],
      [0.9, 0.03],
      [0, 0.035],
    ],
    22,
    0,
  );
  for (let i = 0; i < 26; i++) {
    const a = rnd(x, z, i) * TAU,
      r = 0.35 + rnd(x, z, i + 50) * 0.72,
      s = (0.09 + rnd(x, z, i + 90) * 0.17) * (item === 'sand' ? 0.6 : 1);
    k.mat({
      c: c[i % 3],
      m: i % 3 === 1 && item !== 'sand' ? 0.75 : 0.1,
      r: i % 3 === 1 ? 0.35 : 0.8,
      p: i % 3 === 1 ? P.cast : P.stone,
    }).at(Math.cos(a) * r, 0.02 + s * 0.35, Math.sin(a) * r, (q) =>
      q
        .ry(a)
        .scale(1, 0.75, 1.1)
        .add(new THREE.IcosahedronGeometry(s, 0), 0.22, i + 1, true),
    );
  }
  if (item === 'sand')
    k.mat({ c: 0xe6cf9a, m: 0, r: 0.95, p: P.stone }).turn(
      [
        [1.2, 0.01],
        [0.8, 0.12],
        [0.4, 0.2],
        [0, 0.22],
      ],
      26,
      0,
    );
  k.pop();
}
function obstacle(k: Kit, r: { x: number; z: number; w: number; h: number; look: string }, world: string) {
  k.push().move(r.x, 0, r.z);
  const area = r.w * r.h,
    snow = world === 'snow',
    R = Math.min(r.w, r.h) / 2;
  if (r.look === 'water') {
    const o: [number, number][] = [];
    for (let i = 0; i < 28; i++) {
      const a = -(i / 28) * TAU,
        q = 0.94 + 0.05 * Math.sin(a * 3 + r.x) + 0.04 * Math.sin(a * 5);
      const c = Math.cos(a),
        n = Math.sin(a),
        e = Math.pow(Math.abs(c), 4) + Math.pow(Math.abs(n), 4);
      const sq = Math.pow(e, -0.25);
      o.push([(c * sq * q * r.w) / 2, (n * sq * q * r.h) / 2]);
    }
    k.mat({ c: snow ? 0xa8c4dc : 0x7d766a, m: 0, r: 0.8, p: P.stone }).slab(o, 0.09, 0.05);
    k.mat({ c: snow ? 0x9fd0ea : 0x1f5a63, m: 0, r: 0.04, p: P.plain }).at(0, 0.092, 0, (q) =>
      q.slab(
        o.map(([x, z]) => [x * 0.88, z * 0.88]),
        0.012,
        0.004,
      ),
    );
    for (let i = 0; i < 9; i++) {
      const a = rnd(r.x, r.z, i) * TAU,
        s = 0.12 + 0.14 * rnd(r.x, r.z, i + 9);
      const [x, z] = o[Math.floor((a / TAU) * 28) % 28];
      k.mat(MAT.stone).at(x * 0.93, 0.08, z * 0.93, (q) => q.add(new THREE.IcosahedronGeometry(s, 0), 0.2, i, true));
    }
  } else if (r.look === 'ruin') {
    k.mat({ c: 0xb9ad98, m: 0, r: 0.85, p: P.stone });
    const n = Math.max(1, Math.round(area / 1.6));
    for (let i = 0; i < n; i++) {
      const x = (rnd(r.x, r.z, i) - 0.5) * (r.w - 0.8),
        z = (rnd(r.x, r.z, i + 20) - 0.5) * (r.h - 0.8),
        h = 0.5 + rnd(r.x, r.z, i + 40) * 1.5;
      k.at(x, 0, z, (q) => {
        q.box(0.78, 0.16, 0.78, 0.04);
        q.at(0, 0.16, 0, (b) =>
          b.turn(
            [
              [0, 0],
              [0.3, 0],
              [0.27, 0.12],
              [0.26, h],
              [0, h - 0.05],
            ],
            14,
            0.02,
          ),
        );
        if (i % 2 === 0) q.at(0.05, 0.16 + h, 0, (b) => b.rz(0.14).box(0.72, 0.15, 0.7, 0.03));
      });
    }
  } else if (r.look === 'tree') {
    tree(k, R * 1.02, world, r.x * 7 + r.z);
    for (let i = 0; i < 5; i++) {
      const a = rnd(r.x, r.z, i) * TAU,
        q = R * (0.7 + 0.35 * rnd(r.x, r.z, i + 5));
      k.mat(MAT.stone).at(Math.cos(a) * q, 0.03, Math.sin(a) * q, (z) =>
        z.add(new THREE.IcosahedronGeometry(0.1 + 0.1 * rnd(r.x, r.z, i + 9), 0), 0.2, i, true),
      );
    }
  } else {
    const n = Math.max(3, Math.round(area * 1.5));
    for (let i = 0; i < n; i++) {
      const u = i ? 1 : 0,
        s = (i ? 0.26 + 0.3 * rnd(r.x, r.z, i) : 0.62) * Math.min(1.3, R),
        x = (rnd(r.x, r.z, i + 13) - 0.5) * (r.w - s * 1.5) * u,
        z = (rnd(r.x, r.z, i + 27) - 0.5) * (r.h - s * 1.5) * u;
      k.mat({
        c: world === 'highlands' ? 0x6f7772 : world === 'void' ? 0x15151f : snow ? 0x7d8794 : 0x9a9284,
        m: 0,
        r: 0.88,
        p: P.stone,
      }).at(x, s * 0.42, z, (q) =>
        q
          .ry(i * 1.7)
          .scale(1, 0.9, 1)
          .add(new THREE.IcosahedronGeometry(s, 1), 0.13, i + 3, true),
      );
    }
  }
  k.pop();
}
/** a small tree for standing on a page */
export function tree(k: Kit, r: number, world: string, seed: number) {
  const pine = world === 'highlands' || world === 'snow',
    h = r * (pine ? 3 : 2);
  k.mat({ c: 0x5d4230, m: 0, r: 0.9, p: P.wood }).turn(
    [
      [0.15 * r, 0],
      [0.1 * r, h * 0.3],
      [0.06 * r, h * 0.8],
    ],
    9,
    0,
  );
  if (pine) {
    for (let i = 0; i < 5; i++) {
      const q = 1 - i / 5.6;
      k.mat({ c: world === 'snow' ? 0x2f5a52 : 0x2f5a44, m: 0, r: 0.9, p: P.stone }).at(0, h * (0.16 + i * 0.17), 0, (z) =>
        z.ry(i + seed).turn(
          [
            [r * q, 0],
            [r * q * 0.45, h * 0.13],
            [r * q * 0.12, h * 0.27],
          ],
          9,
          0,
        ),
      );
    }
  } else
    for (let i = 0; i < 9; i++) {
      const a = rnd(seed, 1, i) * TAU,
        q = i ? 0.55 * r : 0,
        s = r * (i ? 0.36 + 0.22 * rnd(seed, 2, i) : 0.66);
      k.mat({ c: world === 'sea' ? 0x6f8f45 : [0x86a03a, 0x6f9236, 0x9aac46][i % 3], m: 0, r: 0.92, p: P.stone }).at(
        Math.cos(a) * q,
        h * 0.72 + (rnd(seed, 3, i) - 0.4) * r * 0.6,
        Math.sin(a) * q,
        (z) => z.add(new THREE.IcosahedronGeometry(s, 2), 0.08, i, false),
      );
    }
}
