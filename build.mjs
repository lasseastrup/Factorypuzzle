/* One file out: index.html, with the engine, the type and the styles inside it. Recordings stay beside it
   in assets/voice and are fetched as they are needed.

     node build.mjs            the real thing
     node build.mjs --dev      readable, quicker
     node build.mjs --watch    ditto, again whenever something changes                                  */
import { build, context } from 'esbuild';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dev = process.argv.includes('--dev') || process.argv.includes('--watch'),
  out = process.env.OUT || 'index.html';
const voice = existsSync('assets/voice/voice.json') ? JSON.parse(readFileSync('assets/voice/voice.json', 'utf8')) : {};

/* shaders are text; there is no need to send their comments and indentation to everybody */
const squeeze = {
  name: 'glsl',
  setup(b) {
    if (dev) return;
    b.onLoad({ filter: /src\/render\/.*\.ts$/ }, (a) => ({
      loader: 'ts',
      contents: readFileSync(a.path, 'utf8').replace(/`(?:[^`\\]|\\.)*`/g, (s) =>
        /void main|gl_Position|texture2D|vec3 |vec4 /.test(s) ? s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s+/g, '\n') : s,
      ),
    }));
  },
};
/* a worker is a program inside the program: built first, and carried along as text */
const worker = {
  name: 'worker',
  setup(b) {
    b.onResolve({ filter: /\?worker$/ }, (a) => ({ path: join(a.resolveDir, a.path.slice(0, -7)), namespace: 'worker' }));
    b.onLoad({ filter: /.*/, namespace: 'worker' }, async (a) => {
      const r = await build({
        entryPoints: [a.path],
        bundle: true,
        write: false,
        format: 'iife',
        target: 'es2022',
        minify: !dev,
        charset: 'utf8',
      });
      return { contents: r.outputFiles[0].text, loader: 'text', watchFiles: [a.path, a.path.replace('.worker', '')] };
    });
  },
};
const page = {
  name: 'page',
  setup(b) {
    b.onEnd((r) => {
      if (r.errors.length) return;
      const get = (x) => r.outputFiles.find((f) => f.path.endsWith(x))?.text || '';
      const js = get('.js').replace(/<\/script/gi, '<\\/script'),
        html = readFileSync('src/index.html', 'utf8')
          .replace('/*CSS*/', () => get('.css'))
          .replace('/*JS*/', () => js);
      writeFileSync(out, html);
      console.log(`${out}  ${Math.round(html.length / 1024)} KB`);
    });
  },
};
const o = {
  entryPoints: ['src/main.ts'],
  bundle: true,
  write: false,
  outdir: 'x',
  format: 'iife',
  /* the oldest of each that has everything the page needs; what they spell differently, esbuild spells for them */
  target: ['es2022', 'chrome111', 'safari16.4', 'firefox115'],
  minify: !dev,
  legalComments: 'none',
  charset: 'utf8',
  loader: { '.woff2': 'dataurl' },
  define: { __VOICE__: JSON.stringify(Object.fromEntries(Object.entries(voice).map(([k, v]) => [k, v.d]))) },
  plugins: [worker, squeeze, page],
  logLevel: 'warning',
  ...(dev ? { sourcemap: 'inline' } : {}),
};
if (process.argv.includes('--watch')) {
  const c = await context(o);
  await c.watch();
} else await build(o);
