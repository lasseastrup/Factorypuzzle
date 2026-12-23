/* What the worlds are made of: a painted sky, ground, grass, trees, water.

   Each world is a disc 150 m in radius under a dome, and the far hills are painted on the inside of the
   glass. Nobody needs to know that until they are shown. */

import * as THREE from 'three';
import { Kit, P } from './kit.ts';
import { fbm, mulberry } from './noise.ts';
import { GLSL_COMMON, U, dress } from './shade.ts';

export const DOME = 150;
export const MAPN = 256,
  MAPW = 330;
const TAU = Math.PI * 2;
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/* ------------------------------------------------------------------------------- the lie of the land */

/** height, grass, path, damp — sampled by the ground, the grass and the water */
export class LandMap {
  h: (x: number, z: number) => number;
  data: Float32Array;
  tex: THREE.DataTexture;
  constructor(f: (x: number, z: number) => [number, number, number, number]) {
    this.data = new Float32Array(MAPN * MAPN * 4);
    const half = new Uint16Array(MAPN * MAPN * 4);
    for (let j = 0; j < MAPN; j++)
      for (let i = 0; i < MAPN; i++) {
        const x = ((i + 0.5) / MAPN - 0.5) * MAPW,
          z = ((j + 0.5) / MAPN - 0.5) * MAPW,
          v = f(x, z),
          k = (j * MAPN + i) * 4;
        for (let q = 0; q < 4; q++) {
          this.data[k + q] = v[q];
          half[k + q] = THREE.DataUtils.toHalfFloat(v[q]);
        }
      }
    this.tex = new THREE.DataTexture(half, MAPN, MAPN, THREE.RGBAFormat, THREE.HalfFloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
    this.tex.needsUpdate = true;
    this.h = (x, z) => this.at(x, z, 0);
  }
  at(x: number, z: number, q: number) {
    const u = clamp((x / MAPW + 0.5) * MAPN - 0.5, 0, MAPN - 1.001),
      v = clamp((z / MAPW + 0.5) * MAPN - 0.5, 0, MAPN - 1.001),
      i = u | 0,
      j = v | 0,
      a = u - i,
      b = v - j,
      d = this.data,
      k = (j * MAPN + i) * 4 + q,
      w = MAPN * 4;
    return (d[k] * (1 - a) + d[k + 4] * a) * (1 - b) + (d[k + w] * (1 - a) + d[k + w + 4] * a) * b;
  }
}
/** Pages that have come up through the ground, or are about to: centre and half-size; and how high above it the middle is,
    and how much lower that gets with every metre to the right and every metre towards the reader. Grass keeps off. */
export const PAGES = 8;
export const landUniforms = (map: LandMap) => ({
  uMap: { value: map.tex },
  uPages: { value: Array.from({ length: PAGES }, () => new THREE.Vector4(0, 0, -9, -9)) },
  uPageUp: { value: Array.from({ length: PAGES }, () => new THREE.Vector4(-9, 0, 0, 0)) },
});
export type LandU = ReturnType<typeof landUniforms>;
const LAND_GLSL = `uniform sampler2D uMap; uniform vec4 uPages[${PAGES}]; uniform vec4 uPageUp[${PAGES}];
vec4 landAt(vec2 p){ return textureLod(uMap, p / ${MAPW.toFixed(1)} + .5, 0.); }
/* how high a page is here, and whether the ground has given way to it */
float pageAt(int i, vec2 p){ return uPageUp[i].x - dot(p - uPages[i].xy, uPageUp[i].yz); }
float given(int i, vec2 p){ return smoothstep(-.6, -.15, pageAt(i, p)); }
float offPage(vec2 p, float pad){ float o = 1.; for (int i = 0; i < ${PAGES}; i++) { vec2 d = abs(p - uPages[i].xy) - uPages[i].zw - pad; float q = max(d.x, d.y); o = min(o, mix(1., smoothstep(-.02, .5, q), given(i, p))); } return o; }
/* the wind: noise with everything taken out of it that is too quick to be weather, and no corners left between its points */
float gust(vec2 p){ p = p * 32. - .5; vec2 i = floor(p), f = p - i; f = f * f * f * (f * (f * 6. - 15.) + 10.); return textureLod(uNoise, (i + f + .5) / 32., 3.).r; }`;

/* ------------------------------------------------------------------------------- ground */

export interface GroundStyle {
  /** asleep, awake, and awake in another mood; bare earth; rock; path */
  dry: number;
  lush: number;
  lush2: number;
  earth: number;
  rock: number;
  path: number;
  extra?: string;
  rough?: number;
  pars?: string;
}
const col = (c: number) => ({ value: new THREE.Color(c) });
/** Bare rock is read from the side, or it runs down the hill like wax: beds of stone, blocks standing in them, cracks
    between. Gives how light it is, how far it stands out, and which way it leans. */
const CRAG = `
#define NT(u, k) textureLod(uNoise, u, log2(max(fp * (k) * 256., 1e-3)))
vec2 cragOn(vec2 u, float fp){ float w = NT(u * .021, .021).r - .5, w2 = NT(u * .083, .083).r - .5; vec2 q = u + vec2(w2 * 2.4, w * 6.);
  float bed = NT(vec2(q.x * .005, q.y * .0135), .0135).a, bl = NT(vec2(q.x * .058, q.y * .031), .058).g, sm = NT(q * vec2(.19, .115), .19).g, gr = NT(u * .31, .31).r;
  float ledge = smoothstep(.36, .62, bed), crack = smoothstep(.0, .1, bl) * mix(1., smoothstep(.0, .16, sm), .45);
  return vec2((.6 + .46 * ledge) * mix(.46, 1., crack) * (.74 + .52 * gr) * (1. + w * .7), ledge * .9 + crack * .3 + gr * .3); }
vec2 crag(vec3 p, vec3 n, float fp, out vec3 lean){ float k = smoothstep(.32, .68, abs(n.x) / (abs(n.x) + abs(n.z) + 1e-4)), e = clamp(fp * 1.5, .16, 1.2); vec2 a = vec2(0.), b = vec2(0.); lean = vec3(0.);
  if (k < .99) { a = cragOn(p.xy, fp); lean += (1. - k) * vec3(cragOn(p.xy + vec2(e, 0.), fp).y - a.y, cragOn(p.xy + vec2(0., e), fp).y - a.y, 0.) / e; }
  if (k > .01) { vec2 q = p.zy + 37.; b = cragOn(q, fp); lean += k * vec3(0., cragOn(q + vec2(0., e), fp).y - b.y, cragOn(q + vec2(e, 0.), fp).y - b.y) / e; } return mix(a, b, k); }`;
export function ground(map: LandMap, lu: LandU, g: GroundStyle, res = 220): THREE.Mesh {
  /* finer in the middle, where the camera lives */
  const N = res,
    R = DOME + 6,
    pos: number[] = [],
    nor: number[] = [],
    ix: number[] = [],
    f = (u: number) => {
      const s = Math.sign(u),
        a = Math.abs(u);
      return s * R * (0.62 * a + 0.38 * a * a * a);
    };
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      const x = f((i / N) * 2 - 1),
        z = f((j / N) * 2 - 1),
        e = 0.7;
      pos.push(x, map.h(x, z), z);
      const n = new THREE.Vector3(map.h(x - e, z) - map.h(x + e, z), 2 * e, map.h(x, z - e) - map.h(x, z + e)).normalize();
      nor.push(n.x, n.y, n.z);
    }
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i,
        b = a + 1,
        c = a + N + 1,
        d = c + 1,
        x = pos[a * 3],
        z = pos[a * 3 + 2];
      if (Math.hypot(x, z) > DOME + 4) continue;
      ix.push(a, c, b, b, c, d);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(ix);
  geo.computeBoundingSphere();
  const m = dress(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
    key: 'ground' + (g.extra ? g.extra.length : ''),
    uniforms: {
      ...lu,
      uDry: col(g.dry),
      uLush: col(g.lush),
      uLush2: col(g.lush2),
      uEarth: col(g.earth),
      uRock: col(g.rock),
      uPath: col(g.path),
    },
    fragmentPars:
      LAND_GLSL +
      CRAG +
      'float lumps(vec2 q){ return texture2D(uNoise, aslant(q) * .16).r + .35 * texture2D(uNoise, askew(q) * .7).r; }' +
      'uniform vec3 uDry, uLush, uLush2, uEarth, uRock, uPath; float cliffK = 0.; vec3 cliffN = vec3(0.);' +
      (g.pars || ''),
    color: `
      vec2 gp = vWorld.xz; if (dot(gp, gp) > ${((DOME + 0.5) ** 2).toFixed(1)}) discard;
      vec4 gm = texture2D(uMap, gp / ${MAPW.toFixed(1)} + .5), a1 = texture2D(uNoise, askew(gp) * .013), a2 = texture2D(uNoise, askew(gp) * .09), a3 = texture2D(uNoise, aslant(gp) * .55);
      float al = lifeAt(gp), slope = 1. - wnG.y;
      vec3 aw = mix(uLush, uLush2, smoothstep(.38, .68, a1.r * .75 + a2.r * .3)); aw *= .72 + .5 * a2.r; aw *= .8 + .4 * a3.b;
      vec3 dr = uDry * (.74 + .5 * a2.r) * (.85 + .3 * a3.b);
      vec3 gc = mix(dr, aw, al); float bare = clamp(1. - gm.g, 0., 1.);
      vec3 er = mix(uEarth * .55, uEarth, a2.r) * (.75 + .5 * a3.r); gc = mix(gc, er, smoothstep(.35, .8, bare + (a2.r - .5) * .7) * .85);
      gc = mix(gc, uPath * (.7 + .55 * a3.r), smoothstep(.35, .65, gm.b + (a2.r - .5) * .35));
      cliffK = smoothstep(.2, .34, slope + (a2.r - .5) * .16);
      float fp = length(fwidth(vWorld)); if (cliffK > .004) { vec2 cliffV = crag(vWorld, wnG, fp, cliffN); vec3 rk = uRock * cliffV.x * 1.12; rk = mix(rk, mix(uDry, uLush, al) * (.5 + .5 * a3.r), smoothstep(.52, .8, a2.r * .5 + a1.r * .3 + cliffV.y * .12) * smoothstep(.62, .3, slope) * .8); gc = mix(gc, rk, cliffK); }
      gc *= mix(1., .62, clamp(gm.a, 0., 1.)); rg = ${(g.rough ?? 0.95).toFixed(2)} - .45 * clamp(gm.a, 0., 1.);
      { float op = 1., dug = 0.; for (int i = 0; i < ${PAGES}; i++) { float l = length(max(abs(gp - uPages[i].xy) - uPages[i].zw, 0.)), u = given(i, gp + (vec2(a2.r, a3.r) - .5) * 9.); op = min(op, mix(1., smoothstep(-.3, 1.6, l), smoothstep(-.1, .4, pageAt(i, gp)))); dug = max(dug, smoothstep(0., .16, u * 1.3 - a2.r - l * 2.2)); } gc = mix(gc, er, dug); gc *= mix(.45, 1., op); }
      diffuseColor.rgb = gc; ${g.extra || ''}
      { float sn = uWeather.y * smoothstep(.45, .8, wnG.y + (a2.r - .5) * .2); vec3 sc = vec3(.5, .58, .74) * (.86 + .22 * a2.r); float sp = step(.985, hash12(floor(gp * 34.))) * step(.5, a3.b); diffuseColor.rgb = mix(diffuseColor.rgb, sc, sn); rg = mix(rg, .78, sn); glowOut += uSunCol * sp * sn * .16; }
      { float ed = lifeEdge(gp); vec2 gq = gp * 6., gi = floor(gq), gf = fract(gq) - .5; float gh = hash12(gi); glowOut += vec3(1., .78, .36) * ed * (.05 + 7. * step(.86, gh) * smoothstep(.3, .0, length(gf - .3 * vec2(cos(gh * 90.), sin(gh * 90.)))) * (.5 + .5 * sin(uTime * 9. + gh * 80.))); }`,
    normal: `{ vec2 q = vWorld.xz; float e = .35; float b0 = lumps(q), b1 = lumps(q + vec2(e, 0.)), b2 = lumps(q + vec2(0., e)); vec3 wn2 = normalize(vWN + vec3(b0 - b1, 0., b0 - b2) * .55);
      wn2 = normalize(wn2 - cliffN * .5 * clamp(cliffK, 0., 1.));
      normal = normalize((viewMatrix * vec4(wn2, 0.)).xyz); }`,
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

/* ------------------------------------------------------------------------------- grass */

export interface GrassStyle {
  dryBase: number;
  dryTip: number;
  base: number;
  tip: number;
  tip2: number;
  h: number;
  hDry: number;
  w: number;
  n: number;
  area: number;
  stiff?: number;
  snow?: number;
}
/** A blade that is thinner than a pixel is there in one picture and gone in the next. So none is drawn thinner than one. Where they
    would be, there are fewer of them instead, and those are whole: a field of grass looks the same from there. And at its edges a blade
    fades into what is most likely behind it, by as much of each pixel as it leaves free. */
export class Grass {
  mesh: THREE.Mesh;
  u: any;
  area: number;
  constructor(lu: LandU, s: GrassStyle, soil: GroundStyle, density: number) {
    const n = Math.round(s.n * density),
      g = new THREE.InstancedBufferGeometry(),
      r = mulberry(11);
    this.area = s.area;
    /* a tuft: three blades in two pieces, each a side (-1, 1), a height, and which blade it is */
    const P0: number[] = [],
      ix: number[] = [];
    for (let q = 0; q < 3; q++) {
      const o = P0.length / 3;
      for (const t of [0, 0.45, 1]) P0.push(-1, t, q, 1, t, q);
      for (const k of [0, 2]) ix.push(o + k, o + k + 1, o + k + 3, o + k, o + k + 3, o + k + 2);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P0, 3));
    g.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        P0.map((_, i) => (i % 3 === 1 ? 1 : 0)),
        3,
      ),
    );
    g.setIndex(ix);
    const A = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      A[i * 4] = r();
      A[i * 4 + 1] = r();
      A[i * 4 + 2] = r();
      A[i * 4 + 3] = r();
    }
    g.setAttribute('iB', new THREE.InstancedBufferAttribute(A, 4));
    g.instanceCount = n;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.u = {
      ...lu,
      uC: { value: new THREE.Vector4(0, 0, s.area, 1) },
      uDB: col(s.dryBase),
      uDT: col(s.dryTip),
      uB: col(s.base),
      uT1: col(s.tip),
      uT2: col(s.tip2),
      uDry: col(soil.dry),
      uLush: col(soil.lush),
      uLush2: col(soil.lush2),
      uEarth: col(soil.earth),
      uG: { value: new THREE.Vector4(s.h, s.hDry, s.w, s.stiff ?? 1) },
      uSn: { value: s.snow || 0 },
      /** metres that a pixel covers, one metre from the eye */
      uPix: { value: 0.001 },
    };
    const m = dress(new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, side: THREE.DoubleSide }), {
      key: 'grass',
      uniforms: this.u,
      vertexPars:
        LAND_GLSL +
        `attribute vec4 iB; uniform vec4 uC, uG; uniform vec3 uDry, uLush, uLush2, uEarth, uB, uT1, uT2; uniform float uPix; varying vec4 vB; varying float vAl; varying vec2 vS; varying vec3 vBack;
        /* the colour of the ground, more or less */
        vec3 soil(vec2 p, float al, float bare){ float a = textureLod(uNoise, askew(p) * .013, 0.).r, b = textureLod(uNoise, askew(p) * .09, 0.).r; vec3 c = mix(uDry * (.74 + .5 * b), mix(uLush, uLush2, smoothstep(.38, .68, a * .75 + b * .3)) * (.72 + .5 * b), al);
          c = mix(c, mix(uEarth * .55, uEarth, b), smoothstep(.35, .8, bare + (b - .5) * .7) * .85); return mix(c, vec3(.5, .58, .74) * (.86 + .22 * b), uWeather.y); }`,
      vertexWorld: `
        vec2 bp = (fract(iB.xy - uC.xy / uC.z) - .5) * uC.z + uC.xy; vec4 L = landAt(bp);
        float al = lifeAt(bp), dc = length((bp - uC.xy) / (uC.z * .5)), clump = textureLod(uNoise, bp * .045, 0.).r;
        float keep = step(iB.z * .9 + .05, L.g * offPage(bp, .0)) * smoothstep(1., .8, dc) * step(dot(bp, bp), ${((DOME - 2) ** 2).toFixed(1)});
        float hh = mix(uG.y, uG.x, al) * (.45 + .75 * iB.w) * (.45 + 1.15 * clump) * keep * uC.w * (.35 + .65 * smoothstep(0., .5, offPage(bp, 1.1)));
        vBack = soil(bp, al, 1. - L.g);
        float an = iB.z * 41. + iB.w * 17. + position.z * 2.09; vec2 fd = vec2(cos(an), sin(an)); vec3 cr = vec3(-fd.y, 0., fd.x); bp += fd * .055 * step(.5, position.z); hh *= 1. - .16 * position.z;
        float t = position.y; vec2 go = uWind.xy * uTime, lean = fd * (.28 + .3 * iB.w) + uWind.xy * uWind.z * ((gust(bp * .018 - go * .026) - .32) * 1.5 + (gust(bp * .09 - go * .07) - .5) * .55) / uG.w;
        /* how wide it looks from here, in pixels, on a day with an even wind (no blade may come and go with the gusts); and if that is less than one, whether it is one of those that stand for the others */
        vec3 eye = vec3(bp.x, L.r, bp.y) - cameraPosition, side = cross(vec3(fd * (.28 + .3 * iB.w) + uWind.xy * uWind.z * .25 / uG.w, .9).xzy, eye); float px = uPix * length(eye), hw = uG.z * (.7 + .6 * iB.w) * abs(dot(side, cr)) / max(length(side), 1e-4) * keep / px;
        hh *= clamp((hw * 1.7 - .8 * fract(iB.w * 57.3 + iB.z * 13.7 + position.z * .381)) * 5., 0., 1.); float thin = smoothstep(2.2, .6, hw); hw = max(hw, .55); lean *= hh;
        vec2 bend = lean * t * t; float sag = .28 / max(hh, .05); vec3 mid = vec3(bp.x + bend.x, L.r - .03 + hh * t - sag * dot(bend, bend), bp.y + bend.y), along = vec3(2. * lean.x * t, hh - 4. * sag * dot(lean, lean) * t * t * t, 2. * lean.y * t);
        side = cross(along, mid - cameraPosition); float sl = length(side); side = sl > 1e-6 ? side / sl : cr; if (dot(side, cr) < 0.) side = -side;
        hw *= t > .9 ? .8 * thin : t > .1 ? mix(.8, .95, thin) : 1.; float gw = max(hw, .5);
        wpos = vec4(mid + side * position.x * gw * px * step(1e-4, hh), 1.); vS = vec2(position.x * gw, hw);
        vec3 nw = normalize(vec3(fd.x * .35 + bend.x * .5, 1., fd.y * .35 + bend.y * .5)); transformedNormal = (viewMatrix * vec4(nw, 0.)).xyz; vNormal = normalize(transformedNormal);
        vB = vec4(t, iB.w, clump, iB.z); vAl = al;`,
      fragmentPars:
        'uniform vec3 uDB, uDT, uB, uT1, uT2; uniform float uSn; varying vec4 vB; varying float vAl; varying vec2 vS; varying vec3 vBack; float bladeT, bladeK;',
      color: `{ bladeT = clamp(vB.x, 0., 1.); bladeK = clamp(min(vS.x + .5, vS.y) - max(vS.x - .5, -vS.y), 0., 1.); float t = bladeT;
        vec3 tip = mix(uT1, uT2, smoothstep(.42, .62, vB.z * .75 + vB.y * .3)); vec3 aw = mix(uB, tip, pow(max(t, 0.), .8)) * (.72 + .5 * vB.y), dr = mix(uDB, uDT, t) * (.75 + .45 * vB.y); vec3 c = mix(dr, aw, vAl); c = mix(c, vec3(.86, .9, .97), uSn * smoothstep(.3, .9, t)); diffuseColor.rgb = mix(vBack, c, bladeK); }`,
      normal: 'normal = normalize(vNormal);',
      emit: `{ vec3 V = normalize(cameraPosition - vWorld); float t = bladeT * bladeK, tr = pow(max(dot(-V, uSunDir), 0.), 3.) * t; totalEmissiveRadiance += diffuseColor.rgb * uSunCol * (.05 + tr * .55) * t * cloudShade(vWorld); totalEmissiveRadiance += vec3(1., .75, .3) * lifeEdge(vWorld.xz) * t * .5; }`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }
  /** follow what is being looked at */
  at(x: number, z: number, vis: number, pix: number) {
    this.u.uC.value.set(x, z, this.area, vis);
    this.u.uPix.value = pix;
    this.mesh.visible = vis > 0.02;
  }
}

/* ------------------------------------------------------------------------------- growing things */

/** leafy cards on a sphere, with the sphere's normals: reads as a cloud of leaves */
export function leaves(
  k: Kit,
  n: number,
  x: number,
  y: number,
  z: number,
  r: number,
  size: number,
  c: number[],
  seed: number,
  squash = 0.82,
  base = 0.35,
) {
  const R = mulberry(seed),
    t = new THREE.Vector3(),
    b = new THREE.Vector3(),
    nn = new THREE.Vector3(),
    q = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const y0 = 1 - (2 * (i + 0.5)) / n,
      a = i * 2.399963,
      s = Math.sqrt(1 - y0 * y0),
      rr = r * (0.72 + 0.34 * R());
    if (y0 < -0.55 + base * 0.4) continue;
    nn.set(Math.cos(a) * s, y0, Math.sin(a) * s);
    const px = x + nn.x * rr,
      py = y + nn.y * rr * squash,
      pz = z + nn.z * rr;
    t.set(R() - 0.5, R() - 0.5, R() - 0.5)
      .cross(nn)
      .normalize();
    b.crossVectors(nn, t);
    const w = size * (0.6 + 0.8 * R()),
      l = w * (1.1 + 0.6 * R()),
      tilt = (R() - 0.5) * 1.1;
    b.addScaledVector(nn, tilt).normalize();
    q.setHex(c[(R() * c.length) | 0]).multiplyScalar((0.66 + 0.42 * (y0 * 0.5 + 0.5)) * (0.85 + 0.3 * R()));
    const N = nn
      .clone()
      .add(new THREE.Vector3(0, 0.25, 0))
      .normalize();
    const at = (u: number, v: number) => [
      px + t.x * u * w + b.x * v * l,
      py + t.y * u * w + b.y * v * l,
      pz + t.z * u * w + b.z * v * l,
    ];
    k.mat({ c: q.getHex(), m: 0, r: 0.8, p: P.plain });
    const A = at(0, -1),
      B = at(0.75, -0.1),
      C = at(0, 1),
      D = at(-0.75, -0.1),
      m = [N.x, N.y, N.z];
    k.tri([A, B, C], m).tri([A, C, D], m);
  }
}
export function oak(k: Kit, s: number, seed: number, c = [0x7f9a34, 0x97ab3c, 0x5f8230, 0xb5b84a], more = 1) {
  const R = mulberry(seed),
    fine = 1 / Math.sqrt(more);
  k.mat({ c: 0x4d3a2c, m: 0, r: 0.95, p: P.wood }).turn(
    [
      [0.42 * s, -0.4],
      [0.26 * s, 0.35 * s],
      [0.2 * s, 1.5 * s],
      [0.13 * s, 2.7 * s],
    ],
    9,
    0,
  );
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + R();
    k.bend(
      [
        [0, 1.2 * s, 0],
        [Math.cos(a) * 0.5 * s, 2 * s, Math.sin(a) * 0.5 * s],
        [Math.cos(a) * 1.1 * s, 2.8 * s, Math.sin(a) * 1.1 * s],
      ],
      0.08 * s,
      5,
      4,
    );
  }
  leaves(k, Math.round(230 * more), 0, 3.7 * s, 0, 1.55 * s, 0.24 * s * fine, c, seed);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + R(),
      r = 1.15 * s;
    leaves(
      k,
      Math.round(120 * more),
      Math.cos(a) * r,
      (2.9 + R() * 0.9) * s,
      Math.sin(a) * r,
      (0.85 + R() * 0.35) * s,
      0.22 * s * fine,
      c,
      seed + i + 1,
    );
  }
}
/** a poplar: a flame of small upright leaves */
export function poplar(k: Kit, s: number, seed: number, c = [0x6f7f2c, 0x9aa238, 0xd2c050], n = 900) {
  const R = mulberry(seed),
    lo = new THREE.Color(c[0]),
    mid = new THREE.Color(c[1]),
    hi = new THREE.Color(c[2]),
    q = new THREE.Color(),
    o = new THREE.Vector3(),
    b = new THREE.Vector3(),
    t = new THREE.Vector3(),
    size = Math.sqrt(900 / n);
  k.mat({ c: 0x6a5a48, m: 0, r: 0.95, p: P.wood }).turn(
    [
      [0.22 * s, -0.4],
      [0.13 * s, 1.4 * s],
      [0.03 * s, 6 * s],
    ],
    7,
    0,
  );
  for (let i = 0; i < n; i++) {
    const h = Math.pow(R(), 0.86),
      a = i * 2.399963,
      deep = Math.sqrt(0.2 + 0.8 * R()),
      lump = 0.86 + 0.24 * Math.sin(a * 2 + h * 17 + seed),
      rr = 0.95 * s * Math.pow(Math.sin(Math.PI * (0.1 + 0.9 * Math.pow(h, 0.66))), 0.85) * deep * lump,
      y = (0.85 + 5.75 * h) * s;
    o.set(Math.cos(a), 0, Math.sin(a));
    b.set(o.x * 0.42 + (R() - 0.5) * 0.7, 1, o.z * 0.42 + (R() - 0.5) * 0.7).normalize();
    t.crossVectors(b, o).normalize();
    const L = 0.21 * s * size * (0.7 + 0.6 * R()),
      w = L * 0.46,
      x = o.x * rr,
      z = o.z * rr,
      at = (u: number, v: number) => [
        x + t.x * u * w + b.x * v * L,
        y + t.y * u * w + b.y * v * L,
        z + t.z * u * w + b.z * v * L,
      ],
      m = [o.x * 0.9, 0.45, o.z * 0.9];
    deep < 0.75 ? q.copy(lo) : q.copy(mid).lerp(hi, clamp((deep - 0.75) * 2.4 + 0.35 * (R() - 0.3) + 0.25 * h));
    k.mat({ c: q.multiplyScalar(0.8 + 0.35 * R()).getHex(), m: 0, r: 0.8, p: P.plain })
      .tri([at(0, -1), at(1, 0), at(0, 1.1)], m)
      .tri([at(0, -1), at(0, 1.1), at(-1, 0)], m);
  }
}
/** a spruce: whorls of boughs that hang, each with its sprays of needles, dark within and light at the tips */
export function spruce(k: Kit, s: number, seed: number, c = [0x15301f, 0x2a5232, 0x577f3c], snow = 0) {
  const R = mulberry(seed),
    dark = new THREE.Color(c[0]),
    mid = new THREE.Color(c[1]),
    tip = new THREE.Color(c[2]),
    q = new THREE.Color(),
    tiers = 15;
  k.mat({ c: snow ? 0x7a6555 : 0x5a4535, m: 0, r: 0.95, p: P.wood }).turn(
    [
      [0.19 * s, -0.5],
      [0.13 * s, 1.6 * s],
      [0.09 * s, 2.8 * s],
    ],
    7,
    0,
  );
  k.mat({ c: c[0], m: 0, r: 0.9, p: P.plain }).turn(
    [
      [0.1 * s, 2.7 * s],
      [0.012 * s, 5.9 * s],
    ],
    5,
    0,
  );
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1),
      y = (0.85 + 4.95 * (1 - Math.pow(1 - t, 1.45))) * s,
      r = (0.17 + 1.36 * Math.pow(1 - t, 0.95)) * s,
      n = Math.round(13 - 6.5 * t);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU + i * 0.83 + (R() - 0.5) * 0.3,
        l = r * (0.78 + 0.4 * R()),
        dx = Math.cos(a),
        dz = Math.sin(a),
        hang = (0.3 + 0.24 * (1 - t) + 0.1 * R() - 0.9 * smooth(0.7, 1, t)) * l,
        w = l * 0.38,
        tone = 0.8 + 0.35 * R();
      const at = (u: number, side: number, drop: number) => [
        dx * l * u - dz * side,
        y + 0.1 * s * (1 - u) - hang * (0.35 * u + 0.75 * u * u) + (u > 0.85 ? 0.05 * l : 0) - drop,
        dz * l * u + dx * side,
      ];
      const hue = (u: number) => {
        u < 0.5 ? q.copy(dark).lerp(mid, u * 2) : q.copy(mid).lerp(tip, u * 2 - 1);
        return k.mat({ c: q.multiplyScalar(tone * (0.9 + 0.25 * R())).getHex(), m: 0, r: 0.85, p: P.plain });
      };
      const N = l > 0.75 * s ? 5 : l > 0.4 * s ? 4 : 3,
        up = snow ? 0.42 + 0.55 * R() : 0.72;
      for (let m = 0; m < N; m++)
        for (const h of [1, -1]) {
          const u = 0.1 + (0.72 * m) / (N - 1),
            e = w * (1.05 - 0.72 * u) * (0.8 + 0.4 * R());
          hue(u * 0.75 + 0.1 * R()).tri(
            [at(u - 0.09, 0, 0), at(u + 0.17, 0, -0.02 * s), at(u + 0.27, h * e, 0.2 * e)],
            [dx * 0.4 - dz * h * 0.45, up, dz * 0.4 + dx * h * 0.45],
          );
        }
      hue(0.95).tri([at(0.7, 0.07 * l, 0), at(1.03, 0, 0), at(0.7, -0.07 * l, 0)], [dx * 0.55, up, dz * 0.55]);
    }
  }
}
/** a palm: a leaning trunk and a crown of feathers, the old ones hanging */
export function palm(k: Kit, seed: number) {
  const R = mulberry(seed * 97 + 5),
    tx = 1.2,
    ty = 4.6,
    q = new THREE.Color(),
    lo = new THREE.Color(0x3f6a2c),
    hi = new THREE.Color(0x93b545),
    old = new THREE.Color(0xa58a4a);
  k.mat({ c: 0x8a6f50, m: 0, r: 0.9, p: P.wood }).bend(
    [
      [0, -0.4, 0],
      [0.2, 1.6, 0],
      [0.65, 3.3, 0],
      [tx, ty, 0],
    ],
    0.13,
    7,
    8,
  );
  k.at(0, -0.4, 0, (z) =>
    z.turn(
      [
        [0.3, 0],
        [0.17, 0.55],
        [0.13, 1.1],
      ],
      9,
      0,
    ),
  );
  k.mat({ c: 0x6a4a2c, m: 0, r: 0.8, p: P.plain });
  for (let i = 0; i < 5; i++)
    k.at(tx + 0.17 * Math.cos(i * 1.26), ty - 0.12, 0.17 * Math.sin(i * 1.26), (z) => z.ball(0.115, 8, 6));
  for (let i = 0; i < 16; i++) {
    const dead = i % 5 === 4,
      a = (i / 16) * TAU + seed + (R() - 0.5) * 0.25,
      c = Math.cos(a),
      z = Math.sin(a),
      L = (dead ? 1.5 : 2.15) * (0.86 + 0.28 * R()),
      rise = dead ? 0.1 : 0.5 + 0.55 * R(),
      fall = dead ? 1.9 : 0.95 + 0.4 * R();
    const at = (t: number, side = 0, drop = 0) => {
      const r = L * (t - 0.16 * t * t);
      return [tx + c * r - z * side, ty + rise * Math.sin(t * 2.3) - fall * t * t - drop, z * r + c * side];
    };
    for (let m = 0; m < 12; m++)
      for (const h of [1, -1]) {
        const t = 0.1 + (0.86 * m) / 11,
          e = 0.6 * Math.sin(0.35 + t * 2.62) * (0.85 + 0.3 * R());
        if (dead) q.copy(old);
        else q.copy(lo).lerp(hi, clamp(0.15 + 0.6 * t + 0.35 * R()));
        k.mat({ c: q.multiplyScalar(0.85 + 0.3 * R()).getHex(), m: 0, r: 0.6, p: P.plain }).tri(
          [at(t - 0.035), at(t + 0.05), at(t + 0.17, h * e, 0.3 * e)],
          [c * 0.35 - z * h * 0.45, 0.8, z * 0.35 + c * h * 0.45],
        );
      }
    k.mat({ c: dead ? 0x9a7e44 : 0x86a03c, m: 0, r: 0.6, p: P.plain }).tri(
      [at(0.9, 0.05), at(1.12), at(0.9, -0.05)],
      [c * 0.4, 0.8, z * 0.4],
    );
  }
}
/** the same from far away, or on a slow machine */
export function pine(k: Kit, s: number, seed: number, c = [0x1f4a3a, 0x2b5a42, 0x17382f], snow = 0) {
  const R = mulberry(seed);
  k.mat({ c: snow ? 0x7a6555 : 0x5a4535, m: 0, r: 0.95, p: P.wood }).turn(
    [
      [0.17 * s, -0.5],
      [0.12 * s, 1.6 * s],
      [0.03 * s, 5.8 * s],
    ],
    7,
    0,
  );
  const tiers = 9,
    q = new THREE.Color();
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers,
      y = (0.78 + t * 4.92) * s,
      r = (1.45 - 1.3 * t) * s,
      n = Math.round(15 - 8 * t);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU + i * 0.7 + (R() - 0.5) * 0.35,
        l = r * (0.8 + 0.4 * R()),
        dx = Math.cos(a),
        dz = Math.sin(a),
        w = l * 0.34,
        dr = 0.42 * l + 0.1 * s;
      const tip = [dx * l, y - dr, dz * l],
        A = [dx * l * 0.45 - dz * w, y - dr * 0.42, dz * l * 0.45 + dx * w],
        B = [dx * l * 0.45 + dz * w, y - dr * 0.42, dz * l * 0.45 - dx * w],
        o = [0, y + 0.14 * s, 0],
        nn = [dx * 0.62, 0.78, dz * 0.62];
      q.setHex(c[(R() * c.length) | 0]).multiplyScalar(0.72 + 0.5 * R());
      k.mat({ c: q.getHex(), m: 0, r: 0.85, p: P.plain }).tri([o, B, tip], nn).tri([o, tip, A], nn);
      if (snow)
        k.mat({ c: 0xe6edf7, m: 0, r: 0.8, p: P.plain })
          .push()
          .move(0, 0.03, 0)
          .tri(
            [
              [dx * l * 0.2, y - dr * 0.1 + 0.06 * s, dz * l * 0.2],
              B.map((v, z) => v * 0.94 + tip[z] * 0.06),
              tip.map((v, z) => v * 0.8 + o[z] * 0.2),
            ],
            [0, 1, 0],
          )
          .tri(
            [
              [dx * l * 0.2, y - dr * 0.1 + 0.06 * s, dz * l * 0.2],
              tip.map((v, z) => v * 0.8 + o[z] * 0.2),
              A.map((v, z) => v * 0.94 + tip[z] * 0.06),
            ],
            [0, 1, 0],
          )
          .pop();
    }
  }
}
export function bush(k: Kit, s: number, seed: number, c: number[]) {
  leaves(k, 110, 0, 0.42 * s, 0, 0.7 * s, 0.16 * s, c, seed, 0.75, -0.6);
  leaves(k, 70, 0.55 * s, 0.3 * s, 0.2 * s, 0.45 * s, 0.14 * s, c, seed + 3, 0.75, -0.6);
}
export function boulder(k: Kit, s: number, seed: number, c: number) {
  k.mat({ c, m: 0, r: 0.9, p: P.stone })
    .push()
    .move(0, s * 0.3, 0)
    .scale(1, 0.72, 0.9)
    .add(new THREE.IcosahedronGeometry(s, 1), 0.16, seed, true)
    .pop();
}
export function flower(k: Kit, petals: number, c: number, eye: number, h: number, r: number, cup = 0.4) {
  k.mat({ c: 0x5a7a2c, m: 0, r: 0.9, p: P.plain });
  const w = 0.012;
  k.tri(
    [
      [-w, 0, 0],
      [w, 0, 0],
      [0, h, 0],
    ],
    [0, 1, 0],
  );
  k.tri(
    [
      [0, h * 0.15, 0],
      [0.09, h * 0.42, 0.03],
      [0.03, h * 0.2, 0.05],
    ],
    [0, 1, 0],
  );
  k.mat({ c, m: 0, r: 0.7, p: P.plain });
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * TAU,
      b = a + (Math.PI / petals) * 1.15,
      d = a - (Math.PI / petals) * 1.15;
    const o = [0, h, 0],
      T = [Math.cos(a) * r, h + r * cup, Math.sin(a) * r],
      L = [Math.cos(b) * r * 0.62, h + r * cup * 0.6, Math.sin(b) * r * 0.62],
      M = [Math.cos(d) * r * 0.62, h + r * cup * 0.6, Math.sin(d) * r * 0.62];
    k.tri([o, L, T], [0, 1, 0]).tri([o, T, M], [0, 1, 0]);
  }
  k.mat({ c: eye, m: 0, r: 0.8, p: P.plain }).at(0, h + r * 0.12, 0, (q) => q.ball(r * 0.24, 6, 4));
}

/** Many copies of one thing, swaying. `grow`: hidden until the land around it wakes. */
export function scatter(
  geo: THREE.BufferGeometry,
  at: { x: number; y: number; z: number; s: number; a: number; c?: number }[],
  lu: LandU,
  o: { sway?: number; grow?: boolean; shadow?: boolean; dull?: number; pages?: boolean } = {},
): THREE.InstancedMesh {
  const u = {
    ...lu,
    uSw: { value: new THREE.Vector4(o.sway ?? 0.03, o.grow ? 1 : 0, o.dull ?? 0.55, o.pages === false ? 0 : 1) },
  };
  const m = dress(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), {
    surf: true,
    key: 'flora',
    uniforms: u,
    vertexPars: LAND_GLSL + 'uniform vec4 uSw; varying float vAl;',
    vertex: `{ vec2 o2 = instanceMatrix[3].xz; float al = lifeAt(o2), up = mix(1., smoothstep(.15, .9, al), uSw.y) * mix(1., offPage(o2, .3), uSw.w); vAl = al; transformed *= up; }`,
    vertexWorld: `{ float h = max(0., wpos.y - (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).y), g = gust(wpos.xz * .012 - uWind.xy * uTime * .025) - .4, q = gust(wpos.xz * .13 - uWind.xy * uTime * .1) - .5; wpos.xz += uWind.xy * uWind.z * uSw.x * h * (g * 1.6 + q * .7); wpos.y += q * uSw.x * h * .3; }`,
    fragmentPars: 'uniform vec4 uSw; varying float vAl;',
    color:
      'diffuseColor.rgb = mix(mix(vec3(dot(diffuseColor.rgb, vec3(.3, .55, .15))) * vec3(1.05, .97, .85), diffuseColor.rgb, uSw.z), diffuseColor.rgb, vAl);',
    normal: 'normal = normalize(vNormal);',
    emit: `{ vec3 V = normalize(cameraPosition - vWorld); float tr = pow(max(dot(-V, uSunDir), 0.), 4.); if (uSw.x > .0) totalEmissiveRadiance += diffuseColor.rgb * uSunCol * tr * .3 * cloudShade(vWorld); }`,
  });
  const mesh = new THREE.InstancedMesh(geo, m, at.length),
    M = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    y = new THREE.Vector3(0, 1, 0),
    s = new THREE.Vector3(),
    p = new THREE.Vector3();
  at.forEach((a, i) => {
    mesh.setMatrixAt(i, M.compose(p.set(a.x, a.y, a.z), q.setFromAxisAngle(y, a.a), s.setScalar(a.s)));
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = o.shadow !== false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}
/** random places that satisfy a rule */
export function places(
  n: number,
  seed: number,
  map: LandMap,
  ok: (x: number, z: number, h: number, r: () => number) => number,
  R = DOME - 6,
  sz: [number, number] = [0.8, 1.25],
) {
  const r = mulberry(seed),
    out: { x: number; y: number; z: number; s: number; a: number }[] = [];
  for (let i = 0; i < n * 14 && out.length < n; i++) {
    const a = r() * TAU,
      d = Math.sqrt(r()) * R,
      x = Math.cos(a) * d,
      z = Math.sin(a) * d,
      h = map.h(x, z),
      p = ok(x, z, h, r);
    if (r() < p) out.push({ x, y: h - 0.05, z, s: sz[0] + (sz[1] - sz[0]) * r(), a: r() * TAU });
  }
  return out;
}

/* ------------------------------------------------------------------------------- sky */

export interface SkyStyle {
  zenith: number;
  mid: number;
  horizon: number;
  ground: number;
  sun: number;
  sunSize: number;
  sunGlow: number;
  cloud: number;
  cloudDark: number;
  cover: number;
  hills: [number, number, number, number][];
  haze: number;
  stars: number;
  aurora: number;
  low?: string;
}
/** hills: colour, base height, amplitude, frequency; furthest first */
export function sky(s: SkyStyle): THREE.Mesh {
  const H = s.hills.length,
    u = {
      ...U,
      uZ: col(s.zenith),
      uM: col(s.mid),
      uH: col(s.horizon),
      uGr: col(s.ground),
      uSn: col(s.sun),
      uCl: col(s.cloud),
      uCd: col(s.cloudDark),
      uS: { value: new THREE.Vector4(s.sunSize, s.sunGlow, s.cover, s.haze) },
      uN: { value: new THREE.Vector4(s.stars, s.aurora, 0, 0) },
      uHc: { value: s.hills.map((h) => new THREE.Color(h[0])) },
      uHs: { value: s.hills.map((h) => new THREE.Vector3(h[1], h[2], h[3])) },
    };
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: true,
    uniforms: u,
    vertexShader:
      'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `${GLSL_COMMON} varying vec3 vP; uniform vec3 uZ, uM, uH, uGr, uSn, uCl, uCd; uniform vec4 uS, uN; uniform vec3 uHc[${Math.max(1, H)}], uHs[${Math.max(1, H)}];
      float fb(vec2 p){ return texture2D(uNoise, p).r * .55 + texture2D(uNoise, p * 2.3 + .17).r * .28 + texture2D(uNoise, p * 5.1 + .43).r * .17; }
      void main(){ vec3 d = normalize(vP); float h = d.y, sd = max(0., dot(d, uSunDir));
        vec3 c = mix(uH, uM, smoothstep(-.02, .22, h)); c = mix(c, uZ, smoothstep(.12, .85, h));
        c += uSn * (pow(max(sd, 0.), 6.) * .22 + pow(max(sd, 0.), 40.) * .5 + pow(max(sd, 0.), 400.) * 1.4) * uS.y;
        if (uN.x > 0.) { vec3 q = d * 190.; vec3 id = floor(q); float r = hash12(id.xy + id.z * 17.3), t = step(.9965, r); float tw = .6 + .4 * sin(uTime * (1. + 4. * fract(r * 91.)) + r * 400.); vec3 f = fract(q) - .5; c += uN.x * t * tw * smoothstep(.5, .0, length(f)) * mix(vec3(.7, .85, 1.), vec3(1., .8, .55), fract(r * 733.)) * 3. * smoothstep(0., .25, h);
          float mw = fb(vec2(atan(d.z, d.x) * .22, h * .6) + 3.1) * smoothstep(.5, .0, abs(dot(d, normalize(vec3(.4, .3, -.86))))); c += uN.x * vec3(.16, .2, .34) * mw * mw * .55; }
        if (uN.y > 0.) { float a = atan(d.x, -d.z); vec3 au = vec3(0.); for (int i = 0; i < 3; i++) { float fi = float(i), y0 = .2 + fi * .1 + .1 * sin(a * 2.1 + uTime * .05 + fi * 2.) + .07 * sin(a * 5.3 - uTime * .08 + fi); float ray = texture2D(uNoise, vec2(a * (1.4 + fi * .4) + uTime * .008, fi * .3)).a; float q = (h - y0), q5 = (q - .2) * 5.; au += (vec3(.1, 1., .55) * exp(-max(q, 0.) * 9.) + vec3(.55, .2, .95) * exp(-q5 * q5) * .6) * smoothstep(-.045, .02, q) * smoothstep(.25, .8, ray) * smoothstep(2.6, .7, abs(a + .2 * fi)); } c += au * uN.y * .55; }
        if (uS.z > 0. && h > -.05) { vec2 cp = d.xz / (h + .16) * .055; vec2 w = uTime * vec2(.0011, .0005); float n = fb(cp + w), n2 = fb(cp + w - uSunDir.xz * .012), cv = smoothstep(1. - uS.z, 1. - uS.z + .26, n) * smoothstep(-.01, .16, h); vec3 cc = mix(uCd, uCl, smoothstep(-.06, .1, n - n2 + .02)); cc += uSn * pow(max(sd, 0.), 10.) * .5 * (1. - cv * .6); c = mix(c, cc, cv * .9); }
        float az = atan(d.x, d.z) / 6.2831853;
        ${H ? `for (int i = 0; i < ${H}; i++) { vec3 s = uHs[i]; float fi = float(i), fq = floor(s.z + .5), y = s.x + s.y * ((textureLod(uNoise, vec2(az * fq, fi * .37 + .1), 0.).r - .5) * 1.6 + (textureLod(uNoise, vec2(az * fq * 4., fi * .21), 0.).r - .5) * .35 + (textureLod(uNoise, vec2(az * fq * 15., fi * .63), 0.).b - .5) * .06); float e = fwidth(h) + .0008, k = smoothstep(y + e, y - e, h); vec3 hc = mix(uHc[i], uH * 1.02, uS.w * (1. - fi / ${Math.max(1, H).toFixed(1)}) * .8 + .5 * smoothstep(y, y - .11, h) * uS.w); hc += uSn * pow(max(sd, 0.), 8.) * .16 * uS.y; c = mix(c, hc, k); }` : ''}
        ${s.low || ''}
        c = mix(c, uGr, smoothstep(.0, -.12, h)); gl_FragColor = vec4(c, 1.); }`,
  });
  const g = new THREE.SphereGeometry(DOME, 64, 32);
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/* ------------------------------------------------------------------------------- water */

export interface WaterStyle {
  deep: number;
  shallow: number;
  foam: number;
  clarity: number;
  wave: number;
  scale: number;
  level: number;
  speed?: number;
  glow?: number;
}
export function water(lu: LandU, s: WaterStyle, geo?: THREE.BufferGeometry): THREE.Mesh {
  const g =
    geo ||
    (() => {
      const n = 160,
        q = new THREE.PlaneGeometry(2, 2, n, n).rotateX(-Math.PI / 2),
        p = q.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const f = (u: number) => (DOME + 2) * (0.55 * u + 0.45 * u * u * u);
        p.setXYZ(i, f(p.getX(i)), 0, f(p.getZ(i)));
      }
      return q;
    })();
  const u = {
    ...lu,
    uDeep: col(s.deep),
    uShal: col(s.shallow),
    uFoam: col(s.foam),
    uWv: { value: new THREE.Vector4(s.clarity, s.wave, s.scale, s.speed ?? 1) },
    uLv: { value: s.level },
  };
  const m = dress(new THREE.MeshStandardMaterial({ roughness: 0.08, metalness: 0, transparent: true }), {
    key: 'water',
    uniforms: u,
    vertexPars:
      LAND_GLSL +
      `uniform vec4 uWv; uniform float uLv; varying float vH;
      vec3 wv(vec2 p, float t){ float a = 0.; vec2 q = vec2(0.); for (int i = 0; i < 4; i++) { float f = float(i), k = (.16 + f * .13) * uWv.z, an = .5 + f * 1.1; vec2 dd = vec2(cos(an), sin(an)); float ph = dot(dd, p) * k + t * sqrt(k) * 1.9; a += sin(ph) / (1. + f); q += dd * cos(ph) / (1. + f) * .35; } return vec3(q.x, a, q.y); }`,
    vertexWorld: `{ vec4 L = landAt(wpos.xz); float dp = clamp((uLv - L.r) * .5, 0., 1.); vec3 w = wv(wpos.xz, uTime * uWv.w) * uWv.y * dp; wpos.xyz += w; vH = w.y; }`,
    fragmentPars: LAND_GLSL + 'uniform vec3 uDeep, uShal, uFoam; uniform vec4 uWv; uniform float uLv; varying float vH;',
    color: `
      if (dot(vWorld.xz, vWorld.xz) > ${(DOME * DOME).toFixed(1)}) discard;
      vec4 L = landAt(vWorld.xz); float dp = vWorld.y - L.r; if (dp < -.02) discard;
      float pg = 1e3, thin = 0.; for (int i = 0; i < ${PAGES}; i++) if (uPageUp[i].x > -2.) { vec2 d = abs(vWorld.xz - uPages[i].xy) - uPages[i].zw; float far = length(max(d, 0.)); if (far < pg) { pg = far; float at = pageAt(i, vWorld.xz); thin = .5 - .5 * smoothstep(-1.5, -.15, at) - .24 * exp(-at * at * 18.); } }
      float T = uTime * uWv.w; vec2 q = vWorld.xz * uWv.z; float n1 = texture2D(uNoise, askew(q) * .05 + T * vec2(.008, .005)).r, n2 = texture2D(uNoise, aslant(q) * .13 - T * vec2(.011, .013)).r;
      float k = 1. - exp(-max(dp, 0.) * uWv.x); diffuseColor.rgb = mix(uShal, uDeep, k); diffuseColor.a = clamp(k * 1.25 + .28, 0., .97);
      float sh = dp + (n1 - .5) * .5, lap = sin((dp * 7. - T * 1.1) + n1 * 7.) * .5 + .5, fo = smoothstep(.42, .0, sh) * (.35 + .65 * lap) * smoothstep(.36, .62, n2 + .1);
      fo = max(fo, smoothstep(.9, .05, pg + (n1 - .5) * .8) * (.4 + .6 * lap) * smoothstep(.36, .6, n2 + .08 - thin)); { float cr = texture2D(uNoise, vWorld.xz * vec2(.055, .21) + T * vec2(.01, .02)).r, cs = texture2D(uNoise, vWorld.xz * vec2(.31, .74) - T * vec2(.03, .01)).b; fo = max(fo, smoothstep(.62, 1.15, vH / max(.02, uWv.y)) * smoothstep(.56, .7, cr) * smoothstep(.45, .75, cs) * .75); }
      diffuseColor.rgb = mix(diffuseColor.rgb, uFoam, fo); diffuseColor.a = max(diffuseColor.a, fo); rg = mix(.07, .8, fo);
      { float ca = pow(max(1. - abs(texture2D(uNoise, askew(q) * .11 + T * .013).r - texture2D(uNoise, aslant(q) * .1 - T * .016 + .4).r) * 2.6, 0.), 7.); diffuseColor.rgb += uShal * ca * .5 * (1. - k); }`,
    normal: `{ float e = .22, T2 = uTime * uWv.w; vec2 q2 = vWorld.xz * uWv.z; 
      #define WN(p) (texture2D(uNoise, askew(p) * .06 + T2 * vec2(.012, .007)).r * 1.1 + texture2D(uNoise, aslant(p) * .17 - T2 * vec2(.018, .014)).r * .5 + texture2D(uNoise, askew(p).yx * .47 + T2 * vec2(.03, -.02)).r * .16)
      float a0 = WN(q2), a1b = WN(q2 + vec2(e, 0.)), a2b = WN(q2 + vec2(0., e)); vec3 wn3 = normalize(vec3((a0 - a1b) * 1.5, 1., (a0 - a2b) * 1.5)); normal = normalize((viewMatrix * vec4(wn3, 0.)).xyz); }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  mesh.position.y = s.level;
  mesh.renderOrder = 2;
  return mesh;
}
export { fbm, mulberry };
