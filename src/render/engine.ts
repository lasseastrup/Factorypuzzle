/* The camera, in the photographic sense: exposure, focus, bloom, and how the film responds. */

import * as THREE from 'three';
import { softShadows } from './shade.ts';

export interface Quality {
  name: string;
  dpr: number;
  scale: number;
  msaa: number;
  shadow: number;
  taps: number;
  ao: number;
  dof: number;
  bloom: number;
  shafts: number;
  fxaa: boolean;
  grass: number;
  portal: number;
  reflect: boolean;
}
export const QUALITY: Record<string, Quality> = {
  low: {
    name: 'low',
    dpr: 1,
    scale: 0.8,
    msaa: 0,
    shadow: 1024,
    taps: 4,
    ao: 0,
    dof: 0,
    bloom: 4,
    shafts: 0,
    fxaa: true,
    grass: 0.25,
    portal: 0.4,
    reflect: false,
  },
  medium: {
    name: 'medium',
    dpr: 1.25,
    scale: 1,
    msaa: 2,
    shadow: 2048,
    taps: 6,
    ao: 8,
    dof: 0,
    bloom: 5,
    shafts: 8,
    fxaa: true,
    grass: 0.55,
    portal: 0.5,
    reflect: false,
  },
  high: {
    name: 'high',
    dpr: 1.75,
    scale: 1,
    msaa: 4,
    shadow: 2048,
    taps: 9,
    ao: 12,
    dof: 22,
    bloom: 6,
    shafts: 12,
    fxaa: true,
    grass: 1,
    portal: 0.7,
    reflect: true,
  },
  ultra: {
    name: 'ultra',
    dpr: 2,
    scale: 1,
    msaa: 4,
    shadow: 4096,
    taps: 14,
    ao: 16,
    dof: 36,
    bloom: 6,
    shafts: 16,
    fxaa: true,
    grass: 1.3,
    portal: 1,
    reflect: true,
  },
};

/** what a world does to the film */
export interface Look {
  exposure: number;
  bloom: number;
  knee: number;
  shafts: number;
  vignette: number;
  grain: number;
  slope: THREE.Vector3;
  offset: THREE.Vector3;
  power: THREE.Vector3;
  sat: number;
  ao: number;
  shadowTint: THREE.Vector3;
  lightTint: THREE.Vector3;
}
export const defaultLook = (): Look => ({
  exposure: 1,
  bloom: 0.5,
  knee: 1.0,
  shafts: 0,
  vignette: 0.32,
  grain: 0.015,
  slope: new THREE.Vector3(1.2, 1.2, 1.2),
  offset: new THREE.Vector3(0, 0, 0),
  power: new THREE.Vector3(1.3, 1.3, 1.3),
  sat: 1.22,
  ao: 1,
  shadowTint: new THREE.Vector3(0.96, 1, 1.06),
  lightTint: new THREE.Vector3(1.03, 1, 0.95),
});

export interface View {
  /** size of the things being looked at; 1 is a machine two metres across */
  unit?: number;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  look: Look;
  focus: number; // metres to whatever matters
  aperture: number; // 0 sharp everywhere
  sun?: THREE.Vector3 | null; // direction to it, for shafts
  shaftCol?: THREE.Color;
  fade?: number; // 0..1 to black
  white?: number; // 0..1 to white
}

const VS = `out vec2 v; void main(){ v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(v * 2. - 1., 0., 1.); }`;
const LIN = `uniform vec4 uCam; float lin(float d){ return uCam.x * uCam.y / (uCam.y - d * (uCam.y - uCam.x)); }`;
/* One pixel that isn't a number spreads through the glow until it is a black square. This is the only door, and it stops here:
   whatever is broken takes after its neighbours. We look at the bits, because a compiler in a hurry may decide that every
   number is one. */
const SANE = `bool broken(vec3 c){ return any(greaterThan(floatBitsToUint(c) & 0x7fffffffu, uvec3(0x7f800000u))); }
vec3 whole(sampler2D t, ivec2 p){ vec3 c = texelFetch(t, p, 0).rgb; if (broken(c)) { vec3 s = vec3(0.); float w = 0.; ivec2 m = textureSize(t, 0) - 1;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec3 q = texelFetch(t, clamp(p + ivec2(i, j), ivec2(0), m), 0).rgb; if (!broken(q)) { s += clamp(q, 0., 90.); w += 1.; } }
  c = s / max(w, 1.); } return clamp(c, 0., 90.); }`;

function pass(fs: string, uniforms: Record<string, any>) {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])),
    vertexShader: 'precision highp float;\n' + VS,
    fragmentShader: 'precision highp float; precision highp sampler2D; in vec2 v; out vec4 o;\n' + fs,
  });
}

export class Engine {
  gl: THREE.WebGLRenderer;
  q: Quality;
  w = 1;
  h = 1; // drawing size in pixels
  private tri = new THREE.Mesh(new THREE.BufferGeometry(), undefined as any);
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private sc = new THREE.Scene();
  main!: THREE.WebGLRenderTarget;
  private aoA!: THREE.WebGLRenderTarget;
  private aoB!: THREE.WebGLRenderTarget;
  /** the shading of the picture before this one, and from where it was seen */
  private aoC!: THREE.WebGLRenderTarget;
  private past = { scene: null as THREE.Scene | null, time: 0, view: new THREE.Matrix4() };
  private lit!: THREE.WebGLRenderTarget;
  private ldr!: THREE.WebGLRenderTarget;
  private half!: THREE.WebGLRenderTarget;
  private dof!: THREE.WebGLRenderTarget;
  private sh!: THREE.WebGLRenderTarget;
  private sh2!: THREE.WebGLRenderTarget;
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  private m: Record<string, THREE.RawShaderMaterial> = {};
  time = 0;
  shadowDirty = true;

  constructor(canvas: HTMLCanvasElement, q: Quality, opts: { preserve?: boolean } = {}) {
    this.q = q;
    softShadows(q.taps);
    this.gl = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: !!opts.preserve,
    });
    this.gl.toneMapping = THREE.NoToneMapping;
    this.gl.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.autoClear = true;
    this.gl.info.autoReset = false;
    this.tri.geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    this.tri.frustumCulled = false;
    this.sc.add(this.tri);
    this.build();
  }
  private rt(w: number, h: number, opt: any = {}) {
    const t = new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
      ...opt,
    });
    return t;
  }
  /** a target a whole world can be drawn into */
  sceneTarget(w: number, h: number, msaa = this.q.msaa) {
    const t = this.rt(w, h, { depthBuffer: true, samples: msaa });
    t.depthTexture = new THREE.DepthTexture(t.width, t.height, THREE.UnsignedIntType);
    t.depthTexture.format = THREE.DepthFormat;
    t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.NearestFilter;
    return t;
  }
  size(cssW: number, cssH: number, dpr = Math.min(this.q.dpr, globalThis.devicePixelRatio || 1)) {
    const w = Math.max(2, Math.round(cssW * dpr * this.q.scale)),
      h = Math.max(2, Math.round(cssH * dpr * this.q.scale));
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.gl.setPixelRatio(1);
    this.gl.setSize(w, h, false);
    for (const t of [
      this.main,
      this.aoA,
      this.aoB,
      this.aoC,
      this.lit,
      this.ldr,
      this.half,
      this.dof,
      this.sh,
      this.sh2,
      ...this.down,
      ...this.up,
    ])
      if (t) {
        t.depthTexture?.dispose();
        t.dispose();
      }
    this.main = this.sceneTarget(w, h);
    this.aoA = this.rt(w / 2, h / 2);
    this.aoB = this.rt(w / 2, h / 2);
    this.aoC = this.rt(w / 2, h / 2);
    this.past.scene = null;
    this.lit = this.rt(w, h);
    this.ldr = this.rt(w, h, { type: THREE.UnsignedByteType });
    this.half = this.rt(w / 2, h / 2);
    this.dof = this.rt(w / 2, h / 2);
    this.sh = this.rt(w / 4, h / 4);
    this.sh2 = this.rt(w / 4, h / 4);
    this.down = [];
    this.up = [];
    let a = w / 2,
      b = h / 2;
    for (let i = 0; i < this.q.bloom; i++) {
      this.down.push(this.rt(a, b));
      this.up.push(this.rt(a, b));
      a = Math.max(2, a / 2);
      b = Math.max(2, b / 2);
    }
  }

  private build() {
    const q = this.q,
      m = this.m;
    /* ambient occlusion: how much of the sky each point can see, from the depth buffer alone */
    m.ao = pass(
      `${LIN} uniform sampler2D tD; uniform vec4 uP; uniform vec2 uPx; uniform float uT, uR;
      vec3 P(vec2 u){ float z = lin(texture(tD, u).r); return vec3((u * 2. - 1.) * uP.xy * z, -z); }
      vec2 S(vec2 u){ return (floor(u / uPx) + .5) * uPx; }
      void main(){
        vec2 c0 = S(v + uPx * .25);
        float d = texture(tD, c0).r; if (d >= 1.) { o = vec4(1., 1e4, 0., 1.); return; }
        vec3 p = P(c0), l = P(c0 - vec2(uPx.x, 0.)), r = P(c0 + vec2(uPx.x, 0.)), b = P(c0 - vec2(0., uPx.y)), t = P(c0 + vec2(0., uPx.y));
        vec3 dx = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p, dy = abs(b.z - p.z) < abs(t.z - p.z) ? p - b : t - p, n = normalize(cross(dx, dy));
        float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831853, s = 0., k = 0., z = -p.z;
        const int N = ${Math.max(4, q.ao)};
        for (int i = 0; i < N; i++) {
          float f = (float(i) + .5) / float(N), rad = uR * f * f + .0012 * z, w = a + float(i) * 2.399963;
          vec2 u = S(c0 + vec2(cos(w), sin(w)) * rad / (z * uP.xy) * .5); if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) continue; k += 1.; vec3 e = P(u) - p;
          float dd = dot(e, e), dn = dot(e, n);
          s += max(0., dn - .0014 * z - .006 * uR) / (dd + .02 * uR * uR) * uR * smoothstep(uR * uR * 1.6, 0., dd);
        }
        float ao = clamp(1. - s * 1.15 / max(k, 1.), 0., 1.); /* what is off the screen has no say: it isn't sky */
        o = vec4(ao, z, 0., 1.); }`,
      { tD: null, uCam: new THREE.Vector4(), uP: new THREE.Vector4(), uPx: new THREE.Vector2(), uT: 0, uR: 1.1 },
    );
    /* Smoothed along one direction and then the other. In a field of grass every blade throws its bit of shade on the next one, and all of
       them move: so the second time round it also remembers what the same spot looked like a moment ago, wherever that was on the screen,
       unless something else was there. Nothing broken gets in or out of there, or it would stay for good */
    const near = `vec2 c = texture(t, v).rg; float s = c.r * 1.4, w = 1.4; for (int i = -3; i <= 3; i++) if (i != 0) { vec2 q = texture(t, v + uD * float(i)).rg; float k = exp(-float(i * i) * .12) * smoothstep(.06, 0., abs(q.g - c.g) / c.g); s += q.r * k; w += k; } s /= w;`;
    m.aoBlur = pass(`uniform sampler2D t; uniform vec2 uD; void main(){ ${near} o = vec4(s, c.g, 0., 1.); }`, {
      t: null,
      uD: new THREE.Vector2(),
    });
    m.aoLast = pass(
      `${SANE} uniform sampler2D t, tH; uniform vec2 uD; uniform vec4 uP; uniform mat4 uBack; uniform float uMem;
      void main(){ ${near} if (broken(vec3(s, c))) { o = vec4(1., 1e4, 0., 1.); return; } vec4 b = uBack * vec4((v * 2. - 1.) * uP.xy * c.g, -c.g, 1.);
        if (uMem > 0. && b.w > 0.) { vec2 u = b.xy / b.w * .5 + .5; if (all(greaterThan(u, vec2(0.))) && all(lessThan(u, vec2(1.)))) { vec2 q = texture(tH, u).rg; if (!broken(vec3(q, 0.))) s = mix(s, q.r, uMem * (1. - smoothstep(.04, .12, abs(q.g - b.w) / b.w))); } }
        o = vec4(s, c.g, 0., 1.); }`,
      { t: null, tH: null, uD: new THREE.Vector2(), uP: new THREE.Vector4(), uBack: new THREE.Matrix4(), uMem: 0 },
    );
    m.lit = pass(
      `${LIN} ${SANE} uniform sampler2D t, tA, tD; uniform float uAO; void main(){ vec3 c = whole(t, ivec2(gl_FragCoord.xy)); float z = lin(texture(tD, v).r), a = texture(tA, v).r;
      a = mix(1., pow(max(a, 0.), 1.5), uAO * smoothstep(190., 60., z)); vec3 tint = mix(vec3(.55, .42, .46), vec3(1.), a); o = vec4(c * mix(vec3(1.), tint * a, step(a, .9999)), 1.); }`,
      { t: null, tA: null, tD: null, uAO: 1, uCam: new THREE.Vector4() },
    );
    m.copy = pass(`${SANE} uniform sampler2D t; void main(){ o = vec4(whole(t, ivec2(gl_FragCoord.xy)), 1.); }`, { t: null });
    m.piece = pass(
      `${SANE} uniform sampler2D t; uniform vec4 uR; void main(){ vec2 u = mix(uR.xy, uR.zw, v); vec3 c = texture(t, u).rgb; o = vec4(broken(c) ? whole(t, ivec2(u * vec2(textureSize(t, 0)))) : clamp(c, 0., 90.), 1.); }`,
      {
        t: null,
        uR: new THREE.Vector4(0, 0, 1, 1),
      },
    );
    /* focus */
    m.half = pass(
      `${LIN} uniform sampler2D t, tD; uniform vec2 uF; uniform vec2 uPx; void main(){
      vec3 c = vec3(0.); float z = 1e5; for (int i = 0; i < 4; i++) { vec2 u = v + (vec2(i & 1, i >> 1) - .5) * uPx; c += texture(t, u).rgb; z = min(z, lin(texture(tD, u).r)); }
      float k = clamp((z - uF.x) / z * uF.y, -1., 1.); o = vec4(min(c * .25, vec3(30.)), k); }`,
      { t: null, tD: null, uCam: new THREE.Vector4(), uF: new THREE.Vector2(), uPx: new THREE.Vector2() },
    );
    m.dof = pass(
      `uniform sampler2D t; uniform vec2 uPx; uniform float uMax; void main(){ vec4 c = texture(t, v); float a = 0., R = uMax, w = 1.; vec3 s = c.rgb; float cc = abs(c.a), mx = cc;
      const int N = ${Math.max(8, q.dof)}; float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.28;
      for (int i = 0; i < N; i++) { float f = sqrt((float(i) + .5) / float(N)); a = float(i) * 2.399963 + j; vec4 q = texture(t, v + vec2(cos(a), sin(a)) * uPx * f * R);
        float qc = abs(q.a); if (q.a > c.a) qc = min(qc, cc * 1.6 + .02); float k = smoothstep(f - .18, f + .06, qc); k *= 1. + dot(q.rgb, vec3(.12)); s += q.rgb * k; w += k; mx = max(mx, qc * step(q.a, 0.) * k * .8); }
      o = vec4(s / w, clamp(max(cc, mx), 0., 1.)); }`,
      { t: null, uPx: new THREE.Vector2(), uMax: 9 },
    );
    /* every pixel turned its circle of samples by its own angle; its neighbours know the rest */
    m.calm = pass(
      `uniform sampler2D t; uniform vec2 uPx; void main(){ vec4 s = vec4(0.); float w = 0.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec4 q = texture(t, v + vec2(i, j) * uPx); float k = (i == 0 ? 2. : 1.4) * (j == 0 ? 2. : 1.4) * (.04 + q.a); s += vec4(q.rgb, q.a) * k; w += k; } o = s / w; }`,
      { t: null, uPx: new THREE.Vector2() },
    );
    /* bloom */
    m.pre = pass(
      `uniform sampler2D t; uniform vec2 uPx; uniform float uK; vec3 g(vec2 u){ vec3 c = texture(t, u).rgb; float b = max(c.r, max(c.g, c.b)); float s = clamp(b - uK * .5, 0., uK); s = s * s / (2. * uK + 1e-4); return c * max(s, b - uK) / max(b, 1e-4) / (1. + b * .06); }
      void main(){ vec3 c = vec3(0.); for (int i = 0; i < 4; i++) c += g(v + (vec2(i & 1, i >> 1) - .5) * 1.5 * uPx); o = vec4(c * .25, 1.); }`,
      { t: null, uPx: new THREE.Vector2(), uK: 1 },
    );
    m.down = pass(
      `uniform sampler2D t; uniform vec2 uPx; void main(){ vec3 a = vec3(0.); a += texture(t, v).rgb * .125; for (int i = 0; i < 4; i++) { vec2 s = vec2(i & 1, i >> 1) * 2. - 1.; a += texture(t, v + s * uPx).rgb * .125; a += texture(t, v + s * 2. * uPx).rgb * .03125; }
      a += (texture(t, v + vec2(2., 0.) * uPx).rgb + texture(t, v - vec2(2., 0.) * uPx).rgb + texture(t, v + vec2(0., 2.) * uPx).rgb + texture(t, v - vec2(0., 2.) * uPx).rgb) * .0625; o = vec4(a, 1.); }`,
      { t: null, uPx: new THREE.Vector2() },
    );
    m.up = pass(
      `uniform sampler2D t, tB; uniform vec2 uPx; uniform float uW; void main(){ vec3 a = texture(tB, v).rgb * 4.; for (int i = 0; i < 4; i++) { vec2 s = vec2(i & 1, i >> 1) * 2. - 1.; a += texture(tB, v + s * uPx).rgb; vec2 q = i < 2 ? vec2(s.x, 0.) : vec2(0., s.x); a += texture(tB, v + q * uPx).rgb * 2.; } o = vec4(texture(t, v).rgb + a / 16. * uW, 1.); }`,
      { t: null, tB: null, uPx: new THREE.Vector2(), uW: 1 },
    );
    /* light through air */
    m.shaft0 = pass(
      `uniform sampler2D t, tD; uniform vec3 uS; uniform float uA; void main(){ float d = texture(tD, v).r; vec3 c = texture(t, v).rgb; float r = length((v - uS.xy) * vec2(uA, 1.)); o = vec4(d >= 1. ? min(c, vec3(6.)) * smoothstep(.95, .0, r) : vec3(0.), 1.); }`,
      { t: null, tD: null, uS: new THREE.Vector3(), uA: 1.7 },
    );
    m.shaft = pass(
      `uniform sampler2D t; uniform vec3 uS; uniform float uL; void main(){ vec2 d = (uS.xy - v) * uL; vec3 c = vec3(0.); float w = 0.; const int N = ${Math.max(4, q.shafts)}; float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      for (int i = 0; i < N; i++) { float f = (float(i) + j) / float(N), k = 1. - f * .6; c += texture(t, v + d * f).rgb * k; w += k; } o = vec4(c / w, 1.); }`,
      { t: null, uS: new THREE.Vector3(), uL: 0.5 },
    );
    /* development */
    m.final = pass(
      `uniform sampler2D t, tH, tB, tS; uniform vec4 uK; uniform vec3 uSl, uOf, uPw, uSh, uHi, uSc; uniform vec4 uV; uniform vec2 uFade; uniform float uSat, uAsp, uT, uDof;
      vec3 con(vec3 x){ vec3 a = x * x, b = a * a; return 15.5 * b * a - 40.14 * b * x + 31.96 * b - 6.868 * a * x + .4298 * a + .1191 * x - .00232; }
      vec3 agx(vec3 c){ c = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104) * c;
        c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0., 1.); c = con(c);
        float l = dot(c, vec3(.2126, .7152, .0722)); c = pow(max(c * uSl + uOf, 0.), uPw); c = l + (c - l) * uSat; c *= mix(uSh, uHi, smoothstep(.12, .8, l));
        c = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116) * c; return clamp(c, 0., 1.); }
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ vec3 c = texture(t, v).rgb; if (uDof > 0.) { vec4 f = texture(tH, v); c = mix(c, f.rgb, smoothstep(.09, .42, f.a)); }
        c += texture(tB, v).rgb * uK.x; c += texture(tS, v).rgb * uSc * uK.y; vec2 q = (v - .5) * vec2(mix(1., uAsp, .55), 1.); float vg = dot(q, q); c *= 1. - uV.x * smoothstep(.12, 1.05, vg);
        c = mix(c, vec3(3.2), uFade.y * uFade.y); c = agx(c * uK.z); float n = h(gl_FragCoord.xy + fract(uT) * 91.7) - .5; c += n * uK.w * (1. - .6 * dot(c, vec3(.33))); c = mix(c, vec3(1.), smoothstep(.75, 1., uFade.y)); c *= 1. - uFade.x; o = vec4(c, 1.); }`,
      {
        t: null,
        tH: null,
        tB: null,
        tS: null,
        uK: new THREE.Vector4(),
        uSl: new THREE.Vector3(),
        uOf: new THREE.Vector3(),
        uPw: new THREE.Vector3(),
        uSh: new THREE.Vector3(),
        uHi: new THREE.Vector3(),
        uSc: new THREE.Vector3(),
        uV: new THREE.Vector4(),
        uFade: new THREE.Vector2(),
        uSat: 1,
        uAsp: 1.7,
        uT: 0,
        uDof: 0,
      },
    );
    m.fxaa = pass(
      `uniform sampler2D t; uniform vec2 uPx; float L(vec3 c){ return dot(c, vec3(.299, .587, .114)); } void main(){ vec3 m = texture(t, v).rgb; float a = L(texture(t, v + vec2(-1., -1.) * uPx).rgb), b = L(texture(t, v + vec2(1., -1.) * uPx).rgb), c = L(texture(t, v + vec2(-1., 1.) * uPx).rgb), d = L(texture(t, v + vec2(1., 1.) * uPx).rgb), e = L(m);
      float lo = min(e, min(min(a, b), min(c, d))), hi = max(e, max(max(a, b), max(c, d))); if (hi - lo < max(.03, hi * .09)) { o = vec4(m, 1.); return; }
      vec2 g = vec2(-((a + b) - (c + d)), (a + c) - (b + d)); float r = max((a + b + c + d) * .03125, .0078125), k = 1. / (min(abs(g.x), abs(g.y)) + r); g = clamp(g * k, -8., 8.) * uPx;
      vec3 A = .5 * (texture(t, v + g * (1. / 3. - .5)).rgb + texture(t, v + g * (2. / 3. - .5)).rgb), B = A * .5 + .25 * (texture(t, v - g * .5).rgb + texture(t, v + g * .5).rgb); float l = L(B); o = vec4(l < lo || l > hi ? A : B, 1.); }`,
      { t: null, uPx: new THREE.Vector2() },
    );
  }
  private run(name: string, to: THREE.WebGLRenderTarget | null, u: Record<string, any>) {
    const m = this.m[name];
    for (const k in u) {
      const s = m.uniforms[k];
      if (s) s.value = u[k];
    }
    this.tri.material = m;
    this.gl.setRenderTarget(to);
    this.gl.render(this.sc, this.cam);
  }

  /** a piece of a picture (left, bottom, right, top, from 0 to 1), as a small picture of its own */
  piece(from: THREE.Texture, r: THREE.Vector4, size = 256) {
    const to = this.rt(size, size, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.run('piece', to, { t: from, uR: r });
    this.gl.setRenderTarget(null);
    this.m.piece.uniforms.t.value = null;
    return to;
  }

  /** Making a shader takes longer than drawing a hundred pictures with it, and three.js throws one away together with
      the last thing that used it. A belt that is being drawn is a new thing at every step of the way. So they are kept. */
  private kept = new WeakSet<object>();
  private keep() {
    for (const p of (this.gl.info.programs || []) as any[])
      if (!this.kept.has(p)) {
        this.kept.add(p);
        p.usedTimes++;
      }
  }
  /** have all the shaders of a scene made, while nobody is waiting for them */
  prepare(scene: THREE.Scene, c: THREE.Camera) {
    this.gl.setRenderTarget(this.main); /* they depend on what is drawn on */
    this.gl.compile(scene, c);
    this.gl.setRenderTarget(null);
    this.keep();
  }

  /** The place was exchanged for another one, k times as large, and the camera moved so that all of it is still where it was on
      the screen. Then what is remembered of the last picture is still true, only the measures are different */
  carry(from: THREE.Matrix4, to: THREE.Matrix4, k: number, scene: THREE.Scene) {
    const was = this.past;
    if (!was.scene) return;
    was.view
      .multiply(from)
      .scale(new THREE.Vector3(1 / k, 1 / k, 1 / k))
      .multiply(to.clone().invert());
    was.scene = scene;
  }

  render(V: View, to: THREE.WebGLRenderTarget | null = null) {
    const { gl, q } = this,
      c = V.camera,
      L = V.look,
      w = this.w,
      h = this.h;
    gl.info.reset();
    gl.setRenderTarget(this.main);
    gl.setClearColor(0x000000, 1);
    gl.clear(true, true, false);
    gl.render(V.scene, c);
    const cam = new THREE.Vector4(c.near, c.far, 0, 0),
      d = this.main.depthTexture!,
      P = c.projectionMatrix.elements;
    const hp = new THREE.Vector2(2 / w, 2 / h),
      px = new THREE.Vector2(1 / w, 1 / h);
    if (q.ao) {
      const was = this.past,
        dt = this.time - was.time,
        uP = new THREE.Vector4(1 / P[0], 1 / P[5], 0, 0);
      this.run('ao', this.aoA, {
        tD: d,
        uCam: cam,
        uP,
        uPx: px,
        uT: this.time,
        uR: 1.1 * (V.unit || 1),
      });
      this.run('aoBlur', this.aoB, { t: this.aoA.texture, uD: new THREE.Vector2(hp.x, 0) });
      this.run('aoLast', this.aoA, {
        t: this.aoB.texture,
        tH: this.aoC.texture,
        uD: new THREE.Vector2(0, hp.y),
        uP,
        uBack: was.view.multiply(c.matrixWorld),
        uMem: was.scene === V.scene && dt >= 0 && dt < 0.3 ? Math.min(0.92, Math.exp(-dt / 0.1)) : 0,
      });
      this.run('lit', this.lit, { t: this.main.texture, tA: this.aoA.texture, tD: d, uAO: L.ao, uCam: cam });
      [this.aoA, this.aoC] = [this.aoC, this.aoA];
      was.scene = V.scene;
      was.time = this.time;
      was.view.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    } else this.run('copy', this.lit, { t: this.main.texture });
    let shafts = 0;
    const S = new THREE.Vector3();
    if (q.shafts && V.sun && L.shafts > 0) {
      S.copy(c.position).addScaledVector(V.sun, 500).project(c);
      const front = V.sun.dot(new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion));
      shafts = L.shafts * THREE.MathUtils.smoothstep(front, 0.05, 0.6);
      if (shafts > 0.01) {
        S.set(S.x * 0.5 + 0.5, S.y * 0.5 + 0.5, 0);
        this.run('shaft0', this.sh, { t: this.lit.texture, tD: d, uS: S, uA: w / h });
        this.run('shaft', this.sh2, { t: this.sh.texture, uS: S, uL: 0.32 });
        this.run('shaft', this.sh, { t: this.sh2.texture, uS: S, uL: 0.8 });
      }
    }
    const dof = q.dof > 0 && V.aperture > 0.01;
    if (dof) {
      this.run('half', this.half, { t: this.lit.texture, tD: d, uCam: cam, uF: new THREE.Vector2(V.focus, V.aperture), uPx: px });
      this.run('dof', this.dof, { t: this.half.texture, uPx: hp, uMax: h / 108 });
      this.run('calm', this.half, { t: this.dof.texture, uPx: hp });
    }
    this.run('pre', this.down[0], { t: this.lit.texture, uPx: px, uK: L.knee });
    for (let i = 1; i < this.down.length; i++) {
      const s = this.down[i - 1];
      this.run('down', this.down[i], { t: s.texture, uPx: new THREE.Vector2(1 / s.width, 1 / s.height) });
    }
    const n = this.down.length - 1;
    let last = this.down[n];
    for (let i = n - 1; i >= 0; i--) {
      this.run('up', this.up[i], {
        t: this.down[i].texture,
        tB: last.texture,
        uPx: new THREE.Vector2(1 / last.width, 1 / last.height),
        uW: 0.92,
      });
      last = this.up[i];
    }
    const sc = V.shaftCol || new THREE.Color(1, 0.9, 0.7);
    this.run('final', q.fxaa ? this.ldr : to, {
      t: this.lit.texture,
      tH: this.half.texture,
      tB: last.texture,
      tS: this.sh.texture,
      uK: new THREE.Vector4((L.bloom / (n + 1)) * 1.6, shafts > 0.01 ? shafts : 0, L.exposure, L.grain),
      uSl: L.slope,
      uOf: L.offset,
      uPw: L.power,
      uSh: L.shadowTint,
      uHi: L.lightTint,
      uSc: new THREE.Vector3(sc.r, sc.g, sc.b),
      uV: new THREE.Vector4(L.vignette, 0, 0, 0),
      uFade: new THREE.Vector2(V.fade || 0, V.white || 0),
      uSat: L.sat,
      uAsp: w / h,
      uT: this.time,
      uDof: dof ? 1 : 0,
    });
    if (q.fxaa) this.run('fxaa', to, { t: this.ldr.texture, uPx: px });
    gl.setRenderTarget(null);
    this.keep();
  }
}
