/* Five places. Each knows its weather, its light and what grows there; World.ts does the rest. */

import * as THREE from 'three';
import { defaultLook, type Look } from './engine.ts';
import { Kit, MAT, P, glow, make } from './kit.ts';
import {
  DOME,
  bush,
  boulder,
  fbm,
  flower,
  oak,
  palm,
  pine,
  places,
  spruce,
  poplar,
  scatter,
  smooth,
  water,
  clamp,
  leaves,
  type GrassStyle,
  type GroundStyle,
  type SkyStyle,
} from './land.ts';
import { Fox } from './fox.ts';
import type { World } from './world.ts';
import { MARGIN } from './page.ts';
import { GLSL_COMMON, U, dress } from './shade.ts';

const TAU = Math.PI * 2;
export interface WorldDef {
  id: string;
  style: string;
  spots: [number, number][];
  /** the world under glass here: which, where, and how high the glass stands */
  dome: { world: string; x: number; z: number; y: number } | null;
  sun: [number, number, number];
  sunCol: number;
  sunI: number;
  envI: number;
  fog: [number, number, number, number];
  fogCol: number;
  fogSun: number;
  /** all of it in one colour: what it is under a glass that is only a few dots across */
  afar: number;
  /** what a page comes up through: what flies up, what lies on the paper until it slides off, and what kind of stuff that is */
  under: { dust: number; bits: number; on: number; as: 'earth' | 'snow' | 'water' | 'light' };
  cloud: [number, number, number, number];
  weather: [number, number, number, number];
  wind: [number, number, number];
  sky: SkyStyle;
  ground: GroundStyle | null;
  grass: GrassStyle | null;
  look: (L: Look) => void;
  land: (x: number, z: number, keep: (pad: number) => number) => [number, number, number, number];
  build: (w: World) => void;
  focus?: number;
}
const n1 = fbm(4, 4, 4, 21),
  n2 = fbm(4, 4, 5, 77),
  n3 = fbm(4, 4, 3, 143);
const N = (x: number, z: number, s = 90) => n1(x / s, z / s),
  M2 = (x: number, z: number, s = 60) => n2(x / s + 0.3, z / s + 0.7),
  N3 = (x: number, z: number, s = 40) => n3(x / s, z / s);
const seg = (x: number, z: number, pts: number[][]) => {
  let b = 1e9;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i],
      [bx, bz] = pts[i + 1],
      dx = bx - ax,
      dz = bz - az,
      t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    b = Math.min(b, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return b;
};
const rock = (c: number) => ({ c, m: 0, r: 0.9, p: P.stone });

/* ------------------------------------------------------------------------------- things that fly */

/** Birds and butterflies: the whole flight is worked out on the card. */
export function flyers(
  n: number,
  o: {
    x: number;
    z: number;
    r: number;
    y: number;
    dy: number;
    size: number;
    speed: number;
    flap: number;
    cols: number[];
    flutter?: number;
  },
): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(),
    V: number[] = [],
    N: number[] = [],
    T = (...p: number[][]) => {
      for (const [x, y, z, tone] of p) {
        V.push(x, y, z);
        N.push(tone);
      }
    };
  for (const s of [-1, 1])
    if (o.flutter) {
      /* a butterfly: two wings a side, dark at the edge */
      const c = [s * 0.05, 0, 0.05, 0.75],
        e = [s * 0.78, 0, 0.82, 0.45],
        f = [s * 1, 0, 0.4, 0.4],
        m = [s * 0.56, 0, -0.02, 1],
        h = [s * 0.74, 0, -0.42, 0.55],
        t = [s * 0.34, 0, -0.74, 0.5];
      T(c, e, m, e, f, m, c, m, t, m, h, t);
    } else {
      /* a bird: arm and hand of each wing, the hand swept back and dark at the end */
      const a = [s * 0.07, 0.02, 0.3, 1],
        b = [s * 0.07, 0.02, -0.16, 0.9],
        e = [s * 0.5, 0.02, 0.34, 1],
        f = [s * 0.5, 0.02, 0.02, 0.85],
        t = [s * 1.12, 0.02, -0.12, 0.3];
      T(a, e, b, e, f, b, e, t, f);
      T(
        [0, 0.09, 0.1, 1],
        [0, 0, 0.64, 0.9],
        [s * 0.09, 0, 0.12, 0.85],
        [0, 0.09, 0.1, 1],
        [s * 0.09, 0, 0.12, 0.85],
        [0, 0.01, -0.5, 0.9],
        [0, 0.01, -0.36, 0.9],
        [s * 0.13, 0.01, -0.72, 0.7],
        [0, 0.01, -0.66, 0.75],
      );
    }
  if (o.flutter) T([-0.03, 0.02, 0.35, 0.2], [0.03, 0.02, 0.35, 0.2], [0, 0.02, -0.4, 0.2]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
  g.setAttribute('tone', new THREE.Float32BufferAttribute(N, 1));
  const A = new Float32Array(n * 4),
    C = new Float32Array(n * 3),
    q = new THREE.Color();
  for (let i = 0; i < n; i++) {
    A.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    q.setHex(o.cols[i % o.cols.length]);
    C.set([q.r, q.g, q.b], i * 3);
  }
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4));
  g.setAttribute('iC', new THREE.InstancedBufferAttribute(C, 3));
  g.instanceCount = n;
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      ...U,
      uO: { value: new THREE.Vector4(o.x, o.z, o.r, o.y) },
      uQ: { value: new THREE.Vector4(o.dy, o.size, o.speed, o.flap) },
      uFl: { value: o.flutter || 0 },
    },
    vertexShader: `${GLSL_COMMON} attribute vec4 iA; attribute vec3 iC; attribute float tone; uniform vec4 uO, uQ; uniform float uFl; varying vec3 c, w; varying float sh;
      /* butterflies go round a page that is being worked on: over it they are only specks on the paper */
      vec3 round_(vec3 p){ vec2 d = p.xz - uOpen.xy, q = d / max(uOpen.zw, .01); float m = max(abs(q.x), abs(q.y)); if (uFl > 0. && uOpen.z > .2 && m < 1.5) p.xz = uOpen.xy + d * (1.08 + .28 * m) / max(m, .001); return p; }
      vec3 P(float t){ float a = t * uQ.z / uO.z + iA.x * 6.283, r = uO.z * (.35 + .75 * iA.y) * (1. + .3 * sin(a * 2.3 + iA.z * 9.)); return round_(vec3(uO.x + cos(a) * r, uO.w + uQ.x * (iA.w * 2. - 1.) + uQ.x * .5 * sin(a * 3.1 + iA.z * 20.) + uFl * .5 * sin(t * 5. + iA.x * 40.), uO.y + sin(a * 1.03 + iA.z) * r * .8) + uFl * vec3(sin(t * 2.7 + iA.z * 50.), 0., cos(t * 3.1 + iA.w * 50.)) * .8); }
      void main(){ vec3 p = P(uTime), f = normalize(P(uTime + .08) - p), s = normalize(cross(vec3(0., 1., 0.), f)), u = cross(f, s); float gl = uFl > 0. ? 1. : smoothstep(-.2, .5, sin(uTime * .7 + iA.x * 30.)), fl = sin(uTime * uQ.w * (.85 + .3 * iA.y) + iA.x * 50.) * mix(.25, 1., gl); float wx = abs(position.x), late = sin(uTime * uQ.w * (.85 + .3 * iA.y) + iA.x * 50. - .9) * mix(.25, 1., gl), bend = uFl > 0. ? wx * fl * .95 : min(wx, .5) * fl * .8 + max(0., wx - .5) * (late * 1.1 - .22) + min(wx, .5) * .16;
        vec3 q = s * position.x + f * position.z + u * (position.y + bend); w = p + q * uQ.y * (.75 + .5 * iA.z) * (uFl > 0. ? 1. : smoothstep(34., 78., distance(p, cameraPosition))); c = iC * tone; sh = .82 + .18 * fl; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
    fragmentShader: `${GLSL_COMMON} varying vec3 c, w; varying float sh; void main(){ gl_FragColor = vec4(airlight(max(c * sh, 0.) * (uSunCol * .32 + uFogCol * .5), w), 1.); }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}
/** soft banks of mist, drifting */
export function mist(n: number, o: { R: number; y: number; size: number; a: number; col: number; seed: number }): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const A = new Float32Array(n * 4);
  let s = o.seed;
  const r = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < n; i++) A.set([r(), r(), r(), r()], i * 4);
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4));
  g.instanceCount = n;
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ...U, uO: { value: new THREE.Vector4(o.R, o.y, o.size, o.a) }, uC: { value: new THREE.Color(o.col) } },
    vertexShader: `${GLSL_COMMON} attribute vec4 iA; uniform vec4 uO; varying vec2 q; varying float s, k; varying vec3 w, wf; void main(){ q = position.xy; s = iA.w; float a = iA.x * 6.283, d = sqrt(iA.y) * uO.x; vec3 c = vec3(cos(a) * d, uO.y + iA.z * 3., sin(a) * d); c.xz += uWind.xy * (mod(uTime * (.5 + iA.w) + iA.z * 80., 80.) - 40.); vec4 v = viewMatrix * vec4(c, 1.); v.xy += position.xy * vec2(1., .32) * uO.z * (.6 + .8 * iA.w); w = c; wf = cameraPosition + transpose(mat3(viewMatrix)) * v.xyz; k = smoothstep(6., 40., -v.z) * smoothstep(${DOME.toFixed(1)}, ${(DOME * 0.86).toFixed(1)}, length(c.xz)); gl_Position = projectionMatrix * v; }`,
    fragmentShader: `${GLSL_COMMON} uniform vec4 uO; uniform vec3 uC; varying vec2 q; varying float s, k; varying vec3 w, wf; void main(){ float n = texture2D(uNoise, q * vec2(.3, .14) + s * 7. + uTime * .004).r; float a = smoothstep(1., .1, length(q)) * smoothstep(.3, .75, n) * uO.w * k * smoothstep(.4, 4.5, wf.y); gl_FragColor = vec4(airlight(uC, w), a); }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 12;
  return mesh;
}
/** Things falling or hanging in the air around the viewer. */
export function motes(
  n: number,
  o: {
    box: number;
    h: number;
    size: number;
    fall: number;
    drift: number;
    col: number;
    a: number;
    glow?: number;
    twinkle?: number;
  },
): THREE.Points {
  const g = new THREE.BufferGeometry(),
    A = new Float32Array(n * 3),
    B = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    A.set([Math.random(), Math.random(), Math.random()], i * 3);
    B.set([Math.random(), Math.random()], i * 2);
  }
  g.setAttribute('position', new THREE.BufferAttribute(A, 3));
  g.setAttribute('iB', new THREE.BufferAttribute(B, 2));
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: o.glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      ...U,
      uO: { value: new THREE.Vector4(o.box, o.h, o.size, o.fall) },
      uQ: { value: new THREE.Vector4(o.drift, o.a, o.glow || 0, o.twinkle || 0) },
      uC: { value: new THREE.Color(o.col) },
      uAt: { value: new THREE.Vector3() },
      uPx: { value: 1000 },
    },
    vertexShader: `${GLSL_COMMON} attribute vec2 iB; uniform vec4 uO, uQ; uniform vec3 uAt; uniform float uPx; varying float a, soft; void main(){ vec3 p = position * vec3(uO.x, uO.y, uO.x); p.y -= uTime * uO.w * (.6 + .8 * iB.x); p.xz += uWind.xy * uTime * uQ.x * (.5 + iB.y) + vec2(sin(uTime * (.6 + iB.x) + iB.y * 40.), cos(uTime * (.5 + iB.y) + iB.x * 40.)) * uQ.x * .5;
      vec3 o = vec3(uAt.x - uO.x * .5, 0., uAt.z - uO.x * .5); p = vec3(mod(p.x - o.x, uO.x) + o.x, mod(p.y, uO.y), mod(p.z - o.z, uO.x) + o.z); vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; /* between the eye and what it is looking at, they are out of focus */ soft = 1. - smoothstep(.2, .6, -v.z / max(1., distance(cameraPosition, uAt)));
      gl_PointSize = clamp(uO.z * (.5 + iB.x) * uPx / -v.z, 1., 26.) * (1. + .9 * soft); vec2 e = abs(p.xz - uAt.xz) / (uO.x * .5); a = smoothstep(1., .75, max(e.x, e.y)) * smoothstep(0., .1, p.y / uO.y) * smoothstep(1., .85, p.y / uO.y); a *= mix(1., pow(max(.5 + .5 * sin(uTime * (1. + 2.5 * iB.x) + iB.y * 60.), 0.), 3.), uQ.w) * (1. - .78 * soft); }`,
    fragmentShader: `uniform vec4 uQ; uniform vec3 uC; varying float a, soft; void main(){ float r = length(gl_PointCoord - .5) * 2.; float k = uQ.z > 0. ? exp(-r * r * 5.) : smoothstep(1., mix(.4, -.4, soft), r); gl_FragColor = vec4(uC * (uQ.z > 0. ? uQ.z : 1.), k * a * uQ.y); }`,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  p.renderOrder = 15;
  return p;
}

/* ------------------------------------------------------------------------------- small buildings */

const lantern = (k: Kit) => {
  k.mat(MAT.dark).turn(
    [
      [0, 0],
      [0.2, 0],
      [0.16, 0.12],
      [0.05, 0.2],
      [0.045, 1.9],
      [0, 1.95],
    ],
    10,
    0.01,
  );
  k.bend(
    [
      [0, 1.85, 0],
      [0, 2.15, 0],
      [0.16, 2.28, 0],
      [0.34, 2.2, 0],
    ],
    0.03,
    6,
  );
  k.push().move(0.34, 1.72, 0);
  k.mat(MAT.brass).turn(
    [
      [0, 0],
      [0.13, 0],
      [0.13, 0.04],
      [0, 0.05],
    ],
    6,
    0.01,
  );
  k.at(0, 0.36, 0, (q) =>
    q.turn(
      [
        [0, 0],
        [0.16, 0],
        [0.04, 0.13],
        [0, 0.14],
      ],
      6,
      0.01,
    ),
  );
  for (let i = 0; i < 6; i++)
    k.push()
      .ry((i / 6) * TAU)
      .move(0, 0.04, 0.12)
      .box(0.014, 0.33, 0.014, 0, false)
      .pop();
  k.mat(glow(0xffb45e, 5)).at(0, 0.05, 0, (q) => q.cyl(0.085, 0.29, 10, 0));
  k.pop();
};
const plinth = (k: Kit, c: number, h: number) => {
  k.mat(rock(c));
  k.turn(
    [
      [7.2, -h - 2],
      [6.6, -h * 0.4],
      [6.2, -0.28],
      [5.75, -0.28],
      [5.75, -0.02],
      [0, -0.02],
    ],
    48,
    0.1,
  );
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TAU;
    k.push().ry(a).move(0, -0.42, 6.12).box(1.34, 0.36, 0.7, 0.07).pop();
  }
  k.mat(MAT.brass).at(0, -0.03, 0, (q) =>
    q.turn(
      [
        [4.7, 0],
        [5.45, 0],
        [5.45, 0.16],
        [5.3, 0.3],
        [5.12, 0.34],
        [5.05, 0.1],
        [4.7, 0.1],
      ],
      72,
      0.03,
    ),
  );
  for (let i = 0; i < 24; i++)
    k.push()
      .ry((i / 24) * TAU)
      .move(0, 0.13, 5.38)
      .bolt(0.09, 0.06)
      .pop();
};
export { plinth };

function windmill(w: World, x: number, z: number, ry: number) {
  const y = w.map.h(x, z);
  w.solid((k) => {
    k.push()
      .move(x, y - 0.5, z)
      .ry(ry);
    k.mat({ c: 0xe9e0cc, m: 0, r: 0.8, p: P.stone }).turn(
      [
        [2.5, 0],
        [2.3, 0.6],
        [1.55, 6.4],
        [0, 6.4],
      ],
      20,
      0.05,
    );
    k.mat({ c: 0x7a3b2a, m: 0, r: 0.8, p: P.wood }).at(0, 6.4, 0, (q) =>
      q.turn(
        [
          [1.75, 0],
          [1.5, 0.7],
          [0.8, 1.5],
          [0, 1.75],
        ],
        16,
        0.04,
      ),
    );
    k.mat({ c: 0x6a4a30, m: 0, r: 0.8, p: P.wood }).at(0, 0.5, 2.28, (q) => q.box(0.9, 1.7, 0.2, 0.04));
    k.mat(glow(0xffc070, 1.2)).at(0, 3.6, 1.88, (q) => q.box(0.5, 0.7, 0.12, 0.02));
    k.at(1.55, 2.4, 1.2, (q) => q.box(0.3, 0.5, 0.12, 0.02));
    k.mat(MAT.dark).push().move(0, 6.95, 1.5).axle(0.16, 1.1, 12).pop();
    k.pop();
  });
  const s = make((k) => {
    k.mat({ c: 0x5a4632, m: 0, r: 0.8, p: P.wood });
    for (let i = 0; i < 4; i++) {
      k.push().rz((i / 4) * TAU);
      k.at(0, 0.2, 0, (q) => q.box(0.13, 4.6, 0.13, 0.02));
      k.mat({ c: 0xf2e8d4, m: 0, r: 0.9, p: P.cloth }).at(0.42, 0.9, -0.04, (q) => q.box(0.74, 3.7, 0.03, 0.005));
      k.mat({ c: 0x5a4632, m: 0, r: 0.8, p: P.wood });
      for (let j = 0; j < 7; j++) k.at(0.42, 0.95 + j * 0.6, 0.0, (q) => q.box(0.82, 0.045, 0.05, 0, false));
      k.at(0.8, 0.9, 0, (q) => q.box(0.045, 3.72, 0.05, 0, false));
      k.pop();
    }
    k.mat(MAT.iron).axle(0.22, 0.3, 14);
  });
  const m = w.add(s);
  m.position.set(x + Math.sin(ry) * 2.05, y + 6.45, z + Math.cos(ry) * 2.05);
  m.rotation.order = 'YXZ';
  m.rotation.y = ry;
  w.each((t) => {
    m.rotation.z = -t * 0.35;
  });
}
function cottage(k: Kit, x: number, y: number, z: number, ry: number, c = 0xe8dcc4, roof = 0x8a4a34, lit = 1.4) {
  k.push()
    .move(x, y - 0.2, z)
    .ry(ry);
  k.mat({ c, m: 0, r: 0.85, p: P.stone }).box(4.6, 2.3, 3.2, 0.05);
  const g: [number, number][] = [
    [-1.72, 0],
    [1.72, 0],
    [0, 1.6],
  ];
  k.push()
    .move(0, 2.28, 0)
    .ry(Math.PI / 2)
    .plate(g, 4.6, 0.02)
    .pop();
  /* slates, laid from the eaves up */
  const q = new THREE.Color();
  k.mat({ c: q.setHex(roof).multiplyScalar(0.45).getHex(), m: 0, r: 0.9, p: P.plain });
  for (const s of [-1, 1]) {
    k.push()
      .move(0, 3.1, s * 0.98)
      .rx(s * 0.75)
      .box(5.02, 0.1, 2.56, 0);
    for (let j = 0; j < 10; j++)
      for (let i = 0; i < 17; i++) {
        const n = Math.sin(i * 12.9 + j * 78.2 + s * 37.7 + x) * 43758.5,
          f = n - Math.floor(n);
        k.mat({
          c: q
            .setHex(roof)
            .multiplyScalar(0.72 + 0.5 * f)
            .getHex(),
          m: 0,
          r: 0.7 + 0.2 * f,
          p: P.plain,
        })
          .push()
          .move((i - 8 + (j % 2 ? 0.25 : -0.25)) * 0.298, 0.128 + f * 0.012, s * (1.2 - j * 0.262))
          .rx(-s * 0.13)
          .box(0.285, 0.035, 0.36, 0, false)
          .pop();
      }
    k.pop();
  }
  k.mat({ c: q.setHex(roof).multiplyScalar(0.7).getHex(), m: 0, r: 0.8, p: P.plain })
    .push()
    .move(0, 4.06, 0)
    .rod(0.1, 5.16, 8, 0)
    .pop();
  k.mat({ c: 0x9a6a50, m: 0, r: 0.9, p: P.brick }).at(1.5, 3.1, 0.3, (q) => q.box(0.55, 1.5, 0.55, 0.03));
  const oak = { c: 0x6b5238, m: 0, r: 0.8, p: P.wood },
    trim = { c: 0xe9e2d2, m: 0, r: 0.7, p: P.plain };
  /* a planked door under a lintel, with a step */
  for (let i = 0; i < 5; i++)
    k.mat({
      c: q
        .setHex(0x3f6473)
        .multiplyScalar(0.86 + 0.09 * ((i * 3) % 4))
        .getHex(),
      m: 0,
      r: 0.65,
      p: P.plain,
    }).at(-0.92 + i * 0.16, 0.22, 1.62, (z) => z.box(0.15, 1.56, 0.07, 0.012));
  k.mat(oak).at(-0.6, 1.8, 1.63, (z) => z.box(1.14, 0.16, 0.16, 0.02));
  for (const u of [-1.08, -0.12]) k.at(u, 0.2, 1.63, (z) => z.box(0.13, 1.62, 0.13, 0.02));
  k.mat(MAT.brass).at(-0.33, 0.95, 1.68, (z) => z.ball(0.045, 10, 6));
  k.mat(rock(0xa59a88)).at(-0.6, 0.02, 1.95, (z) => z.box(1.2, 0.2, 0.6, 0.04));
  /* lit windows: panes, bars, sill, lintel */
  for (const u of [0.75, 1.6, -1.7]) {
    k.mat(glow(0xffbf6a, lit)).at(u, 1.0, 1.59, (z) => z.box(0.5, 0.6, 0.06, 0));
    k.mat(trim);
    for (const d of [-0.27, 0, 0.27]) k.at(u + d, 0.97, 1.63, (z) => z.box(d ? 0.06 : 0.035, 0.66, 0.05, 0.008));
    for (const v of [0.97, 1.28, 1.58]) k.at(u, v, 1.63, (z) => z.box(0.6, v === 1.28 ? 0.03 : 0.06, 0.055, 0.008));
    k.mat(rock(0xb5aa98)).at(u, 0.88, 1.66, (z) => z.box(0.72, 0.09, 0.2, 0.02));
    k.mat(oak).at(u, 1.66, 1.63, (z) => z.box(0.76, 0.11, 0.12, 0.02));
  }
  k.pop();
}
function wall(k: Kit, pts: number[][], h: (x: number, z: number) => number, c: number, seed = 1) {
  k.mat(rock(c));
  let s = seed;
  const r = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i],
      [bx, bz] = pts[i + 1],
      L = Math.hypot(bx - ax, bz - az),
      n = Math.round(L / 0.62),
      a = Math.atan2(bx - ax, bz - az);
    for (let j = 0; j < n; j++)
      for (let q = 0; q < 2; q++) {
        const t = (j + 0.5 + q * 0.4) / n,
          x = ax + (bx - ax) * t,
          z = az + (bz - az) * t;
        k.push()
          .move(x, h(x, z) + q * 0.32 - 0.08, z)
          .ry(a + (r() - 0.5) * 0.3)
          .box(0.42 + r() * 0.12, 0.34 + r() * 0.1, 0.6 + r() * 0.2, 0.07)
          .pop();
      }
  }
}
/* =============================================================================== the five */

const brook = (x: number) => 5 + 4.5 * Math.sin(x * 0.055 + 0.6) + 1.6 * Math.sin(x * 0.13);
const PATH1 = [
  [-60, 40],
  [-42, 32],
  [-22, 30],
  [2, 38],
  [24, 32],
  [44, 28],
  [59, 10],
  [58, -8],
  [40, -8],
  [20, -4],
  [-2, -5],
  [-24, -8],
  [-44, -11],
  [-66, -20],
];

const MEADOW: WorldDef = {
  id: 'meadow',
  style: 'meadow',
  spots: [
    [-42, 22],
    [2, 27],
    [44, 18],
    [40, -20],
    [-2, -17],
    [-44, -23],
    [-4, -48],
  ],
  dome: { world: 'void', x: 74, z: -66, y: 0 },
  sun: [-0.8, 0.56, 0.05],
  sunCol: 0xffdfb4,
  sunI: 4.6,
  envI: 0.95,
  fog: [0.0026, 0.05, 0, 0.84],
  fogCol: 0xc4d2dc,
  fogSun: 0xffe2b4,
  afar: 0x828d62,
  under: { dust: 0xc9b48e, bits: 0x6b5133, on: 0x6f5535, as: 'earth' },
  cloud: [0.0075, 0.4, 0.0016, 0.0006],
  weather: [0, 0, 0, 0],
  wind: [0.92, 0.38, 0.8],
  sky: {
    zenith: 0x3f7fce,
    mid: 0x9fc6e2,
    horizon: 0xfbe3c2,
    ground: 0x6f7d3a,
    sun: 0xffd9a4,
    sunSize: 1,
    sunGlow: 0.8,
    cloud: 0xffffff,
    cloudDark: 0xbfc4d2,
    cover: 0.54,
    haze: 0.85,
    stars: 0,
    aurora: 0,
    hills: [
      [0x8aa9c4, 0.13, 0.11, 1.6],
      [0x7fa39a, 0.085, 0.09, 2.4],
      [0x6f9a58, 0.045, 0.07, 3.3],
    ],
  },
  ground: {
    dry: 0x9a9d72,
    lush: 0x4f7f22,
    lush2: 0x86942c,
    earth: 0x7f6440,
    rock: 0x9a9488,
    path: 0xcdb48a,
    extra: `{ vec2 f = gp; float in1 = step(78., f.x) * step(f.x, 128.) * step(-8., f.y) * step(f.y, 52.), in2 = step(-132., f.x) * step(f.x, -84.) * step(18., f.y) * step(f.y, 74.), in3 = step(-30., f.x) * step(f.x, 26.) * step(-126., f.y) * step(f.y, -86.);
      float r1 = .5 + .5 * sin(f.y * 5.2 + a2.r * 1.5), r2 = .5 + .5 * sin((f.x + f.y * .3) * 4.2 + a2.r * 1.5), r3 = .5 + .5 * sin((f.x * .6 - f.y) * 4.6); vec3 wh = mix(vec3(.55, .36, .1), vec3(.95, .72, .24), r1), lv = mix(vec3(.12, .2, .08), vec3(.42, .3, .72), r2), cr = mix(vec3(.2, .28, .05), vec3(.62, .7, .16), r3);
      float w = al * step(.12, a2.r); diffuseColor.rgb = mix(diffuseColor.rgb, wh * (.7 + .5 * a3.r), in1 * w); diffuseColor.rgb = mix(diffuseColor.rgb, lv * (.7 + .5 * a3.r), in2 * w); diffuseColor.rgb = mix(diffuseColor.rgb, cr * (.7 + .5 * a3.r), in3 * w); }`,
  },
  grass: {
    dryBase: 0x7c8058,
    dryTip: 0xc6c79c,
    base: 0x2f5c14,
    tip: 0x86b030,
    tip2: 0xd2cc58,
    h: 0.82,
    hDry: 0.32,
    w: 0.034,
    n: 56000,
    area: 68,
  },
  look: (L) => {
    L.exposure = 0.95;
    L.bloom = 0.42;
    L.shafts = 0.3;
    L.sat = 1.32;
    L.power.set(1.42, 1.42, 1.44);
    L.slope.set(1.25, 1.24, 1.24);
    L.shadowTint.set(0.93, 1.0, 1.1);
    L.lightTint.set(1.03, 1.0, 0.95);
  },
  land: (x, z, keep) => {
    const r = Math.hypot(x, z),
      hill = 13 * Math.exp(-((x - 74) ** 2 + (z + 66) ** 2) / 900) + 9 * Math.exp(-((x + 92) ** 2 + (z + 46) ** 2) / 900),
      roll = 3.4 * smooth(0.3, 0.8, N(x, z, 110)) + 0.5 * M2(x, z, 60),
      rim = 13 * smooth(92, 150, r) * smooth(0.15, 0.85, N(x + 50, z, 120));
    const f = keep(3),
      far = 0.2 + 0.8 * smooth(24, 70, Math.max(0, r - 20));
    let h = (roll * far + hill + rim) * f;
    const b = Math.abs(z - brook(x)),
      bed = smooth(3.6, 1.2, b);
    h = h * (1 - smooth(9, 2, b)) - 1.15 * bed;
    const d = Math.hypot(x - 74, z + 66);
    if (d < 9) h = h + (12.2 - h) * smooth(9, 6.5, d);
    const p = smooth(1.5, 0.7, seg(x, z, PATH1) + N3(x, z) * 0.6);
    return [h, clamp(1 - bed * 1.6 - p * 1.1 - smooth(8.5, 7, d)), p, smooth(4.4, 1.6, b)];
  },
  build: (w) => {
    const h = w.map.h,
      wild = (x: number, z: number, pad: number) => w.clear(x, z, pad) && Math.abs(z - brook(x)) > 3.6 && seg(x, z, PATH1) > 1.6;
    w.add3(
      water(w.lu, {
        deep: 0x1c4a50,
        shallow: 0x6f9f8c,
        foam: 0xf6f8f0,
        clarity: 1.5,
        wave: 0.015,
        scale: 2.6,
        level: -0.42,
        speed: 1.2,
      }),
    );
    const flowers: [(k: Kit) => void, number, number, number][] = [
      [
        (k) => {
          flower(k, 5, 0xe03a20, 0x231a18, 0.72, 0.27, 0.45);
          k.push().move(0.24, 0, 0.12);
          flower(k, 5, 0xee5228, 0x231a18, 0.55, 0.21, 0.6);
          k.pop();
        },
        1000,
        1,
        0.52,
      ],
      [
        (k) => {
          for (const [x, z, s] of [
            [0, 0, 1],
            [0.2, 0.1, 0.8],
            [-0.1, 0.22, 0.9],
          ])
            (k.push().move(x, 0, z).scale(s) && (flower(k, 9, 0xfffaf0, 0xf2b52a, 0.5, 0.19, 0.08) as any), k.pop());
        },
        1200,
        2,
        0.5,
      ],
      [
        (k) => {
          flower(k, 7, 0x4f6fe0, 0x2a2f8a, 0.66, 0.2, 0.3);
          k.push().move(-0.18, 0, 0.1);
          flower(k, 7, 0x6a86f0, 0x2a2f8a, 0.5, 0.17, 0.3);
          k.pop();
        },
        700,
        3,
        0.55,
      ],
      [
        (k) => {
          flower(k, 5, 0xffd12e, 0xe08a10, 0.45, 0.16, 0.6);
          k.push().move(0.16, 0, -0.1);
          flower(k, 5, 0xffdf55, 0xe08a10, 0.36, 0.14, 0.6);
          k.pop();
        },
        900,
        4,
        0.48,
      ],
    ];
    for (const [f, n, sd, th] of flowers)
      w.add3(
        scatter(
          make(f),
          places(
            Math.round(n * w.q.grass ** 0.5),
            sd,
            w.map,
            (x, z) => (wild(x, z, 0.5) ? smooth(th - 0.06, th + 0.08, n2(x / 34 + sd * 0.21, z / 34 + sd * 0.37)) : 0),
            100,
            [0.8, 1.4],
          ),
          w.lu,
          { sway: 0.16, grow: true, shadow: false },
        ),
      );
    const tree = (x: number, z: number, pad: number) => wild(x, z, pad) && z < w.nearZ(x);
    for (const v of [1, 2, 3]) {
      const at = places(
          46,
          v * 7,
          w.map,
          (x, z) => (tree(x, z, 6) && Math.hypot(x - 74, z + 66) > 13 ? smooth(0.44, 0.6, N(x + v * 40, z, 60)) : 0),
          DOME - 9,
          [0.8, 1.6],
        ),
        c = v === 3 ? [0xb5a034, 0xc9b43f, 0x8f9630] : v === 2 ? [0x4f8030, 0x669a38, 0x3c6a28] : undefined,
        near = (q: { x: number; z: number }) => Math.hypot(q.x, q.z) < 66;
      for (const [set, more] of [
        [at.filter(near), w.q.grass > 0.7 ? 3.4 : 1],
        [at.filter((q) => !near(q)), 1],
      ] as [typeof at, number][])
        if (set.length)
          w.add3(
            scatter(
              make((k) => oak(k, 1.15, v * 31, c, more)),
              set,
              w.lu,
              { sway: 0.022 },
            ),
          );
    }
    const pop: any[] = [];
    for (let i = 0; i < 17; i++) {
      const x = -78 + i * 7.6,
        z = -72 - 8 * Math.sin(i * 0.4);
      pop.push({ x, z, y: h(x, z) - 0.1, s: 1.15 + 0.3 * Math.sin(i * 2.3), a: i });
    }
    w.add3(
      scatter(
        make((k) => poplar(k, 1.25, 5, undefined, w.q.grass > 0.7 ? 1300 : 500)),
        pop,
        w.lu,
        { sway: 0.03 },
      ),
    );
    w.add3(
      scatter(
        make((k) => bush(k, 1.2, 9, [0x6a8430, 0x87983a, 0x55702a])),
        places(150, 19, w.map, (x, z) => (wild(x, z, 2) ? (z < w.nearZ(x) ? 0.4 : 0.12) : 0), DOME - 12, [0.5, 1.3]),
        w.lu,
        { sway: 0.04 },
      ),
    );
    w.add3(
      scatter(
        make((k) => boulder(k, 0.55, 4, 0xa39a88)),
        [
          ...places(60, 23, w.map, (x, z) => (w.clear(x, z, 1) ? 0.25 : 0), 120, [0.4, 1.3]),
          ...Array.from({ length: 70 }, (_, i) => {
            const x = -140 + i * 4.1,
              z = brook(x) + (i % 2 ? 2.1 : -2.1) + Math.sin(i * 5) * 0.5;
            return { x, y: h(x, z) - 0.1, z, s: 0.35 + 0.4 * Math.abs(Math.sin(i * 3.3)), a: i };
          }),
        ],
        w.lu,
        {},
      ),
    );
    w.add3(
      scatter(
        make((k) => {
          for (let i = 0; i < 7; i++) {
            const a = i * 2.4,
              r = 0.1 + i * 0.03;
            k.mat({ c: 0x6d7f34, m: 0, r: 0.9, p: P.plain })
              .push()
              .move(Math.cos(a) * r, 0, Math.sin(a) * r)
              .rz((i - 3) * 0.05)
              .cyl(0.014, 1.2 + 0.1 * i, 5, 0);
            k.mat({ c: 0x6b4426, m: 0, r: 0.95, p: P.plain }).at(0, 1.05 + 0.1 * i, 0, (q) => q.cyl(0.035, 0.24, 7, 0.01));
            k.pop();
          }
        }),
        Array.from({ length: 80 }, (_, i) => {
          const x = -120 + i * 3.1,
            z = brook(x) + (i % 2 ? 1.55 : -1.55);
          return { x, y: h(x, z) - 0.15, z, s: 0.7 + 0.4 * Math.abs(Math.sin(i * 1.7)), a: i };
        }).filter((q) => w.clear(q.x, q.z, 1)),
        w.lu,
        { sway: 0.07, shadow: false },
      ),
    );
    windmill(w, -92, -46, 0.75);
    w.solid((k) => {
      cottage(k, -98, h(-98, -30), -30, 0.7);
      cottage(k, 20, h(20, -62), -62, 0.25, 0xe4d2b4, 0x7a4a3a);
      wall(
        k,
        [
          [-112, -18],
          [-86, -24],
          [-70, -42],
          [-72, -60],
        ],
        h,
        0xa9a08c,
        5,
      );
      wall(
        k,
        [
          [62, -30],
          [70, -44],
          [90, -48],
        ],
        h,
        0xa9a08c,
        9,
      );
      /* the bridge */
      const bx = 58.5,
        bz = brook(58.5),
        by = 0.1;
      k.push().move(bx, by, bz);
      k.mat(MAT.oak);
      for (let i = 0; i < 11; i++) {
        const u = (i - 5) / 5;
        k.push()
          .move(0, 0.55 * (1 - u * u) - 0.05, u * 3)
          .rx(u * 0.32)
          .box(2, 0.09, 0.52, 0.02)
          .pop();
      }
      for (const s of [-1, 1]) {
        k.bend(
          [
            [s * 1, 0.6, -3.1],
            [s, 1.35, 0],
            [s, 0.6, 3.1],
          ],
          0.06,
          6,
        );
        for (const u of [-0.75, -0.25, 0.25, 0.75])
          k.at(s, 0.5 * (1 - u * u) - 0.05, u * 3, (q) => q.box(0.09, 0.74, 0.09, 0.015));
      }
      k.pop();
      w.signs(k, PATH1, 0x7a5a38);
    });
    w.add3(
      flyers(46, {
        x: 0,
        z: 0,
        r: 60,
        y: 1.5,
        dy: 0.8,
        size: 0.13,
        speed: 1.6,
        flap: 24,
        flutter: 1,
        cols: [0xffb52e, 0xf6f0e0, 0x7aa6ff, 0xff7a4a],
      }),
    );
    w.add3(flyers(26, { x: -10, z: -50, r: 70, y: 26, dy: 5, size: 0.75, speed: 8, flap: 7, cols: [0x3a3430, 0x4a4038] }));
    w.add3(motes(260, { box: 70, h: 9, size: 0.05, fall: -0.05, drift: 0.35, col: 0xffe9b8, a: 0.7, glow: 1.6, twinkle: 0.6 }));
    const fox = new Fox(w, [
      [-58, 34],
      [-30, 33],
      [-16, 14],
      [8, 11],
      [26, 32],
      [60, 30],
      [64, 6],
      [58.5, -3],
      [22, -3],
      [16, -34],
      [-24, -34],
      [-28, -4],
      [-62, -8],
      [-66, 14],
    ]);
    w.fox = fox;
    w.each((t, dt) => fox.step(t, dt));
    w.each((_t, dt) => {
      if (Math.random() < dt * 5) w.smoke(-96.6, h(-98, -30) + 4.4, -31, 0.55);
      if (Math.random() < dt * 5) w.smoke(21.4, h(20, -62) + 4.4, -62.2, 0.55);
    });
  },
};

const PATH2 = [
  [-70, 14],
  [-46, 12],
  [-24, 12],
  [-7, 9],
  [7, 9],
  [24, 11],
  [46, 12],
  [64, 4],
  [60, -8],
  [42, -8],
  [20, -6],
  [6, -6],
  [-6, -6],
  [-24, -6],
  [-46, -7],
  [-70, -12],
];
const HIGHLANDS: WorldDef = {
  id: 'highlands',
  style: 'highlands',
  spots: [
    [-46, 25],
    [0, 28],
    [46, 25],
    [42, -19],
    [0, -25],
    [-46, -21],
  ],
  dome: { world: 'meadow', x: 0, z: 1.6, y: 0.9 },
  sun: [-0.55, 0.62, 0.42],
  sunCol: 0xfff3dc,
  sunI: 3.9,
  envI: 1.1,
  fog: [0.0026, 0.075, 0, 0.88],
  fogCol: 0x9fbcc6,
  fogSun: 0xf0eedd,
  afar: 0x6f776f,
  under: { dust: 0xa9a294, bits: 0x4a4138, on: 0x4d443a, as: 'earth' },
  cloud: [0.011, 0.35, 0.004, 0.0016],
  weather: [0.62, 0, 0, 0.2],
  wind: [0.8, -0.35, 0.9],
  sky: {
    zenith: 0x7f98a6,
    mid: 0xaebfc6,
    horizon: 0xdce3df,
    ground: 0x47513f,
    sun: 0xfff4dd,
    sunSize: 1,
    sunGlow: 0.35,
    cloud: 0xe6ecec,
    cloudDark: 0x8797a0,
    cover: 0.72,
    haze: 0.9,
    stars: 0,
    aurora: 0,
    hills: [
      [0x7f949e, 0.3, 0.3, 1.3],
      [0x5f7780, 0.19, 0.24, 2.1],
      [0x435a58, 0.09, 0.14, 3.6],
    ],
  },
  ground: { dry: 0x75796a, lush: 0x4a6a38, lush2: 0x7e6c7c, earth: 0x4b4238, rock: 0x6d7677, path: 0x8d8f86 },
  grass: {
    dryBase: 0x5d6250,
    dryTip: 0x9a9b80,
    base: 0x2f4a2a,
    tip: 0x7c944e,
    tip2: 0xa38d92,
    h: 0.62,
    hDry: 0.3,
    w: 0.026,
    n: 80000,
    area: 72,
    stiff: 1.2,
  },
  look: (L) => {
    L.exposure = 0.98;
    L.bloom = 0.5;
    L.sat = 1.17;
    L.power.set(1.42, 1.4, 1.36);
    L.slope.set(1.24, 1.25, 1.27);
    L.shadowTint.set(0.9, 1.0, 1.1);
    L.lightTint.set(1.02, 1.0, 0.97);
    L.vignette = 0.4;
  },
  land: (x, z, keep) => {
    const r = Math.hypot(x, z),
      rid = 1 - Math.abs(2 * N(x + 30, z, 70) - 1),
      f = keep(3),
      far = 0.12 + 0.88 * smooth(20, 80, r - 22),
      wall = smooth(-66, -76, z + 6 * M2(x, z, 30) + 3.4 * M2(x + 9, z, 10) * smooth(7, 15, Math.abs(x - 25))),
      stair = wall * 4,
      cliff =
        17 *
        (0.35 * wall + (0.65 * (Math.floor(stair) + smooth(0.28, 0.8, stair - Math.floor(stair)))) / 4) *
        smooth(-16, 4, x + 34),
      roll = (7 * rid * rid + 2.4 * M2(x, z, 26)) * far + 16 * smooth(88, 150, r) * (0.3 + rid);
    const lake = Math.hypot(x - 25, (z + 57) * 1.35);
    let h =
      (Math.max(roll, 0) * smooth(11, 24, lake) + cliff * (0.8 + 0.4 * N3(x, z, 24))) * f -
      2.2 * smooth(15, 9, lake) * smooth(-72, -68, z);
    const d = Math.hypot(x, z - 1.6);
    if (d < 13) h = h + (0.0 - h) * smooth(13, 8, d);
    const p = smooth(1.3, 0.6, seg(x, z, PATH2) + N3(x, z) * 0.5);
    return [h, clamp(1 - p * 1.1 - smooth(16, 11, lake) - smooth(7.4, 6.4, d)), p, smooth(18, 11, lake)];
  },
  build: (w) => {
    const h = w.map.h,
      wild = (x: number, z: number, pad: number) =>
        w.clear(x, z, pad) &&
        seg(x, z, PATH2) > 1.5 &&
        Math.hypot(x, z - 1.6) > 7.5 + pad * 0.5 &&
        Math.hypot(x - 25, (z + 56) * 1.25) > 14;
    w.add3(
      water(w.lu, {
        deep: 0x123c44,
        shallow: 0x5f9492,
        foam: 0xf2f7f6,
        clarity: 0.9,
        wave: 0.03,
        scale: 1.8,
        level: -0.4,
        speed: 1,
      }),
    );
    for (const v of [1, 2])
      w.add3(
        scatter(
          make((k) => (w.q.grass > 0.7 ? spruce(k, 1.25, v * 17) : pine(k, 1.25, v * 17))),
          places(
            130,
            v * 5,
            w.map,
            (x, z, y) => (wild(x, z, 4) && z < w.nearZ(x) && y < 24 ? smooth(0.46, 0.6, N(x + v * 33, z + 12, 55)) : 0),
            DOME - 5,
            [0.7, 1.7],
          ),
          w.lu,
          { sway: 0.014 },
        ),
      );
    w.add3(
      scatter(
        make((k) => {
          leaves(k, 70, 0, 0.22, 0, 0.42, 0.075, [0x8a5a8e, 0xa06aa0, 0x6f4a78, 0x5f6a40], 3, 0.6, -0.6);
        }),
        places(520, 31, w.map, (x, z) => (wild(x, z, 0.6) ? smooth(0.5, 0.62, n2(x / 40, z / 40 + 0.4)) : 0), 110, [0.6, 1.5]),
        w.lu,
        { sway: 0.05, grow: true, shadow: false },
      ),
    );
    w.add3(
      scatter(
        make((k) => {
          for (let i = 0; i < 9; i++) {
            const a = (i / 9) * TAU,
              c = Math.cos(a),
              s = Math.sin(a);
            k.mat({ c: i % 2 ? 0x4f7a34 : 0x3c6530, m: 0, r: 0.9, p: P.plain });
            let p0 = [0, 0, 0];
            for (let j = 1; j <= 4; j++) {
              const t = j / 4,
                r = 0.85 * t,
                y = 0.62 * Math.sin(t * 2.4),
                p1 = [c * r, y, s * r],
                q = 0.17 * Math.sin(t * Math.PI * 0.93 + 0.1);
              k.tri([p0, [p1[0] - s * q, p1[1], p1[2] + c * q], p1], [c * 0.3, 0.9, s * 0.3]).tri(
                [p0, p1, [p1[0] + s * q, p1[1], p1[2] - c * q]],
                [c * 0.3, 0.9, s * 0.3],
              );
              p0 = p1;
            }
          }
        }),
        places(300, 37, w.map, (x, z) => (wild(x, z, 0.6) ? 0.3 : 0), 110, [0.6, 1.3]),
        w.lu,
        { sway: 0.05, grow: true, shadow: false },
      ),
    );
    for (const v of [1, 2])
      w.add3(
        scatter(
          make((k) => boulder(k, 0.9, v * 3, 0x707a7a)),
          places(90, 40 + v, w.map, (x, z) => (wild(x, z, 1.5) ? 0.3 : 0), DOME - 8, [0.3, 1.9]),
          w.lu,
          {},
        ),
      );
    w.solid((k) => {
      /* a ring of stones, older than the manual */
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * TAU,
          x = -84 + Math.cos(a) * 8,
          z = 34 + Math.sin(a) * 8;
        k.mat(rock(0x7d8583))
          .push()
          .move(x, h(x, z) - 0.4, z)
          .ry(-a + 0.2)
          .rz(Math.sin(i * 7) * 0.09)
          .box(1.25, 3.3 + Math.sin(i * 3.1) * 0.7, 0.62, 0.16)
          .pop();
        if (i % 3 === 0) {
          const b = ((i + 0.5) / 11) * TAU;
          k.push()
            .move(-84 + Math.cos(b) * 8, h(x, z) + 3.1, 34 + Math.sin(b) * 8)
            .ry(-b + Math.PI / 2 - 1.57)
            .box(1.1, 0.5, 5, 0.12)
            .pop();
        }
      }
      cottage(k, 74, h(74, 6), 6, -0.9, 0x8f938c, 0x4a5258, 3.2);
      w.signs(k, PATH2, 0x5a4a3a);
    });
    w.lanterns(PATH2, lantern, 9);
    falls(w, 25, -70, 17, 5.2);
    w.add3(mist(64, { R: 140, y: 2.6, size: 25, a: 0.17, col: 0xd3e2e4, seed: 77 }));
    w.add3(flyers(9, { x: 10, z: -40, r: 55, y: 30, dy: 5, size: 1.15, speed: 7, flap: 3.2, cols: [0x4a4440, 0x5a4e46] }));
    w.add3(motes(420, { box: 60, h: 14, size: 0.022, fall: 3.2, drift: 0.8, col: 0xdfeaf0, a: 0.22 }));
    w.each((_t, dt) => {
      if (Math.random() < dt * 5) w.smoke(75, h(74, 6) + 4.4, 5, 0.6);
    });
  },
};
/** a waterfall */
function falls(w: World, x: number, z: number, H: number, W: number) {
  const n = 26,
    g = new THREE.BufferGeometry(),
    p: number[] = [],
    uv: number[] = [],
    ix: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      y = H * (1 - t * t * 0.25 - t * 0.75) - 0.4 * t,
      d = 3.8 * Math.sqrt(t) + (t < 0.1 ? -3 * (0.1 - t) * 10 : 0);
    for (let j = 0; j <= 6; j++) {
      const u = j / 6 - 0.5;
      p.push(x + u * W * (1 + 0.35 * t), y, z + d + Math.cos(u * 3) * 0.5);
      uv.push(u + 0.5, t * H);
      if (i < n && j < 6) {
        const k = i * 7 + j;
        ix.push(k, k + 7, k + 1, k + 1, k + 7, k + 8);
      }
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  const m = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: { ...U },
    vertexShader:
      'varying vec2 u; varying vec3 w; void main(){ u = uv; w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }',
    fragmentShader: `${GLSL_COMMON} varying vec2 u; varying vec3 w; void main(){ float s = u.y * .06 - uTime * .42; float a = texture2D(uNoise, vec2(u.x * 1.1, s)).r, b = texture2D(uNoise, vec2(u.x * 3.1, s * 2.2 - uTime * .2)).r; float f = smoothstep(.32, .68, a * .6 + b * .45); vec3 c = mix(vec3(.42, .56, .6), vec3(.95, .98, 1.), f) * (uFogCol * .75 + uSunCol * .12); float e = smoothstep(0., .14, u.x) * smoothstep(1., .86, u.x); gl_FragColor = vec4(airlight(c, w), e * (.55 + .45 * f)); }`,
  });
  const q = new THREE.Mesh(g, m);
  q.renderOrder = 6;
  w.add3(q);
  w.each((_t, dt) => {
    if (Math.random() < dt * 30) w.puff(x + (Math.random() - 0.5) * W, 0.2, z + 4 + Math.random() * 1.6, 1.2, 0.85, 0.2);
  });
}

const SEA: WorldDef = {
  id: 'sea',
  style: 'sea',
  spots: [
    [-44, 24],
    [0, 28],
    [42, 24],
    [46, -18],
    [0, -26],
    [-46, -22],
  ],
  dome: { world: 'highlands', x: 0, z: 1.2, y: 1.7 },
  sun: [0.74, 0.46, -0.34],
  sunCol: 0xffd3a0,
  sunI: 5.0,
  envI: 0.95,
  fog: [0.0021, 0.05, -1, 0.78],
  fogCol: 0xc4d6dc,
  fogSun: 0xffd6a4,
  afar: 0x799d97,
  under: { dust: 0xf2fbfa, bits: 0xe2f6f8, on: 0x000000, as: 'water' },
  cloud: [0.006, 0.3, 0.0022, 0.0008],
  weather: [0.15, 0, 0, 0],
  wind: [-0.7, 0.6, 1.0],
  sky: {
    zenith: 0x2f7fc4,
    mid: 0x9fd0de,
    horizon: 0xffe0bc,
    ground: 0x3a7f86,
    sun: 0xffbd78,
    sunSize: 1,
    sunGlow: 1.3,
    cloud: 0xfff0dc,
    cloudDark: 0xc79a96,
    cover: 0.55,
    haze: 0.8,
    stars: 0,
    aurora: 0,
    hills: [[0x8fa3b0, 0.035, 0.075, 2.2]],
    low: 'c = mix(c, vec3(.28, .52, .56) * .9 + uSn * pow(max(sd, 0.), 6.) * .5, smoothstep(.012, -.004, h));',
  },
  ground: { dry: 0xe2d3b0, lush: 0xe0d2a8, lush2: 0x9db058, earth: 0xdcc9a0, rock: 0x8f857a, path: 0xe0cda0 },
  grass: {
    dryBase: 0xb29a62,
    dryTip: 0xdcc88e,
    base: 0x6b7a36,
    tip: 0xc2bf62,
    tip2: 0xe6d484,
    h: 0.8,
    hDry: 0.45,
    w: 0.022,
    n: 42000,
    area: 66,
  },
  look: (L) => {
    L.exposure = 1.04;
    L.bloom = 0.5;
    L.shafts = 0.3;
    L.sat = 1.3;
    L.power.set(1.4, 1.4, 1.4);
    L.slope.set(1.24, 1.24, 1.24);
    L.shadowTint.set(0.9, 1.0, 1.1);
    L.lightTint.set(1.05, 1.0, 0.92);
  },
  land: (x, z) => {
    const isl = (cx: number, cz: number, r: number, top: number) => {
      const d = Math.hypot(x - cx, z - cz) + (N3(x, z, 26) - 0.5) * r * 0.5;
      return top * smooth(r, r * 0.45, d) + 5.5 * smooth(r * 1.5, r * 0.8, d);
    };
    const c = Math.hypot(x, z - 1.2),
      h =
        -5.4 +
        1.6 * M2(x, z, 50) +
        Math.max(
          isl(0, 1.2, 17, 1.0),
          isl(82, -58, 22, 5),
          isl(-86, 40, 17, 1.6),
          isl(-78, -74, 26, 3.4),
          isl(88, 40, 13, 1.2),
          isl(16, -78, 15, 1.6),
          isl(30, 72, 9, 0.8),
        );
    const flat = smooth(9, 7, c);
    return [
      h + (0.9 - h) * flat,
      smooth(0.6, 1.2, h) * (1 - flat) * smooth(0.36, 0.6, N3(x, z, 20) + 0.1),
      0,
      smooth(0.35, -0.6, h),
    ];
  },
  build: (w) => {
    const h = w.map.h;
    w.add3(water(w.lu, { deep: 0x0b6684, shallow: 0x62dccb, foam: 0xffffff, clarity: 0.32, wave: 0.2, scale: 1, level: -0.55 }));
    /* piers under every page, and walkways between them */
    const deck = (k: Kit, ax: number, az: number, bx: number, bz: number, wd = 1.7) => {
      const L = Math.hypot(bx - ax, bz - az),
        a = Math.atan2(bx - ax, bz - az),
        n = Math.round(L / 0.42);
      k.push().move(ax, 0.16, az).ry(a);
      /* as far as the page and no further */
      const dry = (t: number, o: number) =>
        w.clear(ax + Math.sin(a) * t + Math.cos(a) * o, az + Math.cos(a) * t - Math.sin(a) * o, 0.42);
      for (let i = 0; i < n; i++) {
        if (!dry(((i + 0.5) / n) * L, wd / 2) && !dry(((i + 0.5) / n) * L, -wd / 2)) continue;
        k.mat({ c: [0xa9906c, 0x9c8462, 0xb59c78][i % 3], m: 0, r: 0.8, p: P.wood }).at(
          Math.sin(i * 7.7) * 0.03,
          0,
          ((i + 0.5) / n) * L,
          (q) => q.box(wd, 0.07, 0.38, 0.015),
        );
      }
      k.mat({ c: 0x7a6248, m: 0, r: 0.85, p: P.wood });
      for (let i = 0; i <= Math.round(L / 3.2); i++)
        for (const s of [-1, 1])
          if (dry((i / Math.round(L / 3.2)) * L, s * (wd / 2 + 0.06)))
            k.at(s * (wd / 2 + 0.06), -5.6, (i / Math.round(L / 3.2)) * L, (q) =>
              q.cyl(0.11, 6.15 + (i % 2 ? 0 : 0.35), 8, 0.02),
            );
      k.pop();
    };
    w.solid((k) => {
      w.def.spots.forEach(([x, z], i) => {
        const s = w.sizes[i];
        k.mat({ c: 0x6f5a44, m: 0, r: 0.85, p: P.wood });
        /* just outside the slab, which it stands on */
        const W = s.w / 2 + MARGIN.x + 0.5,
          H = (s.h + MARGIN.top + MARGIN.foot) / 2 + 0.5,
          m = (MARGIN.foot - MARGIN.top) / 2;
        for (let a = -1; a <= 1; a += 0.5)
          for (let b = -1; b <= 1; b += 0.5)
            if (Math.abs(a) === 1 || Math.abs(b) === 1)
              k.at(x + a * W, -6, z + m + b * H, (q) =>
                q.cyl(0.19, 6 + (Math.abs(a) === 1 && Math.abs(b) === 1 ? 0.75 : 0.22), 10, 0.03),
              );
      });
      deck(k, -9, 6, -35, 18);
      deck(k, 0, 9, 0, 19.5);
      deck(k, 9, 6, 30, 18);
      deck(k, 9, -4, 34, -14);
      deck(k, 0, -8, 0, -17.5);
      deck(k, -9, -4, -34, -16);
      /* the light */
      const lx = 82,
        lz = -58,
        y = h(lx, lz) - 0.4;
      k.push().move(lx, y, lz);
      k.mat(rock(0xa59a88)).turn(
        [
          [4.4, -1],
          [3.7, 0.8],
          [0, 0.9],
        ],
        24,
        0.1,
      );
      const cs = [0xf4efe4, 0xb5362c];
      for (let i = 0; i < 6; i++) {
        const r0 = 2.0 - i * 0.17,
          r1 = 2.0 - (i + 1) * 0.17;
        k.mat({ c: cs[i % 2], m: 0, r: 0.5, p: P.enamel }).at(0, 0.8 + i * 2.1, 0, (q) =>
          q.turn(
            [
              [r0, 0],
              [r1, 2.1],
            ],
            26,
            0,
          ),
        );
      }
      k.mat(MAT.dark).at(0, 13.3, 0, (q) =>
        q.turn(
          [
            [0, 0],
            [1.7, 0],
            [1.7, 0.2],
            [0, 0.2],
          ],
          26,
          0.03,
        ),
      );
      for (let i = 0; i < 14; i++)
        k.push()
          .ry((i / 14) * TAU)
          .move(0, 13.5, 1.6)
          .box(0.05, 0.75, 0.05, 0, false)
          .pop();
      k.at(0, 14.25, 0, (q) => q.torus(1.6, 0.045, 26, 6));
      k.at(0, 13.5, 0, (q) => {
        for (let i = 0; i < 8; i++)
          q.push()
            .ry((i / 8) * TAU)
            .move(0, 0, 0.85)
            .box(0.07, 1.7, 0.07, 0, false)
            .pop();
      });
      k.mat({ c: 0xb5362c, m: 0, r: 0.5, p: P.enamel }).at(0, 15.2, 0, (q) =>
        q.turn(
          [
            [1.15, 0],
            [0.55, 0.65],
            [0, 0.95],
          ],
          26,
          0.03,
        ),
      );
      k.mat(glow(0xffe2a8, 9)).at(0, 13.7, 0, (q) => q.cyl(0.42, 1.2, 14, 0));
      k.pop();
      cottage(k, 76, h(76, -52), -52, 0.4, 0xf2ece0, 0x4f6f86, 2);
      cottage(k, -76, h(-76, -70), -70, 0.5, 0xf6efe2, 0xb0563f, 2);
      cottage(k, -86, h(-86, -76), -76, 0.9, 0xe9dcc6, 0x4f6f86, 2);
    });
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(4.5, 90, 20, 1, true).translate(0, -45, 0).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader:
          'varying float z; varying vec3 n, v; void main(){ z = position.z / 90.; vec4 p = modelViewMatrix * vec4(position, 1.); n = normalize(normalMatrix * normal); v = normalize(p.xyz); gl_Position = projectionMatrix * p; }',
        fragmentShader:
          'varying float z; varying vec3 n, v; void main(){ float a = pow(max(1. - abs(z), 0.), 2.2) * pow(max(abs(dot(n, v)), 0.), 1.5); gl_FragColor = vec4(vec3(1., .86, .58) * a * .5, 1.); }',
      }),
    );
    beam.position.set(82, h(82, -58) + 13.9, -58);
    beam.frustumCulled = false;
    beam.renderOrder = 14;
    w.add3(beam);
    w.each((t) => {
      beam.rotation.y = t * 0.52;
    });
    for (const v of [1, 2])
      w.add3(
        scatter(
          make((k) => palm(k, v)),
          places(
            16,
            60 + v,
            w.map,
            (x, z, y) => (y > 0.5 && Math.hypot(x, z) > 40 && Math.hypot(x - 82, z + 58) > 6 ? 0.5 : 0),
            DOME - 10,
            [0.8, 1.25],
          ),
          w.lu,
          { sway: 0.035 },
        ),
      );
    for (const v of [1, 2])
      w.add3(
        scatter(
          make((k) => boulder(k, 0.9, v * 5, 0x9a8f82)),
          places(
            70,
            70 + v,
            w.map,
            (x, z, y) => (w.clear(x, z, 3) && y > -2.6 && y < 0.9 && Math.hypot(x, z - 1.2) > 10 ? 0.6 : 0),
            DOME - 8,
            [0.4, 1.8],
          ),
          w.lu,
          { pages: false },
        ),
      );
    /* boats, with nowhere to be */
    const boat = (c: number, s: number) =>
      make((k) => {
        const hull: [number, number][] = [];
        for (let i = 0; i < 20; i++) {
          const a = -(i / 20) * TAU;
          hull.push([
            Math.cos(a) * 0.62 * (1 - 0.2 * Math.sin(a) ** 2),
            Math.sin(a) * 1.9 - (Math.sin(a) < 0 ? 0.35 * Math.sin(a) ** 2 : 0),
          ]);
        }
        k.scale(s);
        k.mat({ c, m: 0, r: 0.5, p: P.wood }).slab(hull, 0.55, 0.12);
        k.mat(MAT.oak).at(0, 0.5, 0, (q) =>
          q.slab(
            hull.map(([x, z]) => [x * 0.86, z * 0.88]),
            0.07,
            0.02,
          ),
        );
        k.at(0, 0.5, -0.3, (q) => q.cyl(0.05, 3.2, 8, 0));
        k.mat({ c: 0xf6eedd, m: 0, r: 0.9, p: P.cloth });
        for (const d of [0, 1]) {
          const t = [
            [0.03, 0.95, -0.22],
            [0.03, 3.5, -0.28],
            [0.55, 1.0, 1.35],
          ];
          k.tri(d ? [t[0], t[2], t[1]] : t);
        }
        k.tri([
          [0, 0.9, -0.4],
          [0, 3.3, -0.35],
          [0.1, 0.8, -1.8],
        ]).tri([
          [0, 0.9, -0.4],
          [0.1, 0.8, -1.8],
          [0, 3.3, -0.35],
        ]);
      });
    [
      [-22, -52, 0xb5362c, 1.3],
      [66, 8, 0x2f6f8f, 1.1],
      [-66, 6, 0xe0a02c, 1],
      [22, 58, 0x3f7f5a, 1.2],
    ].forEach(([x, z, c, s], i) => {
      const m = w.add(boat(c, s));
      w.each((t) => {
        const a = t * 0.02 + i;
        m.position.set(x + Math.sin(a) * 7, -0.62 + 0.1 * Math.sin(t * 1.1 + i), z + Math.cos(a * 0.8) * 5);
        m.rotation.set(0.05 * Math.sin(t * 0.9 + i), a + Math.PI / 2, 0.07 * Math.sin(t * 1.2 + i * 2));
      });
    });
    w.add3(
      flyers(34, { x: 10, z: -10, r: 58, y: 13, dy: 5, size: 0.62, speed: 6.5, flap: 6, cols: [0xffffff, 0xf0f0ee, 0xe2e4e6] }),
    );
    w.lamp(82, h(82, -58) + 14, -58, 0);
    w.add3(motes(200, { box: 70, h: 8, size: 0.04, fall: -0.03, drift: 0.5, col: 0xfff0cc, a: 0.6, glow: 1.4, twinkle: 0.8 }));
  },
};

const PATH4 = [
  [-70, 6],
  [-40, 4],
  [-16, 6],
  [-7, 8],
  [8, 8],
  [18, 5],
  [44, 4],
  [66, -2],
  [48, -8],
  [20, -10],
  [-24, -10],
  [-60, -14],
];
const SNOW: WorldDef = {
  id: 'snow',
  style: 'snow',
  spots: [
    [-34, 25],
    [6, 27],
    [44, 23],
    [4, -27],
  ],
  dome: { world: 'sea', x: 0, z: 0.4, y: 0.9 },
  sun: [0.45, 0.6, 0.35],
  sunCol: 0xa8c8ff,
  sunI: 2.5,
  envI: 0.95,
  fog: [0.003, 0.06, 0, 0.8],
  fogCol: 0x142c4c,
  fogSun: 0x3a6494,
  afar: 0x6076a8,
  under: { dust: 0xe6eefb, bits: 0xd5e1f6, on: 0xb9c8e6, as: 'snow' },
  cloud: [0.01, 0.2, 0.001, 0.0005],
  weather: [0, 0.92, 0, 1],
  wind: [0.6, 0.5, 0.45],
  sky: {
    zenith: 0x040b1c,
    mid: 0x0d2646,
    horizon: 0x2f5f8c,
    ground: 0x5a7098,
    sun: 0xcfe0ff,
    sunSize: 1,
    sunGlow: 0.35,
    cloud: 0x24365c,
    cloudDark: 0x101a34,
    cover: 0.3,
    haze: 0.55,
    stars: 1,
    aurora: 1,
    hills: [
      [0x2a3f66, 0.17, 0.2, 1.4],
      [0x1c2d50, 0.1, 0.13, 2.4],
      [0x101c36, 0.05, 0.08, 4],
    ],
  },
  ground: { dry: 0x6a80a6, lush: 0x8aa2c8, lush2: 0x7c96be, earth: 0x7f93b2, rock: 0x4f5a70, path: 0x8a9cba },
  grass: {
    dryBase: 0x5a6a82,
    dryTip: 0xb8c6da,
    base: 0x55677f,
    tip: 0xc7d6ea,
    tip2: 0xd8b98a,
    h: 0.5,
    hDry: 0.34,
    w: 0.018,
    n: 16000,
    area: 66,
    stiff: 1.6,
    snow: 0.7,
  },
  look: (L) => {
    L.exposure = 0.95;
    L.bloom = 0.9;
    L.knee = 0.7;
    L.sat = 1.06;
    L.power.set(1.42, 1.38, 1.34);
    L.slope.set(1.24, 1.25, 1.26);
    L.shadowTint.set(0.9, 1.0, 1.14);
    L.lightTint.set(1.05, 1.0, 0.95);
    L.vignette = 0.42;
  },
  land: (x, z, keep) => {
    const r = Math.hypot(x, z),
      rid = 1 - Math.abs(2 * N(x + 11, z + 50, 80) - 1),
      f = keep(3),
      lake = Math.hypot((x + 52) * 0.8, z + 34),
      far = 0.15 + 0.85 * smooth(20, 80, r - 24);
    let h = ((2.4 * M2(x, z, 50) + 3 * rid) * far + 15 * smooth(88, 150, r) * (0.3 + rid)) * f;
    h = h * smooth(17, 27, lake) - 0.9 * smooth(22, 18, lake);
    const d = Math.hypot(x, z - 0.4);
    if (d < 12) h *= smooth(7.5, 12, d);
    const p = smooth(1.4, 0.7, seg(x, z, PATH4) + N3(x, z) * 0.4);
    return [h, clamp(1 - p - smooth(25, 21, lake) - smooth(7.4, 6.4, d)) * 0.8, p * 0.7, 0];
  },
  build: (w) => {
    const h = w.map.h,
      wild = (x: number, z: number, pad: number) =>
        w.clear(x, z, pad) &&
        seg(x, z, PATH4) > 1.6 &&
        Math.hypot(x, z) > 8 + pad * 0.4 &&
        Math.hypot((x + 52) * 0.8, z + 34) > 23;
    const ice = new THREE.Mesh(
      new THREE.CircleGeometry(31, 48).rotateX(-Math.PI / 2),
      dress(new THREE.MeshStandardMaterial({ color: 0x2c4a6c, roughness: 0.06, metalness: 0.1, envMapIntensity: 1.6 }), {
        key: 'ice',
        color: `{ vec2 q = vWorld.xz; float a = texture2D(uNoise, q * .03).g, b = texture2D(uNoise, q * .11 + .3).g, c = texture2D(uNoise, askew(q) * .05).r; float cr = smoothstep(.05, .0, a) * .7 + smoothstep(.035, .0, b) * .4; float sn = smoothstep(.52, .7, c); diffuseColor.rgb = mix(diffuseColor.rgb * (.5 + .7 * c), vec3(.46, .56, .74), clamp(cr * .5 + sn * .85, 0., 1.)); rg = mix(.05, .8, clamp(sn + cr * .4, 0., 1.)); }`,
      }),
    );
    ice.position.set(-52, -0.34, -34);
    ice.scale.set(1.25, 1, 1);
    ice.receiveShadow = true;
    w.add3(ice);
    for (const v of [1, 2])
      w.add3(
        scatter(
          make((k) =>
            w.q.grass > 0.7
              ? spruce(k, 1.25, v * 23, [0x17363a, 0x27504e, 0x3f6f6c], 1)
              : pine(k, 1.25, v * 23, [0x1c3f3c, 0x244c46, 0x16332f], 1),
          ),
          places(
            125,
            v * 9,
            w.map,
            (x, z) => (wild(x, z, 4) && z < w.nearZ(x) ? smooth(0.45, 0.6, N(x + v * 27, z + 40, 50)) : 0),
            DOME - 5,
            [0.7, 1.7],
          ),
          w.lu,
          { sway: 0.006, dull: 1 },
        ),
      );
    w.add3(
      scatter(
        make((k) => boulder(k, 0.9, 5, 0x5f6a7c)),
        places(60, 47, w.map, (x, z) => (wild(x, z, 1.5) ? 0.3 : 0), DOME - 8, [0.3, 1.6]),
        w.lu,
        {},
      ),
    );
    w.solid((k) => {
      cottage(k, 72, h(72, 8), 8, -1.0, 0x8a6a50, 0x3f4a62, 5);
      cottage(k, -74, h(-74, 20), 20, 1.0, 0x7a5c48, 0x3f4a62, 5);
      w.signs(k, PATH4, 0x5a4a3a);
    });
    w.lanterns(PATH4, lantern, 9);
    w.posts(lantern);
    w.lamp(72.6, h(72, 8) + 1.4, 10.4, 1.4);
    w.add3(motes(1500, { box: 56, h: 22, size: 0.05, fall: 0.85, drift: 0.55, col: 0xf0f6ff, a: 0.85 }));
    w.add3(motes(300, { box: 70, h: 5, size: 0.03, fall: 0.05, drift: 0.3, col: 0xbfe0ff, a: 0.8, glow: 2, twinkle: 1 }));
    w.each((_t, dt) => {
      if (Math.random() < dt * 5) w.smoke(73, h(72, 8) + 4.4, 7, 0.6);
      if (Math.random() < dt * 5) w.smoke(-73, h(-74, 20) + 4.4, 21, 0.6);
    });
  },
};

const VOID: WorldDef = {
  id: 'void',
  style: 'void',
  spots: [
    [0, 0],
    [47, 4],
  ],
  dome: { world: 'snow', x: -38, z: -30, y: 1.4 },
  sun: [-0.5, 0.7, 0.35],
  sunCol: 0xffe2b8,
  sunI: 2.3,
  envI: 0.7,
  fog: [0.0008, 0.05, 0, 0.6],
  fogCol: 0x0a0a14,
  fogSun: 0x1a140c,
  afar: 0x6f5c3c,
  under: { dust: 0xffc873, bits: 0xffc873, on: 0xffae4a, as: 'light' },
  cloud: [0.01, 0, 0, 0],
  weather: [0, 0, 0, 1],
  wind: [0.5, 0.2, 0.2],
  sky: {
    zenith: 0x020206,
    mid: 0x04040c,
    horizon: 0x0a0914,
    ground: 0x050509,
    sun: 0xffe2b8,
    sunSize: 0,
    sunGlow: 0,
    cloud: 0x0,
    cloudDark: 0x0,
    cover: 0,
    haze: 0,
    stars: 1.5,
    aurora: 0,
    hills: [],
  },
  ground: null,
  grass: null,
  look: (L) => {
    L.exposure = 1.25;
    L.bloom = 1.05;
    L.knee = 0.8;
    L.sat = 1.16;
    L.power.set(1.22, 1.22, 1.2);
    L.vignette = 0.5;
    L.grain = 0.02;
  },
  land: () => [0, 0, 0, 0],
  build: (w) => {
    /* a black mirror, and the spiral the page is only one turn of */
    const m = dress(new THREE.MeshStandardMaterial({ color: 0x030306, roughness: 0.16, metalness: 0.6, envMapIntensity: 1.3 }), {
      key: 'mirror',
      noFog: true,
      color: `{ vec2 q = vWorld.xz; if (dot(q, q) > ${(DOME * DOME).toFixed(1)}) discard; float n = texture2D(uNoise, q * .02).r, r = length(q);
        rg = .1 + .16 * n; vec3 g = vec3(1., .68, .28);
        vec2 c = vec2(4.92, 2.35), d = q - c; float th = atan(d.y, d.x), lr = log(max(length(d), 1e-3)) / .30634896; float k = fract((lr - th) / 6.2831853 + uK.x); float w = min(k, 1. - k) * 6.2831853 * .30634896 * length(d); float px = fwidth(length(d)) * 1.2; float ln = smoothstep(.05 + px, .02, w) * smoothstep(13.5, 17., r) * smoothstep(145., 30., r);
        for (int i = 1; i < 7; i++) { float R = 13. * exp(.4812 * float(i)); ln = max(ln, .32 * smoothstep(.03 + px, 0., abs(r - R)) * smoothstep(145., 60., r)); }
        float tick = smoothstep(.012, .0, abs(fract(atan(q.y, q.x) / 6.2831853 * 60.) - .5) - .0) * 0.; glowOut += g * (ln * (1.4 + .5 * sin(r * .4 - uTime * .8)) + tick); }`,
      uniforms: { uK: { value: new THREE.Vector4(0, 0, 0, 0) } },
      fragmentPars: 'uniform vec4 uK;',
    });
    const f = new THREE.Mesh(new THREE.CircleGeometry(DOME, 96).rotateX(-Math.PI / 2), m);
    f.receiveShadow = true;
    w.add3(f);
    w.add3(motes(700, { box: 90, h: 34, size: 0.05, fall: -0.12, drift: 0.12, col: 0xffd08a, a: 0.9, glow: 2.4, twinkle: 0.9 }));
  },
};

export const WORLD_DEFS: Record<string, WorldDef> = { meadow: MEADOW, highlands: HIGHLANDS, sea: SEA, snow: SNOW, void: VOID };
export const ORDER = ['meadow', 'highlands', 'sea', 'snow', 'void'];
export { defaultLook };
