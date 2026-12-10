import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const sharedRoot = path.resolve(root, '..', 'shared');
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '0.0.0.0';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

function resolveRequest(pathname) {
  if (pathname.startsWith('/shared/')) {
    const file = path.resolve(sharedRoot, `.${pathname.slice('/shared'.length)}`);
    if (!(file === sharedRoot || file.startsWith(sharedRoot + path.sep))) {
      throw Error('Forbidden');
    }
    return file;
  }

  const relative = pathname === '/config.js' || pathname.startsWith('/assets/')
    ? `public${pathname}`
    : pathname === '/'
      ? 'index.html'
      : `.${pathname}`;
  const file = path.resolve(root, relative);
  if (!(file === root || file.startsWith(root + path.sep))) {
    throw Error('Forbidden');
  }
  return file;
}

http
  .createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (pathname === '/health') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Tarot-Ori': '1'
      });
      res.end(JSON.stringify({ status: 'ok', service: 'tarot-ori-web' }));
      return;
    }
      const file = resolveRequest(pathname);
      const body = await readFile(file);
      res.writeHead(200, {
        'Content-Type': types[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'X-Tarot-Ori': '1'
      });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end('Nao encontrado');
    }
  })
  .listen(port, host, () => {
    console.log(`Tarot Ori: http://${host}:${port}`);
  });
