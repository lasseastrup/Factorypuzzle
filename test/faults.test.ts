/* Things that went wrong once, when somebody else had the book in their hands. */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4 } from 'three';
import { Hand, LEVELS, PlotView, canvas, disk, game, heatOf, log, sit, until, wait, win } from './rig.ts';
import { openBox, openLevel, replay, solved } from '../src/model/level.ts';
import { spread } from '../src/ui/spread.ts';
import { aside, over, type Edges } from '../src/ui/aside.ts';
import { connect, instance, move, place, remove, type Attempt } from '../src/model/edit.ts';
import { pack, unpack } from '../src/model/pack.ts';
import { footprint } from '../src/model/types.ts';
import { levelById } from '../src/data/levels.ts';
import { CROSS } from '../src/render/stage.ts';
import { printPage } from '../src/render/page.ts';

const card = (type: string) => (c: any) => c.type === type && !c.design && !c.fold && !c.self,
  P = (g: any) => g.desk.root,
  of = (g: any, type: string) => P(g).ents.find((e: any) => e.type === type);
const done = (a: Attempt) => {
  assert.ok(a.ok, a.why);
  return a.plot;
};
const belts = (g: any) => P(g).links.length,
  input = (type: string) => ({
    matches: (s: string) => s.split(',').some((q) => q.trim() === 'input' || q.trim() === `[type=${type}]`),
    closest: () => null,
  });
const GLASS: [number, number][] = [
  [320, 568],
  [360, 640],
  [360, 740],
  [375, 667],
  [390, 664],
  [390, 844],
  [393, 659],
  [412, 732],
  [430, 932],
  [667, 375],
  [844, 390],
  [820, 1180],
  [1280, 720],
  [2560, 1080],
];

describe('the camera', () => {
  for (const [w, h] of GLASS)
    test(`has somewhere to stand on a glass of ${w}×${h}`, () => {
      const g = game({ done: LEVELS.map((l) => l.id), w, h }),
        pose = g.stage.pose.bind(g.stage);
      let n = 0;
      g.S.flags.ended = 1;
      g.stage.pose = (...a: any[]) => {
        if (++n > 60000) throw new Error('it goes on looking for ever');
        return pose(...a);
      };
      for (const id of ['meadow', 'highlands', 'sea', 'snow', 'void']) {
        g.worldId = id;
        g.stage.enter(id);
        n = 0;
        g.above(id, 0.01);
        let T = g.stage.to;
        for (const k of ['x', 'y', 'z', 'dist', 'fov']) assert.ok(Number.isFinite(T[k]), `${id}: ${k} is ${T[k]}`);
        if (id !== 'void')
          assert.ok(g.high(T) < CROSS, `${id}: the eye is ${g.high(T).toFixed(0)} from the middle, and the glass is at ${CROSS}`);
        g.levelsOf(id).forEach((l: any, i: number) => {
          n = 0;
          g.take(i, true, 0.01);
          T = g.stage.to;
          assert.ok(Number.isFinite(T.x + T.y + T.z + T.dist) && T.dist > 4 && T.dist < 230, `${l.id}: ${JSON.stringify(T)}`);
          if (id !== 'void') assert.ok(g.high(T) < CROSS, `${l.id}: out through the glass`);
          g.stage.cut({ ...T });
          g.stage.pose(g.stage.cam, T);
          g.stage.cam.updateMatrixWorld?.();
          for (const [x, z] of [
            [0, 0],
            [l.w, 0],
            [l.w, l.h],
            [0, l.h],
          ]) {
            const s = g.toScreen(x, 0, z);
            assert.ok(
              s.x > -1 && s.x < w + 1 && s.y > -1 && s.y < h + 1,
              `${l.id}: the corner ${x},${z} is at ${s.x.toFixed(0)},${s.y.toFixed(0)}`,
            );
          }
          g.drop();
        });
      }
    });
  test('backs away from a page through the glass, not against it', async () => {
    for (const [w, h] of [
      [360, 640],
      [390, 844],
      [1280, 720],
    ]) {
      const g = await sit('organ', { w, h }),
        hand = new Hand(g);
      for (let i = 0; i < 40 && g.desk; i++) {
        hand.wheel(120, [w / 2, h / 2]);
        await wait(g, 0.05);
        assert.ok(g.high(g.stage.to) < CROSS, `${w}×${h}`);
      }
      assert.equal(g.desk, null, `${w}×${h}: still at the page`);
    }
  });
});

describe('two clicks', () => {
  test('are two clicks, even if the card of the machine has come up in between', async () => {
    const g = await sit('even-breath'),
      hand = new Hand(g),
      e = await hand.put(card('box'), 9, 2.5),
      press = ([x, y]: number[]) => {
        let heard = true;
        g.ui.tagEl.fire('pointerdown', { clientX: x, clientY: y });
        g.ui.tagEl.fire('click', {
          stopPropagation() {
            heard = false;
          },
        });
        return heard;
      };
    hand.click(hand.px(e.x, e.z));
    await wait(g, 0.1);
    assert.ok(!press(hand.px(e.x, e.z)), 'something on the card has been pressed');
    assert.equal(g.desk.path.length, 1, 'the box does not open');
    hand.key('Escape');
    await wait(g, 1.5);
    hand.click(hand.px(e.x, e.z));
    await wait(g, 0.6);
    assert.ok(press(hand.px(e.x, e.z)), 'a little later, it is a button like any other');
    assert.equal(g.desk.path.length, 0);
  });
});

describe('nothing happens behind anybody’s back', () => {
  test('a shape that closes waits for the sheet to be shut', async () => {
    const g = await sit('three-two');
    g.desk.fill(solved('three-two').plot);
    await wait(g, 1);
    g.ui.sheet('menu');
    await wait(g, 60);
    assert.ok(g.shutAt >= 0, 'it has closed');
    assert.ok(!g.S.done['three-two']);
    g.ui.closeSheet();
    assert.ok(await until(g, () => !!g.S.done['three-two'], 10));
  });
  test('and for the picture to be taken', async () => {
    const g = await sit('three-two');
    g.desk.fill(solved('three-two').plot);
    await wait(g, 1);
    g.photo = true;
    await wait(g, 60);
    assert.ok(!g.S.done['three-two']);
    g.photo = false;
    assert.ok(await until(g, () => !!g.S.done['three-two'], 10));
  });
  test('nothing can be undone during a scene', async () => {
    const g = await sit('three-two'),
      h = new Hand(g);
    g.desk.fill(solved('three-two').plot);
    const n = belts(g);
    g.cine = true;
    h.key('z', { ctrlKey: true });
    assert.equal(belts(g), n);
    g.cine = false;
    h.key('z', { ctrlKey: true });
    assert.notEqual(belts(g), n);
  });
  test('a page somebody sent is not walked out of when it rings', async () => {
    const g = await sit('even-breath'),
      L = { ...g.level, id: 'visit' };
    g.desk.fill(solved('even-breath').plot);
    g.extra = { level: L, kind: 'visit', day: '' };
    g.desk.level = L;
    await wait(g, 1);
    const b = of(g, 'box');
    g.enterBox(b.id);
    await wait(g, 90);
    assert.ok(g.shutAt >= 0, 'it rings');
    assert.equal(g.desk.path.length, 1);
  });
  test('one can go somewhere else in the middle of a scene, and stay there', async () => {
    const g = await sit('escapement');
    g.desk.fill(solved('escapement').plot);
    assert.ok(await until(g, () => !!g.S.done.escapement, 170));
    await wait(g, 8);
    g.ask('next');
    assert.ok(await until(g, () => log.some((t) => /All the way out/.test(t)), 60));
    g.ui.sheet('menu');
    await wait(g, 24);
    assert.equal(g.director.pulling, false, 'nor does it begin behind the menu');
    g.director.travel('meadow', 3);
    await wait(g, 40);
    assert.equal(g.worldId, 'meadow');
    assert.equal(g.level?.id, 'fork');
    assert.equal(g.cine, false);
    assert.equal(g.stage.fade, 0);
    assert.ok(!g.director.pulling && g.stage.to.dist < 90, 'nobody else has the camera');
  });
  test('and look at another page while the first one fills', async () => {
    const g = await sit('even-breath');
    g.S.flags['out.meadow'] = 1;
    g.desk.fill(solved('even-breath').plot);
    await wait(g, 3);
    g.director.travel('meadow', 0);
    await wait(g, 20);
    assert.equal(g.stage.fade, 0);
    g.director.travel('highlands', 2);
    await wait(g, 90);
    assert.equal(g.level?.id, 'even-breath');
    assert.ok(g.S.done['even-breath']);
    assert.equal(g.stage.fade, 0);
    assert.equal(g.cine, false);
  });
  test('the first lesson starts again when one comes back to it', async () => {
    const g = game();
    g.director.cover();
    g.ask('begin');
    assert.ok(await until(g, () => g.director.coaching, 60));
    g.S.settings.all = true;
    g.director.travel('meadow', 2);
    await wait(g, 4);
    assert.equal(g.director.coaching, false);
    g.director.travel('meadow', 0);
    await wait(g, 1);
    assert.equal(g.director.coaching, true);
    assert.equal(g.level.id, 'between');
  });
  test('what is hurried does not hurry what comes after it', async () => {
    const g = await sit('self', { done: LEVELS.map((l) => l.id) });
    g.director.epilogue(true);
    assert.ok(await until(g, () => g.story.speaking === 'fin.name', 30));
    await wait(g, 1.5);
    g.ask('skip');
    assert.ok(await until(g, () => g.story.speaking === 'fin.thanks', 20), 'the last words are still said');
  });
});

describe('stepping back', () => {
  const last = async (o = {}) => {
    const g = await sit('escapement', o);
    g.desk.fill(solved('escapement').plot);
    assert.ok(await until(g, () => !!g.S.done.escapement, 170));
    await wait(g, 8);
    g.ask('next');
    return g;
  };
  for (const how of ['the button', 'Esc'])
    test(`by ${how}, as soon as it has been asked for`, async () => {
      const g = await last(),
        h = new Hand(g);
      assert.ok(await until(g, () => !!g.director.outward, 40), 'it is asked for');
      const t = g.clock;
      if (how === 'Esc') h.key('Escape');
      else g.ask('home');
      assert.ok(await until(g, () => g.worldId === 'highlands', 12), 'and it is done');
      assert.ok(g.clock - t < 13);
    });
  test('not while a picture is being taken', async () => {
    const g = await last();
    assert.ok(await until(g, () => !!g.director.outward, 40));
    g.photo = true;
    await wait(g, 24);
    assert.equal(g.director.pulling, false);
    g.photo = false;
    assert.ok(await until(g, () => g.worldId === 'highlands', 20));
  });
  test('and out of the last world of all, once it is over', async () => {
    const g = await sit('self', { done: LEVELS.map((l) => l.id) });
    g.S.flags.ended = 1;
    assert.equal(g.mayLeave('void'), true);
    g.leavePage();
    await wait(g, 1);
    void g.director.stepOut();
    await wait(g, 0.5);
    assert.ok(g.director.pulling);
    assert.equal(g.mayLeave('void'), true, 'the glass gives way');
  });
});

describe('belts', () => {
  /** page nineteen as somebody had it: one lamp, one fork, both bells fed */
  const nineteen = async (touch = false) => {
    const g = await sit('two-one'),
      h = new Hand(g, touch);
    await h.drag([2, 11, 2.5, 9, 6.5, 11]);
    await h.drag([...P(g).links[0].way.slice(2, 4), 6.5, 8.5, 11, 11]);
    return { g, h };
  };
  test('a quarter can be sent back to where it came from, whichever way it is drawn', async () => {
    const { g } = await nineteen(),
      J = P(g).ents.filter((e: any) => e.type === 'junction');
    assert.equal(J.length, 1);
    const saved = JSON.stringify(g.desk.save()),
      long = P(g).links.find((l: any) => l.to === P(g).ents.filter((e: any) => e.type === 'bell')[1].id),
      w = long.way,
      z = w[w.length - 3],
      ends = [w[w.length - 4], J[0].x];
    void saved;
    for (const touch of [false, true])
      for (const [a, b, dz] of [
        [-0.6, 0, 0],
        [-1.2, -1, 0],
        [-0.6, 0.3, -0.1],
        [-2, -0.6, 0],
      ]) {
        const q = await nineteen(touch),
          n = belts(q.g),
          x0 = ends[0] + a;
        await q.h.drag([x0, z, ends[1] + b, J[0].z + dz]);
        const v = q.g.desk.verdict();
        assert.ok(belts(q.g) > n, `${touch ? 'finger' : 'mouse'} ${a},${b}: ${log.at(-1)}`);
        assert.ok(v.bells[1].got < v.bells[0].got, `${a},${b}: ${v.bells.map((k: any) => k.got)}`);
      }
  });
  test('a line along a belt that is there already says so, once it is let go of', async () => {
    const g = await sit('two-one'),
      h = new Hand(g);
    await h.drag([2, 11, 2.5, 8.5, 9, 8.5, 11, 11]);
    const l = P(g).links[0];
    assert.equal(belts(g), 1);
    const w = l.way;
    let k = 0;
    for (let i = 0; i + 3 < w.length; i += 2) if (Math.abs(w[i + 2] - w[i]) > Math.abs(w[k + 2] - w[k])) k = i;
    const z = w[k + 1],
      a = w[k] + 1.2,
      b = w[k + 2] - 1.2;
    assert.ok(b - a > 2, 'there is a long straight in it');
    for (const [x0, x1] of [
      [a, b],
      [b, a],
    ]) {
      log.length = 0;
      await h.drag([x0, z, x1, z], false);
      assert.equal(g.ui.note_, null, 'not while it is being drawn');
      h.up(h.px(x1, z));
      await wait(g, 0.1);
      assert.equal(belts(g), 1);
      assert.match(log.at(-1) || '', /already there/, `${x0} to ${x1}`);
    }
  });
  /** page twenty, with everything where it should be but what comes out of the folded page */
  const twenty = async () => {
    const g = await sit('three-two-again');
    g.desk.fill(solved('three-two-again').plot);
    const x = of(g, 'box'),
      j = of(g, 'junction');
    for (const l of P(g).links.slice()) if (l.from === x.id) assert.ok(g.desk.remove(l.id).ok);
    return { g, x, j };
  };
  test('the two ways out of a folded page are two different belts', async () => {
    const { g, x, j } = await twenty(),
      draw = (port: number, to: any) => {
        const a = g.desk.connect({ k: 'ent', id: x.id, port }, to, 1, [], 1);
        assert.ok(a.ok, `${port}: ${a.why}`);
        g.desk.commit(a, 'connect');
      },
      from = () => P(g).links.filter((l: any) => l.from === x.id);
    draw(0, { k: 'ent', id: j.id });
    const first = JSON.stringify(from()[0].way);
    /* the fork is full now, and that is what is said about it */
    assert.match(g.desk.connect({ k: 'ent', id: x.id, port: 1 }, { k: 'ent', id: j.id }, 1, [], 1).why, /four sides/);
    assert.ok(g.desk.remove(P(g).links.find((l: any) => l.from === j.id && l.to !== x.id).id).ok);
    draw(1, { k: 'ent', id: j.id });
    assert.deepEqual(
      from()
        .map((l: any) => l.fromPort)
        .sort(),
      [0, 1],
    );
    assert.equal(JSON.stringify(from().find((l: any) => l.fromPort === 0).way), first, 'the first is where it was');
  });
  test('a belt let go nearest to a way out of a box still finds the way in', async () => {
    const { g, x, j } = await twenty();
    g.desk.remove(P(g).links.find((l: any) => l.to === x.id).id);
    for (const port of [0, 1]) {
      const a = connect(
        g.desk.root,
        { k: 'ent', id: of(g, 'source').id },
        { k: 'ent', id: x.id, port },
        { tier: 1, rules: g.desk.rules, hand: 1 },
      );
      assert.ok(a.ok, `${port}: ${a.why}`);
      assert.equal(a.link!.toPort || 0, 0);
    }
    void j;
  });
  test('what runs behind a bell can be taken hold of', async () => {
    const g = await sit('two-one'),
      h = new Hand(g);
    await h.drag([2, 11, 2.5, 9, 9.8, 9, 11, 11]);
    const [a, b] = P(g).ents.filter((e: any) => e.type === 'bell'),
      l = P(g).links.find((q: any) => q.to === b.id),
      i = [...l.way.keys()]
        .filter((k) => k % 2 === 0 && k + 3 < l.way.length && l.way[k + 1] === l.way[k + 3] && a.z - l.way[k + 1] < 2.1)
        .at(-1)!;
    assert.ok(i != null, `it passes close behind: ${l.way}`);
    const z = l.way[i + 1],
      p = h.px(Math.max(a.x + 0.8, Math.min(l.way[i], l.way[i + 2]) + 0.4), z),
      hit = g.hands.at(p[0], p[1]);
    assert.equal(hit.ent, null);
    assert.equal(hit.link, l.id);
    const top = g.toScreen(a.x, 0.9, a.z);
    assert.equal(g.hands.at(top.x, top.y).ent, a.id, 'but a bell is still a bell');
  });
});

describe('what comes out of a furnace', () => {
  /** a page that runs, and what is drawn of the things on it */
  const running = (id: string) => {
    const said: any[][] = [],
      view: any = new (PlotView as any)(
        { batch: { draw: (...a: any[]) => said.push(a) } },
        instance(solved(id).plot),
        new Matrix4(),
      );
    return {
      view,
      sim: view.sim,
      go(secs: number, each: () => void = () => {}) {
        for (let i = 0; i < secs * 30; i++) {
          view.sim.step(1 / 30);
          view.sim.events.length = 0;
          each();
        }
      },
      /** how hot each thing on a belt is drawn, and how far along it is */
      riding(k: any): [number, number][] {
        said.length = 0;
        view.riders(k.l.src, view.M, {}, false);
        const at = k.rt.it.filter((s: number) => s >= 0);
        assert.equal(said.length, at.length);
        return said.map((a, i) => [at[i], a[6]]);
      },
      drawn: said,
    };
  };
  test('goes on cooling through every split, every merge and every box, on every page', () => {
    let hot = 0,
      met = 0;
    for (const { id } of LEVELS) {
      const { sim, go, riding } = running(id),
        /* how long a thing has been under way when it comes onto a belt, if it came by the shortest way there is */
        way = new Map<any, number>(
          sim.lks.map((k: any) => [k, ['machine', 'drill', 'source'].includes(k.from.kind) ? 0 : Infinity]),
        );
      for (let n = 0; n < sim.lks.length; n++)
        for (const k of sim.lks)
          for (const j of k.from.ins) if (way.get(k)) way.set(k, Math.min(way.get(k)!, way.get(j)! + j.len / j.v));
      go(30, () => {
        for (const k of sim.lks)
          for (const [s, heat] of riding(k)) {
            const most = heatOf(k.rt.item, way.get(k)! + s / k.v);
            assert.ok(
              Number.isFinite(heat) && heat <= most + 1e-6,
              `${id}: ${k.rt.item} is at ${heat.toFixed(2)} and can only be at ${most.toFixed(2)}`,
            );
            if (heat > 0.05) hot++;
            if (heat > 0.05 && way.get(k)) met++;
          }
      });
    }
    /* and it is not because nothing is hot any more */
    assert.ok(hot > 1000 && met > 100, `${hot}, and ${met} of them beyond a fork or a box`);
  });
  test('is hottest at the furnace, and cold three seconds later, on any belt', () => {
    const { sim, go, riding } = running('one-line'),
      f = sim.lks.filter((k: any) => k.from.kind === 'machine');
    let most = 0;
    go(20, () => {
      for (const k of f) for (const [s, heat] of riding(k)) if (s < 0.1) most = Math.max(most, heat);
    });
    assert.ok(most > 0.55, `${most}`);
    assert.equal(heatOf('ingot', 3), 0);
    assert.equal(heatOf('ore', 0), 0);
  });
  test('cools down in a queue as well', () => {
    const { view, sim, go, riding } = running('one-line');
    go(20);
    /* the bell is taken away, and everything stands still up to the furnaces */
    view.set(done(remove(view.plot, view.plot.links.find((l: any) => l.to === 'b1').id)));
    go(30);
    const L = sim.lks.filter((k: any) => k.rt.item === 'ingot');
    assert.ok(
      L.length > 3 && L.some((k: any) => k.rt.backed && k.from.kind === 'machine' && k.rt.it.at(-1) < 0.6),
      'they do not queue',
    );
    for (const k of L) for (const [, heat] of riding(k)) assert.equal(heat, 0);
  });
  test('is as hot when it falls into the bell as it was at the end of its belt', () => {
    const { view, go, drawn } = running('between'),
      bell = view.plot.ents.find((e: any) => e.type === 'bell'),
      heats = new Set<number>();
    go(20, () => {
      drawn.length = 0;
      view.ent(bell, view.plot, view.M, 1, '', { ppu: 40, quiet: true }, true, 0);
      for (const a of drawn) if (a[0] === 'item.ingot') heats.add(a[6]);
    });
    const end = view.plot.links.find((l: any) => l.to === bell.id).length / 1.5;
    assert.ok(heats.size > 5);
    assert.ok(
      Math.abs(Math.max(...heats) - heatOf('ingot', end)) < 0.03,
      `${Math.max(...heats)} and not ${heatOf('ingot', end)}`,
    );
  });
});

describe('a phone held sideways', () => {
  /** width and height in Safari, what the phone keeps for itself at the sides and below, and how large the writing is */
  const SIDEWAYS: [number, number, number, number, number][] = [
    [667, 325, 0, 0, 1],
    [844, 300, 47, 21, 1],
    [844, 340, 47, 21, 1],
    [844, 340, 47, 21, 1.4],
    [852, 343, 59, 21, 1.15],
    [932, 380, 59, 21, 1],
  ];
  const buttons = (w: number, side: number): Edges => [w - side - 288, 14, w - side - 16, 54];
  /** what a finger does to a card, and to the page */
  const finger = (id: number, [x, y]: number[]) => ({ pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: y });

  for (const [w, h, side, sill, k] of SIDEWAYS)
    test(`has room beside every page for what explains a machine, at ${w}×${h}${k > 1 ? ' with large writing' : ''}`, () => {
      const g = game({ done: LEVELS.map((l) => l.id), w, h });
      g.S.flags.ended = 1;
      g.ui.insets = () => ({ top: 62, bottom: 96 + sill, side: 26 });
      for (const id of ['meadow', 'highlands', 'sea', 'snow', 'void']) {
        g.worldId = id;
        g.stage.enter(id);
        g.above(id, 0.01);
        g.levelsOf(id).forEach((l: any, i: number) => {
          g.take(i, true, 0.01);
          const page = g.leaf(),
            tray: Edges = [side + 8, h - sill - 78, w * 0.62, h - sill],
            room = aside(h, buttons(w, side), page, [tray], h - sill, k)!;
          assert.ok(room, l.id);
          assert.equal(over(room, page), 0, `${l.id}: it stands on the page`);
          assert.equal(over(room, tray), 0, `${l.id}: it stands on the tray`);
          assert.equal(over(room, buttons(w, side)), 0, `${l.id}: it stands on the buttons`);
          assert.ok(room[2] - room[0] >= 132 * k, `${l.id}: only ${(room[2] - room[0]).toFixed(0)} wide`);
          assert.ok(room[3] - room[1] >= 130, `${l.id}: only ${(room[3] - room[1]).toFixed(0)} high`);
          g.drop();
        });
      }
    });
  test('and nothing else needs it', () => {
    const page: Edges = [40, 90, 1000, 600];
    for (const h of [520, 664, 746, 1180]) assert.equal(aside(h, buttons(1180, 0), page, [], h), null);
  });
  test('it is no wider than it has to be, and stops above what it would stand on', () => {
    const bar = buttons(844, 47),
      wide = aside(340, bar, [300, 70, 420, 220], [], 319)!,
      near = aside(340, bar, [0, 0, 844, 340], [], 319)!,
      none = aside(340, bar, null, [], 319)!;
    assert.deepEqual(wide, [781 - 240, 62, 781, 319]);
    assert.deepEqual(near, [781 - 168, 62, 781, 319], 'a page that is everywhere leaves it as much as it needs');
    assert.deepEqual(none, [781 - 168, 62, 781, 319]);
    const belts: Edges = [644, 257, 718, 309],
      tray: Edges = [100, 230, 560, 309];
    assert.equal(
      aside(340, bar, [279, 73, 565, 222], [tray, belts], 319)![3],
      257 - 8,
      'the belts reach in under it, and the tray does not',
    );
  });
  test('knows where the page will be before the eye has got there', async () => {
    const g = await sit('organ', { w: 844, h: 340 });
    g.zoom(0.6, 500, 150);
    const page = g.leaf(),
      { w, h } = g.desk.plot,
      now = g.toScreen(w, 0.3, 0).x;
    g.stage.cut({ ...g.stage.to });
    await wait(g, 0.1);
    const c = [g.toScreen(0, 0.3, 0), g.toScreen(w, 0.3, 0), g.toScreen(w, 0.3, h), g.toScreen(0, 0.3, h)];
    assert.ok(
      Math.abs(page[0] - Math.min(...c.map((q) => q.x))) < 1.5 && Math.abs(page[2] - Math.max(...c.map((q) => q.x))) < 1.5,
    );
    assert.ok(
      Math.abs(page[1] - Math.min(...c.map((q) => q.y))) < 1.5 && Math.abs(page[3] - Math.max(...c.map((q) => q.y))) < 1.5,
    );
    assert.ok(Math.abs(now - c[1].x) > 20, 'and it was not there yet');
  });
  test('says no more about a machine once the page is touched', async () => {
    const g = await sit('one-line', { w: 844, h: 340 }),
      h = new Hand(g, true),
      c = g.ui.cards_.find(card('furnace'));
    let said: any = 0;
    g.ui.arm = (k: string | null) => (said = k);
    g.ui.info = (q: any) => (said = q);
    const at = [300, 290];
    g.ask('card', c, finger(1, at));
    win.fire('pointerup', finger(1, at));
    assert.equal(said, c.key);
    h.down(h.px(10, 9));
    assert.equal(said, null, 'the finger is on the page, and wants to see it');
    assert.ok(g.armed, 'with the machine still in hand');
    h.up(h.px(10, 9));
    await wait(g, 0.1);
    assert.ok(of(g, 'furnace'));
    /* and nothing at all while one is pulled out of the tray */
    said = 0;
    g.ask('card', g.ui.cards_.find(card('furnace')), finger(2, at));
    for (let i = 1; i <= 4; i++) win.fire('pointermove', finger(2, [at[0], at[1] - i * 20]));
    assert.ok(g.armed);
    assert.equal(said, null);
  });
  test('comes nearer with two fingers, and what was chosen is still in hand', async () => {
    const g = await sit('one-line', { w: 844, h: 340 }),
      h = new Hand(g, true),
      at = [300, 290],
      nearer = async (first = true) => {
        const [x, y] = h.px(12, 7);
        if (first) canvas.fire('pointerdown', finger(8, [x - 30, y]));
        await wait(g, 0.05);
        canvas.fire('pointerdown', finger(9, [x + 30, y]));
        for (let i = 1; i <= 6; i++) {
          win.fire('pointermove', finger(8, [x - 30 - i * 6, y]));
          win.fire('pointermove', finger(9, [x + 30 + i * 6, y]));
          await wait(g, 1 / 30);
        }
        win.fire('pointerup', finger(8, [x - 66, y]));
        win.fire('pointerup', finger(9, [x + 66, y]));
        await wait(g, 0.5);
      };
    g.ask('card', g.ui.cards_.find(card('furnace')), finger(1, at));
    win.fire('pointerup', finger(1, at));
    const far = g.stage.to.dist,
      n = P(g).ents.length;
    await nearer();
    assert.ok(g.stage.to.dist < far * 0.8, `${far} to ${g.stage.to.dist}`);
    assert.equal(g.armed?.type, 'furnace');
    assert.equal(P(g).ents.length, n, 'and it has not been put down by it');
    h.down(h.px(12, 7));
    h.up(h.px(12, 7));
    await wait(g, 0.1);
    assert.ok(of(g, 'furnace'), log.at(-1));
    /* but what was being pulled out of the tray goes back to it */
    g.ask('card', g.ui.cards_.find(card('furnace')), finger(8, at));
    for (let i = 1; i <= 4; i++) win.fire('pointermove', finger(8, [at[0], at[1] - i * 20]));
    assert.ok(g.armed);
    await nearer(false);
    assert.equal(g.armed, null);
    assert.equal(P(g).ents.filter((e: any) => e.type === 'furnace').length, 1);
  });
});

describe('the tray', () => {
  test('what was pulled out of it and will not go has gone back', async () => {
    const g = await sit('one-line'),
      h = new Hand(g),
      c = g.ui.cards_.find(card('drill'));
    g.ask('card', c, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 600, clientY: 760 });
    for (let i = 1; i <= 8; i++) {
      const [x, y] = h.px(10, 9);
      h.move([600 + ((x - 600) * i) / 8, 760 + ((y - 760) * i) / 8]);
      await wait(g, 1 / 30);
    }
    h.up(h.px(10, 9));
    await wait(g, 0.1);
    assert.equal(g.armed, null);
    assert.ok(log.at(-1), 'and it says why');
    /* but one that was only chosen can be tried again */
    g.ask('card', c, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: 600,
      clientY: 760,
    });
    h.up([600, 760]);
    assert.ok(g.armed);
    h.click(h.px(10, 9));
    await wait(g, 0.1);
    assert.ok(g.armed, 'still in hand');
  });
  test('a card that is taken up again shows where it would go', async () => {
    const g = await sit('one-line'),
      h = new Hand(g),
      c = g.ui.cards_.find(card('furnace'));
    g.arm(c);
    h.move(h.px(9, 6));
    await wait(g, 0.1);
    assert.equal(g.ghosts.length, 1);
    g.unarm();
    await wait(g, 0.1);
    assert.equal(g.ghosts.length, 0);
    g.arm(c);
    await wait(g, 0.1);
    assert.equal(g.ghosts.length, 1);
  });
  test('a name typed into a box is typed into the box', async () => {
    const g = await sit('even-breath'),
      h = new Hand(g);
    await h.put(card('box'), 11, 6.5);
    await wait(g, 0.2);
    g.pick(of(g, 'box').id);
    const n = P(g).ents.length;
    for (const k of ['x', 'c', 'Backspace', '1', 'h']) win.fire('keydown', { key: k, target: input('text') });
    assert.equal(P(g).ents.length, n);
    assert.equal(g.armed, null);
    g.ui.sheet('name');
    win.fire('keydown', { key: 'Escape', target: input('text') });
    assert.equal(g.ui.sheetOpen, null, 'and Esc puts it away');
  });
  test('two fingers on a trackpad zoom in Safari as well', async () => {
    const g = await sit('three-two'),
      h = new Hand(g),
      far = () => g.stage.to.dist,
      was = far();
    h.pinch([1.05, 1.1, 1.25]);
    assert.ok(Math.abs(far() / was - 1 / 1.25) < 0.01, 'as far as they spread, not three times over');
    h.pinch([0.9, 0.8]);
    assert.ok(Math.abs(far() / was - 1) < 0.01, 'and back');
    /* a phone sends the same on top of its touches */
    const t = new Hand(g, true);
    t.down([400, 400]);
    const now = far();
    t.pinch([1.5]);
    assert.equal(far(), now);
    t.up([400, 400]);
  });
  test('a slider keeps its arrows and nothing else', async () => {
    const g = await sit('three-two'),
      t = input('range');
    g.photo = true;
    let shut = false;
    const was = g.director.photo;
    g.director.photo = (on: boolean) => {
      shut = !on;
      g.photo = on;
    };
    win.fire('keydown', { key: 'ArrowLeft', target: t });
    assert.equal(g.hands.keys.size, 0);
    win.fire('keydown', { key: 'Escape', target: t });
    assert.ok(shut);
    g.director.photo = was;
  });
});

describe('what it says about itself', () => {
  test('a belt that is only too narrow begins to glow, and is mentioned once', async () => {
    const g = await sit('escapement');
    g.desk.fill(solved('escapement').plot);
    const s = P(g).links.find((l: any) => l.item === 'screw');
    assert.ok(g.desk.tier(s.id, 1).ok);
    log.length = 0;
    await wait(g, 16);
    assert.deepEqual(g.thin.ids, [s.id]);
    assert.equal(log.filter((t) => /full, and there is more to come/.test(t)).length, 1);
    g.desk.tier(s.id, 2);
    assert.equal(g.thin.ids, null);
    await wait(g, 16);
    assert.ok(!g.thin.ids?.length, 'and once it is wide enough there is nothing to say');
    g.desk.tier(s.id, 1);
    await wait(g, 16);
    assert.deepEqual(g.thin.ids, [s.id]);
    assert.equal(log.filter((t) => /full, and there is more to come/.test(t)).length, 1);
  });
  test('but not one that is full because it is meant to be', async () => {
    for (const id of ['fork', 'three-two', 'one-line', 'manifold']) {
      const g = await sit(id);
      g.desk.fill(solved(id).plot);
      await wait(g, 14);
      assert.ok(!g.thin.ids?.length, id);
    }
  });
  test('a machine says what it is waiting for, not what it is not', async () => {
    const g = await sit('escapement');
    g.desk.fill(solved('escapement').plot);
    const s = P(g).links.find((l: any) => l.item === 'screw');
    g.desk.tier(s.id, 1);
    await wait(g, 60);
    const bench = P(g).ents.find((e: any) => e.id === s.to),
      lathe = P(g).ents.find((e: any) => e.id === s.from);
    assert.match(g.entTag(bench).t.state, /more screws/);
    assert.match(g.entTag(lathe).t.state, /its belt can carry/);
    assert.doesNotMatch(g.entTag(bench).t.state, /taken away/);
  });
  test('its figures do not stand on one another', async () => {
    const free = spread(
      [{ x: 50, y: 50, w: 40, h: 20 }],
      [
        {
          w: 60,
          h: 20,
          at: [
            { x: 50, y: 60 },
            { x: 50, y: 90 },
          ],
        },
        {
          w: 60,
          h: 20,
          at: [
            { x: 50, y: 90 },
            { x: 50, y: 130 },
            { x: 50, y: 170 },
          ],
        },
        { w: 60, h: 20, at: [] },
      ],
    );
    assert.deepEqual(free, [1, 1, -1]);
    for (const [id, w, h] of [
      ['manifold', 1280, 800],
      ['organ', 1280, 800],
      ['lighthouse', 1280, 800],
      ['manifold', 390, 844],
      ['organ', 390, 844],
    ] as const) {
      const g = await sit(id, { w, h });
      g.desk.fill(solved(id).plot);
      await wait(g, 0.3);
      let F: any[] = [];
      for (let i = 0; i < 40; i++) F = g.figures(P(g), 0.05);
      assert.ok(F.length > 12, `${id}: only ${F.length}`);
      const wide = (q: any) => (/small/.test(q.cls) ? 0.86 : 1) * (q.item ? 26 + q.text.length * 7 : 14 + q.text.length * 8),
        tall = (q: any) => (/small/.test(q.cls) ? 16 : 20);
      for (const [i, a] of F.entries())
        for (const b of F.slice(i + 1)) {
          const x = (wide(a) + wide(b)) / 2 - Math.abs(a.x - b.x),
            y = (tall(a) + tall(b)) / 2 - Math.abs(a.y - b.y);
          assert.ok(
            x < 3 || y < 3,
            `${id} at ${w}×${h}: ${a.text} at ${a.x.toFixed()},${a.y.toFixed()} and ${b.text} at ${b.x.toFixed()},${b.y.toFixed()}`,
          );
        }
    }
  });
  test('a box is called by its name, and a folded page by its title', () => {
    const near = (p: any, x: number, z: number) => place(p, { type: 'furnace', x, z }).why;
    let p = done(
      place(openLevel(levelById('even-breath')), {
        type: 'box',
        x: 11,
        z: 6.5,
        design: 'Box 1',
        name: 'Box 1',
        def: openBox('Box 1'),
      }),
    );
    assert.equal(near(p, 11, 6.5), 'Too close to “Box 1”.');
    p = solved('three-two-again').plot;
    const b = p.ents.find((e) => e.def?.golden)!;
    assert.equal(near({ ...p, slot: undefined }, b.x, b.z), 'Too close to “Two to One”.');
  });
  test('a hint always shows something', async () => {
    const g = await sit('escapement'),
      S = solved('escapement').plot;
    for (const e of S.ents)
      if (!e.fixed && e.type !== 'junction')
        g.desk.do((p: any) => {
          p.ents.push({ ...e, id: 'mine' + e.id });
          return { ok: true, plot: p, carry: [], ent: null };
        }, 'place');
    await wait(g, 0.2);
    g.nextHint();
    assert.equal(g.hint.get('escapement'), 1);
    if (!g.blueprint().ghosts.length) {
      g.nextHint();
      assert.equal(g.hint.get('escapement'), 3, 'the machines are there: on to the belts');
      assert.ok(g.blueprint().plan);
      assert.match(log.at(-1)!, /120/);
    }
  });
  test('and a belt that is too narrow is still to be done', async () => {
    const g = await sit('escapement');
    g.desk.fill(solved('escapement').plot);
    g.hint.set('escapement', 3);
    await wait(g, 0.1);
    assert.equal(g.blueprint().plan, null);
    g.desk.tier(P(g).links.find((l: any) => l.item === 'screw').id, 1);
    await wait(g, 0.1);
    assert.equal(g.blueprint().plan?.links.length, 1);
  });
});
void disk;

describe('what the monkey found', () => {
  test('a belt that is being drawn in a box is let go of when the box is left', async () => {
    const g = await sit('even-breath'),
      h = new Hand(g);
    await h.put(card('box'), 11, 6.5);
    await wait(g, 0.2);
    g.enterBox(of(g, 'box').id);
    await wait(g, 1.5);
    const t = g.desk.plot.ents.find((e: any) => e.type === 'termIn'),
      had = belts(g);
    await h.drag([t.x + 0.3, t.z, t.x + 4, t.z + 2], false);
    assert.equal(g.hands.mode, 'belt');
    for (let i = 0; i < 20 && g.desk.path.length; i++) {
      h.wheel(200);
      await wait(g, 0.1);
    }
    assert.equal(g.desk.path.length, 0, 'the wheel leads out of it');
    assert.equal(g.hands.mode, 'none');
    await wait(g, 0.5);
    h.up(h.px(8, 6));
    await wait(g, 0.2);
    assert.equal(belts(g), had);
  });
  const line = () => {
    const L = levelById('fork');
    return done(
      connect(
        replay(openLevel(L), L.solution, 2).plot,
        { k: 'ent', id: 'd' },
        { k: 'ent', id: 'f1' },
        { tier: 1, stroke: [4, 6.5, 5.5, 6.5, 5.5, 3.5, 6.5, 3.5] },
      ),
    );
  };
  test('a machine can be turned where it stands, with a fork as near to it as a fork may be', () => {
    let p = done(place(line(), { type: 'furnace', id: 'g', x: 7, z: 6.5 }));
    p = done(connect(p, { k: 'link', id: p.links[0].id, x: 5.5, z: 5.5 }, { k: 'ent', id: 'f1' }, { tier: 1 }));
    const j = p.ents.find((e) => e.type === 'junction')!,
      g = p.ents.find((e) => e.id === 'g')!;
    assert.equal(Math.abs(j.x - g.x) - footprint(g).w / 2, 0.5, 'half a metre from it');
    for (let r = 0; r < 4; r++) {
      const a = move(p, 'g', g.x, g.z, r);
      assert.ok(a.ok, a.why);
    }
  });
  test('a belt that runs in a ring is still there the next day', () => {
    let p = line();
    const l = p.links[0].id;
    p = done(
      connect(
        p,
        { k: 'link', id: l, x: 5.5, z: 4.5 },
        { k: 'link', id: l, x: 5, z: 6.5 },
        { tier: 1, stroke: [5.5, 4.5, 3.5, 4.5, 3.5, 5, 5, 5, 5, 6.5] },
      ),
    );
    assert.equal(p.ents.filter((e) => e.type === 'junction').length, 2);
    p = done(remove(p, p.links.find((q) => q.to === 'f1')!.id));
    const ring = p.links.find((q) => q.from === q.to);
    assert.ok(ring, 'with its way out gone, it goes round and round');
    const q = unpack(pack(p))!;
    assert.equal(q.links.length, p.links.length);
    assert.deepEqual(pack(q), pack(p));
  });
});

describe('a scene that falls over', () => {
  const quietly = async (f: () => Promise<void>) => {
    const was = console.error,
      said: unknown[] = [];
    console.error = (e: unknown) => {
      said.push(e);
    };
    try {
      await f();
    } finally {
      console.error = was;
    }
    assert.equal(said.length, 1, 'and it is written down somewhere');
  };
  test('gives the page back', () =>
    quietly(async () => {
      const g = await sit('fork');
      g.director.run(async (q: any) => {
        g.director.hush();
        g.stage.fade = 1;
        await q.wait(1);
        throw new Error('of all things');
      });
      await wait(g, 0.5);
      assert.ok(g.cine);
      await wait(g, 1);
      assert.ok(!g.cine && !g.director.busy);
      assert.equal(g.stage.fade, 0);
      const h = new Hand(g);
      await h.put(card('furnace'), 8, 6);
      assert.ok(of(g, 'furnace'), 'and it can be worked on');
    }));
  test('even the last one, and the book still ends', () =>
    quietly(async () => {
      const g = await sit('self');
      g.director.startFall = () => {
        throw new Error('of all times');
      };
      g.desk.fill(solved('self').plot);
      assert.ok(await until(g, () => g.ended, 200), 'it ends');
      assert.ok(g.S.done.self);
      assert.equal(g.worldId, 'meadow');
      assert.ok(await until(g, () => !g.cine && !g.director.busy, 200), 'and the reader is let go of');
    }));
  test('and the last one does not need to have been looked at first', async () => {
    const g = await sit('self');
    g.desk.fill(solved('self').plot);
    g.home = null;
    assert.ok(await until(g, () => g.ended, 300));
  });
});

describe('a browser that keeps nothing', () => {
  /* what the start of the game does, each time it is opened, on a machine that is too slow for the first guess */
  const opened = async (keeps: boolean, address: boolean) => {
    const { Store, drawn, reopen } = await import('../src/game/save.ts'),
      w: any = globalThis,
      was = { l: w.location, s: w.localStorage, p: performance.getEntriesByType };
    let again = false,
      times = 0;
    disk.clear();
    const at = {
      ...was.l,
      hash: '',
      reload() {
        again = true;
      },
    };
    w.location = at;
    (performance as any).getEntriesByType = () => [{ type: times > 1 ? 'reload' : 'navigate' }];
    if (!keeps)
      w.localStorage = {
        getItem() {
          throw new Error('no');
        },
        setItem() {
          throw new Error('no');
        },
      };
    try {
      let how = '';
      do {
        again = false;
        times++;
        if (at.hash && at.hash[0] !== '#') at.hash = '#' + at.hash;
        if (!address) at.hash = '';
        const s = new Store(),
          first = s.data.flags.auto || drawn();
        how = first || 'high';
        if (!first) {
          s.data.flags.auto = 'low';
          reopen(s, 'low');
        }
      } while (again && times < 9);
      return { times, how, hash: at.hash };
    } finally {
      w.location = was.l;
      w.localStorage = was.s;
      performance.getEntriesByType = was.p;
      disk.clear();
    }
  };
  test('is not opened again for ever', async () => {
    assert.deepEqual(await opened(true, true), { times: 2, how: 'low', hash: '' });
    assert.deepEqual(await opened(false, true), { times: 2, how: 'low', hash: '#draw-low' }, 'it is in the address');
    assert.deepEqual(
      await opened(false, false),
      { times: 2, how: 'high', hash: '' },
      'and where not even that is kept, once is enough',
    );
  });
});

describe('a canvas that cannot space letters', () => {
  /** what is written on a page, by a canvas that knows about spacing or, like Safari's, does not */
  const written = (spaces: boolean) => {
    const got: { t: string; x: number }[] = [],
      own: Record<string, unknown> = spaces ? { letterSpacing: '0px' } : {},
      pen = new Proxy(own, {
        get: (o, k: string) =>
          k === 'fillText'
            ? (t: string, x: number) => got.push({ t, x })
            : k === 'measureText'
              ? (t: string) => ({ width: t.length * 20 })
              : k in o
                ? o[k]
                : () => {},
      }),
      doc = (globalThis as any).document,
      was = doc.createElement;
    doc.createElement = () => ({ getContext: () => pen });
    try {
      printPage(solved('between').plot, {
        title: 'Between',
        folio: '1',
        movement: 'FIRST MOVEMENT',
        law: 'No box may contain itself.',
      });
    } finally {
      doc.createElement = was;
    }
    return got;
  };
  test('has it done by hand, evenly about the middle', () => {
    assert.ok(written(true).some((w) => w.t === 'FIRST MOVEMENT'));
    const w = written(false),
      from = w.findIndex((_, i) => [...'FIRST MOVEMENT'].every((c, k) => w[i + k]?.t === c));
    assert.ok(from >= 0, 'not letter by letter');
    const x = w.slice(from, from + 14).map((q) => q.x),
      step = x[1] - x[0];
    assert.ok(step > 20, 'no wider than without');
    x.slice(1).forEach((v, i) => assert.ok(Math.abs(v - x[i] - step) < 1e-6, 'uneven'));
    assert.ok(Math.abs(x[0] + (x[13] + step)) < 1e-6, 'off the middle');
  });
});
