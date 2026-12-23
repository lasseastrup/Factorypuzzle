/* The machines. Bodies are cast once; everything that moves is a separate part, placed every frame from
   the simulation's own clock, so the hammer lands on the frame the plate appears because they are the
   same number. */

import * as THREE from 'three';
import { type ItemId, type MachineType } from '../sim/defs.ts';
import { Batch, local } from './batch.ts';
import { Kit, MAT, P, enamel, glow, make } from './kit.ts';

type P2 = [number, number];
const TAU = Math.PI * 2;

/* each machine has its own enamel, so a line can be read at a glance */
export const COAT: Record<string, number> = {
  drill: 0xd38c1c,
  furnace: 0x3a3e46,
  press: 0x1d4577,
  mill: 0x3f6e54,
  lathe: 0x8a1f2b,
  bench: 0xefe2c6,
  crucible: 0x1c6268,
  tumbler: 0x5a4676,
  loom: 0x1b2150,
  box: 0x7a4726,
  bell: 0xd9a044,
  source: 0xd9a044,
};

/* --------------------------------------------------------------------------- shared pieces */

function foot(k: Kit, w: number, d: number, coat: number) {
  k.mat(MAT.dark).box(w - 0.12, 0.12, d - 0.12, 0.045);
  k.mat(MAT.brass).at(0, 0.11, 0, (q) => q.box(w - 0.3, 0.04, d - 0.3, 0.012));
  k.mat(MAT.iron).at(0, 0.13, 0, (q) => q.box(w - 0.34, 0.09, d - 0.34, 0.03));
  k.mat(enamel(new THREE.Color(coat).multiplyScalar(0.42).getHex(), 0.35)).at(0, 0.205, 0, (q) =>
    q.box(w - 0.56, 0.03, d - 0.56, 0.012),
  );
  const x = w / 2 - 0.17,
    z = d / 2 - 0.17;
  k.mat(MAT.brass).bolts(
    [
      [-x, -z],
      [x, -z],
      [-x, z],
      [x, z],
    ],
    0.115,
    0.055,
  );
  k.mat(MAT.brass).at(0, 0.07, d / 2 - 0.055, (q) => q.box(0.46, 0.07, 0.03, 0.01, false));
}
/** a tapering beam between two points */
function strut(k: Kit, a: number[], b: number[], w: number, bevel = 0.02) {
  const A = new THREE.Vector3(...(a as [number, number, number])),
    B = new THREE.Vector3(...(b as [number, number, number])),
    d = B.clone().sub(A),
    l = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()),
    e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
  k.push().move(A.x, A.y, A.z).rx(e.x).ry(e.y).rz(e.z).box(w, l, w, bevel).pop();
}
function helix(k: Kit, r0: number, r1: number, pitch: number, turns: number, th: number, taper = 0) {
  const n = Math.round(turns * 18),
    pt = (i: number, r: number, y: number) => {
      const a = (i / 18) * TAU;
      return [Math.sin(a) * r, y, Math.cos(a) * r];
    };
  for (let i = 0; i < n; i++) {
    const y0 = (i / 18) * pitch,
      y1 = ((i + 1) / 18) * pitch,
      t0 = taper ? Math.min(1, 0.25 + i / n / taper) : 1,
      t1 = taper ? Math.min(1, 0.25 + (i + 1) / n / taper) : 1;
    const R0 = r0 + (r1 - r0) * t0,
      R1 = r0 + (r1 - r0) * t1;
    const a = pt(i, r0, y0 + th),
      b = pt(i, R0, y0 + th),
      c = pt(i + 1, R1, y1 + th),
      d = pt(i + 1, r0, y1 + th),
      e = pt(i, r0, y0),
      f = pt(i, R0, y0),
      g = pt(i + 1, R1, y1),
      h = pt(i + 1, r0, y1);
    k.tri([a, b, c]).tri([a, c, d]).tri([e, g, f]).tri([e, h, g]).tri([f, g, c]).tri([f, c, b]);
  }
}
function gauge(k: Kit) {
  k.mat(MAT.brass)
    .push()
    .rx(Math.PI / 2)
    .turn(
      [
        [0, 0],
        [0.17, 0],
        [0.17, 0.07],
        [0.145, 0.07],
        [0.145, 0.05],
      ],
      24,
      0.012,
    )
    .pop();
  k.mat(MAT.white)
    .push()
    .rx(Math.PI / 2)
    .turn(
      [
        [0.146, 0.052],
        [0, 0.052],
      ],
      24,
      0,
    )
    .pop();
  k.mat(MAT.dark);
  for (let i = 0; i < 9; i++) {
    const a = -2.2 + (i / 8) * 4.4;
    k.push()
      .rz(-a)
      .move(0, 0.112, 0.056)
      .box(i % 4 ? 0.008 : 0.014, i % 4 ? 0.02 : 0.034, 0.004, 0, false)
      .pop();
  }
}

/* --------------------------------------------------------------------------- parts */

const G: Record<string, (k: Kit) => void> = {
  /* ---- drill ---- */
  drill: (k) => {
    foot(k, 2, 2, COAT.drill);
    k.mat(MAT.iron).at(0, 0.2, 0, (q) => q.pipe(0.42, 0.12, 0.16, 28, 0.02));
    k.mat(enamel(COAT.drill));
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      strut(k, [x * 0.7, 0.2, z * 0.7], [x * 0.27, 1.92, z * 0.27], 0.13, 0.03);
    k.mat(MAT.steel);
    for (const [y, r] of [
      [0.62, 0.595],
      [1.2, 0.445],
    ])
      for (let i = 0; i < 4; i++)
        k.push()
          .ry((i * Math.PI) / 2)
          .move(0, y, r)
          .box(r * 2, 0.07, 0.05, 0.015, false)
          .pop();
    k.mat(enamel(COAT.drill)).at(0, 1.86, 0, (q) => q.box(0.82, 0.2, 0.82, 0.05));
    k.mat(MAT.dark).at(0, 2.06, 0, (q) => q.cyl(0.29, 0.34, 28, 0.05));
    for (let i = 0; i < 9; i++)
      k.push()
        .ry((i / 9) * TAU)
        .move(0, 2.2, 0.29)
        .box(0.03, 0.24, 0.05, 0.01, false)
        .pop();
    k.mat(MAT.brass).at(0, 2.4, 0, (q) =>
      q.turn(
        [
          [0, 0],
          [0.24, 0],
          [0.24, 0.05],
          [0.1, 0.12],
          [0, 0.13],
        ],
        24,
        0.02,
      ),
    );
    k.mat(MAT.brass).bolts(
      [
        [-0.33, -0.33],
        [0.33, -0.33],
        [-0.33, 0.33],
        [0.33, 0.33],
      ],
      2.06,
      0.05,
    );
    k.mat(MAT.copper).bend(
      [
        [0.36, 1.95, 0.1],
        [0.62, 1.9, 0.2],
        [0.66, 1.3, 0.35],
        [0.74, 0.5, 0.52],
        [0.74, 0.2, 0.52],
      ],
      0.035,
      8,
    );
    k.push().move(0, 1.96, 0.42).rx(-0.1);
    gauge(k);
    k.pop();
  },
  'drill.bit': (k) => {
    k.mat(MAT.steel).at(0, 0.18, 0, (q) => q.cyl(0.055, 1.75, 14, 0.01));
    k.mat(MAT.chrome);
    helix(k, 0.05, 0.2, 0.2, 4.2, 0.028, 0.3);
    k.mat(MAT.steel).turn(
      [
        [0, -0.12],
        [0.1, 0.1],
        [0.055, 0.2],
      ],
      14,
      0.01,
    );
    k.mat(MAT.brass).at(0, 1.18, 0, (q) => q.cyl(0.11, 0.12, 18, 0.02));
  },
  'drill.wheel': (k) => {
    k.mat(MAT.brass)
      .push()
      .rx(Math.PI / 2)
      .move(0, -0.035, 0)
      .wheel(0.33, 0.07, 5, 0.055)
      .pop();
  },

  /* ---- furnace ---- */
  furnace: (k) => {
    foot(k, 2, 2, 0x4a4f57);
    k.mat(MAT.brick).at(0, 0.2, 0, (q) =>
      q.turn(
        [
          [0, 0],
          [0.76, 0],
          [0.82, 0.32],
          [0.8, 0.72],
          [0.62, 1.08],
          [0.36, 1.26],
          [0, 1.26],
        ],
        36,
        0.02,
      ),
    );
    k.mat(MAT.iron);
    for (const [y, r] of [
      [0.3, 0.8],
      [0.88, 0.795],
    ])
      k.at(0, y, 0, (q) => q.pipe(r + 0.03, 0.06, 0.09, 36, 0.015));
    k.mat(MAT.iron).at(0, 1.4, 0, (q) =>
      q.turn(
        [
          [0, 0],
          [0.42, 0],
          [0.3, 0.14],
          [0.22, 0.16],
          [0.19, 0.78],
          [0, 0.78],
        ],
        28,
        0.03,
      ),
    );
    k.mat(MAT.brass).at(0, 1.6, 0, (q) => q.pipe(0.245, 0.05, 0.07, 28));
    k.mat(MAT.copper).at(0, 2.14, 0, (q) =>
      q.turn(
        [
          [0.17, 0],
          [0.27, 0.03],
          [0.27, 0.09],
          [0.17, 0.12],
        ],
        28,
        0.02,
      ),
    );
    /* the mouth */
    k.mat(MAT.iron);
    const arch: P2[] = [[-0.4, 0]];
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI - (i / 12) * Math.PI;
      arch.push([Math.cos(a) * 0.4, 0.3 + Math.sin(a) * 0.36]);
    }
    arch.push([0.4, 0]);
    k.push()
      .move(0, 0.24, 0.79)
      .plate(arch.reverse() as P2[], 0.2, 0.03)
      .pop();
    k.mat(MAT.soot);
    const inn: P2[] = [[-0.29, 0.06]];
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI - (i / 12) * Math.PI;
      inn.push([Math.cos(a) * 0.29, 0.3 + Math.sin(a) * 0.26]);
    }
    inn.push([0.29, 0.06]);
    k.push()
      .move(0, 0.24, 0.895)
      .plate(inn.reverse() as P2[], 0.02, 0)
      .pop();
    k.mat(MAT.iron);
    for (let i = 0; i < 4; i++) k.at(-0.165 + i * 0.11, 0.3, 0.925, (q) => q.box(0.028, 0.3, 0.03, 0.008));
    k.mat(MAT.copper).bend(
      [
        [0.7, 0.5, -0.35],
        [0.95, 0.7, -0.4],
        [0.9, 1.2, -0.3],
        [0.5, 1.52, -0.12],
        [0.18, 1.6, 0],
      ],
      0.05,
      10,
    );
    k.mat(MAT.brass).at(-0.62, 0.95, 0.42, (q) => {
      q.ry(-0.9).rx(-0.35);
      gauge(q);
    });
  },
  'furnace.core': (k) => {
    const inn: P2[] = [[-0.27, 0.07]];
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI - (i / 12) * Math.PI;
      inn.push([Math.cos(a) * 0.27, 0.3 + Math.sin(a) * 0.24]);
    }
    inn.push([0.27, 0.07]);
    k.mat({ c: 0x331005, m: 0, r: 1, p: P.plain })
      .push()
      .move(0, 0.24, 0.9)
      .plate(inn.reverse() as P2[], 0.015, 0)
      .pop();
  },

  /* ---- press ---- */
  press: (k) => {
    foot(k, 2, 3, COAT.press);
    const c = enamel(COAT.press);
    k.mat(MAT.iron).at(0, 0.2, 0, (q) => q.box(1.05, 0.34, 1.1, 0.05));
    k.mat(MAT.steel).at(0, 0.54, 0, (q) => q.box(0.86, 0.07, 0.92, 0.02));
    for (const s of [-1, 1]) {
      k.mat(c).at(0, 0.2, s * 0.98, (q) => q.box(0.72, 1.55, 0.34, 0.06));
      k.mat(MAT.brass).at(0.38, 1.0, s * 0.98, (q) => q.box(0.04, 1.0, 0.16, 0.015, false));
      k.mat(MAT.chrome);
      for (const x of [-0.22, 0.22]) k.at(x, 0.6, s * 0.7, (q) => q.cyl(0.05, 1.12, 14, 0.01));
    }
    k.mat(c).at(0, 1.66, 0, (q) => q.box(0.86, 0.46, 2.36, 0.08));
    k.mat(MAT.brass).at(0, 2.12, 0, (q) =>
      q.turn(
        [
          [0, 0],
          [0.33, 0],
          [0.33, 0.1],
          [0.25, 0.14],
          [0.25, 0.42],
          [0.18, 0.5],
          [0, 0.5],
        ],
        28,
        0.03,
      ),
    );
    k.mat(MAT.brass).bolts(
      [
        [-0.33, -1.05],
        [0.33, -1.05],
        [-0.33, 1.05],
        [0.33, 1.05],
        [-0.33, -0.55],
        [0.33, -0.55],
        [-0.33, 0.55],
        [0.33, 0.55],
      ],
      2.12,
      0.055,
    );
    k.mat(MAT.copper).bend(
      [
        [0.2, 2.5, 0],
        [0.5, 2.55, -0.3],
        [0.5, 2.2, -0.95],
        [0.42, 1.5, -1.25],
        [0.34, 0.7, -1.29],
        [0.34, 0.24, -1.29],
      ],
      0.04,
      8,
    );
    k.mat(MAT.brass).at(0.34, 0.2, -1.29, (q) => q.cyl(0.075, 0.12, 12, 0.015));
    k.push()
      .move(0.44, 1.9, 0.0)
      .ry(Math.PI / 2);
    gauge(k);
    k.pop();
    k.push().move(0, 1.9, 1.19);
    gauge(k);
    k.pop();
  },
  'press.ram': (k) => {
    k.mat(MAT.chrome).at(0, 0.26, 0, (q) => q.cyl(0.15, 1.15, 22, 0.02));
    k.mat(MAT.iron).box(0.8, 0.26, 1.02, 0.045);
    k.mat(MAT.steel).at(0, -0.045, 0, (q) => q.box(0.62, 0.06, 0.72, 0.015));
    k.mat(MAT.brass).at(0, 0.26, 0, (q) => q.cyl(0.21, 0.06, 22, 0.02));
  },
  'press.wheel': (k) => {
    k.mat(MAT.dark)
      .push()
      .rz(Math.PI / 2)
      .move(0, -0.05, 0)
      .wheel(0.46, 0.1, 6, 0.1)
      .pop();
    k.mat(MAT.brass)
      .push()
      .rz(Math.PI / 2)
      .move(0, -0.09, 0)
      .cyl(0.09, 0.18, 16, 0.02)
      .pop();
  },

  /* ---- mill ---- */
  mill: (k) => {
    foot(k, 2, 3, COAT.mill);
    const c = enamel(COAT.mill);
    for (const s of [-1, 1]) {
      k.mat(c)
        .push()
        .move(0, 0.2, s * 0.62)
        .plate(
          [
            [-0.62, 0],
            [0.62, 0],
            [0.5, 1.3],
            [0.32, 1.46],
            [-0.32, 1.46],
            [-0.5, 1.3],
          ] as P2[],
          0.24,
          0.035,
        )
        .pop();
      k.mat(MAT.brass);
      for (const y of [0.62, 1.16])
        k.push()
          .move(0, y, s * 0.76)
          .axle(0.17, 0.08, 22)
          .pop();
      k.mat(MAT.steel).at(0, 1.6, s * 0.62, (q) => q.cyl(0.05, 0.3, 14, 0.01));
      k.mat(MAT.brass).at(0, 1.84, s * 0.62, (q) => q.wheel(0.17, 0.035, 4, 0.03));
    }
    k.mat(MAT.iron).at(0, 0.2, 0, (q) => q.box(1.5, 0.3, 0.8, 0.04));
    k.mat(MAT.steel);
    for (const x of [-0.62, 0.62]) k.push().move(x, 0.72, 0).axle(0.06, 0.8, 12).pop();
    k.mat(MAT.dark).at(0, 0.2, -1.12, (q) => q.box(0.8, 0.62, 0.42, 0.06));
    k.mat(MAT.brass).at(0, 0.82, -1.12, (q) => q.cyl(0.13, 0.1, 18, 0.02));
    k.push().move(0, 1.42, 0.745).rx(-0.05);
    gauge(k);
    k.pop();
  },
  'mill.roll': (k) => {
    k.mat(MAT.chrome).axle(0.235, 0.96, 28, 0.03);
    k.mat(MAT.dark);
    for (const s of [-0.34, -0.17, 0, 0.17, 0.34])
      k.push()
        .move(0, 0, s)
        .rx(Math.PI / 2)
        .move(0, -0.012, 0)
        .turn(
          [
            [0.2, 0],
            [0.24, 0],
            [0.24, 0.024],
            [0.2, 0.024],
          ],
          28,
          0.004,
        )
        .pop();
  },
  'mill.gear': (k) => {
    k.mat(MAT.brass)
      .push()
      .rx(Math.PI / 2)
      .gear(0.31, 16, 0.09, 0.06)
      .pop();
    k.mat(MAT.dark).push().move(0, 0, 0.06).axle(0.075, 0.16, 14).pop();
  },
  'mill.bar': (k) => {
    k.mat(MAT.steel).rod(0.055, 1.5, 12, 0.01);
  },

  /* ---- lathe ---- */
  lathe: (k) => {
    foot(k, 2, 2, COAT.lathe);
    const c = enamel(COAT.lathe);
    k.mat(c).at(0, 0.2, 0, (q) => q.box(1.62, 0.32, 0.72, 0.05));
    k.mat(MAT.chrome);
    for (const z of [-0.2, 0.2]) k.at(0.12, 0.56, z, (q) => q.rod(0.045, 1.3, 14));
    k.mat(c).at(-0.58, 0.5, 0, (q) => q.box(0.48, 0.72, 0.66, 0.08));
    k.mat(MAT.brass).at(-0.58, 1.22, 0, (q) => q.cyl(0.13, 0.05, 20, 0.015));
    k.mat(MAT.dark).push().move(-0.86, 0.86, 0).rod(0.15, 0.14, 20).pop();
    k.mat(c).at(0.66, 0.5, 0, (q) => q.box(0.24, 0.44, 0.4, 0.05));
    k.mat(MAT.chrome).push().move(0.5, 0.86, 0).rod(0.05, 0.3, 14).pop();
    k.mat(MAT.dark).at(-0.45, 0.2, -0.66, (q) => {
      q.push().move(0, 0.24, 0).rod(0.22, 0.6, 22, 0.03).pop();
      q.box(0.4, 0.1, 0.34, 0.02);
    });
    k.mat(MAT.rubber).push().move(-0.84, 0.66, -0.33).rx(0.92).box(0.05, 0.02, 0.86, 0, false).pop();
    k.mat(MAT.brass).bend(
      [
        [0.68, 0.5, -0.36],
        [0.72, 1.2, -0.42],
        [0.5, 1.5, -0.32],
        [0.22, 1.44, -0.12],
      ],
      0.025,
      8,
    );
    k.mat(enamel(0x22262c))
      .push()
      .move(0.2, 1.42, -0.1)
      .rx(0.5)
      .rz(0.35)
      .turn(
        [
          [0.045, 0.1],
          [0.14, -0.08],
          [0.12, -0.08],
          [0.03, 0.08],
        ],
        20,
        0.005,
      )
      .pop();
    k.mat(glow(0xffd9a0, 5)).push().move(0.17, 1.38, -0.085).ball(0.055, 12, 8).pop();
    k.push().move(-0.58, 0.94, 0.33);
    gauge(k);
    k.pop();
  },
  'lathe.chuck': (k) => {
    k.mat(MAT.steel).rod(0.21, 0.16, 26, 0.03);
    k.mat(MAT.dark);
    for (let i = 0; i < 3; i++)
      k.push()
        .rx((i / 3) * TAU)
        .move(0.1, 0.11, 0)
        .box(0.09, 0.09, 0.08, 0.015, false)
        .pop();
  },
  'lathe.work': (k) => {
    k.mat(MAT.brass).rod(0.07, 0.72, 14, 0.01);
    for (let i = 0; i < 9; i++)
      k.push()
        .move(-0.28 + i * 0.07, 0, 0)
        .rz(Math.PI / 2)
        .torus(0.075, 0.013, 16, 6)
        .pop();
  },
  'lathe.tool': (k) => {
    k.mat(MAT.iron).at(0, -0.3, 0.02, (q) => q.box(0.3, 0.16, 0.64, 0.03));
    k.mat(MAT.steel).at(0, -0.14, 0.24, (q) => q.box(0.16, 0.2, 0.16, 0.02));
    k.mat(MAT.blued).push().move(0, 0.0, 0.15).box(0.05, 0.05, 0.2, 0.01, false).pop();
    k.mat(MAT.brass).push().move(0, -0.2, 0.42).axle(0.09, 0.05, 18).pop();
  },

  /* ---- assembler ---- */
  bench: (k) => {
    foot(k, 3, 4, 0x6f7d86);
    k.mat(enamel(COAT.bench)).at(0, 0.2, 0, (q) =>
      q.turn(
        [
          [0, 0],
          [1.2, 0],
          [1.2, 0.12],
          [1.05, 0.22],
          [0.98, 0.4],
          [1.12, 0.5],
          [0, 0.5],
        ],
        48,
        0.035,
      ),
    );
    k.mat(MAT.brass).at(0, 0.68, 0, (q) => q.pipe(1.14, 0.07, 0.06, 48, 0.015));
    k.mat(MAT.dark).at(0, 0.69, 0, (q) =>
      q.turn(
        [
          [1.06, 0],
          [1.06, 0.012],
          [0, 0.012],
        ],
        48,
        0,
      ),
    );
    for (const s of [-1, 1]) {
      k.mat(enamel(COAT.bench)).at(s * 0.98, 0.2, -1.42, (q) =>
        q.turn(
          [
            [0, 0],
            [0.3, 0],
            [0.3, 0.3],
            [0.2, 0.4],
            [0.2, 0.5],
            [0, 0.5],
          ],
          26,
          0.03,
        ),
      );
      k.mat(MAT.brass).at(s * 0.98, 0.7, -1.42, (q) => q.cyl(0.17, 0.08, 24, 0.02));
    }
    k.mat(MAT.iron).at(0, 0.2, -1.5, (q) => q.box(0.52, 1.75, 0.36, 0.06));
    k.mat(enamel(COAT.bench)).at(0, 1.78, -0.95, (q) => q.box(0.5, 0.3, 1.5, 0.07));
    k.mat(MAT.brass).at(0, 1.72, -0.02, (q) => q.cyl(0.2, 0.42, 24, 0.03));
    k.mat(MAT.copper).bend(
      [
        [0.2, 1.4, -1.68],
        [0.5, 1.2, -1.74],
        [0.55, 0.6, -1.7],
        [0.98, 0.35, -1.72],
      ],
      0.04,
      8,
    );
    k.push().move(0, 1.93, -0.19).rx(-1.2);
    k.pop();
    k.push().move(0, 0.48, 1.115).rx(-0.12);
    gauge(k);
    k.pop();
  },
  'bench.plate': (k) => {
    k.mat(MAT.steel).cyl(0.92, 0.045, 48, 0.015);
    k.mat(MAT.brass);
    for (let i = 0; i < 6; i++)
      k.push()
        .ry((i / 6) * TAU)
        .move(0, 0.045, 0.7)
        .cyl(0.13, 0.02, 20, 0.008)
        .pop();
    k.at(0, 0.045, 0, (q) => q.cyl(0.36, 0.03, 32, 0.01));
    k.mat(MAT.dark);
    for (let i = 0; i < 24; i++)
      k.push()
        .ry((i / 24) * TAU)
        .move(0, 0.05, 0.87)
        .box(0.02, 0.012, 0.05, 0, false)
        .pop();
  },
  'bench.head': (k) => {
    k.mat(MAT.chrome).cyl(0.09, 0.8, 18, 0.015);
    k.mat(MAT.dark).at(0, -0.12, 0, (q) =>
      q.turn(
        [
          [0, 0],
          [0.13, 0],
          [0.24, 0.1],
          [0.24, 0.18],
          [0, 0.18],
        ],
        24,
        0.02,
      ),
    );
    k.mat(MAT.brass).at(0, 0.06, 0, (q) => q.cyl(0.14, 0.05, 20, 0.015));
  },
  'arm.upper': (k) => {
    k.mat(MAT.brass)
      .push()
      .rx(Math.PI / 2)
      .slab(
        [
          [-0.09, 0.09],
          [-0.12, 0],
          [-0.09, -0.09],
          [0.8, -0.055],
          [0.86, 0],
          [0.8, 0.055],
        ].reverse() as P2[],
        0.12,
        0.02,
      )
      .pop();
    k.mat(MAT.dark).push().move(0, 0, -0.06).axle(0.075, 0.2, 18).pop();
  },
  'arm.fore': (k) => {
    k.mat(MAT.steel)
      .push()
      .rx(Math.PI / 2)
      .slab(
        [
          [-0.07, 0.07],
          [-0.09, 0],
          [-0.07, -0.07],
          [0.72, -0.035],
          [0.76, 0],
          [0.72, 0.035],
        ].reverse() as P2[],
        0.08,
        0.015,
      )
      .pop();
    k.mat(MAT.brass).push().move(0, 0, -0.04).axle(0.065, 0.16, 18).pop();
  },
  'arm.grip': (k) => {
    k.mat(MAT.dark).cyl(0.06, 0.09, 14, 0.015);
    k.mat(MAT.steel);
    for (const s of [-1, 1]) {
      k.push()
        .move(s * 0.045, -0.07, 0)
        .rz(s * 0.25)
        .box(0.022, 0.13, 0.05, 0.006, false)
        .pop();
    }
  },

  /* ---- crucible ---- */
  crucible: (k) => {
    foot(k, 3, 3, COAT.crucible);
    k.mat(MAT.brick).at(0, 0.2, -0.18, (q) =>
      q.turn(
        [
          [0, 0],
          [0.92, 0],
          [0.92, 0.3],
          [0.72, 0.36],
          [0.62, 0.2],
          [0, 0.2],
        ],
        40,
        0.03,
      ),
    );
    k.mat(enamel(COAT.crucible));
    for (const s of [-1, 1]) {
      k.push()
        .move(s * 1.14, 0.2, -0.18)
        .ry(Math.PI / 2)
        .plate(
          [
            [-0.42, 0],
            [0.42, 0],
            [0.16, 1.28],
            [-0.16, 1.28],
          ] as P2[],
          0.2,
          0.035,
        )
        .pop();
    }
    k.mat(MAT.brass);
    for (const s of [-1, 1])
      k.push()
        .move(s * 1.14, 1.32, -0.18)
        .rod(0.16, 0.3, 24, 0.025)
        .pop();
    k.mat(MAT.iron).at(0, 0.2, 1.05, (q) => q.box(1.5, 0.22, 0.62, 0.05));
    k.mat(MAT.soot).at(0, 0.4, 1.05, (q) => q.box(1.3, 0.03, 0.42, 0.01));
    k.mat(MAT.copper).at(0.78, 0.2, 1.05, (q) => q.pipe(0.12, 0.03, 0.5, 18));
    k.mat(MAT.copper).bend(
      [
        [-1.22, 0.22, 0.75],
        [-1.24, 0.62, 0.7],
        [-1.1, 0.78, 0.4],
        [-0.86, 0.5, 0.1],
      ],
      0.05,
      10,
    );
    k.push()
      .move(1.25, 0.95, -0.18)
      .ry(Math.PI / 2);
    gauge(k);
    k.pop();
    k.push().move(-0.45, 0.3, 1.365);
    gauge(k);
    k.pop();
  },
  'crucible.pot': (k) => {
    k.mat({ c: 0xd8cbb8, m: 0, r: 0.6, p: P.stone }).turn(
      [
        [0, -0.72],
        [0.4, -0.72],
        [0.62, -0.45],
        [0.7, 0.1],
        [0.72, 0.34],
        [0.62, 0.34],
        [0.6, 0.1],
        [0.3, 0.02],
        [0, 0.02],
      ],
      40,
      0.03,
    );
    k.mat(MAT.iron).at(0, -0.12, 0, (q) => q.pipe(0.745, 0.07, 0.17, 40));
    k.mat(MAT.steel);
    for (const s of [-1, 1])
      k.push()
        .move(s * 0.84, 0, 0)
        .rod(0.085, 0.42, 16)
        .pop();
    k.mat(MAT.copper).at(0, 0.3, 0, (q) => q.pipe(0.735, 0.13, 0.05, 40));
    k.mat({ c: 0xd8cbb8, m: 0, r: 0.6, p: P.stone }).push().move(0, 0.3, 0.72).rx(0.35).box(0.26, 0.08, 0.22, 0.03, false).pop();
  },
  'crucible.melt': (k) => {
    k.mat({ c: 0x2a0d04, m: 0, r: 0.5, p: P.plain }).at(0, 0.2, 0, (q) =>
      q.turn(
        [
          [0.62, 0],
          [0, 0.02],
        ],
        32,
        0,
      ),
    );
  },
  'crucible.pour': (k) => {
    k.mat({ c: 0x2a0d04, m: 0, r: 0.5, p: P.plain }).cyl(0.06, 1, 10, 0);
  },
  'crucible.fire': (k) => {
    k.mat({ c: 0x2a0d04, m: 0, r: 1, p: P.plain }).at(0, 0.42, -0.18, (q) =>
      q.turn(
        [
          [0.6, 0],
          [0, 0.03],
        ],
        28,
        0,
      ),
    );
  },

  /* ---- tumbler ---- */
  tumbler: (k) => {
    foot(k, 2, 2, COAT.tumbler);
    k.mat(enamel(COAT.tumbler));
    for (const s of [-1, 1])
      k.push()
        .move(s * 0.72, 0.2, 0)
        .ry(Math.PI / 2)
        .plate(
          [
            [-0.6, 0],
            [0.6, 0],
            [0.24, 0.78],
            [-0.24, 0.78],
          ] as P2[],
          0.16,
          0.03,
        )
        .pop();
    k.mat(MAT.brass);
    for (const s of [-1, 1])
      k.push()
        .move(s * 0.76, 0.86, 0)
        .rod(0.14, 0.16, 22)
        .pop();
    k.mat(MAT.dark).at(0, 0.2, -0.68, (q) => {
      q.box(0.6, 0.3, 0.34, 0.05);
    });
    k.mat(MAT.iron).at(0, 0.2, 0.62, (q) => q.box(0.9, 0.16, 0.42, 0.04));
    k.push()
      .move(0.81, 0.62, 0.32)
      .ry(Math.PI / 2);
    gauge(k);
    k.pop();
  },
  'tumbler.drum': (k) => {
    k.mat(MAT.iron)
      .push()
      .rz(Math.PI / 2)
      .move(0, -0.52, 0);
    const hex: P2[] = [];
    for (let i = 0; i < 8; i++) hex.push([Math.cos(-(i / 8) * TAU) * 0.6, Math.sin(-(i / 8) * TAU) * 0.6]);
    k.slab(hex, 1.04, 0.05);
    k.pop();
    k.mat(enamel(COAT.tumbler));
    for (const x of [-0.36, 0, 0.36])
      k.push()
        .move(x, 0, 0)
        .rz(Math.PI / 2)
        .move(0, -0.05, 0)
        .pipe(0.63, 0.07, 0.1, 32, 0.02)
        .pop();
    k.mat(MAT.brass);
    for (let i = 0; i < 8; i++)
      for (const x of [-0.18, 0.18])
        k.push()
          .rx(((i + 0.5) / 8) * TAU)
          .move(x, 0.553, 0)
          .bolt(0.045)
          .pop();
    k.push()
      .rx((0.5 / 8) * TAU)
      .move(0, 0.56, 0)
      .box(0.3, 0.05, 0.3, 0.02)
      .pop();
  },

  /* ---- loom ---- */
  loom: (k) => {
    foot(k, 4, 4, COAT.loom);
    k.mat(enamel(COAT.loom)).at(0, 0.2, 0, (q) =>
      q.turn(
        [
          [0, 0],
          [1.72, 0],
          [1.72, 0.16],
          [1.5, 0.3],
          [1.34, 0.3],
          [1.3, 0.16],
          [0, 0.16],
        ],
        64,
        0.04,
      ),
    );
    k.mat(MAT.gold).at(0, 0.48, 0, (q) => q.pipe(1.52, 0.08, 0.05, 64, 0.012));
    k.mat(MAT.gold);
    for (let i = 0; i < 24; i++)
      k.push()
        .ry((i / 24) * TAU)
        .move(0, 0.5, 1.42)
        .cyl(0.03, 0.14, 10, 0.008)
        .pop();
    for (let i = 0; i < 3; i++) {
      k.push()
        .ry((i / 3) * TAU + Math.PI / 3)
        .move(0, 0, 1.45);
      k.mat(MAT.dark).cyl(0.2, 0.62, 22, 0.03);
      k.mat(MAT.gold).at(0, 0.62, 0, (q) => q.cyl(0.06, 0.95, 14, 0.01));
      k.at(0, 0.7, 0, (q) => q.cyl(0.2, 0.04, 22, 0.012));
      k.at(0, 1.26, 0, (q) => q.cyl(0.2, 0.04, 22, 0.012));
      k.mat({ c: [0xf0c45a, 0xb5593f, 0x8fd0ff][i], m: 0.2, r: 0.55, p: P.cloth }).at(0, 0.74, 0, (q) =>
        q.turn(
          [
            [0.1, 0],
            [0.18, 0.06],
            [0.2, 0.26],
            [0.18, 0.46],
            [0.1, 0.52],
          ],
          22,
          0.01,
        ),
      );
      k.mat(MAT.gold).at(0, 1.55, 0, (q) => q.ball(0.075, 14, 10));
      k.pop();
    }
    k.mat(MAT.gold).at(0, 0.36, 0, (q) =>
      q.turn(
        [
          [0, 0],
          [0.34, 0],
          [0.34, 0.06],
          [0.14, 0.14],
          [0.1, 0.4],
          [0.24, 0.5],
          [0, 0.5],
        ],
        32,
        0.02,
      ),
    );
  },
  'loom.ring': (k) => {
    k.mat(MAT.gold).torus(0.78, 0.035, 64, 10);
    for (let i = 0; i < 12; i++)
      k.push()
        .ry((i / 12) * TAU)
        .move(0, 0, 0.78)
        .ball(0.055, 10, 8)
        .pop();
  },
  'loom.ring2': (k) => {
    k.mat(MAT.steel).torus(0.62, 0.026, 56, 8);
  },
  'loom.thread': (k) => {
    k.mat({ c: 0x201830, m: 0, r: 0.6, p: P.plain })
      .push()
      .rx(Math.PI / 2)
      .move(0, -0.5, 0)
      .cyl(0.012, 1, 6, 0)
      .pop();
  },

  /* ---- bell and dial ---- */
  'bell.base': (k) => {
    k.mat(MAT.dark).turn(
      [
        [0, 0],
        [1.46, 0],
        [1.46, 0.13],
        [0, 0.13],
      ],
      72,
      0.045,
    );
    k.mat(MAT.brass).at(0, 0.1, 0, (q) => q.pipe(1.43, 0.11, 0.1, 72, 0.02));
    for (let i = 0; i < 12; i++) {
      k.mat(MAT.dark)
        .push()
        .ry((i / 12) * TAU)
        .move(0, 0.2, 1.375)
        .box(0.03, 0.01, 0.07, 0, false)
        .pop();
    }
  },
  'bell.dial': (k) => {
    k.mat(MAT.ivory).turn(
      [
        [0, 0],
        [1.3, 0],
        [1.3, 0.05],
        [0, 0.05],
      ],
      72,
      0.02,
    );
    k.mat(MAT.dark);
    for (let i = 0; i < 60; i++) {
      const b = i % 5 === 0;
      k.push()
        .ry((i / 60) * TAU)
        .move(0, 0.052, b ? 1.2 : 1.225)
        .box(b ? 0.022 : 0.009, 0.004, b ? 0.12 : 0.06, 0, false)
        .pop();
    }
    k.mat(MAT.brass).at(0, 0.05, 0, (q) => q.pipe(0.62, 0.03, 0.012, 48, 0.004));
  },
  'bell.post': (k) => {
    k.mat(MAT.brass).turn(
      [
        [0, 0],
        [0.34, 0],
        [0.34, 0.05],
        [0.16, 0.12],
        [0.1, 0.24],
        [0.1, 0.46],
        [0, 0.46],
      ],
      32,
      0.02,
    );
  },
  'bell.bell': (k) => {
    k.mat(MAT.bronze).turn(
      [
        [0.4, 0],
        [0.47, 0],
        [0.45, 0.07],
        [0.36, 0.2],
        [0.31, 0.4],
        [0.28, 0.54],
        [0.16, 0.63],
        [0, 0.65],
      ],
      40,
      0.018,
    );
    k.mat(MAT.soot).turn(
      [
        [0.28, 0.4],
        [0.42, 0.01],
      ],
      40,
      0,
    );
    k.mat(MAT.gold);
    for (const [y, r] of [
      [0.1, 0.435],
      [0.42, 0.312],
    ])
      k.at(0, y, 0, (q) => q.pipe(r + 0.012, 0.03, 0.025, 40, 0.006));
    k.mat(MAT.brass).at(0, 0.64, 0, (q) => q.cyl(0.05, 0.08, 16, 0.01));
    k.push()
      .move(0, 0.77, 0)
      .rx(Math.PI / 2)
      .torus(0.07, 0.022, 20, 8)
      .pop();
  },
  'bell.arm': (k) => {
    k.mat(MAT.brass).bend(
      [
        [0, 0, 1.38],
        [0, 0.4, 1.5],
        [0, 0.75, 1.34],
        [0, 0.82, 1.12],
      ],
      0.035,
      10,
    );
    k.at(0, 0, 1.38, (q) => q.cyl(0.1, 0.05, 20, 0.012));
    k.mat(MAT.dark)
      .push()
      .move(0, 0.82, 1.12)
      .rx(1.2)
      .turn(
        [
          [0, 0],
          [0.05, 0],
          [0.13, -0.16],
          [0.11, -0.16],
          [0, -0.04],
        ],
        20,
        0.005,
      )
      .pop();
  },
  'bell.pin': (k) => {
    k.mat(MAT.gold).turn(
      [
        [0, 0],
        [0.05, 0],
        [0.042, 0.045],
        [0, 0.07],
      ],
      14,
      0.01,
    );
  },
  'bell.line': (k) => {
    k.mat({ c: 0x120a02, m: 0, r: 0.6, p: P.plain })
      .push()
      .rx(Math.PI / 2)
      .box(0.03, 1, 0.012, 0, false)
      .pop();
  },
  'bell.cradle': (k) => {
    k.mat(MAT.brass).box(0.5, 0.05, 0.42, 0.02);
    for (const s of [-1, 1]) k.at(s * 0.23, 0.04, 0, (q) => q.box(0.035, 0.09, 0.42, 0.01));
  },

  /* ---- lamp ---- */
  source: (k) => {
    k.mat(MAT.stone).turn(
      [
        [0, 0],
        [0.92, 0],
        [0.92, 0.16],
        [0.74, 0.24],
        [0, 0.24],
      ],
      8,
      0.04,
    );
    k.mat(MAT.brass).at(0, 0.24, 0, (q) =>
      q.turn(
        [
          [0, 0],
          [0.6, 0],
          [0.6, 0.1],
          [0.46, 0.18],
          [0, 0.18],
        ],
        8,
        0.03,
      ),
    );
    for (let i = 0; i < 8; i++)
      k.push()
        .ry(((i + 0.5) / 8) * TAU)
        .move(0, 0.4, 0.455)
        .box(0.05, 0.92, 0.05, 0.012)
        .pop();
    k.at(0, 1.3, 0, (q) =>
      q.turn(
        [
          [0, 0],
          [0.56, 0],
          [0.58, 0.07],
          [0.3, 0.34],
          [0.14, 0.42],
          [0.12, 0.52],
          [0, 0.6],
        ],
        8,
        0.03,
      ),
    );
    k.at(0, 1.98, 0, (q) => q.ball(0.09, 14, 10));
  },
  'source.core': (k) => {
    k.mat(glow(0xffd28a, 1)).at(0, 0.44, 0, (q) =>
      q.turn(
        [
          [0, 0],
          [0.38, 0],
          [0.38, 0.84],
          [0, 0.84],
        ],
        8,
        0.02,
      ),
    );
  },
  'dome.base': (k) => {
    k.mat(MAT.wood).turn(
      [
        [0, 0],
        [0.98, 0],
        [0.98, 0.12],
        [0.88, 0.2],
        [0.94, 0.28],
        [0, 0.28],
      ],
      48,
      0.035,
    );
    k.mat(MAT.brass).at(0, 0.26, 0, (q) => q.pipe(0.92, 0.09, 0.06, 48, 0.015));
    k.at(0, 1.72, 0, (q) => q.ball(0.05, 12, 8));
  },
  'dome.escape': (k) => {
    k.mat({ c: 0x86a63f, m: 0, r: 0.9, p: P.stone }).at(0, 0.3, 0, (q) =>
      q.turn(
        [
          [0.82, 0],
          [0.7, 0.12],
          [0.36, 0.3],
          [0, 0.36],
        ],
        32,
        0,
      ),
    );
    k.mat({ c: 0x4f7a34, m: 0, r: 0.9, p: P.stone });
    for (const [x, z, s] of [
      [-0.3, 0.1, 1],
      [0.24, -0.2, 0.8],
      [0.3, 0.3, 0.6],
    ]) {
      k.at(x, 0.62 + s * 0.12, z, (q) => q.ball(0.17 * s, 12, 8));
      k.at(x, 0.5, z, (q) => q.cyl(0.03, 0.2, 8, 0));
    }
  },
  'dome.bellows': (k) => {
    k.mat({ c: 0x6d8078, m: 0, r: 0.9, p: P.stone });
    for (const [x, z, r, h] of [
      [0, -0.1, 0.5, 0.95],
      [-0.36, 0.2, 0.36, 0.6],
      [0.38, 0.12, 0.38, 0.7],
    ])
      k.at(x, 0.28, z, (q) =>
        q.turn(
          [
            [r, 0],
            [r * 0.55, h * 0.45],
            [0, h],
          ],
          7,
          0,
        ),
      );
    k.mat({ c: 0xeef4f4, m: 0, r: 0.9, p: P.plain }).at(0, 0.98, -0.1, (q) =>
      q.turn(
        [
          [0.15, 0],
          [0, 0.27],
        ],
        7,
        0,
      ),
    );
  },
  'dome.lens': (k) => {
    k.mat({ c: 0x2f8fa0, m: 0.1, r: 0.12, p: P.plain }).at(0, 0.3, 0, (q) =>
      q.turn(
        [
          [0.84, 0],
          [0.84, 0.14],
          [0, 0.16],
        ],
        40,
        0.02,
      ),
    );
    k.mat({ c: 0xc9b58a, m: 0, r: 0.9, p: P.stone }).at(0.1, 0.42, 0, (q) =>
      q.turn(
        [
          [0.34, 0],
          [0.2, 0.12],
          [0, 0.14],
        ],
        18,
        0,
      ),
    );
    k.mat(MAT.white).at(0.1, 0.54, 0, (q) => q.cyl(0.09, 0.5, 14, 0.01, 0.065));
    k.mat(enamel(0xb23a34)).at(0.1, 0.7, 0, (q) => q.cyl(0.085, 0.1, 14, 0.005));
    k.mat(glow(0xffe0a0, 6)).at(0.1, 1.04, 0, (q) => q.cyl(0.05, 0.08, 12, 0));
    k.mat(enamel(0xb23a34)).at(0.1, 1.12, 0, (q) =>
      q.turn(
        [
          [0.09, 0],
          [0, 0.1],
        ],
        14,
        0,
      ),
    );
  },

  'dome.glass': (k) => {
    k.mat(MAT.brass).pipe(0.88, 0.05, 0.03, 48, 0.01);
  },

  /* ---- fork, ports ---- */
  fork: (k) => {
    k.mat(MAT.dark).turn(
      [
        [0, 0.02],
        [0.3, 0.02],
        [0.44, 0.24],
        [0.44, 0.33],
        [0, 0.33],
      ],
      36,
      0.02,
    );
    k.mat(MAT.brass).at(0, 0.3, 0, (q) => q.pipe(0.45, 0.06, 0.05, 36, 0.012));
    k.mat(MAT.steel).at(0, 0.33, 0, (q) =>
      q.turn(
        [
          [0.38, 0],
          [0.38, 0.015],
          [0, 0.015],
        ],
        36,
        0.005,
      ),
    );
  },
  'fork.vane': (k) => {
    k.mat(MAT.brass).slab(
      [
        [-0.17, 0.05],
        [0.12, 0.05],
        [0.12, 0.12],
        [0.31, 0],
        [0.12, -0.12],
        [0.12, -0.05],
        [-0.17, -0.05],
      ]
        .map(([x, z]): P2 => [z, x])
        .reverse() as P2[],
      0.035,
      0.01,
    );
    k.mat(MAT.dark).cyl(0.075, 0.06, 18, 0.015);
  },
  hood: (k) => {
    const o: P2[] = [[0.42, 0]];
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI;
      o.push([Math.cos(a) * 0.42, 0.46 + Math.sin(a) * 0.36]);
    }
    o.push([-0.42, 0]);
    k.mat(MAT.iron).push().move(0, 0.02, 0.02).plate(o, 0.34, 0.03).pop();
    k.mat(MAT.brass);
    const q: P2[] = [];
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI;
      q.push([Math.cos(a) * 0.435, 0.48 + Math.sin(a) * 0.375]);
    }
    for (let i = 0; i < 14; i++) {
      const [a, b] = [q[i], q[i + 1]],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      k.push()
        .move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.165)
        .rz(Math.atan2(b[1] - a[1], b[0] - a[0]))
        .box(l * 1.06, 0.035, 0.06, 0.01, false)
        .pop();
    }
    /* its back, which is as big as a church door from inside a box: a rim, rivets and a wheel */
    for (let i = 0; i < 14; i++) {
      const [a, b] = [q[i], q[i + 1]],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        f = 0.79,
        mx = (a[0] + b[0]) / 2,
        my = (a[1] + b[1]) / 2;
      k.push()
        .move(mx * f, 0.48 + (my - 0.48) * f, -0.157)
        .rz(Math.atan2(b[1] - a[1], b[0] - a[0]))
        .box(l * f * 1.05, 0.016, 0.016, 0.003, false)
        .pop();
      if (i % 2)
        k.push()
          .move(mx * 0.865, 0.48 + (my - 0.48) * 0.865, -0.152)
          .rx(-Math.PI / 2)
          .cyl(0.012, 0.012, 8, 0.003)
          .pop();
    }
    for (const s of [-1, 1]) {
      k.push()
        .move(s * 0.343, 0.27, -0.157)
        .box(0.016, 0.42, 0.016, 0.003, false)
        .pop();
      for (let i = 0; i < 4; i++)
        k.push()
          .move(s * 0.375, 0.1 + i * 0.11, -0.152)
          .rx(-Math.PI / 2)
          .cyl(0.011, 0.012, 8, 0.003)
          .pop();
    }
    k.push()
      .move(0, 0.56, -0.152)
      .rx(-Math.PI / 2)
      .wheel(0.11, 0.022, 6, 0.016)
      .pop();
    k.push().move(0, 0.3, -0.155).box(0.3, 0.075, 0.014, 0.004, false).pop();
    k.mat(MAT.soot);
    const inn: P2[] = [[0.33, 0.3]];
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI;
      inn.push([Math.cos(a) * 0.33, 0.46 + Math.sin(a) * 0.27]);
    }
    inn.push([-0.33, 0.3]);
    k.push().move(0, 0.02, 0.195).plate(inn, 0.02, 0).pop();
    k.mat(MAT.leather);
    for (let i = 0; i < 5; i++)
      k.push()
        .move(-0.26 + i * 0.13, 0.68 - Math.abs(i - 2) * 0.03, 0.212)
        .box(0.115, 0.2, 0.012, 0.004, false)
        .pop();
  },
  term: (k) => {
    k.mat(MAT.iron).at(0, 0.02, 0, (q) => q.box(0.96, 0.9, 0.62, 0.05));
    k.mat(MAT.brass)
      .push()
      .move(0, 0.5, 0.3)
      .rx(Math.PI / 2)
      .pipe(0.42, 0.1, 0.06, 36, 0.015)
      .pop();
    k.mat(MAT.soot)
      .push()
      .move(0, 0.5, 0.31)
      .rx(Math.PI / 2)
      .cyl(0.32, 0.012, 32, 0)
      .pop();
  },
  needle: (k) => {
    k.mat(enamel(0xc8372d)).at(0, 0.05, 0, (q) => q.box(0.016, 0.14, 0.008, 0, false));
    k.mat(MAT.dark)
      .push()
      .rx(Math.PI / 2)
      .cyl(0.02, 0.012, 10, 0)
      .pop();
  },

  /* ---- the box ---- */
  box: (k) => box(k, 5, 3, 0.4),
  'box.gold': (k) => box(k, 13, 8, 0.5),
};
function box(k: Kit, w: number, d: number, h: number) {
  const t = w > 8 ? 0.2 : 0.14;
  k.mat(MAT.wood).box(w, 0.1, d, 0.03);
  for (const s of [-1, 1]) {
    k.at(0, 0.02, s * (d / 2 - t / 2), (q) => q.box(w, h, t, 0.03));
    k.at(s * (w / 2 - t / 2), 0.02, 0, (q) => q.box(t, h, d - t * 2, 0.03));
  }
  k.mat(MAT.brass);
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    k.at(x * (w / 2 - 0.16), 0.04, z * (d / 2 - 0.16), (q) => q.box(0.36, h + 0.02, 0.36, 0.03));
  }
  for (const s of [-1, 1]) {
    k.at(0, h + 0.02, s * (d / 2 - t / 2), (q) => q.box(w - 0.6, 0.03, t * 0.45, 0.01));
    k.at(s * (w / 2 - t / 2), h + 0.02, 0, (q) => q.box(t * 0.45, 0.03, d - 0.6, 0.01));
  }
  k.mat(MAT.brass).at(0, 0.24, d / 2 + 0.005, (q) => q.box(w > 8 ? 1.6 : 0.9, 0.16, 0.03, 0.012, false));
}

/* --------------------------------------------------------------------------- items */

const I: Record<ItemId, (k: Kit) => void> = {
  ore: (k) => {
    k.mat({ c: 0x8d6852, m: 0.25, r: 0.75, p: P.stone }).at(0, 0.13, 0, (q) =>
      q.scale(1, 0.85, 0.9).add(new THREE.IcosahedronGeometry(0.165, 1), 0.16, 3, true),
    );
    k.mat({ c: 0xb7744c, m: 0.6, r: 0.4, p: P.cast }).at(0.09, 0.09, 0.07, (q) =>
      q.add(new THREE.IcosahedronGeometry(0.07, 0), 0.1, 5, true),
    );
  },
  cuore: (k) => {
    k.mat({ c: 0x4f8d78, m: 0.2, r: 0.62, p: P.stone }).at(0, 0.13, 0, (q) =>
      q.scale(1, 0.85, 0.9).add(new THREE.IcosahedronGeometry(0.165, 1), 0.18, 8, true),
    );
    k.mat({ c: 0xd07a4a, m: 0.9, r: 0.35, p: P.cast }).at(-0.08, 0.13, 0.08, (q) =>
      q.add(new THREE.IcosahedronGeometry(0.075, 0), 0.1, 5, true),
    );
  },
  ingot: (k) => ingot(k, { c: 0xc4ccd4, m: 0.62, r: 0.32, p: P.brushed }),
  cuingot: (k) => ingot(k, { c: 0xe08455, m: 0.7, r: 0.3, p: P.brass }),
  plate: (k) => {
    k.mat({ c: 0x8fb9da, m: 0.9, r: 0.24, p: P.brushed }).box(0.38, 0.05, 0.38, 0.015);
    k.at(0, 0.055, 0, (q) => q.box(0.38, 0.05, 0.38, 0.015));
    k.mat(MAT.brass).bolts(
      [
        [-0.14, -0.14],
        [0.14, -0.14],
        [-0.14, 0.14],
        [0.14, 0.14],
      ],
      0.105,
      0.026,
    );
  },
  rod: (k) => {
    k.mat({ c: 0xe0c589, m: 1, r: 0.26, p: P.brass });
    for (const [x, y] of [
      [-0.075, 0.06],
      [0.075, 0.06],
      [0, 0.17],
    ])
      k.push().move(x, y, 0).axle(0.06, 0.44, 14, 0.012).pop();
  },
  screw: (k) => {
    k.mat({ c: 0x8fa3f2, m: 1, r: 0.22, p: P.plain }).turn(
      [
        [0, 0],
        [0.05, 0.05],
        [0.06, 0.24],
      ],
      12,
      0.005,
    );
    for (let i = 0; i < 4; i++) k.at(0, 0.075 + i * 0.045, 0, (q) => q.torus(0.066, 0.014, 14, 5));
    k.at(0, 0.24, 0, (q) => q.gear(0.13, 6, 0.07, 0, 0.018));
  },
  pipe: (k) => {
    k.mat({ c: 0xf0a071, m: 1, r: 0.2, p: P.brass })
      .push()
      .move(0, 0.12, 0)
      .rx(Math.PI / 2)
      .move(0, -0.21, 0)
      .pipe(0.115, 0.028, 0.42, 20, 0.01)
      .pop();
    k.mat(MAT.copper);
    for (const z of [-0.18, 0.18])
      k.push()
        .move(0, 0.12, z)
        .rx(Math.PI / 2)
        .move(0, -0.025, 0)
        .pipe(0.135, 0.03, 0.05, 20, 0.008)
        .pop();
  },
  escape: (k) => {
    k.mat(MAT.gold).at(0, 0.02, 0, (q) => q.gear(0.2, 15, 0.045, 0.05, 0.05));
    k.mat(MAT.blued).at(0, 0.075, -0.06, (q) =>
      q.slab(
        [
          [-0.2, 0.02],
          [-0.16, 0.1],
          [-0.11, 0.04],
          [0, -0.02],
          [0.11, 0.04],
          [0.16, 0.1],
          [0.2, 0.02],
          [0.05, -0.09],
          [-0.05, -0.09],
        ] as P2[],
        0.035,
        0.008,
      ),
    );
    k.mat(enamel(0xd23a55, 0.1)).at(0, 0.07, 0, (q) => q.cyl(0.035, 0.05, 12, 0.012));
  },
  bellows: (k) => {
    k.mat({ c: 0x9a4a34, m: 0, r: 0.7, p: P.leather });
    for (let i = 0; i < 4; i++)
      k.at(0, 0.045 + i * 0.05, 0, (q) =>
        q.turn(
          [
            [0.09, 0],
            [0.165, 0.025],
            [0.09, 0.05],
          ],
          18,
          0,
        ),
      );
    k.mat(MAT.wood).cyl(0.17, 0.045, 20, 0.012);
    k.at(0, 0.245, 0, (q) => q.cyl(0.15, 0.04, 20, 0.012));
    k.mat(MAT.brass).push().move(0, 0.05, 0.17).axle(0.035, 0.16, 10, 0.01).pop();
  },
  sand: (k) => {
    k.mat({ c: 0xe6cf9a, m: 0, r: 0.95, p: P.stone }).at(0, 0.05, 0, (q) =>
      q.turn(
        [
          [0.185, 0],
          [0.15, 0.07],
          [0.06, 0.16],
          [0, 0.18],
        ],
        18,
        0,
      ),
    );
    k.mat(MAT.oak).turn(
      [
        [0, 0],
        [0.19, 0],
        [0.215, 0.07],
        [0.185, 0.07],
      ],
      18,
      0.01,
    );
  },
  glass: (k) => {
    k.mat({ c: 0x9ff0e6, m: 0.05, r: 0.03, p: P.glassy }).at(0, 0.02, 0, (q) => q.box(0.34, 0.07, 0.34, 0.03));
    k.at(0, 0.1, 0, (q) => q.box(0.34, 0.07, 0.34, 0.03));
    k.at(0, 0.18, 0, (q) => q.box(0.34, 0.07, 0.34, 0.03));
  },
  slag: (k) => {
    k.mat({ c: 0x4b4256, m: 0.35, r: 0.3, p: P.cast }).at(0, 0.12, 0, (q) =>
      q.scale(1, 0.8, 1).add(new THREE.OctahedronGeometry(0.18, 1), 0.28, 13, true),
    );
  },
  lens: (k) => {
    k.mat({ c: 0xa9dcff, m: 0.1, r: 0.02, p: P.glassy })
      .push()
      .move(0, 0.2, 0)
      .rx(1.15)
      .turn(
        [
          [0, -0.05],
          [0.09, -0.04],
          [0.165, 0],
          [0.09, 0.04],
          [0, 0.05],
        ],
        28,
        0,
      )
      .pop();
    k.mat(MAT.brass).push().move(0, 0.2, 0).rx(1.15).torus(0.17, 0.024, 28, 8).pop();
    k.box(0.16, 0.04, 0.16, 0.012);
  },
  light: (k) => {
    k.mat(glow(0xffd58e, 5.5)).at(0, 0.17, 0, (q) => q.ball(0.115, 16, 12));
    k.mat(MAT.brass).turn(
      [
        [0, 0],
        [0.1, 0],
        [0.1, 0.03],
        [0.06, 0.06],
        [0, 0.06],
      ],
      16,
      0.01,
    );
    k.at(0, 0.17, 0, (q) => q.push().rx(0.5).torus(0.16, 0.012, 28, 6).pop());
  },
  memory: (k) => {
    k.mat({ c: 0xcdb0ff, m: 0, r: 0.04, p: P.glassy }).at(0, 0.21, 0, (q) => q.ball(0.15, 20, 14));
    k.mat(glow(0xe0c4ff, 3.2)).at(0, 0.19, 0, (q) => q.ball(0.06, 12, 8));
    k.mat(MAT.gold).turn(
      [
        [0, 0],
        [0.13, 0],
        [0.13, 0.03],
        [0.09, 0.08],
        [0, 0.08],
      ],
      18,
      0.012,
    );
    k.at(0, 0.21, 0, (q) => q.torus(0.155, 0.01, 28, 6));
  },
};
function ingot(k: Kit, m: any) {
  const w = 0.2,
    d = 0.14,
    W = 0.15,
    D = 0.095,
    h = 0.15;
  k.mat(m);
  const a = [
      [-w, 0, -d],
      [w, 0, -d],
      [w, 0, d],
      [-w, 0, d],
    ],
    b = [
      [-W, h, -D],
      [W, h, -D],
      [W, h, D],
      [-W, h, D],
    ];
  k.tri([b[0], b[3], b[2]]).tri([b[0], b[2], b[1]]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    k.tri([a[j], a[i], b[i]]).tri([a[j], b[i], b[j]]);
  }
  k.at(0, h - 0.005, 0, (q) => q.box(0.16, 0.014, 0.07, 0.005));
}

const cache = new Map<string, THREE.BufferGeometry>();
export function partGeo(key: string): THREE.BufferGeometry | null {
  let g = cache.get(key);
  if (!g) {
    const f = key.startsWith('item.') ? I[key.slice(5) as ItemId] : G[key];
    if (!f) return null;
    g = make(f);
    cache.set(key, g);
  }
  return g;
}
export const partKeys = () => [...Object.keys(G), ...Object.keys(I).map((i) => 'item.' + i)];

/* --------------------------------------------------------------------------- motion */

export interface Anim {
  t: number; // seconds
  ph: number; // 0..1 through the current stroke
  since: number; // seconds since the last one
  period: number;
  run: number; // 0..1, smoothed
  spin: number; // radians, accumulated while running
  seed: number;
  f: number;
  item?: ItemId | null; // what it makes
  rim?: number;
  r?: number;
  g?: number;
  b?: number;
  heat?: number;
  strokes?: number;
}
const T = new THREE.Matrix4(),
  Q = new THREE.Matrix4(),
  Q2 = new THREE.Matrix4(),
  V0 = new THREE.Vector3(),
  V1 = new THREE.Vector3();
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (t: number) => {
  t = clamp(t);
  return t * t * (3 - 2 * t);
};
/** 0 raised, 1 struck. Lifts slowly, waits, falls on the beat, and bounces a little. */
export function blow(a: Anim, fall = 0.1, lift = 0.5): number {
  const P = Math.max(0.2, a.period),
    down = clamp((a.ph - (1 - Math.min(0.3, fall / P))) / Math.min(0.3, fall / P));
  const up = clamp(a.since / Math.min(lift, P * 0.55)),
    rest = 1 - ease(up);
  return Math.max(down * down, rest * (1 - 0.12 * Math.sin(clamp(a.since / 0.16) * Math.PI)));
}
const flashOf = (a: Anim, k = 7) => Math.exp(-Math.max(0, a.since) * k) * (a.since < 90 ? 1 : 0);

function needle(d: Batch, base: THREE.Matrix4, a: Anim, x: number, y: number, z: number, rx = 0, ry = 0) {
  const v = -2.2 + 4.4 * clamp(a.run * a.f + Math.sin(a.t * 23 + a.seed) * 0.008 * a.run);
  local(T, base, x, y, z, rx, ry, 0);
  local(Q, T, 0, 0, 0.064, 0, 0, -v);
  d.draw('needle', Q, 1, 1, 1, 1, 0, a.rim || 0);
}
/** two-bone arm from a shoulder to a hand */
function arm(d: Batch, base: THREE.Matrix4, sx: number, sy: number, sz: number, hx: number, hy: number, hz: number, rim: number) {
  const L1 = 0.8,
    L2 = 0.72,
    dx = hx - sx,
    dz = hz - sz,
    dy = hy - sy,
    yaw = Math.atan2(-dz, dx),
    flat = Math.hypot(dx, dz),
    D = Math.min(L1 + L2 - 0.01, Math.hypot(flat, dy));
  const a0 = Math.atan2(dy, flat),
    a1 = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1)),
    a2 = Math.acos(clamp((L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2), -1, 1));
  local(T, base, sx, sy, sz, 0, yaw, 0);
  local(Q, T, 0, 0, 0, 0, 0, a0 + a1);
  d.draw('arm.upper', Q, 1, 1, 1, 1, 0, rim);
  local(Q2, Q, L1, 0, 0, 0, 0, a2 - Math.PI);
  d.draw('arm.fore', Q2, 1, 1, 1, 1, 0, rim);
  local(T, base, hx, hy - 0.04, hz, 0, yaw, 0);
  d.draw('arm.grip', T, 1, 1, 1, 1, 0, rim);
}

/** Draw one machine as it is at this instant. */
export function drawMachine(d: Batch, type: MachineType, m: THREE.Matrix4, a: Anim) {
  const rim = a.rim || 0,
    r = a.r ?? 1,
    g = a.g ?? 1,
    b = a.b ?? 1,
    body = (k: string) => d.draw(k, m, r, g, b, 1, 0, rim);
  /* anything working hard trembles; a starved one shudders */
  switch (type) {
    case 'drill': {
      body('drill');
      const y = 0.28 - 0.34 * blow(a, 0.16, 0.5);
      local(Q, m, 0, y + 0.16, 0, 0, a.spin * 5.2, 0);
      d.draw('drill.bit', Q, 1, 1, 1, 1, 0, rim);
      local(Q, m, 0, 1.28, -0.53, 0.0, 0, a.spin * 1.6);
      d.draw('drill.wheel', Q, 1, 1, 1, 1, 0, rim);
      needle(d, m, a, 0, 1.96, 0.42, -0.1);
      break;
    }
    case 'furnace': {
      body('furnace');
      const h =
        (0.36 + 0.24 * a.run + 0.04 * Math.sin(a.t * 9 + a.seed) * Math.sin(a.t * 5.3) + 0.2 * flashOf(a, 4)) *
        (a.run > 0.02 ? 1 : 0.6);
      d.draw('furnace.core', m, 1, 1, 1, 1, h, 0);
      break;
    }
    case 'press': {
      body('press');
      const y = 1.12 - 0.42 * blow(a, 0.09, 0.62);
      local(Q, m, 0, y, 0);
      d.draw('press.ram', Q, 1, 1, 1, 1, 0, rim);
      local(Q, m, -0.55, 1.3, 0, a.spin * 1.4, 0, 0);
      d.draw('press.wheel', Q, 1, 1, 1, 1, 0, rim);
      needle(d, m, a, 0, 1.9, 1.19);
      needle(d, m, a, 0.44, 1.9, 0, 0, Math.PI / 2);
      break;
    }
    case 'mill': {
      body('mill');
      for (const s of [0, 1]) {
        local(Q, m, 0, s ? 1.16 : 0.62, 0, 0, 0, (s ? 1 : -1) * a.spin * 2.2);
        d.draw('mill.roll', Q, 1, 1, 1, 1, 0, rim);
        local(Q, m, 0, s ? 1.2 : 0.62, 0.86, 0, 0, (s ? 1 : -1) * a.spin * 2.2 + (s ? 0.2 : 0));
        d.draw('mill.gear', Q, 1, 1, 1, 1, 0, rim);
      }
      const cu = a.item === 'pipe',
        x = -0.5 + (a.run > 0.02 ? a.ph : 0) * 0.7;
      local(Q, m, x, 0.89, 0);
      d.draw('mill.bar', Q, cu ? 1.25 : 1.05, cu ? 0.7 : 0.95, cu ? 0.45 : 0.75, 1, 0.34 * a.run * (1 - a.ph * 0.6), rim);
      needle(d, m, a, 0, 1.42, 0.745, -0.05);
      break;
    }
    case 'lathe': {
      body('lathe');
      local(Q, m, -0.27, 0.86, 0, a.spin * 11, 0, 0);
      d.draw('lathe.chuck', Q, 1, 1, 1, 1, 0, rim);
      local(Q, m, 0.12, 0.86, 0, a.spin * 11, 0, 0);
      d.draw('lathe.work', Q, 1, 1, 1, 1, 0.1 * a.run, rim);
      local(Q, m, 0.42 - 0.52 * (a.run > 0.02 ? 0.5 - 0.5 * Math.cos(a.ph * TAU) : 0), 0.86, 0);
      d.draw('lathe.tool', Q, 1, 1, 1, 1, 0, rim);
      needle(d, m, a, -0.58, 0.94, 0.33);
      break;
    }
    case 'bench': {
      body('bench');
      const st = a.strokes || 0,
        k = st + ease(clamp(a.since / 0.5)) - 1,
        ang = -(k * Math.PI) / 3;
      local(Q, m, 0, 0.7, 0, 0, ang, 0);
      d.draw('bench.plate', Q, 1, 1, 1, 1, 0, rim);
      local(Q, m, 0, 1.36 - 0.3 * blow(a, 0.12, 0.5), 0);
      d.draw('bench.head', Q, 1, 1, 1, 1, 0, rim);
      for (const s of [-1, 1]) {
        const n = a.period > 3 ? 3 : 1,
          u = a.run > 0.01 ? (a.ph * n + (s > 0 ? 0.5 : 0)) % 1 : 0.2,
          go = ease(clamp(u * 2.4)) - ease(clamp((u - 0.5) * 2.4)),
          lift = Math.sin(clamp(u * 2) * Math.PI) * 0.2 + Math.sin(clamp((u - 0.5) * 2) * Math.PI) * 0.2;
        arm(d, m, s * 0.98, 0.95, -1.42, s * (1.12 - 0.9 * go), 0.92 + lift, 0.02 - 0.14 * go, rim);
      }
      if (a.item) {
        const q = clamp((a.ph - 0.25) / 0.7);
        if (q > 0 && a.run > 0.01) {
          local(Q, m, 0, 0.775, 0, 0, a.t * 0.6, 0, 1.7 * ease(q));
          d.draw('item.' + a.item, Q);
        }
      }
      needle(d, m, a, 0, 0.48, 1.115, -0.12);
      break;
    }
    case 'crucible': {
      body('crucible');
      const tip = Math.max(ease((a.ph - 0.8) / 0.2) * (a.run > 0.02 ? 1 : 0), 1 - ease(a.since / Math.min(0.7, a.period * 0.5))),
        ang = 0.1 * Math.sin(a.t * 1.3 + a.seed) * a.run * (1 - tip) + tip * 0.95;
      local(Q, m, 0, 1.32, -0.18, ang, 0, 0);
      d.draw('crucible.pot', Q, 1, 1, 1, 1, 0, rim);
      d.draw('crucible.melt', Q, 1, 1, 1, 1, 0.44 + 0.2 * a.run + 0.03 * Math.sin(a.t * 6), 0);
      d.draw('crucible.fire', m, 1, 1, 1, 1, 0.26 + 0.24 * a.run + 0.05 * Math.sin(a.t * 11 + a.seed) * a.run, 0);
      if (tip > 0.35) {
        const w = (tip - 0.35) / 0.65,
          y1 = 1.32 + 0.3 * Math.cos(ang) - 0.72 * Math.sin(ang) + 0.1,
          z1 = -0.18 + 0.72 * Math.cos(ang) + 0.3 * Math.sin(ang) + 0.1;
        local(Q, m, 0, 0.42, z1 + 0.05, 0, 0, 0, w, y1 - 0.42, w);
        d.draw('crucible.pour', Q, 1, 1, 1, 1, 0.74, 0);
      }
      needle(d, m, a, 1.25, 0.95, -0.18, 0, Math.PI / 2);
      needle(d, m, a, -0.45, 0.3, 1.365);
      break;
    }
    case 'tumbler': {
      body('tumbler');
      local(Q, m, 0, 0.86, 0, a.spin * 1.7, 0, 0);
      d.draw('tumbler.drum', Q, 1, 1, 1, 1, 0, rim);
      needle(d, m, a, 0.81, 0.62, 0.32, 0, Math.PI / 2);
      break;
    }
    case 'loom': {
      body('loom');
      const y = 1.28;
      for (const [key, sp, ax] of [
        ['loom.ring', 0.7, 0.35],
        ['loom.ring2', -1.1, 1.2],
      ] as const) {
        local(Q, m, 0, y, 0, ax + a.spin * sp * 0.4, a.spin * sp, 0);
        d.draw(key, Q, 1, 1, 1, 1, 0, rim);
      }
      const gr = a.run > 0.01 ? ease(a.ph) : 0;
      local(Q, m, 0, y - 0.38 * (0.4 + gr), 0, 0, a.t * 0.5, 0, 0.6 + 1.9 * gr);
      if (gr > 0.01) d.draw('item.memory', Q, 1, 1, 1, 1, 0, 0, 0.4 * flashOf(a, 3));
      const col = [
        [1, 0.72, 0.25],
        [1, 0.36, 0.2],
        [0.45, 0.8, 1],
      ];
      for (let i = 0; i < 3; i++) {
        const q = (i / 3) * TAU + Math.PI / 3,
          sx = Math.sin(q) * 1.27,
          sz = Math.cos(q) * 1.27,
          sy = 1.0 + 0.12 * Math.sin(a.t * 3 + i);
        thread(d, m, sx, sy, sz, 0, y, 0, col[i], 0.35 + 1.6 * a.run);
      }
      break;
    }
    case 'bell':
      break;
    case 'source': {
      body('source');
      d.draw('source.core', m, 1, 1, 1, 1, 0, rim, 2.4 + 0.3 * Math.sin(a.t * 3.1 + a.seed) + 2 * flashOf(a, 6));
      break;
    }
  }
}
function thread(
  d: Batch,
  m: THREE.Matrix4,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  c: number[],
  e: number,
) {
  V0.set(x0, y0, z0);
  V1.set(x1, y1, z1);
  const dx = x1 - x0,
    dy = y1 - y0,
    dz = z1 - z0,
    l = Math.hypot(dx, dy, dz);
  local(Q, m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, -Math.asin(dy / l), Math.atan2(dx, dz), 0, 1, 1, l);
  d.draw('loom.thread', Q, c[0] * 8, c[1] * 8, c[2] * 8, 1, 0, 0, e);
}
