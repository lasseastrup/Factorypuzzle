/* Somebody with a mouse, a finger, a keyboard, and no idea at all. It clicks, drags, drops, turns, undoes, walks out
   in the middle of things and comes back. Nothing it does may break anything, and when it has had enough the page can
   still be finished. The same seed always does the same: MONKEY=<seed>x<moves> plays another game, or a longer one. */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { ATELIER, Hand, LEVELS, canvas, game, sit, until, wait, win } from './rig.ts';
import { spot } from '../src/model/edit.ts';
import { solved } from '../src/model/level.ts';
import { pack, unpack } from '../src/model/pack.ts';
import type { Plot } from '../src/model/types.ts';
import { MACHINES } from '../src/sim/defs.ts';
import { rtOfLink } from '../src/sim/transport.ts';

const [SEED, MOVES] = (process.env.MONKEY || '1x140').split('x').map(Number),
  text = (p: Plot) => JSON.stringify(pack(p));
const chance = (a: number) => () => {
  a = (a + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), a | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const KEYS = [
  'Escape',
  'Escape',
  'r',
  'r',
  'x',
  'c',
  'c',
  'e',
  'e',
  ' ',
  'h',
  'v',
  'q',
  'p',
  'm',
  'Delete',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  'Enter',
  '+',
  '-',
  'ArrowLeft',
  'w',
];

/** what is on a page hangs together, and so does what is in every box on it */
function sound(p: Plot, where = 'the page') {
  const ids = [...p.ents, ...p.links].map((q) => q.id);
  assert.equal(new Set(ids).size, ids.length, `${where}: two things have one name`);
  for (const l of p.links) {
    assert.ok(p.ents.some((e) => e.id === l.from) && p.ents.some((e) => e.id === l.to), `${where}: ${l.id} hangs in the air`);
    assert.ok(l.path.n > 1 && l.path.len > 0, `${where}: ${l.id} has no length`);
    assert.ok((l.flow || 0) >= -1e-6 && (l.flow || 0) <= (l.cap || 0) + 0.02, `${where}: ${l.id} carries ${l.flow} of ${l.cap}`);
    const { it, born } = rtOfLink(l);
    assert.ok(it.length === born.length && born.every(Number.isFinite), `${where}: ${l.id} has ${it} on it, made at ${born}`);
  }
  for (const e of p.ents) {
    const i = p.links.filter((l) => l.to === e.id).length,
      o = p.links.filter((l) => l.from === e.id).length;
    if (e.type === 'junction')
      assert.ok(i + o > 1 && !(i === 1 && o === 1), `${where}: ${e.id} is a fork with ${i} in and ${o} out`);
    else assert.equal(spot(p, e), null, `${where}: the ${e.type} at ${e.x}, ${e.z} may not stand there`);
    if (e.type === 'box') {
      assert.ok(e.def || e.self, `${where}: ${e.id} has nothing in it`);
      if (e.def) sound(e.def, `${where}, in ${e.name}`);
    }
  }
}

async function play(g: any, touch: boolean, seed: number, moves: number, home: () => Promise<void>) {
  const R = chance(seed * 7919 + 13),
    some = (p: number) => R() < p,
    among = <T>(a: T[]): T => a[Math.floor(R() * a.length)],
    between = (a: number, b: number) => a + (b - a) * R();
  const hand: any = new Hand(g, touch),
    real = hand.px.bind(hand),
    kind = touch ? 'touch' : 'mouse',
    did: string[] = [],
    say = (s: string) => {
      did.push(s);
      if (did.length > 9) did.shift();
    };
  /* off the page there is still a window to click in */
  hand.px = (x: number, z: number) => (g.desk && g.view ? real(x, z) : [between(0, 1280), between(0, 800)]);
  /** mostly somewhere that matters */
  const place = (): number[] => {
    const p = g.desk?.plot as Plot | undefined,
      k = R(),
      off = () => (some(0.4) ? between(-1.3, 1.3) : 0);
    if (!p) return [0, 0];
    if (k < 0.45 && p.ents.length) {
      const e = among(p.ents);
      return [e.x + off(), e.z + off()];
    }
    if (k < 0.65 && p.links.length) {
      const l = among(p.links),
        i = Math.floor(R() * l.path.n);
      return [l.path.x[i], l.path.z[i]];
    }
    if (k < 0.72 && p.nodes.length) {
      const n = among(p.nodes);
      return [n.x, n.z];
    }
    return [between(-2, p.w + 2), between(-2, p.h + 2)];
  };
  const key = () => {
      const k = among(KEYS);
      say(k);
      hand.key(k);
    },
    card = (c: any, x: number, y: number, type = kind) =>
      g.ask('card', c, { pointerId: hand.id, pointerType: type, button: 0, clientX: x, clientY: y, target: canvas });
  const other = (k: string, on: any, x: number, y: number) =>
    on.fire(k, { pointerId: 77, pointerType: 'touch', button: 0, clientX: x, clientY: y, target: canvas });
  const interrupt: Record<string, () => unknown> = {
    key,
    blur: () => win.fire('blur'),
    cancel: () => win.fire('pointercancel', { pointerId: hand.id, pointerType: kind, clientX: 0, clientY: 0 }),
    undo: () => g.ask('undo'),
    home: () => g.ask('home'),
    wheel: () => hand.wheel(400),
    wait: () => wait(g, 1),
    finger: async () => {
      other('pointerdown', canvas, 300, 300);
      await wait(g, 0.1);
      other('pointermove', win, between(200, 700), between(200, 600));
      await wait(g, 0.1);
      other('pointerup', win, 300, 300);
    },
  };
  const can: [number, string, () => unknown][] = [
      [16, 'click', () => hand.click(hand.px(...place()))],
      [
        9,
        'two clicks',
        async () => {
          const p = hand.px(...place());
          hand.click(p);
          await wait(g, 0.1);
          hand.click(p);
        },
      ],
      [22, 'drag', () => hand.drag([...place(), ...(some(0.3) ? place() : []), ...place()])],
      [
        8,
        'drag, and',
        async () => {
          const b = place(),
            what = among(Object.keys(interrupt));
          await hand.drag([...place(), ...b], false);
          say(what);
          await interrupt[what]();
          await wait(g, 0.1);
          hand.up(hand.px(...b));
        },
      ],
      [
        16,
        'card',
        async () => {
          const c: any = among(g.ui.cards_);
          if (!c) return;
          const to = hand.px(...place());
          say(c.key);
          if (touch || some(0.4)) {
            hand.id++;
            card(c, 640, 760);
            for (let i = 1; i <= 4; i++) {
              hand.move([640 + ((to[0] - 640) * i) / 4, 760 + ((to[1] - 760) * i) / 4]);
              await wait(g, 1 / 30);
              if (some(0.08)) hand.key('r');
            }
            if (some(0.1)) hand.key('Escape');
            hand.up(to);
          } else {
            card(c, 640, 760);
            hand.up([640, 760]);
            hand.move(to);
            await wait(g, 0.05);
            if (some(0.3)) hand.key('r');
            if (some(0.9)) hand.click(to);
          }
        },
      ],
      [10, 'key', key],
      [6, 'undo', () => hand.key('z', { ctrlKey: true })],
      [3, 'redo', () => hand.key('z', { ctrlKey: true, shiftKey: true })],
      [
        5,
        'button',
        () => {
          const k = among(['bin', 'turn', 'copy', 'open', 'split']);
          say(k);
          if (g.select && !g.cine) g.act(k);
        },
      ],
      [
        4,
        'recipe',
        () => {
          const e = g.select && g.desk?.ent(g.select),
            r = e && !g.desk.sealed ? MACHINES[e.type as keyof typeof MACHINES].recipes : [];
          if (r.length > 1) g.ask('recipe', among(r).id);
        },
      ],
      [
        3,
        'belt',
        () => {
          if (g.desk) g.ask(g.select && g.desk.link(g.select) && !g.desk.sealed ? 'retier' : 'tier', among(g.desk.level.tiers));
        },
      ],
      [
        6,
        'fan',
        () => {
          if (g.ui.fanOpen) g.ask('fan', among(g.ui.fan_));
        },
      ],
      [4, 'wheel', () => hand.wheel(between(-400, 400), [between(0, 1280), between(0, 800)])],
      [1.5, 'back', () => g.ask('home')],
      [1.2, 'hint', () => g.ask('hint')],
      [0.8, 'faster', () => g.ask('wind')],
      [
        0.4,
        'clear',
        () => {
          if (g.desk && !g.cine) g.desk.clear();
        },
      ],
      [
        2,
        'won',
        () => {
          if (g.ui.wonOpen) g.ask(among(['next', 'stay']));
        },
      ],
      [1, 'nothing', () => wait(g, between(1, 8))],
    ],
    all = can.reduce((a, q) => a + q[0], 0);
  for (let n = 1; n <= moves; n++)
    try {
      let k = R() * all;
      const [, name, act] = can.find((q) => (k -= q[0]) < 0)!;
      say(name);
      await act();
      await wait(g, some(0.8) ? 0.07 : 0.4);
      const d = g.desk,
        T = g.stage.to;
      assert.ok(
        Number.isFinite(T.x + T.y + T.z + T.dist + T.pitch + T.yaw) && T.dist > 1 && T.dist < 400,
        `the camera is lost: ${JSON.stringify(T)}`,
      );
      assert.ok(g.hands.p.size || ['none', 'dead'].includes(g.hands.mode), `nobody holds anything, and yet: ${g.hands.mode}`);
      if (!d) {
        if (!g.cine && some(0.25)) {
          say('home');
          await home();
        }
        continue;
      }
      sound(d.root);
      if (g.select) assert.ok(d.ent(g.select) || d.link(g.select), 'what is chosen is gone');
      const s = text(d.root),
        back = unpack(JSON.parse(s));
      assert.ok(back);
      assert.equal(text(back), s, 'what is saved is not what there was');
      if (n % 45 === 0 && !g.cine && !g.hands.busy) {
        const m = d.past.length;
        let u = 0;
        while (d.undo()) {
          u++;
          sound(d.root);
        }
        assert.equal(u, m);
        while (u--) d.redo();
        assert.equal(text(d.root), s, 'taken back and done again, it is not the same');
      }
    } catch (e) {
      (e as Error).message = `move ${n} (${did.join(' · ')}): ${(e as Error).message}`;
      throw e;
    }
  hand.key('Escape');
  g.unarm();
  if (g.photo) g.director.photo(false);
  g.ui.closeSheet();
  if (g.ui.wonOpen) g.ask('stay');
  assert.ok(await until(g, () => !g.cine && !g.director.busy, 200), 'a scene never ends');
}

describe('a monkey', () => {
  for (const [i, L] of LEVELS.entries())
    test(`does not break “${L.title}”`, async () => {
      const g = await sit(L.id),
        at = () => g.levelsOf(g.worldId).indexOf(L),
        home = async () => {
          g.ui.closeSheet();
          if (g.photo) g.director.photo(false);
          g.go(Math.max(0, at()));
          await wait(g, 1);
        };
      await play(g, i % 3 === 2, SEED + i, MOVES, home);
      if (g.level !== L) {
        if (at() < 0) {
          g.director.travel(['meadow', 'highlands', 'sea', 'snow', 'void'][L.world], -1);
          assert.ok(await until(g, () => at() >= 0 && !g.cine && !g.director.busy, 200), 'there is no way back');
        }
        g.take(at(), true);
        await wait(g, 1);
      }
      delete g.S.done[L.id];
      g.desk.fill(solved(L.id).plot);
      g.pick(null);
      assert.ok(await until(g, () => !!g.S.done[L.id], 200), 'after all that, the answer is not the answer any more');
    });
  test('nor the Atelier', async () => {
    const g = game({ done: LEVELS.map((l) => l.id) });
    g.S.flags.ended = 1;
    g.worldId = 'void';
    g.stage.enter('void');
    g.take(1, true);
    await wait(g, 2);
    assert.equal(g.level, ATELIER);
    const calm = () => !g.cine && !g.director.busy;
    await play(g, false, SEED + 40, MOVES * 2, async () => {
      g.ui.closeSheet();
      if (g.photo) g.director.photo(false);
      await until(g, () => calm() || (!g.cine && g.worldId !== 'void'), 200);
      if (g.worldId !== 'void' || !calm()) g.director.travel('void', -1);
      assert.ok(await until(g, () => g.worldId === 'void' && calm(), 200));
      if (!g.desk) {
        g.take(1, true);
        await wait(g, 1.5);
      }
    });
  });
});
