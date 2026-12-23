/* Serves this folder, so that the game can fetch the narrator. `npm run serve`, then open the address. */
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';

const root = resolve('.'),
  port = +(process.env.PORT || 8080),
  kind = {
    '.html': 'text/html; charset=utf-8',
    '.mp3': 'audio/mpeg',
    '.json': 'application/json',
    '.png': 'image/png',
    '.mp4': 'video/mp4',
    '.svg': 'image/svg+xml',
  };
createServer((q, r) => {
  let f;
  try {
    f = resolve(join(root, normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname))));
  } catch {
    r.writeHead(400).end();
    return;
  }
  if (f !== root && !f.startsWith(root + sep)) {
    r.writeHead(403).end();
    return;
  }
  try {
    if (statSync(f).isDirectory()) f = join(f, 'index.html');
    r.writeHead(200, {
      'content-type': kind[extname(f)] || 'application/octet-stream',
      'content-length': statSync(f).size,
      'cache-control': 'no-cache',
    });
    createReadStream(f).pipe(r);
  } catch {
    r.writeHead(404).end('Not here.');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
