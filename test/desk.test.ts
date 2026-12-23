import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Desk } from '../src/game/desk.ts';
import { LEVELS, levelById } from '../src/data/levels.ts';
import { solved, verdict } from '../src/model/level.ts';
import { fromCode, pack, toCode, unpack } from '../src/model/pack.ts';
import { flatten, solvePlot } from '../src/sim/flatten.ts';
import { Transport, rtOfEnt } from '../src/sim/transport.ts';
import { sound } from './edit.test.ts';

describe('saving and sharing', () => {
  for (const L of LEVELS)
    test(`${L.id} survives being packed`, async () => {
      const p = solved(L.id).plot,
        q = unpack(JSON.parse(JSON.stringify(pack(p))))!;
      solvePlot(q);
      assert.ok(q);
      assert.equal(q.ents.length, p.ents.length);
      assert.equal(q.links.length, p.links.length);
      assert.ok(verdict(q).ok, 'still meets its quota');
      sound(q);
      const back = await fromCode(await toCode(pack(p)));
      assert.deepEqual(back, JSON.parse(JSON.stringify(pack(p))));
      const D = Desk.load(L, pack(p));
      assert.ok(D);
      solvePlot(D!);
      assert.ok(verdict(D!).ok);
    });
  test('nonsense is refused quietly', async () => {
    for (const x of [null, 5, 'x', {}, { e: [], l: null }, { e: [{ t: '__proto__', i: 'a' }], l: [] }]) {
      const p = unpack(x);
      assert.ok(p === null || p.ents.length === 0);
    }
    const p = unpack({
      w: 1e9,
      h: NaN,
      e: [
        { i: 'a', t: 'drill', x: 'no', z: Infinity, a: 'ore' },
        { i: 'a', t: 'drill', a: 'ore' },
        { i: 'b', t: 'bell', a: 'constructor' },
      ],
      l: [
        ['l', 'a', 'zz', 0, 0, 1, 1, [0, 0, 1, 1]],
        ['k', 'a', 'a', 0, 0, 1, 1, [0, 0]],
      ],
    })!;
    assert.equal(p.w, 80);
    assert.equal(p.ents.length, 1);
    assert.equal(p.links.length, 0);
    assert.equal(await fromCode('!!!'), null);
    assert.equal(await fromCode('AAAA'), null);
    assert.equal(Desk.load(levelById('between'), pack(solved('fork').plot)), null, 'a save from another page does not load');
  });
});

describe('the desk', () => {
  test('what is considered is what is done, and undo is exact', () => {
    const d = new Desk(levelById('between')),
      c = d.cards();
    assert.deepEqual(
      c.map((x) => x.key),
      ['drill', 'furnace'],
    );
    assert.equal(c[0].left, 1);
    const a = d.consider(() => d.place(d.args(c[0], 3.4, 4.2)));
    assert.ok(a.ok);
    assert.equal(d.root.ents.length, 1, 'nothing has happened yet');
    assert.equal(d.view.ents.length, 2);
    assert.ok(d.commit());
    assert.equal(d.root.ents.length, 2);
    assert.equal(d.cards()[0].left, 0);
    const before = d.root;
    const f = d.do(() => d.place(d.args(c[1], 7.5, 4.5)));
    assert.ok(f.ok);
    const drill = d.root.ents.find((e) => e.type === 'drill')!.id,
      furnace = f.ent!.id;
    d.consider(() => d.connect({ k: 'ent', id: drill }, { k: 'ent', id: furnace }, 1));
    assert.ok(d.commit());
    d.consider(() => d.connect({ k: 'ent', id: furnace }, { k: 'ent', id: 'b1' }, 1));
    assert.ok(d.commit());
    assert.ok(d.verdict().ok);
    d.undo();
    assert.ok(!d.verdict().ok);
    d.undo();
    d.undo();
    assert.equal(d.root, before);
    d.redo();
    d.redo();
    d.redo();
    assert.ok(d.verdict().ok);
    assert.ok(!d.canRedo);
  });
  test('a box: made, entered, filled, copied, and every copy follows', () => {
    const d = new Desk(levelById('even-breath')),
      card = (k: string) => d.cards().find((c) => c.key === k)!;
    const b = d.do(() => d.place(d.args(card('box'), 9, 2.5)));
    assert.ok(b.ok, b.why);
    d.learn(b.ent);
    assert.ok(card('design:Box 1'));
    const b2 = d.do(() => d.place(d.args(card('design:Box 1'), 9, 7)));
    assert.ok(b2.ok, b2.why);
    assert.ok(d.enter(b.ent!.id));
    assert.equal(d.plot.w, 21);
    assert.ok(!d.cards().some((c) => c.key === 'design:Box 1'), 'not into itself');
    const f = d.do(() => d.place(d.args(card('furnace'), 10, 4)));
    assert.ok(f.ok, f.why);
    assert.equal(card('furnace').left, 1, 'counted once, though it is in two boxes');
    assert.ok(d.do(() => d.connect({ k: 'ent', id: 'i1' }, { k: 'ent', id: f.ent!.id }, 1)).ok);
    d.leave();
    assert.equal(d.ent(b2.ent!.id)!.def!.ents.length, 3, 'the copy has a furnace too');
    assert.equal(d.ent(b2.ent!.id)!.def!.links.length, 1);
    assert.notEqual(d.ent(b2.ent!.id)!.def!.ents[2], d.ent(b.ent!.id)!.def!.ents[2], 'but its own');
    d.enter(b.ent!.id);
    assert.ok(d.do(() => d.place(d.args(card('furnace'), 10, 9))).ok);
    const no = d.do(() => d.place(d.args(card('furnace'), 14, 9)));
    assert.ok(!no.ok);
    assert.match(no.why!, /two furnaces/);
    d.leave();
    d.renameDesign(b.ent!.id, 'Pair');
    assert.ok(card('design:Pair'));
    assert.equal(d.ent(b2.ent!.id)!.design, 'Pair');
    const sep = d.separate(b2.ent!.id);
    assert.ok(!sep.ok, 'apart, they would need four furnaces');
    assert.equal(d.ent(b2.ent!.id)!.design, 'Pair');
    d.undo();
    d.undo();
    assert.deepEqual(d.path, [b.ent!.id], 'undo goes back to where it was done');
    d.leave();
    d.separate(b2.ent!.id);
    assert.notEqual(d.ent(b2.ent!.id)!.design, d.ent(b.ent!.id)!.design);
    assert.ok(d.canUndo);
  });
  test('two boxes never end up with the same name, and a box inside another keeps its own', () => {
    const d = new Desk(levelById('organ')),
      box = () => d.cards().find((c) => c.key === 'box')!,
      put = () => {
        for (let x = 5; x < d.plot.w - 3; x += 0.5)
          for (let z = 2; z < d.plot.h - 2; z += 0.5) {
            const a = d.do(() => d.place(d.args(box(), x, z)));
            if (a.ok) {
              d.learn(a.ent);
              return a.ent!.id;
            }
          }
        throw new Error('no room for another box');
      },
      name = (id: string) => d.ent(id)!.design!;
    const ids = [put(), put(), put()];
    assert.equal(new Set(ids.map(name)).size, 3);
    for (const id of ids) d.renameDesign(id, 'Engine');
    assert.deepEqual(ids.map(name), ['Engine', 'Engine 2', 'Engine 3']);
    assert.equal(Object.keys(d.designs).length, 3);
    d.enter(ids[1]);
    const inner = put();
    d.renameDesign(inner, 'Heart');
    d.leave();
    d.renameDesign(ids[1], 'Lungs');
    assert.deepEqual(ids.map(name), ['Engine', 'Lungs', 'Engine 3']);
    for (const id of ids) assert.ok(d.designs[name(id)], name(id));
    assert.deepEqual(Object.keys(d.designs).sort(), ['Engine', 'Engine 3', 'Heart', 'Lungs']);
    assert.ok(
      d.designs.Lungs.ents.some((e) => e.design === 'Heart'),
      'what is inside is still called what it was',
    );
    /* and another of it is another of it */
    d.renameDesign(d.designs.Lungs.ents.find((e) => e.design === 'Heart') ? ids[1] : ids[0], 'Chest');
    d.enter(ids[1]);
    d.renameDesign(inner, 'Pump');
    d.leave();
    assert.ok(d.designs.Chest.ents.some((e) => e.design === 'Pump'));
    assert.ok(!d.designs.Heart);
  });
  test('a box that goes its own way, and then does not after all, leaves nothing behind', () => {
    const d = new Desk(levelById('bellows')),
      one = d.do(() =>
        d.place(
          d.args(
            d.cards().find((c) => c.key === 'box')!,
            10,
            3.5,
          ),
        ),
      );
    assert.ok(one.ok, one.why);
    d.learn(one.ent);
    const two = d.do(() =>
      d.place(
        d.args(
          d.cards().find((c) => c.design)!,
          10,
          9.5,
        ),
      ),
    );
    assert.ok(two.ok, two.why);
    const own = () =>
        d
          .cards()
          .filter((c) => c.design)
          .map((c) => c.design),
      before = own();
    assert.equal(before.length, 1);
    assert.ok(d.separate(two.ent!.id).ok);
    assert.equal(own().length, 2);
    d.undo();
    assert.deepEqual(own(), before);
    d.redo();
    assert.equal(own().length, 2);
  });
  test('levels fold up and go in the gap', () => {
    const d = new Desk(levelById('three-two-again')),
      c = d.cards()[0];
    assert.equal(c.key, 'fold:two-one');
    assert.equal(c.left, 1);
    assert.ok(!d.consider(() => d.place(d.args(c, 3, 3))).ok);
    const a = d.consider(() => d.place(d.args(c, 16, 7)));
    assert.ok(a.ok, a.why);
    d.commit();
    assert.equal(d.cards()[0].left, 0);
    d.enter(a.ent!.id);
    assert.ok(d.sealed);
  });
  test('one page swaps for another in the gap, and the belts stay', () => {
    const L = levelById('self'),
      d = new Desk(L, Desk.load(L, pack(solved('self').plot)));
    assert.ok(d.verdict().ok);
    const n = d.root.links.length;
    const five = d.cards().find((c) => c.key === 'fold:five-three')!;
    assert.equal(five.left, 1);
    const a = d.do(() => d.place(d.args(five, 17, 6.5)));
    assert.ok(a.ok, a.why);
    assert.equal(d.root.links.length, n);
    const got = d.verdict().bells.map((b) => b.got);
    assert.ok(Math.abs(got[0] - (100 * 8) / 13) < 1e-6 && Math.abs(got[1] - (100 * 5) / 13) < 1e-6, 'eight to five: ' + got);
    assert.ok(!d.verdict().ok, 'close is not a ratio');
    const self = d.cards().find((c) => c.key === 'self')!;
    assert.equal(self.left, 1);
    assert.ok(d.do(() => d.place(d.args(self, 17, 6.5))).ok);
    assert.ok(d.verdict().ok);
  });
  test('a view that starts late keeps the same time', () => {
    for (const t0 of [0, 1234.5]) {
      const p = Desk.load(levelById('three-two'), pack(solved('three-two').plot))!;
      const flat = flatten(p);
      solvePlot(p, { flat });
      const s = new Transport();
      s.t = t0;
      s.load(flat);
      for (let i = 0; i < 60 * 30; i++) s.step(1 / 30);
      const b = p.ents.find((e) => e.type === 'bell')!;
      const m = rtOfEnt(b).marks.filter((q) => q.t > s.t - 12 && q.t <= s.t && !q.extra);
      assert.equal(m.length, 4, `from ${t0}`);
    }
  });
  test('cards that want what a belt carries', () => {
    const d = new Desk(levelById('fork'));
    const a = d.do(() => d.place(d.args(d.cards()[0], 3, 6.5)));
    assert.deepEqual(
      d.wanted({ k: 'ent', id: a.ent!.id }).map((c) => c.type),
      ['furnace'],
    );
  });
});
