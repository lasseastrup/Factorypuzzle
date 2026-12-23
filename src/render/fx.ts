/* Smoke, sparks, glints and petals. One pool, one draw call, premultiplied so that light adds and smoke
   covers without sorting two lists. */
import * as THREE from 'three';
import { GLSL_COMMON, U } from './shade.ts';

export const FX = { smoke: 0, spark: 1, glint: 2, petal: 3, ring: 4, dust: 5 } as const;
const N = 2600;
export class Particles {
  mesh: THREE.Mesh; private n = 0;
  private p = new Float32Array(N * 3); private v = new Float32Array(N * 3); private life = new Float32Array(N); private max = new Float32Array(N); private size = new Float32Array(N); private grow = new Float32Array(N);
  private col = new Float32Array(N * 4); private kind = new Uint8Array(N); private rot = new Float32Array(N); private g = new Float32Array(N); private drag = new Float32Array(N);
  private a0: THREE.InstancedBufferAttribute; private a1: THREE.InstancedBufferAttribute; private a2: THREE.InstancedBufferAttribute; geo: THREE.InstancedBufferGeometry;
  constructor() {
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (k: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('iPos', this.a0 = at(4)); g.setAttribute('iCol', this.a1 = at(4)); g.setAttribute('iMisc', this.a2 = at(4)); g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ uniforms: { ...U }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      vertexShader: `${GLSL_COMMON} attribute vec4 iPos, iCol, iMisc; varying vec2 q; varying vec4 c; varying vec4 m; varying vec3 vw; varying float up; void main(){ q = position.xy; c = iCol; m = iMisc; float s = iPos.w, a = iMisc.x; bool soft = iMisc.y < .5 || iMisc.y > 4.5; vec4 v = viewMatrix * vec4(iPos.xyz + vec3(0., soft ? s * .3 : 0., 0.), 1.); vec2 o = position.xy;
        if (iMisc.y > .5 && iMisc.y < 1.5) { vec2 d = vec2(cos(a), sin(a)); o = d * o.x * iMisc.z + vec2(-d.y, d.x) * o.y * .22; } else { if (iMisc.y > 2.5 && iMisc.y < 3.5) o.x *= .35 + .65 * abs(cos(a * 2.3)); o = mat2(cos(a), sin(a), -sin(a), cos(a)) * o; }
        v.xy += o * s; vw = iPos.xyz; up = soft ? (vw.y + s * .3 + (o.x * viewMatrix[1][0] + o.y * viewMatrix[1][1]) * s) / (s * .55) : 1.; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `${GLSL_COMMON} varying vec2 q; varying vec4 c; varying vec4 m; varying vec3 vw; varying float up; void main(){ float r = length(q), a, low = smoothstep(.02, 1., up); vec3 k = c.rgb;
        if (m.y < .5) { vec4 n = texture2D(uNoise, q * .22 + m.w); a = smoothstep(1., .1, r + (n.r - .5) * .9) * c.a * low; float l = .62 + .5 * dot(normalize(vec3(q, .6)), normalize(vec3(-.5, .7, .4))); k *= l; gl_FragColor = vec4(airlight(k, vw) * a, a); }
        else if (m.y < 1.5) { a = smoothstep(1., 0., abs(q.y)) * smoothstep(1., .2, abs(q.x)) * c.a; gl_FragColor = vec4(k * a, a * .12); }
        else if (m.y < 2.5) { a = (exp(-r * r * 9.) + .5 * max(0., 1. - abs(q.x) * 14.) * (1. - r) * step(r, 1.) + .5 * max(0., 1. - abs(q.y) * 14.) * (1. - r) * step(r, 1.)) * c.a; gl_FragColor = vec4(k * a, 0.); }
        else if (m.y < 3.5) { a = step(length(q * vec2(1.2, 1.)), .95) * c.a; if (a < .1) discard; k *= .7 + .4 * q.y; gl_FragColor = vec4(airlight(k, vw) * a, a); }
        else if (m.y < 4.5) { a = exp(-pow((r - .82) / .09, 2.)) * c.a; gl_FragColor = vec4(k * a, 0.); }
        else { a = smoothstep(1., 0., r) * c.a * low; gl_FragColor = vec4(airlight(k, vw) * a, a); } }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }
  add(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, r: number, g: number, b: number, a: number, o: { grow?: number; gravity?: number; drag?: number } = {}) {
    let i = this.n; if (i >= N) { i = (Math.random() * N) | 0; } else this.n++;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.life[i] = life; this.max[i] = life; this.size[i] = size; this.grow[i] = o.grow || 0; this.col.set([r, g, b, a], i * 4); this.kind[i] = kind; this.rot[i] = Math.random() * 6.28; this.g[i] = o.gravity || 0; this.drag[i] = o.drag ?? 1;
  }
  private move(a: number, b: number) { for (const [q, k] of [[this.p, 3], [this.v, 3], [this.col, 4]] as [Float32Array, number][]) for (let j = 0; j < k; j++) q[a * k + j] = q[b * k + j]; for (const q of [this.life, this.max, this.size, this.grow, this.rot, this.g, this.drag]) q[a] = q[b]; this.kind[a] = this.kind[b]; }
  step(dt: number, cam: THREE.Camera) {
    const A = this.a0.array as Float32Array, B = this.a1.array as Float32Array, C = this.a2.array as Float32Array, e = cam.matrixWorldInverse.elements;
    for (let i = 0; i < this.n; i++) {
      this.life[i] -= dt; if (this.life[i] <= 0) { this.n--; if (i < this.n) this.move(i, this.n); i--; continue; }
      const j = i * 3, d = Math.exp(-this.drag[i] * dt); this.v[j + 1] -= this.g[i] * dt; for (let q = 0; q < 3; q++) { this.v[j + q] *= d; this.p[j + q] += this.v[j + q] * dt; }
      const k = i * 4, t = 1 - this.life[i] / this.max[i], kind = this.kind[i], s = this.size[i] * (1 + this.grow[i] * t);
      A[k] = this.p[j]; A[k + 1] = this.p[j + 1]; A[k + 2] = this.p[j + 2]; A[k + 3] = s;
      const fade = kind === FX.smoke || kind === FX.dust ? Math.min(1, t * 7) * (1 - t) * (1 - t * 0.4) : kind === FX.petal ? Math.min(1, t * 9, (1 - t) * 5) : 1 - t * t;
      B[k] = this.col[k]; B[k + 1] = this.col[k + 1]; B[k + 2] = this.col[k + 2]; B[k + 3] = this.col[k + 3] * fade;
      const vx = this.v[j], vy = this.v[j + 1], vz = this.v[j + 2];
      if (kind === FX.spark) { const X = e[0] * vx + e[4] * vy + e[8] * vz, Y = e[1] * vx + e[5] * vy + e[9] * vz; C[k] = Math.atan2(Y, X); C[k + 2] = 1 + Math.hypot(X, Y) * 0.6; } else { C[k] = this.rot[i] + (kind === FX.petal ? t * 5 : kind === FX.smoke ? t * 0.8 : 0); C[k + 2] = t; }
      C[k + 1] = kind; C[k + 3] = (i * 0.137 + this.rot[i]) % 1;
    }
    this.geo.instanceCount = this.n; for (const a of [this.a0, this.a1, this.a2]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = this.n > 0; }
  }
  clear() { this.n = 0; }
}
