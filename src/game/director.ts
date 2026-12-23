/* Scenes: how a page arrives, what happens when its shape closes, how one world turns out to be standing
   on another, and the ending. Written as plain code that waits (flow.ts). */

import * as THREE from 'three';
import { LEVELS, WORLDS, levelById, type Level } from '../data/levels.ts';
import { par, solved, taken } from '../model/level.ts';
import type { Ent } from '../model/types.ts';
import { rtOfEnt } from '../sim/transport.ts';
import { smooth } from '../render/land.ts';
import { GOLDEN, type PlotView } from '../render/factory.ts';
import { parentOf } from '../render/world.ts';
import { ORDER } from '../render/worlds.ts';
import { SCRIPT } from '../story/script.ts';
import { fmt } from '../ui/ui.ts';
import { Flow } from './flow.ts';
import { ATELIER, ORDINAL, START, type Game } from './game.ts';
import * as sheets from './sheets.ts';
import { copyDay, running, today } from './daily.ts';
import type { Desk } from './desk.ts';

const WIDE = 0.74;
interface Pull {
  rate: number;
  goal: number;
  k: number;
  x: number;
  y: number;
  z: number;
  pitch?: number;
  hug: number;
}

export class Director {
  g: Game;
  private scene: Flow | null = null;
  private coach: Flow | null = null;
  coaching = false;
  private pull: Pull | null = null;
  private orbit: { yaw: number; dist: number; pitch: number } | null = null;
  private life: { to: number; k: number } | null = null;
  private drift = 0;
  private greeted = new Set<string>();
  /** the page that contains itself is only offered once it has been missed. That is remembered. */
  get offered() {
    return !!this.g.S.flags.offered;
  }
  set offered(v: boolean) {
    this.g.S.flags.offered = v ? 1 : 0;
    this.g.store.touch();
  }
  private near = false;
  /** how brightly the sentence at the foot of the page is being pointed at */
  private law = { to: 0, now: 0 };
  private beamAt: { x: number; z: number; until: () => boolean } | null = null;
  private hands: { a: () => [number, number] | null; b: () => [number, number] | null; t: number } | null = null;
  private onSkip: (() => void) | null = null;
  /** falling into the page */
  fall: {
    rate: number;
    goal: number;
    F: THREE.Vector3;
    yaw: number;
    n: number;
    loops: number;
    open: boolean;
    from: number;
    t: number;
  } | null = null;
  /** where the light comes from while falling, relative to whoever is falling */
  side = -1.1;
  constructor(g: Game) {
    this.g = g;
  }
  get busy() {
    return !!this.scene;
  }
  get pulling() {
    return !!this.pull;
  }
  /** what 'Step back' does while somebody is being asked to */
  private outward: (() => void) | null = null;

  private run(f: (q: Flow) => Promise<void>, instead = () => this.mend()) {
    this.scene?.kill();
    this.onSkip = null;
    this.outward = null;
    this.g.ui.nudge('home', false);
    const q = (this.scene = new Flow()),
      over = () => {
        const mine = this.scene === q;
        if (mine) {
          this.scene = null;
          this.onSkip = null;
          this.g.ui.skip(false);
        }
        return mine;
      };
    void f(q).then(over, (e) => {
      console.error(e);
      if (over()) instead();
    });
    return q;
  }
  /** A scene has fallen over. Nobody should be left looking at a film that does not go on. */
  private mend() {
    const g = this.g;
    this.quit();
    this.life = null;
    if (this.fall) this.stopFall();
    this.flash = null;
    this.blank(0);
    g.ui.say(null);
    this.hush(false);
    if (g.desk) g.frame(0.6);
    else g.above();
  }
  /** everything off the glass; the camera is ours */
  private hush(on = true) {
    const g = this.g;
    g.cine = on;
    if (on) {
      g.unarm();
      g.pick(null);
      g.hover = null;
      g.canvas.style.cursor = '';
    }
    g.dress();
  }
  /** how a page is met that mentions what is printed at the foot of it: the words go to the top, out of its way */
  private lawful(...lines: number[]) {
    return {
      cls: 'high',
      onLine: (i: number) => {
        this.law.to = lines.includes(i) ? 1 : 0;
      },
    };
  }
  skip() {
    if (this.onSkip) {
      const f = this.onSkip;
      this.onSkip = null;
      this.g.ui.skip(false);
      f();
      return true;
    }
    if (this.scene && this.g.story.speaking) {
      this.g.story.hurry();
      this.scene.skip();
      this.g.ui.skip(false);
      return true;
    }
    return false;
  }
  tapped() {
    if (this.onSkip || (this.scene && this.g.story.speaking)) this.g.ui.skip(true);
  }

  /** in a while, by the game's clock */
  private later(s: number, f: () => void) {
    this.soon.push({ s, f });
  }
  private soon: { s: number; f: () => void }[] = [];
  step(dt: number) {
    const g = this.g,
      st = g.stage;
    this.scene?.step(dt);
    this.coach?.step(dt);
    if (this.soon.length) {
      const due = this.soon.filter((q) => (q.s -= dt) <= 0);
      this.soon = this.soon.filter((q) => q.s > 0);
      due.forEach((q) => q.f());
    }
    if (this.pull) {
      const p = this.pull,
        a = st.at,
        e = 1 - Math.exp(-dt * p.k);
      p.rate += (p.goal - p.rate) * e;
      a.dist *= Math.exp(p.rate * dt);
      const h = 1 - Math.exp(-dt * p.hug);
      a.x += (p.x - a.x) * h;
      a.y += (p.y - a.y) * h;
      a.z += (p.z - a.z) * h;
      a.pitch += ((p.pitch ?? WIDE) - a.pitch) * h;
      a.yaw += (0 - a.yaw) * h;
      a.roll = (a.roll || 0) * (1 - h);
      a.aperture = (a.aperture || 0) + (0.35 - (a.aperture || 0)) * h;
      Object.assign(st.to, a);
    }
    if (this.orbit) {
      const o = this.orbit;
      st.to.yaw += o.yaw * dt;
      st.to.dist *= Math.exp(o.dist * dt);
      st.to.pitch += (o.pitch - st.to.pitch) * Math.min(1, dt * 0.5);
    }
    if (this.life) {
      const w = g.world,
        L = this.life;
      w.lifeAll += Math.sign(L.to - w.lifeAll) * Math.min(Math.abs(L.to - w.lifeAll), dt * L.k);
      if (w.lifeAll === L.to) this.life = null;
    }
    if (g.ui.titleOpen && !this.scene) {
      this.drift += dt;
      st.to.yaw += dt * 0.011;
      st.to.dist = this.tdist + 3 * Math.sin(this.drift * 0.09);
    }
    if (this.hands) {
      const q = this.hands,
        A = q.a(),
        B = q.b();
      q.t += dt;
      if (A && B && !g.hands.busy && !g.armed) {
        const c = (q.t % 2.6) / 2.6,
          u = smooth(0.18, 0.72, c);
        g.ui.hand(A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u - Math.sin(u * Math.PI) * 30);
      } else g.ui.hand(null);
    }
    {
      const w = this.law;
      if (!g.story.speaking) w.to = 0;
      w.now += (w.to - w.now) * Math.min(1, dt * 2.4);
    }
    if (this.fall) this.falling(dt);
  }
  /** things drawn on the page to point at something */
  draw(v: PlotView) {
    const w = this.law,
      d = this.g.desk;
    if (w.now > 0.01 && d && !d.path.length) {
      const p = d.root,
        k = w.now * (0.8 + 0.2 * Math.sin(this.g.clock * 2.4));
      /* above it and below it, never on it: it is to be read */
      for (const z of [0.36, 1.32]) v.glowStrip(p.w / 2, p.h + z, 3.6, 0.075, [2.2 * k, 1.45 * k, 0.55 * k]);
    }
    const b = this.beamAt;
    if (!b) return;
    if (b.until()) {
      this.beamAt = null;
      return;
    }
    const t = this.g.clock,
      k = 0.5 + 0.5 * Math.sin(t * 3);
    v.beam(b.x, b.z, 2.2, 3.4, [1.3, 0.95, 0.5], 0.22 + 0.12 * k);
    v.ringAt(b.x, 0.06, b.z, 1.35 + 0.12 * k, [1.5, 1.1, 0.6], 0.9);
  }
  private tdist = 46;

  /* ------------------------------------------------------------------------ the cover */

  /** what stands behind the title */
  cover() {
    const g = this.g,
      S = g.S,
      fresh = !Object.keys(S.done).length && !S.flags.begun;
    const cur = g.current();
    let k = cur ? cur.world : 0;
    /* still standing in a world that is finished */
    if (k && LEVELS.indexOf(cur!) === START[k] && !S.flags['out.' + ORDER[k - 1]]) k--;
    const wid = g.ended ? 'meadow' : ORDER[k];
    g.worldId = wid;
    g.ui.world(wid);
    g.stage.enter(wid);
    const w = g.world;
    if (fresh) {
      /* the way it should be */
      LEVELS.slice(0, 6).forEach((l, i) => {
        w.open(i, solved(l.id).plot, g.printOf(l), true);
      });
      w.lifeAll = 1;
    }
    const n = innerWidth < innerHeight,
      at: Record<string, any> = {
        meadow: { x: 0, y: 8, z: 16, dist: 70, pitch: 0.17, yaw: 0.5 },
        highlands: { x: 0, y: 8, z: 10, dist: 74, pitch: 0.17, yaw: -0.5 },
        sea: { x: 0, y: 6, z: 8, dist: 72, pitch: 0.2, yaw: -0.4 },
        snow: { x: -6, y: 7, z: 0, dist: 78, pitch: 0.17, yaw: 0.9 },
        void: { x: 0, y: 1, z: 0, dist: 52, pitch: 0.4, yaw: 0.6 },
      };
    const s = at[wid];
    this.tdist = s.dist * (n ? 1.35 : 1);
    g.stage.ease = 1.2;
    g.stage.cut({ ...s, dist: this.tdist, roll: 0, fov: 24, aperture: 0.75 });
    for (let i = 0; i < 45 * 12; i++) {
      const h = 1 / 12;
      for (const q of g.stage.worlds.values()) q.simulate(h, -1, () => {});
      g.clock += h;
    }
    w.fx.clear?.();
    g.ui.title({
      sub: g.ended ? 'It remembers you.' : 'A manual, in five movements',
      begin: fresh ? 'Begin' : 'Continue',
      quick: !fresh,
      note:
        g.store.off || g.store.keeps ? '' : 'This browser keeps nothing: when you close it, the book will have lost your place.',
      more: fresh
        ? []
        : [{ k: 'contents', label: 'Contents' }, ...(S.done.escapement ? [{ k: 'daily', label: "Today's page" }] : [])],
    });
    g.dress();
  }
  begin() {
    const g = this.g,
      S = g.S,
      fresh = !Object.keys(S.done).length && !S.flags.begun;
    g.ui.title(null);
    g.sound.scene('begin');
    S.flags.begun = 1;
    g.store.touch();
    if (fresh) {
      void this.prologue();
      return;
    }
    if (S.flags.ending) {
      this.epilogue(true);
      return;
    } /* the book was shut before the last words */
    if (g.ended) {
      this.run(async (q) => {
        this.hush();
        g.above(g.worldId, 1.6, 118);
        if (g.store.once('after.back')) await g.story.tell('after.back', { flow: q, lead: 1 });
        this.hush(false);
      });
      return;
    }
    if (this.closing()) return;
    const cur = g.current(),
      i = cur ? g.levelsOf(g.worldId).indexOf(cur) : -1;
    if (i >= 0) {
      g.take(i, true, 1.1);
      if (cur)
        this.later(0.9, () => {
          if (g.level === cur) this.greet(cur, true);
        });
    } else {
      g.above();
      g.dress();
    }
  }
  /** It was all here once. */
  private async prologue() {
    const g = this.g,
      w = g.world,
      L0 = LEVELS[0];
    this.run(async (q) => {
      this.hush();
      this.allow(() => {
        w.slots.forEach((_, i) => {
          if (i) w.close(i);
        });
        w.lifeAll = 0;
        this.life = null;
        this.run((r) => this.firstPageScene(r, L0, true));
      });
      g.stage.go({ x: -4, y: 0, z: 4, dist: innerWidth < innerHeight ? 170 : 128, pitch: 0.66, yaw: 0 }, 1.6);
      await q.wait(1.4);
      g.ui.skip(true);
      await q.wait(0.8);
      g.sound.scene('drain');
      this.life = { to: 0, k: 0.26 };
      const order = [3, 4, 5, 2, 1, 0];
      for (const i of order) {
        w.slots[i].goal = 0;
        await q.wait(0.36);
      }
      await q.wait(1.9);
      w.slots.forEach((_, i) => w.close(i));
      await q.wait(0.4);
      this.onSkip = null;
      g.ui.skip(false);
      await this.firstPageScene(q, L0);
    });
  }
  /** Page one. The hands are free again as soon as it has been said what is missing; it can be mended while the rest is being said. */
  private async firstPageScene(q: Flow, L0: Level, quick = false) {
    const g = this.g,
      w = g.world;
    g.cine = true;
    w.slots.forEach((_, i) => w.close(i));
    g.lay(w, 0, L0, false);
    g.sound.scene('rise');
    g.cine = false;
    g.take(0, false);
    g.cine = true;
    g.dress();
    const f = g.fit(g.frameMatrix(), L0.w, L0.h, { ins: { top: 90, bottom: 190, side: 30 } });
    g.stage.go({ ...f, dist: f.dist * 1.12, pitch: 0.8 }, quick ? 0.6 : 1.0);
    let at = -1;
    void g.story.tell('open', {
      lead: quick ? 0.5 : 1.2,
      gap: 0.7,
      cls: (i) => (i && !quick ? 's2' : quick ? '' : 's1'),
      onLine: (i) => {
        at = i;
      },
    });
    if (quick) await q.wait(0.9);
    else {
      await q.until(() => at >= 1 || !g.story.speaking, 6);
      await q.wait(1.2);
    }
    this.hush(false);
    g.frame(0.8);
    this.teach();
  }
  private allow(f: () => void) {
    this.onSkip = f;
  }

  /* ------------------------------------------------------------------------ the first page, taught */

  private teach() {
    const g = this.g;
    this.coaching = true;
    this.coach?.kill();
    const q = (this.coach = new Flow()),
      d = g.desk!,
      P = () => d.root,
      has = (t: string) => P().ents.find((e) => e.type === t),
      linked = (a?: Ent, b?: Ent) => !!a && !!b && P().links.some((l) => l.from === a.id && l.to === b.id);
    const n0 = P().nodes[0];
    const mid = (k: string): [number, number] | null => {
        const r = g.ui.cardAt(k);
        return r ? [r.left + r.width / 2, r.top + r.height / 2] : null;
      },
      on = (x: number, z: number): [number, number] | null => {
        if (!g.view || g.desk !== d) return null;
        const s = g.toScreen(x, 0.4, z);
        return [s.x, s.y];
      },
      over = (e?: Ent) => (e ? on(e.x, e.z) : null);
    /* what is being said is allowed to finish; and nothing is explained that has been done meanwhile */
    const say = async (k: string, done: () => boolean) => {
      await q.until(() => !g.story.speaking || done(), 9);
      if (!done()) this.say(k);
    };
    void (async () => {
      const drill = () => !!has('drill'),
        furnace = () => !!has('furnace'),
        line = () => linked(has('drill'), has('furnace')),
        bell = () => linked(has('furnace'), has('bell'));
      if (!drill()) {
        g.ui.point('drill');
        this.beamAt = { x: n0.x, z: n0.z, until: () => drill() || g.desk !== d };
        await q.wait(0.6);
        this.hands = { a: () => mid('drill'), b: () => on(n0.x, n0.z), t: 0 };
        await say('between.drill', drill);
        await q.until(drill);
        this.hands = null;
        g.ui.hand(null);
        await q.wait(0.4);
      }
      if (!furnace()) {
        g.ui.point('furnace');
        this.beamAt = { x: 7.5, z: 4.5, until: () => furnace() || g.desk !== d };
        await say('between.furnace', furnace);
        await q.wait(1.6);
        if (!furnace()) this.hands = { a: () => mid('furnace'), b: () => on(7.5, 4.5), t: 0 };
        await q.until(furnace);
        this.hands = null;
        g.ui.hand(null);
        await q.wait(0.4);
      }
      g.ui.point(null);
      if (!line()) {
        await say('between.line', line);
        await q.wait(0.8);
        this.hands = { a: () => over(has('drill')), b: () => over(has('furnace')), t: 0 };
        await q.until(line);
        this.hands = null;
        g.ui.hand(null);
        await q.wait(0.3);
        if (!bell()) {
          this.say('between.good');
          await q.until(bell, 3.4);
        }
      }
      if (!bell()) {
        await say('between.bell', bell);
        await q.wait(0.6);
        this.hands = { a: () => over(has('furnace')), b: () => over(has('bell')), t: 0 };
        await q.until(bell);
        this.hands = null;
        g.ui.hand(null);
      }
      await q.until(() => rtOfEnt(has('bell')!).marks.some((x) => x.t <= (g.view?.sim.t || 0)));
      this.say('between.oh');
      await q.wait(4);
      this.coaching = false;
      this.coach = null;
    })();
  }
  private say(k: string) {
    void this.g.story.tell(k, { lead: 0.15 });
  }
  /** whatever was being shown or said is over */
  quit() {
    this.scene?.kill();
    this.scene = null;
    this.onSkip = null;
    this.outward = null;
    this.pull = null;
    this.orbit = null;
    this.g.stage.fade = 0;
    this.g.ui.skip(false);
    this.g.ui.nudge('home', false);
    this.g.story.stop();
  }
  stopCoach() {
    this.coach?.kill();
    this.coach = null;
    this.coaching = false;
    this.hands = null;
    this.beamAt = null;
    this.g.ui.hand(null);
    this.g.ui.point(null);
  }

  /** a page met for the first time */
  greet(l: Level, again = false) {
    const g = this.g,
      d = g.desk;
    if (l.id === 'self') {
      if (g.S.done.self || (g.hint.get('self') || 0) > 0) this.offered = true;
      else if (d?.level === l && !this.offered && this.missed(d)) {
        this.offer();
        return;
      }
    }
    if (l.id === 'between') {
      if (!g.S.done.between && !this.coaching) this.teach();
      return;
    }
    if (g.extra?.level === l) {
      if (g.extra.kind === 'daily' && g.store.once('said.' + l.id)) void g.story.tell('daily.in', { lead: 1.2 });
      return;
    }
    const k = l.id + '.in';
    if (this.greeted.has(k) || !SCRIPT[k]) return;
    this.greeted.add(k);
    if (again && g.S.flags['said.' + k]) return;
    g.S.flags['said.' + k] = 1;
    void g.story.tell(k, { lead: 0.6, ...(l.id === 'even-breath' ? this.lawful(1, 2) : {}) });
  }
  greetAtelier() {
    const g = this.g;
    if (g.store.once('atelier.greet')) void g.story.tell(g.ended ? 'atelier.after' : 'atelier.in', { lead: 0.8 });
  }
  fox() {
    const g = this.g;
    g.sound.ui('fox');
    if (!g.story.speaking) void g.story.tell('bark.fox');
    if (g.world.fox) g.world.fox.notice();
  }

  /** the player did something; does the Manual have anything to say about it? */
  edited(why: string) {
    const g = this.g,
      d = g.desk;
    if (!d || why === 'enter' || why === 'leave') return;
    const id = d.level.id;
    if (id === 'ninety' && why === 'connect') {
      const jam = d.root.links.some((l) => l.item === 'screw' && l.cap === 60 && (l.flow || 0) > 59);
      if (jam && g.store.once('ninety.jam'))
        this.later(3.5, () => {
          if (g.desk === d) this.say('ninety.jam');
        });
    }
    if (id === 'self' && !this.offered && this.missed(d)) this.offer();
  }
  /** everything has been done that can be, short of breaking the law, and it is not quite enough */
  private missed(d: Desk) {
    const v = d.verdict();
    return !v.ok && d.root.ents.some((e) => e.type === 'box' && !!e.def?.golden) && v.bells.every((x) => x.got > 20);
  }
  private offer() {
    const g = this.g,
      d = g.desk;
    if (this.near || !d) return;
    this.near = true;
    const q = (this.coach = new Flow()),
      gone = () => {
        if (g.desk === d) return false;
        this.near = false;
        if (this.coach === q) this.coach = null;
        return true;
      };
    void (async () => {
      await q.wait(2.5);
      if (gone()) return;
      void g.story.tell('self.close', { gap: 0.8 });
      await q.until(() => g.story.speaking !== 'self.close', 40);
      if (gone()) return;
      await q.wait(1);
      if (gone()) return;
      this.offered = true;
      this.near = false;
      this.coach = null;
      if (d.path.length === 0) g.frame(1.2);
      g.cards(true);
      g.sound.scene('card');
      void g.story.tell('self.card', { gap: 0.9, ...this.lawful(2, 3) });
    })();
  }

  /* ------------------------------------------------------------------------ a shape closes */

  closed(l: Level) {
    const g = this.g;
    if (l === ATELIER) return;
    const x = g.extra && l === g.extra.level ? g.extra : null;
    if (x?.kind === 'visit') {
      if (g.store.once('visit.rings')) g.ui.toast('It rings for you, too.');
      return;
    }
    if (l.id === 'self') {
      this.stopCoach();
      void this.finale();
      return;
    }
    if (l.id === 'between') this.stopCoach();
    const { d, fresh, first, score } = g.record(l, x ? g.S.daily : undefined),
      p = par(l.id);
    if (!first && !fresh.some(Boolean)) return;
    const i = LEVELS.indexOf(l),
      last = START.includes(i + 1),
      nx = LEVELS[i + 1],
      fewer = score.machines < p.machines,
      shorter = score.belt < p.belt - 0.5,
      less = score.ore < p.ore - 0.05;
    const show = () => {
      g.ui.won({
        title: first ? l.title : 'Better',
        line:
          x && first
            ? running(g)
            : fewer
              ? 'That is fewer than the manual uses.'
              : shorter
                ? "That is shorter than the manual's."
                : less
                  ? 'That takes less than the manual does.'
                  : fresh.every(Boolean)
                    ? 'Exactly as the manual would have it.'
                    : first
                      ? 'The shape has closed.'
                      : 'One more jewel.',
        rows: [
          {
            label: l.tray.every((t) => t.type === 'box') ? 'forks' : 'machines',
            got: String(score.machines),
            par: String(p.machines),
            on: d.jewels[0],
            fresh: fresh[0],
          },
          { label: 'metres of belt', got: fmt(score.belt), par: fmt(p.belt), on: d.jewels[1], fresh: fresh[1] },
          { label: `${taken(l)} a minute`, got: fmt(score.ore), par: fmt(p.ore), on: d.jewels[2], fresh: fresh[2] },
        ],
        next: x
          ? 'Copy the result'
          : first
            ? last
              ? 'Step back'
              : 'Next page'
            : nx && g.S.done[nx.id] === undefined
              ? 'Next page'
              : null,
        again: 'Stay',
      });
      g.sound.scene('jewels', d.jewels.filter(Boolean).length);
    };
    if (!first) {
      show();
      g.dress();
      return;
    }
    this.run(async (q) => {
      this.hush();
      g.wind(false);
      g.sound.scene('won');
      g.world.wake(g.slot);
      if (!g.S.settings.calm) g.stage.shake = 0.35;
      const h = g.rest();
      g.stage.go({ dist: h.dist * 0.94, pitch: 0.66, aperture: 1.1, y: 1 }, 1.3);
      if (!g.S.settings.calm) this.orbit = { yaw: 0.055, dist: 0.002, pitch: 0.62 };
      await q.wait(1.5);
      const talk = g.story.tell(l.id + '.done', { flow: q, lead: 0.2, cls: 'low' });
      let shown = false;
      const panel = () => {
        if (!shown) {
          shown = true;
          g.cine = false;
          g.ui.hud({ page: true, tray: false, menu: true });
          show();
          g.dress();
        }
      };
      void (async () => {
        await q.wait(2.2);
        panel();
      })();
      await talk;
      panel();
      if (l.id === 'three-two-again') {
        const k = d.edits <= 6 && d.undos === 0 ? 'recall.first' : 'recall.moved';
        if (g.S.done['three-two']) await g.story.tell(k, { flow: q, lead: 0.6 });
      }
    });
  }
  /** any touch of the camera, or 'Stay' */
  settle() {
    this.orbit = null;
  }

  ask(k: string) {
    const g = this.g;
    switch (k) {
      case 'begin':
        this.begin();
        break;
      case 'stay':
        this.orbit = null;
        g.ui.won(null);
        g.cine = false;
        g.dress();
        g.frame(0.7);
        break;
      case 'next':
        this.next();
        break;
      case 'contents':
        sheets.contents(g);
        break;
      case 'daily':
        today(g);
        break;
      default: /* nothing */
    }
  }
  next() {
    const g = this.g,
      l = g.level;
    if (!l) return;
    if (l === g.extra?.level) {
      void copyDay(g);
      return;
    }
    this.orbit = null;
    this.scene?.kill();
    this.scene = null;
    g.story.stop();
    g.ui.won(null);
    g.cine = false;
    const i = LEVELS.indexOf(l);
    if (i < 0) {
      g.leavePage();
      return;
    }
    g.sound.ui('page');
    if (START.includes(i + 1) && i + 1 < LEVELS.length) {
      if (!g.store.flag('out.' + g.worldId)) this.lastPage();
      else void this.stepOut();
      return;
    }
    const n = LEVELS[i + 1];
    if (!n) {
      g.leavePage();
      return;
    }
    this.turnTo(i + 1 - START[l.world]);
  }
  /** the next page comes up out of the ground */
  private turnTo(i: number) {
    const g = this.g,
      w = g.world,
      l = g.levelAt(g.worldId, i)!,
      was = w.slots[g.slot],
      s = w.slots[i],
      isNew = !s.view;
    this.run(async (q) => {
      g.drop();
      this.hush();
      const far = was ? Math.hypot(was.x - s.x, was.z - s.z) : 40;
      g.stage.go(
        {
          x: was ? (was.x + s.x) / 2 : s.x,
          y: 0,
          z: was ? (was.z + s.z) / 2 : s.z,
          dist: 62 + far * 0.5,
          pitch: 0.8,
          yaw: 0,
          aperture: 0.5,
        },
        0.55,
      );
      await q.wait(isNew ? 1.0 : 0.5);
      if (isNew) {
        g.lay(w, i, l, false);
        g.sound.scene('rise');
      }
      g.cine = false;
      g.take(i, false);
      g.cine = true;
      g.dress();
      g.frame(0.75);
      await q.wait(isNew ? 1.7 : 0.7);
      this.hush(false);
      g.frame(0.5);
      this.greet(l);
      if (START.includes(LEVELS.indexOf(l) + 1)) g.stage.get(parentOf(g.worldId));
    });
  }

  /* ------------------------------------------------------------------------ stepping back */

  private told = new Set<string>();
  /** Every page here is finished, but nobody has seen it from outside yet. True if that is now being talked about. */
  closing(): boolean {
    const g = this.g,
      id = g.worldId;
    if (id === 'void' || !g.finishedWorld(id) || g.store.flag('out.' + id) || this.told.has(id)) return false;
    this.lastPage();
    return true;
  }
  /** the last page of a movement has no words on it */
  private lastPage() {
    const g = this.g,
      id = g.worldId;
    this.told.add(id);
    this.run(async (q) => {
      g.drop();
      this.hush();
      g.above(id, 1.5, 120);
      g.world.wakeAll();
      g.sound.scene('world');
      await q.wait(2.4);
      await g.story.tell(id + '.back', { flow: q, gap: 0.8 });
      g.cine = false;
      g.dress();
      g.ui.setPlacard(null);
      g.ui.toast(g.ui.touch ? 'Pinch. All the way out.' : 'Scroll. All the way out.', false, 9000);
      let go = false;
      this.outward = () => {
        go = true;
      };
      g.ui.nudge('home', true);
      await q.until(() => go || g.worldId !== id || g.stage.to.dist > 165 || !!g.desk, 16);
      this.outward = null;
      g.ui.nudge('home', false);
      await q.until(() => !g.photo && !g.ui.sheetOpen);
      if (g.worldId === id && !g.desk) this.leaving(q);
    });
  }
  private leaving(_q?: Flow) {
    const g = this.g;
    g.ui.toast(null);
    g.stage.get(parentOf(g.worldId));
    this.hush();
    g.sound.scene('out');
    this.pull = { rate: 0.05, goal: 0.42, k: 1.1, x: 0, y: 0, z: 0, hug: 0.9 };
  }
  async stepOut() {
    const g = this.g;
    if (this.outward) {
      this.outward();
      this.outward = null;
      return;
    }
    if (this.scene || !g.mayLeave(g.worldId)) return;
    this.run(async (q) => {
      g.drop();
      const id = g.worldId;
      this.leaving(q);
      await q.until(() => g.worldId !== id, 25);
    });
  }
  /** through the glass, inwards */
  stepIn() {
    const g = this.g,
      D = g.world.def.dome;
    if (!D || this.scene || !g.mayEnter(D.world)) return;
    const from = g.worldId,
      y = g.world.glass!.position.y;
    this.run(async (q) => {
      g.stage.get(D.world);
      this.hush();
      g.sound.scene('in');
      this.pull = { rate: -0.05, goal: -0.75, k: 1.4, x: D.x, y: y + 1.2, z: D.z, hug: 1.8 };
      await q.until(() => g.worldId !== from, 25);
      if (g.worldId === from) {
        this.pull = null;
        this.hush(false);
        return;
      }
      this.pull = null; /* the light was left on over the empty page */
      if (g.worldId === 'void' && g.store.once('atelier.way')) {
        g.cine = false;
        g.take(1, false);
        g.cine = true;
        g.dress();
        g.frame(1.1);
        await q.wait(1.8);
        this.hush(false);
        g.frame(0.5);
        this.greetAtelier();
        return;
      }
      g.above(g.worldId, 0.8);
      await q.wait(1.3);
      this.hush(false);
    });
  }
  /** called at the instant the glass is passed. True if a scene is looking after it. */
  crossed(from: string, to: string): boolean {
    const g = this.g,
      outward = parentOf(from) === to,
      D = g.world.def.dome;
    if (!outward) return !!this.pull;
    const w = g.world,
      y = w.glass!.position.y;
    if (!g.store.flag('out.' + from) && from !== 'void') {
      this.arrive(from, to, this.pull?.rate ?? 0.35);
      return true;
    }
    if (this.pull) {
      const p = this.pull;
      Object.assign(p, { x: D!.x, y: y + 1, z: D!.z, goal: 0.6 });
      this.run(async (q) => {
        await q.until(() => g.stage.at.dist > 40, 10);
        this.pull = null;
        g.above(to, 1.0);
        await q.wait(1.4);
        this.hush(false);
      });
      return true;
    }
    return false;
  }
  /** a world seen from outside for the first time, and the one it was standing in */
  private arrive(from: string, to: string, rate: number) {
    const g = this.g,
      w = g.world,
      D = w.def.dome!,
      y = w.glass!.position.y,
      k = ORDER.indexOf(to);
    this.run(async (q) => {
      this.hush();
      const p = (this.pull = { rate, goal: 0.11, k: 1.6, x: D.x, y: y + 1.3, z: D.z, hug: 0.7, pitch: 0.62 });
      g.sound.scene('ah', k);
      await q.wait(1.4);
      await g.story.tell(from + '.out', { flow: q, gap: 1.0, cls: 's1' });
      g.S.flags['out.' + from] = 1;
      g.store.touch();
      p.goal = 0.5;
      p.hug = 0.5;
      await q.until(() => g.stage.at.dist > 52, 8);
      p.goal = 0;
      await q.wait(0.6);
      this.pull = null;
      g.stage.go({ x: 0, y: 0, z: 4, dist: to === 'void' ? 74 : 118, pitch: 0.6, yaw: 0, aperture: 0.4 }, 2.2);
      g.ui.setPlacard(`${ORDINAL[k]} movement`, WORLDS[k].movement, WORLDS[k].name);
      await g.story.tell(to + '.in', { flow: q, lead: 1.6, gap: 0.8 });
      g.ui.setPlacard(null);
      const i = g.levelsOf(to).findIndex((l) => !g.S.done[l.id]);
      if (i < 0) {
        this.hush(false);
        return;
      }
      const l = g.levelAt(to, i)!;
      if (!w.slots[i].view) {
        g.lay(w, i, l, false);
        g.sound.scene('rise');
      }
      g.cine = false;
      g.take(i, false);
      g.cine = true;
      g.dress();
      g.frame(1.0);
      await q.wait(2.4);
      this.hush(false);
      g.frame(0.5);
      this.greet(l);
      g.stage.prune();
    });
  }
  /** somewhere else entirely, by way of the contents page */
  travel(world: string, slot: number) {
    const g = this.g;
    this.quit();
    if (this.coaching) this.stopCoach();
    g.ui.closeSheet();
    if (g.ui.titleOpen) {
      g.ui.title(null);
      g.sound.scene('begin');
    }
    if (world === g.worldId) {
      g.cine = false;
      this.orbit = null;
      g.ui.won(null);
      if (slot >= 0) {
        g.take(slot, true, 0.7);
        const l = g.level;
        if (l) this.greet(l, true);
      } else {
        g.drop();
        g.above();
        g.dress();
      }
      return;
    }
    this.run(async (q) => {
      g.drop();
      this.orbit = null;
      this.hush();
      g.story.stop();
      const st = g.stage;
      for (let i = 0; i <= 12; i++) {
        st.fade = i / 12;
        await q.wait(0.03);
      }
      g.worldId = world;
      g.ui.world(world);
      st.enter(world);
      g.sound.scene('cross', ORDER.indexOf(world));
      st.cut({ x: 0, y: 0, z: 0, dist: world === 'void' ? 80 : 118, pitch: WIDE, yaw: 0, roll: 0 });
      if (slot >= 0) {
        g.cine = false;
        g.take(slot, false);
        g.cine = true;
        g.frame(0.8);
      } else g.above(world, 0.8);
      await q.wait(0.05);
      st.prune();
      for (let i = 12; i >= 0; i--) {
        st.fade = i / 12;
        await q.wait(0.03);
      }
      this.hush(false);
      const l = g.level;
      if (l) {
        g.frame(0.5);
        if (l === ATELIER) this.greetAtelier();
        else this.greet(l, true);
      }
    });
  }

  /* ------------------------------------------------------------------------ the ending */

  /** The page is put inside itself, and there is no longer a bottom. */
  private async finale() {
    const g = this.g;
    this.run(
      async (q) => {
        const st = g.stage,
          first = !g.S.flags.ended;
        this.hush();
        g.ui.toast(null);
        g.wind(false);
        g.sound.scene('fin');
        g.world.wakeAll();
        this.allow(() => {
          this.stopFall();
          this.epilogue(first);
        });
        g.stage.get('meadow');
        st.go({ dist: g.rest().dist * 1.1, pitch: 1.12, aperture: 0.5 }, 2.2);
        await q.wait(3.2);
        this.startFall();
        await q.wait(1.5);
        await g.story.tell('fin.fall', { flow: q, cls: 'mid', gap: 0.9 });
        await q.wait(2.6);
        g.sound.scene('fin.i');
        await g.story.tell('fin.i', { flow: q, gap: 1.3, cls: 'mid' });
        await q.wait(1.6);
        const mood = ['fin.pulse', 'fin.breath', 'fin.sea', 'fin.build', 'fin.was'];
        await g.story.tell('fin.mine', {
          flow: q,
          gap: 1.5,
          cls: 'mid',
          onLine: (i) => {
            g.sound.scene(mood[i], i);
            this.hue = i + 1;
          },
        });
        await q.wait(1.8);
        this.fall!.goal = 1.5;
        g.sound.scene('fin.rush');
        await g.story.tell('fin.you', {
          flow: q,
          gap: 0.9,
          cls: 'mid',
          hold: true,
          onLine: (i) => {
            if (i === 1) {
              g.sound.scene('fin.you');
              this.flash = { t: 0, up: 1.7 };
            }
          },
        });
        await q.wait(0.4);
        this.onSkip = null;
        g.ui.skip(false);
        this.stopFall();
        this.epilogue(first, q);
      },
      () => {
        this.stopFall();
        this.epilogue(!g.S.flags.ended);
      },
    );
  }
  /** an empty page: the picture goes white, and what is said on it turns to ink */
  private blank(v: number) {
    this.g.stage.white = v;
    this.g.ui.el.style.setProperty('--lit', v.toFixed(3));
  }
  hue = 0;
  private hueNow = 0;
  flash: { t: number; up: number } | null = null;
  private startFall() {
    const g = this.g,
      v = g.view!,
      box = g.desk!.root.ents.find((e) => e.self)!,
      M = v.M,
      T = v.frameOf([box.id]).premultiply(M.clone().invert()),
      F = new THREE.Vector3(10, 0.2, 6);
    /* the one point that is in the same place in every page */
    for (let i = 0; i < 90; i++) F.applyMatrix4(T);
    F.applyMatrix4(M);
    this.fall = { rate: 0, goal: 0.3, F, yaw: Math.PI / 2, n: 0, loops: 0, open: false, from: g.stage.at.yaw, t: 0 };
    const c = new THREE.Vector3().setFromMatrixColumn(T, 0);
    this.fall.yaw = Math.atan2(-c.z, c.x);
  }
  private falling(dt: number) {
    const f = this.fall!;
    f.t += dt;
    const st = this.g.stage,
      a = st.at,
      v = this.g.view!,
      K = 1 / GOLDEN.s,
      L = Math.log(K);
    f.rate += (f.goal - f.rate) * (1 - Math.exp(-dt * 0.5));
    const h = 1 - Math.exp(-dt * 0.9);
    a.x += (f.F.x - a.x) * h;
    a.y += (f.F.y - a.y) * h;
    a.z += (f.F.z - a.z) * h;
    a.dist *= Math.exp(-f.rate * dt);
    a.yaw += ((f.yaw * f.rate) / L) * dt * smooth(0, 0.12, f.rate);
    const t = this.g.clock;
    a.pitch += (1.02 + 0.16 * Math.sin(t * 0.11) - a.pitch) * Math.min(1, dt * 0.4);
    a.aperture = 0.45;
    /* once nothing outside the first box can be seen, there may as well be more of it outside */
    if (!f.open && a.dist < 4.4) {
      f.open = true;
      v.outer = 7;
      this.g.world.bare(true);
    }
    /* and from one page into the next, everything stays where it is on the screen, also while the eye is still finding the middle */
    const was = { ...a };
    if (f.open)
      while (a.dist < 12) {
        const x = (a.x - f.F.x) * K,
          z = (a.z - f.F.z) * K,
          c = Math.cos(f.yaw),
          s = Math.sin(f.yaw);
        a.x = f.F.x + x * c - z * s;
        a.y = f.F.y + (a.y - f.F.y) * K;
        a.z = f.F.z + x * s + z * c;
        a.dist *= K;
        a.yaw -= f.yaw;
        f.n++;
      }
    if (a.dist > was.dist) st.leapt(was, a.dist / was.dist);
    this.g.world.turn = a.yaw - f.from + this.side * smooth(0, 7, f.t);
    Object.assign(st.to, a);
    this.hueNow += (this.hue - this.hueNow) * Math.min(1, dt * 0.7);
    v.hue = this.hueNow;
    if (this.flash) {
      this.flash.t += dt;
      this.blank(smooth(0, this.flash.up, this.flash.t));
    }
  }
  private stopFall() {
    const g = this.g,
      v = g.view;
    if (v) {
      v.outer = 0;
      v.hue = 0;
    }
    if (g.worldId === 'void') {
      g.world.bare(false);
      g.world.turn = 0;
    }
    this.fall = null;
    this.hue = this.hueNow = 0;
  }
  private epilogue(first: boolean, q0?: Flow) {
    const g = this.g;
    void q0;
    this.run(
      async (q) => {
        const st = g.stage,
          L = levelById('self');
        if (g.desk?.level === L)
          g.record(L); /* only now: whoever shuts the book while falling finds the page as it was, and can fall again */
        Object.assign(g.S.flags, { ended: 1, ending: 1 });
        g.store.flush();
        this.blank(1);
        g.cine = true;
        g.ui.say(null);
        g.drop();
        g.dress();
        g.stage.worlds.forEach((w, k) => {
          if (k === 'meadow') {
            w.dispose();
            g.stage.worlds.delete(k);
          }
        });
        g.worldId = 'meadow';
        g.ui.world('meadow');
        st.enter('meadow');
        const w = g.world;
        w.lifeAll = 1;
        this.flash = null;
        const s = w.slots[0];
        st.cut({ x: s.x, y: 1.2, z: s.z, dist: 15, pitch: 0.5, yaw: -0.5, roll: 0, aperture: 1.2, fov: 24 });
        st.to = { ...st.at };
        g.sound.scene('home');
        st.go({ x: 0, y: 1, z: 4, dist: 104, pitch: 0.34, yaw: 0.25, aperture: 0.5 }, 6);
        await q.wait(0.6);
        for (let i = 40; i >= 0; i--) {
          this.blank(i / 40);
          await q.wait(0.05);
        }
        await q.wait(3.2);
        await g.story.tell('fin.name', { flow: q, lead: 0.5, gap: 1.4, cls: 'mid' });
        q.skipping = false;
        sheets.word(g, true);
        g.sound.scene('title');
        await q.wait(4.5);
        await g.story.tell('fin.thanks', { flow: q, cls: 'mid' });
        q.skipping = false;
        g.S.flags.ending = 0;
        g.store.touch();
        await q.wait(2.4);
        sheets.word(g, false);
        const secs = 58;
        this.orbit = { yaw: 0.02, dist: 0.0012, pitch: 0.42 };
        sheets.credits(g, secs);
        this.allow(() => {
          this.orbit = null;
          g.ui.credits(null);
          this.home(first);
        });
        await q.wait(secs * 0.96);
        this.onSkip = null;
        g.ui.credits(null);
        this.home(first);
      },
      () => {
        sheets.word(g, false);
        g.ui.credits(null);
        this.blank(0);
        this.home(first);
      },
    );
  }
  /** and then it is an ordinary day in the meadow, but for one thing */
  private home(first: boolean) {
    this.run(async (q) => {
      const g = this.g,
        D = g.world.def.dome!,
        y = g.world.glass!.position.y;
      this.orbit = null;
      g.S.flags.ending = 0;
      g.store.touch();
      if (first) {
        g.stage.go(
          {
            x: D.x - 5,
            y: y * 0.5,
            z: D.z - 3,
            dist: innerWidth < innerHeight ? 112 : 84,
            pitch: 0.36,
            yaw: -0.32,
            roll: 0,
            fov: 24,
            aperture: 0.4,
          },
          1.8,
        );
        await q.wait(3);
      } else {
        g.above('meadow', 1.6);
        await q.wait(1.8);
      }
      this.hush(false);
      if (first) g.ui.toast('There is a light on, under the glass on the hill.', false, 9000);
    });
  }

  menu() {
    sheets.menu(this.g);
  }
  photo(on: boolean) {
    sheets.photo(this.g, on);
  }
  mute() {
    const g = this.g,
      S = g.S.settings,
      m = S.music + S.sound + S.voice > 0;
    if (m) {
      g.S.flags.vol = [S.music, S.sound, S.voice];
      S.music = S.sound = S.voice = 0;
    } else [S.music, S.sound, S.voice] = g.S.flags.vol || [0.8, 0.8, 1];
    g.sound.levels(S.music, S.sound, S.voice);
    g.store.touch();
    g.ui.toast(m ? 'Silence.' : 'Sound.');
  }
  nameBox(e: Ent) {
    sheets.nameBox(this.g, e);
  }
}
