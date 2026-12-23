/* Films the trailer. Everything in it is the game: its pages, its cameras, its orchestra and its narrator, stepped one
   frame at a time, so it comes out the same however slow the machine is.

     node tools/trailer.mjs stills            a contact sheet of the whole cut
     node tools/trailer.mjs frames [ids…]     every frame of every shot (hours, without a graphics card)
     node tools/trailer.mjs sound             the machines, the score and the narrator, each on a reel of their own
     node tools/trailer.mjs mix               only the sound of it
     node tools/trailer.mjs cut               put it all together

   FRAMES=11-41 films only those frames of a shot again, and keeps the rest of it.

   Needs Playwright and ffmpeg, and Python with numpy, Pillow and opencv-python-headless. Set FILM to say where the reels go, SIZE=1280x720 or
   Q=medium for something quicker, JOBS for how many shots to film at once. */
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const [, , what = 'stills', ...only] = process.argv,
  HERE = new URL('.', import.meta.url).pathname,
  ROOT = join(HERE, '..'),
  FILM = process.env.FILM || join(ROOT, 'film'),
  PAGE = process.env.PAGE || join(ROOT, 'index.html');
const small = what === 'stills',
  [W, H] = (process.env.SIZE || (small ? '640x360' : '1920x1080')).split('x').map(Number),
  Q = process.env.Q || (small ? 'medium' : 'high'),
  JOBS = +(process.env.JOBS || 3),
  HZ = 30;
mkdirSync(FILM, { recursive: true });

/* ------------------------------------------------------------------------ somewhere to play */

const kind = { mp3: 'audio/mpeg', json: 'application/json' };
const server = createServer((q, r) => {
  const p = new URL(q.url, 'http://x').pathname,
    f = p === '/' ? PAGE : join(ROOT, p.replace(/\.\./g, ''));
  try {
    const b = readFileSync(f);
    r.writeHead(200, {
      'content-type': p === '/' ? 'text/html; charset=utf-8' : kind[p.split('.').pop()] || 'application/octet-stream',
    }).end(b);
  } catch {
    r.writeHead(404).end();
  }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${server.address().port}/`;

const { LEVELS } = await import('../src/data/levels.ts'),
  { par, solved } = await import('../src/model/level.ts'),
  { pack } = await import('../src/model/pack.ts');
/** a book with the first so many pages done */
const book = (n) => {
  const done = {},
    plots = {},
    flags = { begun: 1, 'told.wind': 1 };
  LEVELS.slice(0, n).forEach((l) => {
    done[l.id] = { at: 0, jewels: [true, true, true], best: par(l.id), edits: 9, undos: 1 };
    plots[l.id] = pack(solved(l.id).plot);
  });
  for (const l of LEVELS) flags['said.' + l.id + '.in'] = 1;
  [
    ['meadow', 6],
    ['highlands', 12],
    ['sea', 18],
    ['snow', 22],
  ].forEach(([w, k]) => {
    if (n >= k) flags['out.' + w] = 1;
  });
  if (n >= 23) flags.ended = 1;
  return {
    v: 2,
    done,
    plots,
    won: {},
    designs: {},
    flags,
    settings: {
      quality: 'auto',
      music: 0.8,
      sound: 0.8,
      voice: 1,
      subs: 'off',
      calm: false,
      scale: 1.35,
      all: false,
      rates: false,
    },
    last: null,
    daily: {},
  };
};

async function stage(n, { w = W, h = H, q = Q, mute = true } = {}) {
  const b = await chromium.launch({
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
  const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })).newPage();
  p.setDefaultTimeout(600000);
  p.on('pageerror', (e) => console.log('  !', e.message));
  p.on('console', (m) => {
    if (m.type() === 'error' && !/404|GPU stall/.test(m.text())) console.log('  !', m.text().slice(0, 300));
  });
  if (n) await p.addInitScript((s) => localStorage.setItem('ratio.v2', JSON.stringify(s)), book(n));
  /* chance, but the same chance every time: the rig throws it anew at every step, so a shot filmed twice is the same shot */
  await p.addInitScript(() => {
    let a = 1;
    window.__chance = (n) => {
      a = Math.imul(n + 1, 0x9e3779b1) >>> 0;
    };
    Math.random = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  });
  await p.goto(`${url}?step&q=${q}&dpr=1&preserve${n ? '' : '&fresh'}${mute ? '&mute' : ''}`);
  await p.waitForFunction('window.__ratio && window.__ratio.ready');
  for (const f of ['rig.js', 'shots.js']) await p.addScriptTag({ content: readFileSync(join(HERE, 'trailer', f), 'utf8') });
  return { b, p };
}
const { shots: list, said } = await (async () => {
  const { b, p } = await stage(0, { w: 64, h: 36, q: 'low' });
  const l = await p.evaluate(() => ({
    shots: __film.shots.map(({ id, at, len, book, blur }) => ({ id, at, len, book, blur })),
    said: __film.said.map(([at, id]) => ({ at, id, len: __film.lengths[id] })),
  }));
  await b.close();
  return l;
})();
const LENGTH = Math.max(...list.map((s) => s.at + s.len)),
  wanted = only.length ? list.filter((s) => only.some((o) => s.id === o || s.id.startsWith(o + '-'))) : list;

/** several at a time, longest first */
async function crew(jobs, f, n = JOBS) {
  const q = [...jobs];
  await Promise.all(
    Array.from({ length: Math.min(n, q.length) }, async () => {
      while (q.length) {
        const j = q.shift();
        await f(j);
      }
    }),
  );
}

/* ------------------------------------------------------------------------ the picture */

const EXPOSE = 4;
async function film(s, pick = null) {
  const dir = join(FILM, small ? 'stills' : 'frames', s.id),
    t0 = Date.now(),
    some = small ? null : process.env.FRAMES?.split('-').map(Number);
  if (!small && !some) {
    rmSync(dir, { recursive: true, force: true });
  }
  mkdirSync(dir, { recursive: true });
  const { b, p } = await stage(s.book),
    n = await p.evaluate((id) => __film.start(id), s.id);
  const at = pick ? pick(n) : null;
  for (let i = 0; i < n; i++) {
    const t = i / HZ,
      of = !small && s.blur && t >= s.blur[0] && t < s.blur[1] ? EXPOSE : 1,
      draw = (!at || at.includes(i)) && (!some || (i >= some[0] && i <= some[1]));
    if (of > 1 && draw) await p.evaluate(() => __film.glass('off'));
    for (let k = 0; k < of; k++) {
      await p.evaluate(([i, of, k, d]) => __film.expose(i, of, k, d), [i, of, k, draw]);
      if (draw)
        await p.screenshot({
          type: 'jpeg',
          quality: small ? 88 : 96,
          path: join(dir, `${String(i).padStart(4, '0')}${of > 1 ? '-' + k : ''}.jpg`),
        });
    }
    if (of > 1 && draw) {
      await p.evaluate(() => __film.glass('only'));
      await p.screenshot({ type: 'png', omitBackground: true, path: join(dir, `${String(i).padStart(4, '0')}-g.png`) });
      await p.evaluate(() => __film.glass('on'));
    }
  }
  await b.close();
  console.log(`${s.id.padEnd(14)} ${n} frames, ${Math.round((Date.now() - t0) / 1000)} s`);
}

/* ------------------------------------------------------------------------ the sound */

const wav = (pcm, sr) => {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(3, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(sr, 24);
  h.writeUInt32LE(sr * 8, 28);
  h.writeUInt16LE(8, 32);
  h.writeUInt16LE(32, 34);
  h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
};
async function develop(p, name) {
  const n = await p.evaluate(async () => {
      const b = await __reel.develop(),
        L = b.getChannelData(0),
        R = b.getChannelData(1),
        o = new Float32Array(L.length * 2);
      for (let i = 0; i < L.length; i++) {
        o[i * 2] = L[i];
        o[i * 2 + 1] = R[i];
      }
      window.__pcm = new Uint8Array(o.buffer);
      return __pcm.length;
    }),
    parts = [];
  for (let i = 0; i < n; i += 3e6)
    parts.push(
      Buffer.from(
        await p.evaluate((i) => {
          const u = __pcm.subarray(i, i + 3e6);
          let s = '';
          for (let k = 0; k < u.length; k += 32768) s += String.fromCharCode(...u.subarray(k, k + 32768));
          return btoa(s);
        }, i),
        'base64',
      ),
    );
  mkdirSync(join(FILM, 'sound'), { recursive: true });
  writeFileSync(join(FILM, 'sound', name + '.wav'), wav(Buffer.concat(parts), 48000));
}
/** what the machines in one shot do, and a few seconds of the room after it */
async function machines(s) {
  const { b, p } = await stage(s.book, { w: 480, h: 270, q: 'low', mute: false });
  const n = await p.evaluate(
    async ([id, len]) => {
      const F = __film,
        n = await F.start(id),
        T = (window.__reel = F.R.tape(len + 4, 48000)),
        o = T.o,
        was = o.targets;
      o.targets = function (dt, m) {
        this.lv.amb = 0;
        was.call(this, dt, m);
        for (const k in this.P) this.P[k] = 0;
      };
      o.birdAt = 1e9;
      F.g.sound = o;
      for (let i = 0; i < n; i++) await F.expose(i, 1, 0, i === 0);
      /* and then let it ring */ o.hear = () => {};
      for (let i = 0; i < 105; i++) o.frame(1 / 30, { ...o.mood, clock: o.mood.clock + (i + 1) / 30, world: s_world(o) });
      return n;
      function s_world(o) {
        return o.mood.world;
      }
    },
    [s.id, s.len],
  );
  await develop(p, 'machines-' + s.id);
  await b.close();
  console.log(`${s.id.padEnd(14)} ${n} frames heard`);
}
async function band() {
  const { b, p } = await stage(23, { w: 64, h: 36, q: 'low', mute: false });
  await p.addScriptTag({ content: readFileSync(join(HERE, 'trailer', 'score.js'), 'utf8') });
  for (const reel of ['air', 'music', 'voice']) {
    await p.evaluate(([r, n]) => __score[r](n), [reel, LENGTH]);
    await develop(p, reel);
    console.log(reel.padEnd(14) + ' played');
  }
  await b.close();
}

/* ------------------------------------------------------------------------ and then */

const run = (cmd, args) =>
  new Promise((ok, no) => {
    const c = spawn(cmd, args, { stdio: 'inherit' });
    c.on('close', (k) => (k ? no(new Error(cmd + ' ' + k)) : ok()));
  });
if (what === 'stills') {
  const each = +(process.env.EACH || 3);
  await crew(
    [...wanted].sort((a, b) => b.len - a.len),
    (s) =>
      film(s, (n) => {
        const k = s.len > 8 ? each * 3 : s.len < 1 ? 1 : each;
        return Array.from({ length: k }, (_, i) => Math.round(((i + 0.5) / k) * (n - 1)));
      }),
  );
} else if (what === 'frames')
  await crew(
    [...wanted].sort((a, b) => b.len * (b.blur ? 3 : 1) - a.len * (a.blur ? 3 : 1)),
    (s) => film(s),
  );
else if (what === 'sound') {
  if (!only.length || only.includes('band')) await band();
  await crew(only.length ? wanted : list, machines);
} else if (what === 'mix' || what === 'cut') {
  writeFileSync(join(FILM, 'list.json'), JSON.stringify({ shots: list, said }));
  execFileSync('python3', [join(HERE, 'trailer', 'mix.py'), FILM], { stdio: 'inherit' });
  if (what === 'cut') await run('python3', [join(HERE, 'trailer', 'join.py'), FILM, String(W), String(H)]);
}
server.close();
