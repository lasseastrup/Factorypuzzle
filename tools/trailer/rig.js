/* The film rig. It runs inside the game's own page, which is stepped by hand, one frame of film at a time.

   Before a shot starts, the game is run on, unseen, until its clock is at the same place in the music as the
   film will be. So every bell in every shot is in time and in key with the score, and with every other shot. */
(() => {
  const R = window.__ratio,
    g = R.g,
    S = g.stage,
    LOOP = 48,
    HZ = 30;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)),
    mix = (a, b, t) => a + (b - a) * t,
    smooth = (a, b, v) => {
      const t = clamp((v - a) / (b - a));
      return t * t * (3 - 2 * t);
    };
  const F = (window.__film = { g, R, S, clamp, mix, smooth, HZ, LOOP });

  /* ------------------------------------------------------------------------ the glass */

  const css = document.createElement('style');
  css.textContent = `.film-on #ui > *, .film-on .load { display: none !important } .film-title #ui > .title { display: flex !important; animation: none !important; background: radial-gradient(ellipse at 50% 42%, rgb(0 0 0 / calc(.4 * var(--patch, 1))) 0, #0000 62%) !important } #ui.off { opacity: 1 !important }
    .film { position: fixed; inset: 0; pointer-events: none; z-index: 99; color: #fff8ea; font-family: var(--serif); }
    .film > * { position: absolute; left: 0; right: 0; text-align: center; }
    .film .shade { bottom: 0; height: 21vh; z-index: -1; background: linear-gradient(to top, rgba(10,8,22,.6), rgba(10,8,22,.34) 42%, rgba(10,8,22,.1) 74%, rgba(10,8,22,0)); }
    .film .sub { bottom: 6.4vh; font-size: 3.7vh; line-height: 1.3; font-style: italic; text-shadow: 0 0 .3vh rgba(6,5,16,.8), 0 0 1.8vh rgba(6,5,16,.85), 0 0 4vh rgba(6,5,16,.6); }
    .film .says { bottom: 8.6vh; font: 400 2.9vh/1.5 var(--sans); letter-spacing: .4em; text-indent: .4em; text-transform: uppercase; text-shadow: 0 0 .4vh rgba(6,5,16,.7), 0 0 2vh rgba(6,5,16,.8), 0 0 5vh rgba(6,5,16,.6); }
    .film .end { top: 65.5vh; font: italic 400 3.5vh/1.3 var(--serif); text-shadow: 0 0 2vh rgba(6,5,16,.7); }
    .film .where { top: 73.5vh; font: 400 2vh/1.5 var(--sans); letter-spacing: .34em; text-indent: .34em; text-transform: uppercase; text-shadow: 0 0 2vh rgba(6,5,16,.8); }
    .film-on .title { padding-bottom: 13vh !important }
    /* what is written stands still while the picture moves, so the two are filmed one at a time */
    .no-glass .film { opacity: 0 !important } .only-glass, .only-glass body { background: none !important } .only-glass body > :not(.film) { opacity: 0 !important }`;
  document.head.append(css);
  const glass = document.createElement('div');
  glass.className = 'film';
  document.body.append(glass);
  const parts = new Map();
  F.glass = (how) => {
    document.documentElement.classList.toggle('no-glass', how === 'off');
    document.documentElement.classList.toggle('only-glass', how === 'only');
  };
  /** some words, at a given strength */
  F.put = (id, cls, html, a) => {
    let e = parts.get(id);
    if (!(a > 0.002)) {
      if (e) {
        e.remove();
        parts.delete(id);
      }
      return;
    }
    if (!e) {
      e = document.createElement('div');
      e.className = cls;
      parts.set(id, e);
      glass.append(e);
    }
    if (e.dataset.h !== html) {
      e.innerHTML = html;
      e.dataset.h = html;
    }
    e.style.opacity = Math.min(1, a).toFixed(3);
  };
  F.clean = () => {
    for (const e of parts.values()) e.remove();
    parts.clear();
  };
  F.hud = (on) => document.documentElement.classList.toggle('film-on', !on);
  /* whatever the style sheet animates is on film time as well */
  let born = new WeakMap();
  F.clockwork = (t) => {
    for (const a of document.getAnimations()) {
      if (!born.has(a)) {
        born.set(a, t);
        a.pause();
      }
      const at = (t - born.get(a)) * 1000,
        end = a.effect?.getComputedTiming().endTime ?? 0;
      if (Number.isFinite(end) && at >= end && a instanceof CSSTransition) a.finish();
      else a.currentTime = at;
    }
  };

  /** skip whatever is only just fading in */
  F.settle = () => {
    for (let k = 0; k < 3; k++) {
      void document.body.offsetWidth;
      for (const a of document.getAnimations()) if (Number.isFinite(a.effect?.getComputedTiming().endTime ?? 0)) a.finish();
    }
  };

  /* ------------------------------------------------------------------------ time */

  const micro = async () => {
    for (let k = 0; k < 6; k++) await null;
  };
  let steps = 0;
  F.tick = async (dt = 1 / HZ) => {
    window.__chance?.(++steps);
    g.tick(dt);
    await micro();
  };
  F.phase = () => ((g.clock % LOOP) + LOOP) % LOOP;
  /** run on until the music is at a certain place in its forty-eight seconds, but for no less than so long */
  F.until = async (at, least = 0) => {
    const want = ((at % LOOP) + LOOP) % LOOP,
      d = (((want - F.phase()) % LOOP) + LOOP) % LOOP;
    let left = d < 1e-4 || LOOP - d < 1e-4 ? 0 : d;
    while (left < least) left += LOOP;
    const n = Math.floor(left * HZ + 1e-6),
      rest = left - n / HZ;
    if (rest > 1e-5) await F.tick(rest);
    for (let i = 0; i < n; i++) {
      if (n - i === 75) F.warm();
      await F.tick();
    }
  };
  /** look once, a little before, so that there is already some smoke in the air */
  F.warm = () => {
    if (!F.now || F.now.hud) return;
    try {
      F.now.frame(0);
    } catch {
      /* it is not ready for that */
    }
    S.resize(480, 270);
    g.render();
    S.resize(innerWidth, innerHeight);
  };
  F.wait = async (s) => {
    for (let i = 0; i < Math.round(s * HZ); i++) await F.tick();
  };

  /* ------------------------------------------------------------------------ places */

  /** a point on a page, in its world */
  F.on = (slot, x, z, world = g.worldId) => {
    const s = S.get(world).slots[slot];
    return { x: s.x - s.w / 2 + x, z: s.z - s.h / 2 + z };
  };
  F.cam = (s) => {
    const { on, ...c } = s;
    S.cut({ roll: 0, fov: 24, aperture: 0.7, y: 0.8, ...c, ...(on ? F.on(...on) : {}) });
  };
  /** between two places; distance is covered in proportion, not in metres */
  F.go = (a, b, t) => {
    const o = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const p = a[k] ?? b[k],
        q = b[k] ?? a[k];
      o[k] =
        k === 'on'
          ? [p[0], mix(p[1], q[1], t), mix(p[2], q[2], t)]
          : k === 'dist'
            ? Math.exp(mix(Math.log(p), Math.log(q), t))
            : mix(p, q, t);
    }
    F.cam(o);
  };
  /** open the book at a page, with nobody saying anything about it */
  F.open = async (world, slot = -1) => {
    await new Promise((r) => setTimeout(r, 250));
    await F.wait(0.5);
    F.still();
    g.director.travel(world, slot);
    await F.wait(2.4);
    F.still();
    F.there(world);
  };
  F.there = (world) => {
    if (g.worldId !== world || S.main.id !== world) throw new Error(`that is ${g.worldId}, not ${world}`);
  };
  /** the game keeps running, but nobody is directing it */
  F.still = () => {
    const d = g.director;
    d.scene?.kill();
    d.scene = null;
    d.stopCoach();
    d.orbit = d.pull = null;
    d.closed = d.edited = () => {};
    g.story.stop();
    g.ui.toast(null);
    g.cine = true;
    S.shake = 0;
    S.fade = 0;
    S.white = 0;
  };
  /** the first page, as it is before anybody has touched it */
  F.first = async () => {
    g.director.scene?.kill();
    g.director.scene = null;
    g.ui.title(null);
    g.S.flags.begun = 1;
    const w = g.world,
      L = R.LEVELS[0];
    w.slots.forEach((_, i) => w.close(i));
    w.lifeAll = 0;
    for (const l of w.life) l.set(0, 0, -100, 9);
    g.lay(w, 0, L, true);
    g.cine = false;
    g.take(0, false);
    F.still();
    await F.wait(0.2);
  };
  /** carry out one step of a solution, as if somebody had just done it */
  F.do = (s, loud = true) => {
    const d = g.desk,
      r = R.replay(d.root, [s], Infinity, (F.designs ||= {}));
    d.commit({ ok: true, plot: r.plot, carry: [] }, 'place');
    if (!loud) return;
    if (s[0] === 'belt') g.sound.ui('connect');
    else {
      const e = d.root.ents.find((q) => q.id === s[2]);
      if (e) {
        g.sound.ui(s[0] === 'put' ? 'place' : 'box', g.panOf(e));
        g.thud(e);
      }
    }
  };
  F.build = (id, loud = false) => {
    for (const s of R.LEVELS.find((l) => l.id === id).solution) F.do(s, loud);
  };
  F.ent = (id) => g.desk.root.ents.find((e) => e.id === id);

  /* ------------------------------------------------------------------------ a hand */

  const ev = (x, y) => ({
    pointerId: 1,
    clientX: x,
    clientY: y,
    pointerType: 'mouse',
    button: 0,
    buttons: 1,
    target: g.canvas,
    preventDefault() {},
  });
  F.hand = {
    at: [0, 0],
    down: false,
    move(x, y) {
      this.at = [x, y];
      g.hands.drag(ev(x, y));
      g.ui.hand(x, y);
    },
    press() {
      this.down = true;
      g.hands.down(ev(...this.at));
    },
    release() {
      this.down = false;
      g.hands.up(ev(...this.at));
    },
  };
  F.screen = (x, z, y = 0.4) => {
    const s = g.toScreen(x, y, z);
    return [s.x, s.y];
  };
})();
