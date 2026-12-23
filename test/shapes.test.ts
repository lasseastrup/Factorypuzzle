/* Every triangle of every part must face the way its normals say it does. A part modelled inside out
   still shows up on screen — lit from within — so eyes alone don't catch it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { partGeo, partKeys } from '../src/render/machines.ts';
import { beltGeometry } from '../src/render/belts.ts';
import { solved } from '../src/model/level.ts';
import { buildPath } from '../src/model/path.ts';

test('no part is inside out', () => {
  const bad: string[] = [],
    links = solved('manifold').plot.links;
  const belts = beltGeometry(links.map((l, i) => ({ path: l.path, tier: 1, i })));
  for (const key of [...partKeys(), 'belts']) {
    const g = key === 'belts' ? belts : partGeo(key)!,
      p = g.attributes.position.array,
      n = g.attributes.normal.array,
      ix = g.index!.array;
    let wrong = 0,
      nan = 0;
    for (let i = 0; i < ix.length; i += 3) {
      const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3];
      const u = [0, 1, 2].map((k) => p[b + k] - p[a + k]),
        v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
      const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
        area = Math.hypot(...f);
      if (!Number.isFinite(area)) {
        nan++;
        continue;
      }
      if (area < 1e-8) continue;
      const d = [0, 1, 2].reduce((s, k) => s + f[k] * (n[a + k] + n[b + k] + n[c + k]), 0) / area;
      if (d < 0.02) wrong++;
    }
    if (wrong || nan) bad.push(`${key}: ${wrong} of ${ix.length / 3} faces reversed${nan ? `, ${nan} broken` : ''}`);
  }
  assert.deepEqual(bad, []);
});

/* the camera goes close enough to a bell to see where the belt ends */
test('nobody looks into the end of a belt', () => {
  const see = new THREE.Raycaster();
  for (const tier of [1, 2, 3]) {
    const g = beltGeometry([{ path: buildPath([0, 0, 3, 0]), tier, i: 0 }]),
      m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    let hits = 0,
      inside = 0;
    for (const x of [0, 3])
      for (let k = 0; k < 12; k++)
        for (const el of [0.15, 0.4, 0.9]) {
          const a = (k / 12) * Math.PI * 2 + 0.01,
            d = new THREE.Vector3(Math.cos(a) * Math.cos(el), -Math.sin(el), Math.sin(a) * Math.cos(el)),
            u = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)),
            v = new THREE.Vector3().crossVectors(d, u);
          for (let i = -6; i <= 6; i++)
            for (let j = -6; j <= 6; j++) {
              see.set(
                new THREE.Vector3(x, 0.27, 0)
                  .addScaledVector(d, -4)
                  .addScaledVector(u, i * 0.09)
                  .addScaledVector(v, j * 0.031),
                d,
              );
              const h = see.intersectObject(m)[0];
              if (!h) continue;
              hits++;
              if (h.face!.normal.dot(d) > 1e-6) inside++;
            }
        }
    assert.ok(hits > 3000, `${hits} hits`);
    assert.ok(inside < hits * 0.002, `grade ${tier}: ${inside} of ${hits} looks go inside`);
  }
});
