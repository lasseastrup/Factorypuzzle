/* All the belts of one plot, as one piece of geometry. Each vertex knows which belt it belongs to, and
   looks the belt's state up in a small texture: how far the surface has moved, whether it is lit up,
   how full it is. So a hundred belts are one draw call, and highlighting one costs four bytes. */

import * as THREE from 'three';
import { type Path } from '../model/path.ts';
import { dress } from './shade.ts';

/** how wide the belt is, how thick its rails are and how high they stand, by grade. Two belts are never nearer than a metre */
const GRADE: [number, number, number][] = [
  [0.62, 0.055, 0.055],
  [0.71, 0.07, 0.07],
  [0.79, 0.085, 0.085],
];
export const grade = (tier?: number | null) => GRADE[(tier || 1) - 1] || GRADE[0];
const MAXL = 256;

/** what the shader should know about each belt */
export class BeltState {
  data = new Float32Array(MAXL * 4);
  tex: THREE.DataTexture;
  constructor() {
    this.tex = new THREE.DataTexture(this.data, MAXL, 1, THREE.RGBAFormat, THREE.FloatType);
    this.tex.magFilter = this.tex.minFilter = THREE.NearestFilter;
    this.tex.needsUpdate = true;
  }
  /** scroll in metres; light 0..1; fill 0..1.3 (flow over capacity); ghost 0..1 */
  set(i: number, scroll: number, light: number, fill: number, ghost: number) {
    const k = (i % MAXL) * 4,
      d = this.data;
    d[k] = scroll % 64;
    d[k + 1] = light;
    d[k + 2] = fill;
    d[k + 3] = ghost;
  }
  flush() {
    this.tex.needsUpdate = true;
  }
}

/** thin a path: keep a sample wherever it bends or climbs */
function keep(p: Path): number[] {
  const out = [0];
  let last = 0;
  for (let i = 1; i < p.n - 1; i++) {
    const turn = p.tx[last] * p.tx[i] + p.tz[last] * p.tz[i] < 0.9985,
      climb =
        Math.abs(p.y[i] - (p.y[last] + (p.y[Math.min(p.n - 1, i + 1)] - p.y[last]) * ((i - last) / (i + 1 - last)))) > 0.004;
    if (turn || climb || i - last >= 20) {
      if (last !== i - 1 && (turn || climb)) out.push(i - 1);
      out.push(i);
      last = i;
    }
  }
  out.push(p.n - 1);
  return out.filter((v, k) => !k || v !== out[k - 1]);
}

export interface BeltIn {
  path: Path;
  tier: number;
  i: number;
  /** which of its ends, the first and the last, are out in the open: at a bell, or still in the hand */
  bare?: [boolean, boolean];
}

export function beltGeometry(list: BeltIn[]): THREE.BufferGeometry {
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    info: number[] = [],
    idx: number[] = [];
  const v = (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    s: number,
    i: number,
    kind: number,
    tier: number,
  ) => {
    pos.push(x, y, z);
    nor.push(nx, ny, nz);
    uv.push(u, s);
    info.push(i, kind, tier);
    return pos.length / 3 - 1;
  };
  for (const { path: p, tier, i, bare } of list) {
    const ks = keep(p),
      [wide, w, top] = grade(tier),
      W = wide / 2;
    /* across the belt: position, height, normal, kind (0 surface, 1 rail, 2 skirt, 3 legs, 4 bearings) */
    const strip = (a: [number, number], b: [number, number], n: [number, number], kind: number) => {
      let pa = -1,
        pb = -1;
      for (const k of ks) {
        const s = (k / (p.n - 1)) * p.len,
          sx = p.tz[k],
          sz = -p.tx[k],
          q0 = Math.max(0, k - 1),
          q1 = Math.min(p.n - 1, k + 1),
          sl = (p.y[q1] - p.y[q0]) / ((q1 - q0) * (p.len / (p.n - 1)));
        const ny = n[1] / Math.hypot(1, sl),
          nt = -sl * ny;
        const A = v(
          p.x[k] + sx * a[0],
          p.y[k] + a[1],
          p.z[k] + sz * a[0],
          sx * n[0] + p.tx[k] * nt,
          ny,
          sz * n[0] + p.tz[k] * nt,
          a[0] / W,
          s,
          i,
          kind,
          tier,
        );
        const B = v(
          p.x[k] + sx * b[0],
          p.y[k] + b[1],
          p.z[k] + sz * b[0],
          sx * n[0] + p.tx[k] * nt,
          ny,
          sz * n[0] + p.tz[k] * nt,
          b[0] / W,
          s,
          i,
          kind,
          tier,
        );
        if (pa >= 0) idx.push(pa, pb, B, pa, B, A);
        pa = A;
        pb = B;
      }
    };
    const low = -0.12,
      c = 0.014;
    strip([W, 0], [-W, 0], [0, 1], 0);
    for (const g of [1, -1]) {
      /* rail: inner face, chamfer, top, chamfer, outer face down to the skirt */
      const I = W,
        O = W + w,
        P: [number, number][] = [
          [I, 0],
          [I, top - c],
          [I + c, top],
          [O - c, top],
          [O, top - c],
          [O, low],
          [O - 0.05, low - 0.05],
        ];
      const N: [number, number][] = [
        [-1, 0],
        [-0.7, 0.7],
        [0, 1],
        [0.7, 0.7],
        [1, 0],
        [0.7, -0.7],
      ];
      for (let q = 0; q < N.length; q++) {
        const a: [number, number] = [P[q][0] * g, P[q][1]],
          b: [number, number] = [P[q + 1][0] * g, P[q + 1][1]],
          n: [number, number] = [N[q][0] * g, N[q][1]];
        if (g > 0) strip(b, a, n, q === 5 ? 2 : 1);
        else strip(a, b, n, q === 5 ? 2 : 1);
      }
    }
    /* where one can see its end, it goes round a roller, held between the ends of the rails by a bearing on each side */
    for (const end of [0, p.n - 1]) {
      if (bare && !bare[end ? 1 : 0]) continue;
      const d = end ? 1 : -1,
        ox = p.tx[end] * d,
        oz = p.tz[end] * d,
        sx = p.tz[end],
        sz = -p.tx[end],
        s0 = end ? p.len : 0,
        R = 0.07;
      /* a point so far to the side, so high above the belt and so far beyond its end */
      const at = (side: number, up: number, out: number, n: [number, number, number], u: number, s: number, kind: number) =>
        v(
          p.x[end] + sx * side + ox * out,
          p.y[end] + up,
          p.z[end] + sz * side + oz * out,
          sx * n[0] + ox * n[2],
          n[1],
          sz * n[0] + oz * n[2],
          u,
          s,
          i,
          kind,
          tier,
        );
      /* a flat face with that outline, whichever way round it was given */
      const face = (pts: [number, number, number][], n: [number, number, number], kind: number) => {
        const [a, b, c2] = pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
          way =
            b
              .sub(a)
              .cross(c2.sub(a))
              .dot(new THREE.Vector3(...n)) *
              d >
            0,
          ids = pts.map(([side, up, out]) => at(side, up, out, n, side / W, s0 + d * out, kind));
        for (let q = 2; q < ids.length; q++) idx.push(ids[0], ids[way ? q - 1 : q], ids[way ? q : q - 1]);
      };
      const N = 7,
        turn = Array.from({ length: N + 1 }, (_, q) => (q / N) * Math.PI);
      let l0 = -1,
        r0 = -1;
      for (const a of turn) {
        const n: [number, number, number] = [0, Math.cos(a), Math.sin(a)],
          y = R * (n[1] - 1),
          l = at(W, y, R * n[2], n, 1, s0 + d * a * R, 0),
          r = at(-W, y, R * n[2], n, -1, s0 + d * a * R, 0);
        if (l0 >= 0) {
          if (d > 0) idx.push(l0, r0, r, l0, r, l);
          else idx.push(l0, r, r0, l0, l, r);
        }
        l0 = l;
        r0 = r;
      }
      for (const g of [1, -1]) {
        const O = W + w,
          rail: [number, number][] = [
            [W, top - c],
            [W + c, top],
            [O - c, top],
            [O, top - c],
            [O, low],
            [O - 0.05, low - 0.05],
            [W, low],
          ];
        face(
          rail.map(([x, y]) => [x * g, y, 0]),
          [0, 0, 1],
          1,
        );
        face(
          turn.map((a) => [W * g, R * (Math.cos(a) - 1), R * Math.sin(a)]),
          [g, 0, 0],
          3,
        );
        const rim = Array.from({ length: 12 }, (_, q) => (q / 12) * Math.PI * 2),
          r = 0.036,
          out = O + 0.014,
          pin = (a: number, side: number): [number, number, number] => [side * g, Math.cos(a) * r - R, Math.sin(a) * r - 0.06];
        face(
          rim.map((a) => pin(a, out)),
          [g, 0, 0],
          4,
        );
        rim.forEach((a, q) => {
          const b = rim[(q + 1) % 12],
            m = q === 11 ? a + Math.PI / 12 : (a + b) / 2;
          face([pin(a, O), pin(b, O), pin(b, out), pin(a, out)], [0, Math.cos(m), Math.sin(m)], 4);
        });
      }
    }
    /* legs */
    const step = 1.5,
      m = Math.max(1, Math.round((p.len - 0.6) / step));
    for (let q = 0; q <= m; q++) {
      const s = 0.3 + ((p.len - 0.6) * q) / m,
        k = Math.round((s / p.len) * (p.n - 1)),
        h = p.y[k] - 0.13;
      if (k < 0 || h < 0.02) continue;
      const tx = p.tx[k],
        tz = p.tz[k],
        sx = tz,
        sz = -tx;
      for (const g of [-1, 1]) {
        const cx = p.x[k] + sx * g * (W + 0.02),
          cz = p.z[k] + sz * g * (W + 0.02),
          r = 0.035;
        for (const [dx, dz] of [
          [1, 0],
          [0, 1],
          [-1, 0],
          [0, -1],
        ]) {
          const ex = -dz,
            ez = dx,
            X = cx + dx * r,
            Z = cz + dz * r;
          const a = v(X - ex * r, 0, Z - ez * r, dx, 0, dz, 0, s, i, 3, tier),
            b = v(X + ex * r, 0, Z + ez * r, dx, 0, dz, 0, s, i, 3, tier),
            c2 = v(X + ex * r, h, Z + ez * r, dx, 0, dz, 0, s, i, 3, tier),
            d = v(X - ex * r, h, Z - ez * r, dx, 0, dz, 0, s, i, 3, tier);
          idx.push(b, a, d, b, d, c2);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 3));
  g.setIndex(idx);
  if (pos.length) g.computeBoundingSphere();
  return g;
}

export function beltMaterial(state: BeltState): THREE.MeshStandardMaterial {
  return dress(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0 }), {
    key: 'belt',
    batch: true,
    uniforms: { uBelt: { value: state.tex }, uShow: beltShow },
    vertexPars:
      'attribute vec2 aUv; attribute vec3 aInfo; varying vec2 vBuv; varying vec3 vInfo; varying vec4 vBst; uniform sampler2D uBelt;',
    vertex: `vBuv = aUv; vInfo = aInfo; vBst = texelFetch(uBelt, ivec2(int(aInfo.x + .5), 0), 0);`,
    fragmentPars: 'varying vec2 vBuv; varying vec3 vInfo; varying vec4 vBst; uniform vec4 uShow;',
    color: `
      float kind = floor(vInfo.y + .5), tier = floor(vInfo.z + .5);
      vec3 railc = tier < 1.5 ? vec3(.34, .36, .39) : tier < 2.5 ? vec3(.045, .16, .58) : vec3(.86, .54, .16);
      vec4 bn = texture2D(uNoise, vec2(vBuv.x * .2, vBuv.y * .25));
      if (kind < .5) {
        float s = vBuv.y - vBst.x, a = abs(vBuv.x), px = fwidth(vBuv.y) + 1e-4;
        vec4 rb = texture2D(uNoise, vec2(vBuv.x * .3, s * .5));
        diffuseColor.rgb = vec3(.036, .036, .042) * (.75 + .6 * rb.b);
        /* slats, and a chevron every so often to say which way */
        float sl = abs(fract(s / .16) - .5) * .16; diffuseColor.rgb *= mix(.45, 1., smoothstep(.004, .012 + px, sl));
        float f = fract((s + a * .16) / 1.28) * 1.28, ch = 0.; /* one, two or three together, for sixty, twice that and twice that */
        for (float q = 0.; q < 3.; q++) if (q < tier - .5) ch = max(ch, smoothstep(px, 0., abs(f - .12 - q * .2) - .06));
        ch *= smoothstep(.62, .56, a);
        vec3 cc = tier < 1.5 ? vec3(.34, .33, .3) : tier < 2.5 ? vec3(.2, .44, 1.) : vec3(1., .66, .2);
        diffuseColor.rgb = mix(diffuseColor.rgb, cc * (.6 + .5 * rb.r), ch * (tier > 1.5 ? .8 : .55)); rg = .62 - .18 * ch;
        glowOut += cc * ch * vBst.y * .9;
        /* the load, when asked for */
        float load = clamp(vBst.z, 0., 1.3); vec3 lc = load > .985 ? vec3(1., .36, .1) : mix(vec3(.1, .5, .8), vec3(.95, .75, .2), smoothstep(.3, .95, load));
        glowOut += lc * uShow.x * (.35 + .65 * step(a * 1.02, load)) * .55; diffuseColor.rgb *= 1. - uShow.x * .7;
      } else if (kind < 1.5) { bool enamel = tier > 1.5 && tier < 2.5; diffuseColor.rgb = railc * (.8 + .4 * bn.a); mt = enamel ? .2 : 1.; rg = tier > 2.5 ? .24 : enamel ? .3 : .34 + (bn.b - .5) * .2; glowOut += vec3(1., .75, .4) * vBst.y * .35; }
      else if (kind < 2.5) { diffuseColor.rgb = vec3(.03, .032, .036); mt = .5; rg = .6; }
      else if (kind < 3.5) { diffuseColor.rgb = vec3(.07, .072, .08) * (.7 + .5 * bn.r); mt = .7; rg = .5; }
      else { diffuseColor.rgb = vec3(.8, .5, .16) * (.85 + .3 * bn.a); mt = 1.; rg = .28; } /* the bearings */
      if (vBst.w > .001) { float gs = step(.5, fract((vWorld.x + vWorld.z) * 3. + uTime * .6)); glowOut += uShow.yzw * (kind < .5 ? .5 : 1.1) * vBst.w; diffuseColor.rgb = mix(diffuseColor.rgb, uShow.yzw * .3, vBst.w * .8); if (kind > 1.5 && gs < .5) discard; }
      rg = mix(rg, rg * .55, uWeather.x * .7); if (kind > .5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .9, .97), uWeather.y * .6 * smoothstep(.6, .95, wnG.y));`,
  });
}
/** x: how strongly the load is shown; yzw: colour of a belt being drawn */
export const beltShow = { value: new THREE.Vector4(0, 0.45, 0.8, 1) };
