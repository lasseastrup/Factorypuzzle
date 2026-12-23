/* Start here. */

import './ui/fonts.css';
import './ui/style.css';
import { Engine, QUALITY } from './render/engine.ts';
import { Icons } from './render/icons.ts';
import { ORDER } from './render/worlds.ts';
import { Silence, type Sound } from './audio/sound.ts';
import { Game } from './game/game.ts';
import { Store, drawn, reopen } from './game/save.ts';
import * as sheets from './game/sheets.ts';
import { link, words } from './game/sheets.ts';
import { UI } from './ui/ui.ts';
import { ITEMS, MACHINES, type ItemId, type MachineType } from './sim/defs.ts';
import { LEVELS } from './data/levels.ts';
import { openLevel, par, replay, solved } from './model/level.ts';

declare global {
  interface Window {
    __ratio: any;
    __fail?: (s: string) => void;
  }
}
const Q = new URLSearchParams(location.search),
  wait = () => new Promise((r) => setTimeout(r, 0));
const loading = document.querySelector('.load')!,
  words0 = loading.querySelector('span');
const tell = async (s: string) => {
  if (words0) words0.textContent = s;
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
};

async function start() {
  const canvas = document.querySelector<HTMLCanvasElement>('#view')!,
    store = new Store(Q.has('fresh')),
    S = store.data.settings,
    manual = Q.has('step');
  await Promise.all(
    ["500 40px 'EB Garamond'", "italic 400 40px 'EB Garamond'", "500 40px 'Jost'"].map((f) =>
      document.fonts.load(f, 'Rr').catch(() => 0),
    ),
  );
  const pick = Q.get('q') || (S.quality !== 'auto' ? S.quality : store.data.flags.auto || drawn() || guess()),
    q = { ...(QUALITY[pick] || QUALITY.high) };
  if (Q.has('dpr')) q.dpr = +Q.get('dpr')!;
  const engine = new Engine(canvas, q, { preserve: Q.has('preserve') }),
    icons = new Icons(engine, 176);
  const ui = new UI(document.body, icons);
  ui.scale(S.scale);
  if (S.calm || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    S.calm = true;
    document.documentElement.classList.add('calm');
  }
  let sound: Sound = new Silence();
  const band = await import('./audio/orchestra.ts');
  if (!Q.has('mute')) {
    try {
      sound = band.make(S);
    } catch {
      /* no sound here, then */
    }
  }
  const g = new Game({ engine, ui, icons, store, sound, canvas });
  words(g);
  g.stage.resize(innerWidth, innerHeight);
  canvas.addEventListener('webglcontextrestored', () => {
    g.stage.restore();
    icons.bake();
  });
  let rs = 0;
  addEventListener('resize', () => {
    clearTimeout(rs);
    rs = window.setTimeout(() => g.resize(innerWidth, innerHeight), 60);
  });
  window.__ratio = {
    g,
    engine,
    ui,
    icons,
    store,
    sound,
    LEVELS,
    solved,
    par,
    replay,
    openLevel,
    step: (dt = 1 / 60, draw = true) => {
      g.tick(dt);
      if (draw) g.render();
    },
    ORDER,
  };
  /* play onto a tape instead of into the room: for films, and for listening to very closely */
  window.__ratio.voices = band.VOICE;
  window.__ratio.share = () => link(g);
  window.__ratio.sheets = sheets;
  window.__ratio.tape = (secs: number, sr = 44100) => {
    const off = new OfflineAudioContext(2, Math.ceil(secs * sr), sr),
      o = band.make(S, off);
    o.unlock();
    g.sound = o;
    return { o, develop: () => off.startRendering() };
  };
  await tell('Winding.');
  for (const i of Object.keys(ITEMS) as ItemId[]) {
    icons.item(i);
  }
  await wait();
  for (const m of Object.keys(MACHINES) as MachineType[]) icons.machine(m);
  for (const r of ['escape', 'bellows', 'lens']) icons.machine('bench', r);
  icons.gold();
  await tell('Laying out the pages.');
  const { visit } = await import('./game/visit.ts');
  if (!(await visit(g))) g.director.cover();
  g.tick(0);
  g.render();
  await wait();
  g.render();
  if (!manual) {
    if (S.quality === 'auto' && !store.data.flags.auto && !drawn() && !Q.has('q') && !g.extra) measure(g, store);
    run(g);
  }
  loading.classList.add('gone');
  setTimeout(() => loading.remove(), 1500);
  window.__ratio.ready = true;
}
/** a first guess, from what little a browser will say about itself */
function guess() {
  const px = innerWidth * innerHeight * Math.min(devicePixelRatio, 1.75) ** 2,
    small = matchMedia('(hover: none)').matches;
  if (small) return (navigator.hardwareConcurrency || 4) >= 6 ? 'medium' : 'low';
  return px > 9e6 ? 'medium' : 'high';
}
/** and then a look at how it actually went */
function measure(g: Game, store: Store) {
  const gl = g.engine.gl.getContext(),
    px = new Uint8Array(4),
    one = () => {
      const t = performance.now();
      g.render();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return performance.now() - t;
    };
  one();
  const t = Math.min(one(), one(), one()),
    name = g.engine.q.name;
  const tier = ['low', 'medium', 'high', 'ultra'],
    i = tier.indexOf(name);
  let to = name;
  if (t > 60) to = tier[Math.max(0, i - 2)];
  else if (t > 24) to = tier[Math.max(0, i - 1)];
  store.data.flags.auto = to;
  if (to !== name) reopen(store, to);
  else store.flush();
}
function run(g: Game) {
  let last = performance.now(),
    slow = 0,
    base = g.engine.q.scale,
    scale = base;
  const avg: number[] = [];
  /* a phone may take the graphics away from a page nobody is looking at. Everything waits until they come back, and if they do not, the book is opened again */
  let away = 0;
  const view = g.engine.gl.domElement;
  view.addEventListener('webglcontextlost', () => {
    g.store.flush();
    away = 1;
  });
  view.addEventListener('webglcontextrestored', () => {
    away = 0;
    last = performance.now();
  });
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (away) {
      if (now - last < 1000) away += (now - last) / 1000;
      last = now;
      if (away > 7) {
        away = -1e9;
        location.reload();
      }
      return;
    }
    const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000));
    last = now;
    g.tick(dt);
    g.render();
    /* if it cannot keep up, draw a little less sharply */
    avg.push(dt);
    if (avg.length > 90) {
      avg.sort((a, b) => a - b);
      const m = avg[45];
      avg.length = 0;
      if (m > 1 / 42 && scale > base * 0.56) {
        slow++;
        if (slow > 1) {
          scale = Math.max(base * 0.55, scale * 0.85);
          g.engine.q.scale = scale;
          g.engine.size(g.stage.cssW, g.stage.cssH);
          slow = 0;
        }
      } else {
        slow = 0;
        if (m < 1 / 57 && scale < base) {
          /* leave it: going back and forth is worse */
        }
      }
    }
  };
  requestAnimationFrame(frame);
  addEventListener('visibilitychange', () => {
    last = performance.now();
  });
  /* somebody's page, pasted into a book that is open already: open it again, at that page */
  addEventListener('hashchange', () => {
    if (/[#&]p=/.test(location.hash)) {
      g.store.flush();
      location.reload();
    }
  });
}
start().catch((e) => {
  console.error(e);
  const s = String(e?.message || e);
  if (window.__fail) window.__fail(s);
});
