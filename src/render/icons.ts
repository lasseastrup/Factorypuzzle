/* Pictures of things, for the interface: photographed in a small studio with the same camera and the
   same film as everything else, so a card in the tray and the machine it becomes are the same object. */

import * as THREE from 'three';
import { Engine } from './engine.ts';
import { local } from './batch.ts';
import { Shop } from './factory.ts';
import { drawMachine, partGeo, type Anim } from './machines.ts';
import { sky } from './land.ts';
import { U } from './shade.ts';
import type { ItemId, MachineType } from '../sim/defs.ts';

const still = (item: ItemId | null = null): Anim => ({
  t: 3,
  ph: 0.35,
  since: 0.6,
  period: 1,
  run: 1,
  spin: 0.7,
  seed: 1,
  f: 1,
  item,
  rim: 0,
  r: 1,
  g: 1,
  b: 1,
});

export class Icons {
  private e: Engine;
  private scene = new THREE.Scene();
  private shop = new Shop();
  private cam = new THREE.PerspectiveCamera(22, 1, 1, 60);
  private rt: THREE.WebGLRenderTarget;
  private out: THREE.WebGLRenderTarget;
  private pass: THREE.RawShaderMaterial;
  private tri: THREE.Mesh;
  private flat = new THREE.Scene();
  private oc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /** the light in the studio; see World */
  bake: () => void;
  cache = new Map<string, string>();
  size: number;
  private sun = new THREE.DirectionalLight(0xfff0d8, 4.4);
  constructor(e: Engine, size = 192) {
    this.e = e;
    this.size = size;
    const S = this.scene;
    const st = sky({
        zenith: 0x9fb8d8,
        mid: 0xdfe6ea,
        horizon: 0xfff4e0,
        ground: 0x8a7a66,
        sun: 0xfff0d8,
        sunSize: 1,
        sunGlow: 0.6,
        cloud: 0xffffff,
        cloudDark: 0xcccccc,
        cover: 0.3,
        haze: 0.4,
        stars: 0,
        aurora: 0,
        hills: [],
      }),
      es = new THREE.Scene();
    es.add(st);
    S.environmentIntensity = 1.15;
    let light: THREE.WebGLRenderTarget | null = null;
    this.bake = () => {
      const pm = new THREE.PMREMGenerator(e.gl),
        keep = U.uSunDir.value.clone();
      U.uSunDir.value.set(-0.5, 0.7, 0.5).normalize();
      light?.dispose();
      light = pm.fromScene(es, 0.02, 1, 500);
      S.environment = light.texture;
      U.uSunDir.value.copy(keep);
      pm.dispose();
    };
    this.bake();
    this.sun.position.set(-6, 10, 7);
    S.add(this.sun, this.shop.batch.group);
    this.rt = e.sceneTarget(size, size, 4);
    this.out = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false });
    this.pass = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms: { t: { value: null } },
      vertexShader:
        'precision highp float; out vec2 v; void main(){ v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(v * 2. - 1., 0., 1.); }',
      fragmentShader: `precision highp float; in vec2 v; out vec4 o; uniform sampler2D t; vec3 con(vec3 x){ vec3 a = x * x, b = a * a; return 15.5 * b * a - 40.14 * b * x + 31.96 * b - 6.868 * a * x + .4298 * a + .1191 * x - .00232; }
        void main(){ vec4 q = texture(t, v); vec3 c = q.rgb / max(q.a, .001); c = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104) * (c * 1.05); c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0., 1.); c = con(c); float l = dot(c, vec3(.2126, .7152, .0722)); c = pow(max(c * 1.2, 0.), vec3(1.32)); c = l + (c - l) * 1.3;
        c = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116) * c; o = vec4(clamp(c, 0., 1.), clamp(q.a, 0., 1.)); }`,
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    this.tri = new THREE.Mesh(g, this.pass);
    this.tri.frustumCulled = false;
    this.flat.add(this.tri);
  }
  private shot(key: string, w: number, h: number, lift: number, draw: () => void, yaw = 0.62, pitch = 0.52): string {
    const had = this.cache.get(key);
    if (had) return had;
    const gl = this.e.gl;
    /* the studio has its own weather */
    const keep = { f: U.uFog.value.clone(), w: U.uWeather.value.clone(), c: U.uCloud.value.clone(), t: U.uTime.value },
      lamps = U.uLamp.value.map((v: THREE.Vector4) => v.w);
    U.uFog.value.set(0, 0, 0, 0);
    U.uWeather.value.set(0, 0, 0, 0);
    U.uCloud.value.set(0.01, 0, 0, 0);
    U.uTime.value = 1;
    U.uLamp.value.forEach((v: THREE.Vector4) => {
      v.w = 0;
    });
    this.shop.batch.begin();
    draw();
    this.shop.batch.end();
    const r = Math.max(w, h) * 0.5,
      d = (r / Math.tan((11 * Math.PI) / 180)) * 1.1;
    this.cam.position.set(Math.sin(yaw) * Math.cos(pitch) * d, lift + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);
    this.cam.lookAt(0, lift, 0);
    this.cam.near = d * 0.3;
    this.cam.far = d * 3;
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();
    const old = gl.getRenderTarget(),
      sh = gl.shadowMap.enabled;
    gl.shadowMap.enabled = false;
    gl.setRenderTarget(this.rt);
    gl.setClearColor(0x000000, 0);
    gl.clear(true, true, false);
    gl.render(this.scene, this.cam);
    this.pass.uniforms.t.value = this.rt.texture;
    gl.setRenderTarget(this.out);
    gl.render(this.flat, this.oc);
    const n = this.size,
      px = new Uint8Array(n * n * 4);
    gl.readRenderTargetPixels(this.out, 0, 0, n, n, px);
    gl.setRenderTarget(old);
    gl.shadowMap.enabled = sh;
    U.uFog.value.copy(keep.f);
    U.uWeather.value.copy(keep.w);
    U.uCloud.value.copy(keep.c);
    U.uTime.value = keep.t;
    U.uLamp.value.forEach((v: THREE.Vector4, i: number) => {
      v.w = lamps[i];
    });
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d')!,
      im = g.createImageData(n, n);
    for (let y = 0; y < n; y++) im.data.set(px.subarray((n - 1 - y) * n * 4, (n - y) * n * 4), y * n * 4);
    g.putImageData(im, 0, 0);
    const url = c.toDataURL('image/png');
    this.cache.set(key, url);
    return url;
  }
  item(id: ItemId): string {
    const B = this.shop.batch,
      m = new THREE.Matrix4(),
      g = partGeo('item.' + id);
    g?.computeBoundingBox();
    const b = g?.boundingBox || new THREE.Box3(new THREE.Vector3(-0.2, 0, -0.2), new THREE.Vector3(0.2, 0.3, 0.2)),
      s = b.getSize(new THREE.Vector3()),
      r = Math.hypot(s.x, s.y, s.z) * 0.92;
    return this.shot(
      'i.' + id,
      r,
      r,
      (b.min.y + b.max.y) / 2,
      () => {
        B.draw('item.' + id, m.identity());
      },
      0.6,
      0.6,
    );
  }
  machine(t: MachineType, recipe?: string | null): string {
    const B = this.shop.batch,
      m = new THREE.Matrix4(),
      key = 'm.' + t + (recipe ? '.' + recipe : ''),
      out = recipe as ItemId | null;
    const size: Record<string, [number, number, number]> = {
      drill: [2.9, 3.1, 1.15],
      furnace: [2.9, 2.9, 1.0],
      press: [3.4, 3.2, 1.0],
      mill: [3.3, 3, 0.7],
      lathe: [2.9, 2.5, 0.6],
      bench: [4.7, 4, 0.7],
      crucible: [4, 3.6, 1.0],
      tumbler: [2.9, 2.6, 0.8],
      loom: [5, 4.4, 1.1],
      box: [5, 3.8, 0.1],
      bell: [3.8, 3, 0.55],
      source: [2.7, 2.7, 0.8],
      junction: [1.2, 1, 0.15],
    };
    const [w, h, l] = size[t] || [3, 3, 0.8];
    return this.shot(key, w, h, l, () => {
      if (t === 'box') {
        B.draw('box', m.identity());
        local(m, new THREE.Matrix4(), (-21 / 2) * 0.205, 0.105, (-13 / 2) * 0.205, 0, 0, 0, 0.205);
        B.draw('box.page', m);
        return;
      }
      if (t === 'junction') {
        B.draw('fork', m.identity());
        B.draw('fork.vane', local(new THREE.Matrix4(), new THREE.Matrix4(), 0, 0.345, 0, 0, 0.6, 0));
        return;
      }
      if (t === 'bell') {
        B.draw('bell.base', m.identity());
        B.draw('bell.post', m);
        B.draw('bell.dial', local(new THREE.Matrix4(), new THREE.Matrix4(), 0, 0.13, 0));
        B.draw('bell.bell', local(new THREE.Matrix4(), new THREE.Matrix4(), 0, 0.5, 0));
        return;
      }
      drawMachine(B, t, m.identity(), still(out));
      if (t === 'source') B.draw('item.light', local(new THREE.Matrix4(), new THREE.Matrix4(), 0, 0.62, 0, 0, 0, 0, 1.6));
    });
  }
  private emblem = '';
  /** a whole page, folded: the one shape that is still itself with a square cut off it */
  gold(): string {
    if (this.emblem) return this.emblem;
    const c = document.createElement('canvas');
    c.width = 208;
    c.height = 180;
    const g = c.getContext('2d')!,
      W = 184,
      H = W / 1.618034;
    let x = (208 - W) / 2,
      y = (180 - H) / 2,
      w = W,
      h = H;
    g.shadowColor = '#0009';
    g.shadowBlur = 14;
    g.shadowOffsetY = 5;
    const f = g.createLinearGradient(0, y, 0, y + H);
    f.addColorStop(0, '#2a2338');
    f.addColorStop(1, '#0f0d18');
    g.fillStyle = f;
    g.beginPath();
    g.roundRect(x - 5, y - 5, W + 10, H + 10, 6);
    g.fill();
    g.shadowOffsetY = 0;
    g.shadowBlur = 0;
    g.lineWidth = 4;
    g.strokeStyle = '#d9a044';
    g.stroke();
    const P = new Path2D(),
      Q = new Path2D(),
      q = Math.PI / 2;
    for (let i = 0; i < 9; i++) {
      const k = i % 4,
        s = Math.min(w, h);
      if (k === 0) {
        P.arc(x + s, y + s, s, Math.PI, 3 * q);
        x += s;
        w -= s;
        Q.moveTo(x, y);
        Q.lineTo(x, y + h);
      } else if (k === 1) {
        P.arc(x, y + s, s, -q, 0);
        y += s;
        h -= s;
        Q.moveTo(x, y);
        Q.lineTo(x + w, y);
      } else if (k === 2) {
        P.arc(x + w - s, y, s, 0, q);
        w -= s;
        Q.moveTo(x + w, y);
        Q.lineTo(x + w, y + h);
      } else {
        P.arc(x + s, y + h - s, s, q, Math.PI);
        h -= s;
        Q.moveTo(x, y + h);
        Q.lineTo(x + w, y + h);
      }
    }
    g.strokeStyle = '#ffd89a55';
    g.lineWidth = 1.5;
    g.stroke(Q);
    g.shadowColor = '#ffb84d';
    g.shadowBlur = 12;
    g.strokeStyle = '#ffe0a0';
    g.lineWidth = 3.4;
    g.lineCap = g.lineJoin = 'round';
    g.stroke(P);
    return (this.emblem = c.toDataURL());
  }
}
