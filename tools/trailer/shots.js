/* The cut. All times are in seconds of film.

   The score goes at two beats a second, six beats to a bar, sixteen bars round. Its clock runs LEAD seconds ahead of
   the film's, so that the first shape closes on the first beat of the first bar, and the last bar before the dark
   is the one that wants to go home. It does go home, but only when the name appears. */
(() => {
  const F = window.__film,
    { g, S, R, mix, smooth, clamp } = F,
    E = Math.exp,
    LN = Math.log;
  const C = (F.C = (t) => (t < 77.9 ? t + 24 : t + 12)),
    out = (u, n = 2.2) => 1 - (1 - clamp(u)) ** n,
    inn = (u, n = 2) => clamp(u) ** n,
    ease = (u) => smooth(0, 1, u);
  /** a page that has been running for a good while */
  const page = (world, slot) => async (at) => {
    await F.open(world, slot);
    await F.until(C(at), 40);
    F.there(world);
  };

  F.shots = [
    /* ------------------------------------------------------------ I. Between them, nothing */
    {
      id: 'rise',
      at: 0,
      len: 3,
      book: 0,
      prep: async (at) => {
        await F.first();
        /* it is there, but under the ground, and nobody has called for it yet */
        g.lay(g.world, 0, R.LEVELS[0], false);
        g.world.slots[0].goal = 0;
        g.take(0, false);
        F.still();
        await F.until(C(at), 2);
      },
      acts: [
        [
          0.15,
          () => {
            g.world.slots[0].goal = 1;
            g.sound.scene('rise');
          },
        ],
      ],
      frame: (t) => {
        S.fade = 1 - smooth(0.05, 0.8, t);
        F.go(
          { on: [0, 7.4, 3.8], dist: 35, pitch: 0.33, yaw: 0.52, aperture: 0.85, y: 0.6 },
          { on: [0, 7.4, 4.5], dist: 31, pitch: 0.4, yaw: 0.42 },
          t / 3,
        );
      },
    },
    {
      id: 'ore',
      at: 3,
      len: 1.5,
      book: 0,
      prep: async (at) => {
        await F.first();
        await F.until(C(at), 2);
      },
      frame: (t) =>
        F.go(
          { on: [0, 3.1, 4.5], dist: 9.8, pitch: 0.21, yaw: 0.54, aperture: 1.2 },
          { dist: 8.9, pitch: 0.23, yaw: 0.45 },
          t / 1.5,
        ),
    },
    {
      id: 'quota',
      at: 4.5,
      len: 1.5,
      book: 0,
      prep: async (at) => {
        await F.first();
        await F.until(C(at), 2);
      },
      frame: (t) =>
        F.go({ on: [0, 12, 4.5], dist: 9.4, pitch: 0.3, yaw: -0.62, aperture: 1.2, y: 0.9 }, { dist: 8.9, yaw: -0.54 }, t / 1.5),
    },
    {
      id: 'nothing',
      at: 6,
      len: 3,
      book: 0,
      prep: async (at) => {
        await F.first();
        await F.until(C(at), 2);
      },
      frame: (t) =>
        F.go({ on: [0, 7.5, 4.3], dist: 27, pitch: 0.25, yaw: 0.07, aperture: 0.8, y: 0.6 }, { dist: 24.5, yaw: 0.02 }, t / 3),
    },

    /* ------------------------------------------------------------ and then something */
    {
      id: 'drill',
      at: 9,
      len: 1.5,
      book: 0,
      prep: async (at) => {
        await F.first();
        await F.until(C(at), 2);
      },
      acts: [[0, () => F.do(R.LEVELS[0].solution[0])]],
      frame: (t) =>
        F.go(
          { on: [0, 3, 4.5], dist: 11.5, pitch: 0.27, yaw: 0.5, aperture: 1, y: 1.2 },
          { dist: 10.4, yaw: 0.42 },
          out(t / 1.5),
        ),
    },
    {
      id: 'furnace',
      at: 10.5,
      len: 1.5,
      book: 0,
      prep: async (at) => {
        await F.first();
        F.do(R.LEVELS[0].solution[0], false);
        await F.until(C(at), 2);
      },
      acts: [[0, () => F.do(R.LEVELS[0].solution[1])]],
      frame: (t) =>
        F.go(
          { on: [0, 7.3, 4.5], dist: 12, pitch: 0.24, yaw: -0.45, aperture: 1, y: 1.1 },
          { dist: 11, yaw: -0.36 },
          out(t / 1.5),
        ),
    },
    {
      id: 'line',
      at: 12,
      len: 3,
      book: 0,
      hud: true,
      prep: async (at) => {
        await F.first();
        const L = R.LEVELS[0].solution;
        F.do(L[0], false);
        F.do(L[1], false);
        g.cine = false;
        g.S.flags['said.between'] = 1;
        g.dress();
        g.frame(0.01);
        await F.until(C(at), 3);
        F.hand.move(...F.screen(4.6, 6.4));
      },
      frame: (t) => {
        const H = F.hand,
          a = F.screen(3, 4.5, 0.7),
          b = F.screen(7.5, 4.5, 0.7),
          c = F.screen(12, 4.5, 0.5),
          s = F.screen(4.6, 6.4),
          go = (p, q, u, h = 0) => {
            const k = smooth(0, 1, u);
            H.move(mix(p[0], q[0], k), mix(p[1], q[1], k) - Math.sin(k * Math.PI) * h);
          };
        if (t < 0.3) go(s, a, t / 0.3);
        else if (t < 1) {
          if (!H.down) {
            H.move(...a);
            H.press();
          }
          go(a, b, (t - 0.3) / 0.62, 14);
        } else if (t < 1.45) {
          if (H.down) H.release();
          go(b, b, 1);
        } else if (t < 2.5) {
          if (!H.down && !H.twice) {
            H.twice = true;
            H.move(...b);
            H.press();
          }
          go(b, c, (t - 1.45) / 0.95, 14);
        } else {
          if (H.down) H.release();
          go(c, [c[0] + 60, c[1] + 70], (t - 2.55) / 0.45);
        }
      },
    },
    {
      id: 'rolling',
      at: 15,
      len: 1.5,
      book: 0,
      prep: async (at) => {
        await F.first();
        await F.until(C(at) - 2.6, 1);
        F.build('between');
        await F.until(C(at));
      },
      frame: (t) =>
        F.go(
          { on: [0, 4.6, 4.7], dist: 8, pitch: 0.24, yaw: 0.34, aperture: 1.3, y: 0.75 },
          { on: [0, 6.2, 4.6], yaw: 0.2, dist: 7.4 },
          t / 1.5,
        ),
    },
    {
      id: 'strike',
      at: 16.5,
      len: 4.5,
      book: 0,
      prep: async (at) => {
        await F.first();
        await F.until(C(18) - 8, 1);
        F.build('between');
        await F.until(C(at));
      },
      frame: (t) => {
        const u = smooth(0, 1.7, t);
        F.go(
          { on: [0, 9.2, 4.6], dist: 8.4, pitch: 0.24, yaw: 0.62, aperture: 1.3, y: 0.7 },
          { on: [0, 11.8, 4.5], dist: 7.4 - 0.22 * t, pitch: 0.3, yaw: 0.86 - 0.02 * t, y: 0.95 },
          u,
        );
      },
    },
    {
      id: 'dial',
      at: 21,
      len: 3,
      book: 0,
      prep: async (at) => {
        await F.first();
        await F.until(C(24) - 18, 1);
        F.build('between');
        await F.until(C(at));
      },
      frame: (t) =>
        F.go(
          { on: [0, 12, 4.55], dist: 9, pitch: 1.16, yaw: 0.3, aperture: 0.7, y: 0.3 },
          { dist: 8.3, pitch: 1.28, yaw: 0.12 },
          ease(t / 3),
        ),
    },
    {
      id: 'wave',
      at: 24,
      len: 4.5,
      book: 0,
      prep: async (at) => {
        await F.first();
        await F.until(C(24) - 18, 1);
        F.build('between');
        await F.until(C(at));
      },
      acts: [
        [
          0,
          () => {
            g.world.wake(0, false, 17);
            g.sound.scene('won');
          },
        ],
      ],
      frame: (t) =>
        F.go(
          { on: [0, 7.5, 4.5], dist: 24, pitch: 0.34, yaw: 0.28, aperture: 0.8, y: 0.6 },
          { x: 0, dist: 84, pitch: 0.27, yaw: 0.5, aperture: 0.5, y: 3 },
          out(t / 4.7, 1.7),
        ),
    },

    /* ------------------------------------------------------------ II. The machine sings */
    {
      id: 'three-two',
      at: 28.5,
      len: 3,
      book: 6,
      prep: page('meadow', 1),
      frame: (t) =>
        F.go(
          { on: [1, 6.6, 5.6], dist: 15.5, pitch: 0.3, yaw: 0.72, aperture: 1.05, y: 1 },
          { on: [1, 10.6, 5], dist: 14.6, yaw: 0.5 },
          ease((t / 3) * 0.9 + 0.05),
        ),
    },
    {
      id: 'fork',
      at: 31.5,
      len: 3,
      book: 6,
      prep: page('meadow', 3),
      frame: (t) =>
        F.go(
          { on: [3, 15.7, 6.5], dist: 20.5, pitch: 1.05, yaw: 1.42, aperture: 0.6, y: 0.4 },
          { dist: 18.6, pitch: 1.2, yaw: 1.6 },
          t / 3,
        ),
    },
    {
      id: 'ninety',
      at: 34.5,
      len: 1.5,
      book: 6,
      prep: page('meadow', 2),
      frame: (t) =>
        F.go(
          { on: [2, 9, 3.9], dist: 10.4, pitch: 0.32, yaw: 0.52, aperture: 1.1, y: 1 },
          { on: [2, 10.2, 3.75], yaw: 0.68, dist: 9.9 },
          t / 1.5,
        ),
    },
    {
      id: 'one-line',
      at: 36,
      len: 1.5,
      book: 6,
      prep: page('meadow', 4),
      frame: (t) =>
        F.go(
          { on: [4, 10.6, 7.6], dist: 11.5, pitch: 0.36, yaw: 1.0, aperture: 1.1, y: 0.7 },
          { on: [4, 12.4, 6.5], yaw: 0.86, dist: 11 },
          t / 1.5,
        ),
    },

    /* ------------------------------------------------------------ III. Step back */
    {
      id: 'back',
      at: 37.5,
      len: 16.5,
      book: 12,
      blur: [7, 14.5],
      prep: async (at) => {
        await F.open('meadow', 5);
        S.get('meadow').lifeAll = 1;
        S.get('highlands').lifeAll = 1;
        S.mayLeave = () => true;
        S.onCross = (a, b) => {
          g.worldId = b;
          g.ui.world(b);
          S.main.apply();
          g.sound.scene('cross', 1);
        };
        await F.until(C(at), 40);
      },
      frame(t) {
        const X = 10.5,
          D0 = 13,
          far = LN(166 / D0),
          p = F.on(5, 14.3, 5.6, 'meadow'),
          H = S.get('highlands'),
          D = H.def.dome,
          y = H.glass.position.y,
          D1 = 166 * H.outward().getMaxScaleOnAxis();
        if (S.main.id === 'meadow') {
          /* it leaves the page no faster than the page gets small */ const u = t / X,
            l = 0.07 * u + 0.93 * inn(u, 4.4),
            d = D0 * E(far * l),
            k = smooth(0, 1, (d - 14) / 118);
          if (g.desk && u > 0.72) {
            g.drop();
            g.cine = true;
          }
          F.cam({
            x: mix(p.x, 0, k),
            z: mix(p.z, 0, k),
            y: mix(1, 0, k),
            dist: d,
            pitch: mix(0.34, 0.8, smooth(0.08, 0.72, l)),
            yaw: mix(0.86 - 0.012 * t, 0, smooth(0.1, 1, l)),
            aperture: mix(1, 0.25, smooth(0.1, 0.6, l)),
          });
        } else {
          const v = clamp((t - X) / 6),
            k = smooth(0.12, 0.9, v),
            d = D1 * E(LN(84 / D1) * out(v, 2.25));
          F.cam({
            x: mix(D.x, 0, k),
            y: mix(y, 5, k),
            z: mix(D.z, 4, k),
            dist: d,
            pitch: mix(0.8, 0.2, smooth(0.1, 0.96, v)),
            yaw: mix(0, -0.45, smooth(0.2, 1, v)),
            aperture: mix(0.25, 0.5, v),
          });
        }
      },
    },

    /* ------------------------------------------------------------ IV. All of it, leaning on all of the rest of it */
    {
      id: 'organ',
      at: 54,
      len: 3,
      book: 12,
      prep: async (at) => {
        await F.open('highlands', 5);
        g.desk.clear();
        await F.until(C(at), 6);
        F.steps = R.LEVELS.find((l) => l.id === 'organ').solution;
        F.stepped = 0;
      },
      frame: (t) => {
        const L = F.steps,
          n = Math.min(L.length, Math.floor(t * 12 + 1e-6) + 1);
        while (F.stepped < n) F.do(L[F.stepped++]);
        F.go(
          { on: [5, 12.5, 11], dist: 36, pitch: 0.44, yaw: -0.5, aperture: 0.6, y: 0.5 },
          { on: [5, 15, 10.1], dist: 33.2, yaw: -0.26 },
          t / 3,
        );
      },
    },
    {
      id: 'box',
      at: 57,
      len: 4.5,
      book: 12,
      prep: async (at) => {
        await page('highlands', 2)(at);
        F.box = g.desk.root.ents.filter((e) => e.type === 'box')[1];
      },
      frame: (t) => {
        const v = g.view,
          M = v.frameOf([F.box.id]),
          k = 0.215,
          q = v.toWorld(0, 0, 0).set(10.6, 0.8, 6.5).applyMatrix4(M),
          a = F.on(2, 9, 7.2),
          u = smooth(0.35, 2.9, t),
          s = smooth(0.2, 1, u);
        if (u > 0.62 && !g.desk.path.length) {
          g.desk.path = [F.box.id];
        }
        F.cam({
          x: mix(a.x, q.x, s),
          y: mix(1, q.y, s),
          z: mix(a.z, q.z, s),
          dist: E(mix(LN(25), LN(15.5 * k), u) - 0.035 * t),
          pitch: mix(0.5, 0.4, smooth(0.5, 1, u)),
          yaw: mix(-0.62, -0.95, u) + 0.05 * t,
          aperture: mix(0.8, 1.1, u),
        });
      },
    },
    {
      id: 'pour',
      at: 61.5,
      len: 1.5,
      book: 18,
      prep: page('sea', 0),
      frame: (t) =>
        F.go({ on: [0, 8, 6], dist: 10.4, pitch: 0.3, yaw: -0.74, aperture: 1.1, y: 1.1 }, { dist: 9.6, yaw: -0.6 }, t / 1.5),
    },
    {
      id: 'sea',
      at: 63,
      len: 3,
      book: 18,
      prep: async (at) => {
        await F.open('sea', -1);
        S.get('sea').lifeAll = 1;
        await F.until(C(at), 40);
      },
      frame: (t) =>
        F.go({ x: 2, y: 6, z: 4, dist: 92, pitch: 0.15, yaw: -0.46, aperture: 0.6 }, { dist: 84, yaw: -0.36, y: 5 }, t / 3),
    },
    {
      id: 'fifths',
      at: 66,
      len: 1.5,
      book: 18,
      prep: page('sea', 3),
      frame: (t) =>
        F.go(
          { on: [3, 8.4, 6.7], dist: 18.5, pitch: 0.56, yaw: 0.42, aperture: 0.8, y: 0.5 },
          { on: [3, 9.4, 6.4], yaw: 0.58, dist: 17 },
          t / 1.5,
        ),
    },
    {
      id: 'loom',
      at: 67.5,
      len: 1,
      book: 22,
      prep: page('snow', 3),
      frame: (t) =>
        F.go({ on: [3, 14, 4.1], dist: 11.6, pitch: 0.27, yaw: -0.66, aperture: 1.05, y: 1.3 }, { dist: 10.8, yaw: -0.52 }, t),
    },
    {
      id: 'snow',
      at: 68.5,
      len: 1.5,
      book: 22,
      prep: async (at) => {
        await F.open('snow', -1);
        S.get('snow').lifeAll = 1;
        await F.until(C(at), 40);
      },
      frame: (t) =>
        F.go({ x: 0, y: 5, z: 4, dist: 90, pitch: 0.2, yaw: -0.48, aperture: 0.6 }, { dist: 82, yaw: -0.41 }, t / 1.5),
    },
    /* the same bell, four times, on four beats: these are the ones that strike just then */
    ...[
      ['meadow', 4, 17, 6.5, 6],
      ['highlands', 5, 26, 10.5, 12],
      ['sea', 1, 15, 4, 18],
      ['snow', 0, 6.5, 11, 22],
    ].map(([w, s, x, z, book], i) => ({
      id: 'bell-' + w,
      at: 70 + i * 0.5,
      len: 0.5,
      book,
      prep: page(w, s),
      frame: (t) =>
        F.go(
          { on: [s, x, z], dist: 7.2 - i * 0.35, pitch: 0.3, yaw: 0.8 - i * 0.03, aperture: 1.2, y: 0.95 },
          { dist: 6.95 - i * 0.35, yaw: 0.77 - i * 0.03 },
          t / 0.5,
        ),
    })),

    /* ------------------------------------------------------------ V. One law */
    {
      id: 'law',
      at: 72,
      len: 6,
      book: 23,
      prep: page('void', 0),
      frame: (t) => {
        S.fade = 1 - smooth(1.1, 2.3, t) * (1 - smooth(5.35, 5.95, t));
        F.go(
          { on: [0, 7.6, 14.1], dist: 7.2, pitch: 0.5, yaw: 0.2, aperture: 1.1, y: 0.1 },
          { on: [0, 11.9, 14.1], dist: 6.6, yaw: 0.08 },
          smooth(0.5, 6.4, t),
        );
      },
    },
    {
      id: 'fall',
      at: 78,
      len: 6,
      book: 23,
      blur: [0, 6],
      prep: async (at) => {
        await page('void', 0)(at - 1.2);
        g.director.startFall();
        const f = g.director.fall;
        f.goal = 0.9;
        f.rate = 0.35;
        S.cut({ ...F.on(0, 12, 6.5), y: 0.4, dist: 34, pitch: 0.95, yaw: 0.25, roll: 0, fov: 26, aperture: 0.45 });
        await F.wait(1.2);
      },
      frame: (t) => {
        const f = g.director.fall;
        f.goal = 0.9 + 1.1 * smooth(1.5, 5, t);
        g.director.hue = 0;
        S.fade = 1 - smooth(0, 0.25, t);
        S.white = smooth(5.1, 5.95, t);
        S.at.fov = S.to.fov = 26;
      },
    },

    /* ------------------------------------------------------------ and home */
    {
      id: 'title',
      at: 84,
      len: 7.5,
      book: 23,
      prep: async (at) => {
        await F.open('meadow', -1);
        S.get('meadow').lifeAll = 1;
        await F.until(C(at), 40);
      },
      acts: [
        [
          0.35,
          () => {
            document.documentElement.classList.add('film-title');
            R.sheets.word(g, true);
          },
        ],
      ],
      frame: (t) => {
        S.white = 1 - smooth(0, 1.5, t);
        S.fade = smooth(6.6, 7.4, t);
        /* the dark behind the word comes up with the picture, and not before it */ document.documentElement.style.setProperty(
          '--patch',
          smooth(0.7, 1.35, t).toFixed(3),
        );
        F.go({ x: 0, y: 8, z: 16, dist: 72, pitch: 0.17, yaw: 0.5, aperture: 0.75 }, { dist: 68, yaw: 0.585 }, t / 7.5);
      },
    },
    {
      id: 'fox',
      at: 91.5,
      len: 4.5,
      book: 6,
      prep: async (at) => {
        await F.open('meadow', -1);
        S.get('meadow').lifeAll = 1;
        await F.until(C(at), 30);
        /* it only walks when it is being looked at */ const f = g.world.fox,
          q = F.on(0, 6.5, 11.6);
        f.x = q.x - 2.9;
        f.z = q.z + 0.1;
        f.a = Math.PI / 2;
        f.sit = 0;
        f.wait = 0;
        f.sp = 1.9;
        f.i = 0;
        f.pts = [
          [q.x - 9, q.z],
          [q.x + 0.4, q.z],
          [q.x + 30, q.z],
        ];
        F.fox = [q.x, q.z];
      },
      frame: (t) => {
        const f = g.world.fox,
          [x, z] = F.fox,
          k = smooth(1.1, 4.3, t);
        if (f.x > x - 0.1) {
          f.notice();
          f.lean = t > 2.75 ? 0.3 : 0;
          let d = 0.3 - f.a;
          f.a += Math.atan2(Math.sin(d), Math.cos(d)) * 0.12;
        }
        S.fade = Math.max(1 - smooth(0, 0.35, t), smooth(4.1, 4.4, t));
        F.cam({
          x: x - 0.1 - 0.02 * k,
          z,
          y: mix(0.62, 0.74, k),
          dist: mix(6.7, 4.5, k),
          pitch: mix(0.27, 0.19, k),
          yaw: 0.1,
          aperture: 1.2,
        });
      },
    },
  ];

  /* ------------------------------------------------------------------------ what is said, and when: [film time, file, words] */
  F.said = [
    [1.0, 'open.1', 'Page one.'],
    [3.25, 'open.2', ['There is ore.', 1.1], ['There is a quota.', 2.45], ['Between them, there is nothing.', 4.3]],
    [7.75, 'open.3', 'Please fix that.'],
    [18.75, 'between.oh.1', 'Oh.'],
    [20.1, 'between.oh.2', 'The manual does not mention that it makes a sound.'],
    [28.65, 'three-two.done.1', 'Listen to the two of them. Three against two.'],
    [32.0, 'three-two.done.2', ['That is not noise.', 1.4], ['It has a name, but it isn’t in here.', 4.0]],
    [37.9, 'meadow.back.1', ['There’s one more page in this chapter.', 2.6], ['It has no words on it.', 4.4]],
    [42.95, 'meadow.back.2', 'It says: step back.'],
    [48.45, 'meadow.out.1', 'Ah.'],
    [49.85, 'meadow.out.2', ['It was small.', 1.45], ['It was small the whole time.', 3.7]],
    [57.35, 'smaller-outside.done.1', 'Boxes are larger on the inside.'],
    [59.75, 'smaller-outside.done.2', ['The manual has measured that too,', 2.05], ['and would rather not discuss it.', 4.1]],
    [66.2, 'organ.done.1', ['Listen to that.', 1.35], ['All of it, leaning on all of the rest of it.', 4.4]],
    [73.0, 'self.card.3', 'There is one law.'],
    [75.05, 'self.card.4', 'No box may contain itself.'],
    [79.3, 'self.close.5', '…You could go on like that forever.'],
    [92.0, 'bark.fox.1', ['There is a fox.', 1.7], ['The fox isn’t in the manual.', 3.8]],
  ];
  /* one of them is interrupted */
  F.lengths = { ...R.voices, 'self.card.3': 1.3 };
  /* and what is only written */
  F.cards = [
    [25.2, 28.1, 'Every machine is an instrument'],
    [54.15, 56.8, 'Every world is inside another'],
    [63.95, 65.95, 'Five worlds, one piece of music'],
  ];

  F.write = (T) => {
    /* the picture darkens a little behind words, and does not flicker between two of them */
    let now = null,
      dark = 0;
    const under = (a, b, k = 1) => {
      dark = Math.max(dark, k * smooth(a - 0.45, a + 0.2, T) * (1 - smooth(b - 0.2, b + 0.8, T)));
    };
    for (const [at, id, ...w] of F.said) {
      const d = F.lengths[id] || 2;
      let from = at;
      for (const q of w) {
        const text = typeof q === 'string' ? q : q[0],
          to = typeof q === 'string' ? at + d + 0.25 : at + q[1];
        under(from, to);
        if (T >= from && T < to) now = [text, Math.min(smooth(from, from + 0.18, T), 1 - smooth(to - 0.2, to, T))];
        from = to;
      }
    }
    let k = null;
    for (const [a, b, s] of F.cards) {
      under(a, b, 0.7);
      if (T >= a && T < b) k = [s, Math.min(smooth(a, a + 0.45, T), 1 - smooth(b - 0.4, b, T))];
    }
    F.put('shade', 'shade', '', dark);
    F.put('sub', 'sub', now ? now[0] : '', now ? now[1] : 0);
    F.put('card', 'says', k ? k[0] : '', k ? k[1] : 0);
    F.put(
      'end',
      'end',
      'A manual, in five movements',
      T > 84 && T < 91.5 ? smooth(86.6, 87.8, T) * (1 - smooth(90.6, 91.3, T)) : 0,
    );
    F.put(
      'where',
      'where',
      'Play it in your browser',
      T > 84 && T < 91.5 ? smooth(87.9, 88.9, T) * (1 - smooth(90.6, 91.3, T)) : 0,
    );
  };

  /* ------------------------------------------------------------------------ running a shot */
  F.start = async (id) => {
    const s = (F.now = F.shots.find((q) => q.id === id));
    await s.prep(s.at);
    F.still();
    if (s.hud) {
      g.cine = false;
      g.dress();
    }
    F.hud(!!s.hud);
    if (s.hud) F.settle();
    F.n = 0;
    F.done = 0;
    return Math.round(s.len * F.HZ);
  };
  /** one frame of film, of which there may be several exposures */
  F.expose = async (n, of = 1, k = 0, draw = true) => {
    const s = F.now,
      t = n / F.HZ + k / (F.HZ * of);
    if (n || k) await F.tick(1 / (F.HZ * of));
    (s.acts || []).forEach((a, i) => {
      if (i >= F.done && t >= a[0] - 1e-6) {
        F.done = i + 1;
        a[1]();
      }
    });
    s.frame(t);
    S.shake *= 1;
    F.write(s.at + t);
    F.clockwork(s.at + t);
    if (draw) g.render();
  };
})();
