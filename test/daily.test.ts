/* There has to be a page for every day, and it has to have an answer. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DAILY_HINTS, PLANS, daily, dayName, dayOf, editionOf } from '../src/data/daily.ts';
import { openLevel, replay, verdict } from '../src/model/level.ts';
import { solvePlot } from '../src/sim/flatten.ts';
import { pack, unpack } from '../src/model/pack.ts';
import { spot } from '../src/model/edit.ts';
import { LEVELS } from '../src/data/levels.ts';
import { sideOf } from '../src/render/page.ts';
import { ITEMS } from '../src/sim/defs.ts';

const days = (n: number, from = '2026-12-21') =>
  Array.from({ length: n }, (_, i) => new Date(Date.parse(from + 'T12:00:00Z') + i * 864e5).toISOString().slice(0, 10));
test('sixty days in a row can all be finished', () => {
  for (const d of days(60)) {
    const L = daily(d),
      p = replay(openLevel(L), L.solution).plot;
    solvePlot(p);
    const v = verdict(p);
    assert.ok(v.ok, d);
    for (const t in L.stock) assert.equal(p.ents.filter((e) => e.type === t).length, (L.stock as any)[t]);
    assert.ok(L.tray.length >= 2 && L.w <= 30 && L.h <= 19);
    assert.ok(DAILY_HINTS[L.title], L.title);
  }
});
test('the same day is the same page, and the next one is not', () => {
  const [a, b] = days(2);
  const A = JSON.stringify(daily(a));
  assert.equal(JSON.stringify(daily(a)), A);
  assert.notEqual(JSON.stringify(daily(b).bells), JSON.stringify(daily(a).bells));
});
test('nothing starts out standing in anything else', () => {
  for (const d of days(28, '2027-03-01')) {
    const p = openLevel(daily(d));
    for (const e of p.ents) {
      const q = { ...p, ents: p.ents.filter((x) => x !== e) };
      assert.equal(spot(q, e), null, `${d}: ${e.id}`);
    }
  }
});
test('a finished day survives being put in a link', () => {
  const L = daily(days(1)[0]),
    p = replay(openLevel(L), L.solution).plot,
    q = unpack(JSON.parse(JSON.stringify(pack(p))))!;
  solvePlot(q);
  assert.ok(verdict(q).ok);
});
test('Sundays are longer than Mondays', () => {
  const n = (d: string) => daily(d).solution.length,
    D = days(70);
  const avg = (k: number) => {
    const x = D.filter((_, i) => i % 7 === k).map(n);
    return x.reduce((a, b) => a + b, 0) / x.length;
  };
  assert.ok(avg(6) > avg(0) * 1.8);
  assert.equal(PLANS.length, 7);
  assert.match(dayName('2026-12-23'), /^Wednesday,? 23 December$/);
  assert.match(dayOf(), /^\d{4}-\d\d-\d\d$/);
});
for (const ed of [1, 2])
  test(`edition ${ed} has a page for every day too, and nothing on it that has not been met`, () => {
    const known = new Set(
      ed === 1
        ? ['drill', 'furnace', 'press', 'mill', 'lathe', 'bench:escape']
        : ['drill', 'furnace', 'press', 'mill', 'lathe', 'bench:escape', 'bench:bellows'],
    );
    for (const d of days(42)) {
      const L = daily(d, ed),
        p = replay(openLevel(L), L.solution).plot;
      solvePlot(p);
      assert.ok(verdict(p).ok, d);
      assert.match(L.id, new RegExp(`^daily-${d}\\.${ed}$`));
      for (const c of L.tray)
        assert.ok(known.has(c.type + (c.recipe ? ':' + c.recipe : '')), `${L.title}: ${c.type} ${c.recipe || ''}`);
      for (const [i] of L.nodes!) assert.ok(ed === 2 ? i !== 'sand' : i === 'ore', `${L.title}: ${i}`);
      assert.ok(DAILY_HINTS[L.title], L.title);
    }
  });
test('there is something for everybody on every day of the week, and no plan is a page of the book', () => {
  for (const P of PLANS) assert.ok(P.filter((q) => editionOf(q) === 1).length >= 3);
  const own = new Set(
    LEVELS.map((l) =>
      JSON.stringify(
        [l.nodes?.map((n) => n.slice(0, 2)), l.bells.map((b) => b.slice(0, 2))].map((a) => a && a.map(String).sort()),
      ),
    ),
  );
  for (const d of days(70)) {
    const l = daily(d);
    assert.ok(
      !own.has(
        JSON.stringify(
          [l.nodes?.map((n) => n.slice(0, 2)), l.bells.map((b) => b.slice(0, 2))].map((a) => a && a.map(String).sort()),
        ),
      ),
      l.title,
    );
  }
});
test('no two weeks running have the same page on the same day', () => {
  for (const ed of [1, 2, 3]) {
    const D = days(56).map((d) => daily(d, ed).title);
    for (let i = 7; i < D.length; i++) assert.notEqual(D[i], D[i - 7], `edition ${ed}, ${days(56)[i]}`);
  }
});
test('there is room round every bell for what is written there', () => {
  for (const ed of [1, 3])
    for (const day of days(42, '2027-01-04')) {
      const p = openLevel(daily(day, ed)),
        bells = p.ents.filter((e) => e.type === 'bell'),
        said: [number, number][] = [];
      for (const a of bells)
        for (const b of bells)
          if (a !== b)
            assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 4.4, `${day}: two bells ${Math.hypot(a.x - b.x, a.z - b.z)} apart`);
      const all = [
        ...bells.map((e) => ({ x: e.x, z: e.z, r: 2.06, size: 0.4, text: `${e.rate} ${ITEMS[e.item!].plural}` })),
        ...p.nodes.map((n) => ({ x: n.x, z: n.z, r: 2, size: 0.38, text: `${n.rate} ${ITEMS[n.item].plural}` })),
      ];
      for (const q of all) {
        const was = said.length;
        sideOf(p, q.x, q.z, q.r, q.size, (q.text.length * q.size * 0.42) / 2 / (q.r + q.size * 0.3), said);
        for (const [x, y] of said.slice(was)) {
          assert.ok(x > 0 && y > 0 && x < p.w && y < p.h, `${day}: "${q.text}" runs off the page`);
          for (const o of all)
            if (o !== q) assert.ok(Math.hypot(o.x - x, o.z - y) > 2, `${day}: "${q.text}" runs over "${o.text}"`);
          for (const [a, b] of said.slice(0, was))
            assert.ok(Math.hypot(a - x, b - y) > 0.36, `${day}: "${q.text}" is written over something`);
        }
      }
    }
});
