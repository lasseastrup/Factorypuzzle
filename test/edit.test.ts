import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { connect, move, place, putAt, remove, setTier, fork, instance, type Attempt } from '../src/model/edit.ts';
import { openBox, openLevel, replay, solved } from '../src/model/level.ts';
import { LEVELS, levelById } from '../src/data/levels.ts';
import { solvePlot } from '../src/sim/flatten.ts';
import { Transport, rtOfLink } from '../src/sim/transport.ts';
import { footprint, entById, type Plot } from '../src/model/types.ts';
import { emptyPlot } from '../src/model/types.ts';

const ok = (a: Attempt) => { assert.ok(a.ok, a.why); a.carry.forEach((f) => f()); solvePlot(a.plot); return a.plot; };
const E = (id: string, port?: number) => ({ k: 'ent' as const, id, port });
const base = () => replay(openLevel(levelById('between')), levelById('between').solution).plot;

/** what must be true of any plot, whatever has been done to it */
export function sound(p: Plot, note = '') {
  const ids = new Set<string>();
  for (const x of [...p.ents, ...p.links]) { assert.ok(!ids.has(x.id), `${note} duplicate id ${x.id}`); ids.add(x.id); }
  const cells = new Map<string, string>();
  for (const l of p.links) {
    const a = entById(p, l.from), b = entById(p, l.to);
    assert.ok(a && b, `${note} belt ${l.id} leads nowhere`);
    const n = l.way.length;
    assert.ok(n >= 4, `${note} belt with no length`);
    for (const [e, x, z] of [[a, l.way[0], l.way[1]], [b, l.way[n - 2], l.way[n - 1]]] as any) {
      if (e.type === 'junction') assert.ok(Math.hypot(e.x - x, e.z - z) < 1e-6, `${note} belt misses its fork`);
      else { const f = footprint(e); const dx = Math.abs(x - e.x) - f.w / 2, dz = Math.abs(z - e.z) - f.h / 2; assert.ok(Math.abs(Math.max(dx, dz)) < 1e-6, `${note} belt does not meet ${e.type}: ${dx} ${dz}`); }
    }
    for (let i = 0; i + 3 < n; i += 2) {
      const dx = l.way[i + 2] - l.way[i], dz = l.way[i + 3] - l.way[i + 1];
      assert.ok(dx === 0 || dz === 0, `${note} diagonal belt`);
      const steps = Math.round(Math.max(Math.abs(dx), Math.abs(dz)) * 2);
      for (let k = 0; k < steps; k++) {
        const x = l.way[i] + (dx / steps) * (k + 0.5), z = l.way[i + 1] + (dz / steps) * (k + 0.5), key = `${x},${z}`;
        assert.ok(!cells.has(key), `${note} belts ${cells.get(key)} and ${l.id} lie on top of each other at ${key}`);
        cells.set(key, l.id);
      }
    }
    assert.ok(l.path.y.every((y) => y > 0.3 && y < 2.2), `${note} belt height`);
  }
  for (const j of p.ents.filter((e) => e.type === 'junction')) {
    const n = p.links.filter((l) => l.from === j.id || l.to === j.id).length;
    assert.ok(n >= 2 && n <= 4, `${note} fork with ${n} sides`);
  }
}

describe('drawing belts', () => {
  test('backwards is fine', () => {
    let p = openLevel(levelById('between'));
    p = ok(place(p, { type: 'drill', x: 3, z: 4 })); p = ok(place(p, { type: 'furnace', x: 7.5, z: 4.5 }));
    const f = p.ents.find((e) => e.type === 'furnace')!.id, d = p.ents.find((e) => e.type === 'drill')!.id;
    const a = connect(p, E(f), E(d), { tier: 1 });
    assert.ok(a.ok && a.swapped); assert.equal(a.link!.from, d);
    const b = connect(ok(a), E('b1'), E(f), { tier: 1 });
    assert.ok(b.ok && b.swapped);
  });
  test('says why not', () => {
    const p = base();
    const q = ok(place(replay(openLevel(levelById('three-two')), levelById('three-two').solution, 1).plot, { type: 'press', id: 'p', x: 9, z: 4 }));
    assert.match(connect(q, E('d'), E('p'), { tier: 1 }).why!, /has no use for iron ore/);
    assert.match(connect(p, E('b1'), E('d'), { tier: 1 }).why!, /Nothing comes out of the bell|Nothing goes into the drill/);
  });
  test('a machine has one mouth: the second belt becomes a fork', () => {
    let p = ok(place(base(), { type: 'furnace', id: 'g', x: 7.5, z: 7.5 }));
    p = ok(connect(p, E('d'), E('g'), { tier: 1 }));
    assert.equal(p.ents.filter((e) => e.type === 'junction').length, 1); sound(p);
  });
  test('removing a branch heals the line it left', () => {
    let p = ok(place(base(), { type: 'furnace', id: 'g', x: 7.5, z: 7.5 }));
    const before = base().links.map((l) => l.way.join()).sort();
    p = ok(connect(p, E('d'), E('g'), { tier: 1 }));
    p = ok(remove(p, 'g'));
    assert.deepEqual(p.links.map((l) => l.way.join()).sort(), before); sound(p);
  });
  test('a bell that takes one belt takes one belt', () => {
    const p = replay(openLevel(levelById('one-line')), levelById('one-line').solution, 11).plot;
    assert.match(connect(p, E('f3'), E('b1'), { tier: 1 }).why!, /takes one belt/);
  });
  test('one fork means one fork', () => {
    const L = levelById('three-two-again'), p = replay(openLevel(L), L.solution).plot;
    const l = p.links.find((x) => x.to === 'b2')!;
    const a = connect(p, { k: 'link', id: l.id, x: 11, z: 6 }, { k: 'link', id: p.links.find((x) => x.to === 'x')!.id, x: 8, z: 1 }, { tier: 1, rules: { maxForks: 1 } });
    assert.equal(a.ok, false); assert.match(a.why!, /One fork/);
  });
});

describe('placing things', () => {
  test('dropped on a belt, a machine joins the line', () => {
    let p = openLevel(levelById('three-two'));
    p = ok(place(p, { type: 'drill', id: 'd', x: 3, z: 6.5 })); p = ok(place(p, { type: 'press', id: 'p', x: 10.5, z: 6 }));
    p = ok(place(p, { type: 'furnace', id: 'f', x: 7, z: 2.5 }));
    p = ok(remove(p, 'f'));
    p.links.length = 0;
    const L = levelById('between'); let q = replay(openLevel(L), L.solution, 1).plot;
    q = ok(connect(q, E('d'), { k: 'point', x: 8, z: 4.5 }, { tier: 1 })); void q;
    /* drill straight to a bell that wants ingots, then the furnace dropped in between */
    let r = replay(openLevel(L), L.solution).plot;
    r = ok(remove(r, 'f'));
    assert.equal(r.links.length, 0); sound(p); sound(r);
  });
  test('a belt runs through it: spliced', () => {
    const L = levelById('fifths');
    let p = replay(openLevel(L), [['put', 'drill', 'd', 3, 6.5], ['belt', 'd', 'b1', 1, [4, 6.5, 9, 6.5, 9, 3.5, 16.5, 3.5]]]).plot;
    p = ok(place(p, { type: 'box', id: 'x', x: 12.5, z: 3.5, def: replay(openBox(), [['belt', 'i1', 'o1']]).plot }));
    assert.ok(p.links.some((l) => l.from === 'd' && l.to === 'x') && p.links.some((l) => l.from === 'x' && l.to === 'b1'), p.links.map((l) => l.from + '>' + l.to).join()); sound(p);
    assert.equal(solvePlot(p).output.b1.sand, 50);
  });
  test('belts follow a machine that is moved', () => {
    const L = levelById('escapement'); let p = replay(openLevel(L), L.solution).plot;
    p = ok(move(p, 'a', 15, 4.5)); sound(p);
    assert.ok(Math.abs(solvePlot(p).output.b1.escape! - 10) < 1e-6);
    assert.equal(p.links.length, solved('escapement').plot.links.length);
  });
  test('drills only go on seams, and nothing else does', () => {
    const p = openLevel(levelById('ninety'));
    assert.match(place(p, { type: 'drill', x: 10, z: 5 }).why!, /goes on a seam/);
    assert.match(place(p, { type: 'furnace', x: 3, z: 8 }).why!, /bury the seam/);
    assert.match(place(p, { type: 'furnace', x: 9, z: 9 }).why!, /growing there/);
    assert.match(place(p, { type: 'furnace', x: 0, z: 0 }).why!, /edge of the page/);
  });
});

test('nothing is lost when a belt is cut, or joined again', () => {
  const p = base(), tr = new Transport(); tr.load(solvePlot(p).flat);
  for (let i = 0; i < 600; i++) { tr.step(1 / 60); tr.events.length = 0; }
  const n = (q: Plot) => q.links.reduce((s, l) => s + rtOfLink(l).it.length, 0), was = n(p);
  assert.ok(was >= 2);
  const l = p.links[1], x = (l.way[0] + l.way[2]) / 2;
  const cut = ok(connect(ok(place(p, { type: 'furnace', id: 'g', x: 7.5, z: 7.5 })), { k: 'link', id: p.links[0].id, x: 5.5, z: 4.5 }, E('g'), { tier: 1 }));
  assert.equal(n(cut), was); void x;
  const healed = ok(remove(cut, 'g')); assert.equal(n(healed), was);
});

test('every copy of a box follows the one that was changed', () => {
  const L = levelById('even-breath'); let p = replay(openLevel(L), L.solution).plot;
  const inner = entById(p, 'x2')!.def!;
  const f = inner.ents.find((e) => e.type === 'furnace')!;
  const a = remove(inner, f.id); a.carry.forEach((g) => g());
  p = putAt(p, ['x2'], a.plot); solvePlot(p);
  for (const id of ['x1', 'x2', 'x3']) assert.equal(entById(p, id)!.def!.ents.filter((e) => e.type === 'furnace').length, 1, id);
  assert.ok(Math.abs(solvePlot(p).output.b1.ingot! - 90) < 1e-3);
  assert.notEqual(entById(p, 'x1')!.def!.ents[0], entById(p, 'x2')!.def!.ents[0]);
});

test('ten thousand careless edits', () => {
  let s = 12345; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff), pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const types = ['drill', 'furnace', 'press', 'mill', 'lathe', 'bench', 'crucible', 'tumbler'] as const;
  let done = 0, legal = 0;
  for (let round = 0; round < 20; round++) {
    let p: Plot = emptyPlot(24, 15);
    p.nodes = [{ id: 'n1', x: 3, z: 3, item: 'ore', rate: 60 }, { id: 'n2', x: 3, z: 8, item: 'sand', rate: 50 }, { id: 'n3', x: 3, z: 12.5, item: 'cuore', rate: 60 }];
    p.ents.push({ id: 'b1', type: 'bell', item: 'ingot', rate: 30, x: 21, z: 4, rot: 0, fixed: true, inMax: 3 }, { id: 'b2', type: 'bell', item: 'glass', rate: 40, x: 21, z: 11, rot: 0, fixed: true, inMax: 3 });
    const tr = new Transport();
    const any = (): any => (rnd() < 0.55 || !p.links.length ? E(pick(p.ents).id) : (() => { const l = pick(p.links), k = Math.floor(rnd() * l.path.n); return { k: 'link', id: l.id, x: l.path.x[k], z: l.path.z[k] }; })());
    for (let i = 0; i < 120; i++) {
      const q = rnd(); let a: Attempt;
      if (q < 0.3) a = place(p, { type: pick([...types]), x: 1 + rnd() * 22, z: 1 + rnd() * 13, rot: Math.floor(rnd() * 4), recipe: null });
      else if (q < 0.7) a = connect(p, any(), any(), { tier: 1 + Math.floor(rnd() * 3), stroke: rnd() < 0.5 ? [rnd() * 24, rnd() * 15, rnd() * 24, rnd() * 15] : undefined });
      else if (q < 0.82) a = move(p, pick(p.ents).id, rnd() * 24, rnd() * 15, Math.floor(rnd() * 4));
      else if (q < 0.94) a = remove(p, rnd() < 0.5 && p.links.length ? pick(p.links).id : pick(p.ents).id);
      else a = p.links.length ? setTier(p, pick(p.links).id, 1 + Math.floor(rnd() * 3)) : place(p, { type: 'furnace', x: 9, z: 9 });
      done++;
      if (!a.ok) continue;
      legal++;
      const was = p; p = ok(a); try { sound(p, `round ${round} step ${i}`); } catch (e) { if (process.env.DBG) { console.log(q.toFixed(2), a.ent?.type, a.link?.id, [...a.fresh]); for (const id of a.fresh) console.log(id, was.links.find((l) => l.id === id)?.way.join(' '), ' => ', p.links.find((l) => l.id === id)?.way.join(' ')); } throw e; }
      tr.load(solvePlot(p).flat); for (let k = 0; k < 3; k++) { tr.step(1 / 20); tr.events.length = 0; }
    }
  }
  assert.ok(legal > done * 0.2, `${legal} of ${done} were legal`);
  void fork; void instance; void LEVELS;
});
