/* The fox. Everything else in the game was machined; this grew.

   Its skin is drawn anew over a handful of curves each time it moves, so it bends where a body bends, and
   the fur is that same skin again and again, a little further out each time, with everything between the
   hairs left away. It goes where it likes. If you come close enough, it looks at you. */
import * as THREE from 'three';
import { dress } from './shade.ts';
import { local } from './batch.ts';
import { clamp, smooth } from './land.ts';
import { P, glow } from './kit.ts';
import type { World } from './world.ts';

type V3 = [number, number, number];
/** a place on a curve: where, half as wide, how far up, how far down */
type Knot = [number, number, number, number, number, number];
const TAU = Math.PI * 2,
  mix = (a: number, b: number, t: number) => a + (b - a) * t,
  near = (a: number, w: number, v: number) => Math.exp(-(((v - a) / w) ** 2));
const both = (a: Knot[], b: Knot[], t: number) => a.map((k, i) => k.map((v, j) => mix(v, b[i][j], t)) as Knot);

/* ------------------------------------------------------------------------ a skin made of tubes */

/** what grows where: how white, how dark, how long, and how light a red. `u` runs along the tube, `v` is 1 on the back of it and -1 underneath */
type Coat = (u: number, v: number, side: number) => [white: number, dark: number, long: number, tone: number];
interface Tube {
  at: number;
  n: number;
  m: number;
  comb: number;
}

class Hide {
  private coat: number[] = [];
  private hair: number[] = [];
  private idx: number[] = [];
  private count = 0;
  pos!: Float32Array;
  nor!: Float32Array;
  lie!: Float32Array;
  skin = new THREE.BufferGeometry();
  fur = new THREE.InstancedBufferGeometry();
  /** `thick`: how thick it is about, which decides how many hairs go round it */
  tube(n: number, m: number, long: number, thick: number, hair: number, comb: number, coat: Coat): Tube {
    const at = this.count,
      round = Math.round((thick * TAU) / hair);
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= m; j++) {
        const a = (j / m) * TAU;
        this.coat.push(...coat(i / n, Math.sin(a), Math.cos(a)));
        this.hair.push(at + (i / n) * (long / hair), (j / m) * round);
      }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const a = at + i * (m + 1) + j,
          b = a + m + 1;
        this.idx.push(a, a + 1, b + 1, a, b + 1, b);
      }
    this.count += (n + 1) * (m + 1);
    return { at, n, m, comb };
  }
  close(layers: number) {
    const N = this.count,
      moving = (k: number) => {
        const a = new THREE.BufferAttribute(new Float32Array(N * k), k);
        a.setUsage(THREE.DynamicDrawUsage);
        return a;
      };
    const at = {
        position: moving(3),
        normal: moving(3),
        aLie: moving(3),
        aCoat: new THREE.BufferAttribute(new Float32Array(this.coat), 4),
        aHair: new THREE.BufferAttribute(new Float32Array(this.hair), 2),
      },
      ix = new THREE.BufferAttribute(new Uint16Array(this.idx), 1),
      ball = new THREE.Sphere(new THREE.Vector3(0, 0.42, 0), 1.2);
    for (const g of [this.skin, this.fur]) {
      for (const [k, a] of Object.entries(at)) g.setAttribute(k, a);
      g.setIndex(ix);
      g.boundingSphere = ball;
    }
    this.fur.setAttribute(
      'iLayer',
      new THREE.InstancedBufferAttribute(
        Float32Array.from({ length: Math.max(1, layers) }, (_, i) => (i + 1) / layers),
        1,
      ),
    );
    this.fur.instanceCount = layers;
    this.pos = at.position.array as Float32Array;
    this.nor = at.normal.array as Float32Array;
    this.lie = at.aLie.array as Float32Array;
  }
  /** Draw a tube along some knots. `up` says which way its back is. */
  sweep(t: Tube, K: Knot[], up: V3, down = 0.35) {
    const { n, m, at } = t,
      W = m + 1,
      P = this.pos,
      Q = this.nor,
      L = this.lie,
      c: number[] = [],
      k = K.length - 1;
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * k,
        a = Math.min(k - 1, Math.floor(s)),
        f = s - a,
        p0 = K[Math.max(0, a - 1)],
        p1 = K[a],
        p2 = K[a + 1],
        p3 = K[Math.min(k, a + 2)];
      for (let q = 0; q < 6; q++)
        c.push(
          0.5 *
            (2 * p1[q] +
              (p2[q] - p0[q]) * f +
              (2 * p0[q] - 5 * p1[q] + 4 * p2[q] - p3[q]) * f * f +
              (3 * p1[q] - p0[q] - 3 * p2[q] + p3[q]) * f * f * f),
        );
    }
    const T: number[] = [];
    for (let i = 0; i <= n; i++) {
      const a = Math.max(0, i - 1) * 6,
        b = Math.min(n, i + 1) * 6;
      let x = c[b] - c[a],
        y = c[b + 1] - c[a + 1],
        z = c[b + 2] - c[a + 2],
        l = Math.hypot(x, y, z) || 1;
      x /= l;
      y /= l;
      z /= l;
      T.push(x, y, z);
      const d = up[0] * x + up[1] * y + up[2] * z;
      let bx = up[0] - d * x,
        by = up[1] - d * y,
        bz = up[2] - d * z;
      l = Math.hypot(bx, by, bz) || 1;
      bx /= l;
      by /= l;
      bz /= l;
      const sx = by * z - bz * y,
        sy = bz * x - bx * z,
        sz = bx * y - by * x;
      const e = i * 6,
        w = Math.max(0, c[e + 3]),
        hu = c[e + 4],
        hd = c[e + 5];
      for (let j = 0; j <= m; j++) {
        const g = (j / m) * TAU,
          C = Math.cos(g) * w,
          S = Math.sin(g),
          h = S > 0 ? S * hu : S * hd,
          o = (at + i * W + j) * 3;
        P[o] = c[e] + sx * C + bx * h;
        P[o + 1] = c[e + 1] + sy * C + by * h;
        P[o + 2] = c[e + 2] + sz * C + bz * h;
        L[o] = x * t.comb;
        L[o + 1] = y * t.comb - down;
        L[o + 2] = z * t.comb;
      }
    }
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= m; j++) {
        const o = (at + i * W + j) * 3,
          a = (at + Math.max(0, i - 1) * W + j) * 3,
          b = (at + Math.min(n, i + 1) * W + j) * 3,
          e = (at + i * W + ((j + 1) % m)) * 3,
          f = (at + i * W + ((j + m - 1) % m)) * 3;
        const ux = P[b] - P[a],
          uy = P[b + 1] - P[a + 1],
          uz = P[b + 2] - P[a + 2],
          vx = P[e] - P[f],
          vy = P[e + 1] - P[f + 1],
          vz = P[e + 2] - P[f + 2];
        let x = vy * uz - vz * uy,
          y = vz * ux - vx * uz,
          z = vx * uy - vy * ux;
        const l = Math.hypot(x, y, z);
        if (l > 1e-9) {
          x /= l;
          y /= l;
          z /= l;
        } else {
          const s = i * 2 < n ? -1 : 1;
          x = T[i * 3] * s;
          y = T[i * 3 + 1] * s;
          z = T[i * 3 + 2] * s;
        }
        Q[o] = x;
        Q[o + 1] = y;
        Q[o + 2] = z;
      }
  }
  send() {
    for (const k of ['position', 'normal', 'aLie']) (this.skin.attributes[k] as THREE.BufferAttribute).needsUpdate = true;
  }
}

const coatOf = (bare: { value: number }, soft: boolean) =>
  dress(new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, alphaToCoverage: soft }), {
    key: 'fox',
    uniforms: { uBare: bare },
    vertexPars:
      'attribute vec4 aCoat; attribute vec2 aHair; attribute vec3 aLie; attribute float iLayer; varying vec4 vCoat; varying vec2 vHair; varying float vLayer;',
    /* the further from the skin, the more a hair lies over */
    vertex:
      'vCoat = aCoat; vHair = aHair; vLayer = iLayer; transformed += normalize(objectNormal + aLie * iLayer * 1.25) * aCoat.z * iLayer;',
    fragmentPars: 'varying vec4 vCoat; varying vec2 vHair; varying float vLayer; uniform float uBare;',
    color: `vec2 hc = floor(vHair), hp = fract(vHair) - .5; float r1 = hash12(hc + 3.1), r2 = hash12(hc + 17.3), r3 = hash12(hc + 41.7), px = max(fwidth(vHair.x), fwidth(vHair.y)), blur = smoothstep(.5, 1.2, px);
hp += (vec2(r2, r3) - .5) * .55; float tall = mix(.5 + .5 * r1, .8, blur), reach = vLayer / tall;
float cover = mix(smoothstep(px, -px, length(hp) - .74 * (1. - reach * .72)), smoothstep(1., .45, reach), blur); if (vLayer > 0.) { if (reach > 1. || cover < ${soft ? '.12' : '.5'}) discard; diffuseColor.a = cover; }
float shy = (r2 - .5) * .5, white = smoothstep(-.12, .12, vCoat.x + shy), dark = smoothstep(-.12, .12, vCoat.y + shy);
vec3 red = mix(vec3(.36, .072, .012), vec3(.78, .25, .048), clamp(vCoat.w + (r3 - .5) * .45, 0., 1.));
diffuseColor.rgb = mix(mix(red, mix(vec3(.50, .36, .27), vec3(1., .91, .78), smoothstep(.05, .9, vCoat.w)), white), vec3(.024, .013, .010), dark) * (.84 + .32 * r1) * mix(mix(mix(.38, .72, white), 1.1, smoothstep(0., .8, vLayer)), .92, uBare);`,
    emit: 'totalEmissiveRadiance += diffuseColor.rgb * (uSunCol * .085 * pow(max(1. - abs(dot(normalize(vViewPosition), normal)), 0.), 2.5) + vec3(.17, .075, .06) * max(0., -vWN.y));',
  });

/* ------------------------------------------------------------------------ how it stands, and how it sits */

const TORSO: Knot[] = [
  [0, 0.545, 0.32, 0.03, 0.03, 0.03],
  [0, 0.515, 0.29, 0.068, 0.064, 0.07],
  [0, 0.458, 0.225, 0.082, 0.078, 0.1],
  [0, 0.415, 0.125, 0.09, 0.082, 0.118],
  [0, 0.4, 0.015, 0.086, 0.08, 0.1],
  [0, 0.405, -0.09, 0.076, 0.075, 0.074],
  [0, 0.402, -0.19, 0.083, 0.078, 0.082],
  [0, 0.39, -0.265, 0.062, 0.062, 0.07],
  [0, 0.375, -0.305, 0.0, 0.0, 0.0],
];
const TORSO_SAT: Knot[] = [
  [0, 0.62, 0.155, 0.03, 0.03, 0.03],
  [0, 0.578, 0.142, 0.06, 0.06, 0.06],
  [0, 0.505, 0.115, 0.08, 0.074, 0.09],
  [0, 0.418, 0.07, 0.09, 0.082, 0.1],
  [0, 0.32, 0.02, 0.093, 0.088, 0.088],
  [0, 0.23, -0.035, 0.114, 0.1, 0.092],
  [0, 0.138, -0.085, 0.13, 0.112, 0.1],
  [0, 0.075, -0.13, 0.092, 0.088, 0.07],
  [0, 0.05, -0.175, 0.0, 0.0, 0.0],
];
const TAIL: Knot[] = [
  [0, 0.392, -0.255, 0.024, 0.024, 0.024],
  [0, 0.39, -0.33, 0.03, 0.03, 0.03],
  [0, 0.362, -0.42, 0.045, 0.045, 0.045],
  [0, 0.325, -0.52, 0.054, 0.054, 0.054],
  [0, 0.3, -0.62, 0.05, 0.05, 0.05],
  [0, 0.295, -0.715, 0.033, 0.033, 0.033],
  [0, 0.31, -0.79, 0.0, 0.0, 0.0],
];
const TAIL_SAT: Knot[] = [
  [0, 0.085, -0.12, 0.024, 0.024, 0.024],
  [0.045, 0.07, -0.205, 0.03, 0.03, 0.03],
  [0.14, 0.066, -0.225, 0.045, 0.045, 0.045],
  [0.225, 0.07, -0.155, 0.054, 0.054, 0.054],
  [0.262, 0.068, -0.045, 0.05, 0.05, 0.05],
  [0.25, 0.055, 0.06, 0.033, 0.033, 0.033],
  [0.21, 0.05, 0.13, 0.0, 0.0, 0.0],
];
/** in the head's own space: forward is towards the nose */
const HEAD: Knot[] = [
  [0, 0.012, -0.115, 0, 0, 0],
  [0, 0.01, -0.1, 0.058, 0.05, 0.055],
  [0, 0.004, -0.055, 0.086, 0.068, 0.074],
  [0, -0.004, -0.005, 0.094, 0.069, 0.077],
  [0, -0.012, 0.045, 0.078, 0.06, 0.064],
  [0, -0.026, 0.086, 0.047, 0.042, 0.043],
  [0, -0.036, 0.122, 0.033, 0.03, 0.03],
  [0, -0.042, 0.158, 0.0255, 0.023, 0.022],
  [0, -0.043, 0.182, 0.018, 0.017, 0.016],
  [0, -0.043, 0.192, 0, 0, 0],
];
const EYE: V3 = [0.0461, 0.0149, 0.0759];

const torso: Coat = (u, v) => {
  const thr = mix(0.05, 0.62, smooth(0.25, 0.75, u)),
    ruff = near(0.23, 0.11, u) * smooth(0.95, 0, v);
  return [
    (-v - thr) * 0.9,
    -1,
    0.017 + 0.012 * smooth(0.5, -0.5, v) + 0.05 * ruff,
    (0.25 + 0.75 * smooth(0.95, -0.05, v)) * (1 - 0.9 * near(0.02, 0.14, u)),
  ];
};
const head: Coat = (u, v, s) => {
  const cheek = near(0.33, 0.13, u) * smooth(0.45, -0.3, v),
    thr = u > 0.62 ? mix(-0.05, -0.5, smooth(0.62, 0.8, u)) : mix(0.42, -0.05, smooth(0.28, 0.55, u));
  return [
    (-v - thr) * 0.9,
    u > 0.955 ? 1 : -1,
    0.006 + 0.01 * smooth(0.6, 0.3, u) + 0.052 * cheek * (0.4 + 0.6 * Math.abs(s)),
    0.35 + 0.65 * smooth(0.95, 0.1, v),
  ];
};
const tail: Coat = (u, v) => [
  (u - 0.735) * 7,
  -1,
  0.012 + 0.046 * smooth(0.02, 0.35, u) * smooth(1.02, 0.86, u),
  0.12 + 0.75 * smooth(0.9, -0.5, v) - 0.2 * near(0.62, 0.1, u),
];
const leg =
  (sock: number): Coat =>
  (u, v) => [-1, (u - sock) * 7 + v * 0.35, mix(0.017, 0.005, smooth(0.2, 0.55, u)), 0.55 + 0.35 * v];
const ear: Coat = (u, v, s) =>
  v > 0.05 ? [(0.86 - Math.abs(s)) * 2.5 - u * 0.5, -1, 0.011, 0.6] : [-1, (u - 0.38) * 5, 0.006, 0.5];

/** A fox. It has its own business. */
export class Fox {
  w: World;
  x = 0;
  z = 0;
  a = 0;
  i = 0;
  wait = 0;
  gait = 0;
  sp = 0;
  pts: number[][];
  sit = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Matrix4();
  private h = new THREE.Matrix4();
  private hide = new Hide();
  private skin: THREE.Mesh;
  private fur: THREE.Mesh | null = null;
  private torso: Tube;
  private tail: Tube;
  private head: Tube;
  private legs: Tube[];
  private ears: Tube[];
  private yaw = 0;
  private pitch = 0;
  private glance: V3 | null = null;
  private glanceAt = 0;
  private sat = 0;
  private lid = 0;
  private blinkAt = 2;
  private flick = [0, 0];
  private bare = { value: 0 };
  private sees = false;
  private idle = 0;
  private at = new THREE.Vector3();
  private tilt = 0;
  /** the way it holds its head when it wonders about something */
  lean = 0;
  constructor(w: World, pts: number[][]) {
    this.w = w;
    this.pts = pts;
    [this.x, this.z] = pts[0];
    const H = this.hide,
      layers = ({ low: 0, medium: 9, high: 16, ultra: 22 } as Record<string, number>)[w.q.name] ?? 12;
    this.torso = H.tube(26, 22, 0.95, 0.09, 0.0068, 1, torso);
    this.tail = H.tube(20, 16, 0.6, 0.06, 0.0078, 1, tail);
    this.head = H.tube(26, 24, 0.34, 0.085, 0.0051, -1, head);
    this.legs = [0, 1, 2, 3].map((i) => H.tube(18, 10, 0.44, 0.03, 0.0058, 0.9, leg(i < 2 ? 0.47 : 0.6)));
    this.ears = [0, 1].map(() => H.tube(9, 14, 0.14, 0.04, 0.0053, 0.8, ear));
    H.close(layers);
    const mat = coatOf(this.bare, w.q.msaa > 0);
    this.skin = new THREE.Mesh(H.skin, mat);
    this.skin.castShadow = this.skin.receiveShadow = true;
    this.skin.matrixAutoUpdate = false;
    w.scene.add(this.skin);
    if (layers) {
      this.fur = new THREE.Mesh(H.fur, mat);
      this.fur.receiveShadow = true;
      this.fur.matrixAutoUpdate = false;
      w.scene.add(this.fur);
    }
    const wet = { c: 0x0d0907, m: 0, r: 0.06, p: P.plain },
      soft = { c: 0x1b110d, m: 0, r: 0.8, p: P.plain },
      amber = { c: 0xd98a1c, m: 0, r: 0.08, p: P.plain }; /* the ball sits in the middle, so that what is on it can turn */
    w.shop.lend('fox.eye', (k) => {
      k.mat(soft).push().move(0, 0, -0.0038).scale(1.3, 1.15, 0.72).ball(0.0162, 14, 10).pop();
      k.mat(amber).ball(0.0148, 16, 12);
    });
    w.shop.lend('fox.look', (k) => {
      k.mat(wet).push().move(0, 0, 0.0083).scale(0.84, 1.12, 0.74).ball(0.0102, 14, 10).pop();
      k.mat(glow(0xffffff, 1.2)).at(0.0042, 0.006, 0.0148, (q) => q.ball(0.0024, 8, 6));
    });
    w.shop.lend('fox.nose', (k) => {
      k.mat(wet).push().scale(1.2, 0.9, 0.85).ball(0.0145, 12, 8).pop();
      k.mat(soft).bend(
        [
          [0, -0.01, 0.002],
          [0, -0.021, -0.004],
        ],
        0.0015,
        6,
      );
      for (const e of [-1, 1])
        k.bend(
          [
            [0, -0.021, -0.004],
            [e * 0.0135, -0.0258, -0.015],
            [e * 0.0262, -0.0228, -0.04],
            [e * 0.0365, -0.0158, -0.066],
          ],
          0.0016,
          6,
          12,
        );
    });
  }

  /** somebody called it */
  notice() {
    this.wait = Math.max(this.wait, 4.5);
    this.glance = null;
    this.glanceAt += 4;
    this.lean = Math.random() < 0.5 ? -0.3 : 0.3;
  }

  step(t: number, dt: number) {
    const [tx, tz] = this.pts[(this.i + 1) % this.pts.length],
      dx = tx - this.x,
      dz = tz - this.z,
      d = Math.hypot(dx, dz);
    if (this.wait > 0) {
      this.wait -= dt;
      this.sp *= Math.exp(-dt * 6);
      this.sit += (1 - this.sit) * Math.min(1, dt * 3.4);
    } else {
      this.sit *= Math.exp(-dt * 5);
      let e = Math.atan2(dx, dz) - this.a;
      e = Math.atan2(Math.sin(e), Math.cos(e));
      this.a += e * Math.min(1, dt * 2.4);
      this.sp += (1.9 - this.sp) * Math.min(1, dt * 2);
      if (d < 0.8) {
        this.i = (this.i + 1) % this.pts.length;
        if (this.i % 3 === 0) this.wait = 5 + (this.i % 4) * 2;
      }
    }
    this.x += Math.sin(this.a) * this.sp * dt;
    this.z += Math.cos(this.a) * this.sp * dt;
    this.gait += this.sp * dt * 5.2;
    this.mind(t, dt);
    this.pose(t);
  }

  /** where it looks, and what its ears are doing */
  private mind(t: number, dt: number) {
    const eye = this.w.eye,
      k = 1.5,
      y = this.w.map.h(this.x, this.z) + 0.64 * k,
      far = Math.hypot(eye.x - this.x, eye.y - y, eye.z - this.z);
    this.sat = this.wait > 0 ? this.sat + dt : 0;
    if (t > this.glanceAt) {
      this.glanceAt = t + 1.3 + Math.random() * 3;
      this.lean = Math.random() < 0.4 ? (Math.random() < 0.5 ? -0.3 : 0.3) : 0;
      this.glance = Math.random() < 0.55 ? null : [(Math.random() - 0.5) * 1.9, (Math.random() - 0.35) * 0.35, 0];
    }
    let yaw = 0,
      pitch = 0.06;
    this.sees = false;
    if (this.wait > 0) {
      if (far < 60 && (!this.glance || this.sat < 5)) {
        this.sees = true;
        const e = Math.atan2(eye.x - this.x, eye.z - this.z) - this.a;
        yaw = clamp(Math.atan2(Math.sin(e), Math.cos(e)), -1.25, 1.25);
        pitch = -clamp(Math.atan2(eye.y - y, Math.hypot(eye.x - this.x, eye.z - this.z)) * 0.8, -0.25, 0.7);
      } else if (this.glance) [yaw, pitch] = this.glance;
    } else if (this.glance) yaw = this.glance[0] * 0.3;
    const f = 1 - Math.exp(-dt * 7);
    this.yaw += (yaw - this.yaw) * f;
    this.pitch += (pitch - this.pitch) * f;
    this.tilt += ((this.sees ? this.lean : 0) - this.tilt) * (1 - Math.exp(-dt * 5));
    if (t > this.blinkAt) {
      this.lid = 1;
      this.blinkAt = t + 1.6 + Math.random() * 3.4;
    }
    this.lid = Math.max(0, this.lid - dt * 6.5);
    for (const e of [0, 1]) {
      if (Math.random() < dt * 0.22) this.flick[e] = 1;
      this.flick[e] = Math.max(0, this.flick[e] - dt * 5);
    }
  }

  private pose(t: number) {
    const k = 1.5,
      H = this.hide,
      s = smooth(0, 1, this.sit),
      g = this.gait,
      on = clamp(this.sp / 1.9),
      map = this.w.map,
      y0 = map.h(this.x, this.z),
      sa = Math.sin(this.a),
      ca = Math.cos(this.a);
    const close = Math.hypot(this.w.eye.x - this.x, this.w.eye.y - y0, this.w.eye.z - this.z) < 48;
    if (this.fur) this.fur.visible = close;
    const plump = this.fur && close ? 0 : 0.55;
    this.bare.value = plump ? 1 : 0;
    const ground = (x: number, z: number) => (map.h(this.x + (x * ca + z * sa) * k, this.z + (z * ca - x * sa) * k) - y0) / k,
      gf = ground(0, 0.18),
      gh = ground(0, -0.2),
      lay = (z: number) => mix(gh, gf, (z + 0.2) / 0.38),
      bob = Math.sin(g * 2 + 0.6) * 0.011 * on,
      breath = 1 + 0.02 * s * Math.sin(t * 2.7);
    const fat = (K: Knot[], long: number) => {
      if (plump)
        for (const q of K)
          if (q[3] > 0) {
            q[3] += long * plump;
            q[4] += long * plump;
            q[5] += long * plump;
          }
      return K;
    };
    local(this.m, ID, this.x, y0, this.z, 0, this.a, 0, k);
    for (const o of [this.skin, this.fur])
      if (o) {
        o.matrix.copy(this.m);
        o.matrixWorldNeedsUpdate = true;
      }
    if (!close && this.idle++ % 3) return; /* from up there nobody counts its steps */

    /* body: the shoulders and the hips each stand on their own bit of ground */
    const B = both(TORSO, TORSO_SAT, s);
    B.forEach((q, i) => {
      q[1] += lay(q[2]) + bob * (i < 5 ? 1 : -0.6);
      q[0] += Math.sin(g + i * 0.35) * 0.006 * on;
      if (i > 1 && i < 6) {
        q[3] *= breath;
        q[5] *= breath;
      }
    });
    H.sweep(this.torso, fat(B, 0.03), UP);
    const C = both(TAIL, TAIL_SAT, s);
    C.forEach((q, i) => {
      const e = i / 6;
      q[1] += lay(q[2]) * (1 - s * 0.5) + bob * -0.6 * (1 - e) + Math.sin(g * 2 - i * 0.7) * 0.012 * e * on;
      q[0] +=
        Math.sin(g - i * 0.55) * 0.05 * e * on +
        Math.sin(t * 1.1 - i * 0.5) * 0.02 * e * (1 - on) +
        s * Math.max(0, Math.sin(t * 1.7) - 0.75) * 0.16 * e * e;
    });
    H.sweep(this.tail, fat(C, 0.055), UP, 0.2);

    /* legs: a paw on the ground stays where it is while the body goes over it */
    for (let i = 0; i < 4; i++) {
      const f = i < 2,
        sd = i % 2 ? 1 : -1,
        c = (((g / TAU + (i === 0 || i === 3 ? 0 : 0.5)) % 1) + 1) % 1,
        A = 0.201 * on,
        step = c < 0.5 ? A * (1 - 4 * c) : -A * Math.cos((c - 0.5) * TAU),
        up = c < 0.5 ? 0 : Math.sin((c - 0.5) * TAU) * 0.07 * on;
      const top: V3 = f ? [sd * 0.052, 0.385 + gf + bob, 0.155] : [sd * 0.05, 0.375 + gh - bob * 0.6, -0.195],
        px = sd * 0.05,
        pz = (f ? 0.185 : -0.215) + step,
        py = 0.02 + ground(px, pz) + up,
        j = (e: number, out: number, z: number, r: number, r2 = r): Knot => [
          mix(top[0], px, e) + sd * out,
          mix(top[1], py, e),
          mix(top[2], pz, e) + z,
          r,
          r2,
          r2,
        ];
      const stand: Knot[] = f
        ? [
            j(-0.12, -0.012, 0, 0.03, 0.04),
            j(0.1, 0.004, 0.0, 0.04, 0.052),
            j(0.4, 0.004, -0.032, 0.03, 0.034),
            j(0.75, 0, 0.012 + up * 0.5, 0.0195),
            j(0.94, 0, -0.004 - up * 0.3, 0.0185),
            [px, py - up * 0.18, pz + 0.036, 0.023, 0.018, 0.018],
            [px, py - up * 0.25 - 0.003, pz + 0.062, 0, 0, 0],
          ]
        : [
            j(-0.1, -0.01, 0, 0.034, 0.05),
            j(0.1, 0.006, 0.006, 0.052, 0.072),
            j(0.38, 0.012, 0.056, 0.04, 0.047),
            j(0.68, 0.002, -0.05 - up * 0.25, 0.0195, 0.022),
            j(0.93, 0, -0.008 - up * 0.3, 0.0175),
            [px, py - up * 0.18, pz + 0.036, 0.023, 0.018, 0.018],
            [px, py - up * 0.25 - 0.003, pz + 0.062, 0, 0, 0],
          ];
      const sat: Knot[] = f
        ? [
            [sd * 0.04, 0.43, 0.085, 0.03, 0.04, 0.04],
            [sd * 0.056, 0.37, 0.09, 0.038, 0.046, 0.046],
            [sd * 0.054, 0.25, 0.088, 0.028, 0.031, 0.031],
            [sd * 0.046, 0.115, 0.126, 0.0195, 0.0195, 0.0195],
            [sd * 0.044, 0.04, 0.132, 0.0185, 0.0185, 0.0185],
            [sd * 0.044, 0.02, 0.17, 0.023, 0.018, 0.018],
            [sd * 0.044, 0.016, 0.197, 0, 0, 0],
          ]
        : [
            [sd * 0.05, 0.12, -0.13, 0.034, 0.05, 0.05],
            [sd * 0.09, 0.138, -0.085, 0.056, 0.088, 0.088],
            [sd * 0.128, 0.126, 0.02, 0.048, 0.066, 0.066],
            [sd * 0.126, 0.05, -0.02, 0.026, 0.03, 0.03],
            [sd * 0.118, 0.024, 0.05, 0.02, 0.02, 0.02],
            [sd * 0.112, 0.02, 0.105, 0.024, 0.0185, 0.0185],
            [sd * 0.109, 0.016, 0.133, 0, 0, 0],
          ];
      const K = both(stand, sat, s);
      if (s > 0) for (const q of K) q[1] += s * lay(q[2]);
      H.sweep(this.legs[i], fat(K, 0.008), f ? FORE : [0, s, 1 - s + 0.001], 0.1);
    }

    /* head, on a neck that lets it turn */
    local(
      this.h,
      ID,
      0,
      mix(0.553, 0.64, s) + lay(0.3) + bob * 0.5,
      mix(0.372, 0.19, s),
      this.pitch + 0.03 * Math.sin(g * 2) * on,
      this.yaw,
      this.tilt - this.yaw * 0.12,
    );
    const h = this.h.elements,
      inHead = (x: number, y: number, z: number): V3 => [
        h[0] * x + h[4] * y + h[8] * z + h[12],
        h[1] * x + h[5] * y + h[9] * z + h[13],
        h[2] * x + h[6] * y + h[10] * z + h[14],
      ],
      top: V3 = [h[4], h[5], h[6]];
    H.sweep(
      this.head,
      fat(
        HEAD.map((q) => [...inHead(q[0], q[1], q[2]), q[3], q[4], q[5]] as Knot),
        0.008,
      ),
      top,
      0.2,
    );
    for (const e of [0, 1]) {
      const sd = e ? 1 : -1,
        w = this.flick[e],
        tw = Math.sin(w * 9) * w * 0.28 - 0.1 * on,
        a = (y: number, out: number, z: number, r: number, hu: number, hd: number): Knot => [
          ...inHead(sd * (0.05 + out + tw * y * 0.6), 0.044 + y, -0.03 + z - tw * y),
          r,
          hu,
          hd,
        ];
      H.sweep(
        this.ears[e],
        [
          a(-0.02, -0.004, 0.0, 0.03, 0.01, 0.022),
          a(0.012, 0.004, 0.0, 0.041, -0.002, 0.024),
          a(0.05, 0.012, -0.003, 0.035, -0.009, 0.02),
          a(0.088, 0.018, -0.006, 0.0185, -0.005, 0.012),
          a(0.119, 0.022, -0.008, 0, 0, 0),
        ],
        [h[8] + h[0] * sd * 0.35, h[9] + h[1] * sd * 0.35, h[10] + h[2] * sd * 0.35],
        0,
      );
    }
    H.send();
    if (!close) return;
    const batch = this.w.shop.batch,
      shut = this.lid > 0 ? 1 - 0.9 * Math.sin(clamp(this.lid) * Math.PI) : 1;
    this.h.premultiply(this.m);
    const to = this.at.copy(this.w.eye).applyMatrix4(this.q.copy(this.h).invert());
    for (const sd of [-1, 1]) {
      local(this.q, this.h, sd * EYE[0], EYE[1], EYE[2], -0.1, sd * 0.46, 0, 1, shut, 1);
      batch.draw('fox.eye', this.q);
      const x = to.x - sd * EYE[0],
        y = to.y - EYE[1],
        z = to.z - EYE[2];
      const yaw = this.sees ? clamp(Math.atan2(x, z), sd * 0.46 - 0.62, sd * 0.46 + 0.62) : sd * 0.2,
        pitch = this.sees ? clamp(-Math.atan2(y, Math.hypot(x, z)), -0.4, 0.3) : 0;
      local(this.q, this.h, sd * EYE[0], EYE[1], EYE[2], pitch, yaw, 0, 1, shut, 1);
      batch.draw('fox.look', this.q);
    }
    local(this.q, this.h, 0, -0.038, 0.19, 0, 0, 0);
    batch.draw('fox.nose', this.q);
  }
}
const ID = new THREE.Matrix4(),
  UP: V3 = [0, 1, 0],
  FORE: V3 = [0, 0, 1];
