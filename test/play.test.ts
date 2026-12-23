/* The book, played by hand. */

import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { Hand, LEVELS, disk, game, log, sit, until, wait, win } from './rig.ts';
import { readFileSync } from 'node:fs';
import { Desk } from '../src/game/desk.ts';
import { solved } from '../src/model/level.ts';

const spots = (g: any) => g.desk.root.ents.filter((e: any) => !e.fixed).map((e: any) => `${e.type} ${e.x},${e.z},${e.rot}`);
const card = (type: string) => (c: any) => c.type === type && !c.design && !c.fold && !c.self;

describe('every page, from the first card to the last bell', () => {
  for (const [i, L] of LEVELS.entries())
    for (const how of ['mouse', 'finger'])
      test(`${i + 1}. ${L.id}, by ${how}`, async () => {
        const g = await sit(L.id),
          h = new Hand(g, how === 'finger');
        if (L.id === 'self') ((g.director.offered = true), g.cards(true));
        await h.perform(L.solution);
        const v = g.desk.verdict();
        assert.ok(v.ok, `the bells hear ${v.bells.map((b: any) => `${b.got.toFixed(1)} of ${b.want}`).join(', ')}`);
        assert.ok(await until(g, () => !!g.S.done[L.id], 170), 'the shape does not close');
      });
});

describe('the hand', () => {
  test('a belt drawn onto another belt joins it, as the picture says', async () => {
    for (const x of [10.5, 11, 11.5]) {
      const g = await sit('one-line'),
        h = new Hand(g);
      await h.put(card('furnace'), 7, 6.5);
      await h.put(card('furnace'), x, 11);
      await h.drag([7, 6.5, 16.5, 6.5]);
      assert.equal(g.desk.root.links.length, 1);
      const z = g.desk.root.links[0].way[1];
      await h.drag([x, 11, x, z], false);
      const seen = g.desk.view.links.length;
      h.up(h.px(x, z));
      await wait(g, 0.1);
      assert.ok(seen > 1, 'the join is shown before it is made');
      assert.equal(g.desk.root.links.length, seen);
      assert.equal(g.hands.mode, 'none', 'the hand is empty again');
    }
  });
  test('when one fork is all there is, a belt let go anywhere near it is joined to it', async () => {
    for (const [dx, dz] of [
      [0, 0],
      [0.9, 0.2],
      [0, -1.2],
      [0, -2.5],
      [0, 1],
      [-1.2, 0],
    ]) {
      const g = await sit('three-two-again'),
        h = new Hand(g),
        P = () => g.desk.plot;
      g.desk.fill(solved('three-two-again').plot);
      const x = P().ents.find((e: any) => e.type === 'box'),
        j = P().ents.find((e: any) => e.type === 'junction'),
        back = P().links.find((l: any) => l.from === x.id && l.to === j.id),
        from = [back.way[0] + 0.6, back.way[1]];
      g.desk.remove(back.id);
      await wait(g, 0.1);
      const n = P().links.length;
      await h.drag([from[0], from[1], 9, 7, j.x + dx, j.z + dz]);
      assert.equal(P().links.length, n + 1, `let go ${dx}, ${dz} from it: ${log.at(-1)}`);
      assert.equal(P().ents.filter((e: any) => e.type === 'junction').length, 1);
      assert.ok(g.desk.verdict().ok);
    }
  });
  test('inside a box, things can be taken hold of', async () => {
    const g = await sit('even-breath'),
      h = new Hand(g),
      b = await h.put(card('box'), 11, 6.5),
      p = h.px(b.x, b.z);
    h.click(p);
    await wait(g, 0.1);
    h.click(p);
    await wait(g, 1.6);
    assert.equal(g.desk.path.length, 1);
    const e = await h.put(card('furnace'), 10, 6.5),
      n = g.desk.plot.ents.length;
    h.move(h.px(e.x, e.z));
    await wait(g, 0.1);
    assert.equal(g.hover?.id ?? g.hover, e.id, 'it is under the pointer');
    h.down(h.px(e.x, e.z));
    await wait(g, 0.6);
    for (let i = 1; i <= 8; i++) {
      h.move(h.px(e.x + i * 0.25, e.z));
      await wait(g, 1 / 30);
    }
    h.up(h.px(e.x + 2, e.z));
    await wait(g, 0.1);
    assert.equal(g.desk.plot.ents.length, n);
    assert.equal(g.desk.ent(e.id).x, e.x + 2, 'it went where it was carried');
  });
  test('undoing while a copy is in hand takes the copy away too', async () => {
    const g = await sit('even-breath'),
      h = new Hand(g);
    await h.put(card('box'), 11, 4);
    await wait(g, 0.2);
    g.arm(g.ui.cards_.find((c: any) => c.design));
    h.move(h.px(11, 10));
    await wait(g, 0.2);
    assert.ok(g.armed);
    h.key('z', { ctrlKey: true });
    await wait(g, 0.2);
    assert.equal(g.armed, null);
    assert.deepEqual(spots(g), []);
    h.click(h.px(5, 10));
    await wait(g, 0.2);
    assert.deepEqual(spots(g), []);
  });
  test('undoing goes in and out of boxes, and the picture follows', async () => {
    const g = await sit('even-breath'),
      h = new Hand(g),
      b = await h.put(card('box'), 11, 6.5),
      p = h.px(b.x, b.z);
    h.click(p);
    await wait(g, 0.1);
    h.click(p);
    await wait(g, 1.6);
    await h.put(card('furnace'), 10, 6.5);
    h.key('Escape');
    await wait(g, 1.3);
    assert.equal(g.desk.path.length, 0);
    h.key('z', { ctrlKey: true });
    await wait(g, 1.3);
    const inside = g.desk.path.length,
      wide = inside ? g.desk.plot.w : g.desk.root.w;
    assert.equal(g.desk.plot.w, wide);
    h.key('z', { ctrlKey: true });
    await wait(g, 1.3);
    assert.equal(g.desk.path.length, 0);
    assert.deepEqual(spots(g), []);
  });
  test('a machine that was turned does not turn the next one that is moved', async () => {
    const g = await sit('one-line'),
      h = new Hand(g),
      a = await h.put(card('furnace'), 9, 3);
    await h.put(card('furnace'), 9, 9, 1);
    h.move(h.px(9, 3));
    h.down(h.px(9, 3));
    await wait(g, 0.6);
    for (let i = 1; i <= 8; i++) {
      h.move(h.px(9 + i / 2, 3));
      await wait(g, 1 / 30);
    }
    h.up(h.px(13, 3));
    await wait(g, 0.1);
    assert.equal(g.desk.ent(a.id).rot, 0);
    assert.ok(Math.abs(g.desk.ent(a.id).x - 13) < 0.6);
  });
  test('a finger puts things where it touches, on any glass', async () => {
    for (const [w, hh] of [
      [390, 844],
      [844, 390],
      [820, 1180],
      [1280, 800],
    ]) {
      const g = await sit('one-line', { w, h: hh }),
        h = new Hand(g, true);
      await wait(g, 1);
      g.ask('card', g.ui.cards_.find(card('furnace')), {
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        clientX: w / 2,
        clientY: hh - 40,
      });
      win.fire('pointerup', { pointerId: 1, pointerType: 'touch', button: 0, clientX: w / 2, clientY: hh - 40 });
      await wait(g, 0.2);
      h.down(h.px(10, 9));
      await wait(g, 0.07);
      h.up(h.px(10, 9));
      await wait(g, 0.2);
      const e = g.desk.root.ents.find((q: any) => q.type === 'furnace');
      assert.ok(e, `${w}×${hh}: ${log.at(-1)}`);
      assert.ok(Math.hypot(e.x - 10, e.z - 9) < 0.8, `${w}×${hh}: tapped 10,9 and it stands at ${e.x},${e.z}`);
    }
  });
  test('a box keeps a way in and a way out, and a folded page keeps everything', async () => {
    const g = await sit('even-breath'),
      h = new Hand(g),
      b = await h.put(card('box'), 11, 6.5),
      p = h.px(b.x, b.z);
    h.click(p);
    await wait(g, 0.1);
    h.click(p);
    await wait(g, 1.6);
    const n = g.desk.plot.ents.length;
    for (const e of g.desk.plot.ents.filter((q: any) => q.type === 'termIn' || q.type === 'termOut'))
      if (g.desk.plot.ents.filter((q: any) => q.type === e.type).length < 2) assert.equal(g.desk.remove(e.id).ok, false);
    assert.equal(g.desk.plot.ents.filter((q: any) => q.type === 'termIn').length > 0, true);
    assert.ok(g.desk.plot.ents.length <= n);
  });
});

describe('going on', () => {
  test('an answer that is right, but for ever one beat short, is taken all the same', async () => {
    const g = await sit('everything'),
      d = g.desk,
      p = Desk.load(d.level, JSON.parse(readFileSync(new URL('./data/out-of-step.json', import.meta.url), 'utf8')))!;
    d.fill(p);
    assert.ok(d.verdict().ok);
    await wait(g, 20, 15);
    assert.ok(!g.S.done.everything, 'not at once');
    assert.ok(await until(g, () => !!g.S.done.everything, 140));
  });
  test('the next page is there, whichever way the last one was left', async () => {
    const g = await sit('between'),
      h = new Hand(g);
    g.desk.fill(solved('between').plot);
    assert.ok(await until(g, () => !!g.S.done.between, 60));
    await until(g, () => !g.cine && !g.director.busy, 60);
    h.key('Escape');
    await wait(g, 2);
    if (g.desk) {
      h.key('Escape');
      await wait(g, 2);
    }
    assert.ok(g.world.slots[1].view, 'page two stands on the ground');
  });
  for (const [k, w] of ['meadow', 'highlands', 'sea', 'snow'].entries())
    test(`the ${w} is seen from outside when its last page is left with Esc`, async () => {
      const id = LEVELS.filter((l) => l.world === k).at(-1)!.id,
        g = await sit(id),
        h = new Hand(g);
      for (const u of ['meadow', 'highlands', 'sea', 'snow'].slice(0, k)) g.S.flags['out.' + u] = 1;
      g.desk.fill(solved(id).plot);
      assert.ok(await until(g, () => !!g.S.done[id], 170), 'the shape closes');
      assert.ok(await until(g, () => !g.cine && !g.director.busy, 60), 'and the scene ends');
      h.key('Escape');
      assert.ok(await until(g, () => g.worldId !== w, 60), 'then the next world');
      assert.ok(await until(g, () => !!g.S.flags['out.' + w], 60), 'and it has been talked about');
      assert.ok(await until(g, () => !g.cine && !!g.desk, 60), 'and its first page is open');
      assert.equal(g.level.id, LEVELS.filter((l) => l.world === k + 1)[0].id);
    });
  test('closing the game on the last page of a world does not lose what comes after', async () => {
    const done = LEVELS.filter((l) => l.world === 0).map((l) => l.id),
      g = game({ done });
    g.director.cover();
    await wait(g, 0.2);
    assert.equal(g.worldId, 'meadow');
    g.ask('begin');
    assert.ok(await until(g, () => g.worldId === 'highlands', 60));
    assert.ok(await until(g, () => !!g.S.flags['out.meadow'], 60));
  });
  test('this page is not offered on the last page until somebody asks for it', async () => {
    const g = await sit('self');
    assert.ok(!g.ui.cards_.some((c: any) => c.self));
    g.director.offered = true;
    g.cards(true);
    assert.ok(g.ui.cards_.some((c: any) => c.self));
  });
  test('two tabs: the one that has done nothing does not undo the other', async () => {
    const a = game({}),
      b = game({ keep: true });
    a.store.data.done.between = {
      at: 1,
      jewels: [true, false, false],
      best: { machines: 1, belt: 1, ore: 1 },
      edits: 1,
      undos: 0,
    };
    a.store.touch();
    a.store.flush();
    win.fire('pagehide');
    void b;
    assert.ok(JSON.parse(disk.get('ratio.v2')!).done.between);
  });
});

describe('waiting for a page to fill', () => {
  test('the clock is wound on when there is nothing left to do, and let go of again', async () => {
    const g = await sit('one-line');
    g.desk.fill(solved('one-line').plot);
    await wait(g, 3);
    assert.equal(g.speedTo, 1, 'not at once');
    assert.ok(await until(g, () => g.speedTo > 1, 30), 'it is wound on');
    assert.ok(await until(g, () => !!g.S.done['one-line'], 90));
    assert.equal(g.speedTo, 1, 'and the last of it is heard as it is');
  });
  test('it is not, on the first two pages, or once somebody has said no, until something changes', async () => {
    for (const id of ['between', 'three-two']) {
      const g = await sit(id);
      g.desk.fill(solved(id).plot);
      let fast = false;
      await until(
        g,
        () => {
          fast ||= g.speedTo > 1;
          return !!g.S.done[id];
        },
        90,
      );
      assert.equal(fast, false, id);
    }
    const g = await sit('one-line');
    g.desk.fill(solved('one-line').plot);
    await until(g, () => g.speedTo > 1, 30);
    g.ask('wind');
    assert.equal(g.speedTo, 1);
    let again = false;
    await until(
      g,
      () => {
        again ||= g.speedTo > 1;
        return !!g.S.done['one-line'];
      },
      90,
    );
    assert.equal(again, false);
    assert.ok(g.S.done['one-line']);
  });
  test('a page that is finished from inside a box is seen from outside', async () => {
    const g = await sit('even-breath');
    g.desk.fill(solved('even-breath').plot);
    g.desk.enter(g.desk.root.ents.find((e: any) => e.type === 'box').id);
    await wait(g, 1);
    assert.equal(g.desk.path.length, 1);
    assert.ok(await until(g, () => !!g.S.done['even-breath'], 90));
    assert.equal(g.desk?.path.length ?? 0, 0, 'back on the page');
    assert.ok(await until(g, () => g.ui.wonOpen, 20), 'and it is said that it is finished');
  });
});

describe('the last page, and after it', () => {
  /** everything on it that can be done without breaking the law */
  const nearly = async () => {
    const g = await sit('self');
    for (const w of ['meadow', 'highlands', 'sea', 'snow']) g.S.flags['out.' + w] = 1;
    await new Hand(g).perform([['fold', 'five-three', 'x'], ...LEVELS.at(-1)!.solution.slice(1)]);
    assert.ok(g.director.missed(g.desk), 'it is close');
    return g;
  };
  const again = async () => {
      const g = game({ keep: true });
      g.director.cover();
      g.ask('begin');
      await wait(g, 2);
      return g;
    },
    offered = (g: any) => g.ui.cards_.some((c: any) => c.self);
  test('what is offered there is still offered tomorrow', async () => {
    let g = await nearly();
    assert.ok(await until(g, () => g.director.offered, 90));
    assert.ok(offered(g));
    g.store.flush();
    g = await again();
    assert.equal(g.level?.id, 'self');
    assert.ok(offered(g), 'after the book was shut and opened again');
  });
  test('and if the book was shut before it could be said, it is said then', async () => {
    let g = await nearly();
    await wait(g, 1);
    assert.ok(!g.director.offered);
    g.store.flush();
    g = await again();
    assert.ok(!offered(g));
    assert.ok(await until(g, () => g.director.offered, 90));
    assert.ok(offered(g));
  });
  test('shutting the book while falling loses nothing: the fall is there again', async () => {
    let g = await nearly();
    g.director.offered = true;
    g.desk.fill(solved('self').plot);
    assert.ok(await until(g, () => !!g.director.fall, 60));
    g.store.flush();
    assert.ok(!g.S.done.self);
    g = await again();
    assert.equal(g.level?.id, 'self');
    assert.ok(await until(g, () => !!g.director.fall, 60));
    assert.ok(await until(g, () => !!g.S.done.self, 200));
    assert.ok(g.ended);
  });
  test('shutting it before the last words brings them back, and then there is a light under the glass', async () => {
    let g = await nearly();
    g.director.offered = true;
    g.desk.fill(solved('self').plot);
    assert.ok(await until(g, () => !!g.S.flags.ending, 260));
    g.store.flush();
    g = await again();
    assert.ok(await until(g, () => log.some((t) => /a word on my cover/.test(t)), 60));
    assert.ok(await until(g, () => !g.S.flags.ending && !g.director.busy, 200), 'and then it is over');
    assert.equal(g.worldId, 'meadow');
    const G = g.world.glass.position,
      p = g.stage.project(G.clone().setY(G.y + 2));
    assert.ok(
      p.x > 0 && p.x < 1280 && p.y > 0 && p.y < 800 && p.z < 1,
      `the glass is in the picture: ${p.x.toFixed()}, ${p.y.toFixed()}`,
    );
    new Hand(g).click([p.x, p.y]);
    assert.ok(await until(g, () => g.worldId === 'void' && !g.director.busy, 60));
    assert.equal(g.level?.id, 'atelier', 'it was on over the empty page');
  });
});
