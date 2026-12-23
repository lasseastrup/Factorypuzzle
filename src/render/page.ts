/* A plot is a page of the manual, lying in the landscape. What is printed on it is drawn once into a
   mask — red channel ink, green channel gold — and each world decides what paper, ink and gold are. */

import * as THREE from 'three';
import type { Plot } from '../model/types.ts';
import { ITEMS, type ItemId } from '../sim/defs.ts';
import { Kit, P } from './kit.ts';
import { dress } from './shade.ts';

export interface PageStyle {
  paper: number;
  paper2: number;
  ink: number;
  gold: number;
  rough: number;
  metal: number;
  inkGlow: number;
  goldGlow: number;
  edge: number;
  side: number;
  plank?: boolean;
  mirror?: number;
}
export const STYLES: Record<string, PageStyle> = {
  meadow: {
    paper: 0xeee2c8,
    paper2: 0xdecca6,
    ink: 0x4c3322,
    gold: 0xc78a2e,
    rough: 0.62,
    metal: 0,
    inkGlow: 0,
    goldGlow: 0,
    edge: 0xb9822f,
    side: 0x8f7a5c,
  },
  highlands: {
    paper: 0x4d6470,
    paper2: 0x3c505b,
    ink: 0xe2e6dc,
    gold: 0xd98a5a,
    rough: 0.5,
    metal: 0,
    inkGlow: 0.03,
    goldGlow: 0,
    edge: 0xb06a42,
    side: 0x2c363b,
  },
  sea: {
    paper: 0xe4e8e2,
    paper2: 0xc3cfcd,
    ink: 0x1c3f63,
    gold: 0xcf9740,
    rough: 0.5,
    metal: 0,
    inkGlow: 0,
    goldGlow: 0,
    edge: 0xd9a044,
    side: 0x8a7a66,
    plank: true,
  },
  snow: {
    paper: 0x25506f,
    paper2: 0x1a3d5a,
    ink: 0xd4eeff,
    gold: 0xffcf7a,
    rough: 0.42,
    metal: 0,
    inkGlow: 0.62,
    goldGlow: 0.5,
    edge: 0x9fb4c8,
    side: 0x1a2c48,
  },
  void: {
    paper: 0x07070c,
    paper2: 0x0a0a14,
    ink: 0xffcf80,
    gold: 0xffcf80,
    rough: 0.12,
    metal: 0.2,
    inkGlow: 0.42,
    goldGlow: 1.9,
    edge: 0xf2bd55,
    side: 0x0b0a12,
  },
  box: {
    paper: 0xe6d6b4,
    paper2: 0xcfb98d,
    ink: 0x5a3b22,
    gold: 0xc78a2e,
    rough: 0.55,
    metal: 0,
    inkGlow: 0,
    goldGlow: 0,
    edge: 0xd9a044,
    side: 0x7a4726,
  },
};
export const MARGIN = { x: 1.5, top: 2.0, foot: 1.7 };
export const LAW = 'No box may contain itself.';

export interface PagePrint {
  title?: string;
  folio?: string;
  movement?: string;
  law?: string;
  margins?: boolean;
  golden?: boolean;
  slot?: boolean;
  bare?: boolean;
}

/** Which side of its ring something is written on: below, unless that is off the page, or over somebody else's ring, or over
    something that has been written already, and above is better. `half` is half the angle it takes up; the points it would
    cover are added to `said`. */
export function sideOf(p: Plot, cx: number, cy: number, r: number, size: number, half: number, said: [number, number][]): 1 | -1 {
  const mid = r + size * 0.3,
    along = (d: number) =>
      Array.from({ length: 11 }, (_, i): [number, number] => {
        const a = (d * Math.PI) / 2 + (i / 5 - 1) * half;
        return [cx + Math.cos(a) * mid, cy + Math.sin(a) * mid];
      });
  const rings = [
    ...p.ents.filter((e) => e.type === 'bell').map((e) => [e.x, e.z, 2]),
    ...p.nodes.map((n) => [n.x, n.z, 1.95]),
  ].filter(([x, y]) => x !== cx || y !== cy);
  const bad = (d: number) =>
    along(d).filter(
      ([x, y]) =>
        x < 0.25 ||
        y < 0.25 ||
        x > p.w - 0.25 ||
        y > p.h - 0.25 ||
        rings.some(([a, b, q]) => Math.hypot(a - x, b - y) < q + size * 0.45) ||
        said.some(([a, b]) => Math.hypot(a - x, b - y) < size * 1.05),
    ).length;
  const first = cy + r + size > p.h - 0.1 && cy - r - size > 0.1 ? -1 : 1,
    d = bad(-first) < bad(first) ? -first : first;
  said.push(...along(d));
  return d as 1 | -1;
}

const css = (r: number, g: number, a = 1) => `rgba(${r * 255},${g * 255},0,${a})`;
const INK = (a = 1) => css(1, 0, a),
  GOLD = (a = 1) => css(0, 1, a);

export function printPage(p: Plot, o: PagePrint, maxPx = 2560): THREE.CanvasTexture {
  const mx = o.margins === false ? 0 : MARGIN.x,
    mt = o.margins === false ? 0 : MARGIN.top,
    mf = o.margins === false ? 0 : MARGIN.foot;
  const W = p.w + mx * 2,
    H = p.h + mt + mf,
    k = Math.min(84, maxPx / W, maxPx / H);
  const c = document.createElement('canvas');
  c.width = Math.round(W * k);
  c.height = Math.round(H * k);
  const g = c.getContext('2d')!,
    canSpace: boolean =
      'letterSpacing' in (g as object); /* asked before anybody sets it: setting it would be enough to make it so */
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'lighter';
  g.setTransform(k, 0, 0, k, mx * k, mt * k);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const line = (x0: number, y0: number, x1: number, y1: number, w: number, s: string) => {
    g.strokeStyle = s;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  };
  const ring = (x: number, y: number, r: number, w: number, s: string, a0 = 0, a1 = Math.PI * 2) => {
    g.strokeStyle = s;
    g.lineWidth = w;
    g.beginPath();
    g.arc(x, y, r, a0, a1);
    g.stroke();
  };
  const rect = (x: number, y: number, w: number, h: number, lw: number, s: string) => {
    g.strokeStyle = s;
    g.lineWidth = lw;
    g.strokeRect(x, y, w, h);
  };
  const text = (
    t: string,
    x: number,
    y: number,
    size: number,
    s: string,
    font = "'EB Garamond'",
    align: CanvasTextAlign = 'left',
    style = '',
    space = 0,
  ) => {
    g.fillStyle = s;
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    g.save();
    g.translate(x, y);
    g.scale(1 / 40, 1 / 40);
    g.font = `${style} ${size * 40}px ${font}, serif`;
    if (canSpace) (g as any).letterSpacing = `${space * 40}px`;
    if (canSpace || !space) {
      g.fillText(t, 0, 0);
    } else {
      /* Safari cannot space letters on a canvas: one at a time, then */
      const w = [...t].map((q) => g.measureText(q).width + space * 40),
        all = w.reduce((a, b) => a + b, 0);
      let at = align === 'center' ? -all / 2 : align === 'right' ? -all : 0;
      g.textAlign = 'left';
      [...t].forEach((q, i) => {
        g.fillText(q, at, 0);
        at += w[i];
      });
    }
    g.restore();
  };

  /** writing that follows a circle */
  const said: [number, number][] = [];
  const around = (
    t: string,
    cx: number,
    cy: number,
    r: number,
    size: number,
    s: string,
    font = "'EB Garamond'",
    style = '',
    space = 0,
  ) => {
    const mid = r + size * 0.3;
    g.font = `${style} ${size * 40}px ${font}, serif`;
    const w = [...t].map((q) => g.measureText(q).width / 40 + space),
      all = w.reduce((a, b) => a + b, 0) - space,
      d = sideOf(p, cx, cy, r, size, all / 2 / mid, said),
      base = r + size * (d < 0 ? 0.12 : 0.68);
    let a = d * (Math.PI / 2 + all / 2 / mid);
    [...t].forEach((q, i) => {
      const m = a - (d * (w[i] - space)) / 2 / mid;
      g.save();
      g.translate(cx + Math.cos(m) * base, cy + Math.sin(m) * base);
      g.rotate(m - (d * Math.PI) / 2);
      g.scale(1 / 40, 1 / 40);
      g.fillStyle = s;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.font = `${style} ${size * 40}px ${font}, serif`;
      g.fillText(q, 0, 0);
      g.restore();
      a -= (d * w[i]) / mid;
    });
  };
  const amount = (n: number) => (Math.abs(n - Math.round(n)) < 1e-6 ? String(Math.round(n)) : n.toFixed(4) + '\u2026');

  /* a quiet lattice, one mark to the metre */
  for (let x = 1; x < p.w; x++)
    for (let y = 1; y < p.h; y++) {
      const five = x % 5 === 0 && y % 5 === 0,
        a = five ? 0.34 : 0.15,
        d = five ? 0.09 : 0.03;
      line(x - d, y, x + d, y, 0.018, INK(a));
      if (five) line(x, y - d, x, y + d, 0.018, INK(a));
    }
  rect(0, 0, p.w, p.h, 0.035, INK(0.75));
  rect(0.14, 0.14, p.w - 0.28, p.h - 0.28, 0.014, INK(0.45));
  for (let x = 0; x <= p.w; x += 0.5) {
    const l = x % 5 === 0 ? 0.24 : x % 1 === 0 ? 0.14 : 0.08;
    line(x, 0, x, l, 0.014, INK(0.5));
    line(x, p.h, x, p.h - l, 0.014, INK(0.5));
  }
  for (let y = 0; y <= p.h; y += 0.5) {
    const l = y % 5 === 0 ? 0.24 : y % 1 === 0 ? 0.14 : 0.08;
    line(0, y, l, y, 0.014, INK(0.5));
    line(p.w, y, p.w - l, y, 0.014, INK(0.5));
  }

  /* golden plots: the rectangle that contains itself, and the spiral that proves it */
  if (o.golden) {
    let x = 0,
      y = 0,
      w = p.w,
      h = p.h,
      d = 0;
    g.strokeStyle = GOLD(0.95);
    g.lineWidth = 0.05;
    /* squares are taken from the top-left; the box stands in what is left */
    for (let i = 0; i < 11; i++) {
      const s = Math.min(w, h),
        lw = 0.055 * Math.pow(0.86, i);
      if (d === 0) {
        line(x + s, y, x + s, y + h, lw, GOLD(0.55));
        arc(x + s, y + s, s, Math.PI, 1.5 * Math.PI, lw * 1.7);
        x += s;
        w -= s;
      } else if (d === 1) {
        line(x, y + s, x + w, y + s, lw, GOLD(0.55));
        arc(x, y + s, s, 1.5 * Math.PI, 2 * Math.PI, lw * 1.7);
        y += s;
        h -= s;
      } else if (d === 2) {
        line(x + w - s, y, x + w - s, y + h, lw, GOLD(0.55));
        arc(x + w - s, y, s, 0, 0.5 * Math.PI, lw * 1.7);
        w -= s;
      } else {
        line(x, y + h - s, x + w, y + h - s, lw, GOLD(0.55));
        arc(x + w, y + h - s, s, 0.5 * Math.PI, Math.PI, lw * 1.7);
        h -= s;
      }
      d = (d + 1) % 4;
    }
    function arc(cx: number, cy: number, r: number, a: number, b: number, lw: number) {
      ring(cx, cy, r, lw, GOLD(0.95), a, b);
    }
    if (p.slot && o.slot) {
      const s = p.slot,
        w2 = s.rot % 2 ? 8 : 13,
        h2 = s.rot % 2 ? 13 : 8;
      g.setLineDash([0.32, 0.22]);
      rect(s.x - w2 / 2 + 0.1, s.z - h2 / 2 + 0.1, w2 - 0.2, h2 - 0.2, 0.07, GOLD(1));
      g.setLineDash([]);
    }
  }

  /* around each bell, what it is waiting for */
  for (const e of p.ents)
    if (e.type === 'bell') {
      const n = Math.round((e.rate || 30) / 5),
        cx = e.x,
        cy = e.z;
      ring(cx, cy, 1.78, 0.02, INK(0.6));
      ring(cx, cy, 1.9, 0.045, INK(0.7));
      if (n <= 40)
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 - Math.PI / 2;
          line(
            cx + Math.cos(a) * 1.78,
            cy + Math.sin(a) * 1.78,
            cx + Math.cos(a) * 1.95,
            cy + Math.sin(a) * 1.95,
            0.05,
            INK(0.85),
          );
        }
      if (e.item)
        around(
          `${amount(e.rate || 30)} ${ITEMS[e.item as ItemId].plural}`,
          cx,
          cy,
          2.06,
          0.4,
          INK(0.9),
          "'EB Garamond'",
          'italic',
          0.012,
        );
    }
  /* seams are surveyed: contour lines */
  for (const o2 of p.nodes) {
    for (let i = 0; i < 3; i++) {
      const r = 1.35 + i * 0.26,
        seed = o2.x * 1.3 + o2.z * 2.1;
      g.strokeStyle = INK(0.5 - i * 0.13);
      g.lineWidth = 0.026;
      g.beginPath();
      for (let a = 0; a <= 48; a++) {
        const t = (a / 48) * Math.PI * 2,
          q = r + 0.09 * Math.sin(t * 3 + seed) + 0.07 * Math.sin(t * 5 + seed * 2);
        const X = o2.x + Math.cos(t) * q,
          Y = o2.z + Math.sin(t) * q;
        a ? g.lineTo(X, Y) : g.moveTo(X, Y);
      }
      g.stroke();
    }
    around(`${amount(o2.rate)} ${ITEMS[o2.item].plural}`, o2.x, o2.z, 2.0, 0.38, INK(0.88), "'EB Garamond'", 'italic', 0.012);
  }
  /* margins */
  if (o.margins !== false) {
    rect(-mx + 0.34, -mt + 0.34, W - 0.68, H - 0.68, 0.045, INK(0.7));
    rect(-mx + 0.46, -mt + 0.46, W - 0.92, H - 0.92, 0.014, INK(0.55));
    for (const [x, y] of [
      [-mx + 0.4, -mt + 0.4],
      [p.w + mx - 0.4, -mt + 0.4],
      [-mx + 0.4, p.h + mf - 0.4],
      [p.w + mx - 0.4, p.h + mf - 0.4],
    ]) {
      ring(x, y, 0.2, 0.03, GOLD(0.95));
      ring(x, y, 0.09, 0.05, GOLD(0.95));
    }
    if (o.title) text(o.title, 0.02, -0.52, 0.92, INK(0.95), "'EB Garamond'", 'left', '500');
    if (o.folio) text(o.folio, p.w - 0.02, -0.52, 0.92, INK(0.95), "'EB Garamond'", 'right', '500');
    if (o.movement) {
      /* in the middle, if the title leaves room for it there; between the title and the number, if it leaves any */
      g.font = `500 ${0.92 * 40}px 'EB Garamond', serif`;
      const a = o.title ? g.measureText(o.title).width / 40 + 0.5 : 0,
        b = p.w - (o.folio ? g.measureText(o.folio).width / 40 + 0.5 : 0);
      g.font = `500 ${0.27 * 40}px Jost, serif`;
      const m = o.movement.toUpperCase(),
        w = g.measureText(m).width / 40 + m.length * 0.14,
        x = Math.max(a + w / 2, Math.min(b - w / 2, p.w / 2));
      if (b - a >= w) text(m, x, -0.6, 0.27, INK(0.75), 'Jost', 'center', '500', 0.14);
    }
    if (o.law) {
      text(o.law, p.w / 2, p.h + 0.98, 0.5, INK(0.92), "'EB Garamond'", 'center', 'italic');
      const tw = 3.4;
      line(p.w / 2 - tw - 2.2, p.h + 0.82, p.w / 2 - tw, p.h + 0.82, 0.02, INK(0.6));
      line(p.w / 2 + tw, p.h + 0.82, p.w / 2 + tw + 2.2, p.h + 0.82, 0.02, INK(0.6));
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

export function pageMaterial(
  st: PageStyle,
  mask: THREE.Texture | null,
  W: number,
  H: number,
  x0: number,
  z0: number,
  opt: { batch?: boolean } = {},
) {
  const col = (c: number) => ({ value: new THREE.Color(c) });
  const uniforms = {
    uMask: { value: mask },
    uRect: { value: new THREE.Vector4(x0, z0, 1 / W, 1 / H) },
    uP1: col(st.paper),
    uP2: col(st.paper2),
    uInk: col(st.ink),
    uGold: col(st.gold),
    uPg: { value: new THREE.Vector4(st.rough, st.metal, st.inkGlow, st.goldGlow) },
    uPlank: { value: st.plank ? 1 : 0 },
    uWake: { value: 1 },
    uRing: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -1, 0)) },
    uOver: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  const m = dress(new THREE.MeshStandardMaterial({ color: 0xffffff }), {
    key: 'page',
    uniforms,
    batch: opt.batch,
    fragmentPars:
      'uniform sampler2D uMask; uniform vec4 uRect, uPg, uRing[4], uOver; uniform vec3 uP1, uP2, uInk, uGold; uniform float uPlank, uWake; float crumbs(vec2 p){ vec2 q = vec2(p.x * .8 - p.y * .6, p.x * .6 + p.y * .8), r = vec2(p.x * .28 + p.y * .96, p.y * .28 - p.x * .96); return texture2D(uNoise, q * .053).r * .75 + texture2D(uNoise, r * .29).r * .6 + texture2D(uNoise, q * .67).r * .3; }',
    color: `
      vec2 pq = vObj.xz, mu = (pq - uRect.xy) * uRect.zw; vec4 mk = texture2D(uMask, mu);
      vec4 pn = texture2D(uNoise, pq * .07), pf = texture2D(uNoise, pq * .53);
      vec3 paper = mix(uP1, uP2, .5 * (1. - smoothstep(.12, .62, pn.r * .75 + pf.r * .35))); paper *= .95 + .1 * pf.b;
      if (uPlank > .5) { float b = pq.y / .52, id = floor(b); vec4 w = texture2D(uNoise, vec2(pq.x * .09 + hash12(vec2(id, 3.)), pq.y * .8)); paper *= (.84 + .22 * hash12(vec2(id, 9.))) * (.8 + .4 * w.a); paper *= mix(.45, 1., smoothstep(0., .05, min(fract(b), 1. - fract(b)))); }
      vec2 eg = min(mu, 1. - mu) / uRect.zw; float worn = smoothstep(0., 1.1, min(eg.x, eg.y) + pn.r * .8 - .3); paper *= mix(.78, 1., worn);
      float ink = mk.r * (.78 + .3 * pf.r), au = mk.g;
      diffuseColor.rgb = mix(paper, uInk, clamp(ink, 0., 1.) * uWake); rg = uPg.x + (pf.b - .5) * .16; mt = uPg.y;
      diffuseColor.rgb = mix(diffuseColor.rgb, uGold, au * uWake); mt = mix(mt, 1., au); rg = mix(rg, .24, au);
      glowOut += uInk * ink * uPg.z * uWake + uGold * au * uPg.w * uWake;
      for (int i = 0; i < 4; i++) { vec4 R = uRing[i]; if (R.z >= 0.) { float d = distance(pq, R.xy), w = .16 + R.z * .05; glowOut += uGold * R.w * exp(-pow((d - R.z) / w, 2.)) * 1.2; } }
      rg = mix(rg, rg * .4, uWeather.x * smoothstep(.35, .75, pn.r)); diffuseColor.rgb *= 1. - .2 * uWeather.x;
      { float rim = 1. - smoothstep(-.1, .9, min(eg.x, eg.y) + (pn.r - .5) * 2.6 + (pf.r - .5) * .6); float sn = uWeather.y * smoothstep(.35, .7, rim); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .86, .95), sn * .75); rg = mix(rg, .85, sn); }
      /* on its way up, what it came through is still lying on it, or running off it, or shining */
      if (uOver.w < -.001) glowOut += uOver.rgb * (exp(-max(vWorld.y, 0.) * 12.) * 2.1 + .2 * smoothstep(1., 0., vWorld.y + (pn.r - .5) * .5)) * -uOver.w;
      if (uOver.w > .001) { float up = .43 + vWorld.y * .85 + (1. - uOver.w) * .7, a = crumbs(pq - vec2(.6, .9) * max(vWorld.y, 0.)), lie = smoothstep(0., .06, a - up);
        if (uOver.r > 0.) { /* earth, or snow: with a sunny side, and a shadow */ float b = crumbs(pq - vec2(.6, .9) * max(vWorld.y, 0.) + uSunDir.xz * .11); diffuseColor.rgb *= 1. - .55 * smoothstep(0., .06, b - up) * (1. - lie);
          diffuseColor.rgb = mix(diffuseColor.rgb, uOver.rgb * (.55 + .7 * pf.b) * (1. + clamp((a - b) * 5., -.6, .8)), lie); rg = mix(rg, .95, lie); mt *= 1. - lie; glowOut *= 1. - lie; }
        else { diffuseColor.rgb *= 1. - .56 * lie; rg = mix(rg, .12, lie); } }`,
  });
  (m as any).page = uniforms;
  return m;
}

/** the slab itself: chamfered, with a metal edge */
export class Page {
  group = new THREE.Group();
  top: THREE.Mesh;
  mask: THREE.CanvasTexture;
  u: any;
  private body: THREE.Mesh;
  constructor(p: Plot, st: PageStyle, o: PagePrint, maxPx = 2560) {
    const x0 = -MARGIN.x,
      z0 = -MARGIN.top,
      W = p.w + MARGIN.x * 2,
      H = p.h + MARGIN.top + MARGIN.foot;
    this.mask = printPage(p, o, maxPx);
    const mat = pageMaterial(st, this.mask, W, H, x0, z0);
    this.u = (mat as any).page;
    const g = new THREE.PlaneGeometry(W - 0.12, H - 0.12).rotateX(-Math.PI / 2).translate(x0 + W / 2, 0, z0 + H / 2);
    this.top = new THREE.Mesh(g, mat);
    this.top.receiveShadow = true;
    const k = new Kit();
    k.at(x0 + W / 2, -0.012, z0 + H / 2, (q) => {
      /* rim */
      q.mat({ c: st.edge, m: 1, r: 0.3, p: P.brass }).push().move(0, -0.1, 0);
      for (const s of [-1, 1]) {
        q.at(0, 0, s * (H / 2), (b) => b.box(W + 0.12, 0.13, 0.12, 0.03));
        q.at(s * (W / 2), 0, 0, (b) => b.box(0.12, 0.13, H - 0.12, 0.03));
      }
      q.pop();
      q.mat({ c: st.side, m: 0, r: 0.8, p: P.stone }).at(0, -1.6, 0, (b) => b.box(W + 0.5, 1.52, H + 0.5, 0.12));
    });
    this.body = new THREE.Mesh(k.geo(), sharedSurf());
    this.body.castShadow = this.body.receiveShadow = true;
    this.group.add(this.body, this.top);
  }
  /** what still lies on it, how much of it (0 to 1) */
  lying(c: number, as: 'earth' | 'snow' | 'water' | 'light', k: number) {
    const v = this.u.uOver.value as THREE.Vector4,
      q = new THREE.Color(c);
    v.set(q.r, q.g, q.b, as === 'light' ? -k : k);
  }
  dispose() {
    const c = this.mask.image as HTMLCanvasElement | null;
    this.mask.dispose();
    if (c) c.width = c.height = 0; /* a canvas nobody wants any more keeps its memory for as long as the browser likes */
    this.top.geometry.dispose();
    (this.top.material as THREE.Material).dispose();
    this.body.geometry.dispose();
  }
}
let surf: THREE.MeshStandardMaterial | null = null;
/** the one material nearly everything solid is made of, outside a Batch */
export function sharedSurf() {
  return (surf ||= dress(new THREE.MeshStandardMaterial({ vertexColors: true }), { surf: true }));
}
