/* Every triangle of every part must face the way its normals say it does. A part modelled inside out
   still shows up on screen — lit from within — so eyes alone don't catch it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { partGeo, partKeys } from '../src/render/machines.ts';
import { beltGeometry } from '../src/render/belts.ts';
import { solved } from '../src/model/level.ts';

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
