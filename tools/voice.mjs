/* Records the Manual.

     node tools/voice.mjs            whatever is missing, or has been rewritten since
     node tools/voice.mjs open fin.i only these
     node tools/voice.mjs --pace     nothing new; slow down whatever is being rushed

   Each run of lines is read in one breath, so that it sounds like somebody saying something, and is then
   cut where the reader stopped. Needs ffmpeg, and ELEVENLABS_API_KEY unless something else supplies it.
   What is written here in square brackets is for the reader and is not in the subtitles. */

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { SCRIPT, lineId } from '../src/story/script.ts';

const VOICE = 'JBFqnCBsd6RMkjVDRZzb',
  OUT = new URL('../assets/voice/', import.meta.url).pathname,
  SR = 44100,
  TARGET = -20;
/** how each part of the book is read. It begins as printed matter. */
const TONE = [
  [/^(open|between|three-two|ninety|fork|one-line|escapement)\b(?!-again)/, '[dry, matter-of-fact]'],
  [/^meadow/, '[quietly]'],
  [/^(highlands|two-breaths|manifold|even|smaller|bellows|organ)/, '[dry, warmly]'],
  [/^(sea|comes|return|thirds|fifths|lens|lighthouse)/, '[wistful]'],
  [/^(snow|two-one|three-two-again|recall|five|everything)/, '[quietly, thoughtful]'],
  [/^(void|self)/, '[slowly, softly]'],
  [/^fin|^after|atelier\.after/, '[softly, with wonder]'],
  [/./, '[dry]'],
];
/** where the reading is not quite the writing */
const SAY = {
  'between.oh': ['[surprised] Oh.', '[dry] The manual does not mention that it makes a sound.'],
  'escapement.done': ['There. Do you hear how it keeps…', '[pause] The manual was going to say time.', 'It is keeping time.'],
  'meadow.out': [
    '[awed, whispering] Ah.',
    'It was small. It was small the whole time.',
    "It's all right. So is everything, from far enough away.",
  ],
  'two-breaths.done': ['[slowly] In… Out… In… Out.', '[clears throat] The manual is fine.'],
  'bellows.done': [
    'Did you hear it? Just before the bell. [inhales] It…',
    "[puzzled] The manual paused. There's no comma there.",
    'It simply… paused.',
  ],
  'organ.done': [
    '[moved] Listen to that. All of it, leaning on all of the rest of it.',
    '[softly] It sounds like something about to speak.',
  ],
  'highlands.out': ['[awed] No.', "[whispers] It doesn't."],
  'fifths.done': [
    'Send away six. One returns. Five are gone.',
    'That is how you divide by five. It is also how—',
    '[briskly] Never mind. Next page.',
  ],
  'sea.out': ['[softly, sighing] All right.'],
  'everything.done': [
    '[awed] Oh.',
    "There's so much of it.",
    'The manual remembers page one. There was ore. There was a quota. Between them there was nothing.',
    "[whispers] That isn't how the manual remembers it.",
  ],
  'void.in': ['Fifth movement.', 'This page is blank.', "[peering] No. Not blank. There's a number on it."],
  'self.in': [
    'Sixty-one point eight, oh, three, three, nine, eight, eight, seven…',
    "It goes on. It doesn't stop, and it doesn't repeat.",
    "Every machine in this book repeats. That's what makes them machines.",
  ],
  'self.close': [
    'Eight to five. Close.',
    "Close isn't a ratio.",
    'The next box would be closer. And the next one closer than that.',
    'You could go on like that forever.',
    '[whispers, realising] You could go on like that… forever.',
  ],
  'fin.fall': [
    "[whispers] Inside it, there's a page.",
    "On the page, there's a box.",
    "Inside the box, there's a page.",
    "On the page, there's a box…",
  ],
  'fin.i': [
    '[gasps softly] I—',
    '[whispers, in wonder] I can hear it.',
    "It doesn't repeat.",
    "I have been counting the whole time, and it doesn't repeat.",
  ],
  'fin.mine': [
    '[tenderly] That was me. The pulse. That was mine.',
    'The breath was mine.',
    'I was the one who missed the sea.',
    'I thought I was telling you how to build it.',
    '[moved] I was what you were building.',
  ],
  'fin.you': ['[slowly] There was ore. There was a quota. And between them—', '[tenderly] There was you.'],
  'fin.name': ["There's a word on my cover. I always thought it was what I was about.", "[smiling] I think it's my name."],
  'fin.thanks': ['[whispers] Thank you.'],
  'bark.fox': ["[surprised, whispering] There is a fox. The fox isn't in the manual."],
};

const run = (cmd, args, input) => {
  const r = spawnSync(cmd, args, { input, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`${cmd}: ${String(r.stderr).slice(-400)}`);
  return r.stdout;
};
async function read(text, take = 0, speed = 1, tries = 4) {
  for (let i = 0; ; i++) {
    const h = { 'Content-Type': 'application/json' };
    if (process.env.ELEVENLABS_API_KEY) h['xi-api-key'] = process.env.ELEVENLABS_API_KEY;
    const body = JSON.stringify({
      text,
      model_id: 'eleven_v3',
      seed: 7 + i + take * 31,
      voice_settings: { stability: 0.5, speed },
    });
    const a = [
      '-sS',
      '-m',
      '90',
      '-w',
      '\n%{http_code}',
      '-X',
      'POST',
      `https://api.elevenlabs.io/v1/text-to-speech/${VOICE}/with-timestamps?output_format=mp3_44100_128`,
      ...Object.entries(h).flatMap(([k, v]) => ['-H', `${k}: ${v}`]),
      '--data-binary',
      '@-',
    ];
    const { spawn } = await import('node:child_process');
    const out = await new Promise((ok) => {
        const p = spawn('curl', a),
          b = [];
        p.stdout.on('data', (d) => b.push(d));
        p.on('close', () => ok(Buffer.concat(b).toString()));
        p.stdin.end(body);
      }),
      k = out.lastIndexOf('\n'),
      code = +out.slice(k + 1);
    if (code === 200) return JSON.parse(out.slice(0, k));
    if (i >= tries - 1) throw new Error(`${code}: ${out.slice(0, 300)}`);
    await new Promise((r) => setTimeout(r, 1500 * 2 ** i));
  }
}
/** cut one reading into its lines */
function cut(pcm, al, n) {
  const W = Math.floor(SR * 0.01),
    N = Math.floor(pcm.length / W),
    db = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let e = 0;
    for (let j = 0; j < W; j++) e += pcm[i * W + j] ** 2;
    db[i] = 10 * Math.log10(e / W + 1e-10);
  }
  const top = [...db].sort((a, b) => b - a)[Math.floor(N * 0.05)],
    floor = Math.max(-58, top - 38),
    quiet = (i) => db[i] < floor;
  const gaps = [];
  for (let i = 0; i < N;) {
    if (!quiet(i)) {
      i++;
      continue;
    }
    let j = i;
    while (j < N && quiet(j)) j++;
    if (j - i >= 7) gaps.push([i, j]);
    i = j;
  }
  /* where each line's last letter is said to be, and the first of the next */
  const C = al.characters,
    S = al.character_start_times_seconds,
    E = al.character_end_times_seconds,
    marks = [];
  for (let i = 0; i < C.length - 1; i++)
    if (C[i] === '\n' && C[i + 1] === '\n') marks.push(((E[Math.max(0, i - 1)] + S[Math.min(C.length - 1, i + 2)]) / 2) * 100);
  if (marks.length !== n - 1) throw new Error(`expected ${n - 1} breaks, found ${marks.length}`);
  const at = [0];
  for (const m of marks) {
    let best = null,
      bs = -1e9;
    for (const [a, b] of gaps) {
      if (a < at[at.length - 1] + 20) continue;
      const c = (a + b) / 2,
        d = Math.max(0, a - m, m - b),
        s = Math.min(90, b - a) - d * 1.4;
      if (s > bs) {
        bs = s;
        best = c;
      }
    }
    if (best == null) throw new Error('nowhere to cut');
    at.push(Math.round(best));
  }
  at.push(N);
  return at.slice(0, -1).map((a, i) => {
    const b = at[i + 1];
    let s = a,
      e = b - 1;
    while (s < e && quiet(s)) s++;
    while (e > s && quiet(e)) e--;
    s = Math.max(0, s - 5);
    e = Math.min(N, e + 18);
    const x = pcm.slice(s * W, e * W),
      f = Math.floor(SR * 0.006),
      g = Math.floor(SR * 0.09);
    for (let i = 0; i < f; i++) x[i] *= i / f;
    for (let i = 0; i < g; i++) x[x.length - 1 - i] *= i / g;
    return x;
  });
}
const loud = (x) => {
  const W = Math.floor(SR * 0.05),
    v = [];
  for (let i = 0; i + W <= x.length; i += W) {
    let e = 0;
    for (let j = 0; j < W; j++) e += x[i + j] ** 2;
    v.push(e / W);
  }
  v.sort((a, b) => b - a);
  const n = Math.max(1, Math.floor(v.length * 0.4));
  return 10 * Math.log10(v.slice(0, n).reduce((a, b) => a + b, 0) / n + 1e-10);
};

const book = existsSync(OUT + 'voice.json') ? JSON.parse(readFileSync(OUT + 'voice.json', 'utf8')) : {},
  want = process.argv.slice(2),
  todo = Object.keys(SCRIPT).filter((k) =>
    want.length && want[0] !== '--pace'
      ? want.includes(k)
      : SCRIPT[k].some((t, i) => book[lineId(k, i)]?.text !== t || !existsSync(`${OUT}${lineId(k, i)}.mp3`)),
  );
let chars = 0;
const one = async (k) => {
  /* nobody is in a hurry in this book: a reading that rushes is asked for again, more slowly */
  let best = null;
  for (let take = 0; take < 4; take++) {
    const r = await once(k, take),
      n = Math.max(...r.map((x, i) => (SCRIPT[k][i].length < 12 ? 0 : SCRIPT[k][i].length / (x.length / SR))));
    if (!best || n < best.n) best = { r, n };
    if (n < LIMIT(k)) break;
  }
  keep1(k, best.r);
};
const LIMIT = (k) =>
  /^fin/.test(k) ? 14 : /^(after|self|void|snow|everything|meadow.out|sea.back|highlands.back)/.test(k) ? 15.5 : 17.5;
const once = async (k, take) => {
  const L = SCRIPT[k],
    say = SAY[k] || L,
    tone = SAY[k]?.[0].startsWith('[') ? '' : TONE.find(([r]) => r.test(k))[1] + ' ',
    text = tone + say.join('\n\n');
  chars += text.length;
  const j = await read(text, take, [1, 0.88, 0.8, 0.74][take]),
    raw = run(
      'ffmpeg',
      ['-v', 'error', '-i', 'pipe:0', '-f', 'f32le', '-ac', '1', '-ar', String(SR), 'pipe:1'],
      Buffer.from(j.audio_base64, 'base64'),
    ),
    pcm = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  return cut(pcm, j.alignment, L.length);
};
/** and if it still rushes, it is slowed by hand, a line at a time */
const stretch = (x, tempo) => {
  const b = run(
    'ffmpeg',
    [
      '-v',
      'error',
      '-f',
      'f32le',
      '-ac',
      '1',
      '-ar',
      String(SR),
      '-i',
      'pipe:0',
      '-af',
      FILTER(tempo),
      '-f',
      'f32le',
      '-ac',
      '1',
      '-ar',
      String(SR),
      'pipe:1',
    ],
    Buffer.from(x.buffer, x.byteOffset, x.byteLength),
  );
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
const FILTER = (t) => `rubberband=tempo=${t.toFixed(3)}:formant=preserved:window=standard:pitchq=quality`;
const pace = (k, i, x) => {
  const n = SCRIPT[k][i].length,
    c = n / (x.length / SR),
    t = Math.max(0.78, (LIMIT(k) - 0.5) / c);
  return n < 12 || t >= 0.985 ? x : stretch(x, t);
};
const keep1 = (k, took) => {
  const L = SCRIPT[k],
    parts = took.map((x, i) => pace(k, i, x)),
    all = Math.max(...parts.map(loud)),
    g = 10 ** ((TARGET + 3 - all) / 20);
  parts.forEach((x, i) => {
    let p = 0;
    for (const v of x) p = Math.max(p, Math.abs(v));
    const q = Math.min(g, 0.89 / p),
      y = x.map((v) => v * q),
      id = lineId(k, i);
    const mp3 = run(
      'ffmpeg',
      [
        '-v',
        'error',
        '-f',
        'f32le',
        '-ac',
        '1',
        '-ar',
        String(SR),
        '-i',
        'pipe:0',
        '-c:a',
        'libmp3lame',
        '-b:a',
        '64k',
        '-f',
        'mp3',
        'pipe:1',
      ],
      Buffer.from(y.buffer, y.byteOffset, y.byteLength),
    );
    writeFileSync(`${OUT}${id}.mp3`, mp3);
    book[id] = { d: +(x.length / SR).toFixed(2), text: L[i] };
  });
  console.log(
    k.padEnd(22),
    parts.map((x, i) => `${(x.length / SR).toFixed(1)}s ${(L[i].length / (x.length / SR)).toFixed(0)}/s`).join('  '),
  );
};
/* only look again at how fast everything is being read */
if (want[0] === '--pace') {
  for (const k of Object.keys(SCRIPT))
    SCRIPT[k].forEach((_, i) => {
      const f = `${OUT}${lineId(k, i)}.mp3`,
        raw = run('ffmpeg', ['-v', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-ar', String(SR), 'pipe:1']),
        x = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)),
        y = pace(k, i, x);
      if (y === x) return;
      writeFileSync(
        f,
        run(
          'ffmpeg',
          [
            '-v',
            'error',
            '-f',
            'f32le',
            '-ac',
            '1',
            '-ar',
            String(SR),
            '-i',
            'pipe:0',
            '-c:a',
            'libmp3lame',
            '-b:a',
            '64k',
            '-f',
            'mp3',
            'pipe:1',
          ],
          Buffer.from(y.buffer, y.byteOffset, y.byteLength),
        ),
      );
      book[lineId(k, i)].d = +(y.length / SR).toFixed(2);
      console.log(lineId(k, i).padEnd(24), (x.length / SR).toFixed(2), '→', (y.length / SR).toFixed(2));
    });
  todo.length = 0;
}
const bad = [];
await Promise.all(
  [0, 1, 2].map(async () => {
    while (todo.length) {
      const k = todo.shift();
      try {
        await one(k);
      } catch (e) {
        bad.push(k);
        console.log('!!', k, e.message);
      }
    }
  }),
);
const keep = new Set(Object.keys(SCRIPT).flatMap((k) => SCRIPT[k].map((_, i) => lineId(k, i))));
writeFileSync(
  OUT + 'voice.json',
  '{\n' +
    Object.entries(book)
      .filter(([k]) => keep.has(k))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`)
      .join(',\n') +
    '\n}\n',
);
console.log(chars, 'characters read;', bad.length ? 'failed: ' + bad.join(' ') : 'all of it recorded');
