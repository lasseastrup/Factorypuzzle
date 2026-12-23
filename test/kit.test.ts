/* Solids have to be solid. A missing strip of faces is easy to overlook when a thing stands on it. */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Kit } from '../src/render/kit.ts';

/** Every edge of a closed surface is shared by two faces that run along it in opposite directions, and it holds some
    volume on the inside, not the outside. */
function closed(g: THREE.BufferGeometry) {
  const p = g.attributes.position,
    ix = g.index!,
    key = (i: number) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e4)).join(),
    edges = new Map<string, number>();
  let vol = 0;
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  for (let t = 0; t < ix.count; t += 3) {
    const v = [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)],
      k = v.map(key);
    if (k[0] === k[1] || k[1] === k[2] || k[2] === k[0]) continue;
    for (let e = 0; e < 3; e++) {
      const [m, n] = [k[e], k[(e + 1) % 3]],
        s = m < n ? 1 : -1,
        id = m < n ? m + '|' + n : n + '|' + m;
      edges.set(id, (edges.get(id) || 0) + s);
    }
    a.fromBufferAttribute(p, v[0]);
    b.fromBufferAttribute(p, v[1]);
    c.fromBufferAttribute(p, v[2]);
    vol += a.dot(b.cross(c)) / 6;
  }
  return { open: [...edges.values()].filter((n) => n !== 0).length, vol };
}
const made = (f: (k: Kit) => unknown) => {
  const k = new Kit();
  k.mat({ c: 0x888888, m: 0, r: 1 });
  f(k);
  return closed(k.geo());
};
const L: [number, number][] = [
  [0, 0],
  [0, 2],
  [1, 2],
  [1, 1],
  [2, 1],
  [2, 0],
];

describe('the solids everything is made of', () => {
  const things: [string, (k: Kit) => unknown, number][] = [
    ['a box', (k) => k.box(1, 2, 3, 0.05), 6],
    ['a sharp box', (k) => k.box(1, 2, 3, 0), 6],
    ['a slab', (k) => k.slab(L, 0.5, 0.05), 1.5],
    ['a sharp slab', (k) => k.slab(L, 0.5, 0), 1.5],
    [
      'an upright plate',
      (k) =>
        k.plate(
          [
            [0, 0],
            [2, 0],
            [2, 1],
            [0, 1],
          ],
          0.4,
          0.03,
        ),
      0.8,
    ],
    ['a cylinder', (k) => k.cyl(1, 2, 48, 0.02), Math.PI * 2],
    ['a ball', (k) => k.ball(1, 32, 24), (4 / 3) * Math.PI],
    ['a gear', (k) => k.gear(1, 12, 0.3, 0), 0.85],
    [
      'a bent pipe',
      (k) =>
        k.bend(
          [
            [0, 0, 0],
            [0, 1, 0],
            [1, 1, 0],
          ],
          0.1,
          24,
          24,
        ),
      0.063,
    ],
    ['a wheel', (k) => k.wheel(1, 0.2), 0.28],
    ['a torus', (k) => k.torus(1, 0.1, 48, 16), 0.19],
  ];
  for (const [name, f, want] of things)
    test(name + ' is closed, and the right way out', () => {
      const { open, vol } = made(f);
      assert.equal(open, 0, `${open} edges with a face on only one side`);
      assert.ok(vol > 0 && Math.abs(vol / want - 1) < 0.12, `holds ${vol.toFixed(3)}, not ${want.toFixed(3)}`);
    });
});
