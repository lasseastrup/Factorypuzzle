/* The score of the trailer. The same orchestra that follows the player about, following a list instead.
   Each line is one player, or section: at such a second of film, this loud. */
(() => {
  const F = window.__film,
    { R, smooth } = F,
    HZ = 30;
  const PARTS = {
    warm: [
      [3, 0],
      [6, 0.2],
      [9, 0.26],
      [17.8, 0.28],
      [18.2, 0.1],
      [23.4, 0.22],
      [24, 0.75],
      [37, 0.65],
      [43, 0.5],
      [47.6, 0.8],
      [48.4, 0.6],
      [54, 0.7],
      [71.97, 0.75],
      [72, 0],
      [78, 0.3],
      [83.9, 0.8],
      [84, 0.85],
      [90, 0.5],
      [91.6, 0],
    ],
    strings: [
      [23.2, 0],
      [24, 0.55],
      [25, 0.8],
      [36, 0.8],
      [38.5, 0.25],
      [43.5, 0.25],
      [47.8, 1],
      [48.3, 0.35],
      [53.8, 0.55],
      [54, 0.75],
      [66, 0.8],
      [71.97, 1],
      [72, 0],
      [78, 0.35],
      [83.9, 1],
      [84.2, 0.9],
      [89.5, 0.6],
      [91.5, 0],
    ],
    bass: [
      [23.9, 0],
      [24, 0.85],
      [37.4, 0.8],
      [38, 0.45],
      [43, 0.35],
      [47.9, 0.6],
      [48, 0.9],
      [54, 0.95],
      [71.97, 1],
      [72, 0],
      [77.9, 0],
      [78, 0.6],
      [83.9, 0.95],
      [84, 0.9],
      [90, 0.5],
      [91, 0],
    ],
    harp: [
      [12, 0],
      [15, 0.1],
      [17.8, 0.14],
      [18, 0],
      [20, 0.08],
      [23.8, 0.24],
      [24, 0.55],
      [36, 0.6],
      [38, 0.35],
      [43, 0.35],
      [47.8, 0.8],
      [48.1, 0.2],
      [53.8, 0.35],
      [54, 0.6],
      [68, 0.75],
      [71.97, 1],
      [72, 0],
      [78, 0.4],
      [83.9, 1],
      [84.2, 0.45],
      [90, 0.4],
      [91.4, 0],
    ],
    lead: [
      [24.4, 0],
      [24.5, 0.85],
      [37.3, 0.9],
      [38.5, 0.25],
      [47, 0.3],
      [48, 0],
      [53.9, 0],
      [54, 0.7],
      [66, 0.75],
      [71.97, 0.8],
      [72, 0],
      [84.4, 0],
      [84.6, 0.75],
      [89, 0.6],
      [91, 0],
    ],
    perc: [
      [24.4, 0],
      [24.5, 0.6],
      [27, 0.75],
      [37.3, 0.8],
      [37.6, 0.2],
      [43, 0.12],
      [47.6, 0.6],
      [48, 0],
      [53.9, 0],
      [54, 0.95],
      [71.97, 1],
      [72, 0],
      [78, 0.45],
      [83.9, 1],
      [84, 0.5],
      [88, 0.4],
      [90, 0],
    ],
    choir: [
      [47.9, 0],
      [49, 0.45],
      [54, 0.3],
      [63, 0.35],
      [69, 0.55],
      [71.97, 0.85],
      [72, 0],
      [78, 0.45],
      [83.9, 0.95],
      [84.5, 0.4],
      [89, 0.35],
      [91.4, 0],
    ],
    aah: [
      [66, 0],
      [71.97, 0.75],
      [72, 0],
      [78, 0.2],
      [83.9, 0.9],
      [84.4, 0.1],
      [88, 0],
    ],
    reed: [
      [47.8, 0],
      [49, 0.4],
      [61, 0.45],
      [63, 0],
    ],
    glass: [
      [61, 0],
      [62, 0.4],
      [67, 0.4],
      [69, 0.2],
      [72, 0],
    ],
    tick: [
      [37.4, 0],
      [38, 0.55],
      [46, 0.45],
      [47.9, 0],
    ],
    s0: [
      [23.9, 0],
      [24, 0.35],
      [37.4, 0.4],
      [38, 0],
      [53.9, 0],
      [54, 0.4],
      [69, 0.55],
      [71.97, 0.65],
      [72, 0],
      [78, 0.4],
      [83.9, 0.7],
      [84, 0.4],
      [89, 0.35],
      [91, 0],
    ],
    s1: [
      [53.9, 0],
      [54, 0.45],
      [71.97, 0.6],
      [72, 0],
      [78, 0.35],
      [83.9, 0.65],
      [84, 0.35],
      [89, 0.3],
      [91, 0],
    ],
    s2: [
      [61.4, 0],
      [61.5, 0.5],
      [71.97, 0.65],
      [72, 0],
      [79.5, 0],
      [80, 0.4],
      [83.9, 0.7],
      [84, 0.35],
      [89, 0.3],
      [91, 0],
    ],
    s3: [
      [67.4, 0],
      [67.5, 0.6],
      [71.97, 0.75],
      [72, 0],
      [81, 0],
      [81.4, 0.5],
      [83.9, 0.8],
      [84, 0.4],
      [89, 0.35],
      [91.2, 0],
    ],
  };
  const level = (keys, t) => {
    if (t < keys[0][0]) return keys[0][1];
    for (let i = 0; i < keys.length - 1; i++)
      if (t < keys[i + 1][0])
        return keys[i][1] + ((keys[i + 1][1] - keys[i][1]) * (t - keys[i][0])) / (keys[i + 1][0] - keys[i][0]);
    return keys.at(-1)[1];
  };
  const where = (t) =>
    t < 48 ? 'meadow' : t < 61.5 ? 'highlands' : t < 67.5 ? 'sea' : t < 72 ? 'snow' : t < 84 ? 'void' : 'meadow';
  const mood = (t, world = where(t)) => ({
    world,
    dist: 50,
    health: 0,
    closing: 0,
    glory: 0,
    title: 0,
    night: 0,
    speed: 1,
    clock: F.C(t),
    level: 'film',
    paused: false,
    life: 0,
    ticks: false,
  });
  /** things that are struck once: [film second, who, note, how hard, how] */
  const ONCE = [
    /* a swell is loudest 3.2 seconds in */ [21.5, 'swell', 0, 0.55, { rate: 1.28 }],
    [24, 'boom', 38, 0.7],
    [24, 'shine', 0, 0.5],
    [28.5, 'boom', 38, 0.3],
    [31.5, 'boom', 38, 0.3],
    [34.5, 'boom', 38, 0.35],
    [36, 'boom', 38, 0.35],
    [43.6, 'whoosh', 0, 0.4, { rate: 0.32, as: 'ui' }],
    [44, 'swell', 0, 1, { rate: 0.8 }],
    [46.8, 'whoosh', 0, 0.6, { rate: 0.6, as: 'ui' }],
    [48, 'boom', 33, 0.9],
    [54, 'boom', 38, 0.9],
    [54, 'shine', 0, 0.7],
    [57.4, 'whoosh', 0, 0.7, { rate: 0.55, as: 'ui' }],
    [59.7, 'boom', 38, 0.45],
    [61.5, 'boom', 38, 0.6],
    [61.5, 'shine', 0, 0.4],
    [63, 'boom', 38, 0.55],
    [66, 'boom', 38, 0.6],
    [67.5, 'boom', 38, 0.6],
    [67.5, 'shine', 0, 0.5],
    [69, 'boom', 38, 0.7],
    [69.01, 'swell', 0, 1, { rate: 1.07 }],
    ...[70, 70.5, 71, 71.5].map((t) => [t, 'boom', 38, 0.6]),
    ...Array.from({ length: 24 }, (_, i) => [69 + i * 0.125, 'low', 38, 0.16 + 0.5 * (i / 23) ** 2, { pan: Math.sin(i) * 0.3 }]),
    [72, 'boom', 33, 1],
    [77.02, 'light', 81, 0.4, { as: 'mbell' }],
    [78, 'boom', 38, 0.8],
    ...Array.from({ length: 48 }, (_, i) => [
      78 + i * 0.125,
      'low',
      i % 6 ? 38 : 33,
      0.14 + 0.62 * (i / 47) ** 2,
      { pan: Math.sin(i * 1.3) * 0.35 },
    ]),
    [79, 'swell', 0, 1, { rate: 0.64 }],
    [82.6, 'whoosh', 0, 0.7, { rate: 0.5, as: 'ui' }],
  ].sort((a, b) => a[0] - b[0]);

  /** a new reel, on which only some of the orchestra is recorded */
  const reel = (n, keep, set) => {
    const T = (window.__reel = R.tape(n + 3, 48000)),
      o = T.o,
      was = o.targets;
    o.targets = function (dt, m) {
      for (const k of ['mus', 'mach', 'ui', 'amb']) if (!keep.includes(k)) this.lv[k] = 0;
      if (set) set(this);
      was.call(this, dt, m);
      if (set) set(this);
      else for (const k in this.P) this.P[k] = 0;
    };
    return o;
  };

  window.__score = {
    /** wind, water, and the occasional bird */
    air(n) {
      const o = reel(n, ['amb']);
      for (let i = 0; i < n * HZ; i++) {
        const t = i / HZ;
        if (t > 9 && t < 90) o.birdAt = 9;
        o.frame(1 / HZ, { ...mood(t), life: t < 24 ? 0 : 0.8 });
      }
    },
    music(n) {
      let t = 0;
      const o = reel(n, ['mus', 'mach', 'ui'], (o) => {
        for (const k in o.P) o.P[k] = PARTS[k] ? level(PARTS[k], t) : 0;
      });
      o.birdAt = 1e9;
      o.need(
        'aah choir reed harp vibes piano strings flute frame celesta pizz bell boom cello glass shaker brush light glassting shine swell whoosh'.split(
          ' ',
        ),
      );
      let next = 0,
        struck = false,
        rang = false;
      for (let i = 0; i < n * HZ; i++) {
        t = i / HZ;
        o.tutti = t >= 54 && t < 72 ? 1e-3 : 0;
        while (next < ONCE.length && ONCE[next][0] < t + 1 / HZ) {
          const [at, who, m, v, how] = ONCE[next++];
          o.hit(who, m, o.now() + (at - t), v, how || {});
        }
        if (t >= 48 && !struck) {
          struck = true;
          o.home = 1;
          o.scene('ah', 1);
        }
        if (t >= 84 && !rang) {
          rang = true;
          o.scene('fin.you');
          o.fin = -1;
        }
        o.rush = t > 69 && t < 72 ? 0.8 : t > 78 && t < 84 ? smooth(78, 81, t) : 0;
        o.frame(1 / HZ, mood(t));
        if (Math.abs(t - 72) < 0.5 / HZ)
          for (const h in o.held) {
            o.held[h].forEach((l, j) => {
              if (l) {
                o.letGo(l, o.now(), 0.05);
                o.held[h][j] = null;
              }
            });
          }
      }
    },
    async voice(n) {
      const o = reel(n, []);
      o.birdAt = 1e9;
      await Promise.all(F.said.map((s) => o.load(s[1])));
      let next = 0,
        stop = 0;
      for (let i = 0; i < n * HZ; i++) {
        const t = i / HZ,
          w = t < 48 ? 'meadow' : t < 66 ? 'highlands' : t < 72 ? 'sea' : t < 91 ? 'void' : 'meadow';
        o.frame(1 / HZ, mood(t, w));
        while (next < F.said.length && F.said[next][0] <= t + 1e-6) {
          const id = F.said[next++][1];
          o.voice(id);
          if (F.lengths[id] < R.voices[id]) stop = t + F.lengths[id];
        }
        if (stop && t >= stop) {
          stop = 0;
          o.hush();
        }
      }
    },
  };
})();
