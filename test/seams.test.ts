/* The places where one thing quietly becomes another: a page the one inside it, a world a thing under glass. Whoever
   looks closely there must find nothing. The pictures have to be compared by eye; what they rest on can be worked out. */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { game, sit, before, LEVELS } from './rig.ts';
import { solved } from '../src/model/level.ts';
import { partGeo } from '../src/render/machines.ts';
import { GOLDEN, TRAY } from '../src/render/factory.ts';
import { GLASS_K, GLASS_R, PAGE_Y } from '../src/render/world.ts';
import { MARGIN } from '../src/render/page.ts';
import { CROSS } from '../src/render/stage.ts';

const lens = () => new THREE.PerspectiveCamera(24, 1.6, 1, 9000),
  near = (a: THREE.Vector3, b: THREE.Vector3, e: number, what: string) =>
    assert.ok(
      a.distanceTo(b) < e,
      `${what}: ${a.toArray().map((v) => v.toFixed(5))} and ${b.toArray().map((v) => v.toFixed(5))}`,
    );

/** The engine remembers the shading of the last picture. After a jump, every spot has to be found again where it was on the screen
    then, and as far away as it was then: that is how the engine can tell that it is the same spot */
function remembers(S: any, jump: () => void) {
  const a = lens(),
    b = lens(),
    past = S.engine.past,
    d = S.at.dist;
  S.pose(a, S.at);
  past.scene = S.main.scene;
  past.view.multiplyMatrices(a.projectionMatrix, a.matrixWorldInverse);
  const P = a.projectionMatrix.clone();
  jump();
  const k = S.at.dist / d;
  assert.ok(k > 1.5 || k < 0.7, 'that was no jump');
  assert.equal(past.scene, S.main.scene);
  S.pose(b, S.at);
  const spot = (q: THREE.Vector4) => new THREE.Vector3(q.x / q.w, q.y / q.w, q.w / d);
  for (const [x, y, z] of [
    [0, 0, -1],
    [0.2, -0.1, -0.9],
    [-0.25, 0.12, -1.4],
  ])
    near(
      spot(
        new THREE.Vector4(x * d * k, y * d * k, z * d * k, 1).applyMatrix4(
          new THREE.Matrix4().multiplyMatrices(past.view, b.matrixWorld),
        ),
      ),
      spot(new THREE.Vector4(x * d, y * d, z * d, 1).applyMatrix4(P)),
      1e-5,
      'a remembered spot',
    );
}

describe('falling from a page into the one inside it', () => {
  test('moves nothing on the screen, even before the eye has found the middle', async () => {
    const g = await sit('self');
    assert.ok(g.desk.fill(solved('self').plot));
    g.director.startFall();
    const f = g.director.fall,
      a = g.stage.at,
      v = g.view,
      box = g.desk.root.ents.find((e: any) => e.self).id,
      /* corners of the page, and of the one so many boxes down */
      seen = (deep: number) => {
        const c = lens();
        g.stage.pose(c, a);
        const M = v.frameOf(Array(deep).fill(box));
        return [
          [2, 0, 2],
          [19, 0, 2],
          [19, 1, 11],
          [2, 0.4, 11],
          [10, 0, 6],
        ].map((p) => new THREE.Vector3(...p).applyMatrix4(M).project(c).setZ(0));
      };
    Object.assign(f, { open: true, rate: 0.3, goal: 0.3 });
    for (const [x, y, z] of [
      [0, 0, 0],
      [1.3, 0.4, -0.9],
    ]) {
      Object.assign(a, { x: f.F.x + x, y: f.F.y + y, z: f.F.z + z, dist: 11.99, pitch: 1.05, yaw: 0.7, roll: 0 });
      const n = f.n,
        was = seen(2);
      remembers(g.stage, () => g.director.falling(1e-9));
      assert.equal(f.n, n + 1, 'it was to pass from one into the next');
      seen(1).forEach((p, i) => near(p, was[i], 1e-5, `a corner, ${x ? 'on the way' : 'arrived'}`));
    }
  });
});

describe('a box', () => {
  test('has its floor well below the page that lies in it', () => {
    /* ten boxes down, a few millimetres are less than a screen can tell apart, and the wood comes through the paper */
    for (const [k, page] of [
      ['box', TRAY.y],
      ['box.gold', GOLDEN.y],
    ] as const) {
      const g = partGeo(k)!;
      g.computeBoundingBox();
      const see = new THREE.Raycaster(new THREE.Vector3(0.31, 5, 0.27), new THREE.Vector3(0, -1, 0)),
        hit = see.intersectObject(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })))[0];
      assert.ok(hit, k + ' has no floor');
      assert.ok(page - hit.point.y >= 0.05, `${k}: ${(page - hit.point.y).toFixed(3)} m`);
    }
  });
});

/** a world with glass that can be written on, and an engine that only says what it was asked to keep */
function glazed(w: any) {
  const kept: { r: THREE.Vector4; gone: boolean }[] = [];
  Object.assign(w.glassU, { uOn: { value: 0 }, tIn: { value: 1 }, tWas: { value: null }, uWas: { value: new THREE.Matrix4() } });
  w.memo = null;
  w.engine = {
    piece(_from: unknown, r: THREE.Vector4) {
      const q = { r: r.clone(), gone: false, texture: {}, dispose: () => (q.gone = true) };
      kept.push(q);
      return q;
    },
  };
  return kept;
}
const lookAt = (w: any, dist: number, aside = 0) => {
  const c = lens(),
    p = w.glass.position;
  c.position.set(p.x + dist * 0.3, p.y + dist * 0.6, p.z + dist * 0.74);
  c.lookAt(p.x + aside, p.y, p.z);
  c.updateMatrixWorld();
  return new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
};

describe('a world that goes under glass', () => {
  const all = LEVELS.map((l) => l.id);
  test('keeps the last look through its own', () => {
    const g = game({ done: all }),
      w = g.stage.get('sea'),
      kept = glazed(w);
    w.recall();
    assert.equal(w.glassU.uOn.value, 0, 'nothing has been seen yet');
    const seen = lookAt(w, 70);
    w.remember({}, seen);
    w.recall();
    assert.equal(w.glassU.uOn.value, 2);
    assert.equal(w.glassU.tIn.value, null);
    assert.equal(w.glassU.tWas.value, w.memo.texture);
    /* what was painted on the glass is the same dot of the picture as before */
    const r = kept[0].r;
    let least = 9,
      most = -9;
    for (let i = 0; i < 200; i++) {
      const h = Math.acos(((i * 0.618) % 1) * 0.999),
        s = i * 2.4,
        p = new THREE.Vector3(Math.sin(h) * Math.cos(s), Math.cos(h), Math.sin(h) * Math.sin(s))
          .multiplyScalar(GLASS_R)
          .add(w.glass.position),
        a = p.clone().applyMatrix4(seen).multiplyScalar(0.5).addScalar(0.5),
        b = p.clone().applyMatrix4(w.glassU.uWas.value);
      near(new THREE.Vector3(r.x + (r.z - r.x) * b.x, r.y + (r.w - r.y) * b.y, 0), a.setZ(0), 1e-6, 'somewhere on the glass');
      least = Math.min(least, b.x, b.y);
      most = Math.max(most, b.x, b.y);
    }
    assert.ok(least > 0 && most < 1, 'all of it was kept');
    assert.ok(least < 0.1 && most > 0.9, 'and not much around it');
  });
  test('and does not swap it for half of one', () => {
    const w = game({ done: all }).stage.get('sea'),
      kept = glazed(w);
    w.remember({}, lookAt(w, 70));
    w.remember({}, lookAt(w, 70, 25)); /* off the edge */
    w.remember({}, lookAt(w, 3)); /* from inside */
    assert.equal(kept.length, 1);
    w.remember({}, lookAt(w, 90));
    assert.deepEqual(
      kept.map((k) => k.gone),
      [true, false],
      'the old one is thrown away',
    );
    w.forget();
    w.recall();
    assert.deepEqual([kept[1].gone, w.glassU.uOn.value, w.glassU.tWas.value], [true, 0, null]);
  });
  test('just as somebody steps back out of it', () => {
    const g = game({ done: all }),
      S = g.stage;
    S.enter('highlands');
    const w = S.main,
      kept = glazed(w);
    S.rt = { texture: {} };
    S.through = { w, seen: lookAt(w, 165) };
    S.mayLeave = () => true;
    S.onCross = null;
    S.cut({ x: 0, y: 0, z: 0, dist: CROSS * 1.01, pitch: 0.8, yaw: 0.2, roll: 0 });
    const c = lens();
    S.pose(c, S.at);
    const p = new THREE.Vector3(30, 2, -20).project(c);
    remembers(S, () => S.step(1e-9));
    assert.equal(S.main.id, 'sea');
    assert.equal(kept.length, 1);
    /* and the world is where it was, only smaller */
    S.pose(c, S.at);
    near(new THREE.Vector3(30, 2, -20).applyMatrix4(S.main.outward()).project(c).setZ(0), p.setZ(0), 1e-4, 'a tree');
    assert.ok(Math.abs(S.at.dist - CROSS * 1.01 * GLASS_K) < 1e-6);
  });
  test('or in', () => {
    const S = game({ done: all }).stage;
    S.enter('sea');
    const w = S.main,
      p = w.glass.position;
    S.mayEnter = () => true;
    S.onCross = null;
    S.cut({ x: p.x, y: p.y, z: p.z, dist: CROSS * 0.9 * GLASS_K, pitch: 0.8, yaw: 0.2, roll: 0 });
    const c = lens(),
      at = new THREE.Vector3(30, 2, -20);
    S.pose(c, S.at);
    const was = at.clone().applyMatrix4(w.outward()).project(c).setZ(0);
    remembers(S, () => S.step(1e-9));
    assert.equal(S.main.id, 'highlands');
    S.pose(c, S.at);
    near(at.clone().project(c).setZ(0), was, 1e-4, 'a tree');
  });
});

describe('a page', () => {
  const HZ = 60,
    THICK = 1.6,
    /* rows of points over the whole paper, from the corner with the name on it to the one farthest from that */
    paper = (w: any, i: number, y = 0) => {
      const s = w.slots[i],
        M = w.matrix(i),
        out: THREE.Vector3[] = [];
      for (let v = 0; v <= 24; v++)
        for (let u = 0; u <= 32; u++)
          out.push(
            new THREE.Vector3(
              -MARGIN.x + ((s.w + 2 * MARGIN.x) * u) / 32,
              y,
              -MARGIN.top + ((s.h + MARGIN.top + MARGIN.foot) * v) / 24,
            ).applyMatrix4(M),
          );
      return out;
    },
    share = (p: THREE.Vector3[]) => p.filter((q) => q.y > 0).length / p.length,
    /* every page of the book, from under the ground to where it stays */
    each = (f: (w: any, i: number, id: string) => void) => {
      const g = game({ done: LEVELS.map((l) => l.id) });
      for (const id of ['meadow', 'highlands', 'sea', 'snow', 'void']) {
        const w = g.stage.get(id);
        g.levelsOf(id).forEach((l: any, i: number) => {
          g.lay(w, i, l, false);
          f(w, i, l.id);
        });
      }
    };
  test('comes up out of the ground bit by bit, its name first', () => {
    each((w, i, id) => {
      let was = share(paper(w, i)),
        most = 0,
        first = -1,
        last = false;
      assert.equal(was, 0, id + ' could be seen before it came');
      for (let t = 0; t < 3 * HZ; t++) {
        w.advance(1 / HZ);
        const p = paper(w, i),
          now = share(p);
        if (now > 0 && first < 0) first = p.findIndex((q) => q.y > 0);
        if (now < 1) last = p[p.length - 1].y <= 0;
        most = Math.max(most, now - was);
        was = now;
        /* and nobody sees that there is nothing under it */
        const low = Math.max(...paper(w, i, -THICK).map((q) => q.y));
        assert.ok(low < 0, `${id} shows its underside, by ${low.toFixed(2)} m`);
      }
      assert.equal(was, 1);
      assert.ok(most < 0.05, `${id}: ${(most * 100).toFixed(0)} % of it appears from one frame to the next`);
      assert.equal(first, 0, id + ' does not begin with its name');
      assert.ok(last, id + ' does not end in the far corner');
    });
  });
  test('takes the ground with it exactly where it is', () => {
    each((w, i, id) => {
      const s = w.slots[i],
        U = w.lu.uPageUp.value[i];
      for (let t = 0; t < 3 * HZ; t += 6) {
        for (let k = 0; k < 6; k++) w.advance(1 / HZ);
        for (const q of paper(w, i)) {
          const said = U.x - (q.x - s.x) * U.y - (q.z - s.z) * U.z;
          assert.ok(Math.abs(said - q.y) < 0.12, `${id} is at ${q.y.toFixed(2)} m, and the ground thinks ${said.toFixed(2)}`);
        }
      }
    });
  });
  test('falls into place once, when the latch is heard, and stays there', async () => {
    const g = await sit('three-two'),
      w = g.world,
      i = g.slot,
      fell: number[] = [];
    g.lay(w, i, LEVELS[1], false);
    let t = 0;
    w.landed = (k: number) => {
      assert.equal(k, i);
      fell.push(t);
    };
    /* the picture is composed for where it is going to be */
    const goal = g.frameMatrix().elements.map((v: number) => +v.toFixed(9));
    for (; t < 4; t += 1 / HZ) {
      w.advance(1 / HZ);
      assert.deepEqual(
        g.frameMatrix().elements.map((v: number) => +v.toFixed(9)),
        goal,
        'the camera rides along',
      );
    }
    assert.equal(fell.length, 1);
    assert.ok(Math.abs(fell[0] - 2.32) < 0.03, `it falls after ${fell[0].toFixed(2)} s`);
    assert.deepEqual(
      w.matrix(i).elements.map((v: number) => +v.toFixed(9)),
      goal,
    );
    assert.deepEqual(w.lu.uPageUp.value[i].toArray(), [PAGE_Y, 0, 0, 0]);
  });
  test('goes down again without falling into place, and is gone', () => {
    each((w, i, id) => {
      const s = w.slots[i];
      let fell = 0;
      s.up = 1;
      s.goal = 0;
      w.landed = () => fell++;
      let was = 1;
      for (let t = 0; t < 3 * HZ; t++) {
        w.advance(1 / HZ);
        const now = share(paper(w, i));
        assert.ok(was - now < 0.05, `${id}: ${((was - now) * 100).toFixed(0)} % of it vanishes from one frame to the next`);
        was = now;
      }
      assert.deepEqual([was, fell, w.lu.uPageUp.value[i].x < -2.5], [0, 0, true]);
    });
  });
});

test('a shadow begins where the thing does, whatever its size', () => {
  const w = game({ done: before('self') }).stage.get('void');
  w.sun = new THREE.DirectionalLight();
  for (const map of [1024, 2048, 4096]) {
    w.q = { shadow: map };
    w.shade = 0;
    for (const d of [3, 8.1, 12, 19.4, 60, 240]) {
      w.slots = [];
      const c = lens();
      c.position.set(0, d, 0);
      w.update(c, new THREE.Vector3(), d, 1080, () => {});
      const k = w.sun.shadow.camera,
        gap = -w.sun.shadow.bias * (k.far - k.near),
        dot = (k.right * 2) / map;
      assert.ok(gap > dot && gap < 2 * dot, `${d} m away: ${(gap / dot).toFixed(2)} dots`);
    }
  }
});
