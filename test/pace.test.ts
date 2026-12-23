/* A machine that can't keep up, and a few that only look as if they couldn't. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Pace } from '../src/game/pace.ts';

/** sits in front of a machine for a while. It draws a picture in `cost` milliseconds, and its browser shows one at every `beat` */
function sit(cost: (scale: number, t: number) => number, beat: number, seconds: number, place = (_: number) => 'meadow') {
  let scale = 1,
    looks = 0,
    dt = 0,
    t = 0;
  const pace = new Pace(1, {
    cost: () => {
      looks++;
      return cost(scale, t);
    },
    sharp: (k) => void (scale = k),
  });
  for (; t < seconds; t += dt) {
    dt = (Math.ceil(cost(scale, t) / beat) * beat) / 1000;
    pace.frame(dt, place(t));
  }
  return { scale, looks, fps: 1 / dt };
}

test('a quick machine is left alone', () => {
  assert.deepEqual(
    sit(() => 8, 1000 / 60, 300),
    { scale: 1, looks: 0, fps: 60 },
  );
});
test('a slow one gets a softer picture, and no softer than it needs', () => {
  const m = sit((k) => 2 + 26 * k * k, 1000 / 60, 120);
  assert.equal(Math.round(m.fps), 60);
  assert.ok(m.scale > 0.7 && m.scale < 0.75, String(m.scale));
});
test('a very slow one gets as much as can be done for it, and then some peace', () => {
  const m = sit((k) => 200 * k * k, 1000 / 60, 600);
  assert.equal(m.scale, 0.55);
  assert.ok(m.looks <= 9, String(m.looks));
});
test('a browser that is saving the battery keeps its sharp picture', () => {
  const m = sit(() => 7, 1000 / 30, 600);
  assert.equal(m.scale, 1);
  assert.equal(m.looks, 1);
});
test('a processor that is out of breath keeps it too: fewer pixels are no help there', () => {
  const m = sit(() => 40, 1000 / 60, 600);
  assert.equal(m.scale, 1);
  assert.equal(m.looks, 2);
});
test('a middling machine in such a browser ends up as sharp as fits into the pace', () => {
  assert.equal(sit((k) => 20 * k * k, 1000 / 30, 600).scale, 1);
  const m = sit((k) => 40 * k * k, 1000 / 30, 600);
  assert.equal(Math.round(m.fps), 30);
  assert.ok(m.scale > 0.8 && m.scale < 0.88, String(m.scale));
});
test('another world is another picture, so somebody looks again', () => {
  const sea = (t: number) => t > 60,
    m = sit(
      (k, t) => (sea(t) ? 2 + 26 * k * k : 40),
      1000 / 60,
      240,
      (t) => (sea(t) ? 'sea' : 'meadow'),
    );
  assert.equal(Math.round(m.fps), 60);
  assert.ok(m.scale > 0.7 && m.scale < 0.75, String(m.scale));
});
