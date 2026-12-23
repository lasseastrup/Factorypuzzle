import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { solvePlot, tally, flatten } from '../src/sim/flatten.ts';
import { waterfill } from '../src/sim/solver.ts';
import { PHI } from '../src/sim/defs.ts';
import { wire, ent, link, golden } from './kit.ts';

const near = (a: number | undefined, b: number, tol = 1e-5, msg = '') =>
  assert.ok(a != null && Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a}`);
const allFull = (p: any) => {
  for (const e of p.ents)
    if (e.f != null && !['junction', 'bell', 'termIn', 'termOut', 'box'].includes(e.type)) near(e.f, 1, 1e-5, e.id);
};

describe('sharing', () => {
  test('evenly, then whatever one cannot take goes to the others', () => {
    assert.deepEqual(waterfill(60, [60, 60]), [30, 30]);
    assert.deepEqual(waterfill(60, [10, 60]), [10, 50]);
    assert.deepEqual(waterfill(60, [10, 20]), [10, 20]);
    assert.deepEqual(waterfill(60, [0, 0]), [0, 0]);
    assert.deepEqual(waterfill(90, [60, 20, 60]), [35, 20, 35]);
  });
});

describe('chains', () => {
  test('one of each', () => {
    const p = wire({ d: 'drill:ore:30', f: 'furnace', b: 'bell:ingot:30' }, 'd-f-b');
    const r = solvePlot(p);
    near(r.output.b.ingot, 30);
    allFull(p);
    assert.equal(ent(p, 'f').state, 'running');
  });
  test('two thirds', () => {
    const p = wire({ d: 'drill:ore:30', f: 'furnace', p: 'press', b: 'bell:plate:20' }, 'd-f-p-b');
    near(solvePlot(p).output.b.plate, 20);
    allFull(p);
  });
  test('a furnace learns what it is making from what arrives', () => {
    const p = wire({ d: 'drill:cuore:30', f: 'furnace', m: 'mill', b: 'bell:pipe:60' }, 'd-f-m-b');
    near(solvePlot(p).output.b.pipe, 60);
    assert.equal(ent(p, 'f').recipe, 'cuingot');
    assert.equal(ent(p, 'm').recipe, 'pipe');
  });
  const escapement = (screwBelt: string, screwDrill = 'drill:ore:30') =>
    wire(
      {
        d1: 'drill:ore:30',
        d2: screwDrill,
        f1: 'furnace',
        f2: 'furnace',
        p: 'press',
        m: 'mill',
        l: 'lathe',
        a: 'bench:escape',
        b: 'bell:escape:10',
      },
      `d1-f1-p-a d2-f2-m-l l${screwBelt}a a-b`,
    );
  test('escapement: ten a minute, all eight machines flat out', () => {
    const p = escapement('=');
    near(solvePlot(p).output.b.escape, 10);
    allFull(p);
    assert.equal(tally(p).machines, 8);
    assert.equal(tally(p).ore, 60);
  });
  test('a belt too small for its machine drags the whole factory, and is named', () => {
    const p = escapement('-');
    const r = solvePlot(p);
    near(r.output.b.escape, 60 / 9, 1e-4);
    const choke = link(p, 'l', 'a');
    assert.equal(r.choke.length, 1);
    assert.equal(ent(p, 'l').state, 'blocked');
    assert.equal(ent(p, 'l').isRoot, true);
    for (const id of ['p', 'a', 'f1', 'f2', 'm']) {
      assert.equal(ent(p, id).state, 'throttled', id);
      assert.equal(ent(p, id).blame, choke, id);
    }
  });
  test('nothing arriving is not the same as not enough arriving', () => {
    const p = wire(
      { d1: 'drill:ore:30', f1: 'furnace', p: 'press', a: 'bench:escape', l: 'lathe', b: 'bell:escape:10' },
      'd1-f1-p-a l=a a-b',
    );
    const r = solvePlot(p);
    near(r.output.b.escape || 0, 0);
    assert.equal(ent(p, 'a').state, 'stopped');
  });
  test('wrong item: the belt does not move', () => {
    const p = wire({ d: 'drill:ore:30', b: 'bell:ingot:30' }, 'd-b');
    const r = solvePlot(p);
    assert.equal(link(p, 'd', 'b').wrong, true);
    assert.deepEqual(r.output.b, {});
  });
});

describe('forks', () => {
  test('one seam, two products', () => {
    const p = wire(
      { d: 'drill:ore:60', f1: 'furnace', f2: 'furnace', p: 'press', m: 'mill', b1: 'bell:plate:20', b2: 'bell:rod:30' },
      'd-j j-f1 j-f2 f1-p-b1 f2-m-b2',
    );
    const r = solvePlot(p);
    near(r.output.b1.plate, 20);
    near(r.output.b2.rod, 30);
    allFull(p);
  });
  test('an unfinished fork passes everything through', () => {
    const p = wire({ d: 'drill:ore:30', f: 'furnace', b: 'bell:ingot:30' }, 'd-j-f-b');
    near(solvePlot(p).output.b.ingot, 30);
    allFull(p);
  });
  test('material is conserved through a fork at half speed', () => {
    const p = wire({ d: 'drill:ore:60', f: 'furnace', b: 'bell:ingot:30' }, 'd-j-f-b');
    solvePlot(p);
    near(ent(p, 'd').f, 0.5);
    near(link(p, 'd', 'j').flow, 30);
    near(link(p, 'j', 'f').flow, 30);
  });
  test('manifold: whoever is nearest eats first, and still everybody eats', () => {
    const p = wire(
      {
        d1: 'drill:ore:60',
        d2: 'drill:ore:60',
        d3: 'drill:ore:60',
        f1: 'furnace',
        f2: 'furnace',
        f3: 'furnace',
        f4: 'furnace',
        f5: 'furnace',
        f6: 'furnace',
        b: 'bell:ingot:180',
      },
      'd1-m1 d2-m1 m1#m2 d3-m2 m2#t1#t2#t3#t4#t5#f6 t1-f1 t2-f2 t3-f3 t4-f4 t5-f5 f1#c1#c2#c3#c4#c5#b f2-c1 f3-c2 f4-c3 f5-c4 f6-c5',
    );
    near(solvePlot(p).output.b.ingot, 180);
    allFull(p);
  });
  test('merging: a shared belt that is full pushes back on both feeders', () => {
    const p = wire(
      { d1: 'drill:ore:60', d2: 'drill:ore:60', f1: 'furnace', f2: 'furnace', f3: 'furnace', f4: 'furnace', b: 'bell:ingot:120' },
      'd1-j1-f1 j1-f2 d2-j2-f3 j2-f4 f1-m f2-m f3-m f4-m m-b',
    );
    near(solvePlot(p).output.b.ingot, 60, 1e-4);
    near(ent(p, 'f1').f, 0.5, 1e-4);
  });
});

describe('byproducts', () => {
  test('glass, and something else', () => {
    const p = wire({ d: 'drill:sand:60', c: 'crucible', b1: 'bell:glass:40', b2: 'bell:slag:20' }, 'd-c c.0-b1 c.1-b2');
    const r = solvePlot(p);
    near(r.output.b1.glass, 40);
    near(r.output.b2.slag, 20);
    allFull(p);
  });
  test('slag with nowhere to go stops the glass', () => {
    const p = wire({ d: 'drill:sand:60', c: 'crucible', b1: 'bell:glass:40' }, 'd-c c.0-b1');
    const r = solvePlot(p);
    near(r.output.b1.glass || 0, 0);
    assert.equal(ent(p, 'c').state, 'blocked');
  });
});

describe('loops', () => {
  test('fifty sand and the crucible still runs at sixty', () => {
    const p = wire({ d: 'drill:sand:50', c: 'crucible', t: 'tumbler', b: 'bell:glass:40' }, 'd-j-c c.0-b c.1-t-j');
    const r = solvePlot(p);
    near(r.output.b.glass, 40);
    allFull(p);
    near(link(p, 'j', 'c').flow, 60);
  });
  test('thirds from forks that only know halves', () => {
    const p = wire({ s: 'source:light:60', a: 'bell:light:40', b: 'bell:light:20' }, 's=j j=a j=k k=b k=j');
    const r = solvePlot(p);
    near(r.output.a.light, 40);
    near(r.output.b.light, 20);
  });
  test('fifths: send six, one returns', () => {
    const p = wire(
      { s: 'source:light:50', a: 'bell:light:40', b: 'bell:light:10' },
      's-r r-h h-x h-y x-a x-a2 x-a3 y-a2 y-b y-r a2-a3 a3-a',
    );
    const r = solvePlot(p);
    near(r.output.a.light, 40, 1e-4);
    near(r.output.b.light, 10, 1e-4);
  });
  test('a loop with no way out fills up and stops', () => {
    const p = wire({ s: 'source:light:30' }, 's-j j-k k-j');
    solvePlot(p);
    near(ent(p, 's').f, 0, 1e-4);
  });
});

describe('boxes', () => {
  const line = () => wire({ i: 'termIn:0', f: 'furnace', p: 'press', o: 'termOut:0' }, 'i-f-p-o');
  test('a box is what is inside it', () => {
    const p = wire({ d: 'drill:ore:30', x: { type: 'box', def: line() } as any, b: 'bell:plate:20' }, 'd-x-b');
    const r = solvePlot(p);
    near(r.output.b.plate, 20);
    assert.equal(ent(p, 'x').inner, 2);
    assert.equal(ent(p, 'x').portItems![0], 'plate');
    assert.equal(tally(p).machines, 3);
  });
  test('boxes in boxes', () => {
    const mid = wire({ i: 'termIn:0', x: { type: 'box', def: line() } as any, o: 'termOut:0' }, 'i-x-o');
    const p = wire({ d: 'drill:ore:30', y: { type: 'box', def: mid } as any, b: 'bell:plate:20' }, 'd-y-b');
    near(solvePlot(p).output.b.plate, 20);
    assert.equal(ent(p, 'y').inner, 2);
  });
  test('no box may contain itself', () => {
    const p = wire({ i: 'termIn:0', o: 'termOut:0' }, 'i-o');
    p.ents.push({ id: 'x', type: 'box', def: p } as any);
    assert.match(solvePlot(p).error!, /No box may contain itself/);
  });
  test('belts inside a box are as long as they look', () => {
    const p = wire({ d: 'drill:ore:30', x: { type: 'box', def: line() } as any, b: 'bell:plate:20' }, 'd-x-b', 10);
    near(tally(p).belt, 20 + 18 * (5 / 21), 0.06);
  });
});

describe('the law', () => {
  const nested = (n: number): any => (n === 0 ? golden(100, 1, 1, null) : golden(100, 1, 1, { def: nested(n - 1) } as any));
  test('each box inside the last walks up the Fibonacci numbers', () => {
    const fib = [1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89];
    for (let n = 0; n < 7; n++) {
      const r = solvePlot(nested(n));
      const a = r.output.a.light!,
        b = r.output.b.light!;
      near(a / b, fib[n + 2] / fib[n + 1], 1e-5, `depth ${n}`);
      near(a + b, 100, 1e-5);
    }
  });
  test('and the box that is this plot is where that road goes', () => {
    const p = golden(100, 100 / PHI, 100 - 100 / PHI, { self: true });
    const t0 = performance.now();
    const r = solvePlot(p);
    const ms = performance.now() - t0;
    near(r.output.a.light, 100 / PHI, 2e-4);
    near(r.output.b.light, 100 - 100 / PHI, 2e-4);
    assert.ok(ms < 400, `took ${ms.toFixed(0)} ms`);
    assert.equal(flatten(p).ents.filter((e) => e.type === 'junction' && !e.deep).length, 1);
  });
  test('levels of the fourth movement come out in whole numbers', () => {
    const l19 = golden(60, 40, 20, null, 2),
      l20 = golden(50, 30, 20, { def: l19 } as any),
      l21 = golden(80, 50, 30, { def: l20 } as any);
    near(solvePlot(l19).output.a.light, 40);
    near(solvePlot(l19).output.b.light, 20);
    near(solvePlot(l20).output.a.light, 30);
    near(solvePlot(l20).output.b.light, 20);
    near(solvePlot(l21).output.a.light, 50);
    near(solvePlot(l21).output.b.light, 30);
  });
});
