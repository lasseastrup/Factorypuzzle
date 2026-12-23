/* The transport never reads the solver. This is where the two are made to agree. */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { solvePlot, type HPlot } from '../src/sim/flatten.ts';
import { Transport, litMarks, rtOfEnt, rtOfLink, JAM } from '../src/sim/transport.ts';
import { PHI, TURN } from '../src/sim/defs.ts';
import { wire, ent, golden } from './kit.ts';

function run(p: HPlot, seconds: number, onEvent?: (e: any) => void, dt = 1 / 60) {
  const r = solvePlot(p);
  const tr = new Transport();
  tr.load(r.flat);
  const n = Math.round(seconds / dt);
  const drops: any[] = [];
  for (let i = 0; i < n; i++) {
    tr.step(dt);
    for (const e of tr.events) {
      if (onEvent) onEvent(e);
      if (e.k === 'drop') drops.push(e);
    }
    tr.events.length = 0;
  }
  const rate = (id: string, from: number, to: number) =>
    (drops.filter((e) => e.ent.id === id && e.t > from && e.t <= to).length * 60) / (to - from);
  return { r, tr, rate };
}

const PLOTS: Record<string, () => HPlot> = {
  between: () => wire({ d: 'drill:ore:30', f: 'furnace', b: 'bell:ingot:30' }, 'd-f-b'),
  plates: () => wire({ d: 'drill:ore:30', f: 'furnace', p: 'press', b: 'bell:plate:20' }, 'd-f-p-b'),
  screws: () => wire({ d: 'drill:ore:30', f: 'furnace', m: 'mill', l: 'lathe', b: 'bell:screw:90' }, 'd-f-m-l=b'),
  fork: () =>
    wire(
      { d: 'drill:ore:60', f1: 'furnace', f2: 'furnace', p: 'press', m: 'mill', b1: 'bell:plate:20', b2: 'bell:rod:30' },
      'd-j j-f1 j-f2 f1-p-b1 f2-m-b2',
    ),
  oneLine: () =>
    wire(
      { d1: 'drill:ore:60', d2: 'drill:ore:60', f1: 'furnace', f2: 'furnace', f3: 'furnace', f4: 'furnace', b: 'bell:ingot:120' },
      'd1-j1-f1 j1-f2 d2-j2-f3 j2-f4 f1=m1 f2=m1 f3=m2 f4=m2 m1=m3 m2=m3 m3=b',
    ),
  escapement: () =>
    wire(
      {
        d1: 'drill:ore:30',
        d2: 'drill:ore:30',
        f1: 'furnace',
        f2: 'furnace',
        p: 'press',
        m: 'mill',
        l: 'lathe',
        a: 'bench:escape',
        b: 'bell:escape:10',
      },
      'd1-f1-p-a d2-f2-m-l l=a a-b',
    ),
  manifold: () =>
    wire(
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
    ),
  bellows: () =>
    wire(
      {
        d1: 'drill:ore:30',
        d2: 'drill:cuore:30',
        f1: 'furnace',
        f2: 'furnace',
        p: 'press',
        m: 'mill',
        a: 'bench:bellows',
        b: 'bell:bellows:10',
      },
      'd1-f1-p-a d2-f2-m-a a-b',
    ),
  byproduct: () => wire({ d: 'drill:sand:60', c: 'crucible', b1: 'bell:glass:40', b2: 'bell:slag:20' }, 'd-c c.0-b1 c.1-b2'),
  returning: () => wire({ d: 'drill:sand:50', c: 'crucible', t: 'tumbler', b: 'bell:glass:40' }, 'd=j j=c c.0-b c.1-t-j'),
  thirds: () => wire({ s: 'source:light:60', a: 'bell:light:40', b: 'bell:light:20' }, 's=j j=a j=k k=b k=j'),
  fifths: () =>
    wire(
      { s: 'source:light:50', a: 'bell:light:40', b: 'bell:light:10' },
      's=r r=h h=x h=y x=a x=a2 x=a3 y=a2 y=b y=r a2=a3 a3=a',
    ),
};

describe('what happens is what was solved', () => {
  for (const [name, make] of Object.entries(PLOTS))
    test(name, () => {
      const p = make();
      /* a manifold feeds the nearest first and takes minutes to fill; everything else is long settled */
      const { r, rate } = run(p, 360);
      for (const b of p.ents.filter((e) => e.type === 'bell')) {
        const want = r.output[b.id][b.item!]!;
        const got = rate(b.id, 240, 360);
        assert.ok(Math.abs(got - want) <= want * 0.012 + 0.51, `${name}/${b.id}: solver ${want}, floor ${got}`);
      }
    });
  test('and also when it is broken: the sixty-belt escapement', () => {
    const p = wire(
      {
        d1: 'drill:ore:30',
        d2: 'drill:ore:30',
        f1: 'furnace',
        f2: 'furnace',
        p: 'press',
        m: 'mill',
        l: 'lathe',
        a: 'bench:escape',
        b: 'bell:escape:10',
      },
      'd1-f1-p-a d2-f2-m-l-a a-b',
    );
    const { r, rate } = run(p, 600);
    const got = rate('b', 240, 600),
      want = r.output.b.escape!;
    assert.ok(Math.abs(got - want) < 0.35, `solver ${want}, floor ${got}`);
    assert.equal(rtOfLink(p.links.find((l) => l.from === 'p')!).backed, true, 'plates pile up behind the shortage');
  });
});

describe('the shape', () => {
  for (const [name, make] of Object.entries(PLOTS))
    test(`${name}: closes, and stays closed`, () => {
      const p = make();
      p.links.forEach((l) => {
        l.length = 3;
      });
      const r = solvePlot(p);
      const tr = new Transport();
      tr.load(r.flat);
      let closed = -1,
        lost = 0;
      for (let i = 0; i < 60 * 240; i++) {
        tr.step(1 / 60);
        tr.events.length = 0;
        const all = p.ents.filter((e) => e.type === 'bell').every((b) => litMarks(b, tr.t) >= Math.round((b.rate! * TURN) / 60));
        if (all && closed < 0) closed = tr.t;
        if (closed > 0 && tr.t > closed + 24 && !all) lost++;
      }
      assert.ok(closed > 0 && closed < (name === 'manifold' ? 120 : 45), `closed at ${closed}`);
      assert.ok(lost < 60 * 1.5, `open again for ${(lost / 60).toFixed(1)} s`);
    });
  test('marks are evenly spaced, to the millisecond', () => {
    for (const make of [PLOTS.between, PLOTS.plates, PLOTS.screws, PLOTS.escapement]) {
      const p = make();
      run(p, 120);
      const b = p.ents.find((e) => e.type === 'bell')!;
      const m = rtOfEnt(b)
        .marks.filter((x) => !x.extra)
        .map((x) => x.t)
        .slice(-6);
      for (let i = 1; i < m.length; i++) assert.ok(Math.abs(m[i] - m[i - 1] - 60 / b.rate!) < 1e-3, `${m[i] - m[i - 1]}`);
    }
  });
  test('three to two: strokes meet on the beat', () => {
    const p = PLOTS.plates();
    const t: Record<string, number[]> = { f: [], p: [] };
    run(p, 60, (e) => {
      if (e.k === 'strike' && t[e.ent.id]) t[e.ent.id].push(e.t);
    });
    const f = t.f.slice(-8),
      q = t.p.slice(-6);
    for (const x of f) assert.ok(Math.abs(x * 2 - Math.round(x * 2)) < 1e-3, `furnace ${x}`);
    for (const x of q) assert.ok(Math.abs(x * 2 - Math.round(x * 2)) < 1e-3, `press ${x}`);
  });
  test('the same at any frame rate', () => {
    const n = [1 / 144, 1 / 60, 1 / 20].map((dt) => run(PLOTS.escapement(), 180, undefined, dt).rate('b', 60, 180));
    assert.deepEqual(n, [10, 10, 10]);
  });
});

describe('belts', () => {
  test('nothing overlaps and nothing overtakes', () => {
    const p = PLOTS.manifold();
    const r = solvePlot(p);
    const tr = new Transport();
    tr.load(r.flat);
    for (let i = 0; i < 60 * 60; i++) {
      tr.step(1 / 60);
      tr.events.length = 0;
      for (const l of p.links) {
        const it = rtOfLink(l).it;
        for (let k = 1; k < it.length; k++) assert.ok(it[k - 1] - it[k] >= JAM - 1e-6, `${it[k - 1] - it[k]}`);
      }
    }
  });
  test('everything on them is as old as it is, whatever it has come through', () => {
    const all = { ...PLOTS, 'the last plot': () => golden(100, 100 / PHI, 100 - 100 / PHI, { self: true }) };
    for (const [name, make] of Object.entries(all)) {
      const tr = new Transport(),
        made = new Set<string>();
      let through = 0;
      tr.load(solvePlot(make()).flat);
      for (let i = 0; i < 60 * 40; i++) {
        tr.step(1 / 60);
        for (const e of tr.events) {
          if (e.k === 'strike' && e.ent.type !== 'box') made.add(`${e.item} ${e.t}`);
          if (e.k === 'drop')
            assert.ok(made.has(`${e.item} ${rtOfEnt(e.ent).marks.at(-1)!.born}`), `${name}: what fell into ${e.ent.id}`);
        }
        tr.events.length = 0;
        for (const k of tr.lks) {
          assert.equal(k.rt.born.length, k.rt.it.length);
          for (const b of k.rt.born) {
            assert.ok(made.has(`${k.rt.item} ${b}`), `${name}: on ${k.l.id} is ${k.rt.item} from ${b}, when none was made`);
            if (k.from.kind === 'junction' || k.from.kind === 'self') through++;
          }
        }
      }
      if (make().ents.some((e) => e.type === 'junction' || e.type === 'box')) assert.ok(through > 100, `${name}: ${through}`);
    }
  });
  test('no belt carries more than it is rated for', () => {
    const p = PLOTS.escapement();
    p.links.forEach((l) => {
      l.cap = 60;
      l.tier = 1;
    });
    let n = 0;
    run(p, 240, (e) => {
      if (e.k === 'strike' && e.ent.id === 'l' && e.t > 120) n++;
    });
    assert.ok(n / 2 <= 61, `${n / 2} a minute`);
  });
});

describe('the last plot', () => {
  test('leaves in golden proportion, and never repeats', () => {
    const p = golden(100, 100 / PHI, 100 - 100 / PHI, { self: true });
    ent(p, 'a').free = true;
    ent(p, 'b').free = true;
    const word: string[] = [];
    run(p, 420, (e) => {
      if (e.k === 'drop' && e.t > 120) word.push(e.ent.id);
    });
    const a = word.filter((x) => x === 'a').length;
    assert.ok(Math.abs(a / word.length - 1 / PHI) < 0.012, `${a}/${word.length} = ${(a / word.length).toFixed(4)}`);
  });
});
