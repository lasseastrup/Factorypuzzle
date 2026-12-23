/* One world, alive: its scene, its pages, its factories, and the glass dome that stands in it. */

import * as THREE from 'three';
import type { Plot } from '../model/types.ts';
import { defaultLook, type Engine, type Look, type Quality } from './engine.ts';
import { PlotView, Shop } from './factory.ts';
import { FX, Particles } from './fx.ts';
import { Kit, MAT } from './kit.ts';
import { DOME, Grass, LandMap, clamp, ground, landUniforms, scatter, sky, smooth, type LandU } from './land.ts';
import { MARGIN, Page, STYLES, sharedSurf, type PagePrint } from './page.ts';
import { LAMPS, LIVES, U } from './shade.ts';
import { ORDER, WORLD_DEFS, plinth, type WorldDef } from './worlds.ts';

export const PAGE_Y = 0.42,
  GLASS_R = 5,
  GLASS_K = GLASS_R / DOME;
const UP = new THREE.Vector3(0, 1, 0);

/** How long a page takes to come up out of the ground, and when it falls into place: that is when the latch is heard. */
export const RISE = 2.6,
  LAND = 2.32 / RISE;
/** Where a page is on its way up, from 0 to 1. It heaves itself up askew, the corner with its name on it first, hangs there
    for a moment a little too high, and drops. `y`: above where it is going to lie. `tip`: how much of the slant is left. */
export function rising(u: number) {
  const hang = 0.74;
  if (u >= 1) return { y: 0, tip: 0 };
  if (u >= LAND) return { y: 0.035 * Math.sin(((u - LAND) / (1 - LAND)) * Math.PI), tip: 0 };
  return {
    y: -3.4 + 3.7 * smooth(0, hang, u) - 0.3 * clamp((u - hang) / (LAND - hang), 0, 1) ** 2,
    tip: 1 - clamp((u - 0.34) / (LAND - 0.34), 0, 1) ** 1.6,
  };
}
export interface Slot {
  view: PlotView | null;
  page: Page | null;
  furniture: THREE.Mesh | null;
  up: number;
  goal: number;
  x: number;
  z: number;
  w: number;
  h: number;
  print: PagePrint | null;
  plot: Plot | null;
  rings: { x: number; z: number; t: number }[];
}

export class World {
  id: string;
  def: WorldDef;
  scene = new THREE.Scene();
  shop = new Shop();
  fx = new Particles();
  map: LandMap;
  lu: LandU;
  q: Quality;
  engine: Engine;
  slots: Slot[] = [];
  sizes: { w: number; h: number }[];
  look: Look;
  sun: THREE.DirectionalLight;
  /** light from all of the sky */
  bake: () => void;
  /** the sky, as everything in the world is lit by it */
  private light: THREE.WebGLRenderTarget | null = null;
  grass: Grass | null = null;
  t = 0;
  life = Array.from({ length: LIVES }, () => new THREE.Vector4(0, 0, -100, 9));
  lifeAll = 0;
  private on = new Float32Array(LIVES);
  private waves: { i: number; speed: number; max: number }[] = [];
  private ticks: ((t: number, dt: number) => void)[] = [];
  private lamps: THREE.Vector4[] = [];
  private motes: THREE.Points[] = [];
  fox: any = null;
  focus = new THREE.Vector3();
  /** where it is seen from */
  eye = new THREE.Vector3();
  private statics = new Kit();
  glass: THREE.Mesh | null = null;
  glassU: any = null;
  domeAt = new THREE.Matrix4();
  /** the last look through the glass: what it shows when nobody is close enough for the real thing */
  private memo: THREE.WebGLRenderTarget | null = null;
  private ground: THREE.Mesh | null = null;
  dist = 60;
  clock = 0;
  owed = 0;

  constructor(engine: Engine, id: string, sizes: { w: number; h: number }[]) {
    this.engine = engine;
    this.id = id;
    this.def = WORLD_DEFS[id];
    this.q = engine.q;
    this.sizes = sizes;
    const D = this.def;
    this.shop.style = D.style;
    this.look = defaultLook();
    D.look(this.look);
    D.spots.forEach(([x, z], i) =>
      this.slots.push({
        view: null,
        page: null,
        furniture: null,
        up: 0,
        goal: 0,
        x,
        z,
        w: sizes[i]?.w || 21,
        h: sizes[i]?.h || 13,
        print: null,
        plot: null,
        rings: [],
      }),
    );
    const keepOf = (x: number, z: number) => (pad: number) => {
      let k = 1;
      for (const s of this.slots) {
        const dx = Math.max(0, Math.abs(x - s.x) - s.w / 2 - MARGIN.x),
          dz = Math.max(0, Math.abs(z - s.z) - s.h / 2 - MARGIN.top);
        k = Math.min(k, smooth(pad, pad + 11, Math.hypot(dx, dz)));
      }
      return k;
    };
    this.map = new LandMap((x, z) => D.land(x, z, keepOf(x, z)));
    this.lu = landUniforms(this.map);
    this.slots.forEach((s, i) => {
      this.lu.uPages.value[i].set(
        s.x,
        s.z - (MARGIN.top - MARGIN.foot) / 2,
        s.w / 2 + MARGIN.x + 0.15,
        (s.h + MARGIN.top + MARGIN.foot) / 2 + 0.15,
      );
    });
    this.apply();
    /* light */
    const sd = new THREE.Vector3(...D.sun).normalize();
    this.sun = new THREE.DirectionalLight(D.sunCol, D.sunI);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(this.q.shadow, this.q.shadow);
    this.sun.shadow.radius = 2.2;
    this.scene.add(this.sun, this.sun.target);
    this.sun.position.copy(sd).multiplyScalar(160);
    const S = sky(D.sky);
    this.scene.add(S);
    this.scene.environmentIntensity = D.envI;
    this.bake = () => {
      const es = new THREE.Scene();
      es.add(new THREE.Mesh(S.geometry, S.material));
      const pm = new THREE.PMREMGenerator(engine.gl);
      this.light?.dispose();
      this.light = pm.fromScene(es, 0.015, 1, 500);
      this.scene.environment = this.light.texture;
      pm.dispose();
    };
    this.bake();
    if (D.ground) {
      this.ground = ground(this.map, this.lu, D.ground, this.q.name === 'low' ? 130 : 220);
      this.scene.add(this.ground);
    }
    if (D.grass) {
      this.grass = new Grass(this.lu, D.grass, D.ground!, this.q.grass);
      this.scene.add(this.grass.mesh);
    }
    D.build(this);
    this.scene.add(this.shop.batch.group, this.fx.mesh);
    if (D.dome) this.placeDome();
    if (this.statics.pos.length) {
      const m = new THREE.Mesh(this.statics.geo(), sharedSurf());
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
    }
  }

  /* what worlds.ts builds with */
  add(g: THREE.BufferGeometry) {
    const m = new THREE.Mesh(g, sharedSurf());
    m.castShadow = m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }
  add3<T extends THREE.Object3D>(o: T): T {
    this.scene.add(o);
    if ((o as any).isPoints) this.motes.push(o as any);
    return o;
  }
  solid(f: (k: Kit) => void) {
    f(this.statics);
  }
  each(f: (t: number, dt: number) => void) {
    this.ticks.push(f);
  }
  clear(x: number, z: number, pad: number) {
    for (const s of this.slots)
      if (Math.abs(x - s.x) < s.w / 2 + MARGIN.x + pad && Math.abs(z - s.z) < s.h / 2 + MARGIN.top + pad) return false;
    return true;
  }
  /** tall things must not stand between the camera and a page */
  nearZ(x: number) {
    let front = -1e9;
    for (const s of this.slots) if (Math.abs(x - s.x) < s.w / 2 + 7) front = Math.max(front, s.z);
    return front < -1e8 ? 1e9 : -30 - (front < 0 ? 12 : 0);
  }
  lamp(x: number, y: number, z: number, e: number) {
    this.lamps.push(new THREE.Vector4(x, y, z, e));
  }
  lanterns(path: number[][], f: (k: Kit) => void, n: number) {
    const g = (() => {
        const k = new Kit();
        f(k);
        return k.geo();
      })(),
      at: any[] = [];
    let len = 0;
    const L = path.slice(1).map((p, i) => {
      const d = Math.hypot(p[0] - path[i][0], p[1] - path[i][1]);
      len += d;
      return d;
    });
    for (let i = 0; i < n * 2; i++) {
      let s = ((i + 0.5) / (n * 2)) * len,
        j = 0;
      while (s > L[j] && j < L.length - 1) s -= L[j++];
      const [ax, az] = path[j],
        [bx, bz] = path[j + 1],
        t = s / L[j],
        dx = (bx - ax) / L[j],
        dz = (bz - az) / L[j],
        sd = i % 2 ? 1 : -1,
        x = ax + (bx - ax) * t - dz * 1.4 * sd,
        z = az + (bz - az) * t + dx * 1.4 * sd;
      if (!this.clear(x, z, 0.4)) continue;
      const a = Math.atan2(-dz * -sd, dx * -sd) + Math.PI;
      at.push({ x, y: this.map.h(x, z) - 0.05, z, s: 1.1, a });
      this.lamp(x + Math.cos(a) * 0.37, this.map.h(x, z) + 2.1, z - Math.sin(a) * 0.37, 2.6);
    }
    this.scene.add(scatter(g, at, this.lu, { sway: 0, dull: 1 }));
  }
  /** a lantern at each corner of every page */
  posts(f: (k: Kit) => void, out = 1.9) {
    const k = new Kit();
    f(k);
    const at: any[] = [];
    for (const s of this.slots)
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          const x = s.x + a * (s.w / 2 + 1.5 + out),
            z = s.z + b * (s.h / 2 + 1.9 + out * 0.6),
            y = this.map.h(x, z);
          at.push({ x, y: y - 0.05, z, s: 1.15, a: a > 0 ? Math.PI : 0 });
          this.lamp(x, y + 2.3, z, 1.15);
        }
    this.scene.add(scatter(k.geo(), at, this.lu, { sway: 0, dull: 1 }));
  }
  /** little fingerposts along the way */
  signs(k: Kit, path: number[][], c: number) {
    for (let i = 2; i < path.length - 1; i += 4) {
      const [x, z] = path[i];
      if (!this.clear(x + 1.6, z, 0.5)) continue;
      k.push()
        .move(x + 1.6, this.map.h(x + 1.6, z) - 0.2, z)
        .ry(i);
      k.mat({ ...MAT.oak, c }).cyl(0.06, 1.7, 8, 0.01);
      k.at(0.3, 1.25, 0, (q) => q.box(0.85, 0.2, 0.05, 0.02));
      k.at(-0.25, 1.0, 0, (q) => q.ry(0.9).box(0.75, 0.18, 0.05, 0.02));
      k.pop();
    }
  }
  smoke(x: number, y: number, z: number, a: number) {
    this.fx.add(FX.smoke, x, y, z, this.def.wind[0] * 0.35, 0.7, this.def.wind[1] * 0.35, 0.34, 5, 0.75, 0.74, 0.74, a, {
      grow: 3.4,
      drag: 0.15,
    });
  }
  puff(x: number, y: number, z: number, s: number, c: number, a: number) {
    this.fx.add(FX.smoke, x, y, z, (Math.random() - 0.5) * 0.6, 0.9, 0.5, s, 3, c, c, c * 1.02, a, { grow: 2.2, drag: 0.4 });
  }

  /* ------------------------------------------------------------------------ pages */

  /** half its size with the margins, and how it slants while it comes up: by how much it drops, for every metre to the right and every metre down the page */
  private slab(s: Slot) {
    const a = s.w / 2 + MARGIN.x,
      b = s.h / 2 + (MARGIN.top + MARGIN.foot) / 2;
    return { a, b, right: 0.44 / a, down: 0.66 / b };
  }
  matrix(i: number, out = new THREE.Matrix4()) {
    const s = this.slots[i],
      { y, tip } = rising(s.up);
    if (!tip) return out.makeTranslation(s.x - s.w / 2, PAGE_Y + y, s.z - s.h / 2);
    const { right, down } = this.slab(s);
    return out
      .makeRotationFromEuler(new THREE.Euler(down * tip, 0, -right * tip))
      .setPosition(s.x, PAGE_Y + y, s.z)
      .multiply(new THREE.Matrix4().makeTranslation(-s.w / 2, 0, -s.h / 2));
  }
  open(i: number, plot: Plot, print: PagePrint, raised = true) {
    const s = this.slots[i];
    this.close(i);
    s.w = plot.w;
    s.h = plot.h;
    s.plot = plot;
    s.print = print;
    s.up = raised ? 1 : 0;
    s.goal = 1;
    const M = this.matrix(i);
    s.view = new PlotView(this.shop, plot, M, this.clock);
    s.page = new Page(plot, STYLES[this.def.style], print, this.q.name === 'low' ? 1400 : 2560);
    s.page.group.matrixAutoUpdate = false;
    this.scene.add(s.page.group);
    s.furniture = s.view.furnish(this.id);
    this.scene.add(s.furniture);
    this.lift(i);
    return s.view;
  }
  /** the player changed something */
  edit(i: number, plot: Plot) {
    const s = this.slots[i];
    s.plot = plot;
    s.view?.set(plot);
  }
  close(i: number) {
    const s = this.slots[i];
    s.rings = [];
    if (s.view) s.view.dispose();
    if (s.page) {
      this.scene.remove(s.page.group);
      s.page.dispose();
    }
    if (s.furniture) s.furniture.removeFromParent();
    s.view = null;
    s.page = null;
    s.furniture = null;
    s.up = 0;
    s.goal = 0;
    this.lu.uPageUp.value[i].set(-9, 0, 0, 0);
  }
  private lift(i: number) {
    const s = this.slots[i],
      M = this.matrix(i);
    const { y, tip } = rising(s.up),
      { right, down } = this.slab(s);
    this.lu.uPageUp.value[i].set(PAGE_Y + y, right * tip, down * tip, 0);
    if (s.view) s.view.place(M);
    if (s.page) {
      const { on, as } = this.def.under;
      s.page.lying(on, as, smooth(0, 0.3, tip));
      s.page.group.matrix.copy(M);
      s.page.group.matrixWorldNeedsUpdate = true;
    }
    if (s.furniture) {
      s.furniture.matrix.copy(M);
      s.furniture.matrixWorldNeedsUpdate = true;
    }
  }
  /** let colour spread from a page */
  wake(i: number, now = false, speed = 15) {
    const s = this.slots[i],
      L = this.life[i % LIVES];
    if (L.z > -50) return;
    L.set(s.x, s.z, now ? 400 : 4, now ? 60 : 9);
    if (!now) this.waves.push({ i: i % LIVES, speed, max: 46 });
    else L.z = 46;
  }
  wakeAll() {
    const L = this.life[LIVES - 1];
    L.set(this.focus.x, this.focus.z, 2, 14);
    this.waves.push({ i: LIVES - 1, speed: 34, max: 420 });
  }

  /** nothing but the machines */
  private shown: THREE.Object3D[] | null = null;
  bare(on: boolean) {
    if (on && !this.shown) {
      this.shown = this.scene.children.filter(
        (o) => o.visible && o !== this.shop.batch.group && o !== this.sun && o !== this.sun.target && !(o as any).isPoints,
      );
      this.shown.forEach((o) => {
        o.visible = false;
      });
    } else if (!on && this.shown) {
      this.shown.forEach((o) => {
        o.visible = true;
      });
      this.shown = null;
    }
  }

  /* ------------------------------------------------------------------------ the glass */

  private placeDome() {
    const d = this.def.dome!,
      y = d.y + Math.max(0, this.map.h(d.x, d.z));
    this.domeAt.makeTranslation(d.x, y, d.z);
    const k = this.statics;
    k.push().move(d.x, y, d.z);
    plinth(
      k,
      this.id === 'void'
        ? 0x1a1a24
        : this.id === 'snow'
          ? 0x7f8ca2
          : this.id === 'sea'
            ? 0xb0a48e
            : this.id === 'highlands'
              ? 0x6c7472
              : 0x9a917f,
      d.y,
    );
    k.pop();
    this.glassU = {
      ...U,
      tIn: { value: null },
      tWas: { value: null },
      uWas: { value: new THREE.Matrix4() },
      uRes: { value: new THREE.Vector2(1, 1) },
      uOn: { value: 0 },
      uDark: { value: this.id === 'meadow' ? 1 : 0 },
      uA: { value: new THREE.Color(0x88aacc) },
      uB: { value: new THREE.Color(0x556633) },
      uC: { value: new THREE.Color(0xffddaa) },
      uCam: { value: new THREE.Vector3() },
      uFr: { value: 1 },
    };
    const inner = WORLD_DEFS[d.world];
    this.glassU.uA.value.setHex(inner.sky.mid);
    this.glassU.uB.value.setHex(inner.afar);
    this.glassU.uC.value.setHex(inner.sky.horizon);
    const m = new THREE.ShaderMaterial({
      uniforms: this.glassU,
      vertexShader:
        'varying vec3 w, n, o; void main(){ o = position; vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 w, n, o; uniform sampler2D tIn, tWas, uNoise; uniform mat4 uWas; uniform vec2 uRes; uniform float uOn, uDark, uFr, uTime; uniform vec3 uA, uB, uC, uSunDir, uSunCol, uFogCol;
        void main(){ vec3 v = normalize(cameraPosition - w), N = normalize(n); float f = pow(max(1. - max(dot(v, N), 0.), 0.), 4.); vec3 c;
          /* what can be seen of it from far off */
          vec3 rd = -v; float b = dot(o, rd) , t = -2. * b; vec3 hit = o + rd * max(t, 0.); float gy = o.y / max(1e-3, -rd.y); vec3 g = o + rd * gy; c = (rd.y < 0. && length(g.xz) < ${GLASS_R.toFixed(1)}) ? uB * (.8 + .5 * texture2D(uNoise, g.xz * .2).r) : mix(uC, uA, smoothstep(0., .55, hit.y / ${GLASS_R.toFixed(1)}));
          if (uOn > 1.5) { vec4 q = uWas * vec4(w, 1.); c = texture2D(tWas, q.xy / q.w).rgb; }
          else if (uOn > .5) c = texture2D(tIn, gl_FragCoord.xy / uRes).rgb;
          c = mix(c, vec3(.006, .006, .012) + vec3(1., .75, .4) * .02 * texture2D(uNoise, o.xy * .2 + uTime * .01).r, uDark);
          vec3 r = reflect(-v, N); float sd = max(dot(r, uSunDir), 0.), sp = pow(max(sd, 0.), 1400.) * 14. + pow(max(sd, 0.), 260.) * 1.2 + pow(max(sd, 0.), 40.) * .35; vec3 sk = uFogCol * smoothstep(-.1, .8, r.y); float band = smoothstep(.02, .0, abs(fract(atan(o.z, o.x) * 1.2732395) - .5) - .16) * smoothstep(.55, .9, N.y) * .0;
          c = c * (1. - f * .5) + (sk * (.04 + f * .75) + uSunCol * sp * .16 + band) * uFr; gl_FragColor = vec4(c, 1.); }`,
    });
    const g = new THREE.SphereGeometry(GLASS_R, 72, 28, 0, Math.PI * 2, 0, Math.PI / 2);
    this.glass = new THREE.Mesh(g, m);
    this.glass.position.set(d.x, y, d.z);
    this.scene.add(this.glass);
    const bk = new Kit();
    bk.mat(MAT.brass).at(0, GLASS_R, 0, (q) =>
      q.turn(
        [
          [0, -0.06],
          [0.42, -0.05],
          [0.34, 0.06],
          [0.12, 0.14],
          [0.09, 0.3],
          [0.17, 0.42],
          [0, 0.58],
        ],
        28,
        0.02,
      ),
    );
    const top = this.add(bk.geo());
    top.position.copy(this.glass.position);
  }
  /** Keep what was last seen through the glass, and how it was being looked at: the world in there goes on being there when
      it is only a spot under a glass under a glass. `seen` takes this world's metres to that picture. */
  remember(from: THREE.Texture, seen: THREE.Matrix4) {
    const g = this.glass;
    if (!g) return;
    const lo = new THREE.Vector2(9, 9),
      hi = new THREE.Vector2(-9, -9),
      p = new THREE.Vector3(),
      q = new THREE.Vector4();
    for (const [y, r] of [
      [0, 1],
      [0.5, 0.87],
      [0.87, 0.5],
      [1, 0],
    ])
      for (let i = 0; i < 24; i++) {
        p.set(Math.sin((i / 12) * Math.PI) * r, y, Math.cos((i / 12) * Math.PI) * r)
          .multiplyScalar(GLASS_R * 1.03)
          .add(g.position);
        q.set(p.x, p.y, p.z, 1).applyMatrix4(seen);
        if (q.w < GLASS_R * 0.2) return; /* that was from inside it, or from behind */
        const at = new THREE.Vector2((q.x / q.w) * 0.5 + 0.5, (q.y / q.w) * 0.5 + 0.5);
        lo.min(at);
        hi.max(at);
      }
    if (lo.x < 0 || lo.y < 0 || hi.x > 1 || hi.y > 1) return; /* half of it is less than what we had */
    const a = hi.x - lo.x,
      b = hi.y - lo.y;
    this.forget();
    this.memo = this.engine.piece(from, new THREE.Vector4(lo.x, lo.y, hi.x, hi.y));
    this.glassU.tWas.value = this.memo.texture;
    this.glassU.uWas.value
      .set(0.5 / a, 0, 0, (0.5 - lo.x) / a, 0, 0.5 / b, 0, (0.5 - lo.y) / b, 0, 0, 1, 0, 0, 0, 0, 1)
      .multiply(seen);
  }
  forget() {
    this.memo?.dispose();
    this.memo = null;
    if (this.glassU) this.glassU.tWas.value = null;
  }
  /** show what is remembered, or failing that a colour or two */
  recall() {
    this.glassU.uOn.value = this.memo ? 2 : 0;
    this.glassU.tIn.value = null; /* it may still be holding what we are about to draw on */
  }
  /** from this world's metres to those of the world under its glass, and back */
  inward(out = new THREE.Matrix4()) {
    return out
      .copy(this.domeAt)
      .multiply(new THREE.Matrix4().makeScale(GLASS_K, GLASS_K, GLASS_K))
      .invert();
  }
  outward(out = new THREE.Matrix4()) {
    return out.copy(this.domeAt).multiply(new THREE.Matrix4().makeScale(GLASS_K, GLASS_K, GLASS_K));
  }

  /* ------------------------------------------------------------------------ time */

  /** write this world's weather and light into the shared uniforms */
  apply() {
    const D = this.def,
      c = new THREE.Color();
    U.uTime.value = this.t;
    U.uSunDir.value.set(...D.sun).normalize();
    if (this.turn || this.scene.environmentRotation.y) {
      U.uSunDir.value.applyAxisAngle(UP, this.turn);
      this.scene.environmentRotation.y = this.turn;
    }
    c.setHex(D.sunCol).multiplyScalar(D.sunI * 0.32);
    U.uSunCol.value.set(c.r, c.g, c.b);
    c.setHex(D.fogCol);
    U.uFogCol.value.set(c.r, c.g, c.b);
    c.setHex(D.fogSun);
    U.uFogSun.value.set(c.r, c.g, c.b);
    U.uFog.value.set(...D.fog);
    U.uCloud.value.set(...D.cloud);
    U.uWeather.value.set(...D.weather);
    U.uWind.value.set(D.wind[0], D.wind[1], D.wind[2], 0);
    {
      const s = this.slots[this.active],
        O = U.uOpen.value;
      if (s && (O.x !== s.x || O.y !== s.z)) O.set(s.x, s.z, 0, 0);
      const k = s ? 0.04 : -0.04;
      this.kept = clamp(this.kept + k, 0, 1);
      if (s) this.keptBy = [s.w / 2 + 1.4, s.h / 2 + 1.7];
      O.z = this.keptBy[0] * this.kept;
      O.w = this.keptBy[1] * this.kept;
    }
    for (let i = 0; i < LIVES; i++) U.uLife.value[i].copy(this.life[i]);
    U.uLifeOn.value.set(this.on);
    U.uLifeAll.value = this.lifeAll;
    /* the nearest lanterns win */
    const near =
      this.lamps.length > LAMPS
        ? [...this.lamps].sort(
            (a, b) =>
              (a.x - this.focus.x) ** 2 + (a.z - this.focus.z) ** 2 - (b.x - this.focus.x) ** 2 - (b.z - this.focus.z) ** 2,
          )
        : this.lamps;
    for (let i = 0; i < LAMPS; i++) {
      const L = near[i];
      if (L) U.uLamp.value[i].copy(L);
      else U.uLamp.value[i].w = 0;
    }
  }
  /** run the factories (fixed step), whether or not anybody is watching */
  simulate(dt: number, active: number, loud: (slot: number, view: PlotView) => void) {
    this.active = active;
    this.slots.forEach((s, i) => {
      if (!s.view || s.up < 0.02) return;
      s.view.step(dt, i === active || this.dist < 170 ? this.fx : null);
      loud(i, s.view);
      for (const e of s.view.sim.events)
        if (e.k === 'drop' && !e.extra && s.page && s.plot?.ents.includes(e.ent as any))
          s.rings.push({ x: (e.ent as any).x, z: (e.ent as any).z, t: e.land });
      s.view.sim.events.length = 0;
    });
    this.clock += dt;
  }

  /** the whole sky, swung round by so much */
  turn = 0;
  /** time passes, whether or not anybody is looking */
  advance(dt: number) {
    this.t += dt;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i],
        L = this.life[w.i];
      L.z += w.speed * dt * (1 + L.z * 0.012);
      this.on[w.i] = smooth(w.max, w.max * 0.82, L.z);
      if (L.z >= w.max) {
        L.z = w.max;
        this.on[w.i] = 0;
        this.waves.splice(i, 1);
      }
    }
    this.slots.forEach((s, i) => {
      if (s.up === s.goal) return;
      const was = s.up,
        d = (Math.sign(s.goal - s.up) * dt) / RISE;
      s.up = Math.abs(s.goal - s.up) <= Math.abs(d) ? s.goal : s.up + d;
      this.lift(i);
      if (!s.view) return;
      this.stir(s, dt);
      if (was < LAND && s.up >= LAND) {
        this.settle(s);
        this.landed?.(i);
      }
    });
  }
  /** a page has dropped into place */
  landed: ((i: number) => void) | null = null;
  /** throw something up: so many a second, for so long */
  private some(n: number, dt: number) {
    return Math.floor(n * dt + Math.random());
  }
  private dust(x: number, z: number, vx: number, vy: number, vz: number, size: number, a: number) {
    const { as } = this.def.under,
      c = this.stuff.dust,
      mist = as === 'water';
    if (as === 'light') return;
    this.fx.add(
      mist ? FX.dust : FX.smoke,
      x,
      0.12,
      z,
      vx,
      vy,
      vz,
      mist ? size * 1.5 : size,
      (mist ? 0.8 : 1.1) + Math.random() * 0.7,
      c.r,
      c.g,
      c.b,
      as === 'earth' ? a : a * 0.55,
      { grow: 2, drag: 1.6 },
    );
  }
  private bit(x: number, z: number, vx: number, vy: number, vz: number) {
    const { as } = this.def.under,
      c = this.stuff.bits,
      q = 0.55 + Math.random() * 0.7;
    if (as === 'light')
      this.fx.add(
        FX.glint,
        x,
        0.05,
        z,
        vx * 0.3,
        vy * 0.35,
        vz * 0.3,
        0.1 + Math.random() * 0.16,
        1 + Math.random(),
        c.r * 2,
        c.g * 2,
        c.b * 2,
        0.9,
        {
          drag: 0.8,
        },
      );
    else
      this.fx.add(
        FX.petal,
        x,
        0.05,
        z,
        vx,
        vy,
        vz,
        (as === 'earth' ? 0.045 : 0.035) + Math.random() ** 3 * 0.1,
        0.5 + (vy / 9.8) * 1.6,
        c.r * q,
        c.g * q,
        c.b * q,
        1,
        { gravity: 9.8, drag: 0.3 },
      );
  }
  private stuff!: { dust: THREE.Color; bits: THREE.Color };
  /** the ground gives way where a page comes up through it, or goes down */
  private stir(s: Slot, dt: number) {
    this.stuff ||= { dust: new THREE.Color(this.def.under.dust), bits: new THREE.Color(this.def.under.bits) };
    const { y, tip } = rising(s.up),
      { a, b, right, down } = this.slab(s),
      top = PAGE_Y + y,
      rnd = (k = 1) => (Math.random() * 2 - 1) * k,
      len = Math.hypot(right, down),
      dx = right / len,
      dz = down / len;
    if (top + (right * a + down * b) * tip < 0) {
      /* still under it: only a trembling */
      for (let k = this.some(110 * s.up, dt); k--;)
        this.bit(s.x + rnd(a), s.z + rnd(b), rnd(0.4), 0.8 + Math.random() * 1.1, rnd(0.4));
      for (let k = this.some(24 * s.up, dt); k--;) this.dust(s.x + rnd(a), s.z + rnd(b), rnd(0.3), 0.3, rnd(0.3), 0.5, 0.22);
      return;
    }
    if (tip < 0.02) return;
    /* the line across the page where it leaves the ground: what lay on it runs off that way */
    const line = (): [number, number] | null => {
      if (Math.random() * (a + b) < a) {
        const u = rnd(a),
          v = (top / tip - right * u) / down;
        return Math.abs(v) < b ? [u, v] : null;
      }
      const v = rnd(b),
        u = (top / tip - down * v) / right;
      return Math.abs(u) < a ? [u, v] : null;
    };
    /* it is flung up by the page, so it starts out as fast as that is */
    const ahead = rising(Math.min(LAND, s.up + 0.01)),
      going = (s.goal > s.up ? 1 : -0.3) / (0.01 * RISE);
    for (let k = this.some(620, dt); k--;) {
      const p = line(),
        q = 0.4 + Math.random() * 2.4;
      if (!p) continue;
      const v = Math.max(0, (ahead.y - y - (right * p[0] + down * p[1]) * (ahead.tip - tip)) * going),
        X = s.x + p[0],
        Z = s.z + p[1];
      this.bit(X, Z, dx * q + rnd(0.9), v + 0.4 + Math.random() ** 2 * 2.6, dz * q + rnd(0.9));
      if (k % 3 === 0)
        this.dust(
          X,
          Z,
          dx * q * 0.6 + rnd(0.4),
          v + 0.4 + Math.random() * 0.9,
          dz * q * 0.6 + rnd(0.4),
          0.5 + Math.random() * 0.6,
          0.42,
        );
    }
    /* and round what is already out */
    for (let k = this.some(90, dt); k--;) {
      const [u, v, nx, nz] = this.edge(a, b);
      if (top - (right * u + down * v) * tip > 0)
        this.dust(s.x + u, s.z + v, nx * (0.4 + Math.random()), 0.35, nz * (0.4 + Math.random()), 0.4, 0.26);
    }
  }
  /** somewhere along the edge of a page, and which way is out */
  private edge(a: number, b: number): [number, number, number, number] {
    const q = Math.random() * 2 - 1,
      o = Math.random() < 0.5 ? -1 : 1;
    return Math.random() * (a + b) < b ? [o * (a + 0.25), q * b, o, 0] : [q * a, o * (b + 0.25), 0, o];
  }
  /** it drops into place, and what is under it has to go somewhere */
  private settle(s: Slot) {
    const { a, b } = this.slab(s);
    for (let k = 0; k < 110; k++) {
      const [u, v, x, z] = this.edge(a, b),
        q = 1.2 + Math.random() * 2.4,
        w = (Math.random() - 0.5) * 0.9;
      this.dust(s.x + u, s.z + v, x * q + z * w, 0.25 + Math.random() * 0.5, z * q + x * w, 0.35 + Math.random() * 0.4, 0.4);
      if (k % 2) this.bit(s.x + u, s.z + v, x * q * 0.8 + z * w, 1.2 + Math.random() * 1.8, z * q * 0.8 + x * w);
    }
  }
  private drawn = 0;
  private active = -1;
  private kept = 0;
  private keptBy = [0, 0];
  /** half the width of what the sun's shadows are being drawn for */
  private shade = 0;

  /** Prepare to be drawn. `ppu`: how many pixels one of our metres covers near the focus. */
  update(
    cam: THREE.PerspectiveCamera,
    focus: THREE.Vector3,
    dist: number,
    height: number,
    draw: (i: number, s: Slot, ppu: number) => void,
  ) {
    const dt = clamp(this.t - this.drawn, 0, 0.25);
    this.drawn = this.t;
    this.focus.copy(focus);
    this.eye.copy(cam.position);
    this.dist = dist;
    this.apply();
    /* the sun follows whatever is being looked at; steps of one texel, so edges don't crawl */
    const half = clamp(dist * 0.62, 1.6, DOME),
      sh = this.sun.shadow,
      k = sh.camera;
    if (Math.abs(this.shade - half) / half > 0.12) {
      this.shade = half;
      k.left = k.bottom = -half;
      k.right = k.top = half;
      k.near = 20;
      k.far = 420;
      k.updateProjectionMatrix();
      sh.normalBias = Math.min(0.02, half * 0.0024) + half * 0.0011;
      /* a shadow starts within two texels of what throws it, however small that is */
      sh.bias = (-3.3 * half) / this.q.shadow / (k.far - k.near);
    }
    const tx = (k.right * 2) / this.q.shadow,
      dir = U.uSunDir.value,
      r = new THREE.Vector3(0, 1, 0).cross(dir).normalize(),
      up = dir.clone().cross(r),
      a = Math.round(focus.dot(r) / tx) * tx,
      b = Math.round(focus.dot(up) / tx) * tx,
      c = focus.dot(dir),
      f = r.multiplyScalar(a).add(up.multiplyScalar(b)).addScaledVector(dir, c);
    this.sun.target.position.copy(f);
    this.sun.position.copy(f).addScaledVector(dir, 200);
    const px = height / (2 * Math.tan((cam.fov * Math.PI) / 360));
    if (this.grass) this.grass.at(focus.x, focus.z + Math.min(8, dist * 0.05), smooth(190, 95, dist), 1 / px);
    for (const m of this.motes) {
      const u = (m.material as THREE.ShaderMaterial).uniforms;
      u.uAt.value.copy(focus);
      u.uPx.value = px;
      m.visible = dist < 130;
    }
    this.shop.batch.begin();
    for (const f2 of this.ticks) f2(this.t, dt);
    this.slots.forEach((s, i) => {
      if (!s.view || s.up < 0.02) return;
      const d = Math.max(
        4,
        cam.position.distanceTo(
          new THREE.Vector3(clamp(focus.x, s.x - s.w / 2, s.x + s.w / 2), 0, clamp(focus.z, s.z - s.h / 2, s.z + s.h / 2)),
        ),
      );
      s.view.dtDraw = dt;
      draw(i, s, px / d);
      if (s.page) {
        const R = s.page.u.uRing.value as THREE.Vector4[],
          t = s.view.sim.t;
        while (s.rings.length && s.rings[0].t < t - 1.8) s.rings.shift();
        const on = s.rings.filter((r) => r.t <= t).slice(-4);
        for (let k = 0; k < 4; k++) {
          const r = on[k];
          if (!r) {
            R[k].z = -1;
            continue;
          }
          const a = t - r.t;
          R[k].set(r.x, r.z, 1.7 + a * 3.4, 0.34 * (1 - a / 1.8) ** 2);
        }
      }
    });
    this.shop.batch.end();
    this.fx.step(dt, cam);
  }
  /** everything it will ever be drawn with, made while nobody is waiting for it */
  prepare(c: THREE.Camera) {
    this.shop.prime();
    this.engine.prepare(this.scene, c);
  }
  dispose() {
    this.slots.forEach((_, i) => this.close(i));
    this.scene.traverse((o: any) => {
      if (o.geometry) o.geometry.dispose();
      if (o.isInstancedMesh) o.dispose();
      else if (o.material && o.material !== sharedSurf()) o.material.dispose?.();
    });
    this.light?.dispose();
    this.map.tex.dispose();
    this.forget();
    this.sun.dispose(); /* and its shadow map, which is as big as everything else here together */
  }
}
export const childOf = (id: string) => WORLD_DEFS[id].dome?.world || null;
export const parentOf = (id: string) => ORDER[(ORDER.indexOf(id) + 1) % ORDER.length];
