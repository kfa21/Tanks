// Minimal static dev server for the web app (no dependencies).
// Usage: bun tools/serve.js [port]
import { stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const port = Number(process.argv[2]) || 5173;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
};

Bun.serve({
  hostname: '127.0.0.1',
  port,
  async fetch(req) {
    const url = new URL(req.url);
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    const filePath = path.resolve(root, '.' + rel);
    if (!filePath.startsWith(root)) return new Response('Forbidden', { status: 403 });
    try {
      const s = await stat(filePath);
      if (s.isDirectory()) return new Response('Not found', { status: 404 });
      const file = Bun.file(filePath);
      return new Response(file, {
        headers: {
          'content-type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
          'cache-control': 'no-store',
        },
      });
    } catch (e) {
      return new Response('Not found: ' + rel, { status: 404 });
    }
  },
});

console.log(`TankForge dev server: http://127.0.0.1:${port}/  (root: ${root})`);
