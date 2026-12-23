/* The camera, and which world it is in.

   A world stands under glass on the next one. Looking at a dome, we render what is inside it with a
   camera that has been shrunk and moved the same way, and the glass shows that picture. So passing
   through the glass is only a matter of deciding which of the two scenes to call the outer one, and
   there is no moment at which anything is swapped that you could see. */

import * as THREE from 'three';
import type { Engine, Look } from './engine.ts';
import { defaultLook } from './engine.ts';
import { DOME, clamp, smooth } from './land.ts';
import { GLASS_K, GLASS_R, World, childOf, parentOf, type Slot } from './world.ts';

/** where the camera is, in terms a person would use */
export interface Shot {
  x: number;
  y: number;
  z: number;
  dist: number;
  pitch: number;
  yaw: number;
  roll?: number;
  fov?: number;
  aperture?: number;
}
const TAU = Math.PI * 2;
export const CROSS = DOME * 1.1;

export const mixLook = (a: Look, b: Look, t: number): Look => {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const o = defaultLook() as any;
  for (const k of Object.keys(o)) {
    const x = (a as any)[k],
      y = (b as any)[k];
    if (typeof x === 'number') o[k] = x + (y - x) * t;
    else o[k].copy(x).lerp(y, t);
  }
  return o;
};

export class Stage {
  engine: Engine;
  cam = new THREE.PerspectiveCamera(24, 1, 1, 2000);
  inner = new THREE.PerspectiveCamera(24, 1, 1, 9000);
  worlds = new Map<string, World>();
  main!: World;
  portal: World | null = null;
  private rt: THREE.WebGLRenderTarget | null = null;
  /** whose glass was last looked through, and from where */
  private through: { w: World; seen: THREE.Matrix4 } | null = null;
  /** now, and where it is heading */
  at: Shot = { x: 0, y: 0, z: 0, dist: 60, pitch: 0.94, yaw: 0, roll: 0, fov: 24, aperture: 0.6 };
  to: Shot = { ...this.at };
  /** how quickly it gets there: seconds to cover most of the way */
  ease = 0.35;
  shake = 0;
  fade = 0;
  white = 0;
  exposure = 1;
  cssW = 1;
  cssH = 1;
  portrait = false;
  private n = 0;
  lookNow: Look = defaultLook();
  onCross: ((from: string, to: string) => void) | null = null;
  /** may the camera leave through the glass, or enter it? */
  mayLeave: (id: string) => boolean = () => false;
  mayEnter: (id: string) => boolean = () => false;
  drawSlot: (w: World, i: number, s: Slot, ppu: number) => void = (w, _i, s, ppu) => {
    s.view!.draw({ ppu, fx: w.fx });
  };
  factory: (id: string) => World;
  constructor(engine: Engine, factory: (id: string) => World) {
    this.engine = engine;
    this.factory = factory;
  }

  get(id: string) {
    let w = this.worlds.get(id);
    if (!w) {
      this.worlds.set(id, (w = this.factory(id)));
      w.prepare(this.cam);
    }
    return w;
  }
  enter(id: string) {
    this.main = this.get(id);
  }
  /** keep only the worlds that could matter soon */
  prune() {
    const id = this.main.id,
      keep = new Set([id, childOf(id), parentOf(id)]);
    for (const [k, w] of this.worlds)
      if (!keep.has(k)) {
        w.dispose();
        this.worlds.delete(k);
      }
  }

  /** the graphics were taken away, and have come back: make again what was only ever kept there */
  restore() {
    for (const w of this.worlds.values()) {
      w.forget();
      const t = w.turn;
      w.turn = 0;
      w.apply();
      w.bake();
      w.turn = t;
    }
    this.main.apply();
  }

  resize(w: number, h: number) {
    this.cssW = w;
    this.cssH = h;
    this.engine.size(w, h);
  }

  cut(s: Partial<Shot>) {
    Object.assign(this.at, s);
    Object.assign(this.to, s);
  }
  go(s: Partial<Shot>, ease?: number) {
    Object.assign(this.to, s);
    if (ease != null) this.ease = ease;
  }

  /** ground point under a pixel, at a given height, in the main world */
  ray(px: number, py: number, cam: THREE.PerspectiveCamera = this.cam, out = new THREE.Raycaster()) {
    const v = new THREE.Vector2((px / this.cssW) * 2 - 1, 1 - (py / this.cssH) * 2);
    cam.updateMatrixWorld();
    out.setFromCamera(v, cam);
    return out.ray;
  }
  /** the same, for where the camera is going rather than where it is; on the ground, or null if that is the sky */
  ground(px: number, py: number, y: number, s: Shot | null = null) {
    const r = this.ray(px, py, s ? this.there(s) : this.cam);
    if (r.direction.y > -0.02) return null;
    const t = (y - r.origin.y) / r.direction.y;
    return t > 0 ? r.at(t, new THREE.Vector3()) : null;
  }
  private spare = new THREE.PerspectiveCamera(24, 1, 1, 9000);
  private there(s: Shot) {
    const k = this.shake;
    this.shake = 0;
    this.pose(this.spare, s);
    this.shake = k;
    return this.spare;
  }
  project(p: THREE.Vector3, s: Shot | null = null) {
    const v = p.clone().project(s ? this.there(s) : this.cam);
    return { x: (v.x * 0.5 + 0.5) * this.cssW, y: (0.5 - v.y * 0.5) * this.cssH, z: v.z };
  }

  /** put a camera where a shot says */
  pose(c: THREE.PerspectiveCamera, s: Shot) {
    const cp = Math.cos(s.pitch),
      X = s.x + Math.sin(s.yaw) * cp * s.dist,
      Y = s.y + Math.sin(s.pitch) * s.dist,
      Z = s.z + Math.cos(s.yaw) * cp * s.dist;
    c.position.set(X, Y, Z);
    c.up.set(0, 1, 0);
    if (s.pitch > 1.5) c.up.set(-Math.sin(s.yaw), 0, -Math.cos(s.yaw));
    c.lookAt(s.x, s.y, s.z);
    if (s.roll) c.rotateZ(s.roll);
    if (this.shake > 0.001) {
      const q = this.shake * s.dist * 0.004,
        t = this.n * 0.9;
      c.position.x += Math.sin(t * 1.7) * q;
      c.position.y += Math.sin(t * 2.3 + 1) * q;
    }
    c.fov = s.fov || 24;
    c.aspect = this.cssW / this.cssH;
    c.near = Math.max(0.004, s.dist * 0.02);
    c.far = Math.max(900, s.dist * 12);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  step(dt: number) {
    const a = this.at,
      b = this.to,
      k = 1 - Math.exp(-dt / Math.max(0.001, this.ease));
    this.n += dt * 60;
    for (const q of ['x', 'y', 'z', 'pitch', 'roll', 'fov', 'aperture'] as const)
      (a as any)[q] = ((a as any)[q] || 0) + (((b as any)[q] || 0) - ((a as any)[q] || 0)) * k;
    a.dist = Math.exp(Math.log(a.dist) + (Math.log(b.dist) - Math.log(a.dist)) * k);
    let d = b.yaw - a.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    a.yaw += d * k;
    if (Math.abs(a.yaw) > TAU) a.yaw %= TAU;
    this.shake *= Math.exp(-dt * 3.5);
    this.engine.time += dt;
    for (const w of this.worlds.values()) w.advance(dt);
    this.cross();
  }
  private cross() {
    this.pose(this.cam, this.at);
    const w = this.main,
      p = this.cam.position;
    this.pose(this.spare, this.to);
    const b = this.spare.position; /* only if that is where it is going: a flight between two pages may swing wide */
    if (p.length() > CROSS && b.length() > CROSS * 0.95 && w.def && this.mayLeave(w.id)) {
      const out = this.get(parentOf(w.id)),
        M = out.outward(),
        s = GLASS_K,
        was = { ...this.at };
      this.lookBack(w);
      this.shift(M, s);
      this.main = out;
      out.focus.set(this.at.x, 0, this.at.z);
      this.onCross?.(w.id, out.id);
      this.pose(this.cam, this.at);
      this.leapt(was, s);
    } else if (w.def.dome && this.mayEnter(w.def.dome.world)) {
      const q = p.clone().applyMatrix4(w.inward());
      if (q.length() < CROSS * 0.98 && q.y > -1 && b.clone().applyMatrix4(w.inward()).length() < CROSS) {
        const inn = this.get(w.def.dome.world),
          was = { ...this.at };
        this.shift(w.inward(), 1 / GLASS_K);
        this.main = inn;
        this.onCross?.(w.id, inn.id);
        this.pose(this.cam, this.at);
        this.leapt(was, 1 / GLASS_K);
      }
    }
  }
  /** we are somewhere else, where everything is k times as large, and it has to look as if we weren't */
  leapt(from: Shot, k: number) {
    this.pose(this.spare, from);
    const was = this.spare.matrixWorld.clone();
    this.pose(this.spare, this.at);
    this.engine.carry(was, this.spare.matrixWorld, k, this.main.scene);
  }
  /** nobody will look through this glass for a while */
  private lookBack(w: World) {
    if (this.through?.w === w && this.rt) w.remember(this.rt.texture, this.through.seen);
    this.through = null;
  }
  private shift(M: THREE.Matrix4, k: number) {
    for (const s of [this.at, this.to]) {
      const v = new THREE.Vector3(s.x, s.y, s.z).applyMatrix4(M);
      s.x = v.x;
      s.y = v.y;
      s.z = v.z;
      s.dist *= k;
    }
  }

  render(to: THREE.WebGLRenderTarget | null = null) {
    const e = this.engine,
      w = this.main,
      a = this.at;
    this.pose(this.cam, a);
    const focus = new THREE.Vector3(a.x, a.y, a.z),
      D = w.def.dome;
    let near = 0;
    /* what is under the glass? */
    this.portal = null;
    if (D && w.glass) {
      const c = w.glass.position,
        d = this.cam.position.distanceTo(c),
        v = c.clone().sub(this.cam.position),
        f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion),
        ang = Math.acos(clamp(v.normalize().dot(f), -1, 1)),
        size = Math.asin(clamp(5.4 / d, 0, 1)),
        half = ((this.cam.fov * Math.PI) / 360) * Math.max(1, this.cam.aspect) * 1.15,
        px = (size / ((this.cam.fov * Math.PI) / 180)) * e.h * 2;
      const seen = ang < half + size && px > 26 && w.glassU.uDark.value < 0.99;
      near = smooth(14, 5.4, d);
      w.glassU.uFr.value = smooth(5.0, 8.5, d);
      if (seen) {
        const inn = this.get(D.world);
        this.portal = inn;
        const scale = d < 16 ? 1 : e.q.portal,
          W = Math.max(8, Math.round(e.w * scale)),
          H = Math.max(8, Math.round(e.h * scale));
        if (!this.rt || this.rt.width !== W || this.rt.height !== H) {
          this.rt?.depthTexture?.dispose();
          this.rt?.dispose();
          this.rt = e.sceneTarget(W, H, e.q.msaa ? 4 : 0);
        }
        const m = w.inward(),
          ic = this.inner,
          k = 1 / GLASS_K;
        ic.position.copy(this.cam.position).applyMatrix4(m);
        ic.quaternion.copy(this.cam.quaternion);
        ic.fov = this.cam.fov;
        ic.aspect = this.cam.aspect;
        ic.near = Math.max(1, this.cam.near * k);
        ic.far = this.cam.far * k;
        ic.updateProjectionMatrix();
        ic.updateMatrixWorld();
        const inF = focus.clone().applyMatrix4(m),
          id = ic.position.length();
        if (inF.length() > DOME * 0.7) inF.set(0, 0, 0);
        if (inn.glassU) inn.recall();
        inn.update(ic, inF, id, H, (_i, s, ppu) => s.view!.draw({ ppu, fx: null, quiet: true }));
        e.gl.info.reset();
        e.gl.setRenderTarget(this.rt);
        e.gl.setClearColor(0x000000, 1);
        e.gl.clear(true, true, false);
        e.gl.render(inn.scene, ic);
        w.glassU.tIn.value = this.rt.texture;
        w.glassU.uOn.value = 1;
        w.glassU.uRes.value.set(e.w, e.h);
        this.through = { w, seen: new THREE.Matrix4().multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse) };
      } else {
        this.lookBack(w);
        w.recall();
      }
    }
    w.update(this.cam, focus, a.dist, e.h, (i, s, ppu) => this.drawSlot(w, i, s, ppu));
    /* a world seen from just outside its own glass is still graded as itself */
    let look = w.look;
    if (this.portal && near > 0) look = mixLook(w.look, this.portal.look, near);
    if (this.exposure !== 1) look = { ...look, exposure: look.exposure * this.exposure };
    this.lookNow = look;
    const unit = clamp(a.dist / 50, 0.02, 5);
    const sun = new THREE.Vector3(...w.def.sun).normalize().applyAxisAngle(this.cam.up.set(0, 1, 0), w.turn);
    e.render(
      {
        scene: w.scene,
        camera: this.cam,
        look,
        focus: this.sharp(w, focus, a.dist),
        aperture: a.aperture ?? 0.6,
        unit,
        sun,
        shaftCol: new THREE.Color(w.def.sunCol),
        fade: this.fade,
        white: this.white,
      },
      to,
    );
  }
  /** how far away the sharp things are. What is under the glass is painted on the glass, so whoever looks into it from close by has to focus on that, and not on the ground they think they see */
  private sharp(w: World, on: THREE.Vector3, dist: number) {
    if (!w.def.dome || !w.glass) return dist;
    const o = this.cam.position.clone().sub(w.glass.position),
      f = on.clone().sub(this.cam.position).normalize(),
      b = o.dot(f),
      q = b * b - o.lengthSq() + GLASS_R * GLASS_R,
      k = smooth(30, 11, o.length()) * smooth(8, 5.4, on.distanceTo(w.glass.position));
    return q > 0 && -b > Math.sqrt(q) ? dist + (Math.max(0.02, -b - Math.sqrt(q)) - dist) * k : dist;
  }
}
