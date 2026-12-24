// A small local server: `npm start`, or imported by the browser tests.
// JavaScript modules and offline support don't work from a double-clicked file.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { APP_DIR } from './files.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

export function serve(port = 0, folder = APP_DIR) {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).slice(1) || 'index.html';
    const file = resolve(folder, path);
    try {
      // A crafted path can't reach anything outside the folder
      if (!file.startsWith(resolve(folder) + sep)) throw new Error('Outside the folder');
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'text/plain', 'Cache-Control': 'no-store' }).end(body);
    } catch {
      res.writeHead(404).end('Not found');
    }
  });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => {
    resolve({ url: `http://localhost:${server.address().port}/`, close: () => server.close() });
  }));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await serve(Number(process.env.PORT) || 8080);
  console.log(`Fight Camp is running at ${url}  (Ctrl+C to stop)`);
}
