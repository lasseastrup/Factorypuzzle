/* A small workshop. Everything in the game that looks machined is made here, out of nothing.

   The trick that carries it: every edge is chamfered, and the chamfer borrows the normals of the two
   faces it joins. One extra strip of triangles then shades like a rounded edge, and catches the light
   the way a real one does. The strip is also flagged, so the shader can wear the paint off it. */

import * as THREE from 'three';

export interface Surf {
  c: number;
  m: number;
  r: number;
  e?: number;
  p?: number;
}
/** patterns the shader knows (shade.ts) */
export const P = {
  enamel: 0,
  cast: 1,
  brushed: 2,
  brass: 3,
  wood: 4,
  leather: 5,
  glow: 6,
  stone: 7,
  brick: 8,
  plain: 9,
  glassy: 10,
  cloth: 11,
};

export const MAT = {
  iron: { c: 0x5a606a, m: 0.7, r: 0.55, p: P.cast },
  dark: { c: 0x3c4149, m: 0.6, r: 0.48, p: P.cast },
  steel: { c: 0xb4bcc4, m: 1, r: 0.3, p: P.brushed },
  chrome: { c: 0xdfe5ea, m: 1, r: 0.12, p: P.plain },
  blued: { c: 0x33518f, m: 1, r: 0.26, p: P.brushed },
  brass: { c: 0xd9a044, m: 1, r: 0.26, p: P.brass },
  gold: { c: 0xf2bd55, m: 1, r: 0.2, p: P.brass },
  bronze: { c: 0xa86a34, m: 1, r: 0.34, p: P.brass },
  copper: { c: 0xd97b50, m: 1, r: 0.27, p: P.brass },
  wood: { c: 0x7a4726, m: 0, r: 0.42, p: P.wood },
  oak: { c: 0xa9773f, m: 0, r: 0.55, p: P.wood },
  leather: { c: 0x3a2a22, m: 0, r: 0.72, p: P.leather },
  rubber: { c: 0x24262a, m: 0, r: 0.8, p: P.leather },
  ivory: { c: 0xf1e6cf, m: 0, r: 0.34, p: P.enamel },
  white: { c: 0xf6f3ec, m: 0, r: 0.3, p: P.enamel },
  stone: { c: 0x9c968a, m: 0, r: 0.85, p: P.stone },
  brick: { c: 0xa9573a, m: 0, r: 0.86, p: P.brick },
  soot: { c: 0x17151a, m: 0.1, r: 0.92, p: P.cast },
  glass: { c: 0xbfe6e2, m: 0, r: 0.05, p: P.glassy },
  cloth: { c: 0xb0493a, m: 0, r: 0.85, p: P.cloth },
} satisfies Record<string, Surf>;
export const enamel = (c: number, r = 0.27): Surf => ({ c, m: 0, r, p: P.enamel });
export const glow = (c: number, e = 3): Surf => ({ c, m: 0, r: 0.6, e, p: P.glow });

const V = THREE.Vector3;
type V = THREE.Vector3;
type P2 = [number, number];
const WEAR = 0.45;

export class Kit {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  srf: number[] = [];
  idx: number[] = [];
  private M = new THREE.Matrix4();
  private N = new THREE.Matrix3();
  private stack: THREE.Matrix4[] = [];
  private s: Surf = MAT.iron;
  private rgb = new THREE.Color();
  private a = new V();
  private b = new V();
  constructor() {
    this.mat(MAT.iron);
  }

  mat(s: Surf) {
    this.s = s;
    this.rgb.setHex(s.c);
    return this;
  }
  /** same surface, other colour */
  tint(c: number) {
    this.s = { ...this.s, c };
    this.rgb.setHex(c);
    return this;
  }

  push() {
    this.stack.push(this.M.clone());
    return this;
  }
  pop() {
    this.M.copy(this.stack.pop()!);
    this.N.getNormalMatrix(this.M);
    return this;
  }
  private mul(m: THREE.Matrix4) {
    this.M.multiply(m);
    this.N.getNormalMatrix(this.M);
    return this;
  }
  move(x: number, y: number, z: number) {
    return this.mul(new THREE.Matrix4().makeTranslation(x, y, z));
  }
  rx(a: number) {
    return this.mul(new THREE.Matrix4().makeRotationX(a));
  }
  ry(a: number) {
    return this.mul(new THREE.Matrix4().makeRotationY(a));
  }
  rz(a: number) {
    return this.mul(new THREE.Matrix4().makeRotationZ(a));
  }
  scale(x: number, y = x, z = x) {
    return this.mul(new THREE.Matrix4().makeScale(x, y, z));
  }
  /** do something here, and come back */
  at(x: number, y: number, z: number, f: (k: Kit) => void) {
    this.push().move(x, y, z);
    f(this);
    return this.pop();
  }
  /** do something n times around the upright axis */
  around(n: number, r: number, f: (k: Kit, i: number) => void, start = 0) {
    for (let i = 0; i < n; i++) {
      this.push()
        .ry(start + (i / n) * Math.PI * 2)
        .move(0, 0, r);
      f(this, i);
      this.pop();
    }
    return this;
  }

  private v(x: number, y: number, z: number, nx: number, ny: number, nz: number, worn: boolean) {
    this.a.set(x, y, z).applyMatrix4(this.M);
    this.b.set(nx, ny, nz).applyMatrix3(this.N).normalize();
    this.pos.push(this.a.x, this.a.y, this.a.z);
    this.nor.push(this.b.x, this.b.y, this.b.z);
    this.col.push(this.rgb.r, this.rgb.g, this.rgb.b);
    this.srf.push(this.s.m, this.s.r, this.s.e || 0, (this.s.p || 0) + (worn ? WEAR : 0));
    return this.pos.length / 3 - 1;
  }
  private quad(a: number, b: number, c: number, d: number) {
    this.idx.push(a, b, c, a, c, d);
  }

  /** draw in everything since point `from`, evenly from the ground up to a height of `h`, where it is `sx` as wide and `sz` as deep */
  taper(from: number, h: number, sx: number, sz: number) {
    const { pos, nor } = this,
      fx = (sx - 1) / h,
      fz = (sz - 1) / h;
    for (let i = from * 3; i < pos.length; i += 3) {
      const x = pos[i],
        z = pos[i + 2],
        kx = 1 + fx * pos[i + 1],
        kz = 1 + fz * pos[i + 1];
      this.b.set(nor[i] / kx, nor[i + 1] - (x * fx * nor[i]) / kx - (z * fz * nor[i + 2]) / kz, nor[i + 2] / kz).normalize();
      pos[i] = x * kx;
      pos[i + 2] = z * kz;
      [nor[i], nor[i + 1], nor[i + 2]] = [this.b.x, this.b.y, this.b.z];
    }
    return this;
  }
  /** chamfered box, centred, base at y=0 if `up` */
  box(w: number, h: number, d: number, r = 0.04, up = true) {
    const y0 = up ? h / 2 : 0,
      x = w / 2,
      y = h / 2,
      z = d / 2,
      b = Math.min(r, x * 0.98, y * 0.98, z * 0.98);
    const axes: [V, V, V, number, number, number][] = [
      [new V(1, 0, 0), new V(0, 0, -1), new V(0, 1, 0), x, z, y],
      [new V(-1, 0, 0), new V(0, 0, 1), new V(0, 1, 0), x, z, y],
      [new V(0, 1, 0), new V(1, 0, 0), new V(0, 0, -1), y, x, z],
      [new V(0, -1, 0), new V(1, 0, 0), new V(0, 0, 1), y, x, z],
      [new V(0, 0, 1), new V(1, 0, 0), new V(0, 1, 0), z, x, y],
      [new V(0, 0, -1), new V(-1, 0, 0), new V(0, 1, 0), z, x, y],
    ];
    const P = (n: V, u: V, v: V, hn: number, su: number, sv: number) =>
      new V().addScaledVector(n, hn).addScaledVector(u, su).addScaledVector(v, sv);
    const add = (p: V, n: V, worn: boolean) => this.v(p.x, p.y + y0, p.z, n.x, n.y, n.z, worn);
    for (const [n, u, v, hn, hu, hv] of axes) {
      const c = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([i, j]) => add(P(n, u, v, hn, i * (hu - b), j * (hv - b)), n, false));
      this.quad(c[0], c[1], c[2], c[3]);
    }
    if (b <= 0) return this;
    /* twelve edges */
    for (let i = 0; i < 6; i++)
      for (let j = i + 1; j < 6; j++) {
        const A = axes[i],
          B = axes[j];
        if (Math.abs(A[0].dot(B[0])) > 0.5) continue;
        const n1 = A[0],
          n2 = B[0],
          t = new V().crossVectors(n1, n2),
          ht = Math.abs(t.x) * x + Math.abs(t.y) * y + Math.abs(t.z) * z - b;
        const h1 = A[3],
          h2 = B[3];
        const p1 = (s: number) =>
          new V()
            .addScaledVector(n1, h1)
            .addScaledVector(n2, h2 - b)
            .addScaledVector(t, s * ht);
        const p2 = (s: number) =>
          new V()
            .addScaledVector(n1, h1 - b)
            .addScaledVector(n2, h2)
            .addScaledVector(t, s * ht);
        const a = add(p1(-1), n1, true),
          c = add(p1(1), n1, true),
          e = add(p2(1), n2, true),
          f = add(p2(-1), n2, true);
        this.quad(a, f, e, c);
      }
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          const a = this.v(sx * x, sy * (y - b) + y0, sz * (z - b), sx, 0, 0, true),
            c = this.v(sx * (x - b), sy * y + y0, sz * (z - b), 0, sy, 0, true),
            e = this.v(sx * (x - b), sy * (y - b) + y0, sz * z, 0, 0, sz, true);
          if (sx * sy * sz > 0) this.idx.push(a, c, e);
          else this.idx.push(a, e, c);
        }
    return this;
  }

  /** Turned on a lathe: a profile of [radius, height], bottom to top. Corners sharper than ~35° get a
      chamfer; gentler ones are smoothed over. */
  turn(prof: P2[], seg = 28, bevel = 0.03, arc = Math.PI * 2) {
    /* expand corners into chamfers */
    const dir = (a: P2, b: P2): P2 => {
      const x = b[0] - a[0],
        y = b[1] - a[1],
        l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
    const nrm = (d: P2): P2 => [d[1], -d[0]];
    const strips: { r: number; y: number; n: P2 }[][] = [];
    const worn: boolean[] = [];
    let cur: { r: number; y: number; n: P2 }[] = [];
    for (let i = 0; i < prof.length; i++) {
      const p = prof[i],
        prev = i ? dir(prof[i - 1], p) : null,
        next = i < prof.length - 1 ? dir(p, prof[i + 1]) : null;
      if (!prev) {
        cur.push({ r: p[0], y: p[1], n: nrm(next!) });
        continue;
      }
      if (!next) {
        cur.push({ r: p[0], y: p[1], n: nrm(prev) });
        break;
      }
      const dot = prev[0] * next[0] + prev[1] * next[1];
      if (dot > 0.82) {
        const n = nrm([prev[0] + next[0], prev[1] + next[1]]),
          l = Math.hypot(n[0], n[1]);
        cur.push({ r: p[0], y: p[1], n: [n[0] / l, n[1] / l] });
        continue;
      }
      const la = Math.hypot(p[0] - prof[i - 1][0], p[1] - prof[i - 1][1]),
        lb = Math.hypot(prof[i + 1][0] - p[0], prof[i + 1][1] - p[1]);
      const b = Math.min(bevel, la * 0.45, lb * 0.45);
      const A = { r: p[0] - prev[0] * b, y: p[1] - prev[1] * b, n: nrm(prev) },
        B = { r: p[0] + next[0] * b, y: p[1] + next[1] * b, n: nrm(next) };
      cur.push(A);
      strips.push(cur);
      worn.push(false);
      strips.push([A, B]);
      worn.push(true);
      cur = [B];
    }
    strips.push(cur);
    worn.push(false);
    strips.forEach((st, q) => {
      for (let i = 0; i + 1 < st.length; i++) {
        if (st[i].r < 1e-5 && st[i + 1].r < 1e-5) continue;
        const row = (p: { r: number; y: number; n: P2 }) =>
          Array.from({ length: seg + 1 }, (_, k) => {
            const a = (k / seg) * arc,
              c = Math.cos(a),
              s = Math.sin(a);
            return this.v(p.r * s, p.y, p.r * c, p.n[0] * s, p.n[1], p.n[0] * c, worn[q]);
          });
        const a = row(st[i]),
          b = row(st[i + 1]);
        for (let k = 0; k < seg; k++) {
          if (st[i].r < 1e-5) this.idx.push(a[k], b[k + 1], b[k]);
          else if (st[i + 1].r < 1e-5) this.idx.push(a[k], a[k + 1], b[k]);
          else this.quad(a[k], a[k + 1], b[k + 1], b[k]);
        }
      }
    });
    return this;
  }
  cyl(r: number, h: number, seg = 24, bevel = 0.03, r2 = r) {
    return this.turn(
      [
        [0, 0],
        [r, 0],
        [r2, h],
        [0, h],
      ],
      seg,
      bevel,
    );
  }
  pipe(r: number, wall: number, h: number, seg = 24, bevel = 0.015) {
    return this.turn(
      [
        [r - wall, 0],
        [r, 0],
        [r, h],
        [r - wall, h],
        [r - wall, 0],
      ],
      seg,
      bevel,
    );
  }
  /** lying along +x */
  rod(r: number, len: number, seg = 16, bevel = 0.015) {
    return this.push()
      .rz(-Math.PI / 2)
      .move(0, -len / 2, 0)
      .cyl(r, len, seg, bevel)
      .pop();
  }
  /** axle along +z */
  axle(r: number, len: number, seg = 20, bevel = 0.02) {
    return this.push()
      .rx(Math.PI / 2)
      .move(0, -len / 2, 0)
      .cyl(r, len, seg, bevel)
      .pop();
  }

  ball(r: number, seg = 20, rings = 12, y0 = -1, y1 = 1) {
    const g: number[][] = [];
    for (let j = 0; j <= rings; j++) {
      const v = Math.asin(y0) + (Math.asin(y1) - Math.asin(y0)) * (j / rings),
        y = Math.sin(v),
        q = Math.cos(v);
      g.push(
        Array.from({ length: seg + 1 }, (_, k) => {
          const a = (k / seg) * Math.PI * 2;
          return this.v(q * Math.sin(a) * r, y * r, q * Math.cos(a) * r, q * Math.sin(a), y, q * Math.cos(a), false);
        }),
      );
    }
    for (let j = 0; j < rings; j++) for (let k = 0; k < seg; k++) this.quad(g[j][k], g[j][k + 1], g[j + 1][k + 1], g[j + 1][k]);
    return this;
  }
  /** ring lying flat */
  torus(R: number, r: number, seg = 32, tube = 10, arc = Math.PI * 2) {
    const g: number[][] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * arc,
        c = Math.cos(a),
        s = Math.sin(a);
      g.push(
        Array.from({ length: tube + 1 }, (_, k) => {
          const b = (k / tube) * Math.PI * 2,
            q = Math.cos(b),
            y = Math.sin(b);
          return this.v((R + r * q) * s, r * y, (R + r * q) * c, q * s, y, q * c, false);
        }),
      );
    }
    for (let i = 0; i < seg; i++) for (let k = 0; k < tube; k++) this.quad(g[i][k], g[i + 1][k], g[i + 1][k + 1], g[i][k + 1]);
    return this;
  }
  /** round bar through a list of points */
  bend(pts: [number, number, number][], r: number, seg = 8, steps = 0) {
    const cv = new THREE.CatmullRomCurve3(
        pts.map((p) => new V(...p)),
        false,
        'centripetal',
      ),
      n = steps || Math.max(6, pts.length * 5);
    const fr = cv.computeFrenetFrames(n, false),
      g: number[][] = [];
    for (let i = 0; i <= n; i++) {
      const p = cv.getPointAt(i / n),
        N = fr.normals[i],
        B = fr.binormals[i];
      g.push(
        Array.from({ length: seg + 1 }, (_, k) => {
          const a = (k / seg) * Math.PI * 2,
            x = Math.cos(a),
            y = Math.sin(a);
          const nx = N.x * x + B.x * y,
            ny = N.y * x + B.y * y,
            nz = N.z * x + B.z * y;
          return this.v(p.x + nx * r, p.y + ny * r, p.z + nz * r, nx, ny, nz, false);
        }),
      );
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < seg; k++) this.quad(g[i][k], g[i][k + 1], g[i + 1][k + 1], g[i + 1][k]);
    for (const e of [0, n]) {
      const p = cv.getPointAt(e / n),
        T = fr.tangents[e],
        d = e ? 1 : -1,
        c = this.v(p.x, p.y, p.z, T.x * d, T.y * d, T.z * d, false);
      for (let k = 0; k < seg; k++) this.idx.push(c, g[e][e ? k : k + 1], g[e][e ? k + 1 : k]);
    }
    return this;
  }

  /** A flat shape with thickness, lying down: outline in x/z going anticlockwise seen from above, optional
      round hole. Suits gears, plates and arms. */
  slab(out: P2[], h: number, bevel = 0.02, hole = 0) {
    const n = out.length;
    /* inset outline for the chamfer */
    const nrm = out.map((_, i): P2 => {
      const a = out[(i + n - 1) % n],
        b = out[(i + 1) % n],
        x = b[0] - a[0],
        z = b[1] - a[1],
        l = Math.hypot(x, z) || 1;
      return [-z / l, x / l];
    });
    const inn = out.map((p, i): P2 => [p[0] - nrm[i][0] * bevel, p[1] - nrm[i][1] * bevel]);
    const face = (y: number, ny: number, ring: P2[]) => {
      const outer = ring.map((p) => this.v(p[0], y, p[1], 0, ny, 0, false));
      if (hole > 0) {
        const inner = ring.map((p) => {
          const l = Math.hypot(p[0], p[1]) || 1;
          return this.v((p[0] / l) * hole, y, (p[1] / l) * hole, 0, ny, 0, false);
        });
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          if (ny > 0) this.quad(outer[i], outer[j], inner[j], inner[i]);
          else this.quad(outer[j], outer[i], inner[i], inner[j]);
        }
      } else {
        const tri = THREE.ShapeUtils.triangulateShape(
          ring.map((p) => new THREE.Vector2(p[0], p[1])),
          [],
        );
        for (const [a, b, c] of tri) {
          const area =
            (ring[b][0] - ring[a][0]) * (ring[c][1] - ring[a][1]) - (ring[c][0] - ring[a][0]) * (ring[b][1] - ring[a][1]);
          if (area < 0 === ny > 0) this.idx.push(outer[a], outer[b], outer[c]);
          else this.idx.push(outer[a], outer[c], outer[b]);
        }
      }
    };
    face(h, 1, inn);
    face(0, -1, inn);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        A = out[i],
        B = out[j],
        ex = B[0] - A[0],
        ez = B[1] - A[1],
        l = Math.hypot(ex, ez) || 1,
        fx = -ez / l,
        fz = ex / l;
      const a = this.v(A[0], bevel, A[1], fx, 0, fz, false),
        b = this.v(B[0], bevel, B[1], fx, 0, fz, false),
        c = this.v(B[0], h - bevel, B[1], fx, 0, fz, false),
        d = this.v(A[0], h - bevel, A[1], fx, 0, fz, false);
      this.quad(a, b, c, d);
      if (bevel <= 0) continue;
      const e = this.v(A[0], h - bevel, A[1], fx, 0, fz, true),
        f = this.v(B[0], h - bevel, B[1], fx, 0, fz, true),
        g = this.v(inn[j][0], h, inn[j][1], 0, 1, 0, true),
        q = this.v(inn[i][0], h, inn[i][1], 0, 1, 0, true);
      this.quad(e, f, g, q);
      const r = this.v(inn[i][0], 0, inn[i][1], 0, -1, 0, true),
        t = this.v(inn[j][0], 0, inn[j][1], 0, -1, 0, true),
        u = this.v(B[0], bevel, B[1], fx, 0, fz, true),
        w = this.v(A[0], bevel, A[1], fx, 0, fz, true);
      this.quad(r, t, u, w);
    }
    if (hole > 0) {
      const m = 20;
      for (let k = 0; k < m; k++) {
        const p = (t: number, y: number) => {
          const a = (t / m) * Math.PI * 2,
            x = Math.sin(a),
            z = Math.cos(a);
          return this.v(x * hole, y, z * hole, -x, 0, -z, false);
        };
        const a = p(k, 0),
          b = p(k + 1, 0),
          c = p(k + 1, h),
          d = p(k, h);
        this.quad(b, a, d, c);
      }
    }
    return this;
  }
  /** upright version of slab: outline in x/y, thickness along z, centred */
  plate(out: P2[], d: number, bevel = 0.02, hole = 0) {
    return this.push()
      .rx(Math.PI / 2)
      .move(0, -d / 2, 0)
      .slab(
        out.map(([x, y]): P2 => [x, -y]),
        d,
        bevel,
        hole,
      )
      .pop();
  }

  gear(r: number, teeth: number, h: number, hole = 0.08, depth = r * 0.16) {
    const o: P2[] = [];
    for (let i = 0; i < teeth; i++)
      for (const [t, q] of [
        [0.0, r - depth],
        [0.22, r - depth],
        [0.34, r],
        [0.66, r],
        [0.78, r - depth],
      ] as P2[]) {
        const a = -((i + t) / teeth) * Math.PI * 2;
        o.push([Math.cos(a) * q, Math.sin(a) * q]);
      }
    return this.slab(o, h, Math.min(0.012, h * 0.2), hole);
  }
  /** open wheel: rim, hub, spokes */
  wheel(r: number, h: number, spokes = 6, rim = r * 0.16) {
    this.turn(
      [
        [r - rim, 0],
        [r, 0],
        [r, h],
        [r - rim, h],
        [r - rim, 0],
      ],
      32,
      0.015,
    );
    this.turn(
      [
        [0, -h * 0.25],
        [r * 0.2, -h * 0.25],
        [r * 0.2, h * 1.25],
        [0, h * 1.25],
      ],
      16,
      0.015,
    );
    for (let i = 0; i < spokes; i++)
      this.push()
        .ry((i / spokes) * Math.PI * 2)
        .move(0, h * 0.2, r * 0.5)
        .box(r * 0.11, h * 0.6, r * 0.8, 0.01)
        .pop();
    return this;
  }
  bolt(r = 0.045, h = 0.035) {
    const o: P2[] = [];
    for (let i = 0; i < 6; i++) o.push([Math.cos((-i * Math.PI) / 3) * r, Math.sin((-i * Math.PI) / 3) * r]);
    return this.slab(o, h, h * 0.35);
  }
  bolts(pts: [number, number][], y: number, r = 0.045) {
    for (const [x, z] of pts)
      this.push()
        .move(x, y, z)
        .ry(x * 7 + z * 3)
        .bolt(r)
        .pop();
    return this;
  }

  /** raw triangles */
  tri(p: number[][], n?: number[]) {
    const N = n
      ? new V(n[0], n[1], n[2])
      : new V()
          .crossVectors(
            new V(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]),
            new V(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]),
          )
          .normalize();
    this.idx.push(...p.map((q) => this.v(q[0], q[1], q[2], N.x, N.y, N.z, false)));
    return this;
  }
  /** Any three.js geometry, in the current material. `rough` displaces it, for things that were not machined. */
  add(g: THREE.BufferGeometry, rough = 0, seed = 1, flat = false) {
    let q = g;
    if (rough || flat) q = lump(g, rough, seed, flat);
    const p = q.attributes.position,
      n = q.attributes.normal,
      base = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) this.v(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), false);
    if (q.index) for (let i = 0; i < q.index.count; i++) this.idx.push(base + q.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    return this;
  }

  geo(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.srf, 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** repeatable noise on a direction, for rocks */
const h3 = (x: number, y: number, z: number, s: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 53.3) * 43758.5453;
  return v - Math.floor(v);
};
function lump(g0: THREE.BufferGeometry, amt: number, seed: number, flat: boolean) {
  let g = g0.clone();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      q = (v: number) => Math.round(v * 200) / 200;
    const k = 1 + (h3(q(x), q(y), q(z), seed) - 0.5) * 2 * amt;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  if (flat && g.index) g = g.toNonIndexed();
  g.computeVertexNormals();
  return g;
}
export const make = (f: (k: Kit) => void) => {
  const k = new Kit();
  f(k);
  return k.geo();
};
